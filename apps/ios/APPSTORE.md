# GateCape in the App Store: what is needed

Checked against Apple's App Review Guidelines as published in December 2026.

## From the account owner

1. **Apple Developer Program membership** for the company (99 USD a year; a company account needs a
   D-U-N-S number, and Apple's check can take days). Without it nothing can be installed on a real iPhone
   through TestFlight and nothing can be submitted.
2. After that, in App Store Connect: an app record with the bundle ID `app.getcapetown`
   (it can still be changed before the first upload), and an API key so that the build machine can sign
   and upload builds. No Mac is needed on the owner's side.
3. **A Google sign-in client of the type "iOS"**. It needs no Apple account. In Google Cloud Console, in
   the same project as the site's client: APIs and Services, Credentials, Create credentials, OAuth client
   ID, application type iOS, bundle ID `app.getcapetown`. Then put the client ID it shows into
   `deploy/.env` on the server as `GOOGLE_IOS_CLIENT_ID=...` and run the server apply. From then on the app
   offers its own "Continue with Google". Without it, sign-in with Google does not work in the app.
4. **A push key** (APNs, a .p8 file) from the developer account. It goes straight onto the server, never into a
   chat or the repository: `sudo bash deploy/server-setup.sh apns AuthKey_XXXXXXXXXX.p8 TEAMID`.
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
- **Encryption.** App Store Connect asks about encryption at upload. GateCape uses standard, published
  algorithms; the answers and any yearly report are the account owner's to give. Two points to settle first:
  post-quantum mode uses a combination that is still a draft at the standards body, and the French
  declaration is asked for only if the app is offered in France.
- **Calls.** The phone's call screen (CallKit) is not allowed in the mainland China store: leave China out of
  the list of countries, or switch the call screen off there.
- **The seller's name.** The Store shows the name of the company that owns the developer account. The app
  itself and the site need not name it.

## Privacy answers in App Store Connect (draft)

The form ("App Privacy") must be filled in before the first submission, and changed when the server starts to
keep something new. Wording from Apple's page "App privacy details", read in December 2026. What the server
keeps is taken from `apps/server/src/schema.sql`. The account owner gives the answers; this is a proposal.

Nothing is used for tracking or advertising. Everything below is **linked to the user**.

| Apple's category | What it is here | Purpose |
| --- | --- | --- |
| Usage Data, **Product Interaction** | Screen time: how long an account had the app open and in use, one number per account and day, kept 90 days. Each person sees their own, the administrators see everyone's by name. Also when a device was last connected. | App Functionality, Analytics |
| Contact Info, Name and Email Address | From the sign-in | App Functionality |
| Identifiers, User ID and Device ID | Account, @username, the account's devices, later the push address | App Functionality |
| Contacts | Who shares a chat with whom: needed to deliver messages (Apple counts a "social graph" here). The phone's address book is never read. | App Functionality |
| User Content, Photos or Videos | Account photo, and the photo a public profile chooses to show | App Functionality |
| User Content, Gameplay Content | Results of people who join a hall of fame | App Functionality |
| User Content, Other User Content | Services offered and needed, public channel entries, and what a person attaches to a report, which staff can read | App Functionality |

- **App use** (`APP_USE`) is Product Interaction, **linked** to the user, for Analytics: which game or tool an account opened,
  when to a quarter of an hour and about how long, not of people who switched it off, kept 90 days. Not tracking in
  Apple's sense: nothing goes to or comes from another company. Declare it before it is switched on.
  The same switch covers the apps an account has in Favorites, kept as keyed marks to count them.
- **Visits** (`VISITS`, Analytics) are Product Interaction too, **not linked** to the user: pages and apps opened, with no
  account and no address. Declare them when they are switched on.
- **Screen time.** Apple describes Product Interaction as "app launches, taps, clicks [...] or other information
  about how the user interacts with the app"; time in the app fits there better than under Other Usage Data
  ("any other data about user activity in the app"). It counts for Analytics as well, because the administrators
  see everyone's. It is off on the server until switched on (`deploy/README.md`, "Screen time"). Declare it from
  the first submission if it is on or going to be, and in any case before it is switched on for people who use
  the app.
- **Messages, files, calls, locations sent in a chat: not listed.** Apple's "collect" means sending data off the
  device "in a way that allows you [...] to access it". The server holds these only encrypted and has no key.
  This is our reading: Apple's page does not mention end-to-end encryption. Check it before submitting.
- The app shows the site in a web view, and Apple wants data collected that way declared as well.

## Not verified yet

Everything so far ran only in a simulator on a build machine. Not tried on a real iPhone: the camera and
microphone, calls, sounds, the keyboard, saving files, and how long iOS keeps the page's storage of an app
that is not opened for weeks.
