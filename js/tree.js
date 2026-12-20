import * as THREE from 'three';
import { QUALITY, LIGHT_PALETTES } from './config.js';
import { rng, makeGlowTexture, easeOutCubic } from './utils.js';
import { createParticleTree, TREE_SHAPE } from './particleTree.js';

/** 与粒子树共用同一套轮廓，保证彩灯贴在树身上而不是悬空 */
function surfacePoint(random) {
  const tier = Math.pow(random(), 1.18);
  const radial = 0.78 + random() * 0.2;
  let radius = TREE_SHAPE.baseRadius * Math.pow(1 - tier, 0.92) * TREE_SHAPE.scallop(tier) * radial;
  if (tier < 0.13) radius += (0.13 - tier) * 2.6;
  const arm = Math.floor(random() * TREE_SHAPE.arms);
  const angle = (arm / TREE_SHAPE.arms) * Math.PI * 2 + tier * TREE_SHAPE.turns * Math.PI * 2
    + (random() - 0.5) * 0.5;
  const y = TREE_SHAPE.bottomY + tier * TREE_SHAPE.height + (random() - 0.5) * 0.08;
  return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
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

  // ---------- 粒子树冠（独立模块：约 8000 个 GPU 粒子 + 旋转光环 + 心形彩蛋） ----------
  const particles = createParticleTree(group, { glowTexture: glowTex });

  // ---------- 彩灯串：保留原有点击换色交互 ----------
  const lightGroup = new THREE.Group();
  const lightGeo = new THREE.SphereGeometry(0.036, 8, 6);
  const hitGeo = new THREE.SphereGeometry(0.14, 6, 4);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const lights = [];
  const targets = [];
  for (let i = 0; i < QUALITY.lightCount; i++) {
    const p = surfacePoint(random);
    const palette = LIGHT_PALETTES[i % LIGHT_PALETTES.length];
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.hex).multiplyScalar(1.25), toneMapped: false
    });
    const mesh = new THREE.Mesh(lightGeo, mat);
    mesh.position.copy(p);
    lightGroup.add(mesh);

    const glowMat = new THREE.SpriteMaterial({
      map: glowTex, color: palette.glow, transparent: true, opacity: 0.34,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.copy(p);
    glow.scale.setScalar(0.2);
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
      // 彩灯点亮时序对齐入场「树体点亮」阶段：intro 0.50 起依次亮起，1.0 前全亮
      threshold: 0.5 + (i / QUALITY.lightCount) * 0.36,
      on: 0
    };
    hit.userData.light = light;
    lights.push(light);
    targets.push(hit);
  }
  group.add(lightGroup);

  // ---------- 树内补光：改为粉紫玫瑰金，与粒子同色系 ----------
  const innerLights = [
    [0xff8fd0, 0.95, 1.4, 1.5, 1.1],
    [0xa77bff, 0.8, -1.4, 1.2, 0.9],
    [0xffc9e8, 0.7, 0.4, 2.7, -1.1],
    [0xd2a4ff, 0.55, -0.9, 0.9, 1.5]
  ].map(([color, intensity, x, y, z]) => {
    const l = new THREE.PointLight(color, intensity, 5.6, 2);
    l.position.set(x, y, z);
    group.add(l);
    return l;
  });

  // ---------- 树顶星星（保留彩蛋触发与祝福效果） ----------
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rad = i % 2 === 0 ? 0.34 : 0.14;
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
    color: 0xffe8f4, emissive: 0xff8fc8, emissiveIntensity: 2.1,
    metalness: 0.72, roughness: 0.2, transparent: true, opacity: 1
  });
  const starMesh = new THREE.Mesh(starGeo, starMat);
  const starGroup = new THREE.Group();
  starGroup.position.set(0, 4.06, 0.04);
  starGroup.add(starMesh);

  const starGlowMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xffa8dc, transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const starGlow = new THREE.Sprite(starGlowMat);
  starGlow.scale.setScalar(1.6);
  starGroup.add(starGlow);

  const starHaloMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xc9a2ff, transparent: true, opacity: 0.28,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const starHalo = new THREE.Sprite(starHaloMat);
  starHalo.scale.setScalar(3.0);
  starGroup.add(starHalo);

  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.66, 0.008, 6, 64),
    new THREE.MeshBasicMaterial({ color: 0xffd0ec, transparent: true, opacity: 0.42, toneMapped: false })
  );
  starGroup.add(haloRing);

  const starHit = new THREE.Mesh(new THREE.SphereGeometry(0.62, 8, 6), hitMat);
  starGroup.add(starHit);
  starHit.userData.star = true;
  targets.push(starHit);
  group.add(starGroup);

  // ---------- 树下礼物：环形分布，任何角度都能看到不同位置的礼物 ----------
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
    const rr = 1.46 + (i % 3) * 0.19 + giftRandom() * 0.1;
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
      map: glowTex, color: i % 2 ? 0xc9a8ff : 0xff9ed8,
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
    new THREE.MeshStandardMaterial({ color: 0x35152f, roughness: 0.95 })
  );
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = 0.014;
  skirt.receiveShadow = true;
  group.add(skirt);
  const skirtTrim = new THREE.Mesh(
    new THREE.TorusGeometry(2.32, 0.018, 6, 64),
    new THREE.MeshStandardMaterial({ color: 0xe0a8c8, metalness: 0.8, roughness: 0.28 })
  );
  skirtTrim.rotation.x = Math.PI / 2;
  skirtTrim.position.y = 0.02;
  group.add(skirtTrim);

  // ---------- 动画 ----------
  let starBoost = 0;
  const starBaseEmissive = starMat.emissiveIntensity;
  let onHeartBurst = null;

  function update(elapsed, dt, intro) {
    const st = easeOutCubic(Math.min(1, intro));

    // 粒子树：汇聚 → 生长 → 提亮，以及星星→心形循环
    particles.update(elapsed, dt, intro);
    if (particles.heartBurst && typeof onHeartBurst === 'function') onHeartBurst();
    const heartFade = 1 - particles.heartMorph * 0.94;
    // 彩灯随树体点亮才浮现；心形显现时再压暗，避免大光斑盖住心形轮廓（仍可点击）
    const lightHeartFade = 0.25 + 0.75 * heartFade;

    for (const light of lights) {
      const on = Math.min(1, Math.max(0, (intro - light.threshold) / 0.13));
      // 每颗灯只在自身点亮时刻出现：未到时刻隐藏灯珠，避免在粉色光晕上留下黑色小点
      light.mesh.visible = on > 0.01;
      light.on = on;
      const twinkle = 0.86 + Math.sin(elapsed * 1.6 + light.phase) * 0.12 + Math.sin(elapsed * 3.9 + light.phase * 2) * 0.05;
      light.pulse = Math.max(0, light.pulse - dt * 1.8);
      const pulseBoost = 1 + light.pulse * 2.2;
      const bright = on * twinkle * pulseBoost;
      light.mesh.material.color.copy(light.baseColor).multiplyScalar((0.12 + bright * 1.4) * lightHeartFade);
      light.glow.material.opacity = on * (0.32 + light.pulse * 0.45) * twinkle * heartFade;
      light.glow.scale.setScalar((0.2 + light.pulse * 0.28) * (0.94 + Math.sin(elapsed * 2 + light.phase) * 0.06));
    }

    innerLights.forEach((l, i) => {
      l.intensity = [0.95, 0.8, 0.7, 0.55][i] * (0.22 + st * 0.78) *
        (0.95 + Math.sin(elapsed * 2.2 + i) * 0.05);
    });

    // 礼物随树体从底部生长时一并浮现，避免开场就摆满完整场景
    const giftReveal = THREE.MathUtils.smoothstep(Math.min(1, intro), 0.32, 0.62);
    for (const gift of gifts) {
      const u = gift.userData;
      gift.visible = giftReveal > 0.01;
      u.hover += ((u.hovered ? 1 : 0) - u.hover) * Math.min(1, dt * 9);
      u.bounce = Math.max(0, u.bounce - dt * 1.5);
      const k = 1 - u.bounce;
      const jump = u.bounce > 0 ? Math.max(0, Math.sin(Math.PI * k)) * 0.22 : 0;
      gift.position.y = u.baseY + jump + u.hover * 0.045 + Math.sin(elapsed * 1.8 + u.phase) * u.hover * 0.012;
      gift.scale.setScalar((1 + u.hover * 0.075 + jump * 0.16) * giftReveal);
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
    // 树顶星星在最后一幕才真正亮起：随 starOn 渐显，心形出现时再让位
    starMat.opacity = heartFade * (0.1 + 0.9 * starOn);
    starMesh.scale.setScalar(0.55 + heartFade * 0.45);
    starGlowMat.opacity = starOn * (0.68 + starBoost * 0.28) * heartFade;
    starGlow.scale.setScalar((1.5 + starBoost * 1.4) * (0.97 + Math.sin(elapsed * 1.4) * 0.04));
    starHaloMat.opacity = starOn * (0.24 + starBoost * 0.28) * heartFade;
    starHalo.scale.setScalar(3.0 + starBoost * 2.2 + Math.sin(elapsed) * 0.14);
    haloRing.rotation.z = elapsed * 0.16;
    haloRing.material.opacity = starOn * (0.36 + starBoost * 0.38) * heartFade;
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

  const api = {
    group, lights, targets, starMesh, starGroup,
    gifts, giftTargets, update, cycleLight, boostStar,
    particles,
    set onHeartBurst(fn) { onHeartBurst = fn; },
    get onHeartBurst() { return onHeartBurst; },
    stats: {
      particles: particles.stats.particles,
      halos: particles.stats.halos,
      heartParticles: particles.stats.heartParticles,
      lights: lights.length,
      gifts: gifts.length
    },
    setGiftHover, bounceGift, giftWorldPosition,
    starWorldPosition: () => starGroup.getWorldPosition(new THREE.Vector3()),
    lightWorldPosition: (light) => light.mesh.getWorldPosition(new THREE.Vector3())
  };
  return api;
}
