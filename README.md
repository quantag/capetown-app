# GateCape

Browser-only end-to-end encrypted messenger: 1:1 and group chat, 1:1 and group
voice/video calls, sign-in with a passkey, Google, Microsoft or ORCID. The messenger: https://gatecape.app. About it, help, open games and tools:
https://gatecape.com.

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
| `crates/ssh-wasm` | SSH in the browser (russh) for the SSH client in Apps, Tools |
| `crates/tls-wasm` | TLS in the browser (rustls) for Mail in Apps, Tools |
| `crates/vpn-wasm` | An OpenVPN client for the browser (own code, rustls, smoltcp) for VPN in Apps, Tools |
| `crates/mls-wasm` | Rust wasm-bindgen wrapper around OpenMLS with persistent state |
| `apps/server` | Relay, auth (Google OIDC), KeyPackage service, LiveKit tokens, attachments, Web Push |
| `apps/web` | PWA client |
| `apps/windows` | Windows program around the web client: own window, icon by the clock, notifications |
| `apps/terminal` | Client for the Linux terminal: the web client's engine with a keyboard-only screen, and commands for scripts |
| `deploy` | Docker Compose, Apache vhosts, LiveKit config |

GateCape for Windows can be downloaded from the
[releases](https://github.com/quantag/capetown-app/releases/tag/windows): unpack the zip and start
`GateCape.exe`.

GateCape for the terminal on Linux, macOS and FreeBSD: https://gatecape.com/terminal/.

Other platforms: native apps would go next to the web client, as `apps/ios` and `apps/android`. None exists
today. The MLS layer is OpenMLS in Rust, so it can be built for those platforms too, but `crates/mls-wasm` is
written for the browser (its interface is wasm-bindgen), and the messenger protocol above MLS (message formats,
device certificates, call codes) lives in TypeScript in `apps/web/src/lib`. A native app needs both moved into a
shared core first.

## Hosts

- `gatecape.app` – the messenger (PWA)
- `gatecape.com` – information site: home page, help, open games and tools
- `api.` – REST + WebSocket relay, `livekit.` – SFU, `turn.` – TURN over TLS (LiveKit built-in): names under the
  server's own domain, `DOMAIN` in `deploy/.env`

See `docs/DEVELOPMENT.md` for running locally and `deploy/README.md` for production.

## What the server stores

- Never: message text, files, call media or any key that decrypts them. Chats, files and calls are end-to-end
  encrypted; the server relays ciphertext and deletes undelivered ciphertext after 30 days.
- Account data it does hold: for each way an account signs in the id the sign-in service gives and its email (no
  password of any kind), the email and name of each account, its @username and public
  profile if the owner made one (public photo, services offered and needed), the list of devices with their public
  keys and last-seen time, which devices are members of which conversation (needed to route ciphertext), passkey
  public keys, hashed recovery codes, sessions, push subscriptions, and a hash that lets contacts see "online".
- How often each game was played: one total per game for everybody together. An app that starts a game sends the
  game's name without saying which account it is; no names and no times are kept.
  The web server's access log has a line for the request, as for any other: address and time, not which game. For a
  game between people the count is sent some minutes after its start, so that it does not point to that chat.
- The Weather tool: the app asks for the forecast of a town without saying which account it is. The server keeps the
  forecasts in memory, not who asked. The web server's access log has a line for the request, as for any other: address
  and time, not which town. MET Norway, where the forecasts come from, sees the town and this server, not the person.
- The Astro tool: the app asks for the orbits of satellites with a question that carries nothing, no account and no
  place; the answer is the same for everybody. Where the Sun, the Moon, the planets, the stars and the satellites stand
  for a town is worked out on the device. CelesTrak, where the orbits come from, sees this server, not the person.
- The SSH client: for 14 days, which account opened a connection, when, and a keyed hash of the server's address. It answers
  a complaint that names the address; it is no list of anybody's servers. Not what was typed, seen or signed in with.
- Mail (Apps, Tools): the same for mail servers, for 14 days: which account opened a connection, when, and a keyed hash of
  the mail server's address and port. Not which mailbox, no password and no letter: those are encrypted in the browser
  for the mail server, and this server passes them on without being able to read them.
- Screen time, only if the operator switched it on (`SCREEN_TIME`, off by default): for each account and day, how long the app was open and in use, kept for 90 days. No times of day, no
  devices, nothing about what was done. Each person sees their own in Settings; an admin sees everyone's, also of
  people who hide when they are online. That an admin looked is kept in the staff log.
- App use, only if the operator switched it on (`APP_USE`, off by default) and never of people who switched it
  off in Settings: which game or tool the account opened, when to a quarter of an hour, and how long in bands, kept for 90 days.
  Of games and rooms for several people only the day. Nothing of what was done inside. The administrator reads it by name
  (Analytics, Admin); each person sees their own in Settings, and switching it off there deletes it at once.
- Favorites, while app use is on, and under the same switch: a keyed mark for each app an account has in Favorites, so that
  the page of an app can say how many people do. The mark carries no name, but the server, which has the key, could work out
  whose it is. No time is kept. The public sums are renewed once a day.
- Visits, only if the operator switched them on (`VISITS`, off by default): for each visit to the information site or the
  messenger, the day, the site or link it came from, the country by the browser's time zone, the language, the kind of
  device, roughly how long it took, and its steps in order: pages, apps opened, games begun, the sign-in screen, whether
  somebody signed in or made an account. After the sign-in, opened apps are only added up per day for everybody together (while app use is on, the visit ends there). No account, network address or cookie is kept with it. A visit is recognised by a keyed hash of
  the address and the browser's name, which is only in memory or Redis; its key changes every day. Kept for 90 days.
- Attacks: per hour, how many sign-ins, scans and other requests were refused, by kind; no address and nothing that was
  sent, kept for 90 days. Only if the operator switched it on (`ATTACK_ADDRESSES`, off by default): the network addresses
  behind 50 or more refused sign-ins or scans within an hour, with the day and the number, kept for 14 days and tied to no account.
- Files over 100 MB do not come here. They go through a Share-IT server (`BIG_FILES_URL`; ours is share-it.site), in parts
  sealed on the sender's device. That server sees the size, the time and the network addresses of who uploads and who
  downloads, never the content, the name or the chat. The parts are deleted after 7 days at the latest.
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
- The Disk (Apps, Tools): the files, sealed on the device like every other file, and one row per file or folder
  whose content (name, folder, the file's key) is sealed with a key that lies in the owner's Vault. The server
  knows how many rows an account has, the size of each file and when a row changed, and it keeps that key once
  more, sealed with a recovery code that only the owner has. Disk files have no time limit; they go when the owner
  deletes them or the account.
- Staff actions (suspensions, removals from Browse, role changes) are kept in a chained log.

## Status and known limits

Tested in Chromium with the browser tests in `e2e/` (run by `e2e/run-all.sh`, which the site deploy uses as its
gate): chats, groups and channels, calls, devices, passkeys, moderation and the rest of what the app does.

- Sign-in: a name and a passkey (`apps/server/src/ownsign.ts`: no password, a recovery key of which the server has only the
  hash; what such an account may do in its first days is in `newcomer.ts`), or Google Identity Services (the API verifies the ID token). The account is the server's own: a Google
  account is one way into it, an account can have several (Settings, Sign-in Methods), one way leads to one account
  and ways are never matched by email (`apps/server/src/signins.ts`). Microsoft (personal, work and school
  accounts) and ORCID are further services, each off until the server has its client id and secret
  (`apps/server/src/oidc.ts`, `server-setup.sh microsoft set`, `orcid set`); no email is taken from them.
  Microsoft's client secret runs out after two years at most, and with it the sign-in stops for everybody whose only
  way is Microsoft: `server-setup.sh check` names the date and warns 60 days ahead. Passkeys are built as a second step: an
  account that has one needs it at sign-in and again, recently, for sensitive changes; recovery codes replace a
  lost passkey. Passkeys are optional for ordinary accounts made with an outside service and required for staff roles.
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
