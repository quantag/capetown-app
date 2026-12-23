# CapeTown in the App Store: what is needed

Checked against Apple's App Review Guidelines as published in December 2026.

## From the account owner

1. **Apple Developer Program membership** for the company (99 USD a year; a company account needs a
   D-U-N-S number, and Apple's check can take days). Without it nothing can be installed on a real iPhone
   through TestFlight and nothing can be submitted.
2. After that, in App Store Connect: an app record with the bundle ID `site.capetown-app.messenger`
   (it can still be changed before the first upload), and an API key so that the build machine can sign
   and upload builds. No Mac is needed on the owner's side.
3. **A Google sign-in client of the type "iOS"**. It needs no Apple account. In Google Cloud Console, in
   the same project as the site's client: APIs and Services, Credentials, Create credentials, OAuth client
   ID, application type iOS, bundle ID `site.capetown-app.messenger`. Then put the client ID it shows into
   `deploy/.env` on the server as `GOOGLE_IOS_CLIENT_ID=...` and run the server apply. From then on the app
   offers its own "Continue with Google". Without it, sign-in with Google does not work in the app.
4. **A push key** (APNs, a .p8 file) from the developer account, for the server.
5. A privacy policy page and a rules page on the site, an age rating, and a test account for Apple's
   reviewers. The Windows Store submission needs the same pages.

## What Apple's rules ask of the app

- **4.2, more than a repackaged website.** The app must feel like an app and do what the site alone cannot.
  That is why sign-in, notifications, incoming calls and the share sheet are native here. A plain window
  onto the site would likely be refused.
- **4.8, sign-in.** An app that signs people in with Google must offer, as an equal choice, a sign-in that
  takes only name and email, lets the person hide their email, and does not track. In practice this is
  Sign in with Apple. It needs server work (accounts today are tied to a Google account) and a decision on
  how such an account is found by others.
- **5.1.1(v), deleting the account inside the app.** Already there (Settings, Delete My Account).
- **1.2, content from users.** Asked: reporting, blocking, a way to reach the operator, and filtering of
  objectionable material. Report, Block and Contact support exist. Filtering inside end-to-end encrypted
  chats is not possible; public places (Browse, public channels) are where it applies.
- **2.1, review.** Apple signs in with a test account we give them; the backend must be up.
- **Encryption.** App Store Connect asks about encryption at upload. CapeTown uses standard, published
  algorithms; the answers and any yearly report are the account owner's to give.

## Not verified yet

Everything so far ran only in a simulator on a build machine. Not tried on a real iPhone: the camera and
microphone, calls, sounds, the keyboard, saving files, and how long iOS keeps the page's storage of an app
that is not opened for weeks.
