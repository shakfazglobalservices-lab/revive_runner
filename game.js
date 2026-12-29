const B = BABYLON, $ = id => document.getElementById(id);
const canvas = $('c'), app = $('app');
const engine = new B.Engine(canvas, true, {}, true);
const scene = new B.Scene(engine);
scene.clearColor = new B.Color4(.027, .039, .1, 1);
scene.fogMode = B.Scene.FOGMODE_LINEAR; scene.fogStart = 22; scene.fogEnd = 75;
scene.fogColor = new B.Color3(.027, .039, .1);
new B.HemisphericLight('h', new B.Vector3(-.3, 1, -.7), scene).intensity = .95;
const camera = new B.FreeCamera('cam', new B.Vector3(0, 3.6, -15), scene);
camera.fovMode = B.Camera.FOVMODE_HORIZONTAL_FIXED; camera.fov = 1.45 * .66;

const LENGTH = 720, W = 24;
const LEVELS = { easy: { pace: .93, miss: .22, short: .25 }, normal: { pace: .97, miss: .11, short: .5 }, hard: { pace: 1, miss: .03, short: .75 } };
let level = 'normal', muted = false;
const dir = 1; // runners head to the right of the screen

const mats = {};
function mat(hex, glow = .25, alpha = 1) {
  const key = hex + glow + alpha;
  if (!mats[key]) {
    const m = new B.StandardMaterial(key, scene), c = B.Color3.FromHexString(hex);
    m.diffuseColor = c; m.emissiveColor = c.scale(glow); m.specularColor = B.Color3.Black(); m.alpha = alpha;
    mats[key] = m;
  }
  return mats[key];
}
function place(mesh, x, y, z, m, parent) {
  mesh.position.set(x, y, z); mesh.material = m; if (parent) mesh.parent = parent;
  return mesh;
}
const box = (w, h, d, x, y, z, m, p) => place(B.MeshBuilder.CreateBox('b', { width: w, height: h, depth: d }, scene), x, y, z, m, p);
const ball = (s, x, y, z, m, p) => place(B.MeshBuilder.CreateSphere('s', { diameter: s, segments: 8 }, scene), x, y, z, m, p);
const cap = (h, r, x, y, z, m, p) => place(B.MeshBuilder.CreateCapsule('c', { height: h, radius: r, tessellation: 8, capSubdivisions: 3 }, scene), x, y, z, m, p);

// Seeded random so every race runs the same course
let seed = 626;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

// Shortcut tunnels under the track: [drop point, exit]
const shortcuts = [{ d0: 170, d1: 235 }, { d0: 465, d1: 530 }], DEEP = -3.6;
// World: everything on the track is stored by distance d, shown at x = dir * d
const world = new B.TransformNode('world', scene);
const hazards = [], platforms = [], gems = [], pickups = [], lines = [], pads = [];
// Raised line to run on
function rail(d0, d1, y) {
  platforms.push({ d0, d1, y });
  const len = d1 - d0, mid = d0 + len / 2;
  box(len, .16, 1.9, mid, y - .1, .35, mat('#2b3d80', .4), world);
  box(len, .07, .08, mid, y, -.64, mat('#4dffb0', 1), world);
  for (let x = d0 + 1; x < d1; x += 8) box(.1, y, .1, x, y / 2, 1.3, mat('#2b3d80', .5), world);
}
// Yellow line: run on it to go faster
function line(d0, d1, y) {
  lines.push({ d0, d1, y });
  const len = d1 - d0, mid = d0 + len / 2;
  box(len, .08, 1.9, mid, y + .02, .2, mat('#ffd84a', .85), world);
  box(len, .2, .08, mid, y, -.8, mat('#ffd84a', 1), world);
}
// Launch pad: throws a runner up to the line above
function pad(d, y) {
  pads.push({ d, y });
  box(1.5, .16, 2.2, d, y + .08, .2, mat('#ff8a1f', .9), world);
  for (let i = 0; i < 3; i++) box(.9 - i * .25, .1, .08, d, y + .35 + i * .22, -.9, mat('#ff8a1f', 1), world);
}
function buildWorld() {
  seed = 626;
  const end = LENGTH + 40, mid = end / 2 - 20;
  box(end + 60, 1, 5, mid, -.5, .8, mat('#151f45'), world);
  box(end + 60, .1, .1, mid, 0, -1.7, mat('#2ee6ff', 1), world);
  for (let d = -30; d < end; d += 4) box(.15, .7, .05, d, -.6, -1.73, mat('#a24bff', .8), world);
  const tones = ['#2a1a55', '#12344f', '#1d2560'];
  [[9, 5], [18, 9], [32, 14]].forEach(([z, tall], layer) => {
    for (let d = -40; d < end + 30; d += 5 + layer * 2 + rnd() * 3) {
      const h = 2 + rnd() * tall, w = 2 + rnd() * 2.5;
      box(w, h + 6, 2, d, h / 2 - 3, z, mat(tones[layer], .45), world);
      box(w, .12, 2.05, d, h, z, mat(rnd() < .5 ? '#a24bff' : '#2ee6ff', .9), world);
      if (layer < 2) for (let y = 1; y < h - .5; y += 1.4) box(w * .6, .1, .05, d, y, z - 1.03, mat('#5b7cff', .7), world);
    }
  });
  let d = 34, since = 0, n = 0, sections = 0, covered = 0; // covered: distance up to which raised lines run overhead
  while (d < LENGTH - 30) {
    if (++since > 3 && d > covered + 10 && d < LENGTH - 75 && !shortcuts.some(s => d + 62 > s.d0 - 12 && d - 8 < s.d1 + 12)) {
      // A launch pad, then a raised line, and sometimes a second pad up to a higher one
      pad(d - 6, 0);
      rail(d - 1, d + 40, 2.8);
      for (let i = 7; i < 11; i += 1.6) gem(d + i, 3.6);
      line(d + 24, d + 37, 2.8);
      if (sections++ % 2) {
        pad(d + 12, 2.8);
        rail(d + 17, d + 46, 5.4);
        line(d + 22, d + 40, 5.4);
        for (let i = 24; i < 44; i += 1.7) gem(d + i, 6.2);
      } else {
        const x = d + 19;
        hazards.push({ d: x, type: 'low', w: .6, y0: 2.8, y1: 3.6, mesh: box(.6, .8, 2.8, x, 3.2, .4, mat('#ff3d6e', .55), world) });
        for (let i = 26; i < 38; i += 1.7) gem(d + i, 3.6);
      }
      covered = d + 46; since = 0;
    }
    const under = d < covered;
    const roll = rnd();
    let type = roll < .34 ? 'low' : roll < .6 ? 'high' : roll < .8 || under || since < 2 ? 'wall' : 'drone';
    if (!under && n % 5 === 1) type = 'crate';
    const h = { d, type, w: type === 'crate' ? .9 : .6 };
    if (type === 'crate') { h.y0 = 0; h.y1 = 2.6; h.mesh = crate(d, 0, 3, -.45); h.back = crate(d, 0, 3, 1.15); }
    if (type === 'low') { h.y0 = 0; h.y1 = .85; h.mesh = box(.6, .85, 2.8, d, .425, .4, mat('#ff3d6e', .55), world); }
    if (type === 'wall') { h.y0 = 0; h.y1 = 1.65; h.mesh = box(.5, 1.65, 2.8, d, .825, .4, mat('#a24bff', .5), world); box(.56, .1, 2.86, d, 1.6, .4, mat('#ffffff', .8), world); }
    if (type === 'high') { h.y0 = 1.25; h.y1 = 2.05; h.mesh = box(.6, .8, 2.8, d, 1.65, .4, mat('#ffd84a', .55), world); box(.12, 2.05, .12, d, 1.02, 2, mat('#ffd84a', .4), world); }
    if (type === 'drone') {
      h.mesh = ball(.75, d, 1.75, 0, mat('#ff6a3d', .8), world);
      box(1.3, .08, .3, 0, .28, 0, mat('#ffffff', .6), h.mesh);
    }
    hazards.push(h);
    if (!under) for (let i = -2; i <= 2; i++) gem(d + i * 1.1, type === 'high' ? .5 : 2.6 - i * i * .28);
    const gap = 13.5 + rnd() * 3;
    if (!under && since === 2) line(d + 2, d + gap - 7, 0);
    if (++n % 4 === 2) pickup(d + 4, ['boost', 'boots', 'shield', 'boots', 'magnet', 'slow'][Math.floor(n / 4) % 6]);
    d += gap;
  }
  // Keep the landing spot after each raised line clear, so dropping off is always fair
  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i];
    if (h.y0 < 2.5 && platforms.some(p => h.d > p.d1 - 1 && h.d < p.d1 + 12)) { h.mesh.dispose(); h.back?.dispose(); hazards.splice(i, 1); }
  }
  for (const s of shortcuts) {
    // Clear the way in and the landing, then dig the tunnel
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      if ((h.d > s.d0 - 14 && h.d < s.d0 + 3) || (h.d > s.d1 - 3 && h.d < s.d1 + 13)) { h.mesh.dispose(); h.back?.dispose(); hazards.splice(i, 1); }
    }
    tunnel(s);
  }
  hazards.sort((a, b) => a.d - b.d); // the rival reads them in order
  for (const z of [-1.6, 2.4]) box(.4, 6, .4, LENGTH, 3, z, mat('#ffd84a', .9), world);
  box(.6, .7, 4.4, LENGTH, 6, .4, mat('#ffd84a', .9), world);
}
// Stack of breakable blocks
function crate(d, y, count, z) {
  const tones = ['#d9822b', '#f0a348', '#c46a1c'];
  const block = (i, dy, parent) => {
    const m = box(.9, .84, 1.3, parent ? 0 : d, dy, parent ? 0 : z, mat(tones[i % 3], .45), parent || world);
    box(.92, .08, 1.32, 0, 0, 0, mat('#ffe2a8', .8), m);
    box(.08, .84, 1.32, 0, 0, 0, mat('#ffe2a8', .8), m);
    return m;
  };
  const base = block(0, y + .43, null);
  for (let i = 1; i < count; i++) block(i, i * .87, base);
  return base;
}
function tunnel(s) {
  const len = s.d1 - s.d0 + 6, mid = s.d0 - 2 + len / 2;
  box(len, .3, 3, mid, DEEP - .15, .6, mat('#10332f', .5), world);
  box(len, .08, .1, mid, DEEP, -.9, mat('#4dffb0', 1), world);
  box(len, 2.5, .1, mid, DEEP + 1.3, 2.2, mat('#0c2b33', .7), world);
  for (let x = s.d0; x < s.d1; x += 5) box(.3, .08, .08, x, DEEP + 1.4, 2.1, mat('#4dffb0', 1), world);
  // Hatch with arrows pointing down
  box(11, .1, 2.4, s.d0 - 5, .05, .3, mat('#4dffb0', .9), world);
  for (let i = 0; i < 3; i++) for (const side of [-1, 1]) {
    const a = box(.6, .14, .1, s.d0 - 8 + i * 3 + side * .2, 2.4, 1.6, mat('#4dffb0', 1), world);
    a.rotation.z = side * .8;
  }
  const x = s.d0 + (s.d1 - s.d0) * .6;
  hazards.push({ d: x, type: 'crate', w: .9, y0: DEEP, y1: DEEP + 1.7, mesh: crate(x, DEEP, 2, -.45), back: crate(x, DEEP, 2, 1.15) });
}
function gem(d, y) {
  const m = B.MeshBuilder.CreatePolyhedron('g', { type: 1, size: .22 }, scene);
  place(m, d, y, 0, mat('#4dffb0', .85), world);
  gems.push({ d, y, mesh: m });
}
const POWERS = { shield: '#4aa8ff', boost: '#ffd84a', magnet: '#ff4ad2', slow: '#b9ff4a', boots: '#ff8a1f' };
function pickup(d, kind) {
  const m = B.MeshBuilder.CreateTorus('t', { diameter: .9, thickness: .16, tessellation: 20 }, scene);
  place(m, d, .9, 0, mat(POWERS[kind], .9), world); m.rotation.x = Math.PI / 2;
  ball(.34, 0, 0, 0, mat('#ffffff', .9), m);
  pickups.push({ d, kind, mesh: m });
}

// Jointed runner
function joint(x, y, parent) {
  const n = new B.TransformNode('j', scene); n.parent = parent; n.position.set(x, y, 0); return n;
}
function makeRunner(color, z) {
  const root = joint(0, 0, null), body = joint(0, 0, root), suit = mat(color, .4), dark = mat('#2b3970', .35), white = mat('#ffffff', .9);
  const hips = joint(0, .98, body), torso = joint(0, 0, hips);
  cap(.82, .24, 0, .43, 0, suit, torso);
  ball(.42, 0, 1.04, .03, suit, torso);
  box(.34, .11, .16, 0, 1.07, .18, white, torso);
  box(.3, .42, .16, 0, .5, -.27, dark, torso);
  const limb = (x, y, parent, upper, lower, m1, m2) => {
    const a = joint(x, y, parent);
    cap(upper + .1, .11, 0, -upper / 2, 0, m1, a);
    const b = joint(0, -upper, a);
    cap(lower + .08, .09, 0, -lower / 2, 0, m2, b);
    return [a, b];
  };
  const legs = [-.15, .15].map(x => { const l = limb(x, 0, hips, .48, .48, dark, dark); box(.18, .11, .34, 0, -.48, .08, suit, l[1]); return l; });
  const arms = [-.32, .32].map(x => limb(x, .74, torso, .36, .36, suit, dark));
  const bubble = ball(2.3, 0, 1.1, 0, mat('#4aa8ff', .8, .22), root);
  return { root, body, hips, torso, legs, arms, bubble, z, phase: z };
}
const player = makeRunner('#2ee6ff', -.45), rival = makeRunner('#ff9b2e', 1.15);

// Profile, saved on this device
const ITEMS = {
  suit: [['Cyan', 0, '#2ee6ff'], ['Lime', 300, '#7dff4a'], ['Pink', 400, '#ff4ad2'], ['Gold', 800, '#ffd84a'], ['Frost', 1200, '#e8f4ff']],
  helmet: [['Visor', 0], ['Fin', 500], ['Antennae', 700]],
  trail: [['None', 0], ['Sparks', 600, '#ffd84a'], ['Ribbon', 1000, '#ff4ad2']]
};
const RANKS = [[0, 'Rookie'], [500, 'Runner'], [2000, 'Elite'], [5000, 'Legend']];
const profile = { name: '', wallet: 0, total: 0, owned: [], suit: 'Cyan', helmet: 'Visor', trail: 'None' };
try { Object.assign(profile, JSON.parse(localStorage.getItem('ne-profile')) || {}); } catch {}
const save = () => {
  profile.saved_at = Date.now();
  try { localStorage.setItem('ne-profile', JSON.stringify(profile)); } catch {}
  window.onSave?.(); // cloud.js copies it online
};
const rank = () => RANKS.reduce((n, [need], i) => profile.total >= need ? i : n, 0);
const item = (slot, name) => ITEMS[slot].find(i => i[0] === name) || ITEMS[slot][0];

const skin = new B.StandardMaterial('skin', scene);
skin.specularColor = B.Color3.Black();
const plain = mat('#2ee6ff', .4);
player.root.getChildMeshes(false).forEach(m => { if (m.material === plain) m.material = skin; });
const fin = box(.07, .24, .42, 0, 1.3, -.02, skin, player.torso);
const antennae = [-.11, .11].map(x => { const a = box(.035, .3, .035, x, 1.34, 0, skin, player.torso); ball(.09, 0, .17, 0, mat('#ffffff', 1), a); return a; });
// Rank upgrades everyone can see: glowing seams, then armour, then an aura
const seams = [-.14, .14].map(x => box(.04, .5, .03, x, .46, .24, mat('#ffffff', 1), player.torso));
const armour = [-.34, .34].map(x => ball(.3, x, .78, 0, mat('#ffd84a', .6), player.torso));
const aura = place(B.MeshBuilder.CreateTorus('a', { diameter: 1.4, thickness: .05, tessellation: 32 }, scene), 0, .08, 0, mat('#ffd84a', 1), player.root);

function wear(look = profile) {
  const c = B.Color3.FromHexString(item('suit', look.suit)[2]);
  skin.diffuseColor = c; skin.emissiveColor = c.scale(.4);
  fin.setEnabled(look.helmet === 'Fin');
  antennae.forEach(a => a.setEnabled(look.helmet === 'Antennae'));
  seams.forEach(m => m.setEnabled(rank() >= 1));
  armour.forEach(m => m.setEnabled(rank() >= 2));
  aura.setEnabled(rank() >= 3);
}
const tail = Array.from({ length: 24 }, () => { const m = box(.2, .2, .08, 0, -9, 0, mat('#ffd84a', 1)); return { m, t: 0 }; });
let nextTail = 0, tailClock = 0;
function drawTail(dt) {
  const kind = profile.trail, colour = item('trail', kind)[2];
  if ((colour || player.line) && state === 'race' && (tailClock += dt) > .025) {
    tailClock = 0;
    const s = tail[nextTail++ % tail.length], jitter = kind === 'Sparks' ? Math.random() - .5 : 0;
    s.m.material = mat(player.line ? '#ffd84a' : colour, 1); s.t = .4;
    s.m.position.set(player.d - .4, player.y + (player.slide ? .4 : 1) + jitter * .8, player.z + .2);
  }
  for (const s of tail) {
    s.t = Math.max(0, s.t - dt);
    const k = s.t / .4;
    s.m.scaling.set(kind === 'Ribbon' ? 2.2 : k, k, k);
    if (!s.t) s.m.position.y = -9;
  }
}

let trying = null; // item being previewed before buying
function shop(note = '') {
  for (const slot of Object.keys(ITEMS)) {
    const row = $(slot);
    while (row.children.length > 1) row.lastChild.remove();
    for (const [name, price] of ITEMS[slot]) {
      const b = document.createElement('button'), mine = !price || profile.owned.includes(slot + ':' + name);
      b.textContent = mine ? name : `${name} ◆${price}`;
      b.setAttribute('aria-pressed', profile[slot] === name);
      b.onclick = () => pick(slot, name, price, mine);
      row.append(b);
    }
  }
  const r = rank(), next = RANKS[r + 1];
  $('rank').textContent = `${RANKS[r][1]} · ◆ ${profile.wallet}` + (next ? ` · ${next[0] - profile.total} more to ${next[1]}` : '');
  $('note').textContent = note;
}
function pick(slot, name, price, mine) {
  const key = slot + ':' + name;
  if (!mine && trying !== key) {
    trying = key; wear({ ...profile, [slot]: name });
    return shop(profile.wallet >= price ? `Tap ${name} again to buy it.` : `Collect ${price - profile.wallet} more gems for ${name}.`);
  }
  if (!mine) {
    if (profile.wallet < price) return;
    profile.wallet -= price; profile.owned.push(key); sfx.power();
  }
  trying = null; profile[slot] = name; save(); wear(); shop();
}
$('open').onclick = () => {
  state = 'shop'; app.classList.add('shopping'); reset(player); reset(rival); trying = null;
  $('panel').hidden = true; $('shop').hidden = false; $('name').value = profile.name; shop();
};
$('done').onclick = () => {
  state = 'menu'; app.classList.remove('shopping'); trying = null; wear();
  $('shop').hidden = true; $('panel').hidden = false;
};
$('name').oninput = () => { profile.name = $('name').value.trim(); save(); };

// Sparks, speed streaks and sky
const sparks = Array.from({ length: 36 }, () => { const m = box(.12, .12, .12, 0, -9, 0, mat('#ffffff', 1)); return { m, t: 0, v: new B.Vector3() }; });
let nextSpark = 0;
function burst(x, y, color) {
  for (let i = 0; i < 8; i++) {
    const s = sparks[nextSpark++ % sparks.length];
    s.m.position.set(x, y, -.6); s.m.material = mat(color, 1); s.t = .45;
    s.v.set(Math.random() * 8 - 4, Math.random() * 6, Math.random() * 2 - 1);
  }
}
const sky = joint(0, 0, null);
for (let i = 0; i < 70; i++) { const s = box(.1, .1, .1, Math.random() * 80 - 40, 3 + Math.random() * 20, 45, mat('#cfe4ff', 1), sky); s.applyFog = false; }
ball(8, 14, 13, 50, mat('#7b4bd6', .6), sky).applyFog = false;
const streaks = Array.from({ length: 16 }, () => box(2, .03, .03, Math.random() * W - W / 2, .5 + Math.random() * 5, 2 + Math.random() * 3, mat('#8fdcff', .9, .45)));

// Synthesised sound
let audio;
function tone(f, to, dur, type = 'square', vol = .06, when = 0) {
  if (muted || !audio) return;
  const t = audio.currentTime + when, o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
}
const sfx = {
  jump: () => tone(260, 620, .16),
  slide: () => tone(300, 90, .2, 'sawtooth', .04),
  gem: () => tone(1100, 1600, .07, 'sine', .05),
  launch: () => tone(200, 1100, .35, 'triangle', .13),
  line: () => tone(500, 1400, .25, 'sawtooth', .05),
  swing: () => tone(420, 160, .14, 'triangle', .08),
  crash: () => [220, 150, 90].forEach((f, i) => tone(f, 40, .18, 'square', .09, i * .04)),
  power: () => [440, 660, 880].forEach((f, i) => tone(f, f * 1.2, .12, 'triangle', .1, i * .07)),
  hit: () => tone(160, 40, .35, 'sawtooth', .14),
  beat: n => tone(n % 4 ? 110 : 82, 50, .12, 'triangle', .09)
};

let state = 'menu', time = 0, count = 0, collected = 0, shake = 0, beat = 0;
function reset(r) {
  Object.assign(r, { d: 0, y: 0, vy: 0, jumps: 0, slide: 0, stun: 0, safe: 0, boost: 0, shield: 0, magnet: 0, slow: 0, boots: 0, line: false, smash: 0, cool: 0, under: null, chosen: new Set(), broke: new Set(), held: null, done: null, seen: null, again: null });
}
function orient() {
  world.scaling.x = dir;
  world.getChildMeshes(false).forEach(m => m.computeWorldMatrix(true));
  $('hud').style.direction = 'ltr';
}
function start() {
  try { audio = audio || new AudioContext(); audio.resume(); } catch {}
  try { const p = screen.orientation.lock('landscape'); if (p) p.catch(() => {}); } catch {}
  reset(player); reset(rival);
  time = 0; count = 3; collected = 0; state = 'count';
  tape = []; ghost = useGhost ? run : null;
  for (const g of [...gems, ...pickups]) { g.taken = false; g.mesh.setEnabled(true); g.mesh.position.set(g.d, g.y ?? .9, 0); }
  for (const h of hazards) { h.mesh.setEnabled(true); h.back?.setEnabled(true); }
  $('panel').hidden = true;
}
function jump(r) {
  if (r.jumps >= 2) return;
  r.vy = (r.jumps ? 9 : 10.5) * (r.boots ? 1.3 : 1); r.jumps++; r.slide = 0;
  if (r === player) sfx.jump();
}
function slide(r) {
  r.slide = .75; if (r.y > .05) r.vy = Math.min(r.vy, -13);
  const s = shortcuts.find(s => r.d > s.d0 - 11 && r.d < s.d0);
  if (s && !r.under && r.y > -.1 && r.y < .5) { r.under = s; r.vy = -12; if (r === player) sfx.launch(); }
  if (r === player) sfx.slide();
}
function smash(r) {
  if (r.cool) return;
  r.smash = .5; r.cool = .65; r.slide = 0;
  if (r === player) sfx.swing();
}
function usePower() {
  const k = player.held;
  if (!k || state !== 'race') return;
  player.held = null;
  if (k === 'shield') player.shield = 9;
  if (k === 'boost') player.boost = 3;
  if (k === 'magnet') player.magnet = 7;
  if (k === 'slow') rival.slow = 3.5;
  if (k === 'boots') player.boots = 8;
  sfx.power();
}
function act(a) {
  if (state !== 'race') return;
  if (a === 'jump') jump(player);
  if (a === 'slide') slide(player);
  if (a === 'smash') smash(player);
  if (a === 'power') usePower();
}
addEventListener('keydown', e => {
  const a = { ArrowUp: 'jump', w: 'jump', ' ': 'jump', ArrowDown: 'slide', s: 'slide', ArrowRight: 'smash', d: 'smash', x: 'smash', Enter: 'power', e: 'power' }[e.key];
  if (a && state === 'race') { e.preventDefault(); if (!e.repeat) act(a); }
});
for (const [id, a] of [['bj', 'jump'], ['bs', 'slide'], ['bp', 'power'], ['bm', 'smash']]) $(id).addEventListener('pointerdown', e => { e.preventDefault(); act(a); });
let touch = null;
canvas.addEventListener('pointerdown', e => touch = { x: e.clientX, y: e.clientY, id: e.pointerId });
addEventListener('pointermove', e => {
  if (!touch || e.pointerId !== touch.id) return;
  const turned = app.classList.contains('turn');
  const up = turned ? e.clientX - touch.x : touch.y - e.clientY, ahead = turned ? e.clientY - touch.y : e.clientX - touch.x;
  if (Math.max(Math.abs(up), ahead) < 28) return;
  act(ahead > Math.abs(up) ? 'smash' : up > 0 ? 'jump' : 'slide'); touch = null;
});
addEventListener('pointerup', () => touch = null);
addEventListener('pointercancel', () => touch = null);

function choose(v) {
  level = v;
  for (const b of $('level').children) b.setAttribute('aria-pressed', b.dataset.v === v);
}
for (const b of $('level').children) b.onclick = () => choose(b.dataset.v);
$('mute').onclick = () => { muted = !muted; $('mute').textContent = 'Sound: ' + (muted ? 'off' : 'on'); };
$('go').onclick = start;

// Ghost: your fastest run, sampled ten times a second as [distance, height, sliding]
const TICK = .1;
let run = null, ghost = null, tape = [], useGhost = false;
try { run = JSON.parse(localStorage.getItem('ne-ghost-v3')); } catch {}
function record() {
  while (tape.length * TICK <= time) tape.push([Math.round(player.d * 10) / 10, Math.round(player.y * 100) / 100, player.slide > 0 ? 1 : 0]);
}
function replay(r) {
  const i = Math.min(ghost.tape.length - 1, Math.floor(time / TICK));
  const a = ghost.tape[i], b = ghost.tape[i + 1] || [LENGTH, 0, 0], k = Math.min(1, time / TICK - i);
  const y = a[1] + (b[1] - a[1]) * k;
  r.vy = y !== r.y ? 1 : 0; r.y = y; r.d = a[0] + (b[0] - a[0]) * k; r.slide = a[2];
  if (time >= ghost.time) { r.d = LENGTH; r.y = 0; r.done = ghost.time; }
}
function showRival() {
  $('vs').textContent = 'Rival: ' + (useGhost ? `my best (${run.time.toFixed(1)}s)` : 'bot');
  rival.root.getChildMeshes(false).forEach(m => { m.visibility = useGhost ? .45 : 1; });
}
$('vs').onclick = () => {
  if (!run) { $('msg').textContent = 'Finish one race first, then you can race your own best run.'; return; }
  useGhost = !useGhost; showRival();
};

// Rival: acts a moment before each hazard, and sometimes slips
function think(r, speed) {
  if (r.again !== null && r.d >= r.again) { jump(r); r.again = null; }
  const s = shortcuts.find(s => r.d > s.d0 - 7 && r.d < s.d0);
  if (s && !r.chosen.has(s)) { r.chosen.add(s); if (Math.random() < LEVELS[level].short) slide(r); }
  const h = hazards.find(h => !r.broke.has(h) && h.d > r.d && h !== r.seen && h.d - r.d < speed * .34 && (r.under ? h.y1 < 0 : h.y1 > 0));
  if (!h) return;
  const low = h.type === 'low' || h.type === 'wall';
  if (!low && h.d - r.d > speed * .2) return;
  r.seen = h;
  if (h.y1 <= r.y + .1 || h.y0 >= r.y + 1.95 || Math.random() < LEVELS[level].miss) return;
  if (h.type === 'crate') smash(r); else if (low) jump(r); else slide(r);
}
const speedOf = (r, pace) => (11 + 4.5 * Math.min(1, r.d / LENGTH)) * pace * (r.stun ? .45 : 1) * (r.boost ? 1.45 : 1) * (r.slow ? .65 : 1) * (r.line ? 1.35 : 1) * (r.under ? 1.7 : 1);
function step(r, dt, pace) {
  const old = r.d;
  for (const k of ['stun', 'safe', 'slide', 'boost', 'shield', 'magnet', 'slow', 'boots', 'smash', 'cool']) r[k] = Math.max(0, r[k] - dt);
  r.d += speedOf(r, pace) * dt;
  const before = r.y;
  r.vy -= 28 * dt; r.y += r.vy * dt;
  if (r.under && r.d >= r.under.d1) { // the exit throws you back up to the track
    r.under = null; r.vy = 17; r.jumps = 1;
    if (r === player) sfx.launch();
  }
  let floor = r.under ? DEEP : 0;
  for (const p of platforms) if (r.d > p.d0 && r.d < p.d1 && before >= p.y - .05) floor = p.y;
  if (r.y <= floor && (floor !== 0 || before >= -.05)) { r.y = floor; r.vy = 0; r.jumps = 0; }
  if (r.under && r.y > DEEP + 1) { r.y = DEEP + 1; r.vy = Math.min(r.vy, 0); } // tunnel roof
  for (const p of pads) {
    if (p.d >= old - 1 && p.d <= r.d + 1 && r.y - p.y > -.1 && r.y - p.y < 1 && r.vy <= 0) {
      r.vy = 15; r.jumps = 1; r.slide = 0;
      if (r === player) sfx.launch();
    }
  }
  const was = r.line;
  r.line = r.vy === 0 && lines.some(l => r.d > l.d0 && r.d < l.d1 && Math.abs(r.y - l.y) < .1);
  if (r === player && r.line && !was) sfx.line();
  const tall = r.slide > 0 ? 1 : 1.95;
  for (const h of hazards) {
    if (r.broke.has(h)) continue;
    const reach = h.type === 'crate' && (r.smash || r.boost) ? 1.3 : 0;
    if (h.d + h.w / 2 + .25 < old || h.d - h.w / 2 - .25 - reach > r.d) continue;
    if (reach && r.y < h.y1 && r.y + tall > h.y0) {
      r.broke.add(h); (r === player ? h.mesh : h.back).setEnabled(false);
      for (const c of ['#f0a348', '#ffe2a8']) burst(dir * h.d, r.y + 1, c);
      if (r === player) { collected += 3; shake = .2; sfx.crash(); }
      continue;
    }
    if (r.y + tall <= h.y0 || r.y >= h.y1 || r.safe || r.boost) continue;
    r.safe = 1.3;
    if (r.shield) { r.shield = 0; if (r === player) sfx.power(); }
    else {
      r.stun = .9;
      if (r === player) { shake = .45; sfx.hit(); try { navigator.vibrate(80); } catch {} }
    }
    burst(dir * r.d, r.y + 1, '#ff3d6e');
  }
}
function draw(r, dt) {
  r.root.position.set(dir * r.d, r.y, r.z);
  r.root.rotation.y = dir * Math.PI / 2;
  const running = state === 'race' && r.done === null, air = r.vy !== 0, sliding = r.slide > 0 && !air;
  if (running) r.phase += dt * speedOf(r, 1) * 1.15;
  const s = running ? Math.sin(r.phase) : 0;
  r.hips.position.y = sliding ? .38 : .98 + (running && !air ? Math.abs(Math.cos(r.phase)) * .09 : 0);
  r.torso.rotation.x = sliding ? -1.15 : r.stun ? -.35 : running ? .28 : .05;
  r.legs.forEach(([hip, knee], i) => {
    const w = i ? -s : s;
    hip.rotation.x = sliding ? -1.45 + i * .25 : air ? (i ? .35 : -1.1) : -w * .85;
    knee.rotation.x = sliding ? i * .9 : air ? 1.3 : running ? .25 + Math.max(0, i ? Math.cos(r.phase) : -Math.cos(r.phase)) * 1.5 : 0;
  });
  r.arms.forEach(([shoulder, elbow], i) => {
    shoulder.rotation.x = sliding ? .9 : air ? -1.9 : (i ? -s : s) * .95;
    elbow.rotation.x = running ? -1.4 : -.2;
    if (r.smash && i) { shoulder.rotation.x = -1.6; elbow.rotation.x = 0; }
  });
  r.root.setEnabled(!(r.stun && Math.floor(r.phase * 2) % 2));
  r.bubble.setEnabled(r.shield > 0 || r.boost > 0);
  r.bubble.material = mat(r.boost ? '#ffd84a' : '#4aa8ff', .8, .22);
}
function finish() {
  state = 'menu';
  const before = rank();
  profile.wallet += collected; profile.total += collected; wear();
  const record_ = !run || player.done < run.time;
  if (record_) {
    run = { time: player.done, tape };
    try { localStorage.setItem('ne-ghost-v3', JSON.stringify(run)); } catch {}
    showRival();
  }
  const won = rival.done === null || player.done <= rival.done, key = 'ne4-best-' + level;
  let best = null;
  try { best = +localStorage.getItem(key) || null; if (!best || player.done < best) localStorage.setItem(key, best = player.done); } catch {}
  save();
  $('msg').innerHTML = `${won ? 'You win!' : 'The rival got there first.'}${record_ ? ' New best run saved.' : ''}<br>Time ${player.done.toFixed(1)}s · ${collected} gems · ${level}${best ? ` · best ${best.toFixed(1)}s` : ''}<br>Wallet ◆ ${profile.wallet}${rank() > before ? ` · New rank: ${RANKS[rank()][1]}!` : ''}`;
  $('go').textContent = 'Race again';
  $('panel').hidden = false;
  (won ? [523, 659, 784, 1046] : [392, 330, 262]).forEach((f, i) => tone(f, f, .18, 'triangle', .12, i * .13));
}

// Landscape game: when the phone is held upright, turn the whole game sideways
function fit() {
  app.classList.toggle('turn', innerHeight > innerWidth);
  engine.resize();
}
addEventListener('resize', fit);

let clock = 0, cx = 0, lift = 0;
function update(dt) {
  clock += dt;
  const pace = LEVELS[level].pace;
  if (state === 'count') {
    const was = Math.ceil(count); count -= dt;
    if (Math.ceil(count) !== was && count > 0) tone(520, 520, .12, 'sine', .1);
    $('count').textContent = Math.ceil(count);
    if (count <= 0) { state = 'race'; $('count').textContent = ''; tone(1040, 1040, .25, 'sine', .12); }
  } else if (state === 'race') {
    time += dt;
    step(player, dt, 1);
    record();
    if (rival.done === null) {
      if (ghost) replay(rival);
      else { think(rival, speedOf(rival, pace)); step(rival, dt, pace); if (rival.d >= LENGTH) rival.done = time; }
    }
    if ((beat += dt) > .25) { beat = 0; sfx.beat(Math.round(time * 4)); }
    for (const g of gems) {
      if (g.taken) continue;
      const dd = g.mesh.position.x - player.d, dy = g.mesh.position.y - (player.y + 1);
      if (player.magnet && Math.abs(dd) < 7) { g.mesh.position.x -= dd * Math.min(1, dt * 12); g.mesh.position.y -= dy * Math.min(1, dt * 12); }
      if (Math.abs(dd) < .8 && Math.abs(dy) < (player.slide ? .7 : 1.1)) {
        g.taken = true; g.mesh.setEnabled(false); collected++; sfx.gem(); burst(dir * player.d, g.mesh.position.y, '#4dffb0');
      }
    }
    for (const p of pickups) {
      if (!p.taken && Math.abs(p.d - player.d) < .9 && player.y < 1.6 && player.y > -1) { p.taken = true; p.mesh.setEnabled(false); player.held = p.kind; sfx.power(); }
    }
    if (player.d >= LENGTH) { player.done = time; finish(); }
  }
  for (const h of hazards) if (h.type === 'drone') { const y = 1.75 + Math.sin(clock * 3 + h.d) * .3; h.mesh.position.y = y; h.y0 = y - .35; h.y1 = y + .35; }
  for (const g of gems) if (!g.taken) g.mesh.rotation.y += dt * 3;
  for (const p of pickups) p.mesh.rotation.y += dt * 2;
  draw(player, dt); draw(rival, dt);
  // Keep the runner near the trailing edge so there is room to see what is coming
  cx = dir * (player.d + W * .24);
  if (state === 'shop') cx = 0;
  shake = Math.max(0, shake - dt);
  lift += ((player.y < 0 ? player.y * .9 : Math.max(0, player.y - 1) * .7) - lift) * Math.min(1, dt * 6);
  camera.position.set(cx + (Math.random() - .5) * shake, 2.7 + lift + (Math.random() - .5) * shake, -16);
  camera.rotation.set(.085, 0, 0);
  drawTail(dt);
  const shopping = state === 'shop';
  rival.root.scaling.setAll(shopping ? 0 : 1);
  if (shopping) {
    camera.position.set(1.5, 1.9, -7); camera.rotation.set(.1, 0, 0);
    player.root.rotation.y = 2.5 + Math.sin(clock) * .5; // turn to show the runner
  }
  sky.position.x = cx;
  for (const s of streaks) {
    s.setEnabled(state === 'race' && (player.boost > 0 || player.d > LENGTH * .5));
    s.position.x += -dir * (player.boost ? 45 : 14) * dt + dir * speedOf(player, 1) * dt * (state === 'race');
    if (Math.abs(s.position.x - cx) > W / 2) s.position.x = cx + dir * W / 2 * .98;
  }
  for (const s of sparks) {
    if (s.t <= 0) continue;
    s.t -= dt; s.v.y -= 14 * dt; s.m.position.addInPlace(s.v.scale(dt));
    if (s.t <= 0) s.m.position.y = -9;
  }
  const next = shortcuts.find(s => player.d > s.d0 - 30 && player.d < s.d0);
  $('tip').textContent = state !== 'race' ? '' : player.under ? 'SHORTCUT!' : !next ? '' : next.d0 - player.d < 11 ? 'TAP SLIDE NOW' : 'Shortcut ahead';
  $('time').textContent = time.toFixed(1) + 's';
  $('gems').textContent = '◆ ' + collected;
  $('pos').textContent = (profile.name ? profile.name + ' · ' : '') + (player.d >= rival.d ? '1st' : '2nd');
  $('bp').disabled = !player.held;
  $('bp').textContent = player.held ? player.held.toUpperCase() : 'POWER';
  for (const [id, r] of [['me', player], ['foe', rival]]) {
    const pct = Math.min(100, r.d / LENGTH * 100) + '%';
    $(id).style.right = dir < 0 ? pct : 'auto'; $(id).style.left = dir < 0 ? 'auto' : pct;
    $(id).style.marginLeft = '-6px';
  }
}
choose(level); reset(player); reset(rival); buildWorld(); orient(); wear(); fit();
engine.runRenderLoop(() => { update(Math.min(.05, engine.getDeltaTime() / 1000)); scene.render(); });
