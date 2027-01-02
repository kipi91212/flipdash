/* tunes.js: songs that players make themselves, note by note, and the screen to make them on.
 *
 * A tune is a grid: each column is a moment, each row a note of the scale or a drum. It is posted like an
 * uploaded song, only that its "sound" is a short text (writeTune) which sound.js plays. */
const SCALES = [['Major', [0, 2, 4, 5, 7, 9, 11]], ['Minor', [0, 2, 3, 5, 7, 8, 10]], ['Major, 5 notes', [0, 2, 4, 7, 9]], ['Minor, 5 notes', [0, 3, 5, 7, 10]]];
const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const LEADS = ['Synth', 'Keys', 'Bells', 'Pluck', 'Strings'], BASSES = ['Synth bass', 'Soft bass', 'Pluck bass'];
const DRUMS = ['Kick', 'Snare', 'Hi-hat'];
const TUNE = { bpm: [60, 240], bars: [4, 8, 16, 32, 64], splits: [2, 4], parts: ['lead', 'bass', 'drums'] };   // splits: squares for each beat; four beats make a bar

const newTune = () => ({ bpm: 128, split: 2, bars: 8, scale: 1, key: 9, lead: 0, bass: 0, notes: { lead: new Set(), bass: new Set(), drums: new Set() } });
const tuneSteps = t => t.bars * 4 * t.split, tuneSeconds = t => t.bars * 240 / t.bpm;
/* Two octaves of the scale, and the same note once more on top. */
const tuneRows = (t, part) => part === 'drums' ? DRUMS.length : SCALES[t.scale][1].length * 2 + 1;
function tunePitch(t, part, row) { const s = SCALES[t.scale][1]; return (part === 'bass' ? 36 : 60) + (t.key > 6 ? t.key - 12 : t.key) + 12 * Math.floor(row / s.length) + s[row % s.length]; }
/* Notes are kept as step * 32 + row. Written down, each is the distance from the one before, in base 36. */
function writeTune(t) {
  const list = set => { let last = 0; return [...set].sort((a, b) => a - b).map(n => { const d = n - last; last = n; return d.toString(36); }).join('.'); };
  return ['FT1', t.bpm, t.split, t.bars, t.scale, t.key, t.lead, t.bass, ...TUNE.parts.map(p => list(t.notes[p]))].join('|');
}
function readTune(text) {
  const p = String(text).split('|'), bad = () => { throw new Error('That is not a Flipdash song.'); }, t = newTune();
  if (p[0] !== 'FT1' || p.length !== 11 || text.length > 200000) bad();
  ['bpm', 'split', 'bars', 'scale', 'key', 'lead', 'bass'].forEach((k, i) => { t[k] = Number(p[i + 1]); });
  if (!Number.isInteger(t.bpm) || t.bpm < TUNE.bpm[0] || t.bpm > TUNE.bpm[1] || !TUNE.splits.includes(t.split) || !TUNE.bars.includes(t.bars) || !SCALES[t.scale] || !KEYS[t.key] || !LEADS[t.lead] || !BASSES[t.bass]) bad();
  TUNE.parts.forEach((part, i) => { let at = 0; for (const d of p[8 + i].split('.')) { if (!d) continue; at += parseInt(d, 36); if (!(at >= 0) || at >> 5 >= tuneSteps(t)) break; if ((at & 31) < tuneRows(t, part)) t.notes[part].add(at); } });
  return t;
}

const TuneBox = {
  tune: null, song: null, part: 'lead', from: 0, scroll: 0, undoList: [], redoList: [], stroke: null, playing: null, back: 'menu', use: null, pointers: new Map(),
  COLORS: ['#ff5468', '#ff9433', '#ffd91a', '#4be07a', '#35c5ff', '#8a78ff', '#ff78d8'],

  /* ---------- Opening and saving. Songs are kept in this browser: Store.tunes ---------- */
  list() { return Object.values(Store.tunes).sort((a, b) => b.updated - a.updated); },
  /* back: the screen to return to. use(song): called with what gets published. */
  open(back = 'menu', use = null) {
    this.back = back; this.use = use; const last = this.list()[0]; last ? this.load(last) : this.fresh();
    App.show('tune'); this.ui();
  },
  fresh() {
    const names = new Set(this.list().map(s => s.name)); let n = 1; while (names.has('My song ' + n)) n++;
    this.load({ id: 't' + Date.now().toString(36), name: 'My song ' + n, code: writeTune(newTune()), updated: Date.now() });
  },
  load(song) { this.play(false); this.song = song; try { this.tune = readTune(song.code); } catch (e) { this.tune = newTune(); } this.undoList = []; this.redoList = []; this.from = this.scroll = 0; this.stroke = null; this.pointers.clear(); this.ui(); },
  save() { const s = this.song; if (!this.tune) return; s.code = writeTune(this.tune); s.updated = Date.now(); Store.tunes[s.id] = s; if (!Store.keep('tunes')) App.toast('This song could not be saved in this browser.'); },
  leave() { this.play(false); App.show(this.back); },

  /* ---------- Changes, with undo ---------- */
  change(edit) { const was = writeTune(this.tune); edit(this.tune); this.done(was); },
  done(was) { if (was === writeTune(this.tune)) return; this.undoList.push(was); if (this.undoList.length > 200) this.undoList.shift(); this.redoList = []; this.save(); this.ui(); },
  swap(from, to) { if (this.stroke || !from.length) return; const c = from.pop(); to.push(writeTune(this.tune)); this.set(readTune(c)); },
  /* Put another version in place, so that what is playing goes on with it. */
  set(t) { const tempo = t.bpm !== this.tune.bpm || t.split !== this.tune.split, at = this.head(); Object.assign(this.tune, t); if (this.playing && tempo) { this.from = Math.floor(at) % tuneSteps(t); this.play(false); this.play(true); } this.save(); this.ui(); },
  /* A setting. Notes move to the nearest place that means the same. */
  setting(k, v) {
    const was = writeTune(this.tune), t = { ...this.tune, notes: { ...this.tune.notes }, [k]: v }, old = this.tune;
    if (k === 'split') for (const p of TUNE.parts) t.notes[p] = new Set([...t.notes[p]].map(n => [(n >> 5) * v / old.split, n & 31]).filter(([s]) => Number.isInteger(s)).map(([s, r]) => s * 32 + r));
    if (k === 'scale') for (const p of ['lead', 'bass']) t.notes[p] = new Set([...t.notes[p]].map(n => { const want = tunePitch(old, p, n & 31); let best = 0; for (let r = 1; r < tuneRows(t, p); r++) if (Math.abs(tunePitch(t, p, r) - want) < Math.abs(tunePitch(t, p, best) - want)) best = r; return (n & ~31) + best; }));
    if (k === 'bars') for (const p of TUNE.parts) t.notes[p] = new Set([...t.notes[p]].filter(n => n >> 5 < tuneSteps(t)));
    this.set(t); this.undoList.push(was); this.redoList = []; this.ui();
  },
  /* All of it once more, after itself. */
  twice() {
    const t = this.tune, n = tuneSteps(t) * 32, bars = t.bars * 2; if (!TUNE.bars.includes(bars)) return;
    this.change(t => { t.bars = bars; for (const p of TUNE.parts) for (const q of [...t.notes[p]]) t.notes[p].add(q + n); }); App.toast(`Now ${bars} bars long`);
  },

  /* ---------- Listening ---------- */
  play(on) {
    if (this.playing && Sound.run === this.playing) { this.from = Math.floor(this.head()); Sound.stop(0.05); }
    this.playing = null;
    if (on) { Sound.unlock(); Sound.start({ tune: this.tune }, this.from * 60 / this.tune.bpm / this.tune.split); this.playing = Sound.run; if (!this.playing) App.toast('Sound is not available in this browser.'); else if (!Sound.music) App.toast('Music is turned down to 0 in Settings.'); }
    const b = $('t-play'); b.querySelector('use').setAttribute('href', this.playing ? '#i-stop' : '#i-play'); b.lastElementChild.textContent = this.playing ? 'Stop' : 'Play';
  },
  head() { return this.playing && Sound.run === this.playing ? Math.max(0, Sound.position()) * this.tune.bpm * this.tune.split / 60 % tuneSteps(this.tune) : this.from; },

  /* ---------- The grid ---------- */
  /* Where things are, in css pixels: the strip with the bars, the notes, a gap, and the drums. */
  sizes() {
    const c = $('t-grid'), W = c.clientWidth, H = c.clientHeight, steps = tuneSteps(this.tune), rows = tuneRows(this.tune, this.part), top = 24, gap = 8, h = (H - top - gap) / (rows + DRUMS.length), least = this.tune.split === 4 ? 24 : 32, w = Math.max(least, W / steps);
    return { W, H, steps, rows, top, gap, h, w, fit: W / w, drums: top + rows * h + gap };
  },
  at(e) {
    const b = $('t-grid').getBoundingClientRect(), z = this.sizes(), x = e.clientX - b.left, y = e.clientY - b.top, step = Math.floor(x / z.w + this.scroll); if (step < 0 || step >= z.steps) return null;
    if (y < z.top) return { step, ruler: true };
    if (y >= z.drums) return { step, part: 'drums', row: clamp(Math.floor((y - z.drums) / z.h), 0, DRUMS.length - 1) };
    return y < z.top + z.rows * z.h ? { step, part: this.part, row: z.rows - 1 - Math.floor((y - z.top) / z.h) } : null;
  },
  down(e) {
    this.pointers.set(e.pointerId, e.clientX);
    if (this.pointers.size > 1) { if (this.stroke?.was) this.set(readTune(this.stroke.was)); this.stroke = { pan: true }; return; }   // a second finger scrolls
    const q = this.at(e); if (!q) return;
    if (q.ruler) { const on = !!this.playing; this.play(false); this.from = q.step; if (on) this.play(true); return; }
    Sound.unlock(); const n = q.step * 32 + q.row;
    this.stroke = { was: writeTune(this.tune), part: q.part, on: e.button !== 2 && !this.tune.notes[q.part].has(n), last: q }; this.mark(q);
  },
  mark(q) {
    const s = this.stroke, set = this.tune.notes[s.part], n = q.step * 32 + q.row; if (set.has(n) === s.on) return;
    if (!s.on) { set.delete(n); return; } set.add(n); if (!this.playing) Sound.note(this.tune, s.part, q.row);
  },
  move(e) {
    const was = this.pointers.get(e.pointerId); if (was == null || !this.stroke) return; this.pointers.set(e.pointerId, e.clientX);
    if (this.stroke.pan) return this.slide((was - e.clientX) / this.sizes().w / this.pointers.size);
    const q = this.at(e), s = this.stroke; if (!q || q.ruler || q.part !== s.part) return;
    const n = Math.max(Math.abs(q.step - s.last.step), Math.abs(q.row - s.last.row));
    for (let i = 1; i <= n; i++) this.mark({ step: Math.round(s.last.step + (q.step - s.last.step) * i / n), row: Math.round(s.last.row + (q.row - s.last.row) * i / n) });
    s.last = q;
  },
  up(e) { this.pointers.delete(e.pointerId); const s = this.stroke; if (!s || this.pointers.size) return; this.stroke = null; if (s.was) this.done(s.was); },
  slide(by) { const z = this.sizes(); this.scroll = clamp(this.scroll + by, 0, Math.max(0, z.steps - z.fit)); },

  frame() {
    const t = this.tune, c = $('t-grid'); if (!t || !c.clientWidth) return;
    if (this.playing && Sound.run !== this.playing) this.play(false);
    const z = this.sizes(), d = App.R.dpr, head = this.head(), now = Math.floor(head), g = c.getContext('2d');
    if (this.playing && !this.stroke && (head < this.scroll || head > this.scroll + z.fit - 1)) this.scroll = Math.floor(head);   // turn the page
    this.slide(0);
    if (c.width !== Math.round(z.W * d) || c.height !== Math.round(z.H * d)) { c.width = Math.round(z.W * d); c.height = Math.round(z.H * d); }
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#14031c'; g.fillRect(0, 0, z.W, z.H);
    const X = s => (s - this.scroll) * z.w, a = Math.max(0, Math.floor(this.scroll)), b = Math.min(z.steps, Math.ceil(this.scroll + z.fit)), deg = SCALES[t.scale][1].length, color = r => this.COLORS[Math.round((r % deg) * 7 / deg) % 7], yOf = r => z.top + (z.rows - 1 - r) * z.h;
    for (let r = 0; r < z.rows; r++) { g.fillStyle = r % deg === 0 ? '#3a1550' : r % 2 ? '#260a36' : '#2c0e3e'; g.fillRect(0, yOf(r), z.W, z.h - 1); }
    for (let r = 0; r < DRUMS.length; r++) { g.fillStyle = r % 2 ? '#1c1244' : '#22174f'; g.fillRect(0, z.drums + r * z.h, z.W, z.h - 1); }
    for (let s = a; s <= b; s++) { const bar = s % (4 * t.split) === 0; g.fillStyle = bar ? 'rgba(255,255,255,.55)' : s % t.split === 0 ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.08)'; g.fillRect(X(s) - (bar ? 1 : 0.5), bar ? 0 : z.top, bar ? 2 : 1, z.H); if (bar && s < z.steps) { g.font = '700 13px Rubik, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText(s / (4 * t.split) + 1, X(s) + 6, z.top / 2); } }
    const cell = (s, y, col, lit) => { const k = lit ? 0 : 1.5; g.fillStyle = col; g.beginPath(); g.roundRect(X(s) + k, y + k, z.w - 1 - 2 * k, z.h - 1 - 2 * k, Math.min(7, z.h * 0.3)); g.fill(); if (lit) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fill(); } };
    const other = this.part === 'lead' ? 'bass' : 'lead', each = (part, draw) => { for (const n of t.notes[part]) { const s = n >> 5; if (s >= a && s < b) draw(s, n & 31); } };
    each(other, (s, r) => { g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.roundRect(X(s) + z.w * 0.3, yOf(r) + z.h * 0.35, z.w * 0.4, z.h * 0.3, 4); g.fill(); });   // the other part, faintly
    each(this.part, (s, r) => cell(s, yOf(r), color(r), this.playing && s === now));
    each('drums', (s, r) => cell(s, z.drums + r * z.h, ['#ff5468', '#ffd91a', '#35c5ff'][r], this.playing && s === now));
    g.font = '700 12px Rubik, sans-serif'; g.textAlign = 'left'; g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = '#14031c';   // names along the left
    const say = (text, y) => { if (z.h < 11) return; g.strokeText(text, 5, y + z.h / 2); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(text, 5, y + z.h / 2); };
    for (let r = 0; r < z.rows; r++) say(KEYS[(tunePitch(t, this.part, r) % 12 + 12) % 12], yOf(r)); DRUMS.forEach((n, r) => say(n, z.drums + r * z.h));
    g.fillStyle = '#fff'; g.fillRect(X(head) - 1.5, 0, 3, z.H); g.beginPath(); g.moveTo(X(head) - 8, 0); g.lineTo(X(head) + 8, 0); g.lineTo(X(head), 11); g.fill();
    const s = $('t-pos'), most = Math.max(0, z.steps - z.fit); s.parentElement.hidden = most < 0.5; s.max = most; if (document.activeElement !== s) s.value = this.scroll;
  },

  /* ---------- The controls around it ---------- */
  ui() {
    const t = this.tune, set = (id, v) => { const i = $(id); if (document.activeElement !== i || i.tagName === 'SELECT') i.value = v; }; if (!t) return;
    set('t-name', this.song.name); set('t-bpm', t.bpm); for (const k of ['lead', 'bass', 'scale', 'key', 'bars', 'split']) set('t-' + k, t[k]);
    $('t-undo').disabled = !this.undoList.length; $('t-redo').disabled = !this.redoList.length; $('t-twice').disabled = t.bars >= TUNE.bars.at(-1);
    for (const b of $('t-parts').children) b.setAttribute('aria-checked', b.dataset.part === this.part);
    $('t-post').hidden = !Online.ready; $('t-post').disabled = this.song.posted === writeTune(t);
    $('t-post').lastElementChild.textContent = this.song.posted === writeTune(t) ? 'Published' : 'Publish';
  },
  wire() {
    const click = (id, f) => { $(id).onclick = f; }, c = $('t-grid'), free = f => e => { f(e.target.value); e.target.blur(); };
    const fill = (id, names, values) => names.forEach((n, i) => $(id).append(new Option(n, values ? values[i] : i)));
    fill('t-lead', LEADS); fill('t-bass', BASSES); fill('t-scale', SCALES.map(s => s[0])); fill('t-key', KEYS); fill('t-bars', TUNE.bars.map(n => n + ' bars'), TUNE.bars); fill('t-split', ['2 per beat', '4 per beat'], TUNE.splits);
    for (const k of ['lead', 'bass', 'scale', 'key', 'bars', 'split']) $('t-' + k).onchange = free(v => { this.setting(k, +v); if (k === 'lead' || k === 'bass') { this.part = k; this.ui(); if (!this.playing) { Sound.unlock(); Sound.note(this.tune, k, 4); } } });
    $('t-bpm').onchange = free(v => this.setting('bpm', clamp(Math.round(Number(v)) || 128, ...TUNE.bpm)));
    $('t-name').onchange = e => { this.song.name = e.target.value.replace(/\s+/g, ' ').trim().slice(0, 60) || 'My song'; this.save(); e.target.blur(); this.ui(); };
    for (const b of $('t-parts').children) b.onclick = () => { this.part = b.dataset.part; this.ui(); };
    click('t-back', () => this.leave()); click('t-play', () => this.play(!this.playing)); click('t-undo', () => this.swap(this.undoList, this.redoList)); click('t-redo', () => this.swap(this.redoList, this.undoList)); click('t-twice', () => this.twice()); click('t-post', () => this.publish()); click('t-songs', () => this.choose());
    $('t-pos').oninput = e => { this.scroll = +e.target.value; };
    c.addEventListener('pointerdown', e => { document.activeElement?.blur(); try { c.setPointerCapture(e.pointerId); } catch (x) { /* synthetic event */ } this.down(e); });
    c.addEventListener('pointermove', e => this.move(e)); for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, e => this.up(e));
    c.addEventListener('contextmenu', e => e.preventDefault()); c.addEventListener('wheel', e => { e.preventDefault(); this.slide((e.deltaX || e.deltaY) * (e.deltaMode === 1 ? 30 : 1) / this.sizes().w); }, { passive: false });
  },
  key(e) {
    const k = e.key.toLowerCase(), cmd = e.ctrlKey || e.metaKey;
    if (cmd && k === 'z') e.shiftKey ? this.swap(this.redoList, this.undoList) : this.swap(this.undoList, this.redoList); else if (cmd && k === 'y') this.swap(this.redoList, this.undoList);
    else if (cmd) return; else if (k === ' ' && e.target.tagName !== 'BUTTON') this.play(!this.playing); else if (k === 'escape') this.leave(); else if (k === 'arrowleft' || k === 'arrowright') { if (e.target.type === 'range') return; this.slide(k === 'arrowleft' ? -4 : 4); } else return;
    e.preventDefault();
  },
  /* The songs made in this browser. */
  choose() {
    this.play(false); const box = $('t-list');
    const draw = () => {
      box.textContent = '';
      for (const s of this.list()) {
        let t; try { t = readTune(s.code); } catch (e) { continue; }
        const row = el('div', 'song'), text = el('div'); text.append(el('b', '', s.name), el('small', '', `${t.bars} bars, ${t.bpm} beats per minute${s.posted ? ', published' : ''}`));
        const open = button('btn', '', s === this.song ? 'Open now' : 'Open', () => { if (s !== this.song) this.load(s); $('d-tunes').close(); }), bin = button('round', 'trash', '', () => {
          if (!bin.dataset.sure) { bin.dataset.sure = 1; bin.classList.add('sure'); $('d-tunes').querySelector('.error').textContent = `Press the bin again to delete “${s.name}”.`; return; }
          delete Store.tunes[s.id]; Store.keep('tunes'); $('d-tunes').querySelector('.error').textContent = ''; if (s === this.song) { const next = this.list()[0]; next ? this.load(next) : this.fresh(); } draw();
        }); open.type = bin.type = 'button'; bin.setAttribute('aria-label', 'Delete ' + s.name); row.append(text, open, bin); box.append(row);
      }
      if (!box.children.length) box.append(el('p', 'stat', 'Songs you make are kept here.'));
    };
    $('d-tunes').querySelector('.error').textContent = ''; draw(); App.dialog('d-tunes', { fresh: () => { this.fresh(); } });
  },
  publish() {
    this.play(false); const d = $('d-tune'), name = $('y-name'), nick = $('y-nick'), err = d.querySelector('.error'), go = d.querySelector('[value=post]'), t = readTune(writeTune(this.tune)), song = this.song, use = this.use; let busy = false;
    if (TUNE.parts.reduce((n, p) => n + t.notes[p].size, 0) < 4) return App.toast('Put in some notes first.');
    name.value = song.name; nick.value = Store.settings.nickname; err.textContent = ''; go.disabled = false; d.querySelector('.stat').textContent = song.posted ? 'This adds your latest version as a new song. The one you published before stays as it is.' : 'Everyone will be able to hear it and use it in their levels.';
    const send = async () => {
      const tidy = i => i.value.replace(/\s+/g, ' ').trim(), about = { name: tidy(name), author: tidy(nick) };
      if (!about.name) { err.textContent = 'Give the song a name.'; return name.focus(); } if (!about.author) { err.textContent = 'Type a nickname first.'; return nick.focus(); }
      Store.settings.nickname = about.author; Store.keep('settings'); busy = true; go.disabled = true; err.textContent = '';
      try {
        const code = writeTune(t), bytes = new TextEncoder().encode(code).buffer, beats = writeBeats({ bpm: t.bpm, first: 0 }), s = await Online.postSong({ ...about, beats, seconds: tuneSeconds(t) }, bytes);
        Songs.known.set(s.id, s); Songs.checked.add(s.id); Songs.put(s.id, { tune: t }); Songs.keep({ ...s, bytes });
        song.posted = code; song.name = about.name; if (Store.tunes[song.id]) Store.keep('tunes'); use?.({ id: s.id, beats }); busy = false; d.close(); this.ui();
        App.toast(use ? 'Published, and used in your level' : 'Published! Levels can use it from Level settings, Player songs.');
      } catch (e) { busy = false; go.disabled = false; err.textContent = e.message; }
    };
    App.dialog('d-tune', { post: () => { if (!busy) send(); return true; }, close: () => busy }); d.oncancel = e => { if (busy) e.preventDefault(); };
  }
};
