/* engine.js: rules of the game. No drawing, no DOM, so it can be tested alone.
 *
 * Units: 1 = one block. x goes right, y goes UP, the ground's surface is y = 0.
 * The cube's position (x, y) is its lower-left corner and it is 1 x 1.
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

/* How each gamemode moves. gravity and maxFall are as in PHYS; `room` is the height of the
 * floor-to-ceiling space its portal opens (none: open sky); `slides` means both the top and the
 * underside of blocks are safe to touch. */
const MODES = {
  cube:   { name: 'Cube',   color: '#2be8bb', gravity: PHYS.gravity, maxFall: 27, boost: PHYS.orbBoost },
  ship:   { name: 'Ship',   color: '#ff5fae', gravity: 0, maxFall: 12, boost: 12, room: 10, slides: true, thrust: 46 },
  wave:   { name: 'Wave',   color: '#35d6ff', gravity: 0, maxFall: 27, boost: 0, room: 10, size: 0.34 },   // size: its hitbox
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

/* Every object type. `box` is the hitbox in the cell at rotation 0: x0, y0, x1, y1.
 * turns: true = quarter turns, 2 = only upright or upside down.
 * back: lives on a second layer, so it can share a square with a block, spike or orb. */
const TYPES = {
  block:  { code: 'b', name: 'Block',       kind: 'solid',  box: [0, 0, 1, 1] },
  slab:   { code: 'h', name: 'Half block',  kind: 'solid',  box: [0, 0.5, 1, 1], turns: true },
  spike:  { code: 's', name: 'Spike',       kind: 'hazard', box: [0.4, 0.3, 0.6, 0.7], turns: true },
  mini:   { code: 'm', name: 'Small spike', kind: 'hazard', box: [0.4, 0.1, 0.6, 0.3], turns: true },
  yellow: { code: 'y', name: 'Yellow orb',  kind: 'orb',    box: [-0.1, -0.1, 1.1, 1.1] },
  blue:   { code: 'u', name: 'Blue orb',    kind: 'orb',    box: [-0.1, -0.1, 1.1, 1.1] },
  dash:   { code: 'd', name: 'Dash orb',    kind: 'orb',    box: [-0.1, -0.1, 1.1, 1.1] },
  'pad-yellow': { code: 'jy', name: 'Yellow pad', kind: 'pad', box: [0.12, 0, 0.88, 0.25], turns: 2 },
  'pad-blue':   { code: 'ju', name: 'Blue pad',   kind: 'pad', box: [0.12, 0, 0.88, 0.25], turns: 2 },
  pit:       { code: 'ks', name: 'Ground spikes: start', kind: 'pit',     box: [0, 0, 1, 1], back: true, turns: 2 },
  'pit-end': { code: 'ke', name: 'Ground spikes: end',   kind: 'pit',     box: [0, 0, 1, 1], back: true },
  chain:     { code: 'ch', name: 'Chain',                kind: 'deco',    box: [0, 0, 1, 1], back: true, turns: true },
  light:     { code: 'cl', name: 'Beat light',           kind: 'deco',    box: [0, 0, 1, 1], back: true, turns: true },
  grass:     { code: 'cg', name: 'Grass',                kind: 'deco',    box: [0, 0, 1, 1], back: true, turns: true },
  pulse:     { code: 'tp', name: 'Pulse trigger',        kind: 'trigger', box: [0, 0, 1, 1], back: true, turns: true },
  // circle: upright spreads out from the cube, upside down closes in on it. diagonal: from the corner it points away from
  circle:    { code: 'tc', name: 'Circle glow: out or in', kind: 'trigger', box: [0, 0, 1, 1], back: true, turns: 2 },
  diagonal:  { code: 'td', name: 'Diagonal glow',        kind: 'trigger', box: [0, 0, 1, 1], back: true, turns: true },
  start:  { code: 'p', name: 'Test start',  kind: 'marker', box: [0, 0, 1, 1] },
  ...Object.fromEntries(Object.entries({ cube: 'gc', ship: 'gs', wave: 'gw', swing: 'gg', ball: 'gb', spider: 'gp', robot: 'gr' })
    .map(([mode, code]) => ['to-' + mode, { code, name: MODES[mode].name + ' portal', kind: 'portal', mode, color: MODES[mode].color, box: [0.2, -1, 0.8, 2] }])),
  // gravity portals: only the way you fall changes, not the gamemode
  'gravity-up':   { code: 'gu', name: 'Reverse gravity portal', kind: 'gravity', grav: -1, color: '#ffd91a', box: [0.2, -1, 0.8, 2] },
  'gravity-down': { code: 'gd', name: 'Normal gravity portal',  kind: 'gravity', grav: 1,  color: '#27c4ff', box: [0.2, -1, 0.8, 2] }
};
/* Portals of both kinds stand three squares tall. */
const isTall = t => TYPES[t].kind === 'portal' || TYPES[t].kind === 'gravity';
const TYPE_BY_CODE = Object.assign(Object.create(null), Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [t.code, k])));

/* The name of the place an object takes up: its square, on its layer. */
const placeOf = o => o.x + ',' + o.y + (TYPES[o.t].back ? '~' : '');

/* Rows of ground spikes. Each start is joined to the next end on the same row (either may come
 * first); one without a partner fills its own square. x0 and x1 are the first and last squares. */
function pitSpans(objects) {
  const list = objects.filter(o => TYPES[o.t].kind === 'pit').sort((a, b) => a.y - b.y || a.x - b.x), spans = [];
  const add = (a, b) => spans.push({ x0: a.x, x1: b.x, y: a.y, r: (a.t === 'pit' ? a : b).r & 2, keys: [placeOf(a), placeOf(b)] });
  let open = null;
  for (const o of list) {
    if (open && open.y === o.y && open.t !== o.t) { add(open, o); open = null; continue; }
    if (open) add(open, open);
    open = o;
  }
  if (open) add(open, open);
  return spans;
}

/* Turn a box clockwise by r quarter turns around the middle of its cell. */
function turnBox(b, r) {
  let [x0, y0, x1, y1] = b;
  for (let i = 0; i < (r & 3); i++) [x0, y0, x1, y1] = [y0, 1 - x1, y1, 1 - x0];
  return [x0, y0, x1, y1];
}

/* ---------- Level codes: the text the editor copies and js/levels.js stores ----------
 * FD1|name|theme|song|b 12,0 13,0|s 20,0 21,0,2|...
 * Each group is a type code, then x,y or x,y,rotation for every object. */
function encodeLevel(level) {
  const groups = {};
  for (const o of level.objects) {
    (groups[TYPES[o.t].code] ||= []).push(o.r ? `${o.x},${o.y},${o.r}` : `${o.x},${o.y}`);
  }
  const head = ['FD1', encodeURIComponent(level.name || 'Untitled'), level.theme || 'sunburst', level.song || 0];
  return head.concat(Object.entries(groups).map(([c, list]) => c + ' ' + list.join(' '))).join('|');
}

function decodeLevel(text) {
  const parts = String(text).trim().split('|');
  if (parts[0] !== 'FD1' || parts.length < 4) throw new Error('That is not a Flipdash level.');
  let name = 'Untitled';
  try { name = decodeURIComponent(parts[1]).slice(0, 40) || name; } catch (e) { /* keep the fallback */ }
  const cells = new Map();
  for (const group of parts.slice(4)) {
    const [code, ...items] = group.trim().split(/\s+/);
    const t = TYPE_BY_CODE[code];
    if (!t) continue;
    for (const item of items) {
      const [x, y, r = 0] = item.split(',').map(Number);
      if (![x, y, r].every(Number.isInteger) || x < 0 || y < 0 || x > 9999 || y > 99) continue;
      const o = { t, x, y, r: r & (TYPES[t].turns === 2 ? 2 : 3) };
      cells.set(placeOf(o), o);
    }
  }
  return { name, theme: /^[a-z]+$/.test(parts[2]) ? parts[2] : 'sunburst', song: Math.max(0, Number(parts[3]) | 0), objects: [...cells.values()] };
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
  /* opts.start: {x, y} to begin somewhere else (used by the editor's Test start marker)
   * opts.flipJump: which direction jumps while gravity is reversed: 'down' (the default,
   * off the ceiling), 'up' or 'both'. On the ground it is always 'up'. */
  constructor(level, opts = {}) {
    this.level = level;
    this.on = opts.on || (() => {});
    this.flipJump = opts.flipJump || 'down';
    this.columns = new Map();
    let far = 0, high = 0;
    this.objects = level.objects.filter(o => o.t !== 'start').map((o, i) => {
      const b = turnBox(TYPES[o.t].box, o.r);
      const item = { t: o.t, kind: TYPES[o.t].kind, x: o.x, y: o.y, r: o.r, i, x0: o.x + b[0], y0: o.y + b[1], x1: o.x + b[2], y1: o.y + b[3] };
      if (!['pit', 'deco', 'trigger'].includes(item.kind)) {   // the rest can touch the cube
        if (!this.columns.has(o.x)) this.columns.set(o.x, []);
        this.columns.get(o.x).push(item);
      }
      far = Math.max(far, o.x + 1); high = Math.max(high, o.y + 1);
      return item;
    });
    this.endX = Math.max(far + 9, 24);
    this.roof = high + PHYS.headroom;
    const s = opts.start || { x: 0, y: 0 };
    this.startX = s.x;
    this.pits = new Map();    // row -> its stretches of ground spikes
    for (const p of pitSpans(level.objects)) { if (!this.pits.has(p.y)) this.pits.set(p.y, []); this.pits.get(p.y).push(p); }
    this.triggers = this.objects.filter(o => o.kind === 'trigger' && o.x >= s.x).sort((a, b) => a.x - b.x);
    this.nextTrigger = 0;
    this.x = this.px = s.x; this.y = this.py = s.y;
    this.vy = 0;
    this.grav = 1;            // 1 pulls down, -1 pulls up
    this.grounded = s.y === 0;
    this.angle = this.pangle = 0;
    this.used = new Set();    // orbs already spent in this run
    this.time = 0;
    this.state = 'run';       // 'run', 'dead' or 'won'
    this.dash = false;        // flying straight ahead from a dash orb
    this.boost = 0;           // seconds a robot can still push its jump higher
    this.mode = 'cube'; this.floor = 0; this.ceil = Infinity;
    // starting part-way: be in the gamemode of the last portal before that point
    const before = this.objects.filter(o => o.kind === 'portal' && o.x <= s.x && s.x > 0).sort((a, b) => a.x - b.x).pop();
    const pull = this.objects.filter(o => o.kind === 'gravity' && o.x <= s.x && s.x > 0).sort((a, b) => a.x - b.x).pop();
    if (pull) this.used.add(pull.i);
    if (before) { this.used.add(before.i); this.enter(TYPES[before.t].mode, before.y); this.grounded = s.y === this.floor; }
    if (pull && TYPES[pull.t].grav === -1) { this.grav = -1; this.grounded = false; }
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
    this.x += P.speed * dt;
    this.y += this.vy * dt;

    // 4. Land on things, or crash into them.
    const wasGrounded = this.grounded, fall = Math.abs(this.vy), wave = this.mode === 'wave';
    this.grounded = false;
    const objects = this.near(this.x), v = this.vy;
    if (!wave) for (const o of objects) {
      if (o.kind !== 'solid' || !this.touches(o)) continue;
      if (v <= 0 && (this.grav === 1 || M.slides) && this.y >= o.y1 - P.snap) { this.y = o.y1; this.vy = 0; if (this.grav === 1) this.grounded = true; }
      else if (v >= 0 && (this.grav === -1 || M.slides) && this.y + 1 <= o.y0 + P.snap) { this.y = o.y0 - 1; this.vy = 0; if (this.grav === -1) this.grounded = true; }
    }
    const gap = wave ? (1 - M.size) / 2 : 0;   // the small wave can get closer to the edges
    if (this.y <= this.floor - gap) {
      this.y = this.floor - gap;
      if (this.grav === 1 && this.vy <= 0) this.grounded = true;
      if (this.vy < 0) this.vy = 0;
    } else if (this.y + 1 >= this.ceil + gap) {
      this.y = this.ceil - 1 + gap;
      if (this.grav === -1 && this.vy >= 0) this.grounded = true;
      if (this.vy > 0) this.vy = 0;
    }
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

    // ...pads, which work by being touched, and triggers, which work by being passed at any height
    if (this.mode !== 'wave') for (const o of objects) if (o.kind === 'pad' && !this.used.has(o.i) && this.touches(o)) this.usePad(o);
    while (this.nextTrigger < this.triggers.length && this.x >= this.triggers[this.nextTrigger].x) this.on('pulse', this, this.triggers[this.nextTrigger++]);

    this.turn(dt);

    // 6. Death and victory.
    const small = MODES[this.mode].size, inner = small || P.inner, m = (1 - inner) / 2, cx = this.x + m, cy = this.y + m;
    for (const o of objects) {
      const core = cx < o.x1 && cx + inner > o.x0 && cy < o.y1 && cy + inner > o.y0;
      if (o.kind === 'solid' && core) return this.die('block');
      if (o.kind === 'hazard' && (small ? core : this.touches(o))) return this.die('spike');
    }
    // ground spikes: a strip along the bottom of the row (or along the top, when upside down)
    const hit = small ? { x: cx, y: cy, w: inner } : { x: this.x, y: this.y, w: 1 };
    for (let row = Math.floor(hit.y); row <= Math.floor(hit.y + hit.w); row++) for (const p of this.pits.get(row) || []) {
      const low = p.y + (p.r ? 0.6 : 0);
      if (hit.x < p.x1 + 0.7 && hit.x + hit.w > p.x0 + 0.3 && hit.y < low + 0.4 && hit.y + hit.w > low) return this.die('spike');
    }
    if (this.y > this.roof && this.ceil === Infinity) return this.die('space');
    if (this.x + 1 >= this.endX) { this.state = 'won'; this.on('win', this); }
  }

  control(c, M, dt) {
    const leave = this.grounded && this.canJump(c.dir);
    switch (this.mode) {
      case 'cube':
        if (leave) { this.vy = PHYS.jump * this.grav; this.jumped(c); }
        break;
      case 'robot':   // a short press hops; holding keeps pushing for up to M.hold seconds
        if (leave) { this.vy = M.jump * this.grav; this.boost = M.hold; this.boostDir = c.dir; this.jumped(c); }
        else if (this.boost > 0) this.boost = c.dir === this.boostDir ? this.boost - dt : 0;
        break;
      case 'ball':    // each press rolls over to the other side
        if (leave && c.fresh) { this.grav = -this.grav; this.vy = -M.push * this.grav; this.jumped(c, 'flip'); }
        break;
      case 'spider':  // each press jumps straight to the surface opposite
        if (leave && c.fresh) this.teleport(c);
        break;
      case 'swing':   // up: normal gravity and a jump up. down: reversed gravity and a jump down.
        if (c.dir && c.fresh) { const up = c.dir === 'up'; this.grav = up ? 1 : -1; this.vy = up ? M.jump : -M.jump; this.jumped(c); }
        break;
      case 'ship':    // up and down change the vertical speed; let go and it stays as it is
        if (c.dir && !this.dash) this.vy = Math.max(-M.maxFall, Math.min(M.maxFall, this.vy + (c.dir === 'up' ? 1 : -1) * M.thrust * dt));
        break;
      case 'wave':
        this.vy = c.dir === 'up' ? PHYS.speed : c.dir === 'down' ? -PHYS.speed : 0;
    }
  }
  jumped(c, event = 'jump') { this.grounded = false; this.dash = false; c.fresh = false; this.on(event, this); }

  teleport(c) {
    const from = this.y, up = this.grav === 1;
    let to = up ? this.ceil - 1 : this.floor;
    for (const o of this.near(this.x)) {
      if (o.kind !== 'solid' || this.x >= o.x1 || this.x + 1 <= o.x0) continue;
      if (up && o.y0 >= this.y + 0.99) to = Math.min(to, o.y0 - 1);
      if (!up && o.y1 <= this.y + 0.01) to = Math.max(to, o.y1);
    }
    this.y = this.py = to; this.vy = 0; this.grav = -this.grav;
    this.jumped(c, 'silent'); this.grounded = true;
    this.on('teleport', this, from);
  }

  /* Which way it is pointing. Degrees, clockwise. */
  turn(dt) {
    const ease = (to, k) => { this.angle += (to - this.angle) * Math.min(1, dt * k); };
    if (this.mode === 'cube') {   // spin in the air, settle on the nearest flat side otherwise
      if (this.grounded || this.dash) ease(Math.round(this.angle / 90) * 90, 26); else this.angle += PHYS.spin * this.grav * dt;
    } else if (this.mode === 'ball') this.angle += 1000 * this.grav * dt;
    else {
      if (Math.abs(this.angle) > 180) this.angle -= Math.round(this.angle / 360) * 360;
      const tilt = -Math.atan2(this.vy, PHYS.speed) * 180 / Math.PI;
      ease(this.mode === 'wave' ? tilt : this.mode === 'ship' ? tilt * 0.8 : this.mode === 'swing' ? tilt * 0.35 : 0, this.mode === 'wave' ? 40 : 16);
    }
  }

  touches(o) { return this.x < o.x1 && this.x + 1 > o.x0 && this.y < o.y1 && this.y + 1 > o.y0; }

  /* Yellow: up = normal gravity + boost up,        down = reversed gravity + boost down.
   * Blue:   up = reversed gravity + stop, fall up,  down = normal gravity + stop, fall down.
   * Dash:   while right is held, fly straight ahead; gravity stays whichever way it was. */
  useOrb(o, controls) {
    this.used.add(o.i); this.boost = 0;
    if (o.t === 'dash') { this.dash = true; this.vy = 0; controls.rightUsed = true; this.on('orb', this, o, 'right'); return; }
    this.dash = false;
    const up = controls.dir === 'up';
    if (o.t === 'yellow') {
      this.grav = up ? 1 : -1;
      this.vy = up ? MODES[this.mode].boost : -MODES[this.mode].boost;
    } else {
      this.grav = up ? -1 : 1;
      this.vy = 0;
    }
    this.grounded = false;
    controls.fresh = false;
    this.on('orb', this, o, controls.dir);
  }

  /* Yellow: thrown away from whichever surface gravity pulls to, about twice as high as a jump.
   * Blue: gravity now pulls away from the side the pad sits on; nothing happens if it already does. */
  usePad(o) {
    const M = MODES[this.mode], blue = o.t === 'pad-blue', away = o.r & 2 ? 1 : -1;
    if (blue && this.grav === away) return;
    this.used.add(o.i);
    if (blue) { this.grav = away; this.vy = -away * M.boost * 0.6; }
    else this.vy = this.grav * M.boost * (M.gravity ? 1.43 : 1);
    this.grounded = false; this.dash = false; this.boost = 0;
    this.on('pad', this, o);
  }

  die(cause) { this.state = 'dead'; this.cause = cause; this.on('die', this); }
}
