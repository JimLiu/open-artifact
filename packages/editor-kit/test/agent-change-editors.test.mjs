import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { launch } from '../../../e2e/lib/browser.mjs';
import { createTypeServer, markAsking, touchWaiter } from '../../type-server/src/index.ts';

const editorPaths = {
  whiteboard: 'db/board/meta.json',
  motion: 'db/film/meta.json',
  'design-system': 'project/guidelines.md',
};
const versionSummaries = {
  whiteboard: 'Edited Board title and order',
  motion: 'Edited film/meta',
  'design-system': 'Added guidelines.md',
};
const historyPanel = `document.querySelector('aside[aria-label="Version history"]')`;

for (const [type, path] of Object.entries(editorPaths)) {
  if (process.env.W2_EDITOR && process.env.W2_EDITOR !== type) continue;

  test(`${type} shows live work and opens history for a recorded agent change`, { timeout: 30000 }, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'agent-change-editor-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const server = createTypeServer({
      assetsDir: resolve(process.env.W2_ASSETS_DIR ?? 'dist/server'), secret: 'agent-change-editor',
      idleMs: 0, downloadsDir: join(root, 'downloads'),
    });
    await server.listen();
    t.after(() => server.stop());
    const opened = await server.open({ root, type, title: 'Agent changes' });
    await touchWaiter(root);
    const browser = await launch();
    t.after(() => browser.close());
    const page = await browser.load(opened.url, { ready: '!/Opening/.test(document.querySelector("#root")?.innerText ?? "Opening") && document.querySelector("#root")?.childElementCount > 0' });
    assert.deepEqual(page.problems.filter(problem => !problem.endsWith('/favicon.ico')), []);
    assert.ok(await page.waitFor(`fetch('_api/history').then(r => r.json()).then(list => list.versions.length > 0)`));

    const file = join(root, path);
    const changed = type === 'design-system'
      ? '# Typography\nUse the heading scale for section titles.\n'
      : JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), title: 'Agent edited the title' });
    await writeFile(file, changed);
    assert.ok(await page.waitFor(`[...document.querySelectorAll('[role="status"]')].some(node => node.textContent.includes('Agent is working'))`, 4500),
      'the editor shows active work after a real artifact write');
    assert.ok(await page.waitFor(`[...document.querySelectorAll('[role="status"]')].some(node => /Version \\d+ by Agent/.test(node.textContent))`),
      'the recorded agent version is attributed');

    await markAsking(root);
    server.agentChanged(opened.id);
    assert.ok(await page.waitFor(`[...document.querySelectorAll('[role="status"]')].some(node => node.textContent.includes('Agent is waiting for your answer'))`),
      'the editor shows the question that is blocking progress');
    const historyButton = `[...document.querySelectorAll('button')].find(button => button.textContent === 'View history')`;
    assert.equal(await page.evaluate(`Boolean(${historyPanel})`), false);
    const before = await page.evaluate('location.href');
    assert.equal(await page.evaluate(`(() => {
      const button = ${historyButton};
      button.focus();
      return document.activeElement === button;
    })()`), true);
    await page.press('Enter');
    assert.ok(await page.waitFor(`(${historyPanel})?.textContent.includes(${JSON.stringify(versionSummaries[type])})`),
      'the opened history lists the changed file or document');
    assert.equal(await page.evaluate('location.href'), before);
    assert.equal(await readFile(file, 'utf8'), changed);
    assert.equal(await page.crashed(), null);
  });
}
