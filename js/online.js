/* online.js: levels posted for everyone, kept in a Firebase project (see js/config.js).
 *
 * Reading needs no sign-in. The first time someone posts, this browser quietly gets an
 * anonymous account, so that only the person who posted a level can change or remove it. */
const Online = {
  PAGE: 12, MAX_CODE: 200000,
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
  async ask(url, body, token) {
    const form = body instanceof URLSearchParams, headers = form ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    let r, data;
    try { r = await fetch(url, { method: 'POST', headers, body: form ? body : JSON.stringify(body), signal: AbortSignal.timeout(20000) }); data = await r.json(); }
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
  async commit(write) { const token = await this.token(); return this.ask(`https://firestore.googleapis.com/v1/${this.root}:commit`, { writes: [write] }, token); },

  /* ---------- Levels ---------- */
  /* Newest first. `after`: the last level already shown. `more`: whether another page may follow. */
  async list(after) {
    const query = { from: [{ collectionId: 'levels' }], orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }, { field: { fieldPath: '__name__' }, direction: 'DESCENDING' }], limit: this.PAGE };
    if (after) query.startAt = { before: false, values: [{ timestampValue: after.at }, { referenceValue: `${this.root}/levels/${after.id}` }] };
    const docs = (await this.ask(`https://firestore.googleapis.com/v1/${this.root}:runQuery`, { structuredQuery: query })).filter(r => r.document).map(r => r.document);
    const all = docs.map(d => this.read(d));
    return { levels: all.filter(l => l.level), last: all.at(-1) || after, more: docs.length === this.PAGE };
  },
  /* What strangers post is not trusted: anything that is not a proper level is left out. */
  read(d) {
    const f = d.fields || {}, text = k => String(f[k]?.stringValue ?? ''), l = { id: d.name.split('/').pop(), at: f.createdAt?.timestampValue, uid: text('uid'), name: text('name').slice(0, 40) || 'Untitled', author: text('author').slice(0, 20) || 'Someone' };
    try { l.level = decodeLevel(text('code')); } catch (e) { /* not a level */ }
    return l;
  },
  fields(name, author, code) { return { name: { stringValue: name }, author: { stringValue: author }, code: { stringValue: code }, uid: { stringValue: this.uid } }; },
  async post(name, author, code) {
    await this.token();
    const id = [...crypto.getRandomValues(new Uint8Array(20))].map(n => 'abcdefghijklmnopqrstuvwxyz234567'[n & 31]).join('');
    await this.commit({ update: { name: `${this.root}/levels/${id}`, fields: this.fields(name, author, code) }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } });
    return { id, uid: this.uid };
  },
  async update(id, name, author, code) {
    await this.token();
    await this.change(id, { update: { name: `${this.root}/levels/${id}`, fields: this.fields(name, author, code) }, updateMask: { fieldPaths: ['name', 'author', 'code', 'uid'] }, currentDocument: { exists: true } });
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
  }
};
