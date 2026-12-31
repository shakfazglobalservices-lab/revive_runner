// Humanoid android runner built in code (no model files). Loaded before game.js, which creates
// the Babylon helpers used here. Keeps the joint contract that the race animation expects.
// Proportions: about 7 heads tall, hip pivot at .98, legs .48 + .50, arms .36 + .34.
window.makeRobotRunner = function makeRobotRunner(color, z) {
  const C = B.Color3, tint = C.FromHexString(color);
  const root = joint(0, 0, null), body = joint(0, 0, root);
  const hips = joint(0, .98, body), torso = joint(0, 0, hips);

  // cloth = pearl armour plates, armorMaterial = midnight under-body. The suit kit recolours both.
  const cloth = gloss('android-plate' + z, color, .3, .9), under = gloss('android-under' + z, '#101a3c', .24, .7);
  cloth.diffuseColor = C.Lerp(new C(.9, .92, .96), tint, .3); cloth.emissiveColor = cloth.diffuseColor.scale(.04);
  under.diffuseColor = C.Lerp(new C(.05, .08, .22), tint, .08); under.emissiveColor = under.diffuseColor.scale(.22);
  cloth.specularPower = under.specularPower = 110;
  for (const m of [cloth, under]) m.emissiveFresnelParameters = new B.FresnelParameters({ bias: .15, power: 2.8, leftColor: new C(1.35, 1.5, 2.1), rightColor: new C(.5, .55, .66) });
  const silver = gloss('android-silver' + z, '#8fa3c8', .35, 1), visor = gloss('android-visor' + z, '#031226', .1, 1);
  const light = new B.StandardMaterial('android-light' + z, scene);
  const cobalt = gloss('android-cobalt' + z, '#0a2a90', .35, 1); // used by the Apex model
  cobalt.diffuseColor = C.Lerp(new C(.02, .13, .56), tint, .15); cobalt.emissiveColor = cobalt.diffuseColor.scale(.18);
  light.diffuseColor = C.Black(); light.specularColor = C.Black(); light.emissiveColor = C.Lerp(tint, C.White(), .25); light.neon = true;

  // A smooth turned shell. profile = [radius, height] pairs from bottom to top.
  const shell = (profile, m, parent, o = {}) => {
    const mesh = B.MeshBuilder.CreateLathe('android-shell', { shape: profile.map(([r, h]) => new B.Vector3(r, h, 0)), tessellation: 22, cap: B.Mesh.CAP_ALL, sideOrientation: B.Mesh.DOUBLESIDE }, scene);
    place(mesh, o.x || 0, o.y || 0, o.z || 0, m, parent); mesh.scaling.set(o.sx || 1, 1, o.sz || 1); return mesh;
  };
  const pod = (w, h, d, x, y, z0, m, parent, tilt = 0) => { const p = orb(1, x, y, z0, m, parent, 14); p.scaling.set(w, h, d); p.rotation.x = tilt; return p; };
  const line = (points, parent, radius = .011) => place(B.MeshBuilder.CreateTube('android-line', { path: points.map(a => new B.Vector3(...a)), radius, tessellation: 8, cap: B.Mesh.CAP_ALL }, scene), 0, 0, 0, light, parent);
  const disc = (x, y, z0, d, parent) => { // side-facing joint hub with a lit centre
    tube(.07, d, x, y, z0, silver, parent, 16).rotation.z = Math.PI / 2;
    tube(.078, d * .46, x, y, z0, light, parent, 14).rotation.z = Math.PI / 2;
  };

  // Pelvis, waist and chest
  shell([[.05, -.11], [.13, -.06], [.155, .04], [.115, .11]], cloth, hips, { sz: .78 });
  shell([[.11, .08], [.09, .17], [.1, .25], [.125, .33]], under, torso, { sz: .8 });
  for (let i = 0; i < 3; i++) ring(.2 + i * .012, .016, 0, .13 + i * .065, 0, silver, torso).scaling.z = .8;
  shell([[.12, .3], [.175, .4], [.225, .53], [.235, .63], [.17, .72], [.07, .76]], under, torso, { sz: .72 });
  for (const s of [-1, 1]) {
    pod(.09, .2, .09, s * .175, .41, .06, cloth, torso);                // flank plates
    line([[s * .21, .65, .13], [s * .14, .48, .2], [s * .06, .4, .15], [s * .06, .3, .11], [s * .08, .12, .09]], torso);
    line([[s * .24, .6, -.02], [s * .19, .44, .01], [s * .12, .3, -.01]], torso);
  }
  pod(.37, .2, .13, 0, .575, .135, cloth, torso, -.1);                   // one broad chest plate
  ring(.13, .024, 0, .55, .2, silver, torso).rotation.x = Math.PI / 2;
  orb(.085, 0, .55, .195, light, torso, 12);                             // energy core
  pod(.3, .36, .15, 0, .53, -.145, cloth, torso, .1);                    // back pack
  line([[0, .68, -.21], [0, .55, -.235], [0, .39, -.2]], torso, .016);

  // Neck and enclosed helmet with a wrap-around visor (no face)
  tube(.14, .1, 0, .79, 0, silver, torso, 16);
  ring(.15, .028, 0, .755, 0, cloth, torso);
  pod(.3, .34, .33, 0, 1.0, 0, cloth, torso);
  pod(.255, .165, .2, 0, 1.005, .085, visor, torso, .08);
  line([[-.128, 1.02, .085], [-.095, 1.025, .158], [0, 1.028, .192], [.095, 1.025, .158], [.128, 1.02, .085]], torso, .017);
  pod(.2, .1, .14, 0, .895, .075, under, torso, -.2);                    // jaw guard
  line([[0, 1.1, .133], [0, 1.175, .03], [0, 1.155, -.09], [0, 1.07, -.163]], torso, .012);
  for (const s of [-1, 1]) disc(s * .148, .99, -.01, .11, torso);

  const flames = [-.09, .09].map(x => {
    tube(.08, .07, x, .36, -.2, silver, torso, 12, .09);
    const f = joint(x, .32, torso); f.position.z = -.2;
    tube(.4, .02, 0, -.2, 0, mat('#59d8ff', 1), f, 10, .1); tube(.22, .01, 0, -.11, 0, mat('#ffffff', 1), f, 8, .065);
    return f;
  });

  const legs = [-.12, .12].map(x => {
    const s = Math.sign(x), hip = joint(x, 0, hips), knee = joint(0, -.48, hip);
    shell([[.06, -.47], [.072, -.36], [.108, -.17], [.11, -.06], [.075, .02]], under, hip);
    shell([[.076, -.41], [.103, -.28], [.121, -.14], [.108, -.04]], cloth, hip, { x: s * .006, z: .012, sz: .92 });
    line([[s * .112, -.07, .035], [s * .122, -.2, .02], [s * .096, -.36, .015]], hip);
    disc(0, 0, 0, .15, knee); pod(.11, .13, .09, 0, .005, .062, cloth, knee);
    shell([[.045, -.45], [.05, -.38], [.082, -.19], [.088, -.11], [.062, -.01]], under, knee);
    shell([[.062, -.39], [.092, -.23], [.097, -.13], [.072, -.05]], cloth, knee, { z: .014, sz: .9 });
    pod(.085, .2, .09, 0, -.18, -.045, cloth, knee);                     // calf
    line([[s * .094, -.1, .02], [s * .096, -.22, .012], [s * .07, -.38, .012]], knee);
    ring(.11, .03, 0, -.425, 0, silver, knee);
    pod(.14, .11, .27, 0, -.445, .06, cloth, knee);                      // foot
    pod(.11, .09, .13, 0, -.45, .17, under, knee);                       // toe
    box(.13, .028, .28, 0, -.488, .065, silver, knee);
    line([[s * .071, -.46, -.045], [s * .074, -.458, .08], [s * .055, -.462, .17]], knee);
    return [hip, knee];
  });

  const arms = [-.29, .29].map(x => {
    const s = Math.sign(x), shoulder = joint(x, .66, torso), elbow = joint(0, -.36, shoulder);
    orb(.14, 0, 0, 0, silver, shoulder, 14);
    pod(.17, .2, .19, s * .022, .012, 0, cloth, shoulder);               // pauldron
    line([[s * .097, .06, -.05], [s * .108, .015, .01], [s * .088, -.04, .065]], shoulder);
    shell([[.043, -.35], [.056, -.24], [.07, -.12], [.06, -.03]], under, shoulder);
    shell([[.058, -.27], [.078, -.15], [.072, -.07]], cloth, shoulder, { x: s * .006 });
    disc(0, 0, 0, .1, elbow);
    shell([[.034, -.31], [.052, -.21], [.066, -.09], [.048, -.01]], under, elbow);
    shell([[.043, -.29], [.072, -.17], [.07, -.08], [.05, -.04]], cloth, elbow, { x: s * .004 });
    line([[s * .073, -.08, .01], [s * .076, -.17, .008], [s * .05, -.27, .008]], elbow, .009);
    ring(.08, .022, 0, -.305, 0, silver, elbow);
    pod(.06, .12, .09, 0, -.365, .005, under, elbow);                    // hand
    pod(.066, .06, .085, 0, -.345, .012, cloth, elbow);
    return [shoulder, elbow];
  });

  const headGear = joint(0, 1.0, torso); headGear.scaling.setAll(.72);    // head kits are fitted here
  const bubble = ball(2.3, 0, 1.1, 0, mat('#4aa8ff', .8, .22), root);
  // shell = the code-built body, hidden once the sculpted model takes over
  const shellMeshes = body.getChildMeshes(false).filter(m => !flames.some(f => m.isDescendantOf(f)));
  return { root, body, hips, torso, legs, arms, bubble, cloth, flames, armor: [], armorMaterial: under, visor, silver, light, cobalt, shell: shellMeshes, headGear, z, phase: z };
};
