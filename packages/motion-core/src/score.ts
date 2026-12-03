import type { FilmSeconds } from './units.ts';

export type ScoreEventKind = 'note' | 'drum' | 'fx';

export const PATCH_NAMES = ['marimba', 'vibes', 'glock', 'ep', 'keys', 'pluck', 'bass', 'pad'] as const;
export type PatchName = (typeof PATCH_NAMES)[number];

export const DRUM_NAMES = ['kick', 'snare', 'clap', 'sidestick', 'hat', 'openhat', 'shaker', 'tamb', 'woodblock', 'cowbell', 'tom', 'crash', 'ride'] as const;
export type DrumName = (typeof DRUM_NAMES)[number];

export const FX_NAMES = ['tick', 'click', 'doubleclick', 'pop', 'ding', 'chime', 'sparkle', 'whoosh', 'revswell', 'roll', 'boing', 'thud'] as const;
export type FxName = (typeof FX_NAMES)[number];

/** The band's tracks: what `S.scene` writes on. Each plays notes, drums or effects. */
export const BAND_TRACKS = ['lead', 'keys', 'pad', 'bass', 'drums', 'fx', 'air'] as const;
export type BandTrack = (typeof BAND_TRACKS)[number];
export const BAND_TRACK_KINDS: Readonly<Record<BandTrack, ScoreEventKind>> = {
  lead: 'note',
  keys: 'note',
  pad: 'note',
  bass: 'note',
  drums: 'drum',
  fx: 'fx',
  air: 'fx',
};
export const isBandTrack = (value: unknown): value is BandTrack => typeof value === 'string' && (BAND_TRACKS as readonly string[]).includes(value);
/** A band instrument that is not a sound but a move of its track: a tape stop, or a sweep of its tone. */
export const BAND_MOVES = ['stop', 'filter'] as const;
/** The most a kick or punch may dip the pad and bass, in dB. */
export const MAX_PUMP_DB = 30;

export interface VoiceParameters {
  pan?: number;
  gain?: number;
  rev?: number;
  detune?: number;
  bright?: number;
  /** Whoosh direction: sweeping in (1) or out (0). */
  into?: number;
  /** Boing wobble rate. */
  rate?: number;
  /** Cents a band note slides from into its pitch (a negative bend slides up into it). */
  bend?: number;
}

/** One sound of the score, in film time. `patch` names the patch, drum or effect. */
export interface ScoreEvent {
  t: FilmSeconds;
  dur: number;
  kind: ScoreEventKind;
  patch: string;
  midi: number;
  vel: number;
  params?: VoiceParameters;
  /** The band track `S.scene` wrote it on; `patch` is then its instrument. */
  track?: BandTrack;
}

export interface ScoreMaster {
  gain: number;
  fadeOut: number;
  loudness?: number | null;
  /** dB the pad and bass dip at each kick or punch (keys and lead by less); above 0, at most {@link MAX_PUMP_DB}. */
  pump?: number;
}

export interface ScoreTempo {
  bpm: number;
  t0: FilmSeconds;
}

/** What `kit.score(...)` records: plain data the page synthesizes. */
export interface ScoreData {
  events: ScoreEvent[];
  master: ScoreMaster;
  tempo?: ScoreTempo;
}

/**
 * One line of `modules/narration.js`: a take (an audio asset) and its words. With `from`, the line plays `dur` seconds
 * of its asset from that second on: a cut of a clip's own sound (a video asset) or of a longer recording.
 */
export interface NarrationLine {
  at: FilmSeconds;
  dur: number;
  text: string;
  audio: string;
  from?: number;
}

export interface NarrationData {
  lines: NarrationLine[];
  captions?: false | { style?: string };
  duck?: number;
}
