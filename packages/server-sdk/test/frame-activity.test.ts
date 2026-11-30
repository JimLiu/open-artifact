/// <reference lib="es2024.promise" />

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
// @ts-expect-error The shared Chrome driver is JavaScript without declarations.
import { launch } from '../../../e2e/lib/browser.mjs';
import { startDaemon } from '../../daemon/src/daemon.ts';
import { mountFrameSite, type FrameSite } from '../src/frame/index.ts';
import { TypeApi, TypeServer } from '../src/index.ts';
import { findChrome } from '../src/snapshot.ts';

const chrome = findChrome();
const typeDir = fileURLToPath(new URL('../../../artifact-types/page/', import.meta.url));
const pollTypeDir = fileURLToPath(new URL('../../../e2e/fixtures/site-type/team-poll/', import.meta.url));
const completedActivity = "performance.getEntriesByType('resource').filter(entry => new URL(entry.name).pathname.endsWith('/api/frame/activity')).length";

test('Page activity distinguishes standalone mode from a failed daemon query', async t => {
  const home = await mkdtemp(join(tmpdir(), 'oa-activity-api-'));
  const previousHome = process.env.OPEN_ARTIFACT_HOME;
  process.env.OPEN_ARTIFACT_HOME = home;
  t.after(async () => {
    if (previousHome === undefined) delete process.env.OPEN_ARTIFACT_HOME;
    else process.env.OPEN_ARTIFACT_HOME = previousHome;
    await rm(home, { recursive: true, force: true });
  });
  const standalone = new TypeApi({ url: null, token: null });
  const daemon = await startDaemon({ port: 0, quiet: true, idleMs: 0, builtinTypesDir: null });
  const connected = new TypeApi({ url: daemon.origin, token: daemon.typeToken('page') });
  try {
    for (const api of [standalone, connected]) {
      const root = join(home, api.available ? 'Connected' : 'Standalone');
      await mkdir(root);
      const artifact = daemon.store.create({ root, type: 'page', typeSource: 'builtin', title: 'Activity' });
      const server = new TypeServer({
        type: 'page', port: 0, contentHosts: true, daemon: api,
        mountSite: (dir, context) => mountFrameSite(dir, { ...context, typeDir, page: true }),
      });
      await server.listen();
      try {
        const opened = await server.open({ id: artifact.id, root });
        assert.ok(daemon.store.remove(artifact.id));
        const response = await fetch(new URL('api/frame/activity', new URL(opened.page, server.origin)), {
          method: 'POST', headers: { Origin: server.origin, 'Content-Type': 'application/json' }, body: '{}',
        });
        if (api.available) {
          assert.equal(response.ok, false);
          assert.equal((await response.json()).error.code, 'not_found');
        } else {
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), { working: false, available: false });
        }
      } finally {
        server.close();
      }
    }
  } finally {
    await daemon.close();
  }
});

test('Page activity over loopback', { skip: chrome ? false : 'no Chrome, Chromium or Edge on this computer' }, async t => {
  const home = await mkdtemp(join(tmpdir(), 'oa-page-activity-'));
  const previousHome = process.env.OPEN_ARTIFACT_HOME;
  process.env.OPEN_ARTIFACT_HOME = home;
  const daemon = await startDaemon({ port: 0, quiet: true, idleMs: 0, builtinTypesDir: null });
  const browser = await launch({ chrome });
  let frameUrl: URL;
  const outer = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html><script>
      window.reports = [];
      window.activity = [];
      addEventListener('message', ({ data }) => {
        if (data?.openArtifact === 'chrome_report') reports.push(data.report.agent?.busy);
        if (typeof data?.pageWorking === 'boolean') activity.push(data.pageWorking);
      });
      </script><iframe src="${frameUrl.href}"></iframe>`);
  });
  await new Promise<void>((resolve, reject) => outer.once('error', reject).listen(0, '127.0.0.1', resolve));
  const outerOrigin = `http://127.0.0.1:${(outer.address() as AddressInfo).port}`;
  const owner = { harness: 'dsh', session: 'activity', workspace: home };
  daemon.harnesses.pollAttach({ ...owner, status: 'running' });
  const setStatus = (status: 'running' | 'idle') => daemon.harnesses.pollStatus({ ...owner, status });
  let site: FrameSite;
  // Delay or interrupt the browser's HTTP exchange. Successful bodies always come from the real FrameSite.
  type ResponseControl = (res: ServerResponse) => Promise<void> | void;
  let respond: ResponseControl | undefined;
  let polls = 0;
  let snapshotPolls = 0;
  let pageMode = true;
  const server = new TypeServer({
    type: 'page',
    port: 0,
    contentHosts: true,
    daemon: new TypeApi({ url: daemon.origin, token: daemon.typeToken('page') }),
    log: () => undefined,
    mountSite: async (dir, context) => {
      site = await mountFrameSite(dir, { ...context, typeDir: pageMode ? typeDir : pollTypeDir, page: pageMode });
      const handle = site.handle.bind(site);
      site.handle = async (req, res) => {
        if (req.url?.startsWith('/snapshot/') && req.url.endsWith('/api/frame/activity')) snapshotPolls++;
        if (req.url === '/api/frame/activity' && !req.headers['x-activity-test-probe'] && res instanceof ServerResponse) {
          polls++;
          if (respond) {
            req.resume();
            return respond(res);
          }
        }
        return handle(req, res);
      };
      return site;
    },
  });
  await server.listen();

  async function open(name: string, snapshot?: (site: FrameSite) => string, beforeLoad?: () => void) {
    polls = 0;
    const root = join(home, name);
    await mkdir(root);
    await writeFile(join(root, 'index.html'), `<!doctype html><title>Page activity</title><script>
      addEventListener('message', ({ data }) => {
        if (data?.__frame_agent_activity === true) top.postMessage({ pageWorking: data.working }, ${JSON.stringify(outerOrigin)});
      });
      window.askActivity = () => parent.postMessage({ __frame_agent_activity_ask: true }, ${JSON.stringify(server.origin)});
      </script>`);
    const artifact = daemon.store.create({ root, type: 'page', typeSource: 'builtin', owner, title: name });
    const opened = await server.open({ id: artifact.id, root, title: name });
    frameUrl = new URL(snapshot ? snapshot(site) : opened.page, server.origin);
    frameUrl.searchParams.set('open_artifact_shell', outerOrigin);
    beforeLoad?.();
    return browser.load(outerOrigin, { ready: "document.documentElement.dataset.openArtifactShell === 'revealed'", settle: 0 });
  }

  function probeActivity() {
    return fetch(new URL('api/frame/activity', frameUrl), {
      method: 'POST',
      headers: { Origin: server.origin, 'Content-Type': 'application/json', 'X-Activity-Test-Probe': '1' },
      body: '{}',
    });
  }

  type Page = Awaited<ReturnType<typeof open>>;
  async function askActivity(page: Page) {
    await page.evaluateAll('window.askActivity?.()');
  }

  const notified = 'window.activity?.at(-1) === true && window.reports?.at(-1) === true';
  async function establishWorking(page: Page) {
    await askActivity(page);
    assert.ok(await page.waitFor(notified, 3000), 'both layers receive working');
  }

  async function waitForPolls(page: Page, count: number) {
    assert.ok(await page.waitFor(`${completedActivity} >= ${count}`, 3000), 'the browser finished the expected activity request');
  }

  async function completedPolls(page: Page): Promise<number> {
    const counts: unknown[] = await page.evaluateAll(`document.querySelector('#stage') ? ${completedActivity} : undefined`);
    const count = counts.find(value => typeof value === 'number');
    assert.ok(typeof count === 'number');
    return count;
  }

  try {
    await t.test('opening a custom site type does not poll activity', async () => {
      pageMode = false;
      const page = await open('Custom site');
      try {
        assert.ok(await page.waitFor("document.querySelector('#status')?.textContent === 'ready'", 3000));
        assert.equal(polls, 0);
      } finally {
        pageMode = true;
        await page.close();
      }
    });

    for (const previous of ['unknown', 'working'] as const) {
      await t.test(`daemon presence failure preserves ${previous} activity`, async () => {
        const removeRecord = () => assert.ok(daemon.store.remove(site.id));
        const page = await open(previous, undefined, previous === 'unknown' ? removeRecord : undefined);
        try {
          if (previous === 'working') {
            await establishWorking(page);
            removeRecord();
            await delay(3100); // Let the confirmed presence expire.
            await page.evaluate('activity.length = reports.length = 0');
            const count = await completedPolls(page);
            await askActivity(page);
            await waitForPolls(page, count + 1);
          } else {
            await waitForPolls(page, 1);
          }
          const reportCount = await page.evaluate('reports.length');
          await page.evaluate(`document.querySelector('iframe').contentWindow.postMessage({ openArtifact: 'chrome_hello' }, ${JSON.stringify(server.origin)})`);
          assert.ok(await page.waitFor(`window.reports?.length > ${reportCount}`, 3000));
          assert.ok(await page.evaluate(`activity.length === 0 && reports.every(busy => busy === ${previous === 'working' ? 'true' : 'undefined'})`));
        } finally {
          await page.close();
        }
      });
    }

    await t.test('opening reads and publishes activity without a Page request', async () => {
      const page = await open('Startup');
      try {
        assert.ok(await page.waitFor(notified, 3000), 'both layers receive working on open');
        assert.equal(polls, 1);
        assert.equal(await page.evaluate('reports.includes(false)'), false, 'there is no idle report before the initial result');
      } finally {
        await page.close();
      }
    });

    for (const failure of ['HTTP 503', 'connection closed'] as const) {
      await t.test(`${failure} preserves the last known activity in both layers`, async () => {
        const page = await open(failure);
        try {
          await establishWorking(page);
          await page.evaluate('activity.length = reports.length = 0');
          const count = await completedPolls(page);
          respond = res => {
            if (failure === 'HTTP 503') res.writeHead(503, { 'Content-Type': 'application/json' }).end('{}');
            else res.destroy();
          };
          await askActivity(page);
          await waitForPolls(page, count + 1);
          // Ask for a fresh report after the failed fetch, even if activity itself emitted nothing.
          await page.evaluate(`document.querySelector('iframe').contentWindow.postMessage({ openArtifact: 'chrome_hello' }, ${JSON.stringify(server.origin)})`);
          assert.ok(await page.waitFor('window.reports?.length > 0', 3000), 'the outer frame receives a fresh report');
          assert.deepEqual(await page.evaluate('({ inner: activity, outer: reports })'), { inner: [], outer: [true] });
        } finally {
          respond = undefined;
          await page.close();
        }
      });
    }

    await t.test('a late idle response cannot overwrite working or start another timer', { timeout: 30000 }, async () => {
      setStatus('idle');
      const page = await open('Concurrent');
      const release = Promise.withResolvers<void>();
      const captured = Promise.withResolvers<void>();
      try {
        await waitForPolls(page, polls);
        respond = async res => {
          respond = undefined;
          const response = await probeActivity();
          const body = await response.text();
          assert.equal(response.status, 200);
          assert.equal(JSON.parse(body).working, false);
          captured.resolve();
          await release.promise;
          res.writeHead(response.status, { 'Content-Type': 'application/json' }).end(body);
        };
        const count = polls;
        await askActivity(page);
        await captured.promise;
        // FrameCore caches daemon presence for three seconds.
        setStatus('running');
        await delay(3100);
        await askActivity(page);
        assert.ok(await page.waitFor(notified, 3000), 'the newer response reaches both layers first');
        await page.evaluate('activity.length = reports.length = 0');
        release.resolve();
        await waitForPolls(page, count + 2);
        assert.deepEqual(await page.evaluate('({ inner: activity, outer: reports })'), { inner: [], outer: [] });

        // A further manual read moves the deadline. Any orphaned timer would still fire on the old schedule.
        await delay(1500);
        const refreshedAt = performance.now();
        await askActivity(page);
        await waitForPolls(page, count + 3);

        const timerRequest = Promise.withResolvers<void>();
        const finishTimer = Promise.withResolvers<void>();
        respond = async res => {
          timerRequest.resolve();
          await finishTimer.promise;
          res.destroy();
        };
        try {
          await timerRequest.promise;
          assert.ok(performance.now() - refreshedAt >= 9900, 'the timer follows the most recent manual read');
          // Keep the first timer's request pending while any timer from the late response would fire.
          await delay(750);
          assert.equal(polls, count + 4, 'only one recurring poll is scheduled');
        } finally {
          finishTimer.resolve();
        }
      } finally {
        release.resolve();
        respond = undefined;
        await page.close();
      }
    });

    await t.test('a read-only snapshot stays silent on open', async () => {
      let endVisit: () => void = () => {};
      const page = await open('Snapshot', mounted => {
        const visit = mounted.beginSnapshot();
        endVisit = visit.end;
        return visit.url;
      });
      try {
        assert.equal(await page.waitFor('window.activity?.length > 0', 600), false);
        assert.equal(snapshotPolls, 0);
        const response = await probeActivity();
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { working: false, available: false });
      } finally {
        await page.close();
        endVisit();
      }
    });
  } finally {
    await browser.close();
    outer.close();
    server.close();
    await daemon.close();
    if (previousHome === undefined) delete process.env.OPEN_ARTIFACT_HOME;
    else process.env.OPEN_ARTIFACT_HOME = previousHome;
    await rm(home, { recursive: true, force: true });
  }
});
