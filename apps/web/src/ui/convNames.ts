// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Conversation } from '../lib/engine';
import { engine } from '../lib/host';

/** The name and the photo of a chat. Apart from ui/Main.tsx, so that a tool's window can show them without the messenger's screens. */
export function convTitle(c: Conversation): string {
  if (c.saved) return 'Saved Messages';
  if (c.biz) return engine.groupName(c) ?? 'Business';
  if (c.title) return c.title;
  const others = c.userIds.filter((u) => u !== engine.me?.id);
  if (!others.length && c.kind === 'direct' && c.peer) return engine.nameOf(c.peer); // they are not in it (any more)
  if (!others.length) return c.kind === 'direct' ? 'Waiting for contact…' : 'Just you';
  return others.map((u) => engine.nameOf(u)).join(', ');
}

/** The photo for a chat: the other person's in a 1:1 chat, none (initials) for groups. */
export function convAvatar(c: Conversation): string | undefined {
  if (c.biz && (!c.biz.customer || c.biz.customer === engine.me?.id)) return engine.bizInfo(c.biz.id)?.logo || engine.iconOf(c);
  if (c.biz?.customer) return engine.avatarOf(c.biz.customer);
  if (c.kind !== 'direct') return engine.iconOf(c);
  const other = c.userIds.find((u) => u !== engine.me?.id) ?? c.peer;
  return other ? engine.avatarOf(other) : undefined;
}
