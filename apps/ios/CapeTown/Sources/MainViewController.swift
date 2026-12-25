// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import Network
import UIKit
import UserNotifications
import WebKit

/// The whole screen: the CapeTown site in a web view, and the native parts around it.
///
/// Rules this screen keeps (the same ones the Windows program keeps):
/// - It shows one site and nothing else. Any other address opens in the person's browser.
/// - The page can ask the program for exactly what is listed in `Bridge` below, and
///   only the site's own top page can ask. Besides that the program reads two things from the page, both of
///   which a browser shows on a tab anyway: its title (for the unread number) and its theme colour.
/// - Only the site's own top page may use the camera and the microphone; frames from elsewhere get nothing.
final class MainViewController: UIViewController {
    /// One screen for the life of the program: a call may start it in the background, before there is a window.
    static let shared = MainViewController()

    private var web: WKWebView!
    private let offline = OfflineView()
    private var watching: [NSKeyValueObservation] = []
    private let network = NWPathMonitor()
    private var shownOnce = false
    private var barStyle: UIStatusBarStyle = .lightContent
    private var saving: [ObjectIdentifier: URL] = [:]
    private let google = GoogleSignIn()

    override var preferredStatusBarStyle: UIStatusBarStyle { barStyle }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Site.background

        let setup = WKWebViewConfiguration()
        // Keys and messages live in the page's storage inside the app, as in a browser. Naming the site as the
        // app's own domain (WKAppBoundDomains in Info.plist) keeps the web view on it and gives the page its
        // service worker, so the app opens with no connection too.
        setup.websiteDataStore = .default()
        setup.limitsNavigationsToAppBoundDomains = true
        setup.allowsInlineMediaPlayback = true
        setup.allowsPictureInPictureMediaPlayback = true
        // Voice of the other side in a call, and message sounds, start without a tap.
        setup.mediaTypesRequiringUserActionForPlayback = []
        setup.applicationNameForUserAgent = "Mobile/15E148 CapeTownApp/\(Site.version)"
        setup.preferences.javaScriptCanOpenWindowsAutomatically = false
        setup.preferences.isFraudulentWebsiteWarningEnabled = true
        setup.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: Bridge.name)
        setup.userContentController.addUserScript(WKUserScript(source: Site.startScript, injectionTime: .atDocumentStart, forMainFrameOnly: false))

        web = WKWebView(frame: view.bounds, configuration: setup)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = Site.background
        web.underPageBackgroundColor = Site.background
        web.allowsLinkPreview = false
        web.allowsBackForwardNavigationGestures = false
        // The page lays itself out to the edges of the screen and keeps clear of the notch by itself.
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        #if DEBUG
        web.isInspectable = true
        #endif
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)

        offline.isHidden = true
        offline.onRetry = { [weak self] in self?.openSite() }
        offline.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(offline)

        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.topAnchor), web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor), web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            offline.topAnchor.constraint(equalTo: view.topAnchor), offline.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            offline.leadingAnchor.constraint(equalTo: view.leadingAnchor), offline.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])

        watching.append(web.observe(\.title, options: [.new]) { [weak self] web, _ in self?.showUnread(from: web.title) })
        watching.append(web.observe(\.themeColor, options: [.initial, .new]) { [weak self] web, _ in self?.paint(web.themeColor) })

        network.pathUpdateHandler = { [weak self] path in
            guard path.status == .satisfied else { return }
            DispatchQueue.main.async {
                guard let self, !self.offline.isHidden else { return }
                self.openSite()
            }
        }
        network.start(queue: DispatchQueue(label: "capetown.network"))

        SelfTest.arm()
        openSite()
    }

    deinit { network.cancel() }

    private func openSite() {
        if let here = web.url, Site.isOurs(here) { web.reload() } else { web.load(URLRequest(url: Site.home)) }
    }

    // MARK: What the program reads from the page

    /// The site puts the number of unread messages in front of its title: "(3) CapeTown v1.70".
    private func showUnread(from title: String?) {
        var count = 0
        if let title, title.hasPrefix("("), let end = title.firstIndex(of: ")") {
            count = Int(title[title.index(after: title.startIndex)..<end]) ?? 0
        }
        // The number on the icon shows only once the person has allowed notifications; until then this does nothing.
        UNUserNotificationCenter.current().setBadgeCount(max(0, count)) { _ in }
    }

    /// The area around the page (behind the clock, at the bottom edge) takes the page's own colour.
    private func paint(_ colour: UIColor?) {
        let colour = colour ?? Site.background
        view.backgroundColor = colour
        web.underPageBackgroundColor = colour
        var white: CGFloat = 0
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        if colour.getRed(&r, green: &g, blue: &b, alpha: &a) { white = 0.299 * r + 0.587 * g + 0.114 * b }
        barStyle = white > 0.6 ? .darkContent : .lightContent
        setNeedsStatusBarAppearanceUpdate()
    }

    // MARK: Helpers

    private func openOutside(_ url: URL) {
        UIApplication.shared.open(url, options: [:], completionHandler: nil)
    }

    private func ask(_ make: (UIAlertController) -> Void, title: String? = nil, message: String, ifNotShown: () -> Void) {
        // A page that is not on the screen cannot put up a dialog.
        guard presentedViewController == nil, view.window != nil else { ifNotShown(); return }
        let box = UIAlertController(title: title, message: message, preferredStyle: .alert)
        make(box)
        present(box, animated: true)
    }

    private func share(_ file: URL) {
        guard presentedViewController == nil else { Downloads.remove(file); return }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, _, _, _ in Downloads.remove(file) }
        if let pop = sheet.popoverPresentationController {
            pop.sourceView = view
            pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
            pop.permittedArrowDirections = []
        }
        present(sheet, animated: true)
    }
}

// MARK: - Where the page may go

extension MainViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url, let scheme = url.scheme?.lowercased() else { decisionHandler(.cancel); return }

        // "Save" on a file in a chat: the page hands the decrypted file over as a download.
        if navigationAction.shouldPerformDownload {
            decisionHandler(scheme == "blob" || scheme == "data" || Site.isOurs(url) ? .download : .cancel)
            return
        }

        // Frames inside the page (Google's sign-in button is one) load as in a browser, over https only.
        if let frame = navigationAction.targetFrame, !frame.isMainFrame {
            decisionHandler(["https", "about", "blob", "data"].contains(scheme) ? .allow : .cancel)
            return
        }

        // A link that asks for a new window: the site's own pages open here, the rest is handled where the
        // new window would be made (createWebViewWith below).
        if navigationAction.targetFrame == nil {
            decisionHandler(.allow)
            return
        }

        if Site.isOurs(url) || scheme == "about" || scheme == "blob" {
            decisionHandler(.allow)
        } else if scheme == "https" || scheme == "http" {
            decisionHandler(.cancel)
            if navigationAction.navigationType == .linkActivated { openOutside(url) }
        } else if ["mailto", "tel", "sms", "facetime", "maps"].contains(scheme) {
            decisionHandler(.cancel)
            if navigationAction.navigationType == .linkActivated { openOutside(url) }
        } else {
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        // Something the web view cannot show (an archive, a document) is saved instead of shown as an error.
        decisionHandler(navigationResponse.canShowMIMEType || !navigationResponse.isForMainFrame ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        shownOnce = true
        offline.isHidden = true
        SelfTest.pageLoaded(webView)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        loadFailed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        loadFailed(error)
    }

    private func loadFailed(_ error: Error) {
        let e = error as NSError
        // Not failures: a load that was replaced by another one, and a load that turned into a download.
        if e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled { return }
        if e.domain == "WebKitErrorDomain" && (e.code == 102 || e.code == 204) { return }
        SelfTest.failed("load: \(e.domain) \(e.code) \(e.localizedDescription)")
        // A page that is already on the screen stays; the site itself shows that it is offline.
        if !shownOnce || web.url == nil { offline.isHidden = false }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // iOS may stop the page's process to free memory while the app is in the background.
        PageEvents.shared.pageGone()
        Calls.shared.pageGone()
        openSite()
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        // A new page: the old one's open question is answered no more, and a call that ran in it is over.
        PageEvents.shared.pageGone()
        Calls.shared.pageGone()
        SharedInbox.pageStarted()
    }
}

// MARK: - What the page may ask for

extension MainViewController: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = navigationAction.request.url else { return nil }
        if Site.isOurs(url) {
            webView.load(URLRequest(url: url))
        } else if url.host?.lowercased() == "accounts.google.com" {
            // Google does not sign people in inside an app's web view. The page reaches this only when the
            // server has no Google client for the app yet; otherwise it asks for the system sheet (Bridge).
            ask({ $0.addAction(UIAlertAction(title: "OK", style: .default)) }, title: "Not switched on yet", message: "Signing in with Google is not switched on for the app yet.", ifNotShown: {})
        } else if let scheme = url.scheme?.lowercased(), ["https", "http", "mailto", "tel"].contains(scheme) {
            openOutside(url)
        }
        return nil
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        // iOS asks the person once for the camera and once for the microphone; the site is not asked about again.
        let ours = frame.isMainFrame && origin.protocol == "https" && origin.host.lowercased() == Site.host && (origin.port == 0 || origin.port == 443)
        decisionHandler(ours ? .grant : .deny)
    }

    func webView(_ webView: WKWebView, requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(.deny)
    }

    // The page's own small dialogs ("Remove this passkey?"). Without these a web view answers "no" to all of them.

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard frame.isMainFrame else { completionHandler(); return }
        ask({ $0.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() }) }, message: message, ifNotShown: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard frame.isMainFrame else { completionHandler(false); return }
        ask({
            $0.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
            $0.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        }, message: message, ifNotShown: { completionHandler(false) })
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        guard frame.isMainFrame else { completionHandler(nil); return }
        ask({ box in
            box.addTextField { $0.text = defaultText }
            box.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
            box.addAction(UIAlertAction(title: "OK", style: .default) { [weak box] _ in completionHandler(box?.textFields?.first?.text ?? "") })
        }, message: prompt, ifNotShown: { completionHandler(nil) })
    }
}

// MARK: - Files saved out of a chat

extension MainViewController: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let place = Downloads.place(for: suggestedFilename)
        if let place { saving[ObjectIdentifier(download)] = place }
        completionHandler(place)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = saving.removeValue(forKey: ObjectIdentifier(download)) else { return }
        share(file)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let file = saving.removeValue(forKey: ObjectIdentifier(download)) { Downloads.remove(file) }
    }
}

// MARK: - What the page may ask the program to do

/// The whole channel from the page to the program. The page calls
/// `window.webkit.messageHandlers.capetown.postMessage({ t: ... })` and gets an answer back as a promise.
/// The program never calls into the page and never sends it anything it did not ask for: what happens on the phone's
/// side waits until the page asks `next`.
///
/// - `{ t: "hello" }` answers `{ platform, version, can: [...] }`: what this build of the app can do.
/// - `{ t: "google", clientId }` opens the system sign-in sheet for Google and answers `{ credential }`
///   (Google's ID token, for the page to send to the server), or `{ cancelled: true }`, or fails with words
///   for the person.
/// - `{ t: "next" }` is answered when something happens: `{ e: "wake" | "answer" | "end" | "mute", callId, on }`
///   from the phone's call screen, `{ e: "shared" }` when another app shared something.
/// - `{ t: "push", prompt }` answers `{ state: "on" | "off" | "ask", alert, voip }`: this phone's push addresses.
/// - `{ t: "call", state: "ring" | "joined" | "over" | "mute", callId, name, video, on }` keeps the call screen right.
/// - `{ t: "share" }`, `{ t: "share-read", file, at }`, `{ t: "share-done" }`: what another app shared, in pieces.
enum Bridge {
    static let name = "capetown"
    static let can = ["google", "push", "calls", "share"]
}

extension MainViewController: WKScriptMessageHandlerWithReply {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        // Only the site's own top page is answered: not a frame, and not a page from anywhere else.
        let from = message.frameInfo
        let origin = from.securityOrigin
        guard from.isMainFrame, origin.protocol == "https", origin.host.lowercased() == Site.host, origin.port == 0 || origin.port == 443,
              let body = message.body as? [String: Any], let kind = body["t"] as? String else {
            replyHandler(nil, "refused")
            return
        }
        switch kind {
        case "hello":
            replyHandler(["platform": "ios", "version": Site.version, "can": Bridge.can], nil)
        case "google":
            guard let clientID = body["clientId"] as? String, let window = view.window else {
                replyHandler(nil, "Google sign-in is not set up for the app.")
                return
            }
            google.start(clientID: clientID, in: window) { outcome in
                switch outcome {
                case .token(let token): replyHandler(["credential": token], nil)
                case .cancelled: replyHandler(["cancelled": true], nil)
                case .failed(let why): replyHandler(nil, why)
                }
            }
        case "next":
            PageEvents.shared.next(replyHandler)
        case "push":
            Push.shared.state(prompt: body["prompt"] as? Bool ?? false) { replyHandler($0, nil) }
        case "call":
            guard let state = body["state"] as? String, let id = (body["callId"] as? String).flatMap(UUID.init(uuidString:)) else { replyHandler(nil, "refused"); return }
            Calls.shared.fromPage(state, id, name: String((body["name"] as? String ?? "").prefix(80)), video: body["video"] as? Bool ?? false, on: body["on"] as? Bool ?? false)
            replyHandler(true, nil)
        case "share":
            guard let item = SharedInbox.take() else { replyHandler(NSNull(), nil); return }
            replyHandler(["text": item.text, "files": item.files.map { ["name": $0.name, "type": $0.type, "size": $0.size] as [String: Any] }] as [String: Any], nil)
        case "share-read":
            guard let index = body["file"] as? Int, let at = body["at"] as? Int, let piece = SharedInbox.read(index, at: at) else { replyHandler(nil, "refused"); return }
            replyHandler(piece, nil)
        case "share-done":
            SharedInbox.clear()
            replyHandler(true, nil)
        default:
            replyHandler(nil, "unknown request")
        }
    }
}
