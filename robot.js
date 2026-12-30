// Procedural android runner. Loaded before game.js; the constructor is called
// after game.js has created the Babylon helpers (B, scene, joint, gloss, etc.).
// It deliberately returns the same joint contract as the legacy runner.
window.makeRobotRunner = function makeRobotRunner(color, z) {
  const tint = B.Color3.FromHexString(color), white = B.Color3.White();
  const root = joint(0, 0, null), body = joint(0, 0, root);
  const accent = mat(color, .65);
  const cloth = gloss('android-cloth' + z, color, .24, .92);
  const armorMaterial = gloss('android-armor' + z, color, .2, 1);
  armorMaterial.diffuseColor = B.Color3.Lerp(new B.Color3(.035, .07, .17), tint, .38);
  armorMaterial.emissiveColor = armorMaterial.diffuseColor.scale(.32);
  for (const m of [cloth, armorMaterial]) {
    m.specularPower = 96;
    m.emissiveFresnelParameters = new B.FresnelParameters({ bias: .12, power: 2.6, leftColor: new B.Color3(2.4, 2.4, 2.6), rightColor: new B.Color3(.55, .65, .8) });
  }
  const lights = new B.StandardMaterial('android-lights' + z, scene);
  lights.diffuseColor = B.Color3.Black(); lights.specularColor = B.Color3.Black(); lights.emissiveColor = B.Color3.LerpToRef ? B.Color3.Lerp(tint, white, .45) : tint; lights.neon = true;
  const shape = (pts, m, p, x = 0, y = 0, z0 = 0, sx = 1, sz = 1) => {
    const mesh = B.MeshBuilder.CreateLathe('android-shell', { shape: pts.map(([r, h]) => new B.Vector3(r, h, 0)), tessellation: 20, cap: B.Mesh.CAP_ALL, sideOrientation: B.Mesh.DOUBLESIDE }, scene);
    place(mesh, x, y, z0, m, p); mesh.scaling.set(sx, 1, sz); return mesh;
  };
  const oval = (s, x, y, z0, sx, sy, sz, m, p) => { const mesh = orb(s, x, y, z0, m, p); mesh.scaling.set(sx, sy, sz); return mesh; };
  const glowLine = (points, parent, radius = .009) => place(B.MeshBuilder.CreateTube('android-light-line', { path: points.map(a => new B.Vector3(...a)), radius, tessellation: 6, cap: B.Mesh.CAP_ALL }, scene), 0, 0, 0, lights, parent);
  const hips = joint(0, .98, body), torso = joint(0, 0, hips);

  shape([[.06, -.13], [.17, -.04], [.19, .09], [.14, .13]], armorMaterial, hips, 0, 0, 0, 1.08, .8);
  oval(.2, 0, -.02, .12, .9, 1.1, .5, cloth, hips);
  shape([[.14, .08], [.125, .22], [.16, .34]], armorMaterial, torso, 0, 0, 0, 1, .75);
  for (let i = 0; i < 3; i++) oval(.18, 0, .16 + i * .075, .085, 1.15 - (2 - i) * .1, .32, .45, cloth, torso);
  shape([[.16, .32], [.25, .48], [.29, .65], [.22, .76], [.09, .82]], armorMaterial, torso, 0, 0, 0, 1.12, .74);
  for (const side of [-1, 1]) {
    oval(.28, side * .13, .6, .12, 1, .82, .62, cloth, torso).rotation.z = side * .28;
    glowLine([[side * .27, .69, .17], [side * .15, .53, .225], [side * .045, .47, .225], [side * .1, .3, .14], [side * .07, .13, .12]], torso);
  }
  ring(.11, .022, 0, .63, .225, lights, torso).rotation.x = Math.PI / 2;
  orb(.055, 0, .63, .22, lights, torso, 8);
  for (let i = 0; i < 4; i++) oval(.13, 0, .3 + i * .13, -.2, .9, .6, .6, cloth, torso);
  ring(.34, .04, 0, .09, 0, accent, torso).scaling.z = .75;

  // Sleek helmet and swept luminous visor.
  shape([[.1, .76], [.075, .86], [.09, .92]], armorMaterial, torso);
  oval(.5, 0, 1.05, 0, .88, 1.06, .96, cloth, torso);
  oval(.38, 0, 1.01, .075, .92, 1.02, .9, armorMaterial, torso);
  // Deep, featureless black glass visor: deliberately no human face or eyes.
  oval(.31, 0, 1.035, .235, .82, .56, .19, gloss('android-visor' + z, '#020817', .08, 1), torso);
  glowLine([[-.19, 1.09, .22], [-.12, 1.13, .25], [0, 1.145, .255], [.12, 1.13, .25], [.19, 1.09, .22]], torso, .012);
  glowLine([[-.13, 1.025, .255], [-.06, 1.005, .27], [0, 1.0, .272], [.06, 1.005, .27], [.13, 1.025, .255]], torso, .008);
  // Layered chest plates, shoulder armor, and illuminated suit seams.
  for (const side of [-1, 1]) {
    oval(.16, side * .105, .47, .19, .72, .58, .28, armorMaterial, torso);
    glowLine([[side * .18, .46, .22], [side * .12, .37, .24], [side * .04, .34, .23]], torso, .009);
  }
  box(.11, .22, .055, 0, .42, .235, lights, torso);
  glowLine([[-.22, .28, .18], [-.13, .22, .2], [0, .2, .21], [.13, .22, .2], [.22, .28, .18]], torso, .009);
  glowLine([[-.15, .78, .12], [-.2, .7, .16], [-.18, .62, .17]], torso, .008);
  glowLine([[.15, .78, .12], [.2, .7, .16], [.18, .62, .17]], torso, .008);
  glowLine([[-.15, 1.09, .19], [-.08, 1.055, .247], [0, 1.035, .258], [.08, 1.055, .247], [.15, 1.09, .19]], torso, .016);
  glowLine([[0, 1.14, .236], [0, 1.24, .17], [0, 1.31, .05], [0, 1.315, -.05]], torso);
  for (const side of [-1, 1]) { tube(.05, .13, side * .22, 1.03, 0, accent, torso).rotation.z = Math.PI / 2; orb(.045, side * .25, 1.03, 0, lights, torso, 6); }

  oval(.34, 0, .55, -.25, .95, 1.25, .55, armorMaterial, torso);
  const flames = [-.1, .1].map(x => { const f = joint(x, .3, torso); f.position.z = -.33; tube(.4, .02, 0, -.2, 0, mat('#59d8ff', 1), f, 10, .12); tube(.22, .01, 0, -.11, 0, mat('#ffffff', 1), f, 8, .07); return f; });
  const legs = [-.15, .15].map(x => {
    const side = Math.sign(x), hip = joint(x, 0, hips), knee = joint(0, -.48, hip);
    orb(.21, 0, 0, 0, armorMaterial, hip); shape([[.07, -.47], [.092, -.34], [.128, -.14], [.115, .02], [.06, .07]], armorMaterial, hip);
    oval(.2, side * .025, -.2, .055, .85, 1.75, .7, cloth, hip); glowLine([[side * .11, -.04, .07], [side * .075, -.22, .128], [side * .02, -.4, .095]], hip);
    orb(.14, 0, 0, 0, armorMaterial, knee); oval(.13, 0, 0, .065, .95, 1.25, .7, cloth, knee);
    shape([[.052, -.45], [.07, -.34], [.105, -.15], [.072, -.02]], armorMaterial, knee); oval(.16, 0, -.25, .045, .9, 1.9, .75, cloth, knee);
    ring(.14, .028, 0, -.43, 0, accent, knee); oval(.2, 0, -.49, .06, .95, .7, 1.65, cloth, knee);
    box(.18, .04, .34, 0, -.54, .07, armorMaterial, knee); return [hip, knee];
  });
  const arms = [-.33, .33].map(x => {
    const side = Math.sign(x), shoulder = joint(x, .7, torso), elbow = joint(0, -.36, shoulder);
    orb(.17, 0, 0, 0, armorMaterial, shoulder); oval(.27, side * .035, .025, 0, 1, .82, .95, cloth, shoulder);
    glowLine([[side * .15, .05, -.06], [side * .17, .01, .02], [side * .13, -.02, .1]], shoulder);
    shape([[.055, -.35], [.07, -.24], [.087, -.11], [.065, 0]], armorMaterial, shoulder); orb(.115, 0, 0, 0, armorMaterial, elbow);
    shape([[.045, -.34], [.082, -.2], [.076, -.08], [.05, 0]], cloth, elbow); ring(.1, .025, 0, -.31, 0, accent, elbow); oval(.12, 0, -.39, .01, .7, 1.25, .95, armorMaterial, elbow); return [shoulder, elbow];
  });
  const bubble = ball(2.3, 0, 1.1, 0, mat('#4aa8ff', .8, .22), root);
  return { root, body, hips, torso, legs, arms, bubble, cloth, flames, armor: [], armorMaterial, z, phase: z };
};
