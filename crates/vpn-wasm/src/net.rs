// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

//! A small TCP/IP stack (smoltcp) that lives at the tunnel's end inside the page: it has the address the VPN server
//! gave, and opens TCP connections to machines behind the VPN. Nothing of the device's own network goes through it.

use std::collections::VecDeque;

use smoltcp::iface::{Config, Interface, SocketHandle, SocketSet};
use smoltcp::phy::{Device, DeviceCapabilities, Medium, RxToken, TxToken};
use smoltcp::socket::tcp;
use smoltcp::time::{Duration, Instant};
use smoltcp::wire::{HardwareAddress, IpAddress, IpCidr, Ipv4Address};

/// IP packets between the stack and the tunnel.
struct Pipe {
    from_tunnel: VecDeque<Vec<u8>>,
    to_tunnel: VecDeque<Vec<u8>>,
    mtu: usize,
}
struct Rx(Vec<u8>);
struct Tx<'a>(&'a mut VecDeque<Vec<u8>>);
impl RxToken for Rx {
    fn consume<R, F: FnOnce(&[u8]) -> R>(self, f: F) -> R {
        f(&self.0)
    }
}
impl TxToken for Tx<'_> {
    fn consume<R, F: FnOnce(&mut [u8]) -> R>(self, len: usize, f: F) -> R {
        let mut b = vec![0u8; len];
        let r = f(&mut b);
        self.0.push_back(b);
        r
    }
}
impl Device for Pipe {
    type RxToken<'a> = Rx;
    type TxToken<'a> = Tx<'a>;
    fn receive(&mut self, _: Instant) -> Option<(Rx, Tx<'_>)> {
        let p = self.from_tunnel.pop_front()?;
        Some((Rx(p), Tx(&mut self.to_tunnel)))
    }
    fn transmit(&mut self, _: Instant) -> Option<Tx<'_>> {
        // Not more waiting than the page can pass on in one go.
        (self.to_tunnel.len() < 256).then(|| Tx(&mut self.to_tunnel))
    }
    fn capabilities(&self) -> DeviceCapabilities {
        let mut c = DeviceCapabilities::default();
        c.medium = Medium::Ip;
        c.max_transmission_unit = self.mtu;
        c
    }
}

pub struct Net {
    pipe: Pipe,
    iface: Interface,
    sockets: SocketSet<'static>,
    port: u16,
}

#[derive(PartialEq, Clone, Copy, Debug)]
pub enum Line {
    Connecting,
    Open,
    /// The far end will send no more; what it sent may still be read.
    Ending,
    Closed,
}

impl Net {
    pub fn new(address: [u8; 4], mask: [u8; 4], mtu: usize, seed: u64, now_ms: u64) -> Net {
        let mut pipe = Pipe { from_tunnel: VecDeque::new(), to_tunnel: VecDeque::new(), mtu };
        let mut config = Config::new(HardwareAddress::Ip);
        config.random_seed = seed;
        let mut iface = Interface::new(config, &mut pipe, Instant::from_millis(now_ms as i64));
        let prefix = u32::from_be_bytes(mask).leading_ones() as u8;
        let me = Ipv4Address::new(address[0], address[1], address[2], address[3]);
        iface.update_ip_addrs(|a| {
            let _ = a.push(IpCidr::new(IpAddress::Ipv4(me), prefix));
        });
        // Everything goes into the tunnel; the VPN server decides where it may go from there.
        let _ = iface.routes_mut().add_default_ipv4_route(me);
        Net { pipe, iface, sockets: SocketSet::new(Vec::new()), port: 49152 + (seed % 16000) as u16 }
    }
    /// An IP packet that came out of the tunnel.
    pub fn from_tunnel(&mut self, p: Vec<u8>) {
        if self.pipe.from_tunnel.len() < 1024 {
            self.pipe.from_tunnel.push_back(p);
        }
    }
    /// The next IP packet for the tunnel.
    pub fn to_tunnel(&mut self) -> Option<Vec<u8>> {
        self.pipe.to_tunnel.pop_front()
    }
    pub fn poll(&mut self, now_ms: u64) {
        self.iface.poll(Instant::from_millis(now_ms as i64), &mut self.pipe, &mut self.sockets);
    }
    /// Starts a TCP connection to a machine behind the VPN.
    pub fn open(&mut self, to: [u8; 4], port: u16) -> Result<SocketHandle, String> {
        let mut s = tcp::Socket::new(tcp::SocketBuffer::new(vec![0; 256 * 1024]), tcp::SocketBuffer::new(vec![0; 128 * 1024]));
        s.set_timeout(Some(Duration::from_secs(60)));
        s.set_keep_alive(Some(Duration::from_secs(30)));
        s.set_nagle_enabled(false);
        self.port = if self.port >= 65000 { 49152 } else { self.port + 1 };
        s.connect(self.iface.context(), (IpAddress::v4(to[0], to[1], to[2], to[3]), port), self.port).map_err(|e| e.to_string())?;
        Ok(self.sockets.add(s))
    }
    pub fn line(&self, h: SocketHandle) -> Line {
        let s = self.sockets.get::<tcp::Socket>(h);
        match s.state() {
            tcp::State::SynSent | tcp::State::SynReceived => Line::Connecting,
            tcp::State::Closed | tcp::State::TimeWait | tcp::State::Listen => Line::Closed,
            _ if !s.may_recv() => if s.can_recv() { Line::Ending } else { Line::Closed },
            _ => Line::Open,
        }
    }
    /// Takes as much as fits; gives how much that was.
    pub fn write(&mut self, h: SocketHandle, data: &[u8]) -> usize {
        self.sockets.get_mut::<tcp::Socket>(h).send_slice(data).unwrap_or(0)
    }
    pub fn read(&mut self, h: SocketHandle) -> Vec<u8> {
        let s = self.sockets.get_mut::<tcp::Socket>(h);
        let mut out = Vec::new();
        while s.can_recv() {
            match s.recv(|b| (b.len(), b.to_vec())) {
                Ok(b) if !b.is_empty() => out.extend_from_slice(&b),
                _ => break,
            }
        }
        out
    }
    pub fn close(&mut self, h: SocketHandle) {
        self.sockets.get_mut::<tcp::Socket>(h).close();
    }
    /// Ends a connection from our side at once. The far end is told (a reset goes out now), then it is forgotten.
    pub fn drop_line(&mut self, h: SocketHandle, now: u64) {
        self.sockets.get_mut::<tcp::Socket>(h).abort();
        self.poll(now);
        self.sockets.remove(h);
    }
}
