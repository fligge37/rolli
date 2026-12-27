import AuthenticationServices
import Capacitor
import Security
import UIKit

private enum StravaKeychain {
    static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "de.floriangeiger.rolli.strava",
        kSecAttrAccount as String: "connection"
    ]
    static let failure = StravaError.message("Zugriff auf den Schlüsselbund fehlgeschlagen. Entsperre dein Gerät.")

    static func read() throws -> StravaAccount? {
        var search = query
        search[kSecReturnData as String] = true
        var item: CFTypeRef?
        let status = SecItemCopyMatching(search as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = item as? Data else { throw failure }
        guard let account = try? JSONDecoder().decode(StravaAccount.self, from: data) else { throw StravaError.reconnect }
        return account
    }

    static func save(_ account: StravaAccount) throws {
        let attributes: [String: Any] = [
            kSecValueData as String: try JSONEncoder().encode(account),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        let status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if status == errSecSuccess { return }
        guard status == errSecItemNotFound,
              SecItemAdd(query.merging(attributes) { _, value in value } as CFDictionary, nil) == errSecSuccess
        else { throw failure }
    }

    static func remove() throws {
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw failure }
    }
}

@objc(StravaPlugin)
final class StravaPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    let identifier = "StravaPlugin"
    let jsName = "RolliStrava"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "upload", returnType: CAPPluginReturnPromise)
    ]

    private let api = StravaAPI()
    private var auth: ASWebAuthenticationSession?
    private var busy = false
    private var lastUpload: StravaSubmission?

    @objc func manage(_ call: CAPPluginCall) {
        run(call, file: nil)
    }

    @objc func upload(_ call: CAPPluginCall) {
        guard let name = call.getString("name"),
              name.range(of: #"^Rolli-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}Z\.fit\z"#,
                         options: .regularExpression) != nil,
              let encoded = call.getString("data"), let data = Data(base64Encoded: encoded),
              data.count > 14, data[8..<12] == Data(".FIT".utf8),
              data.range(of: Data("Rolli Demo".utf8)) == nil else {
            call.reject("Nur aufgezeichnete Fahrten können zu Strava gesendet werden.")
            return
        }
        run(call, file: (name, data))
    }

    private func run(_ call: CAPPluginCall, file: (String, Data)?) {
        Task { @MainActor in
            guard !busy else { call.reject("Strava ist noch beschäftigt."); return }
            busy = true
            defer { busy = false }
            do {
                let result = try await handle(file)
                call.resolve(["status": result])
            } catch StravaError.cancelled {
                call.resolve(["status": "cancelled"])
            } catch StravaError.reconnect {
                do {
                    try StravaKeychain.remove()
                    call.reject("Bitte verbinde Strava erneut.")
                } catch {
                    call.reject("Zugriff auf den Schlüsselbund fehlgeschlagen.")
                }
            } catch StravaError.message(let message) {
                call.reject(message)
            } catch {
                call.reject("Strava nicht erreichbar. Prüfe vor einem erneuten Upload dein Konto.")
            }
        }
    }

    @MainActor private func handle(_ file: (String, Data)?) async throws -> String {
        var pendingID: Int64?
        if let (name, data) = file, let lastUpload {
            switch try lastUpload.action(name: name, data: data) {
            case .upload: break
            case .check(let id): pendingID = id
            case .finished: return "uploaded"
            }
        }
        var account: StravaAccount
        if let stored = try StravaKeychain.read() {
            account = stored
        } else {
            let (id, secret) = try await credentials()
            let code = try await authorize(id)
            account = try await api.exchange(clientID: id, secret: secret, code: code)
            try StravaKeychain.save(account)
            if file == nil { return "connected" }
        }

        // A shared phone can record a ride for someone else. Always confirm the destination.
        if pendingID == nil {
            let keep = try await confirm(account.athlete, uploading: file != nil)
            if !keep {
                try StravaKeychain.remove()
                return "removed"
            }
        }
        guard let (name, data) = file else { return "connected" }
        if account.expires <= Int(Date().timeIntervalSince1970) + 60 {
            account = try await api.exchange(clientID: account.clientID, secret: account.secret, previous: account)
            try StravaKeychain.save(account)
        }
        if pendingID == nil {
            let result = try await api.upload(data, name: name, token: account.access)
            pendingID = (result.activity_id ?? 0) > 0 ? nil : result.id
            lastUpload = StravaSubmission(name: name, data: data, pendingID: pendingID)
        }
        // Keep the upload ID across checks. Never post the same file again while processing.
        guard let id = pendingID else { return "uploaded" }
        for _ in 0..<6 {
            try await Task.sleep(nanoseconds: 1_500_000_000)
            let result: StravaUpload
            do {
                result = try await api.status(id, token: account.access)
            } catch is URLError {
                return "pending"
            }
            if (result.activity_id ?? 0) > 0 {
                lastUpload?.pendingID = nil
                return "uploaded"
            }
        }
        return "pending"
    }

    @MainActor private func presenter() throws -> UIViewController {
        guard let controller = bridge?.viewController, controller.view.window != nil,
              controller.presentedViewController == nil else {
            throw StravaError.message("Strava-Dialog gerade nicht verfügbar.")
        }
        return controller
    }

    @MainActor private func credentials() async throws -> (String, String) {
        let controller = try presenter()
        return try await withCheckedThrowingContinuation { continuation in
            let alert = UIAlertController(title: "Strava verbinden",
                message: "Gib die Daten deiner eigenen App von strava.com/settings/api ein. Callback-Domain „localhost“. Rolli speichert die Zugangsdaten nur im Schlüsselbund dieses Geräts.",
                preferredStyle: .alert)
            alert.addTextField { field in
                field.placeholder = "Client ID"
                field.keyboardType = .numberPad
            }
            alert.addTextField { field in
                field.placeholder = "Client Secret"
                field.isSecureTextEntry = true
                field.autocapitalizationType = .none
                field.autocorrectionType = .no
                field.keyboardType = .asciiCapable
            }
            alert.addAction(UIAlertAction(title: "Mit Strava verbinden", style: .default) { [weak alert] _ in
                let values = alert?.textFields?.map { ($0.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines) } ?? []
                guard values.count == 2, (Int(values[0]) ?? 0) > 0, !values[1].isEmpty,
                      values[1].allSatisfy({ $0.isASCII && !$0.isWhitespace }) else {
                    continuation.resume(throwing: StravaError.message("Prüfe Client ID und Client Secret."))
                    return
                }
                continuation.resume(returning: (values[0], values[1]))
            })
            alert.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { _ in
                continuation.resume(throwing: StravaError.cancelled)
            })
            controller.present(alert, animated: true)
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    @MainActor private func authorize(_ id: String) async throws -> String {
        let state = UUID().uuidString
        let url = StravaAPI.authorization(clientID: id, state: state)
        defer { auth = nil }
        let callback: URL = try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: StravaAPI.scheme) { url, error in
                if let url { continuation.resume(returning: url) }
                else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    continuation.resume(throwing: StravaError.cancelled)
                } else {
                    continuation.resume(throwing: StravaError.message("Die Strava-Anmeldung ist fehlgeschlagen."))
                }
            }
            auth = session
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = true
            if !session.start() {
                continuation.resume(throwing: StravaError.message("Die Strava-Anmeldung konnte nicht starten."))
            }
        }
        return try StravaAPI.authorizationCode(callback, state: state)
    }

    @MainActor private func confirm(_ athlete: String, uploading: Bool) async throws -> Bool {
        let controller = try presenter()
        return try await withCheckedThrowingContinuation { continuation in
            let alert = UIAlertController(title: uploading ? "Auf Strava hochladen?" : "Strava verbunden",
                message: uploading ? "Diese Fahrt samt Messwerten an \(athlete) senden? Die Sichtbarkeit richtet sich nach den Strava-Einstellungen."
                                   : "Verbunden mit \(athlete). Demos werden nie hochgeladen.",
                preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: uploading ? "Hochladen" : "OK", style: .default) { _ in
                continuation.resume(returning: true)
            })
            alert.addAction(UIAlertAction(title: "Zugang vom Gerät entfernen", style: .destructive) { _ in
                continuation.resume(returning: false)
            })
            if uploading {
                alert.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { _ in
                    continuation.resume(throwing: StravaError.cancelled)
                })
            }
            controller.present(alert, animated: true)
        }
    }
}
