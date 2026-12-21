import Foundation

/// Yalnız uygulama grubundaki bu dizin okunur. Dosyanın kaynak adı, yolu veya gönderen uygulama saklanmaz.
struct ShareInbox {
    let file: URL
    let id: String
    let mime: String
    let size: Int
    let expiresAt: Int64

    static let lifetime: Int64 = 600_000

    static let pdfLimit = 50 * 1024 * 1024
    static let photoLimit = 15 * 1024 * 1024
    static var now: Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

    enum Failure: Error { case invalid, unavailable }

    static func folder() throws -> URL {
        guard let group = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: "group.app.cortexplus.mobile"
        ) else { throw Failure.unavailable }
        let url = group.appendingPathComponent("Library/Caches/CortexShare", isDirectory: true)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true,
            attributes: [.protectionKey: FileProtectionType.complete])
        return url
    }

    static func pending() throws -> ShareInbox? {
        let fm = FileManager.default
        let files = try fm.contentsOfDirectory(at: folder(), includingPropertiesForKeys: [.fileSizeKey],
            options: [.skipsHiddenFiles]).sorted { $0.lastPathComponent > $1.lastPathComponent }
        var current: ShareInbox?
        for url in files {
            let parts = url.lastPathComponent.split(separator: ".")
            let types = ["pdf": "application/pdf", "jpg": "image/jpeg"]
            guard current == nil, parts.count == 3,
                let created = Int64(parts[0]), (0..<lifetime).contains(now - created),
                let uuid = UUID(uuidString: String(parts[1])), let type = types[url.pathExtension],
                let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 0,
                size <= (type == "application/pdf" ? pdfLimit : photoLimit)
            else {
                try? fm.removeItem(at: url)
                continue
            }
            current = ShareInbox(file: url, id: uuid.uuidString, mime: type, size: size, expiresAt: created + lifetime)
        }
        return current
    }
}
