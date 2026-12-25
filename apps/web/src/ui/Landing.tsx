// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from 'react';
import { Login } from './Login';
import { I, Icon } from './icons';
import { VERSION } from '../lib/update';
import { INVITE_GAMES, LIVE_INVITES, hasInvite, invitedGame } from '../lib/invite';
import { Help, rich } from './Help';
import { canInstall, install, isInstalled, onInstallChange, platform, wantInstall, type Platform } from '../lib/install';
import { INSTALLED_HERE } from '../lib/guides';
import { InstallButton, installHere, useInstall } from './Install';
import { GUIDES, INSTALL_ALWAYS, INSTALL_INTRO, INSTALL_TITLE, PLATFORMS, WINDOWS_WAYS } from '../lib/guides';
import { Modal } from './Modal';
import { WINDOWS_APP_BUTTON, WINDOWS_APP_URL, GAMES, GAMES_PLAY, GAMES_PLAY_URL, GAMES_SUB, GAMES_TITLE, gamePlayUrl, COPYRIGHT, DISCUSSIONS_URL, FEATURES, FEATURES_SUB, FEATURES_TITLE, HEADLINE, LEAD, LICENSE, MADE_TEXT, MADE_TITLE, MOTTO, OPEN, OPEN_TEXT, OPEN_TITLE, SECURITY, SECURITY_SUB, SECURITY_TITLE, SOURCE_URL, WHY, WHY_TITLE } from '../lib/site';

export { SOURCE_URL, DISCUSSIONS_URL };


/** `back`: shown to a signed-in person over the app; the sign-in is replaced by a way back to the chats. */
export function Landing({ back }: { back?: () => void } = {}) {
  const top = useRef<HTMLDivElement>(null);
  const features = useRef<HTMLElement>(null);
  const security = useRef<HTMLElement>(null);
  const installRef = useRef<HTMLElement>(null);
  const go = (el: HTMLElement | null) => el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const open = OPEN;
  useInstall();
  // Help opens over the page. The address ends in #help while it is open, so the link can be sent to someone.
  const [help, setHelp] = useState(location.hash === '#help');
  useEffect(() => {
    const onHash = () => setHelp(location.hash === '#help');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const showHelp = (on: boolean) => {
    history.replaceState(history.state, '', location.pathname + location.search + (on ? '#help' : ''));
    setHelp(on);
  };
  return (
    <div className="landing">
      <div ref={top} />
      <header className="lhead">
        <div className="lwrap">
          <span className="lbrand"><img src="/icon-192.png" width={32} height={32} alt="" />CapeTown</span>
          <nav className={back ? 'lmember' : undefined}>
            <button className="link" onClick={() => go(features.current)}>Features</button>
            <button className="link lwide" onClick={() => go(security.current)}>Security</button>
            {/* Nothing about installing up here once the app is on this device; the steps for other devices stay lower on the page. */}
            <InstallButton className={back ? 'link linstlink' : 'linstbtn'} onHelp={() => showHelp(true)} />
            <a className="lgamesnav" href="/games/">Games</a>
            {back && <button className="lbackbtn" onClick={back}>Open chats</button>}
            {open && <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">Source code</a>}
          </nav>
        </div>
      </header>

      <section className="lhero">
        {!back && invitedGame() && <div className="lwrap"><p className="linvite game" data-invited={invitedGame()!}><b>You are invited to {LIVE_INVITES[invitedGame()!]?.a ?? `a game of ${INVITE_GAMES[invitedGame()!]}`}.</b> Sign in, and CapeTown shows who invites you and opens {LIVE_INVITES[invitedGame()!]?.the ?? 'the board'}. It is free and takes less than a minute.</p></div>}
        <div className={`lwrap lherogrid${!back && invitedGame() ? ' invited' : ''}`}>
          <div className="lpitch">
            <p className="leyebrow">{MOTTO}</p>
            <h1>{HEADLINE}</h1>
            <p className="llead">{LEAD}</p>
            <ul className="lchips">
              <li><Icon d={I.lock} size={16} />Encrypted by default</li>
              <li><Icon d={I.user} size={16} />No phone number</li>
              <li><Icon d={I.devices} size={16} />Works on every device</li>
              {open && <li><Icon d={I.file} size={16} />Open source, {LICENSE}</li>}
            </ul>
            <p className="linsthero"><InstallButton className="lbtn ghost" label={installHere()} onHelp={() => showHelp(true)} /></p>
            {!back && hasInvite() && !invitedGame() && <p className="linvite">You have an invitation. Continue, and CapeTown opens the profile of the person who invited you.</p>}
          </div>
          {back ? (
            <div className="card login">
              <h2>You are signed in</h2>
              <p className="muted small">Your chats are one step away. This is the page people see before they join: send them the site's address, or your own invite link from the menu.</p>
              <button className="wide" onClick={back}>Open chats</button>
            </div>
          ) : <Login bare />}
        </div>
      </section>

      <section className="lshow" aria-hidden="true">
        <div className="lwrap"><Preview /></div>
      </section>

      <section className="lsec" ref={features}>
        <div className="lwrap">
          <h2>{FEATURES_TITLE}</h2>
          <p className="lsub">{FEATURES_SUB}</p>
          <div className="lgrid">
            {FEATURES.map((f) => (
              <div className="lfeat" key={f.title}>
                <span className="lico"><Icon d={I[f.icon]} size={22} /></span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
                {f.install && <button className="link lmore" onClick={() => go(installRef.current)}>How to install</button>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lsec lalt linst" ref={installRef}>
        <div className="lwrap"><InstallGuide help={() => showHelp(true)} /></div>
      </section>

      <section className="lsec lgames">
        <div className="lwrap">
          <h2>{GAMES_TITLE}</h2>
          <p className="lsub">{GAMES_SUB}</p>
          <p className="lplayrow"><a className="lplay" href={GAMES_PLAY_URL}>{GAMES_PLAY}</a></p>
          <div className="lgamegrid">
            {GAMES.map((g) => (
              <figure className="lgame" key={g.title}>
                <a href={gamePlayUrl(g.img)} aria-label={`Play ${g.title}`}><img src={g.img} alt={g.alt} width={812} height={812} loading="lazy" /></a>
                <figcaption><h3><a href={gamePlayUrl(g.img)}>{g.title}</a></h3><p>{g.text}</p></figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="lsec lalt" ref={security}>
        <div className="lwrap">
          <h2>{SECURITY_TITLE}</h2>
          <p className="lsub">{SECURITY_SUB}</p>
          <div className="lseclist">
            {SECURITY.map((s) => (
              <div className="lsecitem" key={s.title}>
                <span className="lico ok"><Icon d={I.tick} size={20} /></span>
                <div><h3>{s.title}</h3><p>{s.text}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lsec">
        <div className="lwrap">
          <h2>{WHY_TITLE}</h2>
          <div className="lwhy">
            {WHY.map((w) => <div className="lfeat" key={w.title}><h3>{w.title}</h3><p>{w.text}</p></div>)}
          </div>
        </div>
      </section>

      <section className="lsec lalt">
        <div className={open ? 'lwrap ltwo' : 'lwrap'}>
          <div className="lbox">
            <h2>{MADE_TITLE}</h2>
            <p>{MADE_TEXT}</p>
          </div>
          {open && (
            <div className="lbox">
              <p className="leyebrow">Open source</p>
              <h2>{OPEN_TITLE}</h2>
              <p>{OPEN_TEXT}</p>
              <div className="lsrc">
                <a className="lbtn ghost" href={SOURCE_URL} target="_blank" rel="noopener noreferrer">Read the code</a>
                {DISCUSSIONS_URL !== ''
                  ? <a className="lbug" href={DISCUSSIONS_URL} target="_blank" rel="noopener noreferrer">Found a bug? Tell us</a>
                  : <button className="link" onClick={() => showHelp(true)}>Found a bug? Tell us</button>}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="lsec lcta">
        <div className="lwrap">
          <h2>{back ? 'Bring your people over' : 'Start your first private chat'}</h2>
          <p className="lsub">{back ? 'Send this page, or your personal invite link from the menu, to the people you want to talk to.' : 'It takes less than a minute, and it is free.'}</p>
          <button className="lbtn" onClick={back ?? (() => go(top.current))}>{back ? 'Open chats' : 'Get started'}</button>
        </div>
      </section>

      <footer className="lfoot">
        <div className="lwrap">
          <span>CapeTown v{VERSION}</span>
          <span>{COPYRIGHT}</span>
          <span>End-to-end encrypted with MLS</span>
          <span className="lnote">CapeTown is an independent project. It is not affiliated with Telegram, WhatsApp or Snapchat; those names belong to their owners.</span>
          <button className="link" onClick={() => showHelp(true)}>Help: install the app</button>
          {open && <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">Source code</a>}
        </div>
      </footer>
      {help && <Modal title="Help" onClose={() => showHelp(false)}><Help /></Modal>}
    </div>
  );
}

/**
 * How to install, on the page itself: a choice of platform, the visitor's own one chosen, and the steps for each
 * browser there. The steps are the ones Help shows (lib/guides.ts). Class names differ from Help's on purpose:
 * Help can be open over this page, and each must be found on its own.
 */
function InstallGuide({ help }: { help: () => void }) {
  const [tab, setTab] = useState<Platform>(platform());
  const [, tick] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => onInstallChange(() => tick((x) => x + 1)), []);
  const g = GUIDES[tab];
  return (
    <>
      <h2>{INSTALL_TITLE}</h2>
      <p className="lsub">{INSTALL_INTRO}</p>
      {isInstalled() || done ? (
        <p className="linstok">{done ? 'Installed. Look for the CapeTown icon on this device.' : 'You are using the installed app on this device.'}</p>
      ) : !wantInstall() ? (
        <p className="linstok">{INSTALLED_HERE}</p>
      ) : canInstall() && (
        <button className="lbtn linstnow" onClick={() => install().then(setDone).catch(() => {})}>Install CapeTown now</button>
      )}
      <div className="seg ltabs" role="tablist">
        {PLATFORMS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === 'windows' && WINDOWS_APP_URL !== '' && (
        <div className="lwayhead">
          <h3>{WINDOWS_WAYS.browser.title}<i>{WINDOWS_WAYS.browser.tag}</i></h3>
          <p>{WINDOWS_WAYS.browser.text}</p>
        </div>
      )}
      <div className={g.ways.length > 1 ? 'lways many' : 'lways'}>
        {g.ways.map((w) => (
          <div className="lfeat lway" key={w.browser}>
            <h3>{g.title} · {w.browser}</h3>
            <ol>{w.steps.map((s, i) => <li key={i}>{rich(s)}</li>)}</ol>
          </div>
        ))}
      </div>
      {tab === 'windows' && WINDOWS_APP_URL !== '' && (
        <div className="lwinapp">
          <h3>{WINDOWS_WAYS.program.title}<i>{WINDOWS_WAYS.program.tag}</i></h3>
          <p>{WINDOWS_WAYS.program.text}</p>
          <a className="lbtn ghost" href={WINDOWS_APP_URL} target="_blank" rel="noopener noreferrer">{WINDOWS_APP_BUTTON}</a>
        </div>
      )}
      <ul className="linstnotes">
        {g.notes.map((n, i) => <li key={i}>{rich(n)}</li>)}
        <li>{INSTALL_ALWAYS}</li>
      </ul>
      <button className="link lmore" onClick={help}>More help: removing the app, support</button>
    </>
  );
}

/** A drawing of the app made of plain elements: no real people, no screenshots, and it follows the theme. */
function Preview() {
  const chats = [
    { n: 'Amara', c: '#5aa9e6', t: 'Voice message', on: true },
    { n: 'Weekend hike', c: '#7ac96b', t: 'Leo: I have the map' },
    { n: 'Leo', c: '#b48be8', t: 'See you at six' },
    { n: 'Saved Messages', c: '#4ea4f6', t: 'Tickets.pdf' },
  ];
  return (
    <div className="lmock">
      <div className="lmside">
        <div className="lmsearch"><Icon d={I.search} size={14} />Search</div>
        {chats.map((c) => (
          <div className={c.on ? 'lmrow on' : 'lmrow'} key={c.n}>
            <span className="lmava" style={{ background: c.c }}>{c.n[0]}</span>
            <span className="lmtxt"><b>{c.n}</b><i>{c.t}</i></span>
          </div>
        ))}
      </div>
      <div className="lmchat">
        <div className="lmtop">
          <span className="lmava" style={{ background: '#5aa9e6' }}>A</span>
          <span className="lmtxt"><b>Amara</b><i>online · end-to-end encrypted</i></span>
          <span className="lmacts"><Icon d={I.phone} size={18} /><Icon d={I.video} size={18} /></span>
        </div>
        <div className="lmmsgs">
          <div className="lmb">Landed! The view from the mountain is unreal</div>
          <div className="lmb mine">Send pictures! Call tonight?</div>
          <div className="lmb lmvoice"><span className="lmplay"><Icon d={I.play} size={14} /></span><span className="lmwave">{[5, 11, 7, 14, 9, 16, 6, 12, 8, 15, 10, 5, 13, 7, 9].map((h, i) => <s key={i} style={{ height: h }} />)}</span>0:14</div>
          <div className="lmsys">Video call · 24 min</div>
          <div className="lmb mine">Best call of the week</div>
        </div>
        <div className="lmcomp"><Icon d={I.attach} size={18} /><span>Message</span><span className="lmsend"><Icon d={I.send} size={14} /></span></div>
      </div>
    </div>
  );
}
