// What each artifact does in a race, and what you see while it is working.
// Loaded before game.js; everything here runs only once the game has started.
const FX = (() => {
  const REST = 999; // lasts for the rest of the race
  const TIME = {
    gemAmplifier: () => REST, jetpack: l => 3 + l, hovercar: l => 5 + l * 1.5, helipad: l => 3 + l * .5,
    portalCore: () => 1.2, glassKata: l => 8 + l * 4, chronoLens: l => 3 + l, slopeGrips: l => 20 + l * 10, magnet: l => 10 * l
  };
  const SAYS = {
    gemAmplifier: l => `GEM AMPLIFIER · every gem counts ×${[1.5, 2, 3][l - 1] || 3}`,
    jetpack: () => 'JET HARNESS · flying over every obstacle', hovercar: () => 'HOVERCAR · fast cruise, nothing can stop you',
    helipad: () => 'AIRLIFT · hold on, soft landing after', portalCore: () => 'PORTAL OPEN · step through',
    glassKata: () => 'GLASS-KATA · your blade cuts glass by itself', chronoLens: () => 'CHRONO LENS · time slows for your rivals',
    slopeGrips: () => 'SLOPE GRIPS · full speed uphill and on red strips', magnet: () => 'MAGNET ARRAY · gems fly to you'
  };
  const FLYING = ['helipad', 'jetpack', 'hovercar'];
  const on = (r, id) => r.fx?.[id] > 0;

  let bannerTimer = 0;
  function banner(text) {
    const el = $('fxbanner'); el.textContent = text; el.classList.add('show');
    clearTimeout(bannerTimer); bannerTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // Small floating numbers such as "+3"
  const pops = []; let nextPop = 0;
  function pop(text, x, y, colour) {
    if (pops.length < 6) {
      const tex = new B.DynamicTexture('pop' + pops.length, { width: 256, height: 128 }, scene, true); tex.hasAlpha = true;
      const m = new B.StandardMaterial('popm' + pops.length, scene);
      m.diffuseTexture = tex; m.emissiveColor = new B.Color3(1, 1, 1); m.useAlphaFromDiffuseTexture = true; m.disableLighting = true;
      const mesh = B.MeshBuilder.CreatePlane('popp' + pops.length, { width: 1.5, height: .75 }, scene); mesh.material = m;
      pops.push({ mesh, tex, t: 0 });
    }
    const p = pops[nextPop++ % 6], c = p.tex.getContext();
    c.clearRect(0, 0, 256, 128); c.font = '900 72px system-ui'; c.textAlign = 'center'; c.lineWidth = 10;
    c.strokeStyle = '#07112d'; c.strokeText(text, 128, 90); c.fillStyle = colour; c.fillText(text, 128, 90); p.tex.update();
    p.mesh.position.set(x, y, -1); p.t = .8; p.mesh.setEnabled(true);
  }

  // Starts an artifact for the player. Returns false, with a reason on screen, if it cannot work right now.
  function activate(r, id, l) {
    if ((FLYING.includes(id) || id === 'portalCore') && r.under) { banner('Not inside a tunnel'); return false; }
    if (id === 'portalCore') {
      const to = Math.min(raceLength - 30, Math.ceil((r.d + 30 * (l + 1)) / 100) * 100);
      if (to < r.d + 30) { banner('Too close to the finish for a portal'); return false; }
      r.portal = { from: r.d + 5, to, jumped: false };
    }
    r.fx[id] = TIME[id] ? TIME[id](l) : 5;
    if (id === 'magnet') r.magnet = TIME.magnet(l);
    if (id === 'chronoLens') { slowFoes(3 + l); rigFor(r).waveT = .9; }
    if (FLYING.includes(id)) r.vy = 6;
    banner(SAYS[id]?.(l) || 'Artifact active');
    (FLYING.includes(id) || id === 'portalCore' ? sfx.launch : sfx.power)();
    return true;
  }

  // Height to fly at, or null when the runner is on foot
  function flight(r) {
    if (on(r, 'helipad')) return 3.2;
    if (on(r, 'jetpack')) return 3.4 + Math.sin(clock * 5) * .15;
    if (on(r, 'hovercar')) return groundAt(r) + .55 + Math.sin(clock * 7) * .05;
    return null;
  }
  const speed = r => on(r, 'helipad') ? 1.7 : on(r, 'jetpack') ? 1.55 : on(r, 'hovercar') ? 1.5 : 1;

  function tick(r, dt) {
    for (const id of Object.keys(r.fx)) {
      if (r.fx[id] >= REST) continue;
      if ((r.fx[id] -= dt) > 0) continue;
      delete r.fx[id];
      if (FLYING.includes(id)) { r.glide = 1.6; r.safe = 1.6; r.vy = 0; } // come down gently
      if (id === 'portalCore') r.portal = null;
    }
    r.glide = Math.max(0, r.glide - dt);
    const p = r.portal;
    if (p && !p.jumped && (r.d >= p.from || r.fx.portalCore < .6)) {
      p.jumped = true; r.d = p.to; r.safe = 1.5;
      burst(dir * r.d, r.y + 1, '#c45bff'); sfx.launch();
      const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    }
    if (on(r, 'glassKata') && !r.cool) {
      const reach = 2 + artifactLevel('glassKata') * .35;
      if (hazards.some(h => h.type === 'crate' && h.active && !r.broke.has(h) && h.d > r.d && h.d - r.d < reach && Math.abs(h.y0 - r.y) < 1.5)) smash(r);
    }
  }

  // ---- 3D pieces, built for a runner the first time they are needed ----
  // In a runner's own space +z is forward, +x is toward the camera and +y is up.
  const node = parent => { const n = joint(0, 0, parent); n.setEnabled(false); return n; };
  const builders = {
    jetpack(r) {
      const g = node(r.torso), gold = mat('#ffb02e', .5), white = mat('#eef4ff', .35);
      for (const x of [-.34, .34]) {
        const wing = box(.07, .2, .95, x, .72, -.72, white, g); wing.rotation.x = -.5;
        box(.08, .06, .95, x, .84, -.72, gold, g).rotation.x = -.5;
        tube(.62, .24, x * .8, .36, -.5, mat('#8b96c4', .25), g, 10).rotation.x = .25;
        ring(.28, .05, x * .8, .12, -.56, mat('#2ee6ff', 1), g);
      }
      const flames = [-.27, .27].map(x => {
        const f = joint(x, .06, g); f.position.z = -.6; f.rotation.x = .7;
        tube(1.15, .02, 0, -.6, 0, mat('#ff8a1f', 1), f, 10, .3);
        tube(.6, .01, 0, -.33, 0, mat('#fff3a8', 1), f, 8, .18);
        return f;
      });
      return { g, move: () => flames.forEach((f, i) => { f.scaling.y = .85 + Math.sin(clock * 41 + i * 3) * .25; }) };
    },
    hovercar(r) {
      const g = node(r.root), red = mat('#ff3d6e', .35), dark = mat('#141a3a', .15);
      cap(2.2, .36, 0, .22, .12, red, g).rotation.x = Math.PI / 2;
      box(1, .26, 1.6, 0, .1, 0, red, g);
      box(.9, .1, 1.9, 0, -.07, 0, dark, g);
      const screen = box(.7, .42, .07, 0, .66, .72, mat('#9fdcff', .7, .5), g); screen.rotation.x = -.6;
      box(.05, .07, 1.8, .52, .2, .05, mat('#ffffff', 1), g);
      box(.12, .42, .34, 0, .6, -.82, red, g).rotation.x = -.35;
      orb(.2, .3, .28, 1.12, mat('#fff3a8', 1), g, 8);
      const rings = [-.62, .62].map(z => ring(.82, .09, 0, -.22, z, mat('#2ee6ff', 1), g));
      const jets = [-.22, .22].map(x => { const f = joint(x, .15, g); f.position.z = -1.05; f.rotation.x = Math.PI / 2; tube(.8, .02, 0, -.4, 0, mat('#59d8ff', 1), f, 8, .26); return f; });
      return { g, move: () => { rings.forEach((m, i) => m.scaling.setAll(1 + Math.sin(clock * 12 + i * 2) * .08)); jets.forEach(f => { f.scaling.y = .8 + Math.sin(clock * 33) * .25; }); } };
    },
    helipad(r) {
      const g = node(r.root), heli = joint(0, 2.75, g), body = mat('#ffd84a', .4), dark = mat('#2a3154', .25);
      orb(1, 0, 0, 0, body, heli, 14).scaling.set(.75, .72, 1.35);
      orb(.62, 0, .04, .42, mat('#9fdcff', .7, .75), heli, 12);
      tube(1.25, .2, 0, .08, -1.05, body, heli, 8, .09).rotation.x = -Math.PI / 2;
      box(.05, .45, .2, 0, .24, -1.68, mat('#ff3d6e', .6), heli);
      const tail = joint(.1, .12, heli); tail.position.z = -1.68;
      for (const a of [0, Math.PI / 2]) box(.03, .55, .06, 0, 0, 0, mat('#ffffff', .8), tail).rotation.x = a;
      tube(.22, .09, 0, .47, 0, dark, heli);
      const rotor = joint(0, .6, heli);
      for (const a of [0, Math.PI / 2]) box(2.9, .035, .16, 0, 0, 0, mat('#eef4ff', .6), rotor).rotation.y = a;
      for (const x of [-.34, .34]) { box(.07, .07, 1.3, x, -.52, 0, dark, heli); for (const z of [-.3, .3]) box(.05, .24, .05, x, -.4, z, dark, heli); }
      const rope = tube(.85, .045, 0, 1.85, 0, mat('#ffffff', .7), g, 6);
      box(.66, .07, .07, 0, 1.45, 0, mat('#ff3d6e', 1), g);
      return { g, move: () => { rotor.rotation.y = clock * 28; tail.rotation.x = clock * 34; heli.position.y = 2.75 + Math.sin(clock * 4) * .05; rope.rotation.x = Math.sin(clock * 3) * .03; } };
    },
    glide(r) { // the parachute used while coming down
      const g = node(r.root);
      const canopy = place(B.MeshBuilder.CreateSphere('chute', { diameter: 2, segments: 12, slice: .42, sideOrientation: B.Mesh.DOUBLESIDE }, scene), 0, 2.1, 0, mat('#ff9b2e', .55, .85), g);
      canopy.scaling.y = .85;
      for (const z of [-.7, .7]) { const c = tube(1.45, .025, 0, 1.95, z * .55, mat('#ffffff', .8), g, 6); c.rotation.x = z * .55; }
      return { g, move: () => { g.rotation.x = Math.sin(clock * 4) * .08; } };
    },
    glassKata(r) {
      const g = node(r.arms[1][1]);
      box(.09, .16, .09, 0, -.42, 0, mat('#2a3154', .2), g);
      box(.22, .045, .14, 0, -.52, 0, mat('#ffd84a', .8), g);
      const blade = joint(0, -.54, g);
      box(.05, 1.15, .11, 0, -.58, 0, mat('#b8f7ff', 1), blade);
      box(.025, 1.0, .03, 0, -.56, .07, mat('#ffffff', 1), blade);
      const arc = joint(0, 1, r.root); arc.position.z = .9;
      const sweep = place(B.MeshBuilder.CreateDisc('slash', { radius: 1.25, tessellation: 24, arc: .34, sideOrientation: B.Mesh.DOUBLESIDE }, scene), 0, 0, 0, mat('#b8f7ff', .9, .45), arc);
      sweep.rotation.y = Math.PI / 2;
      return { g, extra: arc, move: r => { arc.setEnabled(r.smash > .12); sweep.rotation.x = -1 + (.5 - r.smash) * 5; } };
    },
    chronoLens(r) {
      const g = node(r.torso), violet = mat('#c45bff', 1);
      ring(.34, .045, .1, 1.05, .32, violet, g).rotation.x = Math.PI / 2;
      orb(.26, .1, 1.05, .32, mat('#d9a6ff', .9, .45), g, 10).scaling.z = .2;
      const rings = [1.5, 1.9].map((d, i) => ring(d, .035, 0, .55, 0, i ? mat('#ffffff', 1) : violet, g));
      return { g, move: () => rings.forEach((m, i) => { m.rotation.x = clock * (2 + i); m.rotation.z = clock * (1.3 - i); }) };
    },
    slopeGrips(r) {
      const g = node(r.root), soles = [];
      for (const [, knee] of r.legs) {
        const s = joint(0, -.56, knee); s.position.z = .08;
        box(.27, .09, .48, 0, 0, 0, mat('#4dffb0', 1), s);
        for (const z of [-.14, .04, .2]) tube(.13, .08, 0, -.09, z, mat('#eef4ff', .8), s, 6, 0).rotation.x = Math.PI;
        soles.push(s);
      }
      const sparks_ = Array.from({ length: 6 }, () => box(.22, .05, .05, 0, .06, 0, mat('#4dffb0', 1), g));
      return { g, soles, move: r => sparks_.forEach((m, i) => { const k = (clock * 3 + i / 6) % 1; m.position.set((i % 3 - 1) * .2, .05 + k * (r.onSlope || r.onSlippery ? .7 : .25), -.2 - k * 1.3); m.scaling.x = 1 - k; }) };
    },
    magnet(r) {
      const g = node(r.root), m = joint(0, 2.55, g), red = mat('#ff3d55', .55), white = mat('#ffffff', .9);
      // A horseshoe magnet facing the camera
      for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI; orb(.19, 0, Math.sin(a) * .34, Math.cos(a) * .34, red, m, 8); }
      for (const z of [-.34, .34]) { box(.19, .25, .19, 0, -.11, z, red, m); box(.2, .14, .2, 0, -.3, z, white, m); }
      const waves = [0, 1, 2].map(() => { const w = ring(1, .035, 0, 1, 0, mat('#ff4ad2', 1), g); w.rotation.z = Math.PI / 2; return w; });
      return { g, move: () => { m.position.y = 2.55 + Math.sin(clock * 6) * .07; waves.forEach((w, i) => { const k = 1 - (clock * 1.1 + i / 3) % 1; w.scaling.setAll(.6 + k * 2.6); }); } };
    },
    gemAmplifier(r) {
      const g = node(r.root), spin = joint(0, 1, g);
      const stones = Array.from({ length: 5 }, (_, i) => { const a = i / 5 * Math.PI * 2; const s = place(B.MeshBuilder.CreatePolyhedron('amp', { type: 1, size: .12 }, scene), Math.cos(a) * .9, 0, Math.sin(a) * .9, mat('#ffd84a', 1), spin); s.scaling.y = 1.4; return s; });
      ring(1.8, .025, 0, 0, 0, mat('#ffd84a', 1), spin);
      return { g, move: () => { spin.rotation.y = clock * 3; spin.rotation.x = .25; stones.forEach(s => { s.rotation.y = clock * 5; }); } };
    }
  };

  const rigs = new Map();
  function rigFor(r) {
    if (!rigs.has(r)) rigs.set(r, { parts: {}, waveT: 0 });
    return rigs.get(r);
  }
  function show(r, rig, name, visible) {
    if (!visible && !rig.parts[name]) return;
    const p = rig.parts[name] || (rig.parts[name] = builders[name](r));
    p.g.setEnabled(visible); p.extra?.setEnabled(false); p.soles?.forEach(s => s.setEnabled(visible));
    if (visible) p.move(r);
  }
  function gate() {
    const n = joint(0, 1.5, null);
    const hoop = ring(3, .22, 0, 0, 0, mat('#c45bff', 1), n); hoop.rotation.x = Math.PI / 2;
    const inner = ring(2.4, .09, 0, 0, 0, mat('#2ee6ff', 1), n); inner.rotation.x = Math.PI / 2;
    place(B.MeshBuilder.CreateDisc('gate', { radius: 1.35, tessellation: 32, sideOrientation: B.Mesh.DOUBLESIDE }, scene), 0, 0, 0, mat('#6a2bd9', .9, .55), n);
    const bits = Array.from({ length: 6 }, (_, i) => box(.14, .14, .14, 0, 0, -.05, mat('#ffffff', 1), n));
    n.setEnabled(false);
    return { n, spin() { bits.forEach((b, i) => { const k = (clock * 1.4 + i / 6) % 1, a = i + clock * 5; b.position.x = Math.cos(a) * 1.25 * (1 - k); b.position.y = Math.sin(a) * 1.25 * (1 - k); }); } };
  }
  // A clock face over any runner who has been slowed
  function dial(r) {
    const n = joint(0, 2.75, r.root), face = joint(0, 0, n); face.rotation.y = -.34;
    ring(.7, .08, 0, 0, 0, mat('#c45bff', 1), face).rotation.z = Math.PI / 2;
    const hand = joint(0, 0, face); box(.04, .28, .06, 0, .13, 0, mat('#ffffff', 1), hand);
    box(.04, .06, .18, 0, 0, .08, mat('#ffffff', 1), face);
    return { n, hand };
  }

  // Called after the runner has been posed
  function draw(r, dt) {
    const rig = rigFor(r), flying = r.done === null;
    for (const name of Object.keys(TIME)) if (builders[name]) show(r, rig, name, flying && on(r, name));
    show(r, rig, 'glide', flying && r.glide > 0 && r.y > .3);
    const [a0, a1] = r.arms;
    if (on(r, 'helipad')) {
      for (const [s, e] of r.arms) { s.rotation.x = -3; e.rotation.x = -.15; }
      r.torso.rotation.x = .05; r.legs.forEach(([h, k], i) => { h.rotation.x = -.2 + i * .3; k.rotation.x = .5; });
    } else if (on(r, 'jetpack')) {
      r.torso.rotation.x = .7; a0[0].rotation.x = a1[0].rotation.x = .7; a0[1].rotation.x = a1[1].rotation.x = -.1;
      r.legs.forEach(([h, k], i) => { h.rotation.x = .75 + i * .12; k.rotation.x = .2; });
    } else if (on(r, 'hovercar')) {
      r.hips.position.y = .5; r.torso.rotation.x = .2;
      for (const [h, k] of r.legs) { h.rotation.x = -1.45; k.rotation.x = 1.5; }
      for (const [s, e] of r.arms) { s.rotation.x = -.9; e.rotation.x = -.5; }
    }
    // Portals: the runner shrinks into the first and grows out of the second
    let size = 1;
    const p = on(r, 'portalCore') ? r.portal : null;
    if (p) {
      rig.gates = rig.gates || [gate(), gate()];
      rig.gates.forEach((g, i) => { g.n.setEnabled(true); g.n.position.x = dir * (i ? p.to : p.from); g.spin(); });
      size = Math.max(.15, Math.min(1, p.jumped ? (r.d - p.to) / 3 + .15 : (p.from - r.d) / 3));
    } else rig.gates?.forEach(g => g.n.setEnabled(false));
    r.body.scaling.setAll(size);
    // Chrono Lens sends out a ring of slowed time
    if (rig.waveT > 0) {
      if (!rig.wave) { rig.wave = ring(1, .05, 0, 0, 0, mat('#c45bff', 1), null); rig.wave.rotation.x = Math.PI / 2; }
      rig.waveT -= dt; rig.wave.setEnabled(rig.waveT > 0);
      rig.wave.position.set(dir * r.d, r.y + 1.1, r.z); rig.wave.scaling.setAll(1 + (.9 - rig.waveT) * 18);
    }
    if (r.slow > 0) { rig.dial = rig.dial || dial(r); rig.dial.hand.rotation.x = clock * 2; }
    rig.dial?.n.setEnabled(r.slow > 0);
  }

  // Floating numbers, and the countdown on each artifact button
  function frame(dt) {
    for (const p of pops) {
      if (p.t <= 0) continue;
      p.t -= dt; p.mesh.position.y += dt * 1.6; p.mesh.visibility = Math.min(1, p.t * 3);
      if (p.t <= 0) p.mesh.setEnabled(false);
    }
    for (const b of $('artifact-controls').children) {
      const id = b.dataset.artifact, left = player.fx[id];
      const text = left > 0 ? left >= REST ? 'ON' : `${Math.ceil(left)}s` : player.artifactUsed.has(id) ? 'USED' : 'Lv.' + artifactLevel(id);
      const line = b.querySelector('.artifact-level');
      if (line.textContent !== text) line.textContent = text;
      b.classList.toggle('live', left > 0);
      b.classList.toggle('spent', player.artifactUsed.has(id) && !(left > 0));
    }
  }
  const ids = Object.keys(TIME);
  return { on, activate, flight, speed, tick, draw, frame, pop, ids, banner };
})();
