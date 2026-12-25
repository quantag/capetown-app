// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Adding a device with a QR code: the picture on the new device, and the camera on the one already in the account.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { dateTime } from '../lib/time';
import { deviceName, engine } from '../lib/engine';
import { checkPasscode, lockConfig, unlockWithBiometric, waitSeconds } from '../lib/applock';
import { linkText, readCode, type Scanned } from '../lib/qrLink';
import { COPY_HISTORY_DEFAULT, CopyHistoryChoice } from './CopyHistory';

export function QrPicture({ text }: { text: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => { QRCode.toDataURL(text, { margin: 2, width: 480, errorCorrectionLevel: 'M' }).then(setSrc).catch(() => {}); }, [text]);
  return src ? <img className="linkqr" src={src} alt="QR code for adding this device" data-qr={import.meta.env.DEV ? text : undefined} /> : <div className="linkqr" />;
}

/** How often a code nobody scanned is replaced by itself before the person has to ask for another. */
const RENEWALS = 5;

/** On the new device, before any sign-in. */
export function LinkByQr({ onBack }: { onBack: () => void }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    setError(null);
    engine.loginQr(setSecret, stop.signal).then((r) => {
      if (stop.signal.aborted || r === 'in') return;
      setSecret(null);
      if ((round + 1) % RENEWALS) setRound(round + 1); else setStopped(true);
    }, (e) => { if (!stop.signal.aborted) { setSecret(null); setError(e.message); setStopped(true); } });
    return () => stop.abort();
  }, [round]);
  return (
    <div className="card login linkbyqr">
      <h2>Add this device</h2>
      {secret ? <QrPicture text={linkText(secret, deviceName())} />
        : stopped ? <button onClick={() => { setStopped(false); setRound(round + 1); }}>Show a new code</button>
        : <div className="linkqr"><div className="spinner" /></div>}
      <ol>
        <li>Open CapeTown on the device you already use.</li>
        <li>Go to <b>Settings → Devices</b> and press <b>Scan QR code</b>.</li>
        <li>Point its camera at this screen.</li>
      </ol>
      <p className="muted small">You get the same account here, with your chats. The camera has to be opened inside CapeTown, not the phone's own camera app.</p>
      {error && <p className="error">{error}</p>}
      <button className="link" onClick={onBack}>Sign in another way</button>
    </div>
  );
}

const cameraError = (e: any) =>
  e?.name === 'NotAllowedError' ? 'CapeTown may not use the camera. Allow it in the settings of your browser or phone, then try again.'
    : e?.name === 'NotFoundError' ? 'No camera was found on this device.'
      : 'The camera could not be started. Close other apps that use it and try again.';

function Camera({ onCode }: { onCode: (c: Scanned) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [foreign, setForeign] = useState(false);
  useEffect(() => {
    let over = false, timer = 0, stream: MediaStream | undefined;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setError("This browser can't use the camera.");
      const [{ default: jsQR }, s] = await Promise.all([
        import('jsqr').catch(() => { throw new Error('load'); }),
        navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }).then((x) => (stream = x)),
      ]);
      const v = video.current;
      if (over || !v) return s.getTracks().forEach((t) => t.stop());
      v.srcObject = s;
      await v.play().catch(() => {});
      const c = document.createElement('canvas');
      const g = c.getContext('2d', { willReadFrequently: true })!;
      const look = () => {
        if (over) return;
        const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight, 1));
        c.width = Math.round(v.videoWidth * k);
        c.height = Math.round(v.videoHeight * k);
        if (c.width && c.height) {
          g.drawImage(v, 0, 0, c.width, c.height);
          const hit = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
          const code = hit && readCode(hit.data);
          if (code) return onCode(code);
          if (hit?.data) setForeign(true);
        }
        timer = window.setTimeout(look, 150);
      };
      look();
    })().catch((e) => {
      stream?.getTracks().forEach((t) => t.stop());
      if (!over) setError(e.message === 'load' ? 'The scanner could not be loaded. Check your connection and try again.' : cameraError(e));
    });
    return () => { over = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return error ? <><p className="error">{error}</p><p className="muted small">You can also sign in on the new device, choose <b>Link to my other device</b>, and type the code it shows here.</p></> : (
    <>
      <video ref={video} className="qrcamera" muted playsInline />
      <p className="muted small">{foreign ? 'This is not a code for adding a device to CapeTown.' : 'Point the camera at the QR code on the new device.'}</p>
      <p className="muted small">On the new device open CapeTown and choose <b>{engine.config.qrLink ? 'Link with a QR code' : 'Link to my other device'}</b>{engine.config.qrLink ? '' : ' after signing in'}.</p>
    </>
  );
}

/** On the device already in the account: scan, look at what is being let in, agree. */
export function ScanDevice({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState<Scanned | null>(null);
  const [copyHistory, setCopyHistory] = useState(COPY_HISTORY_DEFAULT);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // App Lock is on: whoever holds the open phone must be its owner, because the new device keeps a copy of everything.
  const lock = lockConfig();
  const [pass, setPass] = useState('');
  const waiting = code?.kind === 'device' ? engine.pendingDevices.find((d) => d.id === code.id) : undefined;
  const name = (code?.kind === 'link' ? code.name : waiting?.name) || 'A new device';
  const [wrong, setWrong] = useState<string | null>(null);
  const link = async (how?: 'bio') => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setWrong(null);
    if (lock) {
      const ok = await (how === 'bio' ? unlockWithBiometric() : checkPasscode(pass)).catch(() => false);
      setPass('');
      if (!ok) {
        const s = waitSeconds();
        setWrong(how === 'bio' ? 'That did not work. Use the passcode.' : s ? `Too many wrong tries. Try again in ${s > 90 ? `${Math.ceil(s / 60)} minutes` : `${s} seconds`}.` : 'Wrong passcode.');
        return setBusy(false);
      }
    }
    try {
      await engine.linkScanned(code!, copyHistory);
      setDone(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const close = () => { if (!busy) onClose(); };
  // On the page itself, not inside Settings: a tab's page would show a window as part of the page.
  return createPortal(
    <div className="backdrop top" onClick={close}><div className="modal scandevice" onClick={(e) => e.stopPropagation()}>
      <header><b>{done ? 'Device added' : code ? 'Add this device?' : 'Scan QR code'}</b><button className="icon" onClick={close} aria-label="Close">✕</button></header>
      <div className="body">
        {!code ? <Camera onCode={setCode} /> : done ? (
          <>
            <p><b>{name}</b> is now in your account. Your chats are being copied to it. Keep CapeTown open here until they appear there.</p>
            <div className="row"><button onClick={onClose}>Done</button></div>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); if (!error) link(); }}>
            <p>It calls itself <b>{name}</b>. It will be signed in to your account and can read and write all your messages.</p>
            <p className="warn small">Go on only if this device is yours and in front of you. If somebody sent you this code or asked you to scan it, cancel: they would get into your account.</p>
            <CopyHistoryChoice device={name} value={copyHistory} onChange={setCopyHistory} />
            {lock && !error && (
              <>
                <p className="small">Enter your App Lock passcode to add it.</p>
                <input name="linkpass" type="password" autoComplete="off" placeholder="Passcode" value={pass} disabled={busy} onChange={(e) => setPass(e.target.value)} />
                {lock.cred && <button type="button" className="link" name="linkbio" disabled={busy} onClick={() => link('bio')}>Use fingerprint or face</button>}
                {wrong && <p className="error">{wrong}</p>}
              </>
            )}
            {error && <p className="error">{error}</p>}
            <div className="row">
              <button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button>
              {error ? <button type="button" onClick={() => { setCode(null); setError(null); }}>Scan again</button> : <button name="linkscanned" disabled={busy || (!!lock && !pass)}>{busy ? 'Adding…' : 'Add device'}</button>}
            </div>
          </form>
        )}
      </div>
    </div></div>, document.body);
}

/** On the new device, once it is in: whose account this is. Somebody else could have scanned the code first. */
export function JoinedAccount() {
  const u = engine.session!.user;
  return (
    <div className="center">
      <div className="card joinedqr">
        <h2>This device is in</h2>
        <p>It joined the account of</p>
        <p><b>{u.name}</b>{u.email && <><br />{u.email}</>}</p>
        <button onClick={() => engine.confirmJoined()}>Continue</button>
        <button className="link danger" onClick={() => engine.logout()}>This is not my account</button>
      </div>
    </div>
  );
}

/** A device that came into the account. Stays until it is dismissed. */
export function AddedDevices({ onDevices }: { onDevices: () => void }) {
  return <>{engine.addedDevices.map((d) => (
    <div className="addeddevice" key={d.id} role="status">
      <p><b>{d.name || 'A new device'}</b> was added to your account, {dateTime(d.at)}. Not you? Remove it.</p>
      <div className="row"><button className="secondary" onClick={onDevices}>Devices</button><button className="link" name="dismissadded" onClick={() => engine.dismissAdded(d.id)}>It was me</button></div>
    </div>
  ))}</>;
}
