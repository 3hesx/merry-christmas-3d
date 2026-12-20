import * as THREE from 'three';
import { QUALITY, LIGHT_PALETTES } from './config.js';
import { rng, makeGlowTexture, lerp, easeOutCubic } from './utils.js';

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const PHI = 2.399963;

// 树冠轮廓：底部宽、顶部收窄，但不是规则圆锥台
function tierRadius(t) { return 1.58 * Math.pow(1 - t, 0.94) + 0.07; }
function tierY(t) { return 0.52 + t * 3.32; }

// 枝条局部曲线：从中段微微上扬，末端自然下垂（低层更明显）
function branchCurveY(u, droop) {
  return droop * 0.15 * u * u + 0.035 * Math.sin(Math.PI * u);
}
function branchCurveSlope(u, droop) {
  return droop * 0.3 * u + 0.035 * Math.PI * Math.cos(Math.PI * u);
}

// 带锥度的弯曲枝条，沿局部 +X 方向生长
function makeBranchGeometry(droop) {
  const steps = 7;
  const radial = 6;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let s = 0; s <= steps; s++) {
    const u = s / steps;
    const cy = branchCurveY(u, droop);
    const r = 0.05 * Math.pow(1 - u, 0.72) + 0.007;
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const ny = Math.cos(a), nz = Math.sin(a);
      positions.push(u, cy + ny * r, nz * r);
      normals.push(0, ny, nz);
      uvs.push(u, k / radial);
    }
  }
  for (let s = 0; s < steps; s++) {
    for (let k = 0; k < radial; k++) {
      const a = s * radial + k;
      const b = s * radial + (k + 1) % radial;
      const c = (s + 1) * radial + k;
      const d = (s + 1) * radial + (k + 1) % radial;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// 一簇松针：多片细长针叶向不同方向散开，而不是单根尖刺
function makeTuftGeometry() {
  const random = rng(771);
  const positions = [];
  for (let i = 0; i < 7; i++) {
    const a = i * PHI + (random() - 0.5) * 0.55;
    const el = 0.12 + (i % 3) * 0.15 + random() * 0.14;
    const dir = new THREE.Vector3(
      Math.cos(a) * Math.cos(el),
      Math.sin(el),
      Math.sin(a) * Math.cos(el)
    ).normalize();
    const side = new THREE.Vector3().crossVectors(dir, UP);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0); else side.normalize();
    const len = 0.13 + random() * 0.075;
    const w = 0.012 + random() * 0.008;
    const base = dir.clone().multiplyScalar(0.012);
    const mid = dir.clone().multiplyScalar(len * 0.55);
    const tip = dir.clone().multiplyScalar(len);
    const v0 = base.clone().addScaledVector(side, -w * 0.5);
    const v1 = base.clone().addScaledVector(side, w * 0.5);
    const v2 = mid.clone().addScaledVector(side, -w * 0.35);
    const v3 = mid.clone().addScaledVector(side, w * 0.35);
    [v0, v1, v2, v1, v3, v2, v2, v3, tip].forEach((v) => positions.push(v.x, v.y, v.z));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeGift(w, h, d, boxColor, ribbonColor, seed) {
  const r = rng(seed);
  const gift = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({
    color: boxColor, roughness: 0.42, metalness: 0.12,
    emissive: new THREE.Color(boxColor).multiplyScalar(0.14),
    emissiveIntensity: 0
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat);
  box.position.y = h / 2;
  box.castShadow = true;
  box.receiveShadow = true;
  gift.add(box);

  const ribbonMat = new THREE.MeshStandardMaterial({
    color: ribbonColor, roughness: 0.28, metalness: 0.55,
    emissive: new THREE.Color(ribbonColor).multiplyScalar(0.08)
  });
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.13, h + 0.006, d + 0.008), ribbonMat);
  r1.position.y = h / 2;
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.008, h + 0.006, d * 0.13), ribbonMat);
  r2.position.y = h / 2;
  gift.add(r1, r2);

  const bow = new THREE.Group();
  for (let s = -1; s <= 1; s += 2) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.026, 7, 16, Math.PI * 1.55), ribbonMat);
    loop.position.set(s * 0.085, h + 0.065, 0);
    loop.rotation.z = s * 0.6;
    loop.rotation.y = Math.PI / 2;
    bow.add(loop);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), ribbonMat);
  knot.position.y = h + 0.045;
  bow.add(knot);
  bow.rotation.y = r() * 0.7;
  gift.add(bow);

  gift.userData.boxMat = boxMat;
  gift.userData.ribbonMat = ribbonMat;
  return gift;
}

export function createTree(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const random = rng(2025);
  const glowTex = makeGlowTexture();

  // ---------- 树干 ----------
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.19, 0.92, 12),
    new THREE.MeshStandardMaterial({ color: 0x4a3022, roughness: 0.95 })
  );
  trunk.position.y = 0.46;
  trunk.castShadow = true;
  group.add(trunk);

  // ---------- 枝条骨架 ----------
  // 三种弧度：下垂 / 平展 / 上扬，低层偏下垂，高层偏上扬
  const droops = [-1, 0, 0.8];
  const branchGeo = droops.map((d) => makeBranchGeometry(d));
  const branchMat = new THREE.MeshStandardMaterial({
    color: 0x12322e, roughness: 0.96, metalness: 0.02,
    flatShading: true, side: THREE.DoubleSide
  });

  const tiers = QUALITY.treeTiers;
  const branchRecords = [];
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y = tierY(t);
    const radius = tierRadius(t);
    const count = Math.max(5, Math.round(lerp(13, 5, t)));
    const phase = i * 1.07;
    for (let b = 0; b < count; b++) {
      const angle = (b / count) * Math.PI * 2 + phase + (random() - 0.5) * 0.18;
      const tilt = 0.02 + t * 0.27 + (random() - 0.5) * 0.08;
      let variant = 1;
      if (t < 0.35) variant = random() < 0.72 ? 0 : 1;
      else if (t < 0.72) variant = random() < 0.55 ? 1 : 0;
      else variant = random() < 0.68 ? 2 : 1;
      const dir = new THREE.Vector3(
        Math.cos(angle) * Math.cos(tilt), Math.sin(tilt), Math.sin(angle) * Math.cos(tilt)
      ).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(X_AXIS, dir);
      const scale = new THREE.Vector3(
        radius * (0.92 + random() * 0.14),
        0.78 + random() * 0.34,
        0.78 + random() * 0.34
      );
      const pos = new THREE.Vector3(0, y + (random() - 0.5) * 0.06, 0);
      const matrix = new THREE.Matrix4().compose(pos, q, scale);
      branchRecords.push({ t, y, radius, angle, variant, matrix, dir });
    }
  }

  const dummy = new THREE.Object3D();
  const nCol = new THREE.Color();
  const branchCounts = [0, 0, 0];
  branchRecords.forEach((r) => branchCounts[r.variant]++);
  const branches = branchGeo.map((geo, v) => {
    const mesh = new THREE.InstancedMesh(geo, branchMat, Math.max(1, branchCounts[v]));
    let k = 0;
    for (const rec of branchRecords) {
      if (rec.variant !== v) continue;
      mesh.setMatrixAt(k, rec.matrix);
      nCol.setHSL(0.43 + random() * 0.035, 0.3 + random() * 0.14, 0.09 + rec.t * 0.055);
      mesh.setColorAt(k, nCol);
      k++;
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  });

  // ---------- 松针簇（大量实例，单 draw call） ----------
  const tuftGeo = makeTuftGeometry();
  const tuftMat = new THREE.MeshStandardMaterial({
    roughness: 0.92, metalness: 0.02, side: THREE.DoubleSide
  });
  const needleCount = QUALITY.needleCount;
  const needles = new THREE.InstancedMesh(tuftGeo, tuftMat, needleCount);
  let ni = 0;
  while (ni < needleCount) {
    for (const rec of branchRecords) {
      if (ni >= needleCount) break;
      const u = 0.1 + random() * 0.9;
      const local = new THREE.Vector3(u, branchCurveY(u, droops[rec.variant]), 0);
      const world = local.clone().applyMatrix4(rec.matrix);
      const tangent = new THREE.Vector3(1, branchCurveSlope(u, droops[rec.variant]), 0)
        .transformDirection(rec.matrix);
      const radial = new THREE.Vector3(Math.cos(rec.angle), 0, Math.sin(rec.angle));
      const dir = tangent.multiplyScalar(0.42)
        .addScaledVector(radial, 0.34)
        .add(new THREE.Vector3(0, 0.18 + rec.t * 0.12, 0))
        .add(new THREE.Vector3((random() - 0.5) * 0.85, (random() - 0.5) * 0.7, (random() - 0.5) * 0.85))
        .normalize();
      dummy.position.copy(world);
      dummy.quaternion.setFromUnitVectors(UP, dir);
      dummy.scale.setScalar((0.55 + random() * 0.65) * (1.05 - u * 0.18));
      dummy.updateMatrix();
      needles.setMatrixAt(ni, dummy.matrix);

      const hue = 0.43 + random() * 0.065;
      const light = lerp(0.11, 0.23, rec.t) + (random() - 0.5) * 0.055;
      nCol.setHSL(hue, 0.34 + random() * 0.22, Math.max(0.07, Math.min(0.3, light)));
      if (random() < 0.045) nCol.setHSL(0.52, 0.3, 0.42 + random() * 0.12);
      needles.setColorAt(ni, nCol);
      ni++;
    }
  }
  needles.instanceMatrix.needsUpdate = true;
  if (needles.instanceColor) needles.instanceColor.needsUpdate = true;
  needles.castShadow = true;
  group.add(needles);

  // ---------- 枝尖薄霜 ----------
  const frostGeo = new THREE.SphereGeometry(0.024, 6, 4);
  const frostMat = new THREE.MeshStandardMaterial({
    color: 0xe8f6ff, roughness: 0.35, metalness: 0.1,
    transparent: true, opacity: 0.6, emissive: 0x2a4a5c, emissiveIntensity: 0.25
  });
  const frost = new THREE.InstancedMesh(frostGeo, frostMat, QUALITY.frostCount);
  for (let i = 0; i < QUALITY.frostCount; i++) {
    const rec = branchRecords[Math.floor(random() * branchRecords.length)];
    const u = 0.86 + random() * 0.14;
    dummy.position.set(u, branchCurveY(u, droops[rec.variant]), 0).applyMatrix4(rec.matrix);
    dummy.quaternion.identity();
    dummy.scale.setScalar(0.6 + random() * 0.9);
    dummy.updateMatrix();
    frost.setMatrixAt(i, dummy.matrix);
  }
  frost.instanceMatrix.needsUpdate = true;
  group.add(frost);

  // 枝条上的随机落点（装饰球与彩灯共用）
  function branchPoint(minU, maxU) {
    const rec = branchRecords[Math.floor(random() * branchRecords.length)];
    const u = minU + random() * (maxU - minU);
    const p = new THREE.Vector3(u, branchCurveY(u, droops[rec.variant]), 0).applyMatrix4(rec.matrix);
    p.addScaledVector(new THREE.Vector3(Math.cos(rec.angle), 0, Math.sin(rec.angle)), 0.03);
    p.y += 0.035;
    return { p, rec, u };
  }

  // ---------- 装饰球：自然嵌入枝层 ----------
  const ornamentGroup = new THREE.Group();
  const orbGeo = new THREE.SphereGeometry(1, 14, 10);
  const capGeo = new THREE.CylinderGeometry(0.026, 0.03, 0.035, 8);
  const capMat = new THREE.MeshStandardMaterial({ color: 0xd9b877, metalness: 0.9, roughness: 0.25 });
  const orbMats = [
    new THREE.MeshStandardMaterial({ color: 0x82d6ff, metalness: 0.62, roughness: 0.12, emissive: 0x123c56, emissiveIntensity: 0.5 }),
    new THREE.MeshStandardMaterial({ color: 0xe6eef5, metalness: 0.95, roughness: 0.08, emissive: 0x1b2b38, emissiveIntensity: 0.25 }),
    new THREE.MeshStandardMaterial({ color: 0x2c62c8, metalness: 0.68, roughness: 0.14, emissive: 0x0d1e4a, emissiveIntensity: 0.5 }),
    new THREE.MeshStandardMaterial({ color: 0xf0cb86, metalness: 0.82, roughness: 0.16, emissive: 0x4a2f0a, emissiveIntensity: 0.35 })
  ];
  const ornaments = [];
  for (let i = 0; i < QUALITY.ornamentCount; i++) {
    const { p } = branchPoint(0.42, 0.96);
    const g = new THREE.Group();
    g.position.copy(p);
    const s = 0.075 + random() * 0.055;
    const orb = new THREE.Mesh(orbGeo, orbMats[i % orbMats.length]);
    orb.scale.setScalar(s);
    orb.castShadow = true;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = s + 0.01;
    g.add(orb, cap);
    g.userData.phase = random() * Math.PI * 2;
    ornamentGroup.add(g);
    ornaments.push(g);
  }
  group.add(ornamentGroup);

  // ---------- 彩灯串 ----------
  const lightGroup = new THREE.Group();
  const lightGeo = new THREE.SphereGeometry(0.043, 8, 6);
  const hitGeo = new THREE.SphereGeometry(0.14, 6, 4);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const lights = [];
  const targets = [];
  const wirePts = [];
  for (let i = 0; i < QUALITY.lightCount; i++) {
    const { p } = branchPoint(0.35, 1.0);
    wirePts.push(p.clone());

    const palette = LIGHT_PALETTES[i % LIGHT_PALETTES.length];
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.hex).multiplyScalar(1.85), toneMapped: false
    });
    const mesh = new THREE.Mesh(lightGeo, mat);
    mesh.position.copy(p);
    lightGroup.add(mesh);

    const glowMat = new THREE.SpriteMaterial({
      map: glowTex, color: palette.glow, transparent: true, opacity: 0.6,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.copy(p);
    glow.scale.setScalar(0.33);
    lightGroup.add(glow);

    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.position.copy(p);
    lightGroup.add(hit);

    const light = {
      mesh, glow, hit, pos: p,
      baseColor: new THREE.Color(palette.hex),
      glowColor: new THREE.Color(palette.glow),
      paletteIndex: i % LIGHT_PALETTES.length,
      pulse: 0,
      phase: random() * Math.PI * 2,
      threshold: (i / QUALITY.lightCount) * 0.82,
      on: 0
    };
    hit.userData.light = light;
    lights.push(light);
    targets.push(hit);
  }
  group.add(lightGroup);

  const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePts);
  const wire = new THREE.Line(wireGeo, new THREE.LineBasicMaterial({
    color: 0x12332c, transparent: true, opacity: 0.8
  }));
  group.add(wire);

  // ---------- 树内补光 ----------
  const innerLights = [
    [0xffca7a, 1.15, 1.4, 1.5, 1.1],
    [0x7ccfff, 0.85, -1.4, 1.2, 0.9],
    [0xffd9a0, 0.75, 0.4, 2.7, -1.1],
    [0x8fe6d8, 0.6, -0.9, 0.9, 1.5]
  ].map(([color, intensity, x, y, z]) => {
    const l = new THREE.PointLight(color, intensity, 5.6, 2);
    l.position.set(x, y, z);
    group.add(l);
    return l;
  });

  // ---------- 树顶星星 ----------
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rad = i % 2 === 0 ? 0.44 : 0.185;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    if (i === 0) starShape.moveTo(x, y); else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.085, bevelEnabled: true, bevelThickness: 0.028,
    bevelSize: 0.022, bevelSegments: 2
  });
  starGeo.center();
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffdf9a, emissive: 0xffb244, emissiveIntensity: 2.3,
    metalness: 0.72, roughness: 0.2
  });
  const starMesh = new THREE.Mesh(starGeo, starMat);
  const starGroup = new THREE.Group();
  starGroup.position.set(0, 4.06, 0.04);
  starGroup.add(starMesh);

  const starGlowMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xffd693, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const starGlow = new THREE.Sprite(starGlowMat);
  starGlow.scale.setScalar(1.75);
  starGroup.add(starGlow);

  const starHaloMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xffc46a, transparent: true, opacity: 0.3,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const starHalo = new THREE.Sprite(starHaloMat);
  starHalo.scale.setScalar(3.2);
  starGroup.add(starHalo);

  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.66, 0.008, 6, 64),
    new THREE.MeshBasicMaterial({ color: 0xffe6ae, transparent: true, opacity: 0.46, toneMapped: false })
  );
  starGroup.add(haloRing);

  const starHit = new THREE.Mesh(new THREE.SphereGeometry(0.62, 8, 6), hitMat);
  starGroup.add(starHit);
  starHit.userData.star = true;
  targets.push(starHit);
  group.add(starGroup);

  // ---------- 树下礼物：环绕树底分布 ----------
  const giftColors = [0x9e2c34, 0xe3c17e, 0x245b8f, 0x1f6b57, 0xb8453f, 0xd9dee6, 0x6d3b8c, 0xc9953e, 0x2f7d99];
  const ribbonColors = [0xf0d79c, 0xa83237, 0xf2f6ff, 0xe8c66f, 0xfff0d0];
  const sizes = [
    [0.62, 0.5, 0.5], [0.44, 0.38, 0.44], [0.56, 0.62, 0.5],
    [0.4, 0.34, 0.4], [0.58, 0.46, 0.52], [0.36, 0.3, 0.36],
    [0.34, 0.28, 0.34], [0.42, 0.36, 0.38], [0.48, 0.42, 0.44]
  ];
  const gifts = [];
  const giftTargets = [];
  const giftRandom = rng(618);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + 0.22 + (giftRandom() - 0.5) * 0.16;
    const rr = 1.42 + (i % 3) * 0.19 + giftRandom() * 0.1;
    const [w, h, d] = sizes[i];
    const gift = makeGift(w, h, d, giftColors[i], ribbonColors[i % ribbonColors.length], 100 + i);
    gift.position.set(Math.cos(angle) * rr, 0.02, Math.sin(angle) * rr);
    gift.rotation.y = angle + Math.PI * 0.5 + (giftRandom() - 0.5) * 0.5;

    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(w, 0.34) + 0.06, h + 0.18, Math.max(d, 0.34) + 0.06),
      hitMat
    );
    hit.position.y = (h + 0.18) / 2;
    hit.userData.giftIndex = i;
    gift.add(hit);
    giftTargets.push(hit);

    const glowMat = new THREE.SpriteMaterial({
      map: glowTex, color: i % 2 ? 0x9fdcff : 0xffd88a,
      transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.y = h * 0.62;
    glow.scale.setScalar(0.9);
    gift.add(glow);

    gift.userData.giftIndex = i;
    gift.userData.baseY = 0.02;
    gift.userData.hover = 0;
    gift.userData.hovered = false;
    gift.userData.bounce = 0;
    gift.userData.phase = random() * Math.PI * 2;
    gift.userData.glow = glow;
    group.add(gift);
    gifts.push(gift);
  }

  // ---------- 树裙 ----------
  const skirt = new THREE.Mesh(
    new THREE.CircleGeometry(2.35, 56),
    new THREE.MeshStandardMaterial({ color: 0x5b1524, roughness: 0.95 })
  );
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = 0.014;
  skirt.receiveShadow = true;
  group.add(skirt);
  const skirtTrim = new THREE.Mesh(
    new THREE.TorusGeometry(2.32, 0.018, 6, 64),
    new THREE.MeshStandardMaterial({ color: 0xd8b673, metalness: 0.8, roughness: 0.28 })
  );
  skirtTrim.rotation.x = Math.PI / 2;
  skirtTrim.position.y = 0.02;
  group.add(skirtTrim);

  // ---------- 动画 ----------
  let starBoost = 0;
  const starBaseEmissive = starMat.emissiveIntensity;

  function update(elapsed, dt, intro) {
    const st = easeOutCubic(Math.min(1, intro));

    for (const light of lights) {
      const on = Math.min(1, Math.max(0, (intro - light.threshold) / 0.13));
      light.on = on;
      const twinkle = 0.86 + Math.sin(elapsed * 1.6 + light.phase) * 0.12 + Math.sin(elapsed * 3.9 + light.phase * 2) * 0.05;
      light.pulse = Math.max(0, light.pulse - dt * 1.8);
      const pulseBoost = 1 + light.pulse * 2.2;
      const bright = on * twinkle * pulseBoost;
      light.mesh.material.color.copy(light.baseColor).multiplyScalar(0.12 + bright * 1.9);
      light.glow.material.opacity = on * (0.44 + light.pulse * 0.5) * twinkle;
      light.glow.scale.setScalar((0.3 + light.pulse * 0.32) * (0.94 + Math.sin(elapsed * 2 + light.phase) * 0.06));
    }

    for (const o of ornaments) {
      o.rotation.z = Math.sin(elapsed * 0.7 + o.userData.phase) * 0.045;
    }

    innerLights.forEach((l, i) => {
      l.intensity = [1.15, 0.85, 0.75, 0.6][i] * (0.22 + st * 0.78) *
        (0.95 + Math.sin(elapsed * 2.2 + i) * 0.05);
    });

    for (const gift of gifts) {
      const u = gift.userData;
      u.hover += ((u.hovered ? 1 : 0) - u.hover) * Math.min(1, dt * 9);
      u.bounce = Math.max(0, u.bounce - dt * 1.5);
      const t = 1 - u.bounce;
      const jump = u.bounce > 0 ? Math.max(0, Math.sin(Math.PI * t)) * 0.22 : 0;
      gift.position.y = u.baseY + jump + u.hover * 0.045 + Math.sin(elapsed * 1.8 + u.phase) * u.hover * 0.012;
      gift.scale.setScalar(1 + u.hover * 0.075 + jump * 0.16);
      gift.rotation.z = Math.sin(elapsed * 2.1 + u.phase) * u.hover * 0.035;
      u.glow.material.opacity = u.hover * 0.42 + u.bounce * 0.34;
      u.glow.scale.setScalar(0.85 + u.hover * 0.32 + u.bounce * 0.42);
      u.boxMat.emissiveIntensity = u.hover * 0.5 + u.bounce * 0.7;
      u.ribbonMat.emissiveIntensity = 1 + u.hover * 0.9 + u.bounce * 1.2;
    }

    starBoost = Math.max(0, starBoost - dt * 0.55);
    const starOn = Math.min(1, Math.max(0, (intro - 0.62) / 0.32));
    const flare = 1 + starBoost * 1.8;
    starMat.emissiveIntensity = (0.35 + starOn * starBaseEmissive) * flare *
      (0.94 + Math.sin(elapsed * 1.7) * 0.06);
    starGlowMat.opacity = starOn * (0.72 + starBoost * 0.28);
    starGlow.scale.setScalar((1.6 + starBoost * 1.5) * (0.97 + Math.sin(elapsed * 1.4) * 0.04));
    starHaloMat.opacity = starOn * (0.25 + starBoost * 0.3);
    starHalo.scale.setScalar(3.1 + starBoost * 2.2 + Math.sin(elapsed) * 0.14);
    haloRing.rotation.z = elapsed * 0.16;
    haloRing.material.opacity = starOn * (0.38 + starBoost * 0.4);
    starMesh.rotation.z = Math.sin(elapsed * 0.45) * 0.07;
    starGroup.scale.setScalar((0.72 + st * 0.28) * (1 + starBoost * 0.16));
  }

  function cycleLight(light) {
    light.paletteIndex = (light.paletteIndex + 1) % LIGHT_PALETTES.length;
    const p = LIGHT_PALETTES[light.paletteIndex];
    light.baseColor.set(p.hex);
    light.glowColor.set(p.glow);
    light.mesh.material.color.copy(light.baseColor).multiplyScalar(1.9);
    light.glow.material.color.copy(light.glowColor);
    light.pulse = 1;
    return p;
  }

  function boostStar() {
    starBoost = 1.6;
    starMat.emissiveIntensity = 5.5;
    starGlowMat.opacity = 1;
  }

  function setGiftHover(index, on) {
    if (gifts[index]) gifts[index].userData.hovered = !!on;
  }

  function bounceGift(index) {
    if (gifts[index]) gifts[index].userData.bounce = 1;
  }

  function giftWorldPosition(index) {
    if (!gifts[index]) return new THREE.Vector3();
    const p = gifts[index].getWorldPosition(new THREE.Vector3());
    p.y += 0.3;
    return p;
  }

  return {
    group, lights, targets, starMesh, starGroup,
    gifts, giftTargets, update, cycleLight, boostStar,
    stats: { tiers, branches: branchRecords.length, needles: needleCount, ornaments: ornaments.length, lights: lights.length },
    setGiftHover, bounceGift, giftWorldPosition,
    starWorldPosition: () => starGroup.getWorldPosition(new THREE.Vector3()),
    lightWorldPosition: (light) => light.mesh.getWorldPosition(new THREE.Vector3())
  };
}
