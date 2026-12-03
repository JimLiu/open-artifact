# Shaders for moving matter

Shaders are extra steps added to a scene's backdrop (paint.md), and they have no row in Layers. Use them for moving matter that brushes handle badly: sea and sky, clouds, fog, haze, smoke and flame, a splash or a pour, light coming through glass or water, an aurora, or a moving background someone requests. Reach for one in those cases, or whenever someone asks for a shader, and let it supply the scene's light. Paint everything else: the set, its things, and the light that falls on them.

- **It is a step, never the set.** It sits among the paints, usually right after the far set (a sea, a bank of cloud), followed by the things, then the front paint and the finish; smoke or a flame can come after the things. It never draws a thing of the plan, a person, an animal or a word, and never replaces a painted set (unless the person asked for a moving background).
- **No shader** on a flat look; none on brand unless their own look already uses that sort of gradient (motion.md §2); none in an overlay, behind the diagrams and charts of an explainer, or on a plain ground.

## A scene

```js
// modules/shared-4-sky.js: high sky over a sea of cloud, for every scene set up there
window.W ||= {};
W.cloudGL = FX.tnoise(52718) + `
uniform float t, hz, ox, sx; uniform vec3 lit, dim, sky, sun;
float puffs(vec2 p){                                  // four octaves, each turned a little so no grid shows
  float sum = 0., amp = .55; mat2 turn = mat2(.8, -.6, .6, .8);
  for (int k = 0; k < 4; k++) { sum += amp * tnoise(p); p = turn * p * 2.1; amp *= .45; }
  return sum;
}
void main(){
  float aspect = R.x / R.y, below = hz - uv.y;         // below: how far under the line of the cloud tops
  float depth = .3 / max(below + .04, .04);           // big near the line, small at the bottom of the frame
  vec2 p = vec2((uv.x - .5 + ox) * aspect * depth * .8, depth * 1.4 + t * .04);
  float n = puffs(p);
  float cover = smoothstep(-.02, .03, below + (n - .5) * .07);              // tops broken by the noise
  vec3 c = mix(dim, lit, smoothstep(.3, .75, n));                          // shaded hollows, lit crowns
  c += sun * .35 * exp(-abs(uv.x - sx) * aspect * 3.) * (1. - clamp(below / hz, 0., 1.));   // warm where the sun skims them
  c = mix(c, sky, exp(-max(below, 0.) * 14.) * .5);   // far off they fade into the sky
  o = vec4(c * cover, cover);                         // premultiplied
}`;
W.cloudFlat = (c, d, f) => {                          // the cloud sea painted, only where shaders can't run
  const C = W.tones(), top = f.H * 0.54;
  c.fillStyle = FX.lin(c, 0, top, 0, f.H, FX.mixHex(C.cloud, C.sky, 0.4), FX.mixHex(C.cloud, C.haze, 0.3));
  c.fillRect(0, top, f.W, f.H - top);
};
W.highSky = (c, d, f) => {                            // behind the cloud sea: a deep sky paling to the line, and the sun
  const C = W.tones(), wide = f.W * 1.3;
  c.fillStyle = FX.lin(c, 0, 0, 0, f.H * 0.6, FX.shade(C.haze, -0.2), FX.mixHex(C.haze, C.sky, 0.6), C.sky);
  c.fillRect(0, 0, f.W, f.H);
  FX.glow(c, f.W * 0.78 - d.cam.x * 0.1, f.H * 0.5, f.H * 0.6, C.sun, 0.8);
  const streaks = W.layer('sky-streaks', f, wide, f.H * 0.4, (g) => {
    W.scatter(10, 41, (r) => {
      g.fillStyle = FX.rgba(C.cloud, 0.12 + r() * 0.15);
      g.beginPath(); g.ellipse(r() * wide, f.H * (0.05 + r() * 0.3), 140 + r() * 260, 4 + r() * 6, 0, 0, FX.TAU); g.fill();
    });
  });
  c.drawImage(streaks, (f.W - wide) / 2 - d.cam.x * 0.2, 0, wide, f.H * 0.4);
};
W.highFront = (c, d, f) => {                          // in front: one wisp passing the lens, then the finish
  const C = W.tones(), x = f.W * 0.15 + d.t * 60 - d.cam.x * 1.4;
  c.fillStyle = FX.rad(c, x, f.H * 0.95, 0, 380, FX.rgba(C.cloud, 0.5), FX.rgba(C.cloud, 0));
  c.fillRect(x - 380, f.H * 0.95 - 380, 760, 760);
  FX.bloom(c, f, 0.25);
  FX.vignette(c, f, 0.25);
  FX.grain(c, f, 0.05);
};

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
```

Take the way it is built, never its place, its colors, its numbers or its seed.

## A flame on its thing

The balloon's burner: a flame that rides on a thing. The plan gives the close shot its own scene, `lift`, on the valley set, with the balloon held still (`at: [1100, 560, 360, 540]`, `depth: 0`, a camera barely moving).

```js
// modules/shared-5-burner.js: the burner's flame, a step after the things (the balloon itself stays a painted thing)
window.W ||= {};
W.burnGL = FX.tnoise(70913) + `
uniform float t, bx, by, s; uniform vec3 core, tip, white;
void main(){
  vec2 q = (px - vec2(bx, by)) / s;                   // 0, 0 at the nozzle, in flame lengths
  q.y = -q.y;                                         // up is +
  float up = clamp(q.y, 0., 1.5);
  float shimmer = tnoise(vec2(q.x * 3. + 1.7, q.y * 2.5 - t * 3.)) - .5;            // ripples climbing the flame
  float width = .22 * (1. - up / 1.1) + .03;                                          // a cone that narrows as it rises
  float body = 1. - smoothstep(width * .6, width, abs(q.x + shimmer * .12 * up));
  body *= smoothstep(-.05, .04, q.y) * (1. - smoothstep(.7, 1.05, up + shimmer * .2));
  vec3 c = mix(core, tip, smoothstep(.2, .9, up));                                    // yellow low, orange at the tip
  c = mix(c, white, 1. - smoothstep(0., .35, up));                                    // white-hot at the nozzle
  float halo = exp(-length(q - vec2(0., .4)) * 3.2) * .4 * (1. - body);              // light thrown into the envelope's mouth
  o = vec4(c * body + core * halo, body + halo);
}`;
W.burnFlat = (c, p) => FX.glow(c, p.x, p.y - 50 * p.zoom, 140 * p.zoom, W.tones().flame, 0.7);   // only where shaders can't run

// scene-lift.js
kit.scene('lift', {
  init(kit) {
    const ground = kit.h('<div class="ground"><div class="copy" style="left:120px;top:110px"><h2 class="caption">Burner on</h2></div></div>');
    kit.stage.append(ground);
    this.bg = FX.backdrop(kit, { into: ground, flat: 'var(--ground)', label: 'Burner close up' });
    this.behind = this.bg.paint((c, d, f) => W.valley(c, d, f));
    this.things = W.run(kit, 'lift', this.bg, { balloon: W.balloon });
    this.flame = this.bg.shader(W.burnGL);
    this.before = this.bg.paint((c, d, f) => { if (FX.flat) W.burnFlat(c, d.p); W.valleyFront(c, d, f); });
    this.copy = ground.querySelector('.copy');
  },
  render(t) {
    const cam = W.cam('lift', t), C = W.tones();
    const p = W.place('lift', 'balloon', t, cam), nozzle = { x: p.x, y: p.y + 126 * p.zoom, zoom: p.zoom };   // 70 of the box's 300, times 540 / 300
    this.behind({ t, cam });
    this.things(t);
    this.flame({ t, bx: nozzle.x, by: nozzle.y, s: 90 * p.zoom, core: 'var(--flame)', tip: 'var(--accent)', white: FX.mixHex(C.flame, '#ffffff', 0.7) });
    this.before({ cam, p: nozzle });
    this.copy.style.opacity = kit.eo(kit.seg(t, 0.3, 1.1));
  },
});
```

Take the way it is built, never its place, its colors, its numbers or its seed.

## Light and depth

- **The shader is the light.** At the heart of the matter put a bright core, inside a slowly fading glow (`exp(-d * k)`) that spills beyond it as translucent light across the painted set: a warm ring around a fire, a sunlit road of light over water or cloud. That glow lands on top of the paint, so wherever it crosses things keep its alpha low (.45 at most), and paint the matching light onto those things too (`W.light`).
- **Depth.** Toward the horizon or the back wall the matter turns paler and softer and drifts toward the sky's color; close by it has all its color and contrast. A step of see-through haze laid between the far paint and the middle one makes the distance believable.
- **Size.** When the matter itself is the subject of a scene (sea, fire, sky), make it fill at least a third of the frame, and let its uniforms carry it along slowly while the camera pushes in.
- **Finish** sits on top of everything, in the front paint as paint.md describes (`FX.grain`, `FX.vignette`), which gives shader and paint a single shared grain.

## The step

- **`this.x = this.bg.shader(glsl)`**, called in `init`, hands back a function. Each `render` calls it in its slot among the steps and passes all of its uniforms on every call. A uniform that has never been passed reads 0, and one omitted on a later call holds its previous value, so the frame would then depend on earlier frames. An `undefined` or `NaN` turns the backdrop into its flat color permanently.
- **The GLSL** is the body of an ES 3.0 fragment shader. It is handed `vec2 uv` (0 to 1, origin bottom left), `vec2 px` (film pixels, origin top left, as in the HTML) and `vec2 R` (device pixels; these vary with the player, so use `R` only for the aspect ratio), and it must write `vec4 o` on every path, since nothing clears it. Transparency is premultiplied: `vec4(c * a, a)`.
- **Uniforms.** A single number arrives as a `float`; two, three or four numbers arrive as `vec2`, `vec3` or `vec4`; a string is parsed as a CSS color into a `vec3`, without alpha. Every color comes in from the palette as a uniform (`'var(--cloud)'`, or a hex out of `W.tones()`), never hard-coded in the GLSL, so colors a person changes reach the shader as well. Time and the camera arrive as numbers.
- **Noise.** Begin the text with a single `FX.tnoise(seed)`, using an integer you choose of up to nine digits. That gives you `tnoise(vec2 or vec3)`, which is smooth, and `thash`, a value per cell; both run from 0 to 1 and match on every machine. Build noise from them, not from `fract(sin(…))`.
- **A GLSL error** reduces the scene to its name card, and stills from a machine without WebGL can't reveal that (look.md), so read the GLSL through before you send it. Don't write `#version`, `gl_FragColor` or `texture2D`, and don't declare your own `uv`, `px`, `R` or `o`. Give every float a point (`2.`). In `smoothstep` the first edge is always the smaller one; for a falling edge, write `1. - smoothstep(a, b, x)`. Pass JavaScript numbers as uniforms, never pasted in with `${…}`. Avoid identifiers that are reserved in GLSL or C++, such as `active`, `cast`, `filter`, `fixed`, `flat`, `half`, `input`, `long`, `output`, `patch`, `sample`, `short`, `smooth` and `union`.
- **On a thing** (a burner's flame, a pour into a glass), pass the shader the thing's point in film pixels, moved by camera x, y and zoom the same way the runner moves things, and draw around that point using `px`. Still paint the thing in full, since the thing is what has a row in Layers. On a slow machine the shader may freeze where it started, so hold the camera and that thing almost still through the scene, and leave the step out while the thing is hidden.
- **Without WebGL** (switched off, or a machine that can't run it), the step paints nothing and `FX.flat` is true; in that case alone, the paint next to it draws a simple stand-in for the matter, like the `…Flat` drawings above.
- **Share** one shader text per place on `W`, in the place's shared module (paint.md), and derive each scene's step from it with different uniforms. Each different text is compiled as the film loads, so a film should have only a few.

## How each matter moves

- **Water:** waves of noise stretched sideways and shrinking toward the horizon, drifting with `t`; glints only where the light lands.
- **Sky and cloud:** noise bent by more noise, drifting slowly, lit on the side that faces the sun.
- **Fog and haze:** translucent (alpha .6 at most), slotted in after the far paint and before the middle one, densest near the ground, always drifting.
- **Fire and smoke:** noise climbing through a flame-shaped mask, with a soft flicker and a hot core; smoke is translucent and widens as it climbs.
- **Light through glass or water:** caustics, a gentle web of ridged noise creeping across a painted floor or wall.
- **Pours, splashes, auroras:** a curved band whose edge noise breaks up, colored from the palette.
- **A moving background someone asks for:** two or three colors from their palette, slowly warped, and quiet behind the words and the product.

## Limits

- **Slow and safe.** Nothing in a shader flashes, or swings between dark and light, more than three times a second; a bolt of lightning flashes once. Words on top hold 4.5 to 1 against it as drawn, on ground it keeps calm for them.
- **Cost.** The shader runs for each pixel in each frame, transparent ones too, and an expensive one forces the player to render the whole scene at reduced resolution. Hence: no more than four octaves, loops of eight steps or fewer, no ray marching, and a single shader per scene (two if one is fog or haze).
- **Its first frame stands alone.** A slow machine may freeze the shader, often on the scene's opening frame, while the rest plays on. So that frame must already be right (no fog that a uniform fades up from zero), and nothing the story depends on may move only inside the shader.
- **Export** goes by paint.md's Cost: any movement of the picture happens within the shader via its uniforms; the canvas itself is never faded, rotated or clipped.
