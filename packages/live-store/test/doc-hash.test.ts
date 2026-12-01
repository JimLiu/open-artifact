/**
 * The hash a write is made conditional on: the SHA-256 of a document's data as compact JSON.
 *
 * The value only matters if it is the same one the store computes (`docSha256` on the server, an agent's tools), so
 * every assertion here is against Node's own SHA-256 rather than a value this file could drift into agreeing with.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { documentSha256, sha256Hex } from '../src/doc-hash.ts';

/** Node's SHA-256 of the same bytes: the value the server and the tools give. */
const reference = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** Bytes that vary, so a wrong block ordering cannot pass by repeating one value. */
const bytesOf = (length: number): Uint8Array => Uint8Array.from({ length }, (_, i) => (i * 37 + 11) & 0xff);

describe('a document hash', () => {
  it('is SHA-256, lowercase hex, as every other party computes it', () => {
    assert.equal(sha256Hex(new Uint8Array()), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    assert.equal(sha256Hex(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('agrees with Node on every length where the padding changes', () => {
    // 55/56 and 63/64 are where the length field moves into a block of its own; 119/120 is the same one block later.
    for (const length of [0, 1, 54, 55, 56, 57, 63, 64, 65, 111, 119, 120, 121, 127, 128, 129, 1000, 4096]) {
      assert.equal(sha256Hex(bytesOf(length)), reference(bytesOf(length)), `${length} bytes`);
    }
  });

  it('is the hash of the data as compact JSON, so a page can make a write conditional', () => {
    const data = { x: 1, y: [true, null, 'text'], nested: { n: 2 } };
    const json = new TextEncoder().encode(JSON.stringify(data));
    assert.equal(documentSha256(data), reference(json));
    assert.match(documentSha256(data), /^[0-9a-f]{64}$/, 'a 64-character lowercase hex digest');
  });

  it('follows the text: key order and characters outside ASCII are part of it', () => {
    assert.notEqual(documentSha256({ a: 1, b: 2 }), documentSha256({ b: 2, a: 1 }), 'JSON.stringify is not canonical');
    assert.equal(documentSha256({ title: '星澈' }), reference(new TextEncoder().encode('{"title":"星澈"}')));
    assert.equal(documentSha256({}), reference(new TextEncoder().encode('{}')));
  });

  it('is the same value twice for the same data', () => {
    assert.equal(documentSha256({ a: [1, 2, 3] }), documentSha256({ a: [1, 2, 3] }));
  });
});
