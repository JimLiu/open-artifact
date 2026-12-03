// modules/shared-1-kit.js: the one hand every drawing is made with
window.W ||= {};
W.tones = () => {                                     // every tone of the film, taken from the palette
  const sky = W.col('ground'), haze = W.col('second');
  return { sky, haze, ink: W.col('main'), grass: W.col('grass'), cloth: W.col('cloth'), cloud: W.col('cloud'), flame: W.col('flame'),
    sun: FX.mixHex(W.col('accent'), '#ffffff', 0.35), far: FX.mixHex(haze, sky, 0.55) };
};
W.light = (C) => ({ x: -0.6, y: -0.8, warm: FX.mixHex(C.sun, C.flame, 0.4), cool: FX.mixHex(C.haze, C.sky, 0.35) });   // low sun, upper left
W.form = (points, wobble = 0, seed = 1) => {          // a closed outline through the points, a little unsteady, and its bounds
  const shaken = points.map(([x, y], i) => [x + FX.noise(i * 0.7, seed) * wobble, y + FX.noise(seed, i * 0.7) * wobble]);
  const path = new Path2D();
  FX.curve(path, shaken, true);
  const xs = shaken.map((p) => p[0]), ys = shaken.map((p) => p[1]);
  return { path, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
W.paint = (c, form, col, L, inside) => {              // base color, any detail, then light across the form: warm toward L, cool away
  const mx = (form.x0 + form.x1) / 2, my = (form.y0 + form.y1) / 2, r = Math.max(1, Math.hypot(form.x1 - form.x0, form.y1 - form.y0) / 2);
  const lx = mx + L.x * r, ly = my + L.y * r;
  c.save();
  c.fillStyle = col;
  c.fill(form.path);
  c.clip(form.path);
  if (inside) inside(c);
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = FX.lin(c, lx, ly, mx - L.x * r, my - L.y * r, [0, '#ffffff'], [0.45, '#ffffff'], [1, L.cool]);
  c.fill(form.path);
  c.globalCompositeOperation = 'screen';
  c.fillStyle = FX.lin(c, lx, ly, mx, my, FX.rgba(L.warm, 0.5), FX.rgba(L.warm, 0));
  c.fill(form.path);
  c.restore();
};
W.scatter = (count, seed, put) => {                   // sets down many forms, each told its own seeded random function
  const r = FX.rng(seed);
  for (let i = 0; i < count; i++) put(r, i);
};
