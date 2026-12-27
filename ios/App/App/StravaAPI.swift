import Foundation

enum StravaError: Error {
    case message(String)
    case reconnect
    case cancelled
}

struct StravaAccount: Codable {
    let clientID: String
    let secret: String
    let athlete: String
    let access: String
    let refresh: String
    let expires: Int
}

struct StravaUpload: Decodable {
    let id: Int64?
    let activity_id: Int64?
    let error: String?
}

// Only track the current ride in memory. An export during a pause and the final
// recording share a filename, even if they contain different measurements.
struct StravaSubmission {
    enum Action: Equatable {
        case upload, check(Int64), finished
    }

    private let name: String
    private let content: Int
    var pendingID: Int64?

    init(name: String, data: Data, pendingID: Int64?) {
        self.name = name
        content = data.hashValue
        self.pendingID = pendingID
    }

    func action(name: String, data: Data) throws -> Action {
        guard self.name == name else { return .upload }
        guard content == data.hashValue else {
            throw StravaError.message("Eine frühere Version ging bereits an Strava. Exportiere die vollständige Fahrt als FIT und prüfe dein Konto.")
        }
        if let pendingID { return .check(pendingID) }
        return .finished
    }
}

private final class NoStravaRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct StravaAPI {
    static let scheme = "de.floriangeiger.rolli"
    static let callback = scheme + "://localhost/strava"
    private let session: URLSession

    init(configuration: URLSessionConfiguration = .ephemeral) {
        session = URLSession(configuration: configuration, delegate: NoStravaRedirects(), delegateQueue: nil)
    }

    static func authorization(clientID: String, state: String) -> URL {
        var url = URLComponents(string: "https://www.strava.com/oauth/mobile/authorize")!
        url.queryItems = [
            URLQueryItem(name: "client_id", value: clientID),
            URLQueryItem(name: "redirect_uri", value: callback),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "approval_prompt", value: "force"),
            URLQueryItem(name: "scope", value: "activity:write"),
            URLQueryItem(name: "state", value: state)
        ]
        return url.url!
    }

    static func authorizationCode(_ url: URL, state: String) throws -> String {
        guard var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { throw StravaError.cancelled }
        let items = parts.queryItems ?? []
        parts.query = nil
        func value(_ key: String) -> String? {
            let matches = items.filter { $0.name == key }
            return matches.count == 1 ? matches.first?.value : nil
        }
        guard parts.string == callback, value("state") == state, !items.contains(where: { $0.name == "error" }),
              let code = value("code"), !code.isEmpty else { throw StravaError.cancelled }
        guard hasPermission(value("scope")) else {
            throw StravaError.message("Erlaube Rolli bei Strava das Hochladen von Aktivitäten.")
        }
        return code
    }

    private static func hasPermission(_ scopes: String?) -> Bool {
        scopes?.split(whereSeparator: { ", +".contains($0) }).contains("activity:write") == true
    }

    private struct Credentials: Decodable {
        struct Athlete: Decodable {
            let id: Int64
            let firstname: String?
            let lastname: String?
        }
        let athlete: Athlete?
        let access_token: String
        let refresh_token: String
        let expires_at: Int
        let scope: String?
    }

    func exchange(clientID: String, secret: String, code: String? = nil,
                  previous: StravaAccount? = nil) async throws -> StravaAccount {
        var form = URLComponents()
        var fields = ["client_id": clientID, "client_secret": secret]
        if let code {
            fields["grant_type"] = "authorization_code"
            fields["code"] = code
        } else if let previous {
            fields["grant_type"] = "refresh_token"
            fields["refresh_token"] = previous.refresh
        } else { throw StravaError.reconnect }
        form.queryItems = fields.map { URLQueryItem(name: $0.key, value: $0.value) }
        var request = URLRequest(url: URL(string: "https://www.strava.com/oauth/token")!, timeoutInterval: 20)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = form.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B").data(using: .utf8)
        let (data, status) = try await send(request)
        if [400, 401, 403].contains(status) {
            if previous != nil { throw StravaError.reconnect }
            throw StravaError.message("Strava hat die Anmeldung abgelehnt. Prüfe Client ID und Client Secret.")
        }
        guard status == 200, let token = try? JSONDecoder().decode(Credentials.self, from: data),
              !token.access_token.isEmpty, !token.refresh_token.isEmpty else {
            throw StravaError.message("Strava hat keine gültige Anmeldung zurückgegeben.")
        }
        if token.scope != nil && !Self.hasPermission(token.scope) { throw StravaError.reconnect }
        var name = previous?.athlete ?? "Strava"
        if let athlete = token.athlete {
            let parts = [athlete.firstname, athlete.lastname].compactMap { $0 }.joined(separator: " ")
            name = parts.isEmpty ? "Strava #\(athlete.id)" : parts
        }
        return StravaAccount(clientID: clientID, secret: secret, athlete: name, access: token.access_token,
                             refresh: token.refresh_token, expires: token.expires_at)
    }

    func upload(_ file: Data, name: String, token: String) async throws -> StravaUpload {
        let boundary = "Rolli-" + UUID().uuidString
        var body = Data()
        for (field, value) in [("data_type", "fit"), ("trainer", "1"), ("external_id", name)] {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(field)\"\r\n\r\n\(value)\r\n".utf8))
        }
        body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(name)\"\r\nContent-Type: application/octet-stream\r\n\r\n".utf8))
        body.append(file)
        body.append(Data("\r\n--\(boundary)--\r\n".utf8))
        var request = URLRequest(url: URL(string: "https://www.strava.com/api/v3/uploads")!, timeoutInterval: 30)
        request.httpMethod = "POST"
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        return try await perform(request, token: token)
    }

    func status(_ id: Int64, token: String) async throws -> StravaUpload {
        let url = URL(string: "https://www.strava.com/api/v3/uploads/\(id)")!
        return try await perform(URLRequest(url: url, timeoutInterval: 10), token: token)
    }

    private func perform(_ request: URLRequest, token: String) async throws -> StravaUpload {
        var request = request
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        let (data, status) = try await send(request)
        if status == 401 || status == 403 { throw StravaError.reconnect }
        let result = try? JSONDecoder().decode(StravaUpload.self, from: data)
        if let error = result?.error, !error.isEmpty {
            throw StravaError.message(error.localizedCaseInsensitiveContains("duplicate")
                ? "Diese Fahrt ist laut Strava bereits vorhanden." : "Strava konnte diese FIT-Datei nicht verarbeiten.")
        }
        guard (200...299).contains(status), let result, (result.id ?? 0) > 0 || (result.activity_id ?? 0) > 0 else {
            throw StravaError.message("Upload nicht bestätigt. Prüfe vor einem neuen Versuch dein Strava-Konto.")
        }
        return result
    }

    private func send(_ request: URLRequest) async throws -> (Data, Int) {
        let (data, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 429 { throw StravaError.message("Stravas Anfragelimit ist erreicht. Versuche es später erneut.") }
        return (data, status)
    }
}
