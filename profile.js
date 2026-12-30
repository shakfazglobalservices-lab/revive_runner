// Player profile: race stats, best times, friends, achievements, and the movable control layout.
const LEVEL_NAMES = { easy: 'Easy', normal: 'Normal', hard: 'Hard', veryhard: 'Very hard', superhard: 'Super hard', impossible: 'Impossible' };
const PADS = ['bs', 'bp', 'bm', 'bj', 'bc'];
const PAD_NAMES = { bs: 'Slide', bp: 'Power', bm: 'Smash', bj: 'Jump', bc: 'Slow' };

profile.stats = Object.assign({ races: 0, wins: 0, podiums: 0, liveRaces: 0, liveWins: 0, bestPlace: 0, streak: 0, bestStreak: 0, gems: 0, artifactsUsed: 0, arenaRuns: 0 }, profile.stats || {});
profile.friends = Array.isArray(profile.friends) ? profile.friends : [];
profile.layout = profile.layout && typeof profile.layout === 'object' ? profile.layout : {};
profile.since = profile.since || Date.now();

function recordRace({ live, won, place, field }) {
  const s = profile.stats;
  s.races++; if (won) s.wins++; if (place <= 3) s.podiums++;
  s.streak = won ? s.streak + 1 : 0; s.bestStreak = Math.max(s.bestStreak, s.streak);
  s.gems += collected || 0; s.artifactsUsed += player.artifactUsed?.size || 0;
  if (live) {
    s.liveRaces++; if (won) s.liveWins++;
    s.bestPlace = s.bestPlace ? Math.min(s.bestPlace, place) : place;
    s.lastLive = { place, field, at: Date.now() };
  }
  window.updateArenaButton?.();
}

const fmt = t => t ? `${(+t).toFixed(1)}s` : '—';
const bestOf = (lvl, len) => { try { return +localStorage.getItem(bestKey(lvl, len)) || 0; } catch { return 0; } };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const ACHIEVEMENTS = [
  ['First steps', 'Finish a race', s => s.races >= 1],
  ['Winner', 'Win 10 races', s => s.wins >= 10],
  ['Unstoppable', 'Win 5 in a row', s => s.bestStreak >= 5],
  ['Live wire', 'Win a live race', s => s.liveWins >= 1],
  ['Gem hoarder', 'Collect 5,000 gems', s => s.gems >= 5000],
  ['Tech runner', 'Fire 25 artifacts', s => s.artifactsUsed >= 25],
  ['Impossible', 'Beat Impossible', () => RACE_LENGTHS.some(len => bestOf('impossible', len))],
  ['Social', 'Add 3 friends', () => profile.friends.length >= 3]
];

function renderProfile() {
  const s = profile.stats, i = rank(), next = RANKS[i + 1];
  $('prof-name').textContent = profile.name || 'Runner';
  $('prof-rank').textContent = `Rank ${i + 1} · ${RANKS[i][1]}`;
  $('prof-badge').textContent = i + 1;
  $('prof-fill').style.width = (next ? Math.min(100, (profile.total - RANKS[i][0]) / (next[0] - RANKS[i][0]) * 100) : 100) + '%';
  $('prof-next').textContent = next ? `${next[0] - profile.total} gems to ${next[1]}` : 'Top rank reached';
  ICONS.set($('prof-avatar'), 'helmet', profile.helmet);
  const id = window.playerCode || window.playerId || '';
  $('prof-id').textContent = id ? id.slice(0, 8).toUpperCase() : 'Connecting…';
  $('prof-id').title = id;
  $('prof-since').textContent = 'Runner since ' + new Date(profile.since).toLocaleDateString();

  const winRate = s.races ? Math.round(s.wins / s.races * 100) : 0;
  $('prof-stats').replaceChildren(...[
    ['Races', s.races], ['Wins', s.wins], ['Win rate', winRate + '%'], ['Podiums', s.podiums],
    ['Best streak', s.bestStreak], ['Gems earned', profile.total.toLocaleString()], ['Wallet', '◆ ' + profile.wallet.toLocaleString()], ['Artifacts fired', s.artifactsUsed]
  ].map(([k, v]) => { const d = el('div', 'stat'); d.append(el('b', '', v), el('small', '', k)); return d; }));

  // Best time for every level and track length
  const table = $('prof-bests'), head = el('tr');
  head.append(el('th', '', 'Level'), ...RACE_LENGTHS.map(len => el('th', '', `${len}m`)));
  table.replaceChildren(head, ...Object.keys(LEVELS).map(lvl => {
    const tr = el('tr'); tr.append(el('th', 'lvl lvl-' + lvl, LEVEL_NAMES[lvl] || lvl));
    for (const len of RACE_LENGTHS) { const t = bestOf(lvl, len); tr.append(el('td', t ? 'has' : '', fmt(t))); }
    return tr;
  }));

  const place = n => n ? ['1st', '2nd', '3rd', '4th'][n - 1] || n + 'th' : '—';
  $('prof-live').replaceChildren(...[
    ['Live races', s.liveRaces], ['Live wins', s.liveWins],
    ['Live win rate', s.liveRaces ? Math.round(s.liveWins / s.liveRaces * 100) + '%' : '—'], ['Best finish', place(s.bestPlace)],
    ['Last live', s.lastLive ? `${place(s.lastLive.place)} of ${s.lastLive.field}` : '—']
  ].map(([k, v]) => { const d = el('div', 'stat'); d.append(el('b', '', v), el('small', '', k)); return d; }));

  $('prof-gear').replaceChildren(...ARTIFACTS.map(a => {
    const lvl = artifactLevel(a.id), d = el('div', 'gear' + (lvl ? '' : ' locked')), img = el('img');
    img.alt = ''; ICONS.set(img, 'artifact', a.id);
    d.append(img, el('b', '', a.name), el('small', '', lvl ? `Lv.${lvl} · ${durationText(a.id, lvl)}` : 'Locked'));
    return d;
  }));

  $('prof-ach').replaceChildren(...ACHIEVEMENTS.map(([name, how, test]) => {
    const got = test(s), d = el('div', 'ach' + (got ? ' got' : ''));
    d.append(el('i', '', got ? '★' : '☆'), el('b', '', name), el('small', '', how)); return d;
  }));
  renderFriends();
}

// Friends are saved with the profile. With the player_card function installed, their cards load from the cloud.
async function lookup(code) {
  const db = window.cloudDb; if (!db) return null;
  const { data, error } = await db.rpc('player_card', { code });
  if (error) { console.warn('player_card', error.message); return null; }
  return Array.isArray(data) ? data[0] || null : data;
}
function renderFriends() {
  const list = $('friend-list');
  if (!profile.friends.length) { list.replaceChildren(el('li', 'empty', 'No friends yet. Share your ID and add theirs above.')); return; }
  list.replaceChildren(...profile.friends.map(f => {
    const li = el('li'), badge = el('i', '', f.rank ? f.rank : '?'), info = el('div');
    info.append(el('b', '', f.name || 'Runner'), el('small', '', `${f.id.slice(0, 8).toUpperCase()}${f.title ? ' · ' + f.title : ''}${f.seen ? ' · seen ' + new Date(f.seen).toLocaleDateString() : ''}`));
    const race = el('button', 'mini', 'Race'), rm = el('button', 'mini ghost', 'Remove');
    race.onclick = () => { closeProfile(); $('friends').click(); };
    rm.onclick = () => { profile.friends = profile.friends.filter(x => x.id !== f.id); save(); renderFriends(); };
    li.append(badge, info, race, rm); return li;
  }));
}
async function refreshFriends() {
  let changed = false;
  for (const f of profile.friends) {
    const card = await lookup(f.id); if (!card) continue;
    const r = RANKS.reduce((n, [need], i) => (card.total || 0) >= need ? i : n, 0);
    Object.assign(f, { id: card.id, name: card.name || f.name, rank: r + 1, title: RANKS[r][1], seen: card.saved_at || f.seen }); changed = true;
  }
  if (changed) { save(); renderFriends(); }
}
$('friend-add').onsubmit = async e => {
  e.preventDefault();
  const input = $('friend-code'), note = $('friend-note'), code = input.value.trim().toLowerCase();
  if (!/^[0-9a-f-]{8,36}$/.test(code)) { note.textContent = 'Enter a friend ID (at least 8 characters).'; return; }
  if ((window.playerCode || window.playerId || '').replaceAll('-', '').toLowerCase().startsWith(code.replaceAll('-', ''))) { note.textContent = "That's your own ID."; return; }
  if (profile.friends.some(f => f.id.startsWith(code) || code.startsWith(f.id))) { note.textContent = 'Already on your list.'; return; }
  note.textContent = 'Looking up runner…';
  const card = await lookup(code);
  if (!card && code.length < 36) { note.textContent = 'Runner not found. Check the ID, or paste the full ID.'; return; }
  const r = card ? RANKS.reduce((n, [need], i) => (card.total || 0) >= need ? i : n, 0) : null;
  profile.friends.push({ id: card?.id || code, name: card?.name || 'Runner', rank: r === null ? null : r + 1, title: r === null ? '' : RANKS[r][1], added: Date.now(), seen: card?.saved_at });
  save(); input.value = ''; note.textContent = `${card?.name || 'Runner'} added.`; renderFriends();
};
$('prof-copy').onclick = async () => {
  const id = window.playerCode || window.playerId; if (!id) return;
  try { await navigator.clipboard.writeText(id); $('prof-copy').textContent = 'Copied'; } catch { $('prof-copy').textContent = id; }
  setTimeout(() => { $('prof-copy').textContent = 'Copy ID'; }, 1600);
};
const transferNote = () => $('prof-transfer-note');
$('prof-transfer').onclick = async () => {
  const note = transferNote(); note.textContent = 'Creating a one-time transfer code…';
  try {
    const code = await window.createProfileTransferCode();
    note.textContent = `Transfer code: ${code}. Enter it on the other device within 15 minutes.`;
  } catch (e) { note.textContent = `Cloud error: ${e?.message || 'connection unavailable'}`; console.warn(e); }
};
$('prof-import').onclick = async () => {
  const input = $('prof-import-code'), note = transferNote(), code = input.value.trim();
  if (!code) { note.textContent = 'Enter the transfer code from your other device.'; return; }
  note.textContent = 'Importing profile…';
  try {
    await window.claimProfileTransferCode(code);
    input.value = ''; renderProfile(); note.textContent = 'Profile imported. This device now uses that runner profile.';
  } catch (e) { note.textContent = e?.message?.includes('No valid') ? 'That code is invalid or expired.' : `Cloud error: ${e?.message || 'profile import failed'}`; console.warn(e); }
};
function openProfile() {
  state = 'profile'; app.classList.add('shopping');
  $('panel').hidden = true; $('profile').hidden = false; renderProfile(); refreshFriends();
}
function closeProfile() {
  state = 'menu'; app.classList.remove('shopping'); $('profile').hidden = true; $('panel').hidden = false;
}
$('openProfile').onclick = openProfile;
$('closeProfile').onclick = closeProfile;
for (const tab of document.querySelectorAll('#profile [role=tab]')) tab.onclick = () => {
  for (const t of document.querySelectorAll('#profile [role=tab]')) { const on = t === tab; t.setAttribute('aria-selected', on); $(t.getAttribute('aria-controls')).hidden = !on; }
};

// Control layout: every race pad can be dragged anywhere and resized; positions are stored as screen fractions
function applyLayout() {
  for (const id of PADS) {
    const b = $(id), p = profile.layout[id];
    if (!p) { b.style.left = b.style.top = b.style.right = b.style.bottom = b.style.transform = ''; b.classList.remove('placed'); continue; }
    b.classList.add('placed');
    b.style.left = (p.x * 100) + '%'; b.style.top = (p.y * 100) + '%'; b.style.right = 'auto'; b.style.bottom = 'auto';
    b.style.transform = `translate(-50%,-50%) scale(${p.s || 1})`;
  }
}
let editing = null, dragging = null;
function selectPad(id) {
  editing = id;
  for (const p of PADS) $(p).classList.toggle('chosen', p === id);
  $('lay-size').value = profile.layout[id]?.s || 1;
  $('lay-which').textContent = PAD_NAMES[id] + ' button';
}
function padCentre(id) {
  const r = $(id).getBoundingClientRect(), a = app.getBoundingClientRect();
  return { x: (r.left + r.width / 2 - a.left) / a.width, y: (r.top + r.height / 2 - a.top) / a.height };
}
function openLayout() {
  state = 'layout'; app.classList.add('layout-edit'); $('panel').hidden = true; $('layout').hidden = false;
  $('bc').hidden = false; $('bp').disabled = false;
  selectPad('bj');
}
function closeLayout(keep) {
  if (!keep) { try { profile.layout = JSON.parse(layoutBefore); } catch { profile.layout = {}; } }
  save(); applyLayout();
  for (const p of PADS) $(p).classList.remove('chosen');
  state = 'menu'; app.classList.remove('layout-edit'); $('layout').hidden = true; $('panel').hidden = false;
}
let layoutBefore = '{}';
$('openLayout').onclick = () => { layoutBefore = JSON.stringify(profile.layout); openLayout(); };
$('lay-save').onclick = () => closeLayout(true);
$('lay-cancel').onclick = () => closeLayout(false);
$('lay-reset').onclick = () => { profile.layout = {}; applyLayout(); selectPad(editing || 'bj'); };
$('lay-size').oninput = () => {
  if (!editing) return;
  profile.layout[editing] = { ...(profile.layout[editing] || padCentre(editing)), s: +$('lay-size').value };
  applyLayout();
};
for (const id of PADS) {
  const b = $(id);
  b.addEventListener('pointerdown', e => {
    if (state !== 'layout') return;
    e.preventDefault(); e.stopPropagation(); selectPad(id);
    const c = padCentre(id), a = app.getBoundingClientRect();
    dragging = { id, pointer: e.pointerId, dx: c.x - (e.clientX - a.left) / a.width, dy: c.y - (e.clientY - a.top) / a.height };
    b.setPointerCapture?.(e.pointerId);
  });
  b.addEventListener('pointermove', e => {
    if (!dragging || dragging.id !== id || e.pointerId !== dragging.pointer) return;
    const a = app.getBoundingClientRect(), clamp = v => Math.min(.96, Math.max(.04, v));
    profile.layout[id] = { s: profile.layout[id]?.s || 1, x: clamp((e.clientX - a.left) / a.width + dragging.dx), y: clamp((e.clientY - a.top) / a.height + dragging.dy) };
    applyLayout();
  });
  const end = () => { dragging = null; };
  b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
}
applyLayout();
