// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import UIKit

/// The one site this program shows, and what it tells the page about itself.
enum Site {
    /// The page's storage (keys, messages) belongs to this address: after the first release it must not change.
    /// It was capetown-app.site before the first release.
    static let host = "gatecape.app"
    static let home = URL(string: "https://\(host)/")!
    /// The colour behind the page until the page names its own (the site's theme colour).
    static let background = UIColor(red: 0x17 / 255.0, green: 0x21 / 255.0, blue: 0x2B / 255.0, alpha: 1)

    static var version: String { Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0.0" }

    /// True only for pages of the site itself, over https and on the standard port.
    static func isOurs(_ url: URL?) -> Bool {
        guard let url, url.scheme?.lowercased() == "https", url.host?.lowercased() == host else { return false }
        return (url.port == nil || url.port == 443) && url.user == nil && url.password == nil
    }

    /// Runs in the site's pages before their own code. It tells the page that it is inside the app:
    /// `window.capetownApp` names the platform, and the page is told it is "installed", so it opens on the
    /// sign-in form and not on the visitors' home page with its install steps. It hands the page nothing
    /// else: no data and no way to call into the program.
    static var startScript: String {
        """
        (function () {
          if (location.origin !== 'https://\(host)') return;
          try { Object.defineProperty(window, 'capetownApp', { value: Object.freeze({ platform: 'ios', version: '\(version)' }) }); } catch (e) {}
          try { Object.defineProperty(Navigator.prototype, 'standalone', { get: function () { return true; }, configurable: true }); } catch (e) {}
        })();
        """
    }
}
