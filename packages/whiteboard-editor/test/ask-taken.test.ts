import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { asksAfterAgent, type AgentAskView, type AskAgentState } from '../src/collab/ask-status.ts';

/**
 * Plays the agent's statuses over requests the way `startAsks` does: each status after the one before, the turn's
 * start kept as `busySince`. Returns the requests as they end.
 */
function play(asks: AskAgentState[], statuses: AgentAskView[], start: AgentAskView = { busy: false, queued: 0 }, claimed = new Set<string>()): Map<string, AskAgentState> {
  const now = new Map(asks.map((ask) => [ask.key, { ...ask }]));
  let previous = start;
  let busySince = 0;
  let clock = 1_000;
  for (const status of statuses) {
    clock += 1_000;
    if (status.busy && !previous.busy) busySince = clock;
    for (const [key, patch] of asksAfterAgent(now.values(), status, previous, busySince, claimed, clock)) now.set(key, { ...now.get(key)!, ...patch });
    previous = status;
  }
  return now;
}

// 2026-12-03, issue #120: a request that waited in the inbox stayed "Queued" after the session took it, did the work
// without claiming ground and went idle.
describe('a queued request the agent took', () => {
  it('is sent once nothing waits, and done when the turn that took it ends', () => {
    const ask: AskAgentState = { key: 'k', status: 'queued', at: 500 };
    const taken = play([ask], [{ busy: false, queued: 1 }, { busy: true, queued: 0 }]).get('k')!;
    assert.equal(taken.status, 'delivered');
    assert.ok(taken.takenAt);
    assert.equal(play([ask], [{ busy: false, queued: 1 }, { busy: true, queued: 0 }, { busy: false, queued: 0 }]).get('k')!.status, 'done');
  });

  it('is done at the end of the turn it was sent and taken in', () => {
    // Sent after the turn started: before, a turn's end left it for the next turn.
    const ask: AskAgentState = { key: 'k', status: 'queued', at: 5_000, sawWaiting: true };
    const end = play([ask], [{ busy: true, queued: 1 }, { busy: true, queued: 1 }, { busy: true, queued: 0 }, { busy: false, queued: 0 }], { busy: false, queued: 1 });
    assert.equal(end.get('k')!.status, 'done');
  });

  it('is done when the host tells of the take and the turn end at once', () => {
    const ask: AskAgentState = { key: 'k', status: 'queued', at: 500, sawWaiting: true };
    assert.equal(play([ask], [{ busy: true, queued: 1 }, { busy: false, queued: 0 }]).get('k')!.status, 'done');
  });

  it('follows its claim when it has one', () => {
    const ask: AskAgentState = { key: 'k', status: 'queued', at: 500, sawWaiting: true };
    assert.equal(play([ask], [{ busy: true, queued: 1 }, { busy: false, queued: 0 }], undefined, new Set(['k'])).get('k')!.status, 'delivered');
  });

  it('stays queued while it waits, or when the host never said it waited', () => {
    const ask: AskAgentState = { key: 'k', status: 'queued', at: 500 };
    assert.equal(play([ask], [{ busy: true, queued: 0 }, { busy: false, queued: 0 }]).get('k')!.status, 'queued', 'a turn that did not take it');
    assert.equal(play([ask], [{ busy: false, queued: 2 }, { busy: false, queued: 1 }]).get('k')!.status, 'queued', 'one of two taken is not this one for sure');
    assert.equal(play([ask], [{ busy: false, queued: 1 }, { busy: false }]).get('k')!.status, 'queued', 'a host that stopped saying');
    assert.equal(play([ask], [{ busy: false }, { busy: false, queued: 0 }]).get('k')!.status, 'queued', 'a 0 before it ever waited');
  });

  it('leaves a request sent from a comment to its thread', () => {
    const ask: AskAgentState = { key: 'k', status: 'queued', at: 500, thread: 't1' };
    assert.equal(play([ask], [{ busy: false, queued: 1 }, { busy: true, queued: 0 }, { busy: false, queued: 0 }]).get('k')!.status, 'queued');
  });

  it('settles a delivered request as before: at the end of a turn that started after it was sent', () => {
    const before: AskAgentState = { key: 'a', status: 'delivered', at: 500 };
    const during: AskAgentState = { key: 'b', status: 'delivered', at: 2_500 };
    const end = play([before, during], [{ busy: true, queued: 0 }, { busy: true, queued: 0 }, { busy: false, queued: 0 }]);
    assert.equal(end.get('a')!.status, 'done');
    assert.equal(end.get('b')!.status, 'delivered');
  });
});
