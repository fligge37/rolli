import Capacitor
import Security
import UIKit

private enum DeviceKey {
    static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "de.floriangeiger.rolli.openai",
        kSecAttrAccount as String: "api-key"
    ]

    static func read() throws -> String? {
        var search = query
        search[kSecReturnData as String] = true
        var item: CFTypeRef?
        let status = SecItemCopyMatching(search as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = item as? Data,
              let key = String(data: data, encoding: .utf8) else {
            throw CocoaError(.fileReadUnknown)
        }
        return key
    }

    static func save(_ key: String) -> Bool {
        let attributes: [String: Any] = [
            kSecValueData as String: Data(key.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        let status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if status != errSecItemNotFound { return status == errSecSuccess }
        let item = query.merging(attributes) { _, value in value }
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }
}

// Der Schlüssel bleibt im nativen Teil. Die WebView erhält nur erfolgreiche API-Antworten.
@objc(OpenAIPlugin)
final class OpenAIPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "OpenAIPlugin"
    let jsName = "RolliOpenAI"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "manageKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private var tasks: [String: URLSessionDataTask] = [:]
    private let session = URLSession(configuration: .ephemeral, delegate: NoRedirects(), delegateQueue: .main)

    @objc func manageKey(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.prompt(call, generating: false) }
    }

    @objc func generate(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.prompt(call, generating: true) }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let id = call.getString("id") { self.tasks[id]?.cancel() }
            call.resolve()
        }
    }

    private func prompt(_ call: CAPPluginCall, generating: Bool) {
        let existing: String?
        do {
            existing = try DeviceKey.read()
        } catch {
            call.reject("Der Schlüsselbund konnte nicht gelesen werden.")
            return
        }
        if generating, let key = existing {
            send(call, key: key)
            return
        }
        guard let controller = bridge?.viewController, controller.presentedViewController == nil else {
            call.reject("Die Schlüsseleingabe ist gerade nicht verfügbar.")
            return
        }
        let alert = UIAlertController(title: "OpenAI-API-Schlüssel",
            message: "Rolli speichert den Schlüssel im Schlüsselbund dieses Geräts. Anfragen gehen direkt an OpenAI und können Kosten verursachen.",
            preferredStyle: .alert)
        alert.addTextField { field in
            field.placeholder = existing == nil ? "sk-…" : "Neuer Schlüssel"
            field.isSecureTextEntry = true
            field.autocapitalizationType = .none
            field.autocorrectionType = .no
            field.keyboardType = .asciiCapable
        }
        alert.addAction(UIAlertAction(title: generating ? "Speichern und anfragen" : "Speichern", style: .default) { [weak alert] _ in
            let key = alert?.textFields?.first?.text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            guard key.hasPrefix("sk-"), key.count > 10, key.allSatisfy({ $0.isASCII && !$0.isWhitespace && !$0.isNewline }) else {
                call.reject("Gib den vollständigen API-Schlüssel ein.")
                return
            }
            guard DeviceKey.save(key) else {
                call.reject("Der Schlüssel konnte nicht gespeichert werden.")
                return
            }
            if generating { self.send(call, key: key) }
            else { call.resolve(["action": "saved"]) }
        })
        if existing != nil {
            alert.addAction(UIAlertAction(title: "Vom Gerät entfernen", style: .destructive) { _ in
                guard SecItemDelete(DeviceKey.query as CFDictionary) == errSecSuccess else {
                    call.reject("Der Schlüssel konnte nicht entfernt werden.")
                    return
                }
                call.resolve(["action": "deleted"])
            })
        }
        alert.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { _ in
            if generating { call.reject("Keine Anfrage gesendet.") }
            else { call.resolve(["action": "cancelled"]) }
        })
        controller.present(alert, animated: true)
    }

    private func send(_ call: CAPPluginCall, key: String) {
        guard let id = call.getString("id"), let body = call.getString("body") else {
            call.reject("Ungültige Workout-Anfrage.")
            return
        }
        var request = URLRequest(url: URL(string: "https://api.openai.com/v1/responses")!, timeoutInterval: 30)
        request.httpMethod = "POST"
        request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(body.utf8)
        let task = session.dataTask(with: request) { data, response, error in
            self.tasks[id] = nil
            guard error == nil, let status = (response as? HTTPURLResponse)?.statusCode else {
                call.reject("OpenAI nicht erreichbar. Prüfe deine Verbindung.")
                return
            }
            switch status {
            case 200:
                guard let data, let json = String(data: data, encoding: .utf8) else {
                    call.reject("Keine vollständigen Vorschläge erhalten.")
                    return
                }
                call.resolve(["response": json])
            case 401:
                call.reject("OpenAI lehnt den Schlüssel ab. Ersetze ihn unter „API-Schlüssel verwalten“.")
            case 429:
                call.reject("OpenAI-Limit erreicht. Versuche es später erneut oder prüfe dein API-Guthaben.")
            default:
                call.reject("OpenAI-Anfrage fehlgeschlagen (HTTP \(status)).")
            }
        }
        tasks[id] = task
        task.resume()
    }
}

private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
