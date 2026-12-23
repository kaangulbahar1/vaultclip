import CryptoKit
import Foundation
import Security

/// The computer this phone is connected to: where it can be, and the token it gave us.
struct Computer: Codable, Equatable, Sendable {
    /// "192.168.1.4:47830", the likeliest first. Routers hand out new numbers; the .local name stays.
    var hosts: [String]
    var token: String
}

/// What the code on the computer's screen says: an address in this network and a one-time code.
struct PairingCode: Equatable, Sendable {
    let host: String
    let code: String

    /// `http://192.168.1.4:47830/#ABCD2345`
    init?(scanned text: String) {
        guard let url = URLComponents(string: text), url.scheme == "http", let name = url.host, let code = url.fragment else { return nil }
        self.init(address: url.port.map { "\(name):\($0)" } ?? name, code: code)
    }

    /// Typed by hand: "192.168.1.4:47830" and the code.
    init?(address: String, code: String) {
        var host = address.trimmingCharacters(in: .whitespaces).lowercased()
        if host.hasPrefix("http://") { host.removeFirst(7) }
        if host.hasSuffix("/") { host.removeLast() }
        if !host.contains(":") { host += ":47830" }
        let code = code.uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
        guard code.count == 8, Self.isAtHome(host) else { return nil }
        self.host = host
        self.code = code
    }

    /// Only addresses inside a private network: a code from somewhere else must not send this phone out.
    static func isAtHome(_ host: String) -> Bool {
        let parts = host.split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count == 2, UInt16(parts[1]) != nil else { return false }
        let name = parts[0]
        if name.wholeMatch(of: /[a-z0-9-]{1,63}\.local/) != nil { return true }
        let numbers = name.split(separator: ".", omittingEmptySubsequences: false).compactMap { UInt8($0) }
        guard numbers.count == 4, name.split(separator: ".").count == 4 else { return false }
        switch (numbers[0], numbers[1]) {
        case (10, _), (127, _), (192, 168), (169, 254), (172, 16...31), (100, 64...127): return true
        default: return false
        }
    }
}

/// Kept in the keychain, where the share sheet's extension can read it too.
enum ComputerStore {
    private static let group = "group.com.vaultclip.phone"
    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "computer", kSecAttrAccessGroup as String: group]
    }

    static func load() -> Computer? {
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query.merging([kSecReturnData as String: true]) { $1 } as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(Computer.self, from: data)
    }

    static func save(_ computer: Computer) {
        guard let data = try? JSONEncoder().encode(computer) else { return }
        clear()
        let item = query.merging([
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]) { $1 }
        SecItemAdd(item as CFDictionary, nil)
    }

    static func clear() {
        SecItemDelete(query as CFDictionary)
    }
}

/// Links shared while the computer was off. They go out the next time it is found.
enum Outbox {
    private static let key = "outbox"
    private static var defaults: UserDefaults? { UserDefaults(suiteName: "group.com.vaultclip.phone") }

    static var links: [String] {
        get { defaults?.stringArray(forKey: key) ?? [] }
        set { defaults?.set(Array(newValue.suffix(100)), forKey: key) }
    }

    static func keep(_ link: String) {
        if !links.contains(link) { links.append(link) }
    }

    static func remove(_ link: String) {
        links.removeAll { $0 == link }
    }
}

enum ComputerError: Error, Equatable {
    case unreachable
    case notPaired
    case wrongCode
    case expired
    case slowDown
    /// The computer's own words, in its language.
    case said(String)
}

enum ComputerClient {
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.waitsForConnectivity = false
        config.timeoutIntervalForResource = 60 * 60
        return URLSession(configuration: config)
    }()

    static func base(_ host: String) -> URL { URL(string: "http://\(host)")! }

    static func request(_ host: String, _ path: String, token: String? = nil, body: [String: String]? = nil, timeout: TimeInterval = 8) -> URLRequest {
        var request = URLRequest(url: URL(string: "http://\(host)\(path)")!, timeoutInterval: timeout)
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try? JSONEncoder().encode(body)
        }
        return request
    }

    private struct Answer: Decodable {
        var status = 0
        var ok: Bool?
        var app: String?
        var known: Bool?
        var proof: String?
        var token: String?
        var hosts: [String]?
        var reason: String?
        var error: String?

        private enum CodingKeys: CodingKey { case ok, app, known, proof, token, hosts, reason, error }
    }

    private static func ask(_ request: URLRequest) async throws -> Answer {
        guard let (data, response) = try? await session.data(for: request), let http = response as? HTTPURLResponse else { throw ComputerError.unreachable }
        if http.statusCode == 401 { throw ComputerError.notPaired }
        // Something else answers at this address (a router's page, another program).
        guard var answer = try? JSONDecoder().decode(Answer.self, from: data) else { throw ComputerError.unreachable }
        answer.status = http.statusCode
        return answer
    }

    static func pair(_ code: PairingCode, name: String) async throws -> Computer {
        let answer = try await ask(request(code.host, "/api/pair", body: ["code": code.code, "name": name]))
        if answer.ok == true, let token = answer.token {
            return Computer(hosts: ordered(first: code.host, answer.hosts ?? []), token: token)
        }
        switch answer.reason {
        case "expired": throw ComputerError.expired
        case "slow_down": throw ComputerError.slowDown
        default: throw ComputerError.wrongCode
        }
    }

    /// Our computer, or something else that has its address on this network? It signs our question with what only
    /// it knows about our token, so the token itself is never shown to a stranger.
    private static func recognise(_ host: String, token: String) async throws {
        func hex(_ bytes: some Sequence<UInt8>) -> String { bytes.map { String(format: "%02x", $0) }.joined() }
        let hash = hex(SHA256.hash(data: Data(token.utf8)))
        let id = hex(SHA256.hash(data: Data(hash.utf8))).prefix(16)
        let nonce = hex((0..<16).map { _ in UInt8.random(in: .min ... .max) })
        let answer = try await ask(request(host, "/api/hello?id=\(id)&nonce=\(nonce)", timeout: 5))
        guard answer.status == 200, answer.app == "VaultClip" else { throw ComputerError.unreachable }
        if answer.known == false { throw ComputerError.notPaired }
        guard answer.proof == hex(HMAC<SHA256>.authenticationCode(for: Data(nonce.utf8), using: SymmetricKey(data: Data(hash.utf8)))) else { throw ComputerError.unreachable }
    }

    /// Asks all known addresses at once; the first that knows this phone is the computer.
    static func find(_ computer: Computer) async throws -> (host: String, computer: Computer) {
        try await withThrowingTaskGroup(of: (String, Result<Answer, ComputerError>).self) { group in
            for host in computer.hosts where PairingCode.isAtHome(host) {
                group.addTask {
                    do {
                        try await recognise(host, token: computer.token)
                        return (host, .success(try await ask(request(host, "/api/me", token: computer.token, timeout: 5))))
                    } catch let error as ComputerError {
                        return (host, .failure(error))
                    }
                }
            }
            var refused = false
            for try await (host, result) in group {
                switch result {
                case .success(let me):
                    group.cancelAll()
                    return (host, Computer(hosts: ordered(first: host, me.hosts ?? computer.hosts), token: computer.token))
                case .failure(let error):
                    refused = refused || error == .notPaired
                }
            }
            throw refused ? ComputerError.notPaired : ComputerError.unreachable
        }
    }

    static func send(_ link: String, to host: String, token: String) async throws {
        let answer = try await ask(request(host, "/api/send", token: token, body: ["url": link], timeout: 12))
        if answer.ok == true { return }
        // Too many at once, or trouble on the computer: the link is fine and can go later.
        if answer.status == 429 || answer.status >= 500 { throw ComputerError.unreachable }
        throw ComputerError.said(answer.error ?? "")
    }

    /// The clip's file, in a temporary place under its own name.
    static func download(_ id: String, name: String, ext: String, from host: String, token: String) async throws -> URL {
        let request = request(host, "/api/media/\(id)?download", token: token, timeout: 60)
        guard let (file, response) = try? await session.download(for: request), (response as? HTTPURLResponse)?.statusCode == 200 else { throw ComputerError.unreachable }
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var clean = String(name.components(separatedBy: CharacterSet(charactersIn: "/\\:*?\"<>|\n\r")).joined(separator: " ").prefix(80))
        // A file name holds 255 bytes; one emoji can be 25 of them.
        while clean.utf8.count > 200 { clean.removeLast() }
        clean = clean.trimmingCharacters(in: .whitespaces)
        let target = folder.appending(path: "\(clean.isEmpty ? "video" : clean).\(ext)")
        try FileManager.default.moveItem(at: file, to: target)
        return target
    }

    private static func ordered(first: String, _ rest: [String]) -> [String] {
        [first] + rest.filter { $0 != first && PairingCode.isAtHome($0) }
    }
}
