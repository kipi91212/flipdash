/* songbox.js: the two windows for uploaded songs, opened from Level settings.
 * SongList: find one, listen, use it, or upload another. BeatBox: say where the beats are. */

const SongList = {
  songs: [], last: null, more: false, busy: false, error: '', playing: null,

  open(use) {
    this.use = use; const file = $('u-file'), d = $('d-songs');
    this.fail(''); file.value = '';
    $('u-pick').onclick = () => file.click(); $('u-make').onclick = () => { $('d-songs').close(); $('d-level').close(); TuneBox.open('edit', use); };
    file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) this.pick(f); };
    App.dialog('d-songs', {}, () => this.hear(null));
    d.scrollTop = 0; this.fetch(true);
  },
  fail(text) { $('d-songs').querySelector('.error').textContent = text; },
  async fetch(fresh) {
    if (this.busy) return;
    if (fresh) { this.songs = []; this.last = null; }
    this.busy = true; this.error = ''; this.draw();
    try { const p = await Online.listSongs(this.last), have = new Set(this.songs.map(s => s.id)); this.songs.push(...p.songs.filter(s => !have.has(s.id))); this.last = p.last; this.more = p.more; }
    catch (e) { this.error = e.message; this.more = false; }
    this.busy = false; this.draw();
  },
  draw() {
    const box = $('u-list'); box.textContent = '';
    for (const s of this.songs) {
      const row = el('div', 'song'), text = el('div'), on = this.playing === s.id;
      text.append(el('b', '', s.name), el('small', '', `by ${s.author}, ${clock(s.seconds)}`)); row.append(text);
      const play = button('round', on ? 'stop' : 'play', '', () => this.hear(on ? null : s)); play.setAttribute('aria-label', (on ? 'Stop ' : 'Listen to ') + s.name); play.type = 'button';
      const use = button('btn', '', 'Use', () => { Songs.known.set(s.id, s); this.use({ id: s.id, beats: s.beats }); $('d-songs').close(); Songs.load(s.id).catch(e => App.toast(e.message)); App.toast(`Now using “${s.name}”`); }); use.type = 'button';
      row.append(play, use);
      if (s.uid === Online.uid) { const bin = button('round', 'trash', '', () => this.remove(s, bin)); bin.type = 'button'; bin.setAttribute('aria-label', 'Delete ' + s.name); row.append(bin); }
      box.append(row);
    }
    if (this.error) { const again = button('btn', 'turn', 'Try again', () => this.fetch(!this.songs.length)); again.type = 'button'; box.append(el('p', 'error', this.error), again); }
    else if (this.busy) box.append(el('p', 'stat', 'Loading songs'));
    else if (this.more) { const m = button('btn', 'plus', 'Show more', () => this.fetch(false)); m.type = 'button'; box.append(m); }
    else if (!this.songs.length) box.append(el('p', 'stat', 'There are no songs yet. Make the first one!'));
  },
  async hear(s) {
    if (this.playing) Sound.stop();
    this.playing = s?.id || null; this.draw(); if (!s) return;
    this.fail(Songs.ready(s) ? '' : 'Getting the song…');
    try { await Songs.load(s.id); if (this.playing === s.id && $('d-songs').open) { this.fail(''); Sound.start({ id: s.id, beats: s.beats }); } }
    catch (e) { if (this.playing === s.id) { this.playing = null; this.fail(e.message); this.draw(); } }
  },
  /* Deleting asks once more on the button itself. */
  async remove(s, bin) {
    if (!bin.dataset.sure) { bin.dataset.sure = 1; bin.classList.add('sure'); this.fail(`Levels that use “${s.name}” will lose their music. Press the bin again to delete it.`); return; }
    bin.disabled = true;
    try { await Online.removeSong(s); if (this.playing === s.id) this.hear(null); Songs.forget(s.id); this.songs = this.songs.filter(q => q.id !== s.id); this.fail(''); this.draw(); App.toast('Song deleted'); }
    catch (e) { this.fail(e.message); bin.disabled = false; }
  },

  async pick(f) {
    this.hear(null); this.fail('');
    if (f.size > Songs.MAX_BYTES) return this.fail(`That file is ${(f.size / 1e6).toFixed(1)} MB, and a song can be up to ${Songs.MAX_BYTES / 1e6} MB. Save it as an MP3 at 128 kbps, which fits about 4 minutes, and try again.`);
    const go = $('u-pick'); go.disabled = true; this.fail('Opening the song…');
    try {
      const bytes = await f.arrayBuffer(), buffer = await Songs.decode(bytes);
      if (buffer.tune) throw new Error('This browser cannot play that file.');
      if (buffer.duration > Songs.MAX_SECONDS) throw new Error(`A song can be up to ${Songs.MAX_SECONDS / 60} minutes long.`);
      if (!$('d-songs').open) return;
      Songs.buffers.set('draft', buffer); this.fail('');
      BeatBox.open({ id: 'draft', beats: 'b120,0', name: f.name.replace(/\.[^.]*$/, '').replace(/[_\s]+/g, ' ').trim().slice(0, 60), done: (beats, about, step) => this.send(bytes, buffer, beats, about, step) });
    } catch (e) { this.fail(e.message); } finally { go.disabled = false; }
  },
  async send(bytes, buffer, beats, { name, author }, step) {
    const s = await Online.postSong({ name, author, beats, seconds: buffer.duration }, bytes, step);
    Songs.known.set(s.id, s); Songs.checked.add(s.id); Songs.put(s.id, buffer); Songs.keep({ ...s, bytes });
    this.use({ id: s.id, beats }); $('d-songs').close(); App.toast('Song uploaded, and used in this level');
  }
};
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const BeatBox = {
  job: null, how: 'tempo', at: 0, marks: [], ticked: 0, busy: false,

  /* job: { id, beats, name (only when uploading), done(beats, about, step) } */
  open(job) {
    const d = $('d-beats'), b = readBeats(job.beats), err = d.querySelector('.error'), save = d.querySelector('[value=save]'), fresh = job.name != null;
    this.job = job; this.buffer = Songs.buffers.get(job.id); this.at = 0; this.busy = false; this.peaks = null; err.textContent = '';
    this.marks = b.marks ? [...b.marks] : []; this.taps = [];
    d.querySelector('h2').textContent = fresh ? 'Upload a song' : 'Beat lines'; $('g-about').hidden = !fresh; save.disabled = false;
    save.replaceChildren(icon(fresh ? 'globe' : 'music'), fresh ? 'Upload song' : 'Save beat lines');
    $('g-name').value = job.name || ''; $('g-nick').value = Store.settings.nickname;
    $('g-bpm').value = b.marks ? 120 : b.bpm; $('g-first').value = b.marks ? 0 : b.first; $('g-seek').max = this.buffer.duration;
    for (const c of $('g-how').children) c.onclick = () => this.setHow(c.dataset.how);
    $('g-play').onclick = () => this.play(!this.live());
    $('g-seek').oninput = e => { const on = this.live(); this.play(false); this.at = +e.target.value; if (on) this.play(true); };
    $('g-tap').onpointerdown = e => { e.preventDefault(); this.tap(); };
    $('g-tap').onclick = e => { if (e.detail === 0) this.tap(); };   // pressed with the keyboard
    $('g-clear').onclick = () => { this.marks = []; this.taps = []; };
    $('g-even').onclick = () => this.even();
    $('g-wave').onpointerdown = e => this.touch(e);
    d.onkeydown = e => { if (this.how === 'tap' && e.key === ' ' && e.target.type !== 'text') { e.preventDefault(); if (!e.repeat) this.tap(); } };
    d.onkeyup = e => { if (this.how === 'tap' && e.key === ' ' && e.target.type !== 'text') e.preventDefault(); };
    this.setHow(b.marks ? 'tap' : 'tempo');
    App.dialog('d-beats', { save: () => { this.save(fresh, err, save); return true; }, close: () => this.busy }, () => { this.play(false); this.job = null; Songs.buffers.delete('draft'); });
    d.oncancel = e => { if (this.busy) e.preventDefault(); };
    d.scrollTop = 0; $('g-play').focus({ preventScroll: true });
  },
  setHow(how) {
    this.how = how; for (const c of $('g-how').children) c.setAttribute('aria-checked', c.dataset.how === how);
    $('g-tempo').hidden = how !== 'tempo'; $('g-taps').hidden = how !== 'tap';
    $('g-help').textContent = how === 'tempo' ? 'Press play: you hear a tick on every beat. Tap the picture where the first beat is.' : 'Press the button (or Space) on every beat while the song plays. Tap the picture to add or remove one line.';
  },
  beats() {
    if (this.how === 'tap') return { marks: this.marks };
    return { bpm: clamp(Number($('g-bpm').value) || 0, 20, 400), first: clamp(Number($('g-first').value) || 0, -600, 600) };
  },
  live() { return !!this.sound && Sound.run === this.sound; },
  now() { return this.live() ? clamp(Sound.position(), 0, this.buffer.duration) : this.at; },
  play(on) {
    if (this.live()) { this.at = this.now(); Sound.stop(0.04); }
    this.sound = null;
    if (on) { Sound.unlock(); if (this.at > this.buffer.duration - 0.1) this.at = 0; Sound.start({ id: this.job.id }, this.at); this.sound = Sound.run; this.ticked = this.at; this.taps = []; }
    const b = $('g-play'); b.querySelector('use').setAttribute('href', on ? '#i-stop' : '#i-play'); b.setAttribute('aria-label', on ? 'Stop' : 'Play');
  },
  add(t) { this.marks = this.marks.filter(m => Math.abs(m - t) > 0.09); this.marks.push(t); this.marks.sort((a, b) => a - b); if (this.marks.length > 6000) this.marks.pop(); },
  /* A tap marks what is heard now. Going over a part again replaces the lines tapped there before. */
  tap() {
    if (!this.live()) return this.play(true);
    const t = Math.round(this.now() * 1000) / 1000, last = this.taps.at(-1);
    if (last != null && t > last && t - last < 2) this.marks = this.marks.filter(m => m <= last + 0.001 || m >= t);
    this.add(t); this.taps.push(t); this.flash = performance.now();
  },
  /* Find the steady tempo that fits the taps best, and carry on with that. */
  even() {
    const m = this.marks, err = $('d-beats').querySelector('.error'); err.textContent = '';
    if (m.length < 8) { err.textContent = 'Tap at least 8 beats first.'; return; }
    const gaps = m.slice(1).map((t, i) => t - m[i]).sort((a, b) => a - b), gap = gaps[gaps.length >> 1];
    let n = 0; const pts = m.map((t, i) => { if (i) n += Math.max(1, Math.round((t - m[i - 1]) / gap)); return [n, t]; });   // beats that were missed are counted too
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const len = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
    let bpm = 60 / len; if (Math.abs(bpm - Math.round(bpm)) < 0.35) bpm = Math.round(bpm);   // most songs have a whole number
    if (!(bpm >= 20 && bpm <= 400)) { err.textContent = 'Those beats are too uneven to find a tempo.'; return; }
    const first = my - mx * 60 / bpm;
    $('g-bpm').value = +bpm.toFixed(2); $('g-first').value = +(first - Math.floor(first / (60 / bpm)) * 60 / bpm).toFixed(3); this.setHow('tempo');
  },
  SPAN: 5,   // seconds across the picture
  touch(e) {
    const c = $('g-wave'), r = c.getBoundingClientRect(), t = clamp(this.now() + ((e.clientX - r.left) / r.width - 0.35) * this.SPAN, 0, this.buffer.duration);
    if (this.how === 'tempo') { $('g-first').value = t.toFixed(3); return; }
    const near = this.marks.find(m => Math.abs(m - t) < this.SPAN * 12 / r.width);
    if (near != null) this.marks = this.marks.filter(m => m !== near); else this.add(Math.round(t * 1000) / 1000);
  },
  /* The loudest moment in each hundredth of a second. */
  shape() {
    const a = this.buffer.getChannelData(0), step = this.buffer.sampleRate / 100, out = new Float32Array(Math.ceil(a.length / step)); let top = 0.01;
    for (let i = 0; i < out.length; i++) { let p = 0; for (let j = Math.floor(i * step), end = Math.min(a.length, j + step); j < end; j += 4) p = Math.max(p, Math.abs(a[j])); out[i] = p; top = Math.max(top, p); }
    return out.map(p => p / top);
  },
  frame() {
    if (!this.job) return;
    let t = this.now(); if (this.sound && (!this.live() || t >= this.buffer.duration)) { this.play(false); t = this.at; }
    const b = this.beats(), c = $('g-wave'), d = App.R.dpr, w = c.width = Math.round(c.clientWidth * d), h = c.height = Math.round(c.clientHeight * d), g = c.getContext('2d'), X = s => ((s - t) / this.SPAN + 0.35) * w;
    if (this.live()) { if (beatsBetween(b, this.ticked + 1e-6, t).some(q => q[1] < 2 && !this.taps.includes(q[0]))) Sound.fx('tick'); this.ticked = t; }
    this.peaks ||= this.shape();
    g.fillStyle = INK; g.fillRect(0, 0, w, h);
    const from = t - 0.35 * this.SPAN, bar = Math.max(1, w / this.SPAN / 100);
    g.fillStyle = '#b56bff'; for (let i = Math.max(0, Math.floor(from * 100)); i < Math.min(this.peaks.length, (from + this.SPAN) * 100); i++) { const p = this.peaks[i] ** 1.5 * h * 0.9; g.fillRect(X(i / 100), (h - p) / 2, bar, Math.max(d, p)); }
    for (const [s, kind] of beatsBetween(b, from, from + this.SPAN)) { if (s > this.buffer.duration) break; const x = [3, 2, 1][kind] * d; g.fillStyle = ['#ff9a1f', '#ffe14a', '#4dff88'][kind]; g.globalAlpha = [1, 1, 0.55][kind]; g.fillRect(X(s) - x / 2, 0, x, h); }
    g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(X(t) - 1.5 * d, 0, 3 * d, h);
    const seek = $('g-seek'); if (document.activeElement !== seek || this.live()) seek.value = t;
    $('g-time').textContent = clock(t);
    $('g-tap').textContent = !this.live() ? 'Start tapping' : this.taps.length ? `Tapped ${this.taps.length}` : 'Tap on every beat'; $('g-tap').classList.toggle('hit', performance.now() - (this.flash || 0) < 90);
    $('g-even').disabled = this.marks.length < 8; $('g-clear').disabled = !this.marks.length;
  },
  async save(fresh, err, button) {
    if (this.busy) return; err.textContent = '';
    if (this.how === 'tap' && !this.marks.length) { err.textContent = 'Tap some beats first, or type the tempo.'; return; }
    if (this.how === 'tempo' && !(Number($('g-bpm').value) >= 20 && Number($('g-bpm').value) <= 400)) { err.textContent = 'The tempo has to be between 20 and 400 beats per minute.'; return; }
    const tidy = id => $(id).value.replace(/\s+/g, ' ').trim(), about = { name: tidy('g-name'), author: tidy('g-nick') }, beats = writeBeats(this.beats());
    if (fresh && !about.name) { err.textContent = 'Give the song a name.'; $('g-name').focus(); return; }
    if (fresh && !about.author) { err.textContent = 'Type a nickname first.'; $('g-nick').focus(); return; }
    if (beats.length > 20000) { err.textContent = 'That is too many beat lines.'; return; }
    if (!fresh) { this.job.done(beats); $('d-beats').close(); return; }
    Store.settings.nickname = about.author; Store.keep('settings');
    this.play(false); this.busy = true; button.disabled = true;
    try { await this.job.done(beats, about, p => { button.textContent = `Uploading ${Math.round(p * 100)}%`; }); this.busy = false; $('d-beats').close(); }
    catch (e) { this.busy = false; err.textContent = e.message; button.disabled = false; button.replaceChildren(icon('globe'), 'Upload song'); }
  }
};
