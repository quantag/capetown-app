// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

//! An OpenVPN client for the browser, so that GateCape's SSH client reaches servers that are only inside a VPN.
//! `tunnel` is the OpenVPN connection, `net` a small TCP/IP stack at its end. Both run in the page; GateCape's server
//! only passes the encrypted packets between the page and the VPN server.

pub mod net;
pub mod tunnel;

/// The VPN server is reached over TCP: each packet has its length in two bytes before it.
#[derive(Default)]
pub struct Frames(Vec<u8>);
impl Frames {
    pub fn push(&mut self, bytes: &[u8]) {
        self.0.extend_from_slice(bytes);
    }
    pub fn next(&mut self) -> Option<Vec<u8>> {
        if self.0.len() < 2 {
            return None;
        }
        let n = u16::from_be_bytes([self.0[0], self.0[1]]) as usize;
        if self.0.len() < 2 + n {
            return None;
        }
        let p = self.0[2..2 + n].to_vec();
        self.0.drain(..2 + n);
        Some(p)
    }
    pub fn frame(p: &[u8]) -> Vec<u8> {
        [&(p.len() as u16).to_be_bytes()[..], p].concat()
    }
}

#[cfg(target_arch = "wasm32")]
mod web;
