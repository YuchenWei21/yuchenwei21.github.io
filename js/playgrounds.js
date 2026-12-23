// Six small toys. Each is a function that gets its canvas kit and returns
// { size, step, draw, down, up, acts }. Delete one here and in index.html to drop it.
{
const TAU = Math.PI * 2, rnd = Math.random, clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const heat = v => INK.ramp[Math.round(clamp(v, 0, 1) * 16)];

const TOYS = {
  strings(k) {
    const NOTES = [0, 2, 4, 7, 9], S = Array.from({ length: 24 }, (_, i) => ({ a: 0, t: 0, y: .5, f: 130.81 * 2 ** ((Math.floor(i / 5) * 12 + NOTES[i % 5]) / 12) }));
    let audio = null, sound = false, out;
    const place = i => { const s = S[i], g = k.w / S.length; s.x = g * (i + .5); s.top = 24; s.len = (k.h - 48) * (1 - .62 * (i / (S.length - 1)) ** .8) };
    const pluck = (s, y, force) => {
      s.a = clamp(force, 5, k.w / S.length * .8); s.t = 0; s.y = clamp((y - s.top) / s.len, .08, .92);
      if (!sound) return;
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.type = 'triangle'; o.frequency.value = s.f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .005); g.gain.exponentialRampToValueAtTime(.0005, t + 1.8);
      o.connect(g).connect(out); o.start(t); o.stop(t + 1.9);
    };
    return {
      size() { S.forEach((_, i) => place(i)) },
      step(dt) {
        const p = k.p;
        if (p.on && p.px !== p.x) for (const s of S) if ((p.px - s.x) * (p.x - s.x) <= 0) {
          const y = p.py + (p.y - p.py) * (s.x - p.px) / (p.x - p.px);
          if (y > s.top && y < s.top + s.len) pluck(s, y, 6 + Math.abs(p.x - p.px) * .5);
        }
        for (const s of S) { s.t += dt; s.a *= Math.exp(-1.9 * dt) }
      },
      draw(c) {
        S.forEach((s, i) => {
          const b = s.a > .3 ? s.a * Math.cos(s.t * (34 + i * 1.6)) * (still.matches ? .2 : 1) : 0, live = clamp(s.a / 9, 0, 1);
          c.strokeStyle = c.fillStyle = INK['on-hot']; c.lineWidth = 3.4 - i * .08;
          const path = () => { c.beginPath(); c.moveTo(s.x, s.top); c.quadraticCurveTo(s.x + b * 2, s.top + s.len * s.y, s.x, s.top + s.len); c.stroke() };
          c.globalAlpha = 1 - live; path(); c.globalAlpha = live; c.strokeStyle = '#fff'; path(); c.globalAlpha = 1;
          for (const y of [s.top, s.top + s.len]) { c.beginPath(); c.arc(s.x, y, 5, 0, TAU); c.fill() }
        });
      },
      acts: {
        strum() { S.forEach((s, i) => setTimeout(() => pluck(s, s.top + s.len * .5, 16), i * 45)) },
        sound(b) {
          if (!audio) { audio = new (window.AudioContext || window.webkitAudioContext)(); out = audio.createDynamicsCompressor(); out.connect(audio.destination) }
          audio.resume(); sound = !sound; b.textContent = sound ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', sound);
        },
      },
    };
  },

  needles(k) {
    let G = [], waves = [], circle = false, t = 0;
    return {
      size() {
        const g = k.w < 500 ? 24 : 28, nx = Math.floor((k.w - 12) / g), ny = Math.floor((k.h - 12) / g); G = [];
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) G.push({ x: k.w / 2 + (i - (nx - 1) / 2) * g, y: k.h / 2 + (j - (ny - 1) / 2) * g, a: 0, v: 0, l: g * .4, h: 0 });
      },
      down(p) { waves.push({ x: p.x, y: p.y, r: 0 }) },
      step(dt) {
        if (!still.matches) t += dt;
        for (const w of waves) w.r += 420 * dt; waves = waves.filter(w => w.r < k.w * 1.3);
        for (const n of G) {
          let to = Math.sin(n.x * .008 + t * .5) * 1.2 + Math.cos(n.y * .011 - t * .4), near = 0;
          if (k.p.on) { const dx = k.p.x - n.x, dy = k.p.y - n.y; to = Math.atan2(dy, dx) + (circle ? Math.PI / 2 : 0); near = clamp(1 - Math.hypot(dx, dy) / 170, 0, 1) }
          for (const w of waves) if (Math.abs(Math.hypot(n.x - w.x, n.y - w.y) - w.r) < 16) { n.v += 260 * dt; n.h = 1 }
          let d = (to - n.a) % Math.PI; if (d > Math.PI / 2) d -= Math.PI; if (d < -Math.PI / 2) d += Math.PI; // a needle has no front
          n.v = (n.v + d * 60 * dt) * Math.exp(-6 * dt); n.a += n.v * dt; n.h = Math.max(near, n.h - dt * 1.4);
        }
      },
      draw(c) {
        c.lineCap = 'round';
        for (const n of G) { const l = n.l * (.7 + n.h * .5), x = Math.cos(n.a) * l, y = Math.sin(n.a) * l; c.strokeStyle = heat(n.h * 1.3); c.globalAlpha = .55 + .45 * n.h; c.lineWidth = 2 + n.h * 2; c.beginPath(); c.moveTo(n.x - x, n.y - y); c.lineTo(n.x + x, n.y + y); c.stroke() }
        c.globalAlpha = 1;
      },
      acts: { mode(b) { circle = !circle; b.textContent = circle ? 'Point at me' : 'Circle me' } },
    };
  },

  marbles(k) {
    let B = [], held = null, g = true;
    const drop = n => { for (let i = 0; i < n && B.length < 90; i++) { const r = 11 + rnd() ** 2 * 25; B.push({ x: r + rnd() * (k.w - 2 * r), y: r + rnd() * k.h * .5, vx: (rnd() - .5) * 200, vy: 0, r, h: 1 }) } };
    return {
      size() { if (!B.length) drop(k.w < 420 ? 18 : 26); for (const b of B) { b.x = clamp(b.x, b.r, k.w - b.r); b.y = clamp(b.y, b.r, k.h - b.r) } },
      down(p) { held = B.reduce((m, b) => { const d = Math.hypot(b.x - p.x, b.y - p.y) - b.r; return d < 14 && (!m || d < m.d) ? { b, d } : m }, null)?.b ?? null },
      up() { held = null },
      step(dt) {
        const n = 4, s = dt / n;
        for (let q = 0; q < n; q++) {
          for (const b of B) {
            if (b === held) { b.vx = clamp((k.p.x - b.x) * 22, -2600, 2600); b.vy = clamp((k.p.y - b.y) * 22, -2600, 2600) } else if (g) b.vy += 1500 * s;
            b.x += b.vx * s; b.y += b.vy * s;
            if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * .7 } else if (b.x > k.w - b.r) { b.x = k.w - b.r; b.vx = -Math.abs(b.vx) * .7 }
            if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy) * .7 } else if (b.y > k.h - b.r) { b.y = k.h - b.r; b.vy = Math.abs(b.vy) < 40 ? 0 : -Math.abs(b.vy) * .6; b.vx *= 1 - 1.5 * s }
          }
          for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
            const a = B[i], b = B[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01, lap = a.r + b.r - d;
            if (lap <= 0) continue;
            const nx = dx / d, ny = dy / d, ma = a === held ? 1e6 : a.r ** 2, mb = b === held ? 1e6 : b.r ** 2, ka = mb / (ma + mb), kb = 1 - ka;
            a.x -= nx * lap * ka * .8; a.y -= ny * lap * ka * .8; b.x += nx * lap * kb * .8; b.y += ny * lap * kb * .8;
            const v = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (v < 0) { const e = v < -60 ? 1.75 : 1; a.vx += nx * v * ka * e; a.vy += ny * v * ka * e; b.vx -= nx * v * kb * e; b.vy -= ny * v * kb * e; if (v < -130) a.h = b.h = 1 }
          }
        }
        for (const b of B) b.h = b === held ? 1 : Math.max(0, b.h - dt * 1.5);
      },
      draw(c) { for (const b of B) { c.fillStyle = heat(b.h); c.beginPath(); c.arc(b.x, b.y, b.r - .5, 0, TAU); c.fill() } },
      acts: { add() { drop(10) }, gravity(b) { g = !g; b.textContent = g ? 'Gravity on' : 'Gravity off'; if (!g) for (const m of B) { m.vx += (rnd() - .5) * 260; m.vy -= rnd() * 260 } } },
    };
  },

  orbits(k) {
    let P = [], from = null, flash = 0; const GM = 2.2e6;
    const circleAt = (r, a) => { const v = Math.sqrt(GM / r); P.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, vx: -Math.sin(a) * v, vy: Math.cos(a) * v, r: 4 + rnd() * 4, tr: [] }) };
    const seed = () => [.42, .64, .86].forEach((f, i) => circleAt(Math.min(k.w, k.h) / 2 * f, i * 2.2));
    return {
      size() { if (!P.length) seed() },
      down(p) { from = { x: p.x, y: p.y } },
      up(p) { if (!from) return; const x = from.x - k.w / 2, y = from.y - k.h / 2; P.push({ x, y, vx: (p.x - from.x) * 2, vy: (p.y - from.y) * 2, r: 4 + rnd() * 4, tr: [] }); if (P.length > 40) P.shift(); from = null },
      step(dt) {
        flash = Math.max(0, flash - dt * 2);
        for (let q = 0; q < 6; q++) for (const b of P) { const s = dt / 6, d2 = b.x * b.x + b.y * b.y, d = Math.sqrt(d2), f = -GM / (d2 * d + 1) * s; b.vx += b.x * f; b.vy += b.y * f; b.x += b.vx * s; b.y += b.vy * s; if (d < 20) b.dead = true }
        P = P.filter(b => { if (b.dead) flash = 1; b.tr.push(b.x, b.y); if (b.tr.length > 220) b.tr.splice(0, 2); return !b.dead && Math.hypot(b.x, b.y) < 3000 });
      },
      draw(c) {
        c.save(); c.translate(k.w / 2, k.h / 2);
        for (const b of P) {
          c.fillStyle = INK.dot;
          for (let i = 0; i < b.tr.length; i += 6) { c.globalAlpha = i / b.tr.length * .6; c.beginPath(); c.arc(b.tr[i], b.tr[i + 1], 1.5, 0, TAU); c.fill() }
          c.globalAlpha = 1; c.fillStyle = heat(clamp(Math.hypot(b.vx, b.vy) / 330 - .45, 0, 1)); c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.fill();
        }
        c.fillStyle = INK.hot; c.beginPath(); c.arc(0, 0, 18 + flash * 14, 0, TAU); c.fill(); c.restore();
        if (from) { c.strokeStyle = INK.hot; c.lineWidth = 2; c.setLineDash([2, 7]); c.lineCap = 'round'; c.beginPath(); c.moveTo(from.x, from.y); c.lineTo(k.p.x, k.p.y); c.stroke(); c.setLineDash([]); c.fillStyle = INK.dot; c.beginPath(); c.arc(from.x, from.y, 6, 0, TAU); c.fill() }
      },
      acts: { clear() { P = [] } },
    };
  },

  sand(k) {
    // 0 is empty, otherwise the grain's heat: 255 fresh, 1 cooled
    const grain = Float32Array.from({ length: 4096 }, () => .8 + rnd() * .2), Q = 4; let w = 0, h = 0, A = new Uint8Array(0), img, tick = 0, carry = 0, auto = 0; const tiny = document.createElement('canvas'), tc = tiny.getContext('2d');
    const pour = (x, y, r) => { for (let i = 0; i < 26; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, X = Math.floor(x + Math.cos(a) * d), Y = Math.floor(y + Math.sin(a) * d); if (X >= 0 && Y >= 0 && X < w && Y < h) A[Y * w + X] = 255 } };
    const fall = () => {
      const flip = tick++ & 1;
      for (let y = h - 2; y >= 0; y--) for (let n = 0; n < w; n++) {
        const x = flip ? n : w - 1 - n, i = y * w + x; if (!A[i]) continue;
        let to = i + w;
        if (A[to]) { const s = rnd() < .5 ? 1 : -1; to = x + s >= 0 && x + s < w && !A[i + w + s] ? i + w + s : x - s >= 0 && x - s < w && !A[i + w - s] ? i + w - s : 0 }
        if (to) { A[to] = A[i]; A[i] = 0 }
      }
      for (let i = 0; i < A.length; i++) if (A[i] > 1) A[i] = Math.max(1, A[i] - 2);
    };
    return {
      size() {
        const W = Math.ceil(k.w / Q), H = Math.ceil(k.h / Q); if (W === w && H === h) return;
        const old = A, ow = w, oh = h; A = new Uint8Array(W * H);
        for (let y = 0; y < Math.min(H, oh); y++) for (let x = 0; x < Math.min(W, ow); x++) A[(H - 1 - y) * W + x] = old[(oh - 1 - y) * ow + x];
        if (!old.length) for (let x = 0; x < W; x++) { const t = Math.floor(H * (.16 + .1 * Math.sin(x / W * 7 + 1) + .05 * Math.sin(x / W * 17))); for (let y = H - t; y < H; y++) A[y * W + x] = 1 }
        w = tiny.width = W; h = tiny.height = H; img = tc.createImageData(W, H);
      },
      step(dt) {
        if (k.p.down) { auto = 99; const n = 4; for (let i = 0; i < n; i++) pour((k.p.px + (k.p.x - k.p.px) * i / n) / Q, (k.p.py + (k.p.y - k.p.py) * i / n) / Q, 4) }
        else if ((auto += dt) < 5) pour(w * .62, 3, 2); // a little sand falls on its own at first
        for (carry += dt * 90; carry >= 1; carry--) fall();
      },
      draw(c) {
        const d = img.data, a = INK.dotRGB, b = INK.hotRGB;
        for (let i = 0, j = 0; i < A.length; i++, j += 4) { const v = A[i]; if (!v) { d[j + 3] = 0; continue } const t = v / 255, s = grain[i & 4095]; for (let q = 0; q < 3; q++) d[j + q] = (a[q] + (b[q] - a[q]) * t) * s; d[j + 3] = 255 }
        tc.putImageData(img, 0, 0); c.imageSmoothingEnabled = false; c.drawImage(tiny, 0, 0, w * Q, h * Q);
      },
      acts: { flip() { const o = A.slice(); for (let y = 0; y < h; y++) A.set(o.subarray((h - 1 - y) * w, (h - y) * w), y * w); for (let i = 0; i < A.length; i++) if (A[i]) A[i] = 120 + rnd() * 135 }, clear() { A.fill(0); auto = 99 } },
    };
  },

  words(k) {
    const input = document.querySelector('#word'), pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    let D = [], gap = 6; input.value = window.CONTENT.playWord;
    const spell = () => {
      if (!k.w) return;
      const w = pen.canvas.width = Math.round(k.w), h = pen.canvas.height = Math.round(k.h), text = input.value.trim() || '…', font = s => `600 ${s}px "Funnel Display","Avenir Next",system-ui,sans-serif`;
      pen.font = font(100); const s = Math.min(h * .72, 100 * w * .88 / pen.measureText(text).width);
      pen.font = font(s); pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillText(text, w / 2, h / 2);
      const px = pen.getImageData(0, 0, w, h).data, spots = []; gap = clamp(s / 34, 3.2, 7);
      for (let y = gap / 2; y < h; y += gap) for (let x = gap / 2; x < w; x += gap) if (px[(Math.floor(y) * w + Math.floor(x)) * 4 + 3] > 120) spots.push([x, y]);
      // shuffle, so letters trade dots when the word changes
      for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]] }
      D = spots.map(([X, Y], i) => { const o = D[i] ?? (D.length ? D[i % D.length] : { x: X, y: Y }); return { x: o.x, y: o.y, vx: 0, vy: 0, X, Y } });
    };
    input.oninput = spell; document.fonts?.load('600 40px "Funnel Display"').then(spell, () => {});
    return {
      size: spell,
      step(dt) {
        const p = k.p, sx = p.x - p.px, sy = p.y - p.py, sl = sx * sx + sy * sy, drag = Math.exp(-6 * dt), R = 62;
        for (const d of D) {
          if (p.on) {
            const t = sl ? clamp(((d.x - p.px) * sx + (d.y - p.py) * sy) / sl, 0, 1) : 0, dx = d.x - p.px - sx * t, dy = d.y - p.py - sy * t, l = Math.hypot(dx, dy) + .01;
            if (l < R) { const f = (1 - l / R) * 13000 * dt / l; d.vx += dx * f; d.vy += dy * f }
          }
          d.vx = (d.vx + (d.X - d.x) * 38 * dt) * drag; d.vy = (d.vy + (d.Y - d.y) * 38 * dt) * drag; d.x += d.vx * dt; d.y += d.vy * dt;
        }
      },
      draw(c) { const r = gap * .4; for (const d of D) { const m = Math.hypot(d.X - d.x, d.Y - d.y); c.fillStyle = heat((m - 1) / 14); c.beginPath(); c.arc(d.x, d.y, r, 0, TAU); c.fill() } },
    };
  },
};

/* the shared kit: sizing, pointer, and a loop that sleeps off screen */
document.querySelectorAll('[data-toy]').forEach(card => {
  const cv = card.querySelector('canvas'), c = cv.getContext('2d'), p = { x: 0, y: 0, px: 0, py: 0, on: false, down: false };
  const k = { w: 0, h: 0, p }, toy = TOYS[card.dataset.toy](k);
  let seen = false, running = false, last = 0;
  const fit = () => { const r = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight; if (!w || (w === k.w && h === k.h)) return; k.w = w; k.h = h; cv.width = w * r; cv.height = h * r; c.setTransform(r, 0, 0, r, 0, 0); toy.size() };
  const at = e => { const r = cv.getBoundingClientRect(); p.x = e.clientX - r.left; p.y = e.clientY - r.top; if (!p.on) { p.px = p.x; p.py = p.y } p.on = true };
  cv.addEventListener('pointermove', at);
  cv.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') p.on = false; at(e); p.down = true; if (card.classList.contains('drag')) cv.setPointerCapture(e.pointerId); toy.down?.(p) });
  const release = e => { if (p.down) { p.down = false; toy.up?.(p) } if (e.pointerType !== 'mouse') p.on = false };
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);
  cv.addEventListener('pointerleave', e => { if (!cv.hasPointerCapture(e.pointerId)) { p.on = false; release(e) } });
  card.querySelectorAll('[data-act]').forEach(b => b.onclick = () => toy.acts[b.dataset.act](b));
  const loop = now => {
    if (!seen || document.hidden) { running = false; return }
    requestAnimationFrame(loop);
    const dt = Math.min(.033, (now - last) / 1000); last = now; if (dt <= 0) return;
    toy.step(dt); p.px = p.x; p.py = p.y; c.clearRect(0, 0, k.w, k.h); toy.draw(c);
  };
  const start = () => { if (seen && !running && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(loop) } };
  fit(); new ResizeObserver(fit).observe(cv);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; start() }).observe(cv);
  document.addEventListener('visibilitychange', start);
});
}
