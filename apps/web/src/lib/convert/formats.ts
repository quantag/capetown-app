// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What the Convert tool can turn into what, and the words it says to FFmpeg for it. Plain functions with no browser
 * in them, so that the tests can read every line that FFmpeg is given.
 */
export type Kind = 'image' | 'video' | 'audio';
export type Quality = 'high' | 'normal' | 'small';
/** 0 keeps the size. Otherwise the most that the shorter side of a picture, or the height of a video, may be. */
export type Size = 0 | 1080 | 720 | 480;
export interface Options { quality: Quality; size: Size; /** A video without its sound. */ mute: boolean }
export interface Format {
  id: string; name: string; kind: Kind; ext: string; mime: string;
  /** A picture that the browser itself can write (lib/convert/image.ts); every other format is FFmpeg's work. */
  canvas?: true;
  /** One or two words under the name. */
  hint?: string;
}

export const FORMATS: Format[] = [
  { id: 'jpg', name: 'JPEG', kind: 'image', ext: 'jpg', mime: 'image/jpeg', canvas: true, hint: 'photos' },
  { id: 'png', name: 'PNG', kind: 'image', ext: 'png', mime: 'image/png', canvas: true, hint: 'no loss' },
  { id: 'webp', name: 'WebP', kind: 'image', ext: 'webp', mime: 'image/webp', canvas: true, hint: 'small' },
  { id: 'bmp', name: 'BMP', kind: 'image', ext: 'bmp', mime: 'image/bmp', canvas: true },
  { id: 'gif', name: 'GIF', kind: 'image', ext: 'gif', mime: 'image/gif' },
  { id: 'tiff', name: 'TIFF', kind: 'image', ext: 'tiff', mime: 'image/tiff' },
  { id: 'mp4', name: 'MP4', kind: 'video', ext: 'mp4', mime: 'video/mp4', hint: 'plays everywhere' },
  { id: 'webm', name: 'WebM', kind: 'video', ext: 'webm', mime: 'video/webm' },
  { id: 'mov', name: 'MOV', kind: 'video', ext: 'mov', mime: 'video/quicktime' },
  { id: 'mkv', name: 'MKV', kind: 'video', ext: 'mkv', mime: 'video/x-matroska' },
  { id: 'avi', name: 'AVI', kind: 'video', ext: 'avi', mime: 'video/x-msvideo' },
  { id: 'anim', name: 'GIF', kind: 'video', ext: 'gif', mime: 'image/gif', hint: 'moving picture' },
  { id: 'mp3', name: 'MP3', kind: 'audio', ext: 'mp3', mime: 'audio/mpeg' },
  { id: 'm4a', name: 'M4A', kind: 'audio', ext: 'm4a', mime: 'audio/mp4' },
  { id: 'wav', name: 'WAV', kind: 'audio', ext: 'wav', mime: 'audio/wav' },
  { id: 'ogg', name: 'OGG', kind: 'audio', ext: 'ogg', mime: 'audio/ogg' },
  { id: 'opus', name: 'Opus', kind: 'audio', ext: 'opus', mime: 'audio/ogg' },
  { id: 'flac', name: 'FLAC', kind: 'audio', ext: 'flac', mime: 'audio/flac' },
];
export const format = (id: string): Format | undefined => FORMATS.find((f) => f.id === id);

const EXT: Record<Kind, string[]> = {
  image: ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'bmp', 'gif', 'tif', 'tiff', 'avif', 'heic', 'heif', 'svg', 'ico', 'apng'],
  video: ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'wmv', 'flv', '3gp', '3g2', 'mpg', 'mpeg', 'ts', 'mts', 'm2ts', 'ogv', 'vob'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'wma', 'aiff', 'aif', 'amr', 'mka', 'weba'],
};
export const extOf = (name: string): string => (/\.([A-Za-z0-9]{1,5})$/.exec(name)?.[1] ?? '').toLowerCase();
/** What a file is, by what the device calls it and by the ending of its name. Null: nothing this tool converts. */
export function kindOf(name: string, type: string): Kind | null {
  const e = extOf(name);
  for (const k of ['image', 'video', 'audio'] as const) if (EXT[k].includes(e)) return k;
  for (const k of ['image', 'video', 'audio'] as const) if (type.startsWith(`${k}/`)) return k;
  return null;
}
/** A moving GIF can become a video as well as another picture. */
const moving = (name: string, type: string) => type === 'image/gif' || extOf(name) === 'gif';
/** The formats a file can be turned into: pictures into pictures, videos into videos or only their sound, sound into sound. */
export function targets(name: string, type: string): Format[] {
  const k = kindOf(name, type);
  if (!k) return [];
  if (k === 'image') return FORMATS.filter((f) => f.kind === 'image' || (moving(name, type) && (f.id === 'mp4' || f.id === 'webm')));
  if (k === 'video') return FORMATS.filter((f) => f.kind !== 'image');
  return FORMATS.filter((f) => f.kind === 'audio');
}
/** The new name: the old one with the new ending. Never the same as the old name, so that nothing is written over by a careless save. */
export function outName(name: string, f: Format): string {
  const base = name.replace(/\.[A-Za-z0-9]{1,5}$/, '') || 'file';
  return `${base}${extOf(name) === f.ext ? '-converted' : ''}.${f.ext}`;
}

const pick = <T,>(q: Quality, high: T, normal: T, small: T): T => (q === 'high' ? high : q === 'small' ? small : normal);
/** Even numbers of points on both sides, as the video formats want them, and not larger than asked. */
const scale = (size: Size) => (size ? `scale=-2:'trunc(min(${size},ih)/2)*2'` : `scale='trunc(iw/2)*2':'trunc(ih/2)*2'`);
const sound = (f: string, q: Quality): string[] => {
  switch (f) {
    case 'mp3': return ['-c:a', 'libmp3lame', '-q:a', pick(q, '2', '4', '6')];
    case 'm4a': case 'aac': return ['-c:a', 'aac', '-b:a', pick(q, '192k', '128k', '96k')];
    case 'wav': return ['-c:a', 'pcm_s16le'];
    case 'ogg': return ['-c:a', 'libvorbis', '-q:a', pick(q, '6', '4', '2')];
    case 'opus': return ['-c:a', 'libopus', '-b:a', pick(q, '128k', '96k', '64k')];
    case 'flac': return ['-c:a', 'flac'];
    default: throw new Error(`no sound format ${f}`);
  }
};

/**
 * The line for FFmpeg, between its name and nothing else: the file comes from `from` and goes to `to`. What a camera or
 * a phone wrote about the file (place, device, time) is left out of the new one.
 */
export function ffmpegArgs(from: string, to: string, f: Format, o: Options, source: Kind): string[] {
  const head = ['-hide_banner', '-i', from, '-map_metadata', '-1'];
  if (f.kind === 'audio') return [...head, '-vn', ...sound(f.id, o.quality), to];
  if (f.kind === 'image') {
    const vf = o.size ? ['-vf', `scale='if(gt(iw,ih),-1,min(${o.size},iw))':'if(gt(iw,ih),min(${o.size},ih),-1)'`] : [];
    // A GIF keeps moving if it moved; every other picture is one frame.
    return f.id === 'gif' ? [...head, ...vf, '-loop', '0', to] : [...head, ...vf, '-frames:v', '1', to];
  }
  const a = o.mute || source === 'image' ? ['-an'] : null;
  switch (f.id) {
    case 'mp4': case 'mov': case 'mkv':
      return [...head, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', pick(o.quality, '20', '24', '30'), '-pix_fmt', 'yuv420p', '-vf', scale(o.size), ...(a ?? sound('aac', o.quality)), ...(f.id === 'mkv' ? [] : ['-movflags', '+faststart']), to];
    case 'webm':
      return [...head, '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '6', '-crf', pick(o.quality, '6', '12', '24'), '-b:v', pick(o.quality, '4M', '2M', '1M'), '-pix_fmt', 'yuv420p', '-vf', scale(o.size), ...(a ?? sound('opus', o.quality)), to];
    case 'avi':
      return [...head, '-c:v', 'mpeg4', '-vtag', 'xvid', '-q:v', pick(o.quality, '3', '5', '9'), '-vf', scale(o.size), ...(a ?? sound('mp3', o.quality)), to];
    case 'anim': {
      const w = o.size === 1080 ? 960 : o.size || 640, fps = pick(o.quality, '15', '12', '8');
      return [...head, '-an', '-filter_complex', `fps=${fps},scale='min(${w},iw)':-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse`, '-loop', '0', to];
    }
    default: throw new Error(`no video format ${f.id}`);
  }
}

/** "3.4 MB", for the rows. */
export function sizeWords(n: number): string {
  if (n < 1000) return `${n} B`;
  const u = ['KB', 'MB', 'GB'];
  let v = n / 1000, i = 0;
  while (v >= 1000 && i < 2) { v /= 1000; i++; }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}
