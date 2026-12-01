/** Tests of what each wheel event of a stream does on the board. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createWheelGestureDecision } from '../src/services/viewport.ts';

const scrolls = (): boolean => true;
const stays = (): boolean => false;

describe('createWheelGestureDecision', () => {
  it('pans a plain wheel and zooms with ⌘/Ctrl', () => {
    const wheel = createWheelGestureDecision();
    assert.equal(wheel.decide(0, false, true, stays), 'pan');
    assert.equal(wheel.decide(10, true, true, stays), 'zoom');
  });

  it('zooms a plain wheel with "Scroll to zoom" on', () => {
    const wheel = createWheelGestureDecision();
    assert.deepEqual([0, 10, 20].map((time) => wheel.decide(time, false, true, stays, true)), ['zoom', 'zoom', 'zoom']);
  });

  it('still lets a scrollable child scroll with "Scroll to zoom" on', () => {
    const wheel = createWheelGestureDecision();
    assert.equal(wheel.decide(0, false, true, scrolls, true), 'native');
    // The stream keeps its first decision; after a pause the next one decides anew.
    assert.equal(wheel.decide(10, false, true, stays, true), 'native');
    assert.equal(wheel.decide(1000, false, true, stays, true), 'zoom');
  });
});
