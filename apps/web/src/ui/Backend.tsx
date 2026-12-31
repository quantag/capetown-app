// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Level } from '../lib/backend';

/** The bars, dots and lines of the admin's pages about the servers (ui/Server.tsx). The page "Backend" of Settings that began here is gone: the app Server shows all of it. */

export function Meter({ label, used, text, lv }: { label: string; used: number; text: string; lv: Level }) {
  return (
    <div className="bemeter">
      <span className="belabel">{label}</span>
      <span className={`bebar lv-${lv}`} aria-hidden="true"><i style={{ width: `${Math.round(100 * Math.min(1, Math.max(0, used)))}%` }} /></span>
      <span className="beval">{text}</span>
    </div>
  );
}

export const Dot = ({ lv }: { lv: Level | 'off' }) => <i className={`bedot lv-${lv}`} aria-hidden="true" />;
export const Line = ({ label, value, lv, name }: { label: string; value: string; lv?: Level | 'off'; name?: string }) => (
  <div className="beline" data-line={name}><span>{lv && <Dot lv={lv} />}{label}</span><b>{value}</b></div>
);
