/**
 * What of an artifact folder goes to the share service (`web-share-files.ts`): the export archive's files minus the
 * version history, the comments, the agent channel and every dot file; uploads listed at `_blob/<id>` with their
 * content type; names the service refuses left out and named; sha256s cached by size and time. And the protocol's path
 * rules and viewer choice (`share.ts`).
 */

import { tempDir } from './helpers.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { webSharePathKey, webSharePathProblem, webShareViewerFor } from '@open-artifact/protocol';
import { listSharedFiles, listingDigest, manifestFiles, sharedPathOf, type HashCache } from '../src/web-share-files.ts';

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const BLOB = '0123456789abcdef0123456789abcdef';

function folder(files: Record<string, string>): string {
  const root = tempDir('open-artifact-share-files-');
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

test('the manifest: the folder as an export carries it, minus history, comments, _agent and dot files', () => {
  const root = folder({
    '.artifact.json': '{"type":"slides"}',
    '.gitignore': 'x',
    'project/deck.json': '{"slides":[]}',
    'project/.hidden.json': '{}',
    'history/2026-01-01.json': '{}',
    'history/2026-01-02.json': '{}',
    'comments.json': '[]',
    '_agent/inbox.json': '{}',
    'doc/.sessions.json': '{}',
    'doc/index.md': '# Hi',
    'assets/logo.svg': '<svg/>',
    [`_blobs/${BLOB}`]: 'PNGBYTES',
    [`_blobs/${BLOB}.json`]: JSON.stringify({ contentType: 'Image/PNG; charset=binary', sizeBytes: 8 }),
    '_blobs/fedcba9876543210fedcba9876543210': 'no meta',
  });
  const listing = listSharedFiles(root);
  const paths = listing.files.map((f) => f.path);
  assert.deepEqual(paths, [`_blob/${BLOB}`, 'assets/logo.svg', 'doc/index.md', 'project/deck.json']);
  const blob = listing.files.find((f) => f.path === `_blob/${BLOB}`)!;
  assert.equal(blob.source, `_blobs/${BLOB}`);
  assert.equal(blob.content_type, 'image/png');
  assert.equal(blob.sha256, sha('PNGBYTES'));
  assert.equal(blob.size, 8);
  const deck = listing.files.find((f) => f.path === 'project/deck.json')!;
  assert.equal(deck.source, undefined, 'a file served at its own path names no source');
  assert.equal(deck.content_type, undefined);
  assert.equal(listing.bytes, listing.files.reduce((n, f) => n + f.size, 0));
  assert.equal(listing.leftOut.history, 2);
  assert.equal(listing.leftOut.comments, true);
  assert.equal(listing.leftOut.agent, true);
  // .artifact.json, .gitignore, project/.hidden.json, doc/.sessions.json and the upload with no metadata.
  assert.equal(listing.leftOut.hidden, 5);
  assert.deepEqual(listing.leftOut.unservable, []);
  // The manifest entries carry no path on this computer.
  for (const entry of manifestFiles(listing.files)) assert.equal('file' in entry, false);
});

test('sharedPathOf is the one folder-to-address mapping', () => {
  const root = folder({ [`_blobs/${BLOB}.json`]: JSON.stringify({ contentType: 'font/woff2' }) });
  assert.deepEqual(sharedPathOf(`_blobs/${BLOB}`, root), { path: `_blob/${BLOB}`, content_type: 'font/woff2' });
  assert.equal(sharedPathOf('_blobs/not-an-id', root), null);
  assert.equal(sharedPathOf(`_blobs/${BLOB}.json`, root), null);
  assert.equal(sharedPathOf('_blobs/ffffffffffffffffffffffffffffffff', root), null, 'an upload with no metadata is not served');
  assert.deepEqual(sharedPathOf('project/deck.json', root), { path: 'project/deck.json' });
});

test('names the web cannot serve are left out and named: reserved folders, and two files at one address', () => {
  // A folder `_blob/<id>` of the artifact's own and the upload `_blobs/<id>` would both be served at `_blob/<id>`
  // (two names that differ only in case collide the same way, on a disk that can hold both).
  const root = folder({
    '_share/og.png': 'x',
    '_oa/x.js': 'x',
    [`_blob/${BLOB}`]: 'mine',
    [`_blobs/${BLOB}`]: 'upload',
    [`_blobs/${BLOB}.json`]: JSON.stringify({ contentType: 'image/png' }),
    'ok.txt': 'ok',
  });
  const listing = listSharedFiles(root);
  assert.deepEqual(
    listing.files.map((f) => [f.path, f.source ?? null]),
    [
      [`_blob/${BLOB}`, null],
      ['ok.txt', null],
    ],
  );
  assert.deepEqual([...listing.leftOut.unservable].sort(), [`_blobs/${BLOB}`, '_oa/x.js', '_share/og.png']);
});

test('the sha256 cache: a file is hashed again only when its size or time changed; gone files leave it', () => {
  const root = folder({ 'a.txt': 'one', 'b.txt': 'two' });
  const cache: HashCache = new Map();
  const first = listSharedFiles(root, cache);
  assert.equal(cache.size, 2);
  // A cached sha256 is trusted while size and time are unchanged (proof it is not hashed again).
  cache.set('a.txt', { ...cache.get('a.txt')!, sha256: 'f'.repeat(64) });
  assert.equal(listSharedFiles(root, cache).files[0]!.sha256, 'f'.repeat(64));
  // A change of time (same size) is read again.
  writeFileSync(join(root, 'a.txt'), 'uno');
  utimesSync(join(root, 'a.txt'), new Date(), new Date(Date.now() + 5000));
  const again = listSharedFiles(root, cache);
  assert.equal(again.files[0]!.sha256, sha('uno'));
  assert.notEqual(listingDigest(again.files), listingDigest(first.files));
  assert.equal(listingDigest(listSharedFiles(root, cache).files), listingDigest(again.files), 'the same files, the same digest');
  rmSync(join(root, 'b.txt'));
  listSharedFiles(root, cache);
  assert.deepEqual([...cache.keys()], ['a.txt']);
});

test('the path rules and the viewer choice of the protocol', () => {
  for (const ok of ['index.html', 'project/deck.json', `_blob/${BLOB}`, 'é/ü.txt', 'a'.repeat(512)]) assert.equal(webSharePathProblem(ok), null, ok);
  for (const bad of ['', '/a', 'a/', 'a//b', './a', 'a/../b', '.git/x', 'a/.env', 'a\\b', 'a\u0001b', '_oa/x', '_SHARE/x', 'a'.repeat(513), 'é'.repeat(257)]) {
    assert.notEqual(webSharePathProblem(bad), null, JSON.stringify(bad));
  }
  assert.equal(webSharePathKey('Café.TXT'), webSharePathKey('café.txt'));
  assert.equal(webShareViewerFor('0.21.0', ['0.20.0', '0.21.2', '0.22.0']), '0.21.2');
  assert.equal(webShareViewerFor('0.21.2', ['0.21.2']), '0.21.2');
  assert.equal(webShareViewerFor('0.23.0', ['0.20.0', '0.22.0']), null);
  assert.equal(webShareViewerFor('0.22.0-beta.1', ['0.22.0']), '0.22.0');
});
