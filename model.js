// The sculpted, rigged runners (models/*.glb, clips: Idle, Run, Jump, Slide), one per rank range.
// The code-built robot from robot.js stays on screen until a model loads, and if it fails to load.
window.RunnerModel = (() => {
  // `from` is the first rank (index into RANKS) that wears this android
  const TIERS = [
    { name: 'Core', file: 'runner.glb', from: 0 },
    { name: 'Swift', file: 'runner-2.glb', from: 6 },
    { name: 'Apex', file: 'runner-3.glb', from: 12 }
  ];
  const tierFor = index => TIERS.reduce((n, t, i) => index >= t.from ? i : n, 0);
  const containers = [], loading = [];
  const HEIGHT = 1.08; // models are about 1.87 units tall; a touch larger reads better on a phone
  function load(tier = 0) {
    loading[tier] ||= B.SceneLoader.LoadAssetContainerAsync('models/', TIERS[tier].file, scene).then(c => {
      // The race moves the runner up and down itself, so keep the jump clip's crouch but not its lift
      for (const g of c.animationGroups) {
        g.stop();
        if (g.name !== 'Jump') continue;
        for (const t of g.targetedAnimations) if (t.target.name === 'Hips' && t.animation.targetProperty === 'position')
          t.animation.setKeys(t.animation.getKeys().map(k => ({ ...k, value: new B.Vector3(k.value.x, Math.min(k.value.y, .99), k.value.z) })));
      }
      containers[tier] = c;
    }).catch(e => console.warn('Runner model not loaded', e));
    return loading[tier];
  }

  function detach(r) {
    Object.values(r.model.clips).forEach(g => g.dispose());
    r.model.skeletons.forEach(s => s.dispose());
    r.model.holder.dispose(); // meshes only: the materials belong to the runner
    r.model = null;
  }

  function attach(r, tier) {
    const copy = containers[tier].instantiateModelsToScene(n => n, false, { doNotInstantiate: true });
    const holder = new B.TransformNode('runner-model', scene); holder.parent = r.body; holder.scaling.setAll(HEIGHT);
    copy.rootNodes.forEach(n => { n.parent = holder; });
    const nodes = {}; holder.getDescendants(false).forEach(n => { nodes[n.name] ||= n; });
    // The model's five materials map onto this runner's own, so suit colours keep working
    const paint = { PearlWhite: r.cloth, MidnightBlue: r.armorMaterial, VisorGlow: r.visor, Silver: r.silver, CyanGlow: r.light,
      PearlIron: r.cloth, CobaltPlate: r.cobalt, MidnightSuit: r.armorMaterial, VisorGlass: r.visor };
    const meshes = holder.getChildMeshes(false).filter(m => m.getTotalVertices() > 0);
    const outlined = r.shell.some(m => m.renderOutline), ghosted = Math.min(...r.shell.map(m => m.visibility));
    if (r.model) detach(r);
    for (const m of meshes) {
      m.material = paint[m.material?.name] || r.cloth; m.visibility = ghosted; m.alwaysSelectAsActiveMesh = true;
      if (outlined && !m.material.neon) { m.renderOutline = true; m.outlineWidth = .008; m.outlineColor = new B.Color3(.015, .02, .07); }
    }
    r.shell.forEach(m => m.setEnabled(false));
    const clips = {};
    for (const g of copy.animationGroups) { g.start(true); g.pause(); clips[g.name.replace(/^Clone of /, '')] = g; }
    const rest = {}; for (const n of ['RightUpLeg', 'RightLeg']) rest[n] = nodes[n]?.rotationQuaternion?.clone();
    r.model = { tier, holder, nodes, clips, rest, skeletons: copy.skeletons };
    r.onModel?.();
  }

  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  function pose(r, name, at) {
    const g = r.model.clips[name]; if (g) g.goToFrame(g.from + (g.to - g.from) * clamp(at, 0, .999));
  }

  // Called after the built-in pose each frame
  function animate(r, o) {
    if (r.model?.tier !== o.tier) { // rank moved up a range, or a live rival wears another android
      if (containers[o.tier]) attach(r, o.tier); else load(o.tier);
    }
    if (!r.model) return;
    if (o.sliding) {
      const p = r.remote ? .5 : clamp(1 - r.slide / .75); // drop quickly, hold low, get up at the end
      pose(r, 'Slide', p < .2 ? p / .2 * .34 : p < .8 ? .34 + (p - .2) / .6 * .26 : .6 + (p - .8) / .2 * .4);
    } else if (o.air) pose(r, 'Jump', r.remote ? .48 : .27 + clamp((10.5 - r.vy) / 21) * .45);
    else if (o.staging) pose(r, 'Jump', .16);
    else if (o.running) pose(r, 'Run', (r.phase / (Math.PI * 2)) % 1);
    else pose(r, 'Idle', (o.clock / 2.5) % 1);

    const { nodes } = r.model;
    if (r.smash && nodes.RightUpLeg) { // flying kick through glass
      const kick = Math.sin((.5 - r.smash) * Math.PI * 2) * .8;
      // turn from the rest pose: a negative angle about X swings the leg forward
      const turn = (name, angle) => { nodes[name].rotationQuaternion = B.Quaternion.RotationAxis(B.Axis.X, angle).multiply(r.model.rest[name]); };
      turn('RightUpLeg', -1.25 - kick * .5); turn('RightLeg', .15);
    }

    // Head kits, rank plates and jet flames ride on the model's head and chest
    if (!nodes.Head || !nodes.Hips) return;
    r.body.computeWorldMatrix(true);
    const toBody = r.body.getWorldMatrix().clone().invert();
    const where = n => { let chain = []; for (let a = n; a && a !== r.body; a = a.parent) chain.unshift(a); chain.forEach(a => a.computeWorldMatrix(true)); return B.Vector3.TransformCoordinates(n.getAbsolutePosition(), toBody); };
    const hips = where(nodes.Hips), neck = where(nodes.Neck || nodes.Head), head = where(nodes.Head);
    r.hips.position.copyFrom(hips);
    r.torso.rotation.x = Math.atan2(neck.z - hips.z, neck.y - hips.y);
    if (r.headGear) {
      const tilt = Math.atan2(head.z - neck.z, head.y - neck.y);
      r.headGear.parent = r.body;
      r.headGear.position.set(head.x, head.y + Math.cos(tilt) * .1, head.z + Math.sin(tilt) * .1);
      r.headGear.rotation.x = tilt;
    }
  }
  return { TIERS, tierFor, load, animate };
})();
