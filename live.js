// Live races for 2 to 4 players over Supabase Realtime. Nothing is stored in the database:
// presence says who is in the room, and short broadcast messages say where each runner is.
(() => {
  const el = id => document.getElementById(id);
  const MAX = 4, RATE = 200; // ms between position messages; kept low to stay inside the free plan
  const COLOURS = ['#ff9b2e', '#ff4ad2', '#7dff4a'];
  const me = Math.random().toString(36).slice(2, 10), since = Date.now();
  const slots = [rival]; // the runners used to draw the other players
  const others = new Map(); // key -> { name, runner, dot, target, done }
  let channel = null, code = '', people = [], racing = false, mine = null, startedAt = 0, finishedAt = 0, sender = 0;

  const say = text => { el('lmsg').textContent = text; };
  const num = (v, low, high) => Number.isFinite(v) ? Math.max(low, Math.min(high, v)) : low;
  const send = (event, payload = {}) => channel?.send({ type: 'broadcast', event, payload: { ...payload, from: me } });
  const host = () => people[0]?.key;

  function slot(i) {
    if (!slots[i]) {
      const r = makeRunner(COLOURS[i], [1.15, .35, 1.95][i]);
      reset(r); dress(r); runners.push(r); slots[i] = r;
    }
    return slots[i];
  }
  // Give everyone else in the room a runner, a colour and a dot on the progress bar
  function seat() {
    const keys = people.map(p => p.key).filter(k => k !== me);
    for (const [key, o] of others) if (!keys.includes(key)) {
      if (racing && o.done === null) { o.left = true; o.runner.away = true; continue; }
      o.dot.remove(); others.delete(key);
    }
    for (const key of keys) {
      const p = people.find(p => p.key === key);
      if (!others.has(key)) {
        const used = new Set([...others.values()].map(o => o.i)), i = [0, 1, 2].find(n => !used.has(n));
        if (i === undefined) continue;
        const dot = i ? document.createElement('i') : el('foe');
        if (i) { dot.className = 'extra'; dot.style.background = COLOURS[i]; el('bar').insertBefore(dot, el('me')); }
        const runner = slot(i);
        reset(runner); runner.remote = false;
        others.set(key, { i, runner, dot: i ? dot : { remove() {} }, target: null, done: null });
      }
      others.get(key).name = p.name;
      others.get(key).runner.tier = p.tier;
    }
    const busy = new Set([...others.values()].filter(o => !o.left).map(o => o.runner));
    slots.forEach(r => { r.away = !busy.has(r); });
  }
  function list() {
    el('lroom').hidden = !channel; el('lpick').hidden = !!channel;
    el('lshow').textContent = code;
    el('llist').replaceChildren(...people.map(p => {
      const li = document.createElement('li'), o = others.get(p.key);
      li.style.color = p.key === me ? '#2ee6ff' : o ? COLOURS[o.i] : '';
      li.textContent = `${p.name}${p.key === me ? ' (you)' : ''}${p.key === host() ? ' · host' : ''}${p.racing && !racing ? ' · racing' : ''}`;
      return li;
    }));
    el('lshare').hidden = !channel;
    el('lleave').textContent = channel ? 'Leave room' : 'Back';
    const ready = people.filter(p => !p.racing).length;
    el('lstart').hidden = !channel || host() !== me || racing;
    el('lstart').disabled = ready < 2;
    el('lstart').textContent = finishedAt ? 'Race again' : 'Start race';
    document.querySelectorAll('#live-race-length button').forEach(b => { b.disabled = host() !== me || racing; b.setAttribute('aria-pressed', (+b.dataset.len || 0) === (+selectedRaceLength || 0)); });
    if (channel && !finishedAt && !racing) say(people.length < 2 ? 'Share this code. Waiting for a friend…' : host() === me ? 'Start when everyone is in.' : 'Waiting for the host to start…');
  }

  const track = () => channel?.track({ name: profile.name || 'Runner ' + me.slice(0, 3).toUpperCase(), since, racing, tier: window.RunnerModel?.tierFor(rank()) || 0 });

  function join(wanted) {
    const db = window.cloudDb;
    if (!db) return say('Live races need an internet connection. Reload and try again.');
    code = wanted; say('Connecting…');
    const room = db.channel('rr-room-' + code, { config: { broadcast: { self: false }, presence: { key: me } } });
    channel = room;
    room.on('presence', { event: 'sync' }, () => {
      if (channel !== room) return;
      people = Object.entries(room.presenceState())
        .map(([key, metas]) => ({ key, ...metas[metas.length - 1] }))
        .map(p => ({ key: p.key, name: String(p.name || 'Runner').slice(0, 14), since: num(p.since, 0, 9e15), racing: !!p.racing, tier: Math.round(num(p.tier, 0, 2)) }))
        .sort((a, b) => a.since - b.since || a.key.localeCompare(b.key));
      if (people.findIndex(p => p.key === me) >= MAX) { leave(); return say('That room is full.'); }
      people = people.slice(0, MAX);
      seat(); list(); results();
    });
    room.on('broadcast', { event: 'start' }, ({ payload }) => {
      if (payload.from === host() && Array.isArray(payload.ids) && payload.ids.includes(me) && valid(payload.race)) begin(payload.ids, payload.race);
    });
    room.on('broadcast', { event: 'p' }, ({ payload: s }) => {
      const o = others.get(s.from);
      if (!o || !racing && !finishedAt) return;
      o.target = { fx: Array.isArray(s.x) ? FX.ids.filter(id => s.x.includes(id)) : [], d: num(s.d, 0, raceLength), y: num(s.y, -5, 12), v: num(s.v, 0, 60), slide: !!s.s, air: !!s.a, stun: !!s.t, boost: !!s.b, shield: !!s.h, under: !!s.u, at: performance.now() };
    });
    room.on('broadcast', { event: 'done' }, ({ payload: s }) => {
      const o = others.get(s.from);
      if (!o) return;
      o.done = num(s.time, 1, 999); o.runner.fx = {}; o.runner.done = o.done; o.runner.d = raceLength; o.runner.y = 0;
      results();
    });
    room.on('broadcast', { event: 'slow' }, ({ payload }) => {
      if (state !== 'race' || !others.has(payload.from)) return;
      player.slow = num(payload.secs, 1, 11); tone(900, 120, .7, 'sine', .14);
    });
    room.subscribe(status => {
      if (channel !== room) return;
      if (status === 'SUBSCRIBED') { track(); list(); }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') say('Could not reach the room. Check your connection.');
    });
    list();
  }

  // Everyone races the host's difficulty, distance and track layout
  const valid = r => !!r && Object.hasOwn(LEVELS, r.level) && RACE_LENGTHS.includes(r.length) && r.seed >= 0 && r.seed < 1;

  function begin(ids, race) {
    racing = true; finishedAt = 0; mine = null;
    for (const [key, o] of others) {
      o.done = null; o.target = null; o.left = false;
      reset(o.runner); o.runner.remote = ids.includes(key); o.runner.away = !ids.includes(key);
      o.runner.root.getChildMeshes(false).forEach(m => { m.visibility = 1; });
    }
    shared = race; start(); shared = null;
    el('live').hidden = true; startedAt = 0;
    track();
    clearInterval(sender);
    sender = setInterval(() => {
      if (state !== 'race') return;
      send('p', { d: +player.d.toFixed(1), y: +player.y.toFixed(2), v: +(speedOf(player, 1) * (player.slow ? SLOW : 1)).toFixed(1),
        x: Object.keys(player.fx), s: player.slide > 0, a: player.vy !== 0, t: player.stun > 0, b: player.boost > 0, h: player.shield > 0, u: !!player.under });
    }, RATE);
  }

  // Move the other runners between messages
  function tick(dt) {
    if (state === 'race' && !startedAt) startedAt = performance.now();
    for (const o of others.values()) {
      const r = o.runner, t = o.target;
      r.slow = Math.max(0, r.slow - dt);
      if (!t || o.done !== null) continue;
      const age = Math.min(.6, (performance.now() - t.at) / 1000), guess = Math.min(raceLength, t.d + t.v * age);
      r.d += t.v * dt; r.d += (guess - r.d) * Math.min(1, dt * 6);
      r.y += (t.y - r.y) * Math.min(1, dt * 14);
      r.vy = t.air ? 1 : 0; r.slide = t.slide ? 1 : 0; r.stun = t.stun ? 1 : 0;
      if (t.fx.includes('portalCore') && !r.fx.portalCore) r.portal = { from: r.d + 4, to: r.d + 4, jumped: false };
      r.fx = Object.fromEntries(t.fx.map(id => [id, 1]));
      r.boost = t.boost ? 1 : 0; r.shield = t.shield ? 1 : 0; r.under = t.under ? shortcuts[0] : null;
      for (const h of hazards) if (h.type === 'crate' && h.active && h.back.isEnabled() && r.d > h.d) h.back.setEnabled(false);
    }
    for (const o of others.values()) if (o.i) { o.dot.style.left = Math.min(100, o.runner.d / raceLength * 100) + '%'; o.dot.style.marginLeft = '-6px'; o.dot.hidden = !!o.left; }
  }

  function finished() {
    mine = (performance.now() - startedAt) / 1000; finishedAt = Date.now(); racing = false;
    clearInterval(sender);
    send('done', { time: +mine.toFixed(2) });
    track();
    el('panel').hidden = true; el('live').hidden = false;
    list(); results();
  }
  function results() {
    if (!finishedAt) return;
    const table = [{ name: 'You', time: mine }, ...[...others.values()].filter(o => o.runner.remote).map(o => ({ name: o.name, time: o.done, left: o.left }))]
      .sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9));
    say(table.map((r, i) => `${i + 1}. ${r.name}: ${r.time !== null ? r.time.toFixed(1) + 's' : r.left ? 'left' : 'still running…'}`).join('\n'));
    el('lmsg').style.whiteSpace = 'pre-line';
  }

  function leave() {
    clearInterval(sender);
    if (channel) window.cloudDb.removeChannel(channel);
    channel = null; code = ''; people = []; racing = false; finishedAt = 0;
    for (const o of others.values()) o.dot.remove();
    others.clear();
    slots.forEach((r, i) => { reset(r); r.remote = false; r.away = i > 0; });
    if (state === 'count' || state === 'race' || state === 'paused') { state = 'menu'; el('count').textContent = ''; }
    reset(player); showRival(); list();
  }
  function close() {
    leave(); net.active = false;
    el('live').hidden = true; el('panel').hidden = false;
  }
  function open() {
    net.active = true; el('panel').hidden = true; el('live').hidden = false;
    slots.forEach(r => { r.away = true; });
    el('lmsg').style.whiteSpace = ''; say('Create a room, or type a friend’s code.'); list();
  }

  const newCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  function quitRace() {
    clearInterval(sender); racing = false; finishedAt = 0; state = 'menu'; el('count').textContent = '';
    autoUntil = 0; el('pause-screen').hidden = true; el('race-tools').hidden = true;
    reset(player); showRival(); for (const o of others.values()) { reset(o.runner); o.done = null; o.target = null; o.left = false; }
    track(); el('panel').hidden = true; el('live').hidden = false; list(); say('Race ended. The room is ready for another race.');
  }
  net = { active: false, foes: () => [...others.values()].filter(o => o.runner.remote && !o.left).map(o => o.runner), tick, finished, quitRace, slow: secs => send('slow', { secs }) };
  el('friends').onclick = () => { open(); };
  el('lcreate').onclick = () => join(newCode());
  el('ljoin').onclick = () => {
    const wanted = el('lcode').value.trim().toUpperCase();
    /^[A-Z0-9]{4}$/.test(wanted) ? join(wanted) : say('A room code has 4 letters or numbers.');
  };
  for (const button of document.querySelectorAll('#live-race-length button')) button.onclick = () => {
    if (host() !== me || racing) return;
    selectedRaceLength = +button.dataset.len || 0; window.selectedRaceLength = selectedRaceLength;
    document.querySelectorAll('#live-race-length button').forEach(b => b.setAttribute('aria-pressed', b === button)); list();
  };
  el('lstart').onclick = () => {
    const ids = people.filter(p => !p.racing).map(p => p.key);
    if (ids.length < 2) return;
    const race = { level, length: selectedRaceLength && RACE_LENGTHS.includes(+selectedRaceLength) ? +selectedRaceLength : RACE_LENGTHS[Math.floor(Math.random() * RACE_LENGTHS.length)], seed: Math.random(), track: window.Tracks.choose() };
    send('start', { ids, race }); begin(ids, race);
  };
  el('lleave').onclick = () => channel ? (leave(), el('lmsg').style.whiteSpace = '', say('You left the room.')) : close();
  el('lshare').onclick = async () => {
    const link = location.origin + location.pathname + '?room=' + code;
    try {
      if (navigator.share) await navigator.share({ title: 'Revived Runner', text: `Race me! Room ${code}`, url: link });
      else { await navigator.clipboard.writeText(link); say('Invite link copied.'); }
    } catch {}
  };
  // An invite link opens straight into the room
  const invited = new URLSearchParams(location.search).get('room')?.toUpperCase();
  if (invited && /^[A-Z0-9]{4}$/.test(invited)) { open(); join(invited); }
})();
