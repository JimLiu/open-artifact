// End-to-end test of a page's `sample` answered by an agent app instead of a saved key, in Chrome: a real daemon (in
// this process, from source, in a temporary home) and the page of e2e/fixtures/page-sample/, made the way an agent
// makes one. Three apps, one per way the daemon reaches an app:
//
//   - an adapter made with @open-artifact/harness-kit that declares `sample` (each round is `sample.create`, its text
//     streamed back as `sample.delta`);
//   - two of a person's profiles whose `generate` runs a fake command line (packages/daemon/test/fixtures/fake-cli.mjs):
//     one run read-only (it could still read files: allowed for one page at a time, never picked first, with a
//     warning) and one with its tools off (picked first, every tier offered);
//   - an MCP client that declared `sampling` (each round is `sampling/createMessage` down its `GET /mcp` stream).
//
// For each: the artifact belongs to a session of that app, the person clicks the page's button, the consent dialog
// lists the app by its name and has it selected, the person allows it with the real mouse, the answer arrives in the
// page, and the AI mark in the title bar names the app. No real command line and no real model run.
//
// OA_E2E_SHOTS=<folder> saves screenshots of each step (kit-1-dialog.png … safe-3-badge.png).
//
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { findChrome, launch, screenshots } from './lib/browser.mjs';
import { byText, clickOn } from './lib/host-page.mjs';
import { browserOff, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 120000 };
const FIXTURE = path.join(repoRoot, 'e2e', 'fixtures', 'page-sample', 'index.html');
const FAKE_CLI = path.join(repoRoot, 'packages', 'daemon', 'test', 'fixtures', 'fake-cli.mjs');
const IN_PAGE = "location.hostname.endsWith('.frame.localhost') && !!window.runs";
const STILL = "!document.querySelector('[data-starting-style], [data-ending-style]') && document.getAnimations().every(a => a.playState !== 'running')";
const KIT_ANSWER = 'The kit adapter wrote this summary, a few words at a time.';
const CLI_ANSWER = 'The command line wrote this summary.';
const MCP_ANSWER = 'The MCP client wrote this summary in one piece.';
const SAFE_ANSWER = 'The command line with no tools wrote this summary.';
const shots = screenshots();

function skip() {
  if (browserOff || !findChrome()) return 'no browser (E2E_BROWSER=0 or no Chrome)';
  return fs.existsSync(path.join(repoRoot, 'dist', 'daemon', 'shell', 'index.html')) ? false : 'the Shell is not built (npm run build)';
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 15000, what = 'a condition') {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

const words = (text, n = 3) => {
  const parts = text.split(/(?<= )/);
  const out = [];
  for (let i = 0; i < parts.length; i += n) out.push(parts.slice(i, i + n).join(''));
  return out;
};

/** Reads an SSE stream, calling `onData` with each event's data, until `signal` aborts. */
async function readSse(response, onData) {
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let end;
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = block.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('');
        if (data) onData(data);
      }
    }
  } catch {
    /* stopped */
  }
}

describe('a page asks an agent app for a model (sample via the app)', { skip: skip() }, () => {
  const ctx = { tabs: new Set(), stops: [] };
  const inPage = async (page, expression) => (await page.evaluateAll(`(${IN_PAGE}) ? (${expression}) : undefined`).catch(() => [])).find(v => v !== undefined);
  const runCount = async page => (await inPage(page, 'window.runs.length')) ?? 0;
  const ended = (page, n, ms = 30000) => until(async () => {
    const run = await inPage(page, `JSON.parse(JSON.stringify(window.runs[${n - 1}] ?? null))`);
    return run?.ended ? run : null;
  }, ms, `run ${n} to end`);
  async function tap(page, selector, what) {
    await page.waitFor(`window === window.top && ${STILL}`, 5000);
    await clickOn(page, selector, what);
  }
  const rowOf = text => `[...document.querySelectorAll('[data-grant-ask] label')].find(l => l.textContent.trim().startsWith(${JSON.stringify(text)}))`;

  async function makeArtifact(title, harness) {
    const caller = { harness, session: `e2e-${harness}`, workspace: ctx.workspace };
    const made = await ctx.daemon.tools.call('Artifact', { action: 'publish', type_url: 'open-artifact://type/page', title, capabilities: { sample: true }, open: 'never' }, caller);
    assert.equal(made.error, undefined, JSON.stringify(made.error));
    const wrote = await ctx.daemon.tools.call('Artifact', { action: 'publish', url: made.url, files: { 'index.html': fs.readFileSync(FIXTURE, 'utf8') } }, caller);
    assert.equal(wrote.error, undefined, JSON.stringify(wrote.error));
    const id = ctx.daemon.store.require(made.url).id;
    return { ...made, id, view: `${ctx.daemon.origin}/a/${id}` };
  }
  async function openShell(artifact) {
    const page = await ctx.browser.load(artifact.view, { ready: `(${IN_PAGE}) && document.getElementById('status')?.dataset.ready === '1'`, ignore: [/favicon\.ico/] });
    await page.colorScheme('light');
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    ctx.tabs.add(page);
    return page;
  }
  async function pointOf(page, selector) {
    const rects = await page.evaluateAll(`(() => {
      if (${IN_PAGE}) { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r && { page: [r.x + r.width / 2, r.y + r.height / 2] }; }
      const f = document.querySelector('iframe'); if (!f) return undefined;
      const r = f.getBoundingClientRect(); return { frame: [r.x + f.clientLeft, r.y + f.clientTop] };
    })()`);
    const inner = rects.find(r => r?.page)?.page;
    assert.ok(inner, `no ${selector} in the page`);
    return rects.filter(r => r?.frame).reduce(([x, y], f) => [x + f.frame[0], y + f.frame[1]], inner);
  }

  /**
   * One app answers: the dialog names it and has it selected, the person allows it, the answer arrives in the page
   * (streamed when the app streams), and the AI mark names the app.
   */
  async function answeredBy({ prefix, harness, title, answer, streams, readOnly = false, tier = null }) {
    const artifact = await makeArtifact(`Summary by ${title}`, harness);
    const page = await openShell(artifact);
    await page.cdp('Page.bringToFront', {});
    const n = (await runCount(page)) + 1;
    await page.click(...(await pointOf(page, '#summarize')));
    await until(async () => (await runCount(page)) >= n, 5000, 'the page to start a run');
    assert.ok(await page.waitFor(`window === window.top && document.querySelector('[data-grant-ask]') && ${STILL}`, 15000), 'the consent dialog opens');
    const ask = ctx.asks.findLast(a => a.artifactId === artifact.id);
    assert.equal(ask.choices[0].provider, `harness:${harness}`, `${title} is listed first: ${JSON.stringify(ask.choices)}`);
    assert.equal(ask.choices[0].label, title);
    if (readOnly) {
      // It could still read files while it writes: listed first (the owner's app), but never picked for the person.
      assert.equal(ask.choices[0].artifactOnly, true);
      assert.equal(ask.choices[0].noteCode, 'cli-read-only');
      assert.ok(ask.preselect && ask.preselect !== `harness:${harness}`, `another source is picked first: ${ask.preselect}`);
      assert.ok(await page.waitFor(`!${rowOf(title)}?.querySelector('input:checked')`, 5000), `${title} is not selected`);
      await shots(page, `${prefix}-0-not-picked.png`);
      // The person picks it with the mouse.
      await tap(page, `${rowOf(title)}?.querySelector('input')`, title);
      assert.ok(await page.waitFor(`${rowOf(title)}?.querySelector('input:checked')`, 5000), `${title} is selected once clicked`);
      const warning = await page.evaluate(`${rowOf(title)}?.querySelector('[data-grant-warning]')?.textContent ?? ''`);
      assert.match(warning, /read/i, `the row warns that it reads files: ${warning}`);
      assert.ok(await page.waitFor("!!document.querySelector('[data-grant-page-only]')", 5000), 'the dialog says it is for this page only');
      assert.equal(await page.evaluate("!!document.querySelector('[data-grant-more]')"), false, 'no wider tier is offered');
    } else {
      assert.equal(ask.preselect, `harness:${harness}`, 'and preselected');
      assert.ok(await page.waitFor(`${rowOf(title)}?.querySelector('input:checked')`, 5000), `the dialog shows ${title} selected: ${await page.evaluate("document.querySelector('[data-grant-ask]')?.textContent")}`);
      assert.equal(await page.evaluate("!!document.querySelector('[data-grant-page-only]')"), false);
    }
    await shots(page, `${prefix}-1-dialog.png`);
    if (tier) {
      // The wider tiers sit in the menu beside "Allow this page".
      await tap(page, "document.querySelector('[data-grant-more]')", 'More ways to allow');
      assert.ok(await page.waitFor(`window === window.top && document.querySelectorAll('[role=menuitem]').length === 2 && ${STILL}`, 5000), 'the menu offers the two wider tiers');
      const items = await page.evaluate("[...document.querySelectorAll('[role=menuitem]')].map(i => i.textContent.trim())");
      assert.deepEqual(items, ['Allow all Page artifacts', 'Always allow, don’t ask again']);
      await shots(page, `${prefix}-1-tiers.png`);
      await tap(page, `[...document.querySelectorAll('[role=menuitem]')].find(i => i.textContent.trim() === ${JSON.stringify(tier)})`, tier);
    } else {
      await tap(page, byText('Allow this page'), 'Allow this page');
    }
    assert.ok(await page.waitFor("window === window.top && !document.querySelector('[role=dialog]')", 10000), 'the dialog closes');
    if (streams) {
      await until(async () => {
        const run = await inPage(page, `JSON.parse(JSON.stringify(window.runs[${n - 1}] ?? null))`);
        return run && !run.ended && run.updates.length >= 2;
      }, 15000, 'the answer to stream in');
      await shots(page, `${prefix}-2-streaming.png`);
    }
    const done = await ended(page, n);
    assert.equal(done.error, undefined, JSON.stringify(done.error));
    // A command line's text arrives line by line: compare the words.
    const flat = text => text.replace(/\s+/g, ' ').trim();
    assert.equal(flat(done.result.text), answer);
    assert.equal(flat(await inPage(page, "document.getElementById('out').textContent")), answer);
    if (!streams) await shots(page, `${prefix}-2-answer.png`);
    assert.ok(await page.waitFor(`window === window.top && document.querySelector('[data-shell-ai-badge]')?.getAttribute('aria-label')?.includes(${JSON.stringify(title)})`, 10000), `the AI mark names ${title}: ${await page.evaluate("document.querySelector('[data-shell-ai-badge]')?.getAttribute('aria-label')")}`);
    await page.hover(...(await page.evaluate("(() => { const r = document.querySelector('[data-shell-ai-badge]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")));
    await sleep(600);
    await shots(page, `${prefix}-3-badge.png`);
    return { artifact, page, done };
  }

  before(async () => {
    const tmp = tmpDir('page-sample-harness');
    ctx.workspace = path.join(tmp, 'workspace');
    fs.mkdirSync(ctx.workspace, { recursive: true });
    for (const name of ['OPEN_ARTIFACT_EXTRA_TYPES', 'OPEN_ARTIFACT_SHELL_DIR', 'OPEN_ARTIFACT_HOME_DIR', 'OPEN_ARTIFACT_REMOTE', 'OPEN_ARTIFACT_REMOTE_TOKEN', 'OPEN_ARTIFACT_HARNESS', 'OPEN_ARTIFACT_SESSION']) delete process.env[name];
    Object.assign(process.env, {
      OPEN_ARTIFACT_HOME: path.join(tmp, 'home'),
      OPEN_ARTIFACT_USER_TYPES: path.join(tmp, 'types'),
      OPEN_ARTIFACT_TYPE_SERVER_HOME: path.join(tmp, 'servers'),
    });
    ctx.home = process.env.OPEN_ARTIFACT_HOME;
    // The person's own profile: its `generate` runs the fake command line, which prints the answer line by line.
    const { addUserProfile, harnessProfile } = await import('../packages/daemon/src/harness-profiles.ts');
    addUserProfile({
      name: 'e2e-cli',
      title: 'Fake CLI App',
      generate: {
        command: [[process.execPath, FAKE_CLI]],
        args: [],
        input: 'stdin',
        output: 'text',
        isolation: 'read-only',
        env: { FAKE_STDIN: 'ignore', FAKE_DELAY: '350', FAKE_LINES: JSON.stringify(words(CLI_ANSWER, 2)) },
      },
    });
    // A second one, its tools turned off: nothing it runs can read the computer, so every tier is offered.
    addUserProfile({
      name: 'e2e-cli-safe',
      title: 'Fake Safe CLI',
      generate: {
        command: [[process.execPath, FAKE_CLI]],
        args: [],
        input: 'stdin',
        output: 'text',
        isolation: 'no-tools',
        env: { FAKE_STDIN: 'ignore', FAKE_DELAY: '350', FAKE_LINES: JSON.stringify(words(SAFE_ANSWER, 2)) },
      },
    });
    const { cliSources } = await import('../packages/daemon/src/models/cli/index.ts');
    const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
    // Only the person's own command line: the shipped profiles' programs on this computer are never offered here.
    ctx.daemon = await startDaemon({ port: await freePort(), idleMs: 0, quiet: true, browse: null, harnessCli: () => cliSources([harnessProfile('e2e-cli'), harnessProfile('e2e-cli-safe')]) });
    ctx.asks = [];
    const libraryEvent = ctx.daemon.libraryEvent.bind(ctx.daemon);
    ctx.daemon.libraryEvent = event => {
      if (event.type === 'grant/ask') ctx.asks.push(event);
      return libraryEvent(event);
    };
    ctx.browser = await launch({ width: 1280, height: 800 });
  });

  after(async () => {
    for (const stop of ctx.stops) stop.abort();
    ctx.kit?.close();
    await ctx.browser?.close();
    await ctx.daemon?.close();
    removeTmp();
  });

  it('an adapter made with the kit answers, streaming', T, async () => {
    const { createHarness } = await import('../packages/harness-kit/src/index.ts');
    ctx.rounds = [];
    ctx.kit = await createHarness({
      harness: 'e2e-kit',
      agentName: 'Kit Agent',
      home: ctx.home,
      autoStart: false,
      sample: {
        caps: { stream: true },
        run: async (round, { onText, signal }) => {
          ctx.rounds.push(round);
          for (const piece of words(KIT_ANSWER)) {
            if (signal.aborted) break;
            onText(piece);
            await sleep(300);
          }
          return { text: KIT_ANSWER, stop: 'end', model: 'kit-model' };
        },
      },
    });
    await until(() => ctx.daemon.harnesses.samplers().some(c => c.harness === 'e2e-kit'), 10000, 'the kit adapter to connect');
    const { done } = await answeredBy({ prefix: 'kit', harness: 'e2e-kit', title: 'Kit Agent', answer: KIT_ANSWER, streams: true });
    assert.ok(done.updates.length >= 3, `streamed in several pieces: ${done.updates.length}`);
    assert.equal(ctx.rounds.length, 1);
    assert.match(JSON.stringify(ctx.rounds[0].turns), /Summarize/);
  });

  it("a person's profile whose generate runs a (fake) read-only command line answers, streaming, for this page only", T, async () => {
    const { artifact, done } = await answeredBy({ prefix: 'cli', harness: 'e2e-cli', title: 'Fake CLI App', answer: CLI_ANSWER, streams: true, readOnly: true });
    assert.ok(done.updates.length >= 2, `streamed line by line: ${done.updates.length}`);
    const grants = JSON.parse(fs.readFileSync(path.join(ctx.home, 'grants.json'), 'utf8'));
    assert.equal(grants.artifacts?.[artifact.id]?.sample?.provider, 'harness:e2e-cli', 'allowed for this artifact');
    assert.ok(!Object.values(grants.types ?? {}).some(g => g.sample?.provider === 'harness:e2e-cli') && grants.all?.sample?.provider !== 'harness:e2e-cli', 'and for nothing wider');
  });

  it('an MCP client that declared sampling answers, in one piece', T, async () => {
    const state = JSON.parse(fs.readFileSync(path.join(ctx.home, 'daemon.json'), 'utf8'));
    const headers = { authorization: `Bearer ${state.token}`, 'content-type': 'application/json', 'x-open-artifact-harness': 'e2e-mcp' };
    const init = await fetch(`${state.url}/mcp`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: { sampling: {} }, clientInfo: { name: 'Fake MCP App' } } }),
    });
    const session = init.headers.get('mcp-session-id');
    await init.json();
    const stop = new AbortController();
    ctx.stops.push(stop);
    const requests = [];
    const stream = await fetch(`${state.url}/mcp`, { headers: { ...headers, accept: 'text/event-stream', 'mcp-session-id': session }, signal: stop.signal });
    assert.equal(stream.status, 200);
    // The client: each sampling request is answered after a moment, as an app's model would.
    void readSse(stream, async data => {
      const message = JSON.parse(data);
      requests.push(message);
      if (message.method !== 'sampling/createMessage') return;
      await sleep(800);
      await fetch(`${state.url}/mcp`, {
        method: 'POST',
        headers: { ...headers, 'mcp-session-id': session },
        body: JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { role: 'assistant', content: { type: 'text', text: MCP_ANSWER }, model: 'mcp-client-model', stopReason: 'endTurn' } }),
      });
    });
    await until(() => ctx.daemon.models.list().harnesses.some(h => h.provider === 'harness:e2e-mcp' && h.available), 10000, 'the MCP client to be a source');
    await answeredBy({ prefix: 'mcp', harness: 'e2e-mcp', title: 'Fake MCP App', answer: MCP_ANSWER, streams: false });
    const asked = requests.find(r => r.method === 'sampling/createMessage');
    assert.equal(asked.params.includeContext, 'none');
    assert.match(JSON.stringify(asked.params.messages), /Summarize/);
  });

  // Last: it allows every Page artifact.
  it('a command line with its tools off is picked first, and every tier is offered', T, async () => {
    const { done } = await answeredBy({ prefix: 'safe', harness: 'e2e-cli-safe', title: 'Fake Safe CLI', answer: SAFE_ANSWER, streams: true, tier: 'Allow all Page artifacts' });
    assert.ok(done.updates.length >= 2, `streamed line by line: ${done.updates.length}`);
    const grants = JSON.parse(fs.readFileSync(path.join(ctx.home, 'grants.json'), 'utf8'));
    assert.equal(grants.types?.page?.sample?.provider, 'harness:e2e-cli-safe', `allowed for every Page artifact: ${JSON.stringify(grants.types)}`);
  });
});
