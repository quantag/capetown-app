# CapeTown

Browser-only end-to-end encrypted messenger: 1:1 and group chat, 1:1 and group
voice/video calls, Google sign-in. Domain: `capetown-app.site`.

Short version of the architecture:

- **MLS (RFC 9420)** keys every conversation, 1:1 included. Members are devices.
  Implemented with OpenMLS compiled to WASM (`crates/mls-wasm`).
- **Calls** go through a self-hosted LiveKit SFU. The media key is
  `MLS-Exporter("call", call_id, 32)` fed into LiveKit E2EE, so the SFU only
  forwards frames it cannot decrypt.
- **Server** (`apps/server`) is a thin blind relay: Fastify + WebSocket,
  PostgreSQL, Redis. It never has message content or keys that could decrypt it: what it stores of chats is
  public keys, KeyPackages and ciphertext. It also holds account data, listed under "What the server stores".
- **Client** (`apps/web`) is a Vite + React PWA. Keys and history live in IndexedDB.

## Layout

| Path | What |
|---|---|
| `crates/mls-wasm` | Rust wasm-bindgen wrapper around OpenMLS with persistent state |
| `apps/server` | Relay, auth (Google OIDC), KeyPackage service, LiveKit tokens, attachments, Web Push |
| `apps/web` | PWA client |
| `apps/windows` | Windows program around the web client: own window, icon by the clock, notifications |
| `apps/terminal` | Client for the Linux terminal: the web client's engine with a keyboard-only screen, and commands for scripts |
| `deploy` | Docker Compose, Apache vhosts, LiveKit config for capetown-app.site |

CapeTown for Windows can be downloaded from the
[releases](https://github.com/quantag/capetown-app/releases/tag/windows): unpack the zip and start
`CapeTown.exe`.

CapeTown for the Linux terminal: https://getcapetown.com/linux/.

Other platforms: native apps would go next to the web client, as `apps/ios` and `apps/android`. None exists
today. The MLS layer is OpenMLS in Rust, so it can be built for those platforms too, but `crates/mls-wasm` is
written for the browser (its interface is wasm-bindgen), and the messenger protocol above MLS (message formats,
device certificates, call codes) lives in TypeScript in `apps/web/src/lib`. A native app needs both moved into a
shared core first.

## Hosts

- `capetown-app.site` – PWA
- `api.capetown-app.site` – REST + WebSocket relay
- `livekit.capetown-app.site` – SFU
- `turn.capetown-app.site` – TURN over TLS (LiveKit built-in)

See `docs/DEVELOPMENT.md` for running locally and `deploy/README.md` for production.

## What the server stores

- Never: message text, files, call media or any key that decrypts them. Chats, files and calls are end-to-end
  encrypted; the server relays ciphertext and deletes undelivered ciphertext after 30 days.
- Account data it does hold: the Google account id, email and name of each account, its @username and public
  profile if the owner made one (public photo, services offered and needed), the list of devices with their public
  keys and last-seen time, which devices are members of which conversation (needed to route ciphertext), passkey
  public keys, hashed recovery codes, sessions, push subscriptions, and a hash that lets contacts see "online".
- How often each game was played: one total per game for everybody together. An app that starts a game sends the
  game's name without saying which account it is; no names and no times are kept.
  The web server's access log has a line for the request, as for any other: address and time, not which game. For a
  game between people the count is sent some minutes after its start, so that it does not point to that chat.
- Screen time, only if the operator switched it on (`SCREEN_TIME`, off by default): for each account and day, how long the app was open and in use, kept for 90 days. No times of day, no
  devices, nothing about what was done. Each person sees their own in Settings; an admin sees everyone's, also of
  people who hide when they are online. That an admin looked is kept in the staff log.
- The Public part of a profile's gallery, if the owner put something there: those photos, videos and captions are not
  end-to-end encrypted. The files lie encrypted on the disk, but the server holds their keys and gives them to whoever
  may open the profile. The operator can read them, and moderators see the ones that are reported.
- Links to single private photos (Share): which account made a link, when, for which account if it is for one person,
  and an encrypted copy of the photo. Its key is only in the link, after the #, which browsers do not send.
- One exception with readable text: a report. When someone reports an account they may add a note and up to five
  messages they choose to disclose, and the app says before sending that the moderators will be able to read them.
  Moderators see only that, the reported account's public details and the reasons, never who reported. The note and
  the disclosed messages are erased when the report is closed, and after 30 days if it is still open. Who reported
  is erased 30 days after closing, the closed report itself after a year. Database backups made by
  `deploy/db-roles.sh` are a copy of all of the above at that moment: delete old ones in `deploy/backups`.
- Channels: for each channel the server knows its creator and, once the creator's app has named them, its admins.
  When a subscriber opens a channel, their app tells the owner and admins "viewed up to here" in an encrypted
  message marked for those who run the channel, and the server hands it to their devices only. The server cannot
  read it, but it can tell from the mark that this device opened the channel at that moment. It keeps no list of
  views: the message waits in the recipients' queues like any other ciphertext and is deleted on delivery, or after
  30 days. A subscriber can switch this off in Settings ("Show channel owners what I have viewed").
- Staff actions (suspensions, removals from Browse, role changes) are kept in a chained log.

## Status and known limits

Tested in Chromium with the browser tests in `e2e/` (run by `e2e/run-all.sh`, which the site deploy uses as its
gate): chats, groups and channels, calls, devices, passkeys, moderation and the rest of what the app does.

- Sign-in is Google Identity Services (the API verifies the ID token). Passkeys are built as a second step: an
  account that has one needs it at sign-in and again, recently, for sensitive changes; recovery codes replace a
  lost passkey. Passkeys are optional for ordinary accounts and required for staff roles.
- A new device is approved from any device that is already approved, with the code the new one shows. The
  approving device vouches with its own key and its own certificate goes along, so everyone can follow the chain
  back to the account's identity key, which never leaves the first device.
- At approval the owner chooses whether old messages are copied to the new device. Chat list, contacts and profile
  go either way, end-to-end encrypted through the private group of the owner's own devices. View-once and expired
  messages are never copied.
- Replacing the identity key ("reset", for someone who lost every device) waits 24 hours with a warning on the
  remaining devices and can be cancelled there; it is immediate only after a passkey confirmation.
- The local store is encrypted with a non-extractable browser key. App Lock adds a passcode on the device.
- Images are shown after download and decryption; there are no separate encrypted thumbnails.
- Request limits and the daily upload allowance are counted in the memory of the one API process: they start
  again when it restarts and would not be shared between several processes.
- Not built: reproducible builds and a signed list of published file hashes, so that anyone could check that the
  site serves exactly this code. The default branch is not protected by GitHub rules; the site deploy runs the
  browser tests as its gate instead.

## Feedback

Found a bug or have a question? Write in the Discussions tab of this repository. Security problems are the
exception: report them privately, see `SECURITY.md`.

## Licence

Copyright 2026 Quantag IT Solutions GmbH. Licensed under the Apache License 2.0, see `LICENSE`. Bundled
third-party files (emoji, the face tracking model) keep their own licences, see `NOTICE`.
