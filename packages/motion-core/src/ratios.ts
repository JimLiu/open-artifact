/**
 * A film's other aspect ratios: `"ratios"` in `scenes.json` names the shapes it plays at besides its own size. To show
 * one, the page plays the whole film with `scenes.json`'s size replaced. A view is what the page shows: a version (or
 * the first) at a ratio (or its own).
 */

import { joinSplitModules } from './film/split.ts';
import { isPlainObject, parseJsonRecord, type JsonObject } from './json.ts';
import { FILM_SCRIPT_PATH, MODULES_COLLECTION, SCENES_MODULE, isModuleKind, modulePartOf, type ModuleKind } from './names.ts';
import { FILM_SHAPES, FILM_SHAPE_IDS, type FilmShape, type FilmShapeId } from './requests/scenes.ts';

export interface FilmSize {
  width: number;
  height: number;
}

/** The ratios `"ratios"` may name, and the shape each is. */
export const RATIO_SHAPES: Readonly<Record<string, FilmShapeId>> = { '16:9': 'wide', '9:16': 'vertical', '1:1': 'square', '4:5': 'portrait' };
export const RATIO_NAMES: readonly string[] = Object.keys(RATIO_SHAPES);

export const sameRatio = (a: FilmSize, b: FilmSize): boolean => a.width * b.height === a.height * b.width;

/** The shape a ratio of `"ratios"` names, or `null`. */
export function shapeOfRatio(ratio: unknown): (FilmShape & { id: FilmShapeId }) | null {
  if (typeof ratio !== 'string' || !Object.hasOwn(RATIO_SHAPES, ratio)) return null;
  const id = RATIO_SHAPES[ratio]!;
  return { id, ...FILM_SHAPES[id] };
}

/** The named shape a size has, or `null`. */
export const shapeIdOfSize = (size: FilmSize): FilmShapeId | null => FILM_SHAPE_IDS.find((id) => sameRatio(FILM_SHAPES[id], size)) ?? null;

const isScenesPart = (name: string): boolean => name === SCENES_MODULE || modulePartOf(name)?.base === SCENES_MODULE;

/** The text of a film's `scenes.json` (parts joined) when its script plays scenes, else `undefined`. */
export function filmScenesText(documents: ReadonlyMap<string, JsonObject>): string | undefined {
  const script = documents.get(FILM_SCRIPT_PATH)?.code;
  if (typeof script !== 'string' || !/\bkit\.scenes\s*\(/.test(script)) return undefined;
  const parts: Array<{ name: string; kind: ModuleKind; text: string }> = [];
  for (const [path, data] of documents) {
    if (!path.startsWith(`${MODULES_COLLECTION}/`)) continue;
    const name = path.slice(MODULES_COLLECTION.length + 1);
    if (isScenesPart(name) && typeof data.text === 'string') parts.push({ name, kind: isModuleKind(data.kind) ? data.kind : 'json', text: data.text });
  }
  return joinSplitModules(parts).find((module) => module.name === SCENES_MODULE)?.text;
}

function sizeOf(record: JsonObject | null): FilmSize | null {
  if (record === null) return null;
  const { width, height } = record;
  return typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0 ? { width, height } : null;
}

/** The film's own size, from `scenes.json`; `null` when it plays no scenes. */
export const filmScenesSize = (documents: ReadonlyMap<string, JsonObject>): FilmSize | null =>
  sizeOf(parseJsonRecord(filmScenesText(documents), Number.MAX_SAFE_INTEGER));

/** The shapes `"ratios"` names besides the film's own, in the order written, each once. */
export function filmExtraRatios(documents: ReadonlyMap<string, JsonObject>): Array<FilmShape & { id: FilmShapeId }> {
  const record = parseJsonRecord(filmScenesText(documents), Number.MAX_SAFE_INTEGER);
  const own = sizeOf(record);
  if (record === null || own === null || !Array.isArray(record.ratios)) return [];
  const out: Array<FilmShape & { id: FilmShapeId }> = [];
  for (const ratio of record.ratios) {
    const shape = shapeOfRatio(ratio);
    if (shape !== null && !sameRatio(shape, own) && !out.some((other) => other.id === shape.id)) out.push(shape);
  }
  return out;
}

/** The shapes a film could add: the named ones that are neither its own nor listed. */
export function ratiosToAdd(documents: ReadonlyMap<string, JsonObject>): Array<FilmShape & { id: FilmShapeId }> {
  const own = filmScenesSize(documents);
  if (own === null) return [];
  const listed = filmExtraRatios(documents);
  return FILM_SHAPE_IDS.filter((id) => !sameRatio(FILM_SHAPES[id], own) && !listed.some((shape) => shape.id === id)).map((id) => ({ id, ...FILM_SHAPES[id] }));
}

/** What the page shows: a version (`null`: the first) at a ratio (`null`: its own). */
export interface FilmView {
  version: string | null;
  ratio: string | null;
}

export const MAIN_FILM_VIEW: FilmView = { version: null, ratio: null };
export const sameFilmView = (a: FilmView, b: FilmView): boolean => a.version === b.version && a.ratio === b.ratio;
export const filmViewKey = (view: FilmView): string => `${view.version ?? ''}@${view.ratio ?? ''}`;

/** The view's ratio when the film lists it, else `null`. */
export function viewRatioShape(documents: ReadonlyMap<string, JsonObject>, view: FilmView): (FilmShape & { id: FilmShapeId }) | null {
  const shape = view.ratio === null ? null : shapeOfRatio(view.ratio);
  return shape !== null && filmExtraRatios(documents).some((other) => other.id === shape.id) ? shape : null;
}

/** The view kept, its ratio dropped when the film no longer lists it. */
export const keepViewRatio = (documents: ReadonlyMap<string, JsonObject>, view: FilmView): FilmView =>
  view.ratio === null || viewRatioShape(documents, view) !== null ? view : { ...view, ratio: null };

/** The film's documents with `scenes.json`'s size replaced (its parts joined into one): the film played at `size`. */
export function withScenesSize(documents: ReadonlyMap<string, JsonObject>, size: FilmSize): Map<string, JsonObject> {
  const text = filmScenesText(documents);
  const record = parseJsonRecord(text, Number.MAX_SAFE_INTEGER);
  const own = sizeOf(record);
  const out = new Map(documents);
  if (record === null || own === null || (own.width === size.width && own.height === size.height)) return out;
  for (const path of documents.keys()) if (path.startsWith(`${MODULES_COLLECTION}/`) && isScenesPart(path.slice(MODULES_COLLECTION.length + 1))) out.delete(path);
  out.set(`${MODULES_COLLECTION}/${SCENES_MODULE}`, { kind: 'json', text: JSON.stringify({ ...record, width: size.width, height: size.height }) });
  return out;
}

/** The documents the view plays: the film at the view's ratio when it lists it. */
export function documentsInViewRatio(documents: ReadonlyMap<string, JsonObject>, view: FilmView): ReadonlyMap<string, JsonObject> {
  const shape = viewRatioShape(documents, view);
  return shape === null ? documents : withScenesSize(documents, shape);
}

/** A write the page makes to `scenes.json` while a ratio is shown, put back at the film's own size. */
export function scenesWriteAtOwnSize(data: JsonObject, own: FilmSize | null): JsonObject {
  if (own === null || typeof data.text !== 'string') return data;
  const record = parseJsonRecord(data.text, Number.MAX_SAFE_INTEGER);
  if (record === null || !isPlainObject(record)) return data;
  return { ...data, text: JSON.stringify({ ...record, width: own.width, height: own.height }) };
}

/** One tile of the strip: a view, the size it plays at, the shape it is (`null`: the film's own). */
export interface FilmViewTile {
  view: FilmView;
  size: FilmSize;
  shape: (FilmShape & { id: FilmShapeId }) | null;
}

/** The tiles of version `version`: its own shape, then each listed ratio. */
export function filmViewTiles(documents: ReadonlyMap<string, JsonObject>, version: string | null = null): FilmViewTile[] {
  const own = filmScenesSize(documents);
  if (own === null) return [];
  return [
    { view: { version, ratio: null }, size: own, shape: null },
    ...filmExtraRatios(documents).map((shape) => ({ view: { version, ratio: shape.ratio }, size: { width: shape.width, height: shape.height }, shape })),
  ];
}

/** A view's title: the film's, then the version's name and the ratio (`9x16`), 120 characters at most. */
export function filmViewTitle(title: string, view: FilmView, versionName?: string): string {
  const tail = [...(view.version !== null && versionName !== undefined && versionName !== '' ? [versionName] : []), ...(view.ratio === null ? [] : [view.ratio.replace(':', 'x')])].join(' ');
  if (tail === '') return title;
  return `${Array.from(title).slice(0, Math.max(1, 120 - Array.from(tail).length - 1)).join('')} ${tail}`;
}
