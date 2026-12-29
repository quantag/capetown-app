// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';

/** A row of a list (a chat, a letter in Mail): swipe left on a touch screen to reveal its actions; `onMenu`: right-click, or hold, for the same menu. */
export function SwipeRow({ className, onClick, onMenu, actions, children, drop }: {
  drop?: { over: (e: React.DragEvent) => void; leave: () => void; drop: (e: React.DragEvent) => void };
  className: string; onClick: () => void; onMenu?: (x: number, y: number) => void;
  actions: { label: string; icon: ReactNode; cls: string; name?: string; run: () => void }[]; children: ReactNode;
}) {
  const W = actions.length * 76;
  const [dx, setDx] = useState(0);
  const [drag, setDrag] = useState(false);
  const cur = useRef(0);
  const start = useRef<{ x: number; y: number; from: number; horiz: boolean | null } | null>(null);
  // Holding a row on a touch screen opens the same menu as a right-click.
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  return (
    <li className={`swiperow ${className} ${dx ? 'swiped' : ''}`}
      onDragOver={drop?.over} onDragLeave={drop && ((e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) drop.leave(); })} onDrop={drop?.drop}
      onContextMenu={onMenu && ((e) => { e.preventDefault(); onMenu(e.clientX, e.clientY); })}
      onClick={() => { if (held.current) { held.current = false; return; } dx ? setDx(0) : onClick(); }}
      onTouchStart={(e) => {
        const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY, from: dx, horiz: null };
        held.current = false; clearTimeout(hold.current);
        const { clientX, clientY } = t;
        if (onMenu) hold.current = setTimeout(() => { if (start.current && start.current.horiz === null) { held.current = true; onMenu(clientX, clientY); } }, 550);
      }}
      onTouchMove={(e) => {
        const s = start.current; if (!s) return;
        const t = e.touches[0]; const mx = t.clientX - s.x, my = t.clientY - s.y;
        if (s.horiz === null && Math.abs(mx) + Math.abs(my) > 8) s.horiz = Math.abs(mx) > Math.abs(my);
        if (s.horiz !== null) clearTimeout(hold.current);
        if (!s.horiz) return;
        setDrag(true);
        cur.current = Math.max(-W, Math.min(0, s.from + mx));
        setDx(cur.current);
      }}
      onTouchEnd={(e) => { clearTimeout(hold.current); if (held.current) { e.preventDefault(); setTimeout(() => { held.current = false; }, 400); } if (start.current?.horiz) setDx(cur.current < -W / 2 ? -W : 0); setDrag(false); start.current = null; }}>
      <div className="swipebody" style={{ transform: `translateX(${dx}px)`, transition: drag ? 'none' : 'transform .18s' }}>{children}</div>
      <div className="swipeacts" style={{ width: W }} aria-hidden={dx === 0}>
        {actions.map((a) => (
          <button key={a.label} type="button" name={a.name} className={a.cls} tabIndex={dx ? 0 : -1} onClick={(e) => { e.stopPropagation(); setDx(0); a.run(); }}><Icon d={a.icon} size={22} />{a.label}</button>
        ))}
      </div>
    </li>
  );
}
