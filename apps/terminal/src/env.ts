// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The few things of a browser page that the messenger's engine asks for. Must run before the engine is loaded.
import { appendFileSync } from 'node:fs';
import { format } from 'node:util';
import { store } from './store';

declare const __TERMINAL_VERSION__: string;
export const VERSION = __TERMINAL_VERSION__;

/** The system this runs on, as people know it. */
export const SYSTEM = process.platform === 'darwin' ? 'macOS' : process.platform === 'freebsd' ? 'FreeBSD' : 'Linux';

export const DEFAULT_SERVER = 'https://api.capetown-app.site';
let chosen = DEFAULT_SERVER;
export const server = () => chosen;
/** Only https, or this very computer: the address decides who gets this device's sign-in. */
export function setServer(url: string) {
  const u = new URL(url);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))) throw new Error('The server address must start with https://');
  if (u.username || u.password || u.search || u.hash) throw new Error('The server address must be plain, like https://api.example.com');
  chosen = u.href.replace(/\/+$/, '');
}

export const hooks = {
  bell: () => {},
  /** The engine wants to begin anew (signed out, or the account was suspended). */
  restart: () => {},
  /** A message was put into the store, a new one or one that changed. */
  stored: (_id: string) => {},
};

const listeners = new Map<string, Set<() => void>>();
let visible = false;
/** Somebody is looking: the terminal has the focus. Decides about read marks and the bell, as in a browser window. */
export function setVisible(on: boolean) {
  if (visible === on) return;
  visible = on;
  for (const l of listeners.get('visibilitychange') ?? []) l();
}

function keptStorage() {
  const map = new Map(store().names('local').map((n) => [n, store().get<string>('local', n) ?? '']));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, String(v)); store().set('local', k, String(v)); },
    removeItem: (k: string) => { map.delete(k); store().delete('local', k); },
    clear: () => { for (const k of [...map.keys()]) { map.delete(k); store().delete('local', k); } },
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}
function shortStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, String(v)), removeItem: (k: string) => void map.delete(k) };
}

export function install(name: string) {
  const g = globalThis as any;
  const put = (k: string, value: unknown) => Object.defineProperty(g, k, { value, configurable: true, writable: true });
  // What the engine writes to the console goes nowhere, or into a file when somebody looks for a fault.
  const log = process.env.CAPETOWN_DEBUG;
  for (const k of ['log', 'info', 'debug', 'warn', 'error'] as const) {
    console[k] = (...a: unknown[]) => { if (log) try { appendFileSync(log, `${new Date().toISOString()} ${k} ${format(...a)}\n`, { mode: 0o600 }); } catch { /* no place for it */ } };
  }
  put('window', g);
  put('top', g);
  put('localStorage', keptStorage());
  put('sessionStorage', shortStorage());
  put('navigator', { userAgent: `CapeTownTerminal/${VERSION} (${SYSTEM}) name=${encodeURIComponent(name)}`, onLine: true, maxTouchPoints: 0, language: 'en' });
  put('location', { origin: 'https://terminal.invalid', hostname: 'terminal.invalid', host: 'terminal.invalid', href: 'https://terminal.invalid/', protocol: 'https:', pathname: '/', search: '', hash: '', reload: () => hooks.restart(), replace: () => {} });
  put('history', { state: null, replaceState() {}, pushState() {} });
  put('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  put('addEventListener', () => {});
  put('removeEventListener', () => {});
  put('document', {
    get visibilityState() { return visible ? 'visible' : 'hidden'; },
    get hidden() { return !visible; },
    documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } },
    addEventListener: (t: string, l: () => void) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(l); },
    removeEventListener: (t: string, l: () => void) => void listeners.get(t)?.delete(l),
    createElement: () => { throw new Error('no pages in a terminal'); },
    querySelector: () => null,
  });
}
