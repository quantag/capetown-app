// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { platform } from '../lib/install';
import { INFO_URL, NEW_APP_URL } from '../lib/site';
import { I, Icon } from './icons';
import { Modal } from './Modal';

/** The home page of the old address, capetown-app.site. `back`: this browser has an account here, its chats stay within reach. */
export function MovedPage({ back }: { back?: () => void }) {
  return (
    <div className="center movedpage">
      <div className="card">
        <img src="/icon.svg" width={72} height={72} alt="" />
        <h1>CapeTown has moved</h1>
        <p>The messenger is now at <a href={`${NEW_APP_URL}/`}>getcapetown.app</a>. Everything about it, and the free games, are at <a href={`${INFO_URL}/`}>getcapetown.com</a>.</p>
        <a className="movedbtn" data-to="app" href={`${NEW_APP_URL}/`}>Open the messenger</a>
        <a className="movedbtn second" data-to="info" href={`${INFO_URL}/`}>About CapeTown</a>
        {back && <button className="link" name="movedback" onClick={back}>Your chats at this old address</button>}
      </div>
    </div>
  );
}

/** Over the chats at the old address: where CapeTown is now and how to get one's chats there. */
export function MovedBar() {
  const [open, setOpen] = useState(false);
  const ios = platform() === 'ios';
  const link = <a href={`${NEW_APP_URL}/`} target="_blank" rel="noopener noreferrer">getcapetown.app</a>;
  return (
    <>
      <div className="installbar" role="note">
        <button className="grow" name="movedbar" onClick={() => setOpen(true)}><Icon d={I.share} size={18} /> CapeTown has moved to getcapetown.app</button>
      </div>
      {open && createPortal(
        <Modal title="CapeTown has moved" onClose={() => setOpen(false)}>
          <p>Your chats come with you. It takes a few minutes.</p>
          <ol className="movedsteps">
            {ios && <li>Open {link}. Tap <b>Share</b>, then <b>Add to Home Screen</b>, and open CapeTown from the new icon.</li>}
            <li>{ios ? 'Sign in there' : <>Open {link} and sign in</>} the same way as here. If it asks, choose <b>Link to my other device</b>. It then shows a code.</li>
            <li>Come back here. Type that code into the window <b>New sign-in</b>, leave <b>Also copy my old messages</b> ticked and press <b>Approve</b>.</li>
            <li>Look at the new address: are your chats and old messages there? Then turn on notifications{ios ? '' : <> and choose <b>Install</b> in the menu</>}.</li>
          </ol>
          <p className="muted small">Keep this one until you have seen your old messages at the new address. Do not sign out here before that.</p>
        </Modal>,
        document.body,
      )}
    </>
  );
}
