// Importing an artifact shared to the web from its link on the daemon's home page, in Chrome, with no agent: a real
// daemon (`open-artifacts daemon run`, from source, a temporary OPEN_ARTIFACTS_HOME and HOME on a free port) against the
// fake share service (`lib/fake-share-server.mjs`): nothing reaches the real one.
//
// A page is shared the way a person shares it (`open-artifacts account login`, `open-artifacts share <id> --yes`).
//
//  (a) The library's Import from link: the dialog's input has the keyboard, Make a copy is off until the text is such
//      a link (a hint says so for other text), and Enter makes the copy: a new artifact with the page's files, byte for
//      byte, and a marker of its own, which then opens in the page's place (`/a/<id>`).
//  (b) Copies turned off (`share <id> --no-copy`): the dialog says the owner does not allow copies, as an alert, and
//      gives the input back; nothing is written; Escape closes it.
//  (c) A share page link pasted on the page (nothing focused) opens the dialog with the link in it; text that is not
//      such a link does nothing. The same link dropped on the page opens it too.
//
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createHarness } from '@openartifactsai/harness-kit';
import { findChrome, launch } from './lib/browser.mjs';
import { startFakeShareServer } from './lib/fake-share-server.mjs';
import { until } from './lib/http.mjs';
import { browserOff, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const CLI = path.join(repoRoot, 'packages', 'daemon', 'src', 'bin', 'open-artifacts.ts');
const T = { timeout: 90000 };
const IGNORE = [/favicon\.ico/];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const idOf = url => url.slice('open-artifacts://artifact/'.length);
/** The library is on screen, its tiles drawn. */
const LIBRARY = "!!document.querySelector('.oa-tile[data-type]') && !!document.querySelector('[data-testid=import-link]')";
const DIALOG = '[data-testid=import-link-dialog]';
const INPUT = `${DIALOG} input`;
const PRIMARY = `${DIALOG} button[type=submit]`;
const q = selector => `document.querySelector(${JSON.stringify(selector)})`;
const PAGE_HTML = '<!doctype html><title>Launch notes</title><h1>Launch notes</h1><p>What ships this week.</p>\n';

function skip() {
  if (browserOff || !findChrome()) return 'no browser (E2E_BROWSER=0 or no Chrome)';
  if (!fs.existsSync(path.join(repoRoot, 'dist', 'daemon', 'home', 'library', 'index.html'))) return 'the home page is not built (npm run build)';
  return false;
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

/** Every file of a folder, by its path inside it (forward slashes). */
function filesOf(root) {
  const found = new Map();
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else found.set(path.relative(root, full).split(path.sep).join('/'), fs.readFileSync(full));
    }
  };
  walk(root);
  return found;
}

describe('importing a shared artifact from its link on the home page', { skip: skip() }, () => {
  const ctx = {};

  before(async () => {
    ctx.fake = await startFakeShareServer({ autoApprove: true });
    const root = tmpDir('library-import-link');
    ctx.root = root;
    ctx.home = path.join(root, 'oa-home');
    ctx.workspace = path.join(root, 'work');
    const userHome = path.join(root, 'user-home');
    for (const dir of [ctx.workspace, userHome, ctx.home]) fs.mkdirSync(dir, { recursive: true });
    // The share service is the fake: never the official one.
    fs.writeFileSync(path.join(ctx.home, 'settings.json'), JSON.stringify({ share: { endpoint: ctx.fake.origin }, homeWorkspace: path.join(root, 'home-workspace') }, null, 2));
    ctx.env = {
      ...process.env,
      HOME: userHome,
      USERPROFILE: userHome,
      OPEN_ARTIFACTS_HOME: ctx.home,
      OPEN_ARTIFACTS_USER_TYPES: path.join(root, 'types'),
      OPEN_ARTIFACTS_INSTALLED_TYPES: path.join(root, 'installed-types'),
      OPEN_ARTIFACTS_TYPE_SERVER_HOME: path.join(root, 'servers'),
      OPEN_ARTIFACTS_BROWSER: 'none',
      OPEN_ARTIFACTS_IDLE_MS: '0',
    };
    for (const key of ['OPEN_ARTIFACTS_EXTRA_TYPES', 'OPEN_ARTIFACTS_SHELL_DIR', 'OPEN_ARTIFACTS_HOME_DIR', 'OPEN_ARTIFACTS_REMOTE', 'OPEN_ARTIFACTS_REMOTE_TOKEN', 'OPEN_ARTIFACTS_HARNESS', 'OPEN_ARTIFACTS_SESSION', 'OPEN_ARTIFACTS_DAEMON_BIN']) delete ctx.env[key];
    const port = await freePort();
    assert.notEqual(port, 4800);
    ctx.daemonOut = '';
    ctx.daemon = spawn(process.execPath, [CLI, 'daemon', 'run', '--port', String(port)], { env: ctx.env, cwd: ctx.workspace, stdio: ['ignore', 'pipe', 'pipe'] });
    ctx.daemon.stdout.on('data', chunk => (ctx.daemonOut += chunk));
    ctx.daemon.stderr.on('data', chunk => (ctx.daemonOut += chunk));
    ctx.exited = new Promise(resolve => ctx.daemon.once('exit', resolve));
    ctx.kill = () => ctx.daemon.exitCode === null && ctx.daemon.kill('SIGKILL');
    process.on('exit', ctx.kill);
    assert.ok(await until(() => fs.existsSync(path.join(ctx.home, 'daemon.json')), 30000), `the daemon did not start:\n${ctx.daemonOut}`);
    ctx.state = JSON.parse(fs.readFileSync(path.join(ctx.home, 'daemon.json'), 'utf8'));

    // The page to share, made as an agent app makes one.
    ctx.host = await createHarness({ harness: 'import-link-e2e', agentName: 'Maker', home: ctx.home, autoStart: false, caps: { tools: 'native', library: 'own' }, wake: () => 'queued' });
    await ctx.host.ready();
    const caller = { session: 'maker-1', workspace: ctx.workspace };
    await ctx.host.attach({ ...caller, title: 'Maker chat', status: 'idle' });
    const call = async args => {
      const result = await ctx.host.call('Artifact', args, caller);
      assert.equal(result.error, undefined, `${args.action}: ${JSON.stringify(result.error)}`);
      return result;
    };
    const made = await call({ action: 'publish', type_url: 'open-artifacts://type/page', title: 'Launch notes', open: 'never' });
    await call({ action: 'publish', url: made.url, files: { 'index.html': PAGE_HTML } });
    ctx.original = { ...made, id: idOf(made.url) };
    ctx.browser = await launch({ width: 1280, height: 860 });
  });

  after(async () => {
    await ctx.browser?.close();
    ctx.host?.close();
    if (ctx.daemon && ctx.daemon.exitCode === null) {
      ctx.daemon.kill('SIGTERM');
      await Promise.race([ctx.exited, sleep(10000)]);
    }
    ctx.kill?.();
    if (ctx.kill) process.off('exit', ctx.kill);
    await ctx.fake?.close();
    removeTmp(ctx.root);
  });

  /** The command line, as the person runs it in a terminal of their own. */
  const cli = args =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [CLI, ...args], { env: ctx.env, cwd: ctx.workspace, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', chunk => (stdout += chunk));
      child.stderr.on('data', chunk => (stderr += chunk));
      const timer = setTimeout(() => child.kill(), 60000);
      child.on('error', reject);
      child.on('close', code => {
        clearTimeout(timer);
        resolve({ code, stdout, stderr });
      });
    });

  /** The daemon's record of an artifact, as the command line reads it (with the token). */
  const artifact = async id => {
    const response = await fetch(`${ctx.state.url}/api/open-artifacts.artifact?id=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${ctx.state.token}` } });
    assert.equal(response.status, 200, `artifact ${id}`);
    return response.json();
  };

  /** Every artifact the daemon lists now, by id. */
  const listed = async () => {
    const response = await fetch(`${ctx.state.url}/api/open-artifacts.artifacts`, { headers: { Authorization: `Bearer ${ctx.state.token}` } });
    assert.equal(response.status, 200);
    return ((await response.json()).artifacts ?? []).map(a => a.id);
  };

  /** A real click in the middle of the element `selector`. */
  const clickOn = async (page, selector) => {
    assert.ok(await page.waitFor(`!!${q(selector)}`, 10000), `nothing matches ${selector}`);
    const at = await page.evaluate(`(() => { const e = ${q(selector)}; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await page.click(...at);
  };

  /** Empties the focused field with the keyboard. */
  const clearField = async page => {
    await page.press('a', { meta: process.platform === 'darwin', ctrl: process.platform !== 'darwin', commands: ['selectAll'] });
    await page.press('Delete');
  };

  /** Opens the dialog with the library's Import from link and waits until its input has the keyboard. */
  const openDialog = async page => {
    await clickOn(page, '[data-testid=import-link]');
    assert.ok(await page.waitFor(`!!${q(DIALOG)} && document.activeElement === ${q(INPUT)}`, 10000), 'the dialog is open, its input focused');
  };

  it('shares a page the way a person does', T, async () => {
    const login = await cli(['account', 'login']);
    assert.equal(login.code, 0, login.stderr);
    const shared = await cli(['share', ctx.original.id, '--yes']);
    assert.equal(shared.code, 0, shared.stderr);
    const [share] = ctx.fake.shares.values();
    assert.equal(share.status, 'live');
    ctx.shareId = share.id;
    ctx.pageLink = `${ctx.fake.meta.share_origin}/a/${share.id}`;
    ctx.copyLink = `${ctx.pageLink}/copy`;
  });

  it('(a) Import from link makes a copy from the copy link and opens it', T, async () => {
    assert.ok(ctx.copyLink, 'the page is shared');
    const page = await ctx.browser.load(`${ctx.state.url}/`, { ready: LIBRARY, ignore: IGNORE });
    try {
      assert.equal(await page.evaluate(`${q('[data-testid=import-link]')}.getAttribute('aria-label')`), 'Import from link');
      await openDialog(page);
      assert.equal(await page.evaluate(`${q(PRIMARY)}.disabled`), true, 'Make a copy is off with no link');
      assert.equal(await page.evaluate(`${q(PRIMARY)}.textContent`), 'Make a copy');

      // Text that is not such a link: a hint, and still off.
      await page.type('hello');
      assert.ok(await page.waitFor(`${q('#oa-import-hint')}?.textContent === 'This is not the link of an artifact shared to the web.'`, 5000), 'the hint shows');
      assert.equal(await page.evaluate(`${q(INPUT)}.getAttribute('aria-invalid')`), 'true');
      assert.equal(await page.evaluate(`${q(PRIMARY)}.disabled`), true);

      await clearField(page);
      await page.type(ctx.copyLink);
      assert.ok(await page.waitFor(`!${q(PRIMARY)}.disabled && !${q('#oa-import-hint')}`, 5000), 'Make a copy is on, no hint');
      const before = await listed();
      await page.press('Enter');

      // The copy opens in the page's place.
      let at = '';
      const moved = await until(async () => {
        at = await page.evaluate('location.pathname').catch(() => '');
        return /^\/a\/[^/]+\/?$/.test(at) && !at.includes(ctx.original.id);
      }, 30000);
      assert.ok(moved, `the copy did not open: at ${at}\n${ctx.daemonOut.slice(-2000)}`);
      const id = decodeURIComponent(at.split('/')[2]);
      assert.ok(!before.includes(id), 'a new artifact');
      const copy = await artifact(id);
      assert.equal(copy.type, 'page');
      assert.equal(copy.title, 'Launch notes');
      const got = filesOf(copy.root);
      assert.equal(got.get('index.html')?.toString('utf8'), PAGE_HTML, "the page's file, byte for byte");
      const marker = JSON.parse(got.get('.artifact.json').toString('utf8'));
      assert.equal(marker.id, id);
      assert.notEqual(marker.id, ctx.original.id);
      assert.notEqual(fs.realpathSync(copy.root), fs.realpathSync(ctx.original.root));
      const log = fs.readFileSync(path.join(ctx.home, 'logs', 'daemon.log'), 'utf8');
      assert.ok(log.includes(`audit: imported ${ctx.copyLink} (a copy of ${ctx.pageLink}) as ${id}`), 'the daemon log says what was copied');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it('(b) copies turned off: the dialog says so and nothing is written', T, async () => {
    assert.ok(ctx.copyLink, 'the page is shared');
    assert.equal((await cli(['share', ctx.original.id, '--no-copy'])).code, 0);
    // The refusal is the route's answer (403), which the tab reports as a failed request.
    const page = await ctx.browser.load(`${ctx.state.url}/`, { ready: LIBRARY, ignore: [...IGNORE, /HTTP 403: .*\/api\/open-artifacts\.artifacts\.import$/] });
    try {
      const before = await listed();
      const count = ctx.fake.contentRequests.length;
      await openDialog(page);
      await page.type(ctx.copyLink);
      assert.ok(await page.waitFor(`!${q(PRIMARY)}.disabled`, 5000), 'Make a copy is on');
      await clickOn(page, PRIMARY);
      assert.ok(await page.waitFor(`${q(`${DIALOG} [role=alert]`)}?.textContent === 'Its owner does not allow copies of it.'`, 30000), `the dialog says why: ${await page.evaluate(`${q(DIALOG)}?.innerText`)}`);
      // The input is given back, with the link still in it.
      assert.ok(await page.waitFor(`!${q(INPUT)}.disabled && document.activeElement === ${q(INPUT)}`, 5000), 'the input has the keyboard again');
      assert.equal(await page.evaluate(`${q(INPUT)}.value`), ctx.copyLink);
      assert.equal(await page.evaluate(`${q(PRIMARY)}.textContent`), 'Make a copy');
      assert.equal(ctx.fake.contentRequests.length, count, 'no file was read');
      assert.deepEqual((await listed()).sort(), before.sort(), 'nothing was added');
      assert.equal(await page.evaluate('location.pathname'), '/');
      await page.press('Escape');
      assert.ok(await page.waitFor(`!${q(DIALOG)}`, 5000), 'Escape closes the dialog');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  it('(c) a share page link pasted or dropped on the page opens the dialog with it', T, async () => {
    assert.ok(ctx.pageLink, 'the page is shared');
    const page = await ctx.browser.load(`${ctx.state.url}/`, { ready: LIBRARY, ignore: IGNORE });
    try {
      /** Fires a paste of `text` on the body (nothing focused), as the keyboard's paste does. */
      const paste = text =>
        page.evaluate(`(() => {
          document.activeElement?.blur?.();
          const data = new DataTransfer();
          data.setData('text/plain', ${JSON.stringify(text)});
          return document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
        })()`);
      assert.equal(await paste('just some words'), true, 'other text is left alone');
      await sleep(300);
      assert.equal(await page.evaluate(`!!${q(DIALOG)}`), false, 'no dialog for other text');

      assert.equal(await paste(` ${ctx.pageLink} `), false, 'the page takes the paste');
      assert.ok(await page.waitFor(`${q(INPUT)}?.value === ${JSON.stringify(ctx.pageLink)}`, 5000), 'the dialog opens with the link');
      assert.ok(await page.waitFor(`document.activeElement === ${q(INPUT)} && !${q(PRIMARY)}.disabled`, 5000), 'its input has the keyboard, Make a copy is on');
      // A click on the scrim closes it.
      await page.click(8, 8);
      assert.ok(await page.waitFor(`!${q(DIALOG)}`, 5000), 'a click outside closes the dialog');

      // Dropped as text on the page.
      const dropped = await page.evaluate(`(() => {
        const data = new DataTransfer();
        data.setData('text/uri-list', ${JSON.stringify(`# from the address bar\r\n${ctx.copyLink}`)});
        const target = document.querySelector('[data-testid=open-artifacts-page] .oa-content') ?? document.querySelector('[data-testid=open-artifacts-page]');
        const over = new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true });
        target.dispatchEvent(over);
        const drop = new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true });
        target.dispatchEvent(drop);
        return { over: over.defaultPrevented, drop: drop.defaultPrevented };
      })()`);
      assert.deepEqual(dropped, { over: true, drop: true }, 'the page takes the drag and the drop');
      assert.ok(await page.waitFor(`${q(INPUT)}?.value === ${JSON.stringify(ctx.copyLink)}`, 5000), 'the dialog opens with the dropped link');
      await clickOn(page, `${DIALOG} button[type=button]`);
      assert.ok(await page.waitFor(`!${q(DIALOG)}`, 5000), 'Cancel closes the dialog');
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });
});
