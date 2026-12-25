// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        // Files that were saved out of a chat pass through a folder of their own; nothing is left in it.
        Downloads.clear()
        Push.shared.start()
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Push.shared.gotAlertToken(deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Push.shared.gotNoAlertToken()
    }

    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        UISceneConfiguration(name: "Default", sessionRole: connectingSceneSession.role)
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.backgroundColor = Site.background
        window.tintColor = UIColor(red: 0x2B / 255.0, green: 0xEE / 255.0, blue: 0xD9 / 255.0, alpha: 1)
        window.rootViewController = MainViewController.shared
        window.makeKeyAndVisible()
        self.window = window
    }

    /// Something was shared from another app while this one was open or asleep. The address `capetown://shared` only
    /// brings the app to the front; it carries nothing, and nothing in it is read.
    func sceneDidBecomeActive(_ scene: UIScene) {
        if SharedInbox.hasNews { PageEvents.shared.tell(["e": "shared"]) }
    }
}
