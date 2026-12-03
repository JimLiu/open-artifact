#!/usr/bin/env node
// Rebuilds the Motion fixture laid out in four aspect ratios with a second version: the bakery film of ratios.md, whose
// ratios module (shared-2-ratios.js) moves its shots for the tall and portrait frames, and "Night bake", a version
// with its own copy of every module in darker colours.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'bakery');
const cli = join(here, '..', '..', 'artifact-types', 'motion', 'scripts', 'cli.mjs');
if (!existsSync(cli)) {
  console.error('No Motion CLI yet: run npm run build first.');
  process.exit(1);
}

const scenes = {
  v: 1,
  stage: 'final',
  prompt: '2',
  width: 1920,
  height: 1080,
  fps: 30,
  background: '#f4e6d0',
  ratios: ['9:16', '1:1', '4:5'],
  scenes: [
    { id: 'oven', name: 'Oven', dur: 5, desc: 'A loaf rises in the oven, steam curling off it.' },
    { id: 'order', name: 'Order', dur: 4, desc: 'The camera pulls back to the counter, then in on the order note.', enter: 'fade' },
  ],
};

const css = (ground, main, crust, steam) => `#stage { --ground: ${ground}; --main: ${main}; --crust: ${crust}; --steam: ${steam}; }
.ground { position: absolute; inset: 0; overflow: hidden; background: var(--ground); }
.world { position: absolute; inset: 0; transform-origin: 50% 50%; }
.thing { position: absolute; }
.thing.loaf { border-radius: 46% 46% 30% 30%; background: var(--crust); }
.thing.steam { border-radius: 50%; background: radial-gradient(closest-side, var(--steam), transparent); }
.thing.counter { background: var(--main); opacity: 0.18; }
.oven-head { position: absolute; left: 120px; top: 140px; max-width: 760px; margin: 0; color: var(--main); font: 700 96px/1.02 Georgia, serif; }
.order-note { position: absolute; left: 120px; bottom: 120px; max-width: 700px; margin: 0; color: var(--main); font: 500 54px/1.15 Georgia, serif; }`;

// The plan: each scene's camera and the things in it, by the film's own frame.
const plan = `window.W ||= {};
W.plan = {
  scenes: [
    {
      id: 'oven',
      head: 'Fresh from the oven',
      cam: { zoom: [[0, 1, 'outCubic'], [5, 1.08]] },
      things: [
        { id: 'loaf', x: 1060, y: 420, w: 720, h: 480 },
        { id: 'steam', x: 1180, y: 160, w: 420, h: 320 },
      ],
    },
    {
      id: 'order',
      note: 'Two sourdough, one rye, for Maya at nine.',
      cam: { zoom: [[0, 1], [1, 1, 'inOutCubic'], [2.2, 1.25]], x: [[0, 0]], y: [[0, 0]] },
      things: [{ id: 'counter', x: 0, y: 760, w: 1920, h: 320 }],
    },
  ],
};`;

// The runner every scene draws with: keyframes, the camera and the things' boxes.
const runner = `const EASE = {
  outCubic: (k) => 1 - Math.pow(1 - k, 3),
  inOutCubic: (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
  outSine: (k) => Math.sin((k * Math.PI) / 2),
};
W.key = (keys, t, rest) => {
  if (!Array.isArray(keys) || keys.length === 0) return rest;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0, ease] = keys[i];
    const [t1, v1] = keys[i + 1];
    if (t < t1) return v0 + (v1 - v0) * (EASE[ease] ?? ((k) => k))((t - t0) / (t1 - t0));
  }
  return keys[keys.length - 1][1];
};
W.box = (thing, t) => {
  if (thing.at) {
    const [cx, cy, w, h] = thing.at;
    return { left: cx - w / 2, top: W.key(thing.y, t, cy) - h / 2, w, h };
  }
  return { left: thing.x, top: Array.isArray(thing.y) ? W.key(thing.y, t, 0) : thing.y, w: thing.w, h: thing.h };
};
W.run = (id) => {
  const scene = W.plan.scenes.find((one) => one.id === id);
  let parts;
  kit.scene(id, {
    init(kit) {
      const ground = kit.h('<div class="ground"><div class="world"></div></div>');
      const world = ground.querySelector('.world');
      const things = scene.things.map((thing) => {
        const box = kit.el('div', { class: 'thing ' + thing.id });
        world.append(box);
        return [thing, box];
      });
      if (scene.head) ground.append(kit.el('h1', { class: 'oven-head', text: scene.head }));
      if (scene.note) ground.append(kit.el('p', { class: 'order-note', text: scene.note }));
      kit.stage.append(ground);
      parts = { world, things };
    },
    render(t) {
      const zoom = W.key(scene.cam.zoom, t, 1);
      parts.world.style.transform = 'translate(' + W.key(scene.cam.x, t, 0) + 'px,' + W.key(scene.cam.y, t, 0) + 'px) scale(' + zoom + ')';
      for (const [thing, box] of parts.things) {
        const at = W.box(thing, t);
        box.style.cssText = 'left:' + at.left + 'px;top:' + at.top + 'px;width:' + at.w + 'px;height:' + at.h + 'px';
      }
    },
  });
};`;

// ratios.md's ratios module, as it stands there.
const ratios = `// modules/shared-2-ratios.js: where the bakery film's shots sit in its extra frames
window.W ||= {};
(() => {
  const home = '16:9'; // the film's own shape
  const sizes = { '16:9': '1920x1080', '9:16': '1080x1920', '1:1': '1080x1080', '4:5': '1080x1350' };
  const playing = \`\${kit.W}x\${kit.H}\`;
  W.aspect = Object.keys(sizes).find((shape) => sizes[shape] === playing) ?? home;
  W.byRatio = (value, perShape) => {
    if (W.aspect === home || !perShape || !Object.hasOwn(perShape, W.aspect)) return value;
    return perShape[W.aspect];
  };
  if (W.aspect === home) return; // the own frame: nothing below runs

  const tall = {
    style: \`
      .oven-head { left:90px !important; right:90px !important; top:300px !important; max-width:none !important }
      .order-note { left:90px !important; right:90px !important; top:330px !important; bottom:auto !important; max-width:none !important }\`,
    scenes: {
      oven: {
        cam: { zoom: [[0, 1.08, 'outCubic'], [5, 1.2]], y: [[0, 40]] },
        things: {
          loaf: { at: [540, 1240, 900, 600] },
          steam: { at: [540, 880, 360, 460], y: [[0, 900, 'outSine'], [5, 800]] },
        },
      },
      order: {
        cam: {
          zoom: [[0, 0.62], [1, 0.62, 'inOutCubic'], [2.2, 1.5]],
          x: [[0, 420], [1, 420, 'inOutCubic'], [2.2, 120]],
          y: [[0, -490], [1, -490, 'inOutCubic'], [2.2, -560]],
        },
      },
    },
  };
  const portrait = {
    style: '.oven-head { max-width:880px !important } .order-note { max-width:880px !important }',
    scenes: { oven: { things: { loaf: { at: [540, 860, 860, 580] } } } },
  };
  const shape = { '9:16': tall, '4:5': portrait }[W.aspect];
  if (!shape) return;
  if (shape.style) kit.css(shape.style);
  for (const scene of W.plan?.scenes ?? []) {
    const change = shape.scenes?.[scene.id];
    if (!change) continue;
    if (change.cam) scene.cam = change.cam;
    for (const thing of scene.things ?? []) {
      const given = change.things?.[thing.id];
      if (!given) continue;
      if (given.at) { delete thing.x; delete thing.y; } // a new box starts from its own centre
      Object.assign(thing, given);
    }
  }
})();`;

const modules = (colours) => ({
  'scenes.json': { kind: 'json', text: JSON.stringify(scenes, null, 2) + '\n' },
  'base.css': { kind: 'css', text: css(...colours) },
  'shared.js': { kind: 'js', text: plan },
  'shared-1-kit.js': { kind: 'js', text: runner },
  'shared-2-ratios.js': { kind: 'js', text: ratios },
  ...Object.fromEntries(scenes.scenes.map(({ id }) => [`scene-${id}.js`, { kind: 'js', text: `W.run('${id}');` }])),
});

const NIGHT = 'vnight1';
const docs = {
  'film/meta': { v: 1, title: 'Bakery' },
  'film/script': { code: 'window.CUT = kit.scenes();' },
  'film/versions': { v: 1 },
  ...Object.fromEntries(Object.entries(modules(['#f4e6d0', '#3b2a1e', '#c98a3c', '#ffffff'])).map(([name, data]) => [`modules/${name}`, data])),
  [`versions/${NIGHT}`]: { v: 1, name: 'Night bake', n: 2 },
  ...Object.fromEntries(Object.entries(modules(['#1d2333', '#f1e4cf', '#b5662c', '#9fb2d9'])).map(([name, data]) => [`version-modules/${NIGHT}.${name}`, { ...data, of: NIGHT }])),
};

const db = join(root, 'db');
rmSync(db, { recursive: true, force: true });
for (const [doc, data] of Object.entries(docs)) {
  const file = join(db, doc + '.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data) + '\n');
}

process.exitCode = spawnSync(process.execPath, [cli, 'check', root], { stdio: 'inherit' }).status ?? 1;
