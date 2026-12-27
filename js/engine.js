/* engine.js: rules of the game. No drawing, no DOM, so it can be tested alone.
 *
 * Units: 1 = one block. x goes right, y goes UP, the ground's surface is y = 0.
 * The cube's position (x, y) is its lower-left corner and it is 1 x 1. A mini one is smaller: its
 * bottom is still y, but it stays in the middle of the square from x to x + 1.
 */

const PHYS = {
  step: 1 / 240,      // seconds per simulation step (fixed, so every run is identical)
  speed: 10.386,      // blocks per second, sideways
  gravity: 93.14,     // blocks per second squared
  jump: 20.124,       // launch speed of a ground jump (about 2.2 blocks high, 4.5 long)
  orbBoost: 20.124,   // launch speed given by a yellow orb
  maxFall: 27,        // terminal speed
  snap: 0.34,         // how far into a block's surface the cube may be and still land on it
  inner: 0.3,         // size of the small centre box that kills you when it is inside a block
  spin: 416,          // degrees per second while airborne
  headroom: 14        // blocks above the highest object before you count as lost in space
};

/* What speed portals set, as a share of PHYS.speed. */
const SPEEDS = [['Slow', 0.807], ['Normal', 1], ['Fast', 1.243], ['Faster', 1.502], ['Fastest', 1.849]];
/* A mini cube's size, and how strong its jumps, orbs and pads are. A mini wave climbs twice as steeply. */
const MINI = { size: 0.6, power: 0.8 };

/* How each gamemode moves. gravity and maxFall are as in PHYS; `room` is the height of the
 * floor-to-ceiling space its portal opens (none: open sky); `slides` means both the top and the
 * underside of blocks are safe to touch. */
const MODES = {
  cube:   { name: 'Cube',   color: '#2be8bb', gravity: PHYS.gravity, maxFall: 27, boost: PHYS.orbBoost },
  ship:   { name: 'Ship',   color: '#ff5fae', gravity: 0, maxFall: 12, boost: 12, room: 10, slides: true, thrust: 46 },
  wave:   { name: 'Wave',   color: '#35d6ff', gravity: 0, maxFall: 99, boost: 0, room: 10, core: 0.34 },   // core: its small hitbox
  swing:  { name: 'Swing',  color: '#ffd23a', gravity: 46, maxFall: 14, boost: 14, room: 10, slides: true, jump: 12.5 },
  ball:   { name: 'Ball',   color: '#ff8a2b', gravity: 56, maxFall: 20, boost: 15.6, room: 8, slides: true, push: 5 },
  spider: { name: 'Spider', color: '#b56bff', gravity: 56, maxFall: 20, boost: 15.6, room: 9, slides: true },
  robot:  { name: 'Robot',  color: '#e9eef5', gravity: PHYS.gravity, maxFall: 27, boost: PHYS.orbBoost, jump: 10.5, hold: 0.25 }
};
/* The floor and ceiling a portal at height y opens for a mode, or null for open sky. */
function roomFor(mode, y) {
  const h = MODES[mode].room;
  if (!h) return null;
  const floor = Math.max(0, Math.round(y + 0.5 - h / 2));
  return { floor, ceil: floor + h };
}

/* ---------- Movement ----------
 * Any piece can carry a movement, kept as a short text so that pieces moving together share it:
 *   start,end,right,up,ease,continuous
 * While the cube travels from x = start to x = end the piece slides by (right, up). Where it is
 * depends only on the cube's x, so every attempt is the same. A continuous one repeats the same
 * movement, at the same pace, from RUN_UP blocks before its start until RUN_UP after its end. */
const RUN_UP = 40;
const EASES = [
  ['No easing', p => p],
  ['Ease in and out', p => p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2],
  ['Ease in', p => p ** 3],
  ['Ease out', p => 1 - (1 - p) ** 3],
  ['Back', p => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2],
  ['Elastic', p => p <= 0 ? 0 : p >= 1 ? 1 : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * 2.0944) + 1],
  ['Bounce', p => { const n = 7.5625; return p < 1 / 2.75 ? n * p * p : p < 2 / 2.75 ? n * (p -= 1.5 / 2.75) * p + 0.75 : p < 2.5 / 2.75 ? n * (p -= 2.25 / 2.75) * p + 0.9375 : n * (p -= 2.625 / 2.75) * p + 0.984375; }],
  ['Exponential', p => p <= 0 ? 0 : p >= 1 ? 1 : p < 0.5 ? 2 ** (20 * p - 10) / 2 : 1 - 2 ** (10 - 20 * p) / 2]
];
const isHalf = n => Number.isInteger(n * 2);
const MOTIONS = new Map();
/* The movement a text stands for, or null if it is not a proper one. */
function motion(text) {
  if (!text) return null;
  if (!MOTIONS.has(text)) {
    const n = String(text).split(',').map(Number), [s, e, dx, dy, f, c] = n;
    const good = n.length === 6 && n.slice(0, 4).every(isHalf) && s >= -99 && e > s && e <= 19999 && Math.abs(dx) <= 200 && Math.abs(dy) <= 200 && EASES[f] && (c === 0 || c === 1);
    if (MOTIONS.size > 5000) MOTIONS.clear();
    MOTIONS.set(text, good ? { s, e, dx, dy, f, c } : null);
  }
  return MOTIONS.get(text);
}
const motionText = m => [m.s, m.e, m.dx, m.dy, m.f, m.c].join();
/* How far along its path it is when the cube's left side is at x: 0 at the start, 1 at the end. */
function motionShare(m, x) {
  const ease = EASES[m.f][1];
  if (!m.c) return ease(Math.max(0, Math.min(1, (x - m.s) / (m.e - m.s))));
  const q = (Math.max(m.s - RUN_UP, Math.min(m.e + RUN_UP, x)) - m.s) / (m.e - m.s), whole = Math.floor(q);
  return whole + ease(q - whole);
}

/* Every object type. `box` is the hitbox in the cell at rotation 0: x0, y0, x1, y1.
 * turns: true = quarter turns, 2 = only upright or upside down.
 * back: lives on a second layer, so it can share a square with a block, spike or orb.
 * half: can also sit halfway between squares. Solid pieces can sit half a square higher (wave paths use it).
 * props: extra choices each one carries, with what a new one starts with. d is a length in blocks.
 * span: works over the length d, instead of all at once when it is passed. */
const TYPES = {
  block:  { code: 'b', name: 'Block',       kind: 'solid',  box: [0, 0, 1, 1] },
  slab:   { code: 'h', name: 'Half block',  kind: 'solid',  box: [0, 0.5, 1, 1], turns: true },
  // the solid part of slopes: see slopeShape
  slope:    { code: 'l', name: 'Slope 45\u00b0', kind: 'slope', box: [0, 0, 1, 1], turns: true },
  'steep':   { code: 'lu', name: 'Slope 63\u00b0, rising', kind: 'slope', box: [0, 0, 1, 2], turns: true },
  'steep-b': { code: 'ld', name: 'Slope 63\u00b0, falling', kind: 'slope', box: [0, 0, 1, 2], turns: true },
  spike:  { code: 's', name: 'Spike',       kind: 'hazard', box: [0.4, 0.3, 0.6, 0.7], turns: true },
  mini:   { code: 'm', name: 'Small spike', kind: 'hazard', box: [0.4, 0.1, 0.6, 0.3], turns: true },
  yellow: { code: 'y', name: 'Yellow orb',  kind: 'orb',    box: [-0.1, -0.1, 1.1, 1.1] },
  blue:   { code: 'u', name: 'Blue orb',    kind: 'orb',    box: [-0.1, -0.1, 1.1, 1.1] },
  dash:   { code: 'd', name: 'Dash orb',    kind: 'orb',    box: [-0.1, -0.1, 1.1, 1.1] },
  'pad-yellow': { code: 'jy', name: 'Yellow pad', kind: 'pad', box: [0.12, 0, 0.88, 0.25], turns: 2 },
  'pad-blue':   { code: 'ju', name: 'Blue pad',   kind: 'pad', box: [0.12, 0, 0.88, 0.25], turns: 2 },
  pit:       { code: 'ks', name: 'Ground spikes: start', kind: 'pit',     box: [0, 0, 1, 1], back: true, turns: 2 },
  'pit-end': { code: 'ke', name: 'Ground spikes: end',   kind: 'pit',     box: [0, 0, 1, 1], back: true },
  chain:     { code: 'ch', name: 'Chain',                kind: 'deco',    box: [0, 0, 1, 1], back: true, turns: true, half: true },
  light:     { code: 'cl', name: 'Beat light',           kind: 'deco',    box: [0, 0, 1, 1], back: true, turns: true, half: true },
  grass:     { code: 'cg', name: 'Grass',                kind: 'deco',    box: [0, 0, 1, 1], back: true, turns: true },
  pulse:     { code: 'tp', name: 'Pulse trigger',        kind: 'trigger', box: [0, 0, 1, 1], back: true, turns: true },
  // circle: upright spreads out from the cube, upside down closes in on it. diagonal: from the corner it points away from
  circle:    { code: 'tc', name: 'Circle glow: out or in', kind: 'trigger', box: [0, 0, 1, 1], back: true, turns: 2 },
  diagonal:  { code: 'td', name: 'Diagonal glow',        kind: 'trigger', box: [0, 0, 1, 1], back: true, turns: true },
  // color: fades the background and ground to colour c. effect: any of EFFECTS, each one off ('-') or with a value
  color:     { code: 'tk', name: 'Colour trigger',       kind: 'trigger', box: [0, 0, 1, 1], back: true, span: true, props: { c: '7a2bff', d: 8 } },
  effect:    { code: 'te', name: 'Effect trigger',       kind: 'trigger', box: [0, 0, 1, 1], back: true, span: true, props: { d: 12, L: '-', W: '-', Z: '-', K: '-', F: '-', G: '-', T: '-' } },
  // passing it, at any height, makes it the place to start again from
  check:     { code: 'cp', name: 'Checkpoint',           kind: 'check',   box: [0, 0, 1, 1], back: true },
  // how a test begins: 'a' means as the portals before it would have it
  start:  { code: 'p', name: 'Test start',  kind: 'marker', box: [0, 0, 1, 1], props: { M: 'a', S: 'a', V: 'a', U: 'a' } },
  ...Object.fromEntries(Object.entries({ cube: 'gc', ship: 'gs', wave: 'gw', swing: 'gg', ball: 'gb', spider: 'gp', robot: 'gr' })
    .map(([mode, code]) => ['to-' + mode, { code, name: MODES[mode].name + ' portal', kind: 'portal', mode, color: MODES[mode].color, box: [0.2, -1, 0.8, 2] }])),
  // gravity portals: only the way you fall changes, not the gamemode
  'gravity-up':   { code: 'gu', name: 'Reverse gravity portal', kind: 'gravity', grav: -1, color: '#ffd91a', box: [0.2, -1, 0.8, 2] },
  'gravity-down': { code: 'gd', name: 'Normal gravity portal',  kind: 'gravity', grav: 1,  color: '#27c4ff', box: [0.2, -1, 0.8, 2] },
  'size-mini':   { code: 'zm', name: 'Mini portal',        kind: 'size', mini: true,  color: '#ff6fd8', box: [0.2, -1, 0.8, 2] },
  'size-normal': { code: 'zn', name: 'Normal size portal', kind: 'size', mini: false, color: '#4dff88', box: [0.2, -1, 0.8, 2] },
  ...Object.fromEntries(['#ff9a1f', '#3da5ff', '#3dff7a', '#ff5fd2', '#ff3048'].map((color, i) => ['speed-' + i, { code: 'v' + i, name: `Speed portal: ${SPEEDS[i][0].toLowerCase()}`, kind: 'speed', speed: i, color, box: [0.2, -1, 0.8, 2] }]))
};
const LENSES = [['Large', 4.2], ['Medium', 2.8], ['Small', 1.8]];   // radius in blocks
/* What each extra choice may be. */
const PROPS = {
  c: v => /^[0-9a-f]{6}$/.test(v) ? v : null,
  d: v => { const n = Number(v); return isHalf(n) && n >= 0 && n <= 400 ? n : null; },
  L: v => /^[-o012]$/.test(v) ? String(v) : null,                       // lens: a size from LENSES, or o to open it again
  W: v => part(v, 20, 500), Z: v => part(v, 50, 200),                   // time warp and zoom, in percent
  K: v => part(v, 1, 10), G: v => part(v, 0, 100), T: v => part(v, -45, 45),   // shake, black and white (percent), tilt (degrees)
  F: v => v === '-' || /^[0-9a-f]{6}$/.test(v) ? v : null,              // flash: its colour
  M: v => v === 'a' || MODES[v] ? v : null, S: v => /^[a01]$/.test(v) ? String(v) : null, V: v => /^[a0-4]$/.test(v) ? String(v) : null, U: v => /^(a|1|-1)$/.test(v) ? String(v) : null
};
function part(v, lo, hi) { if (v === '-') return v; const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi && v !== '' ? n : null; }
/* What an effect trigger can do: its prop, its name and what it starts with when it is switched on. */
const EFFECTS = [['L', 'Lens circle', '1'], ['W', 'Time warp', 50], ['Z', 'Zoom', 130], ['K', 'Shake', 5], ['F', 'Flash', 'ffffff'], ['G', 'Black and white', 100], ['T', 'Tilt', 10]];
/* Pieces that can be given a movement: everything the player can see. */
const canMove = t => !['trigger', 'marker', 'check'].includes(TYPES[t].kind);
/* Colour changes at the cube's x, oldest first: each covers the ones before it by k, 0 to 1. */
function coloursAt(list, x) {
  const out = [];
  for (const o of list) { if (x < o.x) break; const k = o.d ? Math.min(1, (x - o.x) / o.d) : 1; if (k >= 1) out.length = 0; out.push({ c: o.c, k }); }
  return out.slice(-3);
}
/* All that effect triggers do at the cube's x. k: the lens, 0 fully open to 1 closed in, and size: its
 * radius; rate: how fast time runs; zoom; gray: 0 to 1; tilt: degrees; shake: 0 to 1; flash: { c, k } or null. */
const FLASH = 5;   // blocks it takes to fade
function effectsAt(list, x) {
  const r = { k: 0, size: LENSES[1][1], rate: 1, zoom: 1, gray: 0, tilt: 0, shake: 0, flash: null }; let lit = -99;
  for (const o of list) {
    if (x < o.x) break;
    const p = o.d ? Math.min(1, (x - o.x) / o.d) : 1, q = p * p * (3 - 2 * p);
    if (o.L !== '-') {
      const shut = o.L !== 'o', size = shut && LENSES[o.L][1];
      if (shut) r.size = r.k ? r.size + (size - r.size) * q : size;
      r.k += ((shut ? 1 : 0) - r.k) * q;
    }
    if (o.W !== '-') r.rate *= (o.W / 100 / r.rate) ** q;   // each step the same share faster
    if (o.Z !== '-') r.zoom *= (o.Z / 100 / r.zoom) ** q;
    if (o.G !== '-') r.gray += (o.G / 100 - r.gray) * q;
    if (o.T !== '-') r.tilt += (o.T - r.tilt) * q;
    if (o.K !== '-') { const n = Math.max(3, o.d); if (x < o.x + n) r.shake = Math.max(r.shake, o.K / 10 * (1 - (x - o.x) / n)); }
    // flashes close together do not add up, so that a level cannot strobe
    if (o.F !== '-' && o.x - lit >= FLASH) { lit = o.x; r.flash = x < o.x + FLASH ? { c: o.F, k: 1 - (x - o.x) / FLASH } : null; }
  }
  return r;
}
/* Portals of all kinds stand three squares tall. */
const isTall = t => ['portal', 'gravity', 'size', 'speed'].includes(TYPES[t].kind);

/* ---------- Slopes ----------
 * A triangle that fills one corner of its box, which is 1 x 1, or 1 x 2 (2 x 1 on its side) for steep ones.
 * corner: 0 lower right, 1 lower left, 2 upper left, 3 upper right. g: 1 if it is stood on, -1 if it hangs
 * from above. up: 1 if its surface comes towards the side it is reached from as the cube goes right, -1 if
 * it drops away. tan: how steep. */
function slopeShape(t, r) {
  const corner = (r + (t === 'steep-b' ? 1 : 0)) & 3, w = t !== 'slope' && r & 1 ? 2 : 1, h = t !== 'slope' && !(r & 1) ? 2 : 1;
  return { corner, w, h, g: corner < 2 ? 1 : -1, up: corner === 0 || corner === 3 ? 1 : -1, tan: h / w };
}
/* How many squares a piece covers, from its own to the right and upwards. */
const footprint = o => TYPES[o.t].kind === 'slope' ? slopeShape(o.t, o.r || 0) : { w: 1, h: 1 };

/* ---------- When the cube is where ----------
 * Speed portals make some stretches shorter in time. The editor, beat lines and music assume that every
 * one is passed through, as a portal is when the cube's front reaches it. */
class Pace {
  constructor(objects) {
    this.legs = [{ x: 0, t: 0, v: PHYS.speed }];
    for (const o of objects.filter(o => TYPES[o.t].kind === 'speed').sort((a, b) => a.x - b.x)) {
      const last = this.legs.at(-1), x = Math.max(last.x, o.x - 0.8);
      this.legs.push({ x, t: last.t + (x - last.x) / last.v, v: PHYS.speed * SPEEDS[TYPES[o.t].speed][1] });
    }
  }
  leg(key, v) { let l = this.legs[0]; for (const q of this.legs) if (q[key] <= v) l = q; return l; }
  time(x) { const l = this.leg('x', x); return l.t + (x - l.x) / l.v; }
  x(t) { const l = this.leg('t', t); return l.x + (t - l.t) * l.v; }
}
const TYPE_BY_CODE = Object.assign(Object.create(null), Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [t.code, k])));

/* The name of the place an object takes up: its square, on its layer. */
const placeOf = o => o.x + ',' + o.y + (TYPES[o.t].back ? '~' : '');

/* Rows of ground spikes. Each start is joined to the next end on the same row (either may come
 * first); one without a partner fills its own square. x0 and x1 are the first and last squares. */
function pitSpans(objects) {
  const list = objects.filter(o => TYPES[o.t].kind === 'pit').sort((a, b) => a.y - b.y || a.x - b.x), spans = [];
  const add = (a, b) => spans.push({ x0: a.x, x1: b.x, y: a.y, r: (a.t === 'pit' ? a : b).r & 2, m: a.m || b.m, keys: [placeOf(a), placeOf(b)] });
  let open = null;
  for (const o of list) {
    if (open && open.y === o.y && open.t !== o.t) { add(open, o); open = null; continue; }
    if (open) add(open, open);
    open = o;
  }
  if (open) add(open, open);
  return spans;
}

/* Where a piece can be touched, measured from its square. */
const boxOf = o => { if (TYPES[o.t].kind !== 'slope') return turnBox(TYPES[o.t].box, o.r); const { w, h } = slopeShape(o.t, o.r); return [0, 0, w, h]; };
/* Turn a box clockwise by r quarter turns around the middle of its cell. */
function turnBox(b, r) {
  let [x0, y0, x1, y1] = b;
  for (let i = 0; i < (r & 3); i++) [x0, y0, x1, y1] = [y0, 1 - x1, y1, 1 - x0];
  return [x0, y0, x1, y1];
}

/* ---------- Level codes: the text the editor copies and js/levels.js stores ----------
 * FD1|name|theme|song|b 12,0 13,0|s 20,0 21,0,2|...
 * Each group is a type code, then x,y or x,y,rotation for every object; types with `props` add those.
 * The group mv lists the movements used, and @n after an object gives it the nth of them.
 * An uploaded song is written as u, its id, ~ and its beats (see songBeats in sound.js). */
function encodeLevel(level) {
  const groups = {}, moves = [], number = new Map();
  for (const o of level.objects) {
    const T = TYPES[o.t];
    let s = T.props ? [o.x, o.y, o.r || 0, ...Object.keys(T.props).map(k => o[k] ?? T.props[k])].join() : o.r ? `${o.x},${o.y},${o.r}` : `${o.x},${o.y}`;
    if (o.m) { if (!number.has(o.m)) { number.set(o.m, moves.length); moves.push(o.m); } s += '@' + number.get(o.m); }
    (groups[T.code] ||= []).push(s);
  }
  const head = ['FD1', encodeURIComponent(level.name || 'Untitled'), level.theme || 'sunburst', level.song?.id ? 'u' + level.song.id + '~' + level.song.beats : level.song || 0];
  if (moves.length) head.push('mv ' + moves.join(' '));
  return head.concat(Object.entries(groups).map(([c, list]) => c + ' ' + list.join(' '))).join('|');
}

function decodeLevel(text) {
  const parts = String(text).trim().split('|');
  if (parts[0] !== 'FD1' || parts.length < 4) throw new Error('That is not a Flipdash level.');
  let name = 'Untitled';
  try { name = decodeURIComponent(parts[1]).slice(0, 40) || name; } catch (e) { /* keep the fallback */ }
  const cells = new Map(), moves = (parts.slice(4).find(g => /^mv\s/.test(g.trim())) || '').trim().split(/\s+/).slice(1).map(m => motion(m) ? m : '');
  for (const group of parts.slice(4)) {
    const [code, ...items] = group.trim().split(/\s+/);
    if (code === 'tl') {   // what the effect trigger was before it had a list
      for (const item of items) {
        const [x, y, r = 0, d = 12, w = 2, z = 1] = item.split(',').map(Number); if (![x, y].every(Number.isInteger) || x < 0 || y < 0 || x > 9999 || y > 99) continue;
        const o = { t: 'effect', x, y, r: 0, ...TYPES.effect.props, d: PROPS.d(d) ?? 12, L: r & 2 ? 'o' : PROPS.L(z) ?? '1', W: r & 2 ? 100 : [100, 70, 50, 30][w] ?? 50 }; cells.set(placeOf(o), o);
      }
      continue;
    }
    const t = TYPE_BY_CODE[code], T = TYPES[t];
    if (!t) continue;
    for (const item of items) {
      const [where, move] = item.split('@'), bits = where.split(','), [x, y, r = 0] = bits.slice(0, 3).map(Number);
      if (!(T.half ? isHalf : Number.isInteger)(x) || !(T.half || T.kind === 'solid' || T.kind === 'slope' ? isHalf : Number.isInteger)(y) || !Number.isInteger(r) || x < 0 || y < 0 || x > 9999 || y > 99) continue;
      const o = { t, x, y, r: r & (T.turns === 2 ? 2 : 3) };
      if (T.props) Object.keys(T.props).forEach((k, i) => { o[k] = PROPS[k](bits[3 + i]) ?? T.props[k]; });
      if (moves[move] && canMove(t)) o.m = moves[move];
      cells.set(placeOf(o), o);
    }
  }
  return { name, theme: /^[a-z]+$/.test(parts[2]) ? parts[2] : 'sunburst', song: decodeSong(parts[3]), objects: [...cells.values()] };
}

/* One of the built-in songs by number, or an uploaded one: { id, beats }. */
function decodeSong(text) {
  const own = /^u([a-z2-7]{20})~([bm][0-9a-z.,-]{0,20000})$/.exec(text);
  return own ? { id: own[1], beats: own[2] } : Math.max(0, Number(text) | 0);
}

/* ---------- The jump button ----------
 * `dir` is what is being asked for right now: 'up', 'down' or null.
 *   Keyboard: the arrow key that is down.
 *   Touch: the direction the finger's y position has moved by a significant amount.
 * The game reads it whenever the cube CAN jump, so holding keeps jumping.
 * `fresh` is true until a press has been used once: orbs need a fresh press.
 * `right` is separate, so a dash can be held while up or down is pressed. */
class Controls {
  constructor() { this.reset(); }
  reset() { this.dir = null; this.fresh = false; this.t = 0; this.pressedAt = 0; this.releaseAt = 0; this.right = false; this.rightAt = 0; this.rightEnd = 0; this.rightUsed = false; }
  press(dir) {
    if (dir === 'right') { this.right = true; this.rightUsed = false; this.rightAt = this.t; this.rightEnd = 0; return; }
    this.dir = dir; this.fresh = true; this.pressedAt = this.t; this.releaseAt = 0;
  }
  /* `linger`: an unused press stays alive this long from when it began, so that a quick
   * tap or flick that starts and ends between two frames still counts. */
  release(linger = 0) {
    const until = this.pressedAt + linger;
    if (this.fresh && until > this.t) this.releaseAt = until; else { this.dir = null; this.fresh = false; }
  }
  releaseRight(linger = 0) {
    const until = this.rightAt + linger;
    if (this.right && !this.rightUsed && until > this.t) this.rightEnd = until; else this.right = false;
  }
  /* A key went up while the other is still held: go back to that one, already used. */
  fallBack(dir) { this.dir = dir; this.fresh = false; this.releaseAt = 0; }
  tick(dt) {
    this.t += dt;
    if (this.releaseAt && this.t >= this.releaseAt) { this.dir = null; this.fresh = false; this.releaseAt = 0; }
    if (this.rightEnd && this.t >= this.rightEnd) { this.right = false; this.rightEnd = 0; }
  }
}

/* ---------- One run through a level ---------- */
class Run {
  /* opts.start: {x, y} to begin somewhere else (used by the editor's Test start marker), and mode, size,
   *   speed and grav if they should not be as the portals before that point make them
   * opts.from: what respawn() of an earlier run gave, to begin at a checkpoint
   * opts.more: blocks to add to the end (the wave path maker needs somewhere to fly)
   * opts.flipJump: which direction jumps while gravity is reversed: 'down' (the default,
   * off the ceiling), 'up' or 'both'. On the ground it is always 'up'. */
  constructor(level, opts = {}) {
    this.level = level;
    this.on = opts.on || (() => {});
    this.flipJump = opts.flipJump || 'down';
    this.columns = new Map();
    this.movers = [];         // pieces with a movement: checked wherever they are now
    let far = 0, high = 0;
    this.objects = level.objects.filter(o => o.t !== 'start').map((o, i) => {
      const b = boxOf(o);
      const item = { t: o.t, kind: TYPES[o.t].kind, key: placeOf(o), x: o.x, y: o.y, r: o.r, i, x0: o.x + b[0], y0: o.y + b[1], x1: o.x + b[2], y1: o.y + b[3] };
      if (item.kind === 'slope') Object.assign(item, slopeShape(o.t, o.r));
      if (!['pit', 'deco', 'trigger', 'check'].includes(item.kind)) {   // the rest can touch the cube
        const m = motion(o.m);
        if (m) { Object.assign(item, { m, home: { x: item.x, y: item.y, x0: item.x0, y0: item.y0, x1: item.x1, y1: item.y1 }, rise: 0 }); this.movers.push(item); high = Math.max(high, o.y + 1 + m.dy); }
        else if (!this.columns.has(o.x)) this.columns.set(o.x, []);
        if (!m) this.columns.get(o.x).push(item);
      }
      far = Math.max(far, o.x + (item.w || 1)); high = Math.max(high, o.y + (item.h || 1));
      return item;
    });
    this.joinSlopes(level.objects);
    this.endX = Math.max(far + 9, 24) + (opts.more || 0);
    this.roof = high + PHYS.headroom;
    this.pace = new Pace(level.objects);
    const from = opts.from, s = from || opts.start || { x: 0, y: 0 };
    this.startX = s.x;
    this.pits = new Map();    // row -> its stretches of ground spikes
    this.pitMovers = [];
    for (const p of pitSpans(level.objects)) { if (motion(p.m)) { this.pitMovers.push({ m: motion(p.m), x0: p.x0, x1: p.x1, y: p.y, r: p.r }); continue; } if (!this.pits.has(p.y)) this.pits.set(p.y, []); this.pits.get(p.y).push(p); }
    const spans = t => level.objects.filter(o => o.t === t).sort((a, b) => a.x - b.x || a.y - b.y);
    this.colours = spans('color'); this.effects = spans('effect');
    this.checks = this.objects.filter(o => o.t === 'check' && (from ? o.x > s.x : o.x >= s.x)).sort((a, b) => a.x - b.x || a.y - b.y); this.nextCheck = 0;
    this.triggers = this.objects.filter(o => o.kind === 'trigger' && !TYPES[o.t].span && o.x >= s.x).sort((a, b) => a.x - b.x);
    this.nextTrigger = 0;
    this.x = this.px = s.x; this.y = this.py = s.y;
    this.vy = 0;
    this.grav = 1;            // 1 pulls down, -1 pulls up
    this.grounded = s.y === 0;
    this.angle = this.pangle = 0;
    this.ride = null;         // the moving piece it stands on
    this.shift();
    this.used = new Set();    // orbs already spent in this run
    this.time = 0;
    this.songAt = from ? from.song : this.pace.time(s.x);   // where in the song this run begins
    this.size = 1; this.speed = PHYS.speed;
    this.slope = 0;           // how fast the slope it is on carries it up or down
    this.state = 'run';       // 'run', 'dead' or 'won'
    this.dash = false;        // flying straight ahead from a dash orb
    this.boost = 0;           // seconds a robot can still push its jump higher
    this.mode = 'cube'; this.floor = 0; this.ceil = Infinity;
    if (from) {
      Object.assign(this, { mode: from.mode, floor: from.floor, ceil: from.ceil, grav: from.grav, size: from.size, speed: from.speed, used: new Set(from.used), grounded: false });
      return;
    }
    // starting part-way: be as the last portals before that point leave the cube, unless told otherwise
    const last = kind => { const o = this.objects.filter(o => o.kind === kind && o.x <= s.x && s.x > 0).sort((a, b) => a.x - b.x).pop(); if (o) this.used.add(o.i); return o && TYPES[o.t]; };
    const before = last('portal'), at = this.objects.filter(o => o.kind === 'portal' && this.used.has(o.i)).pop(), pull = last('gravity'), small = last('size'), quick = last('speed');
    const mode = s.mode || before?.mode || 'cube', grav = s.grav || pull?.grav || 1;
    if (s.size ? s.size === 'mini' : small?.mini) this.size = MINI.size;
    this.speed = PHYS.speed * SPEEDS[s.speed ?? quick?.speed ?? 1][1];
    if (mode !== 'cube' || before) { this.enter(mode, s.mode && s.mode !== before?.mode ? s.y : at?.y ?? s.y); this.grounded = s.y === this.floor; }
    if (grav === -1) { this.grav = -1; this.grounded = false; this.y = this.py = s.y + 1 - this.size; }
  }
  get mini() { return this.size < 1; }
  get power() { return this.mini ? MINI.power : 1; }
  /* Seconds into the song. */
  get song() { return this.songAt + this.time; }
  /* What a new run needs to begin at a checkpoint: standing at its mark, and otherwise as the cube was passing it. */
  respawn(o) {
    const y = this.grav === 1 ? o.y : o.y + 1 - this.size;
    return { x: o.x, y: Math.max(this.floor, Math.min(this.ceil - this.size, y)), mode: this.mode, floor: this.floor, ceil: this.ceil, grav: this.grav, size: this.size, speed: this.speed, used: [...this.used], song: this.song, key: o.key };
  }
  /* Note which rising slopes lead on to something, so that the cube is not thrown off their top. */
  joinSlopes(objects) {
    const slopes = this.objects.filter(o => o.kind === 'slope'); if (!slopes.length) return;
    // blocks right beside a slope: the wave meets these as the same small dot as the slope itself
    const near = new Set(); for (const o of slopes) for (let x = o.x - 1; x <= o.x + o.w; x++) for (let y = o.y - 1; y <= o.y + o.h; y += 0.5) near.add(x + ',' + y);
    for (const o of this.objects) if (o.kind === 'solid' && near.has(o.x + ',' + o.y)) o.beside = true;
    const starts = [new Set(), new Set()], name = (x, y, m) => x + ',' + y + ',' + (m || '');   // of floors and of ceilings
    const list = objects.filter(o => o.t !== 'start');
    this.objects.forEach((o, i) => {
      const m = list[i].m, b = boxOf(list[i]), x = list[i].x + b[0], lo = list[i].y + b[1], hi = list[i].y + b[3];
      if (o.kind === 'solid') { starts[0].add(name(x, hi, m)); starts[1].add(name(x, lo, m)); }
      if (o.kind === 'slope') { if (o.up > 0) starts[o.g > 0 ? 0 : 1].add(name(x, o.g > 0 ? lo : hi, m)); if (o.g < 0) starts[0].add(name(x, hi, m)); else starts[1].add(name(x, lo, m)); }
    });
    this.objects.forEach((o, i) => { if (o.kind === 'slope' && o.up > 0) o.joined = starts[o.g > 0 ? 0 : 1].has(name(list[i].x + o.w, o.g > 0 ? list[i].y + o.h : list[i].y, list[i].m)); });
  }
  /* The slope's surface under the middle of the cube, measured from the side it is reached from (so for
   * one that hangs from above, up is down). y: where the cube's near edge rests, v: how fast that rises.
   * The cube lies flat against it, its middle half its size away. */
  onSlope(o) {
    const cx = this.x + 0.5, off = this.size / 2 * (Math.hypot(1, o.tan) - 1), pre = off / o.tan, w = o.x1 - o.x0;
    const top = o.g > 0 ? o.y1 : -o.y0, low = o.g > 0 ? o.y0 : -o.y1, q = o.up > 0 ? cx - o.x0 : o.x1 - cx;   // q: from its low end
    if (q < -pre) return null;
    if (q > w - pre) return (o.up > 0 ? o.joined && q <= w : cx > o.x0 - this.size / 2) ? { y: top, v: 0 } : null;
    return { y: low + o.tan * q + off, v: o.up * o.tan * this.speed };
  }
  /* Does a box reach into the solid part of a slope? */
  inSlope(o, x0, y0, x1, y1) {
    if (x0 >= o.x1 || x1 <= o.x0 || y0 >= o.y1 || y1 <= o.y0) return false;
    const q = o.up > 0 ? Math.min(x1, o.x1) - o.x0 : o.x1 - Math.max(x0, o.x0);
    return o.g > 0 ? y0 < o.y0 + o.tan * q : y1 > o.y1 - o.tan * q;
  }

  /* Put everything that moves where it belongs for the cube's present x. */
  shift() {
    let last = null, k = 0;
    for (const o of this.movers) {
      const m = o.m, h = o.home;
      if (m !== last) { last = m; k = motionShare(m, this.x); }
      const dx = m.dx * k, dy = m.dy * k;
      o.rise = h.y + dy - o.y;
      o.x = h.x + dx; o.y = h.y + dy; o.x0 = h.x0 + dx; o.x1 = h.x1 + dx; o.y0 = h.y0 + dy; o.y1 = h.y1 + dy;
    }
  }

  /* Change gamemode, as a portal at height y does. */
  enter(mode, y) {
    const room = roomFor(mode, y), M = MODES[mode];
    this.mode = mode; this.boost = 0; this.grounded = false;
    this.floor = room ? room.floor : 0; this.ceil = room ? room.ceil : Infinity;
    this.vy = Math.max(-M.maxFall, Math.min(M.maxFall, this.vy * 0.5));
  }

  get progress() { return Math.max(0, Math.min(1, (this.x + 1) / this.endX)); }

  near(x) {
    const c = Math.floor(x), list = [];
    for (let i = c - 1; i <= c + 2; i++) { const col = this.columns.get(i); if (col) list.push(...col); }
    for (const o of this.movers) if (o.x0 < x + 2 && o.x1 > x - 1) list.push(o);
    return list;
  }

  canJump(dir) {
    if (!dir) return false;
    if (this.grav === 1) return dir === 'up';
    return this.flipJump === 'both' || dir === this.flipJump;
  }

  step(controls) {
    if (this.state !== 'run') return;
    const P = PHYS, dt = P.step;
    controls.tick(dt);
    this.time += dt;
    this.px = this.x; this.py = this.y; this.pangle = this.angle;

    // 1. Orbs come first: a fresh press while touching one uses the orb, not a jump.
    const M = MODES[this.mode];
    if (this.dash && !controls.right) this.dash = false;
    if (controls.right || (controls.dir && controls.fresh)) {
      const orb = this.near(this.x).find(o => o.kind === 'orb' && !this.used.has(o.i) && this.touches(o)
        && (o.t === 'dash' ? controls.right : controls.dir && controls.fresh && this.mode !== 'wave'));
      if (orb) this.useOrb(orb, controls);
    }

    // 2. What the controls do in this gamemode.
    this.control(controls, M, dt);

    // 3. Move. A dash goes straight ahead and leaves gravity as it was for afterwards.
    if (this.dash) this.vy = 0;
    else if (!(this.boost > 0)) this.vy -= M.gravity * this.grav * dt;
    if (this.vy * this.grav < -M.maxFall) this.vy = -M.maxFall * this.grav;
    this.x += this.speed * dt;
    this.shift();
    if (this.ride && this.grounded) this.y += this.ride.rise;   // carried by what it stands on
    this.y += this.vy * dt;

    // 4. Land on things, or crash into them.
    const wasGrounded = this.grounded, fall = Math.abs(this.vy), wave = this.mode === 'wave', S = this.size, slid = this.slope;
    const held = wasGrounded && this.ride ? this.ride.m : null;   // what it stands on moves like this: still on it, even if it drops faster than a fall begins
    this.grounded = false; this.ride = null;
    const objects = this.near(this.x), speed = this.vy;
    this.slope = 0;
    let on = null;   // the slope it is on, if any
    if (!wave) for (const o of objects) {
      if (o.kind !== 'slope') continue;
      const own = o.g === this.grav, c = this.onSlope(o); if (!c || !(own || M.slides)) continue;
      const lift = o.m ? o.rise / dt * o.g : 0, v = speed * o.g - lift, deep = c.y - (o.g > 0 ? this.y : -(this.y + S));
      const lands = deep >= 0 && deep <= P.snap + 0.2 && v <= Math.max(0, c.v) + 1e-6;
      // once on it, it stays on it where the slope drops away, as long as something pulls it there
      const stays = own && M.gravity && wasGrounded && deep < 0 && deep > -(o.tan * this.speed * dt * 2 + 0.03);
      if ((lands || stays) && (!on || c.y * o.g > on.c.y * on.o.g)) on = { o, c, own };
    }
    if (on) {
      const { o, c, own } = on;
      this.y = o.g > 0 ? c.y : -c.y - S;
      if (own && M.gravity) { this.vy = 0; this.grounded = true; this.slope = c.v * o.g; this.ride = o.m ? o : null; }
      else if (this.vy * o.g < c.v) this.vy = c.v * o.g;   // slides along it
    }
    // blocks that only fill in under or behind that slope do not lift the cube off it
    const filler = o => { if (!on || o === on.o) return !!on && o === on.o; const s = on.o, top = s.g > 0 ? o.y1 <= s.y1 + 0.01 : o.y0 >= s.y0 - 0.01; return top && (s.up > 0 ? o.x0 >= s.x1 - 0.01 : o.x1 <= s.x0 + 0.01); };
    if (!wave) for (const o of objects) {
      if ((o.kind !== 'solid' && o.kind !== 'slope') || !this.touches(o) || filler(o)) continue;
      const tops = o.kind === 'solid' || o.g < 0, unders = o.kind === 'solid' || o.g > 0;   // the flat side of a slope works like a block
      const same = held && o.m === held, v = same ? 0 : o.m ? speed - o.rise / dt : speed;   // as seen from the piece
      if (tops && v <= 1e-6 && (this.grav === 1 || (M.slides && !same)) && this.y >= o.y1 - P.snap) { this.y = o.y1; this.vy = 0; if (this.grav === 1) { this.grounded = true; this.ride = o.m ? o : null; } }
      else if (unders && v >= -1e-6 && (this.grav === -1 || M.slides) && this.y + S <= o.y0 + P.snap) { this.y = o.y0 - S; this.vy = 0; if (this.grav === -1) { this.grounded = true; this.ride = o.m ? o : null; } }
    }
    const gap = wave ? S * (1 - M.core) / 2 : 0;   // the small wave can get closer to the edges
    if (this.y <= this.floor - gap) {
      this.y = this.floor - gap;
      if (this.grav === 1 && this.vy <= 0) this.grounded = true;
      if (this.vy < 0) this.vy = 0;
    } else if (this.y + S >= this.ceil + gap) {
      this.y = this.ceil - S + gap;
      if (this.grav === -1 && this.vy >= 0) this.grounded = true;
      if (this.vy > 0) this.vy = 0;
    }
    // past the end of a slope: thrown on the way it was going
    if (slid && wasGrounded && !this.grounded) { const up = slid * this.grav > 0; this.vy = up ? Math.min(Math.abs(slid) * 0.9, P.jump) * this.grav : slid; this.y += this.vy * dt; }
    if (this.grounded) this.boost = 0;
    if (this.grounded && !wasGrounded && !wave) this.on('land', this, fall);

    // 5. Portals.
    for (const o of objects) if (o.kind === 'portal' && !this.used.has(o.i) && this.touches(o)) {
      this.used.add(o.i); this.enter(TYPES[o.t].mode, o.y); this.on('portal', this, o);
    }

    for (const o of objects) if (o.kind === 'gravity' && !this.used.has(o.i) && this.touches(o)) {
      this.used.add(o.i); const to = TYPES[o.t].grav;
      if (this.grav !== to) { this.grav = to; this.vy *= 0.5; this.grounded = false; this.boost = 0; }
      this.on('gravity', this, o);
    }
    for (const o of objects) if ((o.kind === 'size' || o.kind === 'speed') && !this.used.has(o.i) && this.touches(o)) {
      this.used.add(o.i);
      if (o.kind === 'speed') this.speed = P.speed * SPEEDS[TYPES[o.t].speed][1];
      else { const to = TYPES[o.t].mini ? MINI.size : 1, by = this.size - to; this.y += this.grounded ? (this.grav < 0 ? by : 0) : by / 2; this.size = to; if (this.y < this.floor) this.y = this.floor; if (this.y + to > this.ceil) this.y = this.ceil - to; }
      this.on(o.kind, this, o);
    }

    // ...pads, which work by being touched, and triggers, which work by being passed at any height
    if (this.mode !== 'wave') for (const o of objects) if (o.kind === 'pad' && !this.used.has(o.i) && this.touches(o)) this.usePad(o);
    while (this.nextTrigger < this.triggers.length && this.x >= this.triggers[this.nextTrigger].x) this.on('pulse', this, this.triggers[this.nextTrigger++]);
    while (this.nextCheck < this.checks.length && this.x >= this.checks[this.nextCheck].x) this.on('check', this, this.checks[this.nextCheck++]);

    this.turn(dt);

    // 6. Death and victory.
    const Z = this.size, small = MODES[this.mode].core && MODES[this.mode].core * Z, inner = small || P.inner * Z, cx = this.x + 0.5 - inner / 2, cy = this.y + (Z - inner) / 2;
    for (const o of objects) {
      const core = cx < o.x1 && cx + inner > o.x0 && cy < o.y1 && cy + inner > o.y0;
      const dot = 0.1 * Z, X = this.x + 0.5, Y = this.y + Z / 2;
      if (o.kind === 'solid' && (small && o.beside ? X - dot < o.x1 && X + dot > o.x0 && Y - dot < o.y1 && Y + dot > o.y0 : core)) return this.die('block');
      if (o.kind === 'slope') {   // against slopes the wave counts as a small round dot, so that it can follow them closely
        const r = dot, d = r * Math.hypot(1, o.tan) - r;
        if (small ? this.inSlope(o, X - 0.001, o.g > 0 ? Y - r - d : Y - r, X + 0.001, o.g > 0 ? Y + r : Y + r + d) : this.inSlope(o, cx, cy, cx + inner, cy + inner)) return this.die('block');
      }
      if (o.kind === 'hazard' && (small ? core : this.touches(o))) return this.die('spike');
    }
    // ground spikes: a strip along the bottom of the row (or along the top, when upside down)
    const hit = small ? { x: cx, y: cy, w: inner } : { x: this.x + (1 - Z) / 2, y: this.y, w: Z };
    const pricks = (p, dx = 0, dy = 0) => { const low = p.y + dy + (p.r ? 0.6 : 0); return hit.x < p.x1 + dx + 0.7 && hit.x + hit.w > p.x0 + dx + 0.3 && hit.y < low + 0.4 && hit.y + hit.w > low; };
    for (let row = Math.floor(hit.y); row <= Math.floor(hit.y + hit.w); row++) for (const p of this.pits.get(row) || []) if (pricks(p)) return this.die('spike');
    for (const p of this.pitMovers) { const k = motionShare(p.m, this.x); if (pricks(p, p.m.dx * k, p.m.dy * k)) return this.die('spike'); }
    if (this.y > this.roof && this.ceil === Infinity) return this.die('space');
    if (this.x + 1 >= this.endX) { this.state = 'won'; this.on('win', this); }
  }

  control(c, M, dt) {
    const leave = this.grounded && this.canJump(c.dir), power = this.power;
    const spring = v => Math.max(v * power, this.slope * this.grav + v * power * 0.35) * this.grav;   // from a rising slope it must also outrun the slope
    switch (this.mode) {
      case 'cube':
        if (leave) { this.vy = spring(PHYS.jump); this.jumped(c); }
        break;
      case 'robot':   // a short press hops; holding keeps pushing for up to M.hold seconds
        if (leave) { this.vy = spring(M.jump); this.boost = M.hold; this.boostDir = c.dir; this.jumped(c); }
        else if (this.boost > 0) this.boost = c.dir === this.boostDir ? this.boost - dt : 0;
        break;
      case 'ball':    // each press rolls over to the other side
        if (leave && c.fresh) { this.grav = -this.grav; this.vy = -M.push * this.grav; this.jumped(c, 'flip'); }
        break;
      case 'spider':  // each press jumps straight to the surface opposite
        if (leave && c.fresh) this.teleport(c);
        break;
      case 'swing':   // up: normal gravity and a jump up. down: reversed gravity and a jump down.
        if (c.dir && c.fresh) { const up = c.dir === 'up'; this.grav = up ? 1 : -1; this.vy = (up ? M.jump : -M.jump) * power; this.jumped(c); }
        break;
      case 'ship':    // up and down change the vertical speed; let go and it stays as it is
        if (c.dir && !this.dash) this.vy = Math.max(-M.maxFall, Math.min(M.maxFall, this.vy + (c.dir === 'up' ? 1 : -1) * M.thrust / power * dt));
        break;
      case 'wave':
        this.vy = (c.dir === 'up' ? 1 : c.dir === 'down' ? -1 : 0) * this.speed * (this.mini ? 2 : 1);
    }
  }
  jumped(c, event = 'jump') { this.grounded = false; this.slope = 0; this.dash = false; c.fresh = false; this.on(event, this); }

  teleport(c) {
    const from = this.y, up = this.grav === 1, S = this.size, x = this.x + (1 - S) / 2;
    let to = up ? this.ceil - S : this.floor;
    for (const o of this.near(this.x)) {
      if (o.kind === 'slope' && (o.g < 0) === up) {   // stops against its surface
        const c = this.onSlope(o); if (c && (up ? -c.y >= this.y + S - 0.01 : c.y <= this.y + 0.01)) to = up ? Math.min(to, -c.y - S) : Math.max(to, c.y); continue;
      }
      if ((o.kind !== 'solid' && o.kind !== 'slope') || x >= o.x1 || x + S <= o.x0) continue;
      if (up && o.y0 >= this.y + S - 0.01) to = Math.min(to, o.y0 - S);
      if (!up && o.y1 <= this.y + 0.01) to = Math.max(to, o.y1);
    }
    this.y = this.py = to; this.vy = 0; this.grav = -this.grav;
    this.jumped(c, 'silent'); this.grounded = true;
    this.on('teleport', this, from);
  }

  /* Which way it is pointing. Degrees, clockwise. */
  turn(dt) {
    const ease = (to, k) => { this.angle += (to - this.angle) * Math.min(1, dt * k); }, lean = -Math.atan2(this.slope, this.speed) * 180 / Math.PI;
    if (this.mode === 'cube') {   // spin in the air, settle on the nearest flat side otherwise
      if (this.grounded || this.dash) ease(Math.round((this.angle - lean) / 90) * 90 + lean, 26); else this.angle += PHYS.spin * this.grav * dt;
    } else if (this.mode === 'ball') this.angle += 1000 * this.grav * dt;
    else {
      if (Math.abs(this.angle) > 180) this.angle -= Math.round(this.angle / 360) * 360;
      const tilt = -Math.atan2(this.vy, this.speed) * 180 / Math.PI;
      if (this.slope) return ease(lean, 26);
      ease(this.mode === 'wave' ? tilt : this.mode === 'ship' ? tilt * 0.8 : this.mode === 'swing' ? tilt * 0.35 : 0, this.mode === 'wave' ? 40 : 16);
    }
  }

  touches(o) { const S = this.size, x = this.x + (1 - S) / 2; return x < o.x1 && x + S > o.x0 && this.y < o.y1 && this.y + S > o.y0; }

  /* Yellow: up = normal gravity + boost up,        down = reversed gravity + boost down.
   * Blue:   up = reversed gravity, off at once in an almost straight line,  down = normal gravity, slammed down.
   * Dash:   while right is held, fly straight ahead; gravity stays whichever way it was. */
  useOrb(o, controls) {
    this.used.add(o.i); this.boost = 0;
    if (o.t === 'dash') { this.dash = true; this.vy = 0; controls.rightUsed = true; this.on('orb', this, o, 'right'); return; }
    this.dash = false;
    const up = controls.dir === 'up';
    if (o.t === 'yellow') {
      this.grav = up ? 1 : -1;
      this.vy = (up ? 1 : -1) * MODES[this.mode].boost * this.power;
    } else {
      this.grav = up ? -1 : 1;
      this.vy = MODES[this.mode].maxFall * (up ? 0.72 : -1);
    }
    this.grounded = false; this.slope = 0;
    controls.fresh = false;
    this.on('orb', this, o, controls.dir);
  }

  /* Yellow: thrown away from whichever surface gravity pulls to, about twice as high as a jump.
   * Blue: gravity now pulls away from the side the pad sits on; nothing happens if it already does. */
  usePad(o) {
    const M = MODES[this.mode], blue = o.t === 'pad-blue', away = o.r & 2 ? 1 : -1;
    if (blue && this.grav === away) return;
    this.used.add(o.i);
    if (blue) { this.grav = away; this.vy = -away * M.boost * 0.6 * this.power; }
    else this.vy = this.grav * M.boost * (M.gravity ? 1.43 : 1) * this.power;
    this.grounded = false; this.slope = 0; this.dash = false; this.boost = 0;
    this.on('pad', this, o);
  }

  die(cause) { this.state = 'dead'; this.cause = cause; this.on('die', this); }
}
