/**
 * `dropShapeConflicts`: the parts of a merge patch that would build a half object.
 *
 * A patch recurses into a field the store holds as an object; when the store holds that field as something else (a
 * number, a list, `null`), merging the patch's object into it would produce a value neither side asked for. Those parts
 * are dropped and the rest of the patch is written, so a write that raced another one still lands the fields that fit.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dropShapeConflicts } from '../src/engine.ts';

describe('a patch meeting a field the store holds as something else', () => {
  it('keeps everything when there is no server copy to meet', () => {
    const patch = { a: { b: 1 }, c: 2 };
    assert.equal(dropShapeConflicts(patch, undefined), patch, 'nothing to compare against');
  });

  it('drops the object it would merge into a scalar, a list or null', () => {
    assert.deepEqual(dropShapeConflicts({ a: { b: 1 }, keep: 2 }, { a: 5 }), { keep: 2 });
    assert.deepEqual(dropShapeConflicts({ a: { b: 1 } }, { a: [1, 2] }), {}, 'a list is not an object to merge into');
    assert.deepEqual(dropShapeConflicts({ a: { b: 1 } }, { a: null }), {}, 'null is a value, not an object');
    assert.deepEqual(dropShapeConflicts({ a: { b: 1 } }, { a: 'text' }), {});
  });

  it('keeps the part that fits when the clash is one level down', () => {
    assert.deepEqual(dropShapeConflicts({ a: { b: { c: 1 }, d: 2 } }, { a: { b: 7 } }), { a: { d: 2 } });
    assert.deepEqual(
      dropShapeConflicts({ a: { b: { c: 1 } } }, { a: { b: 7 } }),
      { a: {} },
      'the field itself stays; its object is emptied',
    );
  });

  it('leaves a value that is not an object alone, whatever the store holds there', () => {
    const patch = { n: 2, s: 'text', list: [1], gone: null };
    assert.equal(dropShapeConflicts(patch, { n: { deep: 1 }, s: { deep: 1 }, list: { deep: 1 } }), patch);
  });

  it('leaves a field the store does not have yet', () => {
    const patch = { a: { b: 1 } };
    assert.equal(dropShapeConflicts(patch, { other: 1 }), patch, 'a first write of a field cannot clash');
  });

  it('returns the same patch when nothing was dropped, and a copy when something was', () => {
    const fits = { a: { b: 1 } };
    assert.equal(dropShapeConflicts(fits, { a: { b: 7, c: 1 } }), fits);

    const clashes = { a: { b: { c: 1 } }, keep: 2 };
    const dropped = dropShapeConflicts(clashes, { a: { b: 0 } });
    assert.notEqual(dropped, clashes, 'a changed patch is a new object');
    assert.deepEqual(clashes, { a: { b: { c: 1 } }, keep: 2 }, 'and the one it came from is untouched');
  });
});
