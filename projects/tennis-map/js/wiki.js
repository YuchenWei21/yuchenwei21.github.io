// Tournament data read from Wikipedia's season pages.
//
// The official ATP, WTA and ITF sites do not offer an open feed, so calendars,
// results and draws come from Wikipedia's wikitext: always for the women's
// tours and the men's Challenger and ITF tours, and for the ATP Tour too when
// the build is set to use it (the website is; see config.js). Pure functions with no DOM access: the same
// module runs in the app (to refresh at runtime) and in the Node build script
// (tools/build-wiki.mjs).

export const WIKI_API = 'https://en.wikipedia.org/w/api.php';
export const WIKI_PAGE = 'https://en.wikipedia.org/wiki/';

const QUARTERS = ['January–March', 'April–June', 'July–September', 'October–December'];
export const CALENDAR_PAGES = {
  atp: (year) => [`${year} ATP Tour`],
  ch: (year) => [`${year} ATP Challenger Tour`],
  itf: (year) => QUARTERS.map((q) => `${year} ITF Men's World Tennis Tour (${q})`),
  wta: (year) => [`${year} WTA Tour`],
  w125: (year) => [`${year} WTA 125 tournaments`],
  witf: (year) => QUARTERS.map((q) => `${year} ITF Women's World Tennis Tour (${q})`),
};
// The two ITF tours: a page per quarter, no tournament names, no draws on Wikipedia.
export const isItf = (tour) => tour === 'itf' || tour === 'witf';
// The tours that give each tournament's category a line of its own.
const hasCategoryLine = (tour) => tour === 'atp' || tour === 'wta';
export const isWomens = (tour) => tour === 'wta' || tour === 'w125' || tour === 'witf';
// The quarterly ITF page that covers a given month (0-11).
export const itfPageFor = (year, month, tour = 'itf') => CALENDAR_PAGES[tour](year)[Math.floor(month / 3)];

export function pagesUrl(titles) {
  const q = new URLSearchParams({
    action: 'query',
    prop: 'revisions',
    rvprop: 'content',
    rvslots: 'main',
    redirects: '1',
    format: 'json',
    formatversion: '2',
    origin: '*',
    titles: titles.join('|'),
  });
  return `${WIKI_API}?${q}`;
}

export function coordsUrl(titles) {
  const q = new URLSearchParams({
    action: 'query',
    prop: 'coordinates',
    colimit: 'max',
    redirects: '1',
    format: 'json',
    formatversion: '2',
    origin: '*',
    titles: titles.join('|'),
  });
  return `${WIKI_API}?${q}`;
}

// { title: wikitext } from a pagesUrl() response, keyed by the title that was asked for.
export function readPages(json) {
  const back = new Map();
  const q = (json && json.query) || {};
  for (const step of [...(q.normalized || []), ...(q.redirects || [])]) back.set(step.to, back.get(step.from) || step.from);
  const out = {};
  for (const p of q.pages || []) {
    if (p.missing || !p.revisions || !p.revisions.length) continue;
    const rev = p.revisions[0];
    const text = rev.slots && rev.slots.main ? rev.slots.main.content : rev.content;
    if (typeof text === 'string') out[back.get(p.title) || p.title] = text;
  }
  return out;
}

// { title: [lat, lng] } from a coordsUrl() response.
export function readCoords(json) {
  const back = new Map();
  const q = (json && json.query) || {};
  for (const step of [...(q.normalized || []), ...(q.redirects || [])]) back.set(step.to, back.get(step.from) || step.from);
  const out = {};
  for (const p of q.pages || []) {
    const c = p.coordinates && p.coordinates[0];
    if (c) out[back.get(p.title) || p.title] = [c.lat, c.lon];
  }
  return out;
}

/* ------------------------------------------------------------------ countries */

// Country as written in the calendars → [ISO code, continent].
const NA = 'North America';
const SA = 'South America';
const EU = 'Europe';
const AF = 'Africa';
const AS = 'Asia';
const OC = 'Oceania';
export const COUNTRIES = {
  Albania: ['AL', EU], Algeria: ['DZ', AF], Angola: ['AO', AF], Argentina: ['AR', SA], Armenia: ['AM', AS],
  Aruba: ['AW', NA], Australia: ['AU', OC], Austria: ['AT', EU], Azerbaijan: ['AZ', AS], Bahamas: ['BS', NA],
  Bahrain: ['BH', AS], Bangladesh: ['BD', AS], Barbados: ['BB', NA], Belarus: ['BY', EU], Belgium: ['BE', EU], Bermuda: ['BM', NA],
  Benin: ['BJ', AF], Bolivia: ['BO', SA], 'Bosnia and Herzegovina': ['BA', EU], Botswana: ['BW', AF], Brazil: ['BR', SA],
  Bulgaria: ['BG', EU], Burundi: ['BI', AF], Cambodia: ['KH', AS], Cameroon: ['CM', AF], Canada: ['CA', NA],
  Chile: ['CL', SA], China: ['CN', AS], 'Chinese Taipei': ['TW', AS], Taiwan: ['TW', AS], Colombia: ['CO', SA],
  'Costa Rica': ['CR', NA], Croatia: ['HR', EU], Cuba: ['CU', NA], Cyprus: ['CY', EU], 'Czech Republic': ['CZ', EU],
  Czechia: ['CZ', EU], Denmark: ['DK', EU], 'Dominican Republic': ['DO', NA], Ecuador: ['EC', SA], Egypt: ['EG', AF],
  'El Salvador': ['SV', NA], Estonia: ['EE', EU], Finland: ['FI', EU], France: ['FR', EU], Georgia: ['GE', AS],
  Germany: ['DE', EU], Ghana: ['GH', AF], 'Great Britain': ['GB', EU], 'United Kingdom': ['GB', EU], Greece: ['GR', EU],
  Guadeloupe: ['GP', NA], 'French Guiana': ['GF', SA], Martinique: ['MQ', NA], UAE: ['AE', AS], Guam: ['GU', OC], Guatemala: ['GT', NA], Honduras: ['HN', NA], 'Hong Kong': ['HK', AS], Hungary: ['HU', EU],
  Iceland: ['IS', EU], India: ['IN', AS], Indonesia: ['ID', AS], Iran: ['IR', AS], Iraq: ['IQ', AS],
  Ireland: ['IE', EU], Israel: ['IL', AS], Italy: ['IT', EU], 'Ivory Coast': ['CI', AF], "Côte d'Ivoire": ['CI', AF],
  Jamaica: ['JM', NA], Japan: ['JP', AS], Jordan: ['JO', AS], Kazakhstan: ['KZ', AS], Kenya: ['KE', AF],
  Kosovo: ['XK', EU], Kuwait: ['KW', AS], Kyrgyzstan: ['KG', AS], Latvia: ['LV', EU], Lebanon: ['LB', AS],
  Lithuania: ['LT', EU], Luxembourg: ['LU', EU], Malaysia: ['MY', AS], Malta: ['MT', EU], Mauritius: ['MU', AF],
  Mexico: ['MX', NA], Moldova: ['MD', EU], Monaco: ['MC', EU], Montenegro: ['ME', EU], Morocco: ['MA', AF],
  Mozambique: ['MZ', AF], Namibia: ['NA', AF], Nepal: ['NP', AS], Netherlands: ['NL', EU], 'New Caledonia': ['NC', OC],
  'New Zealand': ['NZ', OC], Nicaragua: ['NI', NA], Nigeria: ['NG', AF], 'North Macedonia': ['MK', EU], Norway: ['NO', EU],
  Oman: ['OM', AS], Pakistan: ['PK', AS], Panama: ['PA', NA], Paraguay: ['PY', SA], Peru: ['PE', SA],
  Philippines: ['PH', AS], Poland: ['PL', EU], Portugal: ['PT', EU], 'Puerto Rico': ['PR', NA], Qatar: ['QA', AS],
  'Republic of the Congo': ['CG', AF], Congo: ['CG', AF], 'DR Congo': ['CD', AF], 'Democratic Republic of the Congo': ['CD', AF],
  Romania: ['RO', EU], Russia: ['RU', EU], Rwanda: ['RW', AF], 'San Marino': ['SM', EU], 'Saudi Arabia': ['SA', AS],
  Senegal: ['SN', AF], Serbia: ['RS', EU], Singapore: ['SG', AS], Slovakia: ['SK', EU], Slovenia: ['SI', EU],
  'South Africa': ['ZA', AF], 'South Korea': ['KR', AS], Korea: ['KR', AS], Spain: ['ES', EU], 'Sri Lanka': ['LK', AS],
  Sweden: ['SE', EU], Switzerland: ['CH', EU], Syria: ['SY', AS], Tajikistan: ['TJ', AS], Tanzania: ['TZ', AF],
  Thailand: ['TH', AS], Togo: ['TG', AF], 'Trinidad and Tobago': ['TT', NA], Tunisia: ['TN', AF], Turkey: ['TR', AS],
  Turkiye: ['TR', AS], Türkiye: ['TR', AS], Uganda: ['UG', AF], Ukraine: ['UA', EU], 'United Arab Emirates': ['AE', AS],
  'United States': ['US', NA], USA: ['US', NA], Uruguay: ['UY', SA], Uzbekistan: ['UZ', AS], Venezuela: ['VE', SA],
  Vietnam: ['VN', AS], Zambia: ['ZM', AF], Zimbabwe: ['ZW', AF],
};
// Spellings to show in the app when Wikipedia's differ.
const COUNTRY_LABEL = { Turkiye: 'Türkiye', Turkey: 'Türkiye', Czechia: 'Czech Republic', USA: 'United States', Korea: 'South Korea', UAE: 'United Arab Emirates', UK: 'United Kingdom' };

/* ------------------------------------------------------------ wikitext basics */

export function slug(text) {
  return String(text)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[łŁ]/g, 'l')
    .replace(/[øØ]/g, 'o')
    .replace(/ß/g, 'ss')
    .replace(/[æÆ]/g, 'ae')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const stripNoise = (text) =>
  text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');

// Splits on a separator, but only where it is not inside {{…}}, [[…]] or […].
function splitTop(text, sep) {
  const out = [];
  let depthT = 0;
  let depthL = 0;
  let depthX = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const two = text.substr(i, 2);
    if (two === '{{') { depthT++; i++; continue; }
    if (two === '}}') { depthT = Math.max(0, depthT - 1); i++; continue; }
    if (two === '[[') { depthL++; i++; continue; }
    if (two === ']]') { depthL = Math.max(0, depthL - 1); i++; continue; }
    const ch = text[i];
    if (ch === '[' && /^\[(https?:)?\/\//.test(text.substr(i, 9))) depthX++;
    else if (ch === ']' && depthX) depthX--;
    if (!depthT && !depthL && !depthX && text.startsWith(sep, i)) {
      out.push(text.slice(from, i));
      from = i + sep.length;
      i += sep.length - 1;
    }
  }
  out.push(text.slice(from));
  return out;
}

// Lines of a table cell: editors use <br> on some pages and plain newlines on others.
// Lines of a cell. A break inside a link's label ("[[Page|Long <br> name]]") is not one.
const splitBreaks = (text) => text.replace(/\[\[[^\[\]]*\]\]/g, (link) => link.replace(/<br\s*\/?\s*>|\n/gi, ' ')).split(/<br\s*\/?\s*>|\n/i);

// Wikitext → readable text: links become their labels, templates and tags go.
export function plain(text) {
  let s = String(text || '');
  // Wrappers such as {{nowrap|…}} keep their content, other templates go.
  // Innermost first, so that {{nowrap|{{flagicon|ARG}} [[Name]]}} keeps the name.
  for (let i = 0; i < 6 && s.includes('{{'); i++) {
    s = s.replace(/\{\{\s*(?:nowrap|nobr|small|nobold|noitalic|sort\s*\|[^|{}]*)\s*\|([^{}]*)\}\}/gi, '$1');
    s = s.replace(/\{\{[^{}]*\}\}/g, '');
  }
  return s
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[(?:https?:)?\/\/\S+\s*([^\]]*)\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&ndash;/g, '–')
    .replace(/\s+/g, ' ')
    .trim();
}

const firstLink = (text) => {
  const m = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/.exec(text);
  return m ? { target: m[1].trim(), label: (m[2] != null ? m[2] : m[1]).trim() } : null;
};

// The three-letter code inside a flag template, e.g. {{flagicon|ESP}} → "ESP".
function flagCode(text) {
  const m =
    /\{\{\s*(?:#invoke:flag\s*\|\s*(?:icon|athlete|deco)|flag\s?icon|flagdeco|flagu|flag)\s*\|\s*([^|{}]*?)\s*(?:\||\}\})/i.exec(text) ||
    /\{\{\s*(?:flagathlete|flagteam)\s*\|[^{}]*?\|\s*([A-Za-z]{2,3})\s*(?:\||\}\})/i.exec(text) ||
    /\{\{\s*#invoke:flag\s*\|\s*athlete\s*\|[^{}]*?\|\s*([A-Za-z]{2,3})\s*(?:\||\}\})/i.exec(text);
  const code = m ? m[1].trim().toUpperCase() : '';
  return /^[A-Z]{2,3}$/.test(code) ? code : null;
}

const dropParens = (title) => title.replace(/\s*\([^)]*\)\s*$/, '').trim();

// One player from a snippet such as "{{flagicon|ESP}} [[Pedro Martínez (tennis)|P Martínez]]".
function readPlayer(text) {
  const link = firstLink(text);
  let label = plain(text.replace(/\{\{\s*(?:flagathlete|flagteam)\s*\|\s*([^|{}]*(?:\[\[[^\]]*\]\])?[^|{}]*)\|[^{}]*\}\}/gi, '$1'));
  label = label.replace(/\s*\((?:champions?|final|semifinals?|quarterfinals?|[a-z ]*round[a-z ]*|withdrew|qualif[a-z ]*)\)\s*$/i, '').trim();
  if (!label || /^(bye|tba|tbd|vs\.?|qualifier|lucky loser|alternates?|round robin|group stage)$/i.test(label)) return null;
  const full = link && !/^\d{4} /.test(link.target) ? dropParens(link.target) : label;
  return { name: full, short: abbreviate(label !== full ? label : full), cc: flagCode(text) };
}

// "Pedro Martínez" → "P. Martínez"; labels Wikipedia already shortened get their dots.
function abbreviate(name) {
  const parts = name.split(' ').filter(Boolean);
  if (parts.length < 2) return name;
  if (/^[\p{Lu}][\p{Lu}-]{0,3}$/u.test(parts[0])) return `${parts[0].split('').filter((c) => c !== '-').join('.')}. ${parts.slice(1).join(' ')}`;
  return `${parts[0][0]}. ${parts.slice(1).join(' ')}`;
}

// Players listed in a table cell, one per line.
function readPlayers(cell) {
  const out = [];
  for (const line of splitBreaks(cell)) {
    if (isScoreLine(line)) continue;
    // A "A vs B" line is a match still to be played, not a result.
    for (const piece of line.split(/\s+vs\.?\s+|\s+\/\s+/)) {
      const p = readPlayer(piece);
      if (p) out.push(p);
    }
  }
  return out;
}

const isScoreLine = (line) => /^\s*(?:\d+[–-]\d+|\[\d+[–-]\d+\]|w\/o|walkover)/i.test(plain(line));
const isPending = (cell) => /\bvs\.?\b/.test(plain(cell)) || !plain(cell);

// "7–6<sup>(7–5)</sup>, 6–3" → "7-6(5) 6-3", matching how the app prints feed scores.
export function readScore(cell) {
  const line = splitBreaks(cell).find(isScoreLine);
  if (!line) return '';
  return line
    .replace(/'{2,}/g, '')
    .replace(/<sup>\s*\(?\s*(\d+)\s*[–-]\s*(\d+)\s*\)?\s*<\/sup>/gi, (_, a, b) => `(${Math.min(Number(a), Number(b))})`)
    .replace(/<sup>\s*\(?\s*(\d+)\s*\)?\s*<\/sup>/gi, '($1)')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/[–−]/g, '-')
    .replace(/,/g, ' ')
    .replace(/\bret(?:ired|\.)?/i, 'Ret.')
    .replace(/\bw\/o\b|\bwalkover\b/i, 'W/O')
    .replace(/\s+/g, ' ')
    .trim();
}

/* -------------------------------------------------------------------- tables */

// Every wikitable in the text, as a grid with row and column spans filled in.
// Cells are { text, head } objects; a spanning cell is the same object in each
// slot it covers.
export function readTables(wikitext) {
  const tables = [];
  const lines = stripNoise(wikitext).split('\n');
  let heading = '';
  let current = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    const hm = /^(={2,6})\s*(.*?)\s*\1\s*$/.exec(line);
    if (hm && !current) {
      heading = plain(hm[2]);
      continue;
    }
    if (/^\s*\{\|/.test(line) && !current) {
      current = { heading, rows: [[]] };
      continue;
    }
    if (!current) continue;
    if (/^\s*\|\}/.test(line)) {
      tables.push(current);
      current = null;
      continue;
    }
    if (/^\s*\|-/.test(line)) {
      current.rows.push([]);
      continue;
    }
    if (/^\s*\|\+/.test(line)) continue;
    const row = current.rows[current.rows.length - 1];
    const lead = /^\s*([|!])/.exec(line);
    if (!lead) {
      if (row.length) row[row.length - 1].raw += `\n${line}`;
      continue;
    }
    const head = lead[1] === '!';
    const body = line.replace(/^\s*[|!]/, '');
    const pieces = head ? splitTop(body, '!!').flatMap((p) => splitTop(p, '||')) : splitTop(body, '||');
    for (const piece of pieces) row.push({ raw: piece, head });
  }
  return tables.map((t) => ({ heading: t.heading, rows: layoutRows(t.rows.filter((r) => r.length)) }));
}

function layoutRows(rows) {
  const carry = [];
  const out = [];
  for (const cells of rows) {
    const line = [];
    let col = 0;
    const takeCarried = () => {
      while (carry[col] && carry[col].left > 0) {
        line[col] = carry[col].cell;
        carry[col].left--;
        col++;
      }
    };
    for (const c of cells) {
      takeCarried();
      const parts = splitTop(c.raw, '|');
      const attrs = parts.length > 1 ? parts[0] : '';
      const text = (parts.length > 1 ? parts.slice(1).join('|') : parts[0]).trim();
      const rowspan = Number((/rowspan\s*=\s*"?(\d+)/i.exec(attrs) || [])[1] || 1);
      const colspan = Number((/colspan\s*=\s*"?(\d+)/i.exec(attrs) || [])[1] || 1);
      const cell = { text, head: c.head, span: colspan };
      for (let k = 0; k < colspan; k++) {
        line[col] = cell;
        carry[col] = { cell, left: rowspan - 1 };
        col++;
      }
    }
    takeCarried();
    out.push(line);
  }
  return out;
}

/* ------------------------------------------------------------------ calendar */

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const pad = (n) => String(n).padStart(2, '0');
const addDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};

function weekStart(cellText, season, sectionMonth) {
  const text = plain(cellText);
  // "4–9 January": a column of dates rather than of weeks starts with the first day.
  const range = /^\s*(\d{1,2})\s*[–-]\s*\d{1,2}\s+([A-Za-z]+)/.exec(text);
  const m = range ? [null, null, null, range[1], range[2]] : /([A-Za-z]+)\s+(\d{1,2})|(\d{1,2})\s+([A-Za-z]+)/.exec(text);
  if (!m) return null;
  // Full names on the Challenger and ITF pages, "5 Jan" on the ATP Tour page.
  const word = (m[1] || m[4]).toLowerCase();
  const month = MONTHS.findIndex((name) => name === word || (word.length >= 3 && name.startsWith(word)));
  const day = Number(m[2] || m[3]);
  if (month < 0 || !day) return null;
  let year = season;
  if (month === 11 && sectionMonth === 0) year = season - 1;
  if (month === 0 && sectionMonth === 11) year = season + 1;
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

// First and last "week of" in a cell; a Grand Slam or a two-week Masters lists two.
function weekSpan(cellText, season, sectionMonth) {
  const days = splitBreaks(cellText).map((piece) => weekStart(piece, season, sectionMonth)).filter(Boolean);
  return days.length ? [days[0], days[days.length - 1]] : null;
}

function readSurface(text) {
  const m = /\b(hard|clay|grass|carpet)\b\s*(\(\s*i\s*\))?/i.exec(text);
  if (!m) return null;
  return { surface: m[1].toLowerCase(), indoor: Boolean(m[2]) || /indoor/i.test(text) };
}

function readTier(text, tour) {
  if (tour === 'atp') {
    if (/next\s*gen/i.test(text)) return 'nextgen';
    if (/grand\s*slam/i.test(text)) return 'gs';
    if (/atp\s*(?:tour\s*)?finals/i.test(text)) return 'finals';
    const m = /\bATP\s*(?:Tour\s*)?(?:Masters\s*)?(1000|500|250)\b/i.exec(text);
    return m ? m[1] : null;
  }
  if (tour === 'ch') {
    const m = /challenger\s*(\d{2,3})/i.exec(text);
    return m ? `ch${m[1]}` : null;
  }
  if (tour === 'wta') {
    if (/grand\s*slam/i.test(text)) return 'gs';
    if (/wta\s*finals|year-end\s*championships?/i.test(text)) return 'finals';
    const m = /\bWTA\s*(1000|500|250)\b/i.exec(text);
    return m ? m[1] : null;
  }
  // Every tournament on the WTA 125 page is a WTA 125.
  if (tour === 'w125') return 'w125';
  if (tour === 'witf') {
    const m = /\bW\s?(\d{2,3})\b/.exec(text);
    return m ? `w${m[1]}` : null;
  }
  const m = /\bM\s?(\d{2,3})\b/.exec(text);
  return m ? `m${m[1]}` : null;
}

function readTournamentCell(cell, tour) {
  const parts = splitBreaks(cell.text).map((p) => p.trim()).filter(Boolean);
  const at = parts.findIndex((p) => readSurface(plain(p)) && !/\[\[\d{4} /.test(p));
  if (at < 1) return null;
  const surface = readSurface(plain(parts[at]));
  let facts = parts.slice(at).map(plain).join(' – ');
  let placeAt = at - 1;
  // The ATP and WTA Tour pages give the category a line of its own, between the place and the surface.
  const above = plain(parts[at - 1]);
  if (hasCategoryLine(tour) && at >= 2 && !above.includes(',') && readTier(above, tour)) {
    facts = `${above} – ${facts}`;
    placeAt = at - 2;
  }
  // Without that line the row is a team event (United Cup, Billie Jean King Cup).
  if (hasCategoryLine(tour) && placeAt === at - 1 && tour === 'wta') return null;
  const tier = readTier(facts, tour);
  if (!tier) return null;

  const place = parts[placeAt];
  const placeText = plain(place).replace(/\s+SAR$/, '');
  const cut = placeText.lastIndexOf(',');
  // A city-state is written without a country: "Hong Kong".
  if (cut < 0 && !COUNTRIES[placeText]) return null;
  let city = cut < 0 ? placeText : placeText.slice(0, cut).trim();
  // "Hong Kong, China" and "Hong Kong SAR" are the same place on the map.
  const ownFlag = cut >= 0 && COUNTRIES[city] && /^(Hong Kong|Macau)$/.test(city);
  let countryRaw = cut < 0 || ownFlag ? city : placeText.slice(cut + 1).trim();
  // "Cayenne (French Guiana), France": the territory is where the pin goes.
  const territory = /^(.+?)\s*\(([^)]+)\)$/.exec(city);
  if (territory && COUNTRIES[territory[2]]) [, city, countryRaw] = territory;
  const link = firstLink(place);
  const field = /(\d+)\s*S\b/.exec(facts);

  const out = {
    city,
    country: COUNTRY_LABEL[countryRaw] || countryRaw,
    countryRaw,
    cityPage: link ? link.target : null,
    surface: surface.surface,
    indoor: surface.indoor,
    tier,
    drawSize: field ? Number(field[1]) : null,
  };
  if (placeAt >= 1) {
    const head = firstLink(parts[placeAt - 1]);
    out.name = plain(parts[placeAt - 1]);
    if (head) out.page = head.target;
  }
  // Draw pages: {{dl2|2026 Brisbane International|MS=1|MD=1}} or plain links.
  const dl = /\{\{\s*(?:dl2|draw links)\s*\|([^{}]*)\}\}/i.exec(cell.text);
  if (dl) {
    const bits = dl[1].split('|').map((b) => b.trim());
    const on = (k) => bits.some((b) => new RegExp(`^${k}\\s*=\\s*\\S`).test(b));
    const women = isWomens(tour);
    if (on(women ? 'WS' : 'MS')) out.singlesPage = `${bits[0]} – ${women ? 'Women' : 'Men'}'s singles`;
    else if (on('S')) out.singlesPage = `${bits[0]} – Singles`;
    if (on(women ? 'WD' : 'MD')) out.doublesPage = `${bits[0]} – ${women ? 'Women' : 'Men'}'s doubles`;
    else if (on('D')) out.doublesPage = `${bits[0]} – Doubles`;
  }
  for (const m of cell.text.matchAll(/\[\[([^\]|]+)\|\s*(Singles|Doubles)\s*\]\]/gi)) {
    const target = m[1].split('#')[0].trim();
    if (target) out[`${m[2].toLowerCase()}Page`] = target;
  }
  // The Next Gen finals keep their draw on the tournament's own page.
  if (!out.singlesPage && tier === 'nextgen' && out.page) out.singlesPage = out.page;
  const ext = /\[(https?:\/\/[^\s\]]+)/.exec(cell.text);
  if (ext) out.link = ext[1];
  return out;
}

function readFinal(winCell, loseCell) {
  if (!winCell || !loseCell || winCell === loseCell || winCell.span > 1) return null;
  if (isPending(winCell.text) || isPending(loseCell.text)) return null;
  const winners = readPlayers(winCell.text);
  const losers = readPlayers(loseCell.text);
  if (!winners.length || !losers.length) return null;
  return {
    winner: winners.map((p) => p.name).join(' / '),
    winnerCc: winners.map((p) => p.cc).filter(Boolean),
    runnerUp: losers.map((p) => p.name).join(' / '),
    runnerUpCc: losers.map((p) => p.cc).filter(Boolean),
    score: readScore(winCell.text),
  };
}

function readLosers(cell, expected) {
  if (!cell || isPending(cell.text)) return null;
  const list = readPlayers(cell.text).map((p) => ({ name: p.name, cc: p.cc }));
  return list.length && list.length <= expected ? list : null;
}

// Categories played over two weeks: the majors and the big 1000s.
const LONG_TIERS = new Set(['gs', '1000']);

// A season page (or one quarter of it) → tournaments in calendar order.
export function parseCalendar(wikitext, { tour, season }) {
  const events = [];
  const used = new Set();
  for (const table of readTables(wikitext)) {
    const header = table.rows.find((r) => r[0] && r[0].head);
    if (!header || header.length < 6) continue;
    const titles = header.map((c) => plain(c.text).toLowerCase());
    if (!/week|dates?/.test(titles[0]) || !/tournament/.test(titles[1]) || !/champion|winner/.test(titles[2])) continue;
    const sectionMonth = MONTHS.indexOf(table.heading.toLowerCase());

    let last = null;
    for (const row of table.rows) {
      if (!row[1] || row[0].head || row[1] === last) continue;
      last = row[1];
      const info = readTournamentCell(row[1], tour);
      const span = weekSpan(row[0].text, season, sectionMonth);
      if (!info || !span) continue;
      // A week cell shared with a two-week event lists both weeks; a one-week
      // tournament in it is played in the last of them.
      if (hasCategoryLine(tour) && span[0] !== span[1] && !LONG_TIERS.has(info.tier)) span[0] = span[1];
      const start = span[0];
      const doublesRow = table.rows[table.rows.indexOf(row) + 1];
      const hasDoubles = doublesRow && doublesRow[1] === row[1];

      const name = info.name || `${info.tier.toUpperCase()} ${info.city}`;
      const ev = {
        tour,
        season,
        name,
        key: isItf(tour) ? null : slug(name),
        start,
        end: addDays(span[1], 6),
        city: info.city,
        country: info.country,
        countryRaw: info.countryRaw,
        cityPage: info.cityPage,
        surface: info.surface,
        indoor: info.indoor,
        tier: info.tier,
        drawSize: info.drawSize,
        champion: readFinal(row[2], row[3]),
        doublesChampion: hasDoubles ? readFinal(doublesRow[2], doublesRow[3]) : null,
        semifinalists: readLosers(row[4], 2),
        quarterfinalists: readLosers(row[5], 4),
      };
      if (info.page) ev.page = info.page;
      if (info.singlesPage) ev.singlesPage = info.singlesPage;
      if (info.doublesPage) ev.doublesPage = info.doublesPage;
      if (info.link) ev.link = info.link;

      const mmdd = start.slice(5).replace('-', '');
      let id = isItf(tour) ? `${tour}-${season}-${slug(info.city)}-${mmdd}-${info.tier}` : `${tour}-${season}-${slug(name)}`;
      for (let n = 2; used.has(id); n++) id = `${id.replace(/-x\d+$/, '')}-x${n}`;
      used.add(id);
      ev.id = id;
      events.push(ev);
    }
  }
  return events;
}

/* --------------------------------------------------------------------- draws */

const ROUND_RK = [
  [/qualif/i, -1],
  [/final\s*$/i, 7],
  [/^finals?$/i, 7],
  [/semi/i, 6],
  [/quarter/i, 5],
  [/fourth|4th|round of 16/i, 4],
  [/third|3rd|round of 32/i, 3],
  [/second|2nd|round of 64/i, 2],
  [/first|1st|round of 128/i, 1],
];
const ROUND_NAME = { 1: 'Round 1', 2: 'Round 2', 3: 'Round 3', 4: 'Round 4', 5: 'Quarterfinal', 6: 'Semifinal', 7: 'Final' };

function roundRk(name) {
  const text = plain(name);
  if (/^semi/i.test(text)) return 6;
  if (/^quarter/i.test(text)) return 5;
  if (/^finals?$/i.test(text)) return 7;
  for (const [re, rk] of ROUND_RK) if (re.test(text)) return rk;
  return null;
}

// Balanced {{…}} blocks whose name contains the given word ("Bracket", "TeamRR"),
// in page order, skipping anything filed under a qualifying heading.
function templateBlocks(wikitext, word) {
  const text = stripNoise(wikitext);
  const blocks = [];
  const heads = [];
  const headRe = /^(={2,6})\s*(.*?)\s*\1\s*$/gm;
  for (let m; (m = headRe.exec(text)); ) heads.push({ at: m.index, level: m[1].length, title: plain(m[2]) });
  const inQualifying = (pos) => {
    let level = 99;
    for (let i = heads.length - 1; i >= 0; i--) {
      const hd = heads[i];
      if (hd.at > pos || hd.level >= level) continue;
      if (/qualif/i.test(hd.title)) return true;
      level = hd.level;
    }
    return false;
  };
  const startRe = new RegExp(`\\{\\{\\s*(?:#invoke:\\s*)?([^|{}\\n]*${word}[^|{}\\n]*?)\\s*\\|`, 'gi');
  for (let m; (m = startRe.exec(text)); ) {
    let depth = 0;
    let end = -1;
    for (let i = m.index; i < text.length - 1; i++) {
      const two = text.substr(i, 2);
      if (two === '{{') { depth++; i++; } else if (two === '}}') { depth--; i++; if (!depth) { end = i + 1; break; } }
    }
    if (end < 0) break;
    if (!inQualifying(m.index)) blocks.push({ name: m[1].trim(), body: text.slice(m.index + 2, end - 2) });
    startRe.lastIndex = end;
  }
  return blocks;
}

function readParams(body) {
  const params = new Map();
  for (const piece of splitTop(body, '|').slice(1)) {
    const eq = piece.indexOf('=');
    if (eq < 0) continue;
    params.set(piece.slice(0, eq).trim(), piece.slice(eq + 1).trim());
  }
  return params;
}

// Bracket lines are numbered "RD1-team03", "RD1-team3" or, now and then,
// "RD1-team011"; they all mean a line number, so the zeros are dropped.
function bracketParams(body) {
  const out = new Map();
  for (const [key, value] of readParams(body)) {
    const m = /^RD(\d+)-(team|seed|score)(\d+)(-\d+)?$/i.exec(key);
    out.set(m ? `RD${Number(m[1])}-${m[2].toLowerCase()}${Number(m[3])}${m[4] || ''}` : key, value);
  }
  return out;
}

function readSide(team, seed) {
  const bold = /'''/.test(team);
  const players = [];
  for (const line of splitBreaks(team)) {
    for (const piece of line.split(/\s+\/\s+/)) {
      const p = readPlayer(piece);
      if (p) players.push(p);
    }
  }
  const side = { id: players.map((p) => slug(p.name)).join('+'), players, win: false, sets: [], tb: [], bold };
  // "1", "WC", or both at once ("1/WC"): the seeding is what the draw shows.
  const tag = plain(seed || '').replace(/[()]/g, '').trim();
  const num = /\d+/.exec(tag);
  if (num) side.seed = Number(num[0]);
  else if (tag) side.entry = tag.toUpperCase().slice(0, 3);
  if (!players.length) {
    side.tbd = true;
    side.bye = /\bbye\b/i.test(plain(team));
  }
  return side;
}

// One score cell → { games, tb, superTb, retired, walkover } or null when empty.
function readSet(cell) {
  const raw = String(cell || '').replace(/'{2,}/g, '').trim();
  if (!raw) return null;
  const text = plain(raw.replace(/<sup>[\s\S]*?<\/sup>/gi, ''));
  const sup = /<sup>\s*\(?\s*([0-9a-z/.]+)\s*\)?\s*<\/sup>/i.exec(raw);
  const out = { games: null, tb: null, superTb: false, retired: /r(et)?\.?$/i.test(text) || Boolean(sup && /^r/i.test(sup[1])), walkover: /w\/?o/i.test(text) };
  const boxed = /\[\s*(\d+)\s*\]/.exec(text);
  if (boxed) {
    out.superTb = true;
    out.tb = Number(boxed[1]);
    return out;
  }
  const num = /(\d+)/.exec(text);
  if (num) out.games = Number(num[1]);
  if (sup && /^\d+$/.test(sup[1])) out.tb = Number(sup[1]);
  return num || out.retired || out.walkover ? out : null;
}

function readMatch(params, round, a, b) {
  const get = (key) => params.get(key) || '';
  const sides = [a, b].map((n) => readSide(get(`RD${round}-team${n}`), get(`RD${round}-seed${n}`)));
  const cells = [a, b].map((n) => [1, 2, 3, 4, 5].map((k) => readSet(get(`RD${round}-score${n}-${k}`))));
  let outcome = null;
  const won = [0, 0];
  for (let k = 0; k < 5; k++) {
    const x = cells[0][k];
    const y = cells[1][k];
    if (!x && !y) continue;
    if ((x && x.walkover) || (y && y.walkover)) { outcome = 'W/O'; continue; }
    if ((x && x.retired) || (y && y.retired)) outcome = 'Ret.';
    if ((x && x.superTb) || (y && y.superTb)) {
      const tx = x && x.tb != null ? x.tb : 0;
      const ty = y && y.tb != null ? y.tb : 0;
      sides[0].sets.push(tx > ty ? 1 : 0);
      sides[1].sets.push(ty > tx ? 1 : 0);
      sides[0].tb.push(tx);
      sides[1].tb.push(ty);
      won[tx > ty ? 0 : 1]++;
      continue;
    }
    const gx = x && x.games != null ? x.games : null;
    const gy = y && y.games != null ? y.games : null;
    if (gx == null && gy == null) continue;
    sides[0].sets.push(gx || 0);
    sides[1].sets.push(gy || 0);
    sides[0].tb.push(x ? x.tb : null);
    sides[1].tb.push(y ? y.tb : null);
    if ((gx || 0) !== (gy || 0)) won[(gx || 0) > (gy || 0) ? 0 : 1]++;
  }
  if (sides[0].bold !== sides[1].bold) sides[sides[0].bold ? 0 : 1].win = true;
  else if (won[0] !== won[1] && sides[0].sets.length >= 2 && !outcome) sides[won[0] > won[1] ? 0 : 1].win = true;
  for (const s of sides) delete s.bold;
  const m = { sides, state: sides[0].win || sides[1].win ? 'post' : 'pre' };
  if (outcome && m.state === 'post') m.outcome = outcome;
  return m;
}

// A draw page → matches in the same shape the scoreboard feed is normalised to
// (see feed.js), listed top of the draw first within each round.
export function parseDraw(wikitext, prefix = 'm') {
  const stages = [];
  for (const block of templateBlocks(wikitext, 'bracket')) {
    const params = bracketParams(block.body);
    const byRound = new Map();
    for (const key of params.keys()) {
      const m = /^RD(\d+)-team(\d+)$/.exec(key);
      if (!m) continue;
      const r = Number(m[1]);
      byRound.set(r, Math.max(byRound.get(r) || 0, Number(m[2])));
    }
    for (const key of params.keys()) {
      const m = /^RD(\d+)$/.exec(key);
      if (m && !byRound.has(Number(m[1]))) byRound.set(Number(m[1]), 0);
    }
    const rounds = [...byRound.keys()].sort((x, y) => x - y);
    if (!rounds.length) continue;
    const last = rounds[rounds.length - 1];
    // The bracket's size is in its name ("16TeamBracket…"); a page may leave
    // out empty lines at the bottom, so the highest line used is not reliable.
    const named = Number((/(\d+)\s*-?\s*team/i.exec(block.name) || [])[1]);
    const teams = named && Number.isInteger(Math.log2(named)) ? named : 2 ** last;
    const stage = { rounds: [] };
    for (const r of rounds) {
      let rk = params.has(`RD${r}`) ? roundRk(params.get(`RD${r}`)) : null;
      // Unnamed rounds: count back from this bracket's last round.
      if (rk == null) rk = { 0: 7, 1: 6, 2: 5 }[last - r] || Math.max(1, 4 - (last - r - 3));
      const lines = Math.max(teams / 2 ** (r - 1), byRound.get(r));
      const matches = [];
      for (let n = 1; n < lines + 1; n += 2) matches.push(readMatch(params, r, n, n + 1));
      if (matches.length) stage.rounds.push({ rk, matches });
    }
    stages.push(stage);
  }
  const groups = readRoundRobin(wikitext, prefix);
  if (!stages.length) return groups;

  // The bracket that holds the final repeats rounds the section brackets also
  // show (usually the semifinals); its copy carries full names, so it wins.
  const finals = stages.find((s) => s.rounds.some((r) => r.rk === 7));
  const owned = new Set(finals ? finals.rounds.map((r) => r.rk) : []);
  const byRk = new Map();
  for (const stage of stages) {
    for (const round of stage.rounds) {
      if (round.rk < 0 || (stage !== finals && owned.has(round.rk))) continue;
      if (!byRk.has(round.rk)) byRk.set(round.rk, []);
      byRk.get(round.rk).push(...round.matches);
    }
  }
  const out = [];
  for (const rk of [...byRk.keys()].sort((x, y) => x - y)) {
    const round = byRk.get(rk);
    round.forEach((m, i) => {
      const [a, b] = m.sides;
      // A bye or an empty line is a slot, not a match.
      if ((a.tbd && b.tbd) || a.bye || b.bye) return;
      for (const s of m.sides) {
        delete s.bye;
        if (s.tb.every((v) => v == null)) s.tb = [];
      }
      // slot / of: this match's line in its round, counted from the top of the draw.
      out.push({ id: `${prefix}${rk}-${i}`, round: ROUND_NAME[rk] || `Round ${rk}`, rk, slot: i, of: round.length, ...m });
    });
  }
  return [...groups, ...followWinners(out)];
}

// Group stages (the ATP Finals): {{4TeamRR-TennisWide|team-1=…|1v2=6–2, 7–6<sup>(7–4)</sup>|…}}.
// Each pair is listed once, scored from the first player's side.
function readRoundRobin(wikitext, prefix) {
  const out = [];
  templateBlocks(wikitext, 'TeamRR').forEach((block, g) => {
    const params = readParams(block.body);
    const size = Number((/(\d+)\s*Team/i.exec(block.name) || [])[1]) || 4;
    const seat = (n) => {
      const side = readSide(params.get(`team-${n}`) || '', params.get(`seed-${n}`));
      delete side.bold;
      delete side.bye;
      return side;
    };
    for (let i = 1; i <= size; i++) {
      for (let j = i + 1; j <= size; j++) {
        const sides = [seat(i), seat(j)];
        if (sides[0].tbd || sides[1].tbd) continue;
        const cell = params.get(`${i}v${j}`) || '';
        const mirror = params.get(`${j}v${i}`) || '';
        const won = [0, 0];
        let outcome = null;
        if (/w\/o|walkover/i.test(plain(cell))) outcome = 'W/O';
        else if (/\bret/i.test(plain(cell))) outcome = 'Ret.';
        for (const piece of cell.replace(/'{2,}/g, '').split(',')) {
          const boxed = /\[\s*(\d+)\s*[–-]\s*(\d+)\s*\]/.exec(piece);
          const games = /(\d+)\s*[–-]\s*(\d+)/.exec(piece.replace(/<sup>[\s\S]*?<\/sup>/gi, ''));
          const tb = /<sup>\s*\(?\s*(\d+)\s*[–-]\s*(\d+)\s*\)?\s*<\/sup>/i.exec(piece);
          if (boxed) {
            const [x, y] = [Number(boxed[1]), Number(boxed[2])];
            sides[0].sets.push(x > y ? 1 : 0);
            sides[1].sets.push(y > x ? 1 : 0);
            sides[0].tb.push(x);
            sides[1].tb.push(y);
            won[x > y ? 0 : 1]++;
          } else if (games) {
            const [x, y] = [Number(games[1]), Number(games[2])];
            sides[0].sets.push(x);
            sides[1].sets.push(y);
            sides[0].tb.push(tb ? Number(tb[1]) : null);
            sides[1].tb.push(tb ? Number(tb[2]) : null);
            if (x !== y) won[x > y ? 0 : 1]++;
          }
        }
        const bold = [/'''/.test(cell), /'''/.test(mirror)];
        if (bold[0] !== bold[1]) sides[bold[0] ? 0 : 1].win = true;
        else if (won[0] !== won[1] && sides[0].sets.length >= 2 && !outcome) sides[won[0] > won[1] ? 0 : 1].win = true;
        for (const s of sides) if (s.tb.every((v) => v == null)) s.tb = [];
        const m = { id: `${prefix}g${g + 1}-${i}${j}`, round: 'Round Robin', rk: 0, sides, state: sides[0].win || sides[1].win ? 'post' : 'pre' };
        if (outcome && m.state === 'post') m.outcome = outcome;
        out.push(m);
      }
    }
  });
  return out;
}

// A winner moves to a known line of the next round, so the same player can be
// recognised from one round to the next even where the page writes the name
// differently ("Pedro Martínez" in the final, "P Martínez" in round one).
function followWinners(matches) {
  const at = new Map(matches.map((m) => [`${m.of}:${m.slot}`, m]));
  const fuller = (x, y) => (y.players.map((p) => p.name).join('').length > x.players.map((p) => p.name).join('').length ? y : x);
  for (const m of matches.slice().sort((x, y) => y.of - x.of)) {
    const winner = m.sides.find((s) => s.win);
    const next = at.get(`${m.of / 2}:${Math.floor(m.slot / 2)}`);
    if (!winner || !next) continue;
    const seat = next.sides[m.slot % 2];
    if (seat.tbd || seat.players.length !== winner.players.length) continue;
    const best = fuller(winner, seat);
    for (const side of [winner, seat]) {
      side.players.forEach((p, i) => {
        p.name = best.players[i].name;
        p.cc = p.cc || best.players[i].cc;
      });
      if (winner.seed && !side.seed) side.seed = winner.seed;
    }
  }
  // Names only grow towards the final; a second pass takes them back down.
  for (const m of matches.slice().sort((x, y) => x.of - y.of)) {
    for (const [i, seat] of m.sides.entries()) {
      const feeder = at.get(`${m.of * 2}:${m.slot * 2 + i}`);
      const winner = feeder && feeder.sides.find((s) => s.win);
      if (!winner || seat.tbd || seat.players.length !== winner.players.length) continue;
      winner.players.forEach((p, k) => {
        p.name = seat.players[k].name;
      });
    }
  }
  // A line with no opponent and no score, whose entrant is in the next round:
  // the opponent withdrew, so the entrant went through without playing.
  const same = (x, y) => x.players.length > 0 && x.players.length === y.players.length && x.players.every((p, i) => slug(p.name) === slug(y.players[i].name));
  for (const m of matches) {
    if (m.state !== 'pre' || m.rk === 0) continue;
    const i = m.sides.findIndex((s) => !s.tbd && s.players.length);
    const other = m.sides[1 - i];
    const next = at.get(`${m.of / 2}:${Math.floor(m.slot / 2)}`);
    if (i < 0 || !other || !other.tbd || !next || !same(m.sides[i], next.sides[m.slot % 2])) continue;
    m.sides[i].win = true;
    m.state = 'post';
    m.outcome = 'W/O';
    for (const side of m.sides) { side.sets = []; side.tb = []; }
  }
  for (const m of matches) for (const s of m.sides) s.id = s.players.map((p) => slug(p.name)).join('+');
  return matches;
}

// Titles to ask for a tournament's draws: the pages its calendar row links to,
// or, before an editor has linked them, the two names such pages always take.
export function drawTitles(ev) {
  const whose = isWomens(ev.tour) ? "Women's" : "Men's";
  const guess = (kind) => (ev.page ? [`${ev.page} – ${kind[0].toUpperCase()}${kind.slice(1)}`, `${ev.page} – ${whose} ${kind}`] : []);
  return {
    singles: ev.singlesPage ? [ev.singlesPage] : guess('singles'),
    doubles: ev.doublesPage ? [ev.doublesPage] : ev.singlesPage ? [] : guess('doubles'),
  };
}

function finalOf(matches) {
  const final = matches.find((m) => m.rk === 7 && m.state === 'post');
  if (!final) return null;
  const w = final.sides.find((s) => s.win);
  const l = final.sides.find((s) => !s.win);
  return w && l ? { final, w, l } : null;
}

// Singles + doubles wikitext → the event shape the app stores (see feed.js).
export function buildWikiEvent(id, singlesText, doublesText) {
  const draws = {
    singles: singlesText ? parseDraw(singlesText, 's') : [],
    doubles: doublesText ? parseDraw(doublesText, 'd') : [],
  };
  const entrants = new Set();
  for (const m of draws.singles) for (const s of m.sides) if (s.id) entrants.add(s.id);
  // entrants and hasFinal are for the caller to check against the calendar; they are not stored.
  return { id, source: 'wikipedia', entrants: entrants.size, hasFinal: Boolean(finalOf(draws.singles)), draws };
}

/* -------------------------------------------------------------------- places */

// Rough bounds of each continent as the app frames it; used only to notice
// territories that sit on a different continent from their country.
const FRAMES = {
  [NA]: [-170, 5, -50, 75],
  [SA]: [-93, -57, -30, 14],
  [EU]: [-32, 27, 45, 72],
  [AF]: [-26, -37, 60, 38],
  [AS]: [25, -11, 150, 56],
  [OC]: [110, -50, 180, 0],
};
const within = (box, lat, lng, margin = 0) => lng >= box[0] - margin && lat >= box[1] - margin && lng <= box[2] + margin && lat <= box[3] + margin;

export const placeKey = (city, country) => `${city}|${country}`;

// (iso, lat, lng) → false when the point is nowhere near that country, true
// when it is, null when the outlines cannot tell (small countries are missing
// from them). Loose on purpose: it exists to catch same-named cities on the
// wrong continent, not to draw borders.
export function makeCountryCheck(geojson, margin = 9) {
  const boxes = new Map();
  const walk = (coords, box) => {
    if (typeof coords[0] === 'number') {
      box[0] = Math.min(box[0], coords[0]);
      box[1] = Math.min(box[1], coords[1]);
      box[2] = Math.max(box[2], coords[0]);
      box[3] = Math.max(box[3], coords[1]);
    } else for (const c of coords) walk(c, box);
  };
  for (const f of (geojson && geojson.features) || []) {
    const iso = f.properties.iso;
    if (!iso) continue;
    const box = boxes.get(iso) || [180, 90, -180, -90];
    walk(f.geometry.coordinates, box);
    boxes.set(iso, box);
  }
  return (iso, lat, lng) => (boxes.has(iso) ? within(boxes.get(iso), lat, lng, margin) : null);
}

// Looks up coordinates for every tournament city not in `known` (a Map of
// placeKey → [lat, lng]) using the coordinates Wikipedia stores for city
// articles. Returns the keys it could not place.
export async function resolvePlaces(events, known, getJson, check) {
  const wanted = new Map();
  for (const e of events) {
    const key = placeKey(e.city, e.country);
    if (known.has(key)) continue;
    if (!wanted.has(key)) wanted.set(key, { city: e.city, country: e.countryRaw || e.country, pages: new Set() });
    if (e.cityPage) wanted.get(key).pages.add(e.cityPage);
  }
  const iso = (w) => (COUNTRIES[w.country] || [])[0];
  const passes = [
    // A link an editor made is trusted; a guessed title has to land near the right country.
    { titles: (w) => [...w.pages], strict: false },
    { titles: (w) => [`${w.city}, ${w.country === 'Turkiye' || w.country === 'Türkiye' ? 'Turkey' : w.country}`], strict: true },
    { titles: (w) => [w.city], strict: true },
  ];
  for (const pass of passes) {
    const asks = new Map();
    for (const [key, w] of wanted) for (const title of pass.titles(w)) if (title) asks.set(title, [...(asks.get(title) || []), key]);
    const titles = [...asks.keys()];
    for (let i = 0; i < titles.length; i += 40) {
      let coords = {};
      try {
        coords = readCoords(await getJson(coordsUrl(titles.slice(i, i + 40))));
      } catch {
        continue;
      }
      for (const [title, [lat, lng]] of Object.entries(coords)) {
        for (const key of asks.get(title) || []) {
          const w = wanted.get(key);
          if (!w) continue;
          const ok = check ? check(iso(w), lat, lng) : null;
          if (ok === false || (pass.strict && ok == null && check)) continue;
          known.set(key, [Math.round(lat * 1e4) / 1e4, Math.round(lng * 1e4) / 1e4]);
          wanted.delete(key);
        }
      }
    }
  }
  return [...wanted.keys()];
}

// ATP Tour tournaments are pinned on their courts. `venues` is the content of
// data/venues.json: { venues: { "City|tier": {…} }, aliases: { "City|tier": "City|tier" } },
// keyed the way the calendar writes the city. Returns false when the venue is
// not in the table; the tournament is then pinned on its city like the others.
export function attachVenue(ev, venues, tour = ev.tour) {
  const table = (venues && venues.venues) || {};
  // WTA entries are keyed "wta:City|tier"; one played where the men play points at theirs.
  const asked = `${tour === 'wta' ? 'wta:' : ''}${ev.city}|${ev.tier}`;
  const key = (venues && venues.aliases && venues.aliases[asked]) || asked;
  let v = table[key];
  if (v && v.same) v = { ...table[v.same], ...v };
  const info = COUNTRIES[ev.countryRaw] || COUNTRIES[ev.country];
  if (!v || v.lat == null || !info) return false;
  ev.lat = v.lat;
  ev.lng = v.lng;
  ev.venue = v.venue;
  ev.short = v.short;
  if (v.approx) ev.approx = true;
  if (v.note) ev.note = v.note;
  // The same tournament from one season to the next, whatever it is called that year.
  ev.key = v.series || slug(key);
  ev.cc = info[0];
  ev.continent = info[1];
  delete ev.countryRaw;
  delete ev.cityPage;
  return true;
}

// Adds lat, lng, country code and continent to a parsed tournament. Returns
// false when the place is unknown, in which case it cannot go on the map.
export function attachPlace(ev, known) {
  const at = known.get(placeKey(ev.city, ev.country));
  const info = COUNTRIES[ev.countryRaw] || COUNTRIES[ev.country];
  if (!at || !info) return false;
  [ev.lat, ev.lng] = at;
  ev.cc = info[0];
  ev.continent = info[1];
  // Overseas territories listed under their mother country.
  if (!within(FRAMES[ev.continent], ev.lat, ev.lng, 4)) {
    const other = Object.keys(FRAMES).find((name) => within(FRAMES[name], ev.lat, ev.lng));
    if (other) ev.continent = other;
  }
  delete ev.countryRaw;
  delete ev.cityPage;
  return true;
}
