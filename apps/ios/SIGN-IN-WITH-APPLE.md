# Sign in with Apple, and the way in for Apple's reviewers (design, not built)

Why: guideline 4.8 asks an app that offers Google's sign-in for an equal one that takes only name and email,
lets the person hide the email and does not track. Building it waits for the developer account: the
capability needs its Team ID, and nothing of it can be tried without.

## How it works

1. The sign-in form in the app shows two buttons of the same size, Apple's first. The app side is Apple's own
   sheet (`ASAuthorizationAppleIDProvider`), asked for name and email. One new bridge request,
   `{ t: "apple", nonce }`, answers `{ token, code, name }`. As with Google, the server's `/config` switches it on.
2. The page sends them to `POST /auth/apple`. The server checks the token against Apple's published keys:
   signature, `iss` is `https://appleid.apple.com`, `aud` is exactly `app.getcapetown`, not expired, and the
   `nonce`, which the server itself gave out for this one sign-in and which works once.
3. The account is found by Apple's `sub`. It goes into the same column as Google's, as `apple:<sub>`; Google's
   are digits only, so the two can never meet. Everything after it stays: passkey on the account, approval of a
   new device by an old one, the recovery code, suspension that outlives a deleted account.

## Decisions in it

- **No joining by email.** Somebody who has a Google account here and picks Apple gets a second, empty account,
  even with the same address. Joining by a matching email would let whoever controls the mailbox at one of the
  two companies into the account. The form says "Already on CapeTown? Use the same sign-in as before."
  Adding a second sign-in to an account, from Settings and with the passkey, can come later.
- **Name.** Apple gives it only at the very first sign-in. `upsertUser` overwrites name and email at every
  sign-in today; for Apple it must keep what is there. With no name the person is asked for one.
- **Hidden email.** The address is then one at `privaterelay.appleid.com` that only forwards. Nobody can find the person by it, so
  the welcome screen offers to choose an @username. Search by email must not reveal that an address is a relay.
- **Other devices.** Apple's sign-in on the web needs a separate identifier and a script from Apple on our
  sign-in page. The first version does without: a computer is added with the QR code from the phone, which is
  there already. Somebody who has lost the only phone signs in with Apple on a new iPhone and uses the recovery
  code. That Android and Windows are reached only by QR has to be said on the form.
- **Deleting the account.** Apple asks the app to revoke its token then. The server swaps `code` for a refresh
  token at the first sign-in (this needs a key of the kind "Sign in with Apple" on the server), stores it
  encrypted, and calls `/auth/revoke` when the account is deleted. If Apple cannot be reached the account is
  deleted all the same and the person is told where to remove CapeTown in the iPhone's settings.

## The way in for reviewers

Apple asks for a working account (guideline 2.1). An account with a password does not exist here, a shared
Google account gets stopped by Google's own checks, and a second reviewer on it would be a second device that
somebody has to approve.

Proposal: a review code. `REVIEW_CODE` (made by the server script, 128 random bits) and `REVIEW_UNTIL` (a date
at most 60 days ahead) on the server; without them the route answers 404. The app's sign-in form, in the app
only, has a small line "App review". The code there makes a **new, empty** account each time, so it opens
nobody's data and needs no approval. At most 30 accounts per code and 5 an hour; they are deleted with
everything in them when the date is past, they are left out of Browse and halls of fame, and staff see them
marked. The code goes only into the review notes in App Store Connect.

Reviewers can then make two accounts on two devices, and message and call each other. A support account answers
in English while a review runs.

Not proposed: a code that opens an existing account, or one with no end date.
