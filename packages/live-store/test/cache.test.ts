/**
 * `localStorageCache`: the saved copy of a document set kept on the device.
 *
 * Every way this can fail is meant to end in "no copy" rather than in an error: a private window, blocked site data, a
 * full quota, half-written JSON, or a copy too large to keep. The only thing it promises is that what comes back is a
 * list of documents, and what went in comes back.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { localStorageCache } from '../src/cache.ts';
import type { SyncDocument } from '../src/transport.ts';

/** Storage as a browser without it looks: the property is simply there and missing. */
interface FakeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEY = 'open-artifact.test';

/** What the cache reads and writes, with every call kept for the assertions about removal. */
class RecordingStorage implements FakeStorage {
  readonly written = new Map<string, string>();
  readonly removed: string[] = [];
  readonly read: string[] = [];
  private readonly stored: string | null;
  private readonly behaviour: { getThrows?: boolean; setThrows?: boolean };

  constructor(stored: string | null = null, behaviour: { getThrows?: boolean; setThrows?: boolean } = {}) {
    this.stored = stored;
    this.behaviour = behaviour;
  }

  getItem(key: string): string | null {
    this.read.push(key);
    if (this.behaviour.getThrows) throw new DOMException('blocked', 'SecurityError');
    return this.written.get(key) ?? this.stored;
  }

  setItem(key: string, value: string): void {
    if (this.behaviour.setThrows) throw new DOMException('quota', 'QuotaExceededError');
    this.written.set(key, value);
  }

  removeItem(key: string): void {
    this.removed.push(key);
    this.written.delete(key);
  }
}

const storage = (fake: FakeStorage | undefined): void => {
  (globalThis as { localStorage?: FakeStorage }).localStorage = fake;
};

afterEach(() => {
  storage(undefined);
});

const document = (path: string, data: Record<string, unknown> = { n: 1 }): SyncDocument => ({ path, data });

describe('a saved copy on the device', () => {
  it('comes back as the documents that went in', () => {
    const fake = new RecordingStorage();
    storage(fake);
    const cache = localStorageCache(KEY);
    const documents = [document('board/meta', { title: 'One' }), document('elements/a1', { x: 1, y: 2 })];
    cache.write(documents);
    assert.deepEqual(cache.read(), documents);
    assert.equal(fake.written.has(KEY), true, 'kept under its own key');
  });

  it('is nothing yet when the key was never written', () => {
    storage(new RecordingStorage());
    assert.equal(localStorageCache(KEY).read(), undefined);
  });

  it('is dropped whole when what is stored is not a list', () => {
    storage(new RecordingStorage('{"board/meta":{"title":"One"}}'));
    assert.equal(localStorageCache(KEY).read(), undefined);
  });

  it('keeps only the entries that are documents: a string path and a non-null object of data', () => {
    const stored = JSON.stringify([
      { path: 'board/meta', data: { title: 'One' } },
      { path: 7, data: { title: 'no path' } },
      { path: 'no-data' },
      { path: 'null-data', data: null },
      { path: 'string-data', data: 'text' },
      null,
      'a string',
      42,
    ]);
    storage(new RecordingStorage(stored));
    assert.deepEqual(localStorageCache(KEY).read(), [{ path: 'board/meta', data: { title: 'One' } }]);
  });

  it('is nothing at all when no entry is a document', () => {
    storage(new RecordingStorage(JSON.stringify([{ path: 1 }, null, { data: {} }])));
    assert.equal(localStorageCache(KEY).read(), undefined, 'an empty list would read as "there is a copy"');
  });

  it('is nothing when the text is not JSON', () => {
    storage(new RecordingStorage('{"board/meta":'));
    assert.equal(localStorageCache(KEY).read(), undefined);
  });
});

describe('storage that cannot serve', () => {
  it('reads as no copy when the browser has none', () => {
    storage(undefined);
    const cache = localStorageCache(KEY);
    assert.equal(cache.read(), undefined);
    assert.doesNotThrow(() => cache.write([document('board/meta')]));
  });

  it('reads as no copy when reading throws', () => {
    storage(new RecordingStorage(null, { getThrows: true }));
    assert.equal(localStorageCache(KEY).read(), undefined);
  });

  it('writes as no copy when writing throws, without failing the caller', () => {
    storage(new RecordingStorage(null, { setThrows: true }));
    assert.doesNotThrow(() => localStorageCache(KEY).write?.([document('board/meta')]));
    assert.equal(localStorageCache(KEY).read(), undefined);
  });
});

describe('a copy larger than the limit', () => {
  it('is removed rather than left stale', () => {
    const fake = new RecordingStorage();
    storage(fake);
    const cache = localStorageCache(KEY, 40);
    cache.write([document('board/meta', { title: 'long enough to go over the limit' })]);
    assert.deepEqual(fake.removed, [KEY]);
    assert.equal(cache.read(), undefined, 'the older copy is gone too, not kept beside the new one');
  });

  it('is kept while it fits, and the limit is the count of characters', () => {
    const fake = new RecordingStorage();
    storage(fake);
    const documents = [document('board/meta')];
    const exact = JSON.stringify(documents).length;
    localStorageCache(KEY, exact).write(documents);
    assert.deepEqual(fake.removed, [], 'exactly at the limit still fits');
    assert.deepEqual(localStorageCache(KEY, exact).read(), documents);

    localStorageCache(KEY, exact - 1).write(documents);
    assert.deepEqual(fake.removed, [KEY], 'one character over is over');
  });

  it('is replaced by a smaller copy written afterwards', () => {
    const fake = new RecordingStorage();
    storage(fake);
    const cache = localStorageCache(KEY, 40);
    cache.write([document('a', { padding: 'x'.repeat(80) })]);
    cache.write([document('b')]);
    assert.deepEqual(cache.read(), [document('b')], 'a write that fits wins over the one that did not');
  });
});
