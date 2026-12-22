# Development

Requirements: Node 22, pnpm 10, Rust with `wasm32-unknown-unknown`, PostgreSQL 16,
optionally Docker for LiveKit.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130   # must match crates/mls-wasm/Cargo.lock
pnpm install
pnpm build:mls                                     # builds apps/web/src/mls/pkg

# database
createuser capetown -P   # password: capetown
createdb capetown -O capetown

# LiveKit for calls (dev keys: devkey / secret)
docker run -d --name lk --network host livekit/livekit-server --dev --bind 127.0.0.1

# API with development login (no Google needed)
cd apps/server && DEV_LOGIN=1 LIVEKIT_API_SECRET=secret pnpm dev
# PWA
cd apps/web && pnpm dev     # http://localhost:5173
```

Attachments are stored by the API under `./data/attachments` (encrypted blobs only).

## Browser tests

With the API and the dev server running:

```sh
node e2e/chat.mjs   # 1:1 chat, reload, 3-person group, linking a second device
node e2e/call.mjs   # E2EE video call between two browsers (needs LiveKit)
```

## How the pieces fit

- `crates/mls-wasm` wraps OpenMLS 0.9 (ciphersuite X25519/ChaCha20-Poly1305/Ed25519; a hybrid post-quantum
  suite is built in but switched off, see [POST-QUANTUM.md](POST-QUANTUM.md)).
  The whole OpenMLS storage map is exported after each change and stored in
  IndexedDB, encrypted with a non-extractable AES-GCM key.
- Credential identity is `userId:deviceId`. Each device's MLS signature key is
  signed by the user's Ed25519 identity key (WebCrypto, non-extractable). Clients
  check these certificates and the KeyPackage contents before adding anyone.
- The server orders commits per conversation by epoch (HTTP 409 on a lost race;
  the client syncs and retries) and fans ciphertext out to a per-device inbox.
- Call media keys are `MLS-Exporter("capetown-call", callId, 32)` at the current
  epoch, given to LiveKit's E2EE worker at key index `epoch mod 16`, so keys
  rotate whenever membership changes.
