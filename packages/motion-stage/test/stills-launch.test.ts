import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { drawStills } from '../src/stills.ts';

const skip = process.platform === 'win32' ? 'the stand-in browser is a shell script' : false;

// A browser that writes down the switches it was started with and names a DevTools address nothing listens on, so
// `drawStills` gives up there. It becomes `sleep`, which `drawStills` then stops.
const STAND_IN = `#!/bin/sh
printf '%s\\n' "$@" > "$0.switches"
echo 'DevTools listening on ws://127.0.0.1:1/devtools/browser/none' >&2
exec sleep 30
`;

/** The switches `drawStills` starts its browser with on `platform`. */
async function switchesOn(platform: NodeJS.Platform): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'stills-launch-'));
  const browser = join(dir, 'browser');
  writeFileSync(browser, STAND_IN);
  chmodSync(browser, 0o755);
  const root = join(dir, 'film');
  mkdirSync(join(root, 'db', 'film'), { recursive: true });
  writeFileSync(join(root, 'db', 'film', 'meta.json'), '{}');

  const real = Object.getOwnPropertyDescriptor(process, 'platform')!;
  const chromePath = process.env.CHROME_PATH;
  const error = console.error;
  const said: string[] = [];
  Object.defineProperty(process, 'platform', { ...real, value: platform });
  process.env.CHROME_PATH = browser;
  console.error = (...parts: unknown[]): void => {
    said.push(parts.map(String).join(' '));
  };
  try {
    const code = await drawStills({ root, times: [0], scale: 1, mode: 'final', out: join(dir, 'out') }, '<!doctype html>');
    assert.equal(code, 1);
    assert.match(said.join('\n'), /could not reach Chromium/);
    return readFileSync(browser + '.switches', 'utf8').split('\n').filter(Boolean);
  } finally {
    Object.defineProperty(process, 'platform', real);
    if (chromePath === undefined) delete process.env.CHROME_PATH;
    else process.env.CHROME_PATH = chromePath;
    console.error = error;
    rmSync(dir, { recursive: true, force: true });
  }
}

test('on macOS, stills keeps its browser away from the login keychain', { skip }, async () => {
  const switches = await switchesOn('darwin');
  assert.ok(switches.includes('--use-mock-keychain'), switches.join(' '));
  assert.ok(switches.includes('--headless=new'), switches.join(' '));
});

test('elsewhere, stills adds no keychain switch', { skip }, async () => {
  const switches = await switchesOn('linux');
  assert.ok(!switches.includes('--use-mock-keychain'), switches.join(' '));
  assert.ok(switches.includes('--headless=new'), switches.join(' '));
});
