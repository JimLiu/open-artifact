// shared.js: the film's plan, then the runner every painted scene draws it with (times count from each scene's start)
window.W ||= {};
W.plan = { v: 1,
  palette: ['ground', 'main', 'second', 'accent', 'grass', 'cloth', 'cloud', 'flame'],
  scenes: [
    { id: 'field', set: 'valley', note: 'The balloon leaves the field and the camera tilts up after it',
      cam: { y: [[0, 30, 'inOutQuad'], [6, -70]], zoom: [[0, 1.02, 'inOutQuad'], [6, 1.1]] },
      things: [
        { id: 'mill', label: 'Windmill', kind: 'figure', at: [1460, 640, 170, 250], color: 'second', depth: 0.9 },
        { id: 'balloon', label: 'Balloon', kind: 'figure', at: [760, 640, 300, 450], y: [[0, 700, 'inOutCubic'], [6, 430]],
          turn: [[0, 0, 'inOutSine'], [3, 3, 'inOutSine'], [6, -2]], color: 'cloth', depth: 0.15 } ] },
    { id: 'clouds', set: 'sky', note: 'Drifting over a sea of cloud', cam: { x: [[0, -50, 'inOutSine'], [5, 40]] },
      things: [
        { id: 'balloon', label: 'Balloon', kind: 'figure', at: [1160, 470, 340, 510], x: [[0, 1080, 'inOutSine'], [5, 1240]],
          y: [[0, 480, 'inOutSine'], [2.5, 455, 'inOutSine'], [5, 475]], color: 'cloth', depth: 0.3 } ] } ] };

// ---- the runner: eases, keyed values, the camera, the things, cached layers ----
{
  const powers = { Quad: 2, Cubic: 3, Quart: 4, Quint: 5 };
  const rising = {                                   // each curve as it starts slowly ("in"); out and inOut are built from it
    Sine: (x) => 1 - Math.cos((x * Math.PI) / 2),
    Expo: (x) => (x <= 0 ? 0 : Math.pow(2, 10 * (x - 1))),
    Circ: (x) => 1 - Math.sqrt(Math.max(0, 1 - x * x)),
    Back: (x) => { const s = 1.70158; return x * x * ((s + 1) * x - s); },
  };
  const curveOf = (name) => rising[name] || (powers[name] ? (x) => x ** powers[name] : null);
  W.ease = (name, x) => {
    if (name === 'hold') return 0;
    const parts = /^(inOut|in|out)([A-Z][a-z]+)$/.exec(name || '');
    const f = parts && curveOf(parts[2]);
    if (!f) return x;                                // linear, and any name it doesn't know
    if (parts[1] === 'in') return f(x);
    if (parts[1] === 'out') return 1 - f(1 - x);
    const firstHalf = x < 0.5, y = f(firstHalf ? 2 * x : 2 - 2 * x) / 2;
    return firstHalf ? y : 1 - y;
  };

  W.col = (c) => (typeof c === 'string' && !c.startsWith('#') ? FX.hex(`var(--${c})`) : c);   // palette name to hex

  W.key = (track, t) => {                           // a plain value, or keys [[second, value, ease], …] read at t
    if (!Array.isArray(track) || !Array.isArray(track[0])) return track;
    let i = 0;
    while (i < track.length - 1 && t >= track[i + 1][0]) i++;
    const [from, a, ease] = track[i], next = track[i + 1];
    if (!next || t <= from) return a;
    const k = W.ease(ease, (t - from) / (next[0] - from));
    return typeof a === 'number' ? a + (next[1] - a) * k : FX.mixHex(W.col(a), W.col(next[1]), k);
  };

  const cut = kit.json('scenes.json')?.scenes ?? [];
  const sceneOf = (id) => W.plan.scenes.find((s) => s.id === id);
  const lens = (scene, t) => {
    const read = (axis, rest) => W.key(scene.cam?.[axis] ?? rest, t);
    return { x: read('x', 0), y: read('y', 0), zoom: read('zoom', 1) };
  };
  W.cam = (id, t) => {                              // the camera; a small jump from the scene before, on the same set, is eased away
    const here = sceneOf(id), now = lens(here, t);
    const n = cut.findIndex((s) => s.id === id), last = n > 0 ? cut[n - 1] : null, before = last && sceneOf(last.id);
    if (!before || !here.set || before.set !== here.set) return now;
    const span = Math.min(3, cut[n].dur ?? 3);
    if (t >= span) return now;
    const end = lens(before, last.dur), start = lens(here, 0);
    const near = Math.abs(Math.log(end.zoom / start.zoom)) < 0.2 && Math.hypot(end.x - start.x, end.y - start.y) * start.zoom < kit.W / 8;
    if (!near) return now;
    const left = 1 - W.ease('inOutSine', Math.max(0, t) / span);
    for (const k of ['x', 'y', 'zoom']) now[k] += (end[k] - start[k]) * left;
    return now;
  };

  W.place = (id, thing, t, cam = W.cam(id, t)) => {   // where a thing is drawn: its keys, moved by the camera at its depth
    const th = typeof thing === 'string' ? sceneOf(id).things.find((x) => x.id === thing) : thing;
    const follow = 1 / (1 + (th.depth ?? 0));         // 1 travels with the camera, less lags behind it
    const zoom = 1 + (cam.zoom - 1) * follow;
    const dx = W.key(th.x ?? th.at[0], t) - cam.x * follow - kit.W / 2;
    const dy = W.key(th.y ?? th.at[1], t) - cam.y * follow - kit.H / 2;
    return { x: kit.W / 2 + dx * zoom, y: kit.H / 2 + dy * zoom, zoom: zoom * W.key(th.size ?? 1, t) };
  };

  W.run = (kit, id, bg, draw) => {                  // in init: a Layers row per thing; the function it returns goes in render
    const rows = (sceneOf(id).things ?? []).map((th) => [th, bg.thing(`${id}-${th.id}`, { label: th.label }, draw[th.id] ?? (() => {}))]);
    return (t) => {
      const cam = W.cam(id, t);
      for (const [th, row] of rows) {
        if (t < (th.in ?? -Infinity) || t > (th.out ?? Infinity)) continue;
        const p = W.place(id, th, t, cam), since = t - (th.in ?? 0), fill = W.key(th.color ?? 'main', t);
        row({ x: p.x, y: p.y, w: th.at[2] * p.zoom, h: th.at[3] * p.zoom,
          color: W.col(fill), show: W.key(th.show ?? 1, t), turn: W.key(th.turn ?? 0, t), t: since });
      }
    };
  };

  const kept = (W.painted ||= new Map());
  W.layer = (name, f, w, h, draw) => {              // w by h film pixels, painted once for each pixel scale and kept
    const had = kept.get(name);
    if (had && had.px === f.px) return had.canvas;
    const real = (n) => Math.ceil(n * f.px);
    const g = FX.mk(real(w), real(h));
    g.scale(f.px, f.px);
    draw(g);
    kept.set(name, { px: f.px, canvas: g.canvas });
    return g.canvas;
  };
}
