// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { visit } from '../lib/visit';
import { RecordHint } from './RecordOffer';
import { WorkHint } from './KeepWork';
import { siteTool } from '../lib/toolsSite';
import { hasWork } from '../lib/handOver';
import { useEffect, useRef, useState } from 'react';
import { engine } from '../lib/engine';
import { appLink, marketLink } from '../lib/place';
import { wantsChat } from '../lib/page';
import { openedProfile } from '../lib/profileLink';
import { INFO_URL } from '../lib/site';
import { named, present } from '../lib/addresses';
import { passkeysSupported } from '../lib/passkeys';
import { otherAccounts, switchTo } from '../lib/accounts';
import { nativeGoogle, nativeGoogleSignIn } from '../lib/nativeApp';
import { loadGis } from '../lib/gis';
import { OUTSIDE_NAME, outsideOffered, outsideReturn, outsideStart, type Outside } from '../lib/outside';
import { LinkByQr } from './LinkDevice';
import { insideOtherApp } from '../lib/leaveApp';
import { ownOffered } from '../lib/ownSign';
import { LeaveApp, OwnForm, RecoverForm } from './OwnSignIn';
import { newExchange, onBrowserAnswer, openInBrowser, viaBrowser, type Exchange } from '../lib/windowsSignIn';

/** Our own "Continue with Google", for our programs, where Google's button cannot be used. */
function GoogleFace({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="gnative" disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      <span>Continue with Google</span>
    </button>
  );
}

/**
 * "Continue with Google" inside the iPhone app: our own button, which asks the app for the system's sign-in sheet
 * (lib/nativeApp.ts). Google's own button cannot be used there. `done` gets Google's ID token.
 */
export function NativeGoogleButton({ clientId, disabled, done, failed }: { clientId: string; disabled?: boolean; done: (credential: string) => void | Promise<void>; failed: (message: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const go = async () => {
    setOpen(true);
    failed(null);
    try {
      const credential = await nativeGoogleSignIn(clientId);
      if (credential) await done(credential);
    } catch (e: any) {
      failed(e.message);
    } finally {
      setOpen(false);
    }
  };
  return (
    <GoogleFace disabled={disabled || open} onClick={go} />
  );
}

/**
 * Signing in inside the Windows program: both buttons open the person's own browser, where Google and passkeys work,
 * and the program brings the session back (lib/windowsSignIn.ts). `done` gets the session's token. `here`: Google's
 * page in a window of the program after all, for a computer where the browser way does not work.
 */
function BrowserSignIn({ passkey, disabled, done, failed, here }: { passkey: boolean; disabled: boolean; done: (token: string) => void; failed: (message: string | null) => void; here: () => void }) {
  const [waiting, setWaiting] = useState(false);
  // Made ahead: the window must be opened in the click itself. The key stays the same while the person tries again.
  const [exchange, setExchange] = useState<Exchange | null>(null);
  useEffect(() => { newExchange().then(setExchange).catch((e) => failed(e.message)); }, []);
  useEffect(() => exchange ? onBrowserAnswer((m) => {
    setWaiting(false);
    exchange.open(m).then(done, () => failed('The browser\'s answer did not belong to this sign-in. Try again.'));
  }) : undefined, [exchange]);
  const go = () => { failed(null); setWaiting(true); openInBrowser(exchange!); };
  return (
    <>
      <GoogleFace disabled={disabled || !exchange} onClick={go} />
      {passkey && <button className="secondary passkeybtn" disabled={disabled || !exchange} onClick={go}>Use a passkey</button>}
      <p className="muted small">{waiting ? 'Sign in on the page that opened in your browser. This window goes on by itself.' : 'Opens your browser to sign in.'}</p>
      {waiting && <button className="link" name="signinhere" onClick={here}>The browser did not open? Sign in here</button>}
    </>
  );
}

/** A field for a code: the keyboard must not correct, complete or suggest words in it (iPhone turned codes into words). */
export const CODE_FIELD = { autoCapitalize: 'characters', autoCorrect: 'off', autoComplete: 'off', spellCheck: false } as const;

/** Somebody opened the address of a game or a tool: what waits behind the sign-in, and the way that needs no account. */
function OpensApp() {
  const profile = openedProfile();
  if (profile && profile !== '?') return <p className="muted small" data-opensprofile>{wantsChat(profile) ? `A chat with @${profile} opens after you sign in.` : `The profile @${profile} opens after you sign in.`}</p>;
  const market = marketLink();
  if (market !== null) return <p className="muted small" data-opensmarket>{market ? 'The listing opens after you sign in. There you can write to its owner.' : 'The Market opens after you sign in.'}</p>;
  const link = appLink();
  if (!link?.folder || hasWork()) return null; // WorkHint says it then
  const one = link.folder === 'games' ? 'game' : 'tool', word = link.id ? one : link.folder;
  return <p className="muted small" data-opensapp>{link.id ? `The ${one} opens` : `The ${word} open`} after you sign in. {!!link.id && siteTool(link.id)?.account ? 'Before that, ' : 'Without an account, '}<a href={INFO_URL + present(named(location.pathname) ?? { list: 'apps' })}>{link.folder === 'games' ? 'play' : !link.id ? 'use them' : siteTool(link.id)?.account ? 'read about it' : 'use it'} at {new URL(INFO_URL).host}</a>.</p>;
}

/** A person and a key, for the passkey button. */
export const PasskeyMark = () => (
  <svg className="outsidemark" width="20" height="20" viewBox="0 0 24 24" fill="#2f6fed" aria-hidden="true">
    <circle cx="9.5" cy="6.5" r="4.5" />
    <path d="M9.5 13C5 13 1 15.6 1 19v2h13v-4.6a5.6 5.6 0 0 1-1.2-3A13 13 0 0 0 9.5 13z" />
    <path fillRule="evenodd" d="M18.5 9a4 4 0 0 0-1.7 7.6V22l1.9 1.8 2.1-2-1.2-1.3 1.2-1.3-1-1.1.5-1.5A4 4 0 0 0 18.500 9zm0 2.300a1.300 1.300 0 1 1 0 2.600 1.300 1.300 0 0 1 0-2.600z" />
  </svg>
);

/** A small sign for the button of an outside service, drawn here: four squares, or a green disc with the letters iD. */
export function OutsideMark({ kind }: { kind: Outside }) {
  if (kind === 'microsoft') {
    return (
      <svg className="outsidemark" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <rect x="1" y="1" width="7.5" height="7.5" fill="#f25022" /><rect x="9.5" y="1" width="7.5" height="7.5" fill="#7fba00" />
        <rect x="1" y="9.5" width="7.5" height="7.5" fill="#00a4ef" /><rect x="9.5" y="9.5" width="7.5" height="7.5" fill="#ffb900" />
      </svg>
    );
  }
  return (
    <svg className="outsidemark" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="9" fill="#a6ce39" />
      <text x="9" y="12.6" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="system-ui, sans-serif" fill="#fff">iD</text>
    </svg>
  );
}

/** `bare`: only the card, for the home page, which places it in its own layout. */
export function Login({ bare }: { bare?: boolean } = {}) {
  useEffect(() => { visit('login'); }, []);
  const btn = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const cfg = engine.config;

  // Inside the iPhone app the sign-in goes through the app; Google's own button is not loaded at all there.
  const viaApp = nativeGoogle(cfg.googleIosClientId);
  // Inside the Windows program it goes through the person's browser, unless they choose to sign in right here.
  const [here, setHere] = useState(false);
  const browser = viaBrowser() && !here;
  useEffect(() => {
    if (!cfg.googleClientId || viaApp || browser) return;
    loadGis()
      .then(() => {
        window.google.accounts.id.initialize({
          client_id: cfg.googleClientId,
          callback: async (r: { credential: string }) => {
            setBusy(true);
            try {
              await engine.loginGoogle(r.credential);
            } catch (e: any) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          },
        });
        if (btn.current) window.google.accounts.id.renderButton(btn.current, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', locale: 'en' });
      })
      .catch((e) => setError(e.message));
  }, [cfg.googleClientId, viaApp, browser]);

  // Back from Microsoft or ORCID: the result in the address is taken out and used once.
  useEffect(() => {
    const r = outsideReturn('login');
    if (!r) return;
    if ('error' in r) return setError(r.error);
    setBusy(true);
    engine.loginOutside(r).catch((e) => setError(e.message)).finally(() => setBusy(false));
  }, []);

  const [code, setCode] = useState('');
  // Kept from the moment the screen opened: the address is cleared before the code is sent.
  const [service, setService] = useState(location.hash === '#service');
  // Which code: the one from the server command, or one made on a device that is already in the account.
  const [fromDevice, setFromDevice] = useState(location.hash !== '#service');
  const [useCode, setUseCode] = useState(false);
  const [qr, setQr] = useState(false);
  const own = ownOffered(cfg);
  const [away, setAway] = useState(insideOtherApp);
  const [keyed, setKeyed] = useState(false);
  // Message was pressed on this profile: the new account goes straight into the chat.
  const page = openedProfile(), to = page && page !== '?' && wantsChat(page) ? page : undefined;
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  // Second step: this account is protected by a passkey.
  if (engine.passkeyTicket) return (
    <div className="center">
      <div className="card login">
        <img src="/icon-192.png" width={72} height={72} alt="" />
        <h1>One more step</h1>
        <p className="muted">This account is protected by a passkey. Confirm with Face ID, Touch ID, Windows Hello or your security key.</p>
        {!useCode ? (
          <>
            <button disabled={busy} onClick={() => run(() => engine.loginPasskey())}>Continue with passkey</button>
            <button className="link" onClick={() => { setUseCode(true); setError(null); }}>Use a recovery code instead</button>
          </>
        ) : (
          <form className="devlogin" onSubmit={(e) => { e.preventDefault(); run(() => engine.loginRecoveryCode(code)); }}>
            <input name="recovery" placeholder="XXXXX-XXXXX" {...CODE_FIELD} value={code} onChange={(e) => setCode(e.target.value)} required />
            <button disabled={busy}>Sign in with recovery code</button>
            <p className="muted small">Each code works once.</p>
            <button type="button" className="link" onClick={() => { setUseCode(false); setError(null); }}>Use my passkey</button>
          </form>
        )}
        <button className="link" onClick={() => engine.cancelPasskeyStep()}>Cancel</button>
        {busy && <div className="spinner" />}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );

  // The official account's one-time code. Reached only by the address ending in #service; nothing links to it.
  if (!bare && service) return (
    <div className="center">
      <div className="card login">
        <img src="/icon-192.png" width={72} height={72} alt="" />
        <h1>{fromDevice ? 'Code from another device' : 'Service code'}</h1>
        {fromDevice
          ? <p className="muted">For the official GateCape account. On a device where it is open, go to Settings, Devices, Add a device with a code, and enter that code here.</p>
          : <p className="muted">For the official GateCape account. Enter the one-time code that the server command printed.</p>}
        <form className="devlogin" onSubmit={(e) => { e.preventDefault(); run(async () => { history.replaceState(null, '', location.pathname); await (fromDevice ? engine.loginLinkCode(code) : engine.loginServiceCode(code)); }); }}>
          {fromDevice
            ? <input name="linkcode" placeholder="XXXXX-XXXXX" {...CODE_FIELD} value={code} onChange={(e) => setCode(e.target.value)} required />
            : <input name="servicecode" placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-X" {...CODE_FIELD} value={code} onChange={(e) => setCode(e.target.value)} required />}
          <button disabled={busy}>{fromDevice ? 'Continue' : 'Open the account'}</button>
        </form>
        <button className="link" onClick={() => { setFromDevice(!fromDevice); setCode(''); setError(null); }}>{fromDevice ? 'Use a code from the server instead' : 'Use a code from another device instead'}</button>
        <button className="link" onClick={() => { if (location.hash === '#service') { history.replaceState(null, '', location.pathname); location.reload(); } else { setService(false); setCode(''); setError(null); } }}>Back</button>
        {busy && <div className="spinner" />}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );

  // Another app's window: neither passkeys nor Google work there, so the way out comes first.
  if (away) return bare ? <div className="card login"><LeaveApp to={to} onStay={() => setAway(false)} /></div>
    : <div className="center"><div className="card login"><img src="/icon-192.png" width={72} height={72} alt="" /><LeaveApp to={to} onStay={() => setAway(false)} /></div></div>;

  if (keyed) {
    const page = <div className="card login"><h2>Recovery key</h2><RecoverForm busy={busy} run={run} onBack={() => { setKeyed(false); setError(null); }} />{busy && <div className="spinner" />}{error && <p className="error">{error}</p>}</div>;
    return bare ? page : <div className="center">{page}</div>;
  }

  if (qr) {
    const page = <LinkByQr onBack={() => setQr(false)} />;
    return bare ? page : <div className="center">{page}</div>;
  }

  const dev = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await engine.loginDev(email);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const card = (
      <div className="card login">
        {!bare && <>
          <img src="/icon-192.png" width={72} height={72} alt="" />
          <h1 {...(to ? { 'data-opensprofile': '' } : {})}>{to ? `Message @${to}` : 'GateCape'}</h1>
          {to && <p data-firststep>First say who you are. You write your message in the next step.</p>}
          {!to && <p className="muted">Private chat and calls. Messages, files and calls are end-to-end encrypted: only your devices hold the keys.</p>}
          {!(to && own) && <OpensApp />}
        </>}
        <RecordHint /><WorkHint />
        {bare && <h2>Open GateCape</h2>}
        {bare && <p className="muted small">Free. {own ? 'Choose a name, or continue with an account you already have.' : outsideOffered().length ? 'Continue with an account you already have.' : 'Continue with your Google account.'}</p>}
        {own && !browser && <><OwnForm busy={busy} run={run} to={to} /><p className="ownor"><span>Or continue with</span></p></>}
        {!browser && cfg.passkeys && passkeysSupported() && <button className="secondary passkeybtn" disabled={busy} onClick={() => run(() => engine.loginPasskey())}><PasskeyMark />Continue with a passkey</button>}
        {browser && cfg.googleClientId ? <BrowserSignIn passkey={!!cfg.passkeys && passkeysSupported()} disabled={busy} failed={setError} here={() => setHere(true)} done={(token) => run(() => engine.loginToken(token))} />
          : viaApp ? <NativeGoogleButton clientId={cfg.googleIosClientId!} disabled={busy} failed={setError} done={(credential) => run(() => engine.loginGoogle(credential))} />
          : cfg.googleClientId ? <div ref={btn} className="gbtn" /> : <p className="muted small">Google sign-in is not configured on this server.</p>}
        {!browser && outsideOffered().map((k) => (
          <button key={k} className="secondary outsidebtn" name={k} disabled={busy} onClick={() => run(() => outsideStart(k, 'login'))}><OutsideMark kind={k} />Continue with {OUTSIDE_NAME[k]}</button>
        ))}
        {!browser && cfg.passkeys && passkeysSupported() && (cfg.rpBefore || own) && (
          <div className="ownmore">
            {cfg.rpBefore && <button className="link" name="olderpasskey" disabled={busy} onClick={() => run(() => engine.loginPasskey(true))}>Use an older passkey</button>}
            {own && <button className="link" name="haskey" disabled={busy} onClick={() => { setError(null); setKeyed(true); }}>Lost your passkey?</button>}
          </div>
        )}
        {cfg.qrLink && <button className="link qrlogin" disabled={busy} onClick={() => { setError(null); setQr(true); }}>Already on another device? Link with a QR code</button>}
        {cfg.devLogin && (
          <form onSubmit={dev} className="devlogin">
            <p className="small muted">Development login</p>
            <input type="email" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <button disabled={busy}>Sign in</button>
          </form>
        )}
        {busy && <div className="spinner" />}
        {error && <p className="error">{error}</p>}
        {!bare && <button className="link havecode" onClick={() => { setService(true); setFromDevice(true); setCode(''); setError(null); }}>Have a code?</button>}
        {otherAccounts().length > 0 && (
          <div className="backto">
            <p className="muted small">Adding another account. Your other {otherAccounts().length === 1 ? 'account stays' : 'accounts stay'} signed in.</p>
            {otherAccounts().map((a) => <button key={a.slot} className="link" onClick={() => switchTo(a.slot)}>Back to <span translate="no">{a.name}</span></button>)}
          </div>
        )}
      </div>
  );
  return bare ? card : <div className="center">{card}</div>;
}
