import { tempDir } from './helpers.ts';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { copyTree } from '../src/copy-tree.ts';

/** A link to `target` that needs no elevated mode: a junction on Windows, a symbolic link elsewhere. */
function linkTo(target: string, at: string): void {
  symlinkSync(target, at, process.platform === 'win32' ? 'junction' : 'dir');
}

test('copyTree: a folder comes over with everything under it, and a filter leaves paths out', () => {
  const from = tempDir('open-artifact-copy-');
  mkdirSync(join(from, 'pages', 'empty'), { recursive: true });
  writeFileSync(join(from, 'index.html'), '<!doctype html>');
  writeFileSync(join(from, 'pages', 'one.txt'), 'one');
  writeFileSync(join(from, '.hidden'), 'never copied');
  const to = join(tempDir('open-artifact-copy-'), 'copy');
  copyTree(from, to, { filter: (source) => !basename(source).startsWith('.') });
  assert.equal(readFileSync(join(to, 'index.html'), 'utf8'), '<!doctype html>');
  assert.equal(readFileSync(join(to, 'pages', 'one.txt'), 'utf8'), 'one');
  assert.ok(existsSync(join(to, 'pages', 'empty')), 'an empty folder comes over too');
  assert.equal(existsSync(join(to, '.hidden')), false, 'the filter leaves the hidden file out');
});

test('copyTree: a link is copied as a link, or as what it points to', (t) => {
  const from = tempDir('open-artifact-copy-link-');
  mkdirSync(join(from, 'documents'));
  writeFileSync(join(from, 'documents', 'note.txt'), 'note');
  try {
    linkTo(join(from, 'documents'), join(from, 'current'));
  } catch (error) {
    // A symbolic link on Windows without Developer Mode; a junction needs neither mode nor administrator.
    t.skip(`this platform cannot make a link: ${(error as Error).message}`);
    return;
  }
  const kept = join(tempDir('open-artifact-copy-link-'), 'kept');
  copyTree(from, kept);
  assert.ok(lstatSync(join(kept, 'current')).isSymbolicLink(), 'the copy holds a link, not a second copy of the folder');
  assert.equal(readFileSync(join(kept, 'current', 'note.txt'), 'utf8'), 'note');
  const followed = join(tempDir('open-artifact-copy-link-'), 'followed');
  copyTree(from, followed, { dereference: true });
  assert.equal(lstatSync(join(followed, 'current')).isSymbolicLink(), false, 'dereference copies what the link points to');
  assert.ok(statSync(join(followed, 'current')).isDirectory());
  assert.equal(readFileSync(join(followed, 'current', 'note.txt'), 'utf8'), 'note');
});

test('copyTree: a file keeps its mode', { skip: process.platform === 'win32' ? 'Windows has no POSIX mode bit to keep' : false }, () => {
  const from = tempDir('open-artifact-copy-mode-');
  writeFileSync(join(from, 'run.sh'), '#!/bin/sh\n');
  chmodSync(join(from, 'run.sh'), 0o755);
  const to = join(tempDir('open-artifact-copy-mode-'), 'copy');
  copyTree(from, to);
  assert.equal(statSync(join(to, 'run.sh')).mode & 0o777, 0o755);
});

test('copyTree: a folder outside ASCII comes over, which is what a Windows profile folder is', () => {
  // `fs.cpSync` answers `EIO, Access is denied` for a destination like this one, and ends the process when the source
  // is the one outside ASCII (nodejs/node#61878, Node 22 and 24). The person's artifacts live under their profile,
  // which on Windows is often `C:\Users\<a name outside ASCII>`.
  const from = tempDir('open-artifact-copy-副本-');
  mkdirSync(join(from, '图片'), { recursive: true });
  writeFileSync(join(from, '图片', '封面.png'), 'png');
  writeFileSync(join(from, 'index.html'), '<!doctype html>');
  const to = join(tempDir('open-artifact-copy-副本-'), '副本');
  copyTree(from, to);
  assert.equal(readFileSync(join(to, 'index.html'), 'utf8'), '<!doctype html>');
  assert.equal(readFileSync(join(to, '图片', '封面.png'), 'utf8'), 'png');
});
