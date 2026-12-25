// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import Foundation

/// What happened on the phone's side and the page has not heard yet. The program never calls into the page: the
/// page asks `next` and waits, and gets the answer when there is something to say. Main thread only.
final class PageEvents {
    static let shared = PageEvents()

    private var waiting: ((Any?, String?) -> Void)?
    private var queue: [[String: Any]] = []

    func tell(_ event: [String: Any]) {
        SelfTest.event(event)
        if let reply = waiting {
            waiting = nil
            reply(event, nil)
        } else {
            queue.append(event)
            if queue.count > 50 { queue.removeFirst() }
        }
    }

    /// One question can wait at a time. An older one (of a page that was reloaded) is let go with an empty answer.
    func next(_ reply: @escaping (Any?, String?) -> Void) {
        waiting?(NSNull(), nil)
        waiting = nil
        if queue.isEmpty { waiting = reply } else { reply(queue.removeFirst(), nil) }
    }

    /// The page is gone; its question can no longer be answered.
    func pageGone() { waiting = nil }
}
