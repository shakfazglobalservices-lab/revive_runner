// Ready screen behaviour: side menus, daily reward, missions, and the glowing platform the runner stands on.
(() => {
  const el = id => document.getElementById(id);
  const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const drawer = el('drawer');
  const TITLES = { runner: 'Runner', gems: 'Gems', store: 'Store', friends: 'Friends', arena: 'Arena', achievements: 'Achievements', settings: 'Settings', missions: 'Missions', daily: 'Daily Reward', setup: 'Race setup' };
  const LEFT = ['runner', 'gems', 'store', 'friends', 'daily'];

  // --- daily reward and missions (kept in profile.stats so cloud save carries them) ---
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dayNumber = key => key ? Math.round(Date.parse(key + 'T00:00:00Z') / 864e5) : 0;
  const MISSIONS = [
    { id: 'races', name: 'Finish 3 races', stat: 'races', goal: 3, reward: 100 },
    { id: 'wins', name: 'Win a race', stat: 'wins', goal: 1, reward: 150 },
    { id: 'gems', name: 'Collect 100 gems', stat: 'gems', goal: 100, reward: 100 }
  ];
  function missions() {
    let m = profile.stats.missions;
    if (m?.day !== today()) { // progress is counted from where your totals stood at the start of the day
      m = profile.stats.missions = { day: today(), base: Object.fromEntries(MISSIONS.map(q => [q.stat, profile.stats[q.stat] || 0])), claimed: [] };
      save();
    }
    return MISSIONS.map(q => ({ ...q, have: Math.max(0, Math.min(q.goal, (profile.stats[q.stat] || 0) - (m.base[q.stat] || 0))), claimed: m.claimed.includes(q.id) }));
  }
  function daily() {
    const d = profile.stats.daily || { day: '', streak: 0 }, gap = dayNumber(today()) - dayNumber(d.day);
    const claimed = !!d.day && gap <= 0; // a device clock set back does not pay again
    const streak = claimed ? d.streak : gap === 1 ? d.streak + 1 : 1;
    return { claimed, streak, amount: 50 + 25 * Math.min(4, streak - 1) };
  }
  function award(amount) { profile.wallet += amount; profile.total += amount; save(); wear(); }

  function fill(name) {
    if (name === 'daily') {
      const d = daily();
      el('daily-amount').textContent = `◆ ${d.amount}`;
      el('daily-note').textContent = d.claimed ? `Claimed. Day ${d.streak} of your streak. Come back tomorrow.` : `Day ${d.streak} of your streak. Play daily for up to ◆150.`;
      el('daily-claim').disabled = d.claimed; el('daily-claim').textContent = d.claimed ? 'Claimed today' : 'Claim reward';
    }
    if (name === 'missions') el('mission-list').replaceChildren(...missions().map(q => {
      const row = make('div', 'task' + (q.claimed ? ' done' : '')), bar = make('span', 'meter'), done = make('i');
      done.style.width = q.have / q.goal * 100 + '%'; bar.append(done);
      row.append(make('b', '', q.name), make('small', '', `${q.have} / ${q.goal} · ◆${q.reward}`), bar);
      if (q.claimed) row.append(make('em', '', '✓'));
      else {
        const b = make('button', q.have >= q.goal ? 'ready' : '', q.have >= q.goal ? 'Claim' : 'Locked'); b.type = 'button'; b.disabled = q.have < q.goal;
        b.onclick = () => { if (profile.stats.missions.claimed.includes(q.id)) return; profile.stats.missions.claimed.push(q.id); award(q.reward); fill('missions'); refresh(); };
        row.append(b);
      }
      return row;
    }));
    if (name === 'achievements') el('ach-list').replaceChildren(...ACHIEVEMENTS.map(([title, how, done]) => {
      const ok = done(profile.stats), row = make('div', 'task' + (ok ? ' done' : ''));
      row.append(make('b', '', title), make('small', '', how), make('em', '', ok ? '✓' : ''));
      return row;
    }));
    if (name === 'gems') el('wallet-line').textContent = `◆ ${profile.wallet}`;
    if (name === 'arena' || name === 'gems') updateArenaButton();
  }
  function open(name) {
    fill(name);
    drawer.querySelectorAll('section').forEach(s => s.classList.toggle('on', s.dataset.drawer === name));
    el('drawer-title').textContent = TITLES[name];
    el('drawer-icon').src = `ui/${name === 'setup' ? 'runner' : name}.webp`;
    drawer.classList.toggle('from-left', LEFT.includes(name));
    drawer.hidden = false; el('drawer-close').focus({ preventScroll: true });
  }
  const close = () => { drawer.hidden = true; };

  el('panel').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) { if (e.target === drawer) close(); return; }
    if (b.dataset.open) open(b.dataset.open);
    else if (b.dataset.go) open(b.dataset.go);
    else if (b.dataset.click) { close(); el(b.dataset.click).click(); }
    else if (['open', 'openStore', 'openArena', 'openLayout', 'openProfile', 'friends'].includes(b.id)) close(); // these leave for another screen
    refresh();
  });
  el('drawer-close').onclick = close;
  addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  el('show-androids').onclick = () => { close(); el('tierchip')?.click(); };
  el('show-friends').onclick = () => { close(); el('openProfile').click(); document.querySelector('#profile [aria-controls=tab-friends]').click(); };
  el('mecard').onclick = () => el('openProfile').click();
  el('daily-claim').onclick = () => {
    const d = daily(); if (d.claimed) return;
    profile.stats.daily = { day: today(), streak: d.streak }; award(d.amount); fill('daily'); refresh();
  };

  // Results and hints show for a while, then get out of the way
  const msg = el('msg'); let quiet = 0;
  const speak = () => { msg.classList.remove('quiet'); clearTimeout(quiet); quiet = setTimeout(() => msg.classList.add('quiet'), 9000); };
  new MutationObserver(speak).observe(msg, { childList: true, characterData: true, subtree: true }); speak();

  let shown = '';
  function refresh() {
    if (el('panel').hidden) { close(); return; }
    const pressed = q => document.querySelector(`${q} [aria-pressed=true]`)?.textContent || '';
    const summary = `${pressed('#level')} · ${pressed('#race-length')} · ${el('vs').textContent.replace('Rival: ', '')}`;
    const d = daily(), ready = missions().some(q => q.have >= q.goal && !q.claimed), tier = window.RunnerModel?.tierFor(rank()) || 0;
    const key = [summary, d.claimed, ready, tier].join('|');
    if (key === shown) return;
    shown = key;
    el('setup-summary').textContent = summary;
    el('daily-caption').textContent = d.claimed ? 'Come back tomorrow' : 'Claim your reward';
    document.querySelector('.daily em').hidden = d.claimed;
    document.querySelector('[data-open=missions] em').hidden = !ready;
    el('pavatar').src = `models/thumb-${tier + 1}.jpg`;
  }
  setInterval(refresh, 400); refresh();

  // --- the ready-screen stage: open space behind, a metal deck, and the platform your runner stands on ---
  const root = new B.TransformNode('pedestal', scene);
  const own = m => { m.parent = root; m.isPickable = false; return m; };
  const flat = (name, texture) => { const m = new B.StandardMaterial(name, scene); m.disableLighting = true; m.emissiveTexture = texture; m.diffuseColor = B.Color3.Black(); m.specularColor = B.Color3.Black(); m.fogEnabled = false; return m; };
  const art = (name, w, h, paint) => { const t = new B.DynamicTexture(name, { width: w, height: h }, scene, false); paint(t.getContext(), w, h); t.update(); return t; };
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  const sky = art('stage-sky', 1600, 900, (c, w, h) => {
    const radial = (x, y, r, inner, outer) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, inner); g.addColorStop(1, outer); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
    const back = c.createLinearGradient(0, 0, 0, h); back.addColorStop(0, '#040722'); back.addColorStop(.6, '#10206a'); back.addColorStop(1, '#1b3f9e'); c.fillStyle = back; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 34; i++) { const t = i / 34; radial(820 + t * 700 + rnd() * 120, 420 - t * 380 + rnd() * 110, 60 + rnd() * 130, i % 3 ? '#7b2fd833' : '#c24bff30', '#00000000'); }
    for (let i = 0; i < 520; i++) { c.fillStyle = `rgba(215,235,255,${.25 + rnd() * .75})`; c.beginPath(); c.arc(rnd() * w, rnd() * h, rnd() < .04 ? 2.6 : .9, 0, 7); c.fill(); }
    const planet = (x, y, r, light, mid, dark, halo) => {
      radial(x, y, r * 1.16, halo, '#00000000');
      c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip();
      const g = c.createRadialGradient(x - r * .35, y - r * .5, r * .1, x, y, r * 1.1); g.addColorStop(0, light); g.addColorStop(.55, mid); g.addColorStop(1, dark); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
      for (let i = 0; i < 46; i++) { c.fillStyle = `rgba(200,230,255,${rnd() * .07})`; c.beginPath(); c.ellipse(x + (rnd() - .5) * r * 2, y + (rnd() - .5) * r * 2, r * (.08 + rnd() * .3), r * (.02 + rnd() * .06), -.35, 0, 7); c.fill(); }
      c.restore();
    };
    planet(440, 640, 430, '#8fd4ff', '#1d5cc4', '#050c30', '#3fa8ff66');
    const ring = from => { c.save(); c.translate(1245, 330); c.rotate(-.24); c.lineWidth = 9; for (const [rx, col] of [[235, '#b98cff99'], [212, '#e2c8ff77'], [262, '#8a5cff55']]) { c.strokeStyle = col; c.beginPath(); c.ellipse(0, 0, rx, rx * .23, 0, from, from + Math.PI); c.stroke(); } c.restore(); };
    ring(Math.PI); planet(1245, 330, 135, '#d9a8ff', '#6a35b8', '#150a3c', '#a45cff55'); ring(0);
    planet(1120, 610, 62, '#b7c6ff', '#4654b0', '#0d1140', '#6f7cff44');
    for (let i = 0; i < 26; i++) { // drifting rocks
      const x = rnd() * w, y = rnd() * h * .78, r = 5 + rnd() * rnd() * 34;
      if (x > 600 && x < 1000) continue;
      c.fillStyle = '#1a1d45'; c.strokeStyle = '#6d74c9'; c.lineWidth = 1.5; c.beginPath();
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, d = r * (.65 + rnd() * .5); c[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d); }
      c.closePath(); c.fill(); c.stroke();
    }
  });
  const backdrop = own(B.MeshBuilder.CreatePlane('stage-backdrop', { width: 17.5, height: 9.8 }, scene));
  backdrop.position.set(0, 3.1, 6.5); backdrop.material = flat('stage-sky', sky);

  const deck = art('stage-deck', 1024, 512, (c, w, h) => {
    c.fillStyle = '#111a46'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#2b3c86'; c.lineWidth = 3;
    for (let x = -600; x <= w + 600; x += 128) { c.beginPath(); c.moveTo(w / 2 + (x - w / 2) * .5, 0); c.lineTo(x, h); c.stroke(); }
    for (let y = 0; y < h; y += 74) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    c.fillStyle = '#2ee6ff'; for (let i = 0; i < 22; i++) c.fillRect(rnd() * w, Math.floor(rnd() * 7) * 74 - 3, 40 + rnd() * 70, 5);
    c.fillStyle = '#b05cff'; for (let i = 0; i < 10; i++) c.fillRect(rnd() * w, Math.floor(rnd() * 7) * 74 - 3, 30 + rnd() * 50, 5);
    c.fillStyle = '#4fd6ff'; c.fillRect(0, 0, w, 7);
  });
  const floor = own(B.MeshBuilder.CreateGround('stage-floor', { width: 17.5, height: 11 }, scene));
  floor.position.set(0, .02, 1); floor.material = flat('stage-deck', deck);

  const disc = (d, h, y, color, glow) => { const c = own(B.MeshBuilder.CreateCylinder('plinth', { diameter: d, height: h, tessellation: 56 }, scene)); c.position.y = y; c.material = mat(color, glow); return c; };
  const hoop = (d, t, y, color) => { const r = own(B.MeshBuilder.CreateTorus('plinth-ring', { diameter: d, thickness: t, tessellation: 72 }, scene)); r.position.y = y; r.material = mat(color, 1); return r; };
  disc(3.1, .1, .07, '#1c2754', .25); disc(2.45, .1, .16, '#2f3f78', .3); disc(1.7, .06, .235, '#14205a', .5);
  hoop(3.12, .045, .11, '#3a7bff'); hoop(2.47, .05, .21, '#2ee6ff'); hoop(1.72, .035, .265, '#9fefff');
  const beam = own(B.MeshBuilder.CreateCylinder('plinth-beam', { diameter: 1.6, height: 1, tessellation: 56, cap: B.Mesh.NO_CAP }, scene));
  const fade = art('plinth-fade', 4, 64, (c) => { const g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, '#000'); g.addColorStop(1, '#999'); c.fillStyle = g; c.fillRect(0, 0, 4, 64); });
  fade.getAlphaFromRGB = true;
  const glow = new B.StandardMaterial('plinth-glow', scene); glow.emissiveColor = B.Color3.FromHexString('#2aa8ff'); glow.disableLighting = true; glow.backFaceCulling = false; glow.opacityTexture = fade;
  beam.material = glow; beam.position.y = .77;
  root.setEnabled(false);
  window.Pedestal = { update(show, x, clock) { root.setEnabled(show); if (show) { root.position.x = x; glow.alpha = .4 + Math.sin(clock * 2) * .1; } } };
})();
