// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import Foundation

/// Where a file waits between "Save" in a chat and the system's share sheet. The page decrypts the file and
/// hands it over as a download; it is kept only until the sheet closes, and the folder is emptied at every start.
enum Downloads {
    private static var root: URL { FileManager.default.temporaryDirectory.appendingPathComponent("downloads", isDirectory: true) }

    static func clear() {
        try? FileManager.default.removeItem(at: root)
    }

    /// A fresh place for one file. The name comes from the page, so only its last part is used.
    static func place(for suggested: String) -> URL? {
        let dir = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
        } catch {
            return nil
        }
        var name = (suggested as NSString).lastPathComponent.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty || name == "." || name == ".." { name = "file" }
        return dir.appendingPathComponent(name, isDirectory: false)
    }

    static func remove(_ file: URL) {
        try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
    }
}
