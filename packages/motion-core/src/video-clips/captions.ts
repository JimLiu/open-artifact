import { MAX_CLIP_CAPTION_CHARS } from '../clip-sound.ts';
import { readSaidLine, saidLineCode, SAID_LINES_HARD_MAX, type SaidLine } from './said.ts';

/** The shortest a caption is shown, in the video's seconds. */
export const MIN_CAPTION_SECONDS = 0.3;
/** The longest one caption's words get. */
export const MAX_CAPTION_FIELD_LENGTH = MAX_CLIP_CAPTION_CHARS;
/** How fast a new caption's words are read, to give it a length. */
export const CAPTION_CHARS_PER_SECOND = 15;
/** The least a caption added by hand is given, room allowing. */
export const MIN_NEW_CAPTION_SECONDS = 1.5;

const LEAD = /^const FROM = [^\n]*\n(?:const SPEED = [^\n]*\n)?/;
const CAPTIONS_OPTION = /,\s*captions\s*:\s*SAID(?=\s*[,}])|(?<=\{)\s*captions\s*:\s*SAID\s*,/g;
const LANG_OPTION = /,\s*lang\s*:\s*(['"])[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8}){0,3}\1(?=\s*[,}])/g;
const SOUND_ON = /\bsound\s*:\s*(?:true|1|0?\.\d+)\b/;
const FROM_OPTION = /\bfrom\s*:\s*FROM\b/;

const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0;
const round = (seconds: number): number => Math.round(seconds * 1000) / 1000;

/** A video scene's captions as the page edits them: what they are now, and the module holding others in their place. */
export interface ClipCaptionsSpot {
  lines: SaidLine[];
  /** The module with these captions (none: no SAID line and no `captions` option). */
  put(lines: readonly SaidLine[]): string;
}

/**
 * Where a clip scene's module keeps its captions: its SAID line, read by the one `captions: SAID` of its `kit.video`;
 * or, with no SAID line yet, a clip with sound that says nothing of captions, which can take one. `null` otherwise.
 */
export function clipSceneCaptions(text: string): ClipCaptionsSpot | null {
  const head = LEAD.exec(text)?.[0];
  if (head === undefined) return null;
  const rest = text.slice(head.length);
  const kept = /^const SAID = /.test(rest) ? readSaidLine(rest) : null;
  if (kept?.start === 0) {
    const body = rest.slice(kept.end);
    const once = count(body, /\bSAID\b/g) === 1 && count(body, /\bcaptions\s*:\s*SAID\b/g) === 1;
    if (!once) return null;
    return {
      lines: kept.lines,
      put: (lines) => (lines.length > 0 ? head + saidLineCode(lines) + body : withoutClipCaptions(text)),
    };
  }
  if (/\bSAID\b|\bcaptions\b/.test(rest) || !SOUND_ON.test(rest) || count(rest, /\bfrom\s*:\s*FROM\b/g) !== 1) return null;
  return {
    lines: [],
    put: (lines) => (lines.length > 0 ? head + saidLineCode(lines) + rest.replace(FROM_OPTION, 'from: FROM, captions: SAID') : text),
  };
}

/** The module without its captions: no SAID line, no `captions: SAID` and no `lang` on its video. */
export function withoutClipCaptions(text: string): string {
  const lead = LEAD.exec(text);
  if (lead === null) return text;
  const rest = text.slice(lead[0].length);
  const said = readSaidLine(rest);
  if (said === null || said.start !== 0) return text;
  return lead[0] + rest.slice(said.end).replace(CAPTIONS_OPTION, '').replace(LANG_OPTION, '');
}

/** The language a clip scene's captions are in (its video's `lang`), or `undefined` when it does not say. */
export function clipCaptionLang(text: string): string | undefined {
  const found = /,\s*lang\s*:\s*(['"])([A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8}){0,3})\1(?=\s*[,}])/.exec(text);
  return found?.[2];
}

/** The stretch of the video a scene plays: from its second `from` to `to`. */
export interface CaptionSpan {
  from: number;
  to: number;
}

/** Captions in order of when they are said. */
export const sortedCaptions = (lines: readonly SaidLine[]): SaidLine[] => [...lines].sort((a, b) => a.at - b.at);

/** The captions a scene shows: those said, at least in part, within its stretch. */
export function visibleCaptionIndices(lines: readonly SaidLine[], span: CaptionSpan): number[] {
  return lines.flatMap((line, index) => (line.at < span.to && line.at + line.dur > span.from ? [index] : []));
}

/** The caption said at the video's second `second`, or -1. */
export function activeCaptionLine(lines: readonly SaidLine[], second: number): number {
  let found = -1;
  lines.forEach((line, index) => {
    if (second >= line.at && second < line.at + line.dur) found = index;
  });
  return found;
}

const cleanWords = (text: string): string => text.replace(/\s+/gu, ' ').trim().slice(0, MAX_CAPTION_FIELD_LENGTH);

/** Captions with one's words changed; words left empty take it out. */
export function replaceCaptionText(lines: readonly SaidLine[], index: number, text: string): SaidLine[] {
  const words = cleanWords(text);
  if (index < 0 || index >= lines.length) return [...lines];
  return words === '' ? lines.filter((_, at) => at !== index) : lines.map((line, at) => (at === index ? { ...line, text: words } : line));
}

/** How far caption `index` may start: after the one before it and before the one after, within the stretch. */
export function captionStartBounds(lines: readonly SaidLine[], index: number, span: CaptionSpan): { min: number; max: number } | null {
  const line = lines[index];
  if (line === undefined) return null;
  const before = lines[index - 1];
  const after = lines[index + 1];
  const min = round(Math.max(span.from, before === undefined ? 0 : before.at + MIN_CAPTION_SECONDS));
  const max = round(Math.min(span.to, after === undefined ? span.to : after.at) - MIN_CAPTION_SECONDS);
  return max >= min ? { min, max } : null;
}

/** Captions with one starting at `at` (held to its bounds), its end where it was unless that runs into the next. */
export function moveCaptionLine(lines: readonly SaidLine[], index: number, at: number, span: CaptionSpan): SaidLine[] | null {
  const bounds = captionStartBounds(lines, index, span);
  const line = lines[index];
  if (bounds === null || line === undefined || !Number.isFinite(at)) return null;
  const start = round(Math.min(Math.max(at, bounds.min), bounds.max));
  const after = lines[index + 1];
  const end = Math.min(Math.max(line.at + line.dur, start + MIN_CAPTION_SECONDS), after === undefined ? Infinity : after.at);
  return lines.map((each, place) => (place === index ? { ...each, at: start, dur: round(end - start) } : each));
}

/** Where a new caption may start at or after `second`: `null` when the next one leaves no room. */
export function nextCaptionStart(lines: readonly SaidLine[], second: number, span: CaptionSpan): number | null {
  if (!(second >= span.from && second < span.to)) return null;
  const on = activeCaptionLine(lines, second);
  const start = on < 0 ? second : lines[on]!.at + lines[on]!.dur;
  const next = lines.find((line) => line.at >= start);
  const end = Math.min(span.to, next === undefined ? Infinity : next.at);
  return end - start >= MIN_CAPTION_SECONDS ? round(start) : null;
}

/** Captions with a new one at `second`, as long as its words take to read; `null` when there is no room or no more fit. */
export function insertCaptionLine(lines: readonly SaidLine[], second: number, text: string, span: CaptionSpan): SaidLine[] | null {
  const words = cleanWords(text);
  if (words === '' || lines.length >= SAID_LINES_HARD_MAX) return null;
  const sorted = sortedCaptions(lines);
  const start = nextCaptionStart(sorted, second, span);
  if (start === null) return null;
  const next = sorted.find((line) => line.at >= start);
  const room = Math.min(span.to, next === undefined ? Infinity : next.at) - start;
  const want = Math.max(MIN_NEW_CAPTION_SECONDS, [...words].length / CAPTION_CHARS_PER_SECOND);
  return sortedCaptions([...sorted, { at: start, dur: round(Math.min(room, want)), text: words }]);
}

/** Captions with those said within the stretch put in place of `inside`'s (the rest, outside it, kept). */
export function spliceClipCaptions(lines: readonly SaidLine[], span: CaptionSpan, inside: readonly SaidLine[]): SaidLine[] {
  const shown = new Set(visibleCaptionIndices(lines, span));
  const kept = lines.filter((_, index) => !shown.has(index));
  return sortedCaptions([...kept, ...inside]).slice(0, SAID_LINES_HARD_MAX);
}

/** A caption's place on the film's clock: the scene starts at film second `start`, playing from `from` at `speed`. */
export function captionTimeOnTimeline(second: number, clip: { start: number; from: number; speed: number }): number {
  return clip.start + (second - clip.from) / clip.speed;
}

/** The video's second at film second `time` of a scene that starts at `start`. */
export function captionTimeInSource(time: number, clip: { start: number; from: number; speed: number }): number {
  return clip.from + (time - clip.start) * clip.speed;
}

/** A clip scene's module, for writing captions that its other parts (a split of one stretch) share. */
export interface CaptionPart {
  name: string;
  text: string;
  asset: string;
}

/**
 * The modules to write to give `target` the captions `next`: it, and every other part playing the same video whose
 * captions are the same as its own were. `null` when the target's module cannot take captions.
 */
export function sharedCaptionChanges(target: CaptionPart, others: readonly CaptionPart[], next: readonly SaidLine[]): Map<string, string> | null {
  const spot = clipSceneCaptions(target.text);
  if (spot === null) return null;
  const was = JSON.stringify(spot.lines);
  const changes = new Map<string, string>([[target.name, spot.put(next)]]);
  for (const part of others) {
    if (part.name === target.name || part.asset !== target.asset) continue;
    const other = clipSceneCaptions(part.text);
    if (other !== null && JSON.stringify(other.lines) === was) changes.set(part.name, other.put(next));
  }
  return changes;
}
