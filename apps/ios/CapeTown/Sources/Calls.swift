// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import AVFoundation
import CallKit
import Foundation
import UIKit

/// Incoming calls on the phone's own call screen, also with the app closed and the phone locked.
///
/// A push that rings carries one thing: the call's random id. iOS demands that the phone rings at once for every
/// such push, so it rings as "CapeTown call"; the page is woken, fetches and decrypts the invitation, and gives the
/// name a moment later, or says that nothing should ring after all. The sound and the picture of the call itself
/// stay in the page, with its end-to-end encryption; this class never sees a key.
///
/// All of it runs on the main thread.
final class Calls: NSObject {
    static let shared = Calls()

    private enum Stage { case ringing, answered, joined }
    private struct Call { var stage: Stage; var muted = false; var told = false }

    private var calls: [UUID: Call] = [:]
    /// Calls that are over for this phone, so that a late word from the page does not ring them again.
    private var finished: [UUID] = []
    private let provider: CXProvider
    private let control = CXCallController()

    private override init() {
        let look = CXProviderConfiguration()
        look.supportsVideo = true
        look.maximumCallGroups = 1
        look.maximumCallsPerCallGroup = 1
        look.supportedHandleTypes = [.generic]
        // The list of calls in the Phone app goes to iCloud: who calls whom in CapeTown does not belong there.
        look.includesCallsInRecents = false
        provider = CXProvider(configuration: look)
        super.init()
        provider.setDelegate(self, queue: .main)
    }

    private func update(name: String?, video: Bool) -> CXCallUpdate {
        let u = CXCallUpdate()
        let shown = (name?.isEmpty == false ? name! : "CapeTown call")
        u.remoteHandle = CXHandle(type: .generic, value: shown)
        u.localizedCallerName = shown
        u.hasVideo = video
        u.supportsHolding = false
        u.supportsGrouping = false
        u.supportsUngrouping = false
        u.supportsDTMF = false
        return u
    }

    // MARK: From Apple's push

    func pushed(_ payload: [AnyHashable: Any], done: @escaping () -> Void) {
        let id = (payload["call"] as? String).flatMap(UUID.init(uuidString:))
        guard let id, !finished.contains(id) else {
            // Something must be reported for every push of this kind, or iOS stops delivering them.
            let none = UUID()
            provider.reportNewIncomingCall(with: none, update: update(name: nil, video: false)) { [provider] _ in
                provider.reportCall(with: none, endedAt: nil, reason: .remoteEnded)
                done()
            }
            return
        }
        ring(id, name: nil, video: false, done: done)
        PageEvents.shared.tell(["e": "wake", "callId": id.uuidString.lowercased()])
    }

    private func ring(_ id: UUID, name: String?, video: Bool, done: @escaping () -> Void = {}) {
        let known = calls[id] != nil
        if !known { calls[id] = Call(stage: .ringing) }
        // For a call that rings already iOS answers with an error, which is fine: one id is one ring.
        provider.reportNewIncomingCall(with: id, update: update(name: name, video: video)) { [weak self] error in
            DispatchQueue.main.async {
                if error != nil, !known {
                    // Refused by the phone: Do Not Disturb, a blocked caller.
                    self?.forget(id)
                }
                done()
            }
        }
        guard !known else { return }
        stayAwake()
        DispatchQueue.main.asyncAfter(deadline: .now() + 45) { [weak self] in
            if self?.calls[id]?.stage == .ringing { self?.over(id, .unanswered) }
        }
    }

    // MARK: From the page

    func fromPage(_ state: String, _ id: UUID, name: String, video: Bool, on: Bool) {
        switch state {
        case "ring":
            guard !finished.contains(id) else { return }
            if calls[id] != nil {
                provider.reportCall(with: id, updated: update(name: name, video: video))
            } else {
                ring(id, name: name, video: video)
            }
        case "joined":
            guard calls[id] != nil else { return }
            if calls[id]!.stage == .ringing {
                // Answered inside the app: the phone's screen follows.
                calls[id]!.told = true
                control.request(CXTransaction(action: CXAnswerCallAction(call: id))) { _ in }
            }
            calls[id]?.stage = .joined
        case "over":
            if calls[id] != nil { over(id, .remoteEnded) } else { forget(id) }
        case "mute":
            guard let call = calls[id], call.stage != .ringing, call.muted != on else { return }
            calls[id]!.muted = on
            control.request(CXTransaction(action: CXSetMutedCallAction(call: id, muted: on))) { _ in }
        default:
            break
        }
    }

    private func over(_ id: UUID, _ reason: CXCallEndedReason) {
        provider.reportCall(with: id, endedAt: nil, reason: reason)
        forget(id)
    }

    /// While the phone rings the app may be running in the background only; it asks iOS for the time to load the page.
    private var awake = UIBackgroundTaskIdentifier.invalid
    private func stayAwake() {
        guard awake == .invalid else { return }
        awake = UIApplication.shared.beginBackgroundTask(withName: "incoming call") { [weak self] in self?.letSleep() }
    }
    private func letSleep() {
        guard awake != .invalid else { return }
        UIApplication.shared.endBackgroundTask(awake)
        awake = .invalid
    }

    private func forget(_ id: UUID) {
        calls[id] = nil
        if calls.isEmpty {
            // A moment longer, so that the page can still tell the others ("declined").
            DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak self] in if self?.calls.isEmpty == true { self?.letSleep() } }
        }
        finished.append(id)
        if finished.count > 50 { finished.removeFirst() }
    }

    /// The page's process ended (iOS took its memory) and with it any call that was running in it.
    func pageGone() {
        for (id, call) in calls where call.stage != .ringing { over(id, .failed) }
    }

    private func tellAnswered(_ id: UUID) {
        guard let call = calls[id], !call.told else { return }
        calls[id]!.told = true
        PageEvents.shared.tell(["e": "answer", "callId": id.uuidString.lowercased()])
    }

    /// For the self test: presses "Answer" as a person would.
    func answerForTest(_ id: UUID) { control.request(CXTransaction(action: CXAnswerCallAction(call: id))) { _ in } }
}

extension Calls: CXProviderDelegate {
    func providerDidReset(_ provider: CXProvider) {
        for id in calls.keys { PageEvents.shared.tell(["e": "end", "callId": id.uuidString.lowercased()]); forget(id) }
    }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        let id = action.callUUID
        guard calls[id] != nil else { action.fail(); return }
        if calls[id]!.stage == .ringing { calls[id]!.stage = .answered }
        let sound = AVAudioSession.sharedInstance()
        try? sound.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth])
        action.fulfill()
        // The page opens the microphone once iOS has handed the sound over (didActivate), or shortly after if that
        // word never comes.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.tellAnswered(id) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 45) { [weak self] in
            guard let self, self.calls[id]?.stage == .answered else { return }
            // The page never got into the call. It must not join later, with the phone's call screen gone.
            PageEvents.shared.tell(["e": "end", "callId": id.uuidString.lowercased()])
            self.over(id, .failed)
        }
    }

    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        if calls[action.callUUID] != nil {
            PageEvents.shared.tell(["e": "end", "callId": action.callUUID.uuidString.lowercased()])
            forget(action.callUUID)
        }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
        if let call = calls[action.callUUID], call.muted != action.isMuted {
            calls[action.callUUID]!.muted = action.isMuted
            PageEvents.shared.tell(["e": "mute", "callId": action.callUUID.uuidString.lowercased(), "on": action.isMuted])
        }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
        for (id, call) in calls where call.stage == .answered { tellAnswered(id) }
    }
}
