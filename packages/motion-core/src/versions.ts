/**
 * A film's other versions. The first version is the film itself (`film/script`, `modules/*`); each other one has a
 * record `versions/<id>` (`{"v":1,"name","n"}`), its code in `version-modules/<id>.<module>` and the page's records of
 * hand edits in `version-edits/<id>.<record>`. The title and the uploads in `assets/` are common to all. Pure: the
 * documents come in and go out as path → data maps.
 */

import { isPlainObject, parseJsonRecord, storeBytes, type JsonObject } from './json.ts';
import { MAX_CHAPTER_LABEL_CHARS, MAX_MODULES, collectionBudget } from './limits.ts';
import { storeWriteRefusal } from './store-budget.ts';
import {
  ASSETS_COLLECTION,
  FETCHED_FONTS_MODULE,
  FILM_COLLECTION,
  FILM_META_PATH,
  FILM_SCRIPT_PATH,
  MODULES_COLLECTION,
  SCENES_MODULE,
  VERSIONS_COLLECTION,
  VERSION_EDITS_COLLECTION,
  VERSION_MODULES_COLLECTION,
  isPageOnlyRecord,
  modulePartOf,
} from './names.ts';
import { VERSION_SETTINGS } from './settings.ts';

export type FilmDocumentMap = ReadonlyMap<string, JsonObject>;

/** The id of a version other than the first: a lower-case letter, then up to 15 lower-case letters and digits. */
export const VERSION_ID_PATTERN = /^[a-z][a-z0-9]{0,15}$/;
/** The script every other version plays. */
export const VERSION_SCRIPT = 'window.CUT = kit.scenes();';
/** `film/versions`: set while the film has other versions. */
export const FILM_VERSIONS_PATH = `${FILM_COLLECTION}/versions`;
/** The page reads this many documents of each version collection, by id; a collection that holds as many is cut short. */
export const VERSIONS_CUT_AT = 1000;
/** A version may not be made while the version modules number more than this. */
export const MAX_VERSION_MODULE_COUNT = 900;
/** The page shows this many versions besides the first at most. */
export const MAX_VERSION_RECORDS = 32;
/** How many versions a film may have, the first counted, unless a setting says otherwise. */
export const DEFAULT_MOST_VERSIONS: number = VERSION_SETTINGS.most;
export const MIN_MOST_VERSIONS = 2;
export const MAX_MOST_VERSIONS = 32;
/** Code or edits of a version that has no record are dropped this long after the page first sees them. */
export const ORPHAN_VERSION_WAIT_MS = 30_000;

export const isVersionId = (value: unknown): value is string => typeof value === 'string' && VERSION_ID_PATTERN.test(value);

/** How many versions a film may have, the setting clamped to 2…32. */
export function mostVersions(setting: unknown): number {
  if (typeof setting !== 'number' || !Number.isFinite(setting)) return DEFAULT_MOST_VERSIONS;
  return Math.min(MAX_MOST_VERSIONS, Math.max(MIN_MOST_VERSIONS, Math.round(setting)));
}

/** A version's name as shown: hidden characters as spaces, runs of space as one, trimmed, 48 characters at most. */
export function cleanVersionName(name: unknown): string {
  if (typeof name !== 'string') return '';
  const flat = name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(flat).slice(0, MAX_CHAPTER_LABEL_CHARS).join('').trim();
}

export interface VersionRecord {
  id: string;
  name: string;
  /** Its place in the strip; the first version is 1. */
  n: number;
}

/** `<version id>.<module>` split at its first dot, or `null`. */
export function splitVersionDocId(docId: string): { version: string; name: string } | null {
  const match = /^([^.]+)\.(.*)$/s.exec(docId);
  if (match === null || !isVersionId(match[1])) return null;
  return { version: match[1]!, name: match[2]! };
}

const byRecord = (a: VersionRecord, b: VersionRecord): number => a.n - b.n || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The documents of one collection as the page reads them: by id, the first {@link VERSIONS_CUT_AT}. */
function readWindow(documents: FilmDocumentMap, collection: string): { entries: Array<[string, JsonObject]>; cut: boolean } {
  const prefix = `${collection}/`;
  const all: Array<[string, JsonObject]> = [];
  for (const [path, data] of documents) {
    if (!path.startsWith(prefix)) continue;
    const id = path.slice(prefix.length);
    if (id !== '' && !id.includes('/')) all.push([id, data]);
  }
  all.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return { entries: all.slice(0, VERSIONS_CUT_AT), cut: all.length >= VERSIONS_CUT_AT };
}

/** A record's text without its top-level `about` (the page's note to the agent, which a version's copy leaves out). */
export function withoutAbout(text: string): string {
  if (!text.includes('about')) return text;
  const parsed = parseJsonRecord(text, Number.MAX_SAFE_INTEGER);
  if (parsed === null || !Object.hasOwn(parsed, 'about')) return text;
  const { about: _about, ...rest } = parsed;
  return JSON.stringify(rest);
}

const isRecordModule = (name: string): boolean => isPageOnlyRecord(name) || isPageOnlyRecord(modulePartOf(name)?.base ?? '');

/** What the page knows of a film's other versions. */
export interface FilmVersions {
  /** In strip order (by `n`, then id), {@link MAX_VERSION_RECORDS} at most. */
  records: VersionRecord[];
  /** Each recorded version's module documents, by module name (records of hand edits left out). */
  modules: Map<string, Map<string, JsonObject>>;
  /** Each version's records of hand edits, by record name (`about` left out). */
  edits: Map<string, Map<string, JsonObject>>;
  /** A version collection holds {@link VERSIONS_CUT_AT} documents or more: the page reads only the first. */
  cut: boolean;
  /** More records than the page shows. */
  unread: boolean;
  /** Ids with code or edits but no record: what a deleted version left, or a version the agent is still recording. */
  strays: string[];
  /** Every id seen anywhere (records, code, edits): never given to a new version. */
  used: Set<string>;
  /** `film/versions` is set. */
  marked: boolean;
}

export function readFilmVersions(documents: FilmDocumentMap): FilmVersions {
  const records: VersionRecord[] = [];
  const recordWindow = readWindow(documents, VERSIONS_COLLECTION);
  const recorded = new Set<string>();
  for (const [id, data] of recordWindow.entries) {
    recorded.add(id);
    if (!isVersionId(id) || data.v !== 1) continue;
    records.push({ id, name: cleanVersionName(data.name), n: typeof data.n === 'number' && Number.isFinite(data.n) ? data.n : 0 });
  }
  records.sort(byRecord);
  const unread = records.length > MAX_VERSION_RECORDS;
  records.splice(MAX_VERSION_RECORDS);
  const shown = new Set(records.map((record) => record.id));
  const used = new Set<string>([...recorded].filter(isVersionId));
  const modules = new Map<string, Map<string, JsonObject>>();
  const strays = new Set<string>();
  const moduleWindow = readWindow(documents, VERSION_MODULES_COLLECTION);
  for (const [docId, data] of moduleWindow.entries) {
    const at = splitVersionDocId(docId);
    if (at === null) continue;
    used.add(at.version);
    if (!recorded.has(at.version)) strays.add(at.version);
    if (isRecordModule(at.name) || typeof data.text !== 'string' || !shown.has(at.version)) continue;
    const list = modules.get(at.version) ?? new Map<string, JsonObject>();
    list.set(at.name, data);
    modules.set(at.version, list);
  }
  const edits = new Map<string, Map<string, JsonObject>>();
  const editWindow = readWindow(documents, VERSION_EDITS_COLLECTION);
  for (const [docId, data] of editWindow.entries) {
    const at = splitVersionDocId(docId);
    if (at === null) continue;
    used.add(at.version);
    if (!recorded.has(at.version)) strays.add(at.version);
    if (!isPageOnlyRecord(at.name) || typeof data.text !== 'string') continue;
    const list = edits.get(at.version) ?? new Map<string, JsonObject>();
    list.set(at.name, { ...data, text: withoutAbout(data.text) });
    edits.set(at.version, list);
  }
  const cut = recordWindow.cut || moduleWindow.cut || editWindow.cut;
  return {
    records,
    modules,
    edits,
    cut,
    unread,
    strays: cut ? [] : [...strays].sort(),
    used,
    marked: documents.has(FILM_VERSIONS_PATH),
  };
}

const hasScenes = (names: Iterable<string>): boolean => {
  for (const name of names) if (name === SCENES_MODULE || modulePartOf(name)?.base === SCENES_MODULE) return true;
  return false;
};

/** A version's own module document as the film's would be: the version's mark `of` left out. */
function asFilmModule(data: JsonObject): JsonObject {
  const { of: _of, ...rest } = data;
  return rest;
}

/**
 * The documents version `id` plays, as the film's: `film/meta` and `assets/*` of the film, its own modules and records
 * of hand edits as `modules/*` (the film's fetched fonts when it has none of its own), and the fixed script once its
 * scenes are in. `null` (or an id with no record) is the film itself.
 */
export function versionFilmDocuments(documents: FilmDocumentMap, id: string | null, versions: FilmVersions = readFilmVersions(documents)): Map<string, JsonObject> {
  if (id === null || !versions.records.some((record) => record.id === id)) {
    const film = new Map<string, JsonObject>();
    for (const [path, data] of documents) if (isFilmPath(path)) film.set(path, data);
    return film;
  }
  const out = new Map<string, JsonObject>();
  for (const [path, data] of documents) if (path === FILM_META_PATH || path.startsWith(`${ASSETS_COLLECTION}/`)) out.set(path, data);
  const own = versions.modules.get(id) ?? new Map<string, JsonObject>();
  const edits = versions.edits.get(id) ?? new Map<string, JsonObject>();
  for (const [name, data] of edits) out.set(`${MODULES_COLLECTION}/${name}`, asFilmModule(data));
  if (!edits.has(FETCHED_FONTS_MODULE)) {
    const fonts = documents.get(`${MODULES_COLLECTION}/${FETCHED_FONTS_MODULE}`);
    if (fonts !== undefined) out.set(`${MODULES_COLLECTION}/${FETCHED_FONTS_MODULE}`, fonts);
  }
  for (const [name, data] of own) out.set(`${MODULES_COLLECTION}/${name}`, asFilmModule(data));
  if (hasScenes(own.keys())) out.set(FILM_SCRIPT_PATH, { code: VERSION_SCRIPT });
  return out;
}

const isFilmPath = (path: string): boolean =>
  (path.startsWith(`${FILM_COLLECTION}/`) && path !== FILM_VERSIONS_PATH) || path.startsWith(`${MODULES_COLLECTION}/`) || path.startsWith(`${ASSETS_COLLECTION}/`);

/**
 * Where a write the page makes to version `id`'s film (`modules/<name>`, `film/meta`, `assets/<name>`) goes in the
 * store: a record of hand edits to `version-edits/<id>.<record>`, any other module to `version-modules/<id>.<module>`,
 * the title and uploads where they are. `null`: the version's script, which is fixed and never written.
 */
export function versionWritePath(id: string, path: string): string | null {
  if (path === FILM_SCRIPT_PATH) return null;
  if (!path.startsWith(`${MODULES_COLLECTION}/`)) return path;
  const name = path.slice(MODULES_COLLECTION.length + 1);
  return isPageOnlyRecord(name) ? `${VERSION_EDITS_COLLECTION}/${id}.${name}` : `${VERSION_MODULES_COLLECTION}/${id}.${name}`;
}

/** The writes the page's change to version `id`'s film makes in the store (`null` deletes). */
export function routeVersionWrites(id: string, changes: ReadonlyMap<string, JsonObject | null>): Map<string, JsonObject | null> {
  const routed: Array<[string, JsonObject | null]> = [...changes].flatMap(([path, data]): Array<[string, JsonObject | null]> => {
    const stored = versionWritePath(id, path);
    if (stored === null) return [];
    const kept = stored !== path && data !== null ? { ...data, of: id } : data;
    return [[stored, kept]];
  });
  const out = new Map(routed);
  return out;
}

/** Why a version can't be made now: `most` (as many as the film may have), `size` (the store is too full). */
export type VersionBlock = 'most' | 'size';

export function versionCreateBlock(documents: FilmDocumentMap, versions: FilmVersions, most: number): VersionBlock | null {
  if (versions.records.length + 1 >= most || versions.unread) return 'most';
  let count = 0;
  let bytes = 0;
  for (const [path, data] of documents)
    if (path.startsWith(`${VERSION_MODULES_COLLECTION}/`)) {
      count++;
      bytes += storeBytes(data);
    }
  // A new version copies the film's modules, so they count as if already among the versions'.
  let filmCount = 0;
  let filmBytes = 0;
  for (const [path, data] of documents)
    if (path.startsWith(`${MODULES_COLLECTION}/`)) {
      filmCount++;
      filmBytes += storeBytes(data);
    }
  return count + filmCount > MAX_VERSION_MODULE_COUNT || bytes + filmBytes > collectionBudget(VERSION_MODULES_COLLECTION) ? 'size' : null;
}

/** An id for a new version: `v` and six base-36 digits, never one used before. */
export function newVersionId(versions: Pick<FilmVersions, 'used' | 'records'>, random: () => number = Math.random): string {
  for (;;) {
    const id = `v${Math.floor(random() * 36 ** 6)
      .toString(36)
      .padStart(6, '0')}`;
    if (!versions.used.has(id) && !versions.records.some((record) => record.id === id)) return id;
  }
}

/** Why version `id` can't be copied: `files` (the store is read cut short), `older` (a film with its own script), `making` (no scenes yet). */
export type VersionSourceRefusal = 'files' | 'older' | 'making';

export interface VersionSource {
  modules: Map<string, JsonObject>;
  edits: Map<string, JsonObject>;
}

/** What a Duplicate of version `id` (`null`: the first) copies, or why it can't. */
export function versionSource(documents: FilmDocumentMap, versions: FilmVersions, id: string | null): VersionSource | VersionSourceRefusal {
  if (id === null) {
    const modules = new Map<string, JsonObject>();
    const edits = new Map<string, JsonObject>();
    for (const [path, data] of documents) {
      if (!path.startsWith(`${MODULES_COLLECTION}/`)) continue;
      const name = path.slice(MODULES_COLLECTION.length + 1);
      if (isPageOnlyRecord(name)) edits.set(name, typeof data.text === 'string' ? { ...data, text: withoutAbout(data.text) } : data);
      else if (!isRecordModule(name)) modules.set(name, data);
    }
    if (modules.size + edits.size > MAX_MODULES) return 'files';
    const script = documents.get(FILM_SCRIPT_PATH)?.code;
    const code = typeof script === 'string' ? script.trim() : '';
    if (code !== '' && code !== VERSION_SCRIPT) return 'older';
    return hasScenes(modules.keys()) ? { modules, edits } : 'making';
  }
  if (versions.cut) return 'files';
  const modules = versions.modules.get(id);
  if (!versions.records.some((record) => record.id === id) || modules === undefined || !hasScenes(modules.keys())) return 'making';
  return { modules: new Map([...modules].map(([name, data]) => [name, asFilmModule(data)])), edits: new Map(versions.edits.get(id) ?? []) };
}

/** The documents of a new version `id` named `name`, copied from `source`, placed after the others; `film/versions` set. */
export function addVersionWrites(versions: FilmVersions, id: string, name: string, source: VersionSource): Map<string, JsonObject> {
  const n = Math.max(1, ...versions.records.map((record) => record.n)) + 1;
  const out = new Map<string, JsonObject>();
  if (!versions.marked) out.set(FILM_VERSIONS_PATH, { v: 1 });
  for (const [module, data] of source.modules) out.set(`${VERSION_MODULES_COLLECTION}/${id}.${module}`, { ...data, of: id });
  for (const [record, data] of source.edits) out.set(`${VERSION_EDITS_COLLECTION}/${id}.${record}`, { ...data, of: id });
  out.set(`${VERSIONS_COLLECTION}/${id}`, { v: 1, name: cleanVersionName(name), n });
  return out;
}

/** Every stored document of version `id`: its record, code and records of hand edits. */
export function versionDocuments(documents: FilmDocumentMap, id: string): Map<string, JsonObject> {
  const out = new Map<string, JsonObject>();
  const record = `${VERSIONS_COLLECTION}/${id}`;
  for (const [path, data] of documents)
    if (path === record || path.startsWith(`${VERSION_MODULES_COLLECTION}/${id}.`) || path.startsWith(`${VERSION_EDITS_COLLECTION}/${id}.`)) out.set(path, data);
  return out;
}

/** Deleting version `id`: its documents gone, and `film/versions` with them when no other version is left. */
export function deleteVersionWrites(documents: FilmDocumentMap, versions: FilmVersions, id: string): Map<string, null> {
  const out = new Map<string, null>();
  for (const path of versionDocuments(documents, id).keys()) out.set(path, null);
  if (versions.marked && !versions.records.some((record) => record.id !== id)) out.set(FILM_VERSIONS_PATH, null);
  return out;
}

/** Renaming version `id`: its record with the new name; `null` when it has no record or the name is empty. */
export function renameVersionWrite(documents: FilmDocumentMap, id: string, name: string): [string, JsonObject] | null {
  const path = `${VERSIONS_COLLECTION}/${id}`;
  const record = documents.get(path);
  const clean = cleanVersionName(name);
  if (record === undefined || clean === '') return null;
  return [path, { ...record, name: clean }];
}

/** The stores' writes that drop versions with no record (`ids`), once they have waited long enough. */
export function dropStrayWrites(documents: FilmDocumentMap, ids: readonly string[]): Map<string, null> {
  const out = new Map<string, null>();
  for (const id of ids) for (const path of versionDocuments(documents, id).keys()) out.set(path, null);
  return out;
}

/** The record named `Copy of …` a Duplicate gets. */
export const copyName = (name: string): string => cleanVersionName(`Copy of ${name}`);

/** Whether a store write would be refused (a document over the size, or a collection grown past its budget); the reason. */
export function versionWriteRefusal(documents: FilmDocumentMap, changes: ReadonlyMap<string, JsonObject | null>): string | null {
  for (const [path, data] of changes) if (data !== null && !isPlainObject(data)) return `${path} is not a document`;
  return storeWriteRefusal(documents, changes);
}
