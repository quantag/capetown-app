// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';

/** CapeTown's own line icons (24×24 grid, drawn with currentColor). */
export const I = {
  flipcam: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><path d="M9.5 13a2.5 2.5 0 0 1 4.3-1.700M14.5 14a2.5 2.5 0 0 1-4.3 1.700M14 9.800v1.700h-1.700M10 17.200v-1.700h1.700" /></>,
  min: <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />,
  add: <><circle cx="10" cy="8" r="4" /><path d="M2 21c0-4 3.6-7 8-7s8 3 8 7M19 8v6M16 11h6" /></>,
  speaker: <><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></>,
  video: <><rect x="2" y="6" width="14" height="12" rx="3" /><path d="M16 10l6-3v10l-6-3z" /></>,
  videoOff: <><rect x="2" y="6" width="14" height="12" rx="3" /><path d="M16 10l6-3v10l-6-3zM2 3l20 18" /></>,
  mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8" /></>,
  micOff: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8M3 3l18 18" /></>,
  more: <><circle cx="5" cy="12" r="1.6" fill="currentColor" /><circle cx="12" cy="12" r="1.6" fill="currentColor" /><circle cx="19" cy="12" r="1.6" fill="currentColor" /></>,
  end: <path d="M3 15.5c5-4.7 13-4.7 18 0l-2.2 2.6-3.6-1.4-.4-2.6c-2-.6-3.6-.6-5.6 0l-.4 2.6-3.6 1.4z" fill="currentColor" />,
  share: <><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4M12 13V8M9.5 10.5 12 8l2.5 2.5" /></>,
  phone: <path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" />,
  phoneFill: <path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" fill="currentColor" stroke="none" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
  userFill: <><circle cx="12" cy="12" r="10" fill="currentColor" stroke="none" /><circle cx="12" cy="9.5" r="3.4" fill="#000" stroke="none" opacity=".75" /><path d="M5.8 18.4c1.2-2.6 3.5-3.9 6.2-3.9s5 1.3 6.2 3.9" stroke="#000" strokeWidth="2.6" opacity=".75" /></>,
  chats: <><path d="M4 5h11a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H9l-4 3v-3H4a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z" /><path d="M18 9h2a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3v2l-3-2h-4" /></>,
  settings: <><path d="M12.47 2.51 L14.31 2.78 L15.08 5.49 L16.29 6.22 L19.04 5.62 L20.15 7.12 L18.78 9.57 L19.12 10.94 L21.49 12.47 L21.22 14.31 L18.51 15.08 L17.78 16.29 L18.38 19.04 L16.88 20.15 L14.43 18.78 L13.06 19.12 L11.53 21.49 L9.69 21.22 L8.92 18.51 L7.71 17.78 L4.96 18.38 L3.85 16.88 L5.22 14.43 L4.88 13.06 L2.51 11.53 L2.78 9.69 L5.49 8.92 L6.22 7.71 L5.62 4.96 L7.12 3.85 L9.57 5.22 L10.94 4.88 Z" /><circle cx="12" cy="12" r="3.2" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
  compose: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13 7l4 4" /></>,
  group: <><circle cx="9" cy="8" r="3.5" /><path d="M2 20c0-3.6 3-6 7-6s7 2.4 7 6" /><circle cx="17" cy="7" r="2.8" /><path d="M17.5 13c2.6.3 4.5 2.3 4.5 5" /></>,
  back: <path d="M15 4l-8 8 8 8" />,
  chevron: <path d="M9 5l7 7-7 7" />,
  camera: <><path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><circle cx="12" cy="13" r="4" /></>,
  devices: <><rect x="2" y="5" width="13" height="10" rx="1.5" /><path d="M5 19h7" /><rect x="16" y="8" width="6" height="12" rx="1.5" /></>,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 21h4" /></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  logout: <><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="M10 8l-4 4 4 4M6 12h10" /></>,
  attach: <path d="M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7" />,
  send: <path d="M3 11l18-8-8 18-2-8z" fill="currentColor" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>,
  incoming: <path d="M17 7L7 17M7 9v8h8" />,
  outgoing: <path d="M7 17L17 7M9 7h8v8" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  install: <><path d="M12 4v10M8 10.5l4 4 4-4" /><path d="M5 17v1.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V17" /></>,
  megaphone: <><path d="M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></>,
  pushpin: <path d="M14.5 3.5l6 6-2 .8-3.3 3.3.6 4.4-1.6 1.6-4.2-4.2L5 20.4l-1.4-1.4 5-5-4.2-4.2L6 8.2l4.4.6 3.3-3.3.8-2z" />,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.500 5.600 12 3z" /></>,
  flag: <path d="M5 21V4m0 1h11l-2 4 2 4H5" />,
  shield: <path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z" />,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" /></>,
  contacts: <><rect x="4" y="3" width="16" height="18" rx="2.5" /><circle cx="12" cy="10" r="2.6" /><path d="M7.5 17c.7-2.2 2.4-3.3 4.5-3.3s3.8 1.1 4.5 3.3" /></>,
  profile: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="10" r="3" /><path d="M6.2 18.2c1.2-2.3 3.3-3.4 5.8-3.4s4.6 1.1 5.8 3.4" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  block: <><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></>,
  folder: <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />,
  undo: <path d="M9 7L4 12l5 5M4 12h10a5 5 0 010 10h-2" />,
  chess: <><path d="M9 4h6M12 2v4M8.5 9.5a3.5 3.5 0 017 0c0 1.6-1 2.4-1.6 3.5L15 18H9l1.1-5C9.5 11.900 8.500 11.100 8.500 9.500z" /><path d="M7 21h10M8 18h8" /></>,
  checkers: <><ellipse cx="12" cy="9" rx="7" ry="3.5" /><path d="M5 9v5c0 1.9 3.100 3.500 7 3.500s7-1.600 7-3.500V9" /><path d="M5 14v2.500C5 18.400 8.100 20 12 20s7-1.600 7-3.500V14" /></>,
  reversi: <><rect x="3.5" y="3.5" width="17" height="17" rx="2.5" /><path d="M12 3.500v17M3.500 12h17" /><circle cx="7.750" cy="7.750" r="2" /><circle cx="16.250" cy="16.250" r="2" /></>,
  doubles: <><rect x="3.5" y="3.5" width="17" height="17" rx="3.5" /><path d="M9.500 9L7 12l2.500 3M14.500 9l2.500 3-2.500 3" /></>,
  mines: <><circle cx="12" cy="12" r="5" /><path d="M12 3.500v3.500M12 17v3.500M3.500 12H7M17 12h3.500M6 6l2.500 2.500M15.500 15.500L18 18M18 6l-2.500 2.500M8.500 15.500L6 18" /></>,
  bricks: <><rect x="3.5" y="4" width="7" height="4" rx="1" /><rect x="13.5" y="4" width="7" height="4" rx="1" /><rect x="8.5" y="10" width="7" height="4" rx="1" /><circle cx="8" cy="16.500" r="1.200" /><path d="M8 20.500h8" /></>,
  sudoku: <><rect x="3.5" y="3.5" width="17" height="17" rx="2.5" /><path d="M9.200 3.500v17M14.800 3.500v17M3.500 9.200h17M3.500 14.800h17" /></>,
  maze: <><path d="M4 4h16v16H10M4 8v12h2M8 8h8v8h-4M8 12v4" /><circle cx="12" cy="12" r="1.200" /></>,
  blocks: <><rect x="4" y="14.500" width="5" height="5" rx="1.200" /><rect x="9.500" y="14.500" width="5" height="5" rx="1.200" /><rect x="15" y="14.500" width="5" height="5" rx="1.200" /><rect x="15" y="9" width="5" height="5" rx="1.200" /><rect x="5.500" y="3.500" width="5" height="5" rx="1.200" /></>,
  solitaire: <><rect x="3.500" y="6.500" width="10.500" height="14" rx="2" transform="rotate(-10 8.750 13.500)" /><rect x="10.500" y="3.500" width="10.500" height="14" rx="2" transform="rotate(8 15.750 10.500)" fill="currentColor" fillOpacity=".18" /><path d="M15.900 7.600l1.900 2.700-1.900 2.700-1.900-2.700z" transform="rotate(8 15.750 10.500)" /></>,
  solTurn: <><path d="M19.500 12a7.500 7.500 0 1 1-2.400-5.500" /><path d="M19.800 3.800v4h-4" /></>,
  blkLeft: <path d="M14.500 6l-6 6 6 6" />,
  blkRight: <path d="M9.500 6l6 6-6 6" />,
  blkDown: <path d="M6 9.500l6 6 6-6" />,
  blkDrop: <><path d="M6 5.500l6 6 6-6" /><path d="M6 12l6 6 6-6" /></>,
  blkTurn: <><path d="M19 12a7 7 0 1 1-2.050-4.950" /><path d="M19.500 4v4h-4" /></>,
  claim: <><rect x="3.5" y="3.5" width="17" height="17" rx="2" /><path d="M3.5 12.500h7.500v8" /><circle cx="15.500" cy="8.500" r="1.300" /></>,
  skyguard: <><path d="M8 20.500v-4a4 4 0 0 1 8 0v4M4 20.500h16M12 12.500l4-6" /><path d="M4 7a3 3 0 0 1 6 0z" /><circle cx="7" cy="10.500" r="1" /></>,
  python: <><path d="M4.500 18.500h9.500a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h5.500" /><circle cx="18.300" cy="6.500" r="1.600" /></>,
  rooftops: <><path d="M3 20.500v-6h6v6M15 20.500v-9h6v9" /><circle cx="12" cy="5" r="1.600" /><path d="M9.500 12c.500-2.500 1.500-3.700 2.500-3.700s2 1.200 2.500 3.200" /></>,
  rfJump: <path d="M12 19V6M6 11.500l6-6 6 6" />,
  salvo: <><path d="M4 19c2.500-9 9-12.500 14.500-8" strokeDasharray="0.1 3.6" /><circle cx="4.500" cy="19" r="1.700" /><path d="M18.500 7.500v2M18.500 13.500v2M14.500 11.500h2M20.500 11.500h2M15.700 8.700l1.300 1.300M20 13l1.300 1.300M21.300 8.700 20 10M17 13l-1.300 1.300" /></>,
  buggies: <><path d="M3.500 15.500v-2.500l2-.700 2.300-4.300h6.400l2.800 3.500 3 .800a1 1 0 0 1 .500 .900v2.300" /><path d="M8 12h8" /><circle cx="7.500" cy="16" r="2.200" /><circle cx="16.500" cy="16" r="2.200" /><path d="M9.700 16h4.600M14 8V4.500" /><circle cx="14" cy="4" r=".800" /></>,
  rotors: <><path d="M3 5.500h18M12 5.500v2.500" /><path d="M7 8h7.500a4.500 4.500 0 0 1 4.500 4.500v0a2.500 2.500 0 0 1-2.500 2.500h-6L7 12z" /><path d="M7 10H2.500M2.500 8v4M9.500 18.500h9M12 15v3.500M16 15v3.500" /></>,
  crates: <><rect x="4" y="4" width="16" height="16" rx="2.500" /><path d="M4 9h16M4 15h16M9 9l6 6M15 9l-6 6" /></>,
  cellars: <><path d="M3.500 20.500v-10a8.500 8.500 0 0 1 17 0v10M3.500 20.500h17M9 20.500v-7.500a3 3 0 0 1 6 0v7.500" /><circle cx="12" cy="8" r=".900" /></>,
  clSpark: <path d="M12 3l1.900 6.100L20 11l-6.100 1.900L12 19l-1.900-6.100L4 11l6.100-1.900z" />,
  fives: <><circle cx="5" cy="19" r="1.700" /><circle cx="8.500" cy="15.500" r="1.700" /><circle cx="12" cy="12" r="1.700" /><circle cx="15.500" cy="8.500" r="1.700" /><circle cx="19" cy="5" r="1.700" /></>,
  apps: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></>,
  wand: <path d="M5 19l10-10M15 9l2-2M13 4v2M12 5h2M19 9v2M18 10h2M19 3v2M18 4h2" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  tick: <path d="M4 12.5l4.5 4.5L19 6.5" />,
  ticks: <path d="M1.5 12.5L6 17 16.5 6.5M11 15.5l1.5 1.5L23 6.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  smile: <><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8" /><path d="M9 9.5h.01M15 9.5h.01" strokeWidth="2.6" /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>,
  forward: <path d="M14 8l6 5-6 5M20 13H10a6 6 0 0 0-6 6" />,
  grip: <><circle cx="9" cy="6" r="1.4" /><circle cx="15" cy="6" r="1.4" /><circle cx="9" cy="12" r="1.4" /><circle cx="15" cy="12" r="1.4" /><circle cx="9" cy="18" r="1.4" /><circle cx="15" cy="18" r="1.4" /></>,
  reply: <path d="M10 8L4 13l6 5M4 13h10a6 6 0 0 1 6 6" />,
  mic2: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>,
  roundcam: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.2" /></>,
  play: <path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" />,
  bookmark: <path d="M6 3h12v18l-6-4.5-6 4.5z" />,
  pin: <><path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>,
  photo: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-8 8" /></>,
  file: <path d="M7 3h7l5 5v13H7zM14 3v5h5" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  archive: <path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  once: <><circle cx="12" cy="12" r="9" /><path d="M10.3 9.6l2-1.4V16" /></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  pause: <path d="M8 5v14M16 5v14" />,
};

export function Icon({ d, size = 24, stroke = 1.8 }: { d: ReactNode; size?: number; stroke?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d}
    </svg>
  );
}

/** Coloured rounded-square badge with a white glyph, for settings rows. */
export function Tile({ d, color }: { d: ReactNode; color: string }) {
  return (
    <span className="tileicon" style={{ background: color }}>
      <Icon d={d} size={18} stroke={2} />
    </span>
  );
}
