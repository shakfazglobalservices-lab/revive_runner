const B = BABYLON, $ = id => document.getElementById(id);
const canvas = $('c'), app = $('app');
const engine = new B.Engine(canvas, true, {}, true);
const scene = new B.Scene(engine);
scene.clearColor = new B.Color4(.027, .039, .1, 1);
scene.fogMode = B.Scene.FOGMODE_LINEAR; scene.fogStart = 22; scene.fogEnd = 75;
scene.fogColor = new B.Color3(.027, .039, .1);
const hemi = new B.HemisphericLight('h', new B.Vector3(-.3, 1, -.7), scene);
hemi.intensity = .72; hemi.groundColor = new B.Color3(.22, .16, .42);
new B.DirectionalLight('sun', new B.Vector3(.5, -.6, .65), scene).intensity = .65;
const camera = new B.FreeCamera('cam', new B.Vector3(0, 3.6, -15), scene);
camera.fovMode = B.Camera.FOVMODE_HORIZONTAL_FIXED; camera.fov = 1.45 * .66;

const COURSE_LENGTH = 1600, W = 24;
const RACE_LENGTHS = [720, 960, 1200, 1500];
const LEVELS = {
  easy: { pace: .93, miss: .22, short: .25, reaction: .34, power: .08 },
  normal: { pace: .97, miss: .11, short: .5, reaction: .34, power: .2 },
  hard: { pace: 1, miss: .03, short: .75, reaction: .34, power: .45 },
  veryhard: { pace: 1.04, miss: .018, short: .86, reaction: .28, power: .65 },
  superhard: { pace: 1.08, miss: .008, short: .94, reaction: .23, power: .82 },
  impossible: { pace: 1.11, miss: .002, short: .985, reaction: .18, power: .94 }
};
let level = 'normal', muted = false, raceLength = 720, raceMode = 'bot', selectedRaceLength = 0;
window.selectedRaceLength = selectedRaceLength;
const dir = 1; // runners head to the right of the screen

const mats = {};
function mat(hex, glow = .25, alpha = 1) {
  const key = hex + glow + alpha;
  if (!mats[key]) {
    const m = new B.StandardMaterial(key, scene), c = B.Color3.FromHexString(hex);
    m.diffuseColor = c; m.emissiveColor = c.scale(glow); m.specularColor = B.Color3.Black(); m.alpha = alpha;
    m.neon = glow >= .9 && alpha === 1;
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

// Soft glow around neon parts only
const halo = new B.GlowLayer('glow', scene, { mainTextureFixedSize: 256, blurKernelSize: 24 });
halo.intensity = .72;
// Premium lighting/post-processing pass: subtle bloom, contrast, and FXAA.
// Keep the pipeline light enough for mid-range mobile devices.
try {
  const renderFx = new B.DefaultRenderingPipeline('revived-render-fx', true, scene, [camera]);
  renderFx.fxaaEnabled = true;
  renderFx.samples = 1;
  renderFx.bloomEnabled = true;
  renderFx.bloomThreshold = .78;
  renderFx.bloomWeight = .22;
  renderFx.bloomKernel = 48;
  renderFx.imageProcessingEnabled = true;
  renderFx.imageProcessing.exposure = 1.04;
  renderFx.imageProcessing.contrast = 1.12;
} catch (e) { console.warn('Optional post-processing unavailable; using base renderer.', e); }
halo.customEmissiveColorSelector = (mesh, sub, m, out) => {
  const e = m && m.neon ? m.emissiveColor : null;
  out.set(e ? e.r : 0, e ? e.g : 0, e ? e.b : 0, e ? 1 : 0);
};
function gloss(name, hex, glow, shine = .5, alpha = 1) {
  const m = new B.StandardMaterial(name, scene), c = B.Color3.FromHexString(hex);
  m.diffuseColor = c; m.emissiveColor = c.scale(glow); m.alpha = alpha;
  m.specularColor = new B.Color3(shine, shine, shine); m.specularPower = 48;
  return m;
}
const tube = (h, d, x, y, z, m, p, sides = 12, top = d) => place(B.MeshBuilder.CreateCylinder('t', { height: h, diameterBottom: d, diameterTop: top, tessellation: sides }, scene), x, y, z, m, p);
const ring = (d, t, x, y, z, m, p) => place(B.MeshBuilder.CreateTorus('r', { diameter: d, thickness: t, tessellation: 20 }, scene), x, y, z, m, p);
const orb = (s, x, y, z, m, p, seg = 16) => place(B.MeshBuilder.CreateSphere('o', { diameter: s, segments: seg }, scene), x, y, z, m, p);

// Seeded random so every race runs the same course
let seed = 626;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

// Shortcut tunnels under the track: [drop point, exit]
const shortcuts = [{ d0: 170, d1: 235 }, { d0: 465, d1: 530 }], DEEP = -3.6;
// World: everything on the track is stored by distance d, shown at x = dir * d
const world = new B.TransformNode('world', scene);
const hazards = [], platforms = [], slopes = [], pits = [], slipperyZones = [], gems = [], arenaGems = [], pickups = [], lines = [], pads = [], finishParts = [];
// Raised line to run on
function rail(d0, d1, y) {
  platforms.push({ d0, d1, y });
  const len = d1 - d0, mid = d0 + len / 2;
  box(len, .34, 1.9, mid, y - .18, .35, mat('#46557a', .22), world);
  box(len, .07, .08, mid, y, -.62, mat('#4dffb0', 1), world);
  box(len - .5, .1, 1.7, mid, y - .39, .35, mat('#232c48', .25), world);
  for (const x of [d0 + .12, d1 - .12]) box(.3, .46, 2, x, y - .23, .35, mat('#ffb02e', .5), world);
  for (let x = d0 + 2; x < d1 - 1; x += 3) box(.14, .16, .05, x, y - .2, -.62, mat('#aeb9dc', .35), world);
  for (let x = d0 + 1; x < d1; x += 8) box(.24, y - .4, .24, x, (y - .4) / 2, 1.3, mat('#46557a', .22), world);
}
// Yellow line: run on it to go faster
function line(d0, d1, y) {
  lines.push({ d0, d1, y });
  const len = d1 - d0, mid = d0 + len / 2;
  box(len, .08, 1.9, mid, y + .02, .2, mat('#ffd84a', .85), world);
  box(len, .2, .08, mid, y, -.8, mat('#ffd84a', 1), world);
}
function slope(d0, d1, y0, y1) {
  slopes.push({ d0, d1, y0, y1 });
  const len = d1 - d0, angle = Math.atan2(y1 - y0, len), mid = d0 + len / 2;
  const ramp = box(len, .28, 1.9, mid, (y0 + y1) / 2 - .14, .35, mat('#3f6b91', .38), world);
  ramp.rotation.z = -angle;
  box(len, .07, .08, mid, (y0 + y1) / 2 + .02, -.62, mat('#ffb02e', .9), world).rotation.z = -angle;
  for (let d = d0 + 4; d < d1; d += 6) {
    const t = (d - d0) / len, y = y0 + (y1 - y0) * t;
    box(.16, .12, 1.7, d, y + .03, .35, mat('#a9eaff', .45), world).rotation.z = -angle;
  }
}
function slippery(d0, d1) {
  slipperyZones.push({ d0, d1 });
  const len = d1 - d0, mid = d0 + len / 2;
  box(len, .025, 1.85, mid, .025, .35, mat('#ff304f', .8, .7), world);
  for (let d = d0 + 3; d < d1; d += 5) {
    const mark = box(.12, .05, 1.65, d, .07, .35, mat('#ffd84a', 1), world); mark.rotation.z = -.45;
  }
}
function pit(d0, width) {
  pits.push({ d0, d1: d0 + width });
  const mid = d0 + width / 2;
  box(width, .03, 1.95, mid, -.015, .35, mat('#090611', .05), world);
  for (const d of [d0, d0 + width]) {
    box(.12, .75, 2.2, d, .35, .35, mat('#ff304f', .9), world);
    orb(.2, d, .78, 0, mat('#ff304f', 1), world, 8);
  }
  box(width, .06, .07, mid, .82, -.72, mat('#ff304f', 1), world);
}
// Launch pad: throws a runner up to the line above
function pad(d, y) {
  pads.push({ d, y });
  box(1.5, .16, 2.2, d, y + .08, .2, mat('#ff8a1f', .9), world);
  for (let i = 0; i < 3; i++) box(.9 - i * .25, .1, .08, d, y + .35 + i * .22, -.9, mat('#ff8a1f', 1), world);
}
// Lit windows for the towers, painted once
function windows(colour) {
  const t = new B.DynamicTexture('win', { width: 64, height: 128 }, scene, true), c = t.getContext();
  c.fillStyle = '#000'; c.fillRect(0, 0, 64, 128);
  for (let y = 4; y < 124; y += 9) for (let x = 3; x < 62; x += 10) {
    if (Math.random() > .62) continue;
    c.fillStyle = Math.random() < .82 ? colour : '#ffe7a8'; c.fillRect(x, y, 5, 4);
  }
  t.update(); t.wrapU = t.wrapV = 1; t.uScale = 2;
  const m = new B.StandardMaterial('tower', scene);
  m.diffuseColor = B.Color3.FromHexString('#1b2150'); m.emissiveColor = B.Color3.Black(); m.emissiveTexture = t;
  m.specularColor = new B.Color3(.25, .25, .4);
  return m;
}
// City behind the track and the structure holding it up. Everything here is fixed, so it is merged to stay fast
// Faceted rock ranges with pale peaks
function mountains(end, keep) {
  const stone = gloss('stone', '#ffffff', .1, .08);
  stone.emissiveColor = new B.Color3(.035, .03, .09);
  const low = B.Color3.FromHexString('#2b2c5e'), mid = B.Color3.FromHexString('#4a5594'), peak = B.Color3.FromHexString('#c9d6ff');
  const jit = (x, y, z, k) => (Math.abs(Math.sin(x * 12.9 + y * 78.2 + z * 37.7 + k) * 43758.5) % 1) - .5;
  [[27, 1.6, 3, 7], [43, 3.5, 5, 10]].forEach(([z, min, range, gap], layer) => {
    for (let d = -60, n = 0; d < end + 70; d += gap + rnd() * 4, n++) {
      const top = min + rnd() * range - 2, H = top + 9, W = 8 + rnd() * 7 + layer * 4;
      const m = B.MeshBuilder.CreateCylinder('mt', { height: H, diameterBottom: W, diameterTop: 0, tessellation: 7, subdivisions: 6 }, scene);
      const p = m.getVerticesData('position');
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i], y = p[i + 1], q = p[i + 2], r = Math.hypot(x, q);
        if (r < .01) continue;
        const k = 1 + jit(Math.round(x * 100), Math.round(y * 100), Math.round(q * 100), n) * .55;
        p[i] = x * k; p[i + 2] = q * k; p[i + 1] = y + jit(Math.round(q * 100), Math.round(x * 100), Math.round(y * 100), n) * H * .07;
      }
      m.updateVerticesData('position', p);
      m.convertToFlatShadedMesh();
      const v = m.getVerticesData('position'), colours = [];
      for (let i = 0; i < v.length; i += 9) {
        const h = (v[i + 1] + v[i + 4] + v[i + 7]) / 3 / H + .5, c = h > .82 ? peak : h > .6 ? mid : low;
        for (let j = 0; j < 3; j++) colours.push(c.r, c.g, c.b, 1);
      }
      m.setVerticesData('color', colours);
      m.position.set(d, H / 2 - 9, z + rnd() * 3); m.material = stone; m.parent = world;
      keep(m);
    }
  });
}
function scenery(end) {
  seed = 2077;
  const parts = new Map(); // one bucket per material and stretch of track
  const keep = mesh => {
    const key = mesh.material.name + '|' + Math.floor(mesh.position.x / 90);
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(mesh);
    return mesh;
  };
  const skins = ['#2f8fc4', '#8a52c4', '#36b893'].map(windows);
  const hull = mat('#202a5e', .3), steel = mat('#3a4785', .25);
  const neon = [mat('#2ee6ff', .95), mat('#a24bff', .95), mat('#ff4ad2', .95)];
  [[10, -.6, 2, 9], [19, 0, 2.8, 14]].forEach(([z, low, range, gap], layer) => {
    for (let d = -40; d < end + 40; d += gap + rnd() * 4) {
      const h = low + rnd() * range, w = 2 + rnd() * 2.4, kind = Math.floor(rnd() * 4), base = -7, tall = h - base;
      const skin = skins[Math.floor(rnd() * 3)], glow = neon[Math.floor(rnd() * 3)], zz = z + rnd() * 3;
      keep(tube(tall, w, d, base + tall / 2, zz, skin, world, kind === 1 ? 6 : 14, kind === 2 ? w * .55 : w));
      const tw = kind === 2 ? w * .55 : w;
      keep(ring(tw + .08, .09, d, h - .05, zz, glow, world));
      if (kind === 0) keep(orb(tw * .96, d, h, zz, hull, world, 10)); // dome
      else if (kind === 1) { keep(tube(1.6, .12, d, h + .8, zz, steel, world, 6)); keep(orb(.24, d, h + 1.65, zz, glow, world, 6)); }
      else if (kind === 2) { keep(tube(1.2, tw, d, h + .6, zz, hull, world, 14, 0)); }
      else keep(ring(w + 1.1, .16, d, h - 1.4, zz, glow, world));
      if (layer === 0 && rnd() < .4) { const pipe = tube(gap, .22, d + gap / 2, -.2 + rnd(), zz, steel, world, 8); pipe.rotation.z = Math.PI / 2; keep(pipe); }
    }
  });
  // Deck plating, guard lights and the frame underneath
  for (let d = -30; d < end; d += 4) {
    keep(box(.06, .012, 4.9, d, .006, .8, mat('#0d1230', .3), world));
    keep(box(1.6, .014, .09, d + 2, .008, -.95, mat('#2ee6ff', .5), world));
    keep(box(1.6, .014, .09, d + 2, .008, 2.5, mat('#a24bff', .5), world));
    keep(box(.14, .7, .14, d, .35, 3.15, steel, world));
    keep(orb(.17, d, .74, 3.15, neon[1], world, 6));
  }
  const bar = tube(end + 60, .09, end / 2 - 20, .6, 3.15, steel, world, 6); bar.rotation.z = Math.PI / 2;
  mountains(end, keep);
  // The track is the top of a solid armoured wall. It opens where a shortcut tunnel runs
  const plate = mat('#3b4a70', .2), edge = mat('#66779f', .25), seam = mat('#121830', .3), bolt = mat('#c3cde8', .3), amber = mat('#ffb02e', .55);
  for (let d = -30, n = 0; d < end; d += 4, n++) {
    const open = shortcuts.some(s => d > s.d0 - 5 && d < s.d1 + 6), top = open ? DEEP - .35 : -1;
    keep(box(4, 8, .5, d, top - 4, -1.15, seam, world));
    for (let row = 0; row < 2; row++) {
      const y = top - .72 - row * 1.34;
      keep(box(3.78, 1.22, .2, d, y, -1.46, plate, world));
      keep(box(3.78, .09, .06, d, y + .57, -1.58, edge, world));
      for (const x of [-1.66, 1.66]) for (const dy of [-.36, .36]) keep(orb(.13, d + x, y + dy, -1.57, bolt, world, 4));
      if ((n + row) % 3 === 0) for (let k = 0; k < 4; k++) keep(box(1.7, .07, .05, d, y - .3 + k * .2, -1.58, seam, world));
      if ((n + row) % 3 === 1) for (let k = -1; k <= 1; k++) { const c = box(.16, .7, .05, d + k * .55, y, -1.58, amber, world); c.rotation.z = -.6; keep(c); }
    }
    if (!open && n % 3 === 0) keep(box(.55, 8, .5, d + 2, -5, -1.6, edge, world));
  }
  for (const list of parts.values()) {
    const parent = list[0].parent || world, m = list[0].material;
    list.forEach(x => x.parent = null); // world sits at the origin, so positions stay the same
    const one = list.length > 1 ? B.Mesh.MergeMeshes(list, true, true) : list[0];
    one.material = m; one.parent = parent; one.isPickable = false;
  }
}
function buildWorld() {
  seed = 626;
  const end = COURSE_LENGTH + 40, mid = end / 2 - 20;
  box(end + 60, 1, 5, mid, -.5, .8, mat('#2b3658', .22), world);
  box(end + 60, .1, .1, mid, 0, -1.7, mat('#2ee6ff', 1), world);
  for (let d = -30; d < end; d += 4) box(.5, .13, .05, d, -.58, -1.73, mat('#ffb02e', .4), world);
  scenery(end);
  // Slopes are slower alternate pathways; players can jump off them or use them as safe routes.
  slope(285, 335, 0, 1.1);
  slope(610, 675, 0, .85);
  slope(930, 1000, .2, 1.35);
  slope(1260, 1325, 0, 1.05);
  slippery(520, 552); slippery(1070, 1110); slippery(1460, 1500);
  pit(385, 16); pit(820, 20); pit(1160, 18); pit(1410, 22);
  seed = 712017690; // the course starts here, so scenery changes never move the obstacles
  let d = 34, since = 0, n = 0, sections = 0, covered = 0; // covered: distance up to which raised lines run overhead
  while (d < COURSE_LENGTH - 30) {
    if (++since > 3 && d > covered + 10 && d < COURSE_LENGTH - 75 && !shortcuts.some(s => d + 62 > s.d0 - 12 && d - 8 < s.d1 + 12)) {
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
    let type = roll < .27 ? 'low' : roll < .48 ? 'high' : roll < .65 || under || since < 2 ? 'wall' : roll < .75 ? 'drone' : roll < .84 ? 'tnt' : roll < .92 ? 'laser' : 'mine';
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
    if (type === 'tnt') { h.y0 = 0; h.y1 = 1.2; h.mesh = box(.72, 1.2, 1.35, d, .6, .35, mat('#ff304f', .85), world); box(.5, .08, .08, d, 1.24, -.05, mat('#ffd84a', 1), world); }
    if (type === 'laser') { h.y0 = .15; h.y1 = 1.95; h.mesh = box(.18, 1.8, 2.3, d, 1.05, .35, mat('#ff174f', 1, .72), world); ring(.52, .06, d, 1.05, -.85, mat('#ff304f', 1), world); }
    if (type === 'mine') { h.y0 = .65; h.y1 = 1.25; h.mesh = ball(.7, d, .82, .35, mat('#ff304f', 1), world, 10); ring(.85, .05, d, .82, .35, mat('#ffd84a', 1), world); }
    if (type === 'low' || type === 'wall' || type === 'high') for (const z of [-1.48, 1.48]) {
      const post = tube(h.y1 - h.y0 + .18, .22, 0, 0, z, mat('#c8d4ff', .25), h.mesh, 10);
      orb(.26, 0, (h.y1 - h.y0) / 2 + .16, z, mat(type === 'high' ? '#ffd84a' : type === 'wall' ? '#c884ff' : '#ff3d6e', 1), h.mesh, 8);
    }
    hazards.push(h);
    if (!under) for (let i = -2; i <= 2; i++) gem(d + i * 1.1, type === 'high' ? .5 : 2.6 - i * i * .28);
    const gap = 13.5 + rnd() * 3;
    if (!under && since === 2) line(d + 2, d + gap - 7, 0);
    if (++n % 4 === 2) pickup(d + 4, ['boost', 'boots', 'shield', 'boots', 'magnet', 'boost'][Math.floor(n / 4) % 6]);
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
  // Chrono Cores sit midway between two obstacles, away from the shortcuts
  for (const want of [90, 330, 580]) {
    const spots = hazards.slice(1).map((h, i) => (h.d + hazards[i].d) / 2)
      .filter(d => !shortcuts.some(s => d > s.d0 - 14 && d < s.d1 + 8) && !platforms.some(p => d > p.d0 - 4 && d < p.d1 + 4) && !cores.some(c => Math.abs(c.d - d) < 110) && !pickups.some(p => Math.abs(p.d - d) < 3));
    core(spots.sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0]);
  }
  for (const z of [-1.6, 2.4]) finishParts.push(box(.4, 6, .4, COURSE_LENGTH, 3, z, mat('#ffd84a', .9), world));
  finishParts.push(box(.6, .7, 4.4, COURSE_LENGTH, 6, .4, mat('#ffd84a', .9), world));
  finishParts.push(box(2.5, .08, .08, COURSE_LENGTH, 5.35, -.9, mat('#ffffff', 1), world));
}
// Stack of breakable blocks
function crate(d, y, count, z) {
  const tones = ['#72e7ff', '#b8f7ff', '#5fc4e8'];
  const block = (i, dy, parent) => {
    const m = box(.9, .84, 1.3, parent ? 0 : d, dy, parent ? 0 : z, mat(tones[i % 3], .65, .62), parent || world);
    box(.92, .08, 1.32, 0, 0, 0, mat('#e9ffff', .95, .8), m);
    box(.08, .84, 1.32, 0, 0, 0, mat('#e9ffff', .95, .8), m);
    const crack = box(.035, .5, .035, 0, 0, .67, mat('#ffffff', 1), m); crack.rotation.z = (i % 2 ? -.55 : .55);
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
function arenaGem(d, y) {
  const m = B.MeshBuilder.CreatePolyhedron('arena-g', { type: 1, size: .25 }, scene);
  place(m, d, y, 0, mat('#ffd84a', 1), world); arenaGems.push({ d, y, mesh: m, taken: false }); m.setEnabled(false);
}
const POWERS = { shield: '#4aa8ff', boost: '#ffd84a', magnet: '#ff4ad2', boots: '#ff8a1f' };
const SLOW = .5, cores = [];
function core(d) {
  const root = joint(d, 1.15, world);
  const gem_ = place(B.MeshBuilder.CreatePolyhedron('core', { type: 1, size: .27 }, scene), 0, 0, 0, mat('#d9a6ff', 1), root);
  gem_.scaling.y = 1.5;
  const rings = [0, 1].map(i => ring(1.05, .065, 0, 0, 0, mat(i ? '#ffffff' : '#c45bff', 1), root));
  cores.push({ d, mesh: root, rings });
}
function useCore() {
  const others = foes().filter(r => r.done === null);
  if (state !== 'race' || !player.cores || !others.length || others.some(r => r.slow)) return;
  player.cores--; slowFoes(5 + (artifactEquipped('chronoLens') ? 2 * artifactLevel('chronoLens') : 0));
  tone(900, 120, .7, 'sine', .14); tone(450, 60, .9, 'triangle', .1, .05);
}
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
// An astronaut: pressure suit, glass helmet with a face inside, and a jet pack
const suitMetal = gloss('metal', '#cdd6ee', .18, .7), suitDark = gloss('dark', '#2a3154', .2, .25);
const glass = gloss('glass', '#9fdcff', .1, 1, .2), face = gloss('face', '#a9714f', .22, .12), hair = gloss('hair', '#1c1210', .1, .1);
glass.backFaceCulling = true;
function makeRunnerLegacy(color, z) {
  const root = joint(0, 0, null), body = joint(0, 0, root), suit = mat(color, .4), white = mat('#ffffff', .9);
  const cloth = gloss('cloth' + z, '#eef2ff', .16, .3);
  cloth.diffuseColor = B.Color3.Lerp(new B.Color3(.93, .95, 1), B.Color3.FromHexString(color), .68);
  cloth.emissiveColor = cloth.diffuseColor.scale(.26);
  const hips = joint(0, .98, body), torso = joint(0, 0, hips);
  orb(.44, 0, .03, 0, cloth, hips).scaling.set(1, .72, .82);
  ring(.4, .085, 0, .14, 0, suit, torso).scaling.z = .85;
  cap(.74, .235, 0, .44, 0, cloth, torso).scaling.set(1.08, 1, .84);
  orb(.54, 0, .6, 0, cloth, torso).scaling.set(1.08, .8, .78);
  // Chest control unit
  box(.27, .2, .07, 0, .52, .215, suitDark, torso);
  [['#4dffb0', -.075], ['#ffd84a', 0], ['#ff3d6e', .075]].forEach(([c, x]) => orb(.045, x, .56, .255, mat(c, 1), torso, 6));
  box(.18, .03, .02, 0, .47, .255, suit, torso);
  for (const x of [-.13, .13]) box(.07, .3, .04, x, .66, .2, suit, torso).rotation.x = -.18;
  ring(.34, .075, 0, .81, 0, suitMetal, torso);
  // Head inside the helmet
  orb(.29, 0, 1.03, .03, face, torso);
  orb(.3, 0, 1.075, -.005, hair, torso).scaling.set(1.02, .78, 1);
  for (const x of [-.055, .055]) orb(.034, x, 1.045, .168, suitDark, torso, 6);
  box(.07, .014, .02, 0, .965, .165, suitDark, torso);
  const shell = place(B.MeshBuilder.CreateSphere('shell', { diameter: .55, segments: 20, slice: .64, sideOrientation: B.Mesh.DOUBLESIDE }, scene), 0, 1.04, 0, cloth, torso);
  shell.rotation.x = -Math.PI / 2;
  orb(.53, 0, 1.04, 0, glass, torso, 20);
  ring(.49, .045, 0, 1.04, .115, suit, torso).rotation.x = Math.PI / 2;
  for (const x of [-.285, .285]) { tube(.06, .13, x, 1.04, 0, suitMetal, torso).rotation.z = Math.PI / 2; orb(.05, x * 1.13, 1.04, 0, white, torso, 6); }
  // Jet pack with two tanks; flames show while airborne or boosting
  box(.42, .52, .2, 0, .5, -.29, suitMetal, torso);
  box(.3, .06, .03, 0, .66, -.4, suit, torso);
  const flames = [-.13, .13].map(x => {
    cap(.56, .085, x, .52, -.42, cloth, torso);
    ring(.18, .028, x, .62, -.42, suit, torso);
    tube(.1, .13, x, .2, -.4, suitDark, torso, 10, .08);
    const f = joint(x, .15, torso); f.position.z = -.4;
    tube(.4, .02, 0, -.2, 0, mat('#59d8ff', 1), f, 10, .13);
    tube(.22, .01, 0, -.11, 0, mat('#ffffff', 1), f, 8, .08);
    return f;
  });
  const limb = (x, y, parent, len, r, endPart) => {
    const a = joint(x, y, parent);
    orb(r * 2.35, 0, 0, 0, cloth, a, 10);
    cap(len + .08, r, 0, -len / 2, 0, cloth, a);
    ring(r * 2.05, .035, 0, -len * .55, 0, suit, a);
    const b = joint(0, -len, a);
    orb(r * 2.1, 0, 0, 0, suitDark, b, 10);
    cap(len + .04, r * .9, 0, -len / 2, 0, cloth, b);
    endPart(b, len, r);
    return [a, b];
  };
  const legs = [-.15, .15].map(x => limb(x, 0, hips, .48, .125, (b, len, r) => {
    tube(.14, r * 2.15, 0, -len + .1, 0, suitMetal, b);
    box(.21, .13, .3, 0, -len, .06, suit, b);
    orb(.21, 0, -len, .2, suit, b, 8).scaling.set(1, .62, 1);
    box(.23, .045, .42, 0, -len - .075, .085, suitDark, b);
  }));
  const arms = [-.33, .33].map(x => limb(x, .7, torso, .36, .095, (b, len) => {
    ring(.19, .045, 0, -len + .07, 0, suit, b);
    orb(.17, 0, -len - .02, .01, suitDark, b, 10).scaling.set(.9, 1.1, 1);
  }));
  // Layered exoskeleton: hard plates sit over the soft suit so the runner reads as a sci-fi combat robot.
  const armorMaterial = gloss('exo-armor' + z, '#d9e9ff', .32, .85), armorGlow = mat('#b9f8ff', 1);
  armorMaterial.diffuseColor = B.Color3.Lerp(new B.Color3(.08, .12, .25), B.Color3.FromHexString(color), .34);
  armorMaterial.emissiveColor = armorMaterial.diffuseColor.scale(.3);
  const armor = [];
  const plate = (w, h, d, x, y, z0, rot = 0) => { const p = box(w, h, d, x, y, z0, armorMaterial, torso); p.rotation.z = rot; armor.push(p); return p; };
  plate(.25, .48, .13, -.2, .47, .24, -.12); plate(.25, .48, .13, .2, .47, .24, .12);
  plate(.22, .34, .14, -.16, .12, .25, -.08); plate(.22, .34, .14, .16, .12, .25, .08);
  [-.38, .38].forEach(x => { const shoulder = orb(.32, x, .62, .04, armorMaterial, torso, 12); shoulder.scaling.set(1.05, .78, .9); armor.push(shoulder); });
  [-.15, .15].forEach(x => { plate(.19, .36, .15, x, -.2, .18); plate(.17, .4, .14, x, -.65, .18); });
  // Hexagonal reactor cells echo the reference design and remain visible at game scale.
  [-.12, 0, .12].forEach((x, i) => {
    const cell = ring(.13, .028, x, .57 + (i % 2) * .11, .315, armorGlow, torso); cell.rotation.x = Math.PI / 2; armor.push(cell);
    orb(.035, x, .57 + (i % 2) * .11, .325, mat(i === 1 ? '#ffffff' : '#4deaff', 1), torso, 6);
  });
  const visorLight = box(.22, .035, .018, 0, 1.02, .29, mat('#dfffff', 1), torso);
  armor.push(visorLight);
  const bubble = ball(2.3, 0, 1.1, 0, mat('#4aa8ff', .8, .22), root);
  return { root, body, hips, torso, legs, arms, bubble, cloth, flames, armor, armorMaterial, z, phase: z };
}
const makeRunner = window.makeRobotRunner || makeRunnerLegacy;
const player = makeRunner('#2ee6ff', -.45), rival = makeRunner('#ff9b2e', 1.15);
const runners = [player, rival]; // live.js adds more when a room has three or four players
let net = null, shared = null; // set by live.js; shared = the host's race settings
const foes = () => net?.active ? net.foes() : [rival];
function slowFoes(secs) {
  for (const r of foes().filter(r => r.done === null)) { r.slow = secs; burst(dir * r.d, r.y + 1.2, '#c45bff'); }
  if (net?.active) net.slow(secs);
}

// Profile, saved on this device
const ITEMS = {
  suit: [
    ['Cyan', 0, '#2ee6ff'], ['Lime', 300, '#7dff4a'], ['Pink', 400, '#ff4ad2'], ['Gold', 800, '#ffd84a'], ['Frost', 1200, '#e8f4ff'],
    ['Violet', 1400, '#a24bff'], ['Coral', 1600, '#ff6a3d'], ['Aurora', 1800, '#7fffd4'], ['Solar', 2200, '#ff9b2e'], ['Void', 2600, '#7770ff'],
    ['Ruby', 3000, '#ff3d55'], ['Toxic', 3400, '#b7ff3c'], ['Ocean', 3800, '#3d8dff'], ['Rose', 4200, '#ff77b7'], ['Prism', 5000, '#ffffff']
  ],
  helmet: [
    ['Visor', 0], ['Fin', 500], ['Antennae', 700], ['Halo', 900], ['Crown', 1100], ['Horns', 1300],
    ['Radar', 1500], ['Spikes', 1800], ['Comet', 2100], ['Knight', 2400], ['Orbiter', 2800], ['Wings', 3200], ['Crescent', 3600]
  ],
  trail: [
    ['None', 0], ['Sparks', 600, '#ffd84a'], ['Ribbon', 1000, '#ff4ad2'], ['Plasma', 1200, '#2ee6ff'], ['Ember', 1400, '#ff6a3d'], ['Frostbite', 1600, '#b9f6ff'],
    ['Toxic', 1800, '#b7ff3c'], ['Nova', 2200, '#ffffff'], ['Void', 2600, '#a24bff'], ['Comet', 3000, '#7dffef'], ['Rosegold', 3400, '#ff9b75'], ['Aurora', 4000, '#7fffd4'], ['Eclipse', 5000, '#7770ff']
  ]
};
const RANKS = [
  [0, 'Rookie'], [500, 'Runner'], [1000, 'Sprinter'], [1800, 'Strider'], [2800, 'Ace'], [4000, 'Elite'],
  [5500, 'Vanguard'], [7500, 'Comet'], [10000, 'Nova'], [13000, 'Orbit'], [16500, 'Starlord'], [20500, 'Cosmonaut'],
  [25000, 'Astral'], [30000, 'Nebula'], [36000, 'Supernova'], [43000, 'Eclipse'], [51000, 'Legend'], [60000, 'Mythic'], [75000, 'Revived']
];
const DEFAULT_ARTIFACTS = [
  { id: 'gemAmplifier', name: 'Gem Amplifier', icon: '◆×', max: 3, costs: [12000, 28000, 60000], desc: 'Multiplies gems collected by ×2, ×5, then ×10.' },
  { id: 'jetpack', name: 'Jet Harness', icon: '✦', max: 3, costs: [18000, 36000, 80000], desc: 'Activating the artifact launches an automatic jet boost.' },
  { id: 'hovercar', name: 'Hovercar Pod', icon: '▰', max: 3, costs: [24000, 50000, 100000], desc: 'Adds automatic cruising speed and collision protection.' },
  { id: 'helipad', name: 'Helipad Beacon', icon: '✈', max: 3, costs: [20000, 45000, 90000], desc: 'Summons a lift at race start and softens hard landings.' },
  { id: 'portalCore', name: 'Portal Core', icon: '◉', max: 3, costs: [30000, 70000, 140000], desc: 'Creates a portal to the next race milestone.' },
  { id: 'glassKata', name: 'Glass-Kata Seal', icon: '✧', max: 3, costs: [15000, 32000, 70000], desc: 'Extends smash reach and rewards glass breaks.' },
  { id: 'chronoLens', name: 'Chrono Lens', icon: '◌', max: 3, costs: [26000, 56000, 120000], desc: 'Makes Chrono Core slow motion last longer.' },
  { id: 'slopeGrips', name: 'Slope Grips', icon: '⌁', max: 3, costs: [10000, 22000, 50000], desc: 'Reduces the speed penalty on uphill pathways.' },
  { id: 'magnet', name: 'Magnet Array', icon: '🧲', max: 3, costs: [22000, 48000, 110000], desc: 'Pulls nearby gems for 10, 20, or 30 seconds.' }
];
let ARTIFACTS = DEFAULT_ARTIFACTS;
const profile = { name: '', wallet: 0, total: 0, owned: [], suit: 'Cyan', helmet: 'Visor', trail: 'None', artifacts: {}, equippedArtifacts: [] };
try { Object.assign(profile, JSON.parse(localStorage.getItem('ne-profile')) || {}); } catch {}
profile.artifacts = profile.artifacts && typeof profile.artifacts === 'object' ? profile.artifacts : {};
profile.equippedArtifacts = Array.isArray(profile.equippedArtifacts) ? profile.equippedArtifacts : [];
const save = () => {
  profile.saved_at = Date.now();
  try { localStorage.setItem('ne-profile', JSON.stringify(profile)); } catch {}
  window.onSave?.(); // cloud.js copies it online
};
const rank = () => RANKS.reduce((n, [need], i) => profile.total >= need ? i : n, 0);
const item = (slot, name) => ITEMS[slot].find(i => i[0] === name) || ITEMS[slot][0];
const artifact = id => ARTIFACTS.find(a => a.id === id);
const artifactLevel = id => Math.min(artifact(id)?.max || 0, +(profile.artifacts[id] || 0));
const artifactEquipped = id => profile.equippedArtifacts.includes(id) && artifactLevel(id) > 0;
const artifactActive = id => FX.on(player, id);
function durationText(id, level) {
  const s = FX.duration(id, Math.max(1, level));
  return !s ? 'instant' : s >= FX.REST ? 'the whole race' : `${Math.round(s)}s`;
}
const artifactEffect = id => artifactActive(id) ? artifactLevel(id) : 0;
window.setArtifactCatalog = rows => {
  if (!Array.isArray(rows) || !rows.length) return;
  const catalog = rows.filter(row => row.active !== false).map(row => ({
    id: row.id, name: row.name, icon: row.icon || '◆', max: Math.max(1, +row.max_level || 1),
    costs: Array.isArray(row.costs) ? row.costs.map(Number) : [], desc: row.description || ''
  })).filter(row => row.id && row.costs.length >= row.max);
  if (!catalog.length) return;
  ARTIFACTS = catalog;
  if (typeof renderArtifacts === 'function' && state === 'store') renderArtifacts();
  if (typeof shop === 'function' && state === 'shop') shop();
};

const skin = new B.StandardMaterial('skin', scene);
skin.specularColor = new B.Color3(.4, .4, .4);
const plain = mat('#2ee6ff', .4);
player.root.getChildMeshes(false).forEach(m => { if (m.material === plain) m.material = skin; });
const fin = box(.07, .24, .42, 0, 1.33, -.02, skin, player.torso);
const antennae = [-.11, .11].map(x => { const a = box(.035, .3, .035, x, 1.34, 0, skin, player.torso); ball(.09, 0, .17, 0, mat('#ffffff', 1), a); return a; });
const headParts = { Visor: [], Fin: [fin], Antennae: antennae };
function addHead(name, build) { headParts[name] = build(); headParts[name].forEach(m => m.setEnabled(false)); }
addHead('Halo', () => [ring(.82, .07, 0, 1.08, 0, mat('#ffd84a', 1), player.torso)]);
addHead('Crown', () => [tube(.18, .58, 0, 1.03, 0, mat('#ffd84a', .8), player.torso, 6, .36), ring(.68, .045, 0, 1.11, 0, mat('#fff3a8', 1), player.torso)]);
addHead('Horns', () => [-1, 1].map(x => { const h = tube(.34, .14, x * .22, 1.08, 0, mat('#ff6a3d', .9), player.torso, 6, 0); h.rotation.z = x * -.45; return h; }));
addHead('Radar', () => [tube(.36, .045, 0, 1.28, 0, mat('#4dffb0', 1), player.torso, 8), orb(.12, 0, 1.48, 0, mat('#ff4ad2', 1), player.torso, 8)]);
addHead('Spikes', () => [-1, 0, 1].map(x => { const s = tube(.24, .13, x * .18, 1.12, 0, mat('#a24bff', .9), player.torso, 5, 0); s.rotation.z = x * -.45; return s; }));
addHead('Comet', () => [orb(.2, .32, 1.1, 0, mat('#ffffff', 1), player.torso), tube(.32, .045, .42, 1.1, 0, mat('#2ee6ff', 1), player.torso, 8)]);
addHead('Knight', () => [box(.12, .42, .08, 0, 1.04, .28, mat('#c8d4ff', .8), player.torso), ring(.72, .05, 0, 1.08, 0, mat('#c8d4ff', .8), player.torso)]);
addHead('Orbiter', () => [ring(1.05, .035, 0, .9, 0, mat('#ff4ad2', 1), player.torso), orb(.1, .5, .9, 0, mat('#ffd84a', 1), player.torso)]);
addHead('Wings', () => [-1, 1].map(x => { const w = box(.08, .38, .3, x * .4, 1.03, 0, mat('#7fffd4', .8), player.torso); w.rotation.z = x * .55; return w; }));
addHead('Crescent', () => [ring(.58, .09, 0, 1.16, 0, mat('#e8f4ff', 1), player.torso)]);
// Head kits were sized around a head at height 1.05; refit them to the smaller helmet
if (player.headGear) {
  Object.values(headParts).flat().forEach(m => { m.position.y -= 1.05; m.parent = player.headGear; });
  const lift = (name, y, z = 0) => headParts[name].forEach(m => { m.position.y += y; m.position.z += z; });
  lift('Crown', .27); lift('Halo', .25); lift('Wings', .16, -.17); lift('Crescent', .12);
  lift('Horns', .17); lift('Spikes', .17); lift('Comet', .1, -.15);
}
// The sculpted model's shoulders sit lower on the chest than the code-built ones
player.onModel = () => armour.forEach(m => { m.position.y = .52; });
// Rank upgrades everyone can see: glowing seams, then armour, then an aura
const seams = [-.14, .14].map(x => box(.03, .2, .025, x * 1.25, .42, .155, mat('#ffffff', 1), player.torso));
const armour = [-.34, .34].map(x => ball(.14, x * .9, .77, 0, mat('#ffd84a', .6), player.torso));
const aura = place(B.MeshBuilder.CreateTorus('a', { diameter: 1.4, thickness: .05, tessellation: 32 }, scene), 0, .08, 0, mat('#ffd84a', 1), player.root);
const rankBadge = joint(-1.45, 2.05, player.root);
const rankRing = ring(1.05, .065, 0, 0, .08, mat('#ffd84a', 1), rankBadge);
const rankTexture = new B.DynamicTexture('rank-badge', { width: 512, height: 256 }, scene, true);
const rankBadgeMaterial = new B.StandardMaterial('rank-badge-material', scene);
rankBadgeMaterial.diffuseTexture = rankTexture; rankBadgeMaterial.emissiveTexture = rankTexture; rankBadgeMaterial.emissiveColor = new B.Color3(1, 1, 1); rankBadgeMaterial.backFaceCulling = false;
const rankPlane = B.MeshBuilder.CreatePlane('rank-plane', { width: 1.42, height: .7 }, scene); rankPlane.parent = rankBadge; rankPlane.position.z = -.04; rankPlane.rotation.y = Math.PI; rankPlane.material = rankBadgeMaterial;
function updateRankDisplay() {
  const index = rank(), current = RANKS[index], next = RANKS[index + 1];
  const c = ['#4dffb0', '#2ee6ff', '#a24bff', '#ffd84a', '#ff4ad2'][index % 5];
  rankRing.material = mat(c, 1);
  const ctx = rankTexture.getContext(); ctx.clearRect(0, 0, 512, 256); ctx.fillStyle = '#07112ddd'; ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = c; ctx.lineWidth = 10; ctx.strokeRect(8, 8, 496, 240);
  ctx.fillStyle = '#eafaff'; ctx.font = 'bold 34px system-ui'; ctx.textAlign = 'center'; ctx.fillText(`RANK ${index + 1}`, 256, 70);
  ctx.fillStyle = c; ctx.font = 'bold 48px system-ui'; ctx.fillText(current[1].toUpperCase(), 256, 132);
  ctx.fillStyle = '#a9c8df'; ctx.font = '24px system-ui'; ctx.fillText(next ? `${next[0] - profile.total} gems to ${next[1]}` : 'MAXIMUM RANK', 256, 190); rankTexture.update();
}

window.runnerReady = window.RunnerModel?.load(window.RunnerModel.tierFor(rank()));
// A dark edge around each runner, and a shadow to plant them on the ground
function dress(r) {
  for (const m of r.root.getChildMeshes(false)) {
    if (m === r.bubble || m.material === glass || m.material.neon || m.getBoundingInfo().boundingSphere.radius < .09) continue;
    m.renderOutline = true; m.outlineWidth = .015; m.outlineColor = new B.Color3(.015, .02, .07);
  }
  r.shadow = place(B.MeshBuilder.CreateDisc('shadow', { radius: .48, tessellation: 24 }, scene), 0, .02, r.z, mat('#01020a', 0, .5));
  r.shadow.rotation.x = Math.PI / 2; r.shadow.scaling.y = .6;
}
runners.forEach(dress);
function wear(look = profile) {
  const c = B.Color3.FromHexString(item('suit', look.suit)[2]);
  skin.diffuseColor = c; skin.emissiveColor = c.scale(.4);
  player.cloth.diffuseColor = B.Color3.Lerp(new B.Color3(.9, .92, .96), c, .3);
  player.cloth.emissiveColor = player.cloth.diffuseColor.scale(.04);
  if (player.cobalt) {
    player.cobalt.diffuseColor = B.Color3.Lerp(new B.Color3(.02, .13, .56), c, .15);
    player.cobalt.emissiveColor = player.cobalt.diffuseColor.scale(.18);
  }
  if (player.armorMaterial) {
    player.armorMaterial.diffuseColor = B.Color3.Lerp(new B.Color3(.05, .08, .22), c, .08);
    player.armorMaterial.emissiveColor = player.armorMaterial.diffuseColor.scale(.22);
  }
  Object.values(headParts).flat().forEach(m => m.setEnabled(false));
  (headParts[look.helmet] || headParts.Visor).forEach(m => m.setEnabled(true));
  seams.forEach(m => m.setEnabled(rank() >= 1));
  armour.forEach(m => m.setEnabled(rank() >= 2));
  aura.setEnabled(rank() >= 3);
  updateRankDisplay();
}
const tail = Array.from({ length: 24 }, () => { const m = box(.2, .2, .08, 0, -9, 0, mat('#ffd84a', 1)); return { m, t: 0 }; });
let nextTail = 0, tailClock = 0;
function drawTail(dt) {
  const kind = profile.trail, colour = item('trail', kind)[2];
  if ((colour || player.line) && (state === 'race' || state === 'arena') && (tailClock += dt) > .025) {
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
// One item in the Runner Lab: a 3D icon with its caption beneath
function tile(kind, id, caption, detail) {
  const b = document.createElement('button'), img = document.createElement('img'), name = document.createElement('b'), small = document.createElement('small');
  b.className = 'tile'; img.alt = ''; name.textContent = caption; small.textContent = detail;
  b.append(img, name, small); ICONS.set(img, kind, id);
  return b;
}
function shop(note = '') {
  for (const slot of Object.keys(ITEMS)) {
    const row = $(slot), buttons = row.querySelector('.opts');
    row.querySelector('summary em').textContent = profile[slot];
    if (!row.open) continue;
    buttons.replaceChildren(...ITEMS[slot].map(([name, price]) => {
      const mine = !price || profile.owned.includes(slot + ':' + name), used = profile[slot] === name;
      const b = tile(slot, name, name, used ? 'In use' : mine ? 'Owned' : `◆ ${price}`);
      b.setAttribute('aria-pressed', used);
      b.classList.toggle('locked', !mine);
      b.classList.toggle('preview', trying === slot + ':' + name);
      b.onpointerenter = () => wear({ ...profile, [slot]: name });
      b.onpointerleave = () => { if (trying !== slot + ':' + name) wear(); };
      b.onclick = () => pick(slot, name, price, mine);
      return b;
    }));
  }
  const r = rank(), next = RANKS[r + 1];
  $('rank').textContent = `${RANKS[r][1]} · ◆ ${profile.wallet}` + (next ? ` · ${next[0] - profile.total} more to ${next[1]}` : '');
  const gear = $('gear');
  gear.querySelector('summary em').textContent = `${profile.equippedArtifacts.filter(artifactEquipped).length} equipped`;
  if (gear.open) gear.querySelector('.opts').replaceChildren(...ARTIFACTS.map(a => {
    const level = artifactLevel(a.id), used = artifactEquipped(a.id);
    const b = tile('artifact', a.id, a.name, used ? `Lv.${level} · On` : level ? `Lv.${level} · Off` : `◆ ${a.costs[0]}`);
    b.setAttribute('aria-pressed', used);
    b.classList.toggle('locked', !level);
    b.onclick = () => {
      if (!level) return $('openStore').click(); // buying happens in the Forge
      profile.equippedArtifacts = used ? profile.equippedArtifacts.filter(id => id !== a.id) : [...profile.equippedArtifacts, a.id];
      save(); shop(used ? `${a.name} removed.` : `${a.name} equipped.`);
    };
    return b;
  }));
  $('note').textContent = note;
  const loadout = $('equipped-gear-grid');
  if (loadout) {
    const equipped = profile.equippedArtifacts.map(artifact).filter(Boolean).filter(a => artifactEquipped(a.id));
    loadout.replaceChildren(...(equipped.length ? equipped.map(a => {
      const card = document.createElement('div'); card.className = 'equipped-gear-card';
      const img = document.createElement('img'); img.alt = ''; ICONS.set(img, 'artifact', a.id);
      const text = document.createElement('div'), name = document.createElement('b'), lv = document.createElement('small');
      name.textContent = a.name; lv.textContent = `Lv.${artifactLevel(a.id)}`; text.append(name, lv); card.append(img, text); return card;
    }) : [Object.assign(document.createElement('div'), { className: 'equipped-empty', textContent: 'No artifacts equipped yet. Visit the Artifact Store.' })]));
  }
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
function renderArtifacts() {
  const list = $('artifact-list'); if (!list) return;
  list.replaceChildren();
  for (const a of ARTIFACTS) {
    const level = artifactLevel(a.id), equipped = artifactEquipped(a.id), card = document.createElement('article');
    card.className = 'artifact-card';
    const nextCost = level < a.max ? a.costs[level] : 0;
    const pips = Array.from({ length: a.max }, (_, i) => `<i class="${i < level ? 'on' : ''}" title="Lv.${i + 1}: ${durationText(a.id, i + 1)}"></i>`).join('');
    card.innerHTML = `<div class="artifact-icon"><img alt=""></div><h3></h3><div class="pips" aria-label="Level ${level} of ${a.max}">${pips}</div><p></p><div class="dur">${level ? 'Active for ' + durationText(a.id, level) : 'Lv.1 lasts ' + durationText(a.id, 1)}${level < a.max ? ` · next level ${durationText(a.id, level + 1)}` : ''}</div><small>${equipped ? 'EQUIPPED' : level ? 'OWNED' : 'NOT ACQUIRED'}</small>`;
    card.querySelector('h3').textContent = `${a.name} · Lv.${level}/${a.max}`;
    card.querySelector('p').textContent = a.desc;
    ICONS.set(card.querySelector('img'), 'artifact', a.id);
    const button = document.createElement('button');
    button.className = equipped ? 'equipped' : '';
    button.textContent = level < a.max ? `Upgrade ◆${nextCost}` : equipped ? 'Unequip' : 'Equip';
    button.onclick = () => {
      if (level < a.max) {
        if (profile.wallet < nextCost) { renderArtifacts(); $('note').textContent = `Need ${nextCost - profile.wallet} more gems for ${a.name}.`; return; }
        profile.wallet -= nextCost; profile.artifacts[a.id] = level + 1;
        if (!profile.equippedArtifacts.includes(a.id)) profile.equippedArtifacts.push(a.id);
        sfx.power(); save(); renderArtifacts(); return;
      }
      profile.equippedArtifacts = equipped ? profile.equippedArtifacts.filter(id => id !== a.id) : [...profile.equippedArtifacts, a.id];
      save(); renderArtifacts();
    };
    card.append(button);
    if (level) {
      const actions = document.createElement('div'); actions.className = 'artifact-actions';
      const sell = document.createElement('button'); sell.textContent = `Sell +◆${Math.floor(artifactInvested(a, level) * .6)}`; sell.onclick = () => sellArtifact(a.id); actions.append(sell);
      const lower = ARTIFACTS.filter(target => target.id !== a.id && !artifactLevel(target.id) && target.costs[0] < a.costs[0]);
      if (lower.length) {
        const select = document.createElement('select'); select.setAttribute('aria-label', `Swap ${a.name} for a lower cost artifact`);
        lower.forEach(target => { const option = document.createElement('option'); option.value = target.id; option.textContent = `Swap → ${target.name} ◆${target.costs[0]}`; select.append(option); });
        const swap = document.createElement('button'); swap.textContent = 'Swap'; swap.onclick = () => swapArtifact(a.id, select.value); actions.append(select, swap);
      }
      card.append(actions);
    }
    list.append(card);
  }
  renderArtifactControls();
}
function artifactInvested(a, level) { return a.costs.slice(0, level).reduce((sum, cost) => sum + (+cost || 0), 0); }
function sellArtifact(id) {
  const a = artifact(id), level = artifactLevel(id); if (!a || !level) return;
  const refund = Math.floor(artifactInvested(a, level) * .6), rankCredit = Math.floor(refund * .1);
  profile.wallet += refund; profile.total += rankCredit; delete profile.artifacts[id];
  profile.equippedArtifacts = profile.equippedArtifacts.filter(itemId => itemId !== id);
  save(); wear(); renderArtifacts(); $('note').textContent = `Sold ${a.name} for ◆${refund} and ${rankCredit} rank gems.`;
}
function swapArtifact(fromId, toId) {
  const from = artifact(fromId), to = artifact(toId), level = artifactLevel(fromId);
  if (!from || !to || !level || artifactLevel(toId) || to.costs[0] >= from.costs[0]) return;
  const exchange = Math.max(0, artifactInvested(from, level) - to.costs[0]), rankCredit = Math.floor(exchange * .1);
  delete profile.artifacts[fromId]; profile.artifacts[toId] = 1;
  profile.equippedArtifacts = profile.equippedArtifacts.map(id => id === fromId ? toId : id);
  profile.wallet += exchange; profile.total += rankCredit; save(); wear(); renderArtifacts();
  $('note').textContent = `Swapped for ${to.name}; ◆${exchange} and ${rankCredit} rank gems returned.`;
}
function renderArtifactControls() {
  const root = $('artifact-controls'); if (!root) return;
  root.replaceChildren();
  for (const id of profile.equippedArtifacts) {
    const a = artifact(id); if (!a) continue;
    const used = player.artifactUsed?.has(id), button = document.createElement('button'); button.className = `artifact-control${used ? ' spent' : ''}`; button.dataset.artifact = id; button.disabled = used;
    button.innerHTML = `<span class="artifact-glyph"><img alt=""></span><span class="artifact-name">${a.name}</span><span class="artifact-level">${used ? 'USED' : 'Lv.' + artifactLevel(id)}</span>`;
    ICONS.set(button.querySelector('img'), 'artifact', id);
    button.title = `${a.name} · ${durationText(id, artifactLevel(id))}`; button.setAttribute('aria-label', a.name); button.onclick = () => useArtifact(id); root.append(button);
  }
}
$('open').onclick = () => {
  state = 'shop'; app.classList.add('shopping'); reset(player); reset(rival); trying = null;
  $('panel').hidden = true; $('store').hidden = true; $('shop').hidden = false; $('name').value = profile.name; shop();
};
$('openStore').onclick = () => { state = 'store'; app.classList.add('shopping'); $('panel').hidden = true; $('shop').hidden = true; $('store').hidden = false; renderArtifacts(); };
function arenaTickets() { return Math.max(0, Math.floor((profile.stats?.wins || 0) / 10) - (profile.stats?.arenaRuns || 0)); }
function updateArenaButton() {
  const n = arenaTickets(), b = $('openArena'); if (!b) return;
  const caption = $('arena-home-caption'); if (caption) caption.textContent = `${n} ticket${n === 1 ? '' : 's'}`;
  b.disabled = !n;
  $('arena-tickets').textContent = `${n} entr${n === 1 ? 'y' : 'ies'} available · one ticket per 10 wins`;
}
function openArena() { updateArenaButton(); state = 'arena-menu'; app.classList.add('shopping'); $('panel').hidden = true; $('arena').hidden = false; }
function closeArena() { state = 'menu'; app.classList.remove('shopping'); $('arena').hidden = true; $('panel').hidden = false; }
function startArena() {
  if (!arenaTickets()) return;
  try { audio = audio || new AudioContext(); audio.resume(); } catch {}
  profile.stats.arenaRuns = (profile.stats.arenaRuns || 0) + 1; save();
  arenaOldHazards = hazards.map(h => h.active); hazards.forEach(h => { h.active = false; h.mesh.setEnabled(false); h.back?.setEnabled(false); });
  raceLength = ARENA_LENGTH; arenaCollected = 0; collected = 0; time = 0; reset(player); reset(rival);
  for (const g of arenaGems) { g.taken = false; g.mesh.position.set(g.d, g.y, 0); g.mesh.setEnabled(true); }
  state = 'arena'; $('arena').hidden = true; app.classList.remove('shopping'); $('panel').hidden = true; renderArtifactControls();
  updateArenaButton(); sfx.power();
}
$('openArena').onclick = openArena;
$('arena-close').onclick = closeArena;
$('arena-start').onclick = startArena;
$('closeStore').onclick = () => { state = 'menu'; app.classList.remove('shopping'); $('store').hidden = true; $('panel').hidden = false; };
for (const section of document.querySelectorAll('#shop details')) section.addEventListener('toggle', () => { if (state === 'shop') shop(); });
$('done').onclick = () => {
  state = 'menu'; app.classList.remove('shopping'); trying = null; wear();
  $('shop').hidden = true; $('panel').hidden = false;
};
$('runner-customize').onclick = () => {
  const panel = $('runner-customization'), open = panel.hidden;
  panel.hidden = !open; $('runner-customize').classList.toggle('active', open);
  if (open) { for (const id of ['suit', 'helmet', 'trail']) $(id).open = true; shop(); }
};
$('top-race-setup').onclick = () => {
  const setup = $('setup'); setup.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  setup.querySelectorAll('details').forEach(d => d.open = true);
  setup.animate?.([{ filter: 'brightness(1)' }, { filter: 'brightness(1.45)' }, { filter: 'brightness(1)' }], { duration: 600 });
};
function dailyReward() {
  const key = 'revived-runner-daily-' + new Date().toISOString().slice(0, 10), button = $('daily-reward');
  const claimed = localStorage.getItem(key) === '1';
  if (claimed) { button.textContent = 'Daily Reward · Claimed'; button.classList.add('claimed'); button.disabled = true; return; }
  button.textContent = 'Daily Reward · ◆250';
  button.onclick = () => { profile.wallet += 250; profile.total += 250; profile.stats && (profile.stats.gems = (profile.stats.gems || 0) + 250); localStorage.setItem(key, '1'); save(); wear(); button.textContent = 'Daily Reward · Claimed'; button.classList.add('claimed'); button.disabled = true; $('msg').textContent = 'Daily reward claimed: ◆250'; };
}
dailyReward();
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
// Deep space: painted nebula far back, then planets, a station, asteroids and ships in 3D
let art = 7;
const pick_ = () => (art = art * 48271 % 2147483647) / 2147483647;
function paint(w, h, draw) {
  const t = new B.DynamicTexture('paint', { width: w, height: h }, scene, true);
  draw(t.getContext(), w, h); t.update();
  return t;
}
function glowSpot(c, x, y, r, colour) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, colour); g.addColorStop(1, colour.slice(0, 7) + '00');
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}
const backdrop = new B.Layer('bg', null, scene, true);
backdrop.texture = paint(1024, 512, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#03040f'); g.addColorStop(.5, '#0c0b2c'); g.addColorStop(.78, '#1d1145'); g.addColorStop(1, '#070a1a');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (const [x, y, r, col] of [[180, 140, 230, '#6a2fb055'], [330, 190, 180, '#1e6ea855'], [700, 90, 260, '#8a2a7a40'], [860, 250, 200, '#2540b050'], [520, 300, 320, '#3b1d7045']]) {
    for (let i = 0; i < 14; i++) glowSpot(c, x + (pick_() - .5) * r, y + (pick_() - .5) * r * .5, r * (.2 + pick_() * .35), col.slice(0, 7) + '1c');
    glowSpot(c, x, y, r, col);
  }
  for (let i = 0; i < 520; i++) {
    const x = pick_() * w, y = pick_() * h * .85, s = pick_() < .93 ? 1 : 2;
    c.fillStyle = `rgba(215,232,255,${.25 + pick_() * .75})`; c.fillRect(x, y, s, s);
    if (i % 60 === 0) glowSpot(c, x, y, 9, '#bfe0ff88');
  }
});
const sky = joint(0, 0, null);
const far = mesh => { mesh.applyFog = false; return mesh; };
function globe(size, x, y, z, draw, glow) {
  const m = new B.StandardMaterial('globe', scene);
  m.diffuseTexture = paint(512, 256, draw); m.specularColor = B.Color3.Black(); m.emissiveColor = B.Color3.FromHexString(glow);
  return far(orb(size, x, y, z, m, sky, 32));
}
const planet = globe(13, 15, 7, 55, (c, w, h) => {
  const tones = ['#5b3fa8', '#8a5cd0', '#3d6fc4', '#c27ad8', '#4a3590', '#70a8e8'];
  for (let y = 0; y < h;) { const band = 6 + pick_() * 24; c.fillStyle = tones[Math.floor(pick_() * tones.length)]; c.fillRect(0, y, w, band + 1); y += band; }
  for (let i = 0; i < 90; i++) glowSpot(c, pick_() * w, pick_() * h, 8 + pick_() * 30, '#ffffff1e');
}, '#150c30');
for (const [d, t, a] of [[18.5, .5, .5], [21, 1.1, .3]]) {
  const r = far(ring(d, t, 0, 0, 0, mat('#b9a6ff', .7, a), planet));
  r.scaling.y = .08; r.rotation.set(.22, 0, -.3);
}
globe(3.4, -4, 10.5, 50, (c, w, h) => {
  c.fillStyle = '#9aa3bd'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) { c.fillStyle = pick_() < .5 ? '#7b849f' : '#b4bcd2'; c.beginPath(); c.arc(pick_() * w, pick_() * h, 3 + pick_() * 20, 0, 7); c.fill(); }
}, '#14172a');
const station = joint(-17, 8, sky); station.position.z = 46; station.rotation.x = -1.15;
const wheel = joint(0, 0, station);
far(ring(6, .55, 0, 0, 0, gloss('hull', '#aeb9dc', .2, .6), wheel));
far(ring(6.6, .08, 0, 0, 0, mat('#2ee6ff', 1), wheel));
far(tube(1.6, 1.5, 0, 0, 0, suitMetal, wheel, 14));
for (let i = 0; i < 4; i++) { const s = far(box(5.8, .14, .14, 0, 0, 0, suitMetal, wheel)); s.rotation.y = i * Math.PI / 4; }
// Drifting rocks and passing ships, each sliding past at its own depth
const rock = gloss('rock', '#4a4468', .12, .15);
const drifters = Array.from({ length: 14 }, (_, i) => {
  const m = B.MeshBuilder.CreatePolyhedron('rk', { type: 2 + i % 2, size: .25 + pick_() * .6 }, scene);
  m.material = rock; m.scaling.set(1.3, .8, 1);
  return { m, x: pick_() * 70 - 35, y: 4.5 + pick_() * 6, z: 22 + pick_() * 14, rate: .12 + pick_() * .2, spin: pick_() - .5 };
});
const ships = [[12, 8.5, 30, 6], [-20, 6.5, 40, -3.5], [30, 10.5, 44, 4.5]].map(([x, y, z, v]) => {
  const n = joint(x, y, null); n.position.z = z;
  cap(2.2, .28, 0, 0, 0, suitMetal, n).rotation.z = Math.PI / 2;
  box(.7, .07, 1.7, -.3, -.05, 0, suitDark, n);
  orb(.34, .55 * Math.sign(v), .18, 0, mat('#2ee6ff', .9), n, 8);
  const jet = tube(1.6, .02, -1.9 * Math.sign(v), 0, 0, mat('#ff9b2e', 1), n, 8, .34);
  jet.rotation.z = -Math.sign(v) * Math.PI / 2;
  return { n, x, v };
});
const ENVIRONMENTS = {
  easy: { clear: '#071b2c', fog: '#071b2c', ground: '#16445d', backdrop: '#8bdcff', light: .82 },
  normal: { clear: '#090b28', fog: '#090b28', ground: '#291a55', backdrop: '#b78cff', light: .74 },
  hard: { clear: '#1b0925', fog: '#1b0925', ground: '#552044', backdrop: '#ff69c8', light: .7 },
  veryhard: { clear: '#211009', fog: '#211009', ground: '#6b3422', backdrop: '#ffb04a', light: .68 },
  superhard: { clear: '#18061c', fog: '#18061c', ground: '#5a155c', backdrop: '#f04cff', light: .65 },
  impossible: { clear: '#180709', fog: '#180709', ground: '#65222b', backdrop: '#ff3d55', light: .62 }
};
let environmentSeed = 0;
function applyEnvironment(seed = Math.random()) {
  const theme = ENVIRONMENTS[level] || ENVIRONMENTS.normal;
  environmentSeed = seed;
  const clear = B.Color3.FromHexString(theme.clear), fog = B.Color3.FromHexString(theme.fog);
  scene.clearColor = new B.Color4(clear.r, clear.g, clear.b, 1);
  scene.fogColor = fog; hemi.groundColor = B.Color3.FromHexString(theme.ground); hemi.intensity = theme.light;
  backdrop.color = new B.Color4(...B.Color3.FromHexString(theme.backdrop).asArray(), 1);
  planet.position.x = 12 + environmentSeed * 8; planet.position.y = 6.3 + environmentSeed * 2.2;
  planet.scaling.setAll(.9 + environmentSeed * .3);
  station.position.y = 7.2 + environmentSeed * 3.5; station.rotation.z = environmentSeed * .35;
  drifters.forEach((r, i) => { r.rate = (.12 + pick_() * .2) * (1 + environmentSeed * .8); r.y += (environmentSeed - .5) * .7; });
  ships.forEach((s, i) => { s.v *= 1 + environmentSeed * .35; });
}
function space(dt) {
  sky.position.x = cx;
  wheel.rotation.y += dt * .22; planet.rotation.y += dt * .02;
  for (const r of drifters) {
    r.x -= dt * r.rate * (state === 'race' ? speedOf(player, 1) : 1);
    if (r.x < -38) r.x += 76;
    r.m.position.set(cx + r.x, r.y, r.z); r.m.rotation.x += dt * r.spin; r.m.rotation.y += dt * r.spin * .7;
  }
  for (const s of ships) {
    s.x += s.v * dt;
    if (Math.abs(s.x) > 55) s.x = -55 * Math.sign(s.v);
    s.n.position.x = cx + s.x;
  }
}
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

const ARENA_LENGTH = 520;
let state = 'menu', time = 0, count = 0, collected = 0, shake = 0, beat = 0, arenaCollected = 0, arenaOldHazards = [];
function reset(r) {
  Object.assign(r, { d: 0, y: 0, vy: 0, jumps: 0, slide: 0, stun: 0, safe: 0, boost: 0, shield: 0, magnet: 0, slow: 0, line: false, smash: 0, cool: 0, momentum: 1, onSlope: false, onSlippery: false, under: null, chosen: new Set(), broke: new Set(), held: null, cores: 0, tick: 0, done: null, seen: null, again: null, artifactUsed: new Set(), fx: {}, fxLevel: {}, glide: 0, portal: null, gemFrac: 0, rope: null, pull: null });
}
// Get-Over-Here: drag a runner back to `to`, wherever they are racing
function pullRunner(t, to, stun) {
  to = Math.max(0, Math.min(t.d, to));
  if (net?.active && t.remote) { net.pull(t, to, stun); t.pull = { from: t.d, to, t: 0 }; return; }
  if (ghost && t === rival) { // a recorded run: rewind its tape to where it is dropped
    const i = ghost.tape.findIndex(s => s[0] >= to);
    t.tick = Math.max(0, (i < 0 ? ghost.tape.length : i) * TICK); t.stun = stun; return;
  }
  t.pull = { from: t.d, to, t: 0 }; t.stun = stun; t.momentum = .6; t.vy = Math.min(t.vy, 0);
}
window.pulledByRival = (to, stun) => { // a live rival's rope caught you
  if (state !== 'race' || FX.immune(player)) return false;
  player.pull = { from: player.d, to: Math.max(0, Math.min(player.d, to)), t: 0, remote: true };
  player.stun = stun; player.momentum = .6; shake = .4; sfx.hit(); FX.banner('GET OVER HERE! A rival roped you back'); return true;
};
function orient() {
  world.scaling.x = dir;
  world.getChildMeshes(false).forEach(m => m.computeWorldMatrix(true));
  $('hud').style.direction = 'ltr';
}
function start() {
  try { audio = audio || new AudioContext(); audio.resume(); } catch {}
  try { const p = screen.orientation.lock('landscape'); if (p) p.catch(() => {}); } catch {}
  if (shared) choose(shared.level);
  // A ghost only makes sense over the distance it was run on
  const solo = !net?.active;
  const lengths = solo && raceMode === 'ghost' ? RACE_LENGTHS.filter(l => runs[l]) : RACE_LENGTHS;
  const requestedLength = shared?.length || selectedRaceLength;
  raceLength = requestedLength && lengths.includes(+requestedLength) ? +requestedLength : lengths[Math.floor(Math.random() * lengths.length)];
  finishParts.forEach((mesh, i) => { mesh.position.x = raceLength; mesh.material = mat(i === 2 ? '#ffffff' : level === 'easy' ? '#4dffb0' : level === 'impossible' ? '#ff3d55' : '#ffd84a', .9); });
  applyEnvironment(shared?.seed);
  reset(player); reset(rival); renderArtifactControls();
  time = 0; count = 3; collected = 0; state = 'count';
  autoUntil = 0; $('race-tools').hidden = false; $('pause-screen').hidden = true;
  tape = []; ghost = !solo ? null : raceMode === 'ghost' ? runs[raceLength] : raceMode === 'revived' && revivedRun?.length === raceLength ? revivedRun : null;
  for (const g of [...gems, ...pickups]) { g.taken = false; g.mesh.setEnabled(true); g.mesh.position.set(g.d, g.y ?? .9, 0); }
  const density = level === 'easy' ? .78 : level === 'normal' ? .92 : 1;
  hazards.forEach((h, i) => {
    h.active = density === 1 || ((i * .618 + environmentSeed) % 1) < density;
    h.mesh.setEnabled(h.active); h.back?.setEnabled(h.active);
  });
  for (const c of cores) { c.taken = false; c.mesh.setEnabled(true); }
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
  if (k === 'boots') player.boots = 8;
  sfx.power();
}
function useArtifact(id) {
  if ((state !== 'race' && state !== 'arena') || !artifactEquipped(id) || player.artifactUsed.has(id)) return;
  if (!FX.activate(player, id, artifactLevel(id))) return;
  player.artifactUsed.add(id); renderArtifactControls();
}
function useNextArtifact() {
  const id = profile.equippedArtifacts.find(id => !player.artifactUsed.has(id) && artifactEquipped(id));
  if (id) useArtifact(id);
}
function act(a) {
  if (state !== 'race' && state !== 'arena') return;
  if (a === 'jump') jump(player);
  if (a === 'slide') slide(player);
  if (a === 'smash') smash(player);
  if (a === 'power') usePower();
  if (a === 'artifact') useNextArtifact();
  if (a === 'core') useCore();
}
let pauseReturnState = null, autoUntil = 0;
function togglePause() {
  if (state !== 'race' && state !== 'count' && state !== 'paused') return;
  if (state === 'paused') { state = pauseReturnState || 'race'; pauseReturnState = null; $('pause-screen').hidden = true; $('pause').textContent = 'Ⅱ'; return; }
  pauseReturnState = state; state = 'paused'; $('pause-screen').hidden = false; $('pause').textContent = '▶';
}
function quitRace() {
  autoUntil = 0; $('race-tools').hidden = true; $('pause-screen').hidden = true; $('count').textContent = '';
  if (net?.active && net.quitRace) return net.quitRace();
  state = 'menu'; reset(player); reset(rival); $('panel').hidden = false; showRival(); renderArtifactControls();
  $('msg').textContent = 'Race cancelled. Choose a length and start when ready.';
}
function autoPlay() {
  if (state !== 'race') return;
  autoUntil = time + 10; $('autoplay').classList.add('on'); $('autoplay').textContent = 'AUTO 10s';
}
function autoThink() {
  if (autoUntil <= time) { autoUntil = 0; $('autoplay').classList.remove('on'); $('autoplay').textContent = 'AUTO 10s'; return; }
  think(player, speedOf(player, 1));
  if (player.held) useBotPower(player);
  $('autoplay').textContent = `AUTO ${Math.ceil(autoUntil - time)}s`;
}
$('pause').onclick = togglePause;
$('resume-race').onclick = togglePause;
$('quit-race').onclick = quitRace;
$('autoplay').onclick = autoPlay;
for (const button of document.querySelectorAll('#race-length button')) button.onclick = () => {
  selectedRaceLength = +button.dataset.len || 0; window.selectedRaceLength = selectedRaceLength;
  document.querySelectorAll('#race-length button').forEach(b => b.setAttribute('aria-pressed', b === button));
};
addEventListener('keydown', e => {
  const a = { ArrowUp: 'jump', w: 'jump', ' ': 'jump', ArrowDown: 'slide', s: 'slide', ArrowRight: 'smash', d: 'smash', x: 'smash', Enter: 'power', e: 'power', r: 'artifact', q: 'core', Shift: 'core' }[e.key];
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { e.preventDefault(); togglePause(); return; }
  if (a && (state === 'race' || state === 'arena')) { e.preventDefault(); if (!e.repeat) act(a); }
});
for (const [id, a] of [['bj', 'jump'], ['bs', 'slide'], ['bp', 'power'], ['bm', 'smash'], ['bc', 'core']]) $(id).addEventListener('pointerdown', e => { e.preventDefault(); act(a); });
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
let runs = {}, revivedRun = null, ghost = null, tape = [];
for (const len of RACE_LENGTHS) try { const g = JSON.parse(localStorage.getItem('ne-ghost-v4-' + len)); if (g?.tape?.length) runs[len] = g; } catch {}
const bestKey = (lvl, len) => `ne5-best-${lvl}-${len}`;
function record() {
  while (tape.length * TICK <= time) tape.push([Math.round(player.d * 10) / 10, Math.round(player.y * 100) / 100, player.slide > 0 ? 1 : 0]);
}
function replay(r) {
  const i = Math.min(ghost.tape.length - 1, Math.floor(r.tick / TICK));
  const a = ghost.tape[i], b = ghost.tape[i + 1] || [raceLength, 0, 0], k = Math.min(1, r.tick / TICK - i);
  const y = a[1] + (b[1] - a[1]) * k;
  r.vy = y !== r.y ? 1 : 0; r.y = y; r.d = a[0] + (b[0] - a[0]) * k; r.slide = a[2];
  if (r.tick >= ghost.time) { r.d = raceLength; r.y = 0; r.done = time; }
}
function showRival() {
  const label = raceMode === 'ghost' ? 'My best run' : raceMode === 'revived' ? (revivedRun ? 'Revived Players' : 'Revived (loading)') : 'Bot';
  $('vs').textContent = 'Rival: ' + label;
  rival.root.getChildMeshes(false).forEach(m => { m.visibility = raceMode === 'ghost' ? .45 : 1; });
}
window.setRevivedRecord = row => {
  revivedRun = row && Array.isArray(row.replay) && row.replay.length ? { time: +row.time, length: +row.race_length, tape: row.replay } : null;
  showRival();
};
$('vs').onclick = () => {
  const modes = Object.keys(runs).length ? ['bot', 'ghost', 'revived'] : ['bot', 'revived'];
  raceMode = modes[(modes.indexOf(raceMode) + 1) % modes.length];
  if (raceMode === 'revived' && !revivedRun) $('msg').textContent = 'No approved revived record is available yet; the rival will use the bot until one is published.';
  showRival();
};

// Rival: acts a moment before each hazard, and sometimes slips
function think(r, speed) {
  if (r.again !== null && r.d >= r.again) { jump(r); r.again = null; }
  const cfg = LEVELS[level], s = shortcuts.find(s => r.d > s.d0 - 7 && r.d < s.d0);
  if (s && !r.chosen.has(s)) { r.chosen.add(s); if (Math.random() < cfg.short) slide(r); }
  if (r.held && Math.random() < cfg.power * .04) useBotPower(r);
  const h = hazards.find(h => h.active && !r.broke.has(h) && h.d > r.d && h !== r.seen && h.d - r.d < speed * cfg.reaction && (r.under ? h.y1 < 0 : h.y1 > 0));
  if (!h) return;
  const low = h.type === 'low' || h.type === 'wall';
  if (!low && h.d - r.d > speed * .2) return;
  r.seen = h;
  if (h.y1 <= r.y + .1 || h.y0 >= r.y + 1.95 || Math.random() < cfg.miss) return;
  if (h.type === 'crate') smash(r); else if (low) jump(r); else slide(r);
}
function useBotPower(r) {
  const k = r.held; r.held = null;
  if (k === 'shield') r.shield = 9;
  if (k === 'boost') r.boost = 3;
  if (k === 'magnet') r.magnet = 7;
  if (k === 'boots') r.boots = 8;
}
function groundAt(r, from = r.y) {
  let floor = r.under ? DEEP : 0;
  for (const s of slopes) if (!r.under && r.d > s.d0 && r.d < s.d1) { const t = (r.d - s.d0) / (s.d1 - s.d0); floor = s.y0 + (s.y1 - s.y0) * t; }
  for (const p of platforms) if (r.d > p.d0 && r.d < p.d1 && from >= p.y - .05) floor = p.y;
  return floor;
}
const speedOf = (r, pace) => {
  const onSlope = state !== 'arena' && !r.under && slopes.some(s => r.d > s.d0 && r.d < s.d1); r.onSlope = onSlope;
  const onSlippery = state !== 'arena' && !r.under && slipperyZones.some(s => r.d > s.d0 && r.d < s.d1); r.onSlippery = onSlippery;
  const grips = FX.on(r, 'slopeGrips'), slopeFactor = onSlope ? .72 + (grips ? r === player ? .09 * artifactLevel('slopeGrips') : .18 : 0) : 1;
  const slipperyFactor = onSlippery && !grips ? .8 : 1;
  const vehicleFactor = FX.speed(r);
  const momentumFactor = .72 + .28 * r.momentum;
  return (11 + 4.5 * Math.min(1, r.d / raceLength)) * pace * slopeFactor * slipperyFactor * vehicleFactor * momentumFactor * (r.stun ? .82 : 1) * (r.boost ? 1.45 : 1) * (r.line ? 1.35 : 1) * (r.under ? 1.7 : 1);
};
function step(r, dt, pace) {
  const old = r.d;
  for (const k of ['stun', 'safe', 'slide', 'boost', 'shield', 'magnet', 'boots', 'smash', 'cool']) r[k] = Math.max(0, r[k] - dt);
  r.momentum = Math.min(1, r.momentum + dt * 2.8);
  FX.tick(r, dt);
  if (r.pull) { if (!r.pull.remote && (r.pull.t += dt) >= .5) r.pull = null; return; } // being reeled in: no running
  r.d += speedOf(r, pace) * dt;
  const before = r.y, height = FX.flight(r), flying = height !== null;
  if (flying) { r.vy = (height - r.y) * 7; r.y += r.vy * dt; r.jumps = 0; r.slide = 0; }
  else { r.vy -= 28 * dt; if (r.glide) r.vy = Math.max(r.vy, -4.5); r.y += r.vy * dt; }
  if (r.under && r.d >= r.under.d1) { // the exit throws you back up to the track
    r.under = null; r.vy = 17; r.jumps = 1;
    if (r === player) sfx.launch();
  }
  const floor = groundAt(r, before); // judged from where the runner was, so a fall cannot slip through a track
  if (!flying && r.y <= floor && (floor !== 0 || before >= -.05)) { r.y = floor; r.vy = 0; r.jumps = 0; }
  if (r.under && r.y > DEEP + 1) { r.y = DEEP + 1; r.vy = Math.min(r.vy, 0); } // tunnel roof
  const hole = state !== 'arena' && !r.under && !flying && pits.find(p => r.d > p.d0 && r.d < p.d1);
  if (hole && r.y <= .12 && r.vy <= 0 && !r.safe && !FX.immune(r)) {
    r.stun = .55; r.safe = .9; r.momentum = .72; r.y = -1.25; r.vy = 13; r.d = Math.max(old, r.d - 2);
    burst(dir * r.d, .4, '#ff304f'); if (r === player) { shake = .35; sfx.hit(); }
  }
  for (const p of pads) {
    if (!flying && p.d >= old - 1 && p.d <= r.d + 1 && r.y - p.y > -.1 && r.y - p.y < 1 && r.vy <= 0) {
      r.vy = 15; r.jumps = 1; r.slide = 0;
      if (r === player) sfx.launch();
    }
  }
  const was = r.line;
  r.line = r.vy === 0 && lines.some(l => r.d > l.d0 && r.d < l.d1 && Math.abs(r.y - l.y) < .1);
  if (r === player && r.line && !was) sfx.line();
  const tall = r.slide > 0 ? 1 : 1.95;
  for (const h of hazards) {
    if (!h.active || r.broke.has(h) || FX.on(r, 'jetpack') || FX.on(r, 'helipad')) continue;
    const car = FX.on(r, 'hovercar');
    const reach = h.type === 'crate' && (r.smash || r.boost || car) ? 1.3 + (r === player ? artifactEffect('glassKata') * .35 : 0) : 0;
    if (h.d + h.w / 2 + .25 < old || h.d - h.w / 2 - .25 - reach > r.d) continue;
    if (reach && r.y < h.y1 && r.y + tall > h.y0) {
      r.broke.add(h); (r === player ? h.mesh : h.back).setEnabled(false);
      for (const c of ['#72e7ff', '#e9ffff']) burst(dir * h.d, r.y + 1, c);
      if (r === player) { const won = 3 + artifactEffect('glassKata') * 2; collected += won; FX.pop('+' + won, dir * h.d, r.y + 2, '#b8f7ff'); shake = .2; sfx.crash(); }
      continue;
    }
    if (r.y + tall <= h.y0 || r.y >= h.y1 || r.safe || r.boost || car) continue;
    if (FX.immune(r)) { // Immunizer and God's Speed shatter or phase through anything
      r.broke.add(h);
      if (h.type === 'crate') (r === player ? h.mesh : h.back).setEnabled(false);
      burst(dir * h.d, r.y + 1, FX.on(r, 'flashSpeed') ? '#ffe066' : '#ffd84a');
      if (r === player) { tone(1400, 2200, .08, 'sine', .06); shake = .08; }
      continue;
    }
    r.safe = 1.3;
    if (r.shield) { r.shield = 0; if (r === player) sfx.power(); }
    else {
    r.stun = .55; r.momentum = Math.min(r.momentum, .72);
      if (r === player) { shake = .45; sfx.hit(); try { navigator.vibrate(80); } catch {} }
    }
    burst(dir * r.d, r.y + 1, '#ff3d6e');
  }
}
function draw(r, dt) {
  r.root.position.set(dir * r.d, r.y, r.z);
  r.root.rotation.y = dir * (Math.PI / 2 + .34); // turned a little toward us
  const running = (state === 'race' || state === 'arena' || r.remote) && r.done === null, staging = state === 'count' && r.done === null, air = r.vy !== 0, sliding = r.slide > 0 && !air;
  if (running) r.phase += dt * speedOf(r, 1) * 1.15 * (r.slow ? SLOW : 1);
  const s = running ? Math.sin(r.phase) : 0;
  const thrust = air || r.boost > 0;
  r.flames.forEach((f, i) => { f.setEnabled(thrust); f.scaling.y = (r.boost ? 1.5 : 1) * (.8 + Math.sin(clock * 37 + i * 2) * .2); });
  r.hips.position.y = sliding ? .38 : staging ? .82 : .98 + (running && !air ? Math.abs(Math.cos(r.phase)) * .09 : 0);
  r.torso.rotation.x = sliding ? -1.15 : staging ? -.52 : r.stun ? -.35 : running ? .28 : .05;
  r.legs.forEach(([hip, knee], i) => {
    const w = i ? -s : s;
    hip.rotation.x = sliding ? -1.45 + i * .25 : staging ? (i ? -.95 : .42) : air ? (i ? .35 : -1.1) : -w * .85;
    knee.rotation.x = sliding ? i * .9 : staging ? (i ? .55 : .22) : air ? 1.3 : running ? .25 + Math.max(0, i ? Math.cos(r.phase) : -Math.cos(r.phase)) * 1.5 : 0;
  });
  if (r.smash) {
    const kick = Math.sin((.5 - r.smash) * Math.PI * 2) * .8;
    r.legs[0][0].rotation.x = -1.55 - kick; r.legs[0][1].rotation.x = .35;
    r.legs[1][0].rotation.x = .65; r.legs[1][1].rotation.x = -.35;
  }
  r.arms.forEach(([shoulder, elbow], i) => {
    shoulder.rotation.x = sliding ? .9 : staging ? (i ? -1.18 : -.92) : air ? -1.9 : (i ? -s : s) * .95;
    elbow.rotation.x = staging ? .55 : running ? -1.4 : -.2;
    if (r.smash && i) { shoulder.rotation.x = -1.6; elbow.rotation.x = 0; }
    if (r.smash && !i) { shoulder.rotation.x = .85; elbow.rotation.x = -1.25; }
  });
  // Your rank picks your android; live rivals wear the one their own rank earned
  const tier = r !== player && net?.active && r.tier !== undefined ? r.tier : window.RunnerModel?.tierFor(rank());
  window.RunnerModel?.animate(r, { sliding, air, staging, running, clock, tier });
  FX.draw(r, dt);
  r.root.setEnabled(!(r.stun && Math.floor(r.phase * 2) % 2));
  r.bubble.setEnabled(r.shield > 0 || r.boost > 0 || r.slow > 0);
  r.bubble.material = mat(r.slow ? '#c45bff' : r.boost ? '#ffd84a' : '#4aa8ff', .8, r.slow ? .3 : .22);
  const ground = groundAt(r);
  r.shadow.position.set(dir * r.d, ground + .03, r.z);
  r.shadow.scaling.x = Math.max(.35, 1 - (r.y - ground) * .22);
  r.shadow.visibility = r.root.scaling.x;
}
function finish() {
  state = 'menu';
  autoUntil = 0; $('race-tools').hidden = true; $('pause-screen').hidden = true;
  const before = rank();
  profile.wallet += collected; profile.total += collected; wear();
  player.fx = {}; player.portal = null; player.glide = 0;
  const record_ = !runs[raceLength] || player.done < runs[raceLength].time;
  if (record_) {
    runs[raceLength] = { time: player.done, tape };
    try { localStorage.setItem('ne-ghost-v4-' + raceLength, JSON.stringify(runs[raceLength])); } catch {}
    showRival();
  }
  const won = foes().every(r => r.done === null || player.done <= r.done), key = bestKey(level, raceLength);
  let best = null;
  try { best = +localStorage.getItem(key) || null; if (!best || player.done < best) localStorage.setItem(key, best = player.done); } catch {}
  const place = 1 + foes().filter(r => r.done !== null && r.done < player.done).length;
  recordRace({ live: !!net?.active, won, place, field: foes().length + 1 });
  save();
  $('msg').innerHTML = `${won ? 'You win!' : 'The rival got there first.'}${record_ ? ` New best for ${raceLength}m.` : ''}<br>Time ${player.done.toFixed(1)}s · ${raceLength}m · ${collected} gems · ${level}${best ? ` · best ${best.toFixed(1)}s` : ''}<br>Wallet ◆ ${profile.wallet}${rank() > before ? ` · New rank: ${RANKS[rank()][1]}!` : ''}`;
  $('go').textContent = 'Race again';
  // Back to the clear start area, standing, so the ready screen shows the runner properly
  if (!net?.active) Object.assign(player, { d: 0, y: 0, vy: 0, slide: 0, stun: 0, smash: 0, boost: 0, shield: 0, line: false, under: null });
  $('panel').hidden = false;
  if (net?.active) net.finished();
  (won ? [523, 659, 784, 1046] : [392, 330, 262]).forEach((f, i) => tone(f, f, .18, 'triangle', .12, i * .13));
}
function finishArena() {
  const earned = arenaCollected;
  state = 'menu'; $('race-tools').hidden = true; $('pause-screen').hidden = true; hazards.forEach((h, i) => { h.active = arenaOldHazards[i]; h.mesh.setEnabled(h.active); h.back?.setEnabled(h.active); });
  for (const g of arenaGems) g.mesh.setEnabled(false);
  profile.wallet += earned; profile.total += earned; profile.stats.gems = (profile.stats.gems || 0) + earned; save(); wear(); updateArenaButton();
  $('msg').innerHTML = `Gem Arena complete!<br>${earned} gems secured · Wallet ◆ ${profile.wallet}`;
  reset(player); $('panel').hidden = false; raceLength = RACE_LENGTHS[0]; collected = 0; renderArtifactControls();
  tone(523, 1046, .3, 'triangle', .13);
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
  if (state === 'menu') updateArenaButton();
  const pace = LEVELS[level].pace;
  if (state === 'count') {
    const was = Math.ceil(count); count -= dt;
    if (Math.ceil(count) !== was && count > 0) tone(520, 520, .12, 'sine', .1);
    $('count').textContent = Math.ceil(count);
    if (count <= 0) { state = 'race'; $('count').textContent = ''; tone(1040, 1040, .25, 'sine', .12); }
  } else if (state === 'arena') {
    time += dt; step(player, dt, 1.08);
    for (const g of arenaGems) {
      if (g.taken) continue;
      const dd = g.mesh.position.x - player.d, dy = g.mesh.position.y - (player.y + 1);
      const magnetLevel = FX.magnetLevel(player), pullRange = magnetLevel ? 16 + magnetLevel * 2 : player.magnet ? 7 : 0;
      if (pullRange && dd > -4 && dd < pullRange) { const pullSpeed = magnetLevel ? 5 + magnetLevel * 2.5 : 12; g.mesh.position.x -= dd * Math.min(1, dt * pullSpeed); g.mesh.position.y -= dy * Math.min(1, dt * pullSpeed); }
      if (Math.abs(dd) < .8 && Math.abs(dy) < 1.2) {
        g.taken = true; g.mesh.setEnabled(false);
        const gemLevel = artifactEffect('gemAmplifier'), multiplier = gemLevel ? [2, 5, 10][gemLevel - 1] : 1;
        arenaCollected += multiplier; FX.pop('+' + multiplier, g.mesh.position.x * dir, g.mesh.position.y + .5, '#ffd84a'); sfx.gem();
      }
    }
    if (player.d >= raceLength) finishArena();
  } else if (state === 'race') {
    time += dt;
    autoThink();
    step(player, dt * (player.slow ? SLOW : 1), 1); // a rival's Chrono Core can slow you in a live race
    player.slow = Math.max(0, player.slow - dt);
    record();
    if (!net?.active && rival.done === null) {
      const slowed = dt * (rival.slow ? SLOW : 1); // slow motion: the rival's own time runs at half speed
      rival.slow = Math.max(0, rival.slow - dt);
      if (ghost) { rival.tick += slowed; replay(rival); }
      else { think(rival, speedOf(rival, pace)); step(rival, slowed, pace); if (rival.d >= raceLength) rival.done = time; }
    }
    for (const c of cores) {
      if (!c.taken && Math.abs(c.d - player.d) < .9 && player.y < 1.8 && player.y > -1) { c.taken = true; c.mesh.setEnabled(false); player.cores++; sfx.power(); burst(dir * c.d, 1.2, '#c45bff'); }
    }
    if ((beat += dt) > .25) { beat = 0; sfx.beat(Math.round(time * 4)); }
    for (const g of gems) {
      if (g.taken) continue;
      const dd = g.mesh.position.x - player.d, dy = g.mesh.position.y - (player.y + 1);
      // The Magnet artifact reaches every gem on screen; the track pickup only nearby ones
      const magnetLevel = FX.magnetLevel(player), pullRange = magnetLevel ? 16 + magnetLevel * 2 : player.magnet ? 7 : 0;
      if (pullRange && dd > -4 && dd < pullRange) {
        const pullSpeed = magnetLevel ? 5 + magnetLevel * 2.5 : 12;
        g.mesh.position.x -= dd * Math.min(1, dt * pullSpeed); g.mesh.position.y -= dy * Math.min(1, dt * pullSpeed);
      }
      if (Math.abs(dd) < .8 && Math.abs(dy) < (player.slide ? .7 : 1.1)) {
        g.taken = true; g.mesh.setEnabled(false);
        const gemLevel = artifactEffect('gemAmplifier'), multiplier = gemLevel ? [2, 5, 10][gemLevel - 1] : 1;
        player.gemFrac += multiplier; const won = Math.floor(player.gemFrac); player.gemFrac -= won;
        collected += won; if (gemLevel) FX.pop('+' + won, g.mesh.position.x * dir, g.mesh.position.y + .5, '#ffd84a'); sfx.gem(); burst(dir * player.d, g.mesh.position.y, '#4dffb0');
      }
    }
    for (const p of pickups) {
      if (!p.taken && Math.abs(p.d - player.d) < .9 && player.y < 1.6 && player.y > -1) { p.taken = true; p.mesh.setEnabled(false); player.held = p.kind; sfx.power(); }
    }
    if (player.d >= raceLength) { player.done = time; finish(); }
  }
  for (const h of hazards) if (h.type === 'drone') {
    const y = 1.75 + Math.sin((net?.active ? time : clock) * (2.6 + environmentSeed * 1.8) + h.d * (1 + environmentSeed)) * (.3 + environmentSeed * .22);
    h.mesh.position.y = y; h.y0 = y - .35; h.y1 = y + .35;
  }
  for (const g of gems) if (!g.taken) g.mesh.rotation.y += dt * 3;
  for (const g of arenaGems) if (!g.taken) g.mesh.rotation.y += dt * 4;
  for (const p of pickups) p.mesh.rotation.y += dt * 2;
  for (const c of cores) { c.rings[0].rotation.x += dt * 2.4; c.rings[1].rotation.z += dt * 3.1; c.mesh.position.y = 1.15 + Math.sin(clock * 3 + c.d) * .14; }
  if (net?.active && state !== 'paused') net.tick(dt);
  runners.forEach(r => draw(r, dt));
  // Keep the runner near the trailing edge so there is room to see what is coming
  cx = dir * (player.d + W * .24);
  if (state === 'shop' || state === 'store') cx = 0;
  shake = Math.max(0, shake - dt);
  lift += ((player.y < 0 ? player.y * .9 : Math.max(0, player.y - 1) * (FX.flight(player) === null ? .7 : 1.25)) - lift) * Math.min(1, dt * 6);
  camera.position.set(cx + (Math.random() - .5) * shake, 3.15 + lift + (Math.random() - .5) * shake, -16);
  camera.rotation.set(.112, 0, 0);
  drawTail(dt); FX.frame(dt);
  const home = state === 'menu' && !$('panel').hidden; // the ready screen shows your runner off
  app.classList.toggle('home', home); if (home) homeCard();
  rankBadge.setEnabled(!home); // the card already shows your rank
  const shopping = state === 'shop' || state === 'store';
  for (const r of runners) if (r !== player) r.root.scaling.setAll(shopping || home || r.away ? 0 : 1);
  player.root.scaling.setAll(1);
  if (shopping) {
    camera.position.set(1.5, 1.9, -7); camera.rotation.set(.1, 0, 0);
    player.root.rotation.y = 2.5 + Math.sin(clock) * .5; // turn to show the runner
  }
  if (home) {
    const px = dir * player.d, narrow = app.clientWidth / app.clientHeight < 1.9;
    camera.position.set(px - .1, player.y + 1.2, narrow ? -10.2 : -9); camera.rotation.set(.055, 0, 0);
    player.root.rotation.y = 2.35 + Math.sin(clock * .7) * .45;
  }
  space(dt);
  for (const s of streaks) {
    const flash = FX.on(player, 'flashSpeed');
    s.setEnabled(state === 'race' && (flash || player.boost > 0 || player.d > raceLength * .5));
    s.position.x += -dir * (flash ? 70 : player.boost ? 45 : 14) * dt + dir * speedOf(player, 1) * dt * (state === 'race');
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
  $('gems').textContent = '◆ ' + (state === 'arena' ? arenaCollected : collected);
  const place_ = 1 + foes().filter(r => r.d > player.d).length;
  $('pos').textContent = (profile.name ? profile.name + ' · ' : '') + ['1st', '2nd', '3rd', '4th'][place_ - 1];
  const left = Math.max(0, ...foes().map(r => r.slow)), slowing = state === 'race' && left > 0;
  $('slowfx').classList.toggle('on', slowing || (state === 'race' && player.slow > 0));
  if (state === 'race' && player.slow > 0) $('tip').textContent = 'A CHRONO CORE SLOWED YOU!';
  const arranging = state === 'layout';
  $('bc').hidden = !arranging && !player.cores && !slowing;
  $('bc').disabled = !arranging && (slowing || !player.cores);
  $('bc').textContent = arranging ? 'SLOW' : slowing ? `SLOW ${Math.ceil(left)}` : `SLOW ×${player.cores}`;
  $('bp').disabled = !arranging && !player.held;
  $('bp').textContent = player.held ? player.held.toUpperCase() : 'POWER';
  const artifactControls = $('artifact-controls');
  artifactControls.hidden = (state !== 'race' && state !== 'arena') || !profile.equippedArtifacts.length;
  for (const [id, r] of [['me', player], ['foe', rival]]) {
    const pct = Math.min(100, r.d / raceLength * 100) + '%';
    $(id).style.right = dir < 0 ? pct : 'auto'; $(id).style.left = dir < 0 ? 'auto' : pct;
    $(id).style.marginLeft = '-6px';
  }
}
choose(level); reset(player); reset(rival); buildWorld();
for (let d = 18, i = 0; d < ARENA_LENGTH - 8; d += 11, i++) arenaGem(d, .72 + (i % 4) * .18);
orient(); wear(); fit(); updateArenaButton();
// The runner card on the ready screen; redrawn only when something on it changes
let shownCard = '';
function homeCard() {
  const key = [profile.name, profile.wallet, profile.total, arenaTickets(), ...profile.equippedArtifacts.map(id => id + artifactLevel(id))].join('|');
  if (key === shownCard) return;
  shownCard = key;
  const i = rank(), next = RANKS[i + 1];
  $('prank').textContent = i + 1; $('pname').textContent = profile.name || 'Runner'; $('ptitle').textContent = RANKS[i][1];
  $('pgems').textContent = '◆ ' + profile.wallet;
  $('pfill').style.width = (next ? Math.min(100, (profile.total - RANKS[i][0]) / (next[0] - RANKS[i][0]) * 100) : 100) + '%';
  $('pnext').textContent = next ? `${next[0] - profile.total} gems to ${next[1]}` : 'Top rank reached';
  const count = profile.equippedArtifacts.filter(artifactEquipped).length;
  const summary = document.createElement('div'); summary.className = 'artifact-summary'; summary.title = count ? `${count} artifact${count === 1 ? '' : 's'} equipped` : 'No artifacts equipped';
  const badge = document.createElement('em'); badge.textContent = count; const caption = document.createElement('small'); caption.textContent = count ? 'artifacts equipped' : 'no artifacts equipped';
  summary.append(badge, caption); $('pload').replaceChildren(summary);
}
// Weaker phones: after a few slow seconds in a race, drop the glow and outlines and draw fewer pixels
let slowFor = 0, lite = false;
function quality(dt) {
  if (lite || state !== 'race' || document.hidden) return;
  slowFor = engine.getFps() < 40 ? slowFor + dt : Math.max(0, slowFor - dt);
  if (slowFor < 3) return;
  lite = true; halo.dispose();
  for (const r of runners) r.root.getChildMeshes(false).forEach(m => { m.renderOutline = false; });
  engine.setHardwareScalingLevel(1.3);
}
engine.runRenderLoop(() => { quality(Math.min(.5, engine.getDeltaTime() / 1000)); // In a live race a slow phone takes several small steps, so it keeps pace with the others
  let left = Math.min(net?.active ? .5 : .05, engine.getDeltaTime() / 1000);
  do { update(Math.min(.05, left)); left -= .05; } while (left > .001);
  scene.render(); });
