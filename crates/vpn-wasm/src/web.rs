// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

//! The tunnel and its network stack for the page. The page moves bytes: what the relay brings goes to `feed`, what
//! `step` gives goes to the relay. Nothing here waits or calls out; the page calls `step` after everything it does and
//! a few times a second besides.

use js_sys::Uint8Array;
use smoltcp::iface::SocketHandle;
use wasm_bindgen::prelude::*;

use crate::net::{Line, Net};
use crate::tunnel::{crypt_v2_key, static_key, Profile, Tunnel, Wrap};
use crate::Frames;

fn fail(e: impl AsRef<str>) -> JsValue {
    js_sys::Error::new(e.as_ref()).into()
}

/// "AB:CD:..." or plain hex, 32 bytes.
fn print(text: &str) -> Option<[u8; 32]> {
    let hex: String = text.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    if hex.len() != 64 {
        return None;
    }
    let mut out = [0u8; 32];
    for i in 0..32 {
        out[i] = u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).ok()?;
    }
    Some(out)
}

#[wasm_bindgen]
pub struct Vpn {
    tun: Tunnel,
    net: Option<Net>,
    frames: Frames,
    lines: Vec<Option<SocketHandle>>,
}

#[wasm_bindgen]
impl Vpn {
    /// `wrap`: "", "tls-auth", "tls-crypt" or "tls-crypt-v2", with the key block of the profile in `wrap_key`.
    /// `direction`: the profile's key-direction, or -1. Empty strings where the profile has nothing.
    /// `name`: verify-x509-name; `prints`: the peer-fingerprint values, with commas.
    #[wasm_bindgen(constructor)]
    #[allow(clippy::too_many_arguments)]
    pub fn new(ca: &str, cert: &str, key: &str, wrap: &str, wrap_key: &str, direction: i32, digest: &str, user: &str, password: &str, name: &str, name_prefix: bool, prints: &str, now: f64) -> Result<Vpn, JsValue> {
        let wrap = match wrap {
            "" => Wrap::Plain,
            "tls-auth" => Wrap::Auth { key: static_key(wrap_key).map_err(|e| fail(e.0))?, direction: u8::try_from(direction).ok(), digest: digest.to_owned() },
            "tls-crypt" => Wrap::Crypt(static_key(wrap_key).map_err(|e| fail(e.0))?),
            "tls-crypt-v2" => {
                let (key, wrapped) = crypt_v2_key(wrap_key).map_err(|e| fail(e.0))?;
                Wrap::CryptV2 { key, wrapped }
            }
            _ => return Err(fail("unknown wrapping")),
        };
        let profile = Profile {
            ca: ca.to_owned(),
            cert: (!cert.is_empty()).then(|| (cert.to_owned(), key.to_owned())),
            wrap,
            user: (!user.is_empty()).then(|| (user.to_owned(), password.to_owned())),
            name: (!name.is_empty()).then(|| (name.to_owned(), name_prefix)),
            prints: prints.split(',').filter(|x| !x.is_empty()).map(print).collect::<Option<_>>().ok_or_else(|| fail("A fingerprint in the profile (peer-fingerprint) cannot be read."))?,
            exporter: true,
        };
        let mut tun = Tunnel::new(profile, now as u64).map_err(|e| fail(e.0))?;
        tun.start();
        Ok(Vpn { tun, net: None, frames: Frames::default(), lines: Vec::new() })
    }

    /// Bytes that the relay brought from the VPN server.
    pub fn feed(&mut self, bytes: &[u8], now: f64) {
        self.frames.push(bytes);
        while let Some(p) = self.frames.next() {
            self.tun.input(&p, now as u64);
        }
    }

    /// Moves everything on, and gives the bytes for the VPN server (may be none).
    pub fn step(&mut self, now: f64) -> Uint8Array {
        let now = now as u64;
        self.tun.tick(now);
        if self.tun.is_up() && self.net.is_none() {
            let g = self.tun.given().clone();
            let mut seed = [0u8; 8];
            let _ = ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut seed);
            self.net = Some(Net::new(g.address, g.mask, g.mtu, u64::from_le_bytes(seed), now));
        }
        if let Some(n) = self.net.as_mut() {
            while let Some(p) = self.tun.ip_out() {
                n.from_tunnel(p);
            }
            n.poll(now);
            while let Some(p) = n.to_tunnel() {
                self.tun.ip_in(&p, now);
            }
        }
        let mut out = Vec::new();
        while let Some(p) = self.tun.output() {
            out.extend_from_slice(&Frames::frame(&p));
        }
        Uint8Array::from(&out[..])
    }

    /// "connecting", "up" or "down".
    pub fn state(&self) -> String {
        if self.tun.is_down() { "down" } else if self.tun.is_up() { "up" } else { "connecting" }.into()
    }
    pub fn why(&self) -> String {
        self.tun.why().to_owned()
    }
    /// The address the VPN server gave, and the cipher: "10.8.0.2 AES-256-GCM".
    pub fn given(&self) -> String {
        let g = self.tun.given();
        format!("{}.{}.{}.{} {}", g.address[0], g.address[1], g.address[2], g.address[3], g.cipher)
    }

    /// Starts a TCP connection to a machine behind the VPN, by its IPv4 address. Gives its number.
    pub fn open(&mut self, address: &str, port: u16) -> Result<u32, JsValue> {
        let parts: Vec<u8> = address.split('.').filter_map(|x| x.parse().ok()).collect();
        let to: [u8; 4] = parts.try_into().map_err(|_| fail("Behind a VPN a server is reached by its IPv4 address, such as 10.8.0.1."))?;
        let net = self.net.as_mut().ok_or_else(|| fail("The VPN is not connected."))?;
        let h = net.open(to, port).map_err(fail)?;
        self.lines.push(Some(h));
        Ok(self.lines.len() as u32 - 1)
    }
    fn handle(&self, id: u32) -> Option<SocketHandle> {
        self.lines.get(id as usize).copied().flatten()
    }
    /// "connecting", "open", "ending" (the far end closed, something is left to read) or "closed".
    pub fn line(&self, id: u32) -> String {
        match (self.net.as_ref(), self.handle(id)) {
            (Some(n), Some(h)) if !self.tun.is_down() => match n.line(h) {
                Line::Connecting => "connecting",
                Line::Open => "open",
                Line::Ending => "ending",
                Line::Closed => "closed",
            },
            _ => "closed",
        }
        .into()
    }
    /// Takes as much as fits now, and says how much that was; the page keeps the rest for later.
    pub fn write(&mut self, id: u32, bytes: &[u8]) -> u32 {
        match (self.net.as_mut(), self.lines.get(id as usize).copied().flatten()) {
            (Some(n), Some(h)) => n.write(h, bytes) as u32,
            _ => 0,
        }
    }
    pub fn read(&mut self, id: u32) -> Uint8Array {
        match (self.net.as_mut(), self.lines.get(id as usize).copied().flatten()) {
            (Some(n), Some(h)) => Uint8Array::from(&n.read(h)[..]),
            _ => Uint8Array::new_with_length(0),
        }
    }
    /// Ends a connection from this side; the far end is told with the next step.
    pub fn close(&mut self, id: u32, now: f64) {
        if let (Some(n), Some(h)) = (self.net.as_mut(), self.lines.get(id as usize).copied().flatten()) {
            n.drop_line(h, now as u64);
            self.lines[id as usize] = None;
        }
    }
}
