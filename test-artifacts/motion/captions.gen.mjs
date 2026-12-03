#!/usr/bin/env node
// Rebuilds the Motion fixture for captions and photos: a talking clip with captions, the same clip split in two
// sharing them, and a photo scene. Needs ffmpeg for the clip and the picture. The three scenes are in the form the page
// writes for a clip and a photo, which it reads back to edit captions and photos, so they draw without the runner; the
// plan in shared.js says what each one shows, and the runner and the kit (shared-1-kit.js) are there for a scene drawn
// over them later.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'captions');
const cli = join(here, '..', '..', 'artifact-types', 'motion', 'scripts', 'cli.mjs');
if (!existsSync(cli)) {
  console.error('No Motion CLI yet: run npm run build first.');
  process.exit(1);
}

const blobs = join(root, '_blobs');
rmSync(root, { recursive: true, force: true });
mkdirSync(blobs, { recursive: true });

function make(name, args) {
  const file = join(blobs, name);
  const made = spawnSync('ffmpeg', ['-v', 'error', ...args, '-y', file], { encoding: 'utf8' });
  if (made.status !== 0) {
    console.error(made.error ? 'ffmpeg is needed to build this fixture.' : made.stderr);
    process.exit(1);
  }
  const id = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 32);
  const kept = join(blobs, `${id}.${name.split('.').pop()}`);
  writeFileSync(kept, readFileSync(file));
  rmSync(file);
  return '/_blob/' + id;
}

const clip = make('talk.mp4', [
  '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24',
  '-f', 'lavfi', '-i', 'sine=frequency=330',
  '-t', '8', '-c:v', 'libx264', '-crf', '34', '-preset', 'veryslow', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '48k', '-shortest', '-movflags', '+faststart',
]);
const picture = make('shop.png', ['-f', 'lavfi', '-i', 'testsrc=size=640x360', '-frames:v', '1']);

const said = [
  { at: 0.3, dur: 1.6, text: 'Welcome to the shop.' },
  { at: 2.1, dur: 1.5, text: 'Everything here is made by hand.' },
  { at: 4.2, dur: 1.4, text: 'Come in and look around.' },
  { at: 5.9, dur: 1.8, text: '欢迎再来。' },
];

const style = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain';
const clipScene = (id, from) => `const FROM = ${from};
const SAID = ${JSON.stringify(said)};
kit.scene(${JSON.stringify(id)}, {
  init(kit) {
    kit.stage.append(kit.video("talk.mp4", { sound: true, from: FROM, captions: SAID, style: '${style}' }));
  },
  render() {},
});
`;

const photoId = 'photo-ab12cd';
const photoScene = [
  `kit.scene(${JSON.stringify(photoId)}, {`,
  '  init(kit) {',
  `    kit.stage.append(kit.el('img', { src: kit.assets.url(${JSON.stringify(photoId + '.png')}), alt: '', style: 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain' }));`,
  '  },',
  '  render() {},',
  '});',
  '',
].join('\n');

// The plan: the stretch of the talking clip each clip scene plays, and the picture the photo scene shows.
const shared = `window.W ||= {};
W.plan = {
  talk: { clip: 'talk.mp4', from: 0, to: 4 },
  'talk-2': { clip: 'talk.mp4', from: 4, to: 8 },
  '${photoId}': { photo: '${photoId}.png' },
};
W.run = (id, draw) => {
  const plan = W.plan[id];
  let move = null;
  kit.scene(id, {
    init(kit) {
      move = draw(kit, W.frame(kit), plan) || null;
    },
    render(t) {
      if (move) move(t);
    },
  });
};`;

const kitPart = `window.W ||= {};
W.frame = (kit) => {
  const frame = kit.el('div', { style: 'position:absolute;inset:0' });
  kit.stage.append(frame);
  return frame;
};`;

const scenes = {
  v: 1,
  stage: 'final',
  prompt: '2',
  width: 640,
  height: 360,
  fps: 30,
  background: '#101418',
  fonts: {},
  palettes: [],
  scenes: [
    { id: 'talk', name: 'Talk', dur: 4, desc: 'The first half of a talking clip, with captions.' },
    { id: 'talk-2', name: 'Talk, part 2', dur: 4, desc: 'The rest of the same clip; its captions are shared.' },
    { id: photoId, name: 'Photo', dur: 3, desc: 'The shop front at night' },
  ],
};

const docs = {
  'film/meta': { v: 1, title: 'Motion captions and photos test' },
  'film/script': { code: 'window.CUT = kit.scenes();' },
  'modules/scenes.json': { kind: 'json', text: JSON.stringify(scenes) },
  'modules/shared.js': { kind: 'js', text: shared },
  'modules/shared-1-kit.js': { kind: 'js', text: kitPart },
  'modules/scene-talk.js': { kind: 'js', text: clipScene('talk', 0) },
  'modules/scene-talk-2.js': { kind: 'js', text: clipScene('talk-2', 4) },
  [`modules/scene-${photoId}.js`]: { kind: 'js', text: photoScene },
  'assets/talk.mp4': { ref: clip, mime: 'video/mp4', w: 320, h: 180, note: 'a test pattern with a tone, 0–8 s' },
  [`assets/${photoId}.png`]: { ref: picture, mime: 'image/png', w: 640, h: 360 },
};

const db = join(root, 'db');
for (const [doc, data] of Object.entries(docs)) {
  const file = join(db, doc + '.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data) + '\n');
}

process.exitCode = spawnSync(process.execPath, [cli, 'check', root], { stdio: 'inherit' }).status ?? 1;
