// An empty Design canvas while its owner session runs a turn, on a real daemon (`open-artifact daemon run`, from
// source, a temporary OPEN_ARTIFACT_HOME on a free port) with the built Design type, in the Shell, in Chrome.
//
// 2026-11-30 (#70): the Shell's top bar said "<Agent> is working…" from the start of the turn, while the empty canvas
// kept asking the person to add an artboard or ask their agent until the agent's first write: pages heard the agent
// was busy only for a few seconds after it changed a file.
//
//  (a) The owner session starts a turn: the empty canvas says the agent is working, as the top bar does, before
//      anything is written.
//  (b) The turn ends: the canvas asks for an artboard again.
//
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createHarness } from '@open-artifact/harness-kit';
import { findChrome, launch } from './lib/browser.mjs';
import { until } from './lib/http.mjs';
import { browserOff, removeTmp, repoRoot, skipFor, tmpDir, typePath } from './lib/target.mjs';

const T = { timeout: 120000 };
const CLI = path.join(repoRoot, 'packages', 'daemon', 'src', 'bin', 'open-artifact.ts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const AGENT = 'Turner';
const IDLE_PROMPT = 'Press B and drag to add an artboard';
const WORKING = `${AGENT} is working`;

function skip() {
  if (browserOff || !findChrome()) return 'no browser (E2E_BROWSER=0 or no Chrome)';
  const missing = skipFor('design');
  if (missing) return missing;
  return fs.existsSync(path.join(repoRoot, 'dist', 'daemon', 'shell', 'index.html')) ? false : 'the Shell is not built (npm run build)';
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** `expression` in the framed artifact page (the frame where it is not undefined). */
const framed = async (page, expression) => (await page.evaluateAll(expression).catch(() => [])).find(v => v !== undefined && v !== null);

/**
 * The empty canvas's line: `idle`, `working`, or `none` while it shows neither. Only the Design page's frame answers:
 * the Shell's top bar says "<Agent> is working…" too.
 */
const canvasLine = page =>
  framed(page, `(() => { if (!location.pathname.startsWith('/design/')) return undefined; const t = document.body?.innerText ?? ''; return t.includes(${JSON.stringify(IDLE_PROMPT)}) ? 'idle' : t.includes(${JSON.stringify(WORKING)}) ? 'working' : 'none'; })()`);

/** What the Shell's top bar says of the agent. */
const topBarWorking = page => page.evaluate(`(document.querySelector('header')?.innerText ?? '').includes(${JSON.stringify(WORKING)})`);

describe('an empty Design canvas while the owner session runs a turn', { skip: skip() }, () => {
  const ctx = {};
  const caller = () => ({ session: 'turn-1', workspace: ctx.workspace });
  const call = async args => {
    const result = await ctx.host.call('Artifact', args, caller());
    assert.equal(result.error, undefined, `${args.action}: ${JSON.stringify(result.error)}`);
    return result;
  };

  before(async () => {
    const root = tmpDir('shell-agent-turn');
    ctx.home = path.join(root, 'home');
    ctx.workspace = path.join(root, 'work');
    const builtin = path.join(root, 'builtin');
    const user = path.join(root, 'user');
    for (const dir of [builtin, ctx.workspace, user]) fs.mkdirSync(dir, { recursive: true });
    fs.cpSync(typePath('design'), path.join(builtin, 'design'), { recursive: true });
    const env = {
      ...process.env,
      OPEN_ARTIFACT_HOME: ctx.home,
      OPEN_ARTIFACT_USER_TYPES: user,
      OPEN_ARTIFACT_BUILTIN_TYPES: builtin,
      OPEN_ARTIFACT_BROWSER: 'none',
      OPEN_ARTIFACT_IDLE_MS: '0',
    };
    for (const name of ['OPEN_ARTIFACT_EXTRA_TYPES', 'OPEN_ARTIFACT_SHELL_DIR', 'OPEN_ARTIFACT_HOME_DIR', 'OPEN_ARTIFACT_REMOTE', 'OPEN_ARTIFACT_REMOTE_TOKEN', 'OPEN_ARTIFACT_HARNESS', 'OPEN_ARTIFACT_SESSION', 'OPEN_ARTIFACT_DAEMON_BIN']) delete env[name];
    const port = await freePort();
    assert.notEqual(port, 4800);
    ctx.daemonOut = '';
    ctx.daemon = spawn(process.execPath, [CLI, 'daemon', 'run', '--port', String(port)], { env, cwd: ctx.workspace, stdio: ['ignore', 'pipe', 'pipe'] });
    ctx.daemon.stdout.on('data', chunk => (ctx.daemonOut += chunk));
    ctx.daemon.stderr.on('data', chunk => (ctx.daemonOut += chunk));
    ctx.exited = new Promise(resolve => ctx.daemon.once('exit', resolve));
    ctx.kill = () => ctx.daemon.exitCode === null && ctx.daemon.kill('SIGKILL');
    process.on('exit', ctx.kill);
    assert.ok(await until(() => fs.existsSync(path.join(ctx.home, 'daemon.json')), 30000), `the daemon did not start:\n${ctx.daemonOut}`);
    ctx.host = await createHarness({ harness: 'turn-e2e', agentName: AGENT, home: ctx.home, autoStart: false, caps: { tools: 'native', library: 'own' }, wake: () => 'queued' });
    await ctx.host.ready();
    await ctx.host.attach({ ...caller(), title: 'Turn chat', status: 'idle' });
    ctx.browser = await launch({ width: 1280, height: 800 });
  });

  after(async () => {
    await ctx.browser?.close();
    ctx.host?.close();
    if (ctx.daemon?.exitCode === null) {
      ctx.daemon.kill('SIGTERM');
      await Promise.race([ctx.exited, sleep(10000)]);
    }
    ctx.kill?.();
    if (ctx.kill) process.off('exit', ctx.kill);
    removeTmp();
  });

  it('(a) says the agent is working from the start of the turn, (b) and asks for an artboard once it ends', T, async () => {
    const made = await call({ action: 'publish', type_url: 'open-artifact://type/design', title: 'Turn canvas', open: 'never' });
    const opened = await call({ action: 'open', url: made.url });
    const page = await ctx.browser.load(opened.view_url, { ready: "document.querySelector('iframe')" });
    try {
      // The scaffold the server wrote counts as a change for a few seconds: wait it out.
      assert.ok(await until(async () => (await canvasLine(page)) === 'idle', 30000), `the empty canvas did not ask for an artboard: ${await canvasLine(page)}`);

      await ctx.host.status(caller(), 'running');
      assert.ok(await until(() => topBarWorking(page), 10000), 'the top bar did not say the agent is working');
      assert.ok(await until(async () => (await canvasLine(page)) === 'working', 10000), `the canvas still says ${await canvasLine(page)} while the session runs`);
      assert.deepEqual(fs.readdirSync(path.join(made.root, 'project')).filter(f => f.endsWith('.dc.html')), [], 'nothing written by the agent');

      await ctx.host.status(caller(), 'idle');
      assert.ok(await until(async () => (await canvasLine(page)) === 'idle', 15000), `the canvas still says ${await canvasLine(page)} after the turn`);
      assert.equal(await topBarWorking(page), false);
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });
});
