// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { cutOut } from '../lib/stickers/cut';
import { SendToChat, type SendProps } from './SendToChat';
import StickerMaker from './StickerMaker';

const Send = (p: SendProps) => <SendToChat {...p} sticker />;
/** The Sticker maker as the messenger has it: with the part that cuts a photo out, and a window that sends a sticker to a chat. */
export default function StickersInChats({ onClose }: { onClose: () => void }) { return <StickerMaker onClose={onClose} cutOut={cutOut} Send={Send} />; }
