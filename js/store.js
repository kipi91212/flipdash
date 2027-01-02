/* store.js: remembers your levels, progress and settings.
 *
 * Everything is kept in this browser (localStorage). When the game is opened as an
 * artifact on claude.ai while signed in, levels and progress are also saved to a private
 * area of your own, so a level built on a PC shows up on your phone. */
const Store = {
  levels: {},     // id -> { id, name, code, best, attempts, updated, deleted }
  progress: {},   // main or online level id -> { best, attempts, updated }
  tunes: {},      // songs made on this browser (tunes.js): id -> { id, name, code, updated, posted: the code as it was published }
  settings: { music: 70, effects: 80, swipe: 24, ceilingJump: 'down', nickname: '' },
  cloud: null,    // the private collection, once it is available
  place: 'here',  // 'here' = this browser only, 'account' = synced, 'error' = could not save
  onChange() {},

  load() {
    const read = (k, fallback) => { try { return Object.assign(fallback, JSON.parse(localStorage.getItem('flipdash.' + k)) || {}); } catch (e) { return fallback; } };
    read('levels', this.levels); read('progress', this.progress); read('tunes', this.tunes); read('settings', this.settings);
  },
  keep(k) { try { localStorage.setItem('flipdash.' + k, JSON.stringify(this[k])); return true; } catch (e) { return false; } },

  list() { return Object.values(this.levels).filter(l => !l.deleted).sort((a, b) => b.updated - a.updated); },
  saveLevel(l) {
    l.updated = Date.now(); this.levels[l.id] = l;
    const kept = this.keep('levels');
    if (!kept && !this.cloud) this.place = 'error';
    this.push(l.id, { kind: 'level', ...l });
    return kept || !!this.cloud;
  },
  removeLevel(id) {
    this.levels[id] = { id, deleted: true, updated: Date.now() }; this.keep('levels');
    this.push(id, { kind: 'level', ...this.levels[id] });
  },
  /* Add a run to the totals of a level: 'main', 'online' or one of yours ('mine'). */
  record(where, id, percent, attempts, coins = 0) {   // coins: which ones it finished with (see Run.purse in engine.js)
    const l = where !== 'mine' ? (this.progress[id] ||= { best: 0, attempts: 0 }) : this.levels[id];
    if (!l) return false;
    const better = percent > (l.best || 0);
    l.best = Math.max(l.best || 0, percent); l.attempts = (l.attempts || 0) + attempts; if (coins) l.coins = (l.coins || 0) | coins;
    if (where !== 'mine') { l.updated = Date.now(); this.keep('progress'); this.push('main-' + id, { kind: 'progress', ...l }); }
    else this.saveLevel(l);
    return better;
  },

  /* One write at a time for each document; only the latest version waits its turn. */
  queue: {},
  push(id, body) {
    if (!this.cloud) return;
    const q = this.queue[id] ||= { busy: false, next: null };
    q.next = JSON.parse(JSON.stringify(body));
    if (!q.busy) this.drain(id, q);
  },
  async drain(id, q) {
    q.busy = true;
    while (q.next) {
      const body = q.next; q.next = null;
      try { await this.cloud.doc(id).set(body); this.setPlace('account'); }
      catch (e) {
        if (e && e.code === 'unavailable' && !q.retried) { q.retried = true; q.next ||= body; await new Promise(r => setTimeout(r, 900 + Math.random() * 900)); continue; }
        this.setPlace('error');
      }
      q.retried = false;
    }
    q.busy = false;
  },
  setPlace(p) { if (this.place !== p) { this.place = p; this.onChange(); } },

  /* Join the browser's copy and the account's copy: for each item the newer one wins. */
  async connect(isOpen) {
    try {
      const [db, user] = await Promise.all([window.claude?.use?.('db'), window.claude?.use?.('user')]);
      const me = db && user && await user.id();
      if (!me) return;
      const col = db.collection('data/users/' + me), snap = await col.get();
      if (snap.metadata.fromCache) return;
      this.cloud = col;
      const theirs = new Map(snap.docs.map(d => [d.id, d.data()]));
      for (const [id, d] of theirs) {
        const { kind, ...body } = d;
        if (kind === 'level' && !isOpen(id) && !(this.levels[id]?.updated >= d.updated)) this.levels[id] = body;
        if (kind === 'progress') {
          const k = id.slice(5), mine = this.progress[k];
          this.progress[k] = { best: Math.max(mine?.best || 0, d.best || 0), attempts: Math.max(mine?.attempts || 0, d.attempts || 0), coins: (mine?.coins || 0) | (d.coins || 0), updated: Math.max(mine?.updated || 0, d.updated || 0) };
        }
      }
      this.keep('levels'); this.keep('progress');
      for (const l of Object.values(this.levels)) if (!(theirs.get(l.id)?.updated >= l.updated)) this.push(l.id, { kind: 'level', ...l });
      for (const [k, p] of Object.entries(this.progress)) { const t = theirs.get('main-' + k); if (!t || t.best < p.best || t.attempts < p.attempts || (t.coins || 0) !== (p.coins || 0)) this.push('main-' + k, { kind: 'progress', ...p }); }
      this.place = 'account'; this.onChange();
    } catch (e) { /* stay with this browser's copy */ }
  }
};
