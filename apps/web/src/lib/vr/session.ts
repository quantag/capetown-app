// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { RoomEvent, Track, type RemoteAudioTrack, type RemoteParticipant, type RemoteTrack, type RemoteTrackPublication } from 'livekit-client';
import { beforeCall, callsRunning, joinCall, leaveCall, type CallState } from '../call';
import { engine } from '../engine';
import { joinRace, type RaceLink } from '../raceLink';
import type { Shown } from './depth';
import type { Meeting, MeetingEvents } from './meet';
import { POSE_MAX, colourOf, packPose, packWord, unpackPose, unpackWord, WORD_MAX, type Figure, type Vec } from './pose';

/**
 * A room of VR chat between the members of one chat. Nothing new on the server: it is made of the two things the
 * games for several people already use, both under keys that only the chat's members can make.
 *
 *   The line (lib/raceLink.ts, label "capetown-vr"): where everybody stands and looks, and what kind of figure they
 *   show. Each packet is sealed on the device; the call server carries it and cannot read it.
 *
 *   A call beside the ordinary ones (lib/call.ts, `side`): the voices and, for somebody who shows a figure in three
 *   dimensions, its picture as a video. Encrypted end to end like every call.
 *
 * A chat has one room, so whoever of the chat enters meets the others there. Entering is the person's own press;
 * nothing rings and nothing joins by itself. An ordinary call that begins takes the person out of the room.
 *
 * Who is listed: everybody on the line, and also everybody in the call who is not on the line, so that nobody can
 * listen in the room without being named. Somebody I blocked is neither heard nor seen, and gets no place from me
 * that is meant for them alone (places go to the room).
 */
const FIGURE = 'vr-figure';
/** Places from one sender beyond this many a second are dropped; so are words beyond a few in ten seconds. */
const PLACES_S = 40, WORDS = 6, WORDS_MS = 10_000, HOW_MS = 2500;

const userOf = (id: string) => id.split(':')[0]!;

export async function joinMeeting(convId: string, on: MeetingEvents): Promise<Meeting> {
  if (callsRunning()) throw new Error('You are in a call. End it first.');
  const c = engine.conversations.get(convId);
  if (!c || c.left) throw new Error('This chat is not there any more.');
  const id = `vr-${convId}`;
  let closed = false, link: RaceLink | null = null, call: CallState | null = null, shown: { how: Figure; track: MediaStreamTrack } | null = null;
  const mix = new AudioContext();
  void mix.resume().catch(() => {});

  const hidden = (who: string) => engine.blocked.has(userOf(who));
  const rate = new Map<string, { t: number; n: number; words: number[]; late?: ReturnType<typeof setTimeout> }>();
  const figures = new Map<string, { track?: RemoteTrack; el?: HTMLVideoElement; how?: Figure }>();
  const voices = new Map<string, { track: RemoteAudioTrack; el: HTMLMediaElement; pan: PannerNode }>();
  const tell = (who: string) => { const f = figures.get(who); on.figure(who, f?.el && f.how ? f.el : null, f?.how); };

  const close = (why?: string) => {
    if (closed) return; closed = true;
    beforeCall.delete(giveWay);
    for (const v of voices.values()) { try { v.track.detach(v.el); v.pan.disconnect(); } catch { /* gone already */ } }
    voices.clear(); figures.clear();
    shown?.track.stop(); shown = null;
    link?.close();
    if (call) void leaveCall(call).catch(() => {});
    void mix.close().catch(() => {});
    on.closed(why);
  };
  // An ordinary call that is joined takes the microphone: the room is left, as a game's voice is.
  const giveWay = () => close('You left the VR room for a call.');
  beforeCall.add(giveWay);

  try {
    link = await joinRace(convId, id, {
      packet: (from, kind, data) => {
        if (closed || hidden(from)) return;
        const now = Date.now(), r = rate.get(from) ?? { t: now, n: 0, words: [] };
        rate.set(from, r);
        if (kind === 0) {
          if (now - r.t >= 1000) { r.t = now; r.n = 0; }
          if (++r.n > PLACES_S || data.length > POSE_MAX) return;
          const p = unpackPose(data);
          if (p) on.place(from, p);
          return;
        }
        // Too many words in a short time are not acted on one by one, but the last of them holds in the end:
        // otherwise somebody who tried several figures quickly would stay wrong for the others.
        clearTimeout(r.late); r.late = undefined;
        r.words = r.words.filter((x) => now - x < WORDS_MS);
        const heed = () => {
          r.late = undefined;
          if (closed || hidden(from) || rate.get(from) !== r) return;
          r.words.push(Date.now());
          const w = unpackWord(data);
          if (!w) return;
          const f = figures.get(from) ?? {};
          f.how = w.on ? { wide: w.wide, high: w.high, near: w.near, far: w.far, ...(w.floor ? { floor: w.floor } : {}) } : undefined;
          figures.set(from, f); tell(from);
        };
        if (r.words.length < WORDS) heed();
        else if (data.length <= WORD_MAX) r.late = setTimeout(heed, WORDS_MS - (now - r.words[0]!));
      },
      change: () => {
        if (closed) return;
        // Whoever just came learns what my figure is.
        if (shown) link?.send(1, packWord({ k: 'figure', on: true, ...shown.how }));
        on.change();
      },
      closed: () => close('The connection to the room was lost.'),
    }, 'capetown-vr');
    if (closed) { link.close(); throw new Error('closed'); }

    call = await joinCall(convId, id, false, () => { if (!closed) changed(); }, { side: true, mix, steady: true, mayListen: true });
    if (closed) { void leaveCall(call).catch(() => {}); throw new Error('closed'); }
  } catch (e) {
    const was = closed;
    close();
    if (was) throw new Error('The room was left.');
    throw e;
  }
  const room = call.room;

  const heard = (track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) => {
    if (closed || hidden(p.identity)) return;
    if (track.kind === Track.Kind.Audio) {
      const a = track as RemoteAudioTrack, pan = mix.createPanner();
      pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 1.4; pan.rolloffFactor = 1.1; pan.maxDistance = 40;
      const el = a.attach();
      a.setWebAudioPlugins([pan]);
      voices.set(p.identity, { track: a, el, pan });
    } else if (track.kind === Track.Kind.Video && pub.trackName === FIGURE) {
      const el = track.attach() as HTMLVideoElement; el.muted = true; el.playsInline = true;
      void el.play().catch(() => {});
      const f = figures.get(p.identity) ?? {}; f.el = el; f.track = track; figures.set(p.identity, f); tell(p.identity);
    }
  };
  const gone = (track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) => {
    if (track.kind === Track.Kind.Audio) { const v = voices.get(p.identity); if (v && v.track === track) { try { v.track.detach(v.el); v.pan.disconnect(); } catch { /* gone */ } voices.delete(p.identity); } }
    else if (pub.trackName === FIGURE) {
      // When a figure is changed for another, the new picture can arrive before the old one is reported gone:
      // only the picture that is gone is taken away.
      track.detach();
      const f = figures.get(p.identity);
      if (f?.track === track) { f.el = f.track = undefined; tell(p.identity); }
    }
  };
  room.on(RoomEvent.TrackSubscribed, heard).on(RoomEvent.TrackUnsubscribed, gone);
  for (const p of room.remoteParticipants.values()) for (const pub of p.trackPublications.values()) if (pub.track && pub.isSubscribed) heard(pub.track as RemoteTrack, pub as RemoteTrackPublication, p);
  room.once(RoomEvent.Disconnected, () => close('The connection to the room was lost.'));
  room.on(RoomEvent.ParticipantDisconnected, (p) => { figures.delete(p.identity); clearTimeout(rate.get(p.identity)?.late); rate.delete(p.identity); });

  function changed() { on.change(); }

  const meeting: Meeting = {
    me: link.me,
    people() {
      const out = new Map<string, { id: string; name: string; colour: number; listening: boolean }>();
      for (const p of link!.people()) if (p.id !== link!.me && !hidden(p.id)) out.set(p.id, { id: p.id, name: engine.nameOf(p.user), colour: colourOf(p.user), listening: false });
      // In the call but not on the line: there without a place. Named all the same.
      for (const p of room.remoteParticipants.values()) if (!out.has(p.identity) && !hidden(p.identity) && ![...out.keys()].some((k) => userOf(k) === userOf(p.identity))) out.set(p.identity, { id: p.identity, name: engine.nameOf(userOf(p.identity)), colour: colourOf(userOf(p.identity)), listening: true });
      return [...out.values()];
    },
    speaking() { return new Set(room.activeSpeakers.map((p) => p.identity).filter((x) => x !== room.localParticipant.identity)); },
    place(p) { if (!closed) link!.send(0, packPose(p)); },
    ears(e, where) {
      const l = mix.listener, t = mix.currentTime;
      const set = (param: AudioParam | undefined, v: number) => { if (param) param.setTargetAtTime(v, t, 0.05); };
      if (l.positionX) { set(l.positionX, e.at[0]); set(l.positionY, e.at[1]); set(l.positionZ, e.at[2]); set(l.forwardX, e.ahead[0]); set(l.forwardY, e.ahead[1]); set(l.forwardZ, e.ahead[2]); set(l.upX, e.up[0]); set(l.upY, e.up[1]); set(l.upZ, e.up[2]); }
      else { (l as any).setPosition?.(...e.at); (l as any).setOrientation?.(...e.ahead, ...e.up); }
      for (const [who, v] of voices) {
        // Somebody whose place is not known yet is heard as if they stood right here.
        const at: Vec = where(who) ?? e.at;
        set(v.pan.positionX, at[0]); set(v.pan.positionY, at[1]); set(v.pan.positionZ, at[2]);
      }
    },
    microphone: () => (call!.error === 'no microphone' ? 'none' : room.localParticipant.isMicrophoneEnabled ? 'on' : 'off'),
    async mute(quiet) {
      try { await room.localParticipant.setMicrophoneEnabled(!quiet); if (!quiet) call!.error = undefined; }
      catch { throw new Error('The microphone is not available. Allow it for this site and try again.'); }
      finally { changed(); }
    },
    async show(s: Shown | null) {
      if (closed) return;
      if (shown) {
        const old = shown; shown = null;
        link!.send(1, packWord({ k: 'figure', on: false }));
        const pub = [...room.localParticipant.trackPublications.values()].find((x) => x.trackName === FIGURE);
        if (pub?.track) await room.localParticipant.unpublishTrack(pub.track as any, true).catch(() => {});
        old.track.stop();
      }
      if (!s) return void changed();
      const track = s.picture.captureStream(15).getVideoTracks()[0];
      if (!track) throw new Error('This browser cannot send the figure.');
      await room.localParticipant.publishTrack(track, { name: FIGURE, source: Track.Source.Camera, simulcast: false, videoEncoding: { maxBitrate: 1_400_000, maxFramerate: 15 } });
      if (closed) { track.stop(); return; }
      const mine = (shown = { how: s.how, track });
      link!.send(1, packWord({ k: 'figure', on: true, ...s.how }));
      // A sensor that follows the person (they stepped back) reads its greys anew: the others are told, not often.
      let told = Date.now();
      s.watch?.((how) => { if (closed || shown !== mine || Date.now() - told < HOW_MS) return false; told = Date.now(); mine.how = how; link!.send(1, packWord({ k: 'figure', on: true, ...how })); return true; });
      changed();
    },
    close: () => close(),
  };
  if (import.meta.env.DEV) Object.assign(meeting, { link, room });
  return meeting;
}
