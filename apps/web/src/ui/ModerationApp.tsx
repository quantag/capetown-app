// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Full } from './Full';
import { I, Icon } from './icons';
import { Moderation } from './Moderation';
import './admin.css';

/** Moderation as a window of the folder Admin in Apps: the same page as in Settings, which asks the server who may see what. */
export default function ModerationApp({ onClose }: { onClose: () => void }) {
  return (
    <div className="backdrop top" onClick={onClose}>
      <div className="modal admin" role="dialog" aria-label="Moderation" onClick={(e) => e.stopPropagation()}>
        <header><b>Moderation</b><Full app="moderation" /><button className="round flat" aria-label="Close" onClick={onClose}><Icon d={I.close} /></button></header>
        <div className="body">
          <Moderation />
        </div>
      </div>
    </div>
  );
}
