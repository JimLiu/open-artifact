#!/usr/bin/env node
// Rebuilds the two-scene Motion fixture used for playback, editing and export checks: a plan and its runner in
// shared.js, the cards both scenes show in shared-1-kit.js, a captioned narration line and a score of one S.scene per
// scene on the band's tracks.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'playback');
const cli = join(here, '..', '..', 'artifact-types', 'motion', 'scripts', 'cli.mjs');
if (!existsSync(cli)) {
  console.error('No Motion CLI yet: run npm run build first.');
  process.exit(1);
}

const narrationId = 'e3a9502b94fe4c9bd4a3d2e07f83ead2';
const scenes = {
  v: 1,
  stage: 'final',
  prompt: '2',
  width: 640,
  height: 360,
  fps: 24,
  background: '#f5efe6',
  palettes: [['#eef3f8', '#102033', '#51748c', '#2b5f8c']],
  scenes: [
    { id: 'intro', name: 'Intro', dur: 3, desc: 'Opening title and moving SVG shapes.' },
    { id: 'outro', name: 'Outro', dur: 2, desc: 'Closing title.' },
  ],
};

const css = `:root {
  --ground: #f5efe6;
  --main: #1c2430;
  --second: #4f8a5b;
  --accent: #d98a3d;
}
.wrap {
  width: 100%;
  height: 100%;
  display: grid;
  place-content: center;
  justify-items: center;
  background: var(--ground);
  color: var(--main);
  font: 600 28px system-ui;
}
.headline { margin: 12px; }`;

// The plan: each scene's headline and how fast the intro's shapes drift (pixels a second).
const shared = `window.W ||= {};
W.plan = {
  intro: { title: 'Hello motion', drift: 12 },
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
  wrap.append(kit.el('h1', { class: 'headline', text: plan.title }));
  return wrap;
};`;

const intro = `W.run('intro', (kit, plan) => {
  const wrap = W.card(kit, plan);
  wrap.append(kit.h(
    '<svg aria-label="Moving shapes" viewBox="0 0 180 100" width="180" height="100">' +
    '<g class="badge"><rect x="10" y="20" width="64" height="50" rx="8" fill="var(--accent)"/>' +
    '<circle cx="110" cy="54" r="22" fill="var(--second)"/></g></svg>'
  ));
  kit.stage.append(wrap);
  const badge = wrap.querySelector('.badge');
  return (t) => badge.setAttribute('transform', 'translate(' + (t * plan.drift).toFixed(2) + ' 0)');
});`;

const outro = `W.run('outro', (kit, plan) => {
  kit.stage.append(W.card(kit, plan));
});`;

// The first scene's note and the second's, on the keys track at 120 beats a minute (a beat is half a second).
const score = `kit.score((S, T) => {
  S.tempo(120);
  S.scene(T.intro, (n) => {
    n('keys', 0, 1, 72, 0.51, 'marimba');
  });
  S.scene(T.outro, (n) => {
    n('keys', 0, 1, 76, 0.47, 'marimba');
  });
});`;

const narration = `kit.narration((T) => ({ lines: [
  { at: T.intro + 0.3, text: 'Motion playback test.', audio: 'narration', dur: 1.7 },
] }));`;

const docs = {
  'film/meta': { v: 1, title: 'Motion playback test' },
  'film/script': { code: 'window.CUT = kit.scenes();' },
  'modules/scenes.json': { kind: 'json', text: JSON.stringify(scenes) },
  'modules/base.css': { kind: 'css', text: css },
  'modules/shared.js': { kind: 'js', text: shared },
  'modules/shared-1-kit.js': { kind: 'js', text: kitPart },
  'modules/scene-intro.js': { kind: 'js', text: intro },
  'modules/scene-outro.js': { kind: 'js', text: outro },
  'modules/score.js': { kind: 'js', text: score },
  'modules/narration.js': { kind: 'js', text: narration },
  'assets/narration': { ref: '/_blob/' + narrationId, mime: 'audio/mpeg' },
};

const db = join(root, 'db');
rmSync(db, { recursive: true, force: true });
for (const [doc, data] of Object.entries(docs)) {
  const file = join(db, doc + '.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data) + '\n');
}

process.exitCode = spawnSync(process.execPath, [cli, 'check', root], { stdio: 'inherit' }).status ?? 1;
