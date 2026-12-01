/**
 * The JSON helpers the engine, the codecs and history share: canonical comparison, RFC 7396 merge patches (a `null`
 * deletes), the depth and byte measures a document is checked against, and the `__proto__` guard every one of them
 * carries.
 */

import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';
import {
  applyJsonMergePatch,
  canonicalValuesEqual,
  cloneJson,
  composeMergePatches,
  countMergePatchTombstones,
  createJsonMergePatch,
  deepMerge,
  escapedJsonByteLength,
  isMergePatchSubset,
  isPlainRecord,
  jsonValueDepth,
  mergeCompatibleRecords,
  removeNullMergePatchFields,
  stableStringify,
} from '../src/json.ts';

/** An object with `__proto__` as its own key, which a plain literal cannot express. */
const ownProtoKey = (): Record<string, unknown> => JSON.parse('{"__proto__":{"polluted":"yes"}}') as Record<string, unknown>;

describe('a JSON value, compared canonically', () => {
  it('is the same JSON whatever order the keys were written in', () => {
    assert.equal(stableStringify({ b: 1, a: { d: 2, c: 3 } }), stableStringify({ a: { c: 3, d: 2 }, b: 1 }));
    assert.equal(canonicalValuesEqual({ b: 1, a: 2 }, { a: 2, b: 1 }), true);
    assert.equal(canonicalValuesEqual({ a: { y: 1, x: 2 } }, { a: { x: 2, y: 1 } }), true);
  });

  it('is a different JSON when a list kept its order, or a value its type', () => {
    assert.equal(canonicalValuesEqual([1, 2], [2, 1]), false, 'a list is ordered');
    assert.equal(canonicalValuesEqual({ a: 1 }, { a: '1' }), false);
    assert.equal(canonicalValuesEqual({ a: 1 }, { a: 1, b: 2 }), false);
    assert.equal(canonicalValuesEqual(null, null), true);
    assert.equal(canonicalValuesEqual(1, 1), true);
  });
});

describe('a plain record', () => {
  it('is an object and nothing else', () => {
    assert.equal(isPlainRecord({}), true);
    assert.equal(isPlainRecord({ a: 1 }), true);
    assert.equal(isPlainRecord([]), false, 'a list is not a record');
    assert.equal(isPlainRecord(null), false);
    assert.equal(isPlainRecord('a'), false);
    assert.equal(isPlainRecord(0), false);
  });
});

describe('a merge patch (RFC 7396)', () => {
  it('is the target itself when there was nothing before', () => {
    const target = { a: 1 };
    assert.equal(createJsonMergePatch(undefined, target), target, 'nothing to diff against: the whole record is the patch');
  });

  it('is nothing when the two records are the same JSON', () => {
    assert.equal(createJsonMergePatch({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1 }), null);
    assert.equal(createJsonMergePatch({ a: [1, 2] }, { a: [1, 2] }), null, 'a list compared by its contents');
    assert.equal(createJsonMergePatch({ a: 1 }, { a: 1, b: 2 }) !== null, true);
  });

  it('names what changed, deletes with null, and replaces a list whole', () => {
    assert.deepEqual(createJsonMergePatch({ a: 1 }, { a: 2 }), { a: 2 });
    assert.deepEqual(createJsonMergePatch({ a: 1, b: 2 }, { a: 1 }), { b: null });
    assert.deepEqual(createJsonMergePatch({ a: { b: 1, c: 2 } }, { a: { b: 1, c: 3 } }), { a: { c: 3 } });
    assert.deepEqual(createJsonMergePatch({ a: [1, 2] }, { a: [1, 2, 3] }), { a: [1, 2, 3] });
  });

  it('sets a field, deletes on null, and recurses into an object it meets', () => {
    assert.deepEqual(applyJsonMergePatch(undefined, { a: { b: 1 } }), { a: { b: 1 } }, 'an absent document starts empty');
    assert.deepEqual(applyJsonMergePatch({ a: 1, b: 2 }, { a: null }), { b: 2 });
    assert.deepEqual(applyJsonMergePatch({ a: { b: 1, c: 3 } }, { a: { b: 2 } }), { a: { b: 2, c: 3 } });
    assert.deepEqual(applyJsonMergePatch({ a: 5 }, { a: { b: 1 } }), { a: { b: 1 } }, 'a scalar gives way to an object');
    assert.deepEqual(applyJsonMergePatch({ a: 1 }, { b: undefined }), { a: 1 }, 'undefined names no change');
    assert.deepEqual(applyJsonMergePatch({ a: 1, b: 2 }, { a: null, b: null }), {});
  });

  it('round-trips: the patch turns the old record into the new one', () => {
    const from = { kept: 1, changed: { a: 1, b: 2 }, dropped: 'x', list: [1] };
    const to = { kept: 1, changed: { a: 9, b: 2 }, list: [1, 2], added: { deep: true } };
    const patch = createJsonMergePatch(from, to);
    assert.notEqual(patch, null);
    assert.deepEqual(applyJsonMergePatch(from, patch as Record<string, unknown>), to);
  });

  it('composes two patches into one with the same effect', () => {
    const first = { a: { b: 1 }, gone: 1 };
    const second = { a: { c: 2 }, gone: null };
    const composed = composeMergePatches(first, second);
    assert.deepEqual(composed, { a: { b: 1, c: 2 }, gone: null });
    assert.deepEqual(
      applyJsonMergePatch(applyJsonMergePatch({ a: { b: 0 } }, first), second),
      applyJsonMergePatch({ a: { b: 0 } }, composed),
    );
    assert.deepEqual(composeMergePatches({ a: { b: 1 } }, { a: 5 }), { a: 5 }, 'a later scalar wins over an object');
  });

  it('says what it sets, with the deletes taken out', () => {
    assert.deepEqual(removeNullMergePatchFields({ a: null, b: 1, c: { d: null, e: 2 } }), { b: 1, c: { e: 2 } });
    const untouched = { a: 1 };
    assert.equal(removeNullMergePatchFields(untouched), untouched, 'no deletes: the same patch, not a copy');
  });

  it('counts its deletes, nested ones too', () => {
    assert.equal(countMergePatchTombstones({}), 0);
    assert.equal(countMergePatchTombstones({ a: 1 }), 0);
    assert.equal(countMergePatchTombstones({ a: null, b: { c: null, d: 1 } }), 2);
  });

  it('is a subset of a target only when applying it changes nothing', () => {
    assert.equal(isMergePatchSubset({ a: 1 }, { a: 1 }), true);
    assert.equal(isMergePatchSubset({ a: { c: 2, b: 1 } }, { a: { b: 1, c: 2 } }), true, 'key order does not matter');
    assert.equal(isMergePatchSubset({ a: 2 }, { a: 1 }), false);
    assert.equal(isMergePatchSubset({ a: null }, {}), true, 'nothing to delete');
    assert.equal(isMergePatchSubset({ a: null }, { a: 1 }), false);
    assert.equal(isMergePatchSubset({ a: { b: 1 } }, { a: 5 }), false, 'an object against a scalar');
    assert.equal(isMergePatchSubset({ a: { b: 1 } }, undefined), false);
  });
});

describe('merging two partial records', () => {
  it('joins them when no field changes shape', () => {
    assert.deepEqual(mergeCompatibleRecords({ a: 1, b: { x: 1 } }, { b: { y: 2 }, c: 3 }), { a: 1, b: { x: 1, y: 2 }, c: 3 });
    assert.deepEqual(mergeCompatibleRecords({ a: 1 }, { b: undefined }), { a: 1 });
  });

  it('is nothing when one side holds a field as an object and the other does not', () => {
    assert.equal(mergeCompatibleRecords({ a: 1 }, { a: { b: 2 } }), null);
    assert.equal(mergeCompatibleRecords({ a: { b: 1 } }, { a: { b: { c: 2 } } }), null, 'the clash is found one level down');
  });

  it('merges deep, replaces a list whole, and skips undefined', () => {
    assert.deepEqual(deepMerge({ a: { b: 1, c: 2 } }, { a: { c: 3 } }), { a: { b: 1, c: 3 } });
    assert.deepEqual(deepMerge({ a: [1, 2] }, { a: [3] }), { a: [3] });
    assert.deepEqual(deepMerge({ a: 1 }, { b: undefined }), { a: 1 });
  });
});

describe('a record with __proto__ as its own key', () => {
  it('is never written through, by any of the patch helpers', () => {
    const patch = ownProtoKey();
    applyJsonMergePatch({ a: 1 }, patch);
    deepMerge({ a: 1 }, patch);
    composeMergePatches({ a: 1 }, patch);
    removeNullMergePatchFields(patch);
    createJsonMergePatch({ a: 1 }, patch);
    assert.equal(({} as Record<string, unknown>).polluted, undefined, 'the prototype is untouched');
    assert.equal(Object.hasOwn(applyJsonMergePatch({ a: 1 }, patch), '__proto__'), false, 'and it is not kept as a field');
  });
});

describe('the measures a document is checked against', () => {
  it('counts nesting: a scalar is 0, an object holding one is 1', () => {
    assert.equal(jsonValueDepth(1), 0);
    assert.equal(jsonValueDepth(null), 0);
    assert.equal(jsonValueDepth('text'), 0);
    assert.equal(jsonValueDepth({}), 1);
    assert.equal(jsonValueDepth({ a: 1 }), 1);
    assert.equal(jsonValueDepth({ a: { b: 1 } }), 2);
    assert.equal(jsonValueDepth({ a: { b: { c: 1 } } }), 3);
    assert.equal(jsonValueDepth([1, [2]]), 2, 'a list nests like an object');
  });

  it('counts the bytes a server that escapes < > & would store', () => {
    assert.equal(escapedJsonByteLength('abc'), 5, 'the quotes count too');
    assert.equal(escapedJsonByteLength('<'), 8, 'one character, five bytes more');
    assert.equal(escapedJsonByteLength('<>&'), 20, 'three of them');
    assert.equal(escapedJsonByteLength('\u2028'), 8, 'three bytes more');
    assert.equal(escapedJsonByteLength({ a: '<' }), 14);
  });
});

test('a deep copy does not share what it copied', () => {
  const source = { a: { b: 1 }, list: [1, 2] };
  const copy = cloneJson(source);
  copy.a.b = 2;
  copy.list.push(3);
  assert.deepEqual(source, { a: { b: 1 }, list: [1, 2] });
  assert.equal(cloneJson(undefined as unknown as string), undefined, 'nothing to copy');
});
