// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { ApiError } from '../lib/api';

/** What the two apps for the admin share, Admin and Analytics. */
export const SPANS = [{ days: 1, label: 'Today' }, { days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }];
const say = (e: unknown) => (e instanceof ApiError && e.status === 404 ? 'This is for the admin, with a passkey on the account.' : e instanceof Error ? e.message : 'It did not work.');

/** Reads again when what it depends on changes; the first read may ask for the passkey. */
export function useRead<T>(read: () => Promise<T>, deps: unknown[]): { v: T | null; error: string } {
  const [v, setV] = useState<T | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let on = true;
    setV(null); setError('');
    read().then((x) => { if (on) setV(x); }).catch((e) => { if (on) setError(say(e)); });
    return () => { on = false; };
  }, deps);
  return { v, error };
}

export const Wait = ({ error }: { error: string }) => <p className={error ? 'error' : 'muted'} role={error ? 'alert' : undefined}>{error || 'Loading…'}</p>;
