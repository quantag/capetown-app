// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** The languages of gatecape.com with their flags: for the pages the build writes (info/languages.ts) and for the pages of the apps (ui/SiteLanguages.tsx). Plain data only. */
export interface Language { code: string; name: string; rtl?: boolean; flag: string; offer: string; close: string }
const F = (body: string) => `<svg class="flag" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true">${body}</svg>`;
const three = (a: string, b: string, c: string) => F(`<path fill="${a}" d="M0 0h8v16H0z"/><path fill="${b}" d="M8 0h8v16H8z"/><path fill="${c}" d="M16 0h8v16h-8z"/>`);
const STAR = 'M0-1 .225-.309.951-.309 .363 .118 .588 .809 0 .382-.588.809-.363.118-.951-.309-.225-.309z';
const star = (x: number, y: number, r: number, turn = 0) => `<path fill="#ffde00" transform="translate(${x} ${y}) rotate(${turn}) scale(${r})" d="${STAR}"/>`;
/** English first, then in the order of the menu. `offer` is what somebody whose browser speaks it is asked on an English page. */
export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', offer: '', close: 'Close', flag: F('<path fill="#012169" d="M0 0h24v16H0z"/><path stroke="#fff" stroke-width="3.200" d="m0 0 24 16M24 0 0 16"/><path stroke="#c8102e" stroke-width="1.300" d="m0 0 24 16M24 0 0 16"/><path stroke="#fff" stroke-width="5.200" d="M12 0v16M0 8h24"/><path stroke="#c8102e" stroke-width="3.100" d="M12 0v16M0 8h24"/>') },
  { code: 'fr', name: 'Français', offer: 'Lire cette page en français', close: 'Fermer', flag: three('#002395', '#fff', '#ed2939') },
  { code: 'es', name: 'Español', offer: 'Leer esta página en español', close: 'Cerrar', flag: F('<path fill="#aa151b" d="M0 0h24v16H0z"/><path fill="#f1bf00" d="M0 4h24v8H0z"/><path fill="#aa151b" d="M5.500 6h3v2.800a1.500 1.500 0 0 1-3 0z"/>') },
  { code: 'de', name: 'Deutsch', offer: 'Diese Seite auf Deutsch lesen', close: 'Schließen', flag: F('<path d="M0 0h24v5.340H0z"/><path fill="#d00" d="M0 5.330h24v5.340H0z"/><path fill="#ffce00" d="M0 10.660h24V16H0z"/>') },
  { code: 'it', name: 'Italiano', offer: 'Leggi questa pagina in italiano', close: 'Chiudi', flag: three('#009246', '#fff', '#ce2b37') },
  { code: 'uk', name: 'Українська', offer: 'Читати цю сторінку українською', close: 'Закрити', flag: F('<path fill="#0057b7" d="M0 0h24v8H0z"/><path fill="#ffd700" d="M0 8h24v8H0z"/>') },
  { code: 'ar', name: 'العربية', rtl: true, offer: 'اقرأ هذه الصفحة بالعربية', close: 'إغلاق', flag: F('<path fill="#00732f" d="M0 0h24v5.340H0z"/><path fill="#fff" d="M0 5.330h24v5.340H0z"/><path d="M0 10.660h24V16H0z"/><path fill="#f00" d="M0 0h6.500v16H0z"/>') },
  { code: 'hi', name: 'हिन्दी', offer: 'यह पेज हिन्दी में पढ़ें', close: 'बंद करें', flag: F(`<path fill="#f93" d="M0 0h24v5.340H0z"/><path fill="#fff" d="M0 5.330h24v5.340H0z"/><path fill="#138808" d="M0 10.660h24V16H0z"/><g stroke="#000080" fill="none" stroke-width=".400"><circle cx="12" cy="8" r="2.100"/><path stroke-width=".250" d="M12 5.900v4.200M9.900 8h4.200M10.500 6.500l3 3M13.500 6.500l-3 3"/></g>`) },
  { code: 'zh', name: '中文', offer: '阅读本页中文版', close: '关闭', flag: F(`<path fill="#ee1c25" d="M0 0h24v16H0z"/>${star(4, 4, 2.4)}${star(8, 1.7, 0.8, 23)}${star(9.6, 3.3, 0.8, 46)}${star(9.6, 5.7, 0.8, 70)}${star(8, 7.3, 0.8, 21)}`) },
];
