import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { agentStatus, markAsking, touchWaiter } from '../../type-server/src/agent.ts';
import { History, HISTORY_AGENT } from '../../type-server/src/history.ts';
import { latestAgentVersion } from '../src/agent-version.ts';

const cardUrl = new URL('../src/AgentChangeCard.tsx', import.meta.url);
const jsx = registerHooks({
  load(url, context, next) {
    if (url !== cardUrl.href) return next(url, context);
    const { code } = transformSync(readFileSync(cardUrl, 'utf8'), { loader: 'tsx', jsx: 'automatic' });
    return { format: 'module', source: code, shortCircuit: true };
  },
});
const { AgentChangeCard } = await import('../src/AgentChangeCard.tsx');
jsx.deregister();

test('the card describes work, then tells the viewer when their answer is needed', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'agent-change-card-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await touchWaiter(root);
  const working = await agentStatus(root, null, true);
  assert.match(renderToStaticMarkup(createElement(AgentChangeCard, { status: working })), /Agent is working/);

  await markAsking(root);
  const waiting = await agentStatus(root, null, false);
  const html = renderToStaticMarkup(createElement(AgentChangeCard, { status: waiting }));
  assert.match(html, /Agent is waiting for your answer/);
  assert.doesNotMatch(html, /is working|<button/);
});

test('a recorded agent version keeps its attribution after a human edit and offers its history', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'agent-change-history-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const history = new History(root);
  history.record(new Map([['project/tokens.json', Buffer.from('{"color":"blue"}')]]), HISTORY_AGENT);
  history.record(new Map([['project/tokens.json', Buffer.from('{"color":"green"}')]]),
    { id: 'owner', kind: 'person', name: 'Owner' });
  const files = history.fileChanges();
  const versions = history.versions().toReversed().map(({ n, first, at, author }) => ({
    n, first, at, author, files: files.get(n) ?? [],
  }));
  const status = await agentStatus(root, null, false);
  function openVersionHistory(): never {
    throw new Error('Rendering must leave the editor view in place');
  }
  const html = renderToStaticMarkup(createElement(AgentChangeCard, {
    status, version: latestAgentVersion(versions), onOpenHistory: openVersionHistory,
  }));
  assert.match(html, /Version 1 by Agent/);
  assert.match(html, /Added tokens\.json/);
  assert.match(html, /<button[^>]*>View history<\/button>/);
  assert.doesNotMatch(html, /Undo|Version 2/);
});
