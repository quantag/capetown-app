// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** The language somebody chose on gatecape.com, kept in this browser only; the same entry as in info/info.js. */
declare const __APP_LANGUAGES__: Record<string, string>;
/** The pages of the apps that exist in other languages, and in which: written by the build (vite.info.config.ts). */
const READY: Record<string, string> = typeof __APP_LANGUAGES__ === 'undefined' ? {} : __APP_LANGUAGES__;

export const keepLanguage = (code: string) => { try { localStorage.setItem('gc-lang', code); } catch { /* not kept then */ } };
export const chosenLanguage = (): string | null => { try { return localStorage.getItem('gc-lang'); } catch { return null; } };
/** The address of a page in a language, if it is there. */
export const inLanguage = (path: string, code: string): string | undefined => (READY[path]?.split(' ').includes(code) ? `/${code}${path}` : undefined);
/** The same page in the chosen language, when that is not English and the page exists in it. */
export const chosenPage = (path: string): string | undefined => { const c = chosenLanguage(); return c && c !== 'en' ? inLanguage(path, c) : undefined; };
