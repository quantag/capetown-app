// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import PushKit
import UIKit
import UserNotifications

/// This phone's two addresses at Apple's push service: one for notices ("New activity"), one that rings for a call.
/// The page passes them to the CapeTown server. Neither kind of push carries a name or any text of a chat.
final class Push: NSObject, UNUserNotificationCenterDelegate, PKPushRegistryDelegate {
    static let shared = Push()

    private var alert: String?
    private var voip: String?
    private var refused = false
    private let registry = PKPushRegistry(queue: .main)

    /// At every start, also when a call started the app in the background.
    func start() {
        UNUserNotificationCenter.current().delegate = self
        registry.delegate = self
        registry.desiredPushTypes = [.voIP]
        UNUserNotificationCenter.current().getNotificationSettings { s in
            guard Push.allowed(s) else { return }
            DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
        }
    }

    private static func allowed(_ s: UNNotificationSettings) -> Bool {
        s.authorizationStatus == .authorized || s.authorizationStatus == .provisional || s.authorizationStatus == .ephemeral
    }

    func gotAlertToken(_ token: Data) { alert = Push.hex(token); refused = false }
    func gotNoAlertToken() { refused = true }

    /// What the page is told: whether notices are allowed, and the addresses. `prompt` shows iOS's question once.
    func state(prompt: Bool, done: @escaping ([String: Any]) -> Void) {
        let centre = UNUserNotificationCenter.current()
        centre.getNotificationSettings { s in
            if s.authorizationStatus == .notDetermined, prompt {
                centre.requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
                    DispatchQueue.main.async { self.state(prompt: false, done: done) }
                }
                return
            }
            let on = Push.allowed(s), asked = s.authorizationStatus != .notDetermined
            DispatchQueue.main.async {
                if on, self.alert == nil { self.refused = false; UIApplication.shared.registerForRemoteNotifications() }
                self.whenReady(needAlert: on, tries: 16) {
                    var answer: [String: Any] = ["state": on ? "on" : asked ? "off" : "ask"]
                    // Without the person's yes to notices nothing is registered that could show one. Calls need no such yes.
                    if on, let alert = self.alert { answer["alert"] = alert }
                    if let voip = self.voip { answer["voip"] = voip }
                    done(answer)
                }
            }
        }
    }

    /// Apple's answers take a moment: up to four seconds for the first, one for the second.
    private func whenReady(needAlert: Bool, tries: Int, _ go: @escaping () -> Void) {
        let alertDone = !needAlert || alert != nil || refused
        if (alertDone && (voip != nil || tries <= 12)) || tries <= 0 { go(); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { self.whenReady(needAlert: needAlert, tries: tries - 1, go) }
    }

    private static func hex(_ data: Data) -> String { data.map { String(format: "%02x", $0) }.joined() }

    // MARK: Notices

    /// The app is on the screen: the page shows what is new by itself.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler(notification.request.content.body.hasPrefix("Test notification") ? [.banner, .sound] : [])
    }

    // MARK: Calls

    func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        if type == .voIP { voip = Push.hex(pushCredentials.token) }
    }

    func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
        if type == .voIP { voip = nil }
    }

    func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, for type: PKPushType, completion: @escaping () -> Void) {
        guard type == .voIP else { completion(); return }
        // The page is loaded first of all, so that it can fetch the call while the phone rings.
        Calls.shared.pushed(payload.dictionaryPayload, done: completion)
        MainViewController.shared.loadViewIfNeeded()
    }
}
