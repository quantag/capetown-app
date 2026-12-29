// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import PhotoEdit, { type Given } from './PhotoEdit';
import { SendToChat } from './SendToChat';

/** PhotoEdit as the messenger has it: with a window that sends the finished photo, or the 3D video, to a chat. */
export default function PhotoEditInChats({ onClose, given }: { onClose: () => void; /** A photo of a chat to open, and the way back into that chat. */ given?: Given }) {
  return <PhotoEdit onClose={onClose} Send={SendToChat} given={given} />;
}
