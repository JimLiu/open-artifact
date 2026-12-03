#!/usr/bin/env node
// Rebuilds the painted Motion fixture: two scenes on FX backdrops, the second with a fragment shader for its clouds.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'painted');
const source = join(here, 'painted-src');
const cli = join(here, '..', '..', 'artifact-types', 'motion', 'scripts', 'cli.mjs');
if (!existsSync(cli)) {
  console.error('No Motion CLI yet: run npm run build first.');
  process.exit(1);
}

const scenes = {
  v: 1,
  prompt: '2',
  stage: 'final',
  width: 1920,
  height: 1080,
  fps: 30,
  background: '#f6e7d2',
  scenes: [
    { id: 'field', name: 'Field', dur: 6, desc: 'A hot-air balloon lifts off a valley field at sunrise; the camera tilts up after it.' },
    { id: 'clouds', name: 'Clouds', dur: 5, desc: 'The balloon drifts over a sea of cloud drawn by a shader, painted flat where WebGL is missing.' },
  ],
};

const css = `#stage {
  --ground: #f6e7d2;
  --main: #22303c;
  --second: #3d5566;
  --accent: #e2763f;
  --grass: #6f8f55;
  --cloth: #c8553d;
  --cloud: #fbf6ef;
  --flame: #ffb347;
}
.ground { position: absolute; inset: 0; overflow: hidden; }
.copy { position: absolute; color: var(--main); }
.caption { margin: 0; font: 600 76px/1.05 Georgia, serif; }`;

const docs = {
  'film/meta': { v: 1, title: 'Painted balloon' },
  'film/script': { code: 'window.CUT = kit.scenes();' },
  'modules/scenes.json': { kind: 'json', text: JSON.stringify(scenes) },
  'modules/base.css': { kind: 'css', text: css },
};
for (const name of readdirSync(source).filter((n) => n.endsWith('.js')).sort()) {
  docs['modules/' + name] = { kind: 'js', text: readFileSync(join(source, name), 'utf8') };
}

const db = join(root, 'db');
rmSync(db, { recursive: true, force: true });
for (const [doc, data] of Object.entries(docs)) {
  const file = join(db, doc + '.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data) + '\n');
}

process.exitCode = spawnSync(process.execPath, [cli, 'check', root], { stdio: 'inherit' }).status ?? 1;
