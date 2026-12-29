// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Place } from './line';

/**
 * The mail servers of well-known mailboxes, so that an address and a password are enough. For every other address the
 * usual names are offered (imap.<domain>, smtp.<domain>) and the person corrects them.
 */
/** How to get the password that a mailbox wants from a mail program: where, what to do there, and what if that page refuses. */
export interface AppPassword { url: string; /** The words of the link. */ at: string; steps: string[]; refused?: string }
export interface Known { in: Place; out: Place; /** What the person must know before the password. */ note?: string; /** Shown with the note: the way to an app password, step by step. */ app?: AppPassword; /** It cannot work here, and why. */ no?: string; /** It signs in at its provider (oauth.ts); where this server has no such sign-in, `no` holds. */ oauth?: 'microsoft' }
const tls = (host: string, port: number): Place => ({ host, port, security: 'tls' }), start = (host: string, port: number): Place => ({ host, port, security: 'starttls' });
const APP = (where: string) => `This mailbox takes no normal password from a mail program. Make an "app password" for Mail ${where} and type that one here.`;
const LAST = 'Copy the password it shows and paste it into "Password" below.';
const GOOGLE: AppPassword = {
  url: 'https://myaccount.google.com/apppasswords', at: 'Open Google\u2019s page "App passwords"',
  steps: ['Sign in to Google there, if it asks.', 'Type a name, for example Mail, and press Create.', 'Copy the 16 letters it shows and paste them into "Password" below.'],
  refused: 'If Google says that this is not available for your account, switch on 2-Step Verification first (Google Account, Security), then open the page again.',
};
const YAHOO = (url: string, name: string): AppPassword => ({ url, at: `Open the security page of ${name}`, steps: ['Sign in there, if it asks.', 'Press "Generate app password", type a name, for example Mail.', LAST] });
const APPLE: AppPassword = {
  url: 'https://account.apple.com/', at: 'Open account.apple.com',
  steps: ['Sign in with your Apple Account.', 'Open "Sign-In and Security", then "App-Specific Passwords", and press the plus.', LAST],
  refused: 'Apple offers this only when two-factor authentication is on for the Apple Account.',
};
const FASTMAIL: AppPassword = { url: 'https://app.fastmail.com/settings/security', at: 'Open Fastmail\u2019s settings', steps: ['Open "Privacy & Security", then "App passwords", and press "New app password".', 'Give it access to mail (IMAP and SMTP).', LAST] };
const MS = 'Outlook, Hotmail and Microsoft 365 let mail programs in only through Microsoft\u2019s own sign-in, which this GateCape server has not switched on. Other mailboxes work.';
const LIST: [string[], Known][] = [
  [['gmail.com', 'googlemail.com'], { in: tls('imap.gmail.com', 993), out: tls('smtp.gmail.com', 465), note: APP('in your Google Account'), app: GOOGLE }],
  [['yahoo.com', 'ymail.com', 'rocketmail.com', 'yahoo.de', 'yahoo.co.uk', 'yahoo.fr'], { in: tls('imap.mail.yahoo.com', 993), out: tls('smtp.mail.yahoo.com', 465), note: APP('in your Yahoo account'), app: YAHOO('https://login.yahoo.com/account/security', 'Yahoo') }],
  [['aol.com'], { in: tls('imap.aol.com', 993), out: tls('smtp.aol.com', 465), note: APP('in your AOL account'), app: YAHOO('https://login.aol.com/account/security', 'AOL') }],
  [['icloud.com', 'me.com', 'mac.com'], { in: tls('imap.mail.me.com', 993), out: start('smtp.mail.me.com', 587), note: APP('at Apple'), app: APPLE }],
  [['fastmail.com', 'fastmail.fm'], { in: tls('imap.fastmail.com', 993), out: tls('smtp.fastmail.com', 465), note: APP('in Fastmail'), app: FASTMAIL }],
  [['gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch'], { in: tls('imap.gmx.net', 993), out: tls('mail.gmx.net', 465), note: 'In GMX, switch on "POP3 und IMAP Zugriff" in the settings of the mailbox first.' }],
  [['gmx.com', 'gmx.us'], { in: tls('imap.gmx.com', 993), out: tls('mail.gmx.com', 465) }],
  [['web.de'], { in: tls('imap.web.de', 993), out: start('smtp.web.de', 587), note: 'In WEB.DE, switch on "POP3/IMAP Abruf" in the settings of the mailbox first.' }],
  [['t-online.de'], { in: tls('secureimap.t-online.de', 993), out: tls('securesmtp.t-online.de', 465), note: 'T-Online wants the "E-Mail-Passwort" that is set in its Kundencenter, not the password of the account.' }],
  [['posteo.de', 'posteo.net'], { in: tls('posteo.de', 993), out: tls('posteo.de', 465) }],
  [['mailbox.org'], { in: tls('imap.mailbox.org', 993), out: tls('smtp.mailbox.org', 465) }],
  [['zoho.com', 'zohomail.com'], { in: tls('imap.zoho.com', 993), out: tls('smtp.zoho.com', 465) }],
  [['ukr.net'], { in: tls('imap.ukr.net', 993), out: tls('smtp.ukr.net', 465), note: APP('in the settings of ukr.net (IMAP access)') }],
  [['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'outlook.de', 'hotmail.de', 'live.de', 'hotmail.co.uk', 'hotmail.fr'], { in: tls('outlook.office365.com', 993), out: start('smtp-mail.outlook.com', 587), no: MS, oauth: 'microsoft' }],
  [['proton.me', 'protonmail.com', 'pm.me'], { in: tls('127.0.0.1', 993), out: tls('127.0.0.1', 465), no: 'Proton Mail opens to mail programs only through a program of its own on a computer (Proton Mail Bridge), so it cannot be reached from here.' }],
];
/** The servers of a mailbox at Microsoft 365 with a domain of its own. */
export const MICROSOFT_365: { in: Place; out: Place } = { in: tls('outlook.office365.com', 993), out: start('smtp.office365.com', 587) };
export const MICROSOFT_NOTE = 'A window of Microsoft opens; neither Mail nor GateCape sees your password. It comes again about once a day. A mailbox of a company or a school may need the approval of its administrator. How you sign in to GateCape does not matter here.';
/** Microsoft's servers take no password at all, only its own sign-in. */
export const atMicrosoft = (host: string): boolean => /(^|\.)(outlook\.com|office365\.com|office\.com)$/i.test(host.trim());
/** Google's servers, for a mailbox with a domain of its own (Google Workspace): the same, with an app password, as Gmail. */
export const GMAIL = LIST[0][1];
const domain = (address: string) => address.slice(address.lastIndexOf('@') + 1).toLowerCase().trim();
export const known = (address: string): Known | undefined => LIST.find(([d]) => d.includes(domain(address)))?.[1];
/** The usual names, for a mailbox that is not in the list. */
export const guess = (address: string, kind: 'imap' | 'pop3'): { in: Place; out: Place } => {
  const d = domain(address);
  return { in: kind === 'imap' ? tls(`imap.${d}`, 993) : tls(`pop.${d}`, 995), out: tls(`smtp.${d}`, 465) };
};
/** The port that goes with a kind of mailbox and a way of encrypting. */
export const usualPort = (what: 'imap' | 'pop3' | 'out', security: Place['security']): number =>
  (what === 'imap' ? (security === 'tls' ? 993 : 143) : what === 'pop3' ? (security === 'tls' ? 995 : 110) : security === 'tls' ? 465 : 587);
