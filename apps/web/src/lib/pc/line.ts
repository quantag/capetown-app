// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api, getToken } from '../api';
import { API_URL } from '../apiUrl';

/**
 * A machine of one's own on GateCape's server (apps/server/src/pc.ts, deploy/pc), and one terminal in it or its files
 * (./files.ts). The line is encrypted to the server, not end to end: the machine runs there.
 */
export interface Machine {
  is: 'on' | 'off' | 'none'; terminals: number[]; ready: boolean;
  /** What is left of today's processor time and traffic, 0 to 1. */
  left: { cpu: number; bytes: number };
  limits: { cpus: number; memory: number; disk: number; idle: number; unused: number; terminals: number };
}
/** The words of the server, as sentences. */
export const WHY: Record<string, string> = {
  unauthorized: 'This account may not use a PC here, or it was signed out.',
  away: 'The PCs of this server do not answer at the moment. Please try again in a few minutes.',
  'not-yet': 'The server is still checking that its PCs are safely shut off. Please try again in a few minutes.',
  busy: 'As many PCs run as this server can carry. Please try again later.',
  full: 'There is no room for another PC on this server.',
  low: 'The PC was stopped because the disk for PCs is nearly full. Your files are still there.',
  spent: 'Your PC has used up its processor time or traffic for today. It can be started again after midnight UTC. Your files are still there.',
  terminals: 'All terminals of this PC are open already.',
  many: 'Too many terminals in a short time. Please wait a minute and try again.',
  stopped: 'The PC was stopped. Your files are still there.',
  idle: 'The PC was stopped because nobody used it. Your files are still there.',
  long: 'The PC was stopped after running for 12 hours. Your files are still there.',
  restart: 'The PCs of this server are being restarted. Your files are still there.',
  erased: 'The PC was erased.',
  elsewhere: 'This terminal was opened in another window or on another device.',
  files: 'The files of this PC are open in other windows already. Close FM there first.',
  none: 'You have no PC yet. Create it in Apps, Development, PC. After that its files open here.',
  protocol: 'The server cannot do this yet. It needs its update first.',
  exit: 'This terminal has ended.',
  closed: 'The connection was lost. Programs in the terminal go on for a while: connect again to come back to them.',
};
export const why = (word: string): string => WHY[word] ?? 'That did not work. Please try again.';

const said = (r: Machine | { no: string }): Machine => { if ('no' in r) throw new Error(why(r.no)); return r; };
export const state = async (): Promise<Machine> => said(await api('GET', '/pc/state'));
export const stop = async (): Promise<Machine> => said(await api('POST', '/pc/stop'));
export const erase = async (): Promise<Machine> => said(await api('DELETE', '/pc'));

export interface Line { write: (b: Uint8Array) => void; resize: (cols: number, rows: number) => void; close: () => void; /** How it ended, as a word of WHY. */ end: Promise<string> }
/** Opens terminal `n`, or the way to the files, and starts the machine if it does not run. Coming back to a terminal shows its last lines again. */
export function connect(n: number | 'files', size: { cols: number; rows: number }, on: { open: () => void; data: (b: Uint8Array) => void }): Line {
  const ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/pc`);
  ws.binaryType = 'arraybuffer';
  let open = false, now = size;
  const say = (x: string | Uint8Array<ArrayBuffer>) => { if (ws.readyState === WebSocket.OPEN) ws.send(x); };
  const end = new Promise<string>((done) => {
    ws.onopen = () => say(JSON.stringify(n === 'files' ? { token: getToken(), files: true } : { token: getToken(), n, ...size }));
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return on.data(new Uint8Array(e.data));
      if (open) return;
      open = true; on.open();
      if (now.cols !== size.cols || now.rows !== size.rows) say(JSON.stringify(now));
    };
    ws.onclose = (e) => done(e.reason || (open ? 'closed' : 'away'));
  });
  return {
    write: (b) => { if (open) for (let i = 0; i < b.length; i += 32768) say(b.slice(i, i + 32768)); },
    resize: (cols, rows) => { now = { cols, rows }; if (open) say(JSON.stringify(now)); },
    close: () => ws.close(), end,
  };
}
