// scene-field.js
kit.scene('field', {
  init(kit) {
    const ground = kit.h('<div class="ground"><div class="copy" style="right:120px;top:110px;text-align:right"><h2 class="caption">Rising with the sun</h2></div></div>');
    kit.stage.append(ground);
    this.bg = FX.backdrop(kit, { into: ground, flat: 'var(--ground)', label: 'Valley at sunrise' });
    this.behind = this.bg.paint((c, d, f) => W.valley(c, d, f));                        // sky, ridges, the field, mist
    this.things = W.run(kit, 'field', this.bg, { mill: W.mill, balloon: W.balloon });  // one Layers row per thing of the plan
    this.before = this.bg.paint((c, d, f) => W.valleyFront(c, d, f));                  // grass at the lens, the finish
    this.copy = ground.querySelector('.copy');
  },
  render(t) {
    const cam = W.cam('field', t);
    this.behind({ t, cam });
    this.things(t);
    this.before({ cam });
    this.copy.style.opacity = kit.eo(kit.seg(t, 0.3, 1.1));
  },
});
