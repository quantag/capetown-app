// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import VideoEdit from './VideoEdit';
import { SendToChat } from './SendToChat';

/** VideoEdit as the messenger has it: with a window that sends the finished video to a chat. */
export default function VideoEditInChats({ onClose }: { onClose: () => void }) {
  return <VideoEdit onClose={onClose} Send={SendToChat} />;
}
