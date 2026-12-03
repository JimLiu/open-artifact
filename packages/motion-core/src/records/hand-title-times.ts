/**
 * When a title shows, on both clocks. A title keeps its times in its scene's own seconds; the timeline shows them as
 * played, where a scene may be longer or shorter than the film made it, or played in pieces next to each other (a
 * run). Pure: the parts come in as numbers.
 */

import { MAX_HAND_TITLE_TIME, sceneKeyOrIndex, type HandTitle } from './hand-titles.ts';

/** The shortest a title shows, in its scene's own seconds. */
export const MIN_TITLE_SECONDS = 0.3;
/** How long a title added at the playhead shows, in played seconds. */
export const DEFAULT_TITLE_SECONDS = 3;

/** A part of the film as the title times see it. */
export interface TitlePart {
  /** The scene it plays: its id, or `_<index>`. */
  scene: string;
  /** Where in its scene's own seconds the part begins (0 unless the scene is played from later on). */
  own: number;
  /** Its length in the scene's own seconds. */
  nat: number;
  /** Where it starts and how long it plays, in played seconds. */
  p0: number;
  dur: number;
}

/**
 * The title times' parts from the film's parts (each named by id, or by place where it has none). `start` is where a
 * part begins in its scene's own seconds, when it is played from later on.
 */
export function titleParts(parts: ReadonlyArray<{ key: string | null; nat: number; p0: number; dur: number; start?: number }>): TitlePart[] {
  return parts.map((part, index) => ({ scene: sceneKeyOrIndex(part.key, index), own: part.start ?? 0, nat: part.nat, p0: part.p0, dur: part.dur }));
}

/** Kept in hundredths. */
export const roundTitleTime = (seconds: number): number => Math.round(seconds * 100) / 100;
/** Shown in tenths. */
export const roundTitleTenths = (seconds: number): number => Math.round(seconds * 10) / 10;

const TINY = 1e-6;
const HAIR = 1e-9;

const firstOwn = (part: TitlePart): number => Math.min(part.own, MAX_HAND_TITLE_TIME);
const lastOwn = (part: TitlePart): number => Math.min(part.own + part.nat, MAX_HAND_TITLE_TIME);
const playedOf = (part: TitlePart, own: number): number => part.p0 + ((own - part.own) / Math.max(TINY, part.nat)) * part.dur;
const ownOf = (part: TitlePart, played: number): number => part.own + ((played - part.p0) / Math.max(TINY, part.dur)) * part.nat;

/** The first and last index of the run of parts of one scene that `index` is in. */
function runAround(parts: readonly TitlePart[], index: number): [number, number] {
  const scene = parts[index]!.scene;
  let first = index;
  let last = index;
  while (first > 0 && parts[first - 1]!.scene === scene) first--;
  while (last + 1 < parts.length && parts[last + 1]!.scene === scene) last++;
  return [first, last];
}

/** Where a run plays: from `lo` to `hi` played seconds, and the parts just before and after it (-1 or past the end when none). */
export function titleRunBounds(parts: readonly TitlePart[], index: number): { lo: number; hi: number; before: number; after: number } {
  const [first, last] = runAround(parts, index);
  return { lo: parts[first]!.p0, hi: parts[last]!.p0 + parts[last]!.dur, before: first - 1, after: last + 1 };
}

/** A run's clock from `index` to its end: its own seconds `lo`–`hi`, and each from the other. */
interface RunClock {
  lo: number;
  hi: number;
  played(own: number): number;
  ownAt(played: number): number;
}

function runClock(parts: readonly TitlePart[], index: number): RunClock {
  const run = parts.slice(index, runAround(parts, index)[1] + 1);
  const tail = run[run.length - 1]!;
  return {
    lo: firstOwn(run[0]!),
    hi: lastOwn(tail),
    played(own) {
      const part = run.find((each) => own < lastOwn(each) - HAIR) ?? tail;
      return playedOf(part, Math.max(own, firstOwn(part)));
    },
    ownAt(played) {
      return ownOf(run.find((each) => played < each.p0 + each.dur - HAIR) ?? tail, played);
    },
  };
}

const runStart = (parts: readonly TitlePart[], index: number): number => runAround(parts, index)[0];

/** Where the title shows as played: the part it starts in, and its start and end. `null` when it does not show. */
export function titleSpan(title: Pick<HandTitle, 'scene' | 'from' | 'to'>, parts: readonly TitlePart[]): { part: number; at: number; end: number } | null {
  const from = title.from ?? 0;
  const places = parts.flatMap((part, index) => (part.scene === title.scene ? [index] : [])).sort((a, b) => parts[a]!.own - parts[b]!.own);
  const index = places.find((each) => lastOwn(parts[each]!) - TINY > from);
  if (index === undefined) return null;
  const clock = runClock(parts, index);
  const start = Math.max(clock.lo, Math.min(from, clock.hi));
  const end = Math.min(clock.hi, title.to ?? Infinity);
  if (end - start < TINY) return null;
  return { part: index, at: clock.played(start), end: clock.played(end) };
}

/** A title's new place in time: its scene and its own seconds. */
export interface TitleTimes {
  scene: string;
  from?: number;
  to?: number;
}

export type TitleEdge = 'start' | 'end' | 'body';

/**
 * The title with its start, its end, or all of it (`body`) moved by `delta` played seconds. An edge stays within its
 * run and at least {@link MIN_TITLE_SECONDS} from the other; the body may land in another scene, keeping its length
 * (as that scene plays it). `null` when it does not show, or the move changes nothing.
 */
export function moveTitleTime(title: Pick<HandTitle, 'scene' | 'from' | 'to'>, parts: readonly TitlePart[], edge: TitleEdge, delta: number): TitleTimes | null {
  const span = titleSpan(title, parts);
  if (span === null) return null;
  const clock = runClock(parts, runStart(parts, span.part));
  const ownStart = clock.ownAt(span.at);
  const ownEnd = clock.ownAt(span.end);
  if (edge === 'start') {
    const from = Math.max(clock.lo, clock.ownAt(span.at + delta));
    return { scene: title.scene, from: roundTitleTime(Math.min(ownEnd - MIN_TITLE_SECONDS, from)), ...(title.to !== undefined ? { to: title.to } : {}) };
  }
  if (edge === 'end') {
    const to = Math.min(clock.hi, clock.ownAt(span.end + delta));
    return { scene: title.scene, ...(title.from !== undefined ? { from: title.from } : {}), to: roundTitleTime(Math.max(ownStart + MIN_TITLE_SECONDS, to)) };
  }
  const last = parts[parts.length - 1]!;
  const landing = Math.min(last.p0 + last.dur, Math.max(0, span.at + delta));
  let index = parts.length - 1;
  while (index > 0 && parts[index]!.p0 > landing + HAIR) index--;
  const part = parts[index]!;
  const there = runClock(parts, runStart(parts, index));
  const length = Math.max(MIN_TITLE_SECONDS, Math.min(((span.end - span.at) / Math.max(TINY, part.dur)) * part.nat, there.hi - there.lo));
  const from = Math.min(there.hi - length, Math.max(there.lo, there.ownAt(landing)));
  const same = (a: number, b: number): boolean => Math.abs(roundTitleTime(a) - roundTitleTime(b)) < HAIR;
  if (runStart(parts, index) === runStart(parts, span.part) && same(from, ownStart) && same(from + length, ownEnd)) return null;
  return { scene: part.scene, from: roundTitleTime(from), to: roundTitleTime(from + length) };
}

/** Times for a title added at played second `at` of `part`: from there (in whole hundredths), for {@link DEFAULT_TITLE_SECONDS}. */
export function newTitleTimes(part: TitlePart, at: number): { from: number; to: number } {
  const from = Math.max(firstOwn(part), Math.min(Math.floor(ownOf(part, at) * 100) / 100, roundTitleTime(lastOwn(part) - MIN_TITLE_SECONDS)));
  const to = Math.min(lastOwn(part), Math.max(from + MIN_TITLE_SECONDS, ownOf(part, playedOf(part, from) + DEFAULT_TITLE_SECONDS)));
  return { from, to: roundTitleTime(to) };
}

/** As far as a key moves a title's time: Home and End to the run's edge, Page keys a second, arrows a tenth (a second with Shift). */
export function titleKeyStep(key: string, big: boolean): number | null {
  const step = big ? 1 : 0.1;
  switch (key) {
    case 'Home':
      return -1e6;
    case 'End':
      return 1e6;
    case 'PageUp':
      return 1;
    case 'PageDown':
      return -1;
    case 'ArrowRight':
    case 'ArrowUp':
      return step;
    case 'ArrowLeft':
    case 'ArrowDown':
      return -step;
    default:
      return null;
  }
}
