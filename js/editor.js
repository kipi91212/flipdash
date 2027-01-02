/* editor.js: the level editor. app.js calls open(), frame() and close(). */

/* The tabs above the pieces, and the kinds each one holds. */
const PIECE_TABS = [['Blocks', ['solid', 'slope', 'hazard', 'pit', 'back']], ['Orbs', ['orb', 'pad']], ['Portals', ['portal', 'gravity', 'size', 'speed']], ['Triggers', ['trigger']], ['More', ['coin', 'deco', 'check', 'marker']]];
const tabOf = t => PIECE_TABS.findIndex(([, kinds]) => kinds.includes(t === 'shade' ? 'back' : TYPES[t].kind));
/* Does a piece have choices with a panel of their own? A portal's free mode is beside the designs instead. */
const hasPanel = o => !!TYPES[o.t].props && TYPES[o.t].kind !== 'portal';

/* What a test start can set: its prop, a name and the choices besides "Auto", which follows the portals before it. */
const START_CHOICES = [['M', 'Gamemode', Object.entries(MODES).map(([k, m]) => [k, m.name])], ['S', 'Size', [['0', 'Normal'], ['1', 'Mini']]], ['V', 'Speed', SPEEDS.map(([name], i) => [String(i), name])], ['U', 'Gravity', [['1', 'Normal'], ['-1', 'Reversed']]]];

const Editor = {
  MIN_Y: -DEPTH, MAX_Y: 60, MAX_X: 9999, MAX_OBJECTS: 20000,
  id: null, meta: null,
  cells: new Map(),            // placeOf(o) -> { t, x, y, r }: one object per square on each of two layers
  undoList: [], redoList: [], tx: null,
  tool: 'build', brush: 'block', turns: {},   // turns: the rotation last used for each type
  props: {},                   // the extra choices last used for each type that has them
  grab: null,                  // the arrow being dragged
  view: { x: -2, y: 0, cell: 40 },
  selected: new Set(), marquee: null, drag: null, hover: null,
  pointers: new Map(), pinch: null, stroke: null,
  trace: [],                   // the path of the last playtest
  tab: 0,
  wave: { on: false, gap: 2, fill: false },   // the wave path maker
  look: '',                    // the design new blocks get
  free: false,                 // whether new portals open free mode
  lastStart: null,             // the test start used last: its place, or '' for the beginning
  dirty: true, saveTimer: 0,

  /* ---------- Opening, saving ---------- */
  open(record, keepView) {
    const level = decodeLevel(record.code);
    this.id = record.id; this.record = record;
    this.meta = { name: record.name, theme: level.theme, song: level.song, scene: level.scene, bare: level.bare, shot: level.shot }; this.paths = level.paths; this.mark = null; this.tracer = null;
    this.cells = new Map(level.objects.map(o => [placeOf(o), o]));
    if (!keepView) {
      this.undoList = []; this.redoList = []; this.trace = []; this.lastStart = null; this.selected.clear();
      this.view = { x: -2, y: 0, cell: innerWidth < 600 ? 34 : 44 };
      this.setTool('build');
    }
    this.pointers.clear(); this.stroke = this.pinch = this.drag = this.marquee = this.hover = this.grab = null;
    this.refresh();
    if (!Songs.ready(level.song)) Songs.load(level.song.id).catch(() => {});   // so that it is there when wanted
  },
  level() { return { ...this.meta, paths: this.paths, objects: [...this.cells.values()] }; },
  save() {
    clearTimeout(this.saveTimer); this.saveTimer = 0;
    if (!this.id) return;
    Object.assign(this.record, { name: this.meta.name, code: encodeLevel(this.level()) });
    if (!Store.saveLevel(this.record)) App.toast('This level could not be saved in this browser. Download it to keep it.');
  },
  close() { this.playMusic(false); if (this.saveTimer) this.save(); this.id = null; },

  /* ---------- Music ----------
   * Plays the song from the left edge of the screen, as it will sound when the cube gets there.
   * `playing` is the song now sounding, so if anything else stops or replaces it, this ends too. */
  playing: null,
  playMusic(on) {
    if (!on && !this.playing) { this.wanted = false; return; }
    this.wanted = on;
    if (on && !Songs.ready(this.meta.song)) {
      const id = this.meta.song.id; App.toast('Getting the song ready');
      Songs.load(id).then(() => { if (this.wanted && this.id && this.meta.song.id === id && App.screen === 'edit') this.playMusic(true); }, e => App.toast(e.message));
      return;
    }
    if (this.playing && Sound.run === this.playing) Sound.stop(0.05);
    this.playing = null;
    if (on) {
      const x = Math.max(0, this.view.x + 1);
      this.follow = true;
      Sound.unlock(); Sound.start(this.meta.song, x < this.endX ? this.pace.time(x) : 0); this.playing = Sound.run;
      if (!this.playing) App.toast('Sound is not available in this browser.');
      else if (!Sound.music) App.toast('Music is turned down to 0 in Settings.');
      if (x >= this.endX) this.view.x = -1;
    }
    this.musicUi();
  },
  musicUi() { const b = $('e-music'), on = !!this.playing; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Stop music' : 'Play music'); b.querySelector('use').setAttribute('href', on ? '#i-stop' : '#i-music'); this.dirty = true; },
  /* Where the cube's left side would be at this moment of the song. */
  head() {
    if (this.playing && Sound.run !== this.playing) { this.playing = null; this.musicUi(); }
    if (!this.playing) return null;
    const x = Math.max(0, this.pace.x(Sound.position()));
    if (x > this.endX) { this.playMusic(false); return null; }
    return x;
  },
  /* A line for each beat: where the cube's middle is on the beat. Orange starts a bar, yellow is a
   * beat (or one you marked yourself) and green is halfway between two. The last ones passed shine. */
  beats(head) {
    if (Store.settings.beats === false) return;
    const R = App.R, g = R.ctx, P = this.pace, b = songBeats(this.meta.song), bottom = R.sy(0), close = !b.marks && 30 / b.bpm * PHYS.speed * R.s < 24 * R.dpr, now = head == null ? 0 : P.time(head);
    for (const [t, kind] of beatsBetween(b, P.time(R.x0 - 1), P.time(R.x1))) {
      if (kind === 2 && close) continue;
      const since = head == null ? 9 : now - t, lit = since >= 0 && !calmMotion.matches ? Math.max(0, 1 - since * 3) : 0, w = ([2.5, 2, 1.2][kind] + lit * 3) * R.dpr;
      g.globalAlpha = Math.min(1, [0.95, 0.7, 0.5][kind] + lit); g.fillStyle = ['#ff9a1f', '#ffe14a', '#4dff88'][kind];
      g.fillRect(R.sx(P.x(t) + 0.5) - w / 2, 0, w, bottom);
    }
    g.globalAlpha = 1;
  },

  /* After any change: rebuild what is drawn and save shortly after. */
  changed() { this.refresh(); clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.save(), 500); },
  refresh() {
    this.cols = Renderer.index([...this.cells.values()]); this.pace = new Pace([...this.cells.values()]);
    this.far = 0; this.deep = false; for (const o of this.cells.values()) if (o.y < 0) { this.deep = true; break; }
    for (const o of this.cells.values()) if (o.t !== 'start') this.far = Math.max(this.far, o.x + footprint(o).w);
    this.endX = Math.max(this.far + 9, 24);
    // the floor and ceiling each portal opens, up to the next portal
    const portals = [...this.cells.values()].filter(o => TYPES[o.t].kind === 'portal').sort((a, b) => a.x - b.x);
    this.rooms = portals.map((o, i) => ({ x0: o.x, x1: portals[i + 1]?.x ?? this.endX, color: MODES[TYPES[o.t].mode].color, ...(o.f === '1' ? null : roomFor(TYPES[o.t].mode, o.y)) })).filter(o => o.ceil);
    this.colours = [...this.cells.values()].filter(o => o.t === 'color').sort((a, b) => a.x - b.x || a.y - b.y);
    $('e-name').firstElementChild.textContent = this.meta.name;
    $('e-undo').disabled = !this.undoList.length; $('e-redo').disabled = !this.redoList.length;
    for (const k of this.selected) if (!this.cells.has(k)) this.selected.delete(k);
    this.selUi(); this.scrubUi(); this.retrace();
  },

  /* ---------- Changes, with undo ---------- */
  begin() { this.tx = new Map(); },
  /* Set or clear (obj = null) a square. `back`: which layer to clear, as in TYPES. */
  put(x, y, obj, back) {
    if (x < 0 || y < this.MIN_Y || x > this.MAX_X || y > this.MAX_Y) return false;
    const same = (a, b) => a.t === b.t && a.r === b.r && a.m === b.m && a.k === b.k && Object.keys(PROPS).every(k => a[k] === b[k]);
    const key = obj ? placeOf({ t: obj.t, x, y }) : x + ',' + y + '~'.repeat(back || 0), was = this.cells.get(key) || null;
    if (!obj && !was) return false;
    if (obj && was && same(was, obj)) return false;
    if (obj && !was && this.cells.size >= this.MAX_OBJECTS) { App.toast('This level is full.'); return false; }
    if (!this.tx.has(key)) this.tx.set(key, was);
    if (obj) this.cells.set(key, { ...obj, x, y }); else this.cells.delete(key);
    return true;
  },
  commit() {
    const tx = this.tx; this.tx = null;
    if (!tx || !tx.size) return;
    this.undoList.push([...tx].map(([k, before]) => [k, before, k === 'paths' ? this.paths : this.cells.get(k) || null]));
    if (this.undoList.length > 200) this.undoList.shift();
    this.redoList = [];
    this.changed();
  },
  restore(k, o) { if (k === 'paths') { this.paths = o; this.mark = null; } else if (o) this.cells.set(k, o); else this.cells.delete(k); },
  revert() { if (!this.tx) return; for (const [k, before] of this.tx) this.restore(k, before); this.tx = null; this.refresh(); },
  undo() { const e = this.undoList.pop(); if (!e) return; Sound.fx('undo'); for (const [k, before] of e) this.restore(k, before); this.redoList.push(e); this.selected.clear(); this.changed(); },
  redo() { const e = this.redoList.pop(); if (!e) return; Sound.fx('redo'); for (const [k, , after] of e) this.restore(k, after); this.undoList.push(e); this.selected.clear(); this.changed(); },

  remove(o) { return this.put(o.x, o.y, null, TYPES[o.t].back); },

  /* The object at a square, the front layer first, then those halfway into it. p: the exact point, if
   * known. Portals can be hit anywhere along their height. */
  hit(x, y, p) {
    const found = this.cells.get(x + ',' + y) || this.cells.get(x + ',' + y + '~'); if (found) return found;
    const q = p || { x: x + 0.5, y: y + 0.5 };
    for (const i of [0, -1]) for (const j of [-0.5, 0.5, -1, -1.5]) {   // blocks half a square higher, and the rest of a long slope
      const o = this.cells.get((x + i) + ',' + (y + j)); if (!o || !['solid', 'slope'].includes(TYPES[o.t].kind)) continue;
      const { w, h } = footprint(o); if (q.x >= o.x && q.x < o.x + w && q.y >= o.y && q.y < o.y + h) return o;
    }
    const wide = this.cells.get((x - 1) + ',' + y); if (wide && footprint(wide).w > 1) return wide;
    for (const i of [0, -0.5, 0.5]) for (const j of [0, -0.5, 0.5]) {
      const o = (i || j) && this.cells.get((x + i) + ',' + (y + j) + '~');
      if (o && (!p || (p.x >= o.x && p.x < o.x + 1 && p.y >= o.y && p.y < o.y + 1))) return o;
    }
    const tall = [1, -1].map(d => this.cells.get(x + ',' + (y + d))).find(o => o && isTall(o.t)); if (tall) return tall;
    for (const i of [0, -0.5, 0.5]) for (const j of [0, -0.5, 0.5]) {   // background blocks last, since they are behind everything
      const o = this.cells.get((x + i) + ',' + (y + j) + '~~'); if (o && (!p || (p.x >= o.x && p.x < o.x + 1 && p.y >= o.y && p.y < o.y + 1))) return o;
    }
  },
  /* What a click with the Build tool selects: whatever is there, except that pieces can be put in front of background blocks. */
  reach(x, y, p) { const o = this.hit(x, y, p); return o && (o.t !== 'shade' || this.brush === 'shade') ? o : null; },
  /* Why these pieces cannot be added to the level or put where they are now, or nothing. */
  refused(list, without = () => false) {
    const rest = [...this.cells.values()].filter(o => !without(o));
    if (list.some(o => o.t === 'start' && [...rest, ...list].some(q => q.t === 'start' && q !== o && Math.abs(q.x - o.x) < START_GAP))) return `Test starts have to be at least ${START_GAP} blocks apart.`;
    if (list.some(o => o.t === 'coin') && [...rest, ...list].filter(o => o.t === 'coin').length > COINS) return `A level can have ${COINS} coins.`;
  },

  paint(x, y, p) {
    if (this.stroke.mode === 'erase') {
      const o = this.hit(x, y, p); if (o && this.remove(o)) { Sound.fx('erase'); this.refresh(); } return;
    }
    const pit = TYPES[this.brush].kind === 'pit', single = this.brush === 'start' || this.brush === 'coin';
    if (this.brush === 'start' && y < 0) return;   // the ground is solid
    if (single) {   // one for each click
      if (this.stroke.once) return; this.stroke.once = true;
      const no = this.refused([{ t: this.brush, x, y }], o => o.t === this.brush && o.x === x && o.y === y); if (no) { Sound.fx('nope'); return App.toast(no); }
    }
    if (x >= 0 && y >= this.MIN_Y && x <= this.MAX_X && y <= this.MAX_Y && !(pit && this.stroke.done)) this.stroke.last = placeOf({ t: this.brush, x, y });
    if (pit && this.stroke.done) return;   // one marker for each click, however far the pointer moves
    if (this.put(x, y, this.fresh(this.brush))) { this.stroke.done = pit; Sound.fx('place'); this.refresh(); }
  },

  /* A new piece of a type, with the rotation and choices last used. */
  fresh(t) { return { t, r: this.turns[t] || 0, ...TYPES[t].props, ...this.props[t], ...(TYPES[t].props?.f && { f: this.free ? '1' : '0' }), ...(this.look && canStyle(t) ? { k: this.look } : {}) }; },

  /* ---------- Selection ---------- */
  picked() { return [...this.selected].map(k => this.cells.get(k)); },
  /* How far one step goes: half a square, if everything selected can sit there. */
  grid() { return this.selected.size && this.picked().every(o => TYPES[o.t].half) ? 0.5 : 1; },
  /* The whole squares around what is selected. */
  bounds() {
    let a = Infinity, b = Infinity, c = -1, d = -1;
    for (const k of this.selected) { const o = this.cells.get(k), { w, h } = footprint(o); a = Math.min(a, o.x); b = Math.min(b, o.y); c = Math.max(c, o.x + w - 1); d = Math.max(d, o.y + h - 1); }
    return { x0: Math.floor(a), y0: Math.floor(b), x1: Math.ceil(c), y1: Math.ceil(d) };
  },
  /* Lift the selected objects and put each down again where place(o, bounds) says. */
  relocate(place, keepOriginals) {
    if (this.tx) return;   // the pointer is still drawing
    if (!this.selected.size) return;
    const list = [...this.selected].map(k => this.cells.get(k)), b = this.bounds();
    let moved = list.map(o => ({ ...o, ...place(o, b) }));
    if (keepOriginals) { moved = moved.filter(o => o.t !== 'start'); let room = COINS - [...this.cells.values()].filter(o => o.t === 'coin').length; moved = moved.filter(o => o.t !== 'coin' || room-- > 0); if (!moved.length) { Sound.fx('nope'); return App.toast(this.refused(list.map(o => ({ ...o }))) || 'These cannot be duplicated.'); } }
    if (moved.some(o => o.x < 0 || o.y < (o.t === 'start' ? 0 : this.MIN_Y) || o.x > this.MAX_X || o.y > this.MAX_Y)) { Sound.fx('nope'); return App.toast('That would go outside the level.'); }
    if (moved.some(o => !TYPES[o.t].half && !Number.isInteger(o.x))) { Sound.fx('nope'); return App.toast('Pieces between squares cannot be rotated together.'); }
    const no = !keepOriginals && this.refused(moved, o => list.includes(o)); if (no) { Sound.fx('nope'); return App.toast(no); }
    this.begin();
    if (!keepOriginals) for (const o of list) this.remove(o);
    this.selected.clear();
    for (const o of moved) { this.put(o.x, o.y, o); this.selected.add(placeOf(o)); }
    this.commit(); this.refresh();
  },
  selection(action) {
    if (action === 'copy') { const w = this.bounds(); this.relocate(o => this.shifted(o, w.x1 - w.x0 + 1, 0), true); Sound.fx('copy'); }
    if (action === 'turn') this.spin(1);
    if (action === 'move') return this.addMotion();
    if (action === 'trash') { Sound.fx('erase'); this.begin(); for (const k of [...this.selected]) { this.remove(this.cells.get(k)); } this.selected.clear(); this.commit(); }
  },
  /* A piece moved along takes the timing of its movement with it. */
  shifted(o, dx, dy) {
    const m = motion(o.m), to = { x: o.x + dx, y: o.y + dy };
    if (m && dx) { const s = m.s + dx, e = m.e + dx; to.m = motionText({ ...m, s: Math.max(-99, s), e: Math.max(-98, e) }); }
    return to;
  },
  /* Rotate what is selected, or else the piece about to be placed. dir: 1 right (clockwise), -1 left. */
  spin(dir) {
    const list = [...this.selected].map(k => this.cells.get(k));
    if (!list.length) {
      const t = this.brush === 'pit-end' ? 'pit' : this.brush;
      if (this.tool === 'build') { Sound.fx('turn'); this.turns[t] = this.turned(t, this.turns[t] || 0, dir); this.paletteUi(); this.dirty = true; }
      return;
    }
    this.hover = null; Sound.fx('turn');
    if (list.length > 1) return this.relocate((o, b) => ({ x: b.x0 + (dir > 0 ? o.y - b.y0 : b.y1 - o.y - footprint(o).h + 1), y: b.y0 + (dir > 0 ? b.x1 - o.x - footprint(o).w + 1 : o.x - b.x0), r: this.turned(o.t, o.r, dir) }));
    // a row of ground spikes takes its direction from its start, so rotating the end rotates that
    let o = list[0];
    if (o.t === 'pit-end') o = this.cells.get(pitSpans([...this.cells.values()]).find(p => p.keys.includes(placeOf(o))).keys.find(k => this.cells.get(k).t === 'pit'));
    if (!o || !TYPES[o.t].turns || this.tx) return;
    const r = this.turned(o.t, o.r, dir);
    this.begin(); this.put(o.x, o.y, { ...o, r }); this.commit();
    if (this.tool === 'build') { this.turns[o.t] = r; this.paletteUi(); }   // the next one matches
  },
  /* Move what is selected one square (or half), hopping over any squares that are already taken. */
  step(dx, dy) {
    const list = this.picked(), by = this.grid();
    if (!list.length) return;
    dx *= by; dy *= by;
    const inside = n => list.every(o => { const x = o.x + dx * n, y = o.y + dy * n; return x >= 0 && y >= (o.t === 'start' ? 0 : this.MIN_Y) && x <= this.MAX_X && y <= this.MAX_Y; });
    const free = n => list.every(o => { const k = placeOf({ t: o.t, x: o.x + dx * n, y: o.y + dy * n }); return !this.cells.has(k) || this.selected.has(k); });
    let n = 1; while (inside(n) && !free(n)) n++;
    this.hover = null;
    if (!inside(n)) { Sound.fx('nope'); return n > 1 ? App.toast('There is no free square that way.') : undefined; }
    Sound.fx('step');
    this.nudge(dx * n, dy * n);
    // keep it in view
    const b = this.bounds(), v = this.view, across = App.R.cssW / v.cell, up = (this.base() - $('zoom').offsetTop) / v.cell;
    v.x = Math.min(Math.max(v.x, b.x1 + 2 - across), b.x0 - 1); v.y = Math.min(Math.max(v.y, b.y1 + 2 - up), Math.max(this.MIN_Y, b.y0 - (b.y0 > 0 ? 1 : 0))); this.clampView();
  },
  nudge(dx, dy) { this.relocate(o => this.shifted(o, dx, dy)); },

  /* ---------- Choices and movement ----------
   * The selected pieces that have something to adjust: a colour or effect trigger, a test start, or a
   * movement. `span`: it is the piece's own choices, not its movement. */
  tuned() {
    const list = this.picked(), first = list.find(hasPanel) || list.find(o => motion(o.m)); if (!first) return null;
    const span = hasPanel(first);
    return { span, first, list: list.filter(o => span ? o.t === first.t : motion(o.m)) };
  },
  /* Change them. While something is dragged (`live`) it is one change to undo; commit() ends it. */
  tune(change, live) {
    const u = this.tuned(); if (!u) return;
    if (!this.tx) this.begin(); else if (!live) return;
    for (const o of u.span ? u.list : this.withPartners(u.list)) {
      if (u.span) { const n = { ...o, ...change }; this.put(o.x, o.y, n); this.props[o.t] = Object.fromEntries(Object.keys(TYPES[o.t].props).map(k => [k, n[k]])); if ('r' in change) this.turns[o.t] = n.r; }
      else this.put(o.x, o.y, { ...o, m: motionText({ ...motion(o.m || u.first.m), ...change }) });
    }
    if (live) this.refresh(); else this.commit();
    if (u.span && 'r' in change) this.paletteUi();
  },
  /* Both ends of a row of ground spikes always move together. */
  withPartners(list) {
    const all = new Set(list.map(placeOf));
    if (list.some(o => TYPES[o.t].kind === 'pit')) for (const p of pitSpans([...this.cells.values()])) if (p.keys.some(k => all.has(k))) p.keys.forEach(k => all.add(k));
    return [...all].map(k => this.cells.get(k));
  },
  addMotion() {
    const list = this.withPartners(this.picked().filter(o => canMove(o.t))); if (!list.length || this.tx) return;
    const b = this.bounds(), s = Math.max(0, b.x0 - 8), had = list.find(o => motion(o.m));
    const m = had ? had.m : motionText({ s, e: Math.max(s + 4, b.x0 - 3), dx: 0, dy: 3, f: 1, c: 0 });
    this.begin(); for (const o of list) this.put(o.x, o.y, { ...o, m }); this.commit(); Sound.fx('select');
  },
  dropMotion() {
    const list = this.withPartners(this.picked()).filter(o => o.m); if (this.tx) return;
    this.begin(); for (const { m, ...o } of list) this.put(o.x, o.y, o); this.commit(); Sound.fx('erase');
  },
  /* Everything that moves exactly like the first selected piece. */
  family() { const m = this.tuned()?.first.m; return m ? [...this.cells].filter(([, o]) => o.m === m).map(([k]) => k) : []; },
  pickFamily() { const keys = this.family(); this.setTool('select'); this.selected = new Set(keys); Sound.fx('select'); this.selUi(); this.dirty = true; },
  tuneUi() {
    const u = this.tuned(), show = (id, on) => { $(id).hidden = !on; }, set = (id, v) => { const i = $(id); if (document.activeElement !== i || i.tagName === 'SELECT') i.value = v; };
    show('props', u && u.first.t !== 'effect'); show('fx', u?.first.t === 'effect'); if (!u) { show('picker', false); return; }
    const o = u.first, color = o.t === 'color', m = !u.span && motion(o.m);
    if (o.t === 'effect') this.effectUi(o);
    for (const [k] of START_CHOICES) { show('m-' + k + '-l', o.t === 'start'); if (o.t === 'start') set('m-' + k, o[k]); }
    show('m-color', color); for (const k of 'bgo') { show('m-' + k + '-l', color); if (color) $('m-' + k).checked = o[k] === '1'; } show('m-ease-l', m); show('m-cont', m); show('m-off', m);
    if (!color) show('picker', false);
    if (color) {
      $('m-color').firstElementChild.style.background = '#' + o.c;
      const [h, s, v] = hexHsv('#' + o.c), keep = this.hsv; // grey has no hue and black no saturation: remember them
      if (!keep || hsvHex(...keep) !== '#' + o.c) this.hsv = [h, s, v];
      const [H, Q, V] = this.hsv; set('k-h', H); set('k-s', Q * 100); set('k-v', V * 100);
      $('k-s').style.setProperty('--track', `linear-gradient(90deg, ${hsvHex(H, 0, V)}, ${hsvHex(H, 1, V)})`); $('k-v').style.setProperty('--track', `linear-gradient(90deg, #000, ${hsvHex(H, Q, 1)})`);
      for (const b of $('swatches').children) b.setAttribute('aria-pressed', b.dataset.c === o.c);
    }
    if (m) {
      set('m-ease', m.f); $('m-cont').setAttribute('aria-pressed', !!m.c);
      $('m-curve').setAttribute('d', 'M' + Array.from({ length: 33 }, (_, i) => `${(2 + i / 32 * 20).toFixed(1)} ${(18 - EASES[m.f][1](i / 32) * 12).toFixed(1)}`).join('L'));
    }
    const kin = m ? this.family().length : 0, more = kin > u.list.length; show('m-kin', more); if (more) $('m-kin').textContent = `Select all ${kin}`;
  },
  /* The choices of a test start, and the list of effects an effect trigger can have. */
  buildPanels() {
    for (const [k, name, list] of START_CHOICES) {
      const l = el('label', 'chip', name), s = el('select'); l.id = 'm-' + k + '-l'; s.id = 'm-' + k; for (const [v, text] of [['a', 'Auto'], ...list]) s.append(new Option(text, v));
      s.onchange = () => { this.tune({ [k]: s.value }); s.blur(); Sound.fx('select'); }; l.append(s); $('props').append(l);
    }
    for (const k of 'bgo') $('m-' + k).onchange = e => { this.tune({ [k]: e.target.checked ? '1' : '0' }); e.target.blur(); Sound.fx('select'); };
    $('m-free').onchange = e => { this.setFree(e.target.checked); e.target.blur(); };
    const box = $('fx');
    for (const [k, name, first] of EFFECTS) {
      const row = el('div', 'effect'), l = el('label', 'check'), c = el('input'), more = el('div', 'more'); row.dataset.k = k; c.type = 'checkbox'; c.id = 'f-' + k; l.append(c, name);
      c.onchange = () => { this.tune({ [k]: c.checked ? this.lastFx?.[k] ?? first : '-' }); Sound.fx('select'); };
      const slide = (min, max, step, get, put, say) => {   // get: from the slider to the value, put: back
        const r = el('input'), out = el('output'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.setAttribute('aria-label', name);
        r.oninput = () => { const v = get(+r.value); this.tune({ [k]: v }, true); (this.lastFx ||= {})[k] = v; }; r.onchange = () => { this.commit(); r.blur(); };
        more.append(r, out); more.sync = v => { if (document.activeElement !== r) r.value = put(v); out.textContent = say(v); };
      }, same = v => v;
      if (k === 'L') {
        const s = el('select'), z = el('select'); s.setAttribute('aria-label', 'Lens direction'); z.setAttribute('aria-label', 'Circle size'); s.append(new Option('Closes in', 'in'), new Option('Opens up', 'o')); LENSES.forEach(([text], i) => z.append(new Option(text, i))); z.value = 1;
        s.onchange = z.onchange = () => { this.tune({ L: s.value === 'o' ? 'o' : z.value }); s.blur(); z.blur(); Sound.fx('select'); };
        more.append(s, z); more.sync = v => { s.value = v === 'o' ? 'o' : 'in'; z.hidden = v === 'o'; if (v !== 'o') z.value = v; };
      }
      // normal speed is in the middle, and each step to the side is the same share faster or slower
      if (k === 'W') slide(-40, 40, 1, n => { const v = 100 * 5 ** (n / 40); return Math.round(v / (v < 100 ? 5 : 10)) * (v < 100 ? 5 : 10); }, v => Math.log(v / 100) / Math.log(5) * 40, v => v / 100 + '\u00d7');
      if (k === 'Z') slide(50, 200, 5, same, same, v => v / 100 + '\u00d7');
      if (k === 'K') slide(1, 10, 1, same, same, String);
      if (k === 'G') slide(0, 100, 10, same, same, v => v + '%');
      if (k === 'T') slide(-45, 45, 5, same, same, v => v + '\u00b0');
      if (k === 'F') { const i = el('input'); i.type = 'color'; i.setAttribute('aria-label', 'Flash colour'); i.oninput = () => this.tune({ F: i.value.slice(1) }, true); i.onchange = () => this.commit(); more.append(i); more.sync = v => { if (document.activeElement !== i) i.value = '#' + v; }; }
      row.append(l, more); box.append(row);
    }
    box.append(el('small', '', 'An effect stays until another trigger changes it. Drag the arrow to set how long the change takes.'));
    const looks = $('k-look'); for (const [k, name] of Object.entries(DESIGNS)) looks.append(new Option(name, k)); looks.onchange = () => { this.setLook(looks.value); looks.blur(); };
    $('w-fill').checked = this.wave.fill; $('w-fill').onchange = e => { this.wave.fill = e.target.checked; e.target.blur(); Sound.fx('select'); };
    this.buildPathBar();
    const g = $('w-gap'); for (let n = 0.5; n <= 6; n += 0.5) g.append(new Option(n + (n === 1 ? ' block' : ' blocks'), n)); g.value = this.wave.gap;
    g.onchange = () => { this.wave.gap = +g.value; g.blur(); Sound.fx('select'); };
    $('e-wave').onclick = () => { this.wave.on = !this.wave.on; this.waveUi(); if (this.wave.on) App.toast('Test the level as a wave, and a path is built along your flight.'); };
    this.waveUi();
  },
  /* The design of what is selected and of new blocks. */
  setLook(k) {
    this.look = k; const list = this.picked().filter(o => canStyle(o.t)); Sound.fx('select');
    if (list.length && !this.tx) { this.begin(); for (const { k: was, ...o } of list) this.put(o.x, o.y, k ? { ...o, k } : o); this.commit(); }
    this.paletteUi(); this.dirty = true;
  },
  /* Free mode for the portals selected and for new ones. */
  setFree(on) {
    this.free = on; const list = this.picked().filter(o => TYPES[o.t].props?.f); Sound.fx('select');
    if (list.length && !this.tx) { this.begin(); for (const o of list) this.put(o.x, o.y, { ...o, f: on ? '1' : '0' }); this.commit(); }
    this.dirty = true;
  },
  lookUi() {
    const doors = this.picked().filter(o => TYPES[o.t].props?.f), can = doors.length || (this.tool === 'build' && !this.selected.size && TYPES[this.brush].props?.f); $('m-free-l').hidden = !can; if (can) $('m-free').checked = doors.length ? doors[0].f === '1' : this.free;
    const list = this.picked().filter(o => canStyle(o.t)), on = list.length || (this.tool === 'build' && canStyle(this.brush)); $('k-bar').hidden = !on; if (on) $('k-look').value = list.length ? list[0].k || '' : this.look;
  },
  waveUi() { $('w-bar').hidden = !this.wave.on; $('e-wave').setAttribute('aria-pressed', this.wave.on); },
  effectUi(o) {
    for (const row of $('fx').querySelectorAll('.effect')) { const k = row.dataset.k, on = o[k] !== '-', more = row.lastChild; row.querySelector('.check input').checked = on; more.hidden = !on; if (on) more.sync(o[k]); }
  },

  /* ---------- The wave path maker ----------
   * Turns a flight ({ x, y: the wave's middle, mini, floor, ceil } many times a block) into a corridor:
   * a floor that goes level or up or down at 45 degrees (63 for a mini wave) in each column, and a
   * ceiling `gap` above it. The floor is the one whose corridor has the flight closest to its middle, and
   * it may lie half a square off the grid if that fits better. Nothing that is already there is replaced, and
   * stretches where the flight was in a space that narrow already are left as they are. */
  makeWavePath(flight) {
    if (this.tx) return;
    const top = Math.ceil(flight.reduce((m, p) => Math.max(m, p.y), 0)) + 7; flight = flight.map(p => p.ceil === Infinity ? { ...p, ceil: top } : p);   // in free mode there is no ceiling to fill up to
    const { gap, fill } = this.wave, parts = []; let count = 0;
    for (const p of flight) { const last = parts.at(-1)?.at(-1); if (last && p.x > last.x && p.x - last.x < 0.3) parts.at(-1).push(p); else parts.push([p]); }
    // what stands in each column
    const cols = new Map(), tall = o => { const { h } = footprint(o); return TYPES[o.t].kind === 'solid' ? [boxOf(o)[1], boxOf(o)[3]] : [0, h]; };
    const note = o => { const { w } = footprint(o), [a, b] = tall(o); for (let i = 0; i < w; i++) { if (!cols.has(o.x + i)) cols.set(o.x + i, []); cols.get(o.x + i).push({ o, y0: o.y + a, y1: o.y + b }); } };
    for (const o of this.cells.values()) if (!TYPES[o.t].back) note(o);
    const taken = (x, y0, y1) => (cols.get(x) || []).some(q => q.y0 < y1 && q.y1 > y0);
    /* The free space around height y at a point: [bottom, top]. */
    const space = (x, y, p) => {
      let lo = p.floor, hi = p.ceil;
      for (const { o } of cols.get(Math.floor(x)) || []) {
        const kind = TYPES[o.t].kind; if (o.m || (kind !== 'solid' && kind !== 'slope')) continue;
        const b = boxOf(o); let a = o.y + b[1], c = o.y + b[3];
        if (kind === 'slope') { const q = slopeShape(o.t, o.r), run = (q.up > 0 ? x - o.x : o.x + q.w - x) * q.tan; if (q.g > 0) c = a + run; else a = c - run; }
        if ((a + c) / 2 < y) lo = Math.max(lo, c); else hi = Math.min(hi, a);
      }
      return [lo, hi];
    };
    this.begin();
    const lay = (t, x, y, r, p) => {
      if (t === 'block' && y === p.floor - 0.5) { t = 'slab'; r = 2; y = p.floor; }   // the lower half of the lowest square
      const o = { t, r, ...(this.look ? { k: this.look } : {}) }, [a, b] = tall(o); if (y < p.floor || y >= p.ceil || taken(x, y + a, y + b)) return;
      if (this.put(x, y, o)) { note({ ...o, x, y }); count++; }
    };
    const pack = (x, low, high, p) => { for (let y = low - 1; y > p.floor - 1; y--) lay('block', x, y, 0, p); for (let y = high; y < p.ceil; y++) lay('block', x, y, 0, p); };
    for (const part of parts) {
      let q = 0; const at = x => { while (q < part.length - 1 && part[q].x < x) q++; return part[q]; }, first = Math.ceil(part[0].x), last = Math.floor(part.at(-1).x), runs = [];
      const eps = 0.02, there = [];
      for (let x = first; x < last; x++) { const p = at(x + 0.5), [lo, hi] = space(x + 0.5, p.y, p); there.push(hi - lo <= gap + 0.6 ? p : null); }
      for (let i = 0; i < there.length; i++) {
        const p = there[i], x = first + i;
        if (p) { if (fill) { const l = space(x + eps, p.y, p), r = space(x + 1 - eps, p.y, p); pack(x, Math.round(Math.min(l[0], r[0]) * 2) / 2, Math.round(Math.max(l[1], r[1]) * 2) / 2, p); } continue; }
        if (i && !there[i - 1]) runs.at(-1).n++; else runs.push({ a: x, n: 1, joins: i > 0 });
      }
      q = 0;
      for (const run of runs) {
        const lead = run.joins ? 0 : gap < 2 ? 2 : 0, a = run.a + lead, n = run.n - lead; if (n < (run.joins ? 1 : 2)) continue;   // a narrow one leaves some room to line up first
        while (q && part[q].x > a) q--;
        const edge = [], mid = [];
        for (let i = 0; i <= n; i++) { edge.push(at(a + i)); mid.push(i < n ? at(a + i + 0.5) : null); }
        const half = v => Math.round(v * 2) / 2, joint = (x, p) => half(space(x, p.y, p)[0]), from0 = run.joins ? joint(a - eps, edge[0]) : null, to0 = a + n < last ? joint(a + n + eps, edge[n]) : null;
        // the cheapest way to every height, column by column
        const reach = (a - part[0].x) * (part[0].mini ? 2 : 1) + 0.03 + Math.max(0, gap / 2 - 0.3);   // the way in has to be somewhere the wave can get to
        const fit = (off, join) => {
          const H = this.MAX_Y + 1, far = (f, p) => (f + off + gap / 2 - p.y) ** 2, fits = (f, p) => f + off >= p.floor && f + off + gap <= p.ceil, from = [];
          let cost = Array.from({ length: H }, (_, f) => fits(f, edge[0]) && (join ? f + off === from0 : run.joins || Math.abs(f + off + gap / 2 - part[0].y) <= reach) ? far(f, edge[0]) : Infinity);
          for (let i = 0; i < n; i++) {
            const next = new Array(H).fill(Infinity), back = new Array(H).fill(0);
            for (let f = 0; f < H; f++) if (cost[f] < Infinity) for (const d of mid[i].mini ? [0, 2, -2, 1, -1] : [0, 1, -1]) {
              const g = f + d; if (g < 0 || g >= H || !fits(g, edge[i + 1])) continue;
              const c = cost[f] + far(g, edge[i + 1]) + far(f + d / 2, mid[i]) + (mid[i].mini && Math.abs(d) === 1 ? 0.05 : 0); if (c < next[g]) { next[g] = c; back[g] = f; }
            }
            cost = next; from.push(back);
          }
          if (to0 != null) cost = cost.map((c, f) => c + 20 * Math.abs(f + off - to0));
          const least = Math.min(...cost); if (!(least < Infinity)) return { least: Infinity };
          let f = cost.indexOf(least); const F = [f + off]; for (let i = n - 1; i >= 0; i--) F.unshift((f = from[i][f]) + off);
          return { least, F };
        };
        const best = join => { const whole = fit(0, join), halves = fit(0.5, join); return (halves.least < whole.least * 0.8 ? halves : whole).F; }, F = (from0 != null && best(true)) || best(false); if (!F) continue;
        for (let i = 0; i < n; i++) {
          const x = a + i, d = F[i + 1] - F[i], low = Math.min(F[i], F[i + 1]), high = Math.max(F[i], F[i + 1]) + gap, p = mid[i], t = Math.abs(d) < 2 ? 'slope' : d > 0 ? 'steep' : 'steep-b';
          if (d) { lay(t, x, low, Math.abs(d) < 2 && d < 0 ? 1 : 0, p); lay(t, x, low + gap, Math.abs(d) < 2 && d < 0 ? 3 : 2, p); }
          if (fill) pack(x, low, high, p); else for (let j = 0; j < (p.mini ? 2 : 1); j++) { lay('block', x, low - 1 - j, 0, p); lay('block', x, high + j, 0, p); }
        }
      }
    }
    this.selected.clear(); this.commit(); this.refresh();
    App.toast(count ? 'Path built. Fly on past its end to make it longer.' : 'Nothing new to build. Fly further as a wave.');
  },

  setHsv(i, v) { this.hsv = [...this.hsv]; this.hsv[i] = v; this.tune({ c: hsvHex(...this.hsv).slice(1) }, true); },

  /* The ends of arrows that can be dragged, in screen pixels. */
  handles() {
    const u = this.tuned(), R = App.R; if (!u || this.drag) return [];
    if (u.span) { const o = u.first; return o.d == null ? [] : [{ id: 'd', x: R.sx(o.x + 1 + o.d) + 13 * R.dpr, y: R.sy(o.y + 0.5) }]; }
    const m = motion(u.first.m), y = this.railY(), a = R.sx(m.s + 0.5), b = R.sx(m.e + 0.5), c = this.middle(u.list);
    return [{ id: 'e', x: b, y }, { id: 's', x: a, y }, { id: 'v', x: R.sx(c.x + m.dx), y: R.sy(c.y + m.dy) }, { id: 'b', x: (a + b) / 2, y, half: (b - a) / 2 }];
  },
  /* The timeline of a movement runs along the ground at the bottom of the view. */
  railY() { const R = App.R; return (this.base() + Math.min(70, R.cssH * 0.1) / 2) * R.dpr; },
  middle(list) { let a = 1e9, b = 1e9, c = -1, d = -1; for (const o of list) { a = Math.min(a, o.x); b = Math.min(b, o.y); const q = footprint(o); c = Math.max(c, o.x + q.w); d = Math.max(d, o.y + q.h); } return { x: (a + c) / 2, y: (b + d) / 2 }; },
  handleAt(e) {
    this.aim();
    const entry = this.entryAt(e); if (entry) return entry;
    const R = App.R, x = e.clientX * R.dpr, y = e.clientY * R.dpr, reach = (e.pointerType === 'mouse' ? 16 : 26) * R.dpr; let best = null, near = reach;
    for (const h of this.handles()) { const d = h.id === 'b' ? (Math.abs(y - h.y) < reach && Math.abs(x - h.x) < h.half ? reach - 1 : 1e9) : Math.hypot(x - h.x, y - h.y); if (d < near) { near = d; best = h; } }
    return best && { id: best.id, dx: x - best.x, dy: y - best.y, from: this.tuned().first, p: this.at(e) };
  },
  drags(e) {
    const g = this.grab, R = App.R, half = v => Math.round(v * 2) / 2, x = (e.clientX * R.dpr - g.dx - R.ox) / R.s, y = (R.oy - e.clientY * R.dpr + g.dy) / R.s;
    let to;
    if (g.id === 'entry') return this.moveEntry(g, y);
    if (g.id === 'd') to = { d: clamp(half(x - 13 * R.dpr / R.s - g.from.x - 1), 0, 400) };
    else {
      const m = motion(g.from.m);
      if (g.id === 's') to = { s: clamp(half(x - 0.5), -20, m.e - 0.5) };
      if (g.id === 'e') to = { e: clamp(half(x - 0.5), m.s + 0.5, 19999) };
      if (g.id === 'b') { const by = Math.max(-20 - m.s, half(this.at(e).x - g.p.x)); to = { s: m.s + by, e: m.e + by }; }
      if (g.id === 'v') { const c = g.c ||= this.middle(this.tuned().list); to = { dx: clamp(half(x - c.x), -200, 200), dy: clamp(half(y - c.y), -200, 200) }; }
    }
    const key = Object.values(to).join(); if (key === g.key) return;
    if (g.key != null) Sound.fx('notch'); g.key = key; this.tune(to, true);
  },
  selUi() {
    const on = this.tool === 'select', n = this.selected.size;
    $('pieces').hidden = on; $('selbar').hidden = !on;
    $('selcount').textContent = n ? n + (n === 1 ? ' object' : ' objects') : 'Tap or drag a box to select';
    for (const b of $('selbar').querySelectorAll('button')) b.hidden = !n || (b.dataset.sel === 'move' && !this.picked().some(o => canMove(o.t) && !motion(o.m)));
    this.tuneUi(); this.lookUi();
    $('tweak').hidden = on || !n;   // touch screens only: the same actions as the keys
  },

  /* ---------- Tools ---------- */
  setTool(tool) {
    this.tool = tool; if (tool !== 'select') this.selected.clear();
    for (const b of $('tools').children) b.setAttribute('aria-checked', b.dataset.tool === tool);
    this.selUi(); this.paletteUi(); this.dirty = true;
  },
  setBrush(t) { this.brush = t; this.tab = tabOf(t); this.setTool('build'); },
  turned(t, r, dir = 1) { const step = TYPES[t].turns; return step ? (r + Number(step) * dir) & 3 : 0; },
  /* The rotation the next piece gets. The end of a row of ground spikes is shown the same way up as its start. */
  brushTurn(t) { return this.turns[t === 'pit-end' ? 'pit' : t] || 0; },
  paletteUi() {
    const box = $('palette');
    if (!box.children.length) {
      PIECE_TABS.forEach(([name], i) => { const b = el('button', '', name); b.onclick = () => { this.tab = i; this.paletteUi(); Sound.fx('select'); }; $('tabs').append(b); });
      for (const [t, info] of Object.entries(TYPES)) {
        const b = document.createElement('button'); b.className = 'brush'; b.dataset.brush = t; b.title = info.name; b.setAttribute('aria-label', info.name);
        b.append(document.createElement('canvas')); b.onclick = () => this.setBrush(t); box.append(b);
      }
      const b = document.createElement('button'); b.className = 'brush turn'; b.id = 'e-turn'; b.setAttribute('aria-label', 'Rotate piece'); b.title = 'Rotate piece (Q and E)';
      b.innerHTML = '<svg><use href="#i-turn"/></svg>'; b.onclick = () => this.spin(1); box.prepend(b);
    }
    [...$('tabs').children].forEach((b, i) => b.setAttribute('aria-pressed', i === this.tab));
    for (const b of box.querySelectorAll('[data-brush]')) { b.hidden = tabOf(b.dataset.brush) !== this.tab; if (b.hidden) continue; b.setAttribute('aria-pressed', this.tool === 'build' && b.dataset.brush === this.brush); App.R.icon(b.firstChild, b.dataset.brush, this.brushTurn(b.dataset.brush), this.props[b.dataset.brush], this.look); }
    $('e-turn').disabled = !TYPES[this.brush].turns && this.brush !== 'pit-end' && !this.selected.size;
  },

  /* ---------- View ---------- */
  aim() { App.R.look(this.view.x, this.view.y, this.view.cell, 0, this.base()); },
  base() { return App.R.cssH - $('botbar').offsetHeight - $('pathbar').offsetHeight - Math.min(70, App.R.cssH * 0.1); },
  at(e) { const R = App.R; this.aim(); return { x: (e.clientX * R.dpr - R.ox) / R.s, y: (R.oy - e.clientY * R.dpr) / R.s }; },
  clampView() { const v = this.view; v.x = clamp(v.x, -4, Math.max(40, this.far + 60)); v.y = clamp(v.y, this.MIN_Y, this.MAX_Y); this.dirty = true; this.scrubUi(); },
  pan(dx, dy) { this.follow = false; this.view.x -= dx / this.view.cell; this.view.y += dy / this.view.cell; this.clampView(); },
  zoom(factor, cx = App.R.cssW / 2, cy = App.R.cssH / 2) {
    const p = this.at({ clientX: cx, clientY: cy }), v = this.view;
    v.cell = clamp(v.cell * factor, 14, 96);
    const q = this.at({ clientX: cx, clientY: cy });
    v.x += p.x - q.x; v.y += p.y - q.y; this.clampView();
  },
  scrubUi() { const s = $('e-pos'); s.max = Math.max(40, this.far + 30); if (document.activeElement !== s || !this.scrubbing) s.value = this.view.x + 2; },

  /* ---------- Pointer input ---------- */
  down(e) {
    if (this.slide) return;   // busy in the path bar
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {   // a second finger: cancel what the first one started, then pinch and pan
      this.revert(); this.stroke = this.marquee = this.drag = this.grab = null; this.pinch = this.grip(); return;
    }
    if (this.pointers.size > 2) return;
    const p = this.at(e), cx = Math.floor(p.x), cy = Math.floor(p.y), target = this.hit(cx, cy, p), key = target ? placeOf(target) : '';
    if (e.button === 0 && (e.ctrlKey || e.metaKey)) { if (this.mark) { this.mark = null; this.pathUi(); } this.begin(); this.stroke = { mode: 'erase', x: cx, y: cy }; this.paint(cx, cy, p); return; }   // Ctrl deletes, with any tool
    if (e.button === 1 || (e.button === 2 && this.tool !== 'build') || this.tool === 'move' || this.space) { this.stroke = { mode: 'pan', x: e.clientX, y: e.clientY }; return; }
    if (this.mark) { this.mark = null; this.pathUi(); }
    if (this.tool !== 'erase' && e.button !== 2 && (this.grab = this.handleAt(e))) { this.begin(); this.hover = null; this.dirty = true; return; }
    if (this.tool === 'select') {
      if (this.selected.has(key)) this.drag = { x: p.x, y: p.y, dx: 0, dy: 0, by: this.grid() };
      else this.marquee = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, add: e.shiftKey };
      return;
    }
    const wipe = e.button === 2 || this.tool === 'erase', there = !wipe && this.reach(cx, cy, p);
    if (there) {   // something is there already: select it, and drag it if it was selected. Dragging on from a new one builds
      const k = placeOf(there); if (this.selected.has(k)) { this.drag = { x: p.x, y: p.y, dx: 0, dy: 0, by: this.grid() }; return; }
      this.selected = new Set([k]); this.hover = null; Sound.fx('select'); this.selUi(); this.dirty = true;
    }
    this.begin(); this.stroke = { mode: wipe ? 'erase' : 'build', x: cx, y: cy };
    if (!there) this.paint(cx, cy, p);
  },
  move(e) {
    const last = this.pointers.get(e.pointerId);
    if (!last) { if (e.pointerType === 'mouse') { const p = this.at(e); this.hover = { x: Math.floor(p.x), y: Math.floor(p.y), p }; this.dirty = true; } return; }
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    last.x = e.clientX; last.y = e.clientY;
    if (this.pinch) {
      const g = this.grip(); if (!g) return;
      this.pan(g.x - this.pinch.x, g.y - this.pinch.y); if (this.pinch.d > 20) this.zoom(g.d / this.pinch.d, g.x, g.y); this.pinch = g; return;
    }
    const p = this.at(e), cx = Math.floor(p.x), cy = Math.floor(p.y);
    if (this.grab) return this.drags(e);
    if (this.stroke?.mode === 'pan') return this.pan(dx, dy);
    if (this.stroke) {
      // fill in squares the pointer jumped over
      const s = this.stroke, n = Math.max(Math.abs(cx - s.x), Math.abs(cy - s.y));
      for (let i = 1; i <= n; i++) this.paint(Math.round(s.x + (cx - s.x) * i / n), Math.round(s.y + (cy - s.y) * i / n));
      s.x = cx; s.y = cy; this.hover = null;
    }
    if (this.marquee) { this.marquee.x1 = p.x; this.marquee.y1 = p.y; this.dirty = true; }
    if (this.drag) { const d = this.drag, at = d.dx + ',' + d.dy; d.dx = Math.round((p.x - d.x) / d.by) * d.by; d.dy = Math.round((p.y - d.y) / d.by) * d.by; if (at !== d.dx + ',' + d.dy) { Sound.fx('notch'); this.dirty = true; } }
  },
  up(e, cancelled) {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.pinch) { if (!this.pointers.size) this.pinch = null; else this.pinch = this.grip() || this.pinch; return; }
    if (this.tx) cancelled ? this.revert() : this.commit();
    if (this.grab) { this.grab = null; this.dirty = true; return; }
    if (this.stroke?.done && !cancelled) this.setBrush(this.brush === 'pit' ? 'pit-end' : 'pit');   // after a start comes an end
    if (this.stroke?.mode === 'build' && this.stroke.last && !cancelled) {   // what was just placed can be adjusted straight away
      this.selected.clear(); if (this.cells.has(this.stroke.last)) this.selected.add(this.stroke.last);
      this.selUi();
    }
    if (this.marquee && !cancelled) {
      const m = this.marquee, x0 = Math.floor(Math.min(m.x0, m.x1)), x1 = Math.floor(Math.max(m.x0, m.x1)), y0 = Math.floor(Math.min(m.y0, m.y1)), y1 = Math.floor(Math.max(m.y0, m.y1));
      if (!m.add) this.selected.clear();
      for (const [k, o] of this.cells) { const tall = isTall(o.t) ? 1 : 0, { w, h } = footprint(o); if (o.x + w > x0 && o.x < x1 + 1 && o.y + h + tall > y0 && o.y - tall < y1 + 1) this.selected.add(k); }
      if (this.selected.size) Sound.fx('select');
      this.selUi();
    }
    if (this.drag && !cancelled && (this.drag.dx || this.drag.dy)) { const { dx, dy } = this.drag; this.nudge(dx, dy); Sound.fx('place'); }
    this.stroke = this.marquee = this.drag = null; this.dirty = true;
  },
  grip() { const [a, b] = [...this.pointers.values()]; return b && { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; },
  wheel(e) {
    e.preventDefault();
    const k = e.deltaMode === 1 ? 30 : 1;
    if (e.ctrlKey || e.metaKey) return this.zoom(Math.exp(-e.deltaY * k * 0.0022), e.clientX, e.clientY);
    // a plain wheel travels along the level; Shift goes up and down; a trackpad does both
    if (e.shiftKey) this.pan(0, -(e.deltaY || e.deltaX) * k); else if (e.deltaX) this.pan(-e.deltaX * k, -e.deltaY * k); else this.pan(-e.deltaY * k, 0);
  },
  key(e) {
    const k = e.key.toLowerCase(), cmd = e.ctrlKey || e.metaKey, arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1], a: [-1, 0], d: [1, 0], w: [0, 1], s: [0, -1] }[k];
    if (this.mark && !cmd && this.pathKey(k)) { e.preventDefault(); return; }
    if (cmd && k === 'z') e.shiftKey ? this.redo() : this.undo();
    else if (cmd && k === 'y') this.redo();
    else if (cmd && k === 'd') { if (this.selected.size) this.selection('copy'); }
    else if (cmd && k === 'a') { this.setTool('select'); this.selected = new Set(this.cells.keys()); this.selUi(); this.dirty = true; }
    else if (cmd) return;
    else if (arrows) { if (e.target.type === 'range' && k.length > 1) return; if (this.selected.size) this.step(...arrows); else { this.view.x += arrows[0] * 2; this.view.y += arrows[1] * 2; this.clampView(); } }
    else if (k === 'delete' || k === 'backspace') { if (this.selected.size) this.selection('trash'); }
    else if (k === 'q' || k === 'e' || k === 'r') { if (!e.repeat) this.spin(k === 'q' ? -1 : 1); }
    else if ({ b: 1, x: 1, v: 1, m: 1 }[k]) this.setTool({ b: 'build', x: 'erase', v: 'select', m: 'move' }[k]);
    else if (k === 'p') { if (!e.repeat) this.playMusic(!this.playing); }
    else if (k === '+' || k === '=') this.zoom(1.25); else if (k === '-') this.zoom(0.8);
    else if (k === 'escape') { this.selected.clear(); this.selUi(); this.dirty = true; }
    else if (k >= '1' && k <= '9' && k.length === 1) { const t = Object.keys(TYPES).filter(t => tabOf(t) === this.tab)[k - 1]; if (t) this.setBrush(t); }
    else if (k === 'enter' && e.target.tagName !== 'BUTTON') App.testLevel();
    else return;
    e.preventDefault();
  },

  /* ---------- Drawing: only when something changed ---------- */
  frame() {
    const head = this.head();
    if (head != null) {
      this.dirty = true;
      if (this.follow) { const edge = head - App.R.cssW / this.view.cell * 0.4; if (edge > this.view.x) { this.view.x = edge; this.scrubUi(); } }
    }
    const u = this.tuned(), glide = u && !u.span && head == null && !calmMotion.matches;   // a preview of the movement keeps running
    if (this.tracer && !this.tracer.done) { this.tracer.work(6); this.dirty = true; }
    if (!this.dirty && !glide) return;
    this.dirty = false;
    const R = App.R, g = R.ctx;
    R.setTheme(this.meta.theme, this.meta.scene); R.bare = this.meta.bare; this.aim();
    // colour triggers as they are for the music, for the one being adjusted, or for the middle of the view
    if (u?.first.t === 'color' && head == null) R.tint([{ ...u.first, x: 0, d: 0 }]); else R.tint(this.colours, head ?? (R.x0 + R.x1) / 2);
    R.background(0, 0);
    g.fillStyle = rgba(INK, 0.3); g.fillRect(0, 0, R.w, R.h);
    if (!R.bare) R.below(() => { g.fillStyle = R.theme.ground[1]; g.fillRect(0, 0, R.w, R.h); });   // the earth that pieces under the ground lie in
    // grid
    const s = R.s, x0 = Math.max(0, Math.floor(R.x0)), x1 = Math.ceil(R.x1), yTop = Math.min(this.MAX_Y + 1, Math.ceil(R.oy / s)), top = R.sy(yTop), yLow = Math.max(this.MIN_Y, Math.floor((R.oy - R.h) / s)), bottom = R.sy(yLow);
    for (let x = x0; x <= x1; x++) { g.fillStyle = `rgba(255,255,255,${x % 10 ? 0.16 : 0.45})`; g.fillRect(R.sx(x), top, 1, bottom - top); }
    for (let y = yLow; y <= yTop; y++) { g.fillStyle = `rgba(255,255,255,${y % 10 ? 0.16 : 0.45})`; g.fillRect(R.sx(x0), R.sy(y), R.w, 1); }
    this.beats(head);
    // where the cube starts, and the path of the last test
    g.globalAlpha = 0.75; R.cube(0, 0, 0); g.globalAlpha = 1;
    if (this.trace.length > 1 && !this.pathOn) {
      g.lineJoin = 'round'; g.beginPath(); for (const p of this.trace) g.lineTo(R.sx(p[0] + 0.5), R.sy(p[1] + (p[2] || 1) / 2));
      g.strokeStyle = INK; g.lineWidth = s * 0.15; g.stroke(); g.strokeStyle = '#2be8bb'; g.lineWidth = s * 0.08; g.stroke();
      const e = this.trace.at(-1); g.strokeStyle = '#fff'; g.lineWidth = 1.5 * R.dpr; const z = e[2] || 1; g.strokeRect(R.sx(e[0] + (1 - z) / 2), R.sy(e[1] + z), s * z, s * z);
    }
    const moving = this.drag && (this.drag.dx || this.drag.dy);
    R.objects(this.cols, { markers: true, at: head, hide: moving ? this.selected : null, pulse: head == null || calmMotion.matches ? 0 : beatPulse(songBeats(this.meta.song), this.pace.time(head)) ** 2 });
    // the ground is in front of everything; it turns see-through when something is under it, or when you look down there
    R.ground(0, clamp(Math.min(this.deep ? 0.55 : 1, 1 + this.view.y * 0.2), 0.3, 1));
    for (const o of this.rooms) {   // floors and ceilings are in front too, but see-through here
      const a = R.sx(o.x0 + 0.5), w = R.sx(o.x1 + 0.5) - a, t = 3 * R.dpr;
      g.fillStyle = rgba(INK, 0.5); g.fillRect(a, 0, w, Math.max(0, R.sy(o.ceil))); if (o.floor) g.fillRect(a, R.sy(o.floor), w, R.sy(0) - R.sy(o.floor));
      g.fillStyle = o.color; g.fillRect(a, R.sy(o.ceil) - t, w, t); if (o.floor) g.fillRect(a, R.sy(o.floor), w, t);
    }
    if (this.meta.bare) { g.setLineDash([8 * R.dpr, 7 * R.dpr]); g.strokeStyle = '#fff'; g.lineWidth = 2 * R.dpr; g.beginPath(); g.moveTo(0, R.sy(0)); g.lineTo(R.w, R.sy(0)); g.stroke(); g.setLineDash([]); }
    if (this.pathOn) this.drawPaths();
    if (head != null) {   // where the music is now
      const X = R.sx(head + 0.5), w = 3 * R.dpr;
      g.fillStyle = INK; g.fillRect(X - w, 0, w * 2, R.sy(0)); g.fillStyle = '#fff'; g.fillRect(X - w / 2, 0, w, R.sy(0));
      g.globalAlpha = 0.6; R.cube(head, 0, 0); g.globalAlpha = 1;
    }
    if (u && !moving) this.arrows(u);
    // selection
    if (this.selected.size) {
      g.lineWidth = 2 * R.dpr;
      for (const k of this.selected) {
        const o = this.cells.get(k), mv = head != null && motion(o.m), q = mv ? motionShare(mv, head) : 0, x = o.x + (moving ? this.drag.dx : 0) + (mv ? mv.dx * q : 0), y = o.y + (moving ? this.drag.dy : 0) + (mv ? mv.dy * q : 0);
        if (moving) R.stamp(o.t, o.r, 255, x, y, 1, o.k);
        g.fillStyle = `rgba(43,232,187,${this.tool === 'build' ? 0.12 : 0.3})`; const { w, h } = footprint(o); g.fillRect(R.sx(x), R.sy(y + h), s * w, s * h); g.strokeStyle = '#fff'; g.strokeRect(R.sx(x), R.sy(y + h), s * w, s * h);
      }
    }
    if (this.marquee) { const m = this.marquee, a = R.sx(Math.min(m.x0, m.x1)), b = R.sy(Math.max(m.y0, m.y1)), w = Math.abs(m.x1 - m.x0) * s, h = Math.abs(m.y1 - m.y0) * s; g.fillStyle = 'rgba(43,232,187,.25)'; g.fillRect(a, b, w, h); g.strokeStyle = '#fff'; g.lineWidth = 2 * R.dpr; g.strokeRect(a, b, w, h); }
    // what a click would place
    const hv = this.hover;
    const own = hv && this.tool === 'build' && this.selected.has(placeOf({ t: this.brush, ...hv }));   // no ghost on top of the piece just placed
    if (hv && !own && !this.stroke && hv.x >= 0 && hv.y >= (this.brush === 'start' ? 0 : this.MIN_Y) && hv.y <= this.MAX_Y && (this.tool === 'build' || this.tool === 'erase')) {
      const there = this.tool === 'build' && this.reach(hv.x, hv.y, hv.p);
      if (this.tool === 'build' && !there) {
        g.globalAlpha = 0.6;
        // a ground spike marker also shows the row it would complete
        if (TYPES[this.brush].kind === 'pit') { const o = { t: this.brush, x: hv.x, y: hv.y, r: this.turns[this.brush] || 0 }, k = placeOf(o); R.pits(pitSpans([...[...this.cells].filter(([q, c]) => q !== k && c.y === hv.y).map(([, c]) => c), o]).filter(p => p.keys.includes(k))); }
        R.stamp(this.brush, this.brushTurn(this.brush), 255, hv.x, hv.y, 1, canStyle(this.brush) ? this.look : ''); g.globalAlpha = 1;
      }
      g.strokeStyle = this.tool === 'erase' ? '#ff1f5a' : '#fff'; g.lineWidth = 2 * R.dpr; const { w, h } = there ? footprint(there) : this.tool === 'build' ? footprint({ t: this.brush, r: this.brushTurn(this.brush) }) : { w: 1, h: 1 }, at = there || hv; g.strokeRect(R.sx(at.x), R.sy(at.y + h), s * w, s * h);
    }
    if (!this.cells.size) R.worldText('Tap a square to place a piece', Math.min((R.x0 + R.x1) / 2, 60), 3, Math.min(0.55, (R.x1 - R.x0) / 26));
    if (u && !moving) this.knobs(u);   // on top of everything, since they are for dragging
    if (this.pathOn) this.drawStrip();
  },

  /* ---------- The path bar ----------
   * A strip under the level with three lanes, lined up with the squares above: sections, up and down keys,
   * and right keys. `mark` is what is selected in it: { s: number } or { k: number }. Paths are never changed in
   * place, so that undo can keep the old ones. */
  pathOn: false, paths: noPaths(), mark: null, tracer: null, pathDir: 'up', slide: null,
  LANES: [20, 25, 19],
  buildPathBar() {
    const strip = $('p-strip');
    $('e-path').onchange = e => { this.pathOn = e.target.checked; e.target.blur(); this.mark = null; this.pathUi(); this.retrace(); Sound.fx('select'); };
    for (const b of $('p-dirs').children) b.onclick = () => { this.pathDir = b.dataset.dir; this.pathUi(); Sound.fx('select'); };
    $('p-trash').onclick = () => this.dropMark(); $('p-rec').onclick = () => App.testLevel(true);
    for (const [k, name] of Object.entries(PATH_LOOKS)) $('p-show').append(new Option(name, k));
    $('p-show').onchange = e => { this.editPaths({ show: e.target.value }); e.target.blur(); Sound.fx('select'); };
    $('p-clicks').onchange = e => { this.editPaths({ clicks: e.target.checked }); e.target.blur(); Sound.fx('select'); };
    strip.addEventListener('pointerdown', e => { if (e.button || this.slide) return; document.activeElement?.blur(); try { strip.setPointerCapture(e.pointerId); } catch (x) { /* synthetic event */ } this.stripDown(e); });
    strip.addEventListener('pointermove', e => { if (this.slide?.id === e.pointerId) this.stripMove(e); else if (e.pointerType === 'mouse') strip.style.cursor = this.stripCursor(e); });
    for (const t of ['pointerup', 'pointercancel']) strip.addEventListener(t, e => { if (this.slide?.id !== e.pointerId) return; const s = this.slide; this.slide = null; if (t === 'pointercancel') this.revert(); else this.stripUp(s); this.pathUi(); });
    strip.addEventListener('wheel', e => this.wheel(e), { passive: false });
    this.pathUi();
  },
  pathUi() {
    $('e-path').checked = this.pathOn; $('pathbar').hidden = !this.pathOn; this.dirty = true; if (!this.pathOn) return;
    for (const b of $('p-dirs').children) b.setAttribute('aria-checked', b.dataset.dir === this.pathDir);
    $('p-trash').disabled = !this.mark; $('p-show').value = this.paths.show; $('p-clicks').checked = this.paths.clicks; $('p-clicks').disabled = !this.paths.show;
  },
  /* Change some of the paths' parts. On its own, or as one step of a drag that begin() and commit() are around. */
  editPaths(change, live) {
    if (!live) { if (this.tx) return; this.begin(); }
    if (!this.tx.has('paths')) this.tx.set('paths', this.paths);
    this.paths = { ...this.paths, ...change, flip: change.keys ? Store.settings.ceilingJump : this.paths.flip };
    if (live) this.retrace(); else this.commit();
    this.pathUi();
  },
  swap(list, i, item) { const l = list.slice(); if (item) l[i] = item; else l.splice(i, 1); return l; },
  dropMark() {
    const m = this.mark; if (!m || this.tx) return; this.mark = null; Sound.fx('erase');
    if (m.k != null) this.editPaths({ keys: this.swap(this.paths.keys, m.k) }); else this.editPaths({ sections: this.swap(this.paths.sections, m.s) });
  },
  /* Work out again where the keys lead; frame() does it a little at a time. */
  retrace() { this.tracer = this.pathOn && this.paths.sections.length ? new Tracer(this.level()) : null; this.dirty = true; },
  sectionAt(x) { return this.paths.sections.findIndex(s => x >= s.x0 && x <= s.x1); },
  /* Where a pointer is in the strip, and what is there. x: for the cube's left side, in blocks. */
  stripAt(e) {
    this.aim(); const R = App.R, box = $('p-strip').getBoundingClientRect(), y = e.clientY - box.top, [a, b] = this.LANES, lane = y < a ? 0 : y < a + b ? 1 : 2, x = (e.clientX * R.dpr - R.ox) / R.s - 0.5, near = (e.pointerType === 'mouse' ? 7 : 15) * R.dpr / R.s, p = this.paths;
    const r = { x, lane, near }; let best = near;
    if (!lane) {
      p.sections.forEach((s, i) => { for (const end of ['x0', 'x1']) { const d = Math.abs(x - s[end]); if (d < best) { best = d; r.hit = { s: i, end }; } } });
      if (!r.hit) { const i = this.sectionAt(x); if (i >= 0) r.hit = { s: i }; }
    } else {
      const wide = 20 * R.dpr / R.s, over = p.keys.map((k, i) => ({ k, i })).filter(({ k }) => (k.dir === 'right') === (lane === 2) && x > k.x0 - near && x < Math.max(k.x1, k.x0 + wide) + near), inside = over.filter(({ k }) => x >= k.x0 && x <= Math.max(k.x1, k.x0 + wide)), pick = (inside.length ? inside : over).at(-1);
      if (pick) { const { k, i } = pick, end = Math.max(k.x1, k.x0 + wide); r.hit = { k: i, end: x > end - Math.min(near, (end - k.x0) / 3) ? 'x1' : '' }; }
    }
    return r;
  },
  stripCursor(e) { const { hit, lane } = this.stripAt(e); return hit?.end ? 'ew-resize' : hit ? (hit.k != null ? 'grab' : 'pointer') : lane ? 'copy' : 'crosshair'; },
  stripDown(e) {
    const { x, lane, hit } = this.stripAt(e), p = this.paths; if (this.tx) return;
    const start = { id: e.pointerId, x, from: p };
    if (hit) { this.mark = hit.k != null ? { k: hit.k } : { s: hit.s }; this.slide = { ...start, ...hit }; this.begin(); this.selected.clear(); this.selUi(); return this.pathUi(); }
    const at = Math.max(0, x);
    if (!lane) {
      const next = p.sections.find(s => s.x0 > at), room = (next ? next.x0 : 9999) - at; if (room < 1) return;
      const list = [...p.sections, { x0: Math.round(at * 10) / 10, x1: Math.round(at * 10) / 10 + Math.min(1, room), y: 0 }].sort((a, b) => a.x0 - b.x0), i = list.findIndex(s => !p.sections.includes(s));
      this.begin(); this.mark = { s: i }; this.editPaths({ sections: list }, true); this.slide = { ...start, from: this.paths, s: i, end: 'x1', fresh: true, x: this.paths.sections[i].x1 }; Sound.fx('place'); return;
    }
    if (this.sectionAt(x) < 0) { Sound.fx('nope'); return App.toast('Mark a section first: drag along the top row of the bar.'); }
    const k = { dir: lane === 2 ? 'right' : this.pathDir, x0: at, x1: at + 0.6 };
    this.begin(); this.mark = { k: p.keys.length }; this.editPaths({ keys: [...p.keys, k] }, true); this.slide = { ...start, from: this.paths, k: p.keys.length, end: 'x1', x: k.x1, grow: x }; Sound.fx('place');
  },
  stripMove(e) {
    const g = this.slide, p = g.from, { x } = this.stripAt(e), by = x - g.x;
    if (g.grow != null) { if (x < g.grow + 0.6) return; g.moved = true; return this.editPaths({ keys: this.swap(p.keys, g.k, { ...p.keys[g.k], x1: x }) }, true); }   // a new one gets as long as it is drawn
    if (!g.moved && Math.abs(by) * this.view.cell < 3) return; g.moved = true;
    if (g.k != null) { const k = p.keys[g.k]; this.editPaths({ keys: this.swap(p.keys, g.k, g.end ? { ...k, x1: Math.max(k.x0 + 0.1, k.x1 + by) } : { ...k, x0: Math.max(0, k.x0 + by), x1: Math.max(0, k.x0 + by) + k.x1 - k.x0 }) }, true); return; }
    if (!g.end) return;
    const s = p.sections[g.s], lo = p.sections[g.s - 1]?.x1 ?? 0, hi = p.sections[g.s + 1]?.x0 ?? 9999, v = Math.round((s[g.end] + by) * 10) / 10;
    this.editPaths({ sections: this.swap(p.sections, g.s, this.trimmed(s, g.end === 'x0' ? { x0: clamp(v, lo, s.x1 - 1) } : { x1: clamp(v, s.x0 + 1, hi) })) }, true);
  },
  stripUp(g) {
    if (g.fresh && !g.moved) { const p = this.paths, s = p.sections[g.s], hi = p.sections[g.s + 1]?.x0 ?? 9999; this.editPaths({ sections: this.swap(p.sections, g.s, { ...s, x1: Math.min(hi, s.x0 + 12) }) }, true); }   // a tap: a dozen squares to start with
    this.commit();
  },
  /* A section with another beginning or end. If it begins later, the cube comes in as it was at that point. */
  trimmed(s, change) {
    const n = { ...s, ...change }; if (n.x0 === s.x0) return n;
    delete n.e; if (n.x0 < s.x0) return n;
    const p = new PathRun(this.level(), s); while (!p.over && p.run.x < n.x0) p.step();
    if (!p.over) { n.e = p.run.snap(); n.y = Math.max(0, n.e.y); } return n;
  },
  pathKey(k) {
    if (k === 'delete' || k === 'backspace') { this.dropMark(); return true; }
    if (k === 'escape') { this.mark = null; this.pathUi(); return true; }
    if (this.mark.k != null && (k === 'arrowleft' || k === 'arrowright')) { const q = this.paths.keys[this.mark.k], by = Math.max(-q.x0, k === 'arrowleft' ? -0.1 : 0.1); this.editPaths({ keys: this.swap(this.paths.keys, this.mark.k, { ...q, x0: q.x0 + by, x1: q.x1 + by }) }); return true; }
    return false;
  },
  /* What a recording (see Recorder in engine.js) puts in the bar: it replaces the keys of the stretch that was
   * played, inside sections. Without any sections it makes one. */
  takePath(r) {
    if (this.tx || r.to - r.from < 1) return;
    let { sections, keys } = this.paths; const cut = v => Math.round(v * 1000) / 1000;
    if (!sections.length) sections = [{ x0: r.from, x1: cut(r.to + 0.1), y: Math.max(0, r.first.y), e: r.first }];
    const done = sections.map(s => [Math.max(s.x0, r.from), Math.min(s.x1, r.to)]), met = done.filter(([a, b]) => b > a); if (!met.length) return App.toast('That run did not reach a marked section.');
    sections = sections.map((s, i) => { const e = r.states.get(s); return e && done[i][1] > done[i][0] ? { ...s, e, y: Math.max(0, e.y) } : s; });
    for (const [a, b] of met) keys = keys.filter(k => !(k.x0 >= a - 0.02 && k.x0 <= b)).map(k => k.x0 < a && k.x1 > a ? { ...k, x1: a } : k);
    keys = [...keys, ...r.keys.filter(k => met.some(([a, b]) => k.x1 > a && k.x0 < b))];
    this.begin(); this.mark = null; this.editPaths({ sections, keys }, true); this.commit(); this.pathUi();
    App.toast('Recorded. The arrows are in the path bar.');
  },

  /* Sections that were not recorded: a knob for the height the cube comes in at. */
  entries() { const R = App.R; return this.pathOn ? this.paths.sections.map((s, i) => ({ i, s, x: R.sx(s.x0 + 0.5), y: R.sy(s.y + 0.5) })).filter(q => !q.s.e && q.s.x0 > 0) : []; },
  entryAt(e) { const R = App.R, x = e.clientX * R.dpr, y = e.clientY * R.dpr, q = this.entries().find(q => Math.hypot(q.x - x, q.y - y) < (e.pointerType === 'mouse' ? 14 : 24) * R.dpr); return q && { id: 'entry', i: q.i, from: this.paths, dy: y - q.y, dx: 0 }; },
  moveEntry(g, y) { const v = clamp(Math.round((y - 0.5) * 2) / 2, 0, this.MAX_Y), s = g.from.sections[g.i]; if (v === this.paths.sections[g.i].y) return; Sound.fx('notch'); this.editPaths({ sections: this.swap(g.from.sections, g.i, { ...s, y: v }) }, true); },
  drawPaths() {
    const R = App.R, g = R.ctx, d = R.dpr;
    for (const s of this.paths.sections) { const a = R.sx(s.x0 + 0.5), b = R.sx(s.x1 + 0.5); g.fillStyle = 'rgba(255,217,26,.07)'; g.fillRect(a, 0, b - a, R.h); g.fillStyle = 'rgba(255,217,26,.8)'; for (const x of [a, b]) g.fillRect(x - d, 0, 2 * d, R.h); }
    if (!this.tracer) return;
    R.path(this.tracer.list, 'line', true); g.lineCap = 'round';
    for (const t of this.tracer.list) if (t.end) {   // where it ends badly
      const x = R.sx(t.end.x), y = R.sy(t.end.y), r = R.s * 0.42, q = r * 0.42; g.fillStyle = '#ff1f5a'; g.strokeStyle = '#fff'; g.lineWidth = R.s * 0.08; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
      g.lineWidth = R.s * 0.13; g.beginPath(); g.moveTo(x - q, y - q); g.lineTo(x + q, y + q); g.moveTo(x + q, y - q); g.lineTo(x - q, y + q); g.stroke();
    }
    for (const q of this.entries()) { this.arrow(q.x, q.y - 15 * d, q.x, q.y - 24 * d, '#ffd91a', 3); this.arrow(q.x, q.y + 15 * d, q.x, q.y + 24 * d, '#ffd91a', 3); g.beginPath(); g.arc(q.x, q.y, 10 * d, 0, 7); g.fillStyle = INK; g.fill(); g.beginPath(); g.arc(q.x, q.y, 7 * d, 0, 7); g.fillStyle = '#ffd91a'; g.fill(); }
  },
  drawStrip() {
    const c = $('p-strip'), R = App.R, d = R.dpr, W = R.w, H = Math.round(c.clientHeight * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d'), [A, B, C] = this.LANES.map(v => v * d), X = x => R.sx(x + 0.5), p = this.paths;
    g.fillStyle = '#14031c'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, 0, W, A - d); g.fillRect(0, A + B, W, d);
    for (let x = Math.max(0, Math.floor(R.x0)); x <= R.x1; x++) { g.fillStyle = `rgba(255,255,255,${x % 10 ? 0.1 : 0.35})`; g.fillRect(R.sx(x), A, 1, B + C); }
    p.sections.forEach((s, i) => {
      const a = X(s.x0), b = X(s.x1), on = this.mark?.s === i; g.fillStyle = 'rgba(255,217,26,.16)'; g.fillRect(a, A, b - a, B + C);
      g.fillStyle = on ? '#fff' : '#ffd91a'; g.beginPath(); g.roundRect(a, 3 * d, b - a, A - 6 * d, 5 * d); g.fill(); g.fillStyle = INK; for (const x of [a + 5 * d, b - 7 * d]) if (b - a > 20 * d) g.fillRect(x, 6 * d, 2 * d, A - 12 * d);
    });
    if (!p.sections.length) { g.font = `500 ${12 * d}px Rubik, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('Drag here to mark a section, or press Record', 14 * d, A / 2 + d); }
    p.keys.forEach((k, i) => {
      const a = X(k.x0), b = Math.max(X(k.x1), a + 20 * d), right = k.dir === 'right', y = right ? A + B : A, h = right ? C : B, on = this.mark?.k === i; if (b < 0 || a > W) return;
      g.globalAlpha = this.paths.sections.some(s => k.x1 > s.x0 && k.x0 < s.x1) ? 1 : 0.35; g.fillStyle = on ? '#fff' : KEY_COLORS[k.dir]; g.beginPath(); g.roundRect(a, y + 2 * d, b - a, h - 4 * d, 6 * d); g.fill();
      if (on) { g.strokeStyle = KEY_COLORS[k.dir]; g.lineWidth = 2 * d; g.stroke(); } R.pointer(g, k.dir, a + 10 * d, y + h / 2, 5 * d, INK, 2.5 * d); if (b - a > 32 * d) { g.fillStyle = rgba(INK, 0.5); g.fillRect(b - 6 * d, y + h / 2 - 4 * d, 2 * d, 8 * d); } g.globalAlpha = 1;
    });
  },

  /* ---------- Arrows ---------- */
  /* An outlined arrow, in screen pixels. */
  arrow(x0, y0, x1, y1, color, wide = 5) {
    const R = App.R, g = R.ctx, d = R.dpr, len = Math.hypot(x1 - x0, y1 - y0), ux = len ? (x1 - x0) / len : 1, uy = len ? (y1 - y0) / len : 0, tip = Math.min(len, 15 * d);
    g.lineCap = g.lineJoin = 'round';
    for (const [c, w] of [[INK, wide + 5], [color, wide]]) {
      g.strokeStyle = c; g.lineWidth = w * d; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
      if (len > 6 * d) { g.moveTo(x1 - ux * tip - uy * tip * 0.7, y1 - uy * tip + ux * tip * 0.7); g.lineTo(x1, y1); g.lineTo(x1 - ux * tip + uy * tip * 0.7, y1 - uy * tip - ux * tip * 0.7); }
      g.stroke();
    }
  },
  label(text, x, y) { const R = App.R, g = R.ctx, d = R.dpr; g.font = `700 ${13 * d}px Rubik, sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 4 * d; g.strokeStyle = INK; g.strokeText(text, x, y); g.fillStyle = '#fff'; g.fillText(text, x, y); },
  /* Under the selected pieces: when a movement happens, and copies of the pieces on their way. */
  arrows(u) {
    const R = App.R, g = R.ctx, d = R.dpr; if (u.span) return;
    const m = motion(u.first.m), top = 0, rail = this.railY();
    g.setLineDash([6 * d, 6 * d]); g.lineWidth = 2 * d; g.strokeStyle = 'rgba(255,255,255,.75)';
    for (const x of [m.s, m.e]) { g.beginPath(); g.moveTo(R.sx(x + 0.5), top); g.lineTo(R.sx(x + 0.5), rail); g.stroke(); }
    g.setLineDash([]);
    const few = u.list.slice(0, 150), ghost = (k, a) => { g.globalAlpha = a; for (const o of few) if (TYPES[o.t].kind !== 'pit') R.stamp(o.t, o.r, 255, o.x + m.dx * k, o.y + m.dy * k, 1, o.k); g.globalAlpha = 1; };
    if (this.head() != null) return;
    ghost(1, 0.35);
    if (calmMotion.matches) return;
    const P = this.pace, from = P.time(m.s), long = P.time(m.e) - from, t = performance.now() / 1000 % (long + 0.7);
    ghost(motionShare(m, P.x(from + (m.c ? performance.now() / 1000 % long : t))), 0.6);
    // the cube as it would pass at that moment
    g.globalAlpha = 0.5; R.cube(P.x(from + Math.min(m.c ? performance.now() / 1000 % long : t, long)), 0, 0); g.globalAlpha = 1;
  },
  knobs(u) {
    const R = App.R, g = R.ctx, d = R.dpr, hs = Object.fromEntries(this.handles().map(h => [h.id, h])), secs = (a, b) => (this.pace.time(b) - this.pace.time(a)).toFixed(2) + ' s';
    const knob = (h, c) => { g.beginPath(); g.arc(h.x, h.y, (this.grab?.id === h.id ? 12 : 9) * d, 0, 7); g.fillStyle = INK; g.fill(); g.beginPath(); g.arc(h.x, h.y, (this.grab?.id === h.id ? 8.5 : 6) * d, 0, 7); g.fillStyle = c; g.fill(); };
    if (u.span) {
      if (!hs.d) return;
      const o = u.first, h = hs.d, color = o.t === 'color' ? '#ffd91a' : '#a99bff';
      this.arrow(R.sx(o.x + 1), h.y, h.x, h.y, color); knob(h, '#fff'); this.label(secs(o.x, o.x + o.d), Math.max((R.sx(o.x + 1) + h.x) / 2, R.sx(o.x + 1) + 22 * d), h.y - 16 * d); return;
    }
    const m = motion(u.first.m), c = this.middle(u.list);
    this.arrow(R.sx(c.x), R.sy(c.y), hs.v.x, hs.v.y, '#2be8bb'); knob(hs.v, '#fff');
    this.arrow(hs.s.x, hs.s.y, hs.e.x, hs.e.y, '#ffb13d'); knob(hs.s, '#ffb13d'); knob(hs.e, '#fff'); this.label(secs(m.s, m.e), hs.b.x, hs.b.y - 13 * d);
  }
};
