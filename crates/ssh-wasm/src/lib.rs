// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

//! The SSH protocol for the SSH client in Apps, Tools. All of SSH runs here, in the browser: key exchange, the check of
//! the server's key, sign-in and encryption (by russh). The page moves the bytes through GateCape's server, which sees
//! only what a router on the way would see.
//!
//! russh wants futures that can move between threads; JavaScript values cannot. So nothing of JavaScript goes into russh:
//! channels lead to small tasks here that call the page.

use std::cell::RefCell;
use std::io;
use std::pin::Pin;
use std::rc::Rc;
use std::sync::Arc;
use std::task::{ready, Context, Poll};

use futures::channel::{mpsc, oneshot};
use futures::{Stream, StreamExt};
use js_sys::{Array, Function, Object, Promise, Reflect, Uint8Array};
use russh::client::{self, AuthResult, Handle, KeyboardInteractiveAuthResponse};
use russh::keys::{Algorithm, HashAlg, PrivateKey, PrivateKeyWithHashAlg, PublicKeyOrCertificate};
use russh::{ChannelMsg, ChannelWriteHalf, MethodKind, MethodSet};
use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{spawn_local, JsFuture};

// ---------- the line to the page ----------

/// What comes from the page is read here, what is written goes to the page.
struct Wire {
    rx: mpsc::UnboundedReceiver<Vec<u8>>,
    left: Vec<u8>,
    at: usize,
    tx: mpsc::UnboundedSender<Vec<u8>>,
}

impl AsyncRead for Wire {
    fn poll_read(mut self: Pin<&mut Self>, cx: &mut Context<'_>, buf: &mut ReadBuf<'_>) -> Poll<io::Result<()>> {
        while self.at >= self.left.len() {
            match ready!(Pin::new(&mut self.rx).poll_next(cx)) {
                Some(b) => {
                    self.left = b;
                    self.at = 0;
                }
                None => return Poll::Ready(Ok(())), // the end of the line
            }
        }
        let n = buf.remaining().min(self.left.len() - self.at);
        let at = self.at;
        buf.put_slice(&self.left[at..at + n]);
        self.at += n;
        Poll::Ready(Ok(()))
    }
}

impl AsyncWrite for Wire {
    fn poll_write(self: Pin<&mut Self>, _: &mut Context<'_>, buf: &[u8]) -> Poll<io::Result<usize>> {
        match self.tx.unbounded_send(buf.to_vec()) {
            Ok(()) => Poll::Ready(Ok(buf.len())),
            Err(_) => Poll::Ready(Err(io::ErrorKind::BrokenPipe.into())),
        }
    }
    fn poll_flush(self: Pin<&mut Self>, _: &mut Context<'_>) -> Poll<io::Result<()>> {
        Poll::Ready(Ok(()))
    }
    fn poll_shutdown(self: Pin<&mut Self>, _: &mut Context<'_>) -> Poll<io::Result<()>> {
        self.tx.close_channel();
        Poll::Ready(Ok(()))
    }
}

// ---------- the server's key ----------

type KeyQuestion = (String, String, oneshot::Sender<bool>);

struct Guard {
    ask: mpsc::UnboundedSender<KeyQuestion>,
}

impl client::Handler for Guard {
    type Error = russh::Error;

    /// The page decides, by comparing with the key it knows or by asking the person. No answer means no.
    /// A key that changes later, in the same connection, is refused by russh itself (check_server_key_rekey).
    async fn check_server_key(&mut self, key: &PublicKeyOrCertificate) -> Result<bool, Self::Error> {
        let PublicKeyOrCertificate::PublicKey { key, .. } = key else {
            return Ok(false); // certificates are not asked for (see `preferred` below)
        };
        let (yes, answer) = oneshot::channel();
        let q = (key.algorithm().as_str().to_owned(), key.fingerprint(HashAlg::Sha256).to_string(), yes);
        if self.ask.unbounded_send(q).is_err() {
            return Ok(false);
        }
        Ok(answer.await.unwrap_or(false))
    }
}

// ---------- helpers ----------

fn fail(e: impl std::fmt::Display) -> JsValue {
    js_sys::Error::new(&e.to_string()).into()
}

fn set(o: &Object, k: &str, v: impl Into<JsValue>) {
    let _ = Reflect::set(o, &k.into(), &v.into());
}

/// Calls the page and waits, should it answer with a promise.
async fn call(f: &Function, args: &[JsValue]) -> Result<JsValue, JsValue> {
    let list: Array = args.iter().collect();
    JsFuture::from(Promise::resolve(&f.apply(&JsValue::NULL, &list)?)).await
}

fn refused(methods: &MethodSet, partial: bool) -> JsValue {
    let o = Object::new();
    set(&o, "ok", false);
    // One step was right and the server wants another one (a key and then a code, for example).
    set(&o, "partial", partial);
    let list = Array::new();
    for m in methods.iter() {
        list.push(&JsValue::from_str(match m {
            MethodKind::Password => "password",
            MethodKind::PublicKey => "publickey",
            MethodKind::KeyboardInteractive => "keyboard-interactive",
            _ => continue,
        }));
    }
    set(&o, "methods", list);
    o.into()
}

fn accepted() -> JsValue {
    let o = Object::new();
    set(&o, "ok", true);
    o.into()
}

fn auth_result(r: AuthResult) -> JsValue {
    match r {
        AuthResult::Success => accepted(),
        AuthResult::Failure { remaining_methods, partial_success } => refused(&remaining_methods, partial_success),
    }
}

fn asked(r: KeyboardInteractiveAuthResponse) -> JsValue {
    match r {
        KeyboardInteractiveAuthResponse::Success => accepted(),
        KeyboardInteractiveAuthResponse::Failure { remaining_methods, partial_success } => refused(&remaining_methods, partial_success),
        KeyboardInteractiveAuthResponse::InfoRequest { name, instructions, prompts } => {
            let o = Object::new();
            set(&o, "ok", false);
            set(&o, "name", name);
            set(&o, "text", instructions);
            let list = Array::new();
            for p in prompts {
                let q = Object::new();
                set(&q, "text", p.prompt);
                set(&q, "echo", p.echo);
                list.push(&q);
            }
            set(&o, "prompts", list);
            o.into()
        }
    }
}

// ---------- the connection ----------

/// One connection to one server, with one terminal.
#[wasm_bindgen]
pub struct Ssh {
    feed: mpsc::UnboundedSender<Vec<u8>>,
    // Sign-in is one step after the other; the lock is async because each step waits for the server.
    handle: Rc<futures::lock::Mutex<Option<Handle<Guard>>>>,
    ask: RefCell<Option<mpsc::UnboundedSender<KeyQuestion>>>,
    wire: RefCell<Option<Wire>>,
    // Typing and new window sizes, in the order they came.
    input: RefCell<Option<mpsc::UnboundedSender<Input>>>,
    // What the page writes to a subsystem (SFTP), in the order it came.
    sub: RefCell<Option<mpsc::UnboundedSender<Input>>>,
}

enum Input {
    Data(Vec<u8>),
    Size(u32, u32),
}

#[wasm_bindgen]
impl Ssh {
    /// `send(bytes)` puts bytes on the line; `on_key(algorithm, fingerprint)` answers whether the server's key is right
    /// (it may answer with a promise).
    #[wasm_bindgen(constructor)]
    pub fn new(send: Function, on_key: Function) -> Ssh {
        let (feed, rx) = mpsc::unbounded();
        let (tx, mut out) = mpsc::unbounded::<Vec<u8>>();
        let (ask, mut questions) = mpsc::unbounded::<KeyQuestion>();
        spawn_local(async move {
            while let Some(b) = out.next().await {
                if send.call1(&JsValue::NULL, &Uint8Array::from(b.as_slice())).is_err() {
                    break;
                }
            }
        });
        spawn_local(async move {
            while let Some((alg, print, yes)) = questions.next().await {
                let ok = call(&on_key, &[alg.into(), print.into()]).await;
                let _ = yes.send(matches!(ok, Ok(v) if v.as_bool() == Some(true)));
            }
        });
        Ssh {
            feed,
            handle: Rc::new(futures::lock::Mutex::new(None)),
            ask: RefCell::new(Some(ask)),
            wire: RefCell::new(Some(Wire { rx, left: Vec::new(), at: 0, tx })),
            input: RefCell::new(None),
            sub: RefCell::new(None),
        }
    }

    /// Bytes that came from the server.
    pub fn feed(&self, bytes: &[u8]) {
        let _ = self.feed.unbounded_send(bytes.to_vec());
    }

    /// The line is gone: everything that waits ends.
    pub fn hangup(&self) {
        self.feed.close_channel();
    }

    /// The greeting, the exchange of keys, and the check of the server's key.
    /// `known`: the kind of key this server is known by, asked for first, so that a server with several keys shows the
    /// same one again and does not look changed.
    pub async fn handshake(&self, known: Option<String>) -> Result<(), JsValue> {
        let (Some(wire), Some(ask)) = (self.wire.borrow_mut().take(), self.ask.borrow_mut().take()) else {
            return Err(fail("already connected"));
        };
        // `..Default::default()` cannot be used on this type outside russh.
        let mut config = client::Config::default();
        config.client_id = russh::SshId::Standard("SSH-2.0-CapeTown".into());
        // Host certificates are left out: checking one needs the authority's key, and nobody could enter that here.
        let mut keys = config.preferred.key.to_vec();
        keys.retain(|k| !matches!(k, Algorithm::Dsa) && !matches!(k, Algorithm::Rsa { hash: None }));
        if let Some(k) = known {
            keys.sort_by_key(|a| a.as_ref() != k && !(k == "ssh-rsa" && a.clone().is_rsa()));
        }
        config.preferred.key = keys.into();
        let h = client::connect_stream(Arc::new(config), wire, Guard { ask }).await.map_err(fail)?;
        *self.handle.lock().await = Some(h);
        Ok(())
    }

    /// Asks which ways to sign in the server offers.
    pub async fn methods(&self, user: String) -> Result<JsValue, JsValue> {
        let mut g = self.handle.lock().await;
        let h = g.as_mut().ok_or_else(|| fail("not connected"))?;
        Ok(auth_result(h.authenticate_none(user).await.map_err(fail)?))
    }

    pub async fn password(&self, user: String, password: String) -> Result<JsValue, JsValue> {
        let mut g = self.handle.lock().await;
        let h = g.as_mut().ok_or_else(|| fail("not connected"))?;
        Ok(auth_result(h.authenticate_password(user, password).await.map_err(fail)?))
    }

    pub async fn key(&self, user: String, private: String, passphrase: Option<String>) -> Result<JsValue, JsValue> {
        let key = read_key(&private, passphrase.as_deref())?;
        let mut g = self.handle.lock().await;
        let h = g.as_mut().ok_or_else(|| fail("not connected"))?;
        // An RSA key signs with SHA-2; the server may have said which one it takes. Never SHA-1.
        let hash = if key.algorithm().is_rsa() {
            Some(h.best_supported_rsa_hash().await.map_err(fail)?.flatten().unwrap_or(HashAlg::Sha512))
        } else {
            None
        };
        let r = h.authenticate_publickey(user, PrivateKeyWithHashAlg::new(Arc::new(key), hash)).await.map_err(fail)?;
        Ok(auth_result(r))
    }

    /// The server asks its own questions (a password, a code). The answer is the first set of them.
    pub async fn ask(&self, user: String) -> Result<JsValue, JsValue> {
        let mut g = self.handle.lock().await;
        let h = g.as_mut().ok_or_else(|| fail("not connected"))?;
        Ok(asked(h.authenticate_keyboard_interactive_start(user, None::<String>).await.map_err(fail)?))
    }

    pub async fn answer(&self, answers: Vec<String>) -> Result<JsValue, JsValue> {
        let mut g = self.handle.lock().await;
        let h = g.as_mut().ok_or_else(|| fail("not connected"))?;
        Ok(asked(h.authenticate_keyboard_interactive_respond(answers).await.map_err(fail)?))
    }

    /// Opens the terminal and stays until it ends. `on_data(bytes)` may answer with a promise: the next bytes wait for
    /// it, and the server is told to wait too, so a flood of output cannot fill the memory.
    /// Answers with the exit status, or undefined when the server gave none.
    pub async fn shell(&self, cols: u32, rows: u32, on_data: Function) -> Result<Option<u32>, JsValue> {
        let channel = {
            let g = self.handle.lock().await;
            let h = g.as_ref().ok_or_else(|| fail("not connected"))?;
            h.channel_open_session().await.map_err(fail)?
        };
        let (mut read, write) = channel.split();
        write.request_pty(false, "xterm-256color", cols, rows, 0, 0, &[]).await.map_err(fail)?;
        write.request_shell(true).await.map_err(fail)?;
        let (tx, rx) = mpsc::unbounded();
        *self.input.borrow_mut() = Some(tx);
        spawn_local(typing(write, rx));
        let mut status = None;
        while let Some(m) = read.wait().await {
            match m {
                ChannelMsg::Data { data } | ChannelMsg::ExtendedData { data, .. } => {
                    call(&on_data, &[Uint8Array::from(&data[..]).into()]).await?;
                }
                ChannelMsg::ExitStatus { exit_status } => status = Some(exit_status),
                ChannelMsg::Failure => return Err(fail("The server gave no terminal.")),
                ChannelMsg::Close => break,
                _ => {}
            }
        }
        self.input.borrow_mut().take();
        Ok(status)
    }

    /// Runs one command with no terminal and gathers what it prints, up to `max` bytes (more ends it). For the Monitor,
    /// which reads a server's load, memory and disks so. Answers {status, out}; status is undefined when the server gave none.
    pub async fn exec(&self, command: String, max: u32) -> Result<JsValue, JsValue> {
        let mut channel = {
            let g = self.handle.lock().await;
            let h = g.as_ref().ok_or_else(|| fail("not connected"))?;
            h.channel_open_session().await.map_err(fail)?
        };
        channel.exec(true, command).await.map_err(fail)?;
        let mut out: Vec<u8> = Vec::new();
        let mut status = None;
        while let Some(m) = channel.wait().await {
            match m {
                // What it prints as errors is not part of the answer.
                ChannelMsg::Data { data } => {
                    if out.len() + data.len() > max as usize {
                        let _ = channel.close().await;
                        return Err(fail("The server answered with more than was asked for."));
                    }
                    out.extend_from_slice(&data);
                }
                ChannelMsg::ExitStatus { exit_status } => status = Some(exit_status),
                ChannelMsg::Failure => return Err(fail("The server does not run commands for this user.")),
                ChannelMsg::Close => break,
                _ => {}
            }
        }
        let o = Object::new();
        if let Some(s) = status {
            set(&o, "status", s);
        }
        set(&o, "out", Uint8Array::from(&out[..]));
        Ok(o.into())
    }

    /// Opens a subsystem of the server (the code editor asks for "sftp") and stays until it ends. Only the bytes pass
    /// here: what they mean is read by the page (lib/ssh/sftp.ts), which trusts nothing the server sends. `on_ready()`
    /// is called once the server agreed; `on_data(bytes)` may answer with a promise, and the server waits for it.
    pub async fn subsystem(&self, name: String, on_ready: Function, on_data: Function) -> Result<(), JsValue> {
        self.stream(name, false, on_ready, on_data).await
    }

    /// Git's two services, whose input and output are both a stream: `push` asks for "git-receive-pack", else it is
    /// "git-upload-pack". The command is built here and nothing else can be run this way: a path has only the signs
    /// below, none of which means anything to a shell inside the quotes. What the service prints as errors (at most
    /// 4 KB) is part of the error when it ends without having answered. `sub_write` and `sub_close` are for it too.
    pub async fn git(&self, push: bool, path: String, on_ready: Function, on_data: Function) -> Result<(), JsValue> {
        let fine = !path.is_empty()
            && path.len() <= 300
            && !path.starts_with('-')
            && path.chars().all(|c| c.is_ascii_alphanumeric() || "._/-".contains(c));
        if !fine {
            return Err(fail("This path of a repository cannot be asked for."));
        }
        let service = if push { "git-receive-pack" } else { "git-upload-pack" };
        self.stream(format!("{service} '{path}'"), true, on_ready, on_data).await
    }

    async fn stream(&self, what: String, command: bool, on_ready: Function, on_data: Function) -> Result<(), JsValue> {
        let channel = {
            let g = self.handle.lock().await;
            let h = g.as_ref().ok_or_else(|| fail("not connected"))?;
            h.channel_open_session().await.map_err(fail)?
        };
        let (mut read, write) = channel.split();
        if command {
            write.exec(true, what).await.map_err(fail)?;
        } else {
            write.request_subsystem(true, what).await.map_err(fail)?;
        }
        let mut write = Some(write);
        let mut ready = false;
        let mut answered = false;
        let mut said: Vec<u8> = Vec::new();
        while let Some(m) = read.wait().await {
            match m {
                ChannelMsg::Success if !ready => {
                    ready = true;
                    let (tx, rx) = mpsc::unbounded();
                    *self.sub.borrow_mut() = Some(tx);
                    if let Some(w) = write.take() {
                        spawn_local(piping(w, rx));
                    }
                    call(&on_ready, &[]).await?;
                }
                ChannelMsg::Data { data } if ready => {
                    answered = true;
                    call(&on_data, &[Uint8Array::from(&data[..]).into()]).await?;
                }
                ChannelMsg::ExtendedData { data, .. } if command => {
                    let room = 4096usize.saturating_sub(said.len()).min(data.len());
                    said.extend_from_slice(&data[..room]);
                }
                ChannelMsg::Failure if !ready => return Err(fail("The server does not offer this to this user.")),
                // A command may say why it failed after the end of its output.
                ChannelMsg::Eof if command && !answered => {}
                ChannelMsg::Close | ChannelMsg::Eof => break,
                _ => {}
            }
        }
        self.sub.borrow_mut().take();
        if command && !answered && !said.is_empty() {
            return Err(fail(format!("said: {}", String::from_utf8_lossy(&said))));
        }
        Ok(())
    }

    /// Opens one more connection from the server onwards, sends these bytes and ends it. For the database client's
    /// request to stop a statement, which PostgreSQL takes on a connection of its own.
    pub async fn knock(&self, host: String, port: u32, bytes: Vec<u8>) -> Result<(), JsValue> {
        let channel = {
            let g = self.handle.lock().await;
            let h = g.as_ref().ok_or_else(|| fail("not connected"))?;
            h.channel_open_direct_tcpip(host, port, "127.0.0.1", 0)
                .await
                .map_err(|e| fail(format!("forward: {e}")))?
        };
        let (mut read, write) = channel.split();
        write.data_bytes(bytes).await.map_err(fail)?;
        let _ = write.eof().await;
        // Closing at once could overtake the bytes on the server's side, so the far end closes first: a database
        // closes such a connection as soon as it has read the request.
        while let Some(m) = read.wait().await {
            if matches!(m, ChannelMsg::Close | ChannelMsg::Eof) {
                break;
            }
        }
        let _ = write.close().await;
        Ok(())
    }

    /// A connection from the server onwards to `host`:`port`, as the server sees them ("ssh -L", direct-tcpip): for
    /// the database client, whose database listens only where the server can reach it. `on_ready()` when the server has
    /// opened it; then `sub_write` sends and `on_data` gets what comes, until one side closes.
    pub async fn forward(&self, host: String, port: u32, on_ready: Function, on_data: Function) -> Result<(), JsValue> {
        let channel = {
            let g = self.handle.lock().await;
            let h = g.as_ref().ok_or_else(|| fail("not connected"))?;
            h.channel_open_direct_tcpip(host, port, "127.0.0.1", 0)
                .await
                .map_err(|e| fail(format!("forward: {e}")))?
        };
        let (mut read, write) = channel.split();
        let (tx, rx) = mpsc::unbounded();
        *self.sub.borrow_mut() = Some(tx);
        spawn_local(piping(write, rx));
        call(&on_ready, &[]).await?;
        while let Some(m) = read.wait().await {
            match m {
                ChannelMsg::Data { data } => {
                    call(&on_data, &[Uint8Array::from(&data[..]).into()]).await?;
                }
                ChannelMsg::Close | ChannelMsg::Eof => break,
                _ => {}
            }
        }
        self.sub.borrow_mut().take();
        Ok(())
    }

    /// Bytes for the subsystem.
    pub fn sub_write(&self, bytes: &[u8]) {
        if let Some(tx) = &*self.sub.borrow() {
            let _ = tx.unbounded_send(Input::Data(bytes.to_vec()));
        }
    }

    /// Ends the subsystem: its channel closes when what was written has gone out.
    pub fn sub_close(&self) {
        self.sub.borrow_mut().take();
    }

    pub fn write(&self, bytes: &[u8]) {
        if let Some(tx) = &*self.input.borrow() {
            let _ = tx.unbounded_send(Input::Data(bytes.to_vec()));
        }
    }

    pub fn resize(&self, cols: u32, rows: u32) {
        if let Some(tx) = &*self.input.borrow() {
            let _ = tx.unbounded_send(Input::Size(cols, rows));
        }
    }

    /// Asks the server for a sign of life, so that a quiet line is not closed on the way.
    pub async fn ping(&self) -> Result<(), JsValue> {
        let g = self.handle.lock().await;
        g.as_ref().ok_or_else(|| fail("not connected"))?.send_ping().await.map_err(fail)
    }
}

async fn typing(write: ChannelWriteHalf<client::Msg>, mut rx: mpsc::UnboundedReceiver<Input>) {
    while let Some(i) = rx.next().await {
        let r = match i {
            Input::Data(b) => write.data_bytes(b).await,
            Input::Size(c, r) => write.window_change(c, r, 0, 0).await,
        };
        if r.is_err() {
            break;
        }
    }
}

/// As `typing`, for a subsystem: when the page is done with it, the channel is closed, so the server ends its side.
async fn piping(write: ChannelWriteHalf<client::Msg>, mut rx: mpsc::UnboundedReceiver<Input>) {
    while let Some(i) = rx.next().await {
        if let Input::Data(b) = i {
            if write.data_bytes(b).await.is_err() {
                return;
            }
        }
    }
    let _ = write.eof().await;
    let _ = write.close().await;
}

// ---------- keys ----------

/// OpenSSH, PEM (PKCS#1, PKCS#8) and PuTTY (.ppk) files.
fn read_key(text: &str, passphrase: Option<&str>) -> Result<PrivateKey, JsValue> {
    russh::keys::decode_secret_key(text, passphrase.filter(|p| !p.is_empty())).map_err(fail)
}

fn about(key: &PrivateKey) -> Result<Object, JsValue> {
    let o = Object::new();
    set(&o, "type", key.algorithm().as_str());
    set(&o, "public", key.public_key().to_openssh().map_err(fail)?);
    set(&o, "print", key.fingerprint(HashAlg::Sha256).to_string());
    Ok(o)
}

/// Reads a private key and tells its public half. Throws when it cannot be read, also for a wrong passphrase.
#[wasm_bindgen]
pub fn key_info(text: &str, passphrase: Option<String>) -> Result<Object, JsValue> {
    about(&read_key(text, passphrase.as_deref())?)
}

/// Makes a new Ed25519 key.
#[wasm_bindgen]
pub fn new_key(comment: &str) -> Result<Object, JsValue> {
    let mut key = PrivateKey::random(&mut rand::rng(), Algorithm::Ed25519).map_err(fail)?;
    key.set_comment(comment);
    let o = about(&key)?;
    set(&o, "private", key.to_openssh(russh::keys::ssh_key::LineEnding::LF).map_err(fail)?.as_str());
    Ok(o)
}
