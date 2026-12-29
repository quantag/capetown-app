// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The part of the home page below the gate: GateCape as one platform. First a map of its apps with the ways that lead
 * from one to the next, then everything there is, then what all of it stands on. Plain HTML: the ways are chosen with
 * radio buttons, no program is needed.
 *
 * WHAT MAY STAND HERE: only connections that work today, each as the app really does it. A new one is an entry in WAYS,
 * and a place on the map (NODES) for an app that has none yet.
 */
import * as site from '../src/lib/site';
import { GAMES_PATH, SITE_GAMES } from '../src/lib/gamesSite';
import { siteTool, toolPath } from '../src/lib/toolsSite';
import { cityLists } from '../src/lib/citySite';
import { HELP_PATH } from './platforms';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** An app on the map: where its middle is (in a field of 760 by 600), its colour and its sign, both as in ui/toolList.tsx. */
interface Node { x: number; y: number; c: string; d: string; name?: string; href?: string }
const NODES: Record<string, Node> = {
  chats: { x: 380, y: 285, c: '#0b7f8c', name: 'Chats', href: '/messenger/', d: '<path d="M4 5h11a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H9l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M20 9a1 1 0 0 1 1 1v8h-1v2.500l-3.500-2.500H11"/>' },
  calls: { x: 545, y: 60, c: '#24744a', name: 'Calls', href: '/messenger/', d: '<rect x="3" y="6" width="12" height="12" rx="2.500"/><path d="m15 11 6-3.500v9L15 13"/>' },
  mail: { x: 70, y: 150, c: '#b4532a', d: '<rect x="3" y="5" width="18" height="14" rx="2.500"/><path d="m3.500 7.500 8.500 6 8.500-6"/>' },
  tasks: { x: 215, y: 60, c: '#6a4bbf', d: '<circle cx="12" cy="12" r="8.500"/><path d="m8.300 12.300 2.600 2.600 4.900-5.300"/>' },
  calendar: { x: 380, y: 105, c: '#1d7d8c', d: '<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M3.500 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>' },
  games: { x: 700, y: 95, c: '#a8551a', name: 'Games', href: GAMES_PATH, d: '<rect x="2.500" y="7" width="19" height="11" rx="5.500"/><path d="M8 10.500v4M6 12.500h4M15.500 11.500h.01M17.500 13.500h.01"/>' },
  photo: { x: 70, y: 300, c: '#8b3fb0', d: '<rect x="3" y="5" width="18" height="14" rx="2.500"/><circle cx="8.500" cy="10" r="1.700"/><path d="m4 17 5-4.500 3.500 3 3-2.500 5 4"/>' },
  pdf: { x: 210, y: 375, c: '#b3261e', d: '<path d="M6.500 3.500h7.500l4 4v12.500a.500.500 0 0 1-.500.500h-11a.500.500 0 0 1-.500-.500v-16a.500.500 0 0 1 .500-.500z"/><path d="M14 3.500v4h4M8.500 16.500c2-1 3.500-4 3.500-6 0-1.200-1.500-1.200-1.500 0 0 2.500 2.500 5 5 5.500"/>' },
  business: { x: 690, y: 235, c: '#4a5d23', name: 'Business', d: '<rect x="3.500" y="7.500" width="17" height="12" rx="2"/><path d="M9 7.500V5.500a1.500 1.500 0 0 1 1.500-1.500h3a1.500 1.500 0 0 1 1.500 1.500v2M3.500 12.500h17M12 11.500v2"/>' },
  market: { x: 565, y: 350, c: '#c2571a', d: '<path d="M4 9.500 5.300 4.500h13.400L20 9.500"/><path d="M4 9.500a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0 2.700 2.700 0 0 0 5.300 0"/><path d="M5.500 12.500v7h13v-7M10 19.500v-4h4v4"/>' },
  vault: { x: 90, y: 510, c: '#3b5f8c', d: '<rect x="3.500" y="4" width="17" height="15" rx="2.500"/><circle cx="12" cy="11.500" r="3.500"/><path d="M12 8V6.500M12 16.500V15M8.500 11.500H7M17 11.500h-1.500M6.500 19v1.500M17.500 19v1.500"/>' },
  ssh: { x: 330, y: 500, c: '#37506b', d: '<rect x="3" y="4.500" width="18" height="15" rx="2.500"/><path d="M7 9.500l3 2.500-3 2.500M12.500 15h4"/>' },
  code: { x: 470, y: 425, c: '#5b4bc4', d: '<path d="m8.500 7-5 5 5 5M15.500 7l5 5-5 5M13.500 4.500l-3 15"/>' },
  db: { x: 640, y: 480, c: '#336791', d: '<ellipse cx="12" cy="6" rx="7.500" ry="3"/><path d="M4.500 6v6c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3V6M4.500 12v6c0 1.700 3.400 3 7.500 3s7.500-1.300 7.500-3v-6"/>' },
  git: { x: 335, y: 400, c: '#c8502c', d: '<circle cx="7" cy="5.500" r="2.200"/><circle cx="7" cy="18.500" r="2.200"/><circle cx="17" cy="9" r="2.200"/><path d="M7 7.700v8.600M17 11.200c0 3.300-3.500 3.600-6.500 4.300-1.500.400-2.600.800-3.200 1.600"/>' },
  monitor: { x: 505, y: 552, c: '#1f7a55', d: '<rect x="3" y="4.500" width="18" height="12.500" rx="2.500"/><path d="M6.500 11h2.500l1.500-3 2.500 6 1.500-3h3M9 20.500h6"/>' },
};
const nameOf = (id: string) => NODES[id].name ?? siteTool(id)!.name;
const hrefOf = (id: string) => NODES[id].href ?? (siteTool(id) ? toolPath(id) : '');

/** The ways: what is done in each app on it, in order. `lines` where the way is not simply from each step to the next. */
const WAYS: { title: string; steps: [string, string][]; lines?: [string, string][] }[] = [
  { title: 'A letter becomes a plan', steps: [['mail', 'Star a letter that needs an answer.'], ['tasks', 'It is now a task. Give it a day.'], ['calendar', 'On that day it stands in your calendar.']] },
  { title: 'A call nobody forgets', steps: [['chats', 'Schedule a call in any chat.'], ['calendar', 'It is in the calendar of everyone there, in their own time zone.'], ['calls', 'When it begins, one press and you are in.']] },
  { title: 'Made here, sent from here', steps: [['photo', 'Improve a photo.'], ['pdf', 'Or sign a PDF with your finger.'], ['chats', 'Send it to a chat straight from there, encrypted end to end.']], lines: [['photo', 'chats'], ['pdf', 'chats']] },
  { title: 'A shop that answers', steps: [['business', 'Give your business a page and invite your team.'], ['market', 'What you sell in the Market stands on that page too.'], ['chats', 'A customer’s question reaches the whole team in one chat.']] },
  { title: 'A game with friends', steps: [['games', 'Pick a game you like.'], ['chats', 'Challenge a chat: everyone plays the same game, and the chat ranks the results.'], ['calls', 'In games for two or more, talk while you play.']] },
  { title: 'From GitHub to your hands', steps: [['vault', 'Keeps the token for GitHub.'], ['git', 'Clones a repository onto your Disk.'], ['code', 'Edits its files. Then commit and push.']] },
  { title: 'All the way into your server', steps: [['vault', 'Keeps the passwords and keys.'], ['ssh', 'Opens a terminal on your server.'], ['code', 'Edits the files there.'], ['db', 'Looks into its database.'], ['monitor', 'Tells you when it stops answering.']], lines: [['vault', 'ssh'], ['ssh', 'code'], ['ssh', 'db'], ['ssh', 'monitor']] },
];
/** The same ways as rows of text, for "The platform" in Specifications (help.ts), so that the two pages cannot part. */
export const wayRows = (): [string, string][] => WAYS.map((w) => [esc(w.title), w.steps.map(([id, text]) => `<b>${esc(nameOf(id))}</b>: ${esc(text)}`).join(' ')]);
const linesOf = (w: typeof WAYS[number]) => w.lines ?? w.steps.slice(1).map(([id], i): [string, string] => [w.steps[i][0], id]);

const sign = (id: string) => `<i style="--c:${NODES[id].c}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NODES[id].d}</svg></i>`;
/** A gently bent line between the middles of two signs; the signs lie over its ends. */
const bend = (a: string, b: string) => {
  const p = NODES[a], q = NODES[b], k = 0.14;
  return `M${p.x} ${p.y}Q${Math.round((p.x + q.x) / 2 + (q.y - p.y) * k)} ${Math.round((p.y + q.y) / 2 - (q.x - p.x) * k)} ${q.x} ${q.y}`;
};
const all = [...new Map(WAYS.flatMap(linesOf).map((l) => [[...l].sort().join(), l])).values()];

/** Which way lights which sign, written from WAYS so that the two cannot part. */
const lit = WAYS.map((w, i) => {
  const on = `#way-${i}:checked~.map`;
  return `${w.steps.map(([id]) => `${on} .n-${id} i`).join()}{background:var(--c);color:#fff;box-shadow:0 0 0 1px #ffffff40,0 0 34px #ffae5c66}${w.steps.map(([id]) => `${on} .n-${id}`).join()}{color:#fff}${on} .way-${i},#way-${i}:checked~.paths .steps-${i}{display:block}#way-${i}:checked~.paths label[for=way-${i}]{color:#fff}#way-${i}:checked~.paths label[for=way-${i}]::before{background:var(--sun);border-color:var(--sun)}#way-${i}:focus-visible~.paths label[for=way-${i}]{outline:3px solid var(--sun);outline-offset:3px}`;
}).join('');

const map = `<div class="map" aria-hidden="true"><svg viewBox="0 0 760 600" fill="none">${all.map(([a, b]) => `<path d="${bend(a, b)}"/>`).join('')}${WAYS.map((w, i) => `<g class="way-${i}">${linesOf(w).map(([a, b]) => `<path pathLength="1" d="${bend(a, b)}"/>`).join('')}</g>`).join('')}</svg>${Object.entries(NODES).map(([id, n]) => `<span class="n-${id}" style="left:${(n.x / 7.6).toFixed(2)}%;top:${(n.y / 6).toFixed(2)}%">${sign(id)}<b>${esc(nameOf(id))}</b></span>`).join('')}</div>`;

const step = ([id, text]: [string, string]) => `<li>${sign(id)}<p>${hrefOf(id) ? `<a href="${hrefOf(id)}">${esc(nameOf(id))}</a>` : `<b>${esc(nameOf(id))}</b>`} ${esc(text)}</p></li>`;

/** Everything there is: the messenger, then the folders of Apps with their apps. A new app or folder comes in by itself. */
const FEW_GAMES = ['chess', 'ahoy', 'buggies', 'builder', 'sudoku', 'solitaire', 'preferans', 'volley'];
const folders = () => cityLists().map((f) => {
  if (f.id !== 'games') return `<div><h3>${esc(f.name)}</h3><p>${f.apps.map((a) => `<a href="${a.path}">${esc(a.name)}</a>`).join(' ')}</p></div>`;
  const few = FEW_GAMES.map((id) => f.apps.find((a) => a.id === id)).filter((a) => !!a);
  return `<div><h3>${esc(f.name)}</h3><p>${few.map((a) => `<a href="${a.path}">${esc(a.name)}</a>`).join(' ')} <a href="${GAMES_PATH}">All ${SITE_GAMES.length} games</a></p></div>`;
}).join('');

export const wholePart = () => `
<section class="whole" id="together"><style>${lit}</style><div class="w">
  <h2>${esc(site.WHOLE_TITLE)}</h2><p class="sub">${esc(site.WHOLE_SUB)}</p>
  <div class="eco">
    ${WAYS.map((w, i) => `<input type="radio" name="way" id="way-${i}"${i ? '' : ' checked'}>`).join('')}
    <div class="paths">${WAYS.map((w, i) => `<label for="way-${i}">${esc(w.title)}</label><div class="steps steps-${i}"><ol>${w.steps.map(step).join('')}</ol></div>`).join('')}</div>
    ${map}
  </div>
</div></section>
<section class="snow every"><div class="w">
  <h2>What is inside</h2>
  <div class="shelf"><div><h3>Messenger</h3><p>${['Chats', 'Groups', 'Channels', 'Voice calls', 'Video calls', 'Stories'].map((t) => `<a href="/messenger/">${t}</a>`).join(' ')}</p></div>${folders()}</div>
</div></section>
<section class="deep under"><div class="w">
  <h2>One account carries all of it</h2>
  <div class="secs">
    <div><h3>The same on every device</h3><p>Your chats, calendar, tasks, contacts and settings are there on your phone and on your computer. Begin on one, go on with the other. Your files lie on one Disk, where Documents, PDFs, PhotoEdit and the other tools open and save them.</p></div>
    <div><h3>One Vault for every key</h3><p>The passwords for your mailboxes, servers and databases, and the key to your Disk, lie in one locked place. Each app asks there.</p></div>
    <div><h3>Private from the ground up</h3><p>Chats, calls and what your apps keep in step are encrypted on your devices, and our server cannot read them. What you publish, such as a listing in the Market, is there for everybody. <a href="${HELP_PATH}#server">What the server knows</a></p></div>
    ${site.OPEN ? `<div><h3>Open to look inside</h3><p>The code of the apps, the server and the encryption is public, so anyone can check how it works. <a href="${site.SOURCE_URL}">Read the code</a></p></div>` : ''}
  </div>
  <p class="acts"><a class="btn" href="${site.APP_OPEN_URL}">Open GateCape</a></p>
</div></section>`;
