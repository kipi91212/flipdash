/* sound.js: music and effects, all synthesised, so there are no audio files. The only recordings
 * are songs that players upload (songs.js); those are named by { id, beats } instead of a number. Songs that
 * players make (tunes.js) are named like that too, but are played note by note like the built-in ones.
 *
 * A song is a loop of chords plus 16-step patterns. In `lead`, a digit is a note of the
 * current chord (3 and up are the same notes an octave higher) and '.' is a rest.
 * Levels name a built-in song by its place in the list, so add new ones at the end. */
const SONGS = [
  { name: 'Skyline', bpm: 134, root: 45, chords: [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]], lead: ['0.2.4.2.5.4.2.4.', '4.4.5..4.2..0.2.'], bass: 'x..x..x.x..x..x.' },
  { name: 'Tidal', bpm: 126, root: 43, chords: [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [-5, -1, 2]], lead: ['0..2..4..2..5.4.', '5.4.2.4.5...4.2.'], bass: 'x.x...x.x.x...x.' },
  { name: 'Overgrowth', bpm: 142, root: 40, chords: [[0, 3, 7], [5, 8, 12], [-2, 2, 5], [3, 7, 10]], lead: ['02450245024502.4', '5..5..4.2..2..4.'], bass: 'x.xx..x.x.xx..x.' },
  { name: 'Afterglow', bpm: 118, root: 47, chords: [[0, 3, 7], [-5, -2, 2], [-4, 0, 3], [-2, 2, 5]], lead: ['4...2...5...4.2.', '0.2.4.5.4.2.0...'], bass: 'x...x.x.x...x.x.' }
];

/* Pieces by kipi91212, from the scores at musescore.com/user/55494878, written out note by note: [tune, bass]
 * for every bar. A note's length follows the colon, in sixteenths; without one it is 2. + joins notes into a
 * chord. drums, in sixteenths: k kick, s snare, h hat. They are played at one tempo and repeat from the start. */
SONGS.push(
  { name: 'Cubadoid in C minor', by: 'kipi91212', bpm: 132, parts: [
    { beats: 7, drums: 'k.h.s.h.k.h.s.h.k.h.s.h.s.h.', bars: [
      ['c4 d4 eb4 f4 g4:4 g3:4 g3:4 eb4:4 eb4:4', 'c2:4 c2:4 g2+eb2+c2:4 eb2+c2:4 eb2+c2:4 g2+c2:4 g2+c2:4'],
      ['c4 d4 eb4 f4 g4:4 g3:4 g3:4 g4:4 g4:4', 'c2:4 c2:4 g2+eb2+c2:4 eb2+c2:4 eb2+c2:4 g2+c2:4 g2+c2:4'],
      ['c4 d4 eb4:4 g4:4 eb5:4 g4:4 c5:8', 'g2+eb2+c2:8 g2:4 g2:4 g2:4 g3+eb3+c3:8'],
      ['c4 d4 eb4:4 c4:4 ab4:4 c4:4 eb4:8', 'g3+c3:4 c3+g2:4 g3+c3:4 c3+g2:4 g3+c3:4 c3+g2:4 g3+c3:4'],
      ['c4 d4 eb4:4 c4:4 ab4:4 c4:4 bb4:4 c4:4', 'c3+g2:4 g3+c3:4 c3+g2:4 g3+c3:4 c3+g2:4 g3+c3:4 c3+g2:4'] ] },
    { beats: 2, drums: 'k.h.s.h.', bars: [
      ['c5:8', 'eb4+g3+c3:8'] ] },
    { beats: 7, drums: 'k.h.s.h.k.h.s.h.k.h.s.h.s.h.', bars: [
      ['c5 bb4 ab4 g4 f4:4 eb4:4 d4:4 c4:8', 'g3+eb3+c3:12 eb3:4 d3:4 c3:8'] ] },
    { beats: 7, drums: 'k.h.s.h.k.h.s.h.k.h.s.h.s.h.', bars: [
      ['c4 d4 eb4 f4 g4:4 g3:4 g3:4 eb4:4 eb4:4', 'c2:4 c2:4 g2+eb2+c2:4 eb2+c2:4 eb2+c2:4 g2+c2:4 g2+c2:4'],
      ['c4 d4 eb4 f4 g4:4 g3:4 g3:4 g4:4 g4:4', 'c2:4 c2:4 g2+eb2+c2:4 eb2+c2:4 eb2+c2:4 g2+c2:4 g2+c2:4'],
      ['c4 d4 eb4:4 g4:4 eb5:4 g4:4 c5:8', 'g2+eb2+c2:8 g2:4 g2:4 g2:4 g3+eb3+c3:8'],
      ['c4 d4 eb4:4 c4:4 ab4:4 c4:4 eb4:8', 'g3+c3:4 c3+g2:4 g3+c3:4 c3+g2:4 g3+c3:4 c3+g2:4 g3+c3:4'],
      ['c4 d4 eb4:4 c4:4 ab4:4 c4:4 bb4:4 c4:4', 'c3+g2:4 g3+c3:4 c3+g2:4 g3+c3:4 c3+g2:4 g3+c3:4 c3+g2:4'] ] },
    { beats: 2, drums: 'k.h.s.h.', bars: [
      ['c5:8', 'eb4+g3+c3:8'] ] },
    { beats: 7, drums: 'k.h.s.h.k.h.s.h.k.h.s.h.s.h.', bars: [
      ['c5 d5 eb5 f5 eb5 d5 c5 eb5 d5 c5 bb4 db5 c5 bb4', 'eb4+c4+g3:8 eb4+c4+g3:8 f4+d4+bb3:8 eb4+c4+ab3:4'],
      ['ab4 cb5 bb4 ab4 g4 bb4 ab4 g4 f4 ab4 g4 f4 e4:3 c4:1', 'eb4+c4+ab3:4 eb4+d4+bb3:8 eb4+c4+g3:8 c4+g3+eb3:8'] ] },
    { beats: 4, drums: 'k.......s.......', bars: [
      ['ab4:16', 'g3+eb3+c3:16'],
      ['g4:16', 'f3+d3+bb2:16'],
      ['eb4:16', 'eb3+c3+g2:16'],
      ['d4 c4 d4 eb4 g4:4 g3:4', 'f3+d3+bb2:16'] ] },
    { beats: 4, drums: 'k.h.s.h.k.h.s.h.', bars: [
      ['ab4:16', 'g3+eb3+c3:16'],
      ['g4:16', 'f3+d3+bb2:16'],
      ['eb4:16', 'eb3+c3+g2:16'],
      ['d4 c4 d4 eb4 g4:4 g3:4', 'f3+d3+bb2:16'] ] },
    { beats: 4, drums: 'k.h.s.h.k.h.s.h.', bars: [
      ['c4:3 d4:1 eb4:3 f4:1 g4 g3 g4 g3', 'c3:4 g3+eb3:4 c3:4 g3+eb3:4'],
      ['ab4:3 g4:1 f4 ab4 g4 f4 eb4 d4', 'c3:4 g3+eb3:4 c3:4 g3+eb3:4'],
      ['c4:3 d4:1 eb4 ab4 c5 g4 eb5 g4', 'c3:4 g3+eb3:4 c3:4 g3+eb3:4'],
      ['c5:16', 'c3:4 g3+eb3:4 c3:4 g3+eb3:4'],
      ['c5:3 bb4:1 ab4 c5 bb4 ab4 g4:3 bb4:1', 'c3:4 g3+eb3:4 c3:4 g3+eb3:4'],
      ['c4:3 c4:1 c4 c4 c4:8', 'c3:4 g3+eb3:4 c3:4 g3+eb3:4'] ] },
    { beats: 7, drums: 'k.h.s.h.k.h.s.h.k.h.s.h.s.h.', bars: [
      ['c4 d4 eb4 f4 g4:4 c4:4 eb4:4 c4:4 g4:4', 'g3+eb3+c3:12 c3:4 eb3:4 c3:4 g3:4'],
      ['ab4 g4 f4 ab4 g4:4 f4:4 eb4:4 g3:4 c4:4', 'ab3+f3+d3:12 f3:4 eb3:4 g2:4 c3:4'] ] },
    { beats: 8, drums: 'k.h.s.h.k.h.s.h.k.h.s.h.k.h.s.h.', bars: [
      ['c5 d5 eb5 f5 g5:4 c5:4 eb5:4 c5:4 g5:8', 'g3+eb3+c3:12 c3:4 eb3:4 c3:4 g3:8'],
      ['ab5 g5 f5 ab5 g5:4 f5:4 eb5:4 g4:4 c5:8', 'ab3+f3+d3:4 ab3+f3+d3:8 f3:4 eb3:4 g2:4 c3:8'] ] } ] },
  { name: 'Halloween March', by: 'kipi91212', bpm: 120, parts: [
    { beats: 2, drums: 'k.h.k.h.', bars: [
      ['c4:4 c4 eb4', 'c3:4 c3:4'],
      ['g4:4 g4 eb4', 'bb2:4 bb2:4'],
      ['ab4 eb4 eb4 ab4', 'ab2:4 ab2:4'],
      ['g4 eb4 eb4 g4', 'g2:4 g2:4'],
      ['c4:4 c4 eb4', 'c3:4 c3:4'],
      ['g4:4 g4 eb4', 'bb2:4 bb2:4'],
      ['ab4 bb4 ab4 f4', 'ab2:4 ab2:4'],
      ['g4 ab4 g4:4', 'g2:4 g2:4'] ] },
    { beats: 2, drums: 'k.h.s.h.', bars: [
      ['c5 g4 c5:4', 'c3:4 c3:4'],
      ['c5 d5 eb5:4', 'bb2:4 bb2:4'],
      ['ab4 c5 d5 eb5', 'ab2:4 ab2:4'],
      ['d5 c5 bb4:4', 'g2:4 g2:4'],
      ['c5 g4 c5:4', 'c3:4 c3:4'],
      ['d5:1 eb5:1 d5:1 c5:1 bb4:4', 'bb2:4 bb2:4'],
      ['c5 c5 ab5 c5', 'ab2:4 ab2:4'],
      ['g5 eb5:1 d5:1 c5 bb4', 'g2:4 g2:4'],
      ['c4:4 c4 eb4', 'c3:4 c3:4'],
      ['g4:4 g4 eb4', 'bb2:4 bb2:4'],
      ['ab4 f4 f4 ab4', 'f2:4 f2:4'],
      ['g4 d4 eb4 g4', 'c3:4 c3:4'],
      ['c4:4 c4 eb4', 'ab2:4 ab2:4'],
      ['g4:4 g4 eb4', 'g2:4 g2:4'],
      ['c5 c5 bb4 d5', 'c3:4 bb2:4'],
      ['eb5 d5 c5:4', 'c3:4 c3:4'] ] },
    { beats: 2, drums: 'khhhshhh', bars: [
      ['c5:1 c4:1 g4:1 bb4:1 c5:1 c4:1 g4:1 eb5:1', 'c4+c3:4 c4+c3:4'],
      ['d5:1 d4:1 g4:1 c5:1 d5:1 g4:1 c5:1 d5:1', 'bb3+bb2:4 bb3+bb2:4'],
      ['eb5:1 ab4:1 c5:1 d5:1 eb5:1 c5:1 f5:1 eb5:1', 'ab3+ab2:4 ab3+ab2:4'],
      ['d5:1 d4:1 g4:1 c5:1 d5:1 g4:1 c5:1 d5:1', 'g3+g2:4 g3+g2:4'],
      ['eb5:1 g4:1 c5:1 d5:1 eb5:1 d5:1 eb5:1 f5:1', 'c4+c3:4 c4+c3:4'],
      ['d5:1 g4:1 bb4:1 c5:1 d5:1 g4:1 eb5:1 d5:1', 'bb3+bb2:4 bb3+bb2:4'],
      ['eb5:1 ab4:1 c5:1 d5:1 eb5:1 ab4:1 f5:1 eb5:1', 'ab3+ab2:4 ab3+ab2:4'],
      ['d5:1 c5:1 bb4:1 g4:1 bb4:1 c5:1 d5', 'g3+g2:4 g3+g2:4'] ] } ] },
  { name: 'Journey of the Sailors', by: 'kipi91212', bpm: 200, pulse: 3, parts: [   // pulse: the lights beat once every 3 beats
    { beats: 3, drums: 'k...h...h...', bars: [
      ['f4:4 f4 ab4 f4:4', 'f2:4 f3+c3:4 f3+c3:4'],
      ['g4:4 g4 ab4 g4:4', 'eb2:4 eb3+bb2:4 eb3+bb2:4'],
      ['eb4:4 c4:4 eb4:4', 'c2:4 c3+g2:4 c3+g2:4'],
      ['f4:12', 'f2:4 f3+c3:4 f3+c3:4'],
      ['f4:4 f4 eb4 f4 ab4', 'f2:4 f3+c3:4 f3+c3:4'],
      ['bb4:4 ab4:4 g4:4', 'eb2:4 eb3+bb2:4 eb3+bb2:4'],
      ['f4:4 g4 f4 eb4 c4', 'db2:4 db3+ab2:4 db3+ab2:4'],
      ['f4:12', 'f2:4 f3+c3:4 f3+c3:4'],
      ['f4:4 ab4 g4 f4:4', 'f2:4 f3+c3:4 f3+c3:4'],
      ['g4:4 ab4 g4 ab4 c5', 'eb2:4 eb3+bb2:4 eb3+bb2:4'],
      ['eb5+c5:4 eb5+c5:4 db5:4', 'db3:4 db4+ab3:4 db4+ab3:4'],
      ['c5:8 bb4:4', 'ab2:4 ab3+eb3:4 ab3+eb3:4'],
      ['ab4:4 g4 ab4 g4:4', 'f2:4 f3+c3:4 f3+c3:4'],
      ['g4:4 eb4 g4 eb4:4', 'eb2:4 eb3+bb2:4 eb3+bb2:4'],
      ['eb4:4 c4:4 eb4:4', 'ab2:4 eb3+c3:4 eb3+c3:4'],
      ['f4:12', 'f2:4 f3+c3:4 f3+c3:4'] ] },
    { beats: 3, drums: 'k.h.h.s.h.h.', bars: [
      ['', 'f2:4 f2 f3+c3:4 f3+c3'],
      ['', 'f2:4 f2 f3+c3:4 f3+c3'],
      ['f4:6 f4 ab4 f4', 'f2:4 f2 f3+c3:4 f3+c3'],
      ['c5:6 c5 bb4 ab4', 'eb2:4 eb2 eb3+bb2:4 eb3+bb2'],
      ['ab4:6 g4 ab4 g4', 'db2:4 db2 db3+ab2:4 db3+ab2'],
      ['f4:12', 'f2:4 f2 f3+c3:4 f3+c3'],
      ['f4:6 f4 ab4 f4', 'f2:4 f2 f3+c3:4 f3+c3'],
      ['g4:6 g4 f4 eb4', 'eb2:4 eb2 eb3+bb2:4 eb3+bb2'],
      ['eb4:6 eb4 c4 eb4', 'c2:4 c2 c3+g2:4 c3+g2'],
      ['f4:12', 'f2:4 f2 f3+c3:4 f3+c3'],
      ['f4:6 eb4 f4 ab4', 'f2:4 f2 f3+c3:4 f3+c3'],
      ['bb4:6 bb4 ab4 g4', 'bb1:4 bb1 bb2+f2:4 bb2+f2'],
      ['g4:6 g4 ab4 g4', 'eb2:4 eb2 eb3+bb2:4 eb3+bb2'],
      ['c5:12', 'f2:4 f2 f3+c3:4 f3+c3'],
      ['f4:6 eb4 f4 ab4', 'f2:4 f2 f3+c3:4 f3+c3'],
      ['bb4:6 bb4 ab4 g4', 'bb1:4 bb1 bb2+f2:4 bb2+f2'],
      ['g4:6 eb4 c4 eb4', 'eb2:4 eb2 eb3+bb2:4 eb3+bb2'],
      ['f4:12', 'f2:4 f2 f3+c3:4 f3+c3'] ] } ] }
);
/* What happens at every sixteenth of such a song, and where its bars start. */
function scoreOf(song) {
  if (song.score) return song.score;
  const steps = [], starts = new Set(), midi = n => { const [, l, a, o] = /^([a-g])(b*)(\d)$/.exec(n); return { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[l] - a.length + 12 * (+o + 1); };
  let at = 0;
  for (const part of song.parts) for (const [tune, bass] of part.bars) {
    const size = part.beats * 4; starts.add(at / 2);
    for (let i = 0; i < size; i++) steps[at + i] = { drum: part.drums[i], tune: null, bass: null };
    for (const [text, k] of [[tune, 'tune'], [bass, 'bass']]) { let i = at; for (const token of text.split(' ').filter(Boolean)) { const [notes, len] = token.split(':'), n = +len || 2; steps[i][k] = { notes: notes.split('+').map(midi), len: n }; i += n; } }
    at += size;
  }
  return song.score = { steps, starts, intro: song.parts[0].beats * 8 };   // intro: two bars without the snare
}

/* What the menus play: soft, without drums. Not in the list that levels choose from. */
const MENU_SONG = { name: 'Menu', soft: true, bpm: 104, root: 45, chords: [[0, 3, 7, 10], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 9]], lead: ['0.4.2...5.4.6...', '4...2.5...6.4.2.', '0.2.4.5.6...4...', '6.5.4.2.0...2...'], bass: 'x.....x.x.......' };

/* ---------- Where the beats of a song are ----------
 * Built-in songs have a steady tempo. An uploaded one says it as text: "b" + tempo + "," + the
 * first beat in milliseconds, or "m" + the time of every beat in milliseconds, each counted from
 * the one before and written in base 36. */
const BEATS = new Map();
function readBeats(text) {
  if (!BEATS.has(text)) {
    let b = { bpm: 120, first: 0 };
    if (text[0] === 'b') { const [bpm, first] = text.slice(1).split(',').map(Number); if (bpm >= 20 && bpm <= 400 && Math.abs(first) < 600000) b = { bpm, first: first / 1000 }; }
    else if (text[0] === 'm') { let t = 0; const marks = []; for (const d of text.slice(1).split('.')) { const n = parseInt(d, 36); if (n >= 0 && marks.length < 6000) marks.push((t += n) / 1000); } b = { marks }; }
    if (BEATS.size > 50) BEATS.clear();
    BEATS.set(text, b);
  }
  return BEATS.get(text);
}
const writeBeats = b => b.marks ? 'm' + b.marks.map(t => Math.round(t * 1000)).sort((x, y) => x - y).filter((t, i, a) => t !== a[i - 1]).map((t, i, a) => (t - (a[i - 1] || 0)).toString(36)).join('.') : `b${+Number(b.bpm).toFixed(3)},${Math.round(b.first * 1000)}`;
function songBeats(song) {
  if (song?.id) return readBeats(song.beats);
  const s = SONGS[song] || SONGS[0];
  return s.beats ||= { bpm: s.bpm, first: 0, pulse: s.pulse || 1, ...(s.parts && { starts: scoreOf(s).starts, loop: scoreOf(s).steps.length / 2 }) };   // starts: its bars, counted in half beats
}
/* How recently a beat fell at time t: 1 on the beat, down to 0 just before the next. */
function beatPulse(b, t) {
  if (!b.marks) { const n = (t - b.first) * b.bpm / 60 / (b.pulse || 1); return 1 - (n - Math.floor(n)); }
  let lo = 0, hi = b.marks.length;
  while (lo < hi) { const mid = lo + hi >> 1; b.marks[mid] <= t ? lo = mid + 1 : hi = mid; }
  if (!lo) return 0;
  const from = b.marks[lo - 1], gap = Math.min(1, (b.marks[lo] ?? from + 0.5) - from);
  return Math.max(0, 1 - (t - from) / gap);
}
/* The beats between two times: [time, kind], where kind is 0 for a bar, 1 for a beat, 2 for a half. */
function beatsBetween(b, from, to) {
  from = Math.max(0, from);
  if (b.marks) return b.marks.filter(t => t >= from && t <= to).map(t => [t, 1]);
  const half = 30 / b.bpm, out = [];
  for (let i = Math.ceil((from - b.first) / half - 1e-6); b.first + i * half <= to; i++) out.push([b.first + i * half, (b.loop ? b.starts.has(i % b.loop) : i % 8 === 0) ? 0 : i % 2 === 0 ? 1 : 2]);
  return out;
}

const Sound = {
  ctx: null, music: 0.7, effects: 0.8, run: null,

  /* Browsers only allow sound after a click or key press, so the first one calls this. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
      const c = this.ctx, out = c.createDynamicsCompressor();
      out.threshold.value = -14; out.ratio.value = 5; out.connect(c.destination);
      this.musicBus = c.createGain(); this.fxBus = c.createGain(); this.musicBus.connect(out); this.fxBus.connect(out);
      const n = this.noise = c.createBuffer(1, c.sampleRate * 0.4, c.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.volumes();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  },
  volumes() { if (this.ctx) { this.musicBus.gain.value = this.music * 0.55; this.fxBus.gain.value = this.effects * 0.7; } },

  /* Play a song from `seconds` in: a number, 'menu', an uploaded one, which must be loaded already, or { tune }. */
  start(which, seconds = 0) {
    this.stop(0.03);
    if (!this.ctx) return;
    const c = this.ctx, at = c.currentTime + 0.05, buffer = which?.id && Songs.buffers.get(which.id), tune = which?.tune || buffer?.tune;
    if (which?.id && !buffer) return;
    const out = c.createGain(), duck = c.createGain(); duck.connect(out); out.connect(this.musicBus);
    const r = this.run = { which, out, duck, rate: 1, mark: at, pos: seconds };   // it is at `pos` when the clock says `mark`
    if (buffer && !tune) {
      out.gain.value = 0.85; r.source = c.createBufferSource(); r.source.buffer = buffer; r.source.connect(out);
      if (seconds < buffer.duration) r.source.start(at, Math.max(0, seconds));
      return;
    }
    r.song = which === 'menu' ? MENU_SONG : tune ? { tune } : SONGS[which] || SONGS[0]; r.len = tune ? 60 / tune.bpm / tune.split : 15 / r.song.bpm;
    r.step = Math.ceil(seconds / r.len); r.next = at + r.step * r.len - seconds;
    this.tick();
  },
  /* Seconds into the song, as heard now. */
  position() { const r = this.run; return r ? r.pos + (this.ctx.currentTime - (this.ctx.outputLatency || 0) - r.mark) * r.rate : 0; },
  /* Slow motion: the music slows and deepens like a tape. */
  setRate(rate) {
    const r = this.run; if (!r || Math.abs(r.rate - rate) < 0.002) return;
    const now = this.ctx.currentTime;
    if (now > r.mark) { r.pos += (now - r.mark) * r.rate; r.mark = now; }
    if (r.source) r.source.playbackRate.value = rate; else r.next = Math.max(now, now + (r.next - now) * r.rate / rate);
    r.rate = rate;
  },
  stop(fade = 0.15) {
    const r = this.run; this.run = null;
    if (!r) return;
    const t = this.ctx.currentTime;
    r.out.gain.setValueAtTime(r.out.gain.value, t); r.out.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => { try { r.source?.stop(); } catch (e) { /* it never began */ } r.out.disconnect(); }, fade * 1000 + 60);
  },
  /* Called every frame: queue the notes for the next fraction of a second. */
  tick() {
    const r = this.run;
    if (!r || r.source || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime, len = r.len / r.rate;
    if (r.next < now - 0.3) { const skip = Math.ceil((now - r.next) / len); r.step += skip; r.next += skip * len; }
    while (r.next < now + 0.14) { this.playStep(r, r.step++, r.next, len); r.next += len; }
  },
  playStep(r, n, t, len) {
    if (r.song.tune) return this.tuneStep(r, n, t, len);
    if (r.song.soft) return this.softStep(r, n, t, len);
    if (r.song.parts) return this.scoreStep(r, n, t, len);
    const { duck, out } = r, song = r.rate === 1 ? r.song : { ...r.song, root: r.song.root + 12 * Math.log2(r.rate) }, i = n % 16, bar = Math.floor(n / 16), chord = song.chords[bar % 4], full = bar >= 4 || bar % 4 === 3;
    if (i % 4 === 0) {
      this.tone(out, 'sine', 150, 42, t, 0.24, 0.95);
      duck.gain.setValueAtTime(0.4, t); duck.gain.linearRampToValueAtTime(1, t + 0.17);
    }
    if (i % 8 === 4 && bar >= 2) this.hiss(out, t, 0.14, 0.38, 1900);
    if (i % 4 === 2 && bar >= 1) this.hiss(out, t, 0.05, 0.2, 7500);
    if (song.bass[i] === 'x') this.synth(duck, 'sawtooth', song.root + chord[0] - 12 + (i === 14 ? 12 : 0), t, len * 1.7, 0.36, 620);
    const pat = song.lead[Math.floor(bar / 4) % song.lead.length], q = pat[i];
    if (q !== '.') { const k = +q, note = song.root + 24 + chord[k % 3] + 12 * Math.floor(k / 3); this.synth(duck, 'square', note, t, len * 1.5, full ? 0.13 : 0.09, full ? 3600 : 1500); if (full) this.synth(duck, 'sawtooth', note + 0.09, t, len * 1.5, 0.08, 4200); }
    if (i === 0 && full) for (const k of chord) this.synth(duck, 'sawtooth', song.root + 12 + k, t, len * 15, 0.05, 1300);
  },
  /* A written-out piece: the tune on a bright synth, its bass below, and drums. */
  scoreStep({ song, duck, out, rate }, n, t, len) {
    const { steps, intro } = scoreOf(song), s = steps[n % steps.length], up = 12 * Math.log2(rate);
    if (s.drum === 'k') { this.tone(out, 'sine', 150, 42, t, 0.24, 0.9); duck.gain.setValueAtTime(0.5, t); duck.gain.linearRampToValueAtTime(1, t + 0.15); }
    if (s.drum === 's' && n >= intro) this.hiss(out, t, 0.14, 0.34, 1900);
    if (s.drum === 'h' && n >= intro) this.hiss(out, t, 0.04, 0.14, 7500);
    if (s.bass) for (const [i, note] of s.bass.notes.entries()) { const low = i === s.bass.notes.length - 1; this.synth(duck, low ? 'sawtooth' : 'triangle', note + up, t, len * Math.min(s.bass.len, 6) * 0.95, low ? 0.27 : 0.15, low ? 700 : 1800); }
    if (s.tune) for (const note of s.tune.notes) { const dur = len * s.tune.len * 0.95 + 0.05, vol = 0.15 / Math.sqrt(s.tune.notes.length); this.synth(duck, 'square', note + up, t, dur, vol, 3400); this.synth(duck, 'sawtooth', note + 0.08 + up, t, dur, vol * 0.7, 4200); }
  },
  /* A song made by a player. */
  tuneStep({ song: { tune }, duck, out, rate }, n, t, len) {
    const i = n % tuneSteps(tune), up = 12 * Math.log2(rate), long = len * (tune.split === 4 ? 1.5 : 1);
    for (const part of TUNE.parts) {
      const set = tune.notes[part], rows = tuneRows(tune, part), on = []; for (let r = 0; r < rows; r++) if (set.has(i * 32 + r)) on.push(r);
      if (part === 'drums') for (const r of on) this.drum(r, out, duck, t); else for (const r of on) this.voice(duck, part, tune[part], tunePitch(tune, part, r) + up, t, long, 1 / Math.sqrt(on.length));
    }
  },
  drum(r, out, duck, t) {
    if (r === 0) { this.tone(out, 'sine', 150, 42, t, 0.24, 0.9); if (duck !== out) { duck.gain.setValueAtTime(0.5, t); duck.gain.linearRampToValueAtTime(1, t + 0.15); } }
    if (r === 1) { this.hiss(out, t, 0.14, 0.36, 1900); this.tone(out, 'triangle', 240, 150, t, 0.09, 0.22); }
    if (r === 2) this.hiss(out, t, 0.05, 0.17, 7500);
  },
  /* One note of a made song. kind: its place in LEADS or BASSES. */
  voice(bus, part, kind, note, t, len, k) {
    const s = (type, n, dur, vol, cut) => this.synth(bus, type, n, t, dur, vol * k, cut);
    if (part === 'bass') return kind === 0 ? s('sawtooth', note, len + 0.05, 0.34, 700) : kind === 1 ? s('triangle', note, len * 1.4 + 0.1, 0.5, 900) : s('square', note, 0.22, 0.26, 1100);
    if (kind === 0) { s('square', note, len + 0.05, 0.14, 3400); s('sawtooth', note + 0.08, len + 0.05, 0.1, 4200); }
    if (kind === 1) { s('triangle', note, 0.75, 0.3, 3000); s('sine', note + 12, 0.4, 0.1, 6000); s('square', note, 0.09, 0.03, 5000); }
    if (kind === 2) { s('sine', note + 12, 1.5, 0.2, 9000); s('sine', note + 24.04, 0.8, 0.09, 12000); s('sine', note + 31, 0.3, 0.05, 12000); }
    if (kind === 3) { s('sawtooth', note, 0.26, 0.24, 2600); s('square', note + 12, 0.1, 0.05, 5000); }
    if (kind === 4) this.pad(bus, note, t, len * 2 + 0.25, 0.14 * k);
  },
  /* A single one, heard while it is put in. */
  note(tune, part, row) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.01; if (part === 'drums') this.drum(row, this.musicBus, this.musicBus, t); else this.voice(this.musicBus, part, tune[part], tunePitch(tune, part, row), t, 30 / tune.bpm, 1);
  },
  /* The menu: a warm chord for each bar, a slow bass, and a bell-like tune with an echo. */
  softStep({ song, out }, n, t, len) {
    const i = n % 16, bar = Math.floor(n / 16), chord = song.chords[bar % 4];
    if (i === 0) for (const k of chord) this.pad(out, song.root + 12 + k, t, len * 17, 0.05);
    if (song.bass[i] === 'x') this.synth(out, 'triangle', song.root - 12 + chord[0], t, len * 6, 0.34, 700);
    if (i % 4 === 2 && bar >= 4) this.hiss(out, t, 0.04, 0.05, 8000);
    const q = song.lead[(bar + (bar >> 2)) % song.lead.length][i];
    if (q !== '.' && (bar >= 2 || i < 8)) for (const [late, vol] of [[0, 0.15], [3, 0.06], [6, 0.025]]) this.synth(out, 'triangle', song.root + 24 + chord[q % 4] + 12 * Math.floor(q / 4), t + late * len, len * 5, vol, 3200);
  },
  pad(bus, note, t, dur, vol) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1100, t + dur * 0.5); f.frequency.linearRampToValueAtTime(500, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.3); g.gain.linearRampToValueAtTime(0, t + dur); f.connect(g).connect(bus);
    for (const d of [-0.06, 0.06]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 440 * 2 ** ((note + d - 69) / 12); o.connect(f); o.start(t); o.stop(t + dur + 0.02); }
  },
  synth(bus, type, note, t, dur, vol, cut) {
    const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = type; o.frequency.value = 440 * 2 ** ((note - 69) / 12);
    f.type = 'lowpass'; f.Q.value = 2; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(cut * 0.35, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f).connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.02);
  },
  tone(bus, type, from, to, t, dur, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.02);
  },
  hiss(bus, t, dur, vol, cut) {
    const c = this.ctx, b = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    b.buffer = this.noise; f.type = 'highpass'; f.frequency.value = cut;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    b.connect(f).connect(g).connect(bus); b.start(t); b.stop(t + dur + 0.02);
  },
  fx(name) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime, b = this.fxBus;
    if (name === 'yellow') { this.tone(b, 'triangle', 520, 1250, t, 0.2, 0.4); this.tone(b, 'sine', 1040, 2100, t + 0.04, 0.2, 0.2); }
    if (name === 'pink') { this.tone(b, 'triangle', 620, 1050, t, 0.15, 0.36); this.tone(b, 'sine', 1240, 1700, t + 0.03, 0.14, 0.16); }
    if (name === 'red') { this.tone(b, 'triangle', 380, 1500, t, 0.28, 0.45); this.tone(b, 'sawtooth', 190, 900, t, 0.24, 0.14); this.tone(b, 'sine', 900, 2600, t + 0.06, 0.24, 0.2); }
    if (name === 'coin') [0, 5, 12].forEach((n, i) => this.tone(b, i ? 'triangle' : 'square', 988 * 2 ** (n / 12), 988 * 2 ** (n / 12), t + i * 0.06, 0.4, i ? 0.3 : 0.1));
    if (name === 'blue') { this.tone(b, 'triangle', 900, 260, t, 0.24, 0.45); this.tone(b, 'sine', 450, 130, t, 0.26, 0.3); }
    if (name === 'dash') { this.tone(b, 'sawtooth', 300, 900, t, 0.3, 0.2); this.hiss(b, t, 0.3, 0.25, 2500); }
    if (name === 'portal') { this.tone(b, 'sine', 300, 1200, t, 0.35, 0.35); this.tone(b, 'triangle', 600, 1800, t + 0.05, 0.3, 0.2); }
    if (name === 'teleport') this.tone(b, 'square', 1400, 300, t, 0.12, 0.2);
    if (name === 'die') { this.hiss(b, t, 0.38, 0.8, 500); this.tone(b, 'sawtooth', 320, 40, t, 0.4, 0.45); }
    if (name === 'win') [0, 4, 7, 12, 16].forEach((n, i) => this.tone(b, 'triangle', 523 * 2 ** (n / 12), 523 * 2 ** (n / 12), t + i * 0.09, 0.5, 0.35));
    if (name === 'shrink') { this.tone(b, 'triangle', 500, 1500, t, 0.22, 0.35); this.tone(b, 'sine', 1000, 2400, t + 0.05, 0.16, 0.2); }
    if (name === 'grow') { this.tone(b, 'triangle', 1100, 320, t, 0.26, 0.4); this.tone(b, 'sine', 220, 110, t + 0.04, 0.24, 0.35); }
    if (name === 'faster') { this.tone(b, 'sawtooth', 260, 1300, t, 0.26, 0.16); this.hiss(b, t, 0.28, 0.22, 3000); }
    if (name === 'slower') { this.tone(b, 'sawtooth', 900, 200, t, 0.32, 0.16); this.hiss(b, t, 0.2, 0.12, 1400); }
    if (name === 'check') [0, 7, 12].forEach((n, i) => this.tone(b, 'triangle', 660 * 2 ** (n / 12), 660 * 2 ** (n / 12), t + i * 0.07, 0.3, 0.3));
    if (name === 'lens') { this.tone(b, 'sine', 420, 60, t, 0.9, 0.4); this.hiss(b, t, 0.7, 0.12, 1200); }
    // the editor
    if (name === 'place') { this.tone(b, 'triangle', 640, 860, t, 0.07, 0.2); this.hiss(b, t, 0.025, 0.12, 4000); }
    if (name === 'erase') { this.tone(b, 'triangle', 420, 170, t, 0.1, 0.22); this.hiss(b, t, 0.07, 0.14, 2200); }
    if (name === 'turn') { this.tone(b, 'triangle', 500, 700, t, 0.05, 0.16); this.tone(b, 'triangle', 700, 940, t + 0.045, 0.06, 0.16); }
    if (name === 'step') this.tone(b, 'square', 330, 390, t, 0.035, 0.07);
    if (name === 'notch') this.tone(b, 'square', 880, 820, t, 0.02, 0.05);
    if (name === 'select') this.tone(b, 'sine', 780, 1050, t, 0.09, 0.2);
    if (name === 'copy') for (const d of [0, 0.06]) this.tone(b, 'triangle', 600 + d * 3000, 800 + d * 3000, t + d, 0.06, 0.18);
    if (name === 'undo') { this.tone(b, 'triangle', 620, 420, t, 0.09, 0.2); }
    if (name === 'redo') { this.tone(b, 'triangle', 420, 620, t, 0.09, 0.2); }
    if (name === 'nope') { this.tone(b, 'square', 190, 150, t, 0.09, 0.12); this.tone(b, 'square', 170, 130, t + 0.1, 0.1, 0.12); }
    if (name === 'tick') this.tone(b, 'square', 1500, 1500, t, 0.03, 0.22);
    if (name === 'tap') this.tone(b, 'triangle', 430, 620, t, 0.08, 0.25);
  }
};
