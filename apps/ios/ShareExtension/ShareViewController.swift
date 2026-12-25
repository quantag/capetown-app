// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import UIKit
import UniformTypeIdentifiers

/// "CapeTown" in the share sheet of other apps. It puts what is shared into the folder it has in common with the app
/// (SharedInbox) and opens the app, where the person picks the chat. It has no network code and no keys.
final class ShareViewController: UIViewController {
    private let heading = UILabel()
    private let note = UILabel()
    private lazy var openButton = button("Choose a chat", #selector(openApp))
    private lazy var closeButton = button("Close", #selector(finish))

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        heading.text = "CapeTown"
        heading.font = .preferredFont(forTextStyle: .headline)
        note.text = "Getting it ready…"
        note.font = .preferredFont(forTextStyle: .body)
        note.textColor = .secondaryLabel
        note.numberOfLines = 0
        note.textAlignment = .center
        openButton.isHidden = true
        let stack = UIStackView(arrangedSubviews: [heading, note, openButton, closeButton])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
        ])
        Task { await collect() }
    }

    private func button(_ title: String, _ action: Selector) -> UIButton {
        let b = UIButton(type: .system)
        b.setTitle(title, for: .normal)
        b.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        b.addTarget(self, action: action, for: .touchUpInside)
        return b
    }

    private func collect() async {
        guard let root = SharedInbox.newFolder() else { note.text = "Could not pass this to CapeTown."; return }
        var texts: [String] = [], files: [SharedInbox.File] = [], total = 0, tooMuch = false
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        for provider in items.flatMap({ $0.attachments ?? [] }) {
            // A link and a text are words; everything else, also a file on disk, is a file.
            if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier), !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                if let url = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL { texts.append(url.absoluteString) }
            } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier), !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                if let text = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String { texts.append(text) }
            } else if let type = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .data) == true }) {
                guard files.count < SharedInbox.maxFiles else { tooMuch = true; continue }
                let index = files.count
                if let file = await copy(provider, type, to: SharedInbox.fileURL(root, index), room: SharedInbox.maxBytes - total) {
                    files.append(file)
                    total += file.size
                } else { tooMuch = true }
            }
        }
        var said: [String] = []
        for t in texts.map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) }) where !t.isEmpty && !said.contains(where: { $0.contains(t) }) { said.append(t) }
        let item = SharedInbox.Item(at: Date(), text: String(said.joined(separator: "\n").prefix(4000)), files: files)
        guard !item.text.isEmpty || !files.isEmpty, SharedInbox.finish(root, item) else {
            SharedInbox.clear()
            note.text = tooMuch ? "This is too large to share to CapeTown (100 MB at most)." : "CapeTown cannot take this."
            return
        }
        note.text = tooMuch ? "Not everything fits: up to 10 files and 100 MB at once." : "Ready. Pick the chat in CapeTown."
        openButton.isHidden = false
        if !tooMuch { openApp() }
    }

    private func copy(_ provider: NSItemProvider, _ type: String, to place: URL, room: Int) async -> SharedInbox.File? {
        await withCheckedContinuation { done in
            provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
                // The file is there only until this closure returns.
                guard let url, let size = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.size] as? Int, size > 0, size <= room,
                      (try? FileManager.default.copyItem(at: url, to: place)) != nil else { done.resume(returning: nil); return }
                try? FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: place.path)
                let name = String(url.lastPathComponent.prefix(200))
                done.resume(returning: SharedInbox.File(name: name, type: UTType(type)?.preferredMIMEType ?? "application/octet-stream", size: size))
            }
        }
    }

    /// iOS gives a share extension no documented way to open its app. The usual one goes through the application
    /// object up the responder chain; where iOS refuses, the person opens CapeTown by hand and finds the item waiting.
    @objc private func openApp() {
        let url = URL(string: "capetown://shared")!
        var next: UIResponder? = self
        while let r = next {
            if let app = r as? UIApplication {
                app.open(url, options: [:]) { [weak self] ok in
                    if ok { self?.finish() } else { self?.note.text = "Ready. Open CapeTown to pick the chat." }
                }
                return
            }
            next = r.next
        }
        note.text = "Ready. Open CapeTown to pick the chat."
        openButton.isHidden = true
    }

    @objc private func finish() { extensionContext?.completeRequest(returningItems: nil) }
}
