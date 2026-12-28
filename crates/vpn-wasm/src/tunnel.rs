// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

//! An OpenVPN client as a machine without a network of its own: packets of the VPN server go in, packets for it come
//! out, and between them IP packets go into the tunnel and come out of it. Whoever uses it moves the bytes (in the
//! browser, the page through GateCape's relay; in the test, a socket).
//!
//! Written from the description of the protocol (the OpenVPN wire protocol draft of the OpenVPN project), not from
//! OpenVPN's code. What it speaks: TLS 1.2 or 1.3 on the control channel (rustls), plain, tls-auth, tls-crypt and
//! tls-crypt-v2 wrapping, certificate and user name with password, data keys from the TLS exporter or, for servers before
//! 2.6, from the old PRF, and AES-256-GCM, AES-128-GCM and ChaCha20-Poly1305 on the data channel.

use std::collections::VecDeque;
use std::io::{Read, Write};
use std::sync::Arc;

use aes::cipher::{KeyIvInit, StreamCipher};
use ring::aead::{self, Aad, LessSafeKey, Nonce, UnboundKey};
use ring::hmac as rhmac;
use ring::rand::{SecureRandom, SystemRandom};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::crypto::{verify_tls12_signature, verify_tls13_signature, CryptoProvider};
use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, PrivateKeyDer, ServerName, UnixTime};
use rustls::{ClientConfig, ClientConnection, DigitallySignedStruct, RootCertStore, SignatureScheme};

type Aes256Ctr = ctr::Ctr128BE<aes::Aes256>;

const HARD_RESET_CLIENT_V2: u8 = 7;
const HARD_RESET_SERVER_V2: u8 = 8;
const SOFT_RESET_V1: u8 = 3;
const CONTROL_V1: u8 = 4;
const ACK_V1: u8 = 5;
const DATA_V1: u8 = 6;
const DATA_V2: u8 = 9;
const HARD_RESET_CLIENT_V3: u8 = 10;
const CONTROL_WKC_V1: u8 = 11;
/// What a peer sends through the tunnel to say that it is still there. Not an IP packet.
const PING: [u8; 16] = [0x2a, 0x18, 0x7b, 0xf3, 0x64, 0x1e, 0xb4, 0xcb, 0x07, 0xed, 0x2d, 0x0a, 0x98, 0x1f, 0xc7, 0x48];
/// TLS bytes in one control packet. The whole packet has to stay under 1250 bytes.
const CHUNK: usize = 1100;
/// The usage "TLS Web Server Authentication" of a certificate, id-kp-serverAuth.
const SERVER_AUTH: &[u8] = &[0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x03, 0x01];
const NOT_A_SERVERS: &str = "its certificate does not say that it is a server's (extended key usage \"TLS Web Server Authentication\"), so it could be any client's of that authority";
const CIPHERS: &str = "AES-256-GCM:AES-128-GCM:CHACHA20-POLY1305";

#[derive(Debug)]
pub struct Failed(pub String);
impl<E: std::fmt::Display> From<E> for Failed {
    fn from(e: E) -> Self {
        Failed(e.to_string())
    }
}
type Res<T> = Result<T, Failed>;
fn fail<T>(why: impl Into<String>) -> Res<T> {
    Err(Failed(why.into()))
}

/// How the control channel is wrapped, with the keys of the profile.
pub enum Wrap {
    Plain,
    /// The shared key file, the direction of the profile (key-direction), and the digest (auth).
    Auth { key: Box<[u8; 256]>, direction: Option<u8>, digest: String },
    Crypt(Box<[u8; 256]>),
    /// The client's own key, and its wrapped form that only the server can open.
    CryptV2 { key: Box<[u8; 256]>, wrapped: Vec<u8> },
}

/// What a profile says, as far as the connection needs it. The page reads the profile (lib/vpn/ovpn.ts) and gives this.
pub struct Profile {
    /// Certificates of the authority, PEM.
    pub ca: String,
    /// The client's certificate and key, PEM, if the profile has them.
    pub cert: Option<(String, String)>,
    pub wrap: Wrap,
    pub user: Option<(String, String)>,
    /// verify-x509-name of the profile: the name the server's certificate must carry, and whether a beginning is enough.
    pub name: Option<(String, bool)>,
    /// peer-fingerprint of the profile: SHA-256 of the certificates the server may show. With these and no authority,
    /// the server is known by its certificate alone.
    pub prints: Vec<[u8; 32]>,
    /// False only to speak with a server as one from before OpenVPN 2.6 would be spoken with (the test does).
    pub exporter: bool,
}

/// Reads "-----BEGIN OpenVPN Static key V1-----", 256 bytes written as hex.
pub fn static_key(text: &str) -> Res<Box<[u8; 256]>> {
    let hex: String = text.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('#') && !l.starts_with("-----")).collect();
    if hex.len() != 512 {
        return fail("The shared key of the profile is not an OpenVPN static key.");
    }
    let mut out = Box::new([0u8; 256]);
    for i in 0..256 {
        out[i] = u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).map_err(|_| Failed("The shared key of the profile is not an OpenVPN static key.".into()))?;
    }
    Ok(out)
}

/// Reads "-----BEGIN OpenVPN tls-crypt-v2 client key-----": the client's key, then its wrapped form.
pub fn crypt_v2_key(text: &str) -> Res<(Box<[u8; 256]>, Vec<u8>)> {
    let b64: String = text.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with("-----")).collect();
    let raw = base64(&b64).ok_or_else(|| Failed("The tls-crypt-v2 key of the profile cannot be read.".into()))?;
    if raw.len() <= 256 + 34 || raw.len() > 256 + 1024 {
        return fail("The tls-crypt-v2 key of the profile has a wrong length.");
    }
    let mut key = Box::new([0u8; 256]);
    key.copy_from_slice(&raw[..256]);
    Ok((key, raw[256..].to_vec()))
}

fn base64(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' => continue,
            _ => return None,
        };
        acc = (acc << 6) | v as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Some(out)
}

// ---------- the server's certificate ----------

/// OpenVPN checks that the server's certificate comes from the authority of the profile, not which name it carries: the
/// profile's authority is the VPN's own. A certificate that says what it may be used for must say "server".
#[derive(Debug)]
struct ByAuthority {
    roots: RootCertStore,
    provider: Arc<CryptoProvider>,
    name: Option<(String, bool)>,
    prints: Vec<[u8; 32]>,
}

/// The common name in the subject of a certificate. Read by hand: the certificate library does not give it out.
fn common_name(cert: &[u8]) -> Option<String> {
    // One piece of DER: its tag, its content, and what follows it.
    fn piece(b: &[u8]) -> Option<(u8, &[u8], &[u8])> {
        let (tag, first) = (*b.first()?, *b.get(1)? as usize);
        let (len, at) = if first < 0x80 {
            (first, 2)
        } else {
            let n = first & 0x7f;
            if n == 0 || n > 3 {
                return None;
            }
            (b.get(2..2 + n)?.iter().fold(0usize, |a, x| a << 8 | *x as usize), 2 + n)
        };
        Some((tag, b.get(at..at + len)?, b.get(at + len..)?))
    }
    let (_, whole, _) = piece(cert)?;
    let (_, mut tbs, _) = piece(whole)?;
    // The version (if it is there), the serial number, the algorithm, the issuer and the validity come before the subject.
    if tbs.first() == Some(&0xa0) {
        tbs = piece(tbs)?.2;
    }
    for _ in 0..4 {
        tbs = piece(tbs)?.2;
    }
    let (_, mut subject, _) = piece(tbs)?;
    let mut found = None;
    while !subject.is_empty() {
        let (_, mut set, rest) = piece(subject)?;
        subject = rest;
        while !set.is_empty() {
            let (_, pair, rest) = piece(set)?;
            set = rest;
            let (tag, oid, value) = piece(pair)?;
            if tag == 6 && oid == [0x55, 0x04, 0x03] {
                found = Some(String::from_utf8_lossy(piece(value)?.1).into_owned());
            }
        }
    }
    found
}
impl ServerCertVerifier for ByAuthority {
    fn verify_server_cert(&self, end: &CertificateDer<'_>, between: &[CertificateDer<'_>], _: &ServerName<'_>, _: &[u8], now: UnixTime) -> Result<ServerCertVerified, rustls::Error> {
        let said = |why: &str| rustls::Error::General(why.to_owned());
        let cert = webpki::EndEntityCert::try_from(end).map_err(|_| said("its certificate cannot be read"))?;
        // The usage "server" has to stand in the certificate, whether the profile asks for it (remote-cert-tls) or not:
        // otherwise anybody with a client certificate of the same authority could play the server.
        if !self.prints.is_empty() {
            let d = ring::digest::digest(&ring::digest::SHA256, end.as_ref());
            if !self.prints.iter().any(|p| p[..] == *d.as_ref()) {
                return Err(said("its certificate is not one of those the profile names (peer-fingerprint)"));
            }
        }
        if let Some((want, prefix)) = &self.name {
            let has = common_name(end.as_ref()).unwrap_or_default();
            if !(has == *want || (*prefix && !want.is_empty() && has.starts_with(want.as_str()))) {
                return Err(said("its certificate carries another name than the profile asks for (verify-x509-name)"));
            }
        }
        // Known by its certificate alone: the profile names no authority.
        if self.roots.is_empty() && !self.prints.is_empty() {
            webpki::EndEntityCert::try_from(end).map_err(|_| said("its certificate cannot be read"))?;
            return Ok(ServerCertVerified::assertion());
        }
        let check = |usage: webpki::KeyUsage| cert.verify_for_usage(self.provider.signature_verification_algorithms.all, &self.roots.roots, between, now, usage, None, None).map(|_| ());
        // First whether it comes from the authority at all, so that the reason given is the right one.
        check(webpki::KeyUsage::server_auth()).map_err(|e| {
            use webpki::Error::*;
            said(match e {
                UnknownIssuer => "its certificate is not from the authority (ca) of the profile",
                CertExpired { .. } => "its certificate has run out",
                CertNotValidYet { .. } => "its certificate is not valid yet; is the clock of this device right?",
                #[allow(deprecated)]
                RequiredEkuNotFound | RequiredEkuNotFoundContext(_) => NOT_A_SERVERS,
                _ => "its certificate did not pass the check",
            })
        })?;
        check(webpki::KeyUsage::required(SERVER_AUTH)).map_err(|_| said(NOT_A_SERVERS))?;
        Ok(ServerCertVerified::assertion())
    }
    fn verify_tls12_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        verify_tls12_signature(m, c, d, &self.provider.signature_verification_algorithms)
    }
    fn verify_tls13_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        verify_tls13_signature(m, c, d, &self.provider.signature_verification_algorithms)
    }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.provider.signature_verification_algorithms.supported_schemes()
    }
}

fn tls(p: &Profile) -> Res<ClientConnection> {
    #[allow(deprecated)] // the name of the provider without post-quantum key exchange, which OpenVPN servers do not speak
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let mut roots = RootCertStore::empty();
    for c in CertificateDer::pem_slice_iter(p.ca.as_bytes()) {
        roots.add(c.map_err(|_| Failed("The certificate of the authority in the profile cannot be read.".into()))?).map_err(|_| Failed("The certificate of the authority in the profile is not one.".into()))?;
    }
    if roots.is_empty() && p.prints.is_empty() {
        return fail("The profile has no certificate of the authority (ca), so the server could not be checked.");
    }
    let b = ClientConfig::builder_with_provider(provider.clone()).with_safe_default_protocol_versions()?.dangerous().with_custom_certificate_verifier(Arc::new(ByAuthority { roots, provider, name: p.name.clone(), prints: p.prints.clone() }));
    let mut config = match &p.cert {
        Some((cert, key)) => {
            let chain: Vec<_> = CertificateDer::pem_slice_iter(cert.as_bytes()).collect::<Result<_, _>>().map_err(|_| Failed("Your certificate in the profile cannot be read.".into()))?;
            let key = PrivateKeyDer::from_pem_slice(key.as_bytes()).map_err(|_| Failed("Your private key in the profile cannot be read. A key that is locked with a passphrase is not supported yet.".into()))?;
            b.with_client_auth_cert(chain, key).map_err(|e| Failed(format!("Your certificate and key do not fit: {e}")))?
        }
        None => b.with_no_client_auth(),
    };
    config.enable_sni = false;
    Ok(ClientConnection::new(Arc::new(config), ServerName::try_from("openvpn.invalid")?)?)
}

// ---------- the data channel ----------

struct DataKey {
    key: LessSafeKey,
    /// The part of the nonce that is never sent.
    iv: [u8; 8],
}
struct DataKeys {
    out: DataKey,
    inn: DataKey,
}
fn data_keys(cipher: &str, block: &[u8; 256]) -> Res<DataKeys> {
    let (alg, len) = match cipher.to_ascii_uppercase().as_str() {
        "AES-256-GCM" => (&aead::AES_256_GCM, 32),
        "AES-128-GCM" => (&aead::AES_128_GCM, 16),
        "CHACHA20-POLY1305" => (&aead::CHACHA20_POLY1305, 32),
        other => return fail(format!("The VPN server wants the cipher {other}, which is not supported. Supported: {CIPHERS}.")),
    };
    let one = |key: &[u8], auth: &[u8]| -> Res<DataKey> {
        let mut iv = [0u8; 8];
        iv.copy_from_slice(&auth[..8]);
        Ok(DataKey { key: LessSafeKey::new(UnboundKey::new(alg, &key[..len]).map_err(|_| Failed("key".into()))?), iv })
    };
    // Client to server first, then server to client: cipher key, then the key whose start is the hidden part of the nonce.
    Ok(DataKeys { out: one(&block[0..64], &block[64..128])?, inn: one(&block[128..192], &block[192..256])? })
}

/// The PRF of TLS 1.0, for the data keys of servers before OpenVPN 2.6.
fn prf10(secret: &[u8], label: &[u8], seed: &[u8], out: &mut [u8]) {
    use ::hmac::{Hmac, Mac};
    fn p<M: Mac + ::hmac::digest::KeyInit + Clone>(secret: &[u8], seed: &[u8], out: &mut [u8]) {
        let base = <M as Mac>::new_from_slice(secret).expect("any key length");
        let mut a = base.clone().chain_update(seed).finalize().into_bytes();
        let mut at = 0;
        while at < out.len() {
            let block = base.clone().chain_update(&a).chain_update(seed).finalize().into_bytes();
            for (o, b) in out[at..].iter_mut().zip(block.iter()) {
                *o ^= b;
            }
            at += block.len();
            a = base.clone().chain_update(&a).finalize().into_bytes();
        }
    }
    let seed = [label, seed].concat();
    let half = secret.len().div_ceil(2);
    out.fill(0);
    p::<Hmac<md5::Md5>>(&secret[..half], &seed, out);
    p::<Hmac<sha1::Sha1>>(&secret[secret.len() - half..], &seed, out);
}

// ---------- the tunnel ----------

/// What the server gave this client.
#[derive(Clone, Debug, Default)]
pub struct Given {
    pub address: [u8; 4],
    pub mask: [u8; 4],
    pub mtu: usize,
    pub dns: Vec<[u8; 4]>,
    pub cipher: String,
}

#[derive(PartialEq, Clone, Copy, Debug)]
enum Step {
    New,
    /// The first packet went out; the server has not answered yet.
    Reset,
    /// Keys are being agreed, and then the settings asked for.
    Making,
    Push,
    Up,
    Down,
}

#[derive(PartialEq, Clone, Copy)]
enum KeyStep {
    Tls,
    /// TLS stands and this side's part of the key exchange went out; the server's is awaited.
    Sent,
    Done,
}

/// One agreement of keys: a TLS session inside control packets with one key number. The first has number 0; the
/// server asks for a new one from time to time (every hour, mostly), and each has its own TLS session and counters.
struct Key {
    id: u8,
    tls: ClientConnection,
    step: KeyStep,
    /// The next number of a control message of mine, and the next one expected from the server.
    next_out: u32,
    next_in: u32,
    /// Numbers of the server's messages that it has not been told about yet.
    acks: Vec<u32>,
    /// What the server said inside TLS and is not read yet.
    said: Vec<u8>,
    key_random: [u8; 48],
    random1: [u8; 32],
    random2: [u8; 32],
}
impl Key {
    fn new(id: u8, profile: &Profile) -> Res<Key> {
        let mut k = Key { id, tls: tls(profile)?, step: KeyStep::Tls, next_out: 0, next_in: 0, acks: Vec::new(), said: Vec::new(), key_random: [0; 48], random1: [0; 32], random2: [0; 32] };
        let rng = SystemRandom::new();
        for b in [&mut k.key_random[..], &mut k.random1[..], &mut k.random2[..]] {
            rng.fill(b).map_err(|_| Failed("no random numbers".into()))?;
        }
        Ok(k)
    }
}

/// The keys of the data channel that came out of one agreement, with their counters.
struct Slot {
    id: u8,
    keys: DataKeys,
    out: u32,
    /// The highest number of a data packet seen, and which of the 64 before it were.
    seen: (u32, u64),
    /// Older keys are still listened to for a while after newer ones came.
    until: u64,
}

pub struct Tunnel {
    profile: Profile,
    step: Step,
    key: Key,
    sid: [u8; 8],
    peer_sid: Option<[u8; 8]>,
    /// The counter of the wrapping (tls-auth, tls-crypt), with the time the tunnel began.
    wrap_id: u32,
    began: u32,
    /// The server asked to get the wrapped key once more, with the first message after its answer.
    resend_wrapped: bool,
    wire: VecDeque<Vec<u8>>,
    ip: VecDeque<Vec<u8>>,
    pushed: String,
    slots: Vec<Slot>,
    cipher: String,
    exporter: bool,
    peer_id: Option<u32>,
    /// A byte before each packet, of servers that have compression switched on without compressing.
    framing: bool,
    given: Given,
    ping: u64,
    ping_restart: u64,
    last_in: u64,
    last_out: u64,
    last_ask: u64,
    /// When the present agreement of keys began: one that does not finish ends the tunnel.
    making_since: u64,
    /// The server's random numbers of the first agreement, until the settings say how the keys are made.
    first_theirs: Option<([u8; 32], [u8; 32])>,
    why: String,
}

impl Tunnel {
    pub fn new(profile: Profile, now_ms: u64) -> Res<Tunnel> {
        let mut sid = [0u8; 8];
        SystemRandom::new().fill(&mut sid).map_err(|_| Failed("no random numbers".into()))?;
        Ok(Tunnel {
            key: Key::new(0, &profile)?,
            step: Step::New,
            sid,
            peer_sid: None,
            // With a tls-crypt-v2 key the counter starts high: that says that the server's "send the key once more" is understood.
            wrap_id: if matches!(profile.wrap, Wrap::CryptV2 { .. }) { 0x0eff_ffff } else { 0 },
            began: (now_ms / 1000) as u32,
            resend_wrapped: false,
            wire: VecDeque::new(),
            ip: VecDeque::new(),
            pushed: String::new(),
            slots: Vec::new(),
            cipher: String::new(),
            exporter: false,
            peer_id: None,
            framing: false,
            given: Given { mtu: 1500, ..Given::default() },
            ping: 10_000,
            ping_restart: 120_000,
            last_in: now_ms,
            last_out: now_ms,
            last_ask: 0,
            making_since: now_ms,
            first_theirs: None,
            why: String::new(),
            profile,
        })
    }

    /// Sends the first packet.
    pub fn start(&mut self) {
        if self.step != Step::New {
            return;
        }
        self.step = Step::Reset;
        let op = if matches!(self.profile.wrap, Wrap::CryptV2 { .. }) { HARD_RESET_CLIENT_V3 } else { HARD_RESET_CLIENT_V2 };
        self.control(op, &[]);
    }
    pub fn is_up(&self) -> bool {
        self.step == Step::Up
    }
    pub fn is_down(&self) -> bool {
        self.step == Step::Down
    }
    /// Why it ended, in words for the person.
    pub fn why(&self) -> &str {
        &self.why
    }
    pub fn given(&self) -> &Given {
        &self.given
    }
    /// How many times keys were agreed anew since the tunnel stands (for the tests).
    pub fn renewed(&self) -> u8 {
        self.slots.last().map(|s| s.id).unwrap_or(0)
    }
    /// The next packet for the VPN server.
    pub fn output(&mut self) -> Option<Vec<u8>> {
        self.wire.pop_front()
    }
    /// The next IP packet that came out of the tunnel.
    pub fn ip_out(&mut self) -> Option<Vec<u8>> {
        self.ip.pop_front()
    }
    fn down(&mut self, why: impl Into<String>) {
        if self.step != Step::Down {
            self.step = Step::Down;
            self.why = why.into();
            self.slots.clear();
        }
    }

    // ----- control packets -----

    fn wrap_key(&self) -> (usize, usize) {
        // Where the keys for my packets and for the server's start in the shared key: (mine, the server's).
        match &self.profile.wrap {
            Wrap::Auth { direction: Some(0), .. } => (0, 128),
            Wrap::Auth { direction: None, .. } => (0, 0),
            // tls-auth with direction 1, and tls-crypt always: the client has the second half.
            _ => (128, 0),
        }
    }
    fn digest(&self) -> rhmac::Algorithm {
        match &self.profile.wrap {
            Wrap::Auth { digest, .. } => match digest.to_ascii_uppercase().as_str() {
                "SHA256" => rhmac::HMAC_SHA256,
                "SHA512" => rhmac::HMAC_SHA512,
                "SHA384" => rhmac::HMAC_SHA384,
                _ => rhmac::HMAC_SHA1_FOR_LEGACY_USE_ONLY,
            },
            _ => rhmac::HMAC_SHA256,
        }
    }

    /// Wraps and queues one control packet. `payload` is empty for an acknowledgement.
    fn control(&mut self, op: u8, payload: &[u8]) {
        let mut op = op;
        let mut tail: Vec<u8> = Vec::new();
        if let Wrap::CryptV2 { wrapped, .. } = &self.profile.wrap {
            if op == HARD_RESET_CLIENT_V3 {
                tail = wrapped.clone();
            } else if self.resend_wrapped && op == CONTROL_V1 {
                self.resend_wrapped = false;
                op = CONTROL_WKC_V1;
                tail = wrapped.clone();
            }
        }
        // The part that tls-crypt hides: what is acknowledged, the number of this message, the message.
        let mut clear = Vec::with_capacity(payload.len() + 48);
        let n = self.key.acks.len().min(if op == ACK_V1 { 8 } else { 4 });
        clear.push(n as u8);
        for id in self.key.acks.drain(..n) {
            clear.extend_from_slice(&id.to_be_bytes());
        }
        if n > 0 {
            clear.extend_from_slice(&self.peer_sid.unwrap_or_default());
        }
        if op != ACK_V1 {
            clear.extend_from_slice(&self.key.next_out.to_be_bytes());
            self.key.next_out += 1;
        }
        clear.extend_from_slice(payload);

        let mut head = vec![(op << 3) | self.key.id];
        head.extend_from_slice(&self.sid);
        let (mine, _) = self.wrap_key();
        let packet = match &self.profile.wrap {
            Wrap::Plain => [head, clear].concat(),
            Wrap::Auth { key, .. } => {
                self.wrap_id += 1;
                let id = [self.wrap_id.to_be_bytes(), self.began.to_be_bytes()].concat();
                let alg = self.digest();
                let n = alg.digest_algorithm().output_len();
                let k = rhmac::Key::new(alg, &key[mine + 64..mine + 64 + n]);
                let mut ctx = rhmac::Context::with_key(&k);
                ctx.update(&id);
                ctx.update(&head);
                ctx.update(&clear);
                [&head[..], ctx.sign().as_ref(), &id, &clear].concat()
            }
            Wrap::Crypt(key) | Wrap::CryptV2 { key, .. } => {
                self.wrap_id += 1;
                head.extend_from_slice(&self.wrap_id.to_be_bytes());
                head.extend_from_slice(&self.began.to_be_bytes());
                let k = rhmac::Key::new(rhmac::HMAC_SHA256, &key[mine + 64..mine + 96]);
                let mut ctx = rhmac::Context::with_key(&k);
                ctx.update(&head);
                ctx.update(&clear);
                let tag = ctx.sign();
                let mut c = Aes256Ctr::new_from_slices(&key[mine..mine + 32], &tag.as_ref()[..16]).expect("lengths");
                c.apply_keystream(&mut clear);
                [&head[..], tag.as_ref(), &clear, &tail].concat()
            }
        };
        self.wire.push_back(packet);
    }

    /// Unwraps a control packet of the server. Gives what tls-crypt would hide. None: not from the server.
    fn unwrap(&self, p: &[u8]) -> Option<Vec<u8>> {
        let (_, theirs) = self.wrap_key();
        match &self.profile.wrap {
            Wrap::Plain => Some(p.get(9..)?.to_vec()),
            Wrap::Auth { key, .. } => {
                let alg = self.digest();
                let n = alg.digest_algorithm().output_len();
                let (head, rest) = (p.get(..9)?, p.get(9..)?);
                let (mac, rest) = (rest.get(..n)?, rest.get(n..)?);
                let (id, clear) = (rest.get(..8)?, rest.get(8..)?);
                let k = rhmac::Key::new(alg, &key[theirs + 64..theirs + 64 + n]);
                rhmac::verify(&k, &[id, head, clear].concat(), mac).ok()?;
                Some(clear.to_vec())
            }
            Wrap::Crypt(key) | Wrap::CryptV2 { key, .. } => {
                let (head, rest) = (p.get(..17)?, p.get(17..)?);
                let (tag, enc) = (rest.get(..32)?, rest.get(32..)?);
                let mut clear = enc.to_vec();
                let mut c = Aes256Ctr::new_from_slices(&key[theirs..theirs + 32], &tag[..16]).ok()?;
                c.apply_keystream(&mut clear);
                let k = rhmac::Key::new(rhmac::HMAC_SHA256, &key[theirs + 64..theirs + 96]);
                rhmac::verify(&k, &[head, &clear[..]].concat(), tag).ok()?;
                Some(clear)
            }
        }
    }

    /// One packet from the VPN server.
    pub fn input(&mut self, p: &[u8], now_ms: u64) {
        if self.step == Step::Down || p.is_empty() {
            return;
        }
        let (op, key_id) = (p[0] >> 3, p[0] & 7);
        if op == DATA_V1 || op == DATA_V2 {
            self.data_in(op, key_id, p, now_ms);
            return;
        }
        if let Err(e) = self.control_in(op, key_id, p, now_ms) {
            self.down(e.0);
        }
        self.pump(now_ms);
    }

    fn control_in(&mut self, op: u8, key_id: u8, p: &[u8], now_ms: u64) -> Res<()> {
        if !matches!(op, HARD_RESET_SERVER_V2 | CONTROL_V1 | ACK_V1 | SOFT_RESET_V1) {
            return Ok(());
        }
        let Some(clear) = self.unwrap(p) else {
            return if self.step == Step::Reset { fail("The VPN server's answer does not fit the shared key of the profile (tls-auth or tls-crypt).") } else { Ok(()) };
        };
        self.last_in = now_ms;
        let sid: [u8; 8] = p[1..9].try_into().unwrap();
        match self.peer_sid {
            None if op == HARD_RESET_SERVER_V2 => self.peer_sid = Some(sid),
            Some(s) if s == sid => {}
            _ => return Ok(()),
        }
        if op == SOFT_RESET_V1 && self.step == Step::Up && self.key.step == KeyStep::Done && key_id == next_key_id(self.key.id) {
            // The server wants new keys: a new agreement begins, with the next key number and counters of its own.
            self.key = Key::new(key_id, &self.profile)?;
            self.making_since = now_ms;
            self.control(SOFT_RESET_V1, &[]);
        }
        if key_id != self.key.id {
            return Ok(()); // of an agreement that is over
        }
        let n = *clear.first().ok_or(Failed("short".into()))? as usize;
        let mut at = 1 + 4 * n + if n > 0 { 8 } else { 0 };
        if op == ACK_V1 {
            return Ok(());
        }
        let id = u32::from_be_bytes(clear.get(at..at + 4).ok_or(Failed("short".into()))?.try_into().unwrap());
        at += 4;
        let payload = &clear[at..];
        if !self.key.acks.contains(&id) {
            self.key.acks.push(id);
        }
        if id != self.key.next_in {
            return Ok(()); // seen before, or one is missing before it (the line is TCP: that does not happen)
        }
        self.key.next_in += 1;
        match op {
            HARD_RESET_SERVER_V2 if self.step == Step::Reset => {
                // A server with tls-crypt-v2 may ask for the wrapped key once more: type 1, length 2, flag 1.
                if payload.len() >= 6 && payload[..4] == [0, 1, 0, 2] && payload[5] & 1 == 1 {
                    self.resend_wrapped = true;
                }
                self.step = Step::Making;
                self.making_since = now_ms;
            }
            CONTROL_V1 if self.step != Step::Reset => {
                self.key.tls.read_tls(&mut &payload[..])?;
                if let Err(e) = self.key.tls.process_new_packets() {
                    let why = match &e {
                        rustls::Error::General(why) => why.clone(),
                        rustls::Error::AlertReceived(a) => format!("it refused this device ({a:?}); the certificate or key of the profile may not be the right one"),
                        other => other.to_string(),
                    };
                    return fail(format!("The VPN server was not accepted: {why}."));
                }
            }
            _ => {}
        }
        Ok(())
    }

    /// Moves everything that can move: TLS bytes out, what the server said in, the steps forward.
    fn pump(&mut self, now_ms: u64) {
        if let Err(e) = self.steps(now_ms) {
            self.down(e.0);
        }
        if self.step == Step::Down {
            return;
        }
        let mut out = Vec::new();
        // Nothing of TLS before the server has answered the first packet.
        while !matches!(self.step, Step::New | Step::Reset) && self.key.tls.wants_write() {
            if self.key.tls.write_tls(&mut out).is_err() {
                break;
            }
        }
        for part in out.chunks(CHUNK) {
            self.control(CONTROL_V1, part);
            self.last_out = now_ms;
        }
        if !self.key.acks.is_empty() {
            self.control(ACK_V1, &[]);
        }
    }

    fn steps(&mut self, now_ms: u64) -> Res<()> {
        if matches!(self.step, Step::New | Step::Reset) {
            return Ok(());
        }
        if self.key.step == KeyStep::Tls && !self.key.tls.is_handshaking() {
            // The check of the server's certificate is behind us: only now do user name and password go out, inside TLS.
            let m = self.key_message();
            self.key.tls.writer().write_all(&m)?;
            self.key.step = KeyStep::Sent;
        }
        if self.key.step != KeyStep::Tls {
            let mut buf = [0u8; 4096];
            loop {
                match self.key.tls.reader().read(&mut buf) {
                    Ok(0) => return fail("The VPN server closed the connection."),
                    Ok(n) => self.key.said.extend_from_slice(&buf[..n]),
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => break,
                    Err(e) => return fail(format!("The VPN server closed the connection: {e}")),
                }
            }
        }
        if self.key.step == KeyStep::Sent {
            if let Some(theirs) = self.their_keys()? {
                self.key.step = KeyStep::Done;
                if self.step == Step::Making {
                    // The first agreement: the settings are asked for, and the keys follow from them.
                    self.step = Step::Push;
                    self.last_ask = 0;
                    self.first_theirs = Some(theirs);
                } else {
                    self.new_slot(theirs, now_ms)?;
                }
            }
        }
        if self.key.step == KeyStep::Done {
            while let Some(end) = self.key.said.iter().position(|b| *b == 0) {
                let line = String::from_utf8_lossy(&self.key.said[..end]).into_owned();
                self.key.said.drain(..=end);
                self.message(&line, now_ms)?;
            }
        }
        if self.step == Step::Push && now_ms.saturating_sub(self.last_ask) >= 3000 {
            self.last_ask = now_ms.max(1);
            self.key.tls.writer().write_all(b"PUSH_REQUEST\0")?;
        }
        Ok(())
    }

    /// The client's part of the key exchange: random numbers, the settings as a line, user name and password, and what this client can do.
    fn key_message(&self) -> Vec<u8> {
        let mut m = vec![0, 0, 0, 0, 2];
        m.extend_from_slice(&self.key.key_random);
        m.extend_from_slice(&self.key.random1);
        m.extend_from_slice(&self.key.random2);
        let text = |m: &mut Vec<u8>, s: &str| {
            m.extend_from_slice(&((s.len() + 1) as u16).to_be_bytes());
            m.extend_from_slice(s.as_bytes());
            m.push(0);
        };
        text(&mut m, "V4,dev-type tun,link-mtu 1549,tun-mtu 1500,proto TCPv4_CLIENT,cipher AES-256-GCM,auth [null-digest],keysize 256,key-method 2,tls-client");
        match &self.profile.user {
            Some((u, p)) => {
                text(&mut m, u);
                text(&mut m, p);
            }
            None => {
                m.extend_from_slice(&[0, 1, 0, 0, 1, 0]);
            }
        }
        // IV_PROTO: packets with a peer id (2), and data keys from the TLS exporter (8).
        let proto = if self.profile.exporter { 10 } else { 2 };
        text(&mut m, &format!("IV_VER=2.6.0\nIV_PLAT=linux\nIV_PROTO={proto}\nIV_NCP=2\nIV_CIPHERS={CIPHERS}\nIV_GUI_VER=GateCape_1\n"));
        m
    }

    /// The server's part of the key exchange, once all of it is there: its two random numbers.
    fn their_keys(&mut self) -> Res<Option<([u8; 32], [u8; 32])>> {
        let s = &self.key.said;
        if s.len() < 5 + 64 + 2 {
            return Ok(None);
        }
        if s[..5] != [0, 0, 0, 0, 2] {
            return fail("The VPN server answered with something that is not OpenVPN's key exchange.");
        }
        // The settings line, the user name and the password (both empty from a server), each with its length.
        let mut at = 5 + 64;
        for _ in 0..3 {
            if s.len() < at + 2 {
                return Ok(None);
            }
            let n = u16::from_be_bytes([s[at], s[at + 1]]) as usize;
            if s.len() < at + 2 + n {
                return Ok(None);
            }
            at += 2 + n;
        }
        let (r1, r2): ([u8; 32], [u8; 32]) = (s[5..37].try_into().unwrap(), s[37..69].try_into().unwrap());
        self.key.said.drain(..at);
        Ok(Some((r1, r2)))
    }

    /// A line the server sent inside TLS.
    fn message(&mut self, line: &str, now_ms: u64) -> Res<()> {
        if let Some(rest) = line.strip_prefix("PUSH_REPLY") {
            if self.step != Step::Push {
                return Ok(());
            }
            self.pushed.push_str(rest);
            // A long list comes in parts; all but the last say that more follows.
            if rest.contains("push-continuation 2") {
                self.last_ask = u64::MAX / 2;
                return Ok(());
            }
            return self.settings(now_ms);
        }
        if line.starts_with("AUTH_FAILED") {
            let said = line.split_once(',').map(|x| x.1).unwrap_or("");
            return fail(if self.profile.user.is_some() { format!("The VPN server refused the user name or the password. {said}") } else { format!("The VPN server refused this device. {said}") });
        }
        if line.starts_with("HALT") || line.starts_with("RESTART") {
            return fail("The VPN server ended the connection.");
        }
        Ok(())
    }

    /// The settings are all there: the address, the cipher, and from them the keys of the data channel. Of what a
    /// server can push, only what this tunnel inside the page needs is taken; nothing pushed changes anything else.
    fn settings(&mut self, now_ms: u64) -> Res<()> {
        let pushed = std::mem::take(&mut self.pushed);
        let (mut cipher, mut exporter) = (String::from("AES-256-GCM"), false);
        for o in pushed.split(',') {
            let w: Vec<&str> = o.split_whitespace().collect();
            let ip = |s: &str| -> Option<[u8; 4]> {
                let p: Vec<u8> = s.split('.').filter_map(|x| x.parse().ok()).collect();
                p.try_into().ok()
            };
            match w.as_slice() {
                ["ifconfig", a, m, ..] => {
                    self.given.address = ip(a).ok_or(Failed("The VPN server gave an address that is not one.".into()))?;
                    // An older kind of server gives the far end's address here instead of a mask; then only that one address is near.
                    self.given.mask = ip(m).filter(|m| m[0] == 255).unwrap_or([255, 255, 255, 255]);
                }
                ["peer-id", n] => self.peer_id = n.parse().ok().filter(|n| *n < 0xff_ffff),
                ["cipher", c] => {
                    // Every cipher the server names has to be one of ours: "none" or an old one is never taken, also not for a moment.
                    if !CIPHERS.split(':').any(|x| x.eq_ignore_ascii_case(c)) {
                        return fail(format!("The VPN server wants the cipher {c}, which is not supported. Supported: {CIPHERS}."));
                    }
                    cipher = c.to_string();
                }
                ["ping", n] => self.ping = n.parse::<u64>().unwrap_or(10).clamp(1, 600) * 1000,
                ["ping-restart", n] => self.ping_restart = n.parse::<u64>().unwrap_or(120).clamp(5, 3600) * 1000,
                ["tun-mtu", n] => self.given.mtu = n.parse::<usize>().unwrap_or(1500).clamp(576, 1500),
                ["key-derivation", "tls-ekm"] => exporter = true,
                ["protocol-flags", flags @ ..] => exporter |= flags.contains(&"tls-ekm"),
                ["dhcp-option", "DNS", a] => {
                    if let Some(a) = ip(a) {
                        if self.given.dns.len() < 4 {
                            self.given.dns.push(a);
                        }
                    }
                }
                // "No compression", said in the old way: nothing is compressed, each packet only gets a byte in front.
                ["comp-lzo", "no"] => self.framing = true,
                // "compress" alone, and its "stub" forms, also compress nothing, but move bytes in ways not built here.
                ["comp-lzo", ..] | ["compress", ..] => {
                    return fail("The VPN server has compression switched on. Compressed tunnels are not supported, because compression can give away what is inside.");
                }
                _ => {}
            }
        }
        if self.given.address == [0; 4] {
            return fail("The VPN server gave this device no address.");
        }
        self.cipher = cipher.clone();
        self.exporter = exporter && self.profile.exporter;
        let theirs = self.first_theirs.take().ok_or(Failed("keys".into()))?;
        self.new_slot(theirs, now_ms)?;
        self.given.cipher = cipher;
        self.step = Step::Up;
        Ok(())
    }

    /// The keys of the data channel from the agreement that has just finished. From now on this side sends with them.
    fn new_slot(&mut self, theirs: ([u8; 32], [u8; 32]), now_ms: u64) -> Res<()> {
        let mut block = [0u8; 256];
        if self.exporter {
            self.key.tls.export_keying_material(&mut block[..], b"EXPORTER-OpenVPN-datakeys", None)?;
        } else {
            let mut master = [0u8; 48];
            prf10(&self.key.key_random, b"OpenVPN master secret", &[&self.key.random1[..], &theirs.0].concat(), &mut master);
            let peer = self.peer_sid.unwrap_or_default();
            prf10(&master, b"OpenVPN key expansion", &[&self.key.random2[..], &theirs.1, &self.sid, &peer].concat(), &mut block);
            master.fill(0);
        }
        let keys = data_keys(&self.cipher, &block)?;
        block.fill(0);
        // The keys before these are listened to for a minute more, for what was on its way; older ones are gone.
        let n = self.slots.len();
        if n > 0 {
            self.slots[n - 1].until = now_ms + 60_000;
            self.slots.drain(..n - 1);
        }
        self.slots.push(Slot { id: self.key.id, keys, out: 0, seen: (0, 0), until: u64::MAX });
        Ok(())
    }

    // ----- data packets -----

    /// An IP packet into the tunnel.
    pub fn ip_in(&mut self, packet: &[u8], now_ms: u64) {
        if self.step == Step::Up {
            self.data_out(packet, now_ms);
        }
    }
    fn data_out(&mut self, packet: &[u8], now_ms: u64) {
        let (peer_id, framing) = (self.peer_id, self.framing);
        let Some(slot) = self.slots.last_mut() else { return };
        if slot.out >= 0xff00_0000 {
            return self.down("This VPN connection has carried as much as its keys allow. Please connect again.");
        }
        slot.out += 1;
        let id = slot.out.to_be_bytes();
        let mut head = match peer_id {
            Some(p) => (((DATA_V2 as u32) << 3 | slot.id as u32) << 24 | p).to_be_bytes().to_vec(),
            None => vec![DATA_V1 << 3 | slot.id],
        };
        let aad = if peer_id.is_some() { [&head[..], &id].concat() } else { id.to_vec() };
        let mut nonce = [0u8; 12];
        nonce[..4].copy_from_slice(&id);
        nonce[4..].copy_from_slice(&slot.keys.out.iv);
        let mut body = Vec::with_capacity(packet.len() + 1);
        if framing {
            body.push(0xfa);
        }
        body.extend_from_slice(packet);
        let Ok(tag) = slot.keys.out.key.seal_in_place_separate_tag(Nonce::assume_unique_for_key(nonce), Aad::from(&aad), &mut body) else { return };
        head.extend_from_slice(&id);
        head.extend_from_slice(tag.as_ref());
        head.extend_from_slice(&body);
        self.wire.push_back(head);
        self.last_out = now_ms;
    }
    fn data_in(&mut self, op: u8, key_id: u8, p: &[u8], now_ms: u64) {
        let framing = self.framing;
        let Some(slot) = self.slots.iter_mut().find(|s| s.id == key_id && s.until > now_ms) else { return };
        let h = if op == DATA_V2 { 4 } else { 1 };
        if p.len() < h + 4 + 16 {
            return;
        }
        let id = u32::from_be_bytes(p[h..h + 4].try_into().unwrap());
        // Each number once: nothing older than the last 64, nothing twice.
        let (top, mask) = slot.seen;
        if id == 0 || (id <= top && (top - id >= 64 || mask >> (top - id) & 1 == 1)) {
            return;
        }
        let mut nonce = [0u8; 12];
        nonce[..4].copy_from_slice(&p[h..h + 4]);
        nonce[4..].copy_from_slice(&slot.keys.inn.iv);
        let aad = if op == DATA_V2 { &p[..8] } else { &p[1..5] };
        // The tag stands before the encrypted part; ring wants it after.
        let mut body = [&p[h + 20..], &p[h + 4..h + 20]].concat();
        let Ok(plain) = slot.keys.inn.key.open_in_place(Nonce::assume_unique_for_key(nonce), Aad::from(aad), &mut body) else { return };
        slot.seen = if id > top { (id, if id - top >= 64 { 1 } else { mask << (id - top) | 1 }) } else { (top, mask | 1 << (top - id)) };
        self.last_in = now_ms;
        let mut plain: &[u8] = plain;
        if framing {
            match plain.first() {
                Some(0xfa) => plain = &plain[1..],
                _ => return, // compressed, which this side never asked for
            }
        }
        if plain == PING || plain.is_empty() {
            return;
        }
        self.ip.push_back(plain.to_vec());
    }

    /// Call a few times a second: keeps the connection alive, and notices when the server is gone.
    pub fn tick(&mut self, now_ms: u64) {
        match self.step {
            Step::New | Step::Down => return,
            Step::Up => {
                if now_ms.saturating_sub(self.last_out) >= self.ping {
                    self.data_out(&PING, now_ms);
                }
                if now_ms.saturating_sub(self.last_in) >= self.ping_restart {
                    self.down("The VPN server does not answer any more.");
                }
                // New keys that were begun have to come: the tunnel never goes on with keys the server wanted replaced.
                if self.key.step != KeyStep::Done && now_ms.saturating_sub(self.making_since) >= 60_000 {
                    self.down("New keys could not be agreed with the VPN server. Please connect again.");
                }
                self.slots.retain(|s| s.until > now_ms);
            }
            _ => {
                if now_ms.saturating_sub(self.last_in) >= 30_000 {
                    self.down(if self.step == Step::Reset { "The VPN server does not answer. Its address or port may be wrong, or the shared key of the profile (tls-auth, tls-crypt) is another one." } else { "The VPN server stopped answering while the connection was being made." });
                }
            }
        }
        self.pump(now_ms);
    }
}

/// Key numbers go 0, 1 ... 7 and then 1 again: 0 is only ever the first.
fn next_key_id(id: u8) -> u8 {
    if id >= 7 { 1 } else { id + 1 }
}
