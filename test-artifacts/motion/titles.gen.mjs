#!/usr/bin/env node
// Rebuilds the Motion fixture for titles a person writes and the Theme tab's Colors: three scenes, a base.css that
// names five colors with a part and three without, and a hand-titles.json with a title on each of two scenes.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'titles');
const cli = join(here, '..', '..', 'artifact-types', 'motion', 'scripts', 'cli.mjs');
if (!existsSync(cli)) {
  console.error('No Motion CLI yet: run npm run build first.');
  process.exit(1);
}

const scenes = {
  v: 1,
  stage: 'final',
  prompt: '2',
  width: 640,
  height: 360,
  fps: 24,
  background: '#14213d',
  scenes: [
    { id: 'open', name: 'Opening', dur: 3, desc: 'A plain field with a shape drifting across.' },
    { id: 'middle', name: 'Middle', dur: 3, desc: 'Three bars grow.', enter: 'fade' },
    { id: 'close', name: 'Closing', dur: 3, desc: 'The shape comes back and settles.', enter: { kind: 'wipe', dur: 0.6 } },
  ],
};

const css = `:root {
  --ground: #14213d;
  --main: #fca311;
  --second: #e5e5e5;
  --accent: #e76f51;
  --ink: #f8f9fa;
  --brand-teal: #2a9d8f;
  --brand-sand: #e9c46a;
  --shadow: #0b1324;
}
#stage { color: var(--ink); }
.field {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: var(--ground);
  font: 600 28px system-ui;
}
.field .shape { position: absolute; width: 90px; height: 90px; border-radius: 22px; background: var(--main); box-shadow: 0 10px 0 var(--shadow); }
.field .bar { position: absolute; bottom: 60px; width: 70px; border-radius: 8px 8px 0 0; }
.field .note { position: absolute; left: 32px; bottom: 24px; margin: 0; font-size: 16px; color: var(--second); }`;

const shared = `window.T ||= {};
T.length = 3;
T.ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
T.field = (kit, note) => {
  const field = kit.h('<div class="field"><p class="note"></p></div>');
  field.querySelector('.note').textContent = note;
  kit.stage.append(field);
  return field;
};
T.shape = (field) => {
  const shape = document.createElement('div');
  shape.className = 'shape';
  field.append(shape);
  return shape;
};`;

const sceneCode = {
  open: `let shape;
kit.scene('open', {
  init(kit) {
    shape = T.shape(T.field(kit, 'Opening'));
  },
  render(t) {
    const k = T.ease(Math.min(1, t / T.length));
    shape.style.left = (60 + k * 420).toFixed(1) + 'px';
    shape.style.top = '120px';
  },
});`,
  middle: `let bars;
kit.scene('middle', {
  init(kit) {
    const field = T.field(kit, 'Middle');
    const colors = ['var(--brand-teal)', 'var(--brand-sand)', 'var(--accent)'];
    bars = colors.map((color, i) => {
      const bar = document.createElement('div');
      bar.className = 'bar';
      bar.style.left = 180 + i * 100 + 'px';
      bar.style.background = color;
      field.append(bar);
      return bar;
    });
  },
  render(t) {
    bars.forEach((bar, i) => {
      const k = T.ease(Math.max(0, Math.min(1, t / T.length - i * 0.15)));
      bar.style.height = (k * (90 + i * 50)).toFixed(1) + 'px';
    });
  },
});`,
  close: `let shape;
kit.scene('close', {
  init(kit) {
    shape = T.shape(T.field(kit, 'Closing'));
  },
  render(t) {
    const k = T.ease(Math.min(1, t / T.length));
    shape.style.left = '275px';
    shape.style.top = (300 - k * 165).toFixed(1) + 'px';
    shape.style.transform = 'rotate(' + (90 - k * 90).toFixed(1) + 'deg)';
  },
});`,
};

// Two titles: one for the whole opening scene, one on a plate for a second of the middle scene.
const titles = {
  v: 1,
  titles: [
    { id: 'hello', scene: 'open', text: 'Hello there', x: 0.5, y: 0.22, size: 0.09, ink: 'main' },
    { id: 'bars', scene: 'middle', text: 'Three bars', x: 0.5, y: 0.2, size: 0.07, ink: '#ffffff', label: true, from: 0.5, to: 2 },
  ],
};

const docs = {
  'film/meta': { v: 1, title: 'Motion titles and colors test' },
  'film/script': { code: 'window.CUT = kit.scenes();' },
  'modules/scenes.json': { kind: 'json', text: JSON.stringify(scenes, null, 2) + '\n' },
  'modules/base.css': { kind: 'css', text: css },
  'modules/shared.js': { kind: 'js', text: shared },
  ...Object.fromEntries(Object.entries(sceneCode).map(([id, text]) => [`modules/scene-${id}.js`, { kind: 'js', text }])),
  'modules/hand-titles.json': { kind: 'json', text: JSON.stringify(titles) + '\n' },
};

const db = join(root, 'db');
rmSync(db, { recursive: true, force: true });
for (const [doc, data] of Object.entries(docs)) {
  const file = join(db, doc + '.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data) + '\n');
}

process.exitCode = spawnSync(process.execPath, [cli, 'check', root], { stdio: 'inherit' }).status ?? 1;
