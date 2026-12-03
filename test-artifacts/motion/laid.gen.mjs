#!/usr/bin/env node
// Rebuilds the Motion fixture for layers laid over scenes: a clip with sound, a photo, a video and shapes in laid.json.
// Its two media files are made with ffmpeg (a test pattern with a tone, and a still of it). A plan and its runner are in
// shared.js and the card both scenes show in shared-1-kit.js.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'laid');
const cli = join(here, '..', '..', 'artifact-types', 'motion', 'scripts', 'cli.mjs');
if (!existsSync(cli)) {
  console.error('No Motion CLI yet: run npm run build first.');
  process.exit(1);
}

const blobs = join(root, '_blobs');
rmSync(root, { recursive: true, force: true });
mkdirSync(blobs, { recursive: true });
const ffmpeg = (...args) => {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (run.status !== 0) {
    console.error('ffmpeg is needed to make the fixture media.');
    process.exit(1);
  }
};
const clipFile = join(root, 'clip.tmp.mp4');
const photoFile = join(root, 'photo.tmp.png');
ffmpeg(
  '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24:duration=4',
  '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', 'baseline', '-crf', '32', '-c:a', 'aac', '-b:a', '48k', '-shortest', '-movflags', '+faststart', clipFile,
);
ffmpeg('-f', 'lavfi', '-i', 'mandelbrot=size=320x180', '-frames:v', '1', photoFile);
const blob = (file, ext) => {
  const bytes = readFileSync(file);
  const id = createHash('md5').update(bytes).digest('hex');
  writeFileSync(join(blobs, `${id}.${ext}`), bytes);
  rmSync(file);
  return id;
};
const clipId = blob(clipFile, 'mp4');
const photoId = blob(photoFile, 'png');

const scenes = {
  v: 1,
  stage: 'final',
  prompt: '2',
  width: 640,
  height: 360,
  fps: 24,
  background: '#f5efe6',
  palettes: [['#f5efe6', '#1c2430', '#4f8a5b', '#d98a3d']],
  scenes: [
    { id: 'intro', name: 'Intro', dur: 4, desc: 'A clip with its own sound under a title.' },
    { id: 'outro', name: 'Outro', dur: 3, desc: 'Closing title.' },
  ],
};

const css = `:root {
  --ground: #f5efe6;
  --main: #1c2430;
  --second: #4f8a5b;
  --accent: #d98a3d;
}
.wrap {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  background: var(--ground);
  color: var(--main);
  font: 600 28px system-ui;
}
.clip { width: 320px; height: 180px; }`;

// The plan: each scene's headline, and the clip the intro plays with its own sound.
const shared = `window.W ||= {};
W.plan = {
  intro: { title: 'Laid layers', clip: 'clip' },
  outro: { title: 'See you soon' },
};
W.run = (id, draw) => {
  const plan = W.plan[id];
  let move = null;
  kit.scene(id, {
    init(kit) {
      move = draw(kit, plan) || null;
    },
    render(t) {
      if (move) move(t);
    },
  });
};`;

const kitPart = `window.W ||= {};
W.card = (kit, plan) => {
  const wrap = kit.el('div', { class: 'wrap' });
  wrap.append(kit.el('h1', { text: plan.title }));
  return wrap;
};`;

const intro = `W.run('intro', (kit, plan) => {
  const wrap = W.card(kit, plan);
  wrap.append(kit.video(plan.clip, { sound: true, class: 'clip' }));
  kit.stage.append(wrap);
});`;

const outro = `W.run('outro', (kit, plan) => {
  kit.stage.append(W.card(kit, plan));
});`;

const laid = {
  v: 1,
  items: [
    { id: 'arrow1', kind: 'shape', name: 'Pointer', scene: 'intro', at: 0.5, dur: 3, box: { x: 0.08, y: 0.12, w: 0.2, h: 0.2 }, layer: 'front', shape: 'arrow', ink: 'accent', weight: 0.012, points: ['nw', 'se'] },
    { id: 'photo1', kind: 'photo', asset: 'photo', name: 'Fractal', scene: 'intro', at: 1, dur: 2.5, box: { x: 0.7, y: 0.06, w: 0.25, h: 0.25 } },
    { id: 'oval1', kind: 'shape', scene: 'outro', at: 0, dur: 2, box: { x: 0.4, y: 0.62, w: 0.2, h: 0.2 }, shape: 'oval', ink: 'second', outline: true, weight: 0.01 },
    { id: 'video1', kind: 'video', asset: 'clip', name: 'Pattern', scene: 'outro', at: 0.5, dur: 2, from: 1, level: 0, box: { x: 0.05, y: 0.6, w: 0.3, h: 0.3 }, fit: 'contain' },
  ],
  mutes: [],
};

const docs = {
  'film/meta': { v: 1, title: 'Motion layers test' },
  'film/script': { code: 'window.CUT = kit.scenes();' },
  'modules/scenes.json': { kind: 'json', text: JSON.stringify(scenes) },
  'modules/base.css': { kind: 'css', text: css },
  'modules/shared.js': { kind: 'js', text: shared },
  'modules/shared-1-kit.js': { kind: 'js', text: kitPart },
  'modules/scene-intro.js': { kind: 'js', text: intro },
  'modules/scene-outro.js': { kind: 'js', text: outro },
  'modules/laid.json': { kind: 'json', text: JSON.stringify(laid) },
  'assets/clip': { ref: '/_blob/' + clipId, mime: 'video/mp4', w: 320, h: 180 },
  'assets/photo': { ref: '/_blob/' + photoId, mime: 'image/png', w: 320, h: 180 },
};

const db = join(root, 'db');
for (const [doc, data] of Object.entries(docs)) {
  const file = join(db, doc + '.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data) + '\n');
}

process.exitCode = spawnSync(process.execPath, [cli, 'check', root], { stdio: 'inherit' }).status ?? 1;
