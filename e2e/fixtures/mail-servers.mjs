// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Mail servers for e2e/mail.mjs, played here: IMAP, POP3 and SMTP with TLS from the first byte or after STARTTLS,
// with certificates of an authority that is made for each run. Only as much of each protocol as a mail program uses.
// (The at sign of made-up addresses is written \x40, see e2e/mail.mjs.)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TLSSocket, createSecureContext, createServer as createTls } from 'node:tls';

/** An authority and certificates: `good` for 127.0.0.1, `other` for another name, `alone` signed by nobody known, `expired` good
 * but over, `own` signed by itself, for another name and over. */
export function certificates() {
  const d = mkdtempSync(join(tmpdir(), 'mailcert-')), ssl = (...a) => execFileSync('openssl', a, { cwd: d, stdio: ['ignore', 'pipe', 'ignore'] });
  const key = (n) => ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${n}.key`);
  key('ca'); ssl('req', '-x509', '-new', '-key', 'ca.key', '-days', '2', '-subj', '/CN=Test authority', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign', '-out', 'ca.pem');
  const leaf = (n, san, by = 'ca', days = '2') => {
    key(n); ssl('req', '-new', '-key', `${n}.key`, '-subj', '/CN=mail test', '-out', `${n}.csr`);
    writeFileSync(join(d, `${n}.ext`), `subjectAltName=${san}\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n`);
    ssl('x509', '-req', '-in', `${n}.csr`, '-CA', `${by}.pem`, '-CAkey', `${by}.key`, '-CAcreateserial', '-days', days, '-extfile', `${n}.ext`, '-out', `${n}.pem`);
    return { key: readFileSync(join(d, `${n}.key`)), cert: readFileSync(join(d, `${n}.pem`)) };
  };
  key('ca2'); ssl('req', '-x509', '-new', '-key', 'ca2.key', '-days', '2', '-subj', '/CN=Nobody', '-addext', 'basicConstraints=critical,CA:TRUE', '-out', 'ca2.pem');
  key('own'); ssl('req', '-new', '-key', 'own.key', '-subj', '/CN=OLDBOX', '-out', 'own.csr'); writeFileSync(join(d, 'own.ext'), 'subjectAltName=DNS:oldbox\nbasicConstraints=CA:FALSE\n');
  ssl('x509', '-req', '-in', 'own.csr', '-signkey', 'own.key', '-days', '0', '-extfile', 'own.ext', '-out', 'own.pem');
  ssl('x509', '-in', 'ca.pem', '-outform', 'DER', '-out', 'ca.der');
  return { root: readFileSync(join(d, 'ca.der')).toString('base64'), good: leaf('good', 'IP:127.0.0.1'), other: leaf('other', 'DNS:mail.example.org'), alone: leaf('alone', 'IP:127.0.0.1', 'ca2'), expired: leaf('expired', 'IP:127.0.0.1', 'ca', '0'), own: { key: readFileSync(join(d, 'own.key')), cert: readFileSync(join(d, 'own.pem')) } };
}

/** Listens with TLS from the first byte (`start` false), or plain with `upgrade` for STARTTLS. `talk(io)` gets lines. */
function listen(cert, start, talk) {
  const serve = (sock) => {
    sock.on('error', () => {});
    let buf = Buffer.alloc(0), want = null, onLine = null;
    const io = {
      secure: !start, sock,
      write: (s) => { if (!io.sock.destroyed) io.sock.write(s); },
      /** The next `n` bytes come to `f` as they are. */
      bytes: (n, f) => { want = { n, f }; pump(); },
      lines: (f) => { onLine = f; },
      upgrade: () => { const t = new TLSSocket(io.sock, { isServer: true, secureContext: createSecureContext(cert) }); t.on('error', () => {}); io.sock.removeAllListeners('data'); io.sock = t; io.secure = true; buf = Buffer.alloc(0); t.on('data', feed); },
      end: () => io.sock.end(),
    };
    const pump = () => {
      for (;;) {
        if (want) { if (buf.length < want.n) return; const { n, f } = want; want = null; const b = buf.subarray(0, n); buf = buf.subarray(n); f(b); continue; }
        const at = buf.indexOf('\r\n');
        if (at < 0) return;
        const l = buf.subarray(0, at).toString('utf8'); buf = buf.subarray(at + 2);
        onLine?.(l);
      }
    };
    const feed = (b) => { buf = Buffer.concat([buf, b]); pump(); };
    sock.on('data', feed);
    talk(io);
  };
  const srv = start ? createServer(serve) : createTls({ ...cert }, serve);
  srv.on('tlsClientError', () => {});
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}

/** A letter with what is written in base64 added in the clear, for the search. */
const readable = (raw) => { const t = raw.toString('utf8'), plain = (x) => { try { return Buffer.from(x, 'base64').toString('utf8'); } catch { return ''; } }; return `${t}\n${t.replace(/=\?UTF-8\?B\?([^?]*)\?=/gi, (_m, x) => plain(x))}\n${t.split('\r\n\r\n').map((part) => plain(part.replace(/\s/g, ''))).join('\n')}`; };
const utf7 = (s) => s.replace(/[^\x20-\x7e]+/g, (x) => `&${Buffer.from(x, 'utf16le').swap16().toString('base64').replace(/=+$/, '').replace(/\//g, ',')}-`);
const DATE = (d) => { const p = new Date(d).toUTCString().split(' '); return `${p[1]}-${p[2]}-${p[3]} ${p[4]} +0000`; };

/**
 * A mailbox: `folders` is a Map of name -> letters {uid, flags:Set, raw:Buffer, date}. `seen` collects what the server
 * was told (sign-ins, commands), so that a test can look at it.
 */
export function mailbox(letters) {
  let uid = 0;
  const put = (raw, flags = []) => ({ uid: ++uid, flags: new Set(flags), raw: Buffer.from(raw.replace(/\r?\n/g, '\r\n')), date: Date.now() - (100 - uid) * 60_000 });
  const box = { folders: new Map([['INBOX', letters.map((l) => put(l))], ['Sent', []], ['Trash', []], ['B\u00fcro', []]]), roles: { Sent: '\\Sent', Trash: '\\Trash' }, seen: { logins: [], commands: [], clients: 0 }, put, user: 'ann\x40example.org', password: 'right p\u00e4ss "1"' };
  return box;
}

export function imapd(box, cert, start = false, opts = {}) {
  return listen(cert, start, (io) => {
    box.seen.clients++;
    let user = null, open = null;
    const caps = () => `IMAP4rev1 ${start && !io.secure ? 'STARTTLS LOGINDISABLED' : `AUTH=PLAIN${opts.noMove ? '' : ' MOVE'} UIDPLUS`}`;
    io.write(`* OK [CAPABILITY ${caps()}] test server ready\r\n`);
    const list = () => box.folders.get(open) ?? [];
    const head = (m) => m.raw.subarray(0, m.raw.indexOf('\r\n\r\n') + 4);
    const sets = (s, by) => { const all = list(), out = []; for (const part of s.split(',')) { const [a, b] = part.split(':'), lo = a === '*' ? Infinity : Number(a), hi = b === undefined ? lo : b === '*' ? Infinity : Number(b); all.forEach((m, i) => { const v = by === 'uid' ? m.uid : i + 1; if (v >= Math.min(lo, hi) && v <= Math.max(lo, hi)) out.push(m); }); } return out; };
    const fetch = (ms, what, withUid) => {
      for (const m of ms) {
        const seq = list().indexOf(m) + 1, parts = [`UID ${m.uid}`, `FLAGS (${[...m.flags].join(' ')})`, `RFC822.SIZE ${m.raw.length}`, `INTERNALDATE "${DATE(m.date)}"`];
        void withUid;
        if (/BODY\.PEEK\[\]/i.test(what)) { io.write(`* ${seq} FETCH (${parts[0]} BODY[] {${m.raw.length}}\r\n`); io.write(m.raw); io.write(')\r\n'); }
        else {
          // The head, and the beginning of the body where it is asked for, cut off wherever the count ends.
          const h = head(m), cut = /BODY\.PEEK\[TEXT\]<0\.(\d+)>/i.exec(what), t = cut ? m.raw.subarray(h.length, h.length + Number(cut[1])) : null;
          io.write(`* ${seq} FETCH (${parts.join(' ')} BODY[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID CONTENT-TYPE CONTENT-TRANSFER-ENCODING)] {${h.length}}\r\n`); io.write(h);
          if (t) { io.write(` BODY[TEXT]<0> {${t.length}}\r\n`); io.write(t); }
          io.write(')\r\n');
        }
      }
    };
    /** A command may carry texts of a given length: they are asked for one by one. */
    const whole = (line, done, texts = []) => { const m = /\{(\d+)\}$/.exec(line); if (!m) return done(line, texts); io.write('+ go on\r\n'); io.bytes(Number(m[1]), (b) => { const t = Buffer.from(b); io.lines((rest) => { io.lines(command); whole(line.replace(/\{\d+\}$/, `\0${texts.length}\0`) + rest, done, [...texts, t]); }); }); };
    const command = (line) => whole(line, (l, texts) => {
      const m = /^(\S+) (UID )?(\S+)\s*(.*)$/i.exec(l);
      if (!m) return io.write('* BAD what\r\n');
      const [, tag, byUid, name, rest] = m, cmd = name.toUpperCase(), by = byUid ? 'uid' : 'seq';
      const arg = (s) => { const t = /^\0(\d+)\0$/.exec(s); return t ? texts[Number(t[1])].toString('utf8') : s.replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1'); };
      const ok = (t = 'done') => io.write(`${tag} OK ${t}\r\n`), no = (t) => io.write(`${tag} NO ${t}\r\n`);
      box.seen.commands.push(`${byUid ? 'UID ' : ''}${cmd}${cmd === 'LOGIN' || cmd === 'AUTHENTICATE' ? '' : ` ${rest.replace(/\0\d+\0/g, '{text}')}`}`);
      const signIn = (u, p) => { box.seen.logins.push({ user: u, password: p, secure: io.secure }); if (u === box.user && p === box.password) { user = u; ok(`[CAPABILITY ${caps()}] welcome`); } else no('[AUTHENTICATIONFAILED] wrong name or password'); };
      if (cmd === 'CAPABILITY') { io.write(`* CAPABILITY ${caps()}\r\n`); return ok(); }
      if (cmd === 'STARTTLS') { if (!start || io.secure) return no('not here'); ok('begin'); return io.upgrade(); }
      if (cmd === 'LOGOUT') { io.write('* BYE\r\n'); ok(); return io.end(); }
      if (cmd === 'NOOP') { if (open) io.write(`* ${list().length} EXISTS\r\n`); return ok(); }
      if (cmd === 'LOGIN') { const a = rest.match(/\0\d+\0|"(?:[^"\\]|\\.)*"|\S+/g) ?? []; return signIn(arg(a[0] ?? ''), arg(a[1] ?? '')); }
      // A token of the provider (XOAUTH2), in one line. Refused, the server says why and waits for a line.
      if (cmd === 'AUTHENTICATE' && /^XOAUTH2 /i.test(rest)) {
        const [, u, t] = /^user=([^\x01]*)\x01auth=Bearer ([^\x01]*)\x01\x01$/.exec(Buffer.from(rest.slice(8), 'base64').toString('utf8')) ?? [];
        box.seen.logins.push({ user: u, token: t, secure: io.secure });
        if (u === box.user && box.tokens?.has(t)) { user = u; return ok(`[CAPABILITY ${caps()}] welcome`); }
        io.write('+ eyJzdGF0dXMiOiI0MDAifQ==\r\n'); return io.lines(() => { io.lines(command); no('AUTHENTICATE failed.'); });
      }
      if (cmd === 'AUTHENTICATE') { io.write('+ \r\n'); return io.lines((x) => { io.lines(command); const [, u, p] = Buffer.from(x, 'base64').toString('utf8').split('\0'); signIn(u, p); }); }
      if (!user) return no('sign in first');
      if (cmd === 'LIST') { for (const f of box.folders.keys()) io.write(`* LIST (\\HasNoChildren${box.roles[f] ? ` ${box.roles[f]}` : ''}) "/" "${utf7(f)}"\r\n`); return ok(); }
      const folderOf = (s) => [...box.folders.keys()].find((f) => utf7(f) === arg(s));
      if (cmd === 'SELECT') { const f = folderOf(rest); if (!f) return no('no such folder'); open = f; io.write(`* ${list().length} EXISTS\r\n* OK [UIDVALIDITY 1] ok\r\n`); return ok('[READ-WRITE] selected'); }
      if (cmd === 'APPEND') { const a = /^(\S+|"[^"]*") \(([^)]*)\) (\0\d+\0)$/.exec(rest), f = a && folderOf(a[1]); if (!f) return no('[TRYCREATE] no such folder'); const m = box.put('', a[2].split(' ').filter(Boolean)); m.raw = texts[Number(/\d+/.exec(a[3])[0])]; m.date = Date.now(); box.folders.get(f).push(m); return ok('appended'); }
      if (!open) return no('no folder is open');
      if (cmd === 'FETCH') { const [set, ...what] = rest.split(' '); fetch(sets(set, by), what.join(' ')); return ok(); }
      if (cmd === 'STORE') { const a = /^(\S+) ([+-])FLAGS(?:\.SILENT)? \(([^)]*)\)$/i.exec(rest); if (!a) return io.write(`${tag} BAD store\r\n`); for (const m of sets(a[1], by)) for (const f of a[3].split(' ')) { if (a[2] === '+') m.flags.add(f); else m.flags.delete(f); } return ok(); }
      const out = (ms) => { for (const m of ms) { const i = list().indexOf(m); list().splice(i, 1); io.write(`* ${i + 1} EXPUNGE\r\n`); } };
      if (cmd === 'MOVE' || cmd === 'COPY') { if (cmd === 'MOVE' && opts.noMove) return io.write(`${tag} BAD no MOVE here\r\n`); const [set, to] = rest.split(' '), f = folderOf(to); if (!f) return no('[TRYCREATE] no such folder'); const ms = sets(set, by); for (const m of ms) box.folders.get(f).push({ ...box.put(''), raw: m.raw, flags: new Set(m.flags), date: m.date }); if (cmd === 'MOVE') out(ms); return ok(); }
      if (cmd === 'EXPUNGE') { out((byUid ? sets(rest, 'uid') : list()).filter((m) => m.flags.has('\\Deleted'))); return ok(); }
      if (cmd === 'SEARCH') { const w = (texts[0]?.toString('utf8') ?? '').toLowerCase(); io.write(`* SEARCH ${list().filter((m) => readable(m.raw).toLowerCase().includes(w)).map((m) => m.uid).join(' ')}\r\n`); return ok(); }
      io.write(`${tag} BAD unknown command\r\n`);
    });
    io.lines(command);
  });
}

export function pop3d(box, cert, start = false) {
  return listen(cert, start, (io) => {
    box.seen.clients++;
    let name = null, user = null;
    const gone = new Set(), list = () => box.folders.get('INBOX'), live = () => list().map((m, i) => [i + 1, m]).filter(([, m]) => !gone.has(m));
    const dotted = (b) => Buffer.from(`${b.toString('latin1').replace(/^\./gm, '..').replace(/\r\n$/, '')}\r\n.\r\n`, 'latin1');
    io.write('+OK test POP3 server\r\n');
    io.lines((l) => {
      const [c, a, b] = l.split(' '), cmd = c.toUpperCase();
      box.seen.commands.push(cmd === 'PASS' || cmd === 'AUTH' ? cmd : l);
      const signIn = (u, p) => { box.seen.logins.push({ user: u, password: p, secure: io.secure }); if (u === box.user && p === box.password) { user = u; io.write('+OK welcome\r\n'); } else io.write('-ERR wrong name or password\r\n'); };
      if (cmd === 'CAPA') return io.write(`+OK\r\nUIDL\r\nTOP\r\n${start && !io.secure ? 'STLS\r\n' : 'SASL PLAIN\r\nUSER\r\n'}.\r\n`);
      if (cmd === 'STLS') { if (!start || io.secure) return io.write('-ERR not here\r\n'); io.write('+OK begin\r\n'); return io.upgrade(); }
      if (cmd === 'QUIT') { if (user) for (const m of gone) list().splice(list().indexOf(m), 1); io.write('+OK bye\r\n'); return io.end(); }
      if (cmd === 'USER') { name = a; return io.write('+OK\r\n'); }
      if (cmd === 'PASS') return signIn(name, l.slice(5));
      if (cmd === 'AUTH') { const [, u, p] = Buffer.from(b ?? '', 'base64').toString('utf8').split('\0'); return signIn(u, p); }
      if (!user) return io.write('-ERR sign in first\r\n');
      const m = list()[Number(a) - 1];
      if (cmd === 'STAT') return io.write(`+OK ${live().length} ${live().reduce((n, [, x]) => n + x.raw.length, 0)}\r\n`);
      if (cmd === 'LIST') return io.write(`+OK\r\n${live().map(([n, x]) => `${n} ${x.raw.length}\r\n`).join('')}.\r\n`);
      if (cmd === 'UIDL') return io.write(`+OK\r\n${live().map(([n, x]) => `${n} id${x.uid}\r\n`).join('')}.\r\n`);
      if (!m || gone.has(m)) return io.write('-ERR no such letter\r\n');
      if (cmd === 'TOP') { const h = m.raw.indexOf('\r\n\r\n') + 4, body = m.raw.subarray(h).toString('latin1').split('\r\n').slice(0, Number(l.split(' ')[2]) || 0).join('\r\n'); io.write('+OK\r\n'); return io.write(dotted(Buffer.concat([m.raw.subarray(0, h), Buffer.from(body, 'latin1')]))); }
      if (cmd === 'RETR') { io.write('+OK\r\n'); return io.write(dotted(m.raw)); }
      if (cmd === 'DELE') { gone.add(m); return io.write('+OK\r\n'); }
      io.write('-ERR unknown\r\n');
    });
  });
}

/** `got` collects the letters that were handed in: {from, to: [], raw: Buffer, secure}. */
export function smtpd(box, cert, start = false) {
  const got = [];
  return listen(cert, start, (io) => {
    let user = null, from = null, to = [];
    io.write('220 test.example ESMTP\r\n');
    const command = (l) => {
      const cmd = l.split(/[ :]/)[0].toUpperCase();
      box.seen.commands.push(cmd === 'AUTH' ? 'AUTH' : l);
      const signIn = (u, p) => { box.seen.logins.push({ user: u, password: p, secure: io.secure }); if (u === box.user && p === box.password) { user = u; io.write('235 welcome\r\n'); } else io.write('535 5.7.8 wrong name or password\r\n'); };
      if (cmd === 'EHLO') return io.write(`250-test.example\r\n${start && !io.secure ? '250-STARTTLS\r\n' : '250-AUTH PLAIN LOGIN\r\n'}250-SIZE 3000000\r\n250 SMTPUTF8\r\n`);
      if (cmd === 'STARTTLS') { if (!start || io.secure) return io.write('503 not here\r\n'); io.write('220 begin\r\n'); return io.upgrade(); }
      if (cmd === 'QUIT') { io.write('221 bye\r\n'); return io.end(); }
      if (cmd === 'AUTH' && /^AUTH XOAUTH2 /i.test(l)) {
        const [, u, t] = /^user=([^\x01]*)\x01auth=Bearer ([^\x01]*)\x01\x01$/.exec(Buffer.from(l.slice(13), 'base64').toString('utf8')) ?? [];
        box.seen.logins.push({ user: u, token: t, secure: io.secure });
        if (u === box.user && box.tokens?.has(t)) { user = u; return io.write('235 welcome\r\n'); }
        return io.write('535 5.7.3 Authentication unsuccessful\r\n');
      }
      if (cmd === 'AUTH') { const [, how, x] = l.split(' '); if (how.toUpperCase() !== 'PLAIN') return io.write('504 no\r\n'); const [, u, p] = Buffer.from(x ?? '', 'base64').toString('utf8').split('\0'); return signIn(u, p); }
      if (!user) return io.write('530 5.7.0 sign in first\r\n');
      if (cmd === 'MAIL') { from = /<([^>]*)>/.exec(l)?.[1]; to = []; return io.write('250 ok\r\n'); }
      if (cmd === 'RCPT') { const a = /<([^>]*)>/.exec(l)?.[1]; if (/^nobody@/.test(a)) return io.write('550 5.1.1 no such mailbox here\r\n'); to.push(a); return io.write('250 ok\r\n'); }
      if (cmd === 'DATA') {
        io.write('354 go on\r\n');
        const lines = [];
        return io.lines((x) => { if (x !== '.') return void lines.push(x.startsWith('.') ? x.slice(1) : x); io.lines(command); got.push({ from, to, raw: Buffer.from(`${lines.join('\r\n')}\r\n`), secure: io.secure }); io.write('250 taken\r\n'); });
      }
      io.write('500 unknown\r\n');
    };
    io.lines(command);
  }).then((srv) => Object.assign(srv, { got }));
}

/**
 * Plays a provider's sign-in (OAuth with PKCE): /authorize sends the browser straight back with a code, /token
 * exchanges it when the verifier fits, and renews. Every token it gave is good at `box` (box.tokens).
 */
export async function oauthd(box, { life = 3600 } = {}) {
  const { createServer } = await import('node:http');
  const { createHash } = await import('node:crypto');
  const codes = new Map(), seen = { authorize: [], token: [] };
  let n = 0;
  box.tokens = new Set();
  const give = (res) => { const access = `access-${++n}`, refresh = `refresh-${n}`; box.tokens.add(access); res.end(JSON.stringify({ token_type: 'Bearer', access_token: access, refresh_token: refresh, expires_in: srv.life })); return refresh; };
  let last = null;
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/authorize') {
      const q = Object.fromEntries(u.searchParams); seen.authorize.push(q);
      const code = `code-${++n}`; codes.set(code, q);
      res.writeHead(302, { Location: `${q.redirect_uri}?${new URLSearchParams(srv.deny ? { error: 'access_denied', state: q.state } : { code, state: q.state })}` }); return res.end();
    }
    if (u.pathname === '/token') {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*'); res.setHeader('Content-Type', 'application/json');
      if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Headers', 'content-type'); return res.end(); }
      let body = ''; req.on('data', (d) => { body += d; });
      return req.on('end', () => {
        const b = Object.fromEntries(new URLSearchParams(body)); seen.token.push(b);
        if (b.grant_type === 'authorization_code') {
          const q = codes.get(b.code); codes.delete(b.code);
          const fits = q && q.client_id === b.client_id && q.redirect_uri === b.redirect_uri && q.code_challenge_method === 'S256' && createHash('sha256').update(b.code_verifier ?? '').digest('base64url') === q.code_challenge;
          if (!fits) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'invalid_grant', error_description: 'the code does not fit' })); }
          last = give(res); return;
        }
        if (b.grant_type === 'refresh_token' && b.refresh_token === last && !srv.ended) { last = give(res); return; }
        res.statusCode = 400; res.end(JSON.stringify({ error: 'invalid_grant', error_description: 'sign in again' }));
      });
    }
    res.statusCode = 404; res.end();
  });
  srv.life = life; srv.seen = seen;
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return srv;
}
