// What each artifact does in a race, and what you see while it is working.
// Loaded before game.js; everything here runs only once the game has started.
const FX = (() => {
  const REST = 999; // lasts for the rest of the race
  // Seconds each artifact lasts at level l. The catalog in Supabase decides how many levels exist.
  const TIME = {
    gemAmplifier: () => REST, jetpack: l => 3 + l, hovercar: l => 5 + l * 1.5, helipad: l => 3 + l * .5,
    portalCore: () => 1.2, glassKata: l => 8 + l * 4, chronoLens: l => 3 + l, slopeGrips: l => 20 + l * 10,
    magnet: l => 10 * l, gemMagnet: l => 10 * l,
    immunity: l => 4 + l * 2.5, flashSpeed: l => 1.5 + l * .75, ropePull: () => 1.1
  };
  const SAYS = {
    gemAmplifier: l => `GEM AMPLIFIER · every gem counts ×${[2, 5, 10][l - 1] || 10}`,
    jetpack: () => 'JET HARNESS · flying over every obstacle', hovercar: () => 'HOVERCAR · fast cruise, nothing can stop you',
    helipad: () => 'AIRLIFT · hold on, soft landing after', portalCore: () => 'PORTAL OPEN · step through',
    glassKata: () => 'GLASS-KATA · your blade cuts glass by itself', chronoLens: () => 'CHRONO LENS · time slows for your rivals',
    slopeGrips: () => 'SLOPE GRIPS · full speed uphill and on red strips',
    magnet: l => `MAGNET · every gem in sight flies to you for ${TIME.magnet(l)}s`, gemMagnet: l => `MAGNET · every gem in sight flies to you for ${TIME.gemMagnet(l)}s`,
    immunity: l => `IMMUNIZER · untouchable for ${TIME.immunity(l)}s`, flashSpeed: l => `GOD'S SPEED · ×${flashBoost(l).toFixed(1)} momentum`,
    ropePull: () => 'GET OVER HERE!'
  };
  const FLYING = ['helipad', 'jetpack', 'hovercar'];
  const MAGNETS = ['gemMagnet', 'magnet'];
  const on = (r, id) => r.fx?.[id] > 0;
  const levelOf = (r, id) => r.fxLevel?.[id] || 2; // remote runners do not send their levels
  const flashBoost = l => 2.2 + l * .25;
  const ropeReach = l => 15 + l * 15;
  // Immune runners pass through obstacles, pits, rope pulls and slow motion
  const immune = r => on(r, 'immunity') || on(r, 'flashSpeed');
  const magnetLevel = r => { const id = MAGNETS.find(id => on(r, id)); return id ? levelOf(r, id) : 0; };
  // What a level buys, for the Forge and the race dock
  function describe(id, l) {
    if (id === 'ropePull') return `pulls ${ropeReach(l)}m`;
    if (id === 'portalCore') return `jumps ${30 * (l + 1)}m+`;
    const t = TIME[id]?.(l);
    return t === undefined ? 'active' : t >= REST ? 'whole race' : `${+t.toFixed(1)}s`;
  }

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
    if (id === 'ropePull') {
      // The rope goes to whoever leads the race and drags them back toward you
      const ahead = foes().filter(f => f.done === null && !f.away && f.d > r.d + 1).sort((a, b) => b.d - a.d);
      if (!ahead.length) { banner('Nobody ahead to pull back'); return false; }
      const target = ahead[0];
      r.rope = { target, t: 0, to: Math.max(r.d - 2.5, target.d - ropeReach(l)), stun: .55 + l * .15, hit: false };
    }
    r.fx[id] = TIME[id] ? TIME[id](l) : 5;
    (r.fxLevel ||= {})[id] = l;
    if (id === 'chronoLens') { slowFoes(3 + l); rigFor(r).waveT = .9; }
    if (id === 'immunity') { r.slow = 0; r.stun = 0; }
    if (id === 'flashSpeed') { r.momentum = 1; r.slow = 0; r.stun = 0; rigFor(r).boomT = .6; }
    if (FLYING.includes(id)) r.vy = 6;
    banner(SAYS[id]?.(l) || 'Artifact active');
    (FLYING.includes(id) || id === 'portalCore' || id === 'flashSpeed' ? sfx.launch : id === 'ropePull' ? sfx.swing : sfx.power)();
    return true;
  }

  // Height to fly at, or null when the runner is on foot
  function flight(r) {
    if (on(r, 'helipad')) return 3.2;
    if (on(r, 'jetpack')) return 3.4 + Math.sin(clock * 5) * .15;
    if (on(r, 'hovercar')) return groundAt(r) + .55 + Math.sin(clock * 7) * .05;
    return null;
  }
  const speed = r => (on(r, 'flashSpeed') ? flashBoost(levelOf(r, 'flashSpeed')) : 1) * (on(r, 'helipad') ? 1.7 : on(r, 'jetpack') ? 1.55 : on(r, 'hovercar') ? 1.5 : 1);

  // Get-Over-Here: the hook flies out, catches the leader, and reels them back
  const HOOK_OUT = .3, REEL = .5;
  function reel(r, dt) {
    const rope = r.rope; if (!rope) return;
    rope.t += dt;
    const t = rope.target;
    if (!rope.hit && rope.t >= HOOK_OUT) {
      rope.hit = true;
      if (t.done !== null || immune(t)) { banner(t.done !== null ? 'Too late, they finished' : 'Blocked by Immunizer!'); rope.blocked = true; return; }
      rope.from = t.d; burst(dir * t.d, t.y + 1.2, '#ffd84a'); sfx.hit();
      pullRunner(t, rope.to, rope.stun);
    }
    if (rope.hit && !rope.blocked && t.pull) {
      t.pull.t += dt;
      const k = Math.min(1, t.pull.t / REEL), ease = 1 - (1 - k) ** 3;
      t.d = t.pull.from + (t.pull.to - t.pull.from) * ease;
      if (k >= 1) t.pull = null;
    }
    if (rope.t > HOOK_OUT + REEL + .25) r.rope = null;
  }

  function tick(r, dt) {
    reel(r, dt);
    // A runner being reeled in by a remote rival's rope
    if (r.pull && r.pull.remote) {
      r.pull.t += dt;
      const k = Math.min(1, r.pull.t / REEL), ease = 1 - (1 - k) ** 3;
      r.d = r.pull.from + (r.pull.to - r.pull.from) * ease;
      if (k >= 1) r.pull = null;
    }
    if (immune(r)) { r.stun = 0; r.slow = 0; }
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
    gemMagnet(r) { return builders.magnet(r); },
    immunity(r) {
      // A golden hex-lattice dome with two orbiting guard rings
      const g = node(r.root), core = joint(0, 1.05, g);
      const lattice = new B.StandardMaterial('immune-wire', scene);
      lattice.wireframe = true; lattice.emissiveColor = B.Color3.FromHexString('#ffd84a'); lattice.disableLighting = true; lattice.neon = true;
      const dome = place(B.MeshBuilder.CreateIcoSphere('immune', { radius: 1.32, subdivisions: 2, flat: true }, scene), 0, 0, 0, lattice, core);
      const skin_ = orb(2.55, 0, 0, 0, mat('#ffd84a', .9, .13), core, 20);
      const rings = [0, 1].map(i => ring(2.9 - i * .35, .05, 0, 0, 0, mat(i ? '#ffffff' : '#ffb02e', 1), core));
      return { g, move: () => {
        dome.rotation.y = clock * .8; dome.rotation.x = clock * .3;
        skin_.visibility = .7 + Math.sin(clock * 9) * .3;
        rings[0].rotation.set(clock * 2.1, 0, .6); rings[1].rotation.set(-.5, clock * 1.6, clock * 2.6);
      } };
    },
    flashSpeed(r) {
      // Lightning streaks trailing behind and a sonic-boom ring at the front
      const g = node(r.root), gold = mat('#ffe066', 1), white = mat('#ffffff', 1), cyan = mat('#7dffef', 1);
      const streaks_ = Array.from({ length: 9 }, (_, i) => box(.05, .05, 2.6 + (i % 3) * .8, (i % 3 - 1) * .34, .25 + (i % 5) * .38, -1.8, [gold, white, cyan][i % 3], g));
      const bolts = [-1, 1].map(s => {
        const b = joint(s * .45, 1.25, g); b.position.z = -.2;
        [[0, .2, .5], [.08, -.05, -.5], [0, -.3, .5]].forEach(([x, y, a]) => { box(.07, .34, .05, x, y, 0, gold, b).rotation.z = a; });
        return b;
      });
      const boom = ring(2.2, .07, 0, 1, 1.1, mat('#ffffff', 1, .7), g);
      return { g, move: () => {
        streaks_.forEach((s, i) => { const k = (clock * 6 + i * .37) % 1; s.position.z = -1.2 - k * 2.2; s.scaling.z = 1 - k * .6; s.visibility = 1 - k; });
        bolts.forEach((b, i) => { b.setEnabled(Math.sin(clock * 47 + i * 2) > -.3); b.scaling.y = .8 + Math.random() * .5; });
        const k = (clock * 3) % 1; boom.scaling.setAll(.6 + k * .9); boom.visibility = 1 - k;
      } };
    },
    ropePull(r) {
      // A grappling launcher on the runner's wrist
      const g = node(r.arms[1][1]);
      tube(.32, .2, 0, -.4, 0, mat('#2a3154', .3), g, 10);
      ring(.24, .05, 0, -.48, 0, mat('#ffd84a', 1), g);
      return { g, move: () => {} };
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
    // God's Speed blast ring when it starts
    if (rig.boomT > 0) {
      if (!rig.boom) { rig.boom = ring(1, .08, 0, 0, 0, mat('#ffe066', 1), null); rig.boom.rotation.y = Math.PI / 2; }
      rig.boomT -= dt; rig.boom.setEnabled(rig.boomT > 0);
      rig.boom.position.set(dir * (r.d + 1), r.y + 1.1, r.z); rig.boom.scaling.setAll(1 + (.6 - rig.boomT) * 9);
    }
    drawRope(r, rig);
  }
  // The rope is a glowing cable from the wrist to a claw, laid in world space
  function drawRope(r, rig) {
    const rope = r.rope;
    if (!rope) { rig.rope?.n.setEnabled(false); return; }
    if (!rig.rope) {
      const n = new B.TransformNode('rope', scene), cable = joint(0, 0, n);
      cable.rotation.x = Math.PI / 2;
      tube(1, .06, 0, .5, 0, mat('#ffd84a', 1), cable, 8);
      tube(1, .025, 0, .5, 0, mat('#ffffff', 1), cable, 6);
      const claw = joint(0, 0, n), steel = mat('#cdd6ee', .5);
      orb(.22, 0, 0, 0, mat('#ff3d55', 1), claw, 10);
      for (let i = 0; i < 3; i++) { const p = joint(0, 0, claw); p.rotation.z = i * 2.09; const f = box(.06, .06, .38, 0, .12, .12, steel, p); f.rotation.x = -.6; }
      rig.rope = { n, cable, claw };
    }
    const v = rig.rope, t = rope.target, start = new B.Vector3(dir * r.d + dir * .3, r.y + 1.15, r.z);
    const goal = new B.Vector3(dir * t.d, t.y + 1.1, t.z), k = rope.hit ? 1 : Math.min(1, rope.t / HOOK_OUT);
    const end = rope.hit ? goal : B.Vector3.Lerp(start, goal, k), len = B.Vector3.Distance(start, end);
    v.n.setEnabled(len > .05); v.n.position.copyFrom(start); v.n.lookAt(end);
    v.cable.scaling.y = len; v.claw.position.z = len; v.claw.rotation.z = clock * 9;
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
      const full = player.fxLevel?.[id] && TIME[id] ? TIME[id](player.fxLevel[id]) : 1;
      b.style.setProperty('--p', left > 0 && left < REST ? (left / full * 100).toFixed(1) + '%' : left > 0 ? '100%' : '0%');
      b.classList.toggle('live', left > 0);
      b.classList.toggle('spent', player.artifactUsed.has(id) && !(left > 0));
    }
  }
  const ids = Object.keys(TIME);
  return { on, activate, flight, speed, tick, draw, frame, pop, ids, banner, immune, magnetLevel, describe, duration: (id, l) => TIME[id]?.(l), REST };
})();
