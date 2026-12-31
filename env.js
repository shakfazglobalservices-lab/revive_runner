// Race tracks. Every track keeps the same course layout (so best times stay comparable and live
// racers agree), but has its own scenery, obstacles and challenge.
window.Tracks = (() => {
  const LIST = {
    city: { name: 'Neon City', hint: 'Classic obstacles', gravity: 28 },
    orbital: { name: 'Orbital Station', hint: 'Laser gates and crushing pistons', gravity: 28,
      sky: { clear: '#050a18', ground: '#1a3a66', backdrop: '#6fb8ff', light: .95 } },
    belt: { name: 'Asteroid Belt', hint: 'Low gravity, rolling and falling rocks', gravity: 23,
      sky: { clear: '#160b14', ground: '#4a2a30', backdrop: '#ff9a6a', light: .92 } }
  };
  const IDS = Object.keys(LIST);
  const FILES = { asteroid: 'asteroid.glb', station: 'space-station.glb', tower: 'space-tower.glb', track: 'track-section.glb' };
  let choice = 'random', current = 'city';
  try { const saved = localStorage.getItem('rr-track'); if (LIST[saved]) choice = saved; } catch {}

  // --- models ---
  const kits = {};
  function convert(old) {
    if (old.converted) return old.converted;
    const m = new B.StandardMaterial(old.name + '-std', scene), glows = /Glow|Crystal/.test(old.name);
    const base = (old.albedoColor || B.Color3.White()).toGammaSpace();
    m.diffuseTexture = old.albedoTexture || null; m.diffuseColor = base;
    m.specularColor = new B.Color3(.22, .24, .3); m.specularPower = 40;
    if (old.emissiveTexture) { m.emissiveTexture = old.emissiveTexture; m.emissiveColor = B.Color3.Black(); }
    else if (glows) { m.emissiveColor = (old.emissiveColor?.toLuminance() > .02 ? old.emissiveColor.toGammaSpace() : base).scale(.9); m.neon = true; }
    else if (old.albedoTexture) { // lift the dark textures out of the shadows of space
      m.emissiveColor = B.Color3.Black(); m.emissiveTexture = old.albedoTexture.clone(); m.emissiveTexture.level = /Rock|Deck/.test(old.name) ? .75 : .3;
      // Basalt is nearly black, and the texture multiplies every kind of light, so brighten the texture itself
      if (/Rock/.test(old.name)) { m.diffuseTexture = old.albedoTexture.clone(); m.diffuseTexture.level = 3.2; }
    } else m.emissiveColor = base.scale(.2);
    return old.converted = m;
  }
  async function load(name) {
    try {
      const c = await B.SceneLoader.LoadAssetContainerAsync('models/env/', FILES[name], scene);
      c.addAllToScene();
      const parts = c.meshes.filter(m => m.getTotalVertices() > 0);
      for (const m of parts) {
        m.computeWorldMatrix(true); m.setParent(null); m.bakeCurrentTransformIntoVertices();
        m.material = convert(m.material); m.isPickable = false; m.setEnabled(false);
      }
      c.meshes.filter(m => !m.getTotalVertices()).forEach(m => m.dispose());
      kits[name] = parts;
    } catch (e) { console.warn('Track model not loaded', name, e); }
  }
  // One copy of a model; a plain shape stands in if the file did not load
  function make(name, parent, x, y, z, sx = 1, sy = sx, sz = sx) {
    const node = new B.TransformNode(name + '-copy', scene); node.parent = parent; node.position.set(x, y, z); node.scaling.set(sx, sy, sz);
    if (kits[name]) for (const part of kits[name]) { const copy = part.clone(part.name, node); copy.setEnabled(true); }
    else place(B.MeshBuilder.CreatePolyhedron('stand-in', { type: 2, size: 2.4 }, scene), 0, 0, 0, mat('#4a4468', .2), node);
    return node;
  }
  // A rock `w` wide (the asteroid model is about 7.7 units across)
  const rock = (parent, x, y, z, w, h = w, d = w) => make('asteroid', parent, x, y, z, w / 7.7, h / 7.4, d / 4.3);

  // --- obstacles ---
  const group = d => { const n = new B.TransformNode('obstacle', scene); n.parent = world; n.position.set(d, 0, 0); return n; };
  const smooth = k => k * k * (3 - 2 * k);
  const frac = v => v - Math.floor(v);

  function barrier(d) {
    const n = group(d);
    box(.55, .72, 2.8, 0, .36, .4, mat('#26345c', .35), n);
    box(.62, .13, 2.86, 0, .78, .4, mat('#2ee6ff', .95), n);
    for (let z = -.8; z < 1.7; z += .6) box(.57, .14, .2, 0, .38, z, mat('#ffd84a', .8), n).rotation.x = .7;
    return { mesh: n, type: 'low', w: .6, y0: 0, y1: .85 };
  }
  function forcefield(d) {
    const n = group(d); n.rotation.y = .26;
    box(.34, 1.55, 2.6, 0, .8, .4, mat('#a24bff', .9, .6), n);
    box(.5, .14, 2.7, 0, 1.58, .4, mat('#e3c4ff', 1), n);
    box(.5, .14, 2.7, 0, .08, .4, mat('#c884ff', 1), n);
    for (const z of [-1.05, 1.85]) { tube(1.75, .26, 0, .87, z, mat('#8f9ccc', .25), n, 10); orb(.34, 0, 1.78, z, mat('#c884ff', 1), n, 8); }
    return { mesh: n, type: 'wall', w: .6, y0: 0, y1: 1.65 };
  }
  // A press that drops to chest height (slide) and lifts clear (run under)
  function piston(d, i) {
    const n = group(d), head = new B.TransformNode('head', scene); head.parent = n;
    const roofed = platforms.some(p => d > p.d0 - 1 && d < p.d1 + 1), travel = roofed ? .45 : 1.35;
    box(.9, .72, 2.7, 0, .36, .4, mat('#3b4a70', .3), head);
    box(.98, .12, 2.78, 0, .06, .4, mat('#ff9b2e', .95), head);
    if (!roofed) {
      tube(4, .3, 0, 2.7, .4, mat('#aeb9dc', .25), head, 10);
      box(.5, .3, 3.4, 0, 5, .5, mat('#26345c', .3), n);
      box(.3, 5.2, .3, 0, 2.5, 2.2, mat('#26345c', .3), n);
    }
    const motion = t => {
      const u = frac(t / 3 + i * .37);
      const lift = u < .38 ? 0 : u < .53 ? smooth((u - .38) / .15) : u < .85 ? 1 : 1 - smooth((u - .85) / .15);
      const y0 = 1.2 + lift * travel;
      return { y0, y1: y0 + .8 };
    };
    return { mesh: n, type: 'high', w: .9, y0: 1.2, y1: 2, motion, show: s => { head.position.y = s.y0; } };
  }
  // A laser gate that blinks: jump it, or time your run through while it is off
  function gate(d, i) {
    const n = group(d), beams = new B.TransformNode('beams', scene); beams.parent = n; n.rotation.y = .3;
    for (const y of [.35, .8, 1.25]) box(.22, .15, 2.7, 0, y, .4, mat('#ff174f', 1), beams);
    for (const z of [-1.05, 1.85]) { box(.34, 1.65, .28, 0, .82, z, mat('#26345c', .35), n); orb(.24, 0, 1.72, z, mat('#ff6a8a', 1), n, 8); }
    const on = u => u < .56;
    const motion = t => on(frac(t / 2.5 + i * .29)) ? { y0: 0, y1: 1.45 } : { y0: -9, y1: -9 };
    const show = (s, t) => { const u = frac(t / 2.5 + i * .29); beams.setEnabled(on(u) || (u > .87 && Math.floor(t * 16) % 2 === 0)); }; // flickers before it returns
    return { mesh: n, type: 'laser', w: .35, y0: 0, y1: 1.45, motion, show };
  }
  function chunk(d, i) {
    const n = group(d);
    rock(n, 0, .38, -.35, 1, .95, 1.1).rotation.y = i;
    rock(n, 0, .36, .75, .95, .9, 1.1).rotation.y = i * 2.3;
    rock(n, 0, .3, 1.6, .8, .75, .9).rotation.y = i * 3.1;
    box(1.1, .07, 2.9, 0, .04, .4, mat('#ff9b2e', 1), n); // hazards glow, so they read apart from the scenery
    return { mesh: n, type: 'low', w: .65, y0: 0, y1: .85 };
  }
  function spikes(d, i) {
    const n = group(d);
    for (let k = 0; k < 6; k++) {
      const h = .55 + ((i * 7 + k * 5) % 4) * .14, s = tube(h, .34, ((k % 2) - .5) * .35, h / 2, -.85 + k * .52, mat(k % 3 ? '#3ff0ff' : '#c884ff', .9), n, 5, 0);
      s.rotation.z = ((k % 3) - 1) * .22;
    }
    return { mesh: n, type: 'low', w: .55, y0: 0, y1: .95 };
  }
  // An asteroid hanging low across the track: slide under it
  function overhang(d, i) {
    const n = group(d);
    rock(n, 0, 1.95, -.1, 1.5, 1.35, 1.6).rotation.y = i;
    rock(n, 0, 2.05, 1.3, 1.6, 1.5, 1.7).rotation.y = i * 1.7;
    box(.1, .06, 2.8, 0, 1.28, .4, mat('#ff9b2e', 1), n);
    return { mesh: n, type: 'high', w: .9, y0: 1.25, y1: 2.6 };
  }
  // A boulder rolling to and fro along the track
  function roller(d, i) {
    const n = group(d), spin = new B.TransformNode('spin', scene); spin.parent = n; spin.position.set(0, .72, .3);
    rock(spin, 0, 0, 0, 1.45, 1.45, 1.7);
    ring(1.6, .08, 0, 0, -.6, mat('#ff9b2e', 1), spin).rotation.x = Math.PI / 2;
    const move = t => d + Math.sin(t * 1.7 + i) * 1.8;
    const show = (s, t) => { spin.rotation.z = -(move(t) - d) / .7; };
    return { mesh: n, type: 'wall', w: .9, y0: 0, y1: 1.4, move, show };
  }
  // A meteor that slams down, rests, then lifts again: jump it on the deck, run under it in the air
  function meteor(d, i) {
    const n = group(d), body = new B.TransformNode('body', scene); body.parent = n;
    rock(body, 0, .58, .3, 1.25, 1.2, 1.9);
    tube(1.3, .5, 0, 1.8, .3, mat('#ff6a3d', .9, .5), body, 8, 0);
    const mark = ring(1.7, .09, 0, .05, .3, mat('#ff6a3d', 1), n);
    const motion = t => {
      const u = frac(t / 3.2 + i * .41);
      const lift = u < .4 ? 0 : u < .55 ? smooth((u - .4) / .15) : u < .86 ? 1 : 1 - ((u - .86) / .14) ** 2;
      const y0 = lift * 2.6;
      return { y0, y1: y0 + 1.1 };
    };
    const show = (s, t) => { body.position.y = s.y0; mark.scaling.setAll(s.y0 > .2 ? .7 + Math.sin(t * 12) * .15 : 1); };
    return { mesh: n, type: 'mine', w: .8, y0: 0, y1: 1.1, motion, show };
  }

  const BUILD = {
    orbital: h => h.type === 'low' ? barrier : h.type === 'wall' ? forcefield : h.type === 'high' ? piston : h.type === 'laser' || h.type === 'tnt' ? gate : null,
    belt: h => h.type === 'low' ? chunk : h.type === 'wall' ? roller : h.type === 'high' ? overhang : h.type === 'drone' || h.type === 'mine' ? (platforms.some(p => h.d > p.d0 - 1 && h.d < p.d1 + 1) ? spikes : meteor) : h.type === 'tnt' || h.type === 'laser' ? spikes : null
  };
  // Ground obstacles only: breakable stacks, raised-line bars and the tunnel stay as they are everywhere
  const swappable = hazards.filter(h => h.type !== 'crate' && h.y1 > 0 && h.y0 < 2.5)
    .map(h => ({ h, base: { mesh: h.mesh, type: h.type, w: h.w, y0: h.y0, y1: h.y1 }, d: h.d, variants: {} }));
  function setObstacles(id) {
    swappable.forEach((s, i) => {
      const build = BUILD[id]?.({ ...s.base, d: s.d });
      const v = build ? s.variants[id] ||= build(s.d, i) : s.base;
      s.h.mesh.setEnabled(false);
      Object.assign(s.h, { mesh: v.mesh, type: v.type, w: v.w, y0: v.y0, y1: v.y1, d: s.d, motion: v.motion, move: v.move, show: v.show });
      s.h.mesh.setEnabled(s.h.active !== false);
    });
  }

  // --- scenery: a few pieces that wrap around the camera, so any race length costs the same ---
  const scenes = {};
  const wrap = (v, span) => v - span * Math.floor(v / span + .5);
  function dressing(id) {
    if (scenes[id] || id === 'city') return scenes[id];
    const root = new B.TransformNode('track-' + id, scene), props = [];
    let n = id === 'belt' ? 91 : 37;
    const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
    const add = (node, x, span, extra = {}) => { node.getChildMeshes(false).forEach(m => { m.applyFog = !extra.far; }); props.push({ node, x, span, ...extra }); return node; };
    // Glowing edges that travel with the camera
    const edge = id === 'belt' ? ['#ff9b2e', '#a24bff'] : ['#2ee6ff', '#a24bff'];
    const strips = [box(70, .07, .07, 0, -.02, -1.72, mat(edge[0], 1), root), box(70, .07, .07, 0, -.02, 3.32, mat(edge[1], 1), root)];
    if (id === 'orbital') {
      // The deck: the track model laid end to end (12 long), squashed to sit above the shortcut tunnels
      for (let k = 0; k < 7; k++) add(make('track', root, 0, -.03, .8, 1.003, .5, .776), k * 12, 84);
      for (let k = 0; k < 4; k++) add(make('tower', root, 0, -13, 4.5, .66), k * 21 + 6, 84); // pylons holding the deck
      for (let k = 0; k < 9; k++) add(make('tower', root, 0, -9 + rnd() * 3, 13 + rnd() * 14, .5 + rnd() * .3), k * 10 + rnd() * 5, 90);
      add(make('station', root, 0, 6.5, 34, .95), 9, 110, { spin: .09, far: true }).rotation.x = -.28;
      add(make('station', root, 0, -7, 22, .42), 58, 110, { spin: -.16, far: true }).rotation.x = .2;
      add(make('station', root, 0, 11, 48, .6), 82, 110, { spin: .12, far: true }).rotation.x = -.5;
    } else {
      strips.push(box(70, .34, 4.9, 0, -.24, .8, mat('#2a1f30', .35), root));
      for (let k = 0; k < 22; k++) { // the rock the deck is carved from
        const w = 2.6 + rnd() * 2;
        add(rock(root, 0, -1.2 - rnd() * .35, .9 + rnd() * .8, w, 1.4 + rnd(), 2.4), k * 2.6, 57.2).rotation.y = rnd() * 6;
      }
      for (let k = 0; k < 34; k++) {
        const far = k > 9, z = far ? 22 + rnd() * 30 : 13 + rnd() * 9, w = far ? 1.2 + rnd() * 5 : .5 + rnd() * 1.6;
        const node = rock(root, 0, far ? -8 + rnd() * 20 : -5 + rnd() * 10, z, w);
        node.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
        add(node, rnd() * 120, 120, { spin: (rnd() - .5) * .5, far, drift: rnd() * .6 });
      }
    }
    return scenes[id] = { root, props, strips };
  }

  const look = () => {
    const sky = LIST[current].sky;
    scene.fogStart = sky ? 34 : 22; scene.fogEnd = sky ? 130 : 75;
    if (!sky) return;
    const clear = B.Color3.FromHexString(sky.clear);
    scene.clearColor = new B.Color4(clear.r, clear.g, clear.b, 1); scene.fogColor = clear;
    hemi.groundColor = B.Color3.FromHexString(sky.ground); hemi.intensity = sky.light;
    backdrop.color = new B.Color4(...B.Color3.FromHexString(sky.backdrop).asArray(), 1);
  };
  // Switch the whole track
  function apply(id) {
    current = LIST[id] ? id : 'city';
    setObstacles(current);
    for (const part of cityParts) part.setEnabled(current === 'city');
    station.setEnabled(current === 'city');
    dressing(current);
    for (const [key, s] of Object.entries(scenes)) s.root.setEnabled(key === current);
    look(); tick(0);
  }
  function tick(dt) {
    const now = state === 'menu' || state === 'layout' ? clock : time;
    for (const h of hazards) {
      if (!h.active || !(h.motion || h.move || h.show)) continue;
      if (h.move) { h.d = h.move(now); h.mesh.position.x = h.d; }
      const s = h.motion ? h.motion(now) : h;
      h.y0 = s.y0; h.y1 = s.y1; h.show?.(s, now);
    }
    const s = scenes[current];
    if (!s) return;
    for (const p of s.props) {
      if (p.drift) p.x -= p.drift * dt;
      p.node.position.x = cx + wrap(p.x - cx, p.span);
      if (p.spin) p.node.rotation.y += p.spin * dt;
    }
    for (const strip of s.strips) strip.position.x = cx;
  }

  // Which track the next race runs on: a set choice, or a different one from last time
  let last = current;
  function choose() {
    if (choice !== 'random') return choice;
    const others = IDS.filter(id => id !== last);
    return others[Math.floor(Math.random() * others.length)];
  }
  function begin(id) {
    apply(id); last = current;
    FX.banner(`${LIST[current].name.toUpperCase()} · ${LIST[current].hint}`);
  }

  const buttons = document.querySelectorAll('#race-track button');
  const mark = () => buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.v === choice));
  buttons.forEach(b => b.onclick = () => {
    choice = b.dataset.v; try { localStorage.setItem('rr-track', choice); } catch {}
    mark(); if (choice !== 'random') apply(choice);
  });
  mark();

  const ready = Promise.all(Object.keys(FILES).map(load)).then(() => {
    // Rebuild anything made with stand-in shapes before the files arrived
    const id = state === 'menu' && choice === 'random' ? IDS[1 + Math.floor(Math.random() * 2)] : current;
    setObstacles('city');
    for (const s of swappable) { for (const v of Object.values(s.variants)) v.mesh.dispose(); s.variants = {}; }
    for (const key of Object.keys(scenes)) { scenes[key].root.dispose(); delete scenes[key]; }
    apply(id); last = current;
  });

  return { list: LIST, apply, begin, choose, tick, ready, get current() { return current; }, get choice() { return choice; }, get gravity() { return LIST[current].gravity; } };
})();
