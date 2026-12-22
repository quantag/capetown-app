// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The owner's choice, made at every approval of a new device, of whether old messages are copied to it. Used by
 * both places a device can be approved from (the "New sign-in" prompt and Settings, Devices), so the two cannot
 * drift apart. engine.approveDevice has no default: the caller passes what the person chose here.
 */
export const COPY_HISTORY_DEFAULT = true;

export function CopyHistoryChoice({ device, value, onChange }: { device: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="copyhistory">
      <label className="check small">
        <input type="checkbox" name="copyHistory" checked={value} onChange={(e) => onChange(e.target.checked)} /> Also copy my old messages to {device || 'the new device'}
      </label>
      <p className="muted small">It gets your chat list, contacts and profile either way. View-once and expired messages are never copied.</p>
    </div>
  );
}
