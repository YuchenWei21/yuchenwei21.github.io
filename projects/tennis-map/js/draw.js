// Draws: laying out a bracket, grouping a round robin, printing a score.
// Works on the match shape both data sources are normalised to (feed.js for
// the scoreboard feed, wiki.js for Wikipedia). Pure functions, no DOM access.

// Score as read from the winner's side: "6-4 2-6 7-6(5)".
export function scoreLine(match) {
  const [a, b] = match.sides;
  const w = a.win || !b.win ? a : b;
  const l = w === a ? b : a;
  const parts = w.sets.map((g, i) => {
    const og = l.sets[i];
    if (og == null) return String(g);
    if (g + og === 1 && w.tb[i] != null && l.tb[i] != null) return `[${w.tb[i]}-${l.tb[i]}]`;
    const loserTb = g > og ? l.tb[i] : w.tb[i];
    return `${g}-${og}${loserTb != null ? `(${loserTb})` : ''}`;
  });
  if (match.outcome) parts.push(match.outcome);
  return parts.join(' ');
}

// ---------------------------------------------------------------------------
// Draw reconstruction
//
// The feed lists matches without bracket positions (and now and then files a
// match under the wrong round), so the tree is rebuilt from results alone:
// each side of a match is fed by the last match that side won before it.
// A side with no earlier win had a bye.
// ---------------------------------------------------------------------------

export function splitDraw(matches) {
  return {
    qualifying: matches.filter((m) => m.rk < 0),
    roundRobin: matches.filter((m) => m.rk === 0),
    main: matches.filter((m) => m.rk > 0),
  };
}

const when = (m) => (m.date ? new Date(m.date).getTime() : 0);

function linkFeeders(matches) {
  const wins = new Map();
  for (const m of matches) {
    const w = m.sides.find((s) => s.win && s.id);
    if (!w) continue;
    if (!wins.has(w.id)) wins.set(w.id, []);
    wins.get(w.id).push(m);
  }
  const feeders = new Map();
  const fed = new Set();
  for (const m of matches) {
    const pair = m.sides.map((s) => {
      const earlier = (wins.get(s.id) || []).filter(
        (x) => x !== m && (when(x) < when(m) || (when(x) === when(m) && x.rk < m.rk)),
      );
      if (!earlier.length) return null;
      return earlier.reduce((best, x) => (when(x) > when(best) || (when(x) === when(best) && x.rk > best.rk) ? x : best));
    });
    // A match can only feed one later match.
    feeders.set(m, pair.map((f) => (f && !fed.has(f) ? (fed.add(f), f) : null)));
  }
  return { feeders, fed };
}

// Returns { rounds: [{ name, rk }], nodes: [{ col, row, match | bye | empty, sides }], rows }.
// `row` is a vertical position in first-round slots; parents sit midway
// between their two children.
export function buildBracket(mainMatches) {
  if (!mainMatches.length) return { rounds: [], nodes: [], rows: 0 };
  const placed = slotBracket(mainMatches);
  if (placed) return placed;
  const names = new Map();
  for (const m of mainMatches) if (!names.has(m.rk)) names.set(m.rk, m.round);
  const ranks = [...names.keys()].sort((a, b) => a - b);
  const rounds = ranks.map((rk) => ({ rk, name: names.get(rk) }));
  const colOf = (m) => ranks.indexOf(m.rk);

  const { feeders, fed } = linkFeeders(mainMatches);
  const roots = mainMatches
    .filter((m) => !fed.has(m))
    .sort((a, b) => colOf(b) - colOf(a) || when(a) - when(b) || Number(a.id) - Number(b.id));

  const layout = (reverse) => {
    const nodes = [];
    let leaf = 0;
    const place = (match, col) => {
      const sides = reverse ? match.sides.slice().reverse() : match.sides;
      const fs = feeders.get(match);
      const kids = sides.map((side) => {
        if (col === 0) return null;
        const f = fs[match.sides.indexOf(side)];
        return f ? place(f, col - 1) : placeBye(side, col - 1);
      });
      const node = { col, match, sides, kids: kids.filter(Boolean) };
      node.row = col === 0 ? leaf++ : (kids[0].row + kids[1].row) / 2;
      nodes.push(node);
      return node;
    };
    const placeBye = (side, col) => {
      const node = { col, bye: side };
      if (col === 0) node.row = leaf++;
      else {
        const a = placeEmpty(col - 1);
        const b = placeEmpty(col - 1);
        node.row = (a.row + b.row) / 2;
      }
      nodes.push(node);
      return node;
    };
    const placeEmpty = (col) => {
      const node = { col, empty: true };
      if (col === 0) node.row = leaf++;
      else {
        const a = placeEmpty(col - 1);
        const b = placeEmpty(col - 1);
        node.row = (a.row + b.row) / 2;
      }
      return node;
    };
    roots.forEach((root, i) => {
      const node = place(root, Math.max(0, colOf(root)));
      if (i > 0) node.detached = true;
    });
    return { nodes, rows: leaf };
  };

  let out = layout(false);
  // Convention: the top seed sits on the first line of the draw.
  if (roots.length === 1) {
    const top = out.nodes.find(
      (n) => (n.bye && n.bye.seed === 1) || (n.match && n.col === 0 && n.match.sides.some((s) => s.seed === 1)),
    );
    if (top && top.row >= out.rows / 2) out = layout(true);
  }
  return { rounds, nodes: out.nodes, rows: out.rows };
}

// Draws that come with their positions (see wiki.js) need no reconstruction:
// each match says which line of its round it is on (`slot` of `of`).
const LATE_ROUNDS = [
  { rk: 7, name: 'Final' },
  { rk: 6, name: 'Semifinal' },
  { rk: 5, name: 'Quarterfinal' },
];

function slotBracket(matches) {
  if (!matches.every((m) => Number.isInteger(m.slot) && m.of > 0 && m.slot < m.of)) return null;
  const first = Math.max(...matches.map((m) => m.of));
  const cols = Math.log2(first) + 1;
  const colOf = (m) => Math.log2(first / m.of);
  if (!Number.isInteger(cols) || !matches.every((m) => Number.isInteger(colOf(m)))) return null;
  const made = new Map();
  for (const m of matches) {
    const key = `${colOf(m)}:${m.slot}`;
    if (made.has(key)) return null;
    made.set(key, { col: colOf(m), match: m, sides: m.sides, kids: [] });
  }
  const rowOf = (col, slot) => slot * 2 ** col + (2 ** col - 1) / 2;
  const nodes = [];
  for (const node of [...made.values()].sort((a, b) => a.col - b.col || a.match.slot - b.match.slot)) {
    node.row = rowOf(node.col, node.match.slot);
    for (let i = 0; node.col > 0 && i < 2; i++) {
      const slot = node.match.slot * 2 + i;
      const kid = made.get(`${node.col - 1}:${slot}`);
      if (kid) node.kids.push(kid);
      else if (!node.sides[i].tbd) {
        // No earlier match on that line: the player had a bye.
        const bye = { col: node.col - 1, row: rowOf(node.col - 1, slot), bye: node.sides[i] };
        nodes.push(bye);
        node.kids.push(bye);
      }
    }
    nodes.push(node);
  }
  const rounds = Array.from({ length: cols }, (_, col) => {
    const m = matches.find((x) => colOf(x) === col);
    if (m) return { rk: m.rk, name: m.round };
    return LATE_ROUNDS[cols - 1 - col] || { rk: col + 1, name: `Round ${col + 1}` };
  });
  return { rounds, nodes, rows: first };
}

// When a finished draw resolves into a single tree, a match's depth in that
// tree is more trustworthy than the round it was filed under.
export function repairRounds(matches) {
  const main = matches.filter((m) => m.rk > 0);
  const { rounds, nodes } = buildBracket(main);
  const single = nodes.filter((n) => n.detached).length === 0;
  const hasFinal = main.some((m) => m.rk === 7 && m.state === 'post');
  if (!single || !hasFinal) return 0;
  let fixed = 0;
  for (const n of nodes) {
    if (!n.match) continue;
    const want = rounds[n.col];
    if (want && n.match.rk !== want.rk) {
      n.match.round = want.name;
      n.match.rk = want.rk;
      fixed++;
    }
  }
  return fixed;
}

// Round-robin events list group matches without naming the groups; players who
// meet each other form a group.
export function buildGroups(rrMatches) {
  const parent = new Map();
  const find = (x) => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  };
  const info = new Map();
  for (const m of rrMatches) {
    for (const s of m.sides) {
      if (!s.id) continue;
      if (!parent.has(s.id)) parent.set(s.id, s.id);
      if (!info.has(s.id)) info.set(s.id, { side: s, won: 0, lost: 0, setsWon: 0, setsLost: 0 });
    }
    const [a, b] = m.sides;
    if (a.id && b.id) parent.set(find(a.id), find(b.id));
  }
  for (const m of rrMatches) {
    if (m.state !== 'post') continue;
    const [a, b] = m.sides;
    for (const [me, other] of [[a, b], [b, a]]) {
      const row = info.get(me.id);
      if (!row) continue;
      if (me.win) row.won++;
      else if (other.win) row.lost++;
      me.sets.forEach((g, i) => {
        const og = other.sets[i];
        if (og == null) return;
        if (g > og) row.setsWon++;
        else if (og > g) row.setsLost++;
      });
    }
  }
  const groups = new Map();
  for (const id of info.keys()) {
    const root = find(id);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(info.get(id));
  }
  return [...groups.values()]
    .map((rows) =>
      rows.sort((x, y) => y.won - x.won || (y.setsWon - y.setsLost) - (x.setsWon - x.setsLost)),
    )
    .sort((g1, g2) => {
      const s1 = Math.min(...g1.map((r) => r.side.seed || 99));
      const s2 = Math.min(...g2.map((r) => r.side.seed || 99));
      return s1 - s2;
    })
    .map((rows, i) => ({
      name: `Group ${String.fromCharCode(65 + i)}`,
      rows,
      matches: rrMatches.filter((m) => rows.some((r) => m.sides.some((s) => s.id === r.side.id))),
    }));
}
