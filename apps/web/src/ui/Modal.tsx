// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createContext, useContext, type ReactNode } from 'react';

/** Inside a tab page, "modals" render inline as the page body (the tab supplies the title). */
export const InlinePage = createContext(false);

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  if (useContext(InlinePage)) return <div className="pagebody">{children}</div>;
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <b>{title}</b>
          <button className="icon" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="body">{children}</div>
      </div>
    </div>
  );
}
