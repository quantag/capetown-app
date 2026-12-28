// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import PdfInChats from './PdfInChats';
import type { Given } from './Pdf';

/**
 * A PDF that came in a chat, opened in the PDFs tool: to read it, sign it and send it back. Fetched when somebody
 * presses "Open in PDFs" under such a file, never with the messenger itself.
 *
 * The window is drawn outside the message it belongs to, and what is pressed, dragged or held inside it stays inside:
 * the message under it would otherwise take a held finger for its own menu. Keys go on as always (Escape closes).
 */
export default function PdfFile({ name, file, onClose }: { name: string; file: () => Promise<Blob>; onClose: () => void }) {
  const [given, setGiven] = useState<Given | null>(null), [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    file().then((b) => b.arrayBuffer()).then((a) => { if (live) setGiven({ name, bytes: new Uint8Array(a) }); }, (e) => { if (live) setErr(e?.message ?? 'The file could not be fetched.'); });
    return () => { live = false; };
  }, []);
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div data-pdffile onClick={stop} onDoubleClick={stop} onContextMenu={stop} onMouseDown={stop} onMouseUp={stop} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onPointerCancel={stop} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onTouchCancel={stop}>
      {given ? <PdfInChats given={given} onClose={onClose} /> : (
        <div className="backdrop top" onClick={onClose}>
          <div className="modal confirm" onClick={stop}>
            <b>{name}</b>
            {err ? <p className="error small" role="alert">{err}</p> : <p className="small muted">Fetching and decrypting…</p>}
            <button className="secondary" onClick={onClose}>{err ? 'Close' : 'Cancel'}</button>
          </div>
        </div>
      )}
    </div>, document.body);
}
