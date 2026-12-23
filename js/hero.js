// The dot shape in the hero. All physics runs on the graphics card (WebGL2),
// so 300,000 dots stay smooth. Dots near the cursor are thrown aside and turn
// hot. Hot dots drift like smoke, and only head home once they have cooled.
{
const TUNE = {
  start: 150000,   // dots to begin with
  most: 300000,    // the slider's top end
  breakAt: .35,    // the shape shatters when fewer than this share of dots are in place
  readyAt: .85,    // a new shape can only shatter once this share has arrived
  reach: .24,      // how wide the cursor's push is
  clear: 40,       // how fast the space around the cursor empties
  cool: .25,       // how fast hot dots cool, per second
  shatter: 2.2,    // how hard the shape bursts
  spin: .12,       // turning speed
};
const MAX = TUNE.most, TAU = Math.PI * 2, rnd = Math.random;
const $ = s => document.querySelector(s), hero = $('#hero'), canvas = $('#shape');
const still = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- shapes: line() puts a dot on an edge, face() on a surface ---------- */
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const mul = (a, s) => [a[0]*s, a[1]*s, a[2]*s], add = (a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const unit = a => mul(a, 1 / (Math.hypot(...a) || 1)), mix = (a, b, t) => add(mul(a, 1 - t), mul(b, t));

// Faces of a convex solid, each as an ordered ring of corners.
const hull = V => {
  const seen = new Set, out = [];
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) for (let k = j + 1; k < V.length; k++) {
    let n = cross(sub(V[j], V[i]), sub(V[k], V[i]));
    if (Math.hypot(...n) < 1e-6) continue;
    n = unit(n); const d = dot(n, V[i]), s = V.map(v => dot(n, v) - d);
    if (s.some(x => x > 1e-4) && s.some(x => x < -1e-4)) continue;
    const ring = V.filter((_, q) => Math.abs(s[q]) < 1e-4), key = s.map(x => Math.abs(x) < 1e-4 ? 1 : 0).join('');
    if (seen.has(key)) continue; seen.add(key);
    const c = mul(ring.reduce(add), 1 / ring.length), u = unit(sub(ring[0], c)), w = cross(n, u);
    const ang = p => Math.atan2(dot(sub(p, c), w), dot(sub(p, c), u));
    out.push(ring.sort((a, b) => ang(a) - ang(b)));
  }
  return out;
};
const weighted = (items, size) => {
  let t = 0; const cum = items.map(i => t += size(i));
  return () => { const r = rnd() * t; let a = 0, b = cum.length - 1; while (a < b) { const m = (a + b) >> 1; cum[m] < r ? a = m + 1 : b = m } return items[a] };
};
const solid = (rings, bend = p => p) => {
  const edges = new Map, tris = [];
  for (const R of rings) R.forEach((p, i) => {
    const q = R[(i + 1) % R.length], k = [p, q].map(v => v.map(x => (x + 0).toFixed(3)).join()).sort().join('|'); edges.set(k, [p, q]);
    if (i > 1) tris.push([R[0], R[i - 1], p]);
  });
  const e = weighted([...edges.values()], ([a, b]) => Math.hypot(...sub(a, b)));
  const t = weighted(tris, ([a, b, c]) => Math.hypot(...cross(sub(b, a), sub(c, a))));
  return {
    line() { const [a, b] = e(); return bend(mix(a, b, rnd())) },
    face() { const [a, b, c] = t(), r = Math.sqrt(rnd()); return bend(mix(a, mix(b, c, rnd()), r)) },
  };
};
const P = (1 + Math.sqrt(5)) / 2, S2 = [-1, 1], scale = (V, s) => V.map(v => mul(v, s));
const cube = S2.flatMap(x => S2.flatMap(y => S2.map(z => [x, y, z])));
const spin = (a, b) => [[0, a, b], [b, 0, a], [a, b, 0]];
const ico = S2.flatMap(a => S2.flatMap(b => spin(a, b * P))).map(unit);
const dode = [...cube, ...S2.flatMap(a => S2.flatMap(b => spin(a / P, b * P)))].map(unit);
const tetra = s => cube.filter(v => v[0] * v[1] * v[2] === s).map(unit);
const knotAt = t => { const r = .62 + .27 * Math.cos(3 * t); return [r * Math.cos(2 * t), r * Math.sin(2 * t), .36 * Math.sin(3 * t)] };
const tube = (t, a, r) => {
  const p = knotAt(t), T = unit(sub(knotAt(t + .01), p)), N = unit(cross(T, [0, 0, 1])), B = cross(T, N);
  return add(p, add(mul(N, Math.cos(a) * r), mul(B, Math.sin(a) * r)));
};
const donut = (u, v) => { const r = .72 + .32 * Math.cos(v); return [r * Math.cos(u), .32 * Math.sin(v), r * Math.sin(u)] };
const strip = (u, w) => { const r = .78 + w * Math.cos(u / 2); return [r * Math.cos(u), w * Math.sin(u / 2), r * Math.sin(u)] };
const pick = n => Math.floor(rnd() * n) / n;
const quarter = ([a, b, c]) => { const [x, y, z] = [mix(a, b, .5), mix(b, c, .5), mix(c, a, .5)].map(unit); return [[a, x, z], [x, b, y], [z, y, c], [x, y, z]] };


const turn2 = (a, b, t) => [a * Math.cos(t) - b * Math.sin(t), a * Math.sin(t) + b * Math.cos(t)];
const ballPoint = r => { const y = rnd() * 2 - 1, a = rnd() * TAU, q = Math.sqrt(1 - y * y) * r; return [q * Math.cos(a), y * r, q * Math.sin(a)] };
const fuzz = s => (rnd() + rnd() + rnd() - 1.5) * s;

// A 4D cube, tilted in the fourth dimension, then seen in perspective.
const tesseract = () => {
  const corner = i => [1, 2, 4, 8].map(b => i & b ? 1 : -1), edges = [];
  for (let i = 0; i < 16; i++) for (const b of [1, 2, 4, 8]) if (!(i & b)) edges.push([corner(i), corner(i | b)]);
  const see = ([x, y, z, w]) => { [x, w] = turn2(x, w, .55); [y, w] = turn2(y, w, .35); const k = 1.04 / (2.7 - w); return [x * k, y * k, z * k] };
  return () => {
    const [p, q] = edges[Math.floor(rnd() * 32)], end = rnd() < .06, t = end ? 0 : rnd(), c = rnd() < .5 ? p : q;
    return see(end ? c.map(v => v + fuzz(.05)) : p.map((v, i) => v + (q[i] - v) * t));
  };
};
// A wire globe with a solid core, inside three crossed rings.
const gyroscope = () => {
  const rings = [[0, 0], [TAU / 4, .5], [TAU / 4, -1.1]];
  return () => {
    const r = rnd();
    if (r < .2) return ballPoint(.283);
    if (r < .62) {
      const flat = rnd() < .5, lat = flat ? (Math.floor(rnd() * 11) - 5) * TAU / 24 : (rnd() - .5) * TAU / 2, lon = flat ? rnd() * TAU : pick(16) * TAU, q = Math.cos(lat) * .833;
      return [q * Math.cos(lon), Math.sin(lat) * .833, q * Math.sin(lon)];
    }
    const [tilt, yaw] = rings[Math.floor(rnd() * 3)], a = rnd() * TAU; let x = Math.cos(a) * 1.083, y = Math.sin(a) * 1.083, z = 0;
    [y, z] = turn2(y, z, tilt); [x, z] = turn2(x, z, yaw); return [x, y, z];
  };
};
const helix = () => {
  const at = (s, side) => { const a = s * 2.4 * TAU + side * Math.PI; return [Math.cos(a) * .433, (s - .5) * 2.25, Math.sin(a) * .433] };
  return () => {
    if (rnd() < .7) return at(rnd(), rnd() < .5 ? 0 : 1).map(v => v + fuzz(.042));
    const s = pick(28) + 1 / 56; return mix(at(s, 0), at(s, 1), rnd());
  };
};
const knot = () => () => tube(rnd() * TAU, rnd() * TAU, .092 * (.9 + rnd() * .1));
const both = s => () => rnd() < .45 ? s.line() : s.face();

// name, and a function that returns a "give me one random point" function
const SHAPES = [
  ['icosahedron', () => both(solid(hull(ico)))],
  ['torus knot', knot],
  ['tesseract', tesseract],
  ['gyroscope', gyroscope],
  ['double helix', helix],
  ['torus', () => both({ line: () => rnd() < .55 ? donut(pick(20) * TAU, rnd() * TAU) : donut(rnd() * TAU, pick(8) * TAU), face: () => donut(rnd() * TAU, rnd() * TAU) })],
  ['dodecahedron', () => both(solid(hull(dode)))],
  ['star', () => both(solid([...hull(tetra(1)), ...hull(tetra(-1))]))],
  ['möbius strip', () => both({ line: () => rnd() < .6 ? strip(rnd() * TAU, rnd() < .5 ? -.34 : .34) : strip(pick(28) * TAU, (rnd() - .5) * .68), face: () => strip(rnd() * TAU, (rnd() - .5) * .68) })],
  ['geodesic sphere', () => both(solid(hull(ico).flatMap(quarter).flatMap(quarter), p => mul(unit(p), .86)))],
];
const fill = (out, point, from, to) => { for (let i = from * 3; i < to * 3; i += 3) { const p = point(); for (let a = 0; a < 3; a++) out[i + a] = p[a] * 1.2 + fuzz(.007) } };
const build = n => { const out = new Float32Array(MAX * 3); fill(out, SHAPES[n][1](), 0, MAX); return out };

/* ---------- shaders ---------- */
const MOVE = `#version 300 es
precision highp float;
layout(location=0) in vec3 at; layout(location=1) in vec4 go; layout(location=2) in vec3 home;
uniform mat3 turn; uniform vec3 place; uniform float size, dt, time, burst, reach;
uniform vec2 trail[8]; uniform int trailLen; uniform vec2 swipe;
out vec3 atNext; out vec4 goNext;
uint scramble(uint x){ x ^= x >> 16; x *= 0x85ebca6bu; x ^= x >> 13; x *= 0xc2b2ae35u; return x ^ (x >> 16); }
vec3 chance(uint n){ uvec3 u = uvec3(scramble(n * 3u + 1u), scramble(n * 3u + 2u), scramble(n * 3u + 3u)); return vec3(u) / 2147483647.5 - 1.; }
void main(){
  vec3 p = at, v = go.xyz; float heat = go.w; uint me = uint(gl_VertexID);
  if (trailLen > 0) {
    // where this dot appears on screen, and how far that is from the cursor's path
    vec3 seen = turn * p * size + place; float depth = max(-seen.z, .1); vec2 s = seen.xy / depth, gap = s - trail[0];
    for (int i = 1; i < trailLen; i++) {
      vec2 leg = trail[i] - trail[i-1], rel = s - trail[i-1];
      vec2 g = rel - leg * clamp(dot(rel, leg) / max(dot(leg, leg), 1e-10), 0., 1.);
      if (dot(g, g) < dot(gap, gap)) gap = g;
    }
    float far = length(gap) * depth, hit = 1. - smoothstep(reach * .25, reach, far);
    if (hit > 0.) {
      vec3 away = transpose(turn) * vec3(gap / max(length(gap), 1e-5), 0.);
      p += away * (reach - far) / size * hit * (1. - exp(-${TUNE.clear.toFixed(1)} * dt));
      v += (away * 2.4 + chance(me) * 1.6 + transpose(turn) * vec3(swipe / size, 0.) * .6) * hit * 16. * dt;
      heat = min(1., heat + hit * 12. * dt);
    }
  }
  if (burst > 0.) { v += chance(me + uint(time * 60.) * 6151u) * burst; heat = max(heat, .8); }
  vec3 q = p * 2.1 + time * vec3(.21, .17, .13);
  v += (sin(q.yzx) + cos(q.zxy * vec3(1.3, 1.1, 1.2))) * heat * .9 * dt;   // smoke
  v += (home - p) * mix(7., .15, heat) * dt;                              // the pull home, weak while hot
  v *= exp(-mix(3.9, .9, heat) * dt);
  atNext = p + v * dt; goNext = vec4(v, max(0., heat - ${TUNE.cool.toFixed(3)} * dt));
}`;
const NOTHING = `#version 300 es
precision mediump float; out vec4 o; void main(){ o = vec4(0.); }`;
const SHOW = `#version 300 es
precision highp float;
layout(location=0) in vec3 at; layout(location=1) in vec4 go;
uniform mat3 turn; uniform vec3 place, cold, hot; uniform vec2 lens; uniform float size, px, alpha; out vec4 ink;
void main(){
  vec3 s = turn * at * size + place; float d = -s.z, glow = smoothstep(.06, .6, go.w);
  gl_Position = vec4(s.xy * lens, 0., d);
  gl_PointSize = min(px * 3., px * 4.4 / max(d, .1) * (1. + go.w * .7));
  ink = vec4(mix(cold, hot, glow), alpha * (1. + glow * .5) * smoothstep(1., 2.4, d));
}`;
const INKED = `#version 300 es
precision mediump float; in vec4 ink; out vec4 o; void main(){ o = vec4(ink.rgb * ink.a, ink.a); }`;

/* ---------- graphics card setup ---------- */
const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
const F = gl && gl.FLOAT, SAMPLE = 4096, sampled = new Float32Array(SAMPLE * 3);
let G, side = 0, probe = null;
const compile = (vs, fs, outs) => {
  const p = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s) }
  if (outs) gl.transformFeedbackVaryings(p, outs, gl.SEPARATE_ATTRIBS);
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || 'shader failed');
  return { p, u: new Proxy({}, { get: (o, n) => o[n] ??= gl.getUniformLocation(p, n) }) };
};
const setup = homeData => {
  const store = (d, use) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, use); return b };
  // start as a wide cloud of hot dust, which then gathers into the first shape
  const dust = new Float32Array(MAX * 3), heat = new Float32Array(MAX * 4);
  for (let i = 0; i < MAX; i++) { dust.set(ballPoint(1.5 + Math.cbrt(rnd()) * 3), i * 3); heat[i * 4 + 3] = .7 + rnd() * .3 }
  const at = [0, 1].map(() => store(dust, gl.DYNAMIC_COPY)), go = [0, 1].map(() => store(heat, gl.DYNAMIC_COPY)), home = store(homeData, gl.STATIC_DRAW);
  const vaos = [0, 1].map(i => { const v = gl.createVertexArray(); gl.bindVertexArray(v); [[at[i], 3], [go[i], 4], [home, 3]].forEach(([b, n], l) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, F, false, 0, 0) }); return v });
  gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
  const into = [0, 1].map(i => { const t = gl.createTransformFeedback(); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, t); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, at[i]); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, go[i]); return t });
  gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null);
  G = { at, home, vaos, into, move: compile(MOVE, NOTHING, ['atNext', 'goNext']), show: compile(SHOW, INKED) };
  side = 0; probe = null; gl.enable(gl.BLEND);
};

/* ---------- which shapes are in the rotation ---------- */
let off = []; try { off = JSON.parse(localStorage.shapesOff || '[]') } catch {}
const names = SHAPES.map(s => s[0]);
const active = () => { const l = names.map((_, i) => i).filter(i => !off.includes(names[i])); return l.length ? l : [0] };
const after = i => { const l = active(); return l.find(n => n > i) ?? l[0] };
let shape = active()[0], homeData, next = -1, nextData = null, ticket = 0, leave = false;
// Build the next shape in small pieces while the page is idle, so shattering never stutters.
const idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 300 }) : f => setTimeout(f, 30);
const prepare = n => {
  if (n === next) return;
  next = n; nextData = null; const mine = ++ticket, out = new Float32Array(MAX * 3), point = SHAPES[n][1](); let i = 0;
  const piece = () => { if (mine !== ticket) return; const to = Math.min(MAX, i + 15000); fill(out, point, i, to); i = to; if (i < MAX) idle(piece); else { nextData = out; if (leave) shatter() } };
  idle(piece);
};

/* ---------- integrity: the share of dots in place, read back without waiting on the card ---------- */
const measure = () => {
  if (!probe) {
    const b = gl.createBuffer(); gl.bindBuffer(gl.COPY_READ_BUFFER, G.at[side]); gl.bindBuffer(gl.COPY_WRITE_BUFFER, b);
    gl.bufferData(gl.COPY_WRITE_BUFFER, SAMPLE * 12, gl.STREAM_READ); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, SAMPLE * 12);
    gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
    probe = { b, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t: time, stale: false }; return null;
  }
  if (time - probe.t < .08) return null;
  const s = gl.clientWaitSync(probe.sync, 0, 0); if (s === gl.TIMEOUT_EXPIRED) return null;
  const { b, stale } = probe; gl.deleteSync(probe.sync); probe = null; let n = 0;
  gl.bindBuffer(gl.COPY_READ_BUFFER, b); gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, sampled); gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.deleteBuffer(b);
  if (stale) return null;
  for (let i = 0; i < SAMPLE * 3; i += 3) if (Math.hypot(sampled[i] - homeData[i], sampled[i + 1] - homeData[i + 1], sampled[i + 2] - homeData[i + 2]) < .06) n++;
  return n / SAMPLE;
};
const shatter = () => {
  homeData = nextData ?? build(next); shape = next; next = -1; nextData = null; ticket++; leave = false;
  gl.bindBuffer(gl.ARRAY_BUFFER, G.home); gl.bufferSubData(gl.ARRAY_BUFFER, 0, homeData); gl.bindBuffer(gl.ARRAY_BUFFER, null);
  if (probe) probe.stale = true;
  ready = false; burst = TUNE.shatter; label(); prepare(after(shape));
};

/* ---------- layout and pointer ---------- */
const CAM = 4.4, TAN = Math.tan(19 * Math.PI / 180);
let W = 1, H = 1, R = 1, size = 1, ox = 0, oy = 0, live = TUNE.start;
const resize = () => {
  W = hero.clientWidth; H = hero.clientHeight; R = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.round(W * R); canvas.height = Math.round(H * R);
  const wide = W / H, halfH = TAN * CAM;
  if (W > 860) { size = Math.min(.85, .62 * wide); ox = halfH * wide * .42; oy = .2 }
  else { size = Math.min(1, Math.max(.5, wide * 1.12)); ox = 0; oy = halfH * .27 }
};
let trail = [], inside = false, spot = null;
const toLens = (x, y) => [(x / W * 2 - 1) * TAN * W / H, (1 - y / H * 2) * TAN];
const quit = () => { inside = false; spot = null; trail = [] };
const aim = e => {
  if (e.target.closest('.panel button,.panel input,#shapes')) return quit();
  const r = canvas.getBoundingClientRect(), all = e.getCoalescedEvents?.() ?? [];
  for (const m of all.length ? all : [e]) trail.push(toLens(m.clientX - r.left, m.clientY - r.top));
  if (trail.length > 300) trail.splice(1, 150);
  inside = true;
};
hero.addEventListener('pointermove', aim, { passive: true }); hero.addEventListener('pointerdown', aim, { passive: true });
hero.addEventListener('pointerleave', quit); hero.addEventListener('pointercancel', quit);
hero.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') quit() });

/* ---------- one frame ---------- */
let time = 0, angle = .4, burst = 0, ready = false, shownPct = -1, cold = [1, 1, 1], hot = [1, .3, .1], dark = true;
const inks = () => { cold = INK.dotRGB.map(c => c / 255); hot = INK.hotRGB.map(c => c / 255); dark = document.documentElement.dataset.theme !== 'light' };
const frame = dt => {
  time += dt; if (!still.matches) angle += dt * TUNE.spin;
  const tilt = .38 + Math.sin(time * .13) * .12, a = Math.cos(angle), b = Math.sin(angle), c = Math.cos(tilt), d = Math.sin(tilt);
  const turn = [a, 0, -b, b * d, c, a * d, b * c, -d, a * c], place = [ox, oy, -CAM];
  // up to 8 points of the path the cursor took since the last frame
  const n = Math.min(8, trail.length), path = new Float32Array(16); let swipe = [0, 0];
  for (let i = 0; i < n; i++) path.set(trail[n < 2 ? 0 : Math.round(i * (trail.length - 1) / (n - 1))], i * 2);
  if (inside && trail.length) {
    const now = trail[trail.length - 1]; if (spot) { swipe = [0, 1].map(i => (now[i] - spot[i]) * CAM / dt); const l = Math.hypot(...swipe); if (l > 6) swipe = swipe.map(v => v * 6 / l) }
    spot = now; trail = [now];
  }
  const share = measure();
  if (share !== null) {
    const pct = Math.round(share * 100);
    if (pct !== shownPct) { shownPct = pct; $('#bar').style.transform = `scaleX(${share})`; $('#pct').textContent = pct + '%' }
    if (share >= TUNE.readyAt) ready = true; else if (ready && share < TUNE.breakAt) shatter();
  }
  const both = u => { gl.uniformMatrix3fv(u.turn, false, turn); gl.uniform3fv(u.place, place); gl.uniform1f(u.size, size) };
  const { move, show, vaos, into } = G, to = 1 - side;
  gl.useProgram(move.p); both(move.u);
  gl.uniform1f(move.u.dt, dt); gl.uniform1f(move.u.time, time); gl.uniform1f(move.u.burst, burst); gl.uniform1f(move.u.reach, TUNE.reach);
  gl.uniform2fv(move.u.trail, path); gl.uniform1i(move.u.trailLen, n); gl.uniform2fv(move.u.swipe, swipe); burst = 0;
  gl.bindVertexArray(vaos[side]); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, into[to]); gl.enable(gl.RASTERIZER_DISCARD);
  gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, live); gl.endTransformFeedback();
  gl.disable(gl.RASTERIZER_DISCARD); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); side = to;

  gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.blendFunc(gl.ONE, dark ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);   // in the dark, overlapping dots add up and glow
  gl.useProgram(show.p); both(show.u);
  // fewer dots draw brighter, more draw dimmer, so the shape keeps its weight
  const even = Math.min(3, Math.max(.6, Math.sqrt(TUNE.start / live)));
  gl.uniform2f(show.u.lens, H / W / TAN, 1 / TAN); gl.uniform1f(show.u.px, 1.3 * R); gl.uniform3fv(show.u.cold, cold); gl.uniform3fv(show.u.hot, hot);
  gl.uniform1f(show.u.alpha, Math.min(1, (dark ? .3 : .42) * Math.min(1, size * size * 1.5) * even));
  gl.bindVertexArray(vaos[side]); gl.drawArrays(gl.POINTS, 0, live); gl.bindVertexArray(null);
};

/* ---------- the shape checklist ---------- */
const menu = $('#shapes'), pickBtn = $('#pick'), boxes = $('#shapeList'), two = n => String(n).padStart(2, '0');
names.forEach(n => { const l = document.createElement('label'), b = document.createElement('input'); b.type = 'checkbox'; b.id = 'shape-' + n.replace(/\W+/g, '-'); b.onchange = () => choose(names.filter((_, i) => boxes.children[i].firstChild.checked)); l.append(b, n); boxes.append(l) });
const label = () => {
  const l = active(), on = l.includes(shape) ? shape : after(shape); $('#shapeName').textContent = `${two(l.indexOf(on) + 1)}/${two(l.length)} ${names[on]}`;
  [...boxes.children].forEach((x, i) => { const b = x.firstChild; b.checked = l.includes(i); b.disabled = b.checked && l.length === 1; x.classList.toggle('up', i === on) });
  $('#shapeCount').textContent = `${l.length} of ${names.length} on`; $('#allShapes').disabled = l.length === names.length; $('#onlyShape').disabled = l.length === 1;
};
const choose = keep => {
  if (!keep.length) return;
  off = names.filter(n => !keep.includes(n)); try { localStorage.shapesOff = JSON.stringify(off) } catch {}
  leave = !active().includes(shape); label(); prepare(after(shape)); if (leave && nextData && gl) shatter();
};
const open = v => { menu.hidden = !v; pickBtn.setAttribute('aria-expanded', v) };
$('#allShapes').onclick = () => choose(names); $('#onlyShape').onclick = () => { const l = active(); choose([names[l.includes(shape) ? shape : after(shape)]]) };
pickBtn.onclick = () => open(menu.hidden);
addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { open(false); pickBtn.focus() } });
addEventListener('pointerdown', e => { if (!e.target.closest('.panel')) open(false) });

/* ---------- the slider, with a bubble on a loose spring ---------- */
const count = $('#count'), bubble = $('#bubble'); let bx = null, bv = 0, pop = 0, pv = 0, shown = false, held = false, moving = false, bt = 0, timer;
const say = () => { const t = live.toLocaleString('en-US'); $('#countOut').textContent = bubble.textContent = t; count.setAttribute('aria-valuetext', t) };
const sway = now => {
  const dt = Math.min(.033, Math.max(.001, (now - bt) / 1000)); bt = now;
  const x = count.offsetLeft + 9 + (count.value - count.min) / (count.max - count.min) * (count.offsetWidth - 18), want = shown ? 1 : 0; bx ??= x;
  if (still.matches) { bx = x; bv = pv = 0; pop = want }
  else { bv += ((x - bx) * 240 - bv * 13) * dt; bx += bv * dt; pv += ((want - pop) * 340 - pv * 18.4) * dt; pop += pv * dt }
  const k = Math.max(0, pop), long = 1 + Math.min(.45, Math.abs(bv) / 2200), lean = Math.max(-38, Math.min(38, -bv * .05));
  bubble.style.transform = `translateX(${bx}px) translateX(-50%) rotate(${lean}deg) scale(${k * long},${k / Math.sqrt(long)})`; bubble.style.opacity = Math.min(1, k * 1.6);
  if (!shown && k < .01 && Math.abs(pv) < .02) { moving = false; bx = null; bv = 0; bubble.style.opacity = 0 } else requestAnimationFrame(sway);
};
const float = (on, wait = 0) => { clearTimeout(timer); const go = () => { shown = on; if (!moving) { moving = true; bt = performance.now(); requestAnimationFrame(sway) } }; wait ? timer = setTimeout(go, wait) : go() };
count.max = MAX; count.value = live;
count.onpointerdown = () => { held = true; float(true) };
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (held) { held = false; float(false, 450) } });
count.oninput = () => { const was = live; live = +count.value; if (live > was) ready = false; say(); if (!held) { float(true); float(false, 900) } };

/* ---------- loop: only runs while the hero is on screen ---------- */
let seen = false, running = false, last = 0;
const loop = now => {
  if (!seen || document.hidden || gl.isContextLost()) { running = false; return }
  requestAnimationFrame(loop); const dt = Math.min(1 / 30, (now - last) / 1000); last = now; if (dt > 0) frame(dt);
};
const start = () => { if (!running && seen && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(loop) } };
say(); label();
let works = !!gl;
if (gl) try { homeData = build(shape); setup(homeData) } catch (e) { works = false; console.warn('Dots are off:', e) }
if (works) {
  resize(); inks(); prepare(after(shape));
  new ResizeObserver(resize).observe(hero);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (!seen) quit(); start() }).observe(hero);
  addEventListener('ink', inks); document.addEventListener('visibilitychange', start);
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { setup(homeData); start() });
} else $('.panel').hidden = true;
}
