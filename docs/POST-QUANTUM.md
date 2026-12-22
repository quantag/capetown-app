# Post-quantum encryption

Status: built and tested, **not offered yet**. Two switches keep it off: `PQ_AVAILABLE = false` in
`apps/web/src/lib/pq.ts`, and the server refuses post-quantum key packages unless it runs with
`PQ_KEY_PACKAGES=1`. The browser override (`localStorage capetown.pq = '1'`) is read only by the development
server, never by a published build. Until then the switch in Settings, Privacy and Security is shown disabled
with a line that says why.

## Each person's choice

Once offered, it is optional and off by default: Settings, Privacy and Security, "Post-quantum encryption".

- A chat, and the calls in it, use it when **everyone in the chat** has turned it on. Until then the chat uses
  today's encryption and works as before. For a group that means every member.
- People tell each other their choice inside the chats, as an end-to-end encrypted message (`pq`). The server
  neither learns the choice nor can fake it. The newest choice also reaches the person's other devices this way,
  and a newly linked device gets it with the history.
- "Everyone has it on" is the rule for the move, not for later additions: someone added afterwards to a chat
  that already switched joins it post-quantum whatever their own switch says.
- The rule rests on what this device has heard. A chat that waits shows **PQ off** next to its name, with the
  names it waits for; each device announces its choice in every chat once per choice and per set of devices.
- The choice carries a number (the time it was made, never lower than the last one sent). The newest wins;
  one more than five minutes ahead of the receiver's clock is ignored.
- A chat that uses it shows **PQ** next to its name, and a line in the chat marks the moment it switched.
  Settings says in how many chats it is in use.
- One-way: a chat that has switched keeps it. Turning the option off later only stops further chats from
  switching; that person's devices still follow and can still be added to chats that already switched.
- A device added later joins such a chat with a post-quantum key package or not at all; it is never added with a
  weaker key. Devices of an app that offers it publish those key packages whatever the choice is, for this reason.
- Channels are left out for now (hundreds of devices per move).

## What it is

Chats can use the MLS ciphersuite `MLS_128_MLKEM768X25519_AES256GCM_SHA384_Ed25519`: the key exchange is X-Wing,
a hybrid of ML-KEM-768 (FIPS 203) and X25519. An attacker has to break both, so it is never weaker than today's
X25519. The aim is that traffic recorded today cannot be decrypted later with a quantum computer. Call media keys
come from the MLS exporter of the same group, so calls are covered too.

## What stays classical

- **Signatures**: device keys and identity keys are Ed25519, and so are safety numbers and device certificates.
  A quantum computer could forge them only once it exists; it cannot go back and tamper with past sessions.
  Post-quantum signatures (ML-DSA) come later, with their own migration.
- **TLS** to the API and the website, **Google sign-in**, **passkeys**: whatever the browser and those services
  use. They do not protect message content; the server only ever sees MLS ciphertext.
- **Metadata**: who talks to whom and when is visible to the server, as before.
- Local storage and attachments are AES-256-GCM, which quantum computers do not break. Attachment keys travel
  inside MLS messages, so they get the chat's protection.
- Messages sent before a chat moved stay protected by X25519 only. Nothing can change that after the fact.

## Why it is off

1. The ciphersuites are an IETF draft. `draft-ietf-mls-pq-ciphersuites-08` is in IESG evaluation (telechat
   2027-01-07, two open DISCUSS positions about wording, none about the hybrid suites). Not yet an RFC.
2. OpenMLS 0.9.2, which the app pins, implements an **earlier** draft: provisional code point `0x004E` and the
   X-Wing draft-06 key derivation. OpenMLS 0.10 changes the derivation (`draft-ietf-hpke-pq`), and its main branch
   then moves to the code points of draft 08 (`0x0011`). Its changelog says groups and key packages of the old
   form cannot be read by the new one. 0.10.0 stable is not on crates.io yet (latest there: 0.10.0-rc.3).
3. So turning this on now would move every chat to groups that the next OpenMLS update cannot open, and every chat
   would have to move a second time. Turn it on after OpenMLS ships the final suites in a stable release, and
   change the suite constant in `crates/mls-wasm/src/lib.rs` in the same step.
4. The ML-KEM and X-Wing code comes from the RustCrypto crates `ml-kem` 0.3.8 and `x-wing` 0.1.1, which have not
   had an independent audit. The hybrid limits what a flaw there can cost (X25519 still has to be broken).
5. The move protocol below has not had an independent review.

## How a chat moves

An MLS group keeps its ciphersuite for life, so a chat gets a second group. The chat id, history, members,
settings and the server's record of the conversation stay the same; only the group underneath changes.

1. Devices publish post-quantum key packages next to the classical ones. The server keeps them apart
   (`key_packages.suite`), and the directory says which devices have some (`devices[].pq`).
2. When every device in a chat has them, a member creates the group `<chat id>~<uuid>` with exactly the chat's
   devices and posts it to `POST /conversations/:id/commit` with the chat's current epoch. The server accepts one
   commit per epoch, so of two simultaneous moves, or a move and a membership change, one wins and the other side
   drops its attempt.
3. A device accepts a second group for a chat only if its id has that form, it is post-quantum, the chat's
   current group is not, and it holds exactly the devices of the current group with the same signature keys. So a
   move cannot bring anyone in (the server included) or leave a device behind. A member who is in the chat anyway
   could, with the server's help, hand different new groups to different people; that splits the chat but shows
   them nothing they could not read already.
4. The old group is kept for 30 days (the server's inbox retention) so a message from a device that had not yet
   seen the move is still read. From it only messages are read, never commits or proposals, and only from a sender
   who is in the chat's current group. It is deleted after 30 days, or at once when anyone is removed from the chat.
5. The server's epoch counter keeps counting across the two groups (`Conversation.epochBase`).

Properties:

- **Nothing lost.** Messages are stored per chat id, which does not change. Members are the same by rule 3.
- **Mixed versions.** A chat moves only when all its devices can follow. A device without the update keeps its
  chats classical; in a post-quantum group such a device is added once it has updated, never with a weaker key.
- **No way back.** No code path replaces a post-quantum group, and MLS refuses classical key packages in one.
  A new chat starts classical only while some device in it has no post-quantum key packages, shows it (the chat
  header says "post-quantum" or not), and moves by itself later. Which devices have key packages is the server's
  unsigned word: it can hold a chat classical for as long as it likes, and the header is the only sign of that.
  It cannot undo a move.
- **Interrupted move.** The new group and a marker are stored before the commit is sent. The server keeps the
  SHA-256 of the commit it accepted at each epoch (`GET /conversations/:id/commits/:epoch`). If the answer is
  lost, the device follows only when that hash is its own commit's, and drops the attempt otherwise
  (`resolvePqMove`).
- **Calls.** A chat does not move while a call is active in it.

## Rollout

0. First the OpenMLS update with the final suites. It must not be offered on OpenMLS 0.9: key packages
   published under the old code point would have to be purged, and a device remembers for good that it has
   published some.
1. Update the server (adds the `suite` column and the commit hashes) and start it with `PQ_KEY_PACKAGES=1`, which
   makes `/config` say `pq: true`. Old apps are unaffected: requests without a suite mean classical. An app never
   uploads post-quantum key packages to a server that does not announce `pq`.
2. Ship `PQ_AVAILABLE = true`: the switch in Settings becomes usable. Devices publish key packages and can
   follow a move; a chat moves when everyone in it has turned the switch on.

Rollback: before step 2, any build can be restored. After step 2, go back only to builds that contain this code
(`PQ_AVAILABLE = false` again stops new moves only if no chat has moved yet; moved chats need the code and the
key packages to keep working, so from the first move on it stays on). A build without it would continue in the old groups of moved
chats. A moved chat cannot be moved back.

## Cost (measured, `node crates/mls-wasm/test/pq.test.mjs --sizes`)

| | X25519 today | X-Wing hybrid |
|---|---|---|
| MLS module (wasm, gzip) | 620 KB | 651 KB |
| Ordinary message, 256 bytes of text | 389 B | 389 B |
| Key package | 306 B | 2,676 B |
| Welcome + commit, chat of 4 devices | 1.6 + 1.4 KB | 12.2 + 12.1 KB |
| Welcome + commit, 10 devices | 3.9 + 3.3 KB | 30.8 + 30.6 KB |
| Key update commit, 10 devices | 1.3 KB | 17.2 KB |
| Encrypt / decrypt a message (desktop) | 0.7 / 0.9 ms | 2.4 / 1.8 ms |
| Add 9 devices / join / key update | 11 / 4 / 5 ms | 21 / 7 / 12 ms |

Phones are several times slower than these desktop numbers, which still leaves every step well under a tenth of a
second. Server limits are far away (request body 8 MB). Each device keeps 30 post-quantum key packages ready
instead of 60; the stored MLS state grows by roughly 0.3 MB per device.

## Tests

- `node crates/mls-wasm/test/pq.test.mjs`: both suites through the wasm module, no mixing of suites in a group,
  old and new group side by side.
- `node e2e/pq.mjs`: in browsers: a chat moves, history stays, groups, a device that has not updated, linking a
  device after the move, a new chat, and a move cut off half-way.
