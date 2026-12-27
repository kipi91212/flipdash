/* online.js: levels and songs posted for everyone, kept in a Firebase project (see js/config.js).
 *
 * Reading needs no sign-in. The first time someone posts, this browser quietly gets an
 * anonymous account, so that only the person who posted a level can change or remove it. */
const Online = {
  PAGE: 12, MAX_CODE: 200000,
  PART: 900000,    // bytes of a song kept in one document: the server allows at most 1 MiB
  me: null,        // { uid, refresh, token, until }
  signing: null,   // the sign-in under way, so that two requests share it

  /* claude.ai does not let a page reach other servers, so the copy there goes without. */
  get possible() { return !window.claude?.use; },
  get ready() { return !!(this.possible && ONLINE_CONFIG.projectId && ONLINE_CONFIG.apiKey); },
  get uid() { return this.me?.uid || null; },
  get root() { return `projects/${ONLINE_CONFIG.projectId}/databases/(default)/documents`; },

  load() { try { const m = JSON.parse(localStorage.getItem('flipdash.online')); if (m?.uid && m.refresh) this.me = { uid: m.uid, refresh: m.refresh, token: null, until: 0 }; } catch (e) { /* start without an account */ } },
  remember(uid, refresh, token, seconds) {
    this.me = { uid, refresh, token, until: Date.now() + (Number(seconds) - 120) * 1000 };
    try { localStorage.setItem('flipdash.online', JSON.stringify({ uid, refresh })); } catch (e) { /* it lasts until the page closes */ }
  },

  /* ---------- Talking to the server ---------- */
  async ask(url, body, token, wait = 20000) {
    const form = body instanceof URLSearchParams, headers = form ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    let r, data;
    try { r = await fetch(url, { method: 'POST', headers, body: form ? body : JSON.stringify(body), signal: AbortSignal.timeout(wait) }); data = await r.json(); }
    catch (e) { throw this.problem('OFFLINE'); }
    const error = (Array.isArray(data) ? data[0] : data)?.error;
    if (!r.ok || error) throw this.problem(error?.status, String(error?.message || ''), r.status);
    return data;
  },
  problem(status, detail = '', http = 0) {
    const code = /ADMIN_ONLY_OPERATION|OPERATION_NOT_ALLOWED|CONFIGURATION_NOT_FOUND/.test(detail) ? 'SIGN_IN_OFF' : http === 429 ? 'RESOURCE_EXHAUSTED' : status || 'UNKNOWN';
    const e = new Error({
      OFFLINE: 'Could not reach the server. Check your internet connection and try again.',
      RESOURCE_EXHAUSTED: 'The server is over its limit for now. Try again later.',
      PERMISSION_DENIED: 'The server did not allow that.',
      NOT_FOUND: 'That level is not online any more.',
      SONG_GONE: 'That song is not online any more.',
      SONGS_OFF: 'Songs are not switched on for this server yet.',
      SIGN_IN_OFF: 'Posting is not switched on for this server yet.'
    }[code] || 'The server had a problem. Try again in a moment.');
    e.code = code; e.detail = detail; return e;
  },
  token() {
    if (this.me?.token && Date.now() < this.me.until) return Promise.resolve(this.me.token);
    return this.signing ||= this.signIn().finally(() => { this.signing = null; });
  },
  async signIn() {
    const key = '?key=' + encodeURIComponent(ONLINE_CONFIG.apiKey);
    if (this.me) {
      try {
        const d = await this.ask('https://securetoken.googleapis.com/v1/token' + key, new URLSearchParams({ grant_type: 'refresh_token', refresh_token: this.me.refresh }));
        this.remember(d.user_id, d.refresh_token, d.id_token, d.expires_in); return this.me.token;
      } catch (e) { if (!/TOKEN_EXPIRED|USER_NOT_FOUND|USER_DISABLED|INVALID_REFRESH_TOKEN/.test(e.detail)) throw e; }   // that account is gone: get a new one
    }
    const d = await this.ask('https://identitytoolkit.googleapis.com/v1/accounts:signUp' + key, { returnSecureToken: true });
    this.remember(d.localId, d.refreshToken, d.idToken, d.expiresIn); return this.me.token;
  },
  async commit(write, wait) { const token = await this.token(); return this.ask(`https://firestore.googleapis.com/v1/${this.root}:commit`, { writes: [write] }, token, wait); },
  newId: () => [...crypto.getRandomValues(new Uint8Array(20))].map(n => 'abcdefghijklmnopqrstuvwxyz234567'[n & 31]).join(''),

  /* ---------- Levels ---------- */
  /* Newest first. `after`: the last level already shown. `more`: whether another page may follow. */
  async list(after) {
    const page = await this.page('levels', after), all = page.docs.map(d => this.read(d));
    return { levels: all.filter(l => l.level), last: all.at(-1) || after, more: page.more };
  },
  async page(collection, after) {
    const query = { from: [{ collectionId: collection }], orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }, { field: { fieldPath: '__name__' }, direction: 'DESCENDING' }], limit: this.PAGE };
    if (after) query.startAt = { before: false, values: [{ timestampValue: after.at }, { referenceValue: `${this.root}/${collection}/${after.id}` }] };
    const docs = (await this.ask(`https://firestore.googleapis.com/v1/${this.root}:runQuery`, { structuredQuery: query })).filter(r => r.document).map(r => r.document);
    return { docs, more: docs.length === this.PAGE };
  },
  /* What strangers post is not trusted: anything that is not a proper level is left out. */
  read(d) {
    const f = d.fields || {}, text = k => String(f[k]?.stringValue ?? ''), l = { id: d.name.split('/').pop(), at: f.createdAt?.timestampValue, uid: text('uid'), name: text('name').slice(0, 40) || 'Untitled', author: text('author').slice(0, 20) || 'Someone' };
    const tier = k => { const n = Number(f[k]?.integerValue); return Number.isInteger(n) && n >= 1 && n <= TIERS.length ? n : 0; };
    l.suggested = tier('suggested'); l.rated = tier('difficulty');   // what the poster chose, and what the owner of the game decided
    try { l.level = decodeLevel(text('code')); } catch (e) { /* not a level */ }
    return l;
  },
  fields(name, author, code, tier) { return { ...(tier && { suggested: { integerValue: String(tier) } }), name: { stringValue: name }, author: { stringValue: author }, code: { stringValue: code }, uid: { stringValue: this.uid } }; },
  async post(name, author, code, tier) {
    await this.token();
    const id = this.newId();
    await this.withTier(tier, t => this.commit({ update: { name: `${this.root}/levels/${id}`, fields: this.fields(name, author, code, t) }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }));
    return { id, uid: this.uid };
  },
  async update(id, name, author, code, tier) {
    await this.token();
    await this.withTier(tier, t => this.change(id, { update: { name: `${this.root}/levels/${id}`, fields: this.fields(name, author, code, t) }, updateMask: { fieldPaths: ['name', 'author', 'code', 'uid', ...(t ? ['suggested'] : [])] }, currentDocument: { exists: true } }));
  },
  /* A server whose rules are from before difficulties turns them down: then the level goes without. */
  async withTier(tier, send) { try { return await send(tier); } catch (e) { if (!tier || e.code !== 'PERMISSION_DENIED') throw e; return send(0); } },
  /* Is this browser's account the owner of the game's? It is if the server has a document admins/{uid}. */
  owner: false,
  async checkOwner() {
    if (!this.ready || !this.uid || this.owner) return this.owner;
    try { this.owner = !!await this.get('admins/' + this.uid, 20000, await this.token()); } catch (e) { /* the rules do not know about owners yet, or there is no connection */ }
    return this.owner;
  },
  /* Only the owner may: decide a level's difficulty, or 0 to leave it open again. */
  async rate(id, tier) {
    await this.token();
    await this.change(id, { update: { name: `${this.root}/levels/${id}`, fields: tier ? { difficulty: { integerValue: String(tier) } } : {} }, updateMask: { fieldPaths: ['difficulty'] }, currentDocument: { exists: true } });
  },
  async remove(id) { try { await this.change(id, { delete: `${this.root}/levels/${id}` }); } catch (e) { if (e.code !== 'NOT_FOUND') throw e; } },
  /* The rules answer "not allowed" for a level that no longer exists, so look before passing that on. */
  async change(id, write) {
    try { await this.commit(write); }
    catch (e) {
      if (e.code !== 'PERMISSION_DENIED') throw e;
      const found = await this.ask(`https://firestore.googleapis.com/v1/${this.root}:batchGet`, { documents: [`${this.root}/levels/${id}`] });
      throw found.some(r => r.found) ? e : this.problem('NOT_FOUND');
    }
  },

  /* ---------- Songs ----------
   * songs/{id} says what the song is; its sound is cut into songs/{id}/parts/0, 1, 2 and so on. */
  async listSongs(after) {
    try { const page = await this.page('songs', after), all = page.docs.map(d => this.readSong(d)); return { songs: all.filter(s => s.good), last: all.at(-1) || after, more: page.more }; }
    catch (e) { throw e.code === 'PERMISSION_DENIED' ? this.problem('SONGS_OFF') : e; }
  },
  readSong(d) {
    const f = d.fields || {}, text = k => String(f[k]?.stringValue ?? ''), num = k => Number(f[k]?.integerValue ?? f[k]?.doubleValue ?? 0);
    const s = { id: d.name.split('/').pop(), at: f.createdAt?.timestampValue, uid: text('uid'), name: text('name').slice(0, 60) || 'Untitled', author: text('author').slice(0, 20) || 'Someone', beats: text('beats'), seconds: num('seconds'), size: num('size'), parts: num('parts') };
    s.good = !!decodeSong('u' + s.id + '~' + s.beats).id && s.seconds > 0 && s.parts >= 1 && s.parts <= 5;
    return s;
  },
  async get(path, wait, token = null) {
    const [r] = await this.ask(`https://firestore.googleapis.com/v1/${this.root}:batchGet`, { documents: [`${this.root}/${path}`] }, token, wait);
    return r?.found || null;
  },
  async song(id, wait) {
    let d; try { d = await this.get('songs/' + id, wait); } catch (e) { throw e.code === 'PERMISSION_DENIED' ? this.problem('SONGS_OFF') : e; }
    const s = d && this.readSong(d); if (!s?.good) throw this.problem('SONG_GONE');
    return s;
  },
  /* The sound itself, as bytes. step(0 to 1) hears how far it is. */
  async songData(s, step) {
    const chunks = [];
    for (let i = 0; i < s.parts; i++) {
      step?.(i / s.parts);
      const d = await this.get(`songs/${s.id}/parts/${i}`, 90000), b = d?.fields?.data?.bytesValue; if (!b) throw this.problem('SONG_GONE');
      chunks.push(Uint8Array.from(atob(b), c => c.charCodeAt(0)));
    }
    step?.(1); return new Blob(chunks).arrayBuffer();
  },
  /* The parts go first, so that a song is listed only once it is complete. */
  async postSong({ name, author, beats, seconds }, bytes, step) {
    await this.token();
    const id = this.newId(), parts = Math.ceil(bytes.byteLength / this.PART), path = `${this.root}/songs/${id}`;
    const text = blob => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
    let sent = 0;
    try {
      for (; sent < parts; sent++) {
        step?.(sent / parts);
        const data = await text(new Blob([bytes.slice(sent * this.PART, (sent + 1) * this.PART)]));
        await this.commit({ update: { name: `${path}/parts/${sent}`, fields: { data: { bytesValue: data }, uid: { stringValue: this.uid } } }, currentDocument: { exists: false } }, 90000);
      }
      const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
      await this.commit({ update: { name: path, fields: { name: s(name), author: s(author), beats: s(beats), uid: s(this.uid), seconds: n(Math.max(1, Math.round(seconds))), size: n(bytes.byteLength), parts: n(parts) } }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } });
    } catch (e) {   // leave nothing half finished behind
      for (let i = 0; i < sent; i++) this.commit({ delete: `${path}/parts/${i}` }).catch(() => {});
      throw e.code === 'PERMISSION_DENIED' ? this.problem('SONGS_OFF') : e;
    }
    step?.(1); return { id, uid: this.uid, name, author, beats, seconds, size: bytes.byteLength, parts };
  },
  async removeSong(s) {
    try { await this.commit({ delete: `${this.root}/songs/${s.id}` }); } catch (e) { if (e.code !== 'PERMISSION_DENIED' || await this.get('songs/' + s.id)) throw e; }
    for (let i = 0; i < s.parts; i++) await this.commit({ delete: `${this.root}/songs/${s.id}/parts/${i}` }).catch(() => {});
  }
};
