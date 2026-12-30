// 3D icons for the Runner Lab: each item is modelled, lit and photographed once on a small hidden canvas.
const ICONS = (() => {
  const cache = new Map(), waiting = new Map();
  let scene = null, engine = null, canvas, mats = {}, chain = Promise.resolve();

  function setup() {
    canvas = document.createElement('canvas'); canvas.width = canvas.height = 160;
    engine = new B.Engine(canvas, true, { preserveDrawingBuffer: true, premultipliedAlpha: false }, false);
    scene = new B.Scene(engine); scene.clearColor = new B.Color4(0, 0, 0, 0);
    new B.HemisphericLight('h', new B.Vector3(-.4, 1, -.6), scene).intensity = .85;
    new B.DirectionalLight('d', new B.Vector3(.6, -.5, .7), scene).intensity = .7;
    const cam = new B.ArcRotateCamera('c', -Math.PI / 2 - .45, 1.22, 3.5, B.Vector3.Zero(), scene);
    cam.fov = .6;
  }
  function mat(hex, glow = .25, alpha = 1, shine = .5) {
    const key = hex + glow + alpha + shine;
    if (!mats[key]) {
      const m = new B.StandardMaterial(key, scene), c = B.Color3.FromHexString(hex);
      m.diffuseColor = c; m.emissiveColor = c.scale(glow); m.alpha = alpha; m.backFaceCulling = false;
      m.specularColor = new B.Color3(shine, shine, shine); m.specularPower = 40; mats[key] = m;
    }
    return mats[key];
  }

  // Shape helpers: every one hangs its mesh on the icon being built
  let root;
  const put = (mesh, x, y, z, m) => { mesh.position.set(x, y, z); mesh.material = m; mesh.parent = root; return mesh; };
  const box = (w, h, d, x, y, z, m) => put(B.MeshBuilder.CreateBox('b', { width: w, height: h, depth: d }, scene), x, y, z, m);
  const ball = (s, x, y, z, m) => put(B.MeshBuilder.CreateSphere('s', { diameter: s, segments: 20 }, scene), x, y, z, m);
  const tube = (h, d, x, y, z, m, top = d, sides = 20) => put(B.MeshBuilder.CreateCylinder('t', { height: h, diameterBottom: d, diameterTop: top, tessellation: sides }, scene), x, y, z, m);
  const ring = (d, t, x, y, z, m) => put(B.MeshBuilder.CreateTorus('r', { diameter: d, thickness: t, tessellation: 40 }, scene), x, y, z, m);
  const gem = (size, x, y, z, m) => { const g = put(B.MeshBuilder.CreatePolyhedron('g', { type: 1, size }, scene), x, y, z, m); g.scaling.y = 1.35; return g; };

  const colourOf = (slot, name) => ITEMS[slot].find(i => i[0] === name)?.[2] || '#2ee6ff';

  // A small astronaut head and shoulders, the base for suit and helmet icons
  function bust(colour, y = 0, s = 1) {
    const cloth = mat(colour, .22), white = mat('#eef2ff', .2), dark = mat('#2a3154', .2);
    const head = (size, hy) => { ball(size * s, 0, y + hy * s, 0, white); ball(size * .74 * s, 0, y + hy * s, -size * .2 * s, mat('#123a66', .35)); ball(.13 * s, -.14 * s, y + (hy + .12) * s, -size * .53 * s, mat('#ffffff', 1)); };
    head(.95, .38);
    ring(.66 * s, .12 * s, 0, y - .08 * s, 0, mat('#cdd6ee', .2));
    ball(1.3 * s, 0, y - .62 * s, 0, cloth).scaling.set(1, .72, .7);
    box(.42 * s, .24 * s, .1 * s, 0, y - .46 * s, -.45 * s, dark);
    ['#4dffb0', '#ffd84a', '#ff3d6e'].forEach((c, i) => ball(.08 * s, (i - 1) * .12 * s, y - .46 * s, -.51 * s, mat(c, 1)));
  }

  const headwear = {
    Visor: () => box(.7, .14, .1, 0, .42, -.62, mat('#2ee6ff', 1)),
    Fin: () => { const f = box(.09, .5, .62, 0, .96, .05, mat('#2ee6ff', .5)); f.rotation.x = -.35; },
    Antennae: () => { for (const x of [-.24, .24]) { tube(.48, .06, x, .98, 0, mat('#cdd6ee', .3)).rotation.z = -x; ball(.17, x * 1.45, 1.22, 0, mat('#ff3d6e', 1)); } },
    Halo: () => ring(.85, .09, 0, 1.08, 0, mat('#ffd84a', 1)),
    Crown: () => { tube(.2, .62, 0, .92, 0, mat('#ffd84a', .5), .68); for (let i = 0; i < 6; i++) tube(.24, .14, Math.cos(i) * .3, 1.12, Math.sin(i) * .3, mat('#ffd84a', .6), 0); },
    Horns: () => { for (const x of [-1, 1]) { const h = tube(.55, .2, x * .42, .92, 0, mat('#ff6a3d', .6), 0); h.rotation.z = -x * .6; } },
    Radar: () => { tube(.4, .06, 0, 1.02, 0, mat('#cdd6ee', .3)); const d = ball(.5, 0, 1.24, 0, mat('#4dffb0', .5)); d.scaling.set(1, .25, 1); d.rotation.x = -.5; ball(.11, 0, 1.33, -.08, mat('#ff4ad2', 1)); },
    Spikes: () => { for (const x of [-1, 0, 1]) { const s = tube(.42, .18, x * .28, .97 - Math.abs(x) * .08, 0, mat('#a24bff', .6), 0); s.rotation.z = -x * .55; } },
    Comet: () => { ball(.3, .46, .98, 0, mat('#ffffff', 1)); const t = tube(.75, .02, .06, 1.02, 0, mat('#2ee6ff', 1, .8), .26); t.rotation.z = -Math.PI / 2 - .1; },
    Knight: () => { box(.14, .5, .5, 0, .96, .08, mat('#ff3d55', .5)); ring(.92, .08, 0, .66, 0, mat('#c8d4ff', .4)); box(.1, .5, .1, 0, .36, -.5, mat('#c8d4ff', .4)); },
    Orbiter: () => { ring(1.35, .05, 0, .5, 0, mat('#ff4ad2', 1)).rotation.z = .35; ball(.18, .62, .74, 0, mat('#ffd84a', 1)); },
    Wings: () => { for (const x of [-1, 1]) for (let i = 0; i < 3; i++) { const w = box(.1, .5 - i * .1, .24, x * (.52 + i * .13), .66 + i * .06, 0, mat('#7fffd4', .55)); w.rotation.z = -x * (.55 + i * .2); } },
    Crescent: () => { for (let i = 0; i <= 10; i++) { const a = -.4 + i / 10 * 3.94; ball(.22 - Math.abs(i - 5) * .033, Math.cos(a) * .34, 1.2 + Math.sin(a) * -.26, 0, mat('#e8f4ff', .9)); } }
  };

  const artifacts = {
    gemAmplifier: () => { gem(.5, 0, 0, 0, mat('#ffd84a', .45)); ring(1.65, .06, 0, 0, 0, mat('#ffb02e', .8)).rotation.x = .25; gem(.17, .78, .48, -.2, mat('#4dffb0', .7)); gem(.13, -.8, -.42, -.2, mat('#4dffb0', .7)); },
    jetpack: () => {
      box(.62, .9, .38, 0, .12, 0, mat('#eef4ff', .2)); box(.4, .12, .05, 0, .3, -.22, mat('#ffb02e', .6));
      for (const x of [-.5, .5]) { tube(1, .36, x, .1, 0, mat('#8b96c4', .2)); ball(.36, x, .6, 0, mat('#ff3d6e', .35)); tube(.18, .4, x, -.46, 0, mat('#2a3154', .2), .3); tube(.6, .02, x, -.82, 0, mat('#ff8a1f', 1), .3); }
    },
    hovercar: () => {
      box(1.55, .4, .75, 0, -.08, 0, mat('#ff3d6e', .3)); ball(.75, .78, -.08, 0, mat('#ff3d6e', .3)).scaling.set(1.1, .54, 1);
      ball(.8, -.1, .16, 0, mat('#9fdcff', .4, .8)).scaling.set(1.1, .7, .8); box(.2, .42, .72, -.75, .18, 0, mat('#ff3d6e', .3)).rotation.z = .35;
      for (const x of [-.45, .5]) ring(.55, .1, x, -.42, 0, mat('#2ee6ff', 1));
    },
    helipad: () => {
      ball(.85, -.05, -.05, 0, mat('#ffd84a', .3)).scaling.set(1.2, .85, .85); ball(.52, .3, .01, -.14, mat('#9fdcff', .5));
      tube(.85, .14, -.85, .05, 0, mat('#ffd84a', .3), .08).rotation.z = Math.PI / 2; box(.12, .42, .06, -1.25, .18, 0, mat('#ff3d6e', .5));
      tube(.24, .12, 0, .42, 0, mat('#2a3154', .2)); box(2.1, .05, .18, 0, .55, 0, mat('#eef4ff', .5)).rotation.y = .5;
      for (const z of [-.3, .3]) box(1, .07, .07, 0, -.62, z, mat('#cdd6ee', .3));
    },
    portalCore: () => {
      ring(1.7, .22, 0, 0, 0, mat('#c45bff', .75)).rotation.x = Math.PI / 2; ring(1.2, .09, 0, 0, 0, mat('#2ee6ff', 1)).rotation.x = Math.PI / 2;
      tube(.05, 1.12, 0, 0, .05, mat('#4a17a8', .8, .85)).rotation.x = Math.PI / 2; ball(.3, 0, 0, -.1, mat('#ffffff', 1));
    },
    glassKata: () => {
      const tilt = -.75, at = (w, h, d, along, m) => { box(w, h, d, -Math.sin(tilt) * along, Math.cos(tilt) * along, 0, m).rotation.z = tilt; };
      at(.2, 1.35, .09, .32, mat('#b8f7ff', .7)); at(.06, 1.25, .11, .32, mat('#ffffff', 1)); at(.58, .11, .22, -.42, mat('#ffd84a', .6)); at(.16, .46, .16, -.72, mat('#2a3154', .25));
    },
    chronoLens: () => {
      ring(1.4, .18, 0, .1, 0, mat('#c45bff', .5)).rotation.x = Math.PI / 2; tube(.08, 1.22, 0, .1, 0, mat('#d9a6ff', .4, .6)).rotation.x = Math.PI / 2;
      box(.08, .46, .08, 0, .3, -.1, mat('#ffffff', 1)); box(.34, .08, .08, .14, .1, -.1, mat('#ffffff', 1)); tube(.55, .2, .55, -.66, 0, mat('#8b96c4', .25)).rotation.z = .75;
    },
    slopeGrips: () => {
      box(.55, .9, .55, -.32, .34, 0, mat('#eef4ff', .2)); box(1.25, .45, .62, .03, -.2, 0, mat('#2a3154', .3)); ball(.62, .62, -.2, 0, mat('#2a3154', .3)).scaling.set(1, .72, 1);
      box(1.45, .14, .68, .08, -.47, 0, mat('#4dffb0', .9)); for (const x of [-.5, -.1, .3, .7]) tube(.28, .18, x, -.66, 0, mat('#eef4ff', .7), 0).rotation.x = Math.PI;
      ring(.64, .09, -.32, .7, 0, mat('#4dffb0', .9));
    },
    magnet: () => {
      for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI; ball(.38, Math.cos(a) * .55, .16 + Math.sin(a) * .55, 0, mat('#ff3d55', .35)); }
      for (const x of [-.55, .55]) { box(.38, .5, .38, x, -.08, 0, mat('#ff3d55', .35)); box(.38, .3, .38, x, -.5, 0, mat('#eef4ff', .35)); }
      gem(.15, 0, -.45, -.15, mat('#4dffb0', .8));
    },
    immunity: () => {
      // A golden shield with a glowing core inside a lattice bubble
      const s = ball(1.35, 0, 0, 0, mat('#ffd84a', .5, .9, .9)); s.scaling.set(.95, 1.1, .32);
      const rim = ring(1.32, .12, 0, 0, 0, mat('#ffb02e', .7)); rim.rotation.x = Math.PI / 2; rim.scaling.set(1, 1, 1.16);
      box(.16, .7, .1, 0, .02, -.24, mat('#ffffff', 1)); box(.52, .16, .1, 0, .12, -.24, mat('#ffffff', 1));
      const bub = put(B.MeshBuilder.CreateIcoSphere('i', { radius: 1.05, subdivisions: 2, flat: true }, scene), 0, 0, 0, mat('#fff3a8', .8, .18));
      bub.scaling.setAll(1.02);
      ring(2, .04, 0, 0, 0, mat('#ffe066', 1)).rotation.set(.9, 0, .5);
    },
    flashSpeed: () => {
      // A lightning bolt with a winged speed trail
      const bolt = mat('#ffe066', .85, 1, .9);
      [[.12, .52, .5], [-.04, .05, -.55], [.02, -.42, .5]].forEach(([x, y, a]) => { const b = box(.28, .7, .2, x, y, 0, bolt); b.rotation.z = a; });
      for (const [y, l] of [[.3, .9], [0, 1.2], [-.3, .8]]) box(l, .07, .07, -.55 - l / 2 + .4, y, .15, mat('#7dffef', 1));
      for (const x of [-1, 1]) { const w = box(.08, .55, .3, x * .42, .4, .1, mat('#ffffff', .8)); w.rotation.z = -x * .9; }
      ring(1.9, .05, 0, 0, .1, mat('#ffffff', 1, .6)).rotation.x = Math.PI / 2;
    },
    ropePull: () => {
      // A grappling claw on a coiled golden rope
      const steel = mat('#cdd6ee', .3, 1, .9);
      for (let i = 0; i < 3; i++) ring(.9 - i * .04, .09, -.35, -.35 + i * .13, 0, mat('#ffd84a', .5)).rotation.x = Math.PI / 2;
      const line = tube(1.1, .07, .15, .1, 0, mat('#ffd84a', .7)); line.rotation.z = -.8;
      ball(.34, .55, .5, 0, mat('#ff3d55', .6));
      for (let i = 0; i < 3; i++) { const a = i * 2.09 + .4; const f = box(.1, .46, .1, .55 + Math.cos(a) * .26, .72 + Math.sin(a) * .18, Math.sin(a) * .15, steel); f.rotation.z = a - 1.2; }
    }
  };
  artifacts.gemMagnet = artifacts.magnet;

  const builders = {
    suit: name => bust(colourOf('suit', name)),
    helmet: name => { bust('#8b96c4', -.2, .92); root.position.y = -.05; const inner = new B.TransformNode('w', scene); inner.parent = root; inner.position.y = -.2; inner.scaling.setAll(.92); const outer = root; root = inner; (headwear[name] || headwear.Visor)(); root = outer; },
    trail: name => {
      const colour = name === 'None' ? '#6b7599' : colourOf('trail', name), glow = mat(colour, name === 'None' ? .2 : .42, 1, .1); // little shine, so the colour stays true
      ball(.62, .62, .1, 0, mat('#eef2ff', .25)); ball(.42, .72, .1, -.16, mat('#123a66', .35));
      if (name === 'None') { ring(.85, .08, -.45, .05, 0, glow).rotation.x = Math.PI / 2; box(.78, .08, .08, -.45, .05, 0, glow).rotation.z = .8; return; }
      for (let i = 0; i < 6; i++) {
        const k = 1 - i * .13, x = .18 - i * .28, y = .05 + (name === 'Sparks' ? (i % 2 ? .3 : -.26) : Math.sin(i * 1.3) * .1);
        const c = box(.3 * k, .3 * k, .18 * k, x, y, 0, glow); c.rotation.z = name === 'Sparks' ? .8 : .2;
        if (name === 'Ribbon') c.scaling.x = 1.9;
      }
    },
    artifact: id => (artifacts[id] || (() => gem(.55, 0, 0, 0, mat('#c45bff', .5))))()
  };

  async function render(kind, name) {
    if (!scene) setup();
    root = new B.TransformNode('icon', scene);
    builders[kind](name);
    await scene.whenReadyAsync();
    scene.render();
    const url = canvas.toDataURL('image/png');
    root.dispose(false, false);
    return url;
  }

  // Fills an <img> now if the icon is ready, or as soon as it has been rendered
  function set(img, kind, name) {
    const key = kind + ':' + name;
    if (cache.has(key)) { img.src = cache.get(key); return; }
    if (waiting.has(key)) { waiting.get(key).push(img); return; }
    waiting.set(key, [img]);
    chain = chain.then(async () => {
      try {
        const url = await render(kind, name); cache.set(key, url);
        for (const el of waiting.get(key)) el.src = url;
      } catch (error) { console.warn('icon', key, error); }
      waiting.delete(key);
    });
  }
  return { set, ready: () => chain };
})();
