/* songs.js: songs that players upload. Finding one, keeping a copy, and getting it ready to play.
 *
 * A song is downloaded once and then kept in this browser (IndexedDB), because downloads are what
 * the free server runs out of first. */
const Songs = {
  MAX_BYTES: 4000000, MAX_SECONDS: 600, KEEP: 20,
  buffers: new Map(),   // id -> decoded sound; only the last few, since they are large
  known: new Map(),     // id -> what the server says about it: name, author, beats and so on
  loading: new Map(),   // id -> the load under way
  checked: new Set(),   // ids found to be still online since the page opened

  ready(song) { return !song?.id || this.buffers.has(song.id); },
  name(song) { return song?.id ? this.known.get(song.id)?.name || 'Uploaded song' : (SONGS[song] || SONGS[0]).name; },
  put(id, buffer) { this.buffers.delete(id); this.buffers.set(id, buffer); for (const k of this.buffers.keys()) { if (this.buffers.size <= 3) break; this.buffers.delete(k); } },

  /* Get a song ready to play. step(0 to 1) hears how the download goes. */
  load(id, step) {
    if (this.buffers.has(id)) return Promise.resolve();
    if (!this.loading.has(id)) this.loading.set(id, this.fetch(id, step).finally(() => this.loading.delete(id)));
    return this.loading.get(id);
  },
  async fetch(id, step) {
    if (!Online.ready) throw new Error('Uploaded songs cannot be reached from here.');
    let kept = await this.cache('get', id).catch(() => null), info = null;
    if (kept && !this.checked.has(id)) {   // a song that was taken down must stop playing here too
      try { info = await Online.song(id, 6000); } catch (e) { if (e.code === 'SONG_GONE') { this.cache('delete', id).catch(() => {}); throw e; } }
    }
    if (!kept) {
      info = await Online.song(id);
      kept = { ...info, bytes: await Online.songData(info, step), used: 0 };
      this.keep(kept);
    } else if (Date.now() - kept.used > 3600000) this.keep(kept);
    if (info) this.checked.add(id);
    this.known.set(id, kept);
    this.put(id, await this.decode(kept.bytes));
  },
  /* What Sound can play: a recording, or { tune } for a song made here (see tunes.js). */
  async decode(bytes) {
    if (bytes.byteLength < 200000 && new TextDecoder().decode(bytes.slice(0, 4)) === 'FT1|') return { tune: readTune(new TextDecoder().decode(bytes)) };
    const length = await this.measure(bytes);
    if (length > this.MAX_SECONDS + 5) throw new Error('That song is too long.');
    try { return await new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, 44100).decodeAudioData(bytes.slice(0)); }
    catch (e) { throw new Error('This browser cannot play that file.'); }
  },
  /* How long it is, found without unpacking it: a small file can hold hours of silence. */
  measure(bytes) {
    return new Promise((yes, no) => {
      const url = URL.createObjectURL(new Blob([bytes])), a = new Audio(), end = f => { clearTimeout(late); URL.revokeObjectURL(url); a.onloadedmetadata = a.onerror = null; f(); };
      const late = setTimeout(() => end(() => no(new Error('This browser cannot play that file.'))), 15000);
      a.onloadedmetadata = () => { const d = a.duration; end(() => Number.isFinite(d) && d > 0 ? yes(d) : no(new Error('That file does not say how long it is. Save it as an MP3 and try again.'))); };
      a.onerror = () => end(() => no(new Error('This browser cannot play that file.')));
      a.preload = 'metadata'; a.src = url;
    });
  },

  /* ---------- This browser's copies ---------- */
  cache(action, value) {
    return new Promise((yes, no) => {
      const open = indexedDB.open('flipdash', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('songs', { keyPath: 'id' });
      open.onerror = () => no(open.error);
      open.onsuccess = () => {
        const db = open.result, t = db.transaction('songs', action.startsWith('get') ? 'readonly' : 'readwrite'), q = value === undefined ? t.objectStore('songs')[action]() : t.objectStore('songs')[action](value);
        t.oncomplete = () => { db.close(); yes(q.result); }; t.onerror = t.onabort = () => { db.close(); no(t.error); };
      };
    });
  },
  /* Keep a copy, and let go of the ones not played for longest. */
  async keep(song) {
    try {
      song.used = Date.now(); await this.cache('put', song);
      const ids = await this.cache('getAllKeys'); if (ids.length <= this.KEEP) return;
      const all = []; for (const id of ids) { const s = await this.cache('get', id); all.push([s.used, id]); }
      for (const [, id] of all.sort((a, b) => a[0] - b[0]).slice(0, ids.length - this.KEEP)) await this.cache('delete', id);
    } catch (e) { /* it is downloaded again next time */ }
  },
  forget(id) { this.buffers.delete(id); this.known.delete(id); this.checked.delete(id); this.cache('delete', id).catch(() => {}); }
};
