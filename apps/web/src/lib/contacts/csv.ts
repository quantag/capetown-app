// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { blank, day, nameOf, social, socialUrl, type Card } from './card';

/**
 * Address books as tables (.csv): read as Google Contacts and Outlook write them, in the old and the new layout of
 * each, and written in the layout of either. The columns are known by their headings, so a table of another program
 * with headings such as "First Name", "Phone" or "E-mail" is read too. All of it on the device.
 */
export function parseTable(text: string): string[][] {
  const t = text.replace(/^\ufeff/, ''), head = t.slice(0, t.search(/\r|\n/) < 0 ? t.length : t.search(/\r|\n/));
  const count = (ch: string) => head.split(ch).length, sep = count('\t') > count(',') && count('\t') > count(';') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && cell === '') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}
/** A day as a table writes it: 1990-05-17, --05-17, 17.05.1990, 5/17/1990 (month first, as Outlook in English does; day first when that cannot be). */
export function dayOf(v: string): string {
  const s = v.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return day(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`);
  if ((m = /^-{1,2}(\d{1,2})-(\d{1,2})$/.exec(s))) return day(`--${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`);
  if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s))) return day(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) { const [a, b] = +m[1] > 12 ? [m[2], m[1]] : [m[1], m[2]]; return day(`${m[3]}-${a.padStart(2, '0')}-${b.padStart(2, '0')}`); }
  return '';
}
const kind = (label: string, known: string[], fallback: string): string => { const l = label.replace(/^\*\s*/, '').trim(), k = l.toLowerCase(); return k === 'cell' ? 'mobile' : known.includes(k) ? k : k.includes('fax') ? 'fax' : l.slice(0, 40) || fallback; };
const many = (v: string): string[] => v.split(' ::: ').map((x) => x.trim()).filter(Boolean);

/** The cards of a table. The first row is the headings. */
export function parseCsv(text: string, max = Infinity): { cards: Card[]; skipped: number; known: boolean } {
  const rows = parseTable(text), head = (rows.shift() ?? []).map((h) => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const cards: Card[] = []; let skipped = 0, known = false;
  const numbered = (h: string) => /^(e-?mail|phone|address|website|custom field|event|organization|im|relation) (\d+) - (.+)$/.exec(h);
  for (const r of rows) {
    if (cards.length >= max) { skipped++; continue; }
    const c = blank(), sets = new Map<string, Record<string, string>>();
    let full = '';
    head.forEach((h, i) => {
      const v = (r[i] ?? '').trim();
      if (!v || !h) return;
      const n = numbered(h);
      if (n) { const key = `${n[1].replace('-', '')} ${n[2]}`; sets.set(key, { ...(sets.get(key) ?? {}), [n[3]]: v }); return; }
      let m: RegExpExecArray | null;
      if (h === 'first name' || h === 'given name') c.first = v;
      else if (h === 'last name' || h === 'family name' || h === 'surname') c.last = v;
      else if (h === 'middle name' || h === 'additional name') c.middle = v;
      else if (h === 'name prefix' || h === 'title') c.prefix = v;
      else if (h === 'name suffix' || h === 'suffix') c.suffix = v;
      else if (h === 'name' || h === 'full name' || h === 'display name' || h === 'file as') full ||= v;
      else if (h === 'nickname') c.nick = v;
      else if (h === 'company' || h === 'organization' || h === 'organization name') c.org = v;
      else if (h === 'department' || h === 'organization department') c.dept = v;
      else if (h === 'job title' || h === 'organization title') c.title = v;
      else if (h === 'birthday') c.bday = dayOf(v);
      else if (h === 'anniversary') { const d = dayOf(v); if (d) c.dates.push({ type: 'anniversary', value: d }); }
      else if (h === 'notes' || h === 'note') c.note = v;
      else if (h === 'categories') c.groups.push(...v.split(/[;,]/).map((x) => x.trim()).filter(Boolean));
      else if (h === 'labels' || h === 'group membership' || h === 'groups') c.groups.push(...many(v).map((x) => x.replace(/^\*\s*/, '')).filter((x) => !/^(mycontacts|my contacts|starred)$/i.test(x)));
      else if (h === 'web page' || h === 'personal web page' || h === 'website' || h === 'url') c.socials.push(social('web', v));
      else if ((m = /^e-?mail(?: (\d))?(?: address)?$/.exec(h)) || (m = /^e-?mail (\d) address$/.exec(h))) c.emails.push({ type: 'other', value: v });
      else if ((m = /^(mobile|home|business|work|other|primary|car|company main|main)(?: phone)?(?: \d)?$/.exec(h)) && / phone|^mobile$/.test(h)) c.phones.push({ type: ({ mobile: 'mobile', home: 'home', business: 'work', work: 'work', primary: 'main', 'company main': 'main', main: 'main' } as Record<string, string>)[m[1]] ?? 'other', value: v });
      else if (h === 'phone' || h === 'phone number' || h === 'telephone') c.phones.push({ type: 'mobile', value: v });
      else if (/^(business|home|other) fax$/.test(h)) c.phones.push({ type: 'fax', value: v });
      else if ((m = /^(home|business|work|other) (street(?: \d)?|address|city|state|postal code|zip|country(?:\/region)?|country or region)$/.exec(h))) {
        const key = `adr ${m[1]}`, f = m[2].startsWith('street') || m[2] === 'address' ? 'street' : m[2] === 'city' ? 'city' : m[2] === 'state' ? 'region' : m[2].startsWith('country') ? 'country' : 'zip', had = sets.get(key) ?? {};
        sets.set(key, { ...had, [f]: f === 'street' && had.street ? `${had.street}, ${v}` : v, label: m[1] === 'business' ? 'work' : m[1] });
      }
    });
    for (const [key, s] of sets) {
      const what = key.split(' ')[0], lab = s.label ?? s.type ?? '';
      if (what === 'email') for (const v of many(s.value ?? '')) c.emails.push({ type: kind(lab, ['home', 'work', 'other'], 'other'), value: v });
      else if (what === 'phone') for (const v of many(s.value ?? '')) c.phones.push({ type: kind(lab, ['mobile', 'home', 'work', 'main', 'fax', 'other'], 'other'), value: v });
      else if (what === 'address' || what === 'adr') { const street = [s.street, s['extended address'], s['po box']].filter(Boolean).join(', ').replace(/\s*\n\s*/g, ', ') || (!s.city && !s.country ? (s.formatted ?? '').replace(/\s*\n\s*/g, ', ') : ''); c.addresses.push({ type: kind(lab, ['home', 'work', 'other'], 'home'), street, city: s.city ?? '', region: s.region ?? '', zip: s['postal code'] ?? s.zip ?? '', country: s.country ?? '' }); }
      else if (what === 'website') for (const v of many(s.value ?? '')) c.socials.push(social('web', v));
      else if (what === 'im') for (const v of many(s.value ?? '')) c.socials.push({ kind: (s.service ?? 'web').toLowerCase(), value: v });
      else if (what === 'custom') { if (s.value) c.extras.push({ label: lab || 'Field', value: s.value }); }
      else if (what === 'event') { const d = dayOf(s.value ?? ''); if (d) c.dates.push({ type: kind(lab, ['anniversary', 'other'], 'other'), value: d }); }
      else if (what === 'organization') { c.org ||= s.name ?? ''; c.title ||= s.title ?? ''; c.dept ||= s.department ?? ''; }
      else if (what === 'relation' && s.value) c.extras.push({ label: lab || 'Relation', value: s.value });
    }
    if (!c.first && !c.last && full && full !== c.org) { const w = full.split(/\s+/); if (w.length > 1) { c.last = w.pop()!; c.first = w.join(' '); } else c.first = full; }
    if (nameOf(c)) { cards.push(c); known = true; } else skipped++;
  }
  return { cards, skipped, known };
}

// ---------- writing ----------
const cellOut = (v: string): string => (/[",\r\n]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const table = (rows: string[][]): string => '\ufeff' + rows.map((r) => r.map(cellOut).join(',')).join('\r\n') + '\r\n';
const up = (t: string): string => (t ? t[0].toUpperCase() + t.slice(1) : '');
const street = (a: Card['addresses'][number]) => a.street;

/** The table as Google Contacts takes it. */
export function toGoogleCsv(cards: Card[]): string {
  const n = (f: (c: Card) => unknown[]) => Math.max(1, ...cards.map((c) => f(c).length));
  const sites = (c: Card) => c.socials, mails = n((c) => c.emails), phones = n((c) => c.phones), adrs = n((c) => c.addresses), webs = n(sites), customs = n((c) => c.extras), events = n((c) => c.dates);
  const rep = (count: number, cols: (i: number) => string[]) => Array.from({ length: count }, (_, i) => cols(i + 1)).flat();
  const head = ['First Name', 'Middle Name', 'Last Name', 'Name Prefix', 'Name Suffix', 'Nickname', 'Organization Name', 'Organization Title', 'Organization Department', 'Birthday', 'Notes', 'Labels',
    ...rep(mails, (i) => [`E-mail ${i} - Label`, `E-mail ${i} - Value`]), ...rep(phones, (i) => [`Phone ${i} - Label`, `Phone ${i} - Value`]),
    ...rep(adrs, (i) => [`Address ${i} - Label`, `Address ${i} - Street`, `Address ${i} - City`, `Address ${i} - Region`, `Address ${i} - Postal Code`, `Address ${i} - Country`]),
    ...rep(webs, (i) => [`Website ${i} - Label`, `Website ${i} - Value`]), ...rep(events, (i) => [`Event ${i} - Label`, `Event ${i} - Value`]), ...rep(customs, (i) => [`Custom Field ${i} - Label`, `Custom Field ${i} - Value`])];
  const pad = <T>(l: T[], count: number, cols: (x: T) => string[], width: number) => [...l.slice(0, count).flatMap(cols), ...Array<string>((count - Math.min(l.length, count)) * width).fill('')];
  return table([head, ...cards.map((c) => [c.first, c.middle, c.last, c.prefix, c.suffix, c.nick, c.org, c.title, c.dept, c.bday.startsWith('--') ? ` ${c.bday}` : c.bday, c.note, ['* myContacts', ...c.groups].join(' ::: '),
    ...pad(c.emails, mails, (e) => [up(e.type), e.value], 2), ...pad(c.phones, phones, (p) => [up(p.type), p.value], 2),
    ...pad(c.addresses, adrs, (a) => [up(a.type), street(a), a.city, a.region, a.zip, a.country], 6),
    ...pad(sites(c), webs, (s) => [s.kind === 'web' ? 'Homepage' : up(s.kind), socialUrl(s) ?? s.value], 2), ...pad(c.dates, events, (d) => [up(d.type), d.value], 2), ...pad(c.extras, customs, (e) => [e.label, e.value], 2)])]);
}

/** The table as Outlook takes it. It has fixed columns: what does not fit them goes into the notes, so nothing is lost. */
export function toOutlookCsv(cards: Card[]): string {
  const head = ['Title', 'First Name', 'Middle Name', 'Last Name', 'Suffix', 'Nickname', 'Company', 'Department', 'Job Title',
    'Business Street', 'Business City', 'Business State', 'Business Postal Code', 'Business Country/Region', 'Home Street', 'Home City', 'Home State', 'Home Postal Code', 'Home Country/Region', 'Other Street', 'Other City', 'Other State', 'Other Postal Code', 'Other Country/Region',
    'Business Fax', 'Business Phone', 'Business Phone 2', 'Home Phone', 'Home Phone 2', 'Mobile Phone', 'Other Phone', 'Primary Phone', 'Anniversary', 'Birthday', 'Categories', 'E-mail Address', 'E-mail 2 Address', 'E-mail 3 Address', 'Notes', 'Web Page'];
  const date = (d: string) => (d && !d.startsWith('--') ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}/${d.slice(0, 4)}` : '');
  return table([head, ...cards.map((c) => {
    const rest: string[] = [], phones = [...c.phones], take = (type: string) => { const i = phones.findIndex((p) => p.type === type); return i < 0 ? '' : phones.splice(i, 1)[0].value; };
    const adrs = [...c.addresses], adr = (type: string) => { const i = adrs.findIndex((a) => a.type === type); const a = i < 0 ? null : adrs.splice(i, 1)[0]; return a ? [a.street, a.city, a.region, a.zip, a.country] : ['', '', '', '', '']; };
    const work = adr('work'), home = adr('home'), other = adrs.length ? (() => { const a = adrs.shift()!; return [a.street, a.city, a.region, a.zip, a.country]; })() : ['', '', '', '', ''];
    const fax = take('fax'), w1 = take('work'), w2 = take('work'), h1 = take('home'), h2 = take('home'), mob = take('mobile'), main = take('main'), oth = take('other');
    const webs = c.socials.filter((s) => s.kind === 'web'), ann = c.dates.find((d) => d.type === 'anniversary');
    for (const p of phones) rest.push(`${up(p.type)}: ${p.value}`);
    for (const e of c.emails.slice(3)) rest.push(`E-mail: ${e.value}`);
    for (const a of adrs) rest.push(`Address (${a.type}): ${[a.street, a.zip, a.city, a.region, a.country].filter(Boolean).join(', ')}`);
    for (const s of [...webs.slice(1), ...c.socials.filter((x) => x.kind !== 'web')]) rest.push(`${up(s.kind)}: ${socialUrl(s) ?? s.value}`);
    for (const d of c.dates) if (d !== ann) rest.push(`${up(d.type)}: ${d.value}`);
    if (c.bday.startsWith('--')) rest.push(`Birthday: ${c.bday}`);
    for (const e of c.extras) rest.push(`${e.label}: ${e.value}`);
    return [c.prefix, c.first, c.middle, c.last, c.suffix, c.nick, c.org, c.dept, c.title, ...work, ...home, ...other, fax, w1, w2, h1, h2, mob, oth, main, date(ann?.value ?? ''), date(c.bday), c.groups.join(';'),
      c.emails[0]?.value ?? '', c.emails[1]?.value ?? '', c.emails[2]?.value ?? '', [c.note, ...rest].filter(Boolean).join('\n'), webs[0] ? socialUrl(webs[0]) ?? webs[0].value : ''];
  })]);
}
