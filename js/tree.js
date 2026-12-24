import * as THREE from 'three';
import { QUALITY, LIGHT_PALETTES } from './config.js';
import { rng, makeGlowTexture, easeOutCubic } from './utils.js';
import { createParticleTree, sampleTreeSurface } from './particleTree.js';

/** 与粒子树共用同一套分层枝条采样，彩灯贴在枝梢外缘，不会悬空或埋进树体 */
function surfacePoint(random) {
  const p = sampleTreeSurface(random, true);
  return new THREE.Vector3(p.x, p.y, p.z);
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
      map: glowTex, color: palette.glow, transparent: true, opacity: 0.28,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.copy(p);
    glow.scale.setScalar(0.17);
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
      // 彩灯点亮时序对齐入场第三幕「树体绽放」：intro 0.44 起依次亮起，0.80 前全亮
      threshold: 0.44 + (i / QUALITY.lightCount) * 0.34,
      on: 0
    };
    hit.userData.light = light;
    lights.push(light);
    targets.push(hit);
  }
  group.add(lightGroup);

  // ---------- 树内补光：暖白/香槟金 + 壁炉侧暖黄，衬出墨绿松针与金色装饰 ----------
  const innerLights = [
    [0xffe6b8, 0.90, 1.4, 1.5, 1.1],
    [0xffc06a, 0.85, 1.8, 1.3, -1.5],
    [0xfff2d6, 0.65, 0.4, 2.7, -1.1],
    [0xb8dcc0, 0.48, -1.2, 0.9, 1.3]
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
    color: 0xffe9b0, emissive: 0xffc25c, emissiveIntensity: 1.15,
    metalness: 0.78, roughness: 0.2, transparent: true, opacity: 1
  });
  const starMesh = new THREE.Mesh(starGeo, starMat);
  // 参考图的树顶星更小巧，缩小本体与光晕但保留原命中盒尺寸
  starMesh.scale.setScalar(0.90);
  const starGroup = new THREE.Group();
  starGroup.position.set(0, 4.06, 0.18);
  starGroup.add(starMesh);

  const starGlowMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xffd98a, transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const starGlow = new THREE.Sprite(starGlowMat);
  starGlow.scale.setScalar(1.3);
  starGroup.add(starGlow);

  const starHaloMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xffe4a8, transparent: true, opacity: 0.28,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const starHalo = new THREE.Sprite(starHaloMat);
  starHalo.scale.setScalar(2.4);
  starGroup.add(starHalo);

  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.66, 0.008, 6, 64),
    new THREE.MeshBasicMaterial({ color: 0xffe9b8, transparent: true, opacity: 0.42, toneMapped: false })
  );
  haloRing.scale.setScalar(0.85);
  starGroup.add(haloRing);

  const starHit = new THREE.Mesh(new THREE.SphereGeometry(0.62, 8, 6), hitMat);
  starGroup.add(starHit);
  starHit.userData.star = true;
  targets.push(starHit);
  group.add(starGroup);

  // ---------- 树下礼物：环形分布，任何角度都能看到不同位置的礼物 ----------
  // 绿蓝色系礼物（送给她）：松绿、墨绿、薄荷绿与湖蓝、宝蓝、冰蓝交错
  const giftColors = [0x1f6b57, 0x245b8f, 0x14503f, 0x3b86b8, 0x2a8a76, 0x1d4e89, 0x4aa58c, 0x5aa9d6, 0x176a7a];
  // 丝带配合绿蓝盒身与粉白树：香槟金、银白、冰蓝、薄荷白
  const ribbonColors = [0xf0d79c, 0xe8f4ff, 0xd6f2ea, 0xf2f6ff, 0xffe9c4];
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
      map: glowTex, color: i % 2 ? 0xffd98a : 0xfff0d0,
      transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.y = h * 0.62;
    glow.scale.setScalar(0.9);
    gift.add(glow);

    gift.userData.giftIndex = i;
    gift.userData.baseY = 0.02;
    gift.userData.baseRotY = gift.rotation.y;
    gift.userData.hover = 0;
    gift.userData.hovered = false;
    gift.userData.bounce = 0;
    gift.userData.opened = false;
    gift.userData.vanish = 0;
    // 逐个解锁：初始只有第 1 个礼物可见，拆开它才解锁第 2 个，依此类推保证 CHRISTMAS 顺序
    gift.userData.revealed = i === 0;
    gift.userData.reveal = 0;
    gift.userData.phase = random() * Math.PI * 2;
    gift.userData.glow = glow;
    group.add(gift);
    gifts.push(gift);
  }

  // ---------- 树裙 ----------
  const skirt = new THREE.Mesh(
    new THREE.CircleGeometry(2.35, 56),
    new THREE.MeshStandardMaterial({ color: 0x11261b, roughness: 0.95 })
  );
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = 0.014;
  skirt.receiveShadow = true;
  group.add(skirt);
  const skirtTrim = new THREE.Mesh(
    new THREE.TorusGeometry(2.32, 0.018, 6, 64),
    new THREE.MeshStandardMaterial({ color: 0xd8be88, metalness: 0.8, roughness: 0.28 })
  );
  skirtTrim.rotation.x = Math.PI / 2;
  skirtTrim.position.y = 0.02;
  group.add(skirtTrim);

  // ---------- 动画 ----------
  let starBoost = 0;
  let cameraRef = null;
  let sceneDim = 0; // 终章灯光渐暗：0 正常，1 最暗，由 main.js 驱动
  const starBaseEmissive = starMat.emissiveIntensity;
  let onHeartBurst = null;

  function update(elapsed, dt, intro, timeDt = dt) {
    const st = easeOutCubic(Math.min(1, intro));
    const dimFade = 1 - Math.pow(sceneDim, 1.2) * 0.995;

    // 粒子树：汇聚 → 生长 → 提亮，以及星星→心形循环
    particles.update(elapsed, dt, intro);
    if (particles.heartBurst && typeof onHeartBurst === 'function') onHeartBurst();
    const heartFade = 1 - particles.heartMorph * 0.94;
    // 彩灯随树体点亮才浮现；心形显现时再压暗，避免大光斑盖住心形轮廓（仍可点击）
    const lightHeartFade = 0.25 + 0.75 * heartFade;

    for (const light of lights) {
      const on = Math.min(1, Math.max(0, (intro - light.threshold) / 0.13));
      // 每颗灯只在自身点亮时刻出现：未到时刻隐藏灯珠，避免在粉色光晕上留下黑色小点
      light.mesh.visible = on > 0.08;
      light.on = on;
      const twinkle = 0.86 + Math.sin(elapsed * 1.6 + light.phase) * 0.12 + Math.sin(elapsed * 3.9 + light.phase * 2) * 0.05;
      light.pulse = Math.max(0, light.pulse - dt * 1.8);
      const pulseBoost = 1 + light.pulse * 2.2;
      const bright = on * twinkle * pulseBoost;
      // 灯珠一开始就保持足够亮度，避免刚出现时颜色过暗在松针上呈黑色小点
      light.mesh.material.color.copy(light.baseColor).multiplyScalar((0.62 + bright * 0.38) * lightHeartFade * dimFade);
      light.glow.material.opacity = on * (0.16 + light.pulse * 0.32) * twinkle * heartFade * dimFade;
      light.glow.scale.setScalar((0.13 + light.pulse * 0.20) * (0.94 + Math.sin(elapsed * 2 + light.phase) * 0.06));
    }

    innerLights.forEach((l, i) => {
      l.intensity = [0.90, 0.85, 0.65, 0.48][i] * (0.22 + st * 0.78) * dimFade *
        (0.95 + Math.sin(elapsed * 2.2 + i) * 0.05);
    });

    // 礼物随树体从底部生长时一并浮现，避免开场就摆满完整场景；
    // 逐个解锁：初始只出现第 1 个，拆开瞬间下一从地面弹跳浮现；
    // 拆开后先弹跳闪光，再旋转上浮缩小消散，直到彻底消失。
    const giftReveal = THREE.MathUtils.smoothstep(Math.min(1, intro), 0.62, 0.88);
    for (const gift of gifts) {
      const u = gift.userData;
      if (u.revealed) u.reveal = Math.min(1, u.reveal + timeDt / 0.55);
      if (u.opened) u.vanish = Math.min(1, u.vanish + timeDt / 0.85);
      const v = u.vanish;
      const vEase = v * v * (3 - 2 * v);
      const rEase = easeOutCubic(u.reveal);
      const rBounce = u.reveal > 0 && u.reveal < 1 ? Math.sin(u.reveal * Math.PI) * 0.28 : 0;
      gift.visible = u.revealed && u.reveal > 0.01 && giftReveal > 0.01 && v < 1;
      u.hover += (((u.hovered && !u.opened) ? 1 : 0) - u.hover) * Math.min(1, dt * 9);
      u.bounce = Math.max(0, u.bounce - dt * 1.5);
      const k = 1 - u.bounce;
      const jump = u.bounce > 0 ? Math.max(0, Math.sin(Math.PI * k)) * 0.22 : 0;
      const pop = v > 0 ? Math.sin(Math.min(1, v) * Math.PI) : 0;
      // 新礼物浮现时从地面轻微升起并带一点弹跳缩放
      gift.position.y = u.baseY + jump + vEase * 1.05 + (1 - rEase) * -0.18 +
        u.hover * 0.045 + Math.sin(elapsed * 1.8 + u.phase) * u.hover * 0.012;
      const shrink = Math.max(0, 1 - vEase);
      gift.scale.setScalar((1 + u.hover * 0.075 + jump * 0.16 + rBounce) * giftReveal * rEase * shrink);
      gift.rotation.y = u.baseRotY + vEase * 1.6;
      gift.rotation.z = Math.sin(elapsed * 2.1 + u.phase) * u.hover * 0.035 + vEase * 0.45;
      const appearGlow = rBounce * 1.4;
      u.glow.material.opacity = (u.hover * 0.42 + u.bounce * 0.34 + pop * 0.85 + appearGlow) * dimFade;
      u.glow.scale.setScalar(0.85 + u.hover * 0.32 + u.bounce * 0.42 + pop * 0.9 + rBounce);
      u.boxMat.emissiveIntensity = (u.hover * 0.5 + u.bounce * 0.7 + pop * 1.1 + appearGlow * 0.6) * dimFade;
      u.ribbonMat.emissiveIntensity = (1 + u.hover * 0.9 + u.bounce * 1.2 + pop * 1.5 + appearGlow) * dimFade;
    }

    starBoost = Math.max(0, starBoost - dt * 0.55);
    // 树顶星星在第四幕「星光降临」才真正亮起；此前完全隐藏，避免环绕视角露出星体/辉光伪影
    const starOn = Math.min(1, Math.max(0, (intro - 0.70) / 0.18));
    starGroup.visible = starOn > 0.01;
    const flare = 1 + starBoost * 1.8;
    starMat.emissiveIntensity = (0.35 + starOn * starBaseEmissive) * flare *
      (0.94 + Math.sin(elapsed * 1.7) * 0.06) * dimFade;
    // 树顶星星在最后一幕才真正亮起：随 starOn 渐显，心形出现时再让位
    starMat.opacity = heartFade * (0.1 + 0.9 * starOn) * dimFade;
    starMesh.scale.setScalar(0.55 + heartFade * 0.45);
    // 收敛树顶光晕：保留五角星清晰轮廓，不过曝成白团
    starGlowMat.opacity = starOn * (0.32 + starBoost * 0.14) * heartFade * dimFade;
    starGlow.scale.setScalar((0.88 + starBoost * 0.6) * (0.97 + Math.sin(elapsed * 1.4) * 0.04));
    starHaloMat.opacity = starOn * (0.07 + starBoost * 0.10) * heartFade * dimFade;
    starHalo.scale.setScalar(1.5 + starBoost * 0.9 + Math.sin(elapsed) * 0.10);
    haloRing.rotation.z = elapsed * 0.16;
    haloRing.material.opacity = starOn * (0.22 + starBoost * 0.22) * heartFade * dimFade;
    // 星星始终正面朝向相机，保证 360° 与环绕运镜下都是完整五角星轮廓
    if (cameraRef) {
      starMesh.lookAt(cameraRef.position);
      starMesh.rotateZ(Math.sin(elapsed * 0.45) * 0.07);
    } else {
      starMesh.rotation.z = Math.sin(elapsed * 0.45) * 0.07;
    }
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

  // 当前可拆的礼物索引：第一个尚未开启且已解锁的礼物。
  // 由于一次只解锁一只、必须拆完前一只才解锁下一只，拆礼顺序必然是 CHRISTMAS 顺序。
  function activeGiftIndex() {
    for (let i = 0; i < gifts.length; i++) {
      if (gifts[i].userData.revealed && !gifts[i].userData.opened) return i;
    }
    return -1;
  }

  function isGiftAvailable(index) {
    return index === activeGiftIndex();
  }

  // 拆开礼物：只允许拆当前解锁的那一只，拆开瞬间解锁下一只；
  // 触发弹跳 → 上浮缩小消失；重复点击或跳序点击返回 false
  function openGift(index) {
    if (!isGiftAvailable(index)) return false;
    const gift = gifts[index];
    const u = gift.userData;
    u.opened = true;
    u.hovered = false;
    u.bounce = 1;
    const next = gifts[index + 1];
    if (next) next.userData.revealed = true;
    return true;
  }

  function isGiftOpened(index) {
    return !!(gifts[index] && gifts[index].userData.opened);
  }

  function getOpenedGiftCount() {
    return gifts.reduce((n, g) => n + (g.userData.opened ? 1 : 0), 0);
  }

  function allGiftsOpened() {
    return getOpenedGiftCount() >= gifts.length;
  }

  // 重新摆回全部礼物（供「再拆一次」与测试使用）：只保留第 1 个可见
  function resetGifts() {
    gifts.forEach((gift, i) => {
      const u = gift.userData;
      u.opened = false;
      u.vanish = 0;
      u.bounce = 0;
      u.hovered = false;
      u.hover = 0;
      u.revealed = i === 0;
      u.reveal = 0;
    });
  }

  function setDim(v) {
    sceneDim = Math.max(0, Math.min(1, v));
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
    openGift, isGiftOpened, isGiftAvailable, activeGiftIndex, resetGifts, setDim, allGiftsOpened,
    get openedGiftCount() { return getOpenedGiftCount(); },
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
    setCamera: (cam) => { cameraRef = cam; },
    starWorldPosition: () => starGroup.getWorldPosition(new THREE.Vector3()),
    lightWorldPosition: (light) => light.mesh.getWorldPosition(new THREE.Vector3())
  };
  return api;
}
