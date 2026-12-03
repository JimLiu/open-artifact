/**
 * New sessions of an app with no adapter to ask (`session-starter.ts`): the daemon runs the command the app's profile
 * names (`start`). The shipped Antigravity start runs `agentapi new-conversation`; arguments are filled in as an
 * argument list; a start is read only from a shipped profile or the person's own; and `GET harnesses`,
 * `harnesses.models` and `artifacts.start` offer and run it for the person.
 */

import { tempDir } from './helpers.ts';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { ArtifactView, DaemonState, HarnessStart, HarnessesResponse, SessionModelsResult, StartSessionResult } from '@open-artifact/protocol';
import { readDaemon } from '../src/client.ts';
import { startDaemon, type Daemon } from '../src/daemon.ts';
import { addUserProfile, sanitizeAdapterProfile, shippedProfilesDir, startOf, validStart } from '../src/harness-profiles.ts';
import { profileSessionModels, profileStarterHarness, profileStarters, startArgs, startProfileSession, startedSession, type StartRun } from '../src/session-starter.ts';

// The profiles that ship, read before the daemon below is pointed at this test's own.
const SHIPPED = shippedProfilesDir();
const shippedStart = (): HarnessStart => {
  process.env.OPEN_ARTIFACT_HARNESS_PROFILES = SHIPPED;
  try {
    return startOf('antigravity')!;
  } finally {
    process.env.OPEN_ARTIFACT_HARNESS_PROFILES = profiles;
  }
};

// ---- a fake app: a profile whose start is a script that records its arguments and prints a session id ----

const profiles = tempDir('open-artifact-start-profiles-');
const scripts = tempDir('open-artifact-start-scripts-');
const record = join(scripts, 'ran.json');
const script = join(scripts, 'fake-app.mjs');
writeFileSync(
  script,
  `import { writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
writeFileSync(${JSON.stringify(record)}, JSON.stringify({ args, token: process.env.FAKE_APP_TOKEN ?? null }));
if (args.at(-1).includes('fail on purpose')) { console.error('the app refused'); process.exit(3); }
console.log(JSON.stringify({ response: { newConversation: { conversationId: args.at(-1).includes('no id') ? '' : 'conv-' + args.length } } }));
`,
);
const fakeStart = {
  command: [[process.execPath, script]],
  args: ['new-conversation', ['--model=${model}'], ['--title=${title}'], '--', '${text}'],
  session: 'response.newConversation.conversationId',
  models: [
    { id: 'fast', label: 'Fast' },
    { id: 'deep', label: 'Deep' },
  ],
};
writeFileSync(join(profiles, 'fakeapp.json'), JSON.stringify({ name: 'fakeapp', title: 'Fake App', agentName: 'Fake', start: fakeStart }));
// An app that is not running: its start needs a live file that is not there.
writeFileSync(
  join(profiles, 'sleeping.json'),
  JSON.stringify({ name: 'sleeping', title: 'Sleeping', start: { ...fakeStart, envFile: { dir: join(scripts, 'no-hub'), pattern: '^hub\\.json$', pid: 'pid' }, env: { FAKE_APP_TOKEN: '${file.token}' } } }),
);
process.env.OPEN_ARTIFACT_HARNESS_PROFILES = profiles;

const ran = (): { args: string[]; token: string | null } => JSON.parse(readFileSync(record, 'utf8'));

// ---- the profile's shape ----

test('validStart: one ${text} argument by itself, ${model} and ${title} only in groups, models with plain ids', () => {
  assert.deepEqual(validStart(fakeStart), fakeStart);
  const without = (patch: Record<string, unknown>): unknown => ({ ...fakeStart, ...patch });
  // The message is always there, once, as an argument of its own and outside every group.
  assert.equal(validStart(without({ args: ['new', ['--model=${model}']] })), null);
  assert.equal(validStart(without({ args: ['--prompt=${text}', ['--model=${model}']] })), null);
  assert.equal(validStart(without({ args: [['${text}'], ['--model=${model}']] })), null);
  assert.equal(validStart(without({ args: ['${text}', '${text}', ['--model=${model}']] })), null);
  // A model or a title outside a group, or a placeholder it does not know.
  assert.equal(validStart(without({ args: ['--model=${model}', '${text}'] })), null);
  assert.equal(validStart(without({ args: ['${text}', ['--model=${model}'], '${title}'] })), null);
  assert.equal(validStart(without({ args: ['${text}', ['--model=${model}'], ['${session}']] })), null);
  // ${model} and the list of models go together; an id is a plain word, never one that reads as an option.
  assert.equal(validStart(without({ models: undefined })), null);
  assert.equal(validStart(without({ args: ['${text}'] })), null);
  assert.equal(validStart(without({ models: [{ id: '--danger', label: 'x' }] })), null);
  assert.equal(validStart(without({ models: [{ id: 'a', label: 'A' }, { id: 'a', label: 'Again' }] })), null);
  assert.equal(validStart(without({ session: 'response[0].id' })), null);
  assert.equal(validStart(without({ command: [] })), null);
  // A start with no models and no session to read is fine.
  assert.deepEqual(validStart({ command: 'app', args: ['run', '${text}'] }), { command: 'app', args: ['run', '${text}'] });
});

test('the shipped Antigravity start runs agentapi new-conversation against the running app', () => {
  const start = shippedStart();
  assert.deepEqual(start.args, ['new-conversation', ['--model=${model}'], ['--title=${title}'], '--', '${text}']);
  assert.equal(start.session, 'response.newConversation.conversationId');
  assert.deepEqual(start.models?.map((m) => m.id), ['flash_lite', 'flash', 'pro']);
  assert.deepEqual(start.envFile, { dir: '~/.gemini/antigravity/daemon', pattern: '^hub_\\d+\\.json$', pid: 'pid' });
  assert.deepEqual(Object.keys(start.env ?? {}).sort(), ['ANTIGRAVITY_CSRF_TOKEN', 'ANTIGRAVITY_LS_ADDRESS']);
});

test('startArgs: the message is the last argument by itself; a group goes when its value is missing or reads as an option', () => {
  const start = validStart(fakeStart)!;
  assert.deepEqual(startArgs(start, { text: '- a list\n--help', model: 'deep', title: 'Launch poster' }), ['new-conversation', '--model=deep', '--title=Launch poster', '--', '- a list\n--help']);
  assert.deepEqual(startArgs(start, { text: 'Go' }), ['new-conversation', '--', 'Go']);
  // What is filled in is never read again, and a title is one line.
  assert.deepEqual(startArgs(start, { text: '${model}', title: 'Two\nlines ${text}' }), ['new-conversation', '--title=Two lines ${text}', '--', '${model}']);
  const apart = validStart({ command: 'app', args: [['--title', '${title}'], '${text}'] })!;
  assert.deepEqual(startArgs(apart, { text: 'Go', title: 'Poster' }), ['--title', 'Poster', 'Go']);
  assert.deepEqual(startArgs(apart, { text: 'Go', title: '--rm -rf' }), ['Go']);
});

test('startedSession: the id at the path in the JSON printed, or none', () => {
  const path = 'response.newConversation.conversationId';
  assert.equal(startedSession('{"response":{"newConversation":{"conversationId":"c-1"}}}', path), 'c-1');
  assert.equal(startedSession('{"response":{"newConversation":{}}}', path), null);
  assert.equal(startedSession('{"response":{"newConversation":{"conversationId":"--flag"}}}', path), null);
  assert.equal(startedSession('{"response":{"newConversation":{"conversationId":7}}}', path), null);
  assert.equal(startedSession('not json', path), null);
  assert.equal(startedSession('{"__proto__":{"x":"y"}}', 'constructor.name'), null);
  assert.equal(startedSession('{"id":"c-1"}', undefined), null);
});

test('profileStarters: an app is offered while its program is found and its app runs', () => {
  assert.deepEqual(profileStarters(), [{ id: 'profile:fakeapp', harness: 'fakeapp', title: 'Fake App', models: true }]);
  assert.deepEqual(profileStarters(new Set(['fakeapp'])), []);
  // The app starts: its live file is there.
  mkdirSync(join(scripts, 'no-hub'), { recursive: true });
  writeFileSync(join(scripts, 'no-hub', 'hub.json'), JSON.stringify({ pid: process.pid, token: 'hub-token' }));
  try {
    assert.deepEqual(profileStarters().map((s) => s.id), ['profile:fakeapp', 'profile:sleeping']);
    assert.deepEqual(profileStarters(new Set(), { alive: () => false }).map((s) => s.id), ['profile:fakeapp']);
  } finally {
    writeFileSync(join(scripts, 'no-hub', 'hub.json'), '{}');
  }
  assert.equal(profileStarterHarness('profile:fakeapp'), 'fakeapp');
  assert.equal(profileStarterHarness('profile:'), null);
  assert.equal(profileStarterHarness('c12'), null);
  assert.deepEqual(profileSessionModels('fakeapp'), { models: [{ id: 'fast', label: 'Fast' }, { id: 'deep', label: 'Deep' }] });
  assert.deepEqual(profileSessionModels('nobody'), { models: [] });
});

test('startProfileSession: runs the command with the filled arguments and reads the session it names', async () => {
  const calls: Array<{ command: string; args: string[] }> = [];
  const run: StartRun = async (command, args) => {
    calls.push({ command, args });
    return { stdout: '{"response":{"newConversation":{"conversationId":"c-9"}}}' };
  };
  assert.deepEqual(await startProfileSession('fakeapp', { text: 'Make it', model: 'deep', title: 'Poster' }, { run }), { started: true, session: 'c-9' });
  assert.deepEqual(calls, [{ command: process.execPath, args: [script, 'new-conversation', '--model=deep', '--title=Poster', '--', 'Make it'] }]);
  // A model the profile does not list is never run; an app that is not running neither.
  assert.deepEqual((await startProfileSession('fakeapp', { text: 'x', model: 'other' }, { run })).started, false);
  const asleep = await startProfileSession('sleeping', { text: 'x' }, { run });
  assert.deepEqual([asleep.started, 'reason' in asleep && asleep.reason], [false, 'unavailable']);
  const none = await startProfileSession('nobody', { text: 'x' }, { run });
  assert.deepEqual([none.started, 'reason' in none && none.reason], [false, 'unavailable']);
  assert.equal(calls.length, 1);
  const failed = await startProfileSession('fakeapp', { text: 'x' }, { run: async () => ({ error: new Error('exit 3\nmore') }) });
  assert.deepEqual(failed, { started: false, reason: 'failed', message: 'exit 3' });
});

test('a start is the person\'s or shipped, never an adapter\'s', () => {
  assert.deepEqual(sanitizeAdapterProfile({ title: 'X', start: fakeStart }), { profile: { title: 'X' }, dropped: ['start'] });
  assert.throws(() => addUserProfile({ name: 'bad', start: { command: 'app', args: ['no text'] } }), /"start" is/);
});

// ---- the person's routes ----

let daemon: Daemon;
let state: DaemonState;
const home = tempDir('open-artifact-start-profile-ws-');
let n = 0;

before(async () => {
  daemon = await startDaemon({ port: 0, quiet: true, shellDir: tempDir('open-artifact-shell-'), homeDir: tempDir('open-artifact-no-home-') });
  state = (await readDaemon())!;
});
after(() => daemon.close());

async function post<T>(name: string, body: unknown, headers: Record<string, string> = { origin: state.url }): Promise<{ status: number; body: T }> {
  const response = await fetch(`${state.url}/api/open-artifact.${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: response.status, body: (await response.json()) as T };
}
async function get<T>(name: string, query = ''): Promise<T> {
  return (await (await fetch(`${state.url}/api/open-artifact.${name}${query}`)).json()) as T;
}
async function made(title: string): Promise<ArtifactView> {
  const out = await post<ArtifactView>('artifacts.create', { type: 'design', title, folder: join(home, `a-${++n}`) });
  assert.equal(out.status, 201, JSON.stringify(out.body));
  return out.body;
}

test('GET harnesses lists the app, harnesses.models its models, and artifacts.start runs its command: the session it names owns the artifact', async () => {
  const info = await get<HarnessesResponse>('harnesses');
  assert.deepEqual(info.starters, [{ id: 'profile:fakeapp', harness: 'fakeapp', title: 'Fake App', models: true }]);
  assert.deepEqual(await get<SessionModelsResult>('harnesses.models', '?adapter=profile:fakeapp'), { models: [{ id: 'fast', label: 'Fast' }, { id: 'deep', label: 'Deep' }] });

  const artifact = await made('Launch poster');
  const out = await post<StartSessionResult>('artifacts.start', { id: artifact.id, adapter: 'profile:fakeapp', text: '- a poster for the launch', model: 'deep' });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  // The command got the model, the title and, after `--`, the person's words and the take-over prompt as one argument.
  const { args } = ran();
  assert.deepEqual(args.slice(0, 4), ['new-conversation', '--model=deep', '--title=Launch poster', '--']);
  assert.equal(args.length, 5);
  assert.match(args[4]!, /^- a poster for the launch\n\nTake over artifact open-artifact:\/\/artifact\//);
  assert.deepEqual([out.body.started, out.body.session], [true, 'conv-5']);
  assert.deepEqual(daemon.store.require(artifact.id).owner, { harness: 'fakeapp', session: 'conv-5', workspace: null });
});

test('artifacts.start for a profile: no id printed leaves the artifact for the session to take; refusals and failures are said', async () => {
  const artifact = await made('No id');
  const out = await post<StartSessionResult>('artifacts.start', { id: artifact.id, adapter: 'profile:fakeapp', text: 'no id please' });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual([out.body.started, out.body.session], [true, undefined]);
  assert.equal(daemon.store.require(artifact.id).owner, null);
  assert.deepEqual(ran().args.slice(0, 3), ['new-conversation', '--title=No id', '--']);

  const refuse = async (body: Record<string, unknown>): Promise<{ status: number; body: { code?: string; message?: string } }> =>
    post('artifacts.start', { id: artifact.id, adapter: 'profile:fakeapp', ...body });
  assert.deepEqual([(await refuse({ model: 'other' })).status, (await refuse({ model: 'deep', effort: 'high' })).status], [400, 400]);
  const failed = await refuse({ text: 'fail on purpose' });
  assert.deepEqual([failed.status, failed.body.code], [502, 'unavailable']);
  // An app that is not running, and one with no start, cannot be picked.
  assert.equal((await post('artifacts.start', { id: artifact.id, adapter: 'profile:sleeping' })).status, 502);
  assert.equal((await post('artifacts.start', { id: artifact.id, adapter: 'profile:nobody' })).status, 404);
  // The person's only, as for a connected app.
  assert.equal((await post('artifacts.start', { id: artifact.id, adapter: 'profile:fakeapp' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('artifacts.start', { id: artifact.id, adapter: 'profile:fakeapp' }, { origin: state.url, 'x-open-artifact-agent': '1' })).status, 403);
  assert.equal(daemon.store.require(artifact.id).owner, null);
});

test('artifacts.start for an artifact that has an owner: refused unless the person moves it (move), then the new session owns it', async () => {
  const artifact = await made('Second opinion');
  const first = await post<StartSessionResult>('artifacts.start', { id: artifact.id, adapter: 'profile:fakeapp', model: 'fast' });
  assert.deepEqual([first.status, first.body.session], [200, 'conv-5']);
  const refused = await post<{ code: string; fix?: string }>('artifacts.start', { id: artifact.id, adapter: 'profile:fakeapp' });
  assert.deepEqual([refused.status, refused.body.code], [409, 'conflict']);
  assert.match(refused.body.fix ?? '', /move: true/);
  const moved = await post<StartSessionResult>('artifacts.start', { id: artifact.id, adapter: 'profile:fakeapp', text: 'Try another take', move: true });
  assert.deepEqual([moved.status, moved.body.started, moved.body.session], [200, true, 'conv-4'], JSON.stringify(moved.body));
  assert.deepEqual(daemon.store.require(artifact.id).owner, { harness: 'fakeapp', session: 'conv-4', workspace: null });
  assert.match(ran().args.at(-1)!, /^Try another take\n\nTake over artifact open-artifact:\/\/artifact\//);
});
