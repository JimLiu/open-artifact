#!/usr/bin/env node
// Rebuilds the Motion fixture written in the current format: a plan in shared.js, shared parts, every scene entrance
// and a score of one S.scene per scene on the band's tracks.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'entrances');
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
  background: '#16202c',
  palettes: [['#16202c', '#f4efe4', '#e0a458', '#4f8a8b']],
  scenes: [
    { id: 'dawn', name: 'Dawn', dur: 2.5, desc: 'The sun comes up over the hill.' },
    { id: 'noon', name: 'Noon', dur: 2.5, desc: 'The sun at its height.', enter: 'fade' },
    { id: 'dusk', name: 'Dusk', dur: 2.5, desc: 'The sun goes down.', enter: 'push' },
    { id: 'night', name: 'Night', dur: 2.5, desc: 'Stars come out.', enter: { kind: 'wipe', dur: 0.8 } },
    { id: 'end', name: 'The end', dur: 2.5, desc: 'Closing title.', enter: { kind: 'iris', dur: 1 } },
  ],
};

const css = `:root {
  --ground: #16202c;
  --main: #f4efe4;
  --sun: #e0a458;
  --hill: #4f8a8b;
}
.sky {
  position: absolute;
  inset: 0;
  overflow: hidden;
  font: 600 30px system-ui;
  color: var(--main);
}
.sky h1 { position: absolute; left: 0; right: 0; top: 36px; margin: 0; text-align: center; }`;

// The plan of the film, and the runner every scene draws with.
const shared = `window.W ||= {};
W.plan = {
  dawn: { sky: '#2d3a4e', sun: [0.2, 0.85, 0.55], title: 'Dawn' },
  noon: { sky: '#6fa3c7', sun: [0.5, 0.25, 0.25], title: 'Noon' },
  dusk: { sky: '#c2674a', sun: [0.8, 0.55, 0.85], title: 'Dusk' },
  night: { sky: '#0d1520', sun: null, title: 'Night' },
  end: { sky: '#4a3b6b', sun: null, title: 'The end' },
};
W.run = (id) => {
  const plan = W.plan[id];
  let parts;
  kit.scene(id, {
    init(kit) {
      parts = W.paint(kit, plan);
    },
    render(t) {
      W.move(parts, plan, t / W.length(id));
    },
  });
};
W.length = (id) => ({ dawn: 2.5, noon: 2.5, dusk: 2.5, night: 2.5, end: 2.5 })[id];`;

const kitPart = `W.ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
W.mix = (from, to, k) => from + (to - from) * k;
W.paint = (kit, plan) => {
  const sky = kit.h('<div class="sky"><h1></h1></div>');
  sky.style.background = plan.sky;
  sky.querySelector('h1').textContent = plan.title;
  kit.stage.append(sky);
  return { sky, sun: plan.sun ? W.sun(sky) : null, stars: plan.sun ? null : W.stars(sky), hill: W.hill(sky) };
};
W.move = (parts, plan, k) => {
  if (parts.sun && plan.sun) {
    const [x, from, to] = plan.sun;
    parts.sun.style.left = (x * 100).toFixed(2) + '%';
    parts.sun.style.top = (W.mix(from, to, W.ease(k)) * 100).toFixed(2) + '%';
  }
  if (parts.stars) parts.stars.style.opacity = Math.min(1, k * 2).toFixed(3);
};`;

const scenery = `W.sun = (sky) => {
  const sun = document.createElement('div');
  sun.style.cssText = 'position:absolute;width:72px;height:72px;margin:-36px;border-radius:50%;background:var(--sun)';
  sky.append(sun);
  return sun;
};
W.hill = (sky) => {
  const hill = document.createElement('div');
  hill.style.cssText = 'position:absolute;left:-10%;right:-10%;bottom:-40%;height:70%;border-radius:50%;background:var(--hill)';
  sky.append(hill);
  return hill;
};
W.stars = (sky) => {
  const stars = document.createElement('div');
  stars.style.cssText = 'position:absolute;inset:0';
  for (let i = 0; i < 24; i++) {
    const star = document.createElement('i');
    star.style.cssText = 'position:absolute;width:3px;height:3px;border-radius:50%;background:var(--main);left:' + ((i * 37) % 100) + '%;top:' + ((i * 53) % 55) + '%';
    stars.append(star);
  }
  sky.append(stars);
  return stars;
};`;

const scene = (id) => `W.run('${id}');`;

const score = `kit.score((S, T) => {
  S.tempo(96);
  S.scene(T.dawn, (n) => {
    n('pad', 0, 4, [57, 60, 64], 0.4, 'strings');
    n('keys', 2, 1, 69, 0.5, 'rhodes');
  });
  S.scene(T.noon, (n) => {
    n('lead', 0, 1, 72, 0.6, 'flute');
    n('lead', 1, 1, 76, 0.6, 'flute');
    n('drums', 0, 0.25, null, 0.8, 'punch');
    n('drums', 1, 0.25, null, 0.7, 'smack');
  });
  S.scene(T.dusk, (n) => {
    n('bass', 0, 2, 45, 0.7, 'synbass');
    n('keys', 0, 2, [60, 64, 67], 0.5, 'piano');
  });
  S.scene(T.night, (n) => {
    n('pad', 0, 4, [53, 57, 60], 0.35, 'pad');
    n('fx', 0, 1, null, 0.4, 'shimmer');
  });
  S.scene(T.end, (n) => {
    n('keys', 0, 3, [60, 64, 67, 72], 0.5, 'piano');
    n('pad', 0, 4, null, 0, 'filter');
  });
  S.master({ gain: -8, fadeOut: 1.5, pump: 4 });
});`;

const docs = {
  'film/meta': { v: 1, title: 'Motion current-format test' },
  'film/script': { code: 'window.CUT = kit.scenes();' },
  'modules/scenes.json': { kind: 'json', text: JSON.stringify(scenes, null, 2) + '\n' },
  'modules/base.css': { kind: 'css', text: css },
  'modules/shared.js': { kind: 'js', text: shared },
  'modules/shared-1-kit.js': { kind: 'js', text: kitPart },
  'modules/shared-2-scenery.js': { kind: 'js', text: scenery },
  ...Object.fromEntries(scenes.scenes.map(({ id }) => [`modules/scene-${id}.js`, { kind: 'js', text: scene(id) }])),
  'modules/score.js': { kind: 'js', text: score },
};

const db = join(root, 'db');
rmSync(db, { recursive: true, force: true });
for (const [doc, data] of Object.entries(docs)) {
  const file = join(db, doc + '.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data) + '\n');
}

process.exitCode = spawnSync(process.execPath, [cli, 'check', root], { stdio: 'inherit' }).status ?? 1;
