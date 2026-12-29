// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The engine as the terminal uses it: starting it, finding a chat by what somebody typed, sending, saving files.
import { randomUUID } from 'node:crypto';
import { closeSync, constants, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { engine, type Conversation, type Message } from '../../web/src/lib/engine';
import { downloadAndDecrypt, encryptAndUpload } from '../../web/src/lib/attachments';
import { deleteMessage, getMessage, secureGet, secureSet } from './replace/storage';
import { expand, FILE_MAX, readForSending } from './files';
import { store } from './store';
import { clean, fileName } from './text';

export { engine, expand, readForSending };
export type { Conversation, Message };

export const TEXT_MAX = 20_000;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The server cannot be reached, or did not answer in time: trying again later makes sense. */
export class Unreachable extends Error {}

/** In an account, let in there, and somebody at this terminal has said that it is the right one. */
export const linked = (): boolean => !!engine.session?.approved && !engine.session.joinedByQr;

/** Loads the account. With `online`, returns once the server has confirmed it and everything waiting there is read. */
export async function start(online: boolean, ms = 20_000): Promise<void> {
  await dropLeftovers();
  // The terminal keeps no settings of tools: a question for them would make every other device send all of them, at each command.
  engine.askTools = async () => {};
  await engine.init();
  if (!online || !linked()) return;
  // A dead connection shows soon; reading what has waited here for weeks may take a while.
  const begun = Date.now();
  while (engine.session && !engine.suspended && !(engine.status === 'online' && engine['caughtUp'])) {
    if (Date.now() - begun > (engine.status === 'online' ? 10 * 60_000 : ms)) throw new Unreachable("Can't reach the GateCape server.");
    await sleep(50);
  }
  await engine['takeHistory'](); // old messages from another device: wait for them, a command ends soon
  await idle();
}

/** Waits until nothing is being encrypted, stored or changed any more, so that the process may end. */
export async function idle(): Promise<void> {
  for (let i = 0; i < 2; i++) {
    await engine['groupOps'].run(async () => {});
    await engine['lock'].run(async () => {});
  }
}

export function titleOf(c: Conversation): string {
  if (c.saved) return 'Saved Messages';
  if (c.biz) return clean(engine.groupName(c) ?? 'Business'); // or a customer's chat would pass for one among colleagues
  if (c.title) return clean(c.title);
  const others = c.userIds.filter((u) => u !== engine.me?.id);
  if (!others.length) return c.kind === 'direct' ? 'Waiting for contact…' : 'Just you';
  return others.map((u) => clean(engine.nameOf(u))).join(', ');
}

/** The chats as every GateCape lists them: the newest first, without the ones the devices keep for themselves. */
export function chats(archived = false): Conversation[] {
  const spare = (c: Conversation) => c.kind === 'group' && !c.title && !c.lastText && !c.saved && c.userIds.every((u) => u === engine.me?.id);
  return [...engine.conversations.values()]
    .filter((c) => !c.hidden && !c.into && !c.left && !spare(c) && !engine.isSpareSaved(c) && (archived || !c.archived))
    .sort((a, b) => b.lastAt - a.lastAt);
}
export const usernameOf = (c: Conversation): string | undefined => {
  const other = c.kind === 'direct' ? c.userIds.find((u) => u !== engine.me?.id) : undefined;
  return (other && engine.contacts.get(other)?.username) || undefined;
};

/** The name I gave somebody. While a profile is closed the engine puts a stand-in there (foundBy), which can be a name the person chose: no name of mine. */
const aliasOf = (user: string): string | undefined => { const p = engine.contacts.get(user); return p?.alias && p.alias !== p.foundBy ? p.alias : undefined; };

/**
 * The one chat that `what` names: an id from `capetown chats`, @username, "saved", the exact title of a group, or the
 * name I gave a contact. Nothing is guessed: a script must not write to somebody because the name was close. Names
 * that people chose for themselves do not count, or anybody could take the place of somebody else.
 *
 * What a name meant at its first use is remembered. Anybody can call a group "Family" and add me to it, and who has
 * a username is the server's word: neither may turn a name that a script uses into another chat.
 */
export async function findChat(what: string): Promise<Conversation> {
  const q = what.trim(), low = q.toLowerCase(), key = `name:${low}`, was = store().get<string>('local', key), all = chats(true).filter((c) => !c.request);
  const byId = all.find((c) => c.id === low);
  if (byId) return byId;
  if (low === 'saved' || low === '@saved') return engine.conversations.get(await engine.openSaved())!;
  let hits: Conversation[];
  if (q.startsWith('@')) {
    hits = all.filter((c) => usernameOf(c)?.toLowerCase() === low.slice(1));
    if (hits.length === 1) {
      const user = hits[0].userIds.find((u) => u !== engine.me?.id)!;
      if (was && was !== user) throw new Error(`${q} used to be somebody else. If you know that this is right, use the id of the chat from "capetown chats", or run: capetown forget ${q}`);
      if (!was) store().set('local', key, user);
    }
  } else {
    hits = all.filter((c) => (c.kind === 'group' && !c.saved ? c.title?.trim().toLowerCase() === low
      : c.userIds.some((u) => u !== engine.me?.id && aliasOf(u)?.trim().toLowerCase() === low)));
  }
  if (!q.startsWith('@')) {
    if (was) {
      const same = hits.find((c) => c.id === engine['homeOf'](was));
      if (same) return same;
      throw new Error(`"${clean(q)}" used to be another chat, which has a new name or is gone. Use the id of the chat from "capetown chats", or run: capetown forget "${clean(q)}"`);
    }
    if (hits.length === 1) store().set('local', key, hits[0].id);
  }
  if (hits.length === 1) return hits[0];
  if (hits.length) throw new Error(`Several chats are called "${clean(q)}". Use the id of one of them:\n${hits.map((c) => `  ${c.id}  ${titleOf(c)}`).join('\n')}`);
  throw new Error(`There is no chat "${clean(q)}". "capetown chats" lists them. A new chat is started inside GateCape, not by a script.`);
}

/** Why nothing can be written in this chat, or '' when it can. */
export function closedBecause(c: Conversation): string {
  if (c.request) return 'Accept this chat first.';
  if (c.left) return 'You left this chat.';
  if (engine.isOutside(c)) return 'This device is not in this chat yet. Keep GateCape open on another of your devices for a moment.';
  if (c.isChannel && !engine.canPost(c)) return 'Only the owner and admins post in this channel.';
  const changed = engine.blockedBy(c.id);
  if (changed) return `The security key of ${clean(engine.nameOf(changed.id))} changed. Review it before sending.`;
  if (c.kind === 'direct' && c.userIds.some((u) => engine.blocked.has(u))) return 'You blocked this person.';
  return '';
}

// The texts of scripts that the server does not have yet, by their ids; noted on the disk as well, so that one left
// by a command that was killed is not sent by the next.
const sending = new Set<string>();
const NOTE = 'terminal.sending';
const note = () => { if (sending.size) store().set('local', NOTE, [...sending]); else store().delete('local', NOTE); };

/** Before the engine loads its queue: takes out what a killed command left in it. */
async function dropLeftovers() {
  const ids = store().get<string[]>('local', NOTE);
  if (!ids) return;
  const box = await secureGet<{ w: { id: string } }[]>('outbox');
  if (box) await secureSet('outbox', box.filter((o) => !ids.includes(o.w.id)));
  for (const id of ids) if (((await getMessage<Message>(id)) as { pending?: boolean } | undefined)?.pending) await deleteMessage(id);
  store().delete('local', NOTE);
}

/** For a command that is told to end. */
export async function takeBackAll(): Promise<void> { for (const id of sending) await engine.takeBack(id); sending.clear(); note(); }

/**
 * Sends a text and waits until the server has it. When it cannot be reached the message is taken back, not left in
 * the queue: a script is told that it failed and decides itself, and nothing goes out later behind its back.
 */
export async function sendTextNow(convId: string, text: string, ms = 25_000): Promise<void> {
  const id = randomUUID(), until = Date.now() + ms;
  sending.add(id); note();
  try {
    let given = false, refused: unknown;
    engine['sendStored'](convId, { t: 'text', id, at: Date.now(), text }).then(() => (given = true), (e) => { refused = e ?? new Error('The message was not sent.'); });
    while (!refused && !(given && !engine['outbox'].some((o) => o.w.id === id)) && Date.now() < until) await sleep(50);
    if (refused) throw refused;
    if (!given || engine['outbox'].some((o) => o.w.id === id)) {
      const surely = await engine.takeBack(id);
      throw new Unreachable(surely ? 'Not sent: the server cannot be reached.' : 'The connection was lost while sending. It is not certain whether the message arrived; look before you send it again.');
    }
  } finally { sending.delete(id); note(); }
  if ((await getMessage<Message>(id))?.failed) throw new Error('The server refused the message.');
}

const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', heic: 'image/heic', bmp: 'image/bmp',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', mp3: 'audio/mpeg', ogg: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac',
  pdf: 'application/pdf', txt: 'text/plain', log: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json', zip: 'application/zip', gz: 'application/gzip', tar: 'application/x-tar',
};
export async function sendFile(convId: string, name: string, data: Uint8Array, caption?: string, onProgress?: (p: number) => void): Promise<void> {
  if (data.length > FILE_MAX) throw new Error('The file is larger than 100 MB.');
  if (!data.length) throw new Error('The file is empty.');
  const c = engine.conversations.get(convId)!;
  const file = new File([data as Uint8Array<ArrayBuffer>], name, { type: MIME[name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream' });
  let ref;
  try { ref = await encryptAndUpload(file, onProgress, engine.uploadTtl(convId), !!c.saved, (id) => void engine.dropUploads([id])); }
  catch (e) { throw e instanceof TypeError ? new Unreachable('Not sent: the server cannot be reached.') : e; }
  try { await engine.sendFile(convId, ref, caption || undefined); } catch (e) { await engine.dropUploads([ref.id]).catch(() => {}); throw e; }
}

function downloads(): string {
  try {
    const m = /^XDG_DOWNLOAD_DIR="(.+)"/m.exec(readFileSync(join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'user-dirs.dirs'), 'utf8'));
    const d = m?.[1].replace(/^\$HOME/, homedir());
    if (d && existsSync(d)) return d;
  } catch { /* most servers have no such file */ }
  return join(homedir(), 'Downloads');
}

/** Downloads, decrypts and writes a file into the downloads folder. Never over a file that is there, never through a link. */
export async function saveFile(m: Message, folder?: string): Promise<string> {
  if (!m.file || m.once) throw new Error('There is no file to save here.');
  const data = Buffer.from(await (await downloadAndDecrypt(m.file, false)).arrayBuffer());
  const dir = folder ? expand(folder) : downloads();
  mkdirSync(dir, { recursive: true });
  const name = fileName(m.file.name), dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 0; i < 1000; i++) {
    const path = join(dir, i ? `${stem} (${i})${ext}` : name);
    let fd: number;
    try { fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue; throw e; }
    try { for (let at = 0; at < data.length;) at += writeSync(fd, data, at); fsyncSync(fd); }
    catch (e) { try { unlinkSync(path); } catch { /* gone */ } throw e; }
    finally { closeSync(fd); }
    return path;
  }
  throw new Error(`There are too many files called ${name}.`);
}
