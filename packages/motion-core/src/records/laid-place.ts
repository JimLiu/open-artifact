import type { ClipSoundUse } from '../clip-sound.ts';
import type { PlaySeconds } from '../units.ts';
import {
  MAX_LAID_ITEMS,
  resolveLaidItem,
  type ResolvedLaidItem,
  MAX_LAID_MUTES,
  MAX_LAID_SECONDS,
  MIN_LAID_SECONDS,
  MIN_LAID_BOX_SIDE,
  MAX_LAID_BOX_SIDE,
  cleanLaidName,
  isStillLaidKind,
  newLaidId,
  type LaidBox,
  type LaidItem,
  type LaidLayer,
  type LaidMute,
  type LaidPoint,
  type LaidRecord,
} from './laid.ts';

/**
 * Where laid items fall on the timeline, and the pure changes the page makes to them. Times here are seconds of
 * the film as played, from its start.
 */

/** A scene of the timeline as laid items see it: its key (`laidSceneKey`), where it starts and how long it lasts. */
export interface LaidPart {
  key: string;
  start: number;
  dur: number;
  /** The scene's name as shown. */
  label?: string;
}

export interface LaidSpan {
  start: number;
  end: number;
  part: number;
}

/** An item that starts past its scene's end is pulled back to half a second before it. */
export const LAID_END_BACKOFF = 0.5;
/** Shorter than this on the timeline, an item is not shown. */
export const MIN_LAID_SHOWN = 0.05;
/** At least this share of a box stays on the picture when it is moved or resized. */
export const LAID_MIN_VISIBLE = 0.1;
/** Laid videos start this early, unseen, so their first frame is ready. */
export const LAID_VIDEO_LEAD = 1.5;
export const MAX_LAID_VIDEOS = 8;
export const MAX_LAID_VIDEOS_AT_ONCE = 2;

export const roundLaid = (value: number): number => Math.round(value * 1000) / 1000;
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function laidPartIndex(parts: readonly LaidPart[], key: string): number {
  return parts.findIndex((part) => part.key === key);
}

/** Where the item plays on the timeline, or `null` when its scene is gone or nothing of it is left. */
export function laidSpan(item: Pick<LaidItem, 'scene' | 'at' | 'dur'>, parts: readonly LaidPart[]): LaidSpan | null {
  const index = laidPartIndex(parts, item.scene);
  const part = parts[index];
  if (part === undefined) return null;
  const offset = item.at < part.dur ? item.at : Math.max(0, part.dur - LAID_END_BACKOFF);
  const start = part.start + offset;
  const end = Math.min(part.start + part.dur, start + item.dur);
  return end - start < MIN_LAID_SHOWN ? null : { start, end, part: index };
}

/** The scene holding `time` (the last one at the very end). */
export function laidPartAt(parts: readonly LaidPart[], time: number): number {
  if (parts.length === 0) return -1;
  for (let i = 0; i < parts.length; i += 1) if (time < parts[i]!.start + parts[i]!.dur) return i;
  return parts.length - 1;
}

/** The item moved to start at `time`, on the scene there; its length is kept as far as that scene allows. */
export function placeLaidAt<T extends LaidItem>(item: T, parts: readonly LaidPart[], time: number): T {
  const index = laidPartAt(parts, time);
  const part = parts[index];
  if (part === undefined) return item;
  const at = roundLaid(clamp(time - part.start, 0, Math.min(MAX_LAID_SECONDS, Math.max(0, part.dur - MIN_LAID_SECONDS))));
  const room = Math.max(MIN_LAID_SECONDS, part.dur - at);
  return { ...item, scene: part.key, at, dur: roundLaid(clamp(item.dur, MIN_LAID_SECONDS, Math.min(MAX_LAID_SECONDS, room))) };
}

/** The longest the item may last from where it starts: to its scene's end, at most 300 s. */
export function laidDurationLimit(item: LaidItem, parts: readonly LaidPart[]): number {
  const index = laidPartIndex(parts, item.scene);
  const part = parts[index];
  if (part === undefined) return MAX_LAID_SECONDS;
  return clamp(part.dur - Math.min(item.at, part.dur), MIN_LAID_SECONDS, MAX_LAID_SECONDS);
}

export function setLaidDuration<T extends LaidItem>(item: T, parts: readonly LaidPart[], dur: number): T {
  return { ...item, dur: roundLaid(clamp(dur, MIN_LAID_SECONDS, laidDurationLimit(item, parts))) };
}

/**
 * The item's start moved to `time` on its own scene while its end stays: it grows or shrinks from the front. A
 * video or sound keeps each moment where it was, so where it starts in its file moves too (never before 0).
 */
export function moveLaidStart<T extends LaidItem>(item: T, parts: readonly LaidPart[], time: number): T {
  const span = laidSpan(item, parts);
  const part = parts[laidPartIndex(parts, item.scene)];
  if (span === null || part === undefined) return item;
  let start = clamp(time, part.start, span.end - MIN_LAID_SECONDS);
  if (!isStillLaidKind(item.kind)) start = Math.max(start, span.start - (item.from ?? 0));
  const shift = start - span.start;
  const next: T = { ...item, at: roundLaid(start - part.start), dur: roundLaid(span.end - start) };
  if (!isStillLaidKind(item.kind)) next.from = roundLaid(Math.max(0, (item.from ?? 0) + shift));
  return next;
}

export function setLaidFrom<T extends LaidItem>(item: T, from: number, fileLength?: number): T {
  const most = fileLength !== undefined && fileLength > 0 ? Math.max(0, fileLength - MIN_LAID_SECONDS) : Number.MAX_SAFE_INTEGER;
  return { ...item, from: roundLaid(clamp(from, 0, most)) };
}

export function setLaidLevel<T extends LaidItem>(item: T, level: number): T {
  return { ...item, level: Math.round(clamp(level, 0, 1) * 100) / 100 };
}

/** The box kept to its allowed sizes, with at least a tenth of it on the picture each way. */
export function clampLaidBox(box: LaidBox): LaidBox {
  const w = clamp(box.w, MIN_LAID_BOX_SIDE, MAX_LAID_BOX_SIDE);
  const h = clamp(box.h, MIN_LAID_BOX_SIDE, MAX_LAID_BOX_SIDE);
  const keepX = Math.min(w, LAID_MIN_VISIBLE * w + 0.0001);
  const keepY = Math.min(h, LAID_MIN_VISIBLE * h + 0.0001);
  const x = clamp(box.x, Math.max(-1, keepX - w), Math.min(1 - keepX, 1 - 0.0001));
  const y = clamp(box.y, Math.max(-1, keepY - h), Math.min(1 - keepY, 1 - 0.0001));
  const r = (value: number): number => Math.round(value * 10000) / 10000;
  return { x: r(x), y: r(y), w: r(w), h: r(h) };
}

/** The ids in the order they are drawn, topmost first: the front layer over the back, each in record order. */
export function laidPictureOrder(items: readonly LaidItem[]): string[] {
  const shown = items.filter((item) => item.kind !== 'sound');
  return [...shown.filter((item) => item.layer === 'front'), ...shown.filter((item) => item.layer !== 'front')].map((item) => item.id);
}

export function setLaidLayer(record: LaidRecord, id: string, layer: LaidLayer): LaidRecord {
  const index = record.items.findIndex((entry) => entry.id === id);
  const item = record.items[index];
  if (item === undefined || item.kind === 'sound') return record;
  // The back layer is the one an item is on when it names none.
  const placed: LaidItem = { ...item };
  if (layer === 'front') placed.layer = 'front';
  else delete placed.layer;
  const others = [...record.items.slice(0, index), ...record.items.slice(index + 1)];
  // Brought to the front it is drawn over everything; sent to the back, under everything.
  return { ...record, items: layer === 'front' ? [placed, ...others] : [...others, placed] };
}

/** Whether Bring to front (`front`) or Send to back (`back`) would change nothing: the item is there already. */
export function laidAtEdge(record: LaidRecord, id: string, edge: LaidLayer): boolean {
  const order = laidPictureOrder(record.items);
  const item = record.items.find((entry) => entry.id === id);
  if (item === undefined || item.kind === 'sound') return true;
  return edge === 'front' ? item.layer === 'front' && order[0] === id : item.layer !== 'front' && order.at(-1) === id;
}

/**
 * The item one step up (`-1`) or down (`1`) in the drawing order. Past the top of the back layer it joins the front
 * layer at its bottom, and past the bottom of the front layer the back layer at its top.
 */
export function moveLaidInOrder(record: LaidRecord, id: string, step: -1 | 1): LaidRecord {
  const order = laidPictureOrder(record.items);
  const at = order.indexOf(id);
  const target = at + step;
  if (at < 0) return record;
  const self = record.items.find((entry) => entry.id === id)!;
  // Past the very top or bottom: only a move to the other layer is left, when there is one.
  if (target < 0 || target >= order.length) {
    const toFront = step === -1;
    if ((self.layer === 'front') === toFront) return record;
    return setLaidLayer(record, id, toFront ? 'front' : 'back');
  }
  const byId = new Map(record.items.map((item) => [item.id, item]));
  const item = byId.get(id)!;
  const other = byId.get(order[target]!)!;
  const front = (entry: LaidItem): boolean => entry.layer === 'front';
  if (front(item) !== front(other)) {
    const moved: LaidItem = { ...item };
    if (front(other)) moved.layer = 'front';
    else delete moved.layer;
    byId.set(id, moved);
  } else {
    [order[at], order[target]] = [order[target]!, order[at]!];
  }
  const shown = order.map((key) => byId.get(key)!);
  const ordered = [...shown.filter(front), ...shown.filter((entry) => !front(entry))];
  const sounds = record.items.filter((entry) => entry.kind === 'sound');
  return { ...record, items: [...ordered, ...sounds] };
}

/** Whether two items play at the same time somewhere on the timeline. */
export function laidItemsOverlap(parts: readonly LaidPart[], a: LaidItem, b: LaidItem): boolean {
  const one = laidSpan(a, parts);
  const two = laidSpan(b, parts);
  return one !== null && two !== null && one.start < two.end - 0.001 && two.start < one.end - 0.001;
}

/**
 * The picture order (topmost first) as one item's Up and Down keys see it: a shape steps past only the shapes it
 * plays at the same time as; anything else steps past everything.
 */
export function laidOverlapping(record: LaidRecord, parts: readonly LaidPart[], item: LaidItem): LaidItem[] {
  const byId = new Map(record.items.map((entry) => [entry.id, entry]));
  return laidPictureOrder(record.items)
    .map((id) => byId.get(id)!)
    .filter((other) => other.id === item.id || item.kind !== 'shape' || other.kind !== 'shape' || laidItemsOverlap(parts, item, other));
}

/**
 * How far the item at `index` of `order` may go: steps up (negative) and down (positive). One more step past the
 * last of a layer moves an item to the other layer.
 */
export function laidOrderRange(order: readonly LaidItem[], index: number): [number, number] {
  const item = order[index];
  if (item === undefined) return [0, 0];
  return item.layer === 'front' ? [-index, order.length - index] : [-(index + 1), order.length - 1 - index];
}

/** A shape moved one place up (`-1`) or down (`1`), past the shapes of its layer it never plays alongside. */
export function moveLaidShapeInOrder(record: LaidRecord, parts: readonly LaidPart[], id: string, step: -1 | 1): LaidRecord {
  let now = record;
  for (;;) {
    const byId = new Map(now.items.map((entry) => [entry.id, entry]));
    const order = laidPictureOrder(now.items);
    const at = order.indexOf(id);
    const item = byId.get(id);
    const next = byId.get(order[at + step] ?? '');
    const moved = moveLaidInOrder(now, id, step);
    if (moved === now) return record;
    const skips = item?.kind === 'shape' && next?.kind === 'shape' && (item.layer === 'front') === (next.layer === 'front') && !laidItemsOverlap(parts, item, next);
    if (!skips) return moved;
    now = moved;
  }
}

/** The item `by` places up (negative) or down in the picture order, a place at a time. */
export function reorderLaidBy(record: LaidRecord, parts: readonly LaidPart[], id: string, by: number): LaidRecord {
  let now = record;
  for (let i = 0; i < Math.abs(by); i += 1) now = moveLaidShapeInOrder(now, parts, id, by < 0 ? -1 : 1);
  return now;
}

/** The pictures and shapes whose scene is no longer on the timeline (cut, or hidden). */
export const laidItemsOffTimeline = (record: LaidRecord, parts: readonly LaidPart[]): LaidItem[] =>
  record.items.filter((item) => item.kind !== 'sound' && laidPartIndex(parts, item.scene) < 0);

/** The items a scene's laid videos leave out: past eight in all, or a third at once (front ones are kept first). */
export function laidVideosLeftOut(items: readonly LaidItem[], parts: readonly LaidPart[]): Set<string> {
  const out = new Set<string>();
  const videos = items
    .filter((item) => item.kind === 'video')
    .map((item) => ({ item, span: laidSpan(item, parts) }))
    .filter((entry): entry is { item: LaidItem; span: LaidSpan } => entry.span !== null);
  const ranked = [...videos.filter((entry) => entry.item.layer === 'front'), ...videos.filter((entry) => entry.item.layer !== 'front')];
  const kept: LaidSpan[] = [];
  for (const { item, span } of ranked) {
    const lead = Math.max(0, span.start - LAID_VIDEO_LEAD);
    const overlapping = kept.filter((other) => Math.max(0, other.start - LAID_VIDEO_LEAD) < span.end && lead < other.end);
    if (kept.length >= MAX_LAID_VIDEOS || atOnce(overlapping, lead, span.end) >= MAX_LAID_VIDEOS_AT_ONCE) {
      out.add(item.id);
      continue;
    }
    kept.push(span);
  }
  return out;
}

// The most of `spans` that play at one moment between `from` and `to`.
function atOnce(spans: readonly LaidSpan[], from: number, to: number): number {
  const moments = [from, ...spans.map((span) => Math.max(from, span.start - LAID_VIDEO_LEAD))].filter((time) => time < to);
  let most = 0;
  for (const time of moments) {
    const count = spans.filter((span) => span.start - LAID_VIDEO_LEAD <= time && time < span.end).length;
    most = Math.max(most, count);
  }
  return most;
}

/** Whether a record has room for one more item. */
export const laidHasRoom = (record: LaidRecord): boolean => record.items.length < MAX_LAID_ITEMS;

const muteKey = (mute: LaidMute): string => `${mute.scene}\n${mute.asset}`;
const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Our change (`base` → `mine`) made again on `theirs`, which the page holds now. Items are matched by id: one we
 * changed takes our version, one we added is added, one we deleted is deleted; everything else stays as theirs.
 */
/**
 * When our change was a new drawing order and nobody reordered since, the merged items take our order; items
 * that are not in it keep their places.
 */
function keepOrderOf(base: LaidRecord, mine: LaidRecord, items: LaidItem[]): LaidItem[] {
  const ids = new Set(items.map((item) => item.id));
  const shared = (record: LaidRecord): string[] => record.items.map((item) => item.id).filter((id) => ids.has(id));
  const was = shared(base);
  const want = shared(mine);
  const sameIds = (a: string[], b: string[]): boolean => a.length === b.length && a.every((id) => b.includes(id));
  if (want.join('\n') === was.join('\n') || !sameIds(want, was)) return items;
  const now = items.map((item) => item.id).filter((id) => was.includes(id));
  if (now.join('\n') !== was.join('\n')) return items;
  const queue = want.map((id) => items.find((item) => item.id === id)).filter((item): item is LaidItem => item !== undefined);
  return items.map((item) => (was.includes(item.id) ? (queue.shift() ?? item) : item));
}

export function mergeLaid(base: LaidRecord, mine: LaidRecord, theirs: LaidRecord): LaidRecord {
  const baseById = new Map(base.items.map((item) => [item.id, item]));
  const mineById = new Map(mine.items.map((item) => [item.id, item]));
  let items = theirs.items.flatMap((item) => {
    const was = baseById.get(item.id);
    const now = mineById.get(item.id);
    if (was !== undefined && now === undefined) return [];
    if (was !== undefined && now !== undefined && !sameJson(was, now)) return [now];
    return [item];
  });
  const theirIds = new Set(theirs.items.map((item) => item.id));
  const added = mine.items.filter((item) => !baseById.has(item.id) && !theirIds.has(item.id));
  items = keepOrderOf(base, mine, [...added, ...items]).slice(0, MAX_LAID_ITEMS);
  const baseMutes = new Set(base.mutes.map(muteKey));
  const mineMutes = new Set(mine.mutes.map(muteKey));
  const mutes = theirs.mutes.filter((mute) => !(baseMutes.has(muteKey(mute)) && !mineMutes.has(muteKey(mute))));
  const kept = new Set(mutes.map(muteKey));
  for (const mute of mine.mutes) if (!baseMutes.has(muteKey(mute)) && !kept.has(muteKey(mute))) mutes.push(mute);
  return { ...theirs, items, mutes: mutes.slice(0, MAX_LAID_MUTES) };
}

/** The assets any item or mute still uses. */
export function laidAssets(record: LaidRecord): Set<string> {
  const used = new Set<string>();
  for (const item of record.items) if (item.asset !== undefined) used.add(item.asset);
  for (const mute of record.mutes) used.add(mute.asset);
  return used;
}

/** A scene's clip sound as the sound rows see it. */
export interface ClipSoundSource {
  /** The scene's key. */
  scene: string;
  asset: string;
  /** The scene's name as shown. */
  label: string;
  /** Seconds from the scene's start where the clip's sound starts, and how long it is heard. */
  at: number;
  dur: number;
  /** Where in the file it starts. */
  from: number;
  level: number;
}

export type DetachBlocker = 'speed' | 'loop' | 'room' | 'detached';

/** Why the clip's sound cannot be split off, or `null` when it can. */
export function detachSoundBlocker(record: LaidRecord, source: ClipSoundSource, clip: { rate: number; loop: boolean }): DetachBlocker | null {
  if (record.mutes.some((mute) => mute.scene === source.scene && mute.asset === source.asset)) return 'detached';
  if (Math.abs(clip.rate - 1) > 1e-6) return 'speed';
  if (clip.loop) return 'loop';
  if (record.items.length >= MAX_LAID_ITEMS || record.mutes.length >= MAX_LAID_MUTES) return 'room';
  return null;
}

/** The clip's sound moved to its own row: a sound item where it played, and the clip silenced in its scene. */
export function detachClipSound(record: LaidRecord, source: ClipSoundSource, random?: () => number): { record: LaidRecord; id: string } {
  const id = newLaidId(
    record.items.map((item) => item.id),
    random,
  );
  const name = cleanLaidName(source.label);
  const item: LaidItem = {
    id,
    kind: 'sound',
    asset: source.asset,
    ...(name !== undefined ? { name } : {}),
    scene: source.scene,
    at: roundLaid(clamp(source.at, 0, MAX_LAID_SECONDS)),
    dur: roundLaid(clamp(source.dur, MIN_LAID_SECONDS, MAX_LAID_SECONDS)),
    from: roundLaid(Math.max(0, source.from)),
    level: Math.round(clamp(source.level, 0, 1) * 100) / 100,
    of: source.scene,
  };
  const mutes = record.mutes.some((mute) => mute.scene === source.scene && mute.asset === source.asset)
    ? record.mutes
    : [...record.mutes, { scene: source.scene, asset: source.asset }];
  return { record: { ...record, items: [...record.items, item], mutes }, id };
}

/**
 * A split-off sound put back on its clip: the sound item goes and the clip is heard again. When that scene is gone,
 * the nearest silent laid video of the same file gets the sound's loudness instead.
 */
export function restoreDetachedSound(record: LaidRecord, id: string, parts: readonly LaidPart[]): LaidRecord {
  const item = record.items.find((entry) => entry.id === id);
  if (item === undefined || item.kind !== 'sound' || item.of === undefined) return record;
  const scene = item.of;
  const items = record.items.filter((entry) => entry.id !== id);
  const mutes = record.mutes.filter((mute) => !(mute.scene === scene && mute.asset === item.asset));
  if (laidPartIndex(parts, scene) >= 0) return { ...record, items, mutes };
  const span = laidSpan(item, parts);
  const at = span?.start ?? 0;
  const silent = items
    .filter((entry) => entry.kind === 'video' && entry.asset === item.asset && (entry.level ?? 1) === 0)
    .map((entry) => ({ entry, span: laidSpan(entry, parts) }))
    .sort((a, b) => Math.abs((a.span?.start ?? Infinity) - at) - Math.abs((b.span?.start ?? Infinity) - at))[0];
  const level = item.level ?? 1;
  return {
    ...record,
    items: silent === undefined ? items : items.map((entry) => (entry === silent.entry ? { ...entry, level } : entry)),
    mutes,
  };
}

/** What kind of file an asset is, by its mime: a picture, a video, a sound, or none the layers can use. */
export type LaidAssetKind = 'image' | 'video' | 'audio' | null;

export const laidAssetKind = (mime: string | null | undefined): LaidAssetKind =>
  mime == null ? null : mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : null;

/** An item as the stage lays it: where it plays on the timeline, with its look filled in. */
export interface PlacedLaid {
  item: ResolvedLaidItem;
  start: number;
  end: number;
}

export type LaidLeftOutReason = 'asset' | 'scene' | 'videos';

export interface LaidPlan {
  /** Pictures and shapes, topmost first. */
  shown: PlacedLaid[];
  /** The sounds laid items play, on the play clock. */
  sounds: ClipSoundUse[];
  leftOut: { id: string; why: LaidLeftOutReason }[];
}

const fitsAsset = (item: LaidItem, kind: LaidAssetKind): boolean =>
  item.kind === 'shape' || (item.kind === 'photo' ? kind === 'image' : item.kind === 'video' ? kind === 'video' : kind === 'video' || kind === 'audio');

/** How the stage lays a record over the film: what shows when, what plays, and what is left out and why. */
export function planLaid(record: LaidRecord, parts: readonly LaidPart[], assetKind: (name: string) => LaidAssetKind): LaidPlan {
  const leftOut: LaidPlan['leftOut'] = [];
  const placed: PlacedLaid[] = [];
  const usable: LaidItem[] = [];
  for (const item of record.items) {
    if (!fitsAsset(item, item.asset === undefined ? null : assetKind(item.asset))) {
      leftOut.push({ id: item.id, why: 'asset' });
      continue;
    }
    const span = laidSpan(item, parts);
    if (span === null) {
      leftOut.push({ id: item.id, why: 'scene' });
      continue;
    }
    usable.push(item);
    placed.push({ item: resolveLaidItem(item), start: span.start, end: span.end });
  }
  const tooMany = laidVideosLeftOut(usable, parts);
  for (const id of tooMany) leftOut.push({ id, why: 'videos' });
  const kept = placed.filter((entry) => !tooMany.has(entry.item.id));
  const sounds: ClipSoundUse[] = kept
    .filter((entry) => (entry.item.kind === 'video' || entry.item.kind === 'sound') && entry.item.level > 0 && entry.item.asset !== undefined)
    .map((entry) => ({
      name: entry.item.asset!,
      level: entry.item.level,
      loop: false,
      at: roundLaid(entry.start) as PlaySeconds,
      dur: roundLaid(entry.end - entry.start),
      second: entry.item.from,
      rate: 1,
    }));
  const order = laidPictureOrder(kept.map((entry) => entry.item));
  const byId = new Map(kept.map((entry) => [entry.item.id, entry]));
  return { shown: order.map((id) => byId.get(id)!), sounds, leftOut };
}

/**
 * The film's own clip sound with the record's mutes applied, and the laid sounds joined to it. A use is silenced
 * when it starts in a scene that mutes its file; a laid sound that plays the very same seconds as a clip at the very
 * same moment is heard once.
 */
export function soundWithLaid(clips: readonly ClipSoundUse[], record: LaidRecord, parts: readonly LaidPart[], laid: readonly ClipSoundUse[]): ClipSoundUse[] {
  const muted = (use: ClipSoundUse): boolean => {
    const part = parts[laidPartAt(parts, use.at + 1e-6)];
    return part !== undefined && record.mutes.some((mute) => mute.scene === part.key && mute.asset === use.name);
  };
  const out = clips.filter((use) => !muted(use));
  for (const use of laid) {
    const twin = out.some((other) => other.name === use.name && Math.abs(other.at - use.at) < 1e-3 && Math.abs(other.second - use.second) < 1e-3 && other.rate === use.rate);
    if (!twin) out.push(use);
  }
  return out;
}

/** A point on the picture, as fractions of its width and height. */
export interface LaidXY {
  x: number;
  y: number;
}

/** Where a line's two ends are on the picture. */
export function laidLineEnds(box: LaidBox, points: readonly [LaidPoint, LaidPoint]): [LaidXY, LaidXY] {
  const at = (point: LaidPoint): LaidXY => ({
    x: box.x + (point.includes('w') ? 0 : point.includes('e') ? box.w : box.w / 2),
    y: box.y + (point.includes('n') ? 0 : point.includes('s') ? box.h : box.h / 2),
  });
  return [at(points[0]), at(points[1])];
}

/**
 * The box and points of a line from `a` to `b`: the box spans the two ends (at least its smallest side each way), and
 * each end is the edge point nearest it. A line nearly level or upright runs along the box's middle.
 */
export function laidLineFrom(a: LaidXY, b: LaidXY): { box: LaidBox; points: [LaidPoint, LaidPoint] } {
  const level = Math.abs(a.y - b.y) < MIN_LAID_BOX_SIDE;
  const upright = Math.abs(a.x - b.x) < MIN_LAID_BOX_SIDE;
  const w = Math.max(MIN_LAID_BOX_SIDE, Math.abs(a.x - b.x));
  const h = Math.max(MIN_LAID_BOX_SIDE, Math.abs(a.y - b.y));
  const x = upright ? (a.x + b.x) / 2 - w / 2 : Math.min(a.x, b.x);
  const y = level ? (a.y + b.y) / 2 - h / 2 : Math.min(a.y, b.y);
  const name = (p: LaidXY, q: LaidXY): LaidPoint => {
    const v = level ? '' : p.y < q.y ? 'n' : 's';
    const u = upright ? '' : p.x < q.x ? 'w' : 'e';
    return `${v}${u}` as LaidPoint;
  };
  if (level && upright) return { box: clampLaidBox({ x, y, w, h }), points: ['w', 'e'] };
  return { box: clampLaidBox({ x, y, w, h }), points: [name(a, b), name(b, a)] };
}

/**
 * A line or arrow with one end (`start` or `end`) moved to `point` on the picture, the other end staying. An end is
 * kept on the picture; one dropped on the other end changes nothing.
 */
export function moveLaidLineEnd(item: LaidItem, which: 'start' | 'end', point: LaidXY): LaidItem {
  const box = item.box ?? { x: 0, y: 0, w: 1, h: 1 };
  const [a, b] = laidLineEnds(box, item.points ?? ['w', 'e']);
  const to = { x: Math.min(1, Math.max(0, point.x)), y: Math.min(1, Math.max(0, point.y)) };
  const [start, end] = which === 'start' ? [to, b] : [a, to];
  if (Math.abs(start.x - end.x) < MIN_LAID_BOX_SIDE && Math.abs(start.y - end.y) < MIN_LAID_BOX_SIDE) return item;
  const line = laidLineFrom(start, end);
  return { ...item, box: line.box, points: line.points };
}
