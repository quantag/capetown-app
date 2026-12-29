# Development

Requirements: Node 22, pnpm 10, Rust with `wasm32-unknown-unknown`, PostgreSQL 16,
optionally Docker for LiveKit.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130   # must match crates/mls-wasm/Cargo.lock
pnpm install
pnpm build:mls                                     # builds apps/web/src/mls/pkg, lib/ssh/pkg, lib/mail/pkg and lib/vpn/pkg (needs clang)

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

- The SSH client (Apps, Tools): `crates/ssh-wasm` is russh for the browser, `apps/web/src/lib/ssh` the connection
  and what is kept (passwords and keys behind the device's check, `safe.ts`, or in the Vault, through `lib/vault/apps.ts`), `apps/server/src/ssh.ts` the line that passes the encrypted bytes to the SSH server. The rules
  of that line (who, where to, how many) stand at the top of the file. `SSH_RELAY=all|admin|off`; locally
  `SSH_RELAY_PRIVATE=1` lets it reach this machine, which e2e/ssh.mjs needs.
- VPN (Apps, Tools): profiles of the person's own OpenVPN servers, for the SSH client ("Connect through"). Not a VPN
  for the device. `crates/vpn-wasm` is an OpenVPN client of our own for the browser, written from the description of
  the protocol (`tunnel.rs`, no IO of its own; rustls for the control channel), with smoltcp as the TCP/IP stack at
  the tunnel's end (`net.rs`); TCP only. `apps/server/src/vpn.ts` passes the encrypted packets on; its rules stand at
  the top of the file (the first bytes must be the start of an OpenVPN connection and the far end must answer as
  one, limits, never mail ports). `apps/web/src/lib/vpn`: `ovpn.ts` reads a profile and says what cannot work,
  `store.ts` keeps it without its private parts, `keys.ts` keeps those in the Vault and nowhere else, `line.ts` is one
  tunnel per profile. `VPN_RELAY=all|admin|off`. Tests: `apps/web/test/vpn.test.ts`, `apps/server/test/vpn.test.ts`,
  `e2e/vpn.mjs` (starts real OpenVPN servers: needs `openvpn`, root or sudo and /dev/net/tun, and says so when it
  cannot), `crates/vpn-wasm/trial` for trying by hand.
- Mail (Apps, Tools): a client for IMAP, POP3 and SMTP. A page cannot open a connection to a mail server, so
  `apps/server/src/mail.ts` passes the bytes on, as `ssh.ts` does; its rules stand at the top of the file (only the
  ports of mail programs, never 25; nothing unencrypted but the request to start TLS; limits). TLS runs in the browser:
  `crates/tls-wasm` is rustls with Mozilla's list of authorities, `apps/web/src/lib/mail/line.ts` drives it, so the
  password and the letters are never readable on our server. `imap.ts`, `pop3.ts`, `smtp.ts` are the protocols,
  `box.ts` one mailbox for the window whichever it is, `mime.ts` writes and reads letters (reading by postal-mime),
  `clean.ts` reduces a letter's HTML (DOMPurify, no remote pictures) before `ui/Mail.tsx` shows it in a frame that can
  run and load nothing. `pictures.ts` fetches a letter's pictures when the person asks, over `/picture-line`, a kind of
  the Tester's line (`PICTURE_RELAY=all|admin|off`), and they enter the letter as data. Passwords: `safe.ts` (behind the device's check, a passkey of its own) or the Vault; letters
  are not kept on the device. `MAIL_RELAY=all|admin|off`. Tests: `apps/web/test/mail.test.ts` (run with tsx from
  apps/server), `apps/server/test/mail.test.ts`, and `e2e/mail.mjs`, which plays the mail servers itself
  (`e2e/fixtures/mail-servers.mjs`) with an authority of its own; only a development build reads that authority
  (`mail-test-root`), and only with `SSH_RELAY_PRIVATE=1` does the line reach this machine and other ports.
- PC (Apps, Development, admins only for now): a Linux machine per account on the server. `deploy/pc/` is the service
  with the machines (a Docker of its own, gVisor, the door `door.mjs`), `deploy/pc.sh` sets it up, and what guards what
  stands in `deploy/README.md`, "PC". `apps/server/src/pc.ts` asks who may and passes the terminal on, through one socket
  file (`PC_DOOR`); `lib/pc/line.ts` and `ui/Pc.tsx` are the app; `lib/pc/files.ts` is its files over SFTP, which FM and
  `lib/code/server.ts` take for a server with the id `pc`; `ui/TermScreen.tsx` is the terminal's screen, shared with
  the SSH client. Tests: `apps/server/test/pc.test.ts`, `e2e/pc.mjs` (plays the service; `PC_REAL=1` for a real one).
- Git (Apps, Development): repositories of GitHub and other git servers as folders on the Disk. `lib/git/worker.ts` is
  isomorphic-git in a worker with its files in memory; it has no network and no token. What it asks for goes through
  `engine.ts`, which lets out only git's own three addresses of the open repository (`remote.ts`, `allowed`), over
  https (`https.ts`, `http.ts`, the server's line `/git-line` in `tester.ts`, `GIT_RELAY`, table `git_lines`,
  `cli git-who`; a certificate browsers would not take is shown and pinned for that one server, `certs.ts`, never for
  the large public services) or SSH (`ssh.ts`, `git` in `crates/ssh-wasm`, which can run nothing but git's two services). Tokens:
  the Vault, and memory for ten minutes (`tokens.ts`). `repo.ts` keeps a repository on the Disk: the files as any
  others, and a folder `.git` with packs and one file `state`, written last, in one step with taking away the one
  before (`POST /disk/pack`, many small files at once). Caps on what a stranger's repository may hold: `packCheck.ts`,
  `CAPS` in `worker.ts`, `DIFF` in `diff.ts`. Tests: `apps/web/test/git.test.ts` (against the git of this computer),
  `e2e/git-cert.mjs` (certificates, passwords, the X),
  `e2e/disk-pack.mjs` (what `/disk/pack` refuses), `e2e/git.mjs` (plays the servers, `e2e/fixtures/git-servers.mjs`).
- DB (Apps, Tools): a client for PostgreSQL databases. `apps/server/src/pg.ts` is a byte line (`/pg`) like Mail's,
  with PostgreSQL's own opening: it sends the request for encryption itself, the far end must answer with the one
  byte `S` and nothing more, and from then on only what begins with a TLS handshake passes. Ports from 1024, public
  addresses only, limits per account, address and place in `shared.ts`, table `db_lines` (14 days, `cli db-who`),
  switch `DB_RELAY`. The protocol (`lib/db/wire.ts`: SCRAM-SHA-256 with the server's signature checked, md5 only
  inside TLS or a tunnel, no COPY, caps on rows, cell and bytes) and TLS (`Tls.shown` in `crates/tls-wasm`) run in
  the browser. A certificate is treated like an SSH host key: one with a trusted chain passes, any other is asked
  about once and kept per place (`lib/db/connect.ts`); a changed one stops the connection. Through an SSH tunnel
  (`Connection.forward` in `lib/ssh/client.ts`, `forward` and `knock` in `crates/ssh-wasm`) nothing passes our
  server's `/pg`. Passwords are Vault entries with the place in `site` (`lib/db/store.ts` `vaultSite`, `keptFor`).
  Nothing runs by itself: a connection or a kept statement that came from another device waits for a press.
  Tests: `apps/web/test/db.test.ts`, `apps/server/test/pg.test.ts`, `e2e/db.mjs`.
- Tester (Apps, Tools): suites of requests to a person's own web services, with checks on each answer. Built like
  Mail: `apps/server/src/tester.ts` is a byte line (`/tester`) that passes only what begins with a TLS handshake, to
  port 443 or a port from 1024 up at a public address, one request a line, with small numbers per account (all through
  `shared.ts`); TLS (`crates/tls-wasm`) and HTTP/1.1 (`lib/tester/http.ts`) run in the browser, so no request and no
  answer is readable on our server. `lib/tester/checks.ts` has the checks (no imports, also for the Monitor),
  `run.ts` runs a suite and holds the rule for secrets: a secret is an entry of the Vault whose `site` names the
  service (`vaultSite`), and it goes only into a request whose address names that service before any value of an
  answer is put in (the part before the first `?` names the service; a secret may stand in the query). A request's
  sign-in (`Step.auth`: Bearer, Basic, API key) is written out by `withAuth` as a header or a part of the query
  before that rule runs, so it obeys it like a header typed by hand. `lib/tester/bring.ts` reads a Postman
  collection, a Postman environment and a cURL line, and writes cURL: it runs nothing of a file (scripts are counted
  and left out) and takes no secret from one (each becomes a secret variable with no value).
  Redirects are not followed; answers are shown as text. `TESTER_RELAY=all|admin|off`. Tests:
  `apps/web/test/tester.test.ts`, `apps/server/test/tester.test.ts`, `e2e/tester.mjs` (plays the services itself, with
  the authority of the mail tests).

- The Monitor (Apps, Tools): checks whether web sites and servers answer. A page cannot ask another site, so
  `apps/server/src/probe.ts` asks (POST /probe): one GET to a web site, answering with the status, the time and the
  certificate's end, or a look at the greeting of an SSH server; its rules stand at the top of the file (who, public
  addresses only, ports, limits in the shared store, the row in `probe_lines`). `CHECKS=all|admin|off`.
  `apps/web/src/lib/monitor`: `store.ts` the list and the kept results (the list is synced between a person's devices,
  lib/tools/sync.ts), `check.ts` what a result means, `inside.ts` the one read-only command for a Linux server and the
  reading of its answer, `look.ts` the sign-in through the SSH client (`Connection.once`, `exec` in crates/ssh-wasm),
  which never asks a question: an unknown or changed server key stops it. Tests: `apps/web/test/monitor.test.ts` (tsx,
  from apps/server), `apps/server/test/probe.test.ts`, `e2e/monitor.mjs` (needs `SSH_RELAY_PRIVATE=1` to reach this machine).
  A server behind a VPN (`Machine.via`, a profile id): checked on the device by `lib/monitor/through.ts` through
  the tunnel of lib/vpn/line.ts (the entry's own address and port, a wait for the SSH greeting, nothing sent), never
  by POST /probe. RULE: only a press opens the Vault; a round the Monitor starts itself uses `standing()`, which
  never makes a tunnel. Test: the Monitor part of e2e/vpn.mjs (needs a real OpenVPN server).
  Servers that report by themselves: `apps/server/src/beat.ts`, table `probe_beats`, routes GET /probe/beats, PUT and
  DELETE /probe/beats/:id, and the open GET or POST /beat/<token> that a cron line calls (token kept as a hash, no
  body read, logged as /beat/-). `sweep()` tells after five minutes of silence, not while the fault may be this
  node's own. App: `lib/monitor/beat.ts`, the `Reports` part of ui/Monitor.tsx. Test: e2e/monitor.mjs with POST
  /dev/beats-run (moves the times, takes `ours` in place of the look at the node's own line).
  The third kind, an API: `{kind:'api', url, want}` with `want` = `{status?, ms?, text?, path?, equals?}` (Want in
  probe.ts, the same shape in lib/monitor/store.ts). Only for `text` or `path` is the answer read, up to 64 KB,
  compared by `holds()` on the server, and only `match`/`miss` goes back. Status and time are judged where the result
  is judged (`judge` in check.ts, `badness` in watch.ts). No header and no key can be sent.
  Alerts while the app is closed: `apps/server/src/watch.ts`. Only for what a person turns the switch on for, the
  server keeps the address (table `probe_watches`) and checks it every 5 minutes with the same functions as POST
  /probe (`targetOf`, `placeOf`, `askTarget`), claimed by one node at a time (`FOR UPDATE SKIP LOCKED`). `step()` holds
  the rules against false alarms (two bad checks a minute apart, two good ones for "answers again", nothing while
  the fault is probably here: `ownFault()` asks the places in `CHECK_ANCHORS`, or without them counts the different
  places that fail; a hold ends after 15 more bad answers). The alert is `pushNote` in push.ts (`{t:'site', h, s}`; public/sw.js makes the words;
  APNs gets a sentence with no name). Routes GET /probe/watches, PUT and DELETE /probe/watches/:id; the app asks the
  server which are watched (`lib/monitor/watch.ts`), it keeps no flag of its own. Tests: `apps/server/test/watch.test.ts`,
  `e2e/monitor.mjs` with POST /dev/watches-run (DEV_LOGIN only: every watch is due at once, the answer lists the
  alerts), the words in `e2e/alerts.mjs`.

- The translator (Apps, Tools): `apps/web/src/lib/translate` runs Bergamot in a worker on the device. `packs.ts`
- Cars (Apps, AI): `apps/web/src/lib/cars`. The library is `src/assets/cars.bin`, made by `tools/cars/fetch.py` and `build.py` from Wikidata and Wikipedia. A photo is named on the device by `worker.ts` (ONNX Runtime) with `eye.onnx` and `names.bin`, made by `tools/cars/vectors.py`. They are in no repository: `pack.ts` holds where they are published and their sums, and `vite.cars.ts` fetches them at build (kept in `node_modules/.cache/capetown-cars`) and puts them next to the site under `/cars/`. After a new library run `vectors.py` again, publish the two files in a new folder and write the folder and the new sums into `pack.ts`.
  lists the language packs with their sums; `vite.translate.ts` fetches them (about 250 MB) when the site is built,
  keeps them in `apps/web/node_modules/.cache`, and puts them into the built site. The texts never leave the device.

- The Calendar (Apps, Tools): scheduled calls are read from the messages of the chats (`engine.scheduledCalls`), never
  copied. Own events are in `apps/web/src/lib/calendar`: `dates.ts` (what an event is, repeats, reminders; tested by
  `apps/web/test/calendar.test.ts`) and `store.ts` (kept encrypted, sent to the person's own devices, newest version wins).
  Tasks (`apps/web/src/lib/tasks`, window `ui/Tasks.tsx`, tests `apps/web/test/tasks.test.ts` and `e2e/tasks.mjs`) are kept and
  sent the same way, but their store is not in the first download: everybody takes it from `engine.tasksStore()`.

  Math (`apps/web/src/lib/math`, window `ui/Math.tsx`) is a computer algebra system of our own, small and with no
  library: `expr.ts` (expressions in exact numbers, kept tidy by `add`, `mul`, `pow`, `fn`), `algebra.ts`
  (multiplying out, polynomials, factors, `simplify`), `calc.ts` (derivatives, antiderivatives, limits), `solve.ts`,
  `parse.ts` (a line as people write it; nothing is ever run as a program, so the Content-Security-Policy stays as it
  is), `run.ts` (a worksheet: names, functions, commands) and `show.ts` (one line of text, and the picture that
  `ui/MathView.tsx` draws: use that component wherever a formula is to be shown, it knows nothing of the window).
  Two rules keep answers honest: every answer of `solve` is put back into the equation with decimal numbers, and
  every antiderivative is compared with the function at a few points, before either is shown. Work is counted
  (`tick`) so that no line can hold the page still. Tests: `apps/web/test/math.test.ts`, `e2e/math.mjs`.

  Calendar files (iCalendar, RFC 5545) are read and written on the device by `lib/calendar/ics.ts`, tested by
  `apps/web/test/ics.test.ts` and `e2e/calendar-file.mjs`. An event of a file always gets the same id (a hash of its
  UID), so the file read again changes the event and makes no second one; `planIcs` says what a file would change
  before anything is kept. A series keeps the clock of its place (`zone`), a changed day (RECURRENCE-ID) leaves the
  series and becomes an event of its own, a rhythm the calendar has no words for is taken with its first day only and
  the person is told. `ui/CalendarFile.tsx` is the one window for a file, in the Calendar, on a file in a chat and on an
  invitation in Mail; it and `ics.ts` are fetched when a file is opened, never with the first download. One deviation
  from the format: a monthly series on the 29th to 31st takes the last day of a shorter month here, where the format
  leaves that month out.
  Calendars followed by address: `lib/calendar/subs.ts` (the list, same on all devices through lib/tools/sync.ts as
  `calendar.sub`; what each device fetched, kept apart from own events), `fetch.ts` (https through the line
  `/calendar-line`, a kind of the Tester's line in apps/server/src/tester.ts, with lib/tester/http.ts and line.ts),
  `follow.ts` (first fetch, later ones, secret addresses through the Vault: an address goes only to the site its
  Vault entry names, and is never followed to another site), `ui/CalendarSubs.tsx`. `CALENDAR_RELAY=all|admin|off`.
  Accounts at a calendar server (CalDAV, reading only): `lib/calendar/dav.ts`. Its `ask` is the one place that adds
  the name and password, and refuses any site but the one the Vault entry names; a move to another site during
  discovery asks the person first. Answers are XML from outside: capped, and refused with a DOCTYPE or entities.
  Every request is a line of its own and counted by the server, so a refresh asks once when nothing changed.
- MultiAI (Apps, AI): `ui/MultiAi.tsx` with `MultiAiForms.tsx` and `MultiAiText.tsx`, `lib/multiai/`: `prompts.ts` (what the
  AIs are told), `room.ts` (who speaks when; knows no window and no company), `vendors.ts` (how each company is asked and
  what its models refuse), `net.ts` (how a question leaves the device), `store.ts`. The device asks Anthropic, OpenAI,
  Google and DeepSeek directly (connect-src in deploy/apache/capetown-site.conf); a service of the person's own choice
  goes over `/ai-line`, a kind of the Tester's line, `AI_RELAY=all|admin|off`. A key lies in the Vault, is held in the open
  window alone, and goes only to the service that its Vault entry names. An answer is drawn as elements, never as a page.
  Tests: `e2e/calendar-subs.mjs`, apps/server/test/tester.test.ts.
- Astro (Apps, Tools): the sky over a town. `apps/web/src/lib/astro/sky.ts` works out the Sun, the Moon, the planets
  (astronomy-engine) and turns the stars of `assets/sky.json` (made by `tools/sky/build.mjs`) into the sky of a place;
  `sats.ts` works out satellites and their passes (satellite.js, its JavaScript part only: the public pages allow no
  WebAssembly); `ui/astroSky.ts` draws the map. `apps/server/src/sky.ts` gets the orbits from CelesTrak and keeps
  their rules; like the weather it asks only when it can say who asks, so not on localhost; `SKY_URL` gives it another
  source, as e2e/astro.mjs does. Tests: `apps/web/test/astro.test.ts`, `apps/server/test/sky.test.ts`, `e2e/astro.mjs`.
- The Weather (Apps, Tools): `apps/web/src/lib/weather/places.ts` finds towns on the device, in a list made by
  `tools/places/build.py`; `forecast.ts` turns a forecast into days and words (tested by `apps/web/test/weather.test.ts`).
  `apps/server/src/weather.ts` gets the forecasts from MET Norway and keeps their rules. It asks them only when it can
  say who asks (`WEATHER_CONTACT`), so not on localhost; `WEATHER_URL` gives it another source, as e2e/weather.mjs does.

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
