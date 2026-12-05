// The panel under Orca's own test runner: `orca plugin test plugins/orca` (needs Orca installed; not in `npm test`).
import { assert, mockHost, mount, test } from 'orca/testing';
import * as panel from '../panel/index';

const running = { daemon: { url: 'http://127.0.0.1:7766', version: '0.20.0' }, error: null, cli: true, connected: ['codex'], sessions: 1, waiting: 1 };
const stopped = { daemon: null, error: null, cli: true, connected: [], sessions: 0, waiting: 0 };
const deck = {
  id: 'a1',
  url: 'open-artifacts://artifact/a1',
  title: 'Launch deck',
  type: 'Slides',
  viewUrl: 'http://127.0.0.1:7766/a/a1',
  updatedAt: '2026-12-01T00:00:00Z',
  owner: { harness: 'Codex', status: 'idle', agent: 'codex' },
  waiting: 1,
  terminalId: 't1',
  canNudge: true,
};

test('lists the workspace artifacts, with the waiting ones marked', async () => {
  const host = mockHost({
    requests: {
      'oa.status': running,
      'oa.list': { daemon: true, workspace: { id: 'w1', name: 'site', path: '/w' }, artifacts: [deck] },
    },
  });
  const view = await mount(panel, { host });
  assert.ok(view.find({ label: 'Launch deck' }));
  assert.ok(view.find({ text: 'Messages waiting' }));
  assert.ok(view.find({ text: '1 waiting' }));
  assert.deepEqual(view.errors, []);
  await view.unmount();
});

test('opens a page in Orca, in the system browser, and asks an idle agent', async () => {
  const opened: unknown[] = [];
  const nudged: unknown[] = [];
  const host = mockHost({
    requests: {
      'oa.status': running,
      'oa.list': { daemon: true, workspace: null, artifacts: [deck] },
      'oa.open': (input: unknown) => (opened.push(input), { opened: true }),
      'oa.nudge': (input: unknown) => (nudged.push(input), { ok: true }),
    },
    results: { 'shell.openExternal': { opened: true } },
  });
  const view = await mount(panel, { host });
  await view.press({ role: 'button', text: 'Open in Orca' });
  assert.deepEqual(opened, [{ id: 'a1', where: 'orca' }]);
  await view.press({ label: 'Open in the system browser' });
  const calls = host.callsOf('shell.openExternal');
  assert.equal(calls.length, 1);
  assert.match(JSON.stringify(calls[0]), /http:\/\/127\.0\.0\.1:7766\/a\/a1/);
  await view.press({ role: 'button', text: 'Ask the agent' });
  assert.deepEqual(nudged, [{ terminalId: 't1' }]);
  assert.deepEqual(view.errors, []);
  await view.unmount();
});

test('no daemon: offers to start it, and how to install it', async () => {
  let started = 0;
  const host = mockHost({
    requests: {
      'oa.status': stopped,
      'oa.list': { daemon: false, workspace: null, artifacts: [] },
      'oa.start': () => (started++, running),
    },
  });
  const view = await mount(panel, { host });
  assert.ok(view.find({ text: 'npm i -g @openartifactsai/cli' }));
  await view.press({ role: 'button', text: 'Start Open Artifacts' });
  assert.equal(started, 1);
  assert.deepEqual(view.errors, []);
  await view.unmount();
});

test('the worker says the list changed: the panel reads it again', async () => {
  let lists = 0;
  const host = mockHost({
    requests: {
      'oa.status': running,
      'oa.list': () => (lists++, { daemon: true, workspace: null, artifacts: lists > 1 ? [deck] : [] }),
    },
  });
  const view = await mount(panel, { host });
  assert.ok(view.find({ label: 'No artifacts here yet' }));
  await view.post('oa.changed', {});
  await view.settled();
  assert.ok(view.find({ label: 'Launch deck' }));
  await view.unmount();
});
