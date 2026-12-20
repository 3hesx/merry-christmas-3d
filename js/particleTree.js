import * as THREE from 'three';
import { QUALITY } from './config.js';
import { rng } from './utils.js';

/**
 * 粒子圣诞树（独立视觉模块）
 * ------------------------------------------------------------------
 * 整棵树由单个 THREE.Points + BufferGeometry 绘制，所有粒子在 GPU 上
 * 完成汇聚、生长、呼吸闪烁，不为任何粒子创建独立 Mesh。
 * 接入方式：createParticleTree(parentGroup, { count, glowTexture })
 */

const PHI = 2.399963;
const TWO_PI = Math.PI * 2;

// 树体轮廓常量：lights 等外部装饰在 tree.js 中复用同一套轮廓
export const TREE_SHAPE = {
  baseRadius: 1.72,
  bottomY: 0.34,
  height: 3.62,
  arms: 7,
  turns: 3.2,
  scallop: (t) => 1 + 0.055 * Math.sin(t * Math.PI * 10 + 0.4) + 0.028 * Math.sin(t * Math.PI * 23)
};

// 粉 → 紫 → 淡紫 → 玫瑰金的五段渐变
function makeGradient() {
  return [
    new THREE.Color('#ff79b8'), // 底部：玫瑰粉
    new THREE.Color('#d56cff'), // 中下：兰紫
    new THREE.Color('#927dff'), // 中部：淡紫
    new THREE.Color('#ffb6dc'), // 中上：柔粉
    new THREE.Color('#ffe6d2')  // 顶部：玫瑰金
  ];
}

function gradientAt(stops, t) {
  const x = Math.min(0.9999, Math.max(0, t)) * (stops.length - 1);
  const i = Math.floor(x);
  return stops[i].clone().lerp(stops[i + 1], x - i);
}

const POINT_VERT = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aColor;
  attribute vec4 aSeed;
  attribute vec4 aFlow; // x:轨道半径 y:轨道高度 z:角速度 w:弧线凸起幅度

  uniform float uTime;
  uniform float uIntro;
  uniform float uBright;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uHeartDim; // 心形显现时压暗树尖粒子，让心形清晰可读

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float ph = aSeed.y * 6.2831853;

    // ===== 电影感入场分幕（uIntro 0~1 对应约 8 秒）=====
    // 第一幕 0.08~0.36：粒子从画面四周与远处错落涌现，先卷入旋转光环
    float emerge = smoothstep(0.08 + aSeed.y * 0.10, 0.28 + aSeed.y * 0.10, uIntro);
    // 第三幕 0.34~0.87：按高度自下而上汇聚生长，落位到树身
    float grow = smoothstep(0.34 + aSeed.z * 0.48, 0.58 + aSeed.z * 0.48, uIntro);

    vec3 target = position;
    target.x += sin(uTime * 0.72 + ph) * 0.02 * grow;
    target.y += sin(uTime * 1.08 + ph * 1.7) * 0.014 * grow;
    target.z += cos(uTime * 0.66 + ph) * 0.02 * grow;

    // 第二幕：粒子在几道不同高度/半径的轨道上旋转，随汇聚逐渐加速
    float ang = aFlow.z * uTime * (0.55 + 1.5 * smoothstep(0.16, 0.66, uIntro)) + ph;
    vec3 orbit = vec3(
      cos(ang) * aFlow.x,
      aFlow.y + sin(ang * 2.0 + ph) * 0.10,
      sin(ang) * aFlow.x
    );

    // 远处起点 → 旋转轨道 → 树身：三段混合，避免直线飞行
    vec3 p = mix(aStart, orbit, emerge);
    p = mix(p, target, grow);

    // 螺旋扭转：汇聚途中绕中心旋转，落位后自然归零（无跳变）
    float twist = (1.0 - grow) * (0.42 + aFlow.z * 0.85);
    float cs = cos(twist), sn = sin(twist);
    p.xz = mat2(cs, -sn, sn, cs) * p.xz;

    // 弧线凸起：汇聚中途向外拱起，形成柔和的空间曲线与纵深感
    vec3 arcDir = normalize(vec3(-sin(ang), 0.34, cos(ang)) + vec3(0.0001));
    p += arcDir * aFlow.w * sin(grow * 3.14159265) * (1.0 - grow);

    // 落位后少量粒子继续缓慢环绕树身，保持场景呼吸感
    float roamer = step(0.965, aSeed.y) * smoothstep(0.88, 1.0, uIntro);
    p.x += cos(uTime * 0.26 + ph) * roamer * 0.42;
    p.z += sin(uTime * 0.26 + ph) * roamer * 0.42;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float twinkle = 0.72 + 0.28 * sin(uTime * (1.5 + aSeed.y * 2.2) + ph);
    float perspective = 9.0 / max(1.0, -mv.z);
    float visible = emerge;
    gl_PointSize = clamp(uSize * aSeed.x * visible * perspective * (0.82 + 0.18 * twinkle), 0.0, 24.0) * uPixelRatio;

    // 心形显现时压暗树尖附近粒子，避免心形被密集亮点淹没
    float topFade = 1.0 - uHeartDim * smoothstep(3.05, 3.9, position.y);
    vColor = aColor * (0.40 + 0.60 * uBright) * (0.82 + 0.18 * twinkle) * aSeed.w * topFade;
    vAlpha = visible * (0.22 + 0.44 * twinkle) * (0.38 + 0.62 * uBright) * topFade;
  }
`;

const POINT_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.02, d);
    float halo = pow(core, 3.0);
    float alpha = vAlpha * (halo * 0.9 + core * 0.32);
    gl_FragColor = vec4(vColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// 心形粒子：在星形轮廓与心形之间插值，uMorph 由外部动画驱动
const HEART_VERT = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aColor;
  attribute vec3 aSeed;

  uniform float uTime;
  uniform float uMorph;
  uniform float uOpacity;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float ph = aSeed.z * 6.2831853;
    vec3 p = mix(aStart, position, uMorph);
    p.x += sin(uTime * 1.1 + ph) * 0.016;
    p.y += sin(uTime * 1.5 + ph) * 0.014;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float twinkle = 0.7 + 0.3 * sin(uTime * (2.0 + aSeed.z * 2.5) + ph);
    float perspective = 9.0 / max(1.0, -mv.z);
    gl_PointSize = clamp(aSeed.x * perspective * (0.7 + 0.3 * twinkle), 0.0, 20.0) * uPixelRatio;
    vColor = aColor * (0.8 + 0.2 * twinkle);
    vAlpha = uOpacity * (0.45 + 0.55 * twinkle) * (0.55 + 0.45 * uMorph);
  }
`;

export function createParticleTree(parent, options = {}) {
  const group = new THREE.Group();
  parent.add(group);

  const random = rng(90210);
  const stops = makeGradient();
  const count = options.count || QUALITY.particleCount;
  const heartCount = options.heartCount || QUALITY.heartParticleCount;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, QUALITY.maxPixelRatio);

  // ---------- 树身粒子 ----------
  const positions = new Float32Array(count * 3);
  const starts = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  const flows = new Float32Array(count * 4); // 轨道半径/高度/角速度/弧线幅度

  for (let i = 0; i < count; i++) {
    // tier：0 底部 → 1 树顶；幂次让底部粒子更密，轮廓更饱满
    const tier = Math.pow(random(), 1.18); // 指数 >1：粒子向底部集中，避免树顶堆叠成亮柱
    const shell = random() < 0.58;
    const radial = shell ? 0.72 + random() * 0.3 : Math.sqrt(random()) * 0.78;
    let radius = TREE_SHAPE.baseRadius * Math.pow(1 - tier, 0.92) * TREE_SHAPE.scallop(tier) * radial;
    if (tier < 0.13) radius += (0.13 - tier) * 2.6; // 底部裙摆
    radius *= 0.94 + random() * 0.12;

    // 约 68% 粒子沿螺旋臂分布，其余均匀填充内部，避免空洞与“单层壳”
    let angle;
    if (random() < 0.68) {
      const arm = i % TREE_SHAPE.arms;
      angle = (arm / TREE_SHAPE.arms) * TWO_PI + tier * TREE_SHAPE.turns * TWO_PI + (random() - 0.5) * 0.52;
    } else {
      angle = random() * TWO_PI;
    }

    const y = TREE_SHAPE.bottomY + tier * TREE_SHAPE.height + (random() - 0.5) * 0.09
      + Math.sin(angle * 3 + tier * 8) * 0.022;

    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(angle) * radius;

    // 汇聚起点：围绕中心的球壳，来自四面八方
    const sa = random() * TWO_PI;
    const se = Math.acos(2 * random() - 1);
    const sr = 3.4 + random() * 3.4;
    starts[i * 3] = sr * Math.sin(se) * Math.cos(sa);
    starts[i * 3 + 1] = 0.2 + random() * 4.6;
    starts[i * 3 + 2] = sr * Math.sin(se) * Math.sin(sa);

    const c = gradientAt(stops, tier);
    c.lerp(stops[2], random() * 0.16);
    c.multiplyScalar((0.74 + random() * 0.4) * (1 - 0.22 * tier));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    seeds[i * 4] = (0.58 + random() * 0.82) * (1 - 0.14 * tier); // 尺寸，树顶略小避免堆叠
    seeds[i * 4 + 1] = random();                         // 闪烁相位 / 出场错落
    seeds[i * 4 + 2] = tier * 0.5 + random() * 0.1;      // 生长阈值（下先上后）
    seeds[i * 4 + 3] = 0.72 + random() * 0.4;            // 亮度

    // 每颗粒子属于三道高度/半径不同的光环之一，角速度有正有负，形成交织星尘
    const ring = i % 3;
    const orbitR = [2.42, 1.66, 0.98][ring] * (0.84 + random() * 0.32);
    const orbitY = [0.78, 1.88, 2.92][ring] + (random() - 0.5) * 0.34;
    const orbitSpeed = [0.21, -0.30, 0.43][ring] * (0.78 + random() * 0.44);
    flows[i * 4] = orbitR;
    flows[i * 4 + 1] = orbitY;
    flows[i * 4 + 2] = orbitSpeed;
    flows[i * 4 + 3] = (random() - 0.5) * 0.92;          // 弧线凸起，正负交错
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aStart', new THREE.BufferAttribute(starts, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geo.setAttribute('aFlow', new THREE.BufferAttribute(flows, 4));
  geo.computeBoundingSphere();

  const uniforms = {
    uTime: { value: 0 },
    uIntro: { value: 0 },
    uBright: { value: 0 },
    uPixelRatio: { value: pixelRatio },
    uSize: { value: 3.1 },
    uHeartDim: { value: 0 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: true
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  group.add(points);

  // ---------- 开场旋转光环 ----------
  const halos = [
    { r: 2.05, y: 0.72, tilt: 0.12, speed: 0.22, color: 0xff8fd0, opacity: 0.5 },
    { r: 1.42, y: 1.85, tilt: -0.22, speed: -0.34, color: 0xb69cff, opacity: 0.4 },
    { r: 0.82, y: 2.95, tilt: 0.3, speed: 0.48, color: 0xffc6e8, opacity: 0.34 }
  ].map((d) => {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(d.r, 0.012, 6, 96),
      new THREE.MeshBasicMaterial({
        color: d.color, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
      })
    );
    mesh.position.y = d.y;
    mesh.rotation.x = d.tilt;
    mesh.userData = d;
    group.add(mesh);
    return mesh;
  });

  const glowTexture = options.glowTexture || null;
  let baseGlow = null;
  if (glowTexture) {
    baseGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color: 0xff9ed8, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    }));
    baseGlow.position.y = 0.55;
    baseGlow.scale.setScalar(4.2);
    group.add(baseGlow);
  }

  // ---------- 微弱星光：开场第一幕的深梅紫空间点缀（单个 Points，非逐粒子 Mesh）----------
  const starCount = Math.max(48, Math.round(count * 0.016));
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const a = random() * TWO_PI;
    const u = random() * 2 - 1;
    const r = 17 + random() * 11;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    starPos[i * 3] = r * s * Math.cos(a);
    starPos[i * 3 + 1] = 1.2 + u * r * 0.55;
    starPos[i * 3 + 2] = r * s * Math.sin(a);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xffe9f7, size: 0.14, map: glowTexture || null,
    transparent: true, opacity: 0.3, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false
  });
  const starfield = new THREE.Points(starGeo, starMat);
  starfield.frustumCulled = false;
  group.add(starfield);

  // ---------- 树顶心形粒子 ----------
  const heartGeo = new THREE.BufferGeometry();
  const hPos = new Float32Array(heartCount * 3);
  const hStart = new Float32Array(heartCount * 3);
  const hColor = new Float32Array(heartCount * 3);
  const hSeed = new Float32Array(heartCount * 3);
  const heartStops = [
    new THREE.Color('#ff9ed8'), new THREE.Color('#c79bff'), new THREE.Color('#fff0fb')
  ];
  for (let i = 0; i < heartCount; i++) {
    // 起始：星形轮廓（与树顶星星呼应）
    const a = (i / heartCount) * TWO_PI;
    const sr = 0.25 + 0.13 * Math.cos(5 * a);
    hStart[i * 3] = Math.cos(a) * sr;
    hStart[i * 3 + 1] = Math.sin(a) * sr;
    hStart[i * 3 + 2] = (random() - 0.5) * 0.02;

    // 目标：心形曲线。约 2/3 粒子贴近轮廓、1/3 填充内部，使心形边界清晰可辨
    const t = random() * TWO_PI;
    const s = random() < 0.66 ? 0.93 + random() * 0.09 : Math.sqrt(random()) * 0.88;
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    hPos[i * 3] = hx * 0.068 * s;
    hPos[i * 3 + 1] = hy * 0.068 * s + 0.03;
    hPos[i * 3 + 2] = (random() - 0.5) * 0.09;

    const c = heartStops[i % heartStops.length].clone().multiplyScalar(1.0 + random() * 0.4);
    hColor[i * 3] = c.r;
    hColor[i * 3 + 1] = c.g;
    hColor[i * 3 + 2] = c.b;
    hSeed[i * 3] = 4.4 + random() * 3.2;   // 尺寸：略大以便从树尖中辨认
    hSeed[i * 3 + 1] = random() * 1.4;     // 尺寸扰动备用
    hSeed[i * 3 + 2] = random();           // 闪烁相位
  }
  heartGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
  heartGeo.setAttribute('aStart', new THREE.BufferAttribute(hStart, 3));
  heartGeo.setAttribute('aColor', new THREE.BufferAttribute(hColor, 3));
  heartGeo.setAttribute('aSeed', new THREE.BufferAttribute(hSeed, 3));

  const heartUniforms = {
    uTime: { value: 0 },
    uMorph: { value: 0 },
    uOpacity: { value: 0 },
    uPixelRatio: { value: pixelRatio }
  };
  const heartMat = new THREE.ShaderMaterial({
    uniforms: heartUniforms,
    vertexShader: HEART_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: true
  });
  const heart = new THREE.Points(heartGeo, heartMat);
  heart.position.set(0, 4.1, 0.04);
  heart.frustumCulled = false;
  group.add(heart);

  // ---------- 状态 ----------
  let introDoneAt = -1;
  let heartMorph = 0;
  let heartBurst = false;
  let lastMorph = 0;
  const api = {
    group, points, halos, heart, starfield,
    get heartMorph() { return heartMorph; },
    get heartBurst() { return heartBurst; },
    onHeartBurst: null,
    stats: { particles: count, halos: halos.length, heartParticles: heartCount, starfield: starCount }
  };

  function update(elapsed, dt, intro) {
    const t = Math.max(0, Math.min(1, intro));
    uniforms.uTime.value = elapsed;
    heartUniforms.uTime.value = elapsed;

    // 着色器内部按 uIntro 自行分幕，这里传原始进度；亮度在 6~8 秒逐步增强
    uniforms.uIntro.value = t;
    uniforms.uBright.value = 0.22 + 0.78 * THREE.MathUtils.smoothstep(t, 0.66, 0.95);

    // 光环：0~0.16 先亮起，0.16~0.70 随汇聚加速，末尾收敛为装饰环
    const haloFade = THREE.MathUtils.smoothstep(t, 0.0, 0.16);
    const haloSteady = 1 - 0.42 * THREE.MathUtils.smoothstep(t, 0.82, 1);
    const haloSpin = 0.10 + 1.45 * THREE.MathUtils.smoothstep(t, 0.16, 0.70);
    halos.forEach((h, i) => {
      const d = h.userData;
      h.rotation.z = elapsed * d.speed * TWO_PI * haloSpin + i * 0.7;
      h.rotation.x = d.tilt + Math.sin(elapsed * 0.35 + i) * 0.06;
      h.material.opacity = d.opacity * haloFade * haloSteady *
        (0.82 + Math.sin(elapsed * 1.6 + i * 1.3) * 0.18);
    });
    if (baseGlow) {
      baseGlow.material.opacity = 0.30 * haloFade * (0.8 + 0.2 * Math.sin(elapsed * 0.9));
    }
    // 微弱星光：第一幕最亮，随后淡入背景持续闪烁
    starMat.opacity = 0.13 + 0.30 * (1 - THREE.MathUtils.smoothstep(t, 0.04, 0.46)) *
      (0.85 + Math.sin(elapsed * 0.7) * 0.15);

    // 树顶：入场第 6.9~7.6 秒短暂变成心形，随后恢复并进入常规 16 秒循环
    const introHeart = t < 1
      ? THREE.MathUtils.smoothstep(t, 0.82, 0.87) * (1 - THREE.MathUtils.smoothstep(t, 0.91, 0.97))
      : 0;
    if (introDoneAt < 0 && t >= 1) introDoneAt = elapsed;
    let cycleMorph = 0;
    if (introDoneAt >= 0) {
      const since = elapsed - introDoneAt - 1.2;
      if (since >= 0) {
        const cycle = since % 16;
        if (cycle < 1.2) cycleMorph = THREE.MathUtils.smoothstep(cycle, 0, 1.2);
        else if (cycle < 4.2) cycleMorph = 1;
        else if (cycle < 5.4) cycleMorph = 1 - THREE.MathUtils.smoothstep(cycle - 4.2, 0, 1.2);
      }
    }
    heartMorph = Math.max(introHeart, cycleMorph);
    heartUniforms.uMorph.value = heartMorph;
    heartUniforms.uOpacity.value = (introDoneAt >= 0 || introHeart > 0 ? 1 : 0) * (0.35 + 0.65 * heartMorph);
    uniforms.uHeartDim.value = heartMorph * 0.82;
    heartBurst = false;
    if (lastMorph < 0.5 && heartMorph >= 0.5 && api.onHeartBurst) {
      api.onHeartBurst();
      heartBurst = true;
    }
    lastMorph = heartMorph;
  }

  api.update = update;
  return api;
}
