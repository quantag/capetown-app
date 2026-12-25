// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The Install button. A press starts the installation: the browser's own question comes up at once. Only where the
 * browser lets no page start it (Firefox, Safari, or Chrome before it is ready) a small window shows the one thing
 * to press. The button is not drawn inside the installed app, nor in a browser the app was installed from.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { browser, canInstall, handheld, install, onInstallChange, platform, wantInstall } from '../lib/install';
import { INSTALL_BUTTON, INSTALL_DIALOG, INSTALL_DONE, INSTALL_HERE, INSTALL_NOW, INSTALL_OTHER, PRESS, type Press } from '../lib/guides';
import { Modal } from './Modal';
import { rich } from './Help';

/** Redraws the caller when the browser makes or withdraws its offer, or the app gets installed. */
export function useInstall() {
  const [, tick] = useState(0);
  useEffect(() => onInstallChange(() => tick((x) => x + 1)), []);
}

/** The words for a button that names the device: "Install on this computer". */
export const installHere = () => (handheld() ? INSTALL_HERE.handheld : INSTALL_HERE.computer);

/** What to press in this browser. */
function press(): Press {
  const p = platform(), b = browser();
  if (p === 'ios' || p === 'android') return PRESS[p];
  // Firefox installs sites on Windows only. platform() counts Linux as Windows, so ask the browser itself.
  if (b === 'firefox') return /Windows/.test(navigator.userAgent) ? PRESS.firefox : PRESS.none;
  if (b === 'safari') return p === 'mac' ? PRESS.safari : PRESS.none;
  return b === 'edge' ? PRESS.edge : PRESS.chrome;
}

/** The browsers' own signs, drawn by hand, so the person looks for a picture and not for a word. */
const SIGNS: Record<Exclude<Press['sign'], 'none'>, ReactNode> = {
  bar: <><path d="M8 4H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3" /><path d="M12 3v9M8.5 9l3.5 3.5L15.5 9M8 20.5h8" /></>,
  apps: <><rect x="4" y="4" width="7" height="7" rx="1" /><rect x="4" y="13" width="7" height="7" rx="1" /><rect x="13" y="13" width="7" height="7" rx="1" /><path d="M16.5 4v7M13 7.5h7" /></>,
  dots: <><circle cx="12" cy="5" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="12" cy="19" r="1.2" /></>,
  share: <><path d="M8 9H6v11h12V9h-2" /><path d="M12 14V3M8.5 6.5L12 3l3.5 3.5" /></>,
  dock: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 16.5h10M12 7v6M9.5 10.5L12 13l2.5-2.5" /></>,
};

/** `onHelp`: opens Help, where the steps for every platform are. */
export function InstallDialog({ onClose, onHelp }: { onClose: () => void; onHelp?: () => void }) {
  useInstall();
  const [done, setDone] = useState(false);
  const p = press();
  // The browser can become ready while the window is open; then the window is one button.
  const ready = canInstall();
  return createPortal(
    <div className={p.bar && !ready && !done ? 'instdlg instbar' : 'instdlg'}>
      <Modal title={INSTALL_DIALOG} onClose={onClose}>
        {done ? <p className="instok">{INSTALL_DONE}</p>
          : ready ? <button className="instnow" name="installnow" onClick={() => install().then(setDone).catch(() => {})}>{INSTALL_NOW}</button>
          : (
            <div className="instpress">
              {p.sign !== 'none' && <svg className="instsign" viewBox="0 0 24 24" aria-hidden="true">{SIGNS[p.sign]}</svg>}
              <p>{rich(p.text)}</p>
            </div>
          )}
        {!done && !ready && p.missing && <p className="instmissing">{rich(p.missing)}</p>}
        {onHelp && <button className="link instmore" onClick={() => { onClose(); onHelp(); }}>{INSTALL_OTHER}</button>}
      </Modal>
    </div>,
    document.body,
  );
}

/** A press on any Install button: the browser's own question when it may be asked, otherwise `point`. */
export function startInstall(point: () => void) {
  if (canInstall()) install().catch(() => {});
  else point();
}

/** The button. Draws nothing where installing makes no sense. */
export function InstallButton({ className, label, onHelp }: { className?: string; label?: string; onHelp?: () => void }) {
  useInstall();
  const [open, setOpen] = useState(false);
  if (!wantInstall() && !open) return null;
  return (
    <>
      <button className={className} name="install" onClick={() => startInstall(() => setOpen(true))}>{label ?? INSTALL_BUTTON}</button>
      {open && <InstallDialog onClose={() => setOpen(false)} onHelp={onHelp} />}
    </>
  );
}
