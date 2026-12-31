// Dynamic race scenery. Course geometry and gameplay hitboxes remain in game.js;
// this layer only dresses the same seeded route with different GLB environments.
window.EnvironmentAssets = (() => {
  const FILES = {
    asteroid: 'asteroid.glb',
    station: 'space-station.glb',
    tower: 'space-tower.glb',
    deck: 'track-section.glb'
  };
  const THEMES = {
    city: { name: 'Neon City', clear: '#090b28', fog: '#090b28', ground: '#291a55', light: .74, accent: '#2ee6ff' },
    orbital: { name: 'Orbital Station', clear: '#050a18', fog: '#071326', ground: '#1a3a66', light: .95, accent: '#7de8ff' },
    belt: { name: 'Asteroid Belt', clear: '#160b14', fog: '#24131e', ground: '#4a2a30', light: .86, accent: '#ff9a6a' }
  };
  const kits = {}, roots = new Map();
  let loaded = 0, current = 'city', last = null, clock = 0, rootVersion = -1, soloRace = 0;

  function convert(source) {
    if (source.__rrMaterial) return source.__rrMaterial;
    const m = new B.StandardMaterial(`${source.name || 'env'}-material`, scene);
    m.diffuseTexture = source.albedoTexture || source.diffuseTexture || null;
    m.diffuseColor = source.albedoColor || B.Color3.White();
    m.specularColor = new B.Color3(.28, .32, .4);
    m.specularPower = 48;
    const glow = source.emissiveColor || B.Color3.Black();
    m.emissiveColor = glow.scale(.35);
    source.__rrMaterial = m;
    return m;
  }

  async function load(key, file) {
    try {
      const container = await B.SceneLoader.LoadAssetContainerAsync('models/env/', file, scene);
      container.meshes.forEach(mesh => {
        mesh.isPickable = false;
        if (mesh.material) mesh.material = convert(mesh.material);
      });
      kits[key] = container;
      loaded++;
      if (last) decorate(last);
    } catch (error) {
      console.warn(`Environment asset unavailable: ${file}`, error);
    }
  }

  function clone(key) {
    const source = kits[key];
    if (!source) return null;
    const holder = new B.TransformNode(`env-${key}`, scene);
    const result = source.instantiateModelsToScene(name => `race-${key}-${name}`, false, { doNotInstantiate: true });
    result.rootNodes.forEach(node => { node.parent = holder; node.isPickable = false; });
    return holder;
  }

  function fit(holder, length, height, depth) {
    if (!holder) return null;
    holder.computeWorldMatrix(true);
    const bounds = holder.getHierarchyBoundingVectors(true);
    const size = bounds.max.subtract(bounds.min);
    const sx = size.x > .001 ? length / size.x : 1;
    const sy = size.y > .001 ? height / size.y : sx;
    const sz = size.z > .001 ? depth / size.z : sx;
    holder.scaling.set(sx, sy, sz);
    holder.computeWorldMatrix(true);
    const centred = holder.getHierarchyBoundingVectors(true);
    const middle = centred.min.add(centred.max).scale(.5);
    holder.position.subtractInPlace(middle);
    return holder;
  }

  function put(root, key, x, y, z, scale = 1, spin = 0) {
    const item = clone(key);
    if (!item) return null;
    item.parent = root; item.position.set(x, y, z); item.scaling.setAll(scale); item.rotation.y = spin;
    return item;
  }

  function dispose(name) {
    const root = roots.get(name);
    if (root) root.dispose(false, true);
    roots.delete(name);
  }

  function choose(seed, level, solo) {
    // Difficulty changes the visual language, while the seed still makes races vary.
    if (solo) {
      const cycle = ['city', 'orbital', 'belt'];
      return cycle[soloRace++ % cycle.length];
    }
    const n = Math.abs(Math.floor((seed ?? Math.random()) * 100000));
    if (level === 'impossible' || level === 'superhard') return n % 2 ? 'belt' : 'orbital';
    if (level === 'veryhard' || level === 'hard') return n % 2 ? 'orbital' : 'belt';
    return n % 3 === 0 ? 'belt' : n % 3 === 1 ? 'orbital' : 'city';
  }

  function palette(theme) {
    const c = B.Color3.FromHexString(theme.clear);
    scene.clearColor = new B.Color4(c.r, c.g, c.b, 1);
    scene.fogColor = B.Color3.FromHexString(theme.fog);
    hemi.groundColor = B.Color3.FromHexString(theme.ground);
    hemi.intensity = theme.light;
  }

  function fallbackScenery(root, name, end, rng) {
    // These meshes guarantee a visible environment even while GLB files are loading.
    if (name === 'orbital') {
      for (let d = -20, i = 0; d < end; d += 42, i++) {
        const tower = box(3.2, 8 + (i % 3) * 2, 2.2, d, 4 + (i % 3), 10 + (i % 4) * 3, mat('#245b86', .28), root);
        tower.rotation.y = i * .4;
        for (const y of [1, 3, 5, 7]) box(3.35, .08, 2.35, d, y + (i % 3), 8.8 + (i % 4) * 3, mat('#66eaff', .9), root);
        if (i % 3 === 0) {
          const station = ring(5.5, .18, d + 12, 9 + rng() * 4, 31, mat('#5de8ff', .8), root);
          station.rotation.x = .7; station.scaling.y = .22;
        }
      }
    } else if (name === 'belt') {
      for (let d = -20, i = 0; d < end; d += 28, i++) {
        const rock = B.MeshBuilder.CreatePolyhedron('env-rock', { type: 2 + i % 2, size: 1.8 + rng() * 2.5 }, scene);
        rock.position.set(d, 4 + rng() * 8, 13 + rng() * 13); rock.scaling.set(1.7, .9, 1.2); rock.material = mat('#6d4050', .22); rock.parent = root;
        rock.metadata = { environment: true, drift: .15 + rng() * .25 };
        ring(2.4 + rng() * 2, .06, d, 4 + rng() * 7, 11, mat('#ff7b83', .8), root).rotation.x = .5;
      }
    } else {
      for (let d = -20, i = 0; d < end; d += 34, i++) {
        const tower = box(2.6, 3 + (i % 4), 2.2, d, 1.5 + (i % 4) * .5, 12 + (i % 3) * 3, mat('#293a76', .3), root);
        for (let y = .7; y < 5.5; y += 1.1) box(1.3, .12, .05, d, y, 10.85 + (i % 3) * 3, mat('#ad54ff', .9), root);
      }
    }
  }

  function decorate(ctx) {
    last = { seed: ctx?.seed ?? Math.random(), level: ctx?.level || 'normal', length: ctx?.length || COURSE_LENGTH };
    const name = choose(last.seed, last.level, !!ctx?.solo), theme = THEMES[name];
    if (name === current && roots.has(name) && rootVersion === loaded) { palette(theme); return name; }
    for (const key of roots.keys()) dispose(key);
    current = name; palette(theme);
    const root = new B.TransformNode(`environment-${name}`, scene); root.parent = world; roots.set(name, root);
    rootVersion = loaded;
    const end = Math.min(COURSE_LENGTH + 42, Math.max(720, last.length) + 42);
    const rng = (() => { let n = (Math.floor(last.seed * 2147483647) || 17) >>> 0; return () => ((n = (n * 1664525 + 1013904223) >>> 0) / 4294967296); })();
    fallbackScenery(root, name, end, rng);

    // Repeated track modules make the race feel continuous without changing hitboxes.
    for (let d = -18; d < end; d += 18) {
      const deck = clone('deck');
      if (deck) { deck.parent = root; fit(deck, 17.5, 1.1, 3.2); deck.position.set(d, -.45, .82); }
    }
    for (let d = -25, i = 0; d < end; d += name === 'orbital' ? 30 : 24, i++) {
      if (name === 'orbital') {
        const tower = put(root, 'tower', d, 2 + (i % 3) * .8, 12 + (i % 4) * 4, .018 + (i % 3) * .004, i * .3);
        if (tower) tower.metadata = { environment: true };
        if (i % 5 === 0) put(root, 'station', d + 10, 8 + rng() * 4, 34 + rng() * 8, .012, rng() * 2);
      } else {
        const rock = put(root, 'asteroid', d, 4 + rng() * 8, 16 + rng() * 11, .004 + rng() * .004, rng() * 6);
        if (rock) rock.metadata = { environment: true, drift: .2 + rng() * .4 };
      }
    }
    return name;
  }

  function update(dt) {
    clock += dt;
    const root = roots.get(current);
    if (!root) return;
    root.getChildTransformNodes(false).forEach((node, i) => {
      if (node.metadata?.drift) node.rotation.y += dt * node.metadata.drift;
      if (current === 'orbital' && i % 7 === 0) node.position.y += Math.sin(clock * .7 + i) * dt * .08;
    });
  }

  function init() {
    Object.entries(FILES).forEach(([key, file]) => load(key, file));
    decorate({ seed: Math.random(), level: 'normal', length: COURSE_LENGTH });
  }

  return { init, beginRace: decorate, update, current: () => THEMES[current].name };
})();

EnvironmentAssets.init();
