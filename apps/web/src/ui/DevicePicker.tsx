// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { canChooseOutput, getPrefs, listDevices, setPref, type MediaKind } from '../lib/mediaPrefs';

const IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
const LABELS: Record<MediaKind, string> = { audioinput: 'Microphone', videoinput: 'Camera', audiooutput: 'Speaker' };

/** Microphone / camera / speaker selects. `onChange` lets a live call switch devices. */
export function DevicePicker({ onChange, askPermission = false }: { onChange?: (kind: MediaKind, id: string) => void; askPermission?: boolean }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[] | null>(null);
  // Only ask for camera/microphone access when the person taps the button (or during a call).
  const [ask, setAsk] = useState(askPermission);
  const [prefs, setPrefs] = useState(getPrefs());
  // On an iPhone or iPad even looking at the list of microphones can interrupt another app's music, so there
  // nothing is asked of the system until the person taps the button (or a call is running).
  const quiet = IOS && !ask;
  useEffect(() => {
    if (quiet) return setDevices([]);
    const load = () => listDevices(ask).then(setDevices).catch(() => setDevices([]));
    load();
    navigator.mediaDevices.addEventListener('devicechange', load);
    return () => navigator.mediaDevices.removeEventListener('devicechange', load);
  }, [ask]);
  const needsAccess = devices !== null && !devices.some((d) => d.label && d.kind !== 'audiooutput');

  const kinds: MediaKind[] = ['audioinput', 'videoinput', ...(canChooseOutput() ? (['audiooutput'] as MediaKind[]) : [])];
  return (
    <div className="devicepicker">
      {needsAccess && (
        <>
          <p className="muted small">To pick a microphone or camera, CapeTown needs permission to see your devices. Calls use the system defaults until then.</p>
          <button type="button" className="secondary" onClick={() => setAsk(true)}>Choose devices…</button>
        </>
      )}
      {!needsAccess && kinds.map((kind) => {
        const list = (devices ?? []).filter((d) => d.kind === kind);
        if (!list.length) return null;
        return (
          <label key={kind}>
            <span>{LABELS[kind]}</span>
            <select
              value={prefs[kind] ?? 'default'}
              onChange={(e) => {
                setPref(kind, e.target.value);
                setPrefs(getPrefs());
                onChange?.(kind, e.target.value);
              }}
            >
              {!list.some((d) => d.deviceId === 'default') && <option value="default">System default</option>}
              {list.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>{d.label || `${LABELS[kind]} ${i + 1}`}</option>
              ))}
            </select>
          </label>
        );
      })}
      {!canChooseOutput() && <p className="muted small">This browser always plays sound on the system's default output.</p>}
    </div>
  );
}
