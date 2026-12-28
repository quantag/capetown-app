// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { cameraOn } from './maskCamera';
import { claimAudio } from './audioSession';
import { BaseKeyProvider, Room, RoomEvent, Track, type Participant } from 'livekit-client';
import { beforeCall, callsRunning, callsSupported, countCall, refreshPeople } from './callLoad';
import E2EEWorker from 'livekit-client/e2ee-worker?worker';
import { engine } from './engine';
import { getPrefs, type MediaKind } from './mediaPrefs';
import { Sas, type SasView } from './sas';

const KEYRING = 16;

/**
 * LiveKit key provider fed by the MLS exporter. Each MLS epoch maps to a key
 * index (epoch mod 16), so when membership changes everyone moves to the new
 * key and a removed member cannot decrypt later frames.
 */
class MlsKeyProvider extends BaseKeyProvider {
  constructor() {
    super({ sharedKey: true, ratchetWindowSize: 0, keyringSize: KEYRING, failureTolerance: -1 });
  }
  async setEpochKey(raw: Uint8Array, epoch: number) {
    const material = await crypto.subtle.importKey('raw', raw as Uint8Array<ArrayBuffer>, 'HKDF', false, ['deriveBits', 'deriveKey']);
    this.onSetEncryptionKey(material, undefined, epoch % KEYRING);
  }
}

/**
 * The call verification code is switched off for users until the security review of lib/sas.ts is done.
 * Tests turn it on with localStorage 'capetown.sas' = '1'.
 */
const SAS_REVIEWED = true;
const SAS_ON = () => SAS_REVIEWED || localStorage.getItem('capetown.sas') === '1';

export interface CallCrypto { on: boolean; media: string; keyBits: number; secretBits: number; pq: boolean; kem: string; cipher: string; hash: string; signature: string; epoch: number }
export interface CallState {
  /** The encryption this call runs on right now, read from the call itself. */
  crypto: () => CallCrypto;
  convId: string;
  callId: string;
  video: boolean;
  room: Room;
  epoch: number;
  error?: string;
  /** The verification code everyone in the call should see. */
  sas: () => SasView;
  /** This device is taking the call over from another device of mine, or giving it away: that device is not shown. */
  handover?: boolean;
}

/**
 * A call moving between two devices of one person: for a few seconds both are in the room. During that time they
 * count as one, so nobody sees a second tile or a changed code twice. After it, two devices of one person are
 * shown as two, with a mark: a second device must never sit in a call unseen.
 */
export const HANDOVER_MS = 15_000;
const firstSeen = new WeakMap<Participant, number>();
const since = (p: Participant) => { if (!firstSeen.has(p)) firstSeen.set(p, p.joinedAt?.getTime() ?? Date.now()); return firstSeen.get(p)!; };
const userOf = (p: Participant) => p.identity.split(':')[0]!;
/**
 * The few unseen seconds are given once per person per call, and only pay off in a real handover. A device that
 * joins unseen and leaves again while the older one is still there is written down ("was in this call on 2
 * devices"), and from then on any further device of that person is shown from its first moment.
 */
const tracks = new WeakMap<Room, { hidden: Map<string, string>; spent: Set<string>; was: Set<string> }>();
const trackOf = (room: Room) => { if (!tracks.has(room)) tracks.set(room, { hidden: new Map(), spent: new Set(), was: new Set() }); return tracks.get(room)!; };
export function shownRemotes(state: Pick<CallState, 'room' | 'handover'>): Participant[] {
  const all = [...state.room.remoteParticipants.values()];
  const me = userOf(state.room.localParticipant);
  const now = Date.now(), tr = trackOf(state.room);
  const present = new Set(all.map((p) => p.identity));
  // What became of the devices that were out of sight a moment ago.
  for (const [id, user] of tr.hidden) {
    const olderStill = all.some((x) => userOf(x) === user && x.identity !== id) || (user === me && !state.handover);
    if (!present.has(id)) { tr.hidden.delete(id); if (olderStill) { tr.spent.add(user); tr.was.add(user); } }
  }
  const shown = all.filter((p) => {
    const user = userOf(p);
    if (user === me) return !state.handover;
    const same = all.filter((x) => userOf(x) === user);
    // The newest of several devices of one person stays out of sight while it is new and an older one is there.
    const hide = !tr.spent.has(user) && same.length > 1 && now - since(p) < HANDOVER_MS && same.some((x) => since(x) < since(p));
    if (hide) tr.hidden.set(p.identity, user);
    else if (tr.hidden.has(p.identity)) { tr.hidden.delete(p.identity); if (same.length > 1) tr.spent.add(user); }
    return !hide;
  });
  return shown;
}
/** People who had a second device in this call for a short time, without a handover. Shown as a line in the call. */
export function hadTwoDevices(state: Pick<CallState, 'room'>): string[] {
  return [...trackOf(state.room).was];
}
/** Other devices of the same person in the call, beyond the handover time: shown as a mark on the tile. */
export function devicesOf(state: Pick<CallState, 'room' | 'handover'>, p: Participant): number {
  return [state.room.localParticipant, ...shownRemotes(state)].filter((x) => userOf(x) === userOf(p)).length;
}

// These need no call library and live in lib/callLoad.ts, which is in the first download.
export { beforeCall, callsRunning, callsSupported, refreshPeople };

/**
 * What a room beside the ordinary calls may ask for (VR chat, lib/vr/session.ts): `mix` plays the others through
 * that audio context, so each voice can be given a place; `steady` keeps videos coming that are not shown in a
 * video element on the page (they are drawn in 3D); `mayListen` stays in the room when there is no microphone.
 */
export interface JoinOpts { listenOnly?: boolean; side?: boolean; mix?: AudioContext; steady?: boolean; mayListen?: boolean }
export async function joinCall(convId: string, callId: string, video: boolean, onChange: () => void, opts: JoinOpts = {}): Promise<CallState> {
  if (opts.side) return join(convId, callId, video, onChange, opts);
  // An ordinary call counts from its first moment, while it is still connecting, so that a game's voice cannot
  // slip in beside it; the count is taken back when the call ends or never came to be.
  for (const f of [...beforeCall]) f();
  countCall(1);
  let counted = true;
  const back = () => { if (counted) { counted = false; countCall(-1); } };
  try {
    const st = await join(convId, callId, video, onChange, opts);
    if (st.room.state === 'disconnected') back(); else st.room.once(RoomEvent.Disconnected, back);
    return st;
  } catch (e) { back(); throw e; }
}
async function join(convId: string, callId: string, video: boolean, onChange: () => void, opts: JoinOpts): Promise<CallState> {
  if (!callsSupported()) throw new Error('This browser cannot join end-to-end encrypted calls. Please update it.');
  const keyProvider = new MlsKeyProvider();
  const group = engine.callGroup(convId, callId);
  const prefs = getPrefs();
  const room = new Room({
    adaptiveStream: !opts.steady,
    ...(opts.mix ? { webAudioMix: { audioContext: opts.mix } } : {}),
    dynacast: true,
    audioCaptureDefaults: prefs.audioinput ? { deviceId: prefs.audioinput } : undefined,
    videoCaptureDefaults: prefs.videoinput ? { deviceId: prefs.videoinput } : undefined,
    audioOutput: prefs.audiooutput ? { deviceId: prefs.audiooutput } : undefined,
    encryption: { keyProvider, worker: new E2EEWorker() },
  });
  // A call takes the audio (microphone and speaker) and gives it back when the call is over.
  const releaseAudio = claimAudio('play-and-record');
  room.once(RoomEvent.Disconnected, releaseAudio);
  setTimeout(() => { if (room.state === 'disconnected') releaseAudio(); }, 30_000); // joining never happened
  const sas = new Sas({
    me: engine.myIdentity, callId,
    send: (w) => engine.sendSas(group, w),
    secret: (ctx) => engine.sasSecret(group, ctx),
    epoch: () => engine.epochOf(group),
    onChange: () => onChange(),
  });
  const onSas = (id: string, from: string, w: Parameters<Sas['handle']>[1]) => { if (id === group && SAS_ON()) sas.handle(from, w); };
  engine.sasListeners.add(onSas);
  const state: CallState = {
    convId, callId, video, room, epoch: -1, sas: () => sas.view(), handover: !!opts.listenOnly,
    // What this call is really encrypted with: the media key size comes from the running key provider, the rest
    // from the chat's MLS group. LiveKit's frame encryption is always AES-GCM (its ENCRYPTION_ALGORITHM).
    crypto: () => ({ on: room.isE2EEEnabled, media: 'AES-GCM', keyBits: keyProvider.getOptions().keySize ?? 128, secretBits: 256, ...engine.groupCrypto(group) }),
  };
  // The code covers the devices that count (see shownRemotes), so it changes once when a call moves, not twice.
  const people = () => SAS_ON() && room.state !== 'disconnected' && sas.setParticipants(shownRemotes(state).map((p) => p.identity));
  (state as any).people = people;
  const applyKey = async () => {
    const { key, epoch } = engine.callKey(group, callId);
    if (epoch === state.epoch) return;
    state.epoch = epoch;
    await keyProvider.setEpochKey(key, epoch);
    sas.epochChanged();
    onChange();
  };
  const onEpoch = (id: string) => id === group && applyKey().catch(console.error);
  engine.epochListeners.add(onEpoch);
  // A device that is signed out or revoked must not stay in the call.
  const onWipe = () => { room.disconnect().catch(() => {}); };
  engine.wipeListeners.add(onWipe);
  (state as any).cleanup = () => { engine.epochListeners.delete(onEpoch); engine.sasListeners.delete(onSas); engine.wipeListeners.delete(onWipe); sas.close(); };

  await applyKey();
  await room.setE2EEEnabled(true);
  for (const ev of [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.LocalTrackPublished, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.ActiveSpeakersChanged, RoomEvent.ParticipantEncryptionStatusChanged, RoomEvent.Disconnected]) {
    room.on(ev as any, onChange);
  }
  room.on(RoomEvent.ParticipantConnected, (p) => void engine.maybeOpened(userOf(p)).then(onChange));
  room.on(RoomEvent.ParticipantConnected, () => { people(); setTimeout(() => { people(); onChange(); }, HANDOVER_MS + 500); }).on(RoomEvent.ParticipantDisconnected, people);
  const { url, token } = await engine.callToken(group, callId);
  await room.connect(url, token);
  for (const p of room.remoteParticipants.values()) void engine.maybeOpened(userOf(p)).then(onChange);
  // Taking a call over from another device of mine: listening only, until that device has let go.
  if (!opts.listenOnly) {
    // A game's voice with no microphone is no use: it leaves the room again and says why.
    try { await room.localParticipant.setMicrophoneEnabled(true); } catch (e) { if (!opts.side) throw e; if (opts.mayListen) { state.error = 'no microphone'; people(); onChange(); return state; } (state as any).cleanup?.(); await room.disconnect().catch(() => {}); throw e; }
    if (video) await cameraOn(room);
  }
  people();
  onChange();
  return state;
}

export async function leaveCall(state: CallState) {
  (state as any).cleanup?.();
  await state.room.disconnect();
}

export function participantName(p: Participant): string {
  const [userId] = p.identity.split(':');
  return engine.nameOf(userId);
}

/** Switches a device during a call (the choice is already saved by the picker). */
export async function switchDevice(state: CallState, kind: MediaKind, deviceId: string) {
  await state.room.switchActiveDevice(kind, deviceId);
}

export { Track };

/** After a handover step: the code and the tiles are worked out again. */
