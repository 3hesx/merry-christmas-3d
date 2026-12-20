import * as THREE from 'three';
import { QUALITY, LIGHT_PALETTES } from './config.js';
import { rng, makeGlowTexture, lerp, easeOutCubic } from './utils.js';

const UP = new THREE.Vector3(0, 1, 0);
const treeRadius = (t) => 1.52 * Math.pow(1 - t, 0.86) + 0.1;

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
    new THREE.CylinderGeometry(0.1, 0.17, 0.82, 12),
    new THREE.MeshStandardMaterial({ color: 0x4a3022, roughness: 0.95 })
  );
  trunk.position.y = 0.4;
  trunk.castShadow = true;
  group.add(trunk);

  // ---------- 分层树枝主体 ----------
  const tiers = QUALITY.treeTiers;
  const tierInfo = [];
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const yBase = 0.52 + t * 2.98;
    const radius = treeRadius(t);
    const height = 0.72 - t * 0.22;
    const geo = new THREE.ConeGeometry(radius, height, 13, 3);

    const pos = geo.attributes.position;
    const colors = [];
    const cLow = new THREE.Color(0x083a37);
    const cHigh = new THREE.Color(0x2c8777);
    const c = new THREE.Color();
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
      const ang = Math.atan2(z, x);
      const rr = Math.hypot(x, z);
      if (rr > 0.001) {
        const wobble = 1 + 0.075 * Math.sin(ang * 5 + y * 4 + i) + 0.045 * Math.sin(ang * 9 - y * 6);
        pos.setX(v, x * wobble);
        pos.setZ(v, z * wobble);
      }
      pos.setY(v, y + Math.sin(ang * 7 + i * 2) * 0.018);
      const k = (y / height + 0.5);
      c.copy(cLow).lerp(cHigh, Math.pow(k, 0.75));
      c.offsetHSL(0, 0, (random() - 0.5) * 0.055);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.94, metalness: 0.02,
        flatShading: true, side: THREE.DoubleSide
      })
    );
    mesh.position.y = yBase + height / 2;
    mesh.rotation.y = random() * Math.PI * 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    tierInfo.push({ t, yBase, radius, height });
  }

  // ---------- 针叶簇（实例化，增加枝叶层次） ----------
  const needleGeo = new THREE.ConeGeometry(0.052, 0.34, 5, 1);
  needleGeo.translate(0, 0.17, 0);
  const needleMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true, side: THREE.DoubleSide });
  const needles = new THREE.InstancedMesh(needleGeo, needleMat, QUALITY.needleCount);
  const dummy = new THREE.Object3D();
  const nCol = new THREE.Color();
  for (let i = 0; i < QUALITY.needleCount; i++) {
    const info = tierInfo[Math.floor(random() * tierInfo.length)];
    const ang = random() * Math.PI * 2;
    const rr = info.radius * (0.52 + random() * 0.5);
    const yy = info.yBase + random() * info.height * 0.8;
    dummy.position.set(Math.cos(ang) * rr, yy, Math.sin(ang) * rr);
    const dir = new THREE.Vector3(
      Math.cos(ang) * (0.75 + random() * 0.5),
      0.46 - info.t * 0.42 + (random() - 0.5) * 0.5,
      Math.sin(ang) * (0.75 + random() * 0.5)
    ).normalize();
    dummy.quaternion.setFromUnitVectors(UP, dir);
    dummy.scale.setScalar(0.7 + random() * 0.75);
    dummy.updateMatrix();
    needles.setMatrixAt(i, dummy.matrix);
    nCol.setHSL(0.46 + random() * 0.055, 0.42 + random() * 0.22, 0.16 + random() * 0.19);
    if (random() < 0.07) nCol.setHSL(0.52, 0.35, 0.52); // 少量冰霜针叶
    needles.setColorAt(i, nCol);
  }
  needles.instanceMatrix.needsUpdate = true;
  if (needles.instanceColor) needles.instanceColor.needsUpdate = true;
  group.add(needles);

  // ---------- 枝尖薄霜 ----------
  const frostGeo = new THREE.SphereGeometry(0.026, 6, 4);
  const frostMat = new THREE.MeshStandardMaterial({
    color: 0xe8f6ff, roughness: 0.35, metalness: 0.1,
    transparent: true, opacity: 0.62, emissive: 0x2a4a5c, emissiveIntensity: 0.25
  });
  const frost = new THREE.InstancedMesh(frostGeo, frostMat, QUALITY.frostCount);
  for (let i = 0; i < QUALITY.frostCount; i++) {
    const info = tierInfo[Math.floor(random() * tierInfo.length)];
    const ang = random() * Math.PI * 2;
    const rr = info.radius * (0.86 + random() * 0.18);
    dummy.position.set(Math.cos(ang) * rr, info.yBase + info.height * (0.1 + random() * 0.35), Math.sin(ang) * rr);
    dummy.quaternion.identity();
    dummy.scale.setScalar(0.6 + random() * 0.9);
    dummy.updateMatrix();
    frost.setMatrixAt(i, dummy.matrix);
  }
  frost.instanceMatrix.needsUpdate = true;
  group.add(frost);

  // ---------- 装饰球 ----------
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
  const golden = 2.399963;
  for (let i = 0; i < QUALITY.ornamentCount; i++) {
    const t = 0.07 + (i / QUALITY.ornamentCount) * 0.84;
    const ang = i * golden + random() * 0.3;
    const rr = treeRadius(t) * (0.93 + random() * 0.12) + 0.07;
    const yy = 0.68 + t * 2.94;
    const g = new THREE.Group();
    g.position.set(Math.cos(ang) * rr, yy, Math.sin(ang) * rr);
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
  const count = QUALITY.lightCount;

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const ang = i * 0.55 + Math.sin(i * 0.27) * 0.12;
    const rr = treeRadius(t) + 0.055;
    const yy = 0.72 + t * 2.96;
    const pos = new THREE.Vector3(Math.cos(ang) * rr, yy, Math.sin(ang) * rr);
    wirePts.push(pos.clone().multiplyScalar(0.99));

    const palette = LIGHT_PALETTES[i % LIGHT_PALETTES.length];
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.hex).multiplyScalar(1.85),
      toneMapped: false
    });
    const mesh = new THREE.Mesh(lightGeo, mat);
    mesh.position.copy(pos);
    lightGroup.add(mesh);

    const glowMat = new THREE.SpriteMaterial({
      map: glowTex, color: palette.glow, transparent: true, opacity: 0.6,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.copy(pos);
    glow.scale.setScalar(0.33);
    lightGroup.add(glow);

    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.position.copy(pos);
    lightGroup.add(hit);

    const light = {
      mesh, glow, hit, pos,
      baseColor: new THREE.Color(palette.hex),
      glowColor: new THREE.Color(palette.glow),
      paletteIndex: i % LIGHT_PALETTES.length,
      pulse: 0,
      phase: random() * Math.PI * 2,
      threshold: (i / count) * 0.82,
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

  // 树内补光（数量受控，避免性能问题）
  const innerLights = [
    [0xffca7a, 1.15, 1.5, 1.5, 1.1],
    [0x7ccfff, 0.85, -1.5, 1.2, 0.9],
    [0xffd9a0, 0.75, 0.4, 2.8, -1.2],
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

  // ---------- 树下礼物 ----------
  const giftColors = [0x9e2c34, 0xe3c17e, 0x245b8f, 0x1f6b57, 0xb8453f, 0xd9dee6, 0x6d3b8c, 0xc9953e, 0x2f7d99];
  const ribbonColors = [0xf0d79c, 0xa83237, 0xf2f6ff, 0xe8c66f, 0xfff0d0];
  const giftDefs = [
    [-1.32, 1.16, -0.15, 0.62, 0.5, 0.5],
    [-0.72, 1.35, 0.42, 0.44, 0.38, 0.44],
    [-0.08, 0.98, -0.42, 0.56, 0.62, 0.5],
    [0.62, 1.42, 0.22, 0.4, 0.34, 0.4],
    [1.22, 1.08, -0.28, 0.58, 0.46, 0.52],
    [1.62, 1.5, 0.34, 0.36, 0.3, 0.36],
    [-1.62, 1.58, 0.3, 0.34, 0.28, 0.34],
    [0.28, 1.72, 0.6, 0.28, 0.24, 0.28],
    [-0.95, 1.08, 0.98, 0.42, 0.32, 0.38]
  ];
  const gifts = [];
  const giftTargets = [];
  giftDefs.forEach(([x, z, ry, w, h, d], i) => {
    const gift = makeGift(w, h, d, giftColors[i], ribbonColors[i % ribbonColors.length], 100 + i);
    gift.position.set(x, 0.02, z);
    gift.rotation.y = ry;

    // 不可见碰撞盒扩大命中区域，让整只礼物都可以被 Raycaster 准确点中
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(w, 0.34) + 0.06, h + 0.18, Math.max(d, 0.34) + 0.06),
      hitMat
    );
    hit.position.y = (h + 0.18) / 2;
    hit.userData.giftIndex = i;
    gift.add(hit);
    giftTargets.push(hit);

    // 悬停 / 点击时的柔光提示（金色与冰蓝交替）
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
  });

  // ---------- 树裙 ----------
  const skirt = new THREE.Mesh(
    new THREE.CircleGeometry(2.05, 48),
    new THREE.MeshStandardMaterial({ color: 0x5b1524, roughness: 0.95 })
  );
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = 0.014;
  skirt.receiveShadow = true;
  group.add(skirt);
  const skirtTrim = new THREE.Mesh(
    new THREE.TorusGeometry(2.02, 0.018, 6, 64),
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

    for (let i = 0; i < ornaments.length; i++) {
      const o = ornaments[i];
      o.rotation.z = Math.sin(elapsed * 0.7 + o.userData.phase) * 0.045;
    }

    innerLights.forEach((l, i) => {
      l.intensity = [1.15, 0.85, 0.75, 0.6][i] * (0.22 + st * 0.78) *
        (0.95 + Math.sin(elapsed * 2.2 + i) * 0.05);
    });

    // 礼物：悬停浮动放大发光，点击后轻微弹跳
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
    setGiftHover, bounceGift, giftWorldPosition,
    starWorldPosition: () => starGroup.getWorldPosition(new THREE.Vector3()),
    lightWorldPosition: (light) => light.mesh.getWorldPosition(new THREE.Vector3())
  };
}
