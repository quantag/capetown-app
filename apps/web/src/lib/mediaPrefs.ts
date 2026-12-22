// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** Remembered choice of microphone, camera and speaker (deviceIds are per-site, not secret). */
export type MediaKind = 'audioinput' | 'videoinput' | 'audiooutput';
const KEY = 'capetown.media';

export function getPrefs(): Partial<Record<MediaKind, string>> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function setPref(kind: MediaKind, deviceId: string) {
  localStorage.setItem(KEY, JSON.stringify({ ...getPrefs(), [kind]: deviceId }));
}

export function canChooseOutput(): boolean {
  return typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
}

/** Lists devices; asks for mic/camera permission first so labels are filled in. */
export async function listDevices(askPermission = false): Promise<MediaDeviceInfo[]> {
  let devices = await navigator.mediaDevices.enumerateDevices();
  if (askPermission && devices.some((d) => !d.label)) {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: devices.some((d) => d.kind === 'videoinput') });
      s.getTracks().forEach((t) => t.stop());
      devices = await navigator.mediaDevices.enumerateDevices();
    } catch {
      /* labels stay empty */
    }
  }
  return devices.filter((d) => d.deviceId);
}
