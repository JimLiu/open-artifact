// modules/shared-3-balloon.js: the balloon and the windmill, things that show in more than one scene
window.W ||= {};
W.balloon = (c, o) => {                               // a thing: striped envelope, ropes, basket, in a box 200 by 300
  const C = W.tones(), L = W.light(C);
  c.globalAlpha *= o.show;
  c.scale(o.w / 200, o.h / 300);
  const half = (u) => 26 * u + 100 * Math.sin(Math.PI * Math.pow(u, 0.75)) * (1 - 0.35 * u);   // width of the envelope, top (0) to mouth (1)
  const side = Array.from({ length: 24 }, (_, i) => { const u = i / 23; return [half(u), -150 + 190 * u]; });
  const envelope = W.form([...side, ...side.slice(1).reverse().map(([x, y]) => [-x, y])], 1.5, 4);
  W.paint(c, envelope, o.color, L, (g) => {
    for (let k = -3; k < 4; k += 2) {                 // every other gore a paler cloth
      const band = [];
      for (let i = 0; i <= 12; i++) { const u = i / 12; band.push([half(u) * k / 4, -150 + 190 * u]); }
      for (let i = 12; i >= 0; i--) { const u = i / 12; band.push([half(u) * (k + 1) / 4, -150 + 190 * u]); }
      g.fillStyle = FX.mixHex(o.color, C.cloud, 0.45);
      g.beginPath(); FX.curve(g, band, true); g.fill();
    }
  });
  c.strokeStyle = FX.mixHex(C.ink, C.sky, 0.3);
  c.lineWidth = 1.6;
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 25, 42); c.lineTo(s * 20, 96); c.stroke(); }   // ropes down to the basket
  c.fillStyle = C.ink;
  c.fillRect(-9, 70, 18, 10);                         // the burner
  const basket = W.form([[-24, 96], [0, 94], [24, 96], [22, 120], [19, 138], [0, 140], [-19, 138], [-22, 120]], 0.8, 9);
  W.paint(c, basket, FX.mixHex(C.cloth, C.ink, 0.55), L, (g) => {
    g.strokeStyle = FX.rgba(C.ink, 0.35);
    for (let y = 102; y < 140; y += 7) { g.beginPath(); g.moveTo(-26, y); g.lineTo(26, y + 1); g.stroke(); }   // the weave
  });
};
W.mill = (c, o) => {                                  // a thing: a tower whose sails turn with o.t, in a box 170 by 250
  const C = W.tones(), L = W.light(C);
  c.globalAlpha *= o.show;
  c.scale(o.w / 170, o.h / 250);
  c.fillStyle = FX.rgba(C.ink, 0.25);
  c.beginPath(); c.ellipse(14, 124, 52, 6, 0, 0, FX.TAU); c.fill();   // its shadow on the grass, away from the sun
  const tower = W.form([[-17, -62], [0, -84], [17, -62], [22, 0], [31, 122], [0, 125], [-31, 122], [-22, 0]], 1, 2);
  W.paint(c, tower, o.color, L);
  const spin = 0.3 + o.t * 0.6;
  for (let k = 0; k < 4; k++) {                       // four sails round the hub
    c.save();
    c.translate(0, -68);
    c.rotate(spin + (k * Math.PI) / 2);
    W.paint(c, W.form([[4, -3], [104, -10], [108, 8], [8, 4]]), FX.mixHex(C.cloud, C.sky, 0.4), L);
    c.restore();
  }
};
