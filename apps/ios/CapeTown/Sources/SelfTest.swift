// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import Foundation
import WebKit

/// Started with "-selftest": the check the build machine runs in an iPhone simulator. It opens the site as
/// the app does, asks the page what works inside this window, prints the answers as one line and quits.
/// It signs in nowhere and changes nothing.
enum SelfTest {
    /// "-selftest-signin" goes one step further: it asks for the Google sign-in sheet as the page would, with
    /// a client ID that belongs to nobody, so that the build machine's picture shows the system sheet coming up.
    static let signIn = ProcessInfo.processInfo.arguments.contains("-selftest-signin")
    static let requested = signIn || ProcessInfo.processInfo.arguments.contains("-selftest")
    private static var started = false

    private static let questions = """
    const out = {
      href: location.href, title: document.title, agent: navigator.userAgent,
      app: window.capetownApp || null, standalone: navigator.standalone === true,
      wasm: typeof WebAssembly === 'object', crypto: !!(window.crypto && crypto.subtle),
      indexedDB: typeof indexedDB === 'object', serviceWorker: 'serviceWorker' in navigator,
      webPush: 'PushManager' in window, notifications: typeof Notification !== 'undefined',
      camera: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
      calls: typeof RTCPeerConnection === 'function', callEncryption: typeof RTCRtpScriptTransform === 'function',
      recorder: typeof MediaRecorder === 'function', passkeys: typeof PublicKeyCredential === 'function',
      signInForm: !!document.querySelector('.card.login'), googleFrame: !!document.querySelector('.gbtn iframe'),
      googleNative: !!document.querySelector('.gnative'),
      homePage: !!document.querySelector('.landing'),
      safeTop: getComputedStyle(document.documentElement).getPropertyValue('padding-top'),
      text: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 240),
    };
    const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r('timeout'), ms))]);
    try { out.serviceWorkerReady = (await within(navigator.serviceWorker.ready.then(() => true), 8000)) === true; } catch (e) { out.serviceWorkerReady = String(e); }
    try { out.serviceWorkers = (await within(navigator.serviceWorker.getRegistrations(), 3000)).length; } catch (e) { out.serviceWorkers = String(e); }
    if (out.serviceWorkers === 0) {
      try { out.serviceWorkerRegisters = await within(navigator.serviceWorker.register('/sw.js').then(() => true), 8000); } catch (e) { out.serviceWorkerRegisters = String(e); }
    }
    try {
      out.indexedDBOpens = await within(new Promise((res) => {
        const r = indexedDB.open('capetown-selftest');
        r.onsuccess = () => { r.result.close(); indexedDB.deleteDatabase('capetown-selftest'); res(true); };
        r.onerror = () => res(String(r.error));
      }), 6000);
    } catch (e) { out.indexedDBOpens = String(e); }
    try { out.storagePersisted = await within(navigator.storage.persisted(), 3000); } catch (e) { out.storagePersisted = String(e); }
    const ask = (m) => within(window.webkit.messageHandlers.capetown.postMessage(m), 3000);
    try { out.bridgeHello = await ask({ t: 'hello' }); } catch (e) { out.bridgeHello = 'failed: ' + String(e); }
    try { out.bridgeUnknown = await ask({ t: 'nothing' }); } catch (e) { out.bridgeUnknown = 'refused: ' + String(e.message || e); }
    try { out.bridgeBadClient = await ask({ t: 'google', clientId: 'https://example.org/' }); } catch (e) { out.bridgeBadClient = 'refused: ' + String(e.message || e); }
    try { out.push = await ask({ t: 'push', prompt: false }); } catch (e) { out.push = 'failed: ' + String(e.message || e); }
    try {
      const s = out.shared = await ask({ t: 'share' });
      if (s) { out.sharedPiece = atob(await ask({ t: 'share-read', file: 0, at: 0 })); out.sharedTwice = await ask({ t: 'share' }); await ask({ t: 'share-done' }); }
    } catch (e) { out.shared = 'failed: ' + String(e.message || e); }
    try { out.badCall = await ask({ t: 'call', state: 'ring', callId: 'x' }); } catch (e) { out.badCall = 'refused: ' + String(e.message || e); }
    try { out.ring = await ask({ t: 'call', state: 'ring', callId: '00000000-0000-4000-8000-000000000001', name: 'Self Test', video: false }); } catch (e) { out.ring = 'failed: ' + String(e.message || e); }
    return JSON.stringify(out);
    """

    /// What the program has to tell the page goes into the log too: "answer" after the test's call was answered.
    static func event(_ event: [String: Any]) {
        guard requested else { return }
        say("SELFTEST-EVENT \(event["e"] ?? "") \(event["callId"] ?? "")")
    }

    /// As if another app had shared a small file, put where the share extension puts it.
    private static func shareSomething() {
        guard let root = SharedInbox.newFolder() else { say("SELFTEST-NOTE no shared folder"); return }
        let words = Data("hello from the share sheet".utf8)
        try? words.write(to: SharedInbox.fileURL(root, 0))
        let item = SharedInbox.Item(at: Date(), text: "https://example.org/", files: [.init(name: "note.txt", type: "text/plain", size: words.count)])
        say("SELFTEST-NOTE shared \(SharedInbox.finish(root, item))")
    }

    static func say(_ line: String) {
        print(line)
        fflush(stdout)
    }

    /// Never lets the build wait for ever.
    static func arm() {
        guard requested else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 100) { finish("SELFTEST-FAIL timeout", code: 1) }
    }

    static func pageLoaded(_ web: WKWebView) {
        guard requested, !started else { return }
        started = true
        // The page needs a moment to start its own code and draw the first screen.
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) {
            shareSomething()
            web.callAsyncJavaScript(questions, arguments: [:], in: nil, in: .page) { result in
                switch result {
                case .success(let value):
                    if signIn {
                        web.evaluateJavaScript("window.webkit.messageHandlers.capetown.postMessage({ t: 'google', clientId: '100000000000-selftestselftestselftestselftest.apps.googleusercontent.com' }).catch(function () {}); 0")
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { Calls.shared.answerForTest(UUID(uuidString: "00000000-0000-4000-8000-000000000001")!) }
                    finish("SELFTEST-RESULT \(value as? String ?? "{}")", code: 0)
                case .failure(let error): finish("SELFTEST-FAIL script: \(error.localizedDescription)", code: 1)
                }
            }
        }
    }

    static func failed(_ why: String) {
        guard requested else { return }
        finish("SELFTEST-FAIL \(why)", code: 1)
    }

    private static var finished = false
    private static func finish(_ line: String, code: Int32) {
        guard !finished else { return }
        finished = true
        say(line)
        // The build machine takes its picture of the screen in this pause.
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { exit(code) }
    }
}
