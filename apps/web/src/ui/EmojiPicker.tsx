// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { STICKERS, Sticker } from './Stickers';
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { emojiGroups, recentEmoji, rememberEmoji, type EmojiGroup } from '../lib/emoji';
import { I, Icon } from './icons';

const MyStickers = lazy(() => import('./MyStickers'));

const TAB_ICON: Record<string, ReactNode> = {
  recent: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  smileys: I.smile,
  people: I.user,
  nature: <><circle cx="6.5" cy="10" r="1.8" /><circle cx="10" cy="6" r="1.8" /><circle cx="14" cy="6" r="1.8" /><circle cx="17.5" cy="10" r="1.8" /><path d="M8 17.5c0-2.5 1.8-4.5 4-4.5s4 2 4 4.5c0 1.5-1.2 2.3-2.4 1.9-1-.4-2.2-.4-3.2 0C9.2 19.8 8 19 8 17.500z" /></>,
  food: <><path d="M12 7c-2.5-1.5-6 0-6 4.5 0 4 2.5 8 6 8s6-4 6-8c0-4.5-3.5-6-6-4.500z" /><path d="M12 7c0-1.8 1-3 2.5-3.5" /></>,
  travel: <><path d="M3 15l1.5-5a2 2 0 0 1 1.9-1.400h7.200a2 2 0 0 1 1.7 1l1.7 3 3 1a1.5 1.5 0 0 1 1 1.400V17H3z" /><circle cx="7.5" cy="17" r="1.8" /><circle cx="16.5" cy="17" r="1.8" /></>,
  activity: <><circle cx="12" cy="12" r="9" /><path d="M12 8l3.5 2.5-1.3 4h-4.400l-1.3-4z" /><path d="M12 3v5M20.5 9.500l-5 1M17.5 19l-3.3-4.500M6.5 19l3.3-4.500M3.5 9.500l5 1" /></>,
  objects: <><path d="M9 17h6M10 20h4" /><path d="M8.5 14a6 6 0 1 1 7 0c-.600.5-1 1.2-1 2h-5c0-.800-.400-1.5-1-2z" /></>,
  symbols: <path d="M12 20s-7-4.5-7-9.500A4 4 0 0 1 12 8a4 4 0 0 1 7 2.500c0 5-7 9.5-7 9.500z" />,
  flags: <path d="M6 21V4M6 5h11l-2 3.5 2 3.500H6" />,
};

/** Emoji panel: the full set in large tiles, one scroll with sections, search on top, category tabs at the bottom. */
export function EmojiPicker({ onPick, onClose, onSticker, onMySticker }: { onPick: (e: string) => void; onClose?: () => void; onSticker?: (name: string) => void; /** One of the person's own stickers (the Sticker maker). */ onMySticker?: (sticker: File) => void }) {
  const [groups, setGroups] = useState<EmojiGroup[] | null>(null);
  const [recent] = useState(recentEmoji);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(recent.length ? 'recent' : 'smileys');
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    emojiGroups().then(setGroups).catch(() => setGroups([]));
  }, []);

  const pick = (e: string) => { rememberEmoji(e); onPick(e); };
  const f = q.trim().toLowerCase();
  const sections = [
    ...(recent.length ? [{ key: 'recent', name: 'Recently Used', list: recent.map((e) => ({ e, n: '' })) }] : []),
    ...(groups ?? []),
  ];
  const found = f ? (groups ?? []).flatMap((g) => g.list).filter((x) => x.n.includes(f)).slice(0, 120) : null;

  const jump = (key: string) => {
    setQ('');
    setActive(key);
    requestAnimationFrame(() => grid.current?.querySelector(`[data-sec="${key}"]`)?.scrollIntoView({ block: 'start' }));
  };
  const onScroll = () => {
    const el = grid.current;
    if (!el || found) return;
    let cur = sections[0]?.key;
    for (const s of el.querySelectorAll<HTMLElement>('[data-sec]')) if (s.offsetTop - el.offsetTop <= el.scrollTop + 8) cur = s.dataset.sec!;
    if (cur && cur !== active) setActive(cur);
  };

  return (
    <div className="emojipicker" onPointerDown={(e) => { if ((e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault(); /* keep focus in the message field */ }}>
      <div className="emojisearch">
        <Icon d={I.search} size={16} />
        <input placeholder="Search emoji" value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        {onClose && <button type="button" className="close" title="Close" aria-label="Close emoji" onClick={onClose}><Icon d={I.close} size={18} /></button>}
      </div>
      <div className="emojigrid" ref={grid} onScroll={onScroll}>
        {!groups && <p className="muted small">Loading…</p>}
        {onMySticker && !found && <Suspense fallback={null}><MyStickers onPick={onMySticker} /></Suspense>}
        {onSticker && !found && (
          <div className="emojisec stickersec">
            <div className="sechead">GateCape</div>
            <div className="tiles">
              {Object.entries(STICKERS).map(([name, st]) => (
                <button type="button" key={name} className="stickertile" title={st.label} aria-label={st.label} onClick={() => onSticker(name)}><Sticker name={name} size={44} /></button>
              ))}
            </div>
          </div>
        )}
        {found ? (
          <div className="emojisec">
            {found.length === 0 && <p className="muted small">No emoji found.</p>}
            <div className="tiles">{found.map((x) => <button key={x.e} type="button" title={x.n} onClick={() => pick(x.e)}>{x.e}</button>)}</div>
          </div>
        ) : sections.map((s) => (
          <div className="emojisec" key={s.key} data-sec={s.key}>
            <div className="sechead">{s.name}</div>
            <div className="tiles">{s.list.map((x, i) => <button key={`${x.e}${i}`} type="button" title={x.n || undefined} onClick={() => pick(x.e)}>{x.e}</button>)}</div>
          </div>
        ))}
      </div>
      <div className="emojitabs">
        {sections.map((s) => (
          <button key={s.key} type="button" className={!found && s.key === active ? 'on' : ''} title={s.name} aria-label={s.name} onClick={() => jump(s.key)}>
            <Icon d={TAB_ICON[s.key]} size={22} />
          </button>
        ))}
      </div>
    </div>
  );
}
