# Trial: SSH through OpenVPN from a page

What was proven on 2026-12-27, and how to run it again.

1. `bash trial/servers.sh` starts real OpenVPN 2.6 servers on TCP, an SSH server and a byte source (root, `/dev/net/tun`).
2. Without a browser: `cargo run --release --example trial -- 127.0.0.1:11940 /tmp/ovpn/pki crypt 10.8.0.1 2222`
   (wrap `plain|auth|crypt|crypt2` with the port that fits; add `old` for the data keys of servers before 2.6;
   add `new anna "right horse" nocert` on port 11945; target port 9 measures a download).
3. In a page: build this crate and `crates/ssh-wasm`, put both `pkg` folders as `vpn/` and `ssh/` beside
   `index.html` in `/tmp/trial` with a copy of `/tmp/ovpn/pki`, then
   `node server.cjs <path of the ws package>` and `node run.cjs`.

`server.cjs` stands in for GateCape's relay and has none of its rules. It is for the trial only.
