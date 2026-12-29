// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// /shared/#<id>.<key>: one photo or video that somebody shared by a link, for anyone, with no account. A page of its
// own, apart from the messenger: an account that is open in this browser is neither read nor changed. A link meant
// for one person is passed on to the messenger, which knows who is signed in.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import { surviveTranslation } from '../lib/translated';
import { API_URL } from '../lib/apiUrl';
import { APP_SHARE, readShareAddress } from '../lib/shareLink';
import { SharedItem, type SharedAnswer } from '../ui/SharedItem';

async function ask(id: string): Promise<SharedAnswer> {
  const r = await fetch(`${API_URL}/shared/${id}`, { credentials: 'omit' }).catch(() => { throw new Error('No connection. Try again.'); });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(r.status === 404 ? 'This link does not work any more.' : body.error ?? 'This could not be loaded right now.'), { code: body.code });
  return body;
}

function Page() {
  const [address, setAddress] = useState(() => readShareAddress(location.hash));
  const [person, setPerson] = useState(false);
  useEffect(() => {
    const l = () => { setPerson(false); setAddress(readShareAddress(location.hash)); };
    window.addEventListener('hashchange', l);
    return () => window.removeEventListener('hashchange', l);
  }, []);
  return (
    <div className="sharedpage"><div className="post">
      <div className="posthead"><a className="sharedbrand" href="/"><img src="/icon.svg" width="28" height="28" alt="" /> <b>GateCape</b></a></div>
      {!address ? <div className="postmedia"><p className="sharedmsg" data-sharederror>This link is not complete. Ask for it again.</p></div>
        : person ? (
          <div className="postmedia"><div className="sharedmsg">
            <p>This link is for one person. Open it in GateCape, signed in to the account it was made for.</p>
            <a className="sharedgo" data-openapp href={`/app${APP_SHARE}${address.id}.${address.key}`}>Open in GateCape</a>
          </div></div>
        ) : <SharedItem address={address} ask={ask} onError={(e) => { if (e.code !== 'for_someone') return false; setPerson(true); return true; }} />}
      <div className="postfoot"><span className="postcount">Shared by a link, end-to-end encrypted: the key is in the link, and GateCape cannot see what it shows.</span></div>
    </div></div>
  );
}
surviveTranslation();
createRoot(document.getElementById('root')!).render(<Page />);
