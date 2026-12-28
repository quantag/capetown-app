// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

//! The tunnel against a real OpenVPN server, without a browser:
//!   cargo run --release --example trial -- <vpn host:port> <pki dir> <wrap: plain|auth|crypt|crypt2> <target ip> <port> [words]
//! Connects, opens a TCP connection through the tunnel and prints the first line the target says. Words after that:
//!   old             the data keys as servers before OpenVPN 2.6 make them
//!   nocert          no client certificate
//!   user=<name> pass=<password>
//!   hold=<seconds>  stays connected that long, then opens a second connection (for new keys in between)
//!   name=<name> [prefix]   the name the server's certificate must carry (verify-x509-name)
//!   replay          gives every packet of the server to the tunnel twice
//! With target port 9 (the test's byte source) it measures a download.
use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::{Duration, Instant};

use capetown_vpn::net::{Line, Net};
use capetown_vpn::tunnel::{crypt_v2_key, static_key, Profile, Tunnel, Wrap};
use capetown_vpn::Frames;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let word = |w: &str| a.iter().skip(6).any(|x| x == w);
    let value = |w: &str| a.iter().skip(6).find_map(|x| x.strip_prefix(w).map(str::to_owned));
    let read = |f: &str| std::fs::read_to_string(format!("{}/{f}", a[2])).unwrap();
    let wrap = match a[3].as_str() {
        "plain" => Wrap::Plain,
        "auth" => Wrap::Auth { key: static_key(&read("ta.key")).unwrap(), direction: Some(1), digest: "SHA1".into() },
        "crypt" => Wrap::Crypt(static_key(&read("tc.key")).unwrap()),
        _ => {
            let (key, wrapped) = crypt_v2_key(&read("tc2c.key")).unwrap();
            Wrap::CryptV2 { key, wrapped }
        }
    };
    let user = value("user=").map(|u| (u, value("pass=").unwrap_or_default()));
    let profile = Profile { ca: read("ca.crt"), cert: (!word("nocert")).then(|| (read("client.crt"), read("client.key"))), wrap, user, name: value("name=").map(|n| (n, word("prefix"))), prints: Vec::new(), exporter: !word("old") };
    let hold = value("hold=").map(|h| h.parse::<u64>().unwrap()).unwrap_or(0);
    let t0 = Instant::now();
    let now = || t0.elapsed().as_millis() as u64 + std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as u64 - t0.elapsed().as_millis() as u64;
    let mut sock = TcpStream::connect(&a[1]).unwrap();
    sock.set_nodelay(true).unwrap();
    sock.set_read_timeout(Some(Duration::from_millis(5))).unwrap();
    let mut tun = Tunnel::new(profile, now()).unwrap_or_else(|e| {
        println!("DOWN: {}", e.0);
        std::process::exit(2)
    });
    tun.start();
    let (mut frames, mut buf) = (Frames::default(), vec![0u8; 65536]);
    let mut net: Option<Net> = None;
    let mut line = None;
    let target: [u8; 4] = a[4].split('.').map(|x| x.parse().unwrap()).collect::<Vec<u8>>().try_into().unwrap();
    let port: u16 = a[5].parse().unwrap();
    let (mut got, mut first, mut said, mut second) = (0usize, None, false, false);
    let (mut data_in, mut ip_out) = (0u32, 0u32);
    loop {
        match sock.read(&mut buf) {
            Ok(0) => {
                println!("DOWN: the VPN server closed the line");
                std::process::exit(2);
            }
            Ok(n) => frames.push(&buf[..n]),
            Err(_) => {}
        }
        while let Some(p) = frames.next() {
            if p[0] >> 3 == 9 || p[0] >> 3 == 6 {
                data_in += 1;
            }
            tun.input(&p, now());
            if word("replay") {
                tun.input(&p, now());
            }
        }
        tun.tick(now());
        if tun.is_down() {
            println!("DOWN: {}", tun.why());
            std::process::exit(2);
        }
        if tun.is_up() && net.is_none() {
            let g = tun.given().clone();
            println!("up after {} ms: address {:?} mask {:?} cipher {} mtu {}", t0.elapsed().as_millis(), g.address, g.mask, g.cipher, g.mtu);
            let mut n = Net::new(g.address, g.mask, g.mtu, t0.elapsed().as_nanos() as u64, now());
            line = Some(n.open(target, port).unwrap());
            net = Some(n);
        }
        if let (Some(n), Some(h)) = (net.as_mut(), line) {
            while let Some(p) = tun.ip_out() {
                ip_out += 1;
                n.from_tunnel(p);
            }
            n.poll(now());
            let b = n.read(h);
            if !b.is_empty() {
                if !said || second {
                    println!("the target says: {:?}", String::from_utf8_lossy(&b[..b.len().min(40)]));
                    if second || (port != 9 && hold == 0) {
                        if word("replay") {
                            // The server's pings are data packets that are no IP packets; all else must come out exactly once.
                            println!("data packets from the server: {data_in}, each given twice; IP packets out of the tunnel: {ip_out}");
                        }
                        if hold > 0 {
                            println!("keys agreed anew {} times", tun.renewed());
                        }
                        return;
                    }
                    said = true;
                    first = Some(Instant::now());
                }
                got += b.len();
            }
            n.poll(now());
            while let Some(p) = n.to_tunnel() {
                tun.ip_in(&p, now());
            }
            if hold > 0 && said && !second && first.unwrap().elapsed() > Duration::from_secs(hold) {
                second = true;
                line = Some(n.open(target, port).unwrap());
            }
            if port == 9 && n.line(h) == Line::Closed && said {
                let s = first.unwrap().elapsed().as_secs_f64();
                println!("{} bytes in {:.2} s = {:.1} MB/s", got, s, got as f64 / s / 1e6);
                return;
            }
        }
        while let Some(p) = tun.output() {
            sock.write_all(&Frames::frame(&p)).unwrap();
        }
        if t0.elapsed() > Duration::from_secs(60 + hold) {
            println!("DOWN: no result in time");
            std::process::exit(3);
        }
    }
}
