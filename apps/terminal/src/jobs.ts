// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The commands for scripts. Each runs in this process, or in the CapeTown that is open in another terminal.
import { chats, closedBecause, engine, findChat, sendFile, sendTextNow, TEXT_MAX, titleOf, Unreachable, usernameOf, type Message } from './client';
import { plain, oneLine, describe } from './describe';
import { dateTime } from '../../web/src/lib/time';
import { store } from './store';
import { clean, fill, safeJson } from './text';
import { unreadOf } from '../../web/src/lib/engine';
import { NetworkError } from '../../web/src/lib/api';

export type Job =
  | { cmd: 'send'; to: string; text?: string; files?: { name: string; data: string }[] }
  | { cmd: 'chats'; json?: boolean }
  | { cmd: 'read'; chat: string; n: number; json?: boolean }
  | { cmd: 'forget'; name: string }
  | { cmd: 'status'; json?: boolean };

/** 75 is EX_TEMPFAIL: try again later. By class, never by its name: the built program has no class names. */
export const codeOf = (e: unknown): number => (e instanceof Unreachable || e instanceof NetworkError || (e as { name?: string })?.name === 'TimeoutError' ? 75 : 1);

export async function run(j: Job): Promise<string> {
  switch (j?.cmd) {
    case 'send': {
      const text = String(j.text ?? '').trim(), files = Array.isArray(j.files) ? j.files : [];
      if (!text && !files.length) throw new Error('Nothing to send.');
      if (text.length > TEXT_MAX) throw new Error(`The text is longer than ${TEXT_MAX} characters. Send it as a file: --file -`);
      const c = await findChat(String(j.to)), why = closedBecause(c);
      if (why) throw new Error(why);
      // With files the text is the caption of the first one.
      if (!files.length) await sendTextNow(c.id, text);
      for (const [i, f] of files.entries()) await sendFile(c.id, String(f.name).slice(0, 200), Buffer.from(String(f.data), 'base64'), i ? undefined : text);
      return '';
    }
    case 'chats': {
      const list = chats(true);
      if (j.json) return safeJson(list.map((c) => ({ id: c.id, title: titleOf(c), kind: c.saved ? 'saved' : c.isChannel ? 'channel' : c.kind, username: usernameOf(c), unread: unreadOf(c), request: !!c.request, last: new Date(c.lastMsgAt ?? c.lastAt).toISOString() })));
      return list.map((c) => `${c.id}  ${fill(c.request ? 'request' : c.unread ? String(c.unread) : '', 7)} ${titleOf(c)}${usernameOf(c) ? ` (@${clean(usernameOf(c))})` : ''}`).join('\n');
    }
    case 'read': {
      const c = await findChat(String(j.chat)), n = Math.max(1, Math.min(10_000, Math.floor(Number(j.n)) || 20));
      const list = (await engine.messages(c.id)).slice(-n);
      if (j.json) return safeJson(list.map(plain));
      return list.map((m: Message) => (m.type === 'system' ? `${dateTime(m.at)}  ${clean(m.text)}` : `${dateTime(m.at)}  ${clean(engine.nameOf(m.from))}: ${describe(m).includes('\n') ? describe(m).replace(/\n/g, '\n    ') : oneLine(m)}`)).join('\n');
    }
    case 'forget':
      store().delete('local', `name:${String(j.name).trim().toLowerCase()}`);
      return '';
    case 'status': {
      const s = engine.session!, unread = chats().reduce((k, c) => k + unreadOf(c), 0);
      if (j.json) return safeJson({ id: s.user.id, name: s.user.name, username: s.user.username ?? null, device: s.deviceId, online: engine.status === 'online', unread });
      return `${clean(s.user.name)}${s.user.username ? ` (@${clean(s.user.username)})` : ''}\n${engine.status === 'online' ? 'online' : 'no connection'}, ${unread} unread`;
    }
    default: throw new Error('An unknown command.');
  }
}
