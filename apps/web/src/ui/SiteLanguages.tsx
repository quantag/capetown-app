// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { LANGUAGES, type Language } from '../lib/siteLanguages';
import { chosenLanguage, inLanguage, keepLanguage } from '../lib/siteLanguage';

const Flag = ({ of }: { of: Language }) => <span className="flagbox" dangerouslySetInnerHTML={{ __html: of.flag }} />;

/**
 * The languages at the end of the header on the pages of the apps at gatecape.com, as the other pages have them
 * (languages() in info/pages.ts). These pages run in English; in the other languages the build writes them as plain
 * pages (info/apps.ts), where <langs> is replaced by the finished menu.
 */
export function SiteLanguages() {
  const menu = useRef<HTMLDetailsElement>(null), path = location.pathname;
  useEffect(() => {
    const away = (e: Event) => { const m = menu.current; if (m?.open && (e instanceof KeyboardEvent ? e.key === 'Escape' : !m.contains(e.target as Node))) m.open = false; };
    document.addEventListener('click', away); document.addEventListener('keydown', away);
    return () => { document.removeEventListener('click', away); document.removeEventListener('keydown', away); };
  }, []);
  const now = LANGUAGES[0];
  return (
    <details className="langs" ref={menu}>
      <summary aria-label={`Language: ${now.name}`}><Flag of={now} /><span>EN</span></summary>
      <div>{LANGUAGES.map((l) => <a key={l.code} href={l === now ? path : inLanguage(path, l.code) ?? `/${l.code}/`} hrefLang={l.code} lang={l.code} aria-current={l === now ? 'true' : undefined} onClick={() => keepLanguage(l.code)}><Flag of={l} />{l.name}</a>)}</div>
    </details>
  );
}

/** Asked once, in the language of the browser, on a page that exists in it. */
export function LanguageOffer() {
  const [mine, setMine] = useState<Language | null>(null);
  useEffect(() => {
    if (chosenLanguage()) return;
    const speaks = navigator.languages.map((x) => x.slice(0, 2).toLowerCase()).find((x) => LANGUAGES.some((l) => l.code === x));
    setMine(LANGUAGES.find((l) => l.code === speaks && l.offer && inLanguage(location.pathname, l.code)) ?? null);
  }, []);
  const there = mine && inLanguage(location.pathname, mine.code);
  return mine && there ? (
    <div className="offer" lang={mine.code} dir={mine.rtl ? 'rtl' : 'ltr'}><div className="lwrap">
      <a href={there} onClick={() => keepLanguage(mine.code)}><Flag of={mine} />{mine.offer}</a>
      <button type="button" onClick={() => { keepLanguage('en'); setMine(null); }}>{mine.close}</button>
    </div></div>
  ) : null;
}
