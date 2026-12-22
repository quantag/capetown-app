// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { RoomServiceClient } from 'livekit-server-sdk';
import { config } from './config.js';

/**
 * Removes devices from running calls. A LiveKit join token stays valid until it expires, so a device
 * that was revoked, or taken out of a chat, is disconnected from the room here. Media stays unreadable
 * to it anyway once the others move to the next MLS epoch; this closes the connection itself.
 */
let client: RoomServiceClient | null = null;
function rooms(): RoomServiceClient {
  // The room API speaks HTTP on the same address as the signalling WebSocket.
  client ??= new RoomServiceClient(config.livekit.apiUrl || config.livekit.url.replace(/^ws/, 'http'), config.livekit.apiKey, config.livekit.apiSecret);
  return client;
}

/** `identities` are LiveKit participant names, "userId:deviceId". With a conversation id, only that chat's calls. */
export async function kickFromCalls(identities: string[], conversationId?: string): Promise<number> {
  if (!identities.length) return 0;
  const wanted = new Set(identities);
  let removed = 0;
  for (const room of await rooms().listRooms()) {
    if (conversationId && !room.name.startsWith(`${conversationId}.`)) continue;
    for (const p of await rooms().listParticipants(room.name)) {
      if (!wanted.has(p.identity)) continue;
      await rooms().removeParticipant(room.name, p.identity).then(() => removed++, () => {});
    }
  }
  return removed;
}
