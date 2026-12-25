/* sound.js: music and effects, all synthesised, so there are no audio files.
 *
 * A song is a loop of chords plus 16-step patterns. In `lead`, a digit is a note of the
 * current chord (3 and up are the same notes an octave higher) and '.' is a rest. */
const SONGS = [
  { name: 'Skyline', bpm: 134, root: 45, chords: [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]], lead: ['0.2.4.2.5.4.2.4.', '4.4.5..4.2..0.2.'], bass: 'x..x..x.x..x..x.' },
  { name: 'Tidal', bpm: 126, root: 43, chords: [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [-5, -1, 2]], lead: ['0..2..4..2..5.4.', '5.4.2.4.5...4.2.'], bass: 'x.x...x.x.x...x.' },
  { name: 'Overgrowth', bpm: 142, root: 40, chords: [[0, 3, 7], [5, 8, 12], [-2, 2, 5], [3, 7, 10]], lead: ['02450245024502.4', '5..5..4.2..2..4.'], bass: 'x.xx..x.x.xx..x.' },
  { name: 'Afterglow', bpm: 118, root: 47, chords: [[0, 3, 7], [-5, -2, 2], [-4, 0, 3], [-2, 2, 5]], lead: ['4...2...5...4.2.', '0.2.4.5.4.2.0...'], bass: 'x...x.x.x...x.x.' }
];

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

  /* Play a song from `seconds` in. */
  start(index, seconds = 0) {
    this.stop(0.03);
    if (!this.ctx) return;
    const song = SONGS[index] || SONGS[0], c = this.ctx, out = c.createGain(), duck = c.createGain(), len = 15 / song.bpm;
    duck.connect(out); out.connect(this.musicBus);
    const step = Math.ceil(seconds / len);
    this.run = { song, out, duck, len, step, zero: c.currentTime + 0.05 - seconds, next: c.currentTime + 0.05 + step * len - seconds };
    this.tick();
  },
  /* Seconds into the song, as heard now. */
  position() { return this.run ? this.ctx.currentTime - (this.ctx.outputLatency || 0) - this.run.zero : 0; },
  stop(fade = 0.15) {
    const r = this.run; this.run = null;
    if (!r) return;
    const t = this.ctx.currentTime;
    r.out.gain.setValueAtTime(1, t); r.out.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => r.out.disconnect(), fade * 1000 + 60);
  },
  /* Called every frame: queue the notes for the next fraction of a second. */
  tick() {
    const r = this.run;
    if (!r || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (r.next < now - 0.3) { const skip = Math.ceil((now - r.next) / r.len); r.step += skip; r.next += skip * r.len; }
    while (r.next < now + 0.14) { this.playStep(r, r.step++, r.next); r.next += r.len; }
  },
  playStep(r, n, t) {
    const { song, duck, out, len } = r, i = n % 16, bar = Math.floor(n / 16), chord = song.chords[bar % 4], full = bar >= 4 || bar % 4 === 3;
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
    if (name === 'blue') { this.tone(b, 'triangle', 900, 260, t, 0.24, 0.45); this.tone(b, 'sine', 450, 130, t, 0.26, 0.3); }
    if (name === 'dash') { this.tone(b, 'sawtooth', 300, 900, t, 0.3, 0.2); this.hiss(b, t, 0.3, 0.25, 2500); }
    if (name === 'portal') { this.tone(b, 'sine', 300, 1200, t, 0.35, 0.35); this.tone(b, 'triangle', 600, 1800, t + 0.05, 0.3, 0.2); }
    if (name === 'teleport') this.tone(b, 'square', 1400, 300, t, 0.12, 0.2);
    if (name === 'die') { this.hiss(b, t, 0.38, 0.8, 500); this.tone(b, 'sawtooth', 320, 40, t, 0.4, 0.45); }
    if (name === 'win') [0, 4, 7, 12, 16].forEach((n, i) => this.tone(b, 'triangle', 523 * 2 ** (n / 12), 523 * 2 ** (n / 12), t + i * 0.09, 0.5, 0.35));
    if (name === 'place') this.tone(b, 'triangle', 640, 760, t, 0.06, 0.18);
    if (name === 'tap') this.tone(b, 'triangle', 430, 620, t, 0.08, 0.25);
  }
};
