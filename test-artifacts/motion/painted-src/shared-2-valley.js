// modules/shared-2-valley.js: the valley at sunrise, for every scene set there; written before scene-field.js
window.W ||= {};
W.valley = (c, d, f) => {                             // behind the things: sky, sun, ridges, the field, low mist
  const C = W.tones(), L = W.light(C), wide = f.W * 1.3, left = (f.W - wide) / 2;
  const sky = W.layer('valley-sky', f, wide, f.H * 1.2, (g) => {
    g.fillStyle = FX.lin(g, 0, 0, 0, f.H * 0.8, FX.mixHex(C.haze, C.sky, 0.7), C.sky, FX.mixHex(C.sky, C.sun, 0.5));
    g.fillRect(0, 0, wide, f.H * 1.2);
    W.scatter(14, 7, (r) => {                         // long thin clouds, lit from below
      g.fillStyle = FX.rgba(FX.mixHex(C.cloud, C.sun, r() * 0.5), 0.25 + r() * 0.3);
      g.beginPath();
      g.ellipse(r() * wide, f.H * (0.12 + r() * 0.3), 90 + r() * 210, 6 + r() * 10, 0, 0, FX.TAU);
      g.fill();
    });
  });
  c.drawImage(sky, left - d.cam.x * 0.1, -f.H * 0.1 - d.cam.y * 0.1, wide, f.H * 1.2);   // the sky barely moves
  FX.glow(c, f.W * 0.3 - d.cam.x * 0.1, f.H * 0.56 - d.cam.y * 0.1, f.H * 0.55, C.sun, 0.75);

  const ridges = W.layer('valley-ridges', f, wide, f.H * 0.55, (g) => {
    for (let k = 0; k < 3; k++) {                     // three ridges, palest at the back
      const top = [];
      for (let x = 0; x <= wide; x += 60) top.push([x, f.H * (0.1 + k * 0.1) + FX.noise(x / 420, k * 5 + 2) * 70]);
      const ridge = W.form([[-80, f.H * 0.6], ...top, [wide + 80, f.H * 0.6]]);
      W.paint(g, ridge, FX.mixHex(C.far, C.grass, k * 0.3), L);
    }
  });
  c.drawImage(ridges, left - d.cam.x * 0.3, f.H * 0.3 - d.cam.y * 0.3, wide, f.H * 0.55);

  const field = W.layer('valley-field', f, wide, f.H * 0.6, (g) => {
    const hill = [];
    for (let x = 0; x <= wide; x += 50) hill.push([x, 30 + FX.noise(x / 600, 11) * 26]);
    W.paint(g, W.form([[-80, f.H * 0.7], ...hill, [wide + 80, f.H * 0.7]]), C.grass, L, (h) => {
      W.scatter(420, 21, (r) => {                     // tufts, darker and bigger toward the front
        const x = r() * wide, y = 40 + r() ** 1.6 * f.H * 0.55, k = y / (f.H * 0.6);
        h.strokeStyle = FX.rgba(FX.shade(C.grass, -0.25 - r() * 0.2), 0.5);
        h.lineWidth = 1 + k * 3;
        h.beginPath(); h.moveTo(x, y); h.lineTo(x + 6 + k * 14, y - 2 - k * 6); h.stroke();
      });
    });
  });
  c.drawImage(field, left - d.cam.x * 0.7, f.H * 0.55 - d.cam.y * 0.7, wide, f.H * 0.6);

  for (let i = 0; i < 5; i++) {                       // low mist drifting right, slowly, with the time
    const x = ((i * 523 + d.t * 22) % (f.W + 900)) - 450, y = f.H * (0.6 + i * 0.03) - d.cam.y * 0.6;
    c.fillStyle = FX.rad(c, x, y, 0, 420, FX.rgba(C.cloud, 0.3), FX.rgba(C.cloud, 0));
    c.fillRect(x - 420, y - 420, 840, 840);
  }
};
W.valleyFront = (c, d, f) => {                        // in front of the things: grass by the lens, then the finish
  const C = W.tones(), wide = f.W * 1.3;
  const near = W.layer('valley-near', f, wide, f.H * 0.25, (g) => {
    W.scatter(260, 33, (r) => {                       // blades that lean, each its own height and shade
      const x = r() * wide, tall = 60 + r() * 140, lean = (r() - 0.5) * 60;
      g.strokeStyle = FX.mixHex(FX.shade(C.grass, -0.45), C.ink, r() * 0.3);
      g.lineWidth = 3 + r() * 4;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, f.H * 0.25); g.quadraticCurveTo(x + lean * 0.3, f.H * 0.25 - tall * 0.6, x + lean, f.H * 0.25 - tall); g.stroke();
    });
  });
  c.drawImage(near, (f.W - wide) / 2 - d.cam.x * 1.3, f.H * 0.8 - d.cam.y * 1.3, wide, f.H * 0.25);
  FX.bloom(c, f, 0.2);
  FX.vignette(c, f, 0.28);
  FX.grain(c, f, 0.05);
};
