// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, dec, enc } from '../bytes';
import { Line, LineError, refusedWords, xoauth2, type Place, type Secret } from './line';
import { Refused } from './imap';
import { stuffed } from './mime';

/**
 * Sending a letter: to the mail server of the person's own mailbox, signed in as that mailbox (ports 465 and 587).
 * That server sends it on. Never to somebody else's mail server directly.
 */
async function reply(line: Line): Promise<{ code: number; text: string[] }> {
  const text: string[] = [];
  for (;;) {
    const l = dec.decode(await line.readLine());
    const m = /^(\d{3})([ -])(.*)$/.exec(l);
    if (!m) throw new Refused('The mail server did not answer as a server for sending does.');
    text.push(m[3]);
    if (m[2] === ' ') return { code: Number(m[1]), text };
  }
}
async function say(line: Line, command: string | Uint8Array | null, ...good: number[]): Promise<string[]> {
  if (command !== null) await line.write(typeof command === 'string' ? `${command}\r\n` : command);
  const r = await reply(line);
  if (!good.includes(r.code)) throw new Refused(`${r.code} ${r.text.join(' ')}`.trim());
  return r.text;
}
/** A name for the greeting that says nothing about the device. */
const HELLO = 'EHLO mail.gatecape.app';

async function signedIn(place: Place, user: string, password: Secret): Promise<{ line: Line; caps: string[] }> {
  const line = await Line.open(place);
  try {
    try { await say(line, null, 220); } catch (e) { if (e instanceof Refused) throw new Refused('The mail server did not greet as a server for sending does.'); throw e; }
    if (place.security === 'starttls') {
      const caps = await say(line, HELLO, 250);
      if (!caps.some((c) => /^STARTTLS\b/i.test(c))) throw new LineError('This mail server offers no encryption at this port, so nothing was sent to it.', 'certificate');
      await say(line, 'STARTTLS', 220);
      await line.startTls();
    }
    if (!line.encrypted) throw new LineError('The connection is not encrypted, so the password was not sent.', 'certificate');
    const caps = await say(line, HELLO, 250);
    const auth = caps.find((c) => /^AUTH\b/i.test(c))?.toUpperCase() ?? '';
    try {
      if (typeof password !== 'string') await say(line, `AUTH XOAUTH2 ${xoauth2(user, password.bearer)}`, 235);
      else if (/\bPLAIN\b/.test(auth) || !/\bLOGIN\b/.test(auth)) await say(line, `AUTH PLAIN ${b64(enc.encode(`\0${user}\0${password}`))}`, 235);
      else { await say(line, 'AUTH LOGIN', 334); await say(line, b64(enc.encode(user)), 334); await say(line, b64(enc.encode(password)), 235); }
    } catch (e) { if (e instanceof Refused) throw new Refused(refusedWords(password, e.message, true), true); throw e; }
    return { line, caps };
  } catch (e) { line.close(); throw e; }
}

/** Only signs in and leaves: the check before a mailbox is saved. */
export async function trySending(place: Place, user: string, password: Secret): Promise<void> {
  const { line } = await signedIn(place, user, password);
  try { await say(line, 'QUIT', 221); } catch { /* signed in is what counts */ } finally { line.close(); }
}

const plain = (a: string) => /^[\x21-\x7e]+$/.test(a);
/** Hands a finished letter to the server. If it does not take one of the addresses, nothing is sent. */
export async function send(place: Place, user: string, password: Secret, from: string, to: string[], letter: Uint8Array): Promise<void> {
  const { line, caps } = await signedIn(place, user, password);
  try {
    const wide = ![from, ...to].every(plain);
    if (wide && !caps.some((c) => /^SMTPUTF8\b/i.test(c))) throw new Refused('An address has letters that this mail server cannot send to. Write it in Latin letters.');
    const limit = Number(/^SIZE (\d+)/i.exec(caps.find((c) => /^SIZE \d/i.test(c)) ?? '')?.[1] ?? 0);
    if (limit && letter.length > limit) throw new Refused(`This letter is ${Math.ceil(letter.length / 1048576)} MB with its files; the mail server takes ${Math.floor(limit / 1048576)} MB at most.`);
    await say(line, `MAIL FROM:<${from}>${wide ? ' SMTPUTF8' : ''}`, 250);
    for (const a of to) {
      try { await say(line, `RCPT TO:<${a}>`, 250, 251); } catch (e) { if (e instanceof Refused) throw new Refused(`The mail server does not send to ${a}. It said: ${e.message}`); throw e; }
    }
    await say(line, 'DATA', 354);
    await line.write(stuffed(letter));
    try { await say(line, null, 250); } catch (e) { if (e instanceof Refused) throw new Refused(`The mail server did not take the letter. It said: ${e.message}`); throw e; }
    try { await say(line, 'QUIT', 221); } catch { /* it is sent */ }
  } finally { line.close(); }
}
