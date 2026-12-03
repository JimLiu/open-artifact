/**
 * Frames of a laid video shown along its bar: the file is opened in a hidden video of its own, and each frame asked for
 * (to the half second) is drawn once into a small canvas and kept, the newest {@link MAX_TILE_FRAMES} of them. A video
 * left with nothing to draw for {@link SOURCE_IDLE_MS} is let go (its frames stay); one that fails to open or seek is
 * not tried again for {@link RETRY_MS}. A file kept only on this computer (`local:`) is not fetched.
 */

import { assetBytes } from '../host/assets.ts';

const TILE_HEIGHT_PX = 64;
export const MAX_TILE_FRAMES = 320;
export const SOURCE_IDLE_MS = 4000;
export const RETRY_MS = 30_000;
const SEEK_TIMEOUT_MS = 4000;
const FRAME_STEP_S = 0.5;

/** The moment a frame is drawn for: to the half second, never before the start. */
export const snapTileSecond = (second: number): number => Math.max(0, Math.round(second / FRAME_STEP_S) * FRAME_STEP_S);

/** True for a ref whose bytes can be fetched here. */
export const fetchableRef = (ref: string): boolean => !ref.startsWith('local:');

interface Source {
  video: Promise<HTMLVideoElement | null>;
  /** Frames are drawn one after another: a seek waits for the one before. */
  queue: Promise<unknown>;
  busy: number;
  idle: ReturnType<typeof setTimeout> | null;
}

const sources = new Map<string, Source>();
const frames = new Map<string, Promise<HTMLCanvasElement | null>>();
const ratios = new Map<string, number>();
const failedAt = new Map<string, number>();

const frameKey = (ref: string, second: number): string => `${ref}@${second}`;

function open(ref: string): Promise<HTMLVideoElement | null> {
  return (async () => {
    const bytes = await assetBytes(ref);
    if (bytes === null || typeof document === 'undefined') return null;
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    video.playsInline = true;
    video.src = URL.createObjectURL(new Blob([bytes.slice(0)]));
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('video'));
    });
    if (video.videoHeight > 0) ratios.set(ref, video.videoWidth / video.videoHeight);
    return video;
  })().catch(() => null);
}

function letGo(ref: string): void {
  const source = sources.get(ref);
  if (source === undefined) return;
  sources.delete(ref);
  if (source.idle !== null) clearTimeout(source.idle);
  void source.video.then((video) => {
    if (video === null) return;
    const url = video.src;
    video.removeAttribute('src');
    video.load();
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  });
}

function failed(ref: string): void {
  failedAt.set(ref, Date.now());
  for (const key of [...frames.keys()]) if (key.startsWith(`${ref}@`)) frames.delete(key);
  letGo(ref);
}

function sourceOf(ref: string): Source | null {
  const known = sources.get(ref);
  if (known !== undefined) return known;
  const failure = failedAt.get(ref);
  if (failure !== undefined && Date.now() - failure < RETRY_MS) return null;
  failedAt.delete(ref);
  const source: Source = { video: open(ref), queue: Promise.resolve(), busy: 0, idle: null };
  sources.set(ref, source);
  return source;
}

function keep(key: string, frame: Promise<HTMLCanvasElement | null>): void {
  frames.set(key, frame);
  while (frames.size > MAX_TILE_FRAMES) {
    const oldest = frames.keys().next().value;
    if (oldest === undefined) break;
    frames.delete(oldest);
  }
}

const seeked = (video: HTMLVideoElement, at: number): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    if (Math.abs(video.currentTime - at) < 1e-3 && video.readyState >= 2) return resolve(true);
    const timer = setTimeout(() => resolve(false), SEEK_TIMEOUT_MS);
    video.onseeked = () => {
      clearTimeout(timer);
      resolve(true);
    };
    video.currentTime = at;
  });

/** The shape of the file's picture (width over height), once it is open. */
export const tileRatio = (ref: string): number | null => {
  if (!ratios.has(ref) && fetchableRef(ref)) sourceOf(ref);
  return ratios.get(ref) ?? null;
};

/** The frame of the file at `second` (to the half second), drawn small; `null` when it cannot be read. */
export function tileFrame(ref: string, second: number): Promise<HTMLCanvasElement | null> {
  const at = snapTileSecond(second);
  const key = frameKey(ref, at);
  const kept = frames.get(key);
  if (kept !== undefined) {
    frames.delete(key);
    frames.set(key, kept);
    return kept;
  }
  if (!fetchableRef(ref)) return Promise.resolve(null);
  const source = sourceOf(ref);
  if (source === null) return Promise.resolve(null);
  if (source.idle !== null) {
    clearTimeout(source.idle);
    source.idle = null;
  }
  source.busy += 1;
  const made = source.queue.then(async () => {
    const video = await source.video;
    if (video === null || !(video.videoHeight > 0)) {
      failed(ref);
      return null;
    }
    const to = Math.min(at, Math.max(0, video.duration - 0.05));
    if (!(await seeked(video, to))) {
      failed(ref);
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.height = TILE_HEIGHT_PX;
    canvas.width = Math.round((TILE_HEIGHT_PX * video.videoWidth) / video.videoHeight);
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas;
  });
  const frame = made.catch(() => null);
  source.queue = frame;
  void frame.finally(() => {
    source.busy -= 1;
    if (source.busy === 0 && sources.get(ref) === source) source.idle = setTimeout(() => letGo(ref), SOURCE_IDLE_MS);
  });
  keep(key, frame);
  return frame;
}
