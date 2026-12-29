// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';

/** One subfolder of Games or Tools: a card like the folders of the Apps tab, with the signs of its first four apps on the front. */
export function SubFolder({ id, name, hint, signs, onOpen }: { id: string; name: string; hint: string; signs: ReactNode[]; onOpen: () => void }) {
  return (
    <button className="appfolder" translate="yes" name={`sub-${id}`} onClick={onOpen}>
      <span className="folderfront" aria-hidden="true">{signs.slice(0, 4)}</span>
      <span className="rowtitle">{name}</span>
      <span className="small muted">{hint}</span>
    </button>
  );
}
