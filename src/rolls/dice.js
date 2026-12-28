/**
 * Exact dice odds. A distribution is { min, p }: p[i] is the chance of a total of min + i.
 * N5e adds and subtracts before it multiplies and divides, as module/dice/n5e-roll.mjs does.
 * Formulas are the ones the System uses: 4d6 + 4, 2d10r<=2, 1d8min8, (2d6 + 3) + (1d6), 6 * (1d6 + 2), floor(4d6 / 2).
 */
const flat = n => ({ min: n, p: [1] });

export function add(a, b) {
  const p = new Array(a.p.length + b.p.length - 1).fill(0);
  a.p.forEach((x, i) => { if ( x ) b.p.forEach((y, j) => { p[i + j] += x * y; }); });
  return { min: a.min + b.min, p };
}

/** The distribution of fn(total). */
export function map(d, fn) {
  const at = new Map();
  d.p.forEach((x, i) => { if ( x ) { const v = fn(d.min + i); at.set(v, (at.get(v) ?? 0) + x); } });
  const keys = [...at.keys()], min = Math.min(...keys), p = new Array(Math.max(...keys) - min + 1).fill(0);
  for ( const [v, x] of at ) p[v - min] = x;
  return { min, p };
}

/** One of several outcomes: [[chance, distribution], ...]. */
export function mix(list) {
  const min = Math.min(...list.map(([, d]) => d.min)), max = Math.max(...list.map(([, d]) => d.min + d.p.length));
  const p = new Array(max - min).fill(0);
  for ( const [w, d] of list ) d.p.forEach((x, i) => { p[d.min - min + i] += w * x; });
  return { min, p };
}

export const mean = d => d.p.reduce((s, x, i) => s + x * (d.min + i), 0);
export const low = d => d.min + d.p.findIndex(x => x > 0);
export const high = d => d.min + d.p.findLastIndex(x => x > 0);

/** One die: r<=K rolls that low again once and keeps the new roll; minK counts lower rolls as K. */
function die({ faces, again, least }) {
  const p = new Array(faces + 1).fill(0), re = Math.min(faces, Math.max(0, again));
  for ( let f = 1; f <= faces; f++ ) p[Math.max(f, Math.min(least, faces))] += (f > re ? 1 / faces : 0) + (re / faces) / faces;
  return { min: 0, p };
}
const trim = d => { const a = low(d); return { min: a, p: d.p.slice(a - d.min) }; };

const DICE = /^(\d*)d(\d+)(?:r<(=?)(\d+))?(?:min(\d+))?/i;

/** Read a formula into a tree. Throws on anything it doesn't know. */
export function parse(text) {
  const s = String(text).replace(/\s+/g, "");
  let at = 0;
  const fail = () => { throw new Error(`Can't read the formula "${text}"`); };
  const eat = c => (s[at] === c ? (at++, true) : false);
  const chain = (next, ops) => () => {
    let left = next();
    while ( at < s.length && ops.includes(s[at]) ) { const op = s[at++]; left = { op, a: left, b: next() }; }
    return left;
  };
  const sum = chain(() => unary(), "+-"), whole = chain(sum, "*/");
  const unary = () => {
    if ( eat("-") ) return { op: "-", a: { n: 0 }, b: unary() };
    if ( eat("+") ) return unary();
    const fn = /^(floor|ceil|round|min|max)\(/.exec(s.slice(at));
    if ( fn ) {
      at += fn[0].length;
      const args = [whole()];
      while ( eat(",") ) args.push(whole());
      if ( !eat(")") ) fail();
      return { fn: fn[1], args };
    }
    if ( eat("(") ) { const x = whole(); if ( !eat(")") ) fail(); return x; }
    const d = DICE.exec(s.slice(at));
    if ( d ) {
      at += d[0].length;
      const count = d[1] === "" ? 1 : Number(d[1]), faces = Number(d[2]);
      if ( !faces || count > 200 || faces > 1000 ) fail();
      return { count, faces, again: d[4] ? Number(d[4]) - (d[3] ? 0 : 1) : 0, least: Number(d[5] ?? 0) };
    }
    const n = /^\d+(\.\d+)?/.exec(s.slice(at));
    if ( !n ) fail();
    at += n[0].length;
    return { n: Number(n[0]) };
  };
  const tree = whole();
  if ( at < s.length ) fail();
  return tree;
}

const OPS = { "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b };
const isFlat = d => d.p.length === 1;

/** The odds of a tree's total. Parts are independent. Fractions only ever appear inside floor() and the like. */
function spread(t) {
  if ( "n" in t ) return new Map([[t.n, 1]]);
  if ( "count" in t ) { const d = oddsOfDice(t); return new Map(d.p.flatMap((x, i) => (x ? [[d.min + i, x]] : []))); }
  const parts = (t.args ?? [t.a, t.b]).map(spread), fn = t.fn ? (...v) => Math[t.fn](...v) : OPS[t.op];
  let out = parts[0];
  if ( parts.length === 1 ) return remap(out, v => fn(v));
  for ( const next of parts.slice(1) ) {
    const m = new Map();
    for ( const [a, x] of out ) for ( const [b, y] of next ) { const v = fn(a, b); m.set(v, (m.get(v) ?? 0) + x * y); }
    out = m;
  }
  return out;
}
const remap = (m, fn) => { const out = new Map(); for ( const [v, x] of m ) out.set(fn(v), (out.get(fn(v)) ?? 0) + x); return out; };
const oddsOfDice = t => { let d = flat(0); const one = trim(die(t)); for ( let i = 0; i < t.count; i++ ) d = add(d, one); return d; };

/** A plain sum as its dice and its flat part, or null for anything else. */
export function terms(t, sign = 1) {
  if ( "n" in t ) return { dice: [], flat: sign * t.n };
  if ( "count" in t ) return sign > 0 ? { dice: [t], flat: 0 } : null;
  if ( t.op !== "+" && t.op !== "-" ) return null;
  const a = terms(t.a, sign), b = terms(t.b, t.op === "-" ? -sign : sign);
  return a && b && { dice: [...a.dice, ...b.dice], flat: a.flat + b.flat };
}

/**
 * Dice where the `best` that fell furthest short of their maximum count as their maximum (Potent Ninjutsu).
 * Walks the shortfall from the largest down, so each step only needs how many dice of each kind are left.
 */
function maximized(dice, best) {
  const kinds = dice.map(t => ({ n: t.count, faces: t.faces, p: die(t).p })), top = kinds.reduce((s, k) => s + k.n * k.faces, 0);
  const widest = Math.max(...kinds.map(k => k.faces)) - 1;
  // state: dice left of each kind, dice still to maximize -> odds of the total shortfall that counts
  let states = new Map([[[...kinds.map(k => k.n), best].join(), new Map([[0, 1]])]]);
  for ( let gap = widest; gap >= 0; gap-- ) {
    kinds.forEach((k, i) => {
      const here = k.p[k.faces - gap] ?? 0, rest = k.p.slice(Math.max(1, k.faces - gap)).reduce((s, x) => s + x, 0), q = gap < k.faces && rest > 0 ? Math.min(1, here / rest) : 0;
      const next = new Map();
      for ( const [key, odds] of states ) {
        const left = key.split(",").map(Number);
        for ( let hit = 0; hit <= left[i]; hit++ ) {
          const w = choose(left[i], hit) * q ** hit * (1 - q) ** (left[i] - hit);
          if ( !w ) continue;
          const now = [...left], saved = Math.min(hit, left.at(-1));
          now[i] -= hit; now[now.length - 1] -= gap > 0 ? saved : 0;
          const name = now.join(), into = next.get(name) ?? next.set(name, new Map()).get(name), more = gap * (hit - (gap > 0 ? saved : 0));
          for ( const [v, x] of odds ) into.set(v + more, (into.get(v + more) ?? 0) + x * w);
        }
      }
      states = next;
    });
  }
  const p = new Array(top + 1).fill(0);
  for ( const odds of states.values() ) for ( const [v, x] of odds ) p[top - v] += x;
  return trim({ min: 0, p });
}
const choose = (n, k) => { let c = 1; for ( let i = 1; i <= k; i++ ) c = c * (n - i + 1) / i; return Math.round(c); };

/** The odds of a formula. `best`: how many of its dice count as their maximum after rolling. */
export function odds(formula, { best = 0 } = {}) {
  const t = parse(formula), plain = terms(t);
  if ( plain && best > 0 && plain.dice.length ) return add(maximized(plain.dice, best), flat(plain.flat));
  if ( plain ) return plain.dice.reduce((d, x) => add(d, oddsOfDice(x)), flat(plain.flat));
  const m = spread(t), keys = [...m.keys()], whole = new Map();
  for ( const v of keys ) { const n = Math.floor(v + 1e-9); whole.set(n, (whole.get(n) ?? 0) + m.get(v)); }
  const min = Math.min(...whole.keys()), p = new Array(Math.max(...whole.keys()) - min + 1).fill(0);
  for ( const [v, x] of whole ) p[v - min] = x;
  return { min, p };
}

/** Roll a formula once: { total, dice: [{faces, result}] }, following the same rules as odds(). */
export function roll(formula, { best = 0, random = Math.random } = {}) {
  const dice = [], face = f => 1 + Math.floor(random() * f);
  const go = t => {
    if ( "n" in t ) return t.n;
    if ( "count" in t ) {
      let sum = 0;
      for ( let i = 0; i < t.count; i++ ) { let r = face(t.faces); if ( r <= t.again ) r = face(t.faces); r = Math.max(r, Math.min(t.least, t.faces)); dice.push({ faces: t.faces, result: r }); sum += r; }
      return sum;
    }
    const v = (t.args ?? [t.a, t.b]).map(go);
    return t.fn ? Math[t.fn](...v) : OPS[t.op](...v);
  };
  const tree = parse(formula);
  let total = go(tree);
  if ( best > 0 && terms(tree) ) for ( const d of [...dice].sort((a, b) => (b.faces - b.result) - (a.faces - a.result)).slice(0, best) ) { total += d.faces - d.result; if ( d.result < d.faces ) d.max = true; }
  return { total: Math.floor(total + 1e-9), dice };
}

/** The chance of each face kept on a d20: normal, advantage or disadvantage. Index 1 to 20. */
export function d20(mode = "normal") {
  return Array.from({ length: 21 }, (_, f) => (!f ? 0 : mode === "advantage" ? (2 * f - 1) / 400 : mode === "disadvantage" ? (41 - 2 * f) / 400 : 1 / 20));
}
export { flat, isFlat };
