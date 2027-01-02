/* render.js: draws everything on the one full-screen canvas.
 * World positions are in blocks (see engine.js). All drawing is in device pixels. */

const INK = '#23062f';

/* Looks a level can use. The editor lists them in this order; the key is stored in level codes. */
const THEMES = {
  sunburst: { name: 'Sunburst', sky: ['#ff1f5a', '#ff6a3d', '#ffc857'], sun: '#fff1b8', hills: ['#ff5d6c', '#d42a6f', '#8d1762'], ground: ['#7a1259', '#3b0635'], block: ['#a01866', '#500b49'], edge: '#ffeec2', hot: '#ff4f7d' },
  lagoon:   { name: 'Lagoon',   sky: ['#0062f5', '#00b4e6', '#7ff5d0'], sun: '#f4ffd9', hills: ['#22b8dd', '#0b7fcf', '#0a4aa0'], ground: ['#0a3f92', '#061c52'], block: ['#0b55b8', '#082765'], edge: '#d3fff2', hot: '#19c9ff' },
  orchard:  { name: 'Orchard',  sky: ['#009f86', '#5ed04b', '#f6f36b'], sun: '#fffbd1', hills: ['#58c65a', '#159a68', '#07685c'], ground: ['#07584f', '#032c31'], block: ['#0a7a62', '#053d40'], edge: '#f6ffc4', hot: '#9be83d' },
  grape:    { name: 'Grape',    sky: ['#3a17d6', '#8e35ff', '#ff86d3'], sun: '#ffe3f6', hills: ['#a855f0', '#6b2cd4', '#3c169a'], ground: ['#33128a', '#170549'], block: ['#4d1fc0', '#220a66'], edge: '#ffd9f7', hot: '#d15cff' },
  ember:    { name: 'Ember',    sky: ['#2b0b3f', '#a3123f', '#ff7a2f'], sun: '#ffd58a', hills: ['#8f1a45', '#5d0f3d', '#360a2e'], ground: ['#2f0828', '#140313'], block: ['#6a1238', '#2c0822'], edge: '#ffc58f', hot: '#ff6a2b' }
};

/* Backgrounds a level can have; the key is stored in level codes. sky: a colour its sky is mixed with, and how
 * much. sun: what hangs in it. floats: squares drifting past. How each one is drawn is in buildScenery. */
const SCENES = {
  peaks:   { name: 'Peaks',   sun: 'disc', floats: true },
  city:    { name: 'City',    sun: 'disc', sky: ['#14052e', 0.22] },
  forest:  { name: 'Forest',  sun: 'disc' },
  clouds:  { name: 'Clouds',  sun: 'disc', sky: ['#ffffff', 0.14] },
  cave:    { name: 'Cave',    sun: '', sky: ['#0a0214', 0.5] },
  circuit: { name: 'Circuit', sun: 'stripes', sky: ['#070318', 0.5] },
  space:   { name: 'Space',   sun: 'planet', sky: ['#04010f', 0.78], stars: true },
  plain:   { name: 'Plain',   sun: '' }
};
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgba = (h, a) => `rgba(${hexRgb(h).join()},${a})`;
const mix = (a, b, t) => { const B = hexRgb(b); return '#' + hexRgb(a).map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
/* Colours as hue (0-360), saturation and brightness (0-1), which is how the colour menu shows them. */
function hexHsv(h) {
  const [r, g, b] = hexRgb(h).map(v => v / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  const hue = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hue * 60, v ? d / v : 0, v];
}
function hsvHex(h, s, v) {
  h = ((h % 360) + 360) % 360;
  return '#' + [5, 3, 1].map(n => { const k = (n + h / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0'); }).join('');
}
/* A whole background and ground made from one colour. */
function tintTheme(c) {
  const [h, s, v] = hexHsv(c), at = (dh, ds, dv) => hsvHex(h + dh, clamp(s * ds, 0, 1), clamp(v * dv, 0, 1));
  return { sky: [at(-14, 1.1, 0.8), c, mix(at(22, 0.85, 1.15), '#ffffff', 0.3 * v)], sun: mix(c, '#ffffff', 0.35 + 0.45 * v), hills: [mix(at(6, 0.9, 1), '#ffffff', 0.08), at(-6, 1.05, 0.72), at(-14, 1.1, 0.46)], ground: [at(-10, 1.1, 0.42), at(-18, 1.1, 0.2)], edge: mix(c, '#ffffff', 0.4 + 0.4 * v) };
}
/* The same for blocks, slopes, spikes and decorations. */
function objectTheme(c) {
  const [h, s, v] = hexHsv(c), at = (dh, ds, dv) => hsvHex(h + dh, clamp(s * ds, 0, 1), clamp(v * dv, 0, 1));
  return { ...tintTheme(c), block: [at(-4, 1.05, 0.66), at(-12, 1.1, 0.3)], hot: mix(at(4, 1, 1.25), '#ffffff', 0.12) };
}
const TINTS = new Map(), themeOf = c => { if (!TINTS.has(c)) { if (TINTS.size > 60) TINTS.clear(); TINTS.set(c, objectTheme('#' + c)); } return TINTS.get(c); };
/* The colour of each orb and pad: light, middle and dark. */
const TONES = { yellow: ['#fffbe0', '#ffd91a', '#ff9d00'], pink: ['#ffe9fa', '#ff6fd8', '#cf1f9a'], red: ['#ffe0d6', '#ff3b45', '#a80022'], blue: ['#e4fdff', '#27c4ff', '#0757f0'], dash: ['#c9ffd8', '#3dff7a', '#00a846'] };
const toneOf = t => TONES[t.replace('pad-', '')];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const newCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const KEY_COLORS = { up: '#2be8bb', down: '#ff8ac2', right: '#8dff9f' };   // for paths
const VARIED = { t: 3, s: 7, b: 4 };   // designs with more than one version, and how many
const tinted = t => ['solid', 'slope', 'hazard', 'pit', 'deco'].includes(TYPES[t].kind);   // what colour triggers change among the objects
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.sprites = new Map();
    this.sceneries = new Map();
    this.tint();
    this.setTheme('sunburst');
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cssW = this.canvas.offsetWidth || innerWidth; this.cssH = this.canvas.offsetHeight || innerHeight;   // not affected by the lens zoom
    this.w = this.canvas.width = Math.round(this.cssW * this.dpr);
    this.h = this.canvas.height = Math.round(this.cssH * this.dpr);
    this.sceneries.clear();
  }

  /* A size of its own, for pictures that are not on the page. */
  fit(w, h) {
    if (this.cssW === w && this.cssH === h && this.fitted) return;
    this.fitted = true; this.cssW = w; this.cssH = h; this.w = this.canvas.width = Math.round(w * this.dpr); this.h = this.canvas.height = Math.round(h * this.dpr); this.sceneries.clear();
  }

  /* What colour triggers have laid over the level's own look by x: { c, k }, oldest first. Without a list, nothing. */
  tint(list = [], x = 0) { this.colours = coloursAt(list, x, 'b'); this.groundColours = coloursAt(list, x, 'g'); this.objectColours = coloursAt(list, x, 'o'); }
  groundLooks() { return [{ k: 1, t: this.theme }, ...this.groundColours.filter(q => q.k > 0).map(q => ({ k: q.k, t: themeOf(q.c) }))]; }

  setTheme(key, scene = 'peaks') {
    if (!Object.hasOwn(THEMES, key)) key = 'sunburst';
    if (!Object.hasOwn(SCENES, scene)) scene = 'peaks';
    if (this.scene !== scene) { this.scene = scene; this.sceneries.clear(); }
    if (this.themeKey === key) return;
    this.themeKey = key; this.theme = THEMES[key];
    this.sprites.clear(); this.sceneries.delete('');
  }

  /* Point the camera: world (camX, camY) sits at css pixel (left, bottom). */
  look(camX, camY, cell, left, bottom) {
    this.s = Math.max(4, Math.round(cell * this.dpr / 2) * 2);   // even, so sprites land on whole pixels
    this.ox = Math.round(left * this.dpr - camX * this.s);
    this.oy = Math.round(bottom * this.dpr + camY * this.s);
    this.camX = camX; this.camY = camY;
    this.x0 = -this.ox / this.s; this.x1 = (this.w - this.ox) / this.s;
  }
  sx(x) { return this.ox + x * this.s; }
  sy(y) { return this.oy - y * this.s; }

  /* ---------- Background ---------- */
  /* The look of a colour ('' is the level's own), kept ready so that changing does not stutter. */
  look1(c) {
    let v = this.sceneries.get(c);
    if (!v) {
      const t = c ? tintTheme('#' + c) : this.theme; v = { t, ...this.buildScenery(t) };
      for (const k of this.sceneries.keys()) if (k && this.sceneries.size > 6) { this.sceneries.delete(k); break; }
    } else this.sceneries.delete(c);
    this.sceneries.set(c, v); return v;   // the latest used goes last
  }
  /* Every look showing now, from the bottom up, each with its strength. */
  looks() { return [{ k: 1, ...this.look1('') }, ...this.colours.filter(q => q.k > 0).map(q => ({ k: q.k, ...this.look1(q.c) }))]; }
  blend(looks, pick) { return looks.reduce((c, l) => c ? l.k >= 1 ? pick(l.t) : mix(c, pick(l.t), l.k) : pick(l.t), ''); }
  buildScenery(t) {
    const k = this.dpr > 1 ? 1.25 : 1, W = Math.round(1500 * k), H = Math.round(460 * k);
    const layer = paint => { const c = newCanvas(W, H), g = c.getContext('2d'); paint(g); return c; };
    const wave = (x, seed) => Math.sin(x * 2 + seed) * 0.5 + Math.sin(x * 3 + seed * 2.3) * 0.3 + Math.sin(x * 7 + seed * 5) * 0.12;
    const hills = (color, base, amp, seed) => layer(g => {
      const crest = new Path2D();
      for (let x = -12; x <= W + 12; x += 6) crest.lineTo(x, H - (base + amp * wave(x / W * Math.PI * 2, seed)) * H);
      const path = new Path2D(crest); path.lineTo(W + 12, H); path.lineTo(-12, H); path.closePath();
      const f = g.createLinearGradient(0, H * (1 - base - amp), 0, H);
      f.addColorStop(0, mix(color, t.sun, 0.22)); f.addColorStop(0.5, color); f.addColorStop(1, mix(color, t.ground[0], 0.35));
      g.fillStyle = f; g.fill(path);
      g.save(); g.clip(path); g.strokeStyle = rgba(t.sun, 0.5); g.lineWidth = 5 * k; g.stroke(crest); g.restore();
    });
    const spires = (color, seed) => layer(g => {
      const lit = mix(color, t.sun, 0.2), dark = mix(color, t.ground[0], 0.3);
      let n = seed; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 9; i++) {
        const w = (90 + rnd() * 130) * k, h = (0.32 + rnd() * 0.5) * H, x = (i + rnd() * 0.6) / 9 * W, lean = (rnd() - 0.5) * w * 0.3;
        for (const dx of [-W, 0, W]) {
          const l = x + dx - w / 2, r = x + dx + w / 2, tip = x + dx + lean;
          g.fillStyle = lit; g.beginPath(); g.moveTo(l, H); g.lineTo(l + w * 0.1, H - h * 0.62); g.lineTo(tip, H - h); g.lineTo(tip + w * 0.08, H); g.fill();
          g.fillStyle = dark; g.beginPath(); g.moveTo(tip + w * 0.08, H); g.lineTo(tip, H - h); g.lineTo(r - w * 0.08, H - h * 0.5); g.lineTo(r, H); g.fill();
        }
      }
    });
    const scene = SCENES[this.scene], sky = this.ctx.createLinearGradient(0, 0, 0, this.h * 0.8);
    t.sky.forEach((c, i) => sky.addColorStop(i / 2, scene.sky ? mix(c, ...scene.sky) : c));
    /* Pieces set side by side until the picture is full, which then repeats without a seam. */
    const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const row = (g, rnd, lo, hi, paint) => { let x = 0; while (x < W - 1) { let w = (lo + rnd() * (hi - lo)) * k; if (W - x - w < lo * k) w = W - x; paint(x, w); x += w; } };
    const down = (g, color, top) => { const f = g.createLinearGradient(0, top, 0, H); f.addColorStop(0, mix(color, t.sun, 0.14)); f.addColorStop(0.55, color); f.addColorStop(1, mix(color, t.ground[0], 0.4)); return f; };
    const towers = (color, seed, lo, hi, lit) => layer(g => {
      const rnd = random(seed);
      row(g, rnd, 46, 120, (x, w) => {
        const h = (lo + rnd() * (hi - lo)) * H, y = H - h, kind = rnd(); g.fillStyle = down(g, color, y); g.fillRect(x, y, w + 1, h);
        g.fillStyle = rgba(t.sun, 0.35); g.fillRect(x, y, w, 3 * k);
        if (kind < 0.3) { g.fillStyle = color; g.fillRect(x + w * 0.2, y - 16 * k, w * 0.6, 17 * k); } else if (kind < 0.5) { g.fillStyle = color; g.fillRect(x + w * 0.48, y - 44 * k, 4 * k, 45 * k); g.fillStyle = t.hot; g.fillRect(x + w * 0.48 - k, y - 48 * k, 6 * k, 6 * k); }
        if (lit) for (let r = y + 14 * k; r < H - 8 * k; r += 20 * k) for (let c = x + 9 * k; c < x + w - 14 * k; c += 16 * k) if (rnd() < 0.42) { g.fillStyle = rgba(t.sun, 0.25 + rnd() * lit); g.fillRect(c, r, 8 * k, 11 * k); }
      });
    });
    const pines = (color, seed, lo, hi, n) => layer(g => {
      const rnd = random(seed); g.fillStyle = color; g.fillRect(0, H * 0.93, W, H * 0.07);
      for (let i = 0; i < n; i++) {
        const h = (lo + rnd() * (hi - lo)) * H, w = h * (0.42 + rnd() * 0.14), x = (i + rnd() * 0.7) / n * W, y = H - h;
        for (const dx of [-W, 0, W]) for (let j = 0; j < 4; j++) {   // four skirts, each with a lit left side
          const a = y + h * j * 0.2, b = y + h * (0.36 + j * 0.2), q = w * (0.22 + j * 0.1), X = x + dx;
          g.fillStyle = mix(color, t.ground[0], 0.12 + j * 0.06); g.beginPath(); g.moveTo(X, a); g.lineTo(X + q, b); g.lineTo(X - q, b); g.fill();
          g.fillStyle = mix(color, t.sun, 0.2 - j * 0.03); g.beginPath(); g.moveTo(X, a); g.lineTo(X - q * 0.15, b); g.lineTo(X - q, b); g.fill();
        }
      }
    });
    const puffs = (color, seed, base, n) => layer(g => {
      const rnd = random(seed), blobs = Array.from({ length: n }, (_, i) => [(i + rnd() * 0.4) / n * W, H * (1 - base) - rnd() * H * 0.08, (0.13 + rnd() * 0.1) * H]);
      for (const [c, up, grow] of [[mix(color, '#ffffff', 0.45), 0, 1], [color, 9 * k, 0.97]]) { g.fillStyle = c; for (const [x, y, r] of blobs) for (const dx of [-W, 0, W]) { g.beginPath(); g.arc(x + dx, y + up, r * grow, 0, 7); g.fill(); } g.fillRect(0, H * (1 - base) + up, W, H); }
      const f = g.createLinearGradient(0, H * (1 - base), 0, H); f.addColorStop(0, rgba(t.hills[1], 0)); f.addColorStop(1, rgba(t.hills[1], 0.55)); g.globalCompositeOperation = 'source-atop'; g.fillStyle = f; g.fillRect(0, 0, W, H);
    });
    const flip = c => { const d = newCanvas(W, H), g = d.getContext('2d'); g.translate(0, H); g.scale(1, -1); g.drawImage(c, 0, 0); return d; };
    const boards = (color, seed, lo, hi) => layer(g => {   // panels with glowing traces that end in a dot
      const rnd = random(seed), neon = mix(t.hot, '#ffffff', 0.25);
      row(g, rnd, 90, 190, (x, w) => {
        const h = (lo + rnd() * (hi - lo)) * H, y = H - h; g.fillStyle = down(g, color, y); g.beginPath(); g.moveTo(x + 3 * k, H); g.lineTo(x + 3 * k, y + 16 * k); g.lineTo(x + 19 * k, y); g.lineTo(x + w - 3 * k, y); g.lineTo(x + w - 3 * k, H); g.fill();
        g.strokeStyle = rgba(neon, 0.5); g.lineWidth = 2.5 * k; g.stroke();
        for (let i = 0; i < 3; i++) {
          const X = x + w * (0.25 + i * 0.24), top = y + h * (0.12 + rnd() * 0.3), turn = top + 30 * k + rnd() * h * 0.2, dx = (rnd() < 0.5 ? -1 : 1) * 12 * k; g.strokeStyle = rgba(i % 2 ? t.sun : neon, 0.55); g.lineWidth = 3 * k;
          g.beginPath(); g.moveTo(X, top); g.lineTo(X, turn); g.lineTo(X + dx, turn + 12 * k); g.lineTo(X + dx, H); g.stroke(); g.fillStyle = i % 2 ? t.sun : neon; g.beginPath(); g.arc(X, top, 5 * k, 0, 7); g.fill();
        }
      });
    });
    const craters = (color, base, amp, seed) => { const c = hills(color, base, amp, seed), g = c.getContext('2d'), rnd = random(seed * 971 | 1); g.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 26; i++) { const x = rnd() * W, y = H * (1 - base * 0.9 + rnd() * base * 0.8), r = (10 + rnd() * 26) * k; g.fillStyle = rgba(t.ground[1], 0.4); g.beginPath(); g.ellipse(x, y, r, r * 0.42, 0, 0, 7); g.fill(); g.fillStyle = rgba(t.sun, 0.16); g.beginPath(); g.ellipse(x, y + r * 0.12, r * 0.84, r * 0.3, 0, 0, 7); g.fill(); } return c; };
    const h = t.hills, layers = {
      peaks: null,
      city: () => [[towers(mix(h[0], t.sky[1], 0.35), 31, 0.35, 0.85, 0), 0.05, 0.05, 1.2], [towers(h[1], 57, 0.25, 0.75, 0.45), 0.13, 0.1, 1.05], [towers(mix(h[2], INK, 0.35), 93, 0.12, 0.5, 0.75), 0.26, 0.18, 0.95]],
      forest: () => [[hills(h[0], 0.45, 0.16, 2.2), 0.05, 0.05, 1.15], [pines(h[1], 41, 0.35, 0.75, 17), 0.14, 0.1, 1], [pines(mix(h[2], INK, 0.15), 87, 0.25, 0.6, 21), 0.27, 0.18, 0.95]],
      clouds: () => [[puffs(mix(h[0], '#ffffff', 0.55), 11, 0.5, 14), 0.05, 0.05, 1.15], [puffs(mix(h[0], '#ffffff', 0.35), 23, 0.3, 13), 0.13, 0.1, 1], [puffs(mix(h[0], '#ffffff', 0.12), 37, 0.14, 12), 0.25, 0.18, 0.9]],
      cave: () => { const c = mix(h[1], INK, 0.35), d = mix(h[2], INK, 0.5); return [[spires(mix(h[0], INK, 0.35), 19), 0.06, 0.05, 1.15], [flip(spires(c, 53)), 0.1, 0.07, 0.8, true], [spires(c, 77), 0.15, 0.1, 0.9], [flip(spires(d, 29)), 0.24, 0.16, 0.55, true], [hills(d, 0.2, 0.13, 4.1), 0.27, 0.18, 0.95]]; },
      circuit: () => [[boards(mix(h[0], '#070318', 0.55), 13, 0.4, 0.85), 0.06, 0.05, 1.15], [boards(mix(h[1], '#070318', 0.6), 47, 0.22, 0.62), 0.15, 0.1, 1], [boards(mix(h[2], '#070318', 0.6), 71, 0.1, 0.34), 0.28, 0.18, 0.95]],
      space: () => [[craters(mix(h[1], '#04010f', 0.45), 0.24, 0.1, 1.7), 0.1, 0.08, 1], [craters(mix(h[2], '#04010f', 0.5), 0.13, 0.07, 4.4), 0.24, 0.18, 0.95]],
      plain: () => []
    }[this.scene]?.();
    return {
      sky,
      layers: layers || [[hills(t.hills[0], 0.42, 0.2, 1.3), 0.06, 0.05, 1.15], [spires(t.hills[1], 77), 0.14, 0.1, 0.95], [hills(t.hills[2], 0.2, 0.13, 4.1), 0.26, 0.18, 0.95]],
      floaters: Array.from({ length: 9 }, (_, i) => ({ x: i * 173 + (i * 71) % 90, y: 0.12 + ((i * 37) % 50) / 100, r: 14 + (i * 29) % 40, spin: (i % 2 ? 1 : -1) * (0.1 + (i % 3) * 0.08) }))
    };
  }

  background(time, pulse, scroll = this.camX) {
    const { ctx, w, h } = this, looks = this.looks(), S = looks[0], sun = this.blend(looks, t => t.sun), unit = this.dpr * 60; let horizon = Math.min(h * 1.2, this.sy(0));
    ctx.globalAlpha = 1;
    for (const l of looks) { ctx.globalAlpha = l.k; ctx.fillStyle = l.sky; ctx.fillRect(0, 0, w, h); }
    ctx.globalAlpha = 1;
    // sun
    const scene = SCENES[this.scene], still = calmMotion.matches; if (this.bare) horizon = Math.max(horizon, h);
    if (scene.stars) for (let i = 0; i < 110; i++) {   // the nearer ones pass a little faster
      const near = i % 3, span = w + 40, x = ((((i * 7919) % 1000) / 1000 * span - scroll * unit * (0.01 + near * 0.012)) % span + span) % span - 20, y = ((i * 6151) % 1000) / 1000 * h, r = (0.7 + near * 0.55) * this.dpr;
      ctx.globalAlpha = still ? 0.7 : 0.45 + 0.4 * Math.sin(time * (1 + near) + i); ctx.fillStyle = i % 7 ? '#ffffff' : sun; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    const R = Math.min(w, h) * (scene.sun === 'planet' ? 0.19 : 0.27), sunX = w * 0.74 - (scroll * unit * 0.012) % (w * 2), sunY = h * 0.36 + this.camY * unit * 0.03;
    if (scene.sun) {
      ctx.fillStyle = rgba(sun, scene.sun === 'planet' ? 0.07 : 0.16); for (const m of [1.75, 1.35]) { ctx.beginPath(); ctx.arc(sunX, sunY, R * (m + pulse * 0.07), 0, 7); ctx.fill(); }
      ctx.save(); ctx.beginPath(); ctx.arc(sunX, sunY, R, 0, 7); if (scene.sun === 'disc') { ctx.fillStyle = sun; ctx.fill(); } else ctx.clip();
      if (scene.sun === 'stripes') { ctx.fillStyle = sun; let y = sunY - R; for (let i = 0; i < 9; i++) { const band = R * (0.34 - i * 0.022), cut = i * R * 0.018; ctx.fillRect(sunX - R, y, R * 2, band - cut); y += band; } }
      if (scene.sun === 'planet') {
        const body = this.blend(looks, t => t.hot), deep = this.blend(looks, t => t.hills[2]), f = ctx.createLinearGradient(sunX - R, sunY - R, sunX + R * 0.8, sunY + R); f.addColorStop(0, mix(body, '#ffffff', 0.45)); f.addColorStop(0.5, body); f.addColorStop(1, deep); ctx.fillStyle = f; ctx.fillRect(sunX - R, sunY - R, R * 2, R * 2);
        ctx.translate(sunX, sunY); ctx.rotate(-0.3); ctx.fillStyle = rgba(deep, 0.3); for (const [y, q] of [[-0.55, 0.13], [-0.15, 0.2], [0.35, 0.12]]) ctx.fillRect(-R, y * R, R * 2, q * R);
      }
      ctx.restore();
      if (scene.sun === 'planet') { ctx.save(); ctx.translate(sunX, sunY); ctx.rotate(-0.3); for (const [m, q, a] of [[1.75, 0.09, 0.85], [1.5, 0.05, 0.5]]) { ctx.strokeStyle = rgba(sun, a); ctx.lineWidth = R * q; ctx.beginPath(); ctx.ellipse(0, 0, R * m, R * m * 0.24, 0, -0.42, Math.PI + 0.42); ctx.stroke(); } ctx.restore(); }   // the ring, open where it passes behind
    }
    // floating squares
    ctx.lineWidth = 3 * this.dpr; ctx.strokeStyle = rgba(sun, 0.42); ctx.fillStyle = rgba(sun, 0.12);
    const span = 9 * 173 * this.dpr;
    if (scene.floats) for (const f of S.floaters) {
      const x = (((f.x * this.dpr - scroll * unit * 0.1) % span) + span) % span - 60 * this.dpr, r = f.r * this.dpr * (1 + pulse * 0.12);
      if (x > w + r) continue;
      ctx.save(); ctx.translate(x, f.y * h); ctx.rotate(calmMotion.matches ? f.x : time * f.spin + f.x); ctx.fillRect(-r / 2, -r / 2, r, r); ctx.strokeRect(-r / 2, -r / 2, r, r); ctx.restore();
    }
    // land
    for (let i = 0; i < S.layers.length; i++) {
      const [img, px, py, size, hung] = S.layers[i];   // hung: from the top of the screen
      const H = Math.min(h * 0.62, 460 * this.dpr) * size, W = H * img.width / img.height, y = hung ? Math.min(0, -H * 0.12 + this.camY * unit * py * 0.3) : horizon - H - this.camY * unit * -py + 2;
      for (const l of looks) {
        ctx.globalAlpha = l.k;
        for (let x = -(((scroll * unit * px) % W) + W) % W; x < w; x += W - 1) ctx.drawImage(l.layers[i][0], x, y, W, H);
        if (!hung && y + H < horizon) { ctx.fillStyle = l.t.hills[2]; ctx.fillRect(0, y + H - 1, w, horizon - y - H + 2); }
      }
      ctx.globalAlpha = 1;
    }
    if (pulse > 0.02) { ctx.globalAlpha = pulse * 0.1; ctx.fillStyle = sun; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
  }

  /* It covers whatever is under it. alpha: less than 1 lets that show through, in the editor. */
  ground(scroll = 0, alpha = 1) {
    if (this.bare || this.sy(0) > this.h) return;
    for (const l of this.groundLooks()) { this.ctx.globalAlpha = l.k * alpha; this.paintGround(l.t, scroll); }
    this.ctx.globalAlpha = 1;
  }
  /* Draw something only where the ground is. */
  below(paint) { const c = this.ctx, y = Math.max(0, this.sy(0)); if (y >= this.h) return; c.save(); c.beginPath(); c.rect(0, y, this.w, this.h - y); c.clip(); paint(); c.restore(); }
  /* The same for the ground and the floor and ceiling of a room (see room). */
  covered(room, open, paint) {
    const c = this.ctx, out = (1 - open) * 4, y = this.sy(0), top = room && room.ceil < Infinity ? this.sy(room.ceil + out) : 0, low = room && room.floor > 0 ? this.sy(room.floor - out) : this.h;
    c.save(); c.beginPath(); if (!this.bare && y < this.h) c.rect(0, Math.max(0, y), this.w, this.h); if (top > 0) c.rect(0, 0, this.w, top); if (low < Math.min(this.h, this.bare ? this.h : y)) c.rect(0, low, this.w, (this.bare ? this.h : Math.min(this.h, y)) - low);
    c.clip(); paint(); c.restore();
  }
  paintGround(t, scroll) {
    const { ctx, w, h, s } = this, y = this.sy(0);
    const g = ctx.createLinearGradient(0, y, 0, y + s * 3.4);
    g.addColorStop(0, t.ground[0]); g.addColorStop(1, t.ground[1]);
    ctx.fillStyle = g; ctx.fillRect(0, y, w, h - y);
    // tiles
    const off = scroll * s;
    ctx.fillStyle = rgba(t.edge, 0.07);
    for (let i = Math.floor((this.x0 + scroll) / 3); i * 3 < this.x1 + scroll + 3; i++) {
      const x = this.ox + i * 3 * s - off;
      this.round(x + s * 0.12, y + s * 0.3, s * 2.76, s * 1.9, s * 0.28); ctx.fill();
      if (i & 1) { this.round(x + s * 0.5, y + s * 0.68, s * 2, s * 1.14, s * 0.2); ctx.fill(); }
    }
    const lip = ctx.createLinearGradient(0, y, 0, y + s * 0.5);
    lip.addColorStop(0, rgba(t.edge, 0.55)); lip.addColorStop(1, rgba(t.edge, 0));
    ctx.fillStyle = lip; ctx.fillRect(0, y, w, s * 0.5);
    ctx.fillStyle = t.edge; ctx.fillRect(0, y, w, Math.max(2, s * 0.06));
  }

  round(x, y, w, h, r) { const c = this.ctx; c.beginPath(); c.roundRect(x, y, w, h, r); }

  /* ---------- Objects ----------
   * index(): sort objects into columns and note which sides of each block are open,
   * so that neighbouring blocks join into one shape. */
  static index(objects) {
    const at = new Map(), cols = new Map();   // at: what fills each square, and which of its sides are closed off
    for (const o of objects) {
      const kind = TYPES[o.t].kind; if (kind !== 'solid' && kind !== 'slope') continue;
      if (kind === 'solid') { at.set(o.x + ',' + o.y, { o, sides: o.t === 'block' ? 15 : 0 }); continue; }
      const q = slopeShape(o.t, o.r), right = q.corner === 0 || q.corner === 3;   // sides as below: 1 up, 2 right, 4 down, 8 left
      for (let i = 0; i < q.w; i++) for (let j = 0; j < q.h; j++) at.set((o.x + i) + ',' + (o.y + j), { o, sides: ((q.g > 0 ? j === 0 : j === q.h - 1) ? (q.g > 0 ? 4 : 1) : 0) | ((right ? i === q.w - 1 : i === 0) ? (right ? 2 : 8) : 0) });
    }
    const wall = (x, y, side, o) => { const n = at.get(x + ',' + y); return !!n && n.o.m === o.m && n.o.k === o.k && !!(n.sides & side); };
    cols.movers = [];   // drawn wherever their movement has taken them
    cols.pits = pitSpans(objects);
    // screen directions clockwise from up: up, right, down, left
    const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    objects.forEach(o => {
      let m = 255;   // bits 1-8: open sides (up, right, down, left); 16-128: open diagonals (up-right, down-right, down-left, up-left)
      if (o.t === 'block') { m = 0; dirs.forEach(([dx, dy], i) => { if (!wall(o.x + dx, o.y + dy, 1 << (i + 2) % 4, o)) m |= 1 << i; });
        [[1, 1], [1, -1], [-1, -1], [-1, 1]].forEach(([dx, dy], i) => { const n = at.get((o.x + dx) + ',' + (o.y + dy))?.o; if (!n || n.t === 'slab' || n.m !== o.m || n.k !== o.k) m |= 16 << i; }); }
      if (TYPES[o.t].kind === 'slope') {   // 1: its level side is open, 2: its upright side is
        const q = slopeShape(o.t, o.r), right = q.corner === 0 || q.corner === 3, y = q.g > 0 ? o.y - 1 : o.y + q.h, x = right ? o.x + q.w : o.x - 1; m = 0;
        for (let i = 0; i < q.w; i++) if (!wall(o.x + i, y, q.g > 0 ? 1 : 4, o)) m |= 1;
        for (let j = 0; j < q.h; j++) if (!wall(x, o.y + j, right ? 8 : 2, o)) m |= 2;
      }
      if (o.t === 'slab') for (const i of [1, 3]) { const [dx, dy] = dirs[(i + o.r) % 4], n = at.get((o.x + dx) + ',' + (o.y + dy))?.o; if (n && n.t === 'slab' && n.r === o.r && n.m === o.m && n.k === o.k) m &= ~(1 << i); }
      if (motion(o.m)) { if (TYPES[o.t].kind !== 'pit') { cols.movers.push({ o, m }); return; } }
      const x = Math.floor(o.x);
      if (!cols.has(x)) cols.set(x, []);
      cols.get(x).push({ o, m });
    });
    return cols;
  }

  tagSprite(t) {
    const key = 'tag.' + t + '.' + this.s;
    if (!this.sprites.has(key)) { const c = newCanvas(this.s, this.s); this.paintTag(c.getContext('2d'), this.s, t === 'pit' ? 1 : -1); this.sprites.set(key, c); }
    return this.sprites.get(key);
  }
  /* k: its design, v: which of a few versions of that, so that rows do not all look the same */
  sprite(t, r, m, k = '', v = 0, c6 = '') {   // c6: the colour it has been given, if any
    const key = t + r + '.' + m + '.' + this.s + k + v + c6, th = c6 ? themeOf(c6) : this.theme;
    let c = this.sprites.get(key);
    if (!c) {
      if (this.sprites.size > 800) this.sprites.clear();
      c = k ? this.paintStyled(t, r, m, this.s, th, k, v) : this.paintSprite(t, r, m, this.s, th);
      this.sprites.set(key, c);
    }
    return c;
  }

  /* A sprite is a canvas two cells wide with the object in the middle, leaving room for glow. */
  paintSprite(t, r, m, s, th) {
    if (isTall(t)) return this.paintPortal(t, s);
    if (TYPES[t].kind === 'slope') return this.paintSlope(t, r, m, s, th);
    const c = newCanvas(s * 2, s * 2), g = c.getContext('2d');
    g.translate(s, s); if (t !== 'block') g.rotate(r * Math.PI / 2); g.translate(-s / 2, -s / 2);
    const lw = Math.max(1.5, s * 0.065);
    if (t === 'block') this.paintBox(g, s, s, m, lw, th);
    else if (t === 'slab') this.paintBox(g, s, s / 2, m, lw, th);
    else if (t === 'spike' || t === 'mini') {
      const top = t === 'spike' ? 0.05 : 0.5, l = t === 'spike' ? 0.05 : 0.1, R = 1 - l, tri = (a, b, cc) => { g.beginPath(); for (const p of [a, b, cc]) g.lineTo(p[0] * s, p[1] * s); g.closePath(); };
      const glow = g.createRadialGradient(s / 2, s * 0.8, 0, s / 2, s * 0.8, s * 0.75);
      glow.addColorStop(0, rgba(th.edge, 0.4)); glow.addColorStop(1, rgba(th.edge, 0)); g.fillStyle = glow; g.fillRect(-s * 0.4, -s * 0.2, s * 1.8, s * 1.2);
      tri([l, 0.97], [0.5, top], [R, 0.97]); g.lineJoin = 'round'; g.lineWidth = lw * 2; g.strokeStyle = '#fff'; g.stroke();
      tri([l, 0.97], [0.5, top], [0.5, 0.97]); g.fillStyle = mix(th.block[0], th.hot, 0.35); g.fill();
      tri([0.5, 0.97], [0.5, top], [R, 0.97]); g.fillStyle = mix(th.block[1], INK, 0.35); g.fill();
      const f = g.createLinearGradient(0, s, 0, s * (t === 'spike' ? 0.5 : 0.7)); f.addColorStop(0, rgba(th.hot, 0.95)); f.addColorStop(1, rgba(th.hot, 0));
      tri([l, 0.97], [0.5, top], [R, 0.97]); g.fillStyle = f; g.fill();
    } else if (TYPES[t].kind === 'orb' && t !== 'dash') {
      const [hi, mid, lo] = toneOf(t), q = s / 2, big = t === 'pink' ? 0.88 : t === 'red' ? 1.06 : 1;
      if (big !== 1) { g.translate(q, q); g.scale(big, big); g.translate(-q, -q); }
      const glow = g.createRadialGradient(q, q, s * 0.2, q, q, s * 0.95);
      glow.addColorStop(0, rgba(mid, 0.75)); glow.addColorStop(1, rgba(mid, 0)); g.fillStyle = glow; g.fillRect(-q, -q, s * 2, s * 2);
      g.fillStyle = INK; g.beginPath(); g.arc(q, q, s * 0.4, 0, 7); g.fill();
      g.lineWidth = s * 0.07; g.strokeStyle = '#fff'; g.stroke();
      const b = g.createRadialGradient(q - s * 0.09, q - s * 0.11, 0, q, q, s * 0.3);
      b.addColorStop(0, hi); b.addColorStop(0.45, mid); b.addColorStop(1, lo); g.fillStyle = b; g.beginPath(); g.arc(q, q, s * 0.29, 0, 7); g.fill();
      // it can be used both ways: one arrow up, one arrow down
      g.lineCap = g.lineJoin = 'round';
      for (const d of [-1, 1]) for (const [col, wd] of [[INK, 0.17], ['#fff', 0.085]]) for (const up of t === 'red' ? [-0.05, 0.11] : [0]) {   // two for the strong one
        g.strokeStyle = col; g.lineWidth = s * wd; g.beginPath(); g.moveTo(q - s * 0.15, q + d * s * (0.56 + up)); g.lineTo(q, q + d * s * (0.7 + up)); g.lineTo(q + s * 0.15, q + d * s * (0.56 + up)); g.stroke();
      }
    } else if (t === 'coin') {
      const q = s / 2, glow = g.createRadialGradient(q, q, s * 0.2, q, q, s * 0.9), disc = (r, f) => { g.fillStyle = f; g.beginPath(); g.arc(q, q, r * s, 0, 7); g.fill(); };
      glow.addColorStop(0, 'rgba(255,190,30,.7)'); glow.addColorStop(1, 'rgba(255,190,30,0)'); g.fillStyle = glow; g.fillRect(-q, -q, s * 2, s * 2);
      const f = g.createLinearGradient(q - s * 0.3, q - s * 0.35, q + s * 0.3, q + s * 0.35); f.addColorStop(0, '#fff3a8'); f.addColorStop(0.45, '#ffc21f'); f.addColorStop(1, '#e07a00');
      disc(0.47, INK); disc(0.42, '#fff'); disc(0.37, f); disc(0.27, '#c76a00'); disc(0.25, f);
      g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = (i % 2 ? 0.085 : 0.19) * s; g.lineTo(q + Math.sin(a) * r, q - Math.cos(a) * r); } g.closePath(); g.lineJoin = 'round'; g.lineWidth = s * 0.05; g.strokeStyle = '#a85200'; g.stroke(); g.fillStyle = '#fff'; g.fill();
    } else if (t === 'shade') {   // no outline, and only a hint of each square
      g.fillStyle = mix(th.block[1], INK, 0.55); g.fillRect(0, 0, s, s); g.fillStyle = rgba(th.block[0], 0.16); g.beginPath(); g.roundRect(s * 0.14, s * 0.14, s * 0.72, s * 0.72, s * 0.1); g.fill();
    } else if (t === 'dash') {
      const q = s / 2, glow = g.createRadialGradient(q, q, s * 0.2, q, q, s * 0.95);
      glow.addColorStop(0, 'rgba(61,255,122,.75)'); glow.addColorStop(1, 'rgba(61,255,122,0)'); g.fillStyle = glow; g.fillRect(-q, -q, s * 2, s * 2);
      g.fillStyle = INK; g.beginPath(); g.arc(q, q, s * 0.4, 0, 7); g.fill(); g.lineWidth = s * 0.07; g.strokeStyle = '#fff'; g.stroke();
      const b = g.createLinearGradient(0, q - s * 0.3, 0, q + s * 0.3); b.addColorStop(0, '#c9ffd8'); b.addColorStop(0.5, '#3dff7a'); b.addColorStop(1, '#00a846');
      g.fillStyle = b; g.beginPath(); g.arc(q, q, s * 0.29, 0, 7); g.fill();
      g.fillStyle = INK; g.beginPath(); g.moveTo(q - s * 0.1, q - s * 0.16); g.lineTo(q + s * 0.19, q); g.lineTo(q - s * 0.1, q + s * 0.16); g.fill();
      g.lineCap = g.lineJoin = 'round';   // used one way: an arrow to the right
      for (const [col, wd] of [[INK, 0.17], ['#fff', 0.085]]) { g.strokeStyle = col; g.lineWidth = s * wd; g.beginPath(); g.moveTo(q + s * 0.56, q - s * 0.15); g.lineTo(q + s * 0.7, q); g.lineTo(q + s * 0.56, q + s * 0.15); g.stroke(); }
    } else if (t === 'pit' || t === 'pit-end') {
      this.paintPit(g, s, m === 255 ? 0 : m, th);
      if (r === 2) { g.translate(s, s); g.rotate(Math.PI); }   // the flag stays upright
      if (m === 255) this.paintTag(g, s, t === 'pit' ? 1 : -1);
    } else if (TYPES[t].kind === 'pad') {
      const [hi, mid, lo] = toneOf(t), low = t === 'pad-pink' ? 0.06 : t === 'pad-red' ? -0.05 : 0;   // the stronger, the taller
      const glow = g.createRadialGradient(s / 2, s, 0, s / 2, s, s * 0.75); glow.addColorStop(0, rgba(mid, 0.8)); glow.addColorStop(1, rgba(mid, 0));
      g.fillStyle = glow; g.fillRect(-s * 0.3, s * 0.2, s * 1.6, s * 0.8);
      const cap = (k, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(s * (0.08 + k), s * (0.74 + low + k), s * (0.84 - 2 * k), s * (0.26 - low - k), [s * (0.17 - k), s * (0.17 - k), 0, 0]); g.fill(); };
      const f = g.createLinearGradient(0, s * 0.8, 0, s); f.addColorStop(0, hi); f.addColorStop(0.35, mid); f.addColorStop(1, lo);
      cap(0, INK); cap(0.035, '#fff'); cap(0.075, f);
    } else if (t === 'chain') {
      // a link seen from the front, threaded by links seen from the side; they reach into the next square and join up
      const metal = mix(th.block[0], th.edge, 0.5), dark = mix(th.block[1], INK, 0.65), shine = mix(metal, '#ffffff', 0.75), dim = mix(metal, th.block[1], 0.6);
      const ring = () => { g.beginPath(); g.roundRect(s * 0.33, -s * 0.075, s * 0.34, s * 0.65, s * 0.17); };
      ring(); g.lineWidth = s * 0.19; g.strokeStyle = dark; g.stroke();
      const f = g.createLinearGradient(s * 0.27, 0, s * 0.73, s * 0.4); f.addColorStop(0, shine); f.addColorStop(0.35, metal); f.addColorStop(1, dim);
      ring(); g.lineWidth = s * 0.125; g.strokeStyle = f; g.stroke();
      g.lineCap = 'round'; g.lineWidth = s * 0.03;
      g.strokeStyle = rgba('#ffffff', 0.85); g.beginPath(); g.moveTo(s * 0.305, s * 0.13); g.lineTo(s * 0.305, s * 0.33); g.stroke();      // light along the left
      g.strokeStyle = rgba(INK, 0.45); g.beginPath(); g.moveTo(s * 0.705, s * 0.1); g.lineTo(s * 0.705, s * 0.38); g.stroke();             // shade along the right
      g.lineCap = 'butt'; g.lineWidth = s * 0.025; g.strokeStyle = rgba(INK, 0.6); for (const y of [0.225, 0.275]) { g.beginPath(); g.moveTo(s * 0.608, y * s); g.lineTo(s * 0.732, y * s); g.stroke(); }   // where it was welded shut
      const side = y => {
        g.fillStyle = dark; g.beginPath(); g.roundRect(s * 0.4, y * s, s * 0.2, s * 0.7, s * 0.1); g.fill();
        const e = g.createLinearGradient(s * 0.43, 0, s * 0.57, 0); e.addColorStop(0, shine); e.addColorStop(0.4, metal); e.addColorStop(1, dim);
        g.fillStyle = e; g.beginPath(); g.roundRect(s * 0.433, (y + 0.033) * s, s * 0.134, s * 0.634, s * 0.067); g.fill();
        g.fillStyle = rgba('#ffffff', 0.8); g.beginPath(); g.roundRect(s * 0.455, (y + 0.12) * s, s * 0.028, s * 0.36, s * 0.014); g.fill();
        g.fillStyle = rgba(INK, 0.35); for (const q of [0.06, 0.6]) { g.beginPath(); g.ellipse(s / 2, (y + q + 0.02) * s, s * 0.05, s * 0.022, 0, 0, 7); g.fill(); }   // worn where links rub
      };
      side(0.4);
      g.save(); g.beginPath(); g.rect(0, -s * 0.02, s, s * 0.2); g.clip(); side(-0.6); g.restore();   // the end of the link above
    } else if (t === 'light') {
      const metal = mix(th.block[0], th.edge, 0.42), dark = mix(th.block[1], INK, 0.6);
      g.lineCap = 'butt';
      for (const [c, w] of [[dark, 0.15], [metal, 0.065]]) { g.strokeStyle = c; g.lineWidth = s * w; g.beginPath(); g.moveTo(s / 2, s); g.lineTo(s / 2, s * 0.4); g.stroke(); }
      g.fillStyle = dark; g.beginPath(); g.roundRect(s * 0.3, s * 0.9, s * 0.4, s * 0.1, s * 0.03); g.fill();
      g.beginPath(); g.arc(s / 2, s * 0.3, s * 0.2, 0, 7); g.fill(); g.fillStyle = th.sun; g.beginPath(); g.arc(s / 2, s * 0.3, s * 0.13, 0, 7); g.fill();
    } else if (t === 'grass') {
      // soft curling stalks with round heads, so that nobody takes them for spikes
      g.lineCap = 'round';
      [[0.14, -0.05, 0.24], [0.32, 0.06, 0.42], [0.5, -0.06, 0.3], [0.68, 0.05, 0.48], [0.86, -0.03, 0.26]].forEach(([x, lean, h], i) => {
        g.strokeStyle = g.fillStyle = mix(th.block[0], th.edge, i % 2 ? 0.45 : 0.25); g.lineWidth = s * 0.07;
        g.beginPath(); g.moveTo(x * s, s * 0.98); g.quadraticCurveTo((x - lean) * s, (1 - h * 0.5) * s, (x + lean) * s, (1 - h) * s); g.stroke();
        g.beginPath(); g.arc((x + lean) * s, (1 - h) * s, s * 0.08, 0, 7); g.fill();
      });
    } else if (t === 'pulse') {
      const f = g.createLinearGradient(0, 0, s, 0); f.addColorStop(0, '#ff5fae'); f.addColorStop(1, '#8e35ff');
      g.fillStyle = INK; g.beginPath(); g.roundRect(s * 0.03, s * 0.03, s * 0.94, s * 0.94, s * 0.22); g.fill();
      g.fillStyle = f; g.beginPath(); g.roundRect(s * 0.1, s * 0.1, s * 0.8, s * 0.8, s * 0.16); g.fill();
      // the line, and the way it will travel
      g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = s * 0.1;
      g.beginPath(); g.moveTo(s * 0.28, s * 0.26); g.lineTo(s * 0.28, s * 0.74); g.stroke();
      g.lineWidth = s * 0.08; g.beginPath(); g.moveTo(s * 0.45, s * 0.5); g.lineTo(s * 0.76, s * 0.5); g.moveTo(s * 0.62, s * 0.35); g.lineTo(s * 0.77, s * 0.5); g.lineTo(s * 0.62, s * 0.65); g.stroke();
    } else if (t === 'circle' || t === 'diagonal') {
      const f = g.createLinearGradient(0, 0, s, s); f.addColorStop(0, t === 'circle' ? '#ffb13d' : '#35d6ff'); f.addColorStop(1, t === 'circle' ? '#ff3d7f' : '#5a45ff');
      g.fillStyle = INK; g.beginPath(); g.roundRect(s * 0.03, s * 0.03, s * 0.94, s * 0.94, s * 0.22); g.fill();
      g.fillStyle = f; g.beginPath(); g.roundRect(s * 0.1, s * 0.1, s * 0.8, s * 0.8, s * 0.16); g.fill();
      g.translate(s / 2, s / 2); g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = s * 0.075;
      const arrow = (a, b) => { const d = Math.sign(b - a) * 0.11; g.beginPath(); g.moveTo(a * s, 0); g.lineTo(b * s, 0); g.moveTo((b - d) * s, -s * 0.1); g.lineTo(b * s, 0); g.lineTo((b - d) * s, s * 0.1); g.stroke(); };
      if (t === 'circle') {   // four arrows leaving a small ring, or closing in on a dot
        const inward = r === 2; g.beginPath(); g.arc(0, 0, s * (inward ? 0.05 : 0.09), 0, 7); g.stroke();
        for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2 + Math.PI / 4); inward ? arrow(0.4, 0.17) : arrow(0.19, 0.4); g.restore(); }
      } else { g.rotate(Math.PI / 4); g.lineWidth = s * 0.1; g.beginPath(); g.moveTo(-s * 0.2, -s * 0.25); g.lineTo(-s * 0.2, s * 0.25); g.stroke(); g.lineWidth = s * 0.08; arrow(-0.03, 0.34); }
    } else if (t === 'check') {   // a flag: grey until it is passed (m = 1), then bright
      const on = m !== 0, cloth = on ? '#2be8bb' : '#b9a9c4';
      if (on) { const f = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.95); f.addColorStop(0, 'rgba(43,232,187,.55)'); f.addColorStop(1, 'rgba(43,232,187,0)'); g.fillStyle = f; g.fillRect(-s / 2, -s / 2, s * 2, s * 2); }
      g.lineCap = g.lineJoin = 'round';
      const flag = () => { g.beginPath(); g.moveTo(s * 0.3, s * 0.1); g.quadraticCurveTo(s * 0.55, s * -0.02, s * 0.7, s * 0.12); g.quadraticCurveTo(s * 0.82, s * 0.2, s * 0.96, s * 0.13); g.lineTo(s * 0.86, s * 0.33); g.lineTo(s * 0.96, s * 0.53); g.quadraticCurveTo(s * 0.8, s * 0.6, s * 0.66, s * 0.5); g.quadraticCurveTo(s * 0.5, s * 0.42, s * 0.3, s * 0.54); g.closePath(); };
      flag(); g.strokeStyle = INK; g.lineWidth = s * 0.15; g.stroke(); g.beginPath(); g.moveTo(s * 0.27, s * 0.08); g.lineTo(s * 0.27, s * 0.95); g.strokeStyle = INK; g.lineWidth = s * 0.2; g.stroke();
      flag(); g.fillStyle = cloth; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = s * 0.05; g.stroke(); g.beginPath(); g.moveTo(s * 0.27, s * 0.08); g.lineTo(s * 0.27, s * 0.95); g.strokeStyle = '#fff'; g.lineWidth = s * 0.09; g.stroke();
    } else if (t === 'color' || t === 'effect') {
      const f = g.createLinearGradient(0, 0, s, s), effect = t === 'effect'; (effect ? ['#6b5bff', '#1d0b4a'] : ['#ff3d7f', '#ffd23a', '#2be8bb', '#3d7bff']).forEach((c, i, a) => f.addColorStop(i / (a.length - 1), c));
      g.fillStyle = INK; g.beginPath(); g.roundRect(s * 0.03, s * 0.03, s * 0.94, s * 0.94, s * 0.22); g.fill();
      g.fillStyle = f; g.beginPath(); g.roundRect(s * 0.1, s * 0.1, s * 0.8, s * 0.8, s * 0.16); g.fill();
      if (effect) {   // sparkles
        for (const [x, y, k, c] of [[0.44, 0.55, 0.3, '#ffd91a'], [0.72, 0.29, 0.15, '#fff'], [0.74, 0.72, 0.1, '#2be8bb']]) {
          g.fillStyle = c; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? k * 0.32 : k; g.lineTo((x + Math.sin(a) * q) * s, (y - Math.cos(a) * q) * s); } g.fill();
        }
      } else this.paintDrop(g, s, '7a2bff');
    } else if (t === 'start') {
      g.strokeStyle = '#fff'; g.lineWidth = lw; g.setLineDash([s * 0.16, s * 0.1]); g.fillStyle = rgba('#3df5c4', 0.45);
      g.beginPath(); g.roundRect(lw, lw, s - lw * 2, s - lw * 2, s * 0.18); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(s * 0.37, s * 0.28); g.lineTo(s * 0.74, s * 0.5); g.lineTo(s * 0.37, s * 0.72); g.fill();
    }
    return c;
  }

  /* A slope: a triangle filling one corner of its box. The canvas is four cells wide, with its square in the middle. */
  paintSlope(t, r, m, s, th) {
    const c = newCanvas(s * 4, s * 4), g = c.getContext('2d'), q = slopeShape(t, r), W = q.w * s, H = q.h * s, lw = Math.max(1.5, s * 0.065), e = th.edge;
    g.translate(s * 1.5, s * 2.5 - H);
    const box = [[W, H], [0, H], [0, 0], [W, 0]], P = box[q.corner], A = box[(q.corner + 1) % 4], B = box[(q.corner + 3) % 4];   // P: the square corner, A to B: the slope
    const len = Math.hypot(W, H), nx = (P[0] ? -1 : 1) * H / len, ny = (P[1] ? -1 : 1) * W / len;   // pointing out of the slope
    const line = (a, b) => { g.beginPath(); g.moveTo(...a); g.lineTo(...b); }, level = A[1] === P[1] ? A : B, upright = level === A ? B : A;
    const glow = (a, b, dx, dy) => { const d = s * 0.22, f = g.createLinearGradient(a[0], a[1], a[0] + dx * d, a[1] + dy * d); f.addColorStop(0, rgba(e, 0.26)); f.addColorStop(1, rgba(e, 0)); g.fillStyle = f; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(b[0] + dx * d, b[1] + dy * d); g.lineTo(a[0] + dx * d, a[1] + dy * d); g.fill(); };
    glow(A, B, nx, ny); if (m & 1) glow(P, level, 0, P[1] ? 1 : -1); if (m & 2) glow(P, upright, P[0] ? 1 : -1, 0);
    g.save(); g.beginPath(); g.moveTo(...P); g.lineTo(...A); g.lineTo(...B); g.closePath(); g.clip();
    g.fillStyle = th.block[1]; g.fillRect(0, 0, W, H);
    const wash = (a, dx, dy, col, k, d) => { const f = g.createLinearGradient(a[0], a[1], a[0] - dx * d, a[1] - dy * d); f.addColorStop(0, rgba(col, k)); f.addColorStop(1, rgba(col, 0)); g.fillStyle = f; g.fillRect(0, 0, W, H); };
    for (const [col, k, d] of [[th.block[0], 0.8, s * 0.9], [e, 0.32, s * 0.34]]) { wash(A, nx, ny, col, k, d); if (m & 1) wash(P, 0, P[1] ? 1 : -1, col, k, d); if (m & 2) wash(P, P[0] ? 1 : -1, 0, col, k, d); }
    g.strokeStyle = e; g.lineWidth = lw * 2; g.lineCap = 'round'; line(A, B); g.stroke(); if (m & 1) { line(P, level); g.stroke(); } if (m & 2) { line(P, upright); g.stroke(); }
    g.restore(); return c;
  }
  /* The dot on a colour trigger that shows its colour. */
  paintDrop(g, s, c) { g.beginPath(); g.arc(s / 2, s / 2, s * 0.25, 0, 7); g.fillStyle = '#' + c; g.fill(); g.lineWidth = s * 0.07; g.strokeStyle = '#fff'; g.stroke(); }

  /* One square of ground spikes: light coloured ones behind, black ones in front. `v` picks one of
   * three patterns. Every spike starts and ends inside the square, so rows can stop anywhere. */
  paintPit(g, s, v, th) {
    const spike = ([a, b, h], fill, rim) => {
      const tip = (a + b) / 2 * s; g.beginPath(); g.moveTo(a * s, s); g.lineTo(tip, s * (1 - h)); g.lineTo(b * s, s); g.closePath(); g.fillStyle = fill; g.fill();
      g.beginPath(); g.moveTo(a * s, s); g.lineTo(tip, s * (1 - h)); g.strokeStyle = rim; g.lineWidth = Math.max(1, s * 0.03); g.stroke();
    };
    const light = mix(th.hot, th.sun, 0.35), f = g.createLinearGradient(0, s * 0.1, 0, s); f.addColorStop(0, mix(light, '#ffffff', 0.35)); f.addColorStop(1, light);
    for (const q of [[[0, 0.48, 0.68], [0.42, 1, 0.88]], [[0, 0.56, 0.82], [0.5, 1, 0.62]], [[0, 0.38, 0.6], [0.28, 0.78, 0.92], [0.68, 1, 0.66]]][v]) spike(q, f, rgba('#ffffff', 0.7));
    for (const q of [[[0, 0.32, 0.44], [0.24, 0.64, 0.64], [0.58, 1, 0.48]], [[0, 0.4, 0.58], [0.34, 0.68, 0.4], [0.6, 1, 0.56]], [[0, 0.3, 0.36], [0.22, 0.56, 0.54], [0.5, 1, 0.66]]][v]) spike(q, '#07010b', rgba(light, 0.45));
    g.fillStyle = '#07010b'; g.fillRect(0, s * 0.94, s, s * 0.06);
  }
  /* In the editor: a flag on the first (1) and last (-1) square of a row of ground spikes. */
  paintTag(g, s, d) {
    const q = s / 2, x = q - d * s * 0.3;
    g.lineCap = g.lineJoin = 'round';
    for (const [c, w] of [[INK, 0.2], ['#fff', 0.09]]) { g.strokeStyle = c; g.lineWidth = s * w; g.beginPath(); g.moveTo(x, s * 0.08); g.lineTo(x, s * 0.92); g.moveTo(x, s * 0.26); g.lineTo(x + d * s * 0.42, s * 0.26); g.moveTo(x + d * s * 0.27, s * 0.12); g.lineTo(x + d * s * 0.42, s * 0.26); g.lineTo(x + d * s * 0.27, s * 0.4); g.stroke(); }
  }
  /* A block, slope or spike in one of the other designs: a shape, what fills it, and its open edges. */
  paintStyled(t, r, m, s, th, k, v) {
    const slope = TYPES[t].kind === 'slope', spike = TYPES[t].kind === 'hazard', c = newCanvas(s * (slope ? 4 : 2), s * (slope ? 4 : 2)), g = c.getContext('2d'), shape = new Path2D(), edges = [];
    let w = s, h = t === 'slab' ? s / 2 : s;
    const edge = (a, b, nx, ny) => edges.push([a, b, nx, ny]), trace = list => { for (const p of list) shape.lineTo(...p); shape.closePath(); };
    if (slope) {
      const q = slopeShape(t, r); w = q.w * s; h = q.h * s; g.translate(s * 1.5, s * 2.5 - h);
      const box = [[w, h], [0, h], [0, 0], [w, 0]], P = box[q.corner], A = box[(q.corner + 1) % 4], B = box[(q.corner + 3) % 4], len = Math.hypot(w, h), level = A[1] === P[1] ? A : B, upright = level === A ? B : A;
      trace([P, A, B]); edge(A, B, (P[0] ? -1 : 1) * h / len, (P[1] ? -1 : 1) * w / len); if (m & 1) edge(P, level, 0, P[1] ? 1 : -1); if (m & 2) edge(P, upright, P[0] ? 1 : -1, 0);
    } else {
      g.translate(s, s); if (t !== 'block') g.rotate(r * Math.PI / 2); g.translate(-s / 2, -s / 2);
      if (spike) { const top = t === 'spike' ? 0.05 : 0.5, l = t === 'spike' ? 0.05 : 0.1, A = [l * s, s * 0.98], T = [s / 2, top * s], B = [(1 - l) * s, s * 0.98], n = Math.hypot(T[0] - A[0], A[1] - T[1]), nx = (A[1] - T[1]) / n, ny = (T[0] - A[0]) / n; trace([A, T, B]); edge(A, T, -nx, -ny); edge(T, B, nx, -ny); }
      else { trace([[0, 0], [w, 0], [w, h], [0, h]]); if (m & 1) edge([0, 0], [w, 0], 0, -1); if (m & 2) edge([w, 0], [w, h], 1, 0); if (m & 4) edge([0, h], [w, h], 0, 1); if (m & 8) edge([0, 0], [0, h], -1, 0); }
    }
    let seed = 71 + v * 137; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, line = (a, b) => { g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
    const neon = mix(th.hot, '#ffffff', 0.18), look = {
      t: { rim: neon, wide: 0.085, glow: [neon, 0.85, 0.46], shine: 0.5 }, m: { rim: mix(th.block[0], th.edge, 0.72), wide: 0.045 }, s: { rim: '#dfe3ff', wide: 0.065, glow: ['#8a6bff', 0.85, 0.46], shine: 0.5 },
      b: { rim: mix(th.edge, '#ffffff', 0.25), wide: 0.085, glow: [mix(th.hot, th.edge, 0.35), 0.62, 0.42], shine: 0.34 }, c: { rim: '#ffffff', wide: 0.05, glow: [mix(th.hot, '#ffffff', 0.5), 0.3, 0.26] }, p: { rim: '#eef2f7', wide: 0.07 }
    }[k];
    if (look.glow) { const [col, a, d] = look.glow; for (const [p, q, nx, ny] of edges) { const f = g.createLinearGradient(p[0], p[1], p[0] + nx * d * s, p[1] + ny * d * s); f.addColorStop(0, rgba(col, a)); f.addColorStop(1, rgba(col, 0)); g.fillStyle = f; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.lineTo(q[0] + nx * d * s, q[1] + ny * d * s); g.lineTo(p[0] + nx * d * s, p[1] + ny * d * s); g.fill(); }
      // round the outside corners, so that the light has no gaps
      if (look.shine && t === 'block') for (const [x, y, dx, dy, a1, b1, open] of [[w, 0, 1, -1, 1, 2, 16], [w, h, 1, 1, 4, 2, 32], [0, h, -1, 1, 4, 8, 64], [0, 0, -1, -1, 1, 8, 128]]) if (m & a1 && m & b1 && m & open) { const q = d * s, f = g.createRadialGradient(x, y, 0, x, y, q); f.addColorStop(0, rgba(col, a)); f.addColorStop(1, rgba(col, 0)); g.fillStyle = f; g.fillRect(dx > 0 ? x : x - q, dy > 0 ? y : y - q, q, q); } }
    g.save(); g.clip(shape); const fill = f => { g.fillStyle = f; g.fillRect(0, 0, w, h); }, cells = paint => { for (let i = 0; i < w; i += s) for (let j = 0; j < h; j += s) { g.save(); g.translate(i, j); paint(); g.restore(); } };
    if (k === 't') {   // a dark board with glowing traces, which carry on into the next block
      fill(mix(th.block[1], '#04050f', 0.8)); g.lineCap = g.lineJoin = 'round';
      if (spike) { const f = g.createLinearGradient(0, s, 0, 0); f.addColorStop(0, rgba(neon, 0.95)); f.addColorStop(0.75, rgba(neon, 0.05)); fill(f); }
      else {
        cells(() => { g.strokeStyle = rgba(neon, 0.13); g.lineWidth = s * 0.02; for (const q of [0.25, 0.5, 0.75]) { line([q * s, 0], [q * s, s]); line([0, q * s], [s, q * s]); } });
        this.traces(g, t, r, m, s, w, h, v, neon);
      }
    } else if (k === 'm') fill(spike ? mix(th.hot, th.block[0], 0.25) : th.block[0]);
    else if (k === 's') {   // a window on the night sky
      fill('#05021a'); cells(() => {
        for (const col of ['#6a3dff', '#ff3fc0', '#1fb6ff'].slice(v % 2, 2 + v % 2)) { const x = (0.32 + rnd() * 0.36) * s, y = (0.32 + rnd() * 0.36) * s, f = g.createRadialGradient(x, y, 0, x, y, s * 0.32); f.addColorStop(0, rgba(col, 0.75)); f.addColorStop(0.5, rgba(col, 0.28)); f.addColorStop(1, rgba(col, 0)); g.fillStyle = f; g.fillRect(0, 0, s, s); }
        for (let i = 0; i < 11; i++) { const q = s * (0.013 + rnd() * 0.022); g.fillStyle = rgba(i % 4 ? '#ffffff' : '#ffe08a', 0.7 + rnd() * 0.3); g.beginPath(); g.arc((0.08 + rnd() * 0.84) * s, (0.08 + rnd() * 0.84) * s, q, 0, 7); g.fill(); }
        for (const big of v === 1 ? [0.1] : [0.13, 0.07]) {   // stars that shine
          const x = (0.24 + rnd() * 0.52) * s, y = (0.24 + rnd() * 0.52) * s, f = g.createRadialGradient(x, y, 0, x, y, s * big * 1.6); f.addColorStop(0, 'rgba(210,220,255,.85)'); f.addColorStop(1, 'rgba(150,130,255,0)'); g.fillStyle = f; g.fillRect(0, 0, s, s);
          g.fillStyle = '#ffffff'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = s * (i % 2 ? big * 0.2 : big); g.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); } g.fill();
        }
      });
      if (spike) { const f = g.createLinearGradient(0, s, 0, 0); f.addColorStop(0, 'rgba(255,95,210,.7)'); f.addColorStop(0.8, 'rgba(255,95,210,0)'); fill(f); }
    } else if (k === 'b') {
      const brick = mix(th.block[0], th.hot, 0.38), lit = mix(th.hot, th.edge, 0.3); fill(mix(th.block[1], '#05000a', 0.72));
      cells(() => { for (let i = 0; i < 4; i++) for (let j = -1; j < 2; j++) {
        const cut = i % 2 && j, x = (j + (i % 2) * 0.5) * s * 0.5 + s * 0.022, y = (i + 0.09) * s / 4, W = s * 0.456, H = s * 0.205, n = (i * 3 + j * 5 + v * 2 + 9) % 6;   // cut: shared with the block beside it, so always the same
        const glows = !spike && !cut && n === (v ? 1 : 4), col = glows ? lit : cut ? mix(brick, th.block[1], 0.25) : mix(brick, n % 2 ? th.block[1] : th.edge, [0.1, 0.5, 0.2, 0.3, 0.1, 0.42][n]);
        if (glows) { const f = g.createRadialGradient(x + W / 2, y + H / 2, 0, x + W / 2, y + H / 2, s * 0.36); f.addColorStop(0, rgba(lit, 0.75)); f.addColorStop(1, rgba(lit, 0)); g.fillStyle = f; g.fillRect(0, 0, s, s); }
        g.fillStyle = col; g.fillRect(x, y, W, H); g.fillStyle = rgba('#ffffff', glows ? 0.6 : 0.3); g.fillRect(x, y, W, Math.max(1, s * 0.028)); g.fillStyle = rgba('#05000a', 0.38); g.fillRect(x, y + H - s * 0.035, W, s * 0.035);
      } });
    } else if (k === 'c') {
      const base = mix(th.hot, '#ffffff', 0.35); fill(mix(base, th.block[0], 0.35)); cells(() => { for (const [a, col, q] of [[[[0, 0], [0.55, 0.4], [0, 1]], '#ffffff', 0.34], [[[0, 0], [1, 0], [0.55, 0.4]], '#ffffff', 0.55], [[[1, 0], [1, 1], [0.55, 0.4]], th.block[0], 0.35], [[[0, 1], [1, 1], [0.55, 0.4]], th.block[0], 0.6]]) { g.fillStyle = rgba(col, q); g.beginPath(); for (const p of a) g.lineTo(p[0] * s, p[1] * s); g.fill(); } });
    } else if (k === 'p') {   // riveted plates
      const steel = mix('#8b97a8', th.block[0], 0.22); fill(steel); cells(() => {
        const f = g.createLinearGradient(0, 0, s, s); f.addColorStop(0, 'rgba(255,255,255,.4)'); f.addColorStop(0.5, 'rgba(255,255,255,0)'); f.addColorStop(1, rgba(INK, 0.4)); g.fillStyle = f; g.fillRect(0, 0, s, s);
        g.strokeStyle = rgba(INK, 0.5); g.lineWidth = s * 0.03; g.strokeRect(0, 0, s, s); if (spike) return;
        for (const x of [0.17, 0.83]) for (const y of t === 'slab' ? [0.25] : [0.17, 0.83]) { g.fillStyle = rgba(INK, 0.55); g.beginPath(); g.arc(x * s, y * s, s * 0.065, 0, 7); g.fill(); g.fillStyle = '#dfe6ee'; g.beginPath(); g.arc((x - 0.012) * s, (y - 0.012) * s, s * 0.042, 0, 7); g.fill(); }
      });
      if (spike) { g.fillStyle = rgba(INK, 0.35); g.fillRect(s / 2, 0, s, s); g.fillStyle = rgba(th.hot, 0.6); g.fillRect(0, s * 0.8, s, s * 0.2); }
    }
    if (look.shine && !spike) for (const [p, , nx, ny] of edges) { const q = s * 0.3, f = g.createLinearGradient(p[0], p[1], p[0] - nx * q, p[1] - ny * q); f.addColorStop(0, rgba(look.glow[0], look.shine)); f.addColorStop(1, rgba(look.glow[0], 0)); fill(f); }   // the same light inside
    const lw = Math.max(1.5, s * look.wide * (spike ? 1.25 : 1)); g.lineCap = 'square'; g.strokeStyle = spike && k !== 't' ? '#ffffff' : look.rim; g.lineWidth = lw * 2; for (const [p, q] of edges) line(p, q);
    if (k === 't') { g.strokeStyle = '#ffffff'; g.lineWidth = lw * 0.7; for (const [p, q] of edges) line(p, q); }
    if (t === 'block') { g.fillStyle = look.rim; [[w, 0, 1, 2, 16], [w, h, 4, 2, 32], [0, h, 4, 8, 64], [0, 0, 1, 8, 128]].forEach(([x, y, a, b, open]) => { if (!(m & a) && !(m & b) && m & open) g.fillRect(x ? x - lw : 0, y ? y - lw : 0, lw, lw); }); }   // inside corners
    g.restore(); return c;
  }
  /* The traces of a Tech block. On every side that has a neighbour two of them leave at the same places the
   * neighbour's come in, so they run on through the whole shape; where a side is open they end in a light. */
  traces(g, t, r, m, s, w, h, v, neon) {
    const runs = [], lights = [], A = 0.3, B = 0.7, run = (...p) => runs.push(p), light = (x, y) => lights.push([x, y]);
    if (TYPES[t].kind === 'slope') {
      const q = slopeShape(t, r), low = q.corner < 2, right = q.corner === 0 || q.corner === 3, W = w / s, H = h / s, tall = x => { const k = right ? x / W : 1 - x / W; return k * H; }, wide = y => { const k = low ? y / H : 1 - y / H; return k * W; };
      if (!(m & 1)) for (let i = 0; i < W; i++) for (const a of [A, B]) { const x = i + a, d = tall(x) * 0.5; if (d < 0.2) continue; run([x, low ? H : 0], [x, low ? H - d : d]); light(x, low ? H - d : d); }
      if (!(m & 2)) for (let j = 0; j < H; j++) for (const a of [A, B]) { const y = j + a, d = wide(y) * 0.32; if (d < 0.14) continue; run([right ? W : 0, y], [right ? W - d : d, y]); light(right ? W - d : d, y); }
    } else if (t === 'slab') {
      run([m & 8 ? 0.22 : 0, 0.25], [m & 2 ? 0.78 : 1, 0.25]); if (m & 8) light(0.22, 0.25); if (m & 2) light(0.78, 0.25); if (!(m & 8) && !(m & 2) && v === 1) light(0.5, 0.25);
    } else {
      const on = { U: !(m & 1), R: !(m & 2), D: !(m & 4), L: !(m & 8) }, at = { U: a => [a, 0], D: a => [a, 1], L: a => [0, a], R: a => [1, a] };
      // which ends belong together in each of the three versions, and the corner between them
      const sets = [
        [['L', A, 'U', A], ['R', B, 'D', B], ['L', B, 'D', A], ['U', B, 'R', A]],
        [['L', A, 'R', A], ['L', B, 'D', A], ['R', B, 'D', B], ['U', A, 'U', B]],
        [['U', A, 'D', A], ['U', B, 'R', A], ['D', B, 'R', B], ['L', A, 'L', B]]
      ][v];
      const inward = { U: [0, 1], D: [0, -1], L: [1, 0], R: [-1, 0] }, step = (S, a, d) => { const p = at[S](a), n = inward[S]; return [p[0] + n[0] * d, p[1] + n[1] * d]; };
      for (const [S, a, T, b] of sets) {
        if (on[S] && on[T]) {
          if (S === T) { run(step(S, a, 0), step(S, a, 0.14), step(S, 0.5, 0.34), step(T, b, 0.14), step(T, b, 0)); light(...step(S, 0.5, 0.34)); }
          else if (inward[S][0] === -inward[T][0] && inward[S][1] === -inward[T][1]) run(at[S](a), at[T](b));
          else { const d = Math.min(S === 'L' ? b : S === 'R' ? 1 - b : S === 'U' ? b : 1 - b, 0.3); run(at[S](a), step(S, a, d - 0.12 > 0 ? d - 0.12 : 0.1), step(T, b, d - 0.12 > 0 ? d - 0.12 : 0.1), at[T](b)); }
        } else for (const [q, z] of [[S, a], [T, b]]) if (on[q]) { run(at[q](z), step(q, z, 0.3)); light(...step(q, z, 0.3)); }
      }
      if (!on.U && !on.R && !on.D && !on.L) {   // on its own: a chip
        run([0.34, 0.34], [0.66, 0.34], [0.66, 0.66], [0.34, 0.66], [0.34, 0.34]); for (const q of [[0.5, 0.2], [0.8, 0.5], [0.5, 0.8], [0.2, 0.5]]) { run(q, [0.5 + (q[0] - 0.5) * 0.53, 0.5 + (q[1] - 0.5) * 0.53]); light(...q); } light(0.5, 0.5);
      }
    }
    for (const [wide, c] of [[0.2, rgba(neon, 0.16)], [0.12, rgba(neon, 0.34)], [0.055, mix(neon, '#ffffff', 0.25)], [0.02, '#ffffff']]) { g.strokeStyle = c; g.lineWidth = s * wide; for (const p of runs) { g.beginPath(); for (const q of p) g.lineTo(q[0] * s, q[1] * s); g.stroke(); } }
    for (const [x, y] of lights) { const f = g.createRadialGradient(x * s, y * s, 0, x * s, y * s, s * 0.2); f.addColorStop(0, rgba(neon, 0.9)); f.addColorStop(1, rgba(neon, 0)); g.fillStyle = f; g.fillRect((x - 0.2) * s, (y - 0.2) * s, s * 0.4, s * 0.4); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x * s, y * s, s * 0.06, 0, 7); g.fill(); }
  }
  /* Fill the rows of ground spikes. With `enter` they grow out of the floor at the right edge. */
  pits(spans, enter, hide, at) {
    const { ctx, s } = this;
    for (const p of spans) {
      const mv = at == null ? null : motion(p.m), q = mv ? motionShare(mv, at) : 0, dx = mv ? mv.dx * q : 0, dy = mv ? mv.dy * q : 0, a = Math.max(0, Math.floor(this.x0 - dx) - 1), b = Math.ceil(this.x1 - dx);
      const Y = this.sy(p.y + dy);
      if (Y < -s || Y > this.h + s * 2 || (hide && p.keys.some(k => hide.has(k)))) continue;
      for (let x = Math.max(a, p.x0); x <= Math.min(b, p.x1); x++) {
        const k = enter && !calmMotion.matches ? clamp((this.x1 - x - dx) / 1.4, 0, 1) : 1, c = c6 => this.sprite('pit', p.r, x % 3, '', 0, c6);
        if (k > 0) this.layers('pit', c6 => ctx.drawImage(c(c6), s / 2, s / 2, s, s, this.sx(x + dx), p.r ? Y - s : Y - s * k, s, s * k));
      }
    }
  }
  /* The way through sections of a level (see Tracer in engine.js). look: line, dots or glow. */
  path(list, look, clicks) {
    const { ctx, s } = this, a = this.x0 - 1, b = this.x1 + 1, th = this.theme;
    ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
    for (const t of list) {
      const p = t.pts; if (p.length < 2 || p[0][0] > b || p.at(-1)[0] < a) continue;
      let lo = 0, hi = p.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (p[m][0] < a) lo = m + 1; else hi = m; } lo = Math.max(0, lo - 1);
      if (look === 'dots') {
        const gap = 0.55, dots = t.dots?.n === p.length ? t.dots : (() => { const d = [p[0]]; let left = gap; for (let i = 1; i < p.length; i++) { let [x, y] = p[i - 1]; const [X, Y] = p[i]; let len = Math.hypot(X - x, Y - y); while (len >= left) { x += (X - x) * left / len; y += (Y - y) * left / len; len -= left; left = gap; d.push([x, y]); } left -= len; } d.n = p.length; return t.dots = d; })();
        for (const [r, c] of [[0.12, INK], [0.08, '#ffffff']]) { ctx.fillStyle = c; ctx.beginPath(); for (const [x, y] of dots) if (x >= a && x <= b) { ctx.moveTo(this.sx(x) + r * s, this.sy(y)); ctx.arc(this.sx(x), this.sy(y), r * s, 0, 7); } ctx.fill(); }
      } else {
        const line = new Path2D(); for (let i = lo; i < p.length && (i < 1 || p[i - 1][0] <= b); i++) line.lineTo(this.sx(p[i][0]), this.sy(p[i][1]));
        for (const [w, c, k] of look === 'glow' ? [[0.62, th.hot, 0.16], [0.4, th.hot, 0.3], [0.22, th.sun, 0.75], [0.08, '#ffffff', 1]] : [[0.15, INK, 0.85], [0.075, '#ffffff', 1]]) { ctx.globalAlpha = k; ctx.strokeStyle = c; ctx.lineWidth = w * s; ctx.stroke(line); }
        ctx.globalAlpha = 1;
      }
    }
    if (clicks) for (const t of list) for (const m of t.marks) {
      if (m.x1 < a || m.x > b) continue;
      const X = this.sx(m.x), Y = this.sy(m.y), r = s * 0.3, col = KEY_COLORS[m.dir];
      if (m.x1 - m.x > 1) { ctx.fillStyle = col; ctx.strokeStyle = INK; ctx.lineWidth = s * 0.05; ctx.beginPath(); ctx.arc(this.sx(m.x1), this.sy(m.y1), s * 0.13, 0, 7); ctx.fill(); ctx.stroke(); }   // where to let go
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(X, Y, r * 1.25, 0, 7); ctx.fill(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X, Y, r, 0, 7); ctx.fill();
      this.pointer(ctx, m.dir, X, Y, s * 0.17, INK, s * 0.085);
    }
    ctx.restore();
  }
  /* A small arrow for a key: up, down or right. */
  pointer(g, dir, x, y, r, color, wide) {
    g.save(); g.translate(x, y); g.rotate({ up: 0, right: Math.PI / 2, down: Math.PI }[dir]); g.strokeStyle = color; g.lineWidth = wide; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(0, r); g.lineTo(0, -r); g.moveTo(-r * 0.75, -r * 0.2); g.lineTo(0, -r); g.lineTo(r * 0.75, -r * 0.2); g.stroke(); g.restore();
  }
  /* A lens: all is dark but a circle around the cube. k: 0 open to 1 closed in, size: its radius then, in
   * blocks, shut: 0 to 1, the last of it closing. */
  lens(cx, cy, k, size, shut, time) {
    const { ctx, w: W, h: H, s } = this, X = this.sx(cx), Y = this.sy(cy), far = Math.hypot(Math.max(X, W - X), Math.max(Y, H - Y));
    const R = (far * (1 - k) + size * s * k) * (1 - shut) ** 2 * (calmMotion.matches ? 1 : 1 + Math.sin(time * 2.2) * 0.012 * k), soft = Math.max(1, Math.min(R * 0.4, s * 1.4));
    const f = ctx.createRadialGradient(X, Y, Math.max(0, R - soft), X, Y, R + 1);
    f.addColorStop(0, 'rgba(11,2,20,0)'); f.addColorStop(0.7, `rgba(11,2,20,${0.35 * k})`); f.addColorStop(1, `rgba(11,2,20,${Math.min(1, 0.55 + k)})`);
    ctx.fillStyle = f; ctx.fillRect(0, 0, W, H);
    if (R > 2 && k > 0.02) {   // light caught on the edge of the glass
      ctx.lineWidth = Math.max(1.5, s * 0.07) * Math.min(1, k * 2); ctx.strokeStyle = rgba(this.theme.sun, 0.55 * k); ctx.beginPath(); ctx.arc(X, Y, Math.max(0, R - ctx.lineWidth), 0, 7); ctx.stroke();
      ctx.lineCap = 'round'; ctx.strokeStyle = rgba('#ffffff', 0.9 * k); if (R > s * 0.5) for (const a of [3.6, 0.5]) { ctx.beginPath(); ctx.arc(X, Y, R - s * 0.22, a, a + 0.75); ctx.stroke(); }
    }
  }
  /* The effects of triggers. Each has a bright edge that travels, and what it has passed lights up, then fades.
   * w: { kind, r, t: seconds since it began, wash: whether it lights things up }. (cx, cy): the cube, in the world. */
  wave(w, cx, cy) {
    const { ctx, w: W, h: H, theme: th } = this, calm = calmMotion.matches, fade = 1 - clamp((w.t - 0.4) / 0.5, 0, 1);
    if (calm) { if (w.wash) { ctx.fillStyle = rgba(th.sun, 0.18 * fade); ctx.fillRect(0, 0, W, H); } return; }
    const p = clamp(w.t / (w.kind === 'pulse' ? 0.45 : 0.62), 0, 1);
    ctx.save();
    if (w.kind === 'circle') {
      const X = this.sx(cx), Y = this.sy(cy), far = Math.hypot(Math.max(X, W - X), Math.max(Y, H - Y)), band = far * 0.2, inward = w.r === 2;
      const R = inward ? (1 - p) ** 1.4 * (far + band) : (1 - (1 - p) ** 1.6) * (far + band), a = inward ? 1 : fade;
      if (w.wash) {   // outwards lights the inside of the ring, inwards lights the outside
        ctx.fillStyle = rgba(th.sun, 0.32 * fade); ctx.beginPath(); if (inward) ctx.rect(0, 0, W, H); ctx.arc(X, Y, R, 0, Math.PI * 2, inward); ctx.fill();
      }
      if (p < 1 && R > 1) this.glow(ctx.createRadialGradient(X, Y, Math.max(0, R - band), X, Y, R + band * 0.5), a, () => ctx.fillRect(0, 0, W, H), Math.max(0, band - R) / (band * 1.5));
    } else {
      // turn the canvas so that the effect always travels to the right, over a length L and a breadth T
      const slant = w.kind === 'diagonal', L = slant ? (W + H) * Math.SQRT1_2 : w.r & 1 ? H : W, T = slant ? L : w.r & 1 ? W : H;
      ctx.translate(W / 2, H / 2); ctx.rotate((w.r + (slant ? 0.5 : 0)) * Math.PI / 2); ctx.translate(-L / 2, -T / 2);
      const band = L * (slant ? 0.17 : 0.22), at = (1 - (1 - p) ** 1.6) * (L + (slant ? band : 0));
      if (w.wash) { ctx.fillStyle = rgba(th.sun, 0.32 * fade); ctx.fillRect(0, 0, Math.min(at, L), T); }
      if (p < 1 && slant) this.glow(ctx.createLinearGradient(at - band, 0, at + band * 0.5, 0), 1, () => ctx.fillRect(at - band, 0, band * 1.5, T));
      else if (p < 1) {
        const tail = ctx.createLinearGradient(at - band, 0, at, 0); tail.addColorStop(0, rgba(th.hot, 0)); tail.addColorStop(1, rgba(th.hot, 0.6));
        ctx.fillStyle = tail; ctx.fillRect(at - band, 0, band, T); ctx.fillStyle = '#fff'; ctx.fillRect(at - this.s * 0.09, 0, this.s * 0.18, T);
      }
    }
    ctx.restore();
  }
  /* A soft band of light: colour, white in the middle, colour again. `cut`: how much of its start is missing. */
  glow(f, a, fill, cut = 0) {
    const { ctx, theme: th } = this, stop = (q, c, k) => { q = (q - cut) / (1 - cut); if (q >= 0) f.addColorStop(q, rgba(c, k * a)); };
    stop(0, th.hot, 0); stop(0.35, th.hot, 0.45); stop(0.56, th.sun, 0.85); stop(0.66, '#ffffff', 1); stop(0.76, th.sun, 0.8); stop(1, th.hot, 0);
    ctx.fillStyle = f; fill();
  }
  /* Around the cube during a dash: a comet of green light with streaks of wind. k: 0 to 1, how strong. */
  comet(x, y, k, time) {
    const { ctx, s } = this, calm = calmMotion.matches, flick = calm ? 0 : Math.sin(time * 47) * 0.12 + Math.sin(time * 31) * 0.1;
    ctx.save(); ctx.translate(this.sx(x + 0.5), this.sy(y + 0.5)); ctx.scale(s, s);
    if (!calm) for (let i = 0; i < 7; i++) {
      const p = (time * (2.1 + i % 3 * 0.4) + i * 0.37) % 1, Y = (i - 3) * 0.42 + Math.sin(i * 5) * 0.1, len = 0.9 + i % 3 * 0.4;
      ctx.globalAlpha = k * Math.sin(p * Math.PI) * 0.75; ctx.fillStyle = i % 2 ? '#ffffff' : '#a8ffc4'; ctx.fillRect(2.4 - p * 6 - len, Y, len, 0.045);
    }
    for (const [size, len, c, a] of [[1, 3.7, '#12d45c', 0.42], [0.8, 2.9, '#3dff7a', 0.6], [0.6, 2, '#e6ffee', 0.85]]) {
      const n = 0.62 + size * 0.5, h = 0.32 + size * 0.5, l = -(len + flick * len) * (0.3 + 0.7 * k), f = ctx.createLinearGradient(l, 0, n, 0);
      f.addColorStop(0, rgba(c, 0)); f.addColorStop(0.65, rgba(c, a)); f.addColorStop(1, rgba(c, a)); ctx.globalAlpha = k; ctx.fillStyle = f;
      ctx.beginPath(); ctx.moveTo(n, 0); ctx.bezierCurveTo(n, -h * 0.7, 0.45, -h, -0.1, -h); ctx.quadraticCurveTo(l * 0.45, -h * 0.75, l, flick * 0.8); ctx.quadraticCurveTo(l * 0.45, h * 0.75, -0.1, h); ctx.bezierCurveTo(0.45, h, n, h * 0.7, n, 0); ctx.fill();
    }
    ctx.restore();
  }

  /* A portal stands three squares tall, so its canvas is two wide and four high. */
  paintPortal(t, s) {
    const c = newCanvas(s * 2, s * 4), g = c.getContext('2d'), col = TYPES[t].color;
    g.translate(s, s * 2);
    const oval = (rx, ry) => { g.beginPath(); g.ellipse(0, 0, rx * s, ry * s, 0, 0, 7); };
    for (let i = 5; i > 0; i--) { g.fillStyle = rgba(col, 0.07); oval(0.5 + i * 0.09, 1.45 + i * 0.09); g.fill(); }
    const f = g.createLinearGradient(-s * 0.5, 0, s * 0.5, 0); f.addColorStop(0, rgba(col, 0.75)); f.addColorStop(1, rgba(col, 0.15));
    g.fillStyle = f; oval(0.5, 1.45); g.fill();
    for (const [w, k] of [[0.24, INK], [0.15, col], [0.05, '#fff']]) { g.lineWidth = w * s; g.strokeStyle = k; oval(0.5, 1.42); g.stroke(); }
    this.paintInside(g, t, s, 0.68);
    return c;
  }
  /* What a portal shows in its middle: the vehicle it gives you, or the way you will fall. */
  paintInside(g, t, s, k) {
    g.scale(k, k);
    const T = TYPES[t]; g.lineCap = g.lineJoin = 'round';
    if (T.mode) { g.translate(-s / 2, -s / 2); return this.paintHero(g, T.mode, s); }
    if (T.kind === 'size') {   // the cube as it will be, inside corners that close in or open out
      const q = T.mini ? 0.5 : 0.85, a = 0.52, b = T.mini ? -0.16 : 0.16;
      g.save(); g.scale(q, q); g.translate(-s / 2, -s / 2); this.paintHero(g, 'cube', s); g.restore();
      for (const [c, w] of [[INK, 0.24], ['#fff', 0.11]]) { g.strokeStyle = c; g.lineWidth = s * w; for (const d of [-1, 1]) { const y = d * (T.mini ? 0.95 : 0.85) * s; g.beginPath(); g.moveTo(-s * 0.26, y - d * b * s / 2); g.lineTo(0, y + d * b * s / 2); g.lineTo(s * 0.26, y - d * b * s / 2); g.stroke(); } }
      return;
    }
    if (T.kind === 'speed') {   // arrows: the more, the faster, and one backwards for slow
      const n = Math.max(1, T.speed), back = T.speed === 0, step = n > 2 ? 0.27 : 0.36, h = n > 3 ? 0.34 : 0.42;
      for (const [c, w] of [[INK, 0.3], ['#fff', 0.14]]) { g.strokeStyle = c; g.lineWidth = s * w; for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * step * s, d = back ? -1 : 1; g.beginPath(); g.moveTo(x - d * s * 0.14, -h * s); g.lineTo(x + d * s * 0.16, 0); g.lineTo(x - d * s * 0.14, h * s); g.stroke(); } }
      return;
    }
    g.scale(1, T.grav);   // drawn pointing down
    for (const [c, w] of [[INK, 0.34], ['#fff', 0.17]]) { g.strokeStyle = c; g.lineWidth = s * w; g.beginPath(); g.moveTo(0, -s * 0.42); g.lineTo(0, s * 0.4); g.moveTo(-s * 0.3, s * 0.1); g.lineTo(0, s * 0.42); g.lineTo(s * 0.3, s * 0.1); g.stroke(); }
  }
  /* For the editor's buttons: a rounder ring, so the vehicle inside is big enough to recognise. */
  portalIcon(t, s) {
    const c = newCanvas(s * 2, s * 2), g = c.getContext('2d'), col = TYPES[t].color;
    g.translate(s, s); g.beginPath(); g.ellipse(0, 0, s * 0.5, s * 0.62, 0, 0, 7);
    g.fillStyle = rgba(col, 0.28); g.fill(); g.lineWidth = s * 0.1; g.strokeStyle = col; g.stroke();
    this.paintInside(g, t, s, 0.62);
    return c;
  }
  /* Draw an object's sprite centred on square (x, y). */
  stamp(t, r, m, x, y, scale = 1, k = '') {
    const a = Math.floor(x), b = Math.floor(y), v = VARIED[k] ? Math.abs(a * 5 + b * 7 + (a * a * b) % 11) % VARIED[k] : 0;
    this.layers(t, c6 => {
      const c = this.sprite(t, r, m, k, v, c6), w = c.width * scale, h = c.height * scale;
      this.ctx.drawImage(c, this.sx(x) + this.s / 2 - w / 2, this.sy(y) - this.s / 2 - h / 2, w, h);
    });
  }
  /* Draw something as it is, and over that in every colour it is turning to. */
  layers(t, draw) {
    const list = this.objectColours, a = this.ctx.globalAlpha; if (!list.length || !tinted(t)) return draw('');
    if (!(list[0].k >= 1)) draw('');
    for (const q of list) if (q.k > 0) { this.ctx.globalAlpha = a * Math.min(1, q.k); draw(q.c); }
    this.ctx.globalAlpha = a;
  }

  /* Shading depends only on the distance to the nearest open side or inside corner, and is the
   * same strength in every direction, so it always matches up between neighbouring blocks. */
  paintBox(g, w, h, m, lw, th) {
    const [U, R, D, L] = [1, 2, 4, 8].map(b => (m & b) ? 1 : 0), e = th.edge, out = w * 0.22, rad = w * 0.14;
    const stops = (f, c, a) => { f.addColorStop(0, rgba(c, a)); f.addColorStop(1, rgba(c, 0)); return f; };
    const line = (x0, y0, x1, y1, c, a) => stops(g.createLinearGradient(x0, y0, x1, y1), c, a);
    const spot = (x, y, d, c, a) => stops(g.createRadialGradient(x, y, 0, x, y, d), c, a);
    // corners: x, y, outward direction, the two sides that meet there, is the diagonal square open
    const corners = [[w, 0, 1, -1, U, R, m & 16], [w, h, 1, 1, D, R, m & 32], [0, h, -1, 1, D, L, m & 64], [0, 0, -1, -1, U, L, m & 128]];
    // light spilling out of open sides and around outside corners
    if (U) { g.fillStyle = line(0, 0, 0, -out, e, 0.26); g.fillRect(0, -out, w, out); }
    if (D) { g.fillStyle = line(0, h, 0, h + out, e, 0.26); g.fillRect(0, h, w, out); }
    if (L) { g.fillStyle = line(0, 0, -out, 0, e, 0.26); g.fillRect(-out, 0, out, h); }
    if (R) { g.fillStyle = line(w, 0, w + out, 0, e, 0.26); g.fillRect(w, 0, out, h); }
    for (const [x, y, dx, dy, a, b, open] of corners) if (a && b && open) { g.fillStyle = spot(x, y, out, e, 0.26); g.fillRect(dx > 0 ? x : x - out, dy > 0 ? y : y - out, out, out); }
    // bright shape, then the darker face inset only along open sides
    const radii = k => [U && L, U && R, D && R, D && L].map(c => c ? Math.max(0, rad - k) : 0);
    g.fillStyle = e; g.beginPath(); g.roundRect(0, 0, w, h, radii(0)); g.fill();
    g.save(); g.beginPath(); g.roundRect(L * lw, U * lw, w - (L + R) * lw, h - (U + D) * lw, radii(lw)); g.clip();
    g.fillStyle = th.block[1]; g.fillRect(0, 0, w, h);
    g.fillStyle = rgba(e, 0.06); g.beginPath(); g.roundRect(w * 0.17, h * 0.17, w * 0.66, h * 0.66, w * 0.1); g.fill();
    for (const [c, a, d] of [[th.block[0], 0.8, w * 0.9], [e, 0.32, w * 0.34]]) {
      const wash = f => { g.fillStyle = f; g.fillRect(0, 0, w, h); };
      if (U) wash(line(0, 0, 0, d, c, a));
      if (D) wash(line(0, h, 0, h - d, c, a));
      if (L) wash(line(0, 0, d, 0, c, a));
      if (R) wash(line(w, 0, w - d, 0, c, a));
      for (const [x, y, , , p, q, open] of corners) if (!p && !q && open) wash(spot(x, y, d, c, a));
    }
    // the piece of outline that joins the two edges at an inside corner
    g.fillStyle = e;
    for (const [x, y, , , p, q, open] of corners) if (!p && !q && open) g.fillRect(x ? x - lw : 0, y ? y - lw : 0, lw, lw);
    g.restore();
  }

  /* opts: used (Set of object keys), pulse, time, enter (objects pop in at the right edge), hide (Set),
   * at: the cube's x, which decides where moving pieces are (null: everything where it was built) */
  objects(cols, { used, reached, pulse = 0, time = 0, enter = false, hide, markers = false, at = null } = {}) {
    const { ctx, s } = this, a = Math.max(0, Math.floor(this.x0) - 1), b = Math.ceil(this.x1) + 1;
    // back to front: background blocks, decorations and ground spikes, then orbs, spikes and so on, then blocks, then the editor's markers
    const depth = o => o.t === 'shade' ? -1 : ['trigger', 'marker', 'pit'].includes(TYPES[o.t].kind) ? 3 : { deco: 0, check: 0, solid: 2, slope: 2 }[TYPES[o.t].kind] ?? 1;
    const moved = [];
    for (const q of cols.movers) {
      const mv = motion(q.o.m), k = at == null ? 0 : motionShare(mv, at), x = q.o.x + mv.dx * k, y = q.o.y + mv.dy * k;
      if (x > a - 2 && x < b + 1) moved.push({ o: { ...q.o, x, y }, m: q.m, key: placeOf(q.o) });
    }
    for (const pass of markers ? [-1, 0, 1, 2, 3] : [-1, 0, 1, 2]) for (let x = a; x <= b + 1; x++) {
      if (pass === 1 && x === a) this.pits(cols.pits, enter, hide, at);
      const col = x > b ? moved : cols.get(x);   // the moving ones come last, in front
      if (!col) continue;
      for (const { o, m, key = placeOf(o) } of col) {
        const size = enter && !calmMotion.matches ? 0.55 + 0.45 * clamp((this.x1 - o.x) / 1.4, 0, 1) : 1;
        const orb = TYPES[o.t].kind === 'orb';
        if (depth(o) !== pass) continue;
        if (hide && hide.has(key)) continue;
        const spent = orb && used && used.has(key), k = size * (orb && !spent ? 1 + pulse * 0.1 : 1), k2 = k;
        const X = this.sx(o.x) + s / 2, Y = this.sy(o.y) - s / 2;
        if (Y < -s * 2.5 || Y > this.h + s * 2.5) continue;
        if (spent) ctx.globalAlpha = 0.3;
        if (TYPES[o.t].kind === 'pit') { const c = this.tagSprite(o.t); ctx.drawImage(c, this.sx(o.x), this.sy(o.y + 1)); continue; }
        if (o.t === 'coin') {   // turning round and round, and gone once it has been picked up
          if (used && used.has(key)) continue;
          const c = this.sprite('coin', 0, 255), w = c.width * size * (1 + pulse * 0.08), turn = calmMotion.matches || !time ? 1 : Math.cos(time * 3.2 + o.x), wide = w * Math.max(0.16, Math.abs(turn));
          ctx.drawImage(c, X - wide / 2, Y - w / 2, wide, w);
        } else this.stamp(o.t, o.r, o.t === 'check' ? (!reached || reached.has(key) ? 1 : 0) : m, o.x, o.y, k2, o.k);
        if (o.t === 'color') { ctx.save(); ctx.translate(X - s / 2, Y - s / 2); this.paintDrop(ctx, s, o.c); ctx.restore(); }
        if (markers && o.f === '1') for (const d of [-1, 1]) for (const [c, w] of [[INK, 0.24], ['#fff', 0.11]]) {   // a portal to free mode: open above and below
          const y = Y + d * s * 1.72; ctx.strokeStyle = c; ctx.lineWidth = s * w; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(X - s * 0.26, y - d * s * 0.2); ctx.lineTo(X, y); ctx.lineTo(X + s * 0.26, y - d * s * 0.2); ctx.stroke();
        }
        if (markers && o.m) { ctx.fillStyle = '#2be8bb'; ctx.strokeStyle = INK; ctx.lineWidth = s * 0.05; ctx.beginPath(); ctx.moveTo(X + s * 0.26, Y - s * 0.46); ctx.lineTo(X + s * 0.46, Y - s * 0.31); ctx.lineTo(X + s * 0.26, Y - s * 0.16); ctx.closePath(); ctx.fill(); ctx.stroke(); }   // it has a movement
        if (o.t === 'light' && !calmMotion.matches) {   // swells with the music
          const [dx, dy] = [[0, -0.2], [0.2, 0], [0, 0.2], [-0.2, 0]][o.r], R = s * (0.2 + pulse * 0.32);
          ctx.fillStyle = rgba(this.theme.sun, 0.25 + pulse * 0.3); ctx.beginPath(); ctx.arc(X + dx * s, Y + dy * s, R, 0, 7); ctx.fill();
        }
        if (TYPES[o.t].kind === 'pad' && !calmMotion.matches) {   // sparks rising from it
          ctx.fillStyle = mix(toneOf(o.t)[1], '#ffffff', 0.35);
          for (let i = 0; i < 3; i++) { const p = (time * 1.3 + i / 3 + o.x * 0.17) % 1, d = s * 0.1 * (1 - p), up = (0.3 - p * 0.75) * (o.r ? -1 : 1); ctx.globalAlpha = 1 - p; ctx.fillRect(X + (i - 1) * s * 0.24 - d / 2, Y + up * s - d / 2, d, d); }
        }
        if (o.t === 'dash' && !spent && !calmMotion.matches) {   // wind rushing through it
          ctx.fillStyle = '#a8ffc4';
          for (let i = 0; i < 4; i++) { const p = (time * 1.5 + i * 0.29 + o.x * 0.17) % 1, len = s * (0.3 + i % 2 * 0.2); ctx.globalAlpha = Math.sin(p * Math.PI) * 0.9; ctx.fillRect(X + (p * 2.2 - 1.2) * s - len / 2, Y + (i - 1.5) * s * 0.27, len, Math.max(1.5, s * 0.05)); }
        }
        if (orb && !spent && !calmMotion.matches) {
          const p = (time * 0.9 + o.x * 0.13) % 1;
          ctx.globalAlpha = (1 - p) * 0.7; ctx.strokeStyle = '#fff'; ctx.lineWidth = s * 0.04; ctx.beginPath(); ctx.arc(X, Y, s * (0.42 + p * 0.4), 0, 7); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  gate(x, time, pulse) {
    const { ctx, h, s, theme: t } = this, X = this.sx(x);
    if (X > this.w + s) return;
    const g = ctx.createLinearGradient(X - s * 3, 0, X + s * 0.3, 0);
    g.addColorStop(0, rgba(t.sun, 0)); g.addColorStop(1, rgba(t.sun, 0.7 + pulse * 0.3));
    ctx.fillStyle = g; ctx.fillRect(X - s * 3, 0, s * 3.3, h);
    ctx.fillStyle = '#fff'; ctx.fillRect(X, 0, this.w - X + s, h);
    ctx.fillStyle = t.hot;
    for (let i = -1; i < h / s / 1.5; i++) { const y = ((i + (calmMotion.matches ? 0 : time * 0.8) % 1) * s * 1.5); ctx.save(); ctx.translate(X, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-s * 0.24, -s * 0.24, s * 0.48, s * 0.48); ctx.restore(); }
  }

  /* ---------- The cube ---------- */
  heroSprite(mode, s) {
    const key = 'hero.' + mode + '.' + s;
    if (this.sprites.has(key)) return this.sprites.get(key);
    const c = newCanvas(s * 2, s * 2), g = c.getContext('2d'); g.translate(s / 2, s / 2);
    this.paintHero(g, mode, s);
    this.sprites.set(key, c);
    return c;
  }
  /* The character in each gamemode, drawn in the square from (0, 0) to (s, s). */
  paintHero(g, mode, s) {
    if (mode !== 'cube') return this.paintVehicle(g, mode, s);
    const box = (i, r, f) => { g.fillStyle = f; g.beginPath(); g.roundRect(i * s, i * s, s * (1 - 2 * i), s * (1 - 2 * i), r * s); g.fill(); };
    box(-0.03, 0.2, INK); box(0.035, 0.16, '#fff');
    const f = g.createLinearGradient(0, 0, s * 0.7, s); f.addColorStop(0, '#8cffe0'); f.addColorStop(0.5, '#2be8bb'); f.addColorStop(1, '#00a99a'); box(0.1, 0.11, f);
    g.save(); g.beginPath(); g.roundRect(s * 0.1, s * 0.1, s * 0.8, s * 0.8, s * 0.11); g.clip();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 0.62, 0); g.lineTo(0, s * 0.62); g.fill(); g.restore();
    g.fillStyle = INK; for (const x of [0.4, 0.66]) { g.beginPath(); g.roundRect(x * s, s * 0.27, s * 0.14, s * 0.27, s * 0.07); g.fill(); }
    g.fillStyle = '#fff'; for (const x of [0.46, 0.72]) { g.beginPath(); g.arc(x * s, s * 0.34, s * 0.032, 0, 7); g.fill(); }
    g.strokeStyle = INK; g.lineWidth = s * 0.055; g.lineCap = 'round'; g.beginPath(); g.arc(s * 0.6, s * 0.61, s * 0.12, 0.35, Math.PI - 0.35); g.stroke();
  }
  paintVehicle(g, mode, s) {
    const col = MODES[mode].color, P = new Path2D(), p = (x, y) => [x * s, y * s];
    const paint = (path, fill) => { g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = s * 0.17; g.stroke(path); g.strokeStyle = '#fff'; g.lineWidth = s * 0.085; g.stroke(path); g.fillStyle = fill; g.fill(path); };
    const shade = (y0, y1, c = col) => { const f = g.createLinearGradient(0, y0 * s, 0, y1 * s); f.addColorStop(0, mix(c, '#ffffff', 0.45)); f.addColorStop(0.5, c); f.addColorStop(1, mix(c, INK, 0.35)); return f; };
    const rider = (x, y, k) => { g.save(); g.translate(x * s, y * s); g.scale(k, k); this.paintHero(g, 'cube', s); g.restore(); };
    const eyes = (x, y, k = 1) => { for (const d of [0, 0.24 * k]) { g.fillStyle = INK; g.beginPath(); g.roundRect((x + d) * s, y * s, s * 0.13 * k, s * 0.24 * k, s * 0.06 * k); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc((x + d + 0.055 * k) * s, (y + 0.07 * k) * s, s * 0.03 * k, 0, 7); g.fill(); } };
    const limbs = lines => { for (const [c, w] of [[INK, 0.22], ['#fff', 0.14], [mix(col, INK, 0.25), 0.07]]) { g.strokeStyle = c; g.lineWidth = w * s; g.lineCap = g.lineJoin = 'round'; for (const l of lines) { g.beginPath(); for (const q of l) g.lineTo(...p(...q)); g.stroke(); } } };
    if (mode === 'ship') {
      rider(0.24, 0.02, 0.52);
      P.moveTo(...p(-0.12, 0.34)); P.lineTo(...p(0.12, 0.52)); P.lineTo(...p(0.86, 0.52)); P.quadraticCurveTo(...p(1.1, 0.58), ...p(1.16, 0.7)); P.quadraticCurveTo(...p(0.8, 0.96), ...p(0.3, 0.92)); P.lineTo(...p(-0.06, 0.84)); P.closePath();
      paint(P, shade(0.45, 0.95));
      g.fillStyle = rgba(INK, 0.35); g.beginPath(); g.roundRect(s * 0.18, s * 0.68, s * 0.5, s * 0.09, s * 0.045); g.fill();
    } else if (mode === 'wave') {
      P.moveTo(...p(0.1, 0.16)); P.lineTo(...p(0.98, 0.5)); P.lineTo(...p(0.1, 0.84)); P.lineTo(...p(0.32, 0.5)); P.closePath(); paint(P, shade(0.15, 0.85));
    } else if (mode === 'ball') {
      P.arc(s / 2, s / 2, s * 0.43, 0, 7); paint(P, shade(0.05, 0.95));
      g.fillStyle = rgba(INK, 0.75); for (let i = 0; i < 4; i++) { g.save(); g.translate(s / 2, s / 2); g.rotate(i * Math.PI / 2); g.beginPath(); g.moveTo(s * 0.07, -s * 0.12); g.lineTo(s * 0.12, -s * 0.33); g.arc(0, 0, s * 0.35, -1.2, -0.35); g.closePath(); g.fill(); g.restore(); }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.1, 0, 7); g.fill();
    } else if (mode === 'swing') {
      rider(0.26, 0.06, 0.48);
      P.ellipse(s * 0.5, s * 0.66, s * 0.56, s * 0.2, 0, 0, 7); paint(P, shade(0.45, 0.88));
      g.fillStyle = rgba(INK, 0.7); for (const x of [0.2, 0.5, 0.8]) { g.beginPath(); g.arc(x * s, s * 0.68, s * 0.055, 0, 7); g.fill(); }
    } else if (mode === 'spider') {
      limbs([[[0.2, 0.5], [-0.02, 0.62], [0.02, 0.94]], [[0.36, 0.55], [0.3, 0.75], [0.34, 0.94]], [[0.64, 0.55], [0.7, 0.75], [0.66, 0.94]], [[0.8, 0.5], [1.02, 0.62], [0.98, 0.94]]]);
      P.roundRect(s * 0.14, s * 0.1, s * 0.72, s * 0.52, s * 0.2); paint(P, shade(0.1, 0.62)); eyes(0.42, 0.22);
    } else if (mode === 'robot') {
      limbs([[[0.32, 0.55], [0.2, 0.74], [0.3, 0.92], [0.42, 0.92]], [[0.68, 0.55], [0.6, 0.74], [0.7, 0.92], [0.84, 0.92]]]);
      P.roundRect(s * 0.14, s * 0.06, s * 0.74, s * 0.56, s * 0.12); paint(P, shade(0, 0.7)); eyes(0.42, 0.2);
    }
  }
  /* The floor and ceiling of a gamemode's space. `open` runs from 0 to 1 as they slide in. */
  room(floor, ceil, open) {
    const { ctx, w, h, s } = this, looks = this.groundLooks(), t = { edge: this.blend(looks, l => l.edge), ground: [0, 1].map(i => this.blend(looks, l => l.ground[i])) }, slab = (y, dir) => {
      const Y = this.sy(y), g = ctx.createLinearGradient(0, Y, 0, Y + dir * s * 3);
      g.addColorStop(0, t.ground[0]); g.addColorStop(1, t.ground[1]); ctx.fillStyle = g;
      ctx.fillRect(0, dir > 0 ? Y : 0, w, dir > 0 ? Math.max(0, h - Y) : Math.max(0, Y));
      ctx.fillStyle = t.edge; ctx.fillRect(0, dir > 0 ? Y : Y - Math.max(2, s * 0.06), w, Math.max(2, s * 0.06));
    };
    if (ceil < Infinity) slab(ceil + (1 - open) * 4, -1);
    if (floor > 0) slab(floor - (1 - open) * 4, 1);
  }
  /* size: 1, or less for a mini one; it stays in the middle of its square, with its bottom at y. */
  cube(x, y, angle, squash = 0, scale = 1, mode = 'cube', flip = false, size = 1) {
    const { ctx, s } = this; scale *= size;
    ctx.save(); ctx.translate(this.sx(x + 0.5), this.sy(y + size / 2)); ctx.scale(scale * (1 + squash), scale * (1 - squash)); ctx.rotate(angle * Math.PI / 180); if (flip) ctx.scale(1, -1);
    ctx.drawImage(this.heroSprite(mode, s), -s, -s, s * 2, s * 2); ctx.restore();
  }

  /* A spider's jump across: a flash of light where it went, copies of it on the way, and a splash at both
   * ends. b: { x, from, to: the heights of its middle, size, flip, t: seconds since } */
  blink(b) {
    const { ctx, s } = this, k = 1 - b.t / 0.42; if (k <= 0) return;
    const X = this.sx(b.x + 0.5), Y0 = this.sy(b.from), Y1 = this.sy(b.to), top = Math.min(Y0, Y1), tall = Math.abs(Y1 - Y0), w = s * b.size * (0.25 + 0.75 * k * k), col = MODES.spider.color, calm = calmMotion.matches;
    const f = ctx.createLinearGradient(X - w, 0, X + w, 0); f.addColorStop(0, rgba(col, 0)); f.addColorStop(0.3, rgba(col, 0.55 * k)); f.addColorStop(0.5, rgba('#ffffff', 0.95 * k)); f.addColorStop(0.7, rgba(col, 0.55 * k)); f.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = f; ctx.fillRect(X - w, top, w * 2, tall);
    if (calm) return;
    const n = Math.max(2, Math.min(7, Math.round(tall / s))), pic = this.heroSprite('spider', s);
    for (let i = 0; i < n; i++) {   // the copies near where it came from go first
      const a = clamp(k * 1.5 - (1 - i / n) * 0.7, 0, 1) * 0.6; if (!a) continue;
      ctx.save(); ctx.globalAlpha = a; ctx.translate(X, Y0 + (Y1 - Y0) * i / n); ctx.scale(b.size * 0.85, b.size * 1.25 * (b.flip ? -1 : 1)); ctx.drawImage(pic, -s, -s, s * 2, s * 2); ctx.restore();
    }
    ctx.lineJoin = 'round'; const beat = Math.floor(b.t * 30);
    for (const side of [-1, 1]) {   // crackling threads
      ctx.beginPath(); const m = Math.max(3, Math.round(tall / s * 2.5));
      for (let i = 0; i <= m; i++) { const j = Math.sin((i * 12.9 + beat * 7.3 + side * 3.1) * 43.7); ctx.lineTo(X + (side * 0.2 + j * 0.26) * s * b.size * Math.sin(i / m * Math.PI), Y0 + (Y1 - Y0) * i / m); }
      ctx.globalAlpha = k; ctx.strokeStyle = side > 0 ? '#ffffff' : '#e2c4ff'; ctx.lineWidth = s * 0.07 * k; ctx.stroke();
    }
    ctx.lineWidth = s * 0.14 * k; ctx.strokeStyle = '#ffffff';
    for (const [Y, d] of [[Y0, Math.sign(Y0 - Y1)], [Y1, Math.sign(Y1 - Y0)]]) { ctx.beginPath(); ctx.ellipse(X, Y + d * s * b.size / 2, s * (0.4 + 1.7 * (1 - k)), s * (0.08 + 0.3 * (1 - k)), 0, 0, 7); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }

  trail(points) {
    const { ctx, s } = this;
    ctx.lineCap = 'butt';
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (a.gap) continue;
      ctx.globalAlpha = b.life * 0.6; ctx.strokeStyle = b.color; ctx.lineWidth = s * 0.5 * b.life * (b.wide || 1);
      ctx.beginPath(); ctx.moveTo(this.sx(a.x), this.sy(a.y)); ctx.lineTo(this.sx(b.x), this.sy(b.y)); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  particles(list) {
    const { ctx, s } = this;
    for (const p of list) {
      const k = p.life / p.max;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      if (p.ring) { ctx.strokeStyle = p.color; ctx.lineWidth = s * 0.16 * k; ctx.beginPath(); ctx.arc(this.sx(p.x), this.sy(p.y), s * p.ring * (1 - k * k), 0, 7); ctx.stroke(); continue; }
      const d = p.size * s * (0.4 + 0.6 * k);
      ctx.fillStyle = p.color; ctx.save(); ctx.translate(this.sx(p.x), this.sy(p.y)); ctx.rotate(p.life * p.spin); ctx.fillRect(-d / 2, -d / 2, d, d); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  worldText(text, x, y, size) {
    const { ctx, s } = this;
    ctx.font = `800 ${Math.round(size * s)}px Unbounded, "Arial Black", sans-serif`; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.lineWidth = size * s * 0.22; ctx.strokeStyle = INK; ctx.strokeText(text, this.sx(x), this.sy(y)); ctx.fillStyle = '#fff'; ctx.fillText(text, this.sx(x), this.sy(y));
  }

  /* Small still pictures for buttons and cards. */
  icon(canvas, t, r = 0, props, k = '') {
    const d = this.dpr, px = canvas.clientWidth || 44, steep = t === 'steep' || t === 'steep-b', s = Math.round(px * d * (TYPES[t].kind === 'orb' ? 0.56 : steep ? 0.44 : 0.72)), pic = isTall(t) ? this.portalIcon(t, s) : k && canStyle(t) ? this.paintStyled(t, r, 255, s, THEMES.sunburst, k, 0) : this.paintSprite(t, r, 255, s, THEMES.sunburst);
    if (t === 'color' && props) { const g = pic.getContext('2d'); g.setTransform(1, 0, 0, 1, s / 2, s / 2); this.paintDrop(g, s, props.c); }
    canvas.width = canvas.height = Math.round(px * d);
    const { w, h } = footprint({ t, r });
    if (t === 'shade') { const g = canvas.getContext('2d'), n = s * 1.16; g.fillStyle = '#d9a9e0'; g.beginPath(); g.roundRect((canvas.width - n) / 2, (canvas.height - n) / 2, n, n, s * 0.14); g.fill(); }   // dark on dark otherwise
    canvas.getContext('2d').drawImage(pic, (canvas.width - pic.width - (w - 1) * s) / 2, (canvas.height - pic.height + (h - 1) * s) / 2);
  }
}

/* ---------- The pictures on level cards ----------
 * Each shows the level at the moment its maker chose (level.shot, see SHOT in engine.js), or else where most is
 * going on. They are drawn one at a time, a little after the card appears, and kept. */
const Thumbs = {
  R: null, kept: new Map(), known: new WeakMap(), queue: [], busy: false,

  /* key: what the picture is kept under. */
  card(canvas, level, key) {
    const d = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth || 320, h = canvas.clientHeight || 120, full = w + 'x' + h; canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
    const was = this.kept.get(key); if (was?.size === full) { canvas.getContext('2d').drawImage(was.pic, 0, 0); return; }
    canvas.style.background = (THEMES[level.theme] || THEMES.sunburst).sky[1];
    this.queue.push({ canvas, level, key, w, h, full }); if (!this.busy) { this.busy = true; setTimeout(() => this.next(), 30); }
  },
  next() {
    let q; do q = this.queue.shift(); while (q && !q.canvas.isConnected);
    if (!q) { this.busy = false; return; }
    try { this.paint(q.canvas, q.level, q.level.shot, q.w, q.h); } catch (e) { /* the card does without */ }
    const pic = newCanvas(q.canvas.width, q.canvas.height); pic.getContext('2d').drawImage(q.canvas, 0, 0);
    this.kept.delete(q.key); this.kept.set(q.key, { pic, size: q.full }); for (const k of this.kept.keys()) { if (this.kept.size <= 60) break; this.kept.delete(k); }
    setTimeout(() => this.next(), 8);
  },
  /* What does not change from one picture of a level to the next. */
  facts(level) {
    if (!this.known.has(level)) { let far = 0; for (const o of level.objects) if (o.t !== 'start') far = Math.max(far, o.x + footprint(o).w); this.known.set(level, { cols: Renderer.index(level.objects), colours: level.objects.filter(o => o.t === 'color').sort((a, b) => a.x - b.x || a.y - b.y), endX: Math.max(far + 9, 24) }); }
    return this.known.get(level);
  },
  paint(canvas, level, shot, w = canvas.clientWidth, h = canvas.clientHeight) {
    const R = this.R ||= new Renderer(newCanvas(8, 8)), { cols, colours, endX } = this.facts(level), cell = h / 9, left = Math.min(w * 0.36, cell * 7), s = shot || this.guess(level, w / cell, left / cell);
    R.fit(w, h); R.setTheme(level.theme, level.scene); R.bare = level.bare;
    const room = s.ceil < Infinity ? { floor: s.floor, ceil: s.ceil } : null, cam = Math.max(0, clamp(room ? (room.floor + room.ceil) / 2 - 2.7 : s.cam, s.y - 5.6, Math.max(0, s.y - 0.4)));
    R.look(s.x, cam, cell, left, h * 0.8); R.tint(colours, s.x);
    R.background(s.x / 10, 0, s.x); R.objects(cols, { time: s.x / 10, at: s.x }); R.ground(); if (room) R.room(room.floor, room.ceil, 1); R.gate(endX, 0, 0);
    if (shot) R.cube(s.x, s.y, s.angle, 0, 1, s.mode, s.grav < 0 && !['cube', 'ball', 'wave'].includes(s.mode), s.size);
    if (canvas.width !== R.w || canvas.height !== R.h) { canvas.width = R.w; canvas.height = R.h; } canvas.getContext('2d').drawImage(R.canvas, 0, 0);
  },
  /* The stretch with the most in it. across: how many squares fit, left: how many of them lie before x. */
  guess(level, across, left) {
    const list = level.objects.filter(o => !['trigger', 'marker', 'check'].includes(TYPES[o.t].kind)), xs = list.map(o => o.x).sort((a, b) => a - b); let from = 0, most = -1;
    for (let i = 0, j = 0; i < xs.length; i++) { while (xs[i] - xs[j] > across - 2) j++; if (i - j > most) { most = i - j; from = xs[j] - 1; } }
    const ys = list.filter(o => o.x >= from && o.x < from + across).map(o => o.y).sort((a, b) => a - b), y = Math.max(0, (ys[ys.length >> 1] || 0) - 3);
    return { x: Math.max(0, from) + left, y: y + 1, cam: y, floor: 0, ceil: Infinity };
  }
};
