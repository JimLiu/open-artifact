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
