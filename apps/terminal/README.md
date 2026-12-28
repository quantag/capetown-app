# GateCape for the terminal

For Linux, macOS and FreeBSD: chats and groups with the keyboard only, also over SSH, and `capetown send` for scripts.
How to install and use it: https://gatecape.com/terminal/. All commands: `capetown help`.

## How it is built

There is no second copy of the protocol here. The program runs the web client's own engine
(`apps/web/src/lib/engine.ts`) and the same OpenMLS module (`crates/mls-wasm`) inside Node.js. `vite.config.ts` puts
both into one file and swaps five small modules of the web client for the ones in `src/replace`: storage, the server's
address, the message sound, and the stores of the Vault and the Calendar (the terminal has neither and keeps nothing of them). 

`build.sh` packs that file for each system. On Linux it becomes one program with Node.js. On macOS the two lie side by
side, so that Node.js keeps Apple's signature, and because the one-file form does not start on Intel Macs. FreeBSD gets
only the file, and runs it with the Node.js of its packages. There `install.sh` writes a small starter.

| File | What |
|---|---|
| `src/main.ts` | arguments, passphrase, exit codes |
| `src/app.ts` | linking with a QR code, signing out, start |
| `src/client.ts`, `src/jobs.ts` | what the screen and the commands do with the engine |
| `src/tui.ts`, `src/screen.ts`, `src/input.ts`, `src/keys.ts` | the screen and the keyboard |
| `src/line.ts` | `--line`: plain lines, with no full screen |
| `src/store.ts` | the encrypted SQLite file |
| `src/remote.ts` | hands a command over to a GateCape that is already open |
| `src/env.ts` | the few things of a browser page the engine asks for |

## Rules to keep

- **Everything somebody else wrote goes through `clean()`** (or `fileName()`) before it reaches the terminal: names,
  titles, texts, file names, errors of the server. A terminal obeys control characters.
- An account that joined by QR code counts as linked only after the person has said that it is theirs (`linked()`).
- One process per account folder. The SQLite file is locked for as long as the program runs, because the encryption
  state must never fork. Other commands go through the socket or wait.
- A script's message is sent, or it fails and is taken back. Nothing stays in the queue behind the script's back.
- `send` never guesses a chat: an id, a `@username` (of somebody I have a chat with), an exact group title, or `saved`.
  What a name meant at its first use is remembered; another chat needs `capetown forget`.
- In `--line` everything is printed by `print()`, and the chat being written to changes only through `/to`. What was
  printed stays in the terminal's history (tmux, logs), also when the message is deleted or disappears later.
- The exit codes and the `--json` fields are used by other people's scripts. Add to them, do not change them.

## What is kept on the computer

`~/.local/share/capetown` (`CAPETOWN_DIR`), folder 0700 and files 0600. Every value in the SQLite file is sealed with
AES-256-GCM. The key is in the file `key` next to it, or, after `capetown passphrase`, locked with scrypt. Without a
passphrase this protects a stray copy of the database, not against somebody who can read the whole folder.

## Work on it

```sh
pnpm install && pnpm build:mls
pnpm --filter @capetown/terminal test       # text, keys, wrapping
node e2e/terminal.mjs                       # against a local server and a browser; TERMINAL_BIN tests a built program
bash apps/terminal/build.sh                 # out/capetown-*.gz, for all systems
```

The bundle runs with Node.js 24 or newer: `node apps/terminal/dist/capetown.cjs`.

## Publish a version

1. Run `e2e/terminal.mjs` with the built program. After a change of the installer, the store, the socket or the screen,
   run `.github/workflows/terminal-systems.yml` by hand too: the same test on macOS and FreeBSD.
2. Raise `version` in `package.json`. On the default branch `.github/workflows/linux-app.yml` then builds the
   programs, puts them into the release `linux` of the open repository, and prints their SHA-256 sums.
3. Put the version and the sums into `release.json` and publish the information site. From then on the installer
   (`install.sh`) hands out the new version, and installed programs mention it within a day.
