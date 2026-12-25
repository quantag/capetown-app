# Running your own CapeTown server

The backend is a handful of Docker services (`docker-compose.yml`): the API, its monitor, PostgreSQL, Redis and a
LiveKit server for calls. A web server in front terminates HTTPS and proxies to them; they listen on `127.0.0.1` only.
LiveKit's media and TURN ports are the exception and must be reachable directly.

| Host | Served by |
|---|---|
| `<domain>` | the static PWA (`pnpm build` output of `apps/web`), settings in `apache/capetown-site.conf` |
| `api.<domain>` | proxy to `127.0.0.1:8380` (API and WebSocket) |
| `livekit.<domain>` | proxy to `127.0.0.1:7880` (LiveKit signalling, WebSocket) |
| `turn.<domain>` | LiveKit directly: UDP 3478, TCP 5349 |

Steps:

1. Copy `.env.example` to `.env` and fill it in: your domain, your own Google OAuth client ID, a database
   password, a LiveKit secret (`openssl rand -hex 32`) and VAPID keys (`npx web-push generate-vapid-keys`).
   Copy `livekit.yaml` to `livekit.local.yaml`, put your domain in it, and set `LIVEKIT_CONFIG=./livekit.local.yaml`
   in `.env`. The TURN certificate and key go into `turn-tls/` as `fullchain.pem` and `privkey.pem`.
2. `docker compose up -d --build` in this folder.
3. Install the Apache examples from `apache/` (Apache 2.4.47 or newer) with your host names and certificates. The
   host names are also in the `Content-Security-Policy` line of `apache/capetown-site.conf`.
4. Open TCP 7881 and 5349 and UDP 3478 and 50000 to 60000 for calls.
5. Build the PWA: the tools are listed in `docs/DEVELOPMENT.md`; then `pnpm install`, `pnpm build:mls` and
   `VITE_API_URL=https://api.<domain> pnpm --filter @capetown/web build`. Publish `apps/web/dist`.
   Delete `.well-known/webauthn` from it: that file names CapeTown's own second address. Keep it only if you have a
   second address too, and put yours in.

## In a local network

The server can stand in your own network and needs no address on the public internet: nobody outside has to reach it.
It still needs a way out to the internet, and so do the devices:

- **A real domain name.** Google sign-in accepts only `https` addresses under a public domain ending, no bare IP
  address and no `.local`. Take a name of a domain you own, such as `chat.example.org`, and let your own DNS point it
  and `api.`, `livekit.` and `turn.` at the server's local address.
- **Certificates.** Browsers need valid ones. Let's Encrypt gives them to a server it cannot reach through a DNS record
  (`certbot certonly --manual --preferred-challenges dns`); a certificate authority of your own works if every device trusts it.
- **Sign-in with Google** is the only way to make an account. The device that signs in loads Google's page and the
  server fetches Google's public keys. A network with no internet at all is not supported yet.
- **Notifications** to a closed app go through the push service of the browser's maker. With the app open, messages
  arrive without it.
- **Calls** stay in the network. In `livekit.local.yaml` set `use_external_ip: false`, and `enabled: false` under `turn`
  if all devices reach the server directly.

`DEV_LOGIN` must never be set in production: it lets anyone sign in as any email.

The service `monitor` checks the other services and the public addresses every 30 seconds and sends a web push to
the official account's devices when one stops working (`apps/server/src/monitor.ts`;
`docker compose exec monitor node dist/monitor.js status` shows what it sees, `... test` sends a test alert).

The commands for the person who runs the server (roles, the official support account, the moderation log) are in
`apps/server/src/cli.ts` and `apps/server/src/official-cli.ts`; run them inside the API container.
