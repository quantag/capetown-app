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
2. `docker compose up -d --build` in this folder.
3. Install the Apache examples from `apache/` (Apache 2.4.47 or newer) with your host names and certificates.
4. Open TCP 7881 and 5349 and UDP 3478 and 50000 to 60000 for calls.
5. Build the PWA with `VITE_API_URL=https://api.<domain>` and publish `apps/web/dist`.

`DEV_LOGIN` must never be set in production: it lets anyone sign in as any email.

The service `monitor` checks the other services and the public addresses every 30 seconds and sends a web push to
the official account's devices when one stops working (`apps/server/src/monitor.ts`;
`docker compose exec monitor node dist/monitor.js status` shows what it sees, `... test` sends a test alert).

The commands for the person who runs the server (roles, the official support account, the moderation log) are in
`apps/server/src/cli.ts` and `apps/server/src/official-cli.ts`; run them inside the API container.
