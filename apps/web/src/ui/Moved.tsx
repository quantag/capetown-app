// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { platform } from '../lib/install';
import { INFO_URL, NEW_APP_URL } from '../lib/site';
import { Modal } from './Modal';

const APP_HOST = new URL(NEW_APP_URL).host, INFO_HOST = new URL(INFO_URL).host;

/** The home page of the old address, capetown-app.site. `back`: this browser has an account here, its chats stay within reach. */
export function MovedPage({ back }: { back?: () => void }) {
  return (
    <div className="center movedpage">
      <div className="card">
        <img src="/icon.svg" width={72} height={72} alt="" />
        <h1>CapeTown is now GateCape</h1>
        <p>The messenger is now at <a href={`${NEW_APP_URL}/`}>{APP_HOST}</a>. Everything about it, and the free games, are at <a href={`${INFO_URL}/`}>{INFO_HOST}</a>.</p>
        <a className="movedbtn" data-to="app" href={`${NEW_APP_URL}/`}>Open the messenger</a>
        <a className="movedbtn second" data-to="info" href={`${INFO_URL}/`}>About GateCape</a>
        {back && <button className="link" name="movedback" onClick={back}>Your chats at this old address</button>}
      </div>
    </div>
  );
}

/** In Settings at an old address: where the messenger is now and how to get one's chats there. */
export function MovedSteps({ onClose }: { onClose: () => void }) {
  const ios = platform() === 'ios';
  const [vault, setVault] = useState(false);
  useEffect(() => { import('../lib/vault/store').then((m) => m.vaultHere()).then(setVault, () => {}); }, []);
  const link = <a href={`${NEW_APP_URL}/`} target="_blank" rel="noopener noreferrer">{APP_HOST}</a>;
  return createPortal(
    <Modal title={`GateCape is now at ${APP_HOST}`} onClose={onClose}>
      <p>This window is still the old address, with the chats it holds. Your chats come with you to the new one. It takes a few minutes.</p>
      <ol className="movedsteps">
        {ios && <li>Open {link}. Tap <b>Share</b>, then <b>Add to Home Screen</b>, and open GateCape from the new icon.</li>}
        <li>{ios ? 'Sign in there' : <>Open {link} and sign in</>} the same way as here. If it asks, choose <b>Link to my other device</b>. It then shows a code.</li>
        <li>Come back here. Type that code into the window <b>New sign-in</b>, leave <b>Also copy my old messages</b> ticked and press <b>Approve</b>.</li>
        <li>Look at the new address: are your chats and old messages there? Then turn on notifications{ios ? '' : <> and choose <b>Install</b> in the menu</>}.</li>
        {vault && <li data-movedvault>You have a Vault. Open it at the new address too: with another of your devices, or with your recovery code. If you use the code, write down the new one it gives you.</li>}
      </ol>
      <p className="muted small">Keep this one until you have seen your old messages{vault ? ' and opened your Vault' : ''} at the new address. Do not sign out here before that.</p>
    </Modal>,
    document.body,
  );
}
