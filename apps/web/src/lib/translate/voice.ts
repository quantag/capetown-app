// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The translator's voice: reading a text aloud, and writing down what is said.
 *
 * Reading uses only voices that are on the device. Some browsers also offer voices that send the text to their
 * maker; those are left out. Writing down is done by the browser. A few can do it on the device, and then they are
 * told to; others send the sound to their maker, so the window asks first (ui/Translate.tsx).
 */
import { nativeApp } from '../nativeApp';
import { claimAudio } from '../audioSession';
import type { Lang } from './packs';

const TAG: Record<Lang, string> = { en: 'en-US', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', es: 'es-ES', uk: 'uk-UA' };

// ---------- reading aloud ----------
const synth = () => (typeof speechSynthesis === 'undefined' ? null : speechSynthesis);
export function voiceFor(lang: Lang): SpeechSynthesisVoice | null {
  const mine = (synth()?.getVoices() ?? []).filter((v) => v.localService && v.lang.slice(0, 2).toLowerCase() === lang);
  return mine.find((v) => v.lang.replace('_', '-') === TAG[lang]) ?? mine[0] ?? null;
}
/** Browsers find their voices a moment after the start. */
export function onVoices(f: () => void): () => void {
  const s = synth(); s?.getVoices(); s?.addEventListener?.('voiceschanged', f);
  return () => s?.removeEventListener?.('voiceschanged', f);
}
/** Returns the function that stops it. */
export function say(text: string, lang: Lang, done: () => void): () => void {
  const s = synth(), voice = voiceFor(lang);
  if (!s || !voice) { done(); return () => {}; }
  s.cancel();
  const free = claimAudio('playback');
  let open = true, current: SpeechSynthesisUtterance | null = null;
  const end = () => { if (!open) return; open = false; current = null; free(); done(); };
  // In pieces: some browsers fall silent in the middle of a long text.
  const parts = text.match(/[^.!?\n]+[.!?]*\s*/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
  const next = () => {
    const part = parts.shift();
    if (!open || !part) return end();
    const u = (current = new SpeechSynthesisUtterance(part));
    u.voice = voice; u.lang = voice.lang; u.onend = () => { if (current === u) next(); }; u.onerror = () => { if (current === u) end(); };
    s.speak(u);
  };
  next();
  return () => { if (open) { end(); s.cancel(); } };
}

// ---------- writing down what is said ----------
const Recognition = (): any => (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition;
/** Not in the iPhone app: its window has no such service. The microphone key of the keyboard works there. */
export const canListen = () => !nativeApp() && !!Recognition();
/** Whether the browser can do it for this language with nothing leaving the device, now or after loading its own speech pack. */
export async function listensHere(lang: Lang): Promise<boolean> {
  const R = Recognition(), what = { langs: [TAG[lang]], processLocally: true };
  try {
    if (typeof R?.available !== 'function' || !('processLocally' in R.prototype)) return false;
    const is = await R.available(what);
    return is === 'available' || ((is === 'downloadable' || is === 'downloading') && (await R.install(what)) === true);
  } catch { return false; }
}
const WHY: Record<string, string> = {
  'not-allowed': 'GateCape may not use the microphone. Allow it in the settings of the browser.',
  'service-not-allowed': 'This browser does not turn speech into text here. The microphone key of the keyboard may work.',
  'audio-capture': 'No microphone was found.',
  network: 'This browser can’t reach its speech service. The microphone key of the keyboard may work.',
  'language-not-supported': 'This browser does not understand speech in this language.',
};
/** One phrase, until the person pauses. `heard` gets it again and again while it grows. Returns the function that ends it. */
export function listen(lang: Lang, here: boolean, heard: (text: string) => void, done: (problem: string | null) => void): () => void {
  const r = new (Recognition())(), free = claimAudio('play-and-record');
  let open = true, problem: string | null = null;
  const end = () => { if (!open) return; open = false; free(); done(problem); };
  r.lang = TAG[lang]; r.interimResults = true; if (here) r.processLocally = true;
  r.onresult = (e: any) => { if (open) heard([...e.results].map((x: any) => x[0].transcript.trim()).filter(Boolean).join(' ')); };
  r.onerror = (e: any) => { if (e.error !== 'no-speech' && e.error !== 'aborted') problem = WHY[e.error] ?? 'The speech could not be understood.'; };
  r.onend = end;
  try { r.start(); } catch { problem = 'The microphone could not be started.'; end(); }
  return () => { try { r.stop(); } catch { end(); } };
}
