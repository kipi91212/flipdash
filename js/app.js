/* app.js: screens, controls, the running game and the main loop. */

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const icon = name => { const t = document.createElement('template'); t.innerHTML = `<svg><use href="#i-${name}"/></svg>`; return t.content.firstChild; };
const button = (cls, iconName, text, go) => { const b = el('button', cls); if (iconName) b.append(icon(iconName)); if (text) b.append(text); b.onclick = go; return b; };

/* The run shown behind the title: a small level and when to press (simulation step, direction). */
const DEMO = {
  code: 'FD1|Demo|sunburst|0|b 50,0 51,0 52,0 53,0 56,0 56,1 57,0 57,1 58,0 58,1 59,0 59,1 62,0 62,1 62,2 63,0 63,1 63,2 64,0 64,1 64,2 65,0 65,1 65,2 66,0 66,1 66,2 67,0 67,1 67,2 79,0 80,0 92,0 93,0 94,0 95,0 96,0 97,0 98,0 99,0 100,0 101,0 102,0 103,0 104,0|s 16,0 28,0 39,0 40,0 78,0 98,1|m 27,0 54,0 55,0 60,0 61,0 81,0',
  presses: [[342, 'up'], [606, 'up'], [876, 'up'], [1128, 'up'], [1242, 'up'], [1386, 'up'], [1776, 'up'], [2100, 'up'], [2238, 'up']]
};

/* A level's difficulty as a small badge. `what`: said before it. */
const tierBadge = (n, what) => { const b = el('span', 'tier ' + TIERS[n - 1].name.split(' ')[0].toLowerCase()); b.append(icon(TIERS[n - 1].gem ? 'gem' : 'ingot'), el('span', '', (what ? what + ' ' : '') + TIERS[n - 1].name)); return b; };

/* The coins of a level, filled in for those that were brought to the end. mask: see Run.purse. */
const coinCount = level => level.objects.reduce((n, o) => n + (o.t === 'coin'), 0);
const coinRow = (n, mask = 0) => { const b = el('span', 'coins'), got = Array.from({ length: n }, (_, i) => mask >> i & 1); for (const on of got) { const c = icon('coin'); if (on) c.classList.add('on'); b.append(c); } b.setAttribute('role', 'img'); b.setAttribute('aria-label', `${got.filter(Boolean).length} of ${n} ${n === 1 ? 'coin' : 'coins'}`); return b; };

const App = {
  screen: 'menu', R: null, card: 0,
  controls: new Controls(),
  held: { up: false, down: false, right: false },   // arrow keys physically down

  /* ---------- Screens ---------- */
  show(name) {
    if (this.screen === 'online') this.onlineScroll = $('o-list').scrollTop;
    for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== name;
    this.screen = name; this.R.tint();
    if (this.MENUS.includes(name)) { if (Play.run) Play.stop(); Demo.start(name === 'menu'); this.hum(); }
    if (name === 'menu') this.R.setTheme('sunburst');
    if (name === 'select') this.drawCards();
    if (name === 'mine') this.drawList();
    if (name === 'online') this.openOnline();
    if (name === 'tune') Sound.stop();
    if (name === 'edit') { Sound.stop(); Editor.dirty = true; Editor.paletteUi(); }
  },
  MENUS: ['menu', 'select', 'mine', 'online'],
  /* The menus share one tune, which goes on while you move between them. */
  hum() { if (this.MENUS.includes(this.screen) && !document.hidden && Sound.run?.which !== 'menu') Sound.start('menu'); },
  toast(text) { const t = $('toast'); t.textContent = text; t.classList.toggle('high', this.screen === 'play'); t.classList.add('on'); clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => t.classList.remove('on'), 2600); },
  /* Open a dialog; `actions` maps a button's value to what it does. A missing or falsy result closes it. */
  dialog(id, actions = {}, onClose) {
    const d = $(id);
    d.onclick = e => { const b = e.target.closest('button[value]'); if (!b || !d.contains(b)) return; const keep = actions[b.value]?.(); if (!keep) d.close(b.value); };
    d.onclose = () => { d.onclose = null; onClose?.(d.returnValue); };
    d.returnValue = ''; if (!d.open) d.showModal();
    return d;
  },
  dialogOpen: () => !!document.querySelector('dialog[open]'),

  /* ---------- Main levels ---------- */
  drawCards() {
    const box = $('cards'); box.textContent = '';
    MAIN_LEVELS.forEach((m, i) => {
      const level = decodeLevel(m.code), p = Store.progress[m.id] || { best: 0, attempts: 0 }, c = el('article', 'card'), pic = el('div', 'pic'), cv = el('canvas'), info = el('div', 'info');
      const h = el('h3', '', m.name); if (m.placeholder) h.append(el('span', 'tag', 'Placeholder'));
      const line = el('div', 'level');
      line.append(tierBadge(clamp(Math.round(m.difficulty) || 1, 1, TIERS.length)), m.blurb, el('span', '', p.attempts + (p.attempts === 1 ? ' attempt' : ' attempts')));
      const coins = coinCount(level); if (coins) line.append(coinRow(coins, p.coins));
      const best = el('div', 'best'), fill = el('i'); fill.style.width = p.best + '%'; best.append(fill, el('span', '', p.best >= 100 ? 'Complete' : 'Best ' + p.best + '%'));
      const acts = el('div', 'acts');
      acts.append(button('btn main', 'play', 'Play', () => this.playMain(i)), button('btn', 'build', 'Copy to editor', () => this.newLevel({ name: m.name + ' copy', code: m.code })));
      info.append(h, line, best, acts); pic.append(cv); c.append(pic, info); box.append(c);
      Thumbs.card(cv, level, m.code);
    });
    this.goCard(this.card, 'instant');
  },
  goCard(i, behavior = 'smooth') {
    this.card = clamp(i, 0, MAIN_LEVELS.length - 1);
    const box = $('cards'), c = box.children[this.card];
    if (c) box.scrollTo({ left: c.offsetLeft - box.children[0].offsetLeft, behavior: calmMotion.matches ? 'instant' : behavior });
    this.cardUi();
  },
  cardUi() { $('prev').disabled = this.card === 0; $('next').disabled = this.card === MAIN_LEVELS.length - 1; this.R.setTheme(decodeLevel(MAIN_LEVELS[this.card].code).theme); },
  playMain(i) { const m = MAIN_LEVELS[i]; this.card = i; Play.begin({ level: decodeLevel(m.code), name: m.name, where: 'main', id: m.id }); },

  /* ---------- My levels ---------- */
  drawList() {
    const box = $('list'), list = Store.list(); box.textContent = '';
    $('saved').textContent = { account: 'Saved to your account, so they are on your other devices too.', error: 'The last change could not be saved. Download the level to be safe.', here: 'Saved in this browser only.' }[Store.place];
    if (!list.length) { const e = el('div', 'card empty'); e.append(el('h3', '', 'No levels yet'), el('p', '', 'Start with an empty level, or open a main level with “Copy to editor”.'), button('btn main', 'plus', 'New level', () => this.newLevel())); box.append(e); }
    for (const l of list) {
      let level; try { level = decodeLevel(l.code); } catch (e) { continue; }
      const c = el('article', 'card'), pic = el('div', 'pic'), cv = el('canvas'), info = el('div', 'info'), acts = el('div', 'acts');
      const bin = button('round', 'trash', '', () => this.askDelete(l)); bin.setAttribute('aria-label', 'Delete ' + l.name);
      const save = button('btn save', 'down', 'Download', () => this.shareLevel(level));
      acts.append(button('btn main', 'build', 'Edit', () => this.edit(l.id)), button('btn', 'play', 'Play', () => Play.begin({ level, name: l.name, where: 'mine', id: l.id })), save, bin);
      if (Online.possible) acts.append(button('btn post', 'globe', l.online ? 'Online: update or remove' : 'Post online', () => this.postLevel(l)));
      const meta = el('div', 'meta', `${level.objects.length} objects, best ${l.best || 0}%`), coins = coinCount(level); if (coins) meta.append(coinRow(coins, l.coins));
      info.append(el('h3', '', l.name), meta, acts); pic.append(cv); c.append(pic, info); box.append(c);
      Thumbs.card(cv, level, l.code);
    }
  },
  newLevel(from) {
    const names = new Set(Store.list().map(l => l.name)); let n = 1; while (names.has('My level ' + n)) n++;
    const l = { id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: 'My level ' + n, best: 0, attempts: 0, ...from };
    l.code ||= encodeLevel({ name: l.name, theme: Object.keys(THEMES)[(n - 1) % 5], song: (n - 1) % SONGS.length, objects: [] });
    Store.saveLevel(l); this.edit(l.id);
  },
  edit(id) { const l = Store.levels[id]; if (!l || l.deleted) return this.show('mine'); Editor.open(l); this.show('edit'); },
  askDelete(l) { $('d-delete').querySelector('p').textContent = `“${l.name}” will be gone for good.` + (l.online ? ' The copy you posted stays in Online levels.' : ''); this.dialog('d-delete', { delete: () => { Store.removeLevel(l.id); this.drawList(); } }); },
  importLevel() {
    const input = $('c-in'), file = $('c-file'), err = $('d-import').querySelector('.error'); input.value = file.value = ''; err.textContent = '';
    const add = text => { const d = decodeLevel(text); this.newLevel({ name: d.name, code: encodeLevel(d) }); };
    file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      err.textContent = '';
      try { if (f.size > 4e6) throw new Error('That is not a Flipdash level.'); const text = await f.text(); if (!$('d-import').open) return; add(text); $('d-import').close(); }
      catch (e) { err.textContent = e.message; }
      file.value = '';   // so that the same file can be chosen again
    };
    this.dialog('d-import', { file: () => { file.click(); return true; }, add: () => { try { add(input.value); } catch (e) { err.textContent = e.message; return true; } } });
  },

  /* ---------- Online levels ---------- */
  online: { levels: [], last: null, more: false, busy: false, error: '', at: 0 },
  openOnline() {
    this.R.setTheme('lagoon');
    Online.checkOwner().then(yes => { if (yes && this.screen === 'online') this.drawOnline(); });
    if (Online.ready && Date.now() - this.online.at > 120000 && !this.online.busy) this.fetchOnline(true);
    else { this.drawOnline(); $('o-list').scrollTop = this.onlineScroll || 0; }
  },
  async fetchOnline(fresh) {
    const o = this.online; if (o.busy || !Online.ready) return;
    if (fresh) { o.levels = []; o.last = null; this.onlineScroll = 0; }
    o.busy = true; o.error = ''; this.drawOnline();
    try {
      const page = await Online.list(o.last), have = new Set(o.levels.map(l => l.id));
      o.levels.push(...page.levels.filter(l => !have.has(l.id))); o.last = page.last; o.more = page.more; if (fresh) o.at = Date.now();
    } catch (e) { o.error = e.message; o.at = 0; }
    o.busy = false; if (this.screen === 'online') this.drawOnline();
  },
  drawOnline() {
    const box = $('o-list'), o = this.online, top = box.scrollTop; box.textContent = ''; $('o-refresh').disabled = o.busy || !Online.ready;
    const note = (title, text, ...more) => { const e = el('div', 'card empty'); e.append(el('h3', '', title)); if (text) e.append(el('p', '', text)); e.append(...more); box.append(e); };
    if (!Online.ready) return note('Not set up yet', 'Online levels need a server first. The steps are in server/SETUP.md.');
    for (const l of o.levels) {
      const c = el('article', 'card'), pic = el('div', 'pic'), cv = el('canvas'), info = el('div', 'info'), acts = el('div', 'acts');
      acts.append(button('btn main', 'play', 'Play', () => Play.begin({ level: l.level, name: l.name, where: 'online', id: l.id })), button('btn save', 'down', 'Download', () => this.shareLevel({ ...l.level, name: l.name })));
      if (l.uid === Online.uid) { const bin = button('round', 'trash', '', () => this.askTakeDown(l)); bin.setAttribute('aria-label', 'Take ' + l.name + ' offline'); acts.append(bin); }
      const tiers = el('div', 'tiers');
      if (l.rated) tiers.append(tierBadge(l.rated)); else if (l.suggested) tiers.append(tierBadge(l.suggested, 'Suggested:')); else tiers.append(el('span', 'meta', 'No difficulty yet'));
      if (Online.owner) tiers.append(this.rater(l));
      const meta = el('div', 'meta', `by ${l.author}. ${l.level.objects.length} objects, best ${Store.progress[l.id]?.best || 0}%`), coins = coinCount(l.level); if (coins) meta.append(coinRow(coins, Store.progress[l.id]?.coins));
      info.append(el('h3', '', l.name), tiers, meta, acts); pic.append(cv); c.append(pic, info); box.append(c);
      Thumbs.card(cv, l.level, l.level);
    }
    if (o.error) note('Something went wrong', o.error, button('btn main', 'turn', 'Try again', () => this.fetchOnline(!o.levels.length)));
    else if (o.busy) { if (!o.levels.length) note('Loading levels'); else box.append(el('div', 'more tag', 'Loading more')); }
    else if (o.more) box.append(button('btn more', 'plus', 'Show more', () => this.fetchOnline(false)));
    else if (!o.levels.length) note('No levels yet', 'Be the first: build a level, then press “Post online” in My levels.', button('btn main', 'build', 'My levels', () => this.show('mine')));
    box.scrollTop = top;
  },
  /* For the owner of the game (see server/SETUP.md): a menu that sets a level's difficulty for everyone. */
  rater(l) {
    const label = el('label', 'rate', 'Difficulty'), s = el('select'); s.append(new Option(l.suggested ? `Not set (suggested ${TIERS[l.suggested - 1].name})` : 'Not set', 0)); TIERS.forEach((t, i) => s.append(new Option(t.name, i + 1)));
    s.value = l.rated || 0; label.append(s);
    s.onchange = async () => { s.disabled = true; try { await Online.rate(l.id, +s.value); l.rated = +s.value; this.toast('Difficulty saved'); } catch (e) { this.toast(e.message); } if (this.screen === 'online') this.drawOnline(); };
    return label;
  },
  /* After one of your levels went up, changed or came down. */
  forgetOnline(id) { this.online.levels = this.online.levels.filter(l => l.id !== id); this.online.at = 0; },
  unlink(id) { for (const m of Store.list()) if (m.online?.id === id) { delete m.online; Store.saveLevel(m); } },
  askTakeDown(l) {
    $('d-delete').querySelector('p').textContent = `“${l.name}” will be removed from Online levels for everyone.`;
    const remove = async () => {
      try { await Online.remove(l.id); this.unlink(l.id); this.forgetOnline(l.id); if (this.screen === 'online') this.fetchOnline(true); this.toast('Taken offline'); } catch (e) { this.toast(e.message); }
    };
    this.dialog('d-delete', { delete: () => { remove(); } });   // returns nothing, so the box closes at once
  },
  postLevel(l) {
    if (!Online.ready) return this.toast('Online levels are not set up yet.');
    const d = $('d-post'), nick = $('o-nick'), err = d.querySelector('.error'), go = d.querySelector('[value=post]'), off = d.querySelector('[value=remove]');
    const level = decodeLevel(l.code), mine = () => l.online && l.online.uid === Online.uid;   // a copy posted from an account this browser no longer has cannot be changed
    d.querySelector('h2').textContent = mine() ? 'Update online level' : 'Post online'; d.querySelector('.stat').textContent = mine() ? `“${l.name}” is online. Update it to match your latest changes.` : `Anyone will be able to play “${l.name}”.`;
    go.replaceChildren(icon('globe'), mine() ? 'Update level' : 'Post level'); off.hidden = !mine(); err.textContent = ''; nick.value = Store.settings.nickname;
    const tier = $('o-tier'); if (!tier.options.length) { tier.append(new Option('Choose one', 0)); TIERS.forEach((t, i) => tier.append(new Option(t.name, i + 1))); } tier.value = l.tier || 0;
    let busy = false;
    const run = async (work, done) => {
      if (busy) return; busy = true; go.disabled = off.disabled = true; err.textContent = '';
      try { await work(); Store.saveLevel(l); this.forgetOnline(l.online?.id); if (d.open) d.close(); this.toast(done); if (this.screen === 'mine') this.drawList(); }
      catch (e) {
        if (e.code === 'NOT_FOUND') { delete l.online; Store.saveLevel(l); go.replaceChildren(icon('globe'), 'Post again'); off.hidden = true; }
        err.textContent = e.message; if (!d.open) this.toast(e.message);
      }
      busy = false; go.disabled = off.disabled = false;
    };
    this.dialog('d-post', {
      post: () => {
        const author = nick.value.replace(/\s+/g, ' ').trim();
        if (!author) { err.textContent = 'Type a nickname first.'; nick.focus(); return true; }
        Store.settings.nickname = author; Store.keep('settings');
        if (!+tier.value) { err.textContent = 'Choose how hard you think it is.'; tier.focus(); return true; }
        l.tier = +tier.value;
        if (!level.objects.some(o => o.t !== 'start')) { err.textContent = 'This level is empty. Build something first.'; return true; }
        if (l.code.length > Online.MAX_CODE) { err.textContent = 'This level is too big to post.'; return true; }
        run(async () => { if (mine()) await Online.update(l.online.id, l.name, author, l.code, l.tier); else l.online = await Online.post(l.name, author, l.code, l.tier); }, mine() ? 'Online level updated' : 'Posted! Find it in Online levels.');
        return true;
      },
      remove: () => { run(async () => { const id = l.online.id; await Online.remove(id); this.forgetOnline(id); delete l.online; }, 'Taken offline'); return true; }
    });
  },
  /* record: note the keys pressed, for the path bar */
  testLevel(record) {
    Editor.playMusic(false); Editor.commit();
    Editor.save();
    const level = Editor.level(), set = (v, to) => v === 'a' ? undefined : to(v);
    const fly = Editor.wave.on;
    // the beginning, and every test start: the selected one is used, or else the one used last, or else the furthest
    const starts = [undefined, ...level.objects.filter(o => o.t === 'start').sort((a, b) => a.x - b.x).map(s => ({ key: placeOf(s), x: s.x, y: s.y, mode: set(s.M, v => v), size: set(s.S, v => v === '1' ? 'mini' : 'normal'), speed: set(s.V, Number), grav: set(s.U, Number) }))];
    const find = key => starts.findIndex(s => s && s.key === key), picked = starts.findIndex(s => s && Editor.selected.has(s.key)), last = Editor.lastStart === '' ? 0 : find(Editor.lastStart), at = picked > 0 ? picked : last >= 0 ? last : starts.length - 1;
    Play.begin({ level, name: Editor.meta.name, where: 'test', id: Editor.id, fly, record: record === true, starts, at, start: starts[at] });
  },
  levelSettings() {
    Editor.playMusic(false);
    Editor.commit();
    const m = Editor.meta, songs = $('l-song'), themes = $('l-themes'), listen = $('l-listen'); let playing = false;
    $('l-name').value = m.name; $('l-name').oninput = e => { m.name = e.target.value.trim() || 'Untitled'; Editor.changed(); };
    let own = m.song?.id ? m.song : null;   // an uploaded song stays in the list while this is open
    const fill = () => { songs.textContent = ''; SONGS.forEach((s, i) => songs.append(new Option(s.by ? `${s.name} (${s.by})` : s.name, i))); if (own) songs.append(new Option(Songs.name(own), 'own')); songs.value = m.song?.id ? 'own' : m.song; $('l-marks').hidden = !m.song?.id || !!Songs.buffers.get(m.song.id)?.tune; };
    const hear = async on => {
      playing = on; listen.textContent = on ? 'Stop' : 'Listen'; if (!on) return Sound.stop();
      if (!Songs.ready(m.song)) { listen.textContent = 'Loading'; try { await Songs.load(m.song.id); fill(); } catch (e) { this.toast(e.message); if (playing) hear(false); return; } if (!playing || !$('d-level').open) return; listen.textContent = 'Stop'; }
      Sound.start(m.song);
    };
    const choose = song => { m.song = song; if (song?.id) own = song; Editor.changed(); fill(); };
    fill(); if (own && !Songs.known.has(own.id)) Songs.load(own.id).then(fill, () => {});
    songs.onchange = () => { choose(songs.value === 'own' ? own : +songs.value); if (playing) hear(true); };
    $('l-more').hidden = !Online.ready;
    $('l-more').onclick = () => { hear(false); SongList.open(choose); };
    $('l-marks').onclick = async () => {
      hear(false); const b = $('l-marks'); b.disabled = true;
      try { await Songs.load(m.song.id); if (Songs.buffers.get(m.song.id).tune) { fill(); this.toast('This song has its beat lines already.'); } else BeatBox.open({ id: m.song.id, beats: m.song.beats, done: beats => choose({ id: m.song.id, beats }) }); } catch (e) { this.toast(e.message); }
      b.disabled = false;
    };
    $('l-beats').checked = Store.settings.beats !== false; $('l-beats').onchange = e => { Store.settings.beats = e.target.checked; Store.keep('settings'); Editor.dirty = true; };
    listen.onclick = () => hear(!playing); hear(false);
    themes.textContent = '';
    for (const [k, t] of Object.entries(THEMES)) {
      const b = el('button'); b.type = 'button'; b.title = t.name; b.setAttribute('aria-label', t.name); b.setAttribute('aria-pressed', k === m.theme);
      b.style.background = `linear-gradient(${t.sky.join()} 68%, ${t.ground[0]} 68%)`;
      b.onclick = () => { m.theme = k; Editor.changed(); for (const o of themes.children) o.setAttribute('aria-pressed', o === b); }; themes.append(b);
    }
    const scenes = $('l-scene'); if (!scenes.options.length) for (const [k, s] of Object.entries(SCENES)) scenes.append(new Option(s.name, k));
    scenes.value = Object.hasOwn(SCENES, m.scene) ? m.scene : 'peaks'; scenes.onchange = () => { m.scene = scenes.value; Editor.changed(); };
    $('l-bare').checked = m.bare; $('l-bare').onchange = e => { m.bare = e.target.checked; Editor.changed(); };
    this.dialog('d-level', {}, v => { hear(false); if (v === 'share') this.shareLevel(Editor.level()); });
  },
  /* ---------- Sharing: a level is a small text file holding its level code ----------
   * On claude.ai the page has to ask for a download, and some viewers are not given them
   * (`saver` stays null): they get the code to copy instead. */
  saver: null,
  async findSaver() {
    if (!window.claude?.use) { this.saver = { save: ({ filename, data }) => { const a = el('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'text/plain' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); } }; return; }
    try { this.saver = await window.claude.use('downloads'); } catch (e) { /* no downloads here */ }
  },
  async shareLevel(level) {
    if (!this.saver) return this.showCode(level);
    const name = (level.name || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '') || 'Level';
    try { await this.saver.save({ filename: name + '.txt', data: encodeLevel(level) + '\n' }); this.toast('Level downloaded'); }
    catch (e) {
      if (e?.code === 'declined') return;
      if (e?.code === 'rate_limited') return this.toast('Please wait a moment, then try again.');
      this.showCode(level);
    }
  },
  showCode(level) {
    const out = $('c-out'); out.value = encodeLevel(level);
    this.dialog('d-code', { copy: () => {
      const manual = () => { out.focus(); out.select(); this.toast('Copying is blocked here. The code is selected: copy it by hand.'); };
      if (!navigator.clipboard) { manual(); return true; }
      navigator.clipboard.writeText(out.value).then(() => { $('d-code').close(); this.toast('Level code copied'); }, manual); return true;
    } });
  },
  openSettings(after) {
    const s = Store.settings;
    for (const k of ['music', 'effects', 'swipe']) { const i = $('s-' + k); i.value = s[k]; i.oninput = () => { s[k] = +i.value; this.applySettings(); if (k === 'effects') Sound.fx('tap'); }; }
    $('s-id').hidden = !Online.ready; $('s-id').onclick = async () => {
      try { await Online.token(); await navigator.clipboard.writeText(Online.uid); this.toast('Player ID copied'); } catch (e) { this.toast(Online.uid ? 'Your player ID: ' + Online.uid : e.message); }
    };
    $('s-paths').checked = s.paths !== false; $('s-paths').onchange = e => { s.paths = e.target.checked; Store.keep('settings'); };
    $('s-flip').value = s.ceilingJump; $('s-flip').onchange = e => { s.ceilingJump = e.target.value; this.applySettings(); if (Play.run) Play.run.flipJump = s.ceilingJump; };
    this.dialog('d-settings', {}, after);
  },
  applySettings() { Sound.music = Store.settings.music / 100; Sound.effects = Store.settings.effects / 100; Sound.volumes(); Store.keep('settings'); }
};

/* ---------- Touch: a jump is a change in the finger's y position, never a tap ----------
 * Each finger remembers where it started. Once it has moved up, down or right by the swipe
 * distance, that direction is "pressed" and stays pressed until the finger lifts or moves back the other way,
 * exactly like holding an arrow key. The game reads it whenever the cube can jump. */
const Swipe = {
  fingers: new Map(), owner: null,
  AXES: { up: [0, -1], down: [0, 1], right: [1, 0], left: [-1, 0] },
  down(e) { this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, dir: null }); },
  move(e) {
    const f = this.fingers.get(e.pointerId), T = Store.settings.swipe;
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y, main = Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? 'up' : 'down') : (dx < 0 ? 'left' : 'right');
    if (!f.dir) { if (Math.max(Math.abs(dx), Math.abs(dy)) >= T) this.fire(e, f, main); return; }
    // (f.x, f.y) follows the finger along the direction already swiped, and forgets sideways drift
    const [ux, uy] = this.AXES[f.dir], along = dx * ux + dy * uy;
    if (along > 0) {
      const side = ux ? dy : dx, pull = Math.sign(side) * Math.min(Math.abs(side), along);
      f.x += ux ? along * ux : pull; f.y += uy ? along * uy : pull;
    }
    const rx = e.clientX - f.x, ry = e.clientY - f.y, turn = Math.abs(ry) >= Math.abs(rx) ? (ry < 0 ? 'up' : 'down') : (rx < 0 ? 'left' : 'right');
    if (turn !== f.dir && Math.max(Math.abs(rx), Math.abs(ry)) >= T) return this.fire(e, f, turn);
    // swiping the same way again without lifting: come back a little first, then go again
    const c = e.clientX * ux + e.clientY * uy;
    if (f.low != null || along <= -T / 2) f.low = Math.min(f.low ?? c, c);
    if (f.low != null && c - f.low >= T) this.fire(e, f, f.dir);
  },
  fire(e, f, dir) {
    const c = App.controls;
    if (this.owner === e.pointerId && f.dir !== dir) this.let(f.dir, 0);
    f.x = e.clientX; f.y = e.clientY; f.dir = dir; f.low = null; this.owner = e.pointerId;
    if (dir !== 'left') c.press(dir);
  },
  let(dir, linger) { if (dir === 'right') App.controls.releaseRight(linger); else if (dir !== 'left') App.controls.release(linger); },
  up(e) { const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId); if (this.owner !== e.pointerId) return; this.owner = null; this.let(f.dir, 0.11); },
  clear() { this.fingers.clear(); this.owner = null; }
};

/* Where the camera sits, for playing and for the title screen. Squares are drawn in whole steps of
 * size; `rest` is how much larger the finished picture has to be shown for the zoom to be smooth. */
function frameWorld(R, runX, camY, endX, startX, zoom = 1) {
  const W = R.cssW, H = R.cssH, tall = H > W * 1.1;
  const usual = Math.max(14, Math.min(H / 11, W / 12.5)), base = H * (tall ? 0.66 : 0.77), left = tall ? usual * 2.6 : Math.min(W * 0.3, usual * 6.2);
  const plain = Math.round(usual * R.dpr / 2) * 2 / R.dpr, want = plain * zoom, cell = Math.abs(zoom - 1) < 0.001 ? usual : Math.floor(want * R.dpr / 2 + 1e-6) * 2 / R.dpr, rest = cell === usual ? 1 : want / cell;
  const x = endX ? Math.max(startX, Math.min(runX, endX - (W - left) / cell + 1.6)) : runX;
  return { cell, base, left, x, y: camY, rows: base / cell, rest };
}

/* ---------- A level being played ---------- */
const Play = {
  run: null, job: null, paused: false, asking: 0,
  /* An uploaded song may have to be downloaded before the level can start. */
  async begin(job) {
    const song = job.level.song;
    if (!Songs.ready(song) && !job.quiet) {
      const turn = ++this.asking, from = App.screen, note = $('d-wait').querySelector('.stat'), left = () => turn !== this.asking || App.screen !== from;
      const say = p => { note.textContent = p > 0 ? `${Math.round(p * 100)}%` : 'It is kept in this browser, so next time is quicker.'; }; say(0);
      App.dialog('d-wait', {}, v => { if (left() || v === 'ready') return; this.asking++; if (v === 'quiet') this.begin({ ...job, quiet: true }); });
      try { await Songs.load(song.id, p => { if (!left()) say(p); }); } catch (e) { if (!left()) App.toast(e.message + ' Playing without music.'); }
      if (left()) return;
      this.asking++; $('d-wait').close('ready');
    }
    this.job = job; this.attempt = 0; this.jumps = 0; this.paused = false; this.trace = []; this.from = null; this.reached = new Set(); this.flown = this.flight = null;
    this.macros = false; this.tape = this.taken = null; const paths = job.level.paths, has = !!paths?.sections.length;
    this.tracer = has && paths.show && !job.record ? new Tracer(job.level) : null; this.tracer?.work(300);
    $('p-stop').lastElementChild.textContent = job.record ? 'Stop recording' : 'Stop test'; $('p-stop').classList.toggle('rec', !!job.record);
    this.cols = Renderer.index(job.level.objects);
    App.R.setTheme(job.level.theme, job.level.scene);
    App.show('play'); document.activeElement?.blur(); $('view').focus({ preventScroll: true });
    const test = job.where === 'test'; $('p-stop').hidden = !test; $('p-pause').hidden = !!job.record; $('p-shot').hidden = !test || job.record; $('play').classList.toggle('test', test);
    this.startUi(); this.restart(true); this.marks();
  },
  /* In a test: go to the next test start, or the one before. */
  startUi() { const { starts, at, record } = this.job, n = (starts?.length || 1) - 1; $('p-starts').hidden = !n || record; $('p-at').textContent = at ? `Start ${at} of ${n}` : 'Beginning'; },
  hop(by) {
    const j = this.job; if (!(j?.starts?.length > 1) || j.record || this.paused || App.dialogOpen()) return;
    j.at = (j.at + by + j.starts.length) % j.starts.length; j.start = j.starts[j.at]; Editor.lastStart = j.start ? j.start.key : ''; this.attempt = 0; this.jumps = 0; this.startUi(); this.again();
  },
  /* A mark on the progress bar for each checkpoint. */
  marks() {
    const bar = $('meter'); for (const b of bar.querySelectorAll('b')) b.remove();
    this.ticks = this.run.objects.filter(o => o.t === 'check').map(o => { const b = el('b'); b.style.left = clamp((o.x + 1) / this.run.endX, 0, 1) * 100 + '%'; bar.append(b); return { b, key: o.key }; });
  },
  markUi() { for (const { b, key } of this.ticks || []) b.classList.toggle('on', this.reached.has(key)); },
  /* Macros play the stretches of a level that have a path. Such a run does not count. */
  setMacros(on) { this.macros = on; this.attempt = 0; this.jumps = 0; this.again(); App.toast(on ? 'Macros on: this run does not count.' : 'Macros off'); $('view').focus({ preventScroll: true }); },
  /* While recording: keep the run that got furthest. */
  keepTape() { const t = this.tape, best = this.taken; if (t && (!best || t.to >= best.to)) this.taken = t.end(); this.tape = null; },
  /* From the very beginning, forgetting checkpoints. */
  again() { this.from = null; this.reached.clear(); this.restart(); this.markUi(); },
  restart(first) {
    const { level, start } = this.job, c = App.controls;
    this.attempt++;
    c.reset(); if (!first && (App.held.up || App.held.down)) c.fallBack(App.held.up ? 'up' : 'down');
    if (!first && App.held.right) c.press('right');
    this.run = new Run(level, { start, from: this.from, more: this.job.fly ? 1500 : 0, flipJump: Store.settings.ceilingJump, on: (e, ...a) => this.event(e, ...a) });
    if (this.job.record) { this.keepTape(); this.tape = new Recorder(this.run, level.paths.sections); }
    this.macro = this.macros ? new Macro(level) : null;
    this.keepFlight(); this.flown = this.job.fly ? [] : null; this.blinks = [];
    this.used = new Set(this.run.objects.filter(o => this.run.used.has(o.i)).map(o => o.key)); this.parts = []; this.ribbon = []; this.film = []; this.camY = Math.max(0, this.run.y - 3); this.acc = this.after = this.shake = this.squash = this.dust = 0; this.trailOn = false; this.path = []; this.roomOpen = +(this.run.ceil < Infinity); this.shown = this.run.ceil < Infinity ? { floor: this.run.floor, ceil: this.run.ceil } : null; this.waves = []; this.glide = 0; this.spark = 0;
    this.saved = this.told = false; $('flash').style.opacity = 0;
    this.fx = effectsAt(this.run.effects, this.run.x); this.lookAt(1);
    Sound.start(level.song, this.run.songAt);
  },
  /* The finished picture can be shown k times larger, tilted and without colour, around the cube at (x, y) on
   * the page. Nothing has to be redrawn for that. A tilted one is enlarged until it covers the corners. */
  lookAt(k, x = 0, y = 0, tilt = 0, gray = 0) {
    const v = $('view').style, W = App.R.cssW, H = App.R.cssH, a = tilt * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    v.filter = gray > 0.004 ? `grayscale(${gray.toFixed(3)})` : '';
    if (k <= 1.001 && Math.abs(tilt) < 0.05) { v.transform = ''; return; }
    if (tilt) { x = clamp(x, W * 0.2, W * 0.8); y = clamp(y, H * 0.2, H * 0.8); let need = 1; for (const px of [0, W]) for (const py of [0, H]) { const dx = px - x, dy = py - y, u = dx * c + dy * s, w = dy * c - dx * s; need = Math.max(need, u > 0 ? u / (W - x) : -u / x, w > 0 ? w / (H - y) : -w / y); } k = Math.max(k, need); }
    v.transformOrigin = `${x}px ${y}px`; v.transform = `rotate(${tilt}deg) scale(${k})`;
  },
  /* For the wave path maker: keep the flight that got furthest. */
  keepFlight() { const f = this.flown, best = this.flight; if (f?.length > 1 && (!best || f.at(-1).x >= best.at(-1).x)) this.flight = f; },
  stop() { this.run = null; this.job = this.tape = this.macro = this.tracer = null; App.R.bare = false; this.lookAt(1); Sound.stop(); Swipe.clear(); App.controls.reset(); },

  spray(n, x, y, color, power, up = 0) {
    for (let i = 0; i < n && this.parts.length < 240; i++) { const a = Math.random() * 6.3, v = power * (0.3 + Math.random()); this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + up, size: 0.12 + Math.random() * 0.2, life: 0.35 + Math.random() * 0.45, max: 0.8, spin: 14 * (Math.random() - 0.5), color, fall: 14 }); }
  },
  ring(x, y, size, color, life = 0.45) { this.parts.push({ x, y, ring: size, life, max: life, color, vx: 0, vy: 0, fall: 0 }); },

  event(e, run, a) {
    const t = App.R.theme, cx = run.x + 0.5, cy = run.y + run.size / 2, foot = run.grav > 0 ? run.y : run.y + run.size;
    if (e === 'jump') { this.jumps++; this.squash = -0.14; this.spray(5, cx, foot, t.edge, 2.5); }
    if (e === 'land') { this.trailOn = false; if (a > 8) { this.squash = 0.16; this.spray(6, cx, foot, t.edge, 3); } }
    if (e === 'flip' || e === 'teleport') { this.jumps++; Sound.fx(e === 'flip' ? 'tap' : 'teleport'); }
    if (e === 'teleport') {
      const half = run.size / 2, color = MODES.spider.color; this.squash = -0.42; this.shake = Math.max(this.shake, 0.35);
      this.blinks.push({ x: run.x, from: a + half, to: run.y + half, size: run.size, flip: run.grav > 0, t: 0 });
      this.spray(10, cx, a + half, color, 6); this.spray(14, cx, run.y + half, '#ffffff', 7, run.grav * 3); this.ring(cx, run.y + half, 2, color, 0.4);
    }
    if (e === 'size' || e === 'speed') {
      const color = TYPES[a.t].color; this.ring(a.x + 0.5, a.y + 0.5, 2.6, color, 0.5); Sound.fx(e === 'size' ? (run.mini ? 'shrink' : 'grow') : TYPES[a.t].speed ? 'faster' : 'slower');
      if (e === 'size') { this.squash = run.mini ? 0.3 : -0.3; this.spray(14, a.x + 0.5, a.y + 0.5, color, 6); }
      else for (let i = 0; i < 18; i++) this.parts.push({ x: a.x + 0.5, y: a.y - 0.8 + Math.random() * 2.6, vx: (TYPES[a.t].speed ? 1 : -1) * (6 + Math.random() * 14), vy: 0, size: 0.1 + Math.random() * 0.16, life: 0.3 + Math.random() * 0.3, max: 0.6, spin: 0, color: i % 3 ? color : '#ffffff', fall: 0 });
    }
    if (e === 'coin') {
      this.used.add(a.key); Sound.fx('coin'); const x = (a.x0 + a.x1) / 2, y = (a.y0 + a.y1) / 2;
      this.ring(x, y, 1.9, '#ffc21f'); this.ring(x, y, 1.1, '#ffffff', 0.3); this.spray(18, x, y, '#ffd75e', 7, 4);
    }
    if (e === 'check' && !this.reached.has(a.key)) {
      if (!this.job.record) this.from = run.respawn(a);   // a recording is one run from the start
      this.reached.add(a.key); this.markUi(); Sound.fx('check');
      this.ring(a.x + 0.5, a.y + 0.5, 2.4, '#2be8bb', 0.55); this.spray(16, a.x + 0.5, a.y + 0.5, '#2be8bb', 6, 3);
    }
    if (e === 'portal') {
      const M = MODES[run.mode];
      this.ring(a.x + 0.5, a.y + 0.5, 2.6, M.color, 0.5); this.spray(16, a.x + 0.5, a.y + 0.5, M.color, 7); Sound.fx('portal');
      if (run.ceil < Infinity) { this.shown = { floor: run.floor, ceil: run.ceil }; this.roomOpen = 0; }
    }
    if (e === 'gravity') {
      const color = TYPES[a.t].color;
      this.trailOn = true; this.trailColor = color; this.ring(a.x + 0.5, a.y + 0.5, 2.6, color, 0.5); this.spray(16, a.x + 0.5, a.y + 0.5, color, 6, -run.grav * 4); Sound.fx(a.t === 'gravity-up' ? 'portal' : 'blue');
    }
    if (e === 'pad') {
      const color = toneOf(a.t)[1], y = a.r ? a.y + 0.9 : a.y + 0.1;
      this.trailOn = true; this.trailColor = color; this.squash = -0.2;
      this.ring(a.x + 0.5, y, 1.6, color); this.spray(12, a.x + 0.5, y, color, 5, a.r ? -4 : 4); Sound.fx(a.t.replace('pad-', ''));
    }
    // triggers close together keep their moving edges but share one flash of light, so that a level cannot strobe
    if (e === 'pulse' && this.waves.length < 6) this.waves.push({ kind: a.t, r: a.r, t: 0, wash: !this.waves.some(w => w.wash && w.t < 0.34) });
    if (e === 'orb') {
      const color = toneOf(a.t)[1];
      this.jumps++; this.used.add(a.key); this.trailOn = true; this.trailColor = color; this.squash = -0.18;
      this.ring(a.x + 0.5, a.y + 0.5, 1.9, color); this.ring(a.x + 0.5, a.y + 0.5, 1.2, '#ffffff', 0.3); this.spray(12, a.x + 0.5, a.y + 0.5, color, 6); Sound.fx(a.t);
      if (a.t === 'dash') {   // a burst thrown backwards as the dash begins
        this.ring(a.x + 0.5, a.y + 0.5, 3, color, 0.5);
        for (let i = 0; i < 14; i++) this.parts.push({ x: cx, y: cy, vx: -5 - Math.random() * 12, vy: (Math.random() - 0.5) * 9, size: 0.12 + Math.random() * 0.16, life: 0.3 + Math.random() * 0.3, max: 0.6, spin: 10, color: i % 3 ? color : '#ffffff', fall: 0 });
      }
    }
    if (e === 'die') {
      this.shake = 1; this.after = 0; this.spray(26, cx, cy, '#2be8bb', 9, 3); this.spray(12, cx, cy, '#ffffff', 7, 3); this.ring(cx, cy, 3.4, '#ffffff', 0.5); this.ring(cx, cy, 2.2, t.hot, 0.4);
      Sound.stop(0.08); Sound.fx('die'); this.finish(Math.floor(run.progress * 100));
    }
    if (e === 'win') { this.after = 0; this.ring(cx, cy, 6, '#ffffff', 0.8); this.spray(40, cx, cy, t.sun, 12, 4); Sound.stop(0.6); Sound.fx('win'); this.finish(100); }
  },
  finish(percent) {
    this.saved = true;
    const { where, id } = this.job;
    if (where === 'test') return;
    if (this.macros) { Store.record(where, id, 0, 1); return; }   // an attempt, but nothing more
    if (Store.record(where, id, Math.min(percent, this.run.state === 'won' ? 100 : 99), 1, this.run.state === 'won' ? this.run.purse : 0) && percent < 100 && percent > 0) App.toast(`New best: ${percent}%`);
  },

  update(dt) {
    const run = this.run;
    if (!run || this.paused) return;
    const was = this.fx.k; this.fx = effectsAt(run.effects, run.x);
    if (run.state === 'run') { if (!was && this.fx.k) Sound.fx('lens'); Sound.setRate(this.fx.rate); }
    const real = dt; if (run.state !== 'dead') dt *= this.fx.rate;   // slow motion, or the opposite
    if (run.state === 'run') {
      this.acc += dt;
      while (this.acc >= PHYS.step && run.state === 'run') {
        const c = App.controls, use = this.macro ? this.macro.controls(run, c, (e, from) => { if (e === 'start' && Math.abs(from - run.y) > 0.2) { this.ring(run.x + 0.5, run.y + run.size / 2, 1.6, '#ffffff', 0.35); this.spray(10, run.x + 0.5, run.y + run.size / 2, '#ffffff', 5); } }) : c;
        this.tape?.before(run, c, App.held); run.step(use); if (use !== c) c.tick(PHYS.step); this.tape?.after(run, c); this.acc -= PHYS.step;
        if (this.job.where === 'test' && this.path.length < 20000 && Math.round(run.time * 240) % 5 === 0) this.path.push([run.x, run.y, run.size]);
        if (this.job.where === 'test' && this.film.length < 30000 && Math.round(run.time * 240) % 4 === 0) this.film.push({ x: run.x, y: run.y, cam: this.camY, angle: run.angle % 360, mode: run.mode, grav: run.grav, size: run.size, floor: run.floor, ceil: run.ceil });
        if (this.flown && run.mode === 'wave' && run.state === 'run' && this.flown.length < 60000) this.flown.push({ x: run.x + 0.5, y: run.y + run.size / 2, mini: run.mini, floor: run.floor, ceil: run.ceil });
      }
      if (run.state !== 'run') this.path.push([run.x, run.y, run.size]);
      const M = MODES[run.mode];
      if (run.dash) { this.trailOn = true; this.trailColor = '#3dff7a'; } else if (run.mode === 'wave' || run.mode === 'ship') { this.trailOn = true; this.trailColor = M.color; }
      this.glide = clamp(this.glide + (run.dash ? dt * 9 : -dt * 6), 0, 1);
      for (this.spark += run.dash ? dt : 0; this.spark > 0.018; this.spark -= 0.018) if (this.parts.length < 240) this.parts.push({ x: run.x + 0.2, y: run.y + run.size * (0.1 + Math.random() * 0.8), vx: -Math.random() * 5, vy: (Math.random() - 0.5) * 3.5, size: 0.07 + Math.random() * 0.13, life: 0.25 + Math.random() * 0.3, max: 0.5, spin: 9, color: Math.random() < 0.3 ? '#ffffff' : '#3dff7a', fall: 0 });
      if (this.dashing && !run.dash && run.state === 'run') { this.ring(run.x + 0.5, run.y + run.size / 2, 1.5, '#3dff7a', 0.3); this.spray(8, run.x + 0.5, run.y + run.size / 2, '#a8ffc4', 4); }
      this.dashing = run.dash;
      this.roomOpen = clamp(this.roomOpen + (run.ceil < Infinity ? dt : -dt) * 4, 0, 1);
      if (this.trailOn) this.ribbon.push({ x: run.x + 0.5, y: run.y + run.size / 2, life: 1, color: this.trailColor, wide: run.size });
      else if (this.ribbon.length) this.ribbon.at(-1).gap = true;
      this.dust += dt;
      if (run.grounded && this.dust > 0.045) { this.dust = 0; this.parts.push({ x: run.x + 0.6 - run.size / 2, y: run.grav > 0 ? run.y + 0.08 : run.y + run.size - 0.08, vx: 1 + Math.random() * 2, vy: run.grav * (0.6 + Math.random() * 2), size: 0.1 + Math.random() * 0.1, life: 0.32, max: 0.4, spin: 8, color: App.R.theme.edge, fall: 0 }); }
    } else {
      this.after += real;
      if (run.state === 'dead' && this.after > 0.75) { if (this.job.where === 'test') Editor.trace = this.path; this.restart(); return; }
      if (run.state === 'won') { run.px = run.x += run.speed * dt * 0.6; if (this.after > (this.fx.k > 0.5 ? 1.9 : 1.1) && !this.told && !App.dialogOpen()) { this.told = true; this.won(); } }
    }
    for (const p of this.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= p.fall * dt; }
    this.parts = this.parts.filter(p => p.life > 0);
    for (const w of this.waves) w.t += dt;
    this.waves = this.waves.filter(w => w.t < 0.9);
    for (const b of this.blinks) b.t += dt; this.blinks = this.blinks.filter(b => b.t < 0.42);
    for (const p of this.ribbon) p.life -= dt * 2.4;
    this.ribbon = this.ribbon.filter(p => p.life > 0);
    this.shake = Math.max(0, this.shake - dt * 3); this.squash *= Math.exp(-dt * 11);
    // follow the cube up and down once it leaves the middle band
    const f = frameWorld(App.R, 0, 0, 0, 0, this.fx.zoom), high = f.rows * (run.free ? 0.5 : 0.56), low = run.free ? f.rows * 0.34 : 1.2;   // closer when flying free
    const want = run.ceil < Infinity ? Math.max(0, (run.floor + run.ceil) / 2 - (f.base - App.R.cssH / 2) / f.cell) : Math.max(0, run.y > this.camY + high ? run.y - high : run.y < this.camY + low ? run.y - low : this.camY);
    this.camY += (want - this.camY) * (1 - Math.exp(-dt * (run.free ? 13 : 7)));
    $('meter').firstElementChild.firstElementChild.style.transform = `scaleX(${run.progress})`; $('percent').textContent = Math.floor(run.progress * 100) + '%';
  },

  draw() {
    const run = this.run, R = App.R;
    if (!run) return;
    const k = clamp(this.acc / PHYS.step, 0, 1), x = run.px + (run.x - run.px) * k, y = run.py + (run.y - run.py) * k, ang = run.pangle + (run.angle - run.pangle) * k;
    const fx = this.fx, S = run.size, mid = y + S / 2, f = frameWorld(R, x, this.camY, run.endX, run.startX, fx.zoom), calm = calmMotion.matches, pulse = calm ? 0 : beatPulse(songBeats(this.job.level.song), run.song) ** 2;
    // a lens brings the cube to the middle of the screen
    f.left += (R.cssW / 2 - (x - f.x + 0.5) * f.cell - f.left) * fx.k; f.base += (R.cssH / 2 + (mid - f.y) * f.cell - f.base) * fx.k;
    const sh = calm ? 0 : (this.shake ** 2 * 0.28 + (run.state === 'dead' ? 0 : fx.shake * 0.4)) * f.cell;
    R.bare = this.job.level.bare;
    R.look(f.x, f.y, f.cell, f.left + (Math.random() - 0.5) * sh, f.base + (Math.random() - 0.5) * sh);
    R.tint(run.colours, x);
    R.background(run.time, pulse);
    const lights = () => { for (const w of this.waves) R.wave(w, x + 0.5, mid); }, room = this.roomOpen > 0 ? this.shown : null, open = 1 - (1 - this.roomOpen) ** 2;
    lights();
    R.worldText('Attempt ' + this.attempt, run.startX + 5.5, (this.from ? Math.max(0, this.from.y - 1) : 0) + 4.6, 0.75);
    const cinema = fx.k > 0.5;   // the ending is the circle closing on the cube, not the end wall
    R.trail(this.ribbon);
    R.objects(this.cols, { used: this.used, reached: this.reached, pulse, time: run.time, enter: true, at: x });
    R.ground(); if (room) R.room(room.floor, room.ceil, open);   // the ground, floor and ceiling are in front of every piece
    if (this.waves.length) R.covered(room, open, lights);
    if (!cinema) R.gate(run.endX, run.time, pulse);
    const paths = this.job.level.paths; if (this.tracer && Store.settings.paths !== false) { this.tracer.work(4); R.path(this.tracer.list, paths.show, paths.clicks); }
    for (const b of this.blinks) R.blink(b);
    if (run.state !== 'dead' && this.glide > 0) R.comet(x, mid - 0.5, this.glide, run.time);
    if (run.state !== 'dead') R.cube(x, y, ang, this.squash, run.state === 'won' && !cinema ? Math.max(0, 1 - this.after * 1.6) : 1, run.mode, run.grav < 0 && !['cube', 'ball', 'wave'].includes(run.mode), S);
    R.particles(this.parts);
    const shut = run.state === 'won' && cinema ? clamp((this.after - 0.3) / 1.2, 0, 1) : 0;   // the circle closes for good at the end
    if (fx.k > 0) R.lens(x + 0.5, mid, fx.k, fx.size, shut, run.time);
    if (fx.flash && run.state === 'run') { const g = R.ctx; g.fillStyle = rgba('#' + fx.flash.c, (calm ? 0.2 : 0.8) * fx.flash.k); g.fillRect(0, 0, R.w, R.h); }
    this.lookAt(f.rest * (calm ? 1 : 1 + 0.35 * fx.k), (R.ox + (x + 0.5) * R.s) / R.dpr, (R.oy - mid * R.s) / R.dpr, calm ? 0 : fx.tilt, fx.gray);
    if (run.state === 'won' && !cinema) $('flash').style.opacity = calm ? 0 : clamp(this.after * 1.4 - 0.4, 0, 0.85);
  },

  /* ---------- Pause, win, leave ---------- */
  /* Stop the run and the music where they are. Gives what goes on from there, or null if this is no time for it. */
  hold() {
    if (App.screen !== 'play' || this.paused || !this.run || this.run.state === 'won' || this.job.record || App.dialogOpen()) return null;
    this.paused = true; const at = this.run.song; Sound.stop(0.05);
    App.controls.reset(); Swipe.clear(); App.held.up = App.held.down = App.held.right = false;
    return () => { this.paused = false; if (this.run?.state === 'run') Sound.start(this.job.level.song, at); $('view').focus({ preventScroll: true }); };
  },
  pause() {
    const resume = this.hold(); if (!resume) return;
    const { where, id, level, name } = this.job, d = $('d-pause'), test = where === 'test', b = where === 'mine' ? Store.levels[id] : Store.progress[id], has = !!level.paths?.sections.length, macro = d.querySelector('[value=macros]');
    d.querySelector('h2').textContent = name;
    d.querySelector('.stat').textContent = `Attempt ${this.attempt}, ${Math.floor(this.run.progress * 100)}% so far.` + (test ? '' : ` Best ${b?.best || 0}%.`);
    macro.hidden = !has; macro.lastElementChild.textContent = this.macros ? 'Turn macros off' : 'Turn macros on'; $('p-note').hidden = !has || this.macros;
    $('p-paths-l').hidden = !(has && level.paths.show); $('p-paths').checked = Store.settings.paths !== false; $('p-paths').onchange = e => { Store.settings.paths = e.target.checked; Store.keep('settings'); };
    d.querySelector('[value=shot]').hidden = !test; d.querySelector('[value=exit]').lastElementChild.textContent = test ? 'Stop test' : 'Leave level';
    const open = () => App.dialog('d-pause', {}, v => {
      if (v === 'restart') { this.paused = false; this.again(); } else if (v === 'exit') { this.paused = false; this.leave(); } else if (v === 'macros') { this.paused = false; this.setMacros(!this.macros); } else if (v === 'settings') App.openSettings(open); else if (v === 'shot') this.pickShot(resume); else resume();
    });
    open();
  },
  /* In a test: choose the moment of this attempt that is the level's picture on its card. */
  pickShot(resume = this.hold()) {
    if (!resume) return;
    const film = this.film, level = this.job.level, d = $('d-shot'), at = $('h-at'), pic = $('h-pic'); if (!film.length) return resume();
    const draw = () => Thumbs.paint(pic, level, film[+at.value]);
    at.max = film.length - 1; at.value = film.length - 1; at.oninput = draw; d.querySelector('[value=auto]').hidden = !Editor.meta.shot;
    for (const [b, by] of [['h-back', -6], ['h-next', 6]]) $(b).onclick = () => { at.value = +at.value + by; draw(); };
    const keep = (shot, text) => { Editor.meta.shot = shot; level.shot = shot; Editor.save(); App.toast(text); };
    App.dialog('d-shot', {}, v => { if (v === 'use') keep({ ...film[+at.value] }, 'Thumbnail set'); else if (v === 'auto') keep(null, 'The thumbnail is chosen automatically again'); resume(); });
    draw();
  },
  won() {
    $('d-win').querySelector('h2').textContent = this.macros ? 'Finished with macros' : 'Level complete';
    const { where, id } = this.job, d = $('d-win'), i = MAIN_LEVELS.findIndex(m => m.id === id), next = where === 'main' && i < MAIN_LEVELS.length - 1;
    if (where === 'test') Editor.trace = this.path;
    d.querySelector('.stat').textContent = `${this.job.name}\n${this.attempt} ${this.attempt === 1 ? 'attempt' : 'attempts'}, ${this.jumps} jumps, ${Math.round(this.run.song - this.run.pace.time(this.job.start?.x || 0))} seconds${this.macros ? '\nMacros were on, so this does not count.' : ''}`;
    const coins = coinCount(this.job.level), purse = d.querySelector('.purse'); purse.textContent = ''; if (coins) purse.append(coinRow(coins, this.run.purse));
    const b = d.querySelector('[value=next]'), again = d.querySelector('[value=again]'); b.replaceChildren(icon(next ? 'next' : where === 'test' ? 'build' : 'back'), next ? 'Next level' : where === 'test' ? 'Keep editing' : 'Back to levels');
    again.hidden = false; const exit = d.querySelector('[value=exit]'); exit.hidden = !next; exit.lastElementChild.textContent = 'Back to levels';
    App.dialog('d-win', {}, v => { if (v === 'again') { this.attempt = 0; this.jumps = 0; this.again(); } else if (v === 'next' && next) App.playMain(i + 1); else this.leave(); });
  },
  leave() {
    const { where } = this.job;
    if (where === 'test') { if (this.path.length > 1 && this.run.state === 'run') Editor.trace = this.path; this.keepFlight(); const flight = this.flight, rec = this.job.record; if (rec) this.keepTape(); const taken = this.taken; this.stop(); App.show('edit'); Editor.refresh(); if (flight) Editor.makeWavePath(flight); if (rec && taken) Editor.takePath(taken); }
    else App.show(where === 'main' ? 'select' : where);
  }
};

/* ---------- The title screen's cube ---------- */
const Demo = {
  run: null, shift: 0,
  start(withLevel) {
    if (!this.level) { this.level = decodeLevel(DEMO.code); this.cols = Renderer.index(this.level.objects); }
    this.on = withLevel; if (!this.run) this.again(0);
  },
  again(shift) { this.shift = shift; this.run = new Run(this.level); this.controls = new Controls(); this.n = 0; this.acc = 0; this.q = DEMO.presses.slice(); },
  update(dt) {
    for (this.acc += dt; this.acc >= PHYS.step; this.acc -= PHYS.step) {
      const press = this.q[0]?.[0] === this.n && this.q.shift();
      if (press) this.controls.press(press[1]);
      this.run.step(this.controls); this.n++;
      if (press) this.controls.release(0);
      if (this.run.state !== 'run') { this.again(this.run.state === 'won' ? this.shift + this.run.x : this.shift); return; }
    }
  },
  draw() {
    const R = App.R, r = this.run, f = frameWorld(R, r.x, 0), t = (this.shift + r.x) / PHYS.speed;
    const beat = Sound.run?.which === 'menu' && Sound.music && !calmMotion.matches ? beatPulse({ bpm: MENU_SONG.bpm / 2, first: 0 }, Sound.position()) ** 2 : 0;   // the sun moves with the tune
    if (!this.on) { R.look(0, 0, f.cell, f.left, f.base); R.background(t, beat, t * 2); R.ground(t * 2 % 6); return; }
    R.look(r.x, 0, f.cell, f.left, f.base);
    R.background(t, beat, this.shift + r.x); R.objects(this.cols, { time: t }); R.ground(); R.cube(r.x, r.y, r.angle);
  }
};

/* ---------- Main loop ---------- */
let lastTime = 0;
function loop(now) {
  requestAnimationFrame(loop);   // first, so that one bad frame cannot stop the game
  const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000)); lastTime = now;
  Sound.tick(); BeatBox.frame();
  if (App.screen === 'play') { Play.update(dt); if (App.screen === 'play') Play.draw(); }
  else if (App.screen === 'edit') Editor.frame();
  else if (App.screen === 'tune') TuneBox.frame();
  else { if (!calmMotion.matches) Demo.update(dt); Demo.draw(); }
}

/* ---------- Wiring ---------- */
function wire() {
  const view = $('view'), click = (id, f) => { $(id).onclick = f; };
  const wake = () => { Sound.unlock(); if (!App.dialogOpen()) App.hum(); };
  addEventListener('pointerdown', wake, true); addEventListener('keydown', wake, true); addEventListener('pointerup', wake, true);
  addEventListener('click', e => { const b = e.target.closest?.('button'); if (b && !b.matches('#e-undo, #e-redo, #e-music, #tweak button, #selbar button, #m-kin, #m-off, #g-tap, #tabs button, #pathbar button, #t-play, #t-undo, #t-redo')) Sound.fx('tap'); });

  view.addEventListener('pointerdown', e => {
    if (App.screen === 'play') { if (e.pointerType !== 'mouse') Swipe.down(e); return; }
    if (App.screen === 'edit') { document.activeElement?.blur(); try { view.setPointerCapture(e.pointerId); } catch (x) { /* synthetic event */ } Editor.down(e); }
  });
  view.addEventListener('pointermove', e => { if (App.screen === 'play') Swipe.move(e); else if (App.screen === 'edit') Editor.move(e); });
  for (const type of ['pointerup', 'pointercancel']) view.addEventListener(type, e => { if (App.screen === 'play') Swipe.up(e); else if (App.screen === 'edit') Editor.up(e, type === 'pointercancel'); });
  view.addEventListener('pointerleave', () => { Editor.hover = null; Editor.dirty = true; });
  view.addEventListener('wheel', e => { if (App.screen === 'edit') Editor.wheel(e); }, { passive: false });
  view.addEventListener('contextmenu', e => e.preventDefault());
  view.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

  const arrow = k => k === 'ArrowUp' ? 'up' : k === 'ArrowDown' ? 'down' : k === 'ArrowRight' ? 'right' : null;
  addEventListener('keydown', e => {
    if (App.dialogOpen()) return;
    const typing = /^(TEXTAREA|SELECT)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && /^(text|number)$/.test(e.target.type));
    if (typing) return;
    if (App.screen === 'play') {
      const dir = arrow(e.key);
      if (dir) { e.preventDefault(); if (!e.repeat) { App.held[dir] = true; App.controls.press(dir); } }
      else if (e.key === 'Escape' || e.key.toLowerCase() === 'p') { e.preventDefault(); Play.job.where === 'test' && (e.key === 'Escape' || Play.job.record) ? Play.leave() : Play.pause(); }
      else if (Play.job.where === 'test') { const k = e.key.toLowerCase(); if (k === 'q') Play.hop(-1); else if (k === 'e') Play.hop(1); else if (k === 't') Play.pickShot(); }
    } else if (App.screen === 'edit') { if (e.key === ' ') { Editor.space = true; if (e.target.tagName !== 'BUTTON') e.preventDefault(); } Editor.key(e); }
    else if (App.screen === 'tune') TuneBox.key(e);
    else if (App.screen === 'select') {
      if (e.key === 'ArrowLeft') { e.preventDefault(); App.goCard(App.card - 1); } else if (e.key === 'ArrowRight') { e.preventDefault(); App.goCard(App.card + 1); }
      else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') App.playMain(App.card); else if (e.key === 'Escape') App.show('menu');
    } else if ((App.screen === 'mine' || App.screen === 'online') && e.key === 'Escape') App.show('menu');
    else if (App.screen === 'menu' && e.key === 'Enter' && e.target.tagName !== 'BUTTON') App.show('select');
  });
  addEventListener('keyup', e => {
    if (e.key === ' ') Editor.space = false;
    const dir = arrow(e.key), c = App.controls;
    if (!dir || !App.held[dir]) return;
    App.held[dir] = false;
    if (dir === 'right') { if (App.screen === 'play') c.releaseRight(1 / 60); return; }
    if (App.screen !== 'play' || c.dir !== dir) return;
    const other = dir === 'up' ? 'down' : 'up';
    if (App.held[other]) c.fallBack(other); else c.release(1 / 60);
  });

  click('btn-play', () => App.show('select')); click('btn-editor', () => App.show('mine')); click('btn-settings', () => App.openSettings());
  for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => App.show(b.dataset.go);
  if (!document.fullscreenEnabled) $('btn-full').hidden = true;
  click('btn-full', () => { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); p?.catch?.(() => App.toast('Full screen is not available here.')); });
  click('prev', () => App.goCard(App.card - 1)); click('next', () => App.goCard(App.card + 1));
  let settle; $('cards').addEventListener('scroll', () => { clearTimeout(settle); settle = setTimeout(() => { const b = $('cards'), i = Math.round(b.scrollLeft / Math.max(1, b.clientWidth + 24)); if (App.screen === 'select' && i !== App.card) { App.card = clamp(i, 0, MAIN_LEVELS.length - 1); App.cardUi(); } }, 90); });
  click('btn-online', () => App.show('online')); click('btn-music', () => TuneBox.open('menu')); TuneBox.wire(); click('o-refresh', () => App.fetchOnline(true)); $('btn-online').hidden = !Online.possible;
  click('btn-new', () => App.newLevel()); click('btn-import', () => App.importLevel());

  click('e-back', () => { Editor.close(); App.show('mine'); }); click('e-name', () => App.levelSettings()); click('e-undo', () => Editor.undo()); click('e-redo', () => Editor.redo());
  click('e-share', () => App.shareLevel(Editor.level())); click('e-test', () => App.testLevel()); click('e-music', () => Editor.playMusic(!Editor.playing)); click('e-in', () => Editor.zoom(1.3)); click('e-out', () => Editor.zoom(1 / 1.3));
  for (const b of $('tools').children) b.onclick = () => Editor.setTool(b.dataset.tool);
  for (const b of $('selbar').querySelectorAll('button')) b.onclick = () => Editor.selection(b.dataset.sel);
  const tweaks = { left: () => Editor.spin(-1), right: () => Editor.spin(1), trash: () => Editor.selection('trash'), w: () => Editor.step(0, 1), a: () => Editor.step(-1, 0), s: () => Editor.step(0, -1), d: () => Editor.step(1, 0) };
  for (const b of $('tweak').children) b.onclick = tweaks[b.dataset.do];
  const pos = $('e-pos'); pos.oninput = () => { Editor.scrubbing = true; Editor.view.x = +pos.value - 2; Editor.clampView(); Editor.scrubbing = false; };
  // colours and movement of what is selected
  for (const [i, k] of ['h', 's', 'v'].entries()) { const r = $('k-' + k); r.oninput = () => Editor.setHsv(i, i ? r.value / 100 : +r.value); r.onchange = () => Editor.commit(); }
  for (const c of ['ff1f3d', 'ff6a1f', 'ffc21f', '8fe03a', '12b886', '14c8e8', '2f6bff', '7a2bff', 'c03bff', 'ff4fb0', 'a0522d', 'f2f2f7', '8a8a9a', '2b2b3a', '0a0a12']) {
    const b = el('button'); b.type = 'button'; b.dataset.c = c; b.style.background = '#' + c; b.setAttribute('aria-label', 'Colour #' + c); b.onclick = () => { Editor.commit(); Editor.tune({ c }); }; $('swatches').append(b);
  }
  click('m-color', () => { $('picker').hidden = !$('picker').hidden; }); click('k-done', () => { $('picker').hidden = true; });
  EASES.forEach(([name], i) => $('m-ease').append(new Option(name, i)));
  $('m-ease').onchange = e => { Editor.tune({ f: +e.target.value }); e.target.blur(); Sound.fx('select'); };
  click('m-cont', () => Editor.tune({ c: motion(Editor.tuned().first.m).c ? 0 : 1 }));
  Editor.buildPanels();
  click('m-kin', () => Editor.pickFamily()); click('m-off', () => Editor.dropMotion());
  click('p-pause', () => Play.pause()); click('p-stop', () => Play.leave()); click('p-shot', () => Play.pickShot()); click('p-prev', () => { Play.hop(-1); $('view').focus({ preventScroll: true }); }); click('p-next', () => { Play.hop(1); $('view').focus({ preventScroll: true }); });

  addEventListener('resize', () => { App.R.resize(); Editor.dirty = true; if (App.screen === 'select') App.goCard(App.card, 'instant'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (Play.job?.where !== 'test') Play.pause(); Editor.playMusic(false); if (TuneBox.playing) TuneBox.play(false); if (Editor.saveTimer) Editor.save(); if (App.screen === 'play' || Sound.run?.which === 'menu') Sound.stop(0.05); } else App.hum(); });
  addEventListener('blur', () => { App.held.up = App.held.down = App.held.right = false; App.controls.release(0); App.controls.releaseRight(0); Swipe.clear(); if (Play.job?.where !== 'test') Play.pause(); });
  addEventListener('pagehide', () => { if (Editor.saveTimer) Editor.save(); });
}

function start(saved) {
  Store.load(); Online.load(); App.R = new Renderer($('view')); App.applySettings(); wire(); App.findSaver();
  Store.onChange = () => { if (App.screen === 'mine' && !App.dialogOpen()) App.drawList(); if (App.screen === 'select') App.drawCards(); };
  App.show('menu');
  if (saved?.screen === 'edit' && Store.levels[saved.id]) App.edit(saved.id); else if (saved?.screen === 'mine' || saved?.screen === 'select') App.show(saved.screen);
  document.fonts?.ready.then(() => { Editor.dirty = true; });
  requestAnimationFrame(loop);
  Store.connect(id => id === Editor.id);
}
window.claude?.hot?.snapshot?.(() => ({ screen: App.screen === 'play' ? (Play.job.where === 'test' ? 'edit' : Play.job.where === 'mine' ? 'mine' : 'select') : App.screen, id: Editor.id }));
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
