# CapeTown for iPhone and iPad

A native program (Swift) that shows CapeTown on the whole screen and adds what a web page on an iPhone
cannot do by itself. It is built for the App Store.

State: first step. The app builds, starts in a simulator and opens the messenger. Signing in, notifications
and incoming calls with the app closed are the next steps, see "What comes next".

## What it does today

- Opens CapeTown on the whole screen, to the edges, in the site's own colours; the status bar follows the skin.
- Opens on the sign-in form, not on the visitors' home page.
- The page's storage (keys, messages) is kept inside the app. The site is named as the app's own domain, so
  the page may run its service worker, which is what opens the app with no connection. In the simulator a
  service worker can be registered, but the page's own one was not there after 16 seconds; why is open.
- The camera and the microphone are asked for once, by iOS, and only the site's own top page gets them.
- "Save" on a file in a chat opens the iOS share sheet (Save to Files, Save Image, AirDrop and so on). The
  file passes through a folder of the app that is emptied when the sheet closes and at every start.
- Links to other sites open in Safari.
- With no connection at the first start: a native "No connection" screen that reloads by itself.
- The unread number goes on the app icon (once notifications are allowed, which comes with the next step).

## What it is not

The messenger, with all of its encryption, is the same code a browser runs: this program has no copy of it
and no second implementation. It updates the moment the site does, and there is only one place where the
encryption lives.

## Rules the program keeps

- It shows one site, `https://capetown-app.site`, and nothing else (`WKAppBoundDomains` plus the checks in
  `MainViewController.swift`). Any other address goes to Safari.
- Today the page has no channel into the program: there are no message handlers. The program reads two
  things from the page, both of which a browser shows anyway: its title (for the unread number) and its
  theme colour.
- One script of the program runs in the site's pages before their own code (`Site.startScript`). It sets
  `window.capetownApp = { platform: 'ios', version }` and reports the page as installed
  (`navigator.standalone`). It passes no data.
- Frames from other sites are refused the camera and the microphone. Motion sensors are refused to all.
- The web inspector is on only in Debug builds.

Sign-in and notifications will need a narrow channel between the page and the program (a sign-in result
in, a push address out). It is to be reviewed before it is added, and described here.

## Build

On a Mac with Xcode 16 or newer:

    brew install xcodegen
    cd apps/ios && xcodegen generate && open CapeTown.xcodeproj

The Xcode project is written from `project.yml` and is not kept in the repository.

`.github/workflows/ios-app.yml` does the same on a Mac build machine for every push that touches
`apps/ios`: it builds for the simulator, starts the app in the newest iPhone simulator with `-selftest`
and prints what the page reports (one `SELFTEST-RESULT` line) and a small picture of the screen
(base64 between `PICTURE-BEGIN` and `PICTURE-END`). The self test signs in nowhere and changes nothing.

## What comes next

1. Sign-in. Google does not sign people in inside an app's web view, so the app has to use the system
   sign-in sheet. Apple also asks for a second, private way to sign in next to Google (guideline 4.8).
2. Notifications through Apple's push service, since web push does not exist inside an app.
3. Incoming calls with the app closed (CallKit), and calls that go on with the screen locked.
4. Passkeys and links that open the app (both need the site to name the app, which needs the developer
   account's Team ID).
5. Share to CapeTown from other apps.

`APPSTORE.md` lists what is needed from the account owner for each of these.
