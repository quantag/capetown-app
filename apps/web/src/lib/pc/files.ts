// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { engine } from '../host';
import { Sftp, SftpError } from '../ssh/sftp';
import { connect, why } from './line';

/**
 * The files of the person's PC (./line.ts) for FM and its editor: SFTP, as with a server, but over PC's own line, so
 * there is no address, no key and no password. The machine is not trusted more than any server. It is not end-to-end
 * encrypted: what is copied there can be read by whoever runs GateCape's server, and the menu of FM says so.
 */
export const PC = 'pc';
/** Whether this account can have a PC on this server. */
export const hasPc = (): boolean => !!engine?.config?.pc && engine.role === 'admin';
/** An older machine first fetches the program that serves its files. */
const READY_MS = 180_000;
export interface PcLine { sftp: Sftp; home: string; over: Promise<void>; close: () => void }

export function pcLine(say: (text: string) => void, idleMs: number): Promise<PcLine> {
  return new Promise((done, fail) => {
    let sftp: Sftp | null = null, idle: ReturnType<typeof setTimeout> | undefined, settled = false;
    say('Starting your PC\u2026');
    const no = (e: Error) => { if (!settled) { settled = true; fail(e); } };
    const close = () => { clearTimeout(idle); clearTimeout(wait); sftp?.end(); line.close(); };
    const wait = setTimeout(() => { no(new Error('Your PC did not get ready for its files in three minutes. Please try again.')); close(); }, READY_MS);
    const begin = async () => {
      const s = (sftp = new Sftp((b) => line.write(b)));
      // What the machine says is free is the disk of all PCs together, so it is not shown.
      s.free = async () => null;
      s.onUse = () => { clearTimeout(idle); idle = setTimeout(close, idleMs); };
      await s.init();
      const home = await s.realpath('.');
      if (settled) return;
      settled = true; done({ sftp: s, home, over, close });
    };
    const line = connect('files', { cols: 80, rows: 24 }, {
      open: () => say('Getting its files ready\u2026'),
      data: (b) => {
        if (sftp) return sftp.feed(b);
        // "R": the program begins (door.mjs). Nothing else comes before it is asked something.
        clearTimeout(wait);
        if (b.length !== 1 || b[0] !== 0x52) { no(new Error('Your PC answered with something else than its files.')); return close(); }
        begin().catch((e) => { no(e); close(); });
      },
    });
    const over = line.end.then((word) => {
      clearTimeout(idle); clearTimeout(wait);
      const text = word !== 'exit' ? why(word) : sftp ? 'The connection to the files of your PC ended.' : 'Your PC could not get the program that serves its files. Run "apt update && apt install openssh-sftp-server" in its terminal to see why.';
      sftp?.end(new SftpError(text)); no(new Error(text));
    });
  });
}
