import CONFIG from './config.js?v=70903e47e9';
import { buildBracket, buildGroups, splitDraw, scoreLine } from './draw.js?v=70903e47e9';
import { CALENDAR_PAGES, WIKI_PAGE, itfPageFor, isItf, pagesUrl, readPages, parseCalendar, buildWikiEvent, drawTitles, resolvePlaces, attachPlace, attachVenue, makeCountryCheck } from './wiki.js?v=70903e47e9';

/* global maplibregl */

const SEASONS = [2026, 2027];
const params = new URLSearchParams(location.search);
const NOW_OVERRIDE = params.get('now'); // ?now=YYYY-MM-DD previews another day
const NO_NETWORK = params.has('offline');

// Where the ATP Tour comes from is a build setting (config.js): the live
// scoreboard feed in the Mac app, Wikipedia on the website. Every other tour,
// men's and women's, is always read from Wikipedia (see wiki.js).
const ATP_FEED = CONFIG.atp !== 'wiki';
const fromWiki = (tour) => tour !== 'atp' || !ATP_FEED;
let feed = null; // feed.js, loaded only when the ATP Tour comes from the feed
const sk = (name) => `${CONFIG.storage || 'atp'}:${name}`;
const THIS = CONFIG.site ? 'this site' : 'this app';

// The men's and the women's game are shown one at a time, each on three levels.
const CIRCUITS = {
  atp: { label: 'ATP', sub: 'Men', title: "Men's tournaments: ATP Tour, Challenger and ITF", tours: ['atp', 'ch', 'itf'] },
  wta: { label: 'WTA', sub: 'Women', title: "Women's tournaments: WTA Tour, WTA 125 and ITF", tours: ['wta', 'w125', 'witf'] },
};
const TOURS = {
  atp: { circuit: 'atp', label: 'ATP Tour', title: 'Grand Slams, Masters 1000, ATP 500 and ATP 250' },
  ch: { circuit: 'atp', label: 'Challenger', title: 'ATP Challenger Tour' },
  itf: { circuit: 'atp', label: 'ITF', title: "ITF Men's World Tennis Tour (M25 and M15)" },
  wta: { circuit: 'wta', label: 'WTA Tour', title: 'Grand Slams, WTA 1000, WTA 500 and WTA 250' },
  w125: { circuit: 'wta', label: 'WTA 125', title: 'WTA 125 tournaments' },
  witf: { circuit: 'wta', label: 'ITF', title: "ITF Women's World Tennis Tour (W100 to W15)" },
};
// The tours whose tournaments are pinned on their venue (see venues.json).
const VENUE_TOURS = new Set(['atp', 'wta']);
const TIERS = {
  gs: { label: 'Grand Slam', rank: 6 },
  finals: { label: 'ATP Finals', rank: 5 },
  1000: { label: 'ATP Masters 1000', rank: 4 },
  500: { label: 'ATP 500', rank: 3 },
  250: { label: 'ATP 250', rank: 2 },
  nextgen: { label: 'Next Gen ATP Finals', rank: 2 },
  ch175: { label: 'Challenger 175', rank: 1.8 },
  ch125: { label: 'Challenger 125', rank: 1.7 },
  ch100: { label: 'Challenger 100', rank: 1.6 },
  ch75: { label: 'Challenger 75', rank: 1.5 },
  ch50: { label: 'Challenger 50', rank: 1.4 },
  m25: { label: 'ITF M25', rank: 1.1 },
  m15: { label: 'ITF M15', rank: 1 },
};
const WTA_TIERS = {
  gs: { label: 'Grand Slam', rank: 6 },
  finals: { label: 'WTA Finals', rank: 5 },
  1000: { label: 'WTA 1000', rank: 4 },
  500: { label: 'WTA 500', rank: 3 },
  250: { label: 'WTA 250', rank: 2 },
  w125: { label: 'WTA 125', rank: 1.7 },
  w100: { label: 'ITF W100', rank: 1.5 },
  w75: { label: 'ITF W75', rank: 1.4 },
  w50: { label: 'ITF W50', rank: 1.3 },
  w35: { label: 'ITF W35', rank: 1.1 },
  w15: { label: 'ITF W15', rank: 1 },
};
// A category the calendar may introduce later still gets a sensible label.
function tierOf(t) {
  const key = String(t.meta.tier);
  const table = TOURS[t.tour].circuit === 'wta' ? WTA_TIERS : TIERS;
  if (table[key]) return table[key];
  const m = /^(ch|m|w)(\d+)$/.exec(key);
  if (!m) return { label: key, rank: 1 };
  return m[1] === 'ch' ? { label: `Challenger ${m[2]}`, rank: 1.5 } : { label: `ITF ${m[1].toUpperCase()}${m[2]}`, rank: 1 };
}
const SURFACES = {
  hard: { label: 'Hard', color: 'var(--hard)' },
  indoor: { label: 'Indoor hard', color: 'var(--indoor)' },
  clay: { label: 'Clay', color: 'var(--clay)' },
  grass: { label: 'Grass', color: 'var(--grass)' },
};
const CONTINENTS = {
  'North America': { short: 'N. America', bounds: [[-126, 13], [-64, 52]] },
  'South America': { short: 'S. America', bounds: [[-84, -56], [-33, 13]] },
  Europe: { short: 'Europe', bounds: [[-11, 35], [31, 61]] },
  Africa: { short: 'Africa', bounds: [[-19, -36], [52, 38]] },
  Asia: { short: 'Asia', bounds: [[44, 4], [146, 54]] },
  Oceania: { short: 'Oceania', bounds: [[111, -48], [179, -9]] },
};
const WORLD_BOUNDS = [[-168, -57], [179, 76]];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const BALL_SVG =
  '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#d6f24a"/><path d="M5.2 5.6c4.6 5.6 4.6 15.200 0 20.800M26.800 5.6c-4.6 5.6-4.600 15.200 0 20.800" fill="none" stroke="#fff" stroke-width="1.800" stroke-linecap="round"/></svg>';
const PIN_SVG =
  '<svg viewBox="0 0 24 32" aria-hidden="true"><path class="body" d="M12 .8C5.8.8.8 5.8.8 11.9c0 7.9 9.6 17.9 10.5 18.8a1 1 0 0 0 1.4 0c.9-.9 10.5-10.9 10.5-18.8C23.2 5.8 18.2.8 12 .8z"/><circle class="eye" cx="12" cy="11.8" r="4.4"/></svg>';

const state = {
  season: SEASONS[0],
  mode: 'world',
  continent: null,
  selected: null,
  tab: 'overview',
  kind: 'singles',
  round: 'all',
  filter: 'all',
  query: '',
  satellite: false,
  online: null,
  updatedAt: null,
  circuit: 'atp', // which of the two circuits is on screen
  tours: new Set(['atp', 'wta']), // the tours switched on, across both circuits
  weeks: null, // [first, last] week of the season on show, or null for the whole year
  place: null, // a city pin with several tournaments, opened as a list
  wikiOnline: null,
  wikiAt: null,
};
const store = {
  meta: null,
  lists: new Map(), // "tour:season" → tournaments in date order
  version: 0, // bumped whenever a list changes
  byId: new Map(),
  events: new Map(),
  feedEvents: new Map(), // women's tournaments as the scoreboard feed has them, by tournament id
  feedChecked: new Map(),
  loading: new Set(),
  markers: new Map(), // place key → { marker, el, list }
  tourState: {}, // ch / itf → 'loading' | 'ready'
  places: new Map(), // "City|Country" → [lat, lng]
  countryCheck: null,
  drawChecked: new Map(),
  venues: null, // data/venues.json, for the ATP and WTA Tours read from Wikipedia
  tourLoad: {},
};
let map;

/* ----------------------------------------------------------------- helpers */

const $ = (sel, root = document) => root.querySelector(sel);
const pad = (n) => String(n).padStart(2, '0');

// Builds DOM nodes; text always goes in as text nodes, never as markup.
function h(tag, props, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false || kid === '') continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function todayStr() {
  if (NOW_OVERRIDE) return NOW_OVERRIDE;
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const parseDay = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86400000);

function fmtRange(a, b) {
  const A = parseDay(a);
  const B = parseDay(b);
  const am = MONTHS[A.getUTCMonth()].slice(0, 3);
  const bm = MONTHS[B.getUTCMonth()].slice(0, 3);
  // The same month a year on (weeks 1 to 50, say) still needs its month named.
  const tail = am === bm && B - A < 32 * 86400000 ? `${B.getUTCDate()}` : `${bm} ${B.getUTCDate()}`;
  return `${am} ${A.getUTCDate()} – ${tail}`;
}
const datesOf = (t) => (t.mainStart && t.mainEnd ? [t.mainStart, t.mainEnd] : [t.start, t.end]);
const dateLabel = (t) => fmtRange(...datesOf(t));

function fmtTime(iso, tz) {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return '';
  }
}
function fmtDay(day) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(parseDay(day));
}
const flag = (cc) => (cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '');

// Colour group: indoor hard and carpet share the indoor colour.
const surfaceKey = (t) => (t.meta.surface === 'carpet' || (t.meta.surface === 'hard' && t.meta.indoor) ? 'indoor' : SURFACES[t.meta.surface] ? t.meta.surface : 'hard');
const surfaceOf = (t) => SURFACES[surfaceKey(t)];
const isWiki = (t) => fromWiki(t.tour);
// Tours whose calendar and draws come from Wikipedia but which the scoreboard
// feed follows too: in the Mac app it adds live scores, match times and
// day-by-day results to them.
const hasLive = (t) => ATP_FEED && (t.tour === 'wta' || t.tour === 'w125');
// The winner, which the feed has minutes after the final and Wikipedia a little later.
const championOf = (t) => t.champion || (hasLive(t) && store.feedEvents.has(t.id) ? store.feedEvents.get(t.id).champion : null) || null;

function statusOf(t) {
  const today = todayStr();
  // Wikipedia lists a champion as soon as the final is over, whatever the day.
  if (isWiki(t) && championOf(t)) return 'done';
  if (today < t.start) return 'upcoming';
  if (today > t.end) return 'done';
  return t.champion && today >= t.end ? 'done' : 'live';
}

function soonText(t) {
  const n = daysBetween(todayStr(), t.start);
  if (n <= 0) return 'Starts today';
  if (n === 1) return 'Starts tomorrow';
  if (n <= 60) return `Starts in ${n} days`;
  return `Starts ${dateLabel(t).split(' – ')[0]}`;
}

const listOf = (tour, season) => store.lists.get(`${tour}:${season}`) || [];
const activeTours = () => CIRCUITS[state.circuit].tours.filter((k) => state.tours.has(k));
// Each circuit keeps at least one of its tours on.
function withDefaults(tours) {
  const set = new Set(tours);
  for (const c of Object.values(CIRCUITS)) if (!c.tours.some((k) => set.has(k))) set.add(c.tours[0]);
  return set;
}
const byDate = (a, b) => datesOf(a)[0].localeCompare(datesOf(b)[0]) || tierOf(b).rank - tierOf(a).rank || a.name.localeCompare(b.name);

// Every tournament of the season on the tours that are switched on.
let listMemo = { key: '', list: [] };
function seasonList() {
  const key = `${state.season}|${activeTours().join()}|${store.version}`;
  if (listMemo.key !== key) {
    const list = activeTours().flatMap((tour) => listOf(tour, state.season));
    listMemo = { key, list: list.sort(byDate) };
  }
  return listMemo.list;
}
const selected = () => (state.selected ? store.byId.get(state.selected) : null);

function previousEdition(t) {
  return (t.key && listOf(t.tour, t.season - 1).find((p) => p.key === t.key)) || null;
}
function holderOf(t) {
  if (t.defending) return t.defending;
  const prev = previousEdition(t);
  return prev && prev.champion ? prev.champion.winner : null;
}

const sideName = (side, short) =>
  side.players.length ? side.players.map((p) => (short ? p.short : p.name)).join(' / ') : 'To be decided';
const sideCc = (side) => [...new Set(side.players.map((p) => p.cc).filter(Boolean))].join('/');

/* ------------------------------------------------------------------- weeks */

const WEEK_MS = 7 * 86400000;
const isoDay = (date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// The weeks of a season are the ISO weeks of its year: Monday to Sunday, week 1
// being the one that holds 4 January. A year has 52 of them, now and then 53.
const weekTables = new Map();
function weeksOf(season) {
  if (!weekTables.has(season)) {
    const monday = (year) => {
      const jan4 = new Date(Date.UTC(year, 0, 4));
      return new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86400000);
    };
    const first = monday(season);
    weekTables.set(season, { first, count: Math.round((monday(season + 1) - first) / WEEK_MS) });
  }
  return weekTables.get(season);
}
function weekOf(day, season) {
  const { first, count } = weeksOf(season);
  return clamp(Math.floor((parseDay(day) - first) / WEEK_MS) + 1, 1, count);
}

// The weeks a tournament is played in. One that starts at a weekend, with
// qualifying or an early first round, belongs to the week that follows.
const weekMemo = new WeakMap();
function weekSpanOf(t) {
  const [a, b] = datesOf(t);
  const memo = weekMemo.get(t);
  if (memo && memo.a === a && memo.b === b) return memo.span;
  let from = parseDay(a);
  const shift = { 6: 2, 0: 1 }[from.getUTCDay()] || 0;
  if (shift && daysBetween(a, b) >= shift) from = new Date(from.getTime() + shift * 86400000);
  const span = [weekOf(isoDay(from), t.season), weekOf(b, t.season)];
  weekMemo.set(t, { a, b, span });
  return span;
}
function inWeeks(t) {
  if (!state.weeks) return true;
  const [a, b] = weekSpanOf(t);
  return b >= state.weeks[0] && a <= state.weeks[1];
}
function weekDates(a, b) {
  const { first } = weeksOf(state.season);
  return fmtRange(isoDay(new Date(first.getTime() + (a - 1) * WEEK_MS)), isoDay(new Date(first.getTime() + b * WEEK_MS - 86400000)));
}
const weekTitle = () => (!state.weeks ? 'All year' : state.weeks[0] === state.weeks[1] ? `Week ${state.weeks[0]}` : `Weeks ${state.weeks[0]} – ${state.weeks[1]}`);
// Today's week, when today falls in the season on screen.
function thisWeek() {
  const { first, count } = weeksOf(state.season);
  const n = Math.floor((parseDay(todayStr()) - first) / WEEK_MS) + 1;
  return n >= 1 && n <= count ? n : null;
}

/* -------------------------------------------------------------------- data */

async function loadJson(path) {
  // The website stamps each build, so a browser never pairs old data with new code.
  const res = await fetch(CONFIG.version ? `${path}?v=${CONFIG.version}` : path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

const placeId = (lat, lng) => `${lat.toFixed(3)},${lng.toFixed(3)}`;

function hydrate(summary, season) {
  const key = String(store.meta.aliases[summary.tid] || summary.tid);
  const base = store.meta.tournaments[key];
  if (!base) return null;
  const { even, odd, ...rest } = base;
  const variant = season % 2 === 0 ? even : odd;
  const meta = { ...rest, ...(variant || {}) };
  return { ...summary, tour: 'atp', season, key, bundled: summary.matches > 0, place: placeId(meta.lat, meta.lng), meta };
}

// Tournaments read from Wikipedia carry their own facts. The pin marks the
// venue when it is known (ATP Tour, see venues.json), else the city.
function hydrateWiki(e, tour, season) {
  const meta = {
    short: e.short || e.city,
    city: e.city,
    country: e.country,
    cc: e.cc,
    lat: e.lat,
    lng: e.lng,
    surface: e.surface,
    indoor: e.indoor,
    tier: e.tier,
    continent: e.continent,
    // Only the feed has match times, so only the app needs the venue's zone.
    tz: (feed && feed.zoneFor(e.cc, e.lat, e.lng)) || 'UTC',
    cityLevel: !e.venue,
  };
  if (e.venue) meta.venue = e.venue;
  if (e.approx) meta.approx = true;
  if (e.note) meta.note = e.note;
  return { ...e, tour, season, bundled: e.matches > 0, place: placeId(e.lat, e.lng), meta };
}

function setList(tour, season, list) {
  for (const old of listOf(tour, season)) store.byId.delete(old.id);
  list.sort(byDate);
  store.lists.set(`${tour}:${season}`, list);
  for (const t of list) store.byId.set(t.id, t);
  store.version++;
}

async function loadEverything() {
  try {
    const saved = JSON.parse(localStorage.getItem(sk('tours')) || 'null');
    const tours = (saved || []).filter((k) => TOURS[k]);
    if (tours.length) state.tours = withDefaults(tours);
    const circuit = JSON.parse(localStorage.getItem(sk('circuit')) || 'null');
    if (CIRCUITS[circuit]) state.circuit = circuit;
  } catch {
    /* keep the default */
  }
  if (!ATP_FEED) {
    // Everything comes from Wikipedia snapshots; load the tours that are on.
    await Promise.all(activeTours().map(loadTourData));
    const open = (y) => activeTours().some((tour) => listOf(tour, y).some((t) => statusOf(t) !== 'done'));
    state.season = SEASONS.find(open) || SEASONS[SEASONS.length - 1];
    return;
  }
  feed = await import('./feed.js');
  store.meta = await loadJson('data/tournaments.json');
  const files = await Promise.all(SEASONS.map((y) => loadJson(`data/season-${y}.json`)));
  files.forEach((file, i) => {
    const list = file.events.map((e) => hydrate(e, SEASONS[i])).filter(Boolean);
    setList('atp', SEASONS[i], list);
    for (const t of list) {
      const cached = readCache(t.id);
      if (cached) absorb(cached, { silent: true, fromCache: true });
    }
  });
  const current = SEASONS.find((y) => listOf('atp', y).some((t) => statusOf(t) !== 'done'));
  state.season = current || SEASONS[SEASONS.length - 1];
}

function readStore(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function writeStore(key, value) {
  const text = JSON.stringify(value);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      localStorage.setItem(key, text);
      return;
    } catch {
      // Storage full or unavailable. Saved match data can always be fetched
      // again, so make room with it once; failing that, the app just refetches.
      try {
        const saved = Object.keys(localStorage).filter((k) => k.startsWith(sk('event:')));
        if (!saved.length) return;
        for (const k of saved) localStorage.removeItem(k);
      } catch {
        return;
      }
    }
  }
}
const readCache = (id) => readStore(sk(`event:${id}`));
const writeCache = (ev) => writeStore(sk(`event:${ev.id}`), ev);

// Folds fresh tournament data into the store. Returns true when it changed anything.
function absorb(ev, { silent = false, fromCache = false } = {}) {
  const t = store.byId.get(ev.id);
  if (!t) return false;
  const before = store.events.get(ev.id);
  const count = Object.values(ev.draws).reduce((n, list) => n + list.length, 0);
  if (before && JSON.stringify(before.draws) === JSON.stringify(ev.draws)) return false;
  if (!count && before) return false;
  store.events.set(ev.id, ev);
  for (const k of ['state', 'mainStart', 'mainEnd', 'champion', 'doublesChampion', 'drawSize']) {
    if (ev[k] != null) t[k] = ev[k];
  }
  if (ev.defending) t.defending = ev.defending;
  t.matches = count;
  if (!fromCache && (!t.bundled || isWiki(t))) writeCache(ev);
  if (!silent) {
    refreshMarker(t.place);
    renderSidebar();
  }
  return true;
}

async function fetchBoard(dateKey, league = 'atp') {
  if (NO_NETWORK) throw new Error('offline');
  const res = await fetch(`${feed.SCOREBOARDS[league]}?dates=${dateKey}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  return (await res.json()).events || [];
}

function absorbBoard(rawEvents) {
  let changed = false;
  for (const raw of rawEvents) {
    const t = store.byId.get(String(raw.id));
    if (!t) continue;
    changed = absorb(feed.normaliseEvent(raw, t.meta.tz), { silent: true }) || changed;
    refreshMarker(t.place);
  }
  return changed;
}

// The women's board. Each tournament on it is found on the calendar read from
// Wikipedia and kept beside the draw from there (see matchesOf). `keep` names
// a tournament the user opened, whose finished copy is worth saving.
function absorbWomen(rawEvents, keep = null) {
  let changed = false;
  for (const raw of rawEvents) {
    const season = Number(String(raw.id).split('-')[1]) || new Date(raw.date).getUTCFullYear();
    const t = feed.matchTournament(raw, [...listOf('wta', season), ...listOf('w125', season)]);
    if (!t) continue;
    const ev = feed.normaliseEvent(raw, t.meta.tz, 'womens');
    if (!Object.values(ev.draws).some((list) => list.length)) continue;
    const before = store.feedEvents.get(t.id);
    if (before && JSON.stringify(before.draws) === JSON.stringify(ev.draws)) continue;
    ev.feedId = ev.id;
    ev.id = t.id;
    store.feedEvents.set(t.id, ev);
    if (t.id === keep && hasFinal(ev)) writeStore(sk(`event:feed:${t.id}`), ev);
    refreshMarker(t.place);
    changed = true;
  }
  return changed;
}

// The scoreboard's copy of a women's tournament, fetched when it is opened.
async function ensureFeed(t) {
  if (!store.feedEvents.has(t.id)) {
    const saved = readCache(`feed:${t.id}`);
    if (saved) store.feedEvents.set(t.id, saved);
  }
  const today = todayStr();
  if (NO_NETWORK || hasFinal(store.feedEvents.get(t.id)) || daysBetween(today, t.start) > 3) return;
  if (Date.now() - (store.feedChecked.get(t.id) || 0) < 60 * 1000) return;
  store.feedChecked.set(t.id, Date.now());
  // Any one day of a tournament brings all of its matches.
  const day = today > t.end ? t.end : today < t.start ? t.start : today;
  absorbWomen(await fetchBoard(day.replace(/-/g, ''), 'wta'), t.id);
}

const playedMain = (list) => list.filter((m) => m.rk >= 0 && m.state === 'post').length;
// The matches to show for a tournament. Where the feed follows a tournament
// read from Wikipedia there are two copies: Wikipedia's has every player in
// their place in the draw, the feed's is ahead while play is on and also has
// qualifying. Each of singles and doubles comes from whichever copy has more.
function matchesOf(t) {
  const own = store.events.get(t.id);
  const live = hasLive(t) ? store.feedEvents.get(t.id) : null;
  if (!live || !own) return own || live || undefined;
  const pick = (kind) => {
    const a = own.draws[kind] || [];
    const b = live.draws[kind] || [];
    if (b.some((m) => m.state === 'in') || playedMain(b) > playedMain(a)) return b;
    return a.some((m) => m.rk < 0) ? a : a.concat(b.filter((m) => m.rk < 0));
  };
  return { ...own, draws: { singles: pick('singles'), doubles: pick('doubles') } };
}

// Pulls whatever is being played today, on the circuit that is on screen.
async function refreshLive() {
  const women = state.circuit === 'wta';
  if (women && !activeTours().some((k) => k === 'wta' || k === 'w125')) return;
  try {
    const key = feed.ymd(NOW_OVERRIDE ? parseDay(NOW_OVERRIDE) : new Date());
    const changed = women ? absorbWomen(await fetchBoard(key, 'wta')) : absorbBoard(await fetchBoard(key));
    state.online = true;
    state.updatedAt = new Date();
    if (changed) renderSidebar();
    else renderFoot();
  } catch {
    state.online = false;
    renderFoot();
  }
}

/* ------------------------------------------------- tours read from Wikipedia */

async function fetchWiki(url) {
  if (NO_NETWORK) throw new Error('offline');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`wikipedia ${res.status}`);
  return res.json();
}

// Reads a tour's bundled calendar. Safe to call again: the work is done once.
function loadTourData(tour) {
  if (!store.tourLoad[tour]) {
    store.tourLoad[tour] = (async () => {
      store.tourState[tour] = 'loading';
      if (!store.tourLoad.places) {
        store.tourLoad.places = loadJson('data/places.json')
          .then((file) => {
            store.places = new Map(Object.entries(file.places));
          })
          .catch(() => {
            /* new cities are looked up when a refresh brings them */
          });
      }
      await store.tourLoad.places;
      if (VENUE_TOURS.has(tour)) {
        if (!store.tourLoad.venues) {
          store.tourLoad.venues = loadJson('data/venues.json')
            .then((file) => {
              store.venues = file;
            })
            .catch(() => {
              /* pins fall back to the city */
            });
        }
        await store.tourLoad.venues;
      }
      await Promise.all(
        SEASONS.map(async (season) => {
          let file = { events: [] };
          try {
            file = await loadJson(`data/${tour}-${season}.json`);
          } catch {
            /* no calendar bundled for this season */
          }
          if (file.generated && file.generated > (store.snapshot || '')) store.snapshot = file.generated;
          // A calendar refreshed during an earlier visit is newer than the bundled one.
          const saved = readStore(sk(`list:${tour}:${season}`));
          const events = saved && saved.at > (file.generated || '') ? saved.events : file.events;
          setList(tour, season, events.map((e) => hydrateWiki(e, tour, season)));
        }),
      );
      store.tourState[tour] = 'ready';
    })();
  }
  return store.tourLoad[tour];
}

// Brings a tour onto the map the first time it is switched on, then checks
// Wikipedia for anything newer than the bundled calendar.
async function loadTour(tour) {
  if (!fromWiki(tour)) return;
  const first = store.tourState[tour] !== 'ready';
  await loadTourData(tour);
  if (first) listsChanged();
  refreshWiki(tour);
}

function listsChanged() {
  if (!map) return;
  if (state.selected && !store.byId.has(state.selected)) state.selected = null;
  buildMarkers();
  if (state.place && !store.markers.has(state.place)) state.place = null;
  renderLegend();
  renderTimeline();
  syncChrome();
  renderSidebar();
}

// Calendar pages worth re-reading: the ones covering today, and the start of a
// season being browsed ahead of time.
function wikiPagesFor(tour) {
  const [y, m] = todayStr().split('-').map(Number);
  const out = new Map(); // title → season
  const add = (season, title) => SEASONS.includes(season) && out.set(title, season);
  if (!isItf(tour)) {
    // One page per season.
    const page = (year) => CALENDAR_PAGES[tour](year)[0];
    add(y, page(y));
    if (m >= 11) add(y + 1, page(y + 1));
    add(state.season, page(state.season));
  } else {
    add(y, itfPageFor(y, m - 1, tour));
    if (m % 3 === 1 && m > 1) add(y, itfPageFor(y, m - 2, tour)); // last week of the previous quarter
    if (m % 3 === 0 && m < 12) add(y, itfPageFor(y, m, tour)); // first week of the next one
    if (m === 12) add(y + 1, itfPageFor(y + 1, 0, tour));
    if (state.season > y) add(state.season, itfPageFor(state.season, 0, tour));
  }
  return out;
}

const wikiBusy = new Set();
const wikiChecked = new Map();
const WIKI_EVERY = (CONFIG.wikiMinutes || 10) * 60 * 1000;

// Re-reads the calendar from Wikipedia: new results, new tournaments.
async function refreshWiki(tour, force = false) {
  if (!fromWiki(tour) || store.tourState[tour] !== 'ready' || wikiBusy.has(tour)) return;
  const pages = wikiPagesFor(tour);
  const key = `${tour}|${[...pages.keys()].join('|')}`;
  if (!force && Date.now() - (wikiChecked.get(key) || 0) < WIKI_EVERY) return;
  wikiBusy.add(tour);
  try {
    const texts = readPages(await fetchWiki(pagesUrl([...pages.keys()])));
    let changed = false;
    for (const [title, season] of pages) {
      if (!texts[title]) continue;
      changed = (await mergeCalendar(tour, season, parseCalendar(texts[title], { tour, season }))) || changed;
    }
    wikiChecked.set(key, Date.now());
    state.wikiOnline = true;
    state.wikiAt = new Date();
    if (changed) listsChanged();
    else renderFoot();
  } catch {
    state.wikiOnline = false;
    renderFoot();
  } finally {
    wikiBusy.delete(tour);
  }
}

// What a refresh may overwrite: everything Wikipedia states. What it keeps:
// whether a draw ships with the app.
async function mergeCalendar(tour, season, parsed) {
  if (!parsed.length) return false;
  const old = listOf(tour, season);
  const from = parsed[0].start;
  const to = parsed[parsed.length - 1].start;
  const scope = old.filter((t) => t.start >= from && t.start <= to);
  // A page that suddenly parses to far fewer tournaments has changed shape; leave the saved data alone.
  if (parsed.length < scope.length * 0.6) return false;

  // ATP and WTA Tour tournaments go on their venue; anything else, and any
  // tournament the venue table does not know, goes on its city.
  if (VENUE_TOURS.has(tour)) for (const e of parsed) attachVenue(e, store.venues, tour);
  await resolvePlaces(parsed.filter((e) => !e.venue), store.places, fetchWiki, store.countryCheck);
  const fresh = [];
  const oldById = new Map(old.map((t) => [t.id, t]));
  for (const e of parsed) {
    if (!e.venue && !attachPlace(e, store.places)) continue;
    const was = oldById.get(e.id);
    e.matches = was ? was.matches || 0 : 0;
    if (was && was.drawSize && !e.drawSize) e.drawSize = was.drawSize;
    // Exact dates are only worked out when the snapshot is built.
    if (was && was.mainStart && was.start === e.start) Object.assign(e, { mainStart: was.mainStart, mainEnd: was.mainEnd });
    delete e.tour;
    delete e.season;
    fresh.push(e);
  }
  const freshIds = new Set(fresh.map((e) => e.id));
  // Finished tournaments never disappear, even if the page stops listing them.
  const kept = old.filter((t) => !freshIds.has(t.id) && (t.start < from || t.start > to || t.champion));
  const strip = ({ tour: _t, season: _s, bundled: _b, place: _p, meta: _m, ...rest }) => rest;
  const next = [...kept.map(strip), ...fresh];
  const sig = (list) => JSON.stringify(list.map((e) => [e.id, e.start, e.champion, e.doublesChampion, e.semifinalists, e.quarterfinalists, e.singlesPage, e.lat, e.lng]).sort());
  if (sig(next) === sig(old.map(strip))) return false;

  // Keep draws that were already opened attached to their tournament.
  const bundled = new Map(old.map((t) => [t.id, t.bundled]));
  const list = next.map((e) => ({ ...hydrateWiki(e, tour, season), bundled: bundled.get(e.id) || false }));
  setList(tour, season, list);
  writeStore(sk(`list:${tour}:${season}`), { at: new Date().toISOString(), events: next });
  return true;
}

const hasFinal = (ev) => Boolean(ev && (ev.draws.singles || []).some((m) => m.rk === 7 && m.state === 'post'));
const playedIn = (ev) => (ev ? Object.values(ev.draws).reduce((n, list) => n + list.filter((m) => m.state === 'post').length, 0) : -1);

// A draw read from Wikipedia: the copy shipped with the app, a copy saved
// earlier, then Wikipedia itself while the tournament is still being played.
async function ensureDraw(t) {
  if (!store.events.has(t.id)) {
    const local = t.bundled ? await loadJson(`data/events/${t.id}.json`).catch(() => null) : null;
    const best = [local, readCache(t.id)].filter(Boolean).sort((a, b) => playedIn(b) - playedIn(a))[0];
    if (best) absorb(best, { silent: true, fromCache: true });
    if (state.selected === t.id) renderSidebar();
  }
  const started = daysBetween(todayStr(), t.start) <= 3;
  const recently = Date.now() - (store.drawChecked.get(t.id) || 0) < 10 * 60 * 1000;
  const titles = drawTitles(t);
  if (NO_NETWORK || !titles.singles.length || !started || recently || hasFinal(store.events.get(t.id))) return;
  store.drawChecked.set(t.id, Date.now());
  const texts = readPages(await fetchWiki(pagesUrl([...titles.singles, ...titles.doubles])));
  const firstOf = (list) => list.map((title) => texts[title]).find(Boolean);
  const ev = buildWikiEvent(t.id, firstOf(titles.singles), firstOf(titles.doubles));
  delete ev.hasFinal;
  delete ev.entrants;
  if (playedIn(ev) >= playedIn(store.events.get(t.id))) absorb(ev, { silent: true });
}

async function ensureEvent(t) {
  if (store.loading.has(t.id)) return;
  if (isItf(t.tour)) return; // no draws for ITF tournaments
  if (!isWiki(t) && store.events.has(t.id)) return;
  store.loading.add(t.id);
  try {
    if (isWiki(t)) {
      await Promise.all([ensureDraw(t), hasLive(t) ? ensureFeed(t).catch(() => {}) : null]);
    } else if (t.bundled) {
      absorb(await loadJson(`data/events/${t.id}.json`), { silent: true, fromCache: true });
    } else if (statusOf(t) !== 'upcoming') {
      const mid = new Date((parseDay(t.start).getTime() + parseDay(t.end).getTime()) / 2);
      absorbBoard(await fetchBoard(feed.ymd(mid)));
    }
  } catch {
    /* handled by the "no data" state in the panel */
  } finally {
    store.loading.delete(t.id);
    refreshMarker(t.place);
    if (state.selected === t.id) renderSidebar();
  }
}

// Finished tournaments the bundled snapshot has no result for yet.
async function catchUp() {
  const missing = [...store.byId.values()].filter((t) => !isWiki(t) && statusOf(t) === 'done' && !t.champion && !t.bundled && !store.events.has(t.id));
  for (const t of missing.slice(0, 8)) {
    await ensureEvent(t);
    await new Promise((r) => setTimeout(r, 1200));
  }
  if (missing.length) renderSidebar();
}

function setTours(next) {
  const tours = Object.keys(TOURS).filter((k) => next.has(k));
  // The circuit on screen keeps at least one tour.
  if (!CIRCUITS[state.circuit].tours.some((k) => next.has(k))) return;
  state.tours = withDefaults(tours);
  writeStore(sk('tours'), [...state.tours]);
  const t = selected();
  if (t && !activeTours().includes(t.tour)) state.selected = null;
  state.place = null;
  for (const tour of activeTours()) loadTour(tour);
  listsChanged();
}

// Men's or women's tennis: the map shows one circuit at a time.
function setCircuit(name) {
  if (!CIRCUITS[name] || name === state.circuit) return;
  state.circuit = name;
  writeStore(sk('circuit'), name);
  state.selected = null;
  state.place = null;
  state.filter = 'all';
  for (const tour of activeTours()) loadTour(tour);
  listsChanged();
  if (ATP_FEED && map) refreshLive();
}

/* --------------------------------------------------------------------- map */

// On a phone the list sits below the map instead of beside it (see app.css).
const phone = () => matchMedia('(max-width: 760px)').matches;
const sideWidth = () => $('#sidebar').getBoundingClientRect().right;
// The bottom of the map is under the timeline.
const mapPadding = () => (phone() ? { left: 20, top: 60, right: 20, bottom: 84 } : { left: sideWidth() + 30, top: 74, right: 30, bottom: 122 });
// How far the middle of the clear part of the map is from the middle of the map.
const clearOffset = () => {
  const p = mapPadding();
  return [(p.left - p.right) / 2, phone() ? (p.top - p.bottom) / 2 : 0];
};
const motionOk = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

function createMap(style, countries) {
  map = new maplibregl.Map({
    container: 'map',
    style,
    center: [14, 24],
    zoom: 1.1,
    maxZoom: 18.4,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    fadeDuration: 120,
  });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.on('error', () => {});

  return new Promise((resolve) => {
    map.once('style.load', () => {
      const fade = { duration: 650, delay: 150 };
      if (CONFIG.satellite && CONFIG.satellite.tiles) {
        map.addSource('satellite', {
          type: 'raster',
          tiles: [CONFIG.satellite.tiles],
          tileSize: 256,
          maxzoom: 19,
          attribution: CONFIG.satellite.attribution || '',
        });
        const firstLabel = map.getLayer('highway_name_other') ? 'highway_name_other' : undefined;
        map.addLayer({ id: 'satellite', type: 'raster', source: 'satellite', layout: { visibility: 'none' } }, firstLabel);
      }

      // The world view is drawn from bundled outlines, on top of the street map.
      map.addSource('countries', { type: 'geojson', data: countries });
      map.addLayer({ id: 'cover-ocean', type: 'background', paint: { 'background-color': '#0a1322', 'background-opacity-transition': fade } });
      map.addLayer({ id: 'cover-land', type: 'fill', source: 'countries', paint: { 'fill-color': '#17233a', 'fill-opacity-transition': fade } });
      map.addLayer({
        id: 'cover-hover',
        type: 'fill',
        source: 'countries',
        filter: ['==', ['get', 'continent'], ''],
        paint: { 'fill-color': '#2a4170', 'fill-opacity-transition': fade },
      });
      map.addLayer({
        id: 'cover-borders',
        type: 'line',
        source: 'countries',
        paint: { 'line-color': '#0a1322', 'line-width': 0.7, 'line-opacity-transition': fade },
      });
      resolve();
    });
  });
}

function setCover(on) {
  const o = on ? 1 : 0;
  map.setPaintProperty('cover-ocean', 'background-opacity', o);
  map.setPaintProperty('cover-land', 'fill-opacity', o);
  map.setPaintProperty('cover-hover', 'fill-opacity', o);
  map.setPaintProperty('cover-borders', 'line-opacity', o);
}

function lockMap(locked) {
  for (const handler of [map.scrollZoom, map.boxZoom, map.dragPan, map.doubleClickZoom, map.touchZoomRotate, map.keyboard]) {
    if (locked) handler.disable();
    else handler.enable();
  }
  if (!locked) {
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
  }
}

function setSatellite(on) {
  if (!map.getLayer('satellite')) return;
  state.satellite = on;
  map.setLayoutProperty('satellite', 'visibility', on ? 'visible' : 'none');
  for (const b of document.querySelectorAll('#basemap button')) b.classList.toggle('on', (b.dataset.style === 'satellite') === on);
}

let moveToken = 0;

// The whole world, clear of the sidebar. A Mercator world is square and the
// map never shows beyond the poles, so a tall window cannot hold all of it;
// in that case the far Pacific slides under the sidebar and the eastern edge
// stays in view, which keeps every tournament visible.
function fitWorld(animate) {
  const pads = mapPadding();
  const box = map.getContainer().getBoundingClientRect();
  const floor = Math.log2(box.height / 512) + 0.002;
  const cam = map.cameraForBounds(WORLD_BOUNDS, { padding: pads });
  let center = [cam.center.lng, cam.center.lat];
  let zoom = cam.zoom;
  if (zoom < floor) {
    zoom = floor;
    const degPerPx = 360 / (512 * 2 ** zoom);
    // On a phone the whole world is no wider than the map and stays centred.
    if (360 / degPerPx > box.width) center = [WORLD_BOUNDS[1][0] - (box.width / 2 - pads.right) * degPerPx, cam.center.lat];
  }
  // A map smaller than one world tile needs a zoom below nought to show it all.
  map.setMinZoom(Math.max(-2, Math.min(0, zoom)));
  const duration = animate && motionOk() ? 900 : 0;
  if (duration) map.easeTo({ center, zoom, duration });
  else map.jumpTo({ center, zoom });
}

function enterWorld(animate = true) {
  state.mode = 'world';
  state.continent = null;
  state.selected = null;
  state.place = null;
  moveToken++;
  document.body.classList.replace('mode-continent', 'mode-world');
  document.body.classList.remove('show-labels', 'show-city-labels');
  lockMap(true);
  map.setMinZoom(0);
  setCover(true);
  setSatellite(false);
  fitWorld(animate);
  setHover(null);
  syncChrome();
  renderSidebar();
}

// A continent's frame, widened to take in tournaments on its outlying islands
// (the Canaries, Madeira, Cyprus) so that no pin is left outside the view.
function continentBounds(name) {
  const [[w, s], [e, n]] = CONTINENTS[name].bounds;
  const box = [w, s, e, n];
  for (const t of seasonList()) {
    if (t.meta.continent !== name) continue;
    box[0] = Math.min(box[0], t.meta.lng - 1.5);
    box[1] = Math.min(box[1], t.meta.lat - 1.5);
    box[2] = Math.max(box[2], t.meta.lng + 1.5);
    box[3] = Math.max(box[3], t.meta.lat + 1.5);
  }
  return [[Math.max(box[0], -179), Math.max(box[1], -75)], [Math.min(box[2], 179), Math.min(box[3], 80)]];
}

function enterContinent(name, { keepSelection = false } = {}) {
  if (!CONTINENTS[name]) return;
  state.mode = 'continent';
  state.continent = name;
  if (!keepSelection) {
    state.selected = null;
    state.place = null;
  }
  const token = ++moveToken;
  document.body.classList.replace('mode-world', 'mode-continent');
  document.body.classList.remove('hover-continent');
  hideTip();
  lockMap(false);
  setCover(false);
  map.setMinZoom(0);
  const cam = map.cameraForBounds(continentBounds(name), { padding: mapPadding() });
  map.flyTo({ center: cam.center, zoom: cam.zoom, duration: 1300, curve: 1.3 });
  // Once the move settles, stop the wheel from zooming back out to the whole world.
  map.once('moveend', () => {
    if (token === moveToken && state.mode === 'continent') map.setMinZoom(Math.max(0, cam.zoom - 0.5));
  });
  setHover(null);
  syncChrome();
  renderSidebar();
}

function continentAt(point, lngLat) {
  const hit = map.queryRenderedFeatures(point, { layers: ['cover-land'] })[0];
  if (hit) return hit.properties.continent;
  // Open water just off a coast still counts if it is inside that continent's frame.
  for (const [name, c] of Object.entries(CONTINENTS)) {
    const [[w, s], [e, n]] = c.bounds;
    if (lngLat.lng >= w && lngLat.lng <= e && lngLat.lat >= s && lngLat.lat <= n) return name;
  }
  return null;
}

let hoverName = null;
function setHover(name) {
  if (name === hoverName) return;
  hoverName = name;
  if (map.getLayer('cover-hover')) map.setFilter('cover-hover', ['==', ['get', 'continent'], name || '']);
  document.body.classList.toggle('hover-continent', Boolean(name));
  for (const b of document.querySelectorAll('#continents button')) b.classList.toggle('hot', b.dataset.continent === name);
}

function wireMap() {
  map.on('mousemove', (e) => {
    if (state.mode !== 'world') return;
    const name = continentAt(e.point, e.lngLat);
    setHover(name);
    if (name && !e.originalEvent.target.closest('.pin')) {
      const n = seasonList().filter((t) => t.meta.continent === name).length;
      showTip([h('b', null, name), h('span', null, `${n} tournament${n === 1 ? '' : 's'} · click to zoom in`)], e.originalEvent.clientX, e.originalEvent.clientY, true);
    } else if (!name) hideTip();
  });
  map.on('mouseout', () => {
    if (state.mode === 'world') {
      setHover(null);
      hideTip();
    }
  });
  map.on('click', (e) => {
    if (state.mode !== 'world') return;
    const name = continentAt(e.point, e.lngLat);
    if (name) enterContinent(name);
  });
  map.on('zoom', () => {
    const z = map.getZoom();
    document.body.classList.toggle('show-labels', state.mode === 'continent' && z >= 5.4);
    // City pins are far denser than tour venues; their names wait for a closer view.
    document.body.classList.toggle('show-city-labels', state.mode === 'continent' && z >= 6.6);
  });
  // WebKit reports a trackpad pinch as gesture events rather than wheel events.
  const canvas = map.getCanvasContainer();
  let pinchFrom = null;
  canvas.addEventListener('gesturestart', (e) => {
    e.preventDefault();
    pinchFrom = state.mode === 'continent' ? map.getZoom() : null;
  });
  canvas.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    if (pinchFrom == null) return;
    const box = canvas.getBoundingClientRect();
    const around = map.unproject([e.clientX - box.left, e.clientY - box.top]);
    map.easeTo({ zoom: pinchFrom + Math.log2(e.scale), around, duration: 0 });
  });
  canvas.addEventListener('gestureend', (e) => {
    e.preventDefault();
    pinchFrom = null;
  });

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.mode === 'world') fitWorld(false);
    }, 120);
  });
}

/* ----------------------------------------------------------------- markers */

// One pin per place. An ATP venue holds one tournament; a city on the
// Challenger or ITF calendar can hold many across the season.
function buildMarkers() {
  for (const m of store.markers.values()) m.marker.remove();
  store.markers.clear();
  const groups = new Map();
  for (const t of seasonList()) {
    if (!groups.has(t.place)) groups.set(t.place, []);
    groups.get(t.place).push(t);
  }
  for (const [key, list] of groups) {
    const drop = h('span', { class: 'pin-drop' });
    drop.innerHTML = PIN_SVG;
    const first = list[0];
    const el = h(
      'button',
      {
        type: 'button',
        class: 'pin',
        onclick: (e) => {
          e.stopPropagation();
          const now = store.markers.get(key).shown;
          const pool = now.filter(matchesFilter);
          if (now.length === 1) select(now[0].id);
          else if (pool.length === 1) select(pool[0].id);
          else openPlace(key);
        },
        onmouseenter: () => {
          const m = store.markers.get(key);
          const now = m.shown;
          const lead = m.lead || first;
          const r = el.getBoundingClientRect();
          const lift = state.mode === 'world' ? 12 : 34 * (tierOf(m.top || first).rank >= 4 ? 1.2 : 0.9) + 8;
          const status = statusOf(lead);
          const lines =
            now.length === 1
              ? [h('b', null, now[0].name), h('span', null, `${now[0].meta.city} · ${dateLabel(now[0])}`)]
              : [
                  h('b', null, `${first.meta.city} · ${now.length} tournaments`),
                  h('span', null, `${status === 'live' ? 'Now' : status === 'upcoming' ? 'Next' : 'Latest'}: ${lead.name} · ${dateLabel(lead)}`),
                ];
          showTip(lines, r.left, r.top - lift, false);
          hotRows(key, true);
        },
        onmouseleave: () => {
          hideTip();
          hotRows(key, false);
        },
      },
      h('span', { class: 'pin-pulse' }),
      h('span', { class: 'pin-dot' }),
      drop,
      h('span', { class: 'pin-count' }, String(list.length)),
      h('span', { class: 'pin-label' }, first.meta.short),
    );
    const marker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([first.meta.lng, first.meta.lat]).addTo(map);
    store.markers.set(key, { marker, el, list, shown: list, count: $('.pin-count', el) });
    refreshMarker(key);
  }
}

// The tournament a shared pin speaks for: the one open in the panel, else
// what is on now, else what comes next, else the most recent.
function leadOf(list) {
  const open = list.find((t) => t.id === state.selected);
  if (open) return open;
  const pool = list.filter(matchesFilter);
  const from = pool.length ? pool : list;
  return from.find((t) => statusOf(t) === 'live') || from.find((t) => statusOf(t) === 'upcoming') || from[from.length - 1];
}

function refreshMarker(key) {
  const m = store.markers.get(key);
  if (!m) return;
  // With a range of weeks set, a pin stands for the tournaments played in it
  // and leaves the map when there are none. The one open in the panel stays.
  const shown = state.weeks ? m.list.filter((t) => inWeeks(t) || t.id === state.selected) : m.list;
  m.shown = shown;
  if (!shown.length) {
    m.el.className = 'pin maplibregl-marker maplibregl-marker-anchor-center out';
    return;
  }
  const lead = leadOf(shown);
  const top = shown.reduce((best, t) => (tierOf(t).rank > tierOf(best).rank ? t : best));
  m.lead = lead;
  m.top = top;
  const status = statusOf(lead);
  const visible = shown.some(matchesFilter);
  const chosen = shown.some((t) => t.id === state.selected) || state.place === key;
  m.el.className = `pin maplibregl-marker maplibregl-marker-anchor-center tour-${top.tour} tier-${top.meta.tier} sf-${surfaceKey(lead)} st-${status}${
    chosen ? ' sel' : ''
  }${visible ? '' : ' dim'}${shown.length > 1 ? ' multi' : ''}`;
  m.el.style.zIndex = String((chosen ? 900 : 0) + (status === 'live' ? 300 : 0) + Math.round(tierOf(top).rank * 10));
  m.count.textContent = String(shown.length);
  m.el.setAttribute('aria-label', shown.length === 1 ? `${lead.name}, ${lead.meta.city}` : `${lead.meta.city}, ${shown.length} tournaments`);
}
const refreshMarkers = () => {
  for (const key of store.markers.keys()) refreshMarker(key);
};

function hotRows(key, on) {
  for (const row of document.querySelectorAll(`.row[data-place="${key}"]`)) row.classList.toggle('hot', on);
}
function hotPin(key, on) {
  const m = store.markers.get(key);
  if (m) m.el.classList.toggle('hot', on);
}

function showTip(content, x, y, followsCursor) {
  const tip = $('#tip');
  tip.replaceChildren(...content);
  tip.classList.toggle('cursor', followsCursor);
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
  tip.hidden = false;
}
function hideTip() {
  $('#tip').hidden = true;
}

/* --------------------------------------------------------------- selection */

function select(id) {
  const t = store.byId.get(id);
  if (!t) return;
  // A tournament of the other circuit, or of a tour that is switched off, brings both with it.
  if (TOURS[t.tour]) {
    setCircuit(TOURS[t.tour].circuit);
    if (!state.tours.has(t.tour)) setTours(new Set([...state.tours, t.tour]));
  }
  if (t.season !== state.season) {
    state.season = t.season;
    renderTimeline();
    buildMarkers();
  }
  // A tournament opened from a link or a search may lie outside the weeks on show.
  if (state.weeks && !inWeeks(t)) {
    state.weeks = null;
    paintTimeline();
    syncChrome();
  }
  state.selected = id;
  if (state.place !== t.place) state.place = null;
  state.tab = 'overview';
  state.kind = 'singles';
  state.round = 'all';
  hideTip();
  setSheet(false);
  if (state.mode === 'world' || state.continent !== t.meta.continent) {
    enterContinent(t.meta.continent, { keepSelection: true });
  } else {
    bringIntoView(t);
    renderSidebar();
  }
  refreshMarkers();
  ensureEvent(t);
}

// Back from a tournament: to its city's list if that is how it was reached.
function deselect() {
  state.selected = null;
  refreshMarkers();
  renderSidebar();
}

// A city pin with several tournaments opens as a list of them.
function openPlace(key) {
  const m = store.markers.get(key);
  if (!m) return;
  const t = m.list[0];
  state.place = key;
  state.selected = null;
  state.filter = m.list.some(matchesFilter) ? state.filter : 'all';
  hideTip();
  setSheet(false);
  if (state.mode === 'world' || state.continent !== t.meta.continent) enterContinent(t.meta.continent, { keepSelection: true });
  else {
    bringIntoView(t);
    renderSidebar();
  }
  refreshMarkers();
}

function closePlace() {
  state.place = null;
  refreshMarkers();
  renderSidebar();
}

function bringIntoView(t) {
  const p = map.project([t.meta.lng, t.meta.lat]);
  const box = map.getContainer().getBoundingClientRect();
  const pads = mapPadding();
  if (p.x < pads.left || p.x > box.width - pads.right || p.y < pads.top + 30 || p.y > box.height - pads.bottom) {
    map.easeTo({ center: [t.meta.lng, t.meta.lat], offset: clearOffset(), duration: 700 });
  }
}

// A venue pin sits on the courts, so the flight ends on a close-up (in
// satellite imagery when the build has it). A city pin stops at street level.
function flyToVenue(t) {
  moveToken++;
  if (phone()) setSheet(true);
  if (!t.meta.cityLevel) setSatellite(true);
  const zoom = t.meta.cityLevel ? 11.6 : 15.6;
  map.flyTo({ center: [t.meta.lng, t.meta.lat], zoom, offset: clearOffset(), duration: t.meta.cityLevel ? 1900 : 2400, curve: 1.5 });
}

// Phones: the list can be lowered to a strip to give the map the screen.
function setSheet(low) {
  if (document.body.classList.contains('sheet-low') === low) return;
  document.body.classList.toggle('sheet-low', low);
  const toggle = $('#sheet-toggle');
  if (toggle) toggle.setAttribute('aria-expanded', low ? 'false' : 'true');
  if (!map) return;
  map.resize();
  if (state.mode === 'world') fitWorld(false);
}

/* ------------------------------------------------------------------ chrome */

function syncChrome() {
  const bar = $('#continents');
  const counts = {};
  for (const t of seasonList()) if (inWeeks(t)) counts[t.meta.continent] = (counts[t.meta.continent] || 0) + 1;
  bar.replaceChildren(
    h('button', { type: 'button', class: state.mode === 'world' ? 'on' : '', onclick: () => enterWorld() }, 'World'),
    ...Object.entries(CONTINENTS).map(([name, c]) =>
      h(
        'button',
        {
          type: 'button',
          class: state.continent === name ? 'on' : '',
          dataset: { continent: name },
          disabled: !counts[name],
          title: name,
          onclick: () => enterContinent(name),
          onmouseenter: () => state.mode === 'world' && setHover(name),
          onmouseleave: () => state.mode === 'world' && setHover(null),
        },
        c.short,
        h('i', null, String(counts[name] || 0)),
      ),
    ),
  );
  const hint = $('#hint');
  const tap = matchMedia('(hover: none)').matches ? 'Tap' : 'Click';
  if (state.mode === 'world') hint.replaceChildren(h('b', null, `${tap} a continent`), ' to zoom in on its tournaments');
  else hint.replaceChildren();
}

function renderLegend() {
  const onlyAtp = activeTours().join() === CIRCUITS[state.circuit].tours[0]; // only the top tour
  const sizes = (onlyAtp ? [13, 11, 9, 7] : [12, 9, 7, 5]).map((d) => h('span', { style: `width:${d}px;height:${d}px` }));
  const items = [
    ...Object.values(SURFACES).map((s) => h('div', { class: 'lg' }, h('span', { class: 'sw', style: `--c:${s.color}` }), s.label)),
    h('div', { class: 'lg' }, h('span', { class: 'sizes' }, sizes), onlyAtp ? 'Slam → 250' : 'Higher → lower tier'),
    h('div', { class: 'lg' }, h('span', { class: 'ring' }), 'Live now'),
    h('div', { class: 'lg' }, h('span', { class: 'hollow' }), 'Upcoming'),
    onlyAtp ? null : h('div', { class: 'lg' }, h('span', { class: 'count' }, '3'), 'Several in one city'),
  ];
  $('#legend').replaceChildren(...items.filter(Boolean));
}

/* -------------------------------------------------------------------- list */

function matchesFilter(t) {
  if (!inWeeks(t)) return false;
  if (state.filter !== 'all' && statusOf(t) !== state.filter) return false;
  const q = state.query.trim().toLowerCase();
  if (!q) return true;
  const hay = [t.name, t.meta.short, t.meta.city, t.meta.country, t.meta.venue, tierOf(t).label, TOURS[t.tour].label, surfaceOf(t).label, t.champion && t.champion.winner]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

function renderSidebar() {
  const t = selected();
  if (t) renderDetail(t);
  else renderList();
  syncUrl();
}

function renderFoot() {
  const foot = $('.foot');
  if (!foot) return;
  const clock = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const lines = [];
  if (ATP_FEED && activeTours().some((k) => k === 'atp' || k === 'wta' || k === 'w125')) {
    const who = CIRCUITS[state.circuit].label;
    let text = `Checking for live ${who} results…`;
    if (state.online === true) text = `Live ${who} results on · checked ${clock(state.updatedAt)}`;
    else if (state.online === false) text = `Offline · showing saved ${who} results`;
    lines.push(h('div', { class: state.online === true ? '' : 'off' }, h('span', { class: 'dot' }), text));
  }
  const wiki = activeTours().filter(fromWiki).map((k) => TOURS[k].label);
  if (wiki.length) {
    // "Results" alone when every tour shown comes from Wikipedia.
    const all = wiki.length === activeTours().length;
    const what = all ? '' : `${wiki.join(' and ')} `;
    let text = `Checking Wikipedia for ${what}results…`;
    if (state.wikiOnline === true) text = `${what}${all ? 'R' : 'r'}esults from Wikipedia · checked ${clock(state.wikiAt)}`;
    else if (state.wikiOnline === false) text = `Offline · showing saved ${what}results`;
    lines.push(h('div', { class: state.wikiOnline === true ? '' : 'off' }, h('span', { class: 'dot' }), text));
  }
  if (CONFIG.site) lines.push(h('div', null, h('button', { type: 'button', class: 'link', onclick: openAbout }, 'About, data sources and credits')));
  foot.replaceChildren(...lines);
}

function tourToggles() {
  return h(
    'div',
    { class: 'tours', role: 'group', 'aria-label': 'Tours shown' },
    CIRCUITS[state.circuit].tours.map((key) => {
      const tour = TOURS[key];
      const on = state.tours.has(key);
      const last = on && activeTours().length === 1;
      const count = !fromWiki(key) || store.tourState[key] === 'ready' ? listOf(key, state.season).filter(inWeeks).length : null;
      return h(
        'button',
        {
          type: 'button',
          class: `tour${on ? ' on' : ''}`,
          'aria-pressed': on ? 'true' : 'false',
          title: last ? `${tour.title} (at least one tour stays on)` : tour.title,
          onclick: () => {
            if (last) return;
            const next = new Set(state.tours);
            if (on) next.delete(key);
            else next.add(key);
            setTours(next);
          },
        },
        h('span', { class: 'tick' }),
        tour.label,
        count != null ? h('i', null, String(count)) : null,
      );
    }),
  );
}

function circuitSwitch() {
  return h(
    'div',
    { class: 'circuit', role: 'group', 'aria-label': 'Men or women' },
    Object.entries(CIRCUITS).map(([key, c]) =>
      h(
        'button',
        { type: 'button', class: key === state.circuit ? 'on' : '', 'aria-pressed': key === state.circuit ? 'true' : 'false', title: c.title, onclick: () => setCircuit(key) },
        h('b', null, c.label),
        h('span', null, c.sub),
      ),
    ),
  );
}

// What an empty list says: which of the weeks, the continent or the search left nothing.
function emptyText(all, scoped) {
  if (!state.weeks || scoped.length) return 'No tournaments match.';
  const weeks = `${weekTitle().toLowerCase().replace(/ – /, '–')} (${weekDates(...state.weeks)})`;
  if (!all.length) return `No tournaments in ${weeks}.`;
  if (state.continent && !state.place && state.filter === 'all' && !state.query.trim()) return `No tournaments in ${state.continent} in ${weeks}. Choose "Whole world" to see the ${all.length === 1 ? 'one' : all.length} elsewhere.`;
  return 'No tournaments match.';
}

function renderList() {
  const side = $('#sidebar');
  const oldList = $('.list', side);
  const view = `${state.season}|${activeTours().join()}|${state.place || state.continent || ''}|${state.weeks ? state.weeks.join('-') : ''}`;
  const keepScroll = oldList && oldList.dataset.view === view ? oldList.scrollTop : 0;
  // Everything below counts and lists the weeks on show (see the timeline).
  const all = state.weeks ? seasonList().filter(inWeeks) : seasonList();
  const counts = { all: all.length, live: 0, upcoming: 0, done: 0 };
  for (const t of all) counts[statusOf(t)]++;
  const searching = state.query.trim() !== '';
  const place = state.place ? store.markers.get(state.place) : null;
  const scoped = place
    ? place.list.filter(matchesFilter)
    : all.filter((t) => matchesFilter(t) && (searching || !state.continent || t.meta.continent === state.continent));

  const live = all.filter((t) => statusOf(t) === 'live');
  const next = all.filter((t) => statusOf(t) === 'upcoming')[0];
  const nowItem = (t, text) =>
    h('button', { type: 'button', class: 'now-item', onclick: () => select(t.id) }, h('strong', null, t.name), h('span', null, text));
  const showLive = () => {
    state.filter = 'live';
    state.place = null;
    refreshMarkers();
    renderList();
  };
  let nowBox = null;
  if (state.weeks) {
    // A chosen week is about that week, not about today.
  } else if (live.length > 3) {
    // With every tour on, a dozen tournaments can be under way at once.
    const top = live.slice().sort((a, b) => tierOf(b).rank - tierOf(a).rank)[0];
    nowBox = h(
      'div',
      { class: 'now' },
      h('div', { class: 'now-label' }, h('span', { class: 'beat' }), `${live.length} being played now`),
      nowItem(top, top.meta.city),
      h('button', { type: 'button', class: 'link now-more', onclick: showLive }, `See all ${live.length}`),
    );
  } else if (live.length) {
    nowBox = h('div', { class: 'now' }, h('div', { class: 'now-label' }, h('span', { class: 'beat' }), 'Being played now'), live.map((t) => nowItem(t, t.meta.city)));
  } else if (next) {
    nowBox = h('div', { class: 'now' }, h('div', { class: 'now-label' }, 'Next up'), nowItem(next, `${next.meta.city} · ${soonText(next).replace(/^S/, 's')}`));
  }

  const chip = (key, label) =>
    h(
      'button',
      {
        type: 'button',
        class: `chip${state.filter === key ? ' on' : ''}`,
        onclick: () => {
          state.filter = key;
          refreshMarkers();
          renderList();
        },
      },
      label,
      h('i', null, String(counts[key])),
    );

  const rows = [];
  let month = null;
  for (const t of scoped) {
    const m = datesOf(t)[0].slice(0, 7);
    if (m !== month) {
      month = m;
      rows.push(h('div', { class: 'month' }, `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`));
    }
    rows.push(listRow(t));
  }
  // Say so when a tour has nothing to show, rather than leaving it looking broken.
  const notices = [];
  for (const key of activeTours()) {
    if (!fromWiki(key)) continue;
    if (store.tourState[key] !== 'ready') notices.push(`Loading ${TOURS[key].label} tournaments…`);
    else if (!listOf(key, state.season).length) notices.push(`The ${state.season} ${TOURS[key].label} calendar has not been published yet.`);
  }

  const search = h('input', {
    type: 'search',
    placeholder: 'Search tournaments, cities, champions',
    'aria-label': 'Search tournaments',
    value: state.query,
    oninput: (e) => {
      state.query = e.target.value;
      refreshMarkers();
      renderList();
      const input = $('.search input');
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    },
  });

  let scope = null;
  if (place) {
    const at = place.list[0].meta;
    scope = h(
      'div',
      { class: 'scope' },
      h('strong', null, `${at.city}, ${at.country}`),
      `${scoped.length} tournament${scoped.length === 1 ? '' : 's'}`,
      h('span', { style: 'flex:1' }),
      h('button', { type: 'button', class: 'link', onclick: closePlace }, state.continent ? `All of ${state.continent}` : 'Show all'),
    );
  } else if (state.continent && !searching) {
    scope = h(
      'div',
      { class: 'scope' },
      h('strong', null, state.continent),
      `${scoped.length} shown`,
      h('span', { style: 'flex:1' }),
      h('button', { type: 'button', class: 'link', onclick: () => enterWorld() }, 'Whole world'),
    );
  }

  const brandMark = h('div', { class: 'brand-mark' });
  brandMark.innerHTML = BALL_SVG;
  const parts = [
    h(
      'div',
      { class: 'brand' },
      brandMark,
      h('div', null, h('div', { class: 'brand-name' }, CONFIG.name), h('div', { class: 'brand-sub' }, `${all.length} tournament${all.length === 1 ? '' : 's'} · ${state.weeks ? weekTitle().toLowerCase().replace(/ – /, '–') : `${state.season} season`}`)),
      h(
        'div',
        { class: 'seg', role: 'group', 'aria-label': 'Season' },
        SEASONS.map((y) => h('button', { type: 'button', class: y === state.season ? 'on' : '', onclick: () => setSeason(y) }, String(y))),
      ),
    ),
    circuitSwitch(),
    tourToggles(),
    nowBox,
    h('div', { class: 'search' }, search),
    h('div', { class: 'filters' }, chip('all', 'All'), chip('live', 'Live'), chip('upcoming', 'Upcoming'), chip('done', 'Completed')),
    scope,
    h(
      'div',
      { class: 'list', dataset: { view } },
      notices.map((text) => h('div', { class: 'notice' }, text)),
      rows.length ? rows : notices.length ? null : h('div', { class: 'empty' }, emptyText(all, scoped)),
    ),
    h('div', { class: 'foot' }),
  ];
  side.replaceChildren(...parts.filter(Boolean));
  $('.list', side).scrollTop = keepScroll;
  renderFoot();
}

function listRow(t) {
  const status = statusOf(t);
  let sideCell = null;
  if (status === 'live') sideCell = h('span', { class: 'badge-live' }, 'LIVE');
  else if (status === 'done' && championOf(t)) sideCell = [h('span', { class: 'what' }, 'Champion'), h('span', { class: 'who' }, championOf(t).winner)];
  else if (status === 'upcoming') {
    const n = daysBetween(todayStr(), t.start);
    const holder = holderOf(t);
    if (n <= 21) sideCell = h('span', { class: 'badge-soon' }, n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`);
    else if (holder) sideCell = [h('span', { class: 'what' }, 'Holder'), h('span', { class: 'who' }, holder)];
  }
  return h(
    'button',
    {
      type: 'button',
      class: `row tour-${t.tour} tier-${t.meta.tier}`,
      dataset: { id: t.id, place: t.place },
      onclick: () => select(t.id),
      onmouseenter: () => hotPin(t.place, true),
      onmouseleave: () => hotPin(t.place, false),
    },
    h('span', { class: 'swatch', style: `--c:${surfaceOf(t).color}` }),
    h('span', null, h('div', { class: 'row-title' }, t.name), h('div', { class: 'row-sub' }, `${t.meta.city} · ${dateLabel(t)} · ${tierOf(t).label.replace('ATP Masters ', 'Masters ')}`)),
    h('span', { class: 'row-side' }, sideCell),
  );
}

function setSeason(year) {
  if (year === state.season) return;
  state.season = year;
  state.selected = null;
  state.place = null;
  state.filter = 'all';
  renderTimeline();
  buildMarkers();
  syncChrome();
  renderSidebar();
  for (const tour of activeTours()) refreshWiki(tour);
}

/* ------------------------------------------------------------------ detail */

function sideRow(side, other, short, tag) {
  const sets = side.sets.map((g, i) => {
    const og = other.sets[i];
    const decider = og != null && g + og === 1 && side.tb[i] != null;
    const won = og != null && g > og;
    return h('span', { class: `set${won ? ' won' : ''}` }, decider ? String(side.tb[i]) : String(g), !decider && !won && side.tb[i] != null ? h('sup', null, String(side.tb[i])) : null);
  });
  return h(
    'div',
    { class: `side${side.win ? ' win' : ''}`, dataset: side.id ? { pid: side.id } : null },
    h('span', { class: 'seed' }, side.seed ? String(side.seed) : side.entry || ''),
    h('span', { class: 'name', title: sideName(side, false) }, sideName(side, short)),
    h('span', { class: 'cc' }, sideCc(side)),
    h('span', { class: 'sets' }, sets, tag ? h('span', { class: 'oc' }, tag) : null),
  );
}

function matchCard(m, t, { meta = true, short = false, sides = null } = {}) {
  const [a, b] = sides || m.sides;
  const outcome = m.outcome === 'W/O' ? 'Walkover' : m.outcome === 'Ret.' ? 'Retired' : m.outcome;
  const inline = m.outcome === 'W/O' ? 'w/o' : m.outcome === 'Ret.' ? 'ret.' : 'def.';
  let right = null;
  if (m.state === 'in') right = h('span', { class: 'live-tag' }, 'Live');
  else if (outcome) right = h('span', { class: 'tag' }, outcome);
  else if (m.date) right = h('span', null, fmtTime(m.date, t.meta.tz));
  return h(
    'div',
    { class: `match st-${m.state}` },
    meta ? h('div', { class: 'match-meta' }, h('span', null, m.round), m.court ? h('span', null, m.court) : null, h('span', { class: 'spacer' }), right) : null,
    sideRow(a, b, short, !meta && outcome && !a.win ? inline : null),
    sideRow(b, a, short, !meta && outcome && !b.win ? inline : null),
  );
}

// Round names read from the shape of the draw: "Round of 32", "Quarterfinals"...
function roundNamer(bracket) {
  const single = !bracket.nodes.some((n) => n.detached);
  return (col, short) => {
    if (!single) return bracket.rounds[col] ? bracket.rounds[col].name : '';
    const players = (bracket.rows * 2) / 2 ** col;
    if (players === 2) return short ? 'F' : 'Final';
    if (players === 4) return short ? 'SF' : 'Semifinals';
    if (players === 8) return short ? 'QF' : 'Quarterfinals';
    return short ? `R${players}` : `Round of ${players}`;
  };
}

function renderDetail(t) {
  const side = $('#sidebar');
  const oldPane = $('.pane', side);
  const sameView = oldPane && oldPane.dataset.view === `${t.id}:${state.tab}:${state.kind}:${state.round}`;
  const keepScroll = sameView ? oldPane.scrollTop : 0;
  const ev = matchesOf(t);
  // Match times and day-by-day results: the feed's own copy of the tournament.
  const board = !isWiki(t) ? ev : hasLive(t) ? store.feedEvents.get(t.id) : null;
  const status = statusOf(t);
  const surface = surfaceOf(t);
  const hasDraw = ev && Object.values(ev.draws).some((list) => list.length);

  // Match times only exist in the scoreboard feed, and ITF draws are not
  // published anywhere this app can read, so those get fewer tabs.
  const tabs = [['overview', 'Overview']];
  if (!isItf(t.tour)) tabs.push(['draw', 'Draw']);
  if (!isWiki(t) || board) tabs.push(['results', 'Results']);
  if (!tabs.some(([key]) => key === state.tab)) state.tab = 'overview';
  let body;
  if (state.tab === 'overview') body = overviewPane(t, ev, status, board);
  else if (store.loading.has(t.id) && !hasDraw) body = h('div', { class: 'loading' }, 'Loading matches…');
  else if (!hasDraw) body = h('div', { class: 'empty' }, status === 'upcoming' ? `The draw is published a day or two before play starts. ${soonText(t)}.` : 'No match data is available for this tournament yet.');
  else body = state.tab === 'draw' ? drawPane(t, ev) : resultsPane(t, board || ev);
  const place = state.place ? store.markers.get(state.place) : null;
  const backLabel = place ? `${t.meta.city} · ${place.list.length} tournaments` : state.continent || 'All tournaments';

  side.replaceChildren(
    h(
      'div',
      { class: 'detail' },
      h(
        'div',
        { class: 'detail-top' },
        h('button', { type: 'button', class: 'back', onclick: deselect }, backLabel),
        h(
          'div',
          { class: 'tierline' },
          h('span', { class: 'tier-tag', style: `--c:${surface.color}` }, tierOf(t).label),
          status === 'live' ? h('span', { class: 'badge-live' }, 'LIVE') : null,
          CONFIG.site ? h('span', { style: 'flex:1' }) : null,
          CONFIG.site ? h('button', { type: 'button', class: 'link share', onclick: (e) => shareLink(t, e.currentTarget) }, 'Share') : null,
        ),
        h('h1', { class: 'title' }, t.name),
        h('div', { class: 'where' }, `${flag(t.meta.cc)} `, h('b', null, t.meta.city), `, ${t.meta.country} · ${dateLabel(t)}, ${t.season}`),
        h(
          'div',
          { class: 'actions' },
          h('button', { type: 'button', class: 'btn primary', onclick: () => flyToVenue(t) }, t.meta.cityLevel ? 'Fly to city' : 'Fly to venue'),
          isItf(t.tour) ? null : h('button', { type: 'button', class: 'btn', disabled: !hasDraw, onclick: () => openBracket(t) }, 'Full bracket'),
        ),
      ),
      h(
        'div',
        { class: `tabs${tabs.length === 1 ? ' single' : ''}`, role: 'tablist' },
        tabs.map(([key, label]) =>
          h(
            'button',
            {
              type: 'button',
              role: 'tab',
              'aria-selected': state.tab === key ? 'true' : 'false',
              class: state.tab === key ? 'on' : '',
              onclick: () => {
                state.tab = key;
                renderDetail(t);
              },
            },
            label,
          ),
        ),
      ),
      h('div', { class: 'pane', dataset: { view: `${t.id}:${state.tab}:${state.kind}:${state.round}` } }, body),
    ),
  );
  $('.pane', side).scrollTop = keepScroll;
}

function overviewPane(t, ev, status, board) {
  const surface = surfaceOf(t);
  const out = [];
  const champion = championOf(t);

  if (status === 'done' && champion) {
    out.push(
      h(
        'div',
        { class: 'hero done' },
        h('div', { class: 'hero-label' }, 'Champion'),
        h('div', { class: 'hero-name' }, champion.winner, h('small', null, champion.winnerCc.join('/'))),
        h('div', { class: 'hero-line' }, 'def. ', h('b', null, champion.runnerUp), ` ${champion.score}`),
        t.doublesChampion && !isWiki(t) ? h('div', { class: 'hero-line' }, 'Doubles: ', h('b', null, t.doublesChampion.winner)) : null,
      ),
    );
  } else if (status === 'live') {
    const singles = (ev && ev.draws.singles) || [];
    const latest = singles.reduce((best, m) => (m.rk > (best ? best.rk : -9) ? m : best), null);
    out.push(
      h(
        'div',
        { class: 'hero live' },
        h('div', { class: 'hero-label' }, 'Being played now'),
        h('div', { class: 'hero-name' }, latest ? latest.round : 'Under way'),
        h('div', { class: 'hero-line' }, `Runs until ${fmtRange(t.end, t.end).split(' – ')[0]}`),
      ),
    );
  } else if (status === 'upcoming') {
    const holder = holderOf(t);
    out.push(
      h(
        'div',
        { class: 'hero soon' },
        h('div', { class: 'hero-label' }, 'Upcoming'),
        h('div', { class: 'hero-name' }, soonText(t)),
        holder ? h('div', { class: 'hero-line' }, 'Defending champion: ', h('b', null, holder)) : null,
      ),
    );
  } else {
    const why = isWiki(t) ? 'Wikipedia does not list a result for this tournament yet.' : 'Result not loaded yet.';
    out.push(h('div', { class: 'hero done' }, h('div', { class: 'hero-label' }, 'Completed'), h('div', { class: 'hero-line' }, why)));
  }

  // Matches in progress, with the score as the feed last had it.
  const onCourt = board ? ['singles', 'doubles'].flatMap((kind) => (board.draws[kind] || []).filter((m) => m.state === 'in').map((m) => [kind, m])) : [];
  if (onCourt.length) {
    out.push(h('h3', null, 'On court now'), onCourt.map(([kind, m]) => matchCard(m, t, { short: kind === 'doubles' })));
  }

  // Wikipedia's calendars name the last eight of every tournament (at the
  // season-ending finals: the four who went out in the round robin).
  if (isWiki(t) && (t.semifinalists || t.quarterfinalists)) {
    const names = (list) => list.map((p, i) => [i ? ', ' : '', p.name, p.cc ? h('small', null, p.cc) : null]);
    const groups = t.meta.tier === 'finals' || t.meta.tier === 'nextgen';
    out.push(
      h('h3', null, 'Singles, last eight'),
      h(
        'div',
        { class: 'road stages' },
        t.champion ? h('div', null, h('span', { class: 'rd' }, 'F'), h('span', { class: 'opp wrap' }, t.champion.runnerUp, h('small', null, t.champion.runnerUpCc.join('/')))) : null,
        t.semifinalists ? h('div', null, h('span', { class: 'rd' }, 'SF'), h('span', { class: 'opp wrap' }, names(t.semifinalists))) : null,
        t.quarterfinalists ? h('div', null, h('span', { class: 'rd' }, groups ? 'RR' : 'QF'), h('span', { class: 'opp wrap' }, names(t.quarterfinalists))) : null,
      ),
    );
  }
  if (isWiki(t) && t.doublesChampion && status === 'done') {
    out.push(
      h('h3', null, 'Doubles final'),
      h(
        'div',
        { class: 'road stages' },
        h('div', null, h('span', { class: 'rd' }, 'W'), h('span', { class: 'opp wrap' }, t.doublesChampion.winner), h('span', { class: 'sc' }, t.doublesChampion.score)),
        h('div', null, h('span', { class: 'rd' }, 'F'), h('span', { class: 'opp wrap' }, t.doublesChampion.runnerUp)),
      ),
    );
  }

  const prev = previousEdition(t);
  const draw = t.drawSize || (prev && prev.drawSize);
  const fact = (label, value, wide) => h('div', { class: `fact${wide ? ' wide' : ''}` }, h('dt', null, label), h('dd', null, value));
  out.push(
    h('h3', null, 'Tournament'),
    h(
      'dl',
      { class: 'facts', style: 'margin:0' },
      t.meta.cityLevel ? fact('Where', `${t.meta.city}, ${t.meta.country}`, true) : fact('Venue', t.meta.venue, true),
      fact('Surface', [h('span', { class: 'sw', style: `--c:${surface.color}` }), `${t.meta.surface[0].toUpperCase()}${t.meta.surface.slice(1)}, ${t.meta.indoor ? 'indoor' : 'outdoor'}`]),
      fact('Category', tierOf(t).label),
      fact(t.mainStart ? 'Main draw' : !isWiki(t) ? 'Dates, incl. qualifying' : daysBetween(t.start, t.end) > 7 ? 'Weeks' : 'Week', dateLabel(t), isWiki(t) && !draw),
      isWiki(t) && !draw ? null : fact('Singles field', draw ? `${draw} players${t.drawSize ? '' : ` (${t.season - 1})`}` : '—'),
    ),
  );
  if (t.meta.note) out.push(h('div', { class: 'note' }, t.meta.note));
  if (t.meta.approx) out.push(h('div', { class: 'note' }, 'Pin position for this venue is approximate.'));
  if (t.meta.cityLevel) out.push(h('div', { class: 'note' }, 'The pin marks the city. Venues for this tour are not in the data, so it is not placed on the courts.'));
  if (isItf(t.tour)) out.push(h('div', { class: 'note' }, `ITF draws are only published on the ITF site, which ${THIS} cannot read. The last eight above come from Wikipedia.`));

  if (ev && champion) {
    const singles = ev.draws.singles || [];
    const final = singles.find((m) => m.rk === 7);
    const champ = final && final.sides.find((s) => s.win);
    if (champ) {
      const path = singles
        .filter((m) => m.rk >= 0 && m.sides.some((s) => s.id === champ.id))
        .sort((a, b) => (a.date && b.date ? new Date(a.date) - new Date(b.date) : a.rk - b.rk));
      const { main } = splitDraw(singles);
      const namer = roundNamer(buildBracket(main));
      const bracket = buildBracket(main);
      out.push(
        h('h3', null, `${champ.players[0].name.split(' ').slice(-1)[0]}'s road to the title`),
        h(
          'div',
          { class: 'road' },
          path.map((m) => {
            const opp = m.sides.find((s) => s.id !== champ.id);
            const node = bracket.nodes.find((n) => n.match === m);
            const won = m.sides.find((s) => s.id === champ.id).win;
            return h(
              'div',
              null,
              h('span', { class: 'rd' }, node ? namer(node.col, true) : 'RR'),
              h('span', { class: 'opp' }, `${won ? 'd.' : 'l.'} ${sideName(opp, false)}`, opp.seed ? h('small', null, `[${opp.seed}]`) : null),
              h('span', { class: 'sc' }, won ? scoreLine(m) : `lost ${scoreLine(m)}`),
            );
          }),
        ),
      );
    }
  }

  const mapsQuery = t.meta.cityLevel ? `${t.meta.city}, ${t.meta.country}` : `${t.meta.lat},${t.meta.lng}`;
  const wikiPage = t.page ? `${WIKI_PAGE}${encodeURIComponent(t.page.replace(/ /g, '_'))}` : null;
  out.push(
    h('h3', null, t.meta.cityLevel ? 'Around the city' : 'Around the venue'),
    h(
      'div',
      { class: 'actions wrap', style: 'margin:0' },
      h('button', { type: 'button', class: 'btn', onclick: () => flyToVenue(t) }, t.meta.cityLevel ? 'Zoom to the city' : CONFIG.satellite ? 'Satellite close-up' : 'Zoom to the courts'),
      h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}` }, 'Open in Google Maps'),
      t.link ? h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: t.link }, 'Draws on the ITF site') : null,
      wikiPage ? h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: wikiPage }, 'Wikipedia page') : null,
    ),
  );
  return out;
}

function kindToggle(t, ev) {
  if (!(ev.draws.doubles || []).length) return null;
  return h(
    'div',
    { class: 'seg' },
    ['singles', 'doubles'].map((k) =>
      h(
        'button',
        {
          type: 'button',
          class: state.kind === k ? 'on' : '',
          onclick: () => {
            state.kind = k;
            state.round = 'all';
            renderDetail(t);
          },
        },
        k === 'singles' ? 'Singles' : 'Doubles',
      ),
    ),
  );
}

function drawPane(t, ev) {
  const list = ev.draws[state.kind] || [];
  const { main, roundRobin, qualifying } = splitDraw(list);
  const bracket = buildBracket(main);
  const namer = roundNamer(bracket);
  const short = state.kind === 'doubles';

  const sections = [];
  for (let col = bracket.rounds.length - 1; col >= 0; col--) {
    const nodes = bracket.nodes.filter((n) => n.col === col && (n.match || n.bye)).sort((a, b) => a.row - b.row);
    if (!nodes.length) continue;
    sections.push({
      key: `c${col}`,
      chip: namer(col, true),
      title: namer(col, false),
      cards: nodes.map((n) =>
        n.match
          ? matchCard(n.match, t, { meta: false, short, sides: n.sides })
          : h('div', { class: 'match bye-card' }, sideRow(n.bye, { sets: [], tb: [] }, short)),
      ),
    });
  }
  if (roundRobin.length) {
    const groups = buildGroups(roundRobin);
    sections.push({
      key: 'groups',
      chip: 'Groups',
      title: 'Group stage',
      cards: groups.map((g) => [
        h(
          'div',
          { class: 'group' },
          h('div', { class: 'group-head' }, g.name),
          g.rows.map((r, i) =>
            h(
              'div',
              { class: `group-row${i < 2 ? ' adv' : ''}` },
              h('span', { class: 'pos' }, String(i + 1)),
              h('span', { class: 'nm' }, sideName(r.side, short), h('small', null, sideCc(r.side))),
              h('span', { class: 'wl' }, `${r.won}–${r.lost}`),
              h('span', { class: 'sets' }, `sets ${r.setsWon}–${r.setsLost}`),
            ),
          ),
        ),
        g.matches.map((m) => matchCard(m, t, { meta: false, short })),
      ]),
    });
  }
  if (qualifying.length) {
    sections.push({
      key: 'qual',
      chip: 'Qualifying',
      title: 'Qualifying',
      cards: qualifying.slice().sort((a, b) => b.rk - a.rk || new Date(a.date) - new Date(b.date)).map((m) => matchCard(m, t, { short })),
    });
  }

  const pick = (key) => () => {
    state.round = key;
    renderDetail(t);
  };
  const shown = state.round === 'all' ? sections.filter((s) => s.key !== 'qual') : sections.filter((s) => s.key === state.round);
  return [
    h('div', { class: 'subbar' }, kindToggle(t, ev), h('span', { class: 'spacer' }), h('button', { type: 'button', class: 'link', onclick: () => openBracket(t) }, 'Open full bracket')),
    h(
      'div',
      { class: 'rounds' },
      h('button', { type: 'button', class: `chip${state.round === 'all' ? ' on' : ''}`, onclick: pick('all') }, 'All rounds'),
      sections.map((s) => h('button', { type: 'button', class: `chip${state.round === s.key ? ' on' : ''}`, onclick: pick(s.key) }, s.chip)),
    ),
    shown.length ? shown.map((s) => [h('h3', null, s.title), s.cards]) : h('div', { class: 'empty' }, 'Nothing in this round yet.'),
  ];
}

function resultsPane(t, ev) {
  const list = (ev.draws[state.kind] || []).filter((m) => m.date);
  const days = new Map();
  for (const m of list) {
    const day = feed.localDay(m.date, t.meta.tz);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(m);
  }
  const ordered = [...days.keys()].sort().reverse();
  return [
    h('div', { class: 'subbar' }, kindToggle(t, ev), h('span', { class: 'spacer' }), h('span', { style: 'color:var(--text-3);font-size:11.5px' }, isWiki(t) && t.meta.tz === 'UTC' ? 'Times are UTC' : 'Times are local to the venue')),
    ordered.map((day) => [
      h('div', { class: 'day' }, fmtDay(day)),
      days
        .get(day)
        .sort((a, b) => b.rk - a.rk || new Date(a.date) - new Date(b.date))
        .map((m) => matchCard(m, t, { short: state.kind === 'doubles' })),
    ]),
  ];
}

/* ----------------------------------------------------------------- bracket */

const CARD_W = 226;
const CARD_H = 50;
const GAP_X = 34;
const ROW_H = 60;

function openBracket(t) {
  const ev = matchesOf(t);
  if (!ev) return;
  const overlay = $('#bracket');
  const list = ev.draws[state.kind] && ev.draws[state.kind].length ? ev.draws[state.kind] : ev.draws.singles || [];
  const { main } = splitDraw(list);
  const bracket = buildBracket(main);
  const namer = roundNamer(bracket);
  const short = true;
  const x = (col) => col * (CARD_W + GAP_X);
  const y = (row) => row * ROW_H;
  const width = x(bracket.rounds.length - 1) + CARD_W;
  const height = Math.max(1, bracket.rows) * ROW_H;

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  const cards = [];
  for (const n of bracket.nodes) {
    if (!n.match && !n.bye) continue;
    const card = n.match
      ? matchCard(n.match, t, { meta: false, short, sides: n.sides })
      : h('div', { class: 'match bye-card', style: `height:${CARD_H}px;display:flex;flex-direction:column;justify-content:center` }, sideRow(n.bye, { sets: [], tb: [] }, short));
    const isFinal = n.match && n.match.rk === 7;
    cards.push(h('div', { class: `bnode${isFinal ? ' final' : ''}`, style: `left:${x(n.col)}px;top:${y(n.row) + (ROW_H - CARD_H) / 2}px;width:${CARD_W}px` }, card));
    for (const kid of n.kids || []) {
      if (!kid.match && !kid.bye) continue;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const x1 = x(kid.col) + CARD_W;
      const y1 = y(kid.row) + ROW_H / 2;
      const x2 = x(n.col);
      const y2 = y(n.row) + ROW_H / 2;
      const mid = x1 + GAP_X / 2;
      path.setAttribute('d', `M${x1} ${y1}H${mid}V${y2}H${x2}`);
      svg.append(path);
    }
  }

  const canvas = h('div', { class: 'bracket-canvas', style: `width:${width}px;height:${height}px` }, svg, cards);
  const close = () => {
    overlay.hidden = true;
    overlay.replaceChildren();
  };
  const kinds = ['singles', 'doubles'].filter((k) => (ev.draws[k] || []).some((m) => m.rk > 0));
  overlay.replaceChildren(
    h(
      'div',
      { class: 'bracket-head' },
      h('div', null, h('h2', null, `${t.name} ${t.season}`), h('p', null, `${t.meta.city} · ${dateLabel(t)} · hover a player to trace their run`)),
      h('span', { class: 'spacer' }),
      kinds.length > 1
        ? h(
            'div',
            { class: 'seg' },
            kinds.map((k) =>
              h(
                'button',
                {
                  type: 'button',
                  class: (list === ev.draws[k] ? 'on' : ''),
                  onclick: () => {
                    state.kind = k;
                    openBracket(t);
                    if (state.selected === t.id) renderDetail(t);
                  },
                },
                k === 'singles' ? 'Singles' : 'Doubles',
              ),
            ),
          )
        : null,
      h('button', { type: 'button', class: 'close', 'aria-label': 'Close bracket', onclick: close }, '×'),
    ),
    h(
      'div',
      { class: 'bracket-scroll' },
      h('div', { class: 'bracket-cols', style: `width:${width}px` }, bracket.rounds.map((r, col) => h('span', { style: `left:${x(col)}px` }, namer(col, false)))),
      main.length ? canvas : h('div', { class: 'empty' }, 'The knockout draw has not been published yet.'),
    ),
  );
  canvas.addEventListener('mouseover', (e) => {
    const row = e.target.closest('.side[data-pid]');
    for (const el of canvas.querySelectorAll('.side.hl')) el.classList.remove('hl');
    if (!row) return;
    for (const el of canvas.querySelectorAll(`.side[data-pid="${CSS.escape(row.dataset.pid)}"]`)) el.classList.add('hl');
  });
  overlay.hidden = false;
  $('.close', overlay).focus();
}

/* ---------------------------------------------------------------- timeline */

// A bar along the bottom of the map with one column per week of the season.
// Two ends mark the weeks on show: the whole year to begin with, one week
// when the bar is dragged, any range when the ends are pulled apart.
const tl = {};

function makeTimeline() {
  const button = (label, title, onclick, cls) => h('button', { type: 'button', class: cls, title, 'aria-label': title, onclick }, label);
  tl.label = h('div', { class: 'tl-label', 'aria-live': 'polite' });
  tl.prev = button('‹', 'One week earlier', () => stepWeeks(-1), 'step');
  tl.next = button('›', 'One week later', () => stepWeeks(1), 'step');
  // Two wordings each: the short one is what a phone has room for.
  const words = (long, short) => [h('span', { class: 'long' }, long), h('span', { class: 'short' }, short)];
  tl.now = button(words('This week', 'Now'), 'Show this week', () => {
    const w = thisWeek();
    if (w) setWeeks([w, w]);
  });
  tl.all = button(words('All year', 'All'), 'Show the whole year', () => setWeeks(null));
  tl.bars = h('div', { class: 'tl-bars' });
  tl.band = h('div', { class: 'tl-band' });
  tl.today = h('div', { class: 'tl-today' });
  tl.a = h('div', { class: 'tl-handle a', role: 'slider', tabindex: '0', 'aria-label': 'First week on show', onkeydown: (e) => weekKey(e, 0) });
  tl.b = h('div', { class: 'tl-handle b', role: 'slider', tabindex: '0', 'aria-label': 'Last week on show', onkeydown: (e) => weekKey(e, 1) });
  tl.track = h('div', { class: 'tl-track' }, tl.bars, tl.band, tl.today, tl.a, tl.b);
  tl.months = h('div', { class: 'tl-months', 'aria-hidden': 'true' });
  tl.root = h(
    'div',
    { id: 'timeline', class: 'panel all', role: 'group', 'aria-label': 'Weeks of the season' },
    h('div', { class: 'tl-head' }, tl.label, h('div', { class: 'tl-tools' }, tl.prev, tl.next, tl.now, tl.all)),
    tl.track,
    tl.months,
  );
  document.body.append(tl.root);

  // What a press at x would do: pull an end, move the window, or start a new one.
  // A finger is less exact than a mouse, so the ends reach further for it.
  const hit = (x, width, touch) => {
    const { count } = weeksOf(state.season);
    const [a, b] = state.weeks || [1, count];
    const xa = ((a - 1) / count) * width;
    const xb = (b / count) * width;
    const grab = touch ? 22 : 14;
    if (!state.weeks) return x <= 6 ? { kind: 'a' } : x >= width - 6 ? { kind: 'b' } : { kind: 'move', size: 1, inside: false };
    if (x < xa) return xa - x <= grab ? { kind: 'a' } : { kind: 'move', size: b - a + 1, inside: false };
    if (x > xb) return x - xb <= grab ? { kind: 'b' } : { kind: 'move', size: b - a + 1, inside: false };
    const wide = xb - xa > grab * 4;
    if (wide && x - xa < grab * 0.5) return { kind: 'a' };
    if (wide && xb - x < grab * 0.5) return { kind: 'b' };
    return { kind: 'move', size: b - a + 1, inside: true };
  };
  const weekAt = (e) => {
    const { count } = weeksOf(state.season);
    const rect = tl.track.getBoundingClientRect();
    return clamp(Math.floor(((e.clientX - rect.left) / rect.width) * count) + 1, 1, count);
  };
  let drag = null;
  const move = (e) => {
    const rect = tl.track.getBoundingClientRect();
    if (!drag) {
      const at = hit(e.clientX - rect.left, rect.width, false);
      tl.track.style.cursor = at.kind !== 'move' ? 'ew-resize' : at.inside ? 'grab' : 'pointer';
      return;
    }
    const { count } = weeksOf(state.season);
    const w = weekAt(e);
    if (w !== drag.from) drag.moved = true;
    if (drag.kind === 'move') {
      const a = clamp(w - drag.offset, 1, count - drag.size + 1);
      setWeeks([a, a + drag.size - 1]);
    } else setWeeks([Math.min(drag.anchor, w), Math.max(drag.anchor, w)]);
  };
  tl.track.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const { count } = weeksOf(state.season);
    const rect = tl.track.getBoundingClientRect();
    const [a, b] = state.weeks || [1, count];
    const at = hit(e.clientX - rect.left, rect.width, e.pointerType === 'touch');
    drag = { ...at, anchor: at.kind === 'a' ? b : a, offset: at.inside ? weekAt(e) - a : Math.floor(((at.size || 1) - 1) / 2), from: weekAt(e), whole: !state.weeks };
    tl.track.setPointerCapture(e.pointerId);
    tl.root.classList.add('dragging');
    e.preventDefault();
    move(e);
  });
  tl.track.addEventListener('pointermove', move);
  const end = () => {
    // A press on either end of the whole year, let go without pulling, picks that week.
    if (drag && drag.whole && drag.kind !== 'move' && !drag.moved) setWeeks([drag.from, drag.from]);
    drag = null;
    tl.root.classList.remove('dragging');
  };
  tl.track.addEventListener('pointerup', end);
  tl.track.addEventListener('pointercancel', end);
}

// Arrow keys move one end; with Shift they move the whole window.
function weekKey(e, end) {
  const { count } = weeksOf(state.season);
  const cur = state.weeks ? [...state.weeks] : [1, count];
  const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -4, PageUp: 4 }[e.key];
  if (e.key === 'Home') cur[end] = end ? cur[0] : 1;
  else if (e.key === 'End') cur[end] = end ? count : cur[1];
  else if (!step) return;
  else if (e.shiftKey) {
    const size = cur[1] - cur[0];
    cur[0] = clamp(cur[0] + step, 1, count - size);
    cur[1] = cur[0] + size;
  } else cur[end] = clamp(cur[end] + step, end ? cur[0] : 1, end ? count : cur[1]);
  e.preventDefault();
  setWeeks(cur);
}

function stepWeeks(by) {
  const { count } = weeksOf(state.season);
  if (!state.weeks) {
    const w = thisWeek() || (by > 0 ? 1 : count);
    setWeeks([w, w]);
    return;
  }
  const size = state.weeks[1] - state.weeks[0];
  const a = clamp(state.weeks[0] + by, 1, count - size);
  setWeeks([a, a + size]);
}

// The bar itself follows the pointer at once; the pins and the list catch up
// a moment later, once per burst of movement.
let weeksTimer = null;
function setWeeks(range) {
  const { count } = weeksOf(state.season);
  const next = range && !(range[0] <= 1 && range[1] >= count) ? [clamp(range[0], 1, count), clamp(range[1], 1, count)] : null;
  if (String(next) === String(state.weeks)) return;
  state.weeks = next;
  paintTimeline();
  if (weeksTimer) return;
  weeksTimer = setTimeout(() => {
    weeksTimer = null;
    const place = state.place && store.markers.get(state.place);
    if (place && !place.list.some(inWeeks)) state.place = null;
    refreshMarkers();
    syncChrome();
    if (!state.selected) renderList();
  }, 40);
}

// Redraws the columns: after the season, the circuit, the tours or the calendars change.
function renderTimeline() {
  if (!tl.root) return;
  const { count } = weeksOf(state.season);
  if (state.weeks) {
    const a = Math.min(state.weeks[0], count);
    const b = Math.min(state.weeks[1], count);
    state.weeks = a <= 1 && b >= count ? null : [a, b];
  }
  const perWeek = new Array(count).fill(0);
  for (const t of seasonList()) {
    const [a, b] = weekSpanOf(t);
    for (let w = a; w <= b; w++) perWeek[w - 1]++;
  }
  const peak = Math.max(1, ...perWeek);
  tl.bars.replaceChildren(...perWeek.map((n) => h('i', { style: `--h:${n ? Math.max(10, Math.round((n / peak) * 100)) : 0}%` })));
  tl.months.replaceChildren(
    ...MONTHS.map((name, i) => h('span', { style: `left:${(((i ? weekOf(`${state.season}-${pad(i + 1)}-01`, state.season) : 1) - 1) / count) * 100}%` }, name.slice(0, 3))),
  );
  const now = thisWeek();
  tl.now.hidden = !now;
  tl.today.hidden = !now;
  if (now) {
    const { first } = weeksOf(state.season);
    tl.today.style.left = `${(((parseDay(todayStr()) - first) / 86400000 + 0.5) / (count * 7)) * 100}%`;
  }
  paintTimeline();
}

// Moves the ends and rewrites the label: on every change of the weeks on show.
function paintTimeline() {
  if (!tl.root) return;
  const { count } = weeksOf(state.season);
  const [a, b] = state.weeks || [1, count];
  tl.root.classList.toggle('all', !state.weeks);
  tl.band.style.left = `${((a - 1) / count) * 100}%`;
  tl.band.style.width = `${((b - a + 1) / count) * 100}%`;
  tl.a.style.left = `${((a - 1) / count) * 100}%`;
  tl.b.style.left = `${(b / count) * 100}%`;
  [...tl.bars.children].forEach((bar, i) => bar.classList.toggle('in', i + 1 >= a && i + 1 <= b));
  let total = 0;
  for (const t of seasonList()) if (inWeeks(t)) total++;
  const n = `${total} tournament${total === 1 ? '' : 's'}`;
  const how = matchMedia('(hover: none)').matches ? 'slide to pick a week' : 'drag along the bar to pick a week, pull the handles for a range';
  if (state.weeks) tl.label.replaceChildren(h('b', null, weekTitle().replace(/ – /, '–')), h('span', null, weekDates(a, b), h('i', null, ` · ${n}`)));
  else tl.label.replaceChildren(h('b', null, 'All year'), h('span', null, h('i', null, `${n} · `), how));
  for (const [node, week] of [[tl.a, a], [tl.b, b]]) {
    node.setAttribute('aria-valuemin', '1');
    node.setAttribute('aria-valuemax', String(count));
    node.setAttribute('aria-valuenow', String(week));
    node.setAttribute('aria-valuetext', `Week ${week}, ${weekDates(week, week)}`);
  }
  tl.all.disabled = !state.weeks;
}

/* ------------------------------------------------------------------- links */

// On the website the address follows what is open, so a tournament or a
// continent can be shared as a link and the browser's Back button steps out.
const linkName = (name) => name.toLowerCase().replace(/[^a-z]+/g, '-');
let urlReady = false;
let applyingUrl = false;

function currentHash() {
  if (state.selected) return `#t=${state.selected}`;
  if (state.continent) return `#c=${linkName(state.continent)}`;
  return '';
}

function syncUrl() {
  if (!CONFIG.site || !urlReady) return;
  const want = currentHash();
  if (want === location.hash) return;
  const url = `${location.pathname}${location.search}${want}`;
  if (applyingUrl) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
}

// Shows what the address names: on arrival by a shared link, and on Back / Forward.
async function applyUrl() {
  let hash = location.hash;
  try {
    hash = decodeURIComponent(hash);
  } catch {
    /* use it as it is */
  }
  const m = /^#([tc])=(.+)$/.exec(hash);
  applyingUrl = true;
  try {
    if (m && m[1] === 't') {
      const tour = m[2].split('-')[0];
      if (TOURS[tour] && fromWiki(tour)) {
        // A link can point at the other circuit, or at a tour that is switched off here.
        setCircuit(TOURS[tour].circuit);
        if (!state.tours.has(tour)) setTours(new Set([...state.tours, tour]));
        applyingUrl = false;
        await loadTourData(tour);
        applyingUrl = true;
        listsChanged();
      }
      if (store.byId.has(m[2])) select(m[2]);
      else if (state.selected) deselect();
    } else if (m && m[1] === 'c') {
      const name = Object.keys(CONTINENTS).find((n) => linkName(n) === m[2]);
      if (name && (state.continent !== name || state.selected)) enterContinent(name);
    } else if (state.mode !== 'world') enterWorld();
    else if (state.selected) deselect();
  } finally {
    applyingUrl = false;
    syncUrl();
  }
}

async function shareLink(t, button) {
  const url = `${location.origin}${location.pathname}#t=${t.id}`;
  const done = (text) => {
    button.textContent = text;
    setTimeout(() => {
      button.textContent = 'Share';
    }, 1800);
  };
  try {
    if (navigator.share && matchMedia('(hover: none)').matches) await navigator.share({ title: `${t.name} ${t.season}`, url });
    else {
      await navigator.clipboard.writeText(url);
      done('Link copied');
    }
  } catch (err) {
    if (!err || err.name !== 'AbortError') done('Copy the address bar');
  }
}

/* ------------------------------------------------------------------- about */

function closeAbout() {
  $('#about').hidden = true;
  $('#about').replaceChildren();
}

// Credits the data and the map, as their licences ask, and says what the site is.
function openAbout() {
  const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const links = CONFIG.links || {};
  const built = store.snapshot ? new Date(store.snapshot).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' }) : null;
  const box = $('#about');
  box.replaceChildren(
    h(
      'div',
      { class: 'about-card panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': `About ${CONFIG.name}` },
      h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: closeAbout }, '×'),
      h('h2', null, CONFIG.name),
      h('p', null, CONFIG.about || "A free map of professional tennis, men's and women's: every ATP Tour, WTA Tour, Challenger, WTA 125 and ITF World Tennis Tour tournament of the season, where it is played, who won, and the draw."),
      h('h3', null, 'Where the data comes from'),
      h(
        'p',
        null,
        'Calendars, results and draws are read from ',
        link('https://en.wikipedia.org/wiki/Main_Page', 'Wikipedia'),
        "'s season and tournament pages, and adapted for the map. Wikipedia's text is available under the ",
        link('https://creativecommons.org/licenses/by-sa/4.0/', 'Creative Commons Attribution-ShareAlike 4.0 licence'),
        '; the data files of this site are offered under the same licence. Every tournament panel links to its Wikipedia page.',
      ),
      h(
        'p',
        null,
        'Results are as current as Wikipedia, which volunteers usually update the same day. The site re-reads the calendar while it is open',
        built ? `, on top of a snapshot taken on ${built}` : '',
        '. It has no live scores or match times. ITF draws are published only on the ITF site, so ITF tournaments link there. Team events (the United Cup, Davis Cup, Billie Jean King Cup and Laver Cup) are not on the map.',
      ),
      h('h3', null, 'The map'),
      h(
        'p',
        null,
        'Street map: ',
        link('https://openfreemap.org', 'OpenFreeMap'),
        ' © ',
        link('https://www.openmaptiles.org/', 'OpenMapTiles'),
        ', data from ',
        link('https://www.openstreetmap.org/copyright', 'OpenStreetMap'),
        ' contributors. Country outlines: Natural Earth. Drawn with ',
        link('https://maplibre.org', 'MapLibre GL JS'),
        '.',
        CONFIG.satellite && CONFIG.satellite.attribution ? ` Satellite view: ${CONFIG.satellite.attribution}.` : '',
      ),
      h('h3', null, 'Not official'),
      h(
        'p',
        null,
        'An independent fan project. It is not affiliated with, endorsed by or sponsored by the ATP Tour, the WTA, the ITF or any tournament; tournament names belong to their owners. Tournament pins outside the ATP and WTA Tours mark the host city, not the courts.',
      ),
      links.feedback || links.source
        ? h(
            'p',
            { class: 'about-links' },
            links.feedback ? link(links.feedback, 'Send feedback or report a mistake') : null,
            links.source ? link(links.source, 'Source code') : null,
          )
        : null,
    ),
  );
  box.hidden = false;
  box.onclick = (e) => {
    if (e.target === box) closeAbout();
  };
  $('.close', box).focus();
}

/* -------------------------------------------------------------------- boot */

function wireChrome() {
  $('#basemap').hidden = !(CONFIG.satellite && CONFIG.satellite.tiles);
  $('#basemap').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) setSatellite(b.dataset.style === 'satellite');
  });
  $('#sheet-toggle').addEventListener('click', () => setSheet(!document.body.classList.contains('sheet-low')));
  $('#zoom').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.zoom === 'in') map.zoomIn();
    else map.zoomOut();
  });
  // The Mac app is an app, not a page: no browser context menu outside text fields.
  if (!CONFIG.site) {
    window.addEventListener('contextmenu', (e) => {
      if (!e.target.closest('input')) e.preventDefault();
    });
  }
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const overlay = $('#bracket');
    if (!$('#about').hidden) closeAbout();
    else if (!overlay.hidden) {
      overlay.hidden = true;
      overlay.replaceChildren();
    } else if (state.selected) deselect();
    else if (state.place) closePlace();
    else if (state.mode === 'continent') enterWorld();
  });
}

async function boot() {
  try {
    const [style, countries] = await Promise.all([loadJson('data/basemap.json'), loadJson('data/countries.json'), loadEverything()]);
    store.countryCheck = makeCountryCheck(countries);
    await createMap(style, countries);
  } catch (err) {
    const box = $('#fatal');
    box.replaceChildren(h('div', null, h('b', null, `${CONFIG.name} could not start`), String(err && err.message ? err.message : err)));
    box.hidden = false;
    return;
  }
  wireMap();
  wireChrome();
  makeTimeline();
  renderLegend();
  renderTimeline();
  buildMarkers();
  enterWorld(false);
  requestAnimationFrame(() => document.body.classList.remove('booting'));
  for (const tour of activeTours()) loadTour(tour);
  urlReady = true;
  if (CONFIG.site) {
    window.addEventListener('popstate', applyUrl);
    if (location.hash) applyUrl();
  }

  if (ATP_FEED) {
    refreshLive().then(catchUp);
    setInterval(() => {
      if (!document.hidden) refreshLive();
    }, 90 * 1000);
  }
  // Statuses change at midnight even when nothing is fetched.
  setInterval(() => {
    refreshMarkers();
    if (!state.selected) renderList();
    if (!document.hidden) for (const tour of activeTours()) refreshWiki(tour);
  }, 10 * 60 * 1000);

  // Hooks for the native shell's self-test and for debugging.
  window.atpMap = { state, store, select, enterContinent, enterWorld, map, setTours, setCircuit, setWeeks, weeksOf, weekSpanOf, openPlace, seasonList, refreshWiki, config: CONFIG };
}

boot();
