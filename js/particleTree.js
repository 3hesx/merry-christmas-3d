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

// 树体轮廓常量：粒子与彩灯共用同一套树形采样（见 sampleTreeSurface）
// 保留旧字段以兼容历史验收脚本；造型由 radiusAt + sampleTreeSurface 决定。
export const TREE_SHAPE = {
  baseRadius: 1.82,
  bottomY: 0.34,
  height: 3.66,
  layers: 13,       // 枝簇层数：更多更薄，层间交错重叠、无水平断层
  arms: 12,         // 每层基础枝簇数
  turns: 1.05,      // 层间枝簇轻微旋转，避免机械对齐
  // 连续起伏：叠加两组不同频率的波纹，形成自然的层叠凹凸，幅度很小不产生断层
  scallop: (t) => 1 + 0.05 * Math.sin(t * Math.PI * 12 + 0.3) + 0.02 * Math.sin(t * Math.PI * 26)
};

// ---------- 连续树冠轮廓 ----------
// 半径随高度连续收窄，叠加细密起伏：既不是单调光滑圆锥，也没有离散的水平光环断层。
function radiusAt(tier, ripple = true) {
  const t = Math.min(1, Math.max(0, tier));
  const base = TREE_SHAPE.baseRadius * Math.pow(1 - t * 0.965, 0.92);
  return ripple ? base * TREE_SHAPE.scallop(t) : base;
}
function topY(tier) {
  return TREE_SHAPE.bottomY + TREE_SHAPE.height * Math.min(1, Math.max(0, tier));
}

/**
 * 在密集蓬松的圣诞树上采样一个点。
 * 四类粒子：A 主体填充（连续体积，填补中心）、B 枝叶主体（层叠枝簇）、
 * C 枝叶边缘（细密蓬松轮廓）、D 漂浮星尘。surface=true 时只取外缘，供彩灯贴附。
 * 返回 tier（0 底 1 顶，用于生长顺序与色彩渐变）、s、kind。
 */
export function sampleTreeSurface(random, surface = false) {
  if (surface) {
    // 彩灯：贴在外缘枝梢，角度充分散开，避免灯珠排成直线或埋进树体
    const u = Math.pow(random(), 0.92);
    const R = radiusAt(u);
    const branches = TREE_SHAPE.arms + Math.floor(random() * 4);
    const b = Math.floor(random() * branches);
    const angle = (b / branches) * TWO_PI + u * TREE_SHAPE.turns + (random() - 0.5) * 0.62;
    const s = 0.86 + random() * 0.13;
    const r = R * s;
    const droop = 0.07 + 0.05 * (1 - u);
    const y = topY(u) + 0.05 * (1 - s) - R * droop * Math.pow(s, 1.5) + (random() - 0.5) * 0.09;
    return { x: Math.cos(angle) * r, y, z: Math.sin(angle) * r, tier: u, s, kind: 'edge' };
  }

  const roll = random();
  let kind, tier, s, r, angle, y;

  if (roll < 0.38) {
    // A 主体填充（约38%）：连续体积，中心到外缘都有粒子。
    // 径向 pow<1 均匀铺开且略偏外，中心不空、也不聚成一根直线光柱；
    // 高度连续抖动让相邻层互相咬合，消除水平带。
    kind = 'fill';
    tier = Math.pow(random(), 0.86);
    const R = radiusAt(tier);
    // 面积均匀分布（sqrt）：中心到外缘连续密实，不会聚成一根过亮的光柱
    s = Math.sqrt(random()) * 0.92;
    r = R * s;
    angle = random() * TWO_PI;
    y = topY(tier) + (random() - 0.5) * 0.20;
  } else if (roll < 0.78) {
    // B 枝叶主体（约40%）：一簇簇向外伸展、末端下垂的枝，
    // 簇内聚拢、簇间交叠，相邻层相位错开形成前后遮挡。
    kind = 'branch';
    const layer = Math.floor(random() * TREE_SHAPE.layers);
    const lu = layer / (TREE_SHAPE.layers - 1);
    tier = Math.min(1, Math.max(0, lu + (random() - 0.5) * 0.06));
    const R = radiusAt(lu);
    const branches = TREE_SHAPE.arms + (layer % 4) + Math.floor(random() * 3);
    const b = Math.floor(random() * branches);
    // 角度扩散收紧：每根枝成为可辨的"小刷子簇"，簇间留缝隙形成蓬松层次
    const sub = random() < 0.5 ? -1 : 1;
    // 枝根不落在轴心，而是从内芯半径起始：避免所有枝条汇聚成中心光柱
    s = 0.24 + random() * 0.76;
    const twig = (layer % 2 ? 0.5 : 0) + sub * (random() < 0.34 ? 0.5 : 0); // 分叉感
    angle = (b + twig) / branches * TWO_PI + lu * TREE_SHAPE.turns
      + (random() - 0.5) * (0.10 + s * 0.24);
    r = R * s * (0.90 + random() * 0.20);
    const droop = 0.07 + 0.05 * (1 - lu);
    y = topY(lu) + 0.05 * (1 - s) - R * droop * Math.pow(s, 1.5) + (random() - 0.5) * 0.14;
  } else if (roll < 0.95) {
    // C 枝叶边缘（约17%）：细密蓬松的枝梢轮廓，粒子更小更亮、分布更散。
    kind = 'edge';
    const layer = Math.floor(random() * TREE_SHAPE.layers);
    const lu = layer / (TREE_SHAPE.layers - 1);
    tier = Math.min(1, Math.max(0, lu + (random() - 0.5) * 0.07));
    const R = radiusAt(lu);
    const branches = TREE_SHAPE.arms + (layer % 4) + 1;
    const b = Math.floor(random() * branches);
    s = 0.74 + random() * 0.34;
    // 边缘粒子同样按小簇聚集而不是均匀铺圈，形成细密的松针般蓬松边缘
    angle = (b / branches) * TWO_PI + lu * TREE_SHAPE.turns
      + (random() - 0.5) * (0.14 + s * 0.30);
    r = R * s;
    const droop = 0.08 + 0.05 * (1 - lu);
    y = topY(lu) - R * droop * Math.pow(s, 1.5) + (random() - 0.5) * 0.16;
  } else {
    // D 漂浮星尘（约5%）：树体外围缓慢漂浮，增加梦幻纵深。
    kind = 'dust';
    tier = random();
    const R = radiusAt(tier);
    s = 1.02 + random() * 0.32;
    r = R * s;
    angle = random() * TWO_PI;
    y = topY(tier) + (random() - 0.5) * 0.55;
  }

  return { x: Math.cos(angle) * r, y, z: Math.sin(angle) * r, tier, s, kind };
}

// 向参考图靠近的渐变：玫瑰粉 / 樱花粉为主，中段兰紫，树尖玫瑰金与银白
function makeGradient() {
  return [
    new THREE.Color('#ff9ed8'), // 底部：樱花粉
    new THREE.Color('#ff7bc7'), // 中下：玫瑰粉
    new THREE.Color('#e58aff'), // 中部偏下：淡兰紫
    new THREE.Color('#b79cff'), // 中上：兰紫
    new THREE.Color('#ffe8d8')  // 树尖：玫瑰金 / 暖银白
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

    // ===== 五幕电影感入场（uIntro 0~1 对应约 13 秒）=====
    // 第一幕 0~0.15 星空建立；第二幕 0.15~0.38 粒子风暴：粒子错落涌现，卷入旋转光环
    float emerge = smoothstep(0.10 + aSeed.y * 0.08, 0.30 + aSeed.y * 0.08, uIntro);
    // 第三幕 0.38~0.80：按高度自下而上汇聚生长，内部填充与枝叶同步落位到树身
    float grow = smoothstep(0.38 + aSeed.z * 0.30, 0.66 + aSeed.z * 0.30, uIntro);

    vec3 target = position;
    target.x += sin(uTime * 0.72 + ph) * 0.02 * grow;
    target.y += sin(uTime * 1.08 + ph * 1.7) * 0.014 * grow;
    target.z += cos(uTime * 0.66 + ph) * 0.02 * grow;

    // 第二幕：粒子在四道不同高度/半径的轨道上旋转，随汇聚逐渐加速
    float ang = aFlow.z * uTime * (0.55 + 1.5 * smoothstep(0.15, 0.62, uIntro)) + ph;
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
    // 汇聚途中粒子略大、透明度降低，形成柔和的运动拖影；落位后恢复清晰
    float inFlight = smoothstep(0.06, 0.34, uIntro) * (1.0 - grow);
    gl_PointSize = clamp(uSize * aSeed.x * visible * perspective * (0.82 + 0.18 * twinkle)
      * (1.0 + inFlight * 0.45), 0.0, 26.0) * uPixelRatio;

    // 心形显现时压暗树尖附近粒子，避免心形被密集亮点淹没
    float topFade = 1.0 - uHeartDim * smoothstep(3.05, 3.9, position.y);
    vColor = aColor * (0.45 + 0.72 * uBright) * (0.82 + 0.18 * twinkle) * aSeed.w * topFade;
    vAlpha = visible * (0.26 + 0.50 * twinkle) * (0.38 + 0.62 * uBright) * topFade * (1.0 - 0.26 * inFlight);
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
    // 最终汇聚位置就是新的密集树形：入场 shader 直接 mix 到 position，不存在先圆锥后跳变
    const sp = sampleTreeSurface(random);
    const tier = sp.tier;
    const kind = sp.kind;

    positions[i * 3] = sp.x;
    positions[i * 3 + 1] = sp.y;
    positions[i * 3 + 2] = sp.z;

    // 汇聚起点：绝大多数来自远处球壳；约 3% 从镜头近处掠过，制造前景纵深
    if (random() < 0.03) {
      starts[i * 3] = (random() - 0.5) * 8.4;
      starts[i * 3 + 1] = 0.4 + random() * 4.0;
      starts[i * 3 + 2] = 5.2 + random() * 3.4;
    } else {
      const sa = random() * TWO_PI;
      const se = Math.acos(2 * random() - 1);
      const sr = 3.6 + random() * 4.2;
      starts[i * 3] = sr * Math.sin(se) * Math.cos(sa);
      starts[i * 3 + 1] = 0.2 + random() * 4.8;
      starts[i * 3 + 2] = sr * Math.sin(se) * Math.sin(sa);
    }

    // 色彩：主体樱花粉/玫瑰粉，局部兰紫，树尖玫瑰金；非线性 tier 让粉色区域更广
    const c = gradientAt(stops, Math.pow(tier, 1.22));
    c.lerp(stops[1], random() * 0.12);
    const shade = kind === 'fill' ? 0.74 : kind === 'branch' ? 0.94 : kind === 'edge' ? 1.06 : 0.86;
    c.multiplyScalar((0.80 + random() * 0.40) * (1 - 0.14 * tier) * shade);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    // 尺寸：填充细小柔和、枝叶中等、边缘细密偏亮，约 3% 星芒更亮更大
    const sizeBase = kind === 'fill' ? 0.50 : kind === 'branch' ? 0.76 : kind === 'edge' ? 0.92 : 0.68;
    const sparkle = kind === 'edge' && random() < 0.035 ? 1.9 : 1.0;
    seeds[i * 4] = (sizeBase + random() * 0.34) * sparkle * (1 - 0.10 * tier);
    seeds[i * 4 + 1] = random();                         // 闪烁相位 / 出场错落
    seeds[i * 4 + 2] = tier * 0.5 + random() * 0.1;      // 生长阈值（下先上后）
    const brightBase = kind === 'fill' ? 0.64 : kind === 'branch' ? 0.88 : kind === 'edge' ? 1.06 : 0.80;
    seeds[i * 4 + 3] = brightBase * (0.82 + random() * 0.36);

    // 每颗粒子属于四道高度/半径不同的光环之一，角速度有正有负，形成交织星尘
    const ring = i % 4;
    const orbitR = [2.90, 2.05, 1.30, 0.66][ring] * (0.82 + random() * 0.38);
    const orbitY = [0.58, 1.48, 2.50, 3.35][ring] + (random() - 0.5) * 0.46;
    const orbitSpeed = [0.18, -0.26, 0.35, -0.44][ring] * (0.78 + random() * 0.44);
    flows[i * 4] = orbitR;
    flows[i * 4 + 1] = orbitY;
    flows[i * 4 + 2] = orbitSpeed;
    flows[i * 4 + 3] = (random() - 0.5) * 1.05;          // 弧线凸起，正负交错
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
    uSize: { value: 3.3 },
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
    { r: 2.78, y: 0.58, tilt: 0.20, speed: 0.18, color: 0xff8fd0, opacity: 0.44 },
    { r: 1.94, y: 1.62, tilt: -0.30, speed: -0.26, color: 0xb69cff, opacity: 0.38 },
    { r: 1.10, y: 2.82, tilt: 0.38, speed: 0.40, color: 0xffc6e8, opacity: 0.34 }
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

    // 着色器内部按 uIntro 自行分幕，这里传原始进度；第四幕（约 10 秒后）整体提亮
    uniforms.uIntro.value = t;
    uniforms.uBright.value = 0.22 + 0.78 * THREE.MathUtils.smoothstep(t, 0.72, 0.94);

    // 光环：星空末亮起，粒子风暴期加速旋转，最终定格时收敛为微弱装饰
    const haloFade = THREE.MathUtils.smoothstep(t, 0.06, 0.20);
    const haloSteady = 1 - 0.94 * THREE.MathUtils.smoothstep(t, 0.88, 1);
    const haloSpin = 0.10 + 1.45 * THREE.MathUtils.smoothstep(t, 0.15, 0.66);
    halos.forEach((h, i) => {
      const d = h.userData;
      h.rotation.z = elapsed * d.speed * TWO_PI * haloSpin + i * 0.7;
      h.rotation.x = d.tilt + Math.sin(elapsed * 0.35 + i) * 0.06;
      h.material.opacity = d.opacity * haloFade * haloSteady *
        (0.82 + Math.sin(elapsed * 1.6 + i * 1.3) * 0.18);
    });
    if (baseGlow) {
      baseGlow.material.opacity = 0.30 * haloFade * (1 - 0.85 * THREE.MathUtils.smoothstep(t, 0.82, 1)) *
        (0.8 + 0.2 * Math.sin(elapsed * 0.9));
    }
    // 微弱星光：第一幕最亮，随后淡入背景持续闪烁
    starMat.opacity = 0.13 + 0.30 * (1 - THREE.MathUtils.smoothstep(t, 0.04, 0.46)) *
      (0.85 + Math.sin(elapsed * 0.7) * 0.15);

    // 树顶：第四幕约 11~12 秒短暂变成心形，随后恢复并进入常规 16 秒循环
    const introHeart = t < 1
      ? THREE.MathUtils.smoothstep(t, 0.86, 0.90) * (1 - THREE.MathUtils.smoothstep(t, 0.93, 0.98))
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
