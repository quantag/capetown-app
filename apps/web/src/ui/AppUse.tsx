// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { appName, longName, startOf } from '../lib/admin/names';
import { chooseUse, myUse, useOn, type UseDay } from '../lib/appUse';
import { INFO_URL } from '../lib/site';
import { TOOLS } from './toolList';

/**
 * App use, the side of the person it is about (the server's appuse.ts): the switch, and their own list.
 */
const TOOL_NAMES: Record<string, string> = Object.fromEntries(TOOLS.map((t) => [t.id, t.name]));

/** What was opened, day by day: the same for its owner and for the admin. */
export function UseDays({ days }: { days: UseDay[] }) {
  if (!days.length) return <p className="muted" data-use-days="0">Nothing was opened in this time.</p>;
  return (
    <div data-use-days={days.length}>
      {days.map((d) => {
        const listed = new Map<string, number>();
        for (const o of d.opens) listed.set(o.app, (listed.get(o.app) ?? 0) + 1);
        const more = d.sums.map((x) => ({ ...x, opens: x.opens - (listed.get(x.app) ?? 0) })).filter((x) => x.opens > 0);
        return (
          <section key={d.day} data-use-day={d.day}>
            <h5 className="grouptitle">{new Date(`${d.day}T12:00:00Z`).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</h5>
            <div className="group">
              {d.opens.map((o, i) => <div className="useline" key={i} data-use-open={o.app}><span className="muted">{startOf(o.at)}</span><b>{appName(o.app, TOOL_NAMES).name}</b><span className="muted">{longName(o.long)}</span></div>)}
              {more.map((x) => <div className="useline" key={x.app} data-use-sum={x.app}><span className="muted">this day</span><b>{appName(x.app, TOOL_NAMES).name}</b><span className="muted">{x.opens} {x.opens === 1 ? 'time' : 'times'}</span></div>)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Settings, Privacy and Security, App Use: the switch, and everything that is kept about me. */
export default function AppUse() {
  const [v, setV] = useState<{ choice: boolean | null; days: UseDay[] } | null>(null);
  const [error, setError] = useState('');
  const read = () => myUse().then((x) => { setV(x); setError(''); }).catch((e) => setError(e.message));
  useEffect(() => { void read(); }, []);
  if (!v) return <p className="muted pad">{error || 'Loading…'}</p>;
  const yes = useOn(v.choice);
  return (
    <div className="appuse">
      <div className="group">
        <button className="rowbtn" name="appuse" role="switch" aria-checked={yes} onClick={() => void chooseUse(!yes).then(read).catch((e) => setError(e.message))}>
          <span className="grow">Let GateCape see which apps I open</span><span className={`switch ${yes ? 'on' : ''}`} />
        </button>
      </div>
      {error && <p className="error pad" role="alert">{error}</p>}
      <p className="groupnote">Which game or tool, when to a quarter of an hour, and about how long. Of games and rooms for several people only the day and how often. The administrator sees it with your name. Never what is in them. It helps us to see what to improve. Kept for 90 days; switching it off deletes it at once. The switch is also for your part in how many people have an app in Favorites. <a href={`${INFO_URL}/privacy/#which-apps-you-open`} target="_blank" rel="noopener noreferrer">More on the Privacy page</a></p>
      {yes && <UseDays days={v.days} />}
    </div>
  );
}
