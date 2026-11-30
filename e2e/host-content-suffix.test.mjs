// End-to-end test of a content origin with a label suffix (`OA_CONTENT_ORIGIN=http://{id}-oa.content.localhost:<port>`,
// the layout a one-zone Cloudflare site uses so its route can be `*-oa.example.com/*`) on the Node host, in Chrome:
// the owner signs in, uploads a page artifact's zip from the home page, and the page runs. Its inner shell is on the
// artifact's content host (`art-<id>-oa.content.localhost`), the page itself on its page host
// (`art-<id>--<opaque>-oa.content.localhost`), which the inner shell's CSP `frame-src` has to allow: a `*` may not share
// a label, so the source is `http://*.content.localhost:<port>`.
//
// Skipped (with the reason) with E2E_BROWSER=0, without Chrome, or before `npm run build`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { findChrome, launch } from './lib/browser.mjs';
import { zipFolder } from './lib/cloudflare.mjs';
import { clickOn } from './lib/host-page.mjs';
import { until } from './lib/http.mjs';
import { browserOff, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 180000 };
const MAIN = path.join(repoRoot, 'packages', 'host', 'src', 'node', 'main.ts');
const FIXTURE = path.join(repoRoot, 'e2e', 'fixtures', 'page-site');
/** In the page's own frame: a page host, with the suffix after the opaque part. */
const IN_PAGE = "/^art-[0-9a-z]+--[a-z2-7]{24}-oa\\.content\\.localhost$/.test(location.hostname)";
const IN_SHELL = "/^art-[0-9a-z]+-oa\\.content\\.localhost$/.test(location.hostname) && location.pathname.startsWith('/page/')";
const IGNORE = [/favicon\.ico/];
const sleep = ms => new Promise(r => setTimeout(r, ms));

function skip() {
  if (browserOff || !findChrome()) return 'no browser (E2E_BROWSER=0 or no Chrome)';
  const built = ['dist/daemon/shell/index.html', 'dist/daemon/home/index.html', 'dist/daemon/frame-host/client/shell.html', 'dist/daemon/frame-host/client/runtime.js'];
  const missing = built.filter(f => !fs.existsSync(path.join(repoRoot, f)));
  return missing.length ? `not built (npm run build): no ${missing.join(', ')}` : false;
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

/** `expression` in the first frame where `where` holds (undefined while there is none). */
const inFrame = (page, where, expression) => page.evaluateAll(`(${where}) ? (${expression}) : undefined`).then(values => values.find(v => v !== undefined && v !== null), () => undefined);

describe('host: a content origin with a label suffix, in Chrome', { skip: skip() }, () => {
  const ctx = {};

  before(async () => {
    const dir = tmpDir('host-content-suffix');
    ctx.port = await freePort();
    ctx.app = `http://localhost:${ctx.port}`;
    const env = {
      ...process.env,
      OA_DATA_DIR: path.join(dir, 'data'),
      OA_PORT: String(ctx.port),
      OA_BIND: '127.0.0.1',
      OA_APP_ORIGIN: ctx.app,
      OA_CONTENT_ORIGIN: `http://{id}-oa.content.localhost:${ctx.port}`,
    };
    delete env.OA_OWNER_KEY;
    delete env.OA_SIGNING_KEYS;

    const folder = path.join(dir, 'poll');
    fs.cpSync(FIXTURE, folder, { recursive: true });
    fs.writeFileSync(path.join(folder, '.artifact.json'), JSON.stringify({ type: 'page', title: 'Team poll', capabilities: { db: true } }));
    ctx.zip = path.join(dir, 'Team poll.zip');
    fs.writeFileSync(ctx.zip, await zipFolder(folder));

    ctx.log = '';
    ctx.host = spawn(process.execPath, [MAIN, 'serve'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    ctx.host.stdout.on('data', chunk => (ctx.log += chunk));
    ctx.host.stderr.on('data', chunk => (ctx.log += chunk));
    ctx.stopHost = () => ctx.host.exitCode === null && ctx.host.kill('SIGKILL');
    process.on('exit', ctx.stopHost);
    const signIn = () => /(http:\/\/\S+\/auth\/sign-in#key=\S+)/.exec(ctx.log)?.[1];
    await until(signIn, 30000);
    ctx.signIn = signIn();
    assert.ok(ctx.signIn, `the host printed no sign-in address:\n${ctx.log}`);
    ctx.browser = await launch();
  });

  after(async () => {
    await ctx.browser?.close();
    if (ctx.host) {
      const exited = new Promise(resolve => (ctx.host.exitCode !== null ? resolve() : ctx.host.once('exit', resolve)));
      ctx.host.kill('SIGTERM');
      await Promise.race([exited, sleep(5000)]);
      ctx.stopHost();
      process.off('exit', ctx.stopHost);
    }
    removeTmp();
  });

  it('starts with pages on, on hosts that end their first label with the suffix', () => {
    assert.match(ctx.log, new RegExp(`pages: +on \\(each page on its own host, <id>--<opaque>-oa\\.content\\.localhost:${ctx.port};`), ctx.log);
  });

  it('runs an uploaded page on its page host, framed by the inner shell on the content host', T, async () => {
    const { browser, app } = ctx;
    const page = await browser.load(ctx.signIn, { ready: "document.getElementById('key')?.value.length > 0", ignore: IGNORE });
    await clickOn(page, "document.querySelector('form[action=\"/auth/owner-key\"] button[type=submit]')", 'Sign in');
    assert.ok(await page.waitFor(`location.href === ${JSON.stringify(`${app}/`)} && !!document.querySelector('input[data-home-upload]')`, 20000), 'no home page with Upload');

    await page.cdp('Page.setInterceptFileChooserDialog', { enabled: true });
    await clickOn(page, "[...document.querySelectorAll('button')].find(e => e.textContent.trim().startsWith('Upload'))", 'Upload');
    const { result } = await page.cdp('Runtime.evaluate', { expression: "document.querySelector('input[type=file][data-home-upload]')" });
    assert.ok(result.objectId, 'the home page has no file input');
    await page.cdp('DOM.setFileInputFiles', { files: [ctx.zip], objectId: result.objectId });
    assert.ok(await page.waitFor('/^\\/a\\/art_[0-9a-z]+$/.test(location.pathname)', 30000), 'the upload did not open the artifact');
    const id = await page.evaluate('location.pathname.slice(3)');

    assert.ok(await until(async () => (await inFrame(page, IN_PAGE, "document.getElementById('status')?.textContent")) === 'ready', 60000), `the page did not run on its page host:\n${page.problems.join('\n')}`);
    const pageHost = await inFrame(page, IN_PAGE, 'location.hostname');
    assert.ok(pageHost.startsWith(`${id.replace('_', '-')}--`), pageHost);
    assert.equal(await inFrame(page, IN_SHELL, 'location.hostname'), `${id.replace('_', '-')}-oa.content.localhost`);
    assert.equal(await inFrame(page, IN_PAGE, "document.getElementById('logo').complete && document.getElementById('logo').naturalWidth > 0"), true, 'the file beside index.html did not load');
    assert.deepEqual(page.problems, []);
  });
});
