import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Login } from './Login';
import { I, Icon } from './icons';
import { VERSION } from '../lib/update';
import { hasInvite } from '../lib/invite';
import { Help } from './Help';
import { Modal } from './Modal';

/**
 * Address of the public source code. If it is ever emptied, the page makes no open source claim and shows no
 * code link (Settings too), so empty it should the public copy go away.
 */
export const SOURCE_URL: string = '';
const LICENSE = 'Apache 2.0';
/**
 * Where "Found a bug? Tell us" leads: the Discussions of the public repository. If it is emptied (Discussions
 * not enabled there), the line opens Help with Contact support instead, so the page never shows a dead link.
 */
export const DISCUSSIONS_URL: string = '';

// Only what is live in the app belongs in these lists.
const FEATURES: { icon: ReactNode; title: string; text: string; install?: boolean }[] = [
  { icon: I.chats, title: 'Chats, groups and channels', text: 'Replies, reactions, pinned messages, edit and delete, search and Saved Messages. Channels where only you and your admins post.' },
  { icon: I.video, title: 'Voice and video calls', text: 'One to one or a whole group, with screen sharing. Add people while you talk, ring as Urgent, Normal or Quiet, or schedule a call and get a reminder.' },
  { icon: I.mic, title: 'Voice and video messages', text: 'Hold one button to record your voice or a round video. Tap to switch between them.' },
  { icon: I.photo, title: 'Photos, files, places', text: 'Drop, paste or pick files. Share a location or a contact card.' },
  { icon: I.once, title: 'Messages on your terms', text: 'Schedule a message for later, set a timer so a chat clears itself, or send a photo or a text to be seen only once.' },
  { icon: I.clock, title: 'Stories', text: 'Share a moment for a day with the people you chat with, and see who viewed it.' },
  { icon: I.devices, title: 'All your devices', text: 'Phone, tablet, computer. Approve a new device from one you already use and your history comes along, encrypted.' },
  { icon: I.bell, title: 'Installs like an app', text: 'Add it to your home screen or desktop straight from the browser. Notifications, unread count, and an outbox for when you are offline.', install: true },
  { icon: I.smile, title: 'Yours to style', text: 'Night Mode or a light theme, chat backgrounds, the full emoji set with animations, several accounts side by side.' },
];
const SECURITY: { title: string; text: string }[] = [
  { title: 'End-to-end encrypted, always', text: 'Every chat, group, file, story and call. There is no unencrypted mode to forget to turn off. Keys are made on your devices and stay there.' },
  { title: 'A published standard, not a secret recipe', text: 'CapeTown uses Messaging Layer Security (MLS, RFC 9420), the open standard for encrypted group messaging from the Internet Engineering Task Force.' },
  { title: 'A server that cannot read', text: 'Our server passes sealed messages along and stores only what it cannot open. Notifications carry no names and no text.' },
  { title: 'Calls keyed by your chat', text: 'Call audio and video are encrypted with a key from the chat itself. The call server forwards frames it cannot decode, and both sides can compare a short call code.' },
  { title: 'Check who you talk to', text: 'Compare a safety number or scan a QR code to be sure of a contact. CapeTown warns you if their keys ever change.' },
  { title: 'Your account stays yours', text: 'Add a passkey as a second step, lock the app with a passcode, see and remove your devices, and delete your account whenever you like.' },
  { title: 'Private until you say otherwise', text: 'No phone number. Your email is never shown to other people. A private profile can only be found by someone who knows it exactly.' },
];

/** The address of this page for someone who is signed in: the site itself opens their chats. */
export const ABOUT_HASH = '#about';

/** `back`: shown to a signed-in person over the app; the sign-in is replaced by a way back to the chats. */
export function Landing({ back }: { back?: () => void } = {}) {
  const top = useRef<HTMLDivElement>(null);
  const features = useRef<HTMLElement>(null);
  const security = useRef<HTMLElement>(null);
  const go = (el: HTMLElement | null) => el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const open = SOURCE_URL !== '';
  // Help opens over the page. The address ends in #help while it is open, so the link can be sent to someone.
  const [help, setHelp] = useState(location.hash === '#help');
  useEffect(() => {
    const onHash = () => setHelp(location.hash === '#help');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const showHelp = (on: boolean) => {
    history.replaceState(null, '', location.pathname + location.search + (on ? '#help' : back ? ABOUT_HASH : ''));
    setHelp(on);
  };
  return (
    <div className="landing">
      <div ref={top} />
      <header className="lhead">
        <div className="lwrap">
          <span className="lbrand"><img src="/icon.svg" width={32} height={32} alt="" />CapeTown</span>
          <nav className={back ? 'lmember' : undefined}>
            <button className="link" onClick={() => go(features.current)}>Features</button>
            <button className="link" onClick={() => go(security.current)}>Security</button>
            <button className="link" onClick={() => showHelp(true)}>Help</button>
            {back && <button className="lbackbtn" onClick={back}>Back to chats</button>}
            {open && <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">Source code</a>}
          </nav>
        </div>
      </header>

      <section className="lhero">
        <div className="lwrap lherogrid">
          <div className="lpitch">
            <p className="leyebrow">Made by AI for Humans</p>
            <h1>{open ? 'The open source alternative to Telegram and WhatsApp' : 'A private alternative to Telegram and WhatsApp'}</h1>
            <p className="llead">Chats, calls, stories and files, end-to-end encrypted from the first message. CapeTown runs in the browser on any phone or computer, with nothing to download.</p>
            <ul className="lchips">
              <li><Icon d={I.lock} size={16} />Encrypted by default</li>
              <li><Icon d={I.user} size={16} />No phone number</li>
              <li><Icon d={I.devices} size={16} />Works on every device</li>
              {open && <li><Icon d={I.file} size={16} />Open source, {LICENSE}</li>}
            </ul>
            {!back && hasInvite() && <p className="linvite">You have an invitation. Continue, and CapeTown opens the profile of the person who invited you.</p>}
          </div>
          {back ? (
            <div className="card login">
              <h2>You are already in</h2>
              <p className="muted small">This is the page people see before they join. Send them the site's address, or your own invite link from the menu.</p>
              <button className="wide" onClick={back}>Back to chats</button>
            </div>
          ) : <Login bare />}
        </div>
      </section>

      <section className="lshow" aria-hidden="true">
        <div className="lwrap"><Preview /></div>
      </section>

      <section className="lsec" ref={features}>
        <div className="lwrap">
          <h2>The best of Telegram, WhatsApp and Snapchat</h2>
          <p className="lsub">The features you like in each of them, in one private messenger, built so that only you and the people you talk to can see them.</p>
          <div className="lgrid">
            {FEATURES.map((f) => (
              <div className="lfeat" key={f.title}>
                <span className="lico"><Icon d={f.icon} size={22} /></span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
                {f.install && <button className="link lmore" onClick={() => showHelp(true)}>How to install</button>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lsec lalt" ref={security}>
        <div className="lwrap">
          <h2>Secure by design</h2>
          <p className="lsub">No software can honestly promise perfect security. What we can do is tell you exactly how CapeTown protects you.</p>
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
        <div className={open ? 'lwrap ltwo' : 'lwrap'}>
          <div className="lbox">
            <p className="leyebrow">Made by AI for Humans</p>
            <h2>Written by AI, directed by people</h2>
            <p>CapeTown is designed, written and tested by AI. People decide what gets built, and every release has to pass a full set of automated tests in real browsers before it reaches you.</p>
          </div>
          {open && (
            <div className="lbox">
              <p className="leyebrow">Open source</p>
              <h2>Don't take our word for it</h2>
              <p>The whole messenger is open under the {LICENSE} license: the app, the server and the encryption layer. Read it, check it, or run your own. Feel free to explore.</p>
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
          <button className="lbtn" onClick={back ?? (() => go(top.current))}>{back ? 'Back to chats' : 'Get started'}</button>
        </div>
      </section>

      <footer className="lfoot">
        <div className="lwrap">
          <span>CapeTown v{VERSION}</span>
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
