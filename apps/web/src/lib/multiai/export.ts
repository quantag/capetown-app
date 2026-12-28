// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { PROVIDERS, type Room, type Topic } from './model';

/** A topic as a file: Markdown to read, or JSON for another program. */
export function asMarkdown(t: Topic, r: Pick<Room, 'name'>): string {
  const day = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16);
  return [`# ${t.name}`, `${r.name}, ${day(t.msgs[0]?.at ?? t.at)} UTC`, ...(t.files.length ? [`Files: ${t.files.map((f) => f.name).join(', ')}`] : []),
    ...t.msgs.map((m) => (m.role === 'note' ? `*${m.text}*` : m.role === 'error' ? `*${m.who} could not answer: ${m.text}*` : `## ${m.who}${m.role === 'turn' ? ` (${m.provider ? PROVIDERS[m.provider].label : 'AI'}${m.model ? `, ${m.model}` : ''})` : ''}\n\n${m.text}`))].join('\n\n') + '\n';
}
export const asJson = (t: Topic, r: Pick<Room, 'name' | 'purpose'>): string => JSON.stringify({
  chat: r.name, purpose: r.purpose, topic: t.name, files: t.files.map((f) => ({ name: f.name, size: f.size })),
  messages: t.msgs.map((m) => ({ role: m.role, speaker: m.who, ...(m.provider ? { provider: m.provider } : {}), ...(m.model ? { model: m.model } : {}), at: new Date(m.at).toISOString(), ...(m.ms !== undefined ? { ms: m.ms } : {}), text: m.text })),
}, null, 2);
export const fileName = (t: Topic, ext: string): string => `${t.name.replace(/[\\/:*?"<>|\u2026]+/g, ' ').trim().slice(0, 60) || 'Topic'}.${ext}`;
