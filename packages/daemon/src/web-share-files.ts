/**
 * What of an artifact folder goes to the share service: the manifest of one revision (the protocol's `share.ts`).
 *
 * The folder as the export archive carries it (`archiveIncludes`, the protocol's mirror of the archive's own rule: no
 * `_agent/`, no temp files or junk), minus the version history (`history/`) and the comments (`comments.json`), and
 * with no dot file at all (`.artifact.json`, `.gitignore` and a Doc's `doc/.sessions.json` included: the service
 * refuses a path step that starts with a dot, and writes what the viewer needs itself). Symbolic links are not
 * followed, as the archive does not follow them.
 *
 * Uploads (`_blobs/<32 hex>`, with their content type in `_blobs/<id>.json`) are listed at the address the page asks
 * for them, `_blob/<id>` ({@link sharedPathOf}). Each file's sha256 is cached by size and modification time, as the
 * Link sync caches its etags.
 */

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import { archiveIncludes, webSharePathKey, webSharePathProblem, type WebShareLeftOut, type WebShareManifestFile } from '@open-artifact/protocol';

/** An upload's id: 32 lowercase hex characters (`/_blob/<id>`). */
const BLOB_ID = /^[0-9a-f]{32}$/;

/** The most paths {@link WebShareLeftOut.unservable} names. */
const UNSERVABLE_KEEP = 50;

/** One file of a revision: the manifest's entry and where its bytes are. */
export interface SharedFile extends WebShareManifestFile {
  /** The file on this computer (absolute). */
  file: string;
}

/** What {@link listSharedFiles} found. */
export interface SharedListing {
  files: SharedFile[];
  bytes: number;
  leftOut: WebShareLeftOut;
}

/** The sha256 cache of one folder: path in the folder -> size, modification time and sha256. */
export type HashCache = Map<string, { size: number; mtimeMs: number; sha256: string }>;

/**
 * Where a file of the folder is served on the content origin, and what its content type is when the path does not say
 * it, or `null` when it is not served at all. `rel` is the path in the folder (forward slashes), already one the
 * archive carries. The one place the folder-to-address mapping lives: an upload `_blobs/<id>` is `_blob/<id>`, with
 * the type from its `<id>.json` (an upload with none is not served, as the type server does not serve it); the
 * metadata files themselves are not served; every other file is at its own path.
 */
export function sharedPathOf(rel: string, root: string): { path: string; content_type?: string } | null {
  if (rel === '_blobs' || rel.startsWith('_blobs/')) {
    const name = rel.slice('_blobs/'.length);
    if (!BLOB_ID.test(name)) return null;
    try {
      const meta = JSON.parse(readFileSync(join(root, '_blobs', `${name}.json`), 'utf8')) as { contentType?: unknown };
      const type = typeof meta?.contentType === 'string' ? meta.contentType.split(';')[0]!.trim().toLowerCase() : '';
      return type ? { path: `_blob/${name}`, content_type: type } : null;
    } catch {
      return null;
    }
  }
  return { path: rel };
}

const sha256Of = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/**
 * The files of one revision of the folder at `root`, sorted by path, and what was left out. `cache` keeps each file's
 * sha256 between calls (a file is hashed again only when its size or time changed); paths no longer there are dropped
 * from it.
 */
export function listSharedFiles(root: string, cache: HashCache = new Map()): SharedListing {
  const leftOut: WebShareLeftOut = { history: 0, comments: false, agent: false, hidden: 0, unservable: [] };
  const found: SharedFile[] = [];
  const seen = new Set<string>();
  const count = (dir: string): number => {
    let n = 0;
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return 0;
    }
    for (const entry of entries) n += entry.isDirectory() ? count(join(dir, entry.name)) : entry.isFile() ? 1 : 0;
    return n;
  };
  const walk = (dir: string, rel: string): void => {
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const path = rel ? `${rel}/${entry.name}` : entry.name;
      const full = join(dir, entry.name);
      if (!rel && entry.name === '_agent') {
        leftOut.agent = true;
        continue;
      }
      if (!rel && entry.name === 'history' && entry.isDirectory()) {
        leftOut.history += count(full);
        continue;
      }
      if (!rel && entry.name === 'comments.json') {
        leftOut.comments = entry.isFile();
        continue;
      }
      // What no export carries, and every dot file (the service refuses a step that starts with a dot).
      if (!archiveIncludes(path) || entry.name.startsWith('.')) {
        leftOut.hidden += entry.isDirectory() ? count(full) : entry.isFile() ? 1 : 0;
        continue;
      }
      if (entry.isDirectory()) {
        walk(full, path);
        continue;
      }
      if (!entry.isFile()) continue;
      const served = sharedPathOf(path, root);
      if (!served) {
        // An upload's metadata, or an upload with none: never served.
        if (!/^_blobs\/[0-9a-f]{32}\.json$/.test(path)) leftOut.hidden++;
        continue;
      }
      const problem = webSharePathProblem(served.path);
      const key = webSharePathKey(served.path);
      if (problem || seen.has(key)) {
        if (leftOut.unservable.length < UNSERVABLE_KEEP) leftOut.unservable.push(path);
        continue;
      }
      let stat;
      try {
        stat = statSync(full);
      } catch {
        continue; // gone meanwhile
      }
      let sha256: string;
      const known = cache.get(path);
      if (known && known.size === stat.size && known.mtimeMs === stat.mtimeMs) sha256 = known.sha256;
      else {
        let bytes: Buffer;
        try {
          bytes = readFileSync(full);
        } catch {
          continue;
        }
        sha256 = sha256Of(bytes);
        cache.set(path, { size: bytes.length, mtimeMs: stat.mtimeMs, sha256 });
      }
      seen.add(key);
      found.push({
        path: served.path,
        ...(served.path !== path ? { source: path } : {}),
        size: cache.get(path)?.size ?? stat.size,
        sha256,
        ...(served.content_type ? { content_type: served.content_type } : {}),
        file: full,
      });
    }
  };
  walk(root, '');
  const kept = new Set(found.map((f) => f.source ?? f.path));
  for (const path of [...cache.keys()]) if (!kept.has(path)) cache.delete(path);
  return { files: found, bytes: found.reduce((sum, f) => sum + f.size, 0), leftOut };
}

/** The manifest entries of a listing (without where the bytes are). */
export function manifestFiles(files: readonly SharedFile[]): WebShareManifestFile[] {
  return files.map(({ file: _file, ...entry }) => entry);
}

/** One digest of a listing's paths and sha256s: equal digests are the same revision. */
export function listingDigest(files: readonly WebShareManifestFile[]): string {
  const hash = createHash('sha256');
  for (const f of files) hash.update(`${f.path}\u0000${f.sha256}\u0000${f.content_type ?? ''}\n`);
  return hash.digest('hex');
}

/** A file's bytes now, and their sha256 (to check they are still what the manifest said). */
export function readShared(file: SharedFile): { bytes: Uint8Array; sha256: string } {
  const bytes = readFileSync(file.file);
  return { bytes, sha256: sha256Of(bytes) };
}
