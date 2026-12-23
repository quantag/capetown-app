// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import AuthenticationServices
import CryptoKit
import UIKit

/// "Continue with Google" inside the app.
///
/// Google does not sign people in inside an app's own web view, so the app uses what iOS has for it: a
/// system sheet (ASWebAuthenticationSession) that shows Google's page with its address, in a browser that
/// the app cannot look into. The app never sees the password. What comes back is a one-time code, which the
/// app exchanges at Google for an ID token: a signed statement "this is account X", made out to CapeTown's
/// iOS client. The page sends that token to the CapeTown server, exactly as it does with the token it gets
/// from Google's button in a browser, and the server checks Google's signature on it.
///
/// The exchange is the standard one for apps (authorisation code with PKCE): the code is useless without a
/// secret that never left this app, and the answer is accepted only with the `state` and `nonce` made here.
final class GoogleSignIn: NSObject, ASWebAuthenticationPresentationContextProviding {
    enum Outcome {
        case token(String)
        case cancelled
        case failed(String)
    }

    private var session: ASWebAuthenticationSession?
    private weak var window: UIWindow?
    private var lastEnded = Date.distantPast

    /// The client built into the app (GoogleClientID in Info.plist), when there is one. With it, the page can
    /// no longer choose which Google client the sheet shows: a request that names another one is refused.
    static let builtIn: String? = {
        let id = (Bundle.main.object(forInfoDictionaryKey: "GoogleClientID") as? String ?? "").trimmingCharacters(in: .whitespaces)
        return valid(id) ? id : nil
    }()

    var busy: Bool { session != nil }

    /// A client ID as Google issues them, and nothing else: it becomes part of an address.
    static func valid(_ clientID: String) -> Bool {
        clientID.range(of: "^[0-9]{6,30}-[a-z0-9]{10,60}\\.apps\\.googleusercontent\\.com$", options: .regularExpression) != nil
    }

    func start(clientID: String, in window: UIWindow, done: @escaping (Outcome) -> Void) {
        guard !busy else { done(.failed("Sign-in is already open.")); return }
        guard GoogleSignIn.valid(clientID), GoogleSignIn.builtIn == nil || GoogleSignIn.builtIn == clientID else {
            done(.failed("Google sign-in is not set up for the app."))
            return
        }
        // A page cannot put the sheet up again and again: a short pause after each one.
        guard Date().timeIntervalSince(lastEnded) > 2 else { done(.failed("Try again in a moment.")); return }
        self.window = window

        // Google's form of the address that brings the answer back to an app: the client ID read backwards.
        let scheme = "com.googleusercontent.apps." + clientID.dropLast(".apps.googleusercontent.com".count)
        let redirect = scheme + ":/oauth2redirect"
        let verifier = GoogleSignIn.random(48)
        let state = GoogleSignIn.random(24)
        let nonce = GoogleSignIn.random(24)

        var ask = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        ask.queryItems = [
            URLQueryItem(name: "client_id", value: clientID),
            URLQueryItem(name: "redirect_uri", value: redirect),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: "openid email profile"),
            URLQueryItem(name: "code_challenge", value: GoogleSignIn.base64url(Data(SHA256.hash(data: Data(verifier.utf8))))),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "nonce", value: nonce),
            URLQueryItem(name: "prompt", value: "select_account"),
        ]
        guard let url = ask.url else { done(.failed("Could not start Google sign-in.")); return }

        let finish: (Outcome) -> Void = { [weak self] outcome in
            DispatchQueue.main.async {
                self?.session = nil
                self?.lastEnded = Date()
                done(outcome)
            }
        }

        let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { back, error in
            if let error {
                let cancelled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                finish(cancelled ? .cancelled : .failed("Google sign-in did not open: \(error.localizedDescription)"))
                return
            }
            let items = back.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }?.queryItems ?? []
            let value = { (name: String) in items.first { $0.name == name }?.value }
            guard value("state") == state else { finish(.failed("Google's answer did not belong to this sign-in.")); return }
            if let refused = value("error") { finish(refused == "access_denied" ? .cancelled : .failed("Google refused the sign-in (\(refused.prefix(60))).")); return }
            guard let code = value("code"), !code.isEmpty else { finish(.failed("Google sent no sign-in code.")); return }
            GoogleSignIn.exchange(code: code, verifier: verifier, clientID: clientID, redirect: redirect, nonce: nonce, done: finish)
        }
        session.presentationContextProvider = self
        // Google's page opens with the accounts the person already uses in Safari, so most only choose one.
        session.prefersEphemeralWebBrowserSession = false
        self.session = session
        if !session.start() {
            self.session = nil
            done(.failed("Google sign-in could not be opened."))
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        window ?? ASPresentationAnchor()
    }

    // MARK: The exchange at Google

    private static func exchange(code: String, verifier: String, clientID: String, redirect: String, nonce: String, done: @escaping (Outcome) -> Void) {
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        var form = URLComponents()
        form.queryItems = [
            URLQueryItem(name: "grant_type", value: "authorization_code"),
            URLQueryItem(name: "code", value: code),
            URLQueryItem(name: "code_verifier", value: verifier),
            URLQueryItem(name: "client_id", value: clientID),
            URLQueryItem(name: "redirect_uri", value: redirect),
        ]
        // A "+" in a form body means a space, so it must travel as %2B.
        request.httpBody = (form.percentEncodedQuery ?? "").replacingOccurrences(of: "+", with: "%2B").data(using: .utf8)

        // A session of its own: no cookies, no cache, nothing kept.
        let plain = URLSession(configuration: .ephemeral)
        plain.dataTask(with: request) { data, response, error in
            defer { plain.finishTasksAndInvalidate() }
            guard error == nil, let data, (response as? HTTPURLResponse)?.statusCode == 200,
                  let answer = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let token = answer["id_token"] as? String else {
                done(.failed("Google did not complete the sign-in. Check the connection and try again."))
                return
            }
            // The token must be the answer to this very request. Its signature is the server's to check.
            guard claims(of: token)?["nonce"] as? String == nonce else { done(.failed("Google's answer did not belong to this sign-in.")); return }
            done(.token(token))
        }.resume()
    }

    /// The middle part of a token, read without checking it.
    private static func claims(of token: String) -> [String: Any]? {
        let parts = token.split(separator: ".")
        guard parts.count == 3 else { return nil }
        var text = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while text.count % 4 != 0 { text += "=" }
        guard let data = Data(base64Encoded: text) else { return nil }
        return try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    }

    private static func random(_ bytes: Int) -> String {
        var data = Data(count: bytes)
        let ok = data.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, bytes, $0.baseAddress!) }
        precondition(ok == errSecSuccess, "no random numbers")
        return base64url(data)
    }

    private static func base64url(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
