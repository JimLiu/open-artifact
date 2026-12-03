// scene-clouds.js (W.highSky, W.cloudFlat, W.highFront: paints of shared-4-sky.js)
kit.scene('clouds', {
  init(kit) {
    const ground = kit.h('<div class="ground"><div class="copy" style="left:120px;top:110px"><h2 class="caption">Above the weather</h2></div></div>');
    kit.stage.append(ground);
    this.bg = FX.backdrop(kit, { into: ground, flat: 'var(--ground)', label: 'Cloud sea' });
    this.behind = this.bg.paint((c, d, f) => { W.highSky(c, d, f); if (FX.flat) W.cloudFlat(c, d, f); });
    this.sea = this.bg.shader(W.cloudGL);
    this.things = W.run(kit, 'clouds', this.bg, { balloon: W.balloon });
    this.before = this.bg.paint((c, d, f) => W.highFront(c, d, f));   // a wisp past the lens, the finish
    this.copy = ground.querySelector('.copy');
  },
  render(t) {
    const cam = W.cam('clouds', t), C = W.tones();
    this.behind({ cam });
    this.sea({ t, hz: 0.46, ox: (cam.x / kit.W) * 0.4, sx: 0.78, lit: 'var(--cloud)', dim: FX.mixHex(C.haze, C.cloud, 0.45), sky: 'var(--ground)', sun: C.sun });
    this.things(t);
    this.before({ t, cam });
    this.copy.style.opacity = kit.eo(kit.seg(t, 0.3, 1.1));
  },
});
