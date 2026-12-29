// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

//! TLS for the Mail tool in Apps, Tools. A page cannot open a connection to a mail server, so GateCape's server passes
//! the bytes on; the encryption to the mail server begins and ends here, in the browser (rustls). The certificate of
//! the mail server is checked here too, against the authorities that browsers trust and for the name that the person
//! typed. So GateCape's server sees what a router on the way sees: neither the password nor a letter.
//!
//! No sockets here: the page feeds what came from the line and takes what must go out.

use std::io::{self, Read, Write};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::client::{verify_server_name, WebPkiServerVerifier};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::server::ParsedCertificate;
use rustls::time_provider::TimeProvider;
use rustls::{ClientConfig, ClientConnection, RootCertStore};
use wasm_bindgen::prelude::*;

/// The browser's clock: the standard library has none here.
#[derive(Debug)]
struct Clock;
impl TimeProvider for Clock {
    fn current_time(&self) -> Option<UnixTime> {
        Some(UnixTime::since_unix_epoch(Duration::from_millis(js_sys::Date::now() as u64)))
    }
}

/// What a server showed: its certificate, and what is wrong with it. Nothing wrong: the authorities that browsers trust
/// vouch for it, for the name that was asked, today.
type Seen = Arc<Mutex<Option<(Vec<u8>, Vec<&'static str>)>>>;

/// Everything that is wrong with a certificate, for the person who has to decide about it; empty if it passes the check.
/// The library stops at the first thing it finds, and an expired certificate may be for another name or signed by nobody
/// as well. So after a wrong date the check is made once more for a day on which the date was right, and the name is
/// looked at by itself. Only the check for today decides whether the certificate passes.
fn faults(inner: &WebPkiServerVerifier, end_entity: &CertificateDer<'_>, intermediates: &[CertificateDer<'_>], server_name: &ServerName<'_>, ocsp_response: &[u8], now: UnixTime) -> Vec<&'static str> {
    use rustls::{CertificateError as C, Error as E};
    if inner.verify_server_cert(end_entity, intermediates, server_name, ocsp_response, now).is_ok() {
        return Vec::new();
    }
    let mut out: Vec<&'static str> = Vec::new();
    let note = |out: &mut Vec<&'static str>, x: &'static str| if !out.contains(&x) { out.push(x) };
    let mut at = now;
    for _ in 0..4 {
        match inner.verify_server_cert(end_entity, intermediates, server_name, ocsp_response, at) {
            Ok(_) | Err(E::InvalidCertificate(C::NotValidForName | C::NotValidForNameContext { .. })) => break,
            Err(E::InvalidCertificate(C::ExpiredContext { not_after, .. })) => {
                note(&mut out, "expired");
                at = not_after;
            }
            Err(E::InvalidCertificate(C::NotValidYetContext { not_before, .. })) => {
                note(&mut out, "early");
                at = not_before;
            }
            Err(E::InvalidCertificate(C::UnknownIssuer)) => {
                note(&mut out, "unknown");
                break;
            }
            Err(_) => {
                note(&mut out, "other");
                break;
            }
        }
    }
    if !ParsedCertificate::try_from(end_entity).is_ok_and(|c| verify_server_name(&c, server_name).is_ok()) {
        note(&mut out, "name");
    }
    if out.is_empty() {
        out.push("other");
    }
    out
}

/// For servers that seldom have a certificate browsers trust (databases, a git server of one's own): the certificate is
/// checked as always, but one that fails the check does not end the handshake. It is noted, with the result, for the page, which must ask the
/// person or compare it with the one it knows before it sends anything (as the SSH client does with a server's key).
/// That the server holds the certificate's key is still proven here: the signatures of the handshake are checked.
#[derive(Debug)]
struct Shown {
    inner: Arc<WebPkiServerVerifier>,
    seen: Seen,
}
impl ServerCertVerifier for Shown {
    fn verify_server_cert(&self, end_entity: &CertificateDer<'_>, intermediates: &[CertificateDer<'_>], server_name: &ServerName<'_>, ocsp_response: &[u8], now: UnixTime) -> Result<ServerCertVerified, rustls::Error> {
        let wrong = faults(&self.inner, end_entity, intermediates, server_name, ocsp_response, now);
        *self.seen.lock().map_err(|_| rustls::Error::General("lock".into()))? = Some((end_entity.as_ref().to_vec(), wrong));
        Ok(ServerCertVerified::assertion())
    }
    fn verify_tls12_signature(&self, message: &[u8], cert: &CertificateDer<'_>, dss: &rustls::DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        self.inner.verify_tls12_signature(message, cert, dss)
    }
    fn verify_tls13_signature(&self, message: &[u8], cert: &CertificateDer<'_>, dss: &rustls::DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        self.inner.verify_tls13_signature(message, cert, dss)
    }
    fn supported_verify_schemes(&self) -> Vec<rustls::SignatureScheme> {
        self.inner.supported_verify_schemes()
    }
}

fn config(extra_root: Option<Vec<u8>>, seen: Option<Seen>) -> Result<ClientConfig, String> {
    let mut roots = RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    // For the tests only, which play the mail servers themselves: the page gives one only in a development build.
    if let Some(der) = extra_root {
        roots.add(CertificateDer::from(der)).map_err(|e| e.to_string())?;
    }
    // The same crypto library as the SSH client's (ring); its post-quantum key exchange is not in it yet.
    #[allow(deprecated)]
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let builder = ClientConfig::builder_with_details(provider.clone(), Arc::new(Clock)).with_safe_default_protocol_versions().map_err(|e| e.to_string())?;
    Ok(match seen {
        None => builder.with_root_certificates(roots).with_no_client_auth(),
        Some(seen) => {
            let inner = WebPkiServerVerifier::builder_with_provider(Arc::new(roots), provider).build().map_err(|e| e.to_string())?;
            builder.dangerous().with_custom_certificate_verifier(Arc::new(Shown { inner, seen })).with_no_client_auth()
        }
    })
}

#[wasm_bindgen]
pub struct Tls {
    conn: ClientConnection,
    seen: Option<Seen>,
}

#[wasm_bindgen]
impl Tls {
    /// `host` is the name the certificate must be for.
    #[wasm_bindgen(constructor)]
    pub fn new(host: &str, extra_root: Option<Vec<u8>>) -> Result<Tls, JsError> {
        let name = ServerName::try_from(host.to_owned()).map_err(|_| JsError::new("This is not a name of a server."))?;
        let conn = ClientConnection::new(Arc::new(config(extra_root, None).map_err(|e| JsError::new(&e))?), name).map_err(|e| JsError::new(&e.to_string()))?;
        Ok(Tls { conn, seen: None })
    }

    /// For the database client and Git only. As `new`, but a certificate that the authorities do not vouch for does not end the
    /// handshake: after it, `print` and `trusted` say what the server showed, and the page must not send anything
    /// before the person, or the certificate it has kept for this server, has said yes to it.
    pub fn shown(host: &str, extra_root: Option<Vec<u8>>) -> Result<Tls, JsError> {
        let name = ServerName::try_from(host.to_owned()).map_err(|_| JsError::new("This is not a name of a server."))?;
        let seen: Seen = Arc::new(Mutex::new(None));
        let conn = ClientConnection::new(Arc::new(config(extra_root, Some(seen.clone())).map_err(|e| JsError::new(&e))?), name).map_err(|e| JsError::new(&e.to_string()))?;
        Ok(Tls { conn, seen: Some(seen) })
    }

    /// After a handshake begun with `shown`: the server's own certificate (DER), for its name and dates. Empty before it.
    pub fn cert(&self) -> Vec<u8> {
        self.seen.as_ref().and_then(|s| s.lock().ok().and_then(|g| g.clone())).map(|(c, _)| c).unwrap_or_default()
    }

    /// The SHA-256 of that certificate, in hex: what the page keeps and compares. Empty before the handshake.
    pub fn print(&self) -> String {
        let c = self.cert();
        if c.is_empty() {
            return String::new();
        }
        ring::digest::digest(&ring::digest::SHA256, &c).as_ref().iter().map(|b| format!("{b:02x}")).collect()
    }

    /// Whether the authorities that browsers trust vouch for that certificate, for the name that was asked.
    pub fn trusted(&self) -> bool {
        match &self.seen {
            None => !self.conn.is_handshaking(),
            Some(s) => s.lock().ok().and_then(|g| g.as_ref().map(|x| x.1.is_empty())).unwrap_or(false),
        }
    }

    /// What is wrong with it, with commas between: "expired", "early" (not valid yet), "unknown" (signed by nobody that
    /// browsers trust), "name" (for another name), "other". Empty: nothing, or no certificate was seen yet (`trusted` tells).
    pub fn faults(&self) -> String {
        self.seen.as_ref().and_then(|s| s.lock().ok().and_then(|g| g.as_ref().map(|x| x.1.join(",")))).unwrap_or_default()
    }

    /// What came from the line. Answers with what the server said, decrypted; empty while the handshake goes on.
    pub fn feed(&mut self, data: &[u8]) -> Result<Vec<u8>, JsError> {
        let mut from = io::Cursor::new(data);
        let mut plain = Vec::new();
        while (from.position() as usize) < data.len() {
            self.conn.read_tls(&mut from).map_err(|e| JsError::new(&e.to_string()))?;
            self.conn.process_new_packets().map_err(|e| JsError::new(&said(&e)))?;
            match self.conn.reader().read_to_end(&mut plain) {
                Ok(_) => {}
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => {}
                // The line ended without the server's goodbye: what came before it cannot be trusted to be whole.
                Err(e) => return Err(JsError::new(&e.to_string())),
            }
        }
        Ok(plain)
    }

    /// What goes to the server; it leaves with `take`.
    pub fn write(&mut self, data: &[u8]) -> Result<(), JsError> {
        self.conn.writer().write_all(data).map_err(|e| JsError::new(&e.to_string()))
    }

    /// The bytes for the line.
    pub fn take(&mut self) -> Vec<u8> {
        let mut out = Vec::new();
        while self.conn.wants_write() {
            if self.conn.write_tls(&mut out).is_err() {
                break;
            }
        }
        out
    }

    pub fn handshaking(&self) -> bool {
        self.conn.is_handshaking()
    }

    /// Says goodbye; `take` gives the bytes of it.
    pub fn close(&mut self) {
        self.conn.send_close_notify();
    }

    /// For the person who wants to know: "TLSv1_3 TLS13_AES_256_GCM_SHA384".
    pub fn info(&self) -> String {
        let v = self.conn.protocol_version().map(|v| format!("{v:?}")).unwrap_or_default();
        let c = self.conn.negotiated_cipher_suite().map(|c| format!("{:?}", c.suite())).unwrap_or_default();
        format!("{v} {c}")
    }
}

/// The library's words for what people meet, said plainly. The page tells them apart by the first word.
fn said(e: &rustls::Error) -> String {
    use rustls::{CertificateError as C, Error as E};
    match e {
        E::InvalidCertificate(C::NotValidForName) | E::InvalidCertificate(C::NotValidForNameContext { .. }) => "certificate: it is for another name than this server's.".into(),
        E::InvalidCertificate(C::Expired) | E::InvalidCertificate(C::ExpiredContext { .. }) => "certificate: it has expired.".into(),
        E::InvalidCertificate(C::UnknownIssuer) => "certificate: it is signed by nobody that browsers trust (it may be self-signed).".into(),
        E::InvalidCertificate(c) => format!("certificate: {c:?}"),
        other => other.to_string(),
    }
}
