// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, type ReactNode } from 'react';
import { engine } from '../lib/engine';
import { ABOUT_LEN, myPage, nameOn, pageOf, PLAY, playName, savePage, SITES, STATUS_LEN, type Page, type Part, type WholePage } from '../lib/page';
import { birthWords, isBirth } from '../lib/birth';
import { I, Icon } from './icons';
import { PageCover } from './PageCover';

/** One word that says who sees a part of my profile. */
export function Vis({ kind }: { kind: 'public' | 'hidden' | 'chats' | 'known' | 'me' }) {
  return <span className={`vis ${kind}`} data-vis={kind}>{kind === 'public' ? 'Public' : kind === 'hidden' ? 'Not public' : kind === 'chats' ? 'Not public · people you chat with' : kind === 'known' ? 'Not public · people you have answered or written to' : 'Only you'}</span>;
}

/** The eye next to a part of my page: shown to everyone, or kept off the page. */
function Eye({ part, on, set, what }: { part: Part; on: boolean; set: (v: boolean) => void; what: string }) {
  return <button type="button" className={on ? 'eye on' : 'eye'} name={`show-${part}`} aria-pressed={on} title={on ? 'Shown on your public page' : 'Not on your public page'} aria-label={`Show ${what} on my public page`} onClick={() => set(!on)}><Icon d={I.eye} size={20} /><span>{on ? 'Public' : 'Not public'}</span></button>;
}

/** In My Profile, with a public profile: what my page at /profiles/<username> holds, and which parts everyone sees. */
export function PageForm({ onError }: { onError: (m: string | null) => void }) {
  const [p, setP] = useState<Page | null>(null);
  const [saved, setSaved] = useState('');
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [cover, setCover] = useState<number | undefined>();
  useEffect(() => { myPage().then(({ cover, birth: _, ...x }) => { setCover(cover); setP(x); setSaved(JSON.stringify(x)); setTyped(x.links); }).catch((e) => onError(e.message)); }, []);
  if (!p) return <p className="groupnote">Loading…</p>;
  const links: Record<string, string> = {};
  let bad = '';
  for (const s of SITES) { const n = nameOn(s, typed[s.id] ?? ''); if (n === null) bad ||= s.name; else if (n) links[s.id] = n; }
  const now: Page = { ...p, about: p.about.trim(), status: p.status.trim(), links };
  const dirty = JSON.stringify(now) !== saved;
  const show = (part: Part) => p.show[part];
  const row = (part: Part, label: string, body: ReactNode) => (
    <div className={show(part) ? 'pagerow' : 'pagerow off'} data-part={part}>
      <div className="grow"><b>{label}</b>{body}</div>
      <Eye part={part} on={show(part)} what={label.toLowerCase()} set={(v) => setP({ ...p, show: { ...p.show, [part]: v } })} />
    </div>
  );
  const save = () => {
    onError(null); setBusy(true);
    savePage(now).then((x) => { setP(x); setSaved(JSON.stringify(x)); setTyped(x.links); }).catch((e) => onError(e.message)).finally(() => setBusy(false));
  };
  return (
    <>
      <div className="group pad pageform">
        <div className="pagerow" data-part="cover">
          <div className="grow"><b>Cover</b><PageCover username={engine.me!.username!} cover={cover} onCover={setCover} onError={onError} /></div>
          <Vis kind="public" />
        </div>
        {row('name', 'Name', <span className="muted small">{show('name') ? engine.me!.name : 'Only your @username is shown'}</span>)}
        {row('photo', 'Photo', <span className="muted small">As set in Privacy and Security</span>)}
        {row('status', 'Status', <input name="pagestatus" placeholder="What you are up to now" maxLength={STATUS_LEN} disabled={!show('status')} value={p.status} onChange={(e) => setP({ ...p, status: e.target.value })} />)}
        {row('online', 'Online', <span className="muted small">A green dot while you are here. Anyone can see it, also without an account, and somebody who keeps looking learns when you come and go.</span>)}
        {row('about', 'About', <textarea name="pageabout" rows={3} placeholder="A few words about you" maxLength={ABOUT_LEN} disabled={!show('about')} value={p.about} onChange={(e) => setP({ ...p, about: e.target.value })} />)}
        {row('links', 'Links', <div className="pagelinks">{SITES.map((s) => (
          <label key={s.id}><span>{s.name}</span><input name={`link-${s.id}`} placeholder="name or address" autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={!show('links')}
            aria-invalid={nameOn(s, typed[s.id] ?? '') === null} value={typed[s.id] ?? ''} onChange={(e) => setTyped({ ...typed, [s.id]: e.target.value })} /></label>
        ))}</div>)}
        {row('offers', 'Offers', <span className="muted small">The list under Services, with "Open to work"</span>)}
        {row('needs', 'Looks for', <span className="muted small">The "I need" list under Services</span>)}
        {row('games', 'Plays', <div className="chiprow">{PLAY.map((g) => {
          const on = p.games.includes(g);
          return <button type="button" key={g} className={on ? 'chip pick on' : 'chip pick'} name={`play-${g}`} aria-pressed={on} disabled={!show('games')} onClick={() => setP({ ...p, games: on ? p.games.filter((x) => x !== g) : [...p.games, g] })}>{playName(g)}</button>;
        })}</div>)}
        {row('gallery', 'Photos and videos', <span className="muted small">The Public part of your gallery</span>)}
        {engine.config.coins && row('coins', 'Coins', <span className="muted small">Everyone sees a step, such as 50+, and not how many you have. It counts all you ever got and is renewed once a day.</span>)}
        {engine.config.coins && show('coins') && row('coinsexact', 'Exact number of coins', <span className="muted small">Off: only the step is shown. On: the number, renewed once a day. People could work out from the number which name in the halls of fame is yours.</span>)}
        {bad && <p className="error small">{bad}: write the name there, or paste the address of your page.</p>}
        <button name="savepage" disabled={!dirty || busy || !!bad} onClick={save}>{busy ? 'Saving…' : dirty ? 'Save' : 'Saved'}</button>
      </div>
      <p className="groupnote"><b className="publictag">Public.</b> The eye decides what anyone sees at your address, also without an account. With the eye off on Name or Photo, people you share no chat with see only your @username inside GateCape too. A part with the eye off is left out by the server, and a status or About line that is off is not kept there. Nothing here is encrypted. It is erased when you make your profile private or remove your @username.</p>
    </>
  );
}

/** On a profile card, for an admin or the service's own account: every part of that person's page, hidden ones marked. */
export function PageOf({ userId }: { userId: string }) {
  const may = engine.role === 'admin' || !!engine.me?.official;
  const [p, setP] = useState<WholePage | null>(null);
  useEffect(() => { setP(null); if (may && engine.config.profilePage) pageOf(userId).then(setP).catch(() => {}); }, [userId, may]);
  if (!p) return null;
  const rows: [Part, string, string][] = [
    ['status', 'Status', p.status], ['about', 'About', p.about],
    ['links', 'Links', SITES.filter((s) => p.links[s.id]).map((s) => `${s.name}: ${p.links[s.id]}`).join(', ')],
    ['offers', 'Offers', [...(p.openToWork ? ['Open to work'] : []), ...p.offers].join(', ')], ['needs', 'Looks for', p.needs.join(', ')],
    ['games', 'Plays', p.games.map(playName).filter(Boolean).join(', ')],
  ];
  const birth = p.birth && isBirth(p.birth) ? birthWords(p.birth) : '';
  const off = (['name', 'photo', 'online', 'gallery'] as Part[]).filter((k) => !p.show[k]);
  const filled = rows.filter((r) => r[2]);
  if (!filled.length && !off.length && !birth) return null;
  return (
    <div className="group pad adminpage" data-adminpage>
      <b className="small">Public page, as admins see it{p.public ? '' : ' (profile is private)'}</b>
      {filled.map(([k, label, v]) => <div key={k} className="small"><span className="muted">{label}:</span> {v} {!p.show[k] && <span className="browsetag">Hidden</span>}</div>)}
      {birth && <div className="small"><span className="muted">Date of birth:</span> {birth}</div>}
      {off.length > 0 && <div className="small muted">Switched off: {off.map((k) => (k === 'gallery' ? 'photos' : k)).join(', ')}</div>}
    </div>
  );
}
