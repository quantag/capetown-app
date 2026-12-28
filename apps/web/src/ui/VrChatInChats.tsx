// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { engine } from '../lib/engine';
import type { Join } from '../lib/vr/meet';
import VrChat from './VrChat';

/** The room with other people needs the calls part and the account: fetched when a room is entered. */
const join: Join = async (convId, on) => (await import('../lib/vr/session')).joinMeeting(convId, on);
/** An ordinary message of mine in the chat, so that its people know where I am. Sent only by my press. */
const invite = async (convId: string) => { await engine.sendText(convId, `I am in this chat's VR room. Come in: ${location.origin}/apps/tools/vr/`); };

/** VR chat as the messenger has it: with the rooms of the person's chats. */
export default function VrChatInChats({ onClose }: { onClose: () => void }) {
  return <VrChat onClose={onClose} join={join} invite={invite} />;
}
