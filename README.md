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
  PostgreSQL, Redis. It stores only public keys, KeyPackages and ciphertext.
- **Client** (`apps/web`) is a Vite + React PWA. Keys and history live in IndexedDB.

## Layout

| Path | What |
|---|---|
| `crates/mls-wasm` | Rust wasm-bindgen wrapper around OpenMLS with persistent state |
| `apps/server` | Relay, auth (Google OIDC), KeyPackage service, LiveKit tokens, attachments, Web Push |
| `apps/web` | PWA client |
| `deploy` | Docker Compose, Apache vhosts, LiveKit config for capetown-app.site |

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

## v1 status and known limits

Built and tested in Chromium (two- and three-browser tests in `e2e/`): 1:1 and
group chat, replies, reactions, read receipts, typing, encrypted attachments,
second-device linking, safety numbers with QR, identity-change warnings, and
E2EE voice/video calls (1:1 and group, up to 25) through LiveKit.

Choices and gaps versus the architecture doc:

- Google sign-in uses Google Identity Services (ID token verified by the API)
  rather than a server-side code flow. Passkeys as a second factor are not built yet.
- A linked device is certified by the identity key, but only the first device holds
  that key, so new devices must be approved from it.
- When a device you already use approves a new one, it sends your chats, contacts and message
  history to it, end-to-end encrypted through your own devices' private group. Group titles are re-sent to new members.
- The local store is encrypted with a non-extractable browser key; an optional
  passphrase/passkey lock is not built yet.
- Images are shown after download and decryption; there are no separate encrypted thumbnails.
- Reproducible builds, SRI and published build hashes are still to do (milestone 5).

## Feedback

Found a bug or have a question? Write in the Discussions tab of this repository. Security problems are the
exception: report them privately, see `SECURITY.md`.

## Licence

Copyright 2026 Quantag IT Solutions GmbH. Licensed under the Apache License 2.0, see `LICENSE`. Bundled
third-party files (emoji, the face tracking model) keep their own licences, see `NOTICE`.
