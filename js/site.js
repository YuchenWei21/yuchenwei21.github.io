// Page content, colours, starfield, click sparks and the buddy.
{
const $ = s => document.querySelector(s), root = document.documentElement, D = window.CONTENT;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const save = (k, v) => { try { localStorage[k] = v } catch {} };
const el = (tag, text, props) => Object.assign(document.createElement(tag), { textContent: text ?? '' }, props);
const linkOr = (tag, url) => {
  if (!url) return el(tag);
  const a = el('a', '', { href: url });
  if (/^https?:/.test(url)) { a.target = '_blank'; a.rel = 'noopener' }
  return a;
};

/* content */
document.title = D.name;
if (D.tagline) $('meta[name=description]').content = D.tagline;
document.querySelectorAll('[data-name]').forEach(n => n.textContent = D.name);
$('#tagline').textContent = D.tagline;
$('#workList').append(...D.work.map(w => {
  const li = el('li'), box = linkOr('div', w.url);
  box.append(el('h3', w.name), el('p', w.about), el('span', w.when));
  li.append(box); return li;
}));
$('#papers').append(...D.research.map(r => {
  const paper = el('article'), side = el('div'), authors = el('p', '', { className: 'authors' }), links = el('p', '', { className: 'paperLinks' });
  r.authors.forEach((a, i) => authors.append(i ? ', ' : '', el(a === r.me ? 'strong' : 'span', a)));
  links.append(...r.links.map(l => { const a = linkOr('span', l.url); a.textContent = l.label; return a }));
  side.append(el('p', r.about), authors, el('p', r.venue, { className: 'venue' }), links);
  paper.append(el('h3', r.title), side); return paper;
}));
$('#awardList').append(...D.awards.map(a => { const li = el('li'); li.append(el('h3', a.name), el('p', a.result)); return li }));
$('#aboutText').append(...D.about.map(t => el('p', t)));
if (!D.about.length) document.querySelectorAll('#about, nav a[href="#about"]').forEach(n => n.remove());
$('#links').append(...D.links.map(l => { const li = el('li'), a = linkOr('span', l.url); a.textContent = l.label; li.append(a); return li }));

/* colours, shared with the canvases as window.INK */
const INK = window.INK = {};
const readInk = () => {
  const cs = getComputedStyle(root);
  for (const k of ['dot', 'hot', 'bg', 'panel', 'soft', 'line', 'on-hot']) {
    const hex = INK[k] = cs.getPropertyValue('--' + k).trim();
    INK[k + 'RGB'] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  }
  // 17 steps from dot colour to hot colour
  INK.ramp = Array.from({ length: 17 }, (_, i) => `rgb(${INK.dotRGB.map((c, j) => Math.round(c + (INK.hotRGB[j] - c) * i / 16))})`);
  dispatchEvent(new Event('ink'));
};
const tints = ['orange', 'blue', 'green', 'pink'], cap = s => s[0].toUpperCase() + s.slice(1);
const label = () => {
  const { tint, theme } = root.dataset;
  $('#tint span').textContent = cap(tint); $('#tint').setAttribute('aria-label', 'Dot colour: ' + tint);
  $('#theme').textContent = cap(theme); $('#theme').setAttribute('aria-label', `Theme: ${theme}. Switch`);
};
$('#tint').onclick = () => { save('tint', root.dataset.tint = tints[(tints.indexOf(root.dataset.tint) + 1) % tints.length]); label(); readInk() };
const flip = () => { save('theme', root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'); label(); readInk() };

/* the theme change: the new theme spreads from the button as growing dots, with a ring of orange ones in front.
   The browser holds a picture of the old page (a view transition) while the dots cut through to the new one. */
const WIPE = { time: 1100, band: 300, loose: 70 };   // milliseconds; how deep the dotted edge is; how uneven it is
let wiping = false;
const dotAt = (x, y, r) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0z`;
const wipe = async (x, y) => {
  const w = innerWidth, h = innerHeight, gap = Math.max(22, Math.sqrt(w * h) / 42), dots = [];
  for (let j = 0, cy = 0; cy < h + gap; cy = ++j * gap * .87) for (let cx = j % 2 ? gap / 2 : 0; cx < w + gap; cx += gap) dots.push([cx, cy, Math.hypot(cx - x, cy - y) + Math.random() * WIPE.loose]);
  const far = Math.max(...dots.map(d => d[2])) + WIPE.band, full = gap * .64;
  const cut = t => {
    const front = far * t, inner = front - WIPE.band - WIPE.loose; let page = inner > 1 ? dotAt(x, y, inner) : 'M0 0', hot = 'M0 0';
    for (const [cx, cy, d] of dots) {
      const p = (front - d) / WIPE.band; if (p <= 0 || d < inner - gap * 2) continue;
      const q = Math.min(1, p); page += dotAt(cx, cy, full * q * (2 - q) + .1);
      if (p < .62) hot += dotAt(cx, cy, full * .8 * Math.sin(p / .62 * Math.PI) + .1);
    }
    root.style.setProperty('--wipe', `path("${page}")`); root.style.setProperty('--wipe-hot', `path("${hot}")`);
  };
  wiping = true; cut(0);
  const move = document.startViewTransition(() => { root.classList.add('wiping'); flip() });
  try {
    await move.ready; const t0 = performance.now();
    const step = now => { if (!wiping) return; const t = Math.min(1, Math.max(0, (now - t0) / WIPE.time)); cut(t * t * (3 - 2 * t) * .6 + t * .4); if (t < 1) requestAnimationFrame(step) };
    requestAnimationFrame(step);
  } catch {}   // the browser skipped the animation: the theme has changed all the same
  await move.finished.catch(() => {});
  wiping = false; root.classList.remove('wiping'); root.style.removeProperty('--wipe'); root.style.removeProperty('--wipe-hot');
};
$('#theme').onclick = e => {
  if (wiping) return;
  if (!document.startViewTransition || still.matches) return flip();
  const r = e.currentTarget.getBoundingClientRect(); wipe(r.left + r.width / 2, r.top + r.height / 2);
};

/* starfield: drawn on scroll and resize only */
const sky = $('#sky'), sk = sky.getContext('2d');
const stars = Array.from({ length: 260 }, () => ({ x: Math.random(), y: Math.random(), d: Math.random() ** 3, a: .15 + Math.random() * .5 }));
let skyQueued = false;
const drawSky = () => {
  skyQueued = false;
  const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio, 2);
  if (sky.width !== Math.round(w * r) || sky.height !== Math.round(h * r)) { sky.width = Math.round(w * r); sky.height = Math.round(h * r) }
  sk.setTransform(r, 0, 0, r, 0, 0); sk.clearRect(0, 0, w, h); sk.fillStyle = INK.dot;
  for (const s of stars) {
    const y = (((s.y * h - (still.matches ? 0 : scrollY * (.03 + s.d * .2))) % h) + h) % h, q = .8 + s.d * 1.6;
    sk.globalAlpha = s.a; sk.fillRect(s.x * w, y, q, q);
  }
};
const queueSky = () => { $('header').classList.toggle('stuck', scrollY > innerHeight * .6); if (!skyQueued) { skyQueued = true; requestAnimationFrame(drawSky) } };
addEventListener('scroll', queueSky, { passive: true }); addEventListener('resize', queueSky); addEventListener('ink', queueSky);

/* sparks wherever you click */
const spark = $('#sparks'), sp = spark.getContext('2d'); let bits = [], sparking = false;
const burst = window.burst = (x, y, n = 26) => {
  if (still.matches) return;
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 60 + Math.random() * 300; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, l: .4 + Math.random() * .5 }) }
  if (!sparking) { sparking = true; spark.width = innerWidth; spark.height = innerHeight; last = performance.now(); requestAnimationFrame(drawSparks) }
};
let last = 0;
const drawSparks = now => {
  const dt = Math.min(.04, Math.max(0, (now - last) / 1000)); last = now;
  sp.clearRect(0, 0, spark.width, spark.height);
  bits = bits.filter(b => (b.t += dt) < b.l);
  for (const b of bits) {
    const drag = Math.exp(-4 * dt); b.vx *= drag; b.vy = b.vy * drag + 260 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
    const k = b.t / b.l; sp.globalAlpha = 1 - k * k; sp.fillStyle = INK.hot; sp.beginPath(); sp.arc(b.x, b.y, 2.4 * (1 - k * .6), 0, 7); sp.fill();
  }
  if (bits.length) requestAnimationFrame(drawSparks); else sparking = false;
};
addEventListener('click', e => { if (e.detail && !e.target.closest('.toy canvas,input,#theme')) burst(e.clientX, e.clientY) });

/* buddy: a small dot creature that wanders after the cursor */
const buddy = $('#buddy'), bc = buddy.firstElementChild, bx = bc.getContext('2d');
const BODY = ['..X......X..', '..XX....XX..', '..XXXXXXXX..', '.XXXXXXXXXX.', '.XXoXXXXoXX.', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '..XXXXXXXX..'];
const B = { x: innerWidth * .4, to: innerWidth * .4, hop: 0, vh: 0, warm: 0, idle: 0, on: true };
try { B.on = localStorage.buddy !== 'off' } catch {}
const buddyLabel = () => { buddy.hidden = !B.on; $('#buddyToggle').textContent = B.on ? 'Buddy on' : 'Buddy off'; $('#buddyToggle').setAttribute('aria-pressed', B.on) };
let buddyLast = 0, buddyRunning = false;
const wake = () => { if (B.on && !buddyRunning) { buddyRunning = true; buddyLast = performance.now(); requestAnimationFrame(stepBuddy) } };
const stepBuddy = now => {
  if (!B.on) { buddyRunning = false; return }
  requestAnimationFrame(stepBuddy);
  if (now - buddyLast < 30) return;
  const dt = Math.min(.06, (now - buddyLast) / 1000); buddyLast = now;
  const max = innerWidth - 60, goal = Math.max(8, Math.min(max, B.to - 26)), gap = goal - B.x;
  const walking = Math.abs(gap) > 70 || (B.walk && Math.abs(gap) > 8); B.walk = walking;
  if (walking) { B.x += Math.sign(gap) * Math.min(Math.abs(gap), (still.matches ? 400 : 110) * dt); B.idle = 0 } else B.idle += dt;
  B.x = Math.max(8, Math.min(max, B.x));
  B.vh -= 900 * dt; B.hop = Math.max(0, B.hop + B.vh * dt); if (!B.hop) B.vh = 0;
  B.warm = Math.max(0, B.warm - dt * .7);
  buddy.style.transform = `translate(${B.x}px,${-B.hop}px)`;
  const s = 8, asleep = B.idle > 6, breathe = asleep && !still.matches ? Math.sin(now / 500) * 1.5 : 0;
  const blink = asleep || now % 3700 < 130, step = walking && !still.matches ? Math.floor(now / 130) % 2 : 0;
  bx.clearRect(0, 0, 104, 96);
  BODY.forEach((line, r) => [...line].forEach((ch, c) => {
    if (ch === '.') return;
    const eye = ch === 'o';
    bx.fillStyle = eye && !blink ? INK.hot : INK.ramp[Math.round(Math.max(0, Math.min(1, B.warm * 1.6 - r * .07)) * 16)];
    bx.beginPath(); bx.arc(c * s + 8, r * s + 14 + (r < 7 ? breathe : 0), eye && !blink ? 5.4 : 3.6, 0, 7); bx.fill();
  }));
  bx.fillStyle = INK.dot;
  for (const [c, up] of [[3, step], [8, 1 - step]]) { bx.beginPath(); bx.arc(c * s + 8, 8 * s + 14 - (walking && up ? 5 : 0), 3.6, 0, 7); bx.fill() }
};
addEventListener('pointermove', e => { B.to = e.clientX; if (B.idle > 6) B.idle = 0 }, { passive: true });
buddy.onclick = () => { B.vh = 330; B.hop = 1; B.warm = 1; B.idle = 0 };
$('#buddyToggle').onclick = () => { B.on = !B.on; save('buddy', B.on ? 'on' : 'off'); buddyLabel(); wake() };

label(); readInk(); buddyLabel(); wake();
}
