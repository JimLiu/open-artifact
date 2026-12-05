/**
 * The library page the daemon serves at `/_open-artifacts/home/library/` (src/home/library/): the shared
 * `@openartifactsai/library-page` over the daemon's Library API, the host protocol with the app that frames it, the
 * runtime update panel, and the tokens its CSS reads.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PAGE_CSS, UPDATE_CSS } from '@openartifactsai/library-page/styles';
import type { HomeToHost, RuntimeStatus } from '@openartifactsai/protocol';
import { appOf, daemonApi, daemonChangelog, libraryHost, runtimeUpdates, updateStateOf, type LibraryHostApp, type LibraryHostEnv, type RuntimeUpdateView } from '../src/home/library/page.ts';
import { PAGE_TOKENS, TOKEN_CSS } from '../src/home/library/tokens.ts';

type Call = { url: string; init?: RequestInit };

/** A fake fetch answering from a table by route, recording the requests. */
function fakeFetch(answers: Record<string, unknown>) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const route = url.split('?')[0]!.replace('/api/open-artifacts.', '');
    const body = answers[route];
    return body === undefined
      ? new Response(JSON.stringify({ message: `no ${route}` }), { status: 404 })
      : new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fetcher, calls };
}

const bodyOf = (call: Call) => JSON.parse(String(call.init?.body)) as Record<string, unknown>;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function hostEnv(fetcher: typeof fetch, app: LibraryHostApp | null) {
  const sent: Array<{ message: HomeToHost; origin: string }> = [];
  const went: string[] = [];
  const failures: string[] = [];
  const env: LibraryHostEnv = {
    fetcher,
    app: () => app,
    toApp: (message, origin) => sent.push({ message, origin }),
    navigate: (url) => went.push(url),
    failed: (message) => failures.push(message),
    copy: async () => {},
    visible: () => true,
    storage: null,
    untitled: (type) => `Untitled ${type}`,
    typeOf: (id) => (id === 'art_1' ? 'Slides' : ''),
  };
  return { env, sent, went, failures };
}

const APP: LibraryHostApp = { origin: 'https://app.example', caps: { artifacts: true }, theme: 'dark' };

describe('library page: daemon API', () => {
  it('lists artifacts and types from the Library API with no-store GETs', async () => {
    const { fetcher, calls } = fakeFetch({ artifacts: { artifacts: [] }, types: { types: [] } });
    const list = await daemonApi(fetcher).list();
    assert.deepEqual(list.artifacts, []);
    assert.deepEqual(calls.map((c) => c.url).sort(), ['/api/open-artifacts.artifacts', '/api/open-artifacts.types']);
    for (const call of calls) {
      assert.equal(call.init?.method, undefined);
      assert.equal(call.init?.cache, 'no-store');
    }
  });

  it('opens without the daemon showing it a second time, and says the daemon’s failure', async () => {
    const { fetcher, calls } = fakeFetch({ 'artifacts.open': { view_url: 'http://127.0.0.1:4800/a/art_1' } });
    await assert.rejects(daemonApi(fetcher).open('art_1'), /no artifact/);
    const open = calls.find((c) => c.url === '/api/open-artifacts.artifacts.open')!;
    assert.equal(open.init?.method, 'POST');
    assert.deepEqual(bodyOf(open), { id: 'art_1', host: false });
  });

  it('addresses thumbnails by id and version', () => {
    assert.equal(daemonApi(fakeFetch({}).fetcher).thumbnailUrl('art_1', '7'), '/api/open-artifacts.artifacts.thumbnail?id=art_1&v=7');
  });

  it('reads runtime.changelog with and without upcoming, and returns null when an older daemon lacks the route', async () => {
    const { fetcher, calls } = fakeFetch({
      'runtime.changelog': { version: '0.23.0', releases: [{ version: '0.23.0', date: '2026-12-04', summary: ['Rename.'], sections: [] }], upcoming: [] },
    });
    const read = daemonChangelog(fetcher);
    const installed = await read(false);
    assert.equal(installed?.version, '0.23.0');
    assert.equal(installed?.releases.length, 1);
    await read(true);
    assert.deepEqual(
      calls.map((c) => c.url),
      ['/api/open-artifacts.runtime.changelog', '/api/open-artifacts.runtime.changelog?upcoming=1'],
    );
    assert.equal(await daemonChangelog(fakeFetch({}).fetcher)(false), null);
  });
});

describe('library page: host', () => {
  it('makes an artifact from a type tile: a blank one for a type whose editor starts blank', async () => {
    const { fetcher, calls } = fakeFetch({ 'artifacts.create': { id: 'art_9', title: 'Untitled Slides', typeTitle: 'Slides' } });
    const { env, sent, went } = hostEnv(fetcher, APP);
    libraryHost(env).create({ id: 'slides', title: 'Slides' } as never);
    await settle();
    assert.deepEqual(bodyOf(calls[0]!), { type: 'slides', title: 'Untitled Slides', blank: true });
    assert.deepEqual(sent, [
      {
        message: { openArtifacts: 'open_artifact', url: 'open-artifacts://artifact/art_9', id: 'art_9', title: 'Untitled Slides', type: 'Slides' },
        origin: APP.origin,
      },
    ]);
    assert.deepEqual(went, []);
  });

  it('makes an empty one for an agent-made type, and opens its Shell in place without an app that shows artifacts', async () => {
    const { fetcher, calls } = fakeFetch({ 'artifacts.create': { id: 'art_8', title: 'Untitled Data', typeTitle: 'Data' } });
    const { env, sent, went } = hostEnv(fetcher, null);
    libraryHost(env).create({ id: 'data', title: 'Data' } as never);
    await settle();
    assert.deepEqual(bodyOf(calls[0]!), { type: 'data', title: 'Untitled Data' });
    assert.deepEqual(sent, []);
    assert.deepEqual(went, ['/a/art_8']);
  });

  it('says a failed create where the person sees it', async () => {
    const { fetcher } = fakeFetch({});
    const { env, failures, sent } = hostEnv(fetcher, APP);
    libraryHost(env).create({ id: 'docs', title: 'Docs' } as never);
    await settle();
    assert.deepEqual(failures, ['no artifacts.create']);
    assert.deepEqual(sent, []);
  });

  it('shows an opened card in the app, with its type from the list', async () => {
    const { env, sent } = hostEnv(fakeFetch({}).fetcher, APP);
    const out = await libraryHost(env).show({ url: 'http://127.0.0.1:4800/a/art_1', title: 'Deck' } as never, null as never);
    assert.deepEqual(out, { sessionGone: false });
    assert.deepEqual(sent[0]!.message, { openArtifacts: 'open_artifact', url: 'open-artifacts://artifact/art_1', id: 'art_1', title: 'Deck', type: 'Slides' });
  });

  it('takes host_hello only, with its caps and theme', () => {
    assert.deepEqual(appOf({ openArtifacts: 'host_hello', protocol: 1, caps: { artifacts: true }, theme: { scheme: 'dark' } }, 'https://app.example'), {
      origin: 'https://app.example',
      caps: { artifacts: true },
      theme: 'dark',
    });
    assert.equal(appOf({ openArtifacts: 'home_ready' }, 'https://app.example'), null);
    // An app on an older harness-kit keys its hello `openArtifact` only.
    assert.deepEqual(appOf({ openArtifact: 'host_hello', protocol: 1, caps: { artifacts: true } }, 'https://app.example')?.caps, { artifacts: true });
    assert.equal(appOf('host_hello', 'https://app.example'), null);
  });
});

describe('library page: runtime update', () => {
  const status = (over: Partial<RuntimeStatus>): RuntimeStatus =>
    ({ running: '0.19.0', policy: { update: 'auto', source: 'default' }, check: { at: '', available: '0.20.0' }, pending: null, ...over }) as RuntimeStatus;
  const view = (over: Partial<RuntimeUpdateView>): RuntimeUpdateView => ({
    status: status({}),
    phase: 'idle',
    to: '',
    pending: false,
    error: '',
    dismissed: '',
    ...over,
  });

  it('offers a newer runtime while updates are the daemon’s to make', () => {
    assert.deepEqual(updateStateOf(view({})).updates, [{ name: 'Open Artifacts', version: '0.19.0', latest: '0.20.0' }]);
    assert.deepEqual(updateStateOf(view({ status: status({ policy: { update: 'off', source: 'machine' } }) })).updates, []);
    assert.deepEqual(updateStateOf(view({ status: status({ policy: { update: 'bundled', source: 'adapter' } as never }) })).updates, []);
    assert.deepEqual(updateStateOf(view({ status: status({ check: { at: '', available: '0.18.0' } }) })).updates, []);
    assert.deepEqual(updateStateOf(view({ status: null })).updates, []);
  });

  it('says a failure and a pending switch', () => {
    const failed = updateStateOf(view({ phase: 'failed', error: 'offline' }));
    assert.deepEqual(failed.failure, { plugin: 'Open Artifacts', message: 'offline', left: 'kept' });
    assert.equal(updateStateOf(view({ pending: true })).restart, true);
  });

  it('keeps the same snapshot while the view does not change what it draws, and words from the home page', () => {
    let current = view({});
    const updates = runtimeUpdates({
      get: () => current,
      subscribe: () => () => {},
      start() {},
      later() {},
      close() {},
      reopen() {},
      words: (key) => `home:${key}`,
    });
    const first = updates.getSnapshot();
    current = { ...current };
    assert.equal(updates.getSnapshot(), first);
    current = view({ phase: 'running', to: '0.20.0' });
    assert.notEqual(updates.getSnapshot(), first);
    assert.equal(updates.t('later'), 'home:updateLater');
    assert.equal(updates.t('done.restart'), 'home:updateDonePending');
  });
});

describe('library page: tokens', () => {
  const read = (css: string) => new Set([...css.matchAll(/var\((--oa-page-[a-z0-9-]+)/g)].map((m) => m[1]!));

  it('declares every token the page reads, light and dark, and none it does not', () => {
    const used = read(PAGE_CSS + UPDATE_CSS);
    assert.ok(used.size > 0);
    const declared = new Set(Object.keys(PAGE_TOKENS));
    assert.deepEqual([...used].filter((name) => !declared.has(name)), [], 'tokens the page reads that are not declared');
    assert.deepEqual([...declared].filter((name) => !used.has(name)), [], 'tokens declared that the page never reads');
    for (const [name, [light, dark]] of Object.entries(PAGE_TOKENS)) {
      assert.ok(TOKEN_CSS.includes(`${name}:${light}`), name);
      assert.ok(TOKEN_CSS.includes(`${name}:${dark}`), name);
    }
    assert.match(TOKEN_CSS, /:root\[data-theme=dark\]\{color-scheme:dark;/);
  });
});
