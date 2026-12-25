# CapeTown for iPhone and iPad

A native program (Swift) that shows CapeTown on the whole screen and adds what a web page on an iPhone
cannot do by itself. It is built for the App Store.

State: third step. The app builds, starts in a simulator, opens the messenger and brings up the system's
Google sign-in. Notifications, calls on the phone's own call screen and sharing from other apps are written;
what could not be tried without an Apple developer account and a real iPhone is listed under "Not tried yet".

## What it does today

- Opens CapeTown on the whole screen, to the edges, in the site's own colours; the status bar follows the skin.
- Opens on the sign-in form, not on the visitors' home page.
- "Continue with Google" opens the sign-in sheet of iOS (see "Signing in with Google").
- The page's storage (keys, messages) is kept inside the app. The site is named as the app's own domain, so
  the page may run its service worker, which is what opens the app with no connection. In the simulator a
  service worker can be registered, but the page's own one was not there after 16 seconds; why is open.
- The camera and the microphone are asked for once, by iOS, and only the site's own top page gets them.
- "Save" on a file in a chat opens the iOS share sheet (Save to Files, Save Image, AirDrop and so on). The
  file passes through a folder of the app that is emptied when the sheet closes and at every start.
- Links to other sites open in Safari.
- With no connection at the first start: a native "No connection" screen that reloads by itself.
- The unread number goes on the app icon, once notifications are allowed.
- Notifications with the app closed, through Apple's push service (see "Notifications").
- Incoming calls on the phone's own call screen, also over the lock screen (see "Calls").
- "CapeTown" in the share sheet of other apps (see "Sharing").

## What it is not

The messenger, with all of its encryption, is the same code a browser runs: this program has no copy of it
and no second implementation. It updates the moment the site does, and there is only one place where the
encryption lives.

## Rules the program keeps

- It shows one site, `https://capetown-app.site`, and nothing else (`WKAppBoundDomains` plus the checks in
  `MainViewController.swift`). Any other address goes to Safari.
- The page can ask the program for exactly what "The channel" below lists, and only the site's own top
  page is answered. Besides that the program reads two things from the page, both of which a browser shows
  anyway: its title (for the unread number) and its theme colour.
- One script of the program runs in the site's pages before their own code (`Site.startScript`). It sets
  `window.capetownApp = { platform: 'ios', version }` and reports the page as installed
  (`navigator.standalone`). It passes no data.
- Frames from other sites are refused the camera and the microphone. Motion sensors are refused to all.
- The web inspector is on only in Debug builds.

## The channel between the page and the program

One message handler, `window.webkit.messageHandlers.capetown`, answered with a promise
(`Bridge` in `MainViewController.swift`; the page's side is `apps/web/src/lib/nativeApp.ts`).
A message from a frame, or from a page of any other origin, is refused. The program never calls into the
page and never sends it anything it did not ask for.

| The page sends | The program answers |
| --- | --- |
| `{ t: "hello" }` | `{ platform: "ios", version, can: ["google", "push", "calls", "share"] }` |
| `{ t: "google", clientId }` | `{ credential }` (Google's ID token), or `{ cancelled: true }`, or an error in words |

| `{ t: "next" }` | nothing until something happens, then `{ e: "wake" \| "answer" \| "end", callId }`, `{ e: "mute", callId, on }` or `{ e: "shared" }` |
| `{ t: "push", prompt }` | `{ state: "on" \| "off" \| "ask", alert, voip }`: this phone's push addresses; `prompt` lets iOS ask the person |
| `{ t: "call", state, callId, name, video, on }` | `true`; state is `ring`, `joined`, `over` or `mute` |
| `{ t: "share" }` | `{ text, files: [{ name, type, size }] }` once per item, or null |
| `{ t: "share-read", file, at }` | a piece of that file in base64 |
| `{ t: "share-done" }` | `true`, and the item is deleted |

Anything else is refused.

## Notifications

A notice says "New activity" and nothing else, as in a browser. The server (`apps/server/src/apns.ts`) sends
it to Apple with the phone's address and no name, chat or text. The key that lets the server do so is set
with `deploy/server-setup.sh apns`; without it the app says that notifications are not set up.

iOS stops an app that is put away without telling the server. So the page hangs up its connection by itself
when it goes out of sight with no call running, and from then on the server sends notices.

## Calls

1. The caller's app marks the message as a ringing call. The server sends Apple a push of the kind that rings,
   with a random-looking id and nothing else; every phone gets another id for the same call, so the pushes do
   not show Apple who is in a call together. The server rings a phone only in a chat its owner has written in
   or opened, only if they take calls at all, and at most ten times an hour from one account to one person.
   Any other call arrives as a plain notice.
2. iOS starts the app, and the app must ring at once (`Calls.swift`); it says "CapeTown call". The page fetches
   and decrypts the message and gives the caller's name a moment later. With App Lock closed it gives none.
3. Answer, decline and mute on the phone's screen go to the page, which joins or leaves the call as always.
   Sound, picture and encryption of the call stay in the page.

A call that is over already, or that the page does not let through ("Contacts only"), stops ringing after about
six seconds: the phone cannot know it earlier. Calls the person makes are not shown on the
phone's call screen yet. CapeTown calls are kept out of the phone's call list, because iOS copies that list
to iCloud. Apple does not allow this call screen in apps offered in mainland China.

## Sharing

The share extension (`ShareExtension`) copies what is shared (up to 10 files, 100 MB) into a folder only it
and the app can open, readable only while the phone is unlocked, and opens the app, where the person picks the
chat. It has no network code and no keys. The item is deleted when the page has it, or after ten minutes.

## Not tried yet

- Any push: it needs the developer account's key and a real iPhone.
- Answering from the lock screen. Whether iOS lets a web page start the microphone with the screen locked is
  not documented. If it does not, the sound of calls has to move from the page into the program (LiveKit has a
  library for it that can use the same call keys).

## Signing in with Google

Google refuses to sign people in inside an app's own web view, so its button from the site cannot work
here. Instead (`GoogleSignIn.swift`):

1. Inside the app the page shows its own "Continue with Google" button, when the server names a Google
   client for the app (`googleIosClientId` in `/config`, from `GOOGLE_IOS_CLIENT_ID`).
2. A tap asks the program, which opens `ASWebAuthenticationSession`: a sheet of iOS with Google's page and
   its address, in a browser the app cannot look into. iOS first asks whether CapeTown may use google.com
   to sign in. The app never sees the password.
3. Google hands back a one-time code. The program exchanges it at Google for an ID token (authorisation
   code with PKCE, plus `state` and `nonce`; a client of the type "iOS" has no secret).
4. The page gets the token and sends it to the server at `/auth/google`, the same call as in a browser. The
   server checks Google's signature and that the token is made out to the site's client or to the app's.

The server names the client ID, and the program accepts only a value of the shape Google issues, because
it becomes part of an address. Once the real client exists it also goes into the app (`GoogleClientID` in
`Info.plist`); the program then refuses a request that names any other, so the page no longer chooses
which Google client the sheet shows. Left empty, the app works with any server's client.

The sheet cannot be put up again within two seconds of the last one.

Known limit, shared by every app that signs in with Google this way: a client of the type "iOS" has no
secret, and the answer comes back through an address scheme, not through a web address that only this app
can claim. Another app on the same phone could run the same sign-in under CapeTown's client ID, show
Google's page for "CapeTown", and get a token this server accepts. The person would have to install that
app and choose their account in it, and it gives the first step of a sign-in only: reading chats still
needs an approved device, and an account with a passkey needs the passkey. The answer of this app's own
sheet cannot be taken by another app. To be closed with a claimed https callback once there is an Apple
developer account (it needs the Team ID).

A whole sign-in has not been tried yet. It must be, on a real iPhone, before anything is sent to the Store.
Passkeys, recovery codes and approving the new device work in the page as everywhere else.

## Build

On a Mac with Xcode 16 or newer:

    brew install xcodegen
    cd apps/ios && xcodegen generate && open CapeTown.xcodeproj

The Xcode project is written from `project.yml` and is not kept in the repository.

`.github/workflows/ios-app.yml` does the same on a Mac build machine. Mac machines are expensive, so it runs
only when started by hand, or when the last commit of a push that touches `apps/ios` has `[ios build]` in
its message: it builds for the simulator, starts the app in the newest iPhone simulator with `-selftest`
and prints what the page reports (one `SELFTEST-RESULT` line) and a small picture of the screen
(base64 between `PICTURE-BEGIN` and `PICTURE-END`). The self test signs in nowhere and changes nothing.

## What comes next

1. A second, private way to sign in next to Google, which Apple asks for (guideline 4.8).
2. Passkeys and links that open the app (both need the site to name the app, which needs the developer
   account's Team ID).
3. Calls and messages in CarPlay.

`APPSTORE.md` lists what is needed from the account owner for each of these.
