// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Shown } from './depth';
import type { Figure, Pose, Vec } from './pose';

/**
 * What the window of VR chat needs of a room with other people in it. The room itself (lib/vr/session.ts) needs the
 * account and the calls, so it is not named here: the messenger hands the window a way to join (ui/VrChatInChats.tsx),
 * and the public page, which has no account, hands it none.
 */
export interface Other { id: string; name: string; colour: number; /** In the room's call without a place in the room. */ listening: boolean }
export interface MeetingEvents {
  place(id: string, pose: Pose): void;
  figure(id: string, picture: HTMLVideoElement | null, how?: Figure): void;
  /** Somebody came or went, began or stopped to speak, my microphone changed. */
  change(): void;
  closed(why?: string): void;
}
export interface Meeting {
  me: string;
  people(): Other[];
  speaking(): Set<string>;
  /** Where I am now, to the others. */
  place(p: Pose): void;
  /** Where my ears are and where the others stand: every voice comes from its person. */
  ears(e: { at: Vec; ahead: Vec; up: Vec }, where: (id: string) => Vec | null): void;
  microphone(): 'on' | 'off' | 'none';
  mute(quiet: boolean): Promise<void>;
  /** Shows my figure in three dimensions to the others, or takes it back. */
  show(s: Shown | null): Promise<void>;
  close(): void;
}
export type Join = (convId: string, on: MeetingEvents) => Promise<Meeting>;
