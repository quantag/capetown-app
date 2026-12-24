// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The Install button and the window behind it. The button stands on the home page and in the messenger; it is
 * not drawn inside the installed app, nor in a browser the app was installed from. The window says how to install
 * on this very device. On Windows it shows the two ways side by side, because they differ in what they keep.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { browser, canInstall, handheld, install, onInstallChange, platform, wantInstall } from '../lib/install';
import { GUIDES, INSTALL_BUTTON, INSTALL_CANNOT, INSTALL_DIALOG, INSTALL_DONE, INSTALL_HERE, INSTALL_NOW, INSTALL_OTHER, WINDOWS_WAYS, type Way } from '../lib/guides';
import { WINDOWS_APP_BUTTON, WINDOWS_APP_URL } from '../lib/site';
import { Modal } from './Modal';
import { rich } from './Help';

/** Redraws the caller when the browser makes or withdraws its offer, or the app gets installed. */
export function useInstall() {
  const [, tick] = useState(0);
  useEffect(() => onInstallChange(() => tick((x) => x + 1)), []);
}

/** The words for a button that names the device: "Install on this computer". */
export const installHere = () => (handheld() ? INSTALL_HERE.handheld : INSTALL_HERE.computer);

/** The steps that fit this browser; all of the platform's ways when the browser is not one of them. */
function ownWays(): { ways: Way[]; cannot: boolean } {
  const p = platform(), b = browser(), all = GUIDES[p].ways;
  const name = { chrome: 'Chrome', edge: 'Microsoft Edge', safari: 'Safari', firefox: '', other: '' }[b];
  const mine = all.filter((w) => w.browser === name);
  // Firefox on a computer has no install at all. On a phone its menu has the item, as the notes say.
  return { ways: mine.length ? mine : all, cannot: b === 'firefox' && (p === 'windows' || p === 'mac') };
}

function Steps({ ways }: { ways: Way[] }) {
  return <>{ways.map((w) => (
    <div className="inststeps" key={w.browser}>
      {ways.length > 1 && <b>{w.browser}</b>}
      <ol>{w.steps.map((s, i) => <li key={i}>{rich(s)}</li>)}</ol>
    </div>
  ))}</>;
}

/** `onHelp`: opens Help, where the steps for every platform are. */
export function InstallDialog({ onClose, onHelp }: { onClose: () => void; onHelp?: () => void }) {
  useInstall();
  const [done, setDone] = useState(false);
  const p = platform();
  const { ways, cannot } = ownWays();
  const windows = p === 'windows';
  const now: ReactNode = done ? <p className="instok">{INSTALL_DONE}</p>
    : canInstall() ? <button className="instnow" name="installnow" onClick={() => install().then(setDone).catch(() => {})}>{INSTALL_NOW}</button>
    : cannot ? <p className="instcannot">{rich(windows ? WINDOWS_WAYS.cannot : INSTALL_CANNOT)}</p>
    : <Steps ways={ways} />;
  return createPortal(
    <div className="instdlg">
      <Modal title={INSTALL_DIALOG} onClose={onClose}>
        {windows ? (
          <>
            <section className="instway first">
              <h4>{WINDOWS_WAYS.browser.title}<i>{WINDOWS_WAYS.browser.tag}</i></h4>
              <p>{WINDOWS_WAYS.browser.text}</p>
              {now}
            </section>
            {WINDOWS_APP_URL !== '' && (
              <section className="instway second">
                <h4>{WINDOWS_WAYS.program.title}<i>{WINDOWS_WAYS.program.tag}</i></h4>
                <p>{WINDOWS_WAYS.program.text}</p>
                <a className="instget" href={WINDOWS_APP_URL} target="_blank" rel="noopener noreferrer">{WINDOWS_APP_BUTTON}</a>
              </section>
            )}
          </>
        ) : (
          <section className="instway first">
            <h4>{GUIDES[p].title}</h4>
            {now}
            {GUIDES[p].notes.length > 0 && !done && <p className="instnote">{rich(GUIDES[p].notes[0])}</p>}
          </section>
        )}
        {onHelp && <button className="link instmore" onClick={() => { onClose(); onHelp(); }}>{INSTALL_OTHER}</button>}
      </Modal>
    </div>,
    document.body,
  );
}

/**
 * The button. Draws nothing where installing makes no sense. A tap opens the window above; on a device with one
 * way only, and a browser ready to install, it asks the browser straight away.
 */
export function InstallButton({ className, label, onHelp }: { className?: string; label?: string; onHelp?: () => void }) {
  useInstall();
  const [open, setOpen] = useState(false);
  if (!wantInstall() && !open) return null;
  const tap = () => {
    if (canInstall() && platform() !== 'windows') install().catch(() => {});
    else setOpen(true);
  };
  return (
    <>
      <button className={className} name="install" onClick={tap}>{label ?? INSTALL_BUTTON}</button>
      {open && <InstallDialog onClose={() => setOpen(false)} onHelp={onHelp} />}
    </>
  );
}
