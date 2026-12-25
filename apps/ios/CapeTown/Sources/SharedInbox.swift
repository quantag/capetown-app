// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import Foundation

/// Where something shared from another app waits on its way into a chat. The share extension writes it into a folder
/// that only the extension and the app can open; the app hands it to the page and deletes it. Nothing of it goes to
/// the server from here: it leaves the phone only as an end-to-end encrypted message, once the person picked a chat.
/// Used by the app and by the extension.
enum SharedInbox {
    static let group = "group.app.getcapetown"
    static let maxFiles = 10
    static let maxBytes = 100 * 1024 * 1024
    /// What nobody picked up in this time is thrown away.
    private static let maxAge: TimeInterval = 10 * 60

    struct File: Codable { var name: String; var type: String; var size: Int }
    struct Item: Codable { var at: Date; var text: String; var files: [File] }

    static var root: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("shared", isDirectory: true)
    }

    // MARK: The extension

    static func newFolder() -> URL? {
        guard let root else { return nil }
        // Only the newest thing waits.
        try? FileManager.default.removeItem(at: root)
        do {
            try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
            return root
        } catch { return nil }
    }

    static func fileURL(_ root: URL, _ index: Int) -> URL { root.appendingPathComponent("file-\(index)") }

    /// Written last: without it the folder counts as empty.
    static func finish(_ root: URL, _ item: Item) -> Bool {
        guard let data = try? JSONEncoder().encode(item) else { return false }
        return (try? data.write(to: root.appendingPathComponent("item.json"), options: [.atomic, .completeFileProtection])) != nil
    }

    // MARK: The app

    /// The item the page has been given already, so that asking twice does not send it twice.
    private static var given: Date?

    /// For the page, once per item.
    static func take() -> Item? {
        guard let item = waiting(), item.at != given else { return nil }
        given = item.at
        return item
    }

    /// A page that started anew has forgotten what it was given.
    static func pageStarted() { given = nil }

    static var hasNews: Bool { waiting().map { $0.at != given } ?? false }

    static func waiting() -> Item? {
        guard let root, let data = try? Data(contentsOf: root.appendingPathComponent("item.json")),
              let item = try? JSONDecoder().decode(Item.self, from: data) else { return nil }
        guard abs(item.at.timeIntervalSinceNow) < maxAge else { clear(); return nil }
        return item
    }

    /// A piece of a file for the page. 768 KiB is a multiple of three, so the pieces join without padding inside.
    static func read(_ index: Int, at offset: Int) -> String? {
        guard let root, let item = waiting(), item.files.indices.contains(index), offset >= 0, offset < item.files[index].size,
              let handle = try? FileHandle(forReadingFrom: fileURL(root, index)) else { return nil }
        defer { try? handle.close() }
        guard (try? handle.seek(toOffset: UInt64(offset))) != nil, let data = try? handle.read(upToCount: 768 * 1024) else { return nil }
        return data.base64EncodedString()
    }

    static func clear() {
        if let root { try? FileManager.default.removeItem(at: root) }
    }
}
