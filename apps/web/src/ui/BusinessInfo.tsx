// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { categoryName, hoursLines, openNow, type Shown } from '../lib/business';
import { I, Icon } from './icons';

/** The mark of a business next to its name. Its own word: nobody has checked who stands behind the page. */
export function BusinessMark({ category }: { category?: string }) {
  return <span className="bizmark" data-bizmark title="A business account. GateCape has not checked who runs it.">Business{category && categoryName(category) ? ` · ${categoryName(category)}` : ''}</span>;
}

/** What a business tells about itself on its page: whether it is open, where it is, when it is open, how to reach it. */
export function BusinessInfo({ b }: { b: Shown }) {
  const now = openNow(b.hours, b.tz);
  const lines = b.hours && now ? hoursLines(b.hours) : [];
  if (!now && !b.address && !b.phone && !b.email && !b.website) return null;
  return (
    <dl className="bizinfo" data-bizinfo>
      {now && <div><dt>Now</dt><dd><span className={now.open ? 'bizopen on' : 'bizopen'} data-open={now.open}>{now.text}</span></dd></div>}
      {b.address && <div><dt>Address</dt><dd data-biz="address">{b.address}</dd></div>}
      {lines.length > 0 && (
        <div><dt>Hours</dt><dd className="bizhours">
          {lines.map((l) => <span key={l.days}><span>{l.days}</span><span>{l.spans}</span></span>)}
          {b.tz && <span className="muted small">Times of {b.tz.replace(/_/g, ' ')}</span>}
        </dd></div>
      )}
      {b.phone && <div><dt>Phone</dt><dd><a href={`tel:${b.phone.replace(/[^+0-9]/g, '')}`}>{b.phone}</a></dd></div>}
      {b.email && <div><dt>Email</dt><dd><a href={`mailto:${b.email}`}>{b.email}</a></dd></div>}
      {b.website && <div><dt>Web site</dt><dd><a href={b.website} target="_blank" rel="noopener noreferrer nofollow">{b.website.replace(/^https:\/\//, '')} <Icon d={I.shareOut} size={14} /></a></dd></div>}
    </dl>
  );
}
