import Foundation

// URLProtocol handles every request locally. No credentials or Strava account needed.
private final class Stub: URLProtocol {
    static var reply: (URLRequest) -> (Int, String) = { _ in fatalError("Unexpected request") }
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        let (status, json) = Self.reply(request)
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
        client!.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client!.urlProtocol(self, didLoad: Data(json.utf8))
        client!.urlProtocolDidFinishLoading(self)
    }

    static func body(_ request: URLRequest) -> Data {
        if let data = request.httpBody { return data }
        let stream = request.httpBodyStream!
        stream.open()
        defer { stream.close() }
        var data = Data()
        var bytes = [UInt8](repeating: 0, count: 512)
        while true {
            let count = stream.read(&bytes, maxLength: 512)
            if count <= 0 { return data }
            data.append(bytes, count: count)
        }
    }
}

@main
struct StravaAPITest {
    static func main() async throws {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [Stub.self]
        let api = StravaAPI(configuration: configuration)
        let callback = StravaAPI.callback + "?state=test&code=ok&scope=read,activity%3Awrite"
        let code = try StravaAPI.authorizationCode(URL(string: callback)!, state: "test")
        precondition(code == "ok")
        for invalid in [callback + "&state=test", callback + "&error=access_denied",
                        callback.replacingOccurrences(of: "localhost", with: "example.com"),
                        callback.replacingOccurrences(of: "write", with: "read"),
                        callback.replacingOccurrences(of: "state=test", with: "state=wrong")] {
            precondition((try? StravaAPI.authorizationCode(URL(string: invalid)!, state: "test")) == nil)
        }

        Stub.reply = { request in
            precondition(request.url?.absoluteString == "https://www.strava.com/oauth/token")
            let body = String(decoding: Stub.body(request), as: UTF8.self)
            precondition(body.contains("grant_type=authorization_code") && body.contains("client_secret=a%2Bb%26c"))
            return (200, #"{"access_token":"a","refresh_token":"b","expires_at":1,"athlete":{"id":12,"firstname":"Anna"}}"#)
        }
        let old = try await api.exchange(clientID: "123", secret: "a+b&c", code: code)
        Stub.reply = { request in
            let body = String(decoding: Stub.body(request), as: UTF8.self)
            precondition(body.contains("grant_type=refresh_token") && body.contains("refresh_token=b"))
            return (200, #"{"access_token":"new","refresh_token":"rotated","expires_at":2000000000}"#)
        }
        let fresh = try await api.exchange(clientID: old.clientID, secret: old.secret, previous: old)
        precondition(fresh.refresh == "rotated" && fresh.athlete == "Anna")

        let bytes = Data([0, 3, 251, 255, 0])
        Stub.reply = { request in
            precondition(request.url?.absoluteString == "https://www.strava.com/api/v3/uploads")
            precondition(request.value(forHTTPHeaderField: "Authorization") == "Bearer new")
            let data = Stub.body(request)
            precondition(data.range(of: bytes) != nil)
            let form = String(decoding: data, as: UTF8.self)
            precondition(form.contains("name=\"trainer\"\r\n\r\n1") && form.contains("name=\"data_type\"\r\n\r\nfit"))
            return (201, #"{"id":123,"activity_id":null,"error":null}"#)
        }
        let pending = try await api.upload(bytes, name: "test.fit", token: fresh.access)
        precondition(pending.activity_id == nil)
        Stub.reply = { request in
            precondition(request.url?.path == "/api/v3/uploads/123" && request.httpMethod == "GET")
            return (200, #"{"id":123,"activity_id":345}"#)
        }
        let done = try await api.status(pending.id!, token: fresh.access)
        precondition(done.activity_id == 345)
        for response in [(401, "{}"), (429, "{}"), (200, #"{"id":123,"error":"duplicate"}"#), (200, "{}")] {
            Stub.reply = { _ in response }
            let result = try? await api.status(123, token: fresh.access)
            precondition(result == nil)
        }
        var submission = StravaSubmission(name: "ride.fit", data: bytes, pendingID: 123)
        let check = try submission.action(name: "ride.fit", data: bytes)
        precondition(check == .check(123))
        submission.pendingID = nil
        let finished = try submission.action(name: "ride.fit", data: bytes)
        let next = try submission.action(name: "next.fit", data: bytes)
        precondition(finished == .finished && next == .upload)
        precondition((try? submission.action(name: "ride.fit", data: bytes + Data([5]))) == nil)
        print("Strava OAuth, refresh, upload, status and resumed ride checks passed")
    }
}
