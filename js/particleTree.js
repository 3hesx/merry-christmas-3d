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
  baseRadius: 1.80,
  bottomY: 0.34,
  height: 3.70,
  layers: 12,       // 枝轮层数：软分层，层间靠枝梢下垂充分咬合，无水平圆盘缝
  arms: 16,         // 每层基础枝数
  turns: 1.25,      // 兼容旧字段
  // 轻微不规则起伏：主要层叠轮廓由枝轮 + 枝梢下垂形成
  scallop: (t) => 1 + 0.016 * Math.sin(t * Math.PI * 9.3 + 0.3) + 0.008 * Math.sin(t * Math.PI * 21.7 + 1.1)
};

// ---------- 连续树冠轮廓 ----------
// 半径随高度连续收窄，中下部更饱满、树尖收得锐，接近参考图的宽底尖顶轮廓。
function radiusAt(tier, ripple = true) {
  const t = Math.min(1, Math.max(0, tier));
  const base = TREE_SHAPE.baseRadius * Math.pow(1 - t * 0.985, 0.78);
  return ripple ? base * TREE_SHAPE.scallop(t) : base;
}
function topY(tier) {
  return TREE_SHAPE.bottomY + TREE_SHAPE.height * Math.min(1, Math.max(0, tier));
}

// ---------- 离散松枝骨架 ----------
// 每根主枝有明确的向外伸展方向、根部轻微上扬与末端下垂；一簇簇粒子沿枝轴聚成
// 「松针刷子」。根部高度连续分布（不按整数层量化）+ 黄金角铺方位，相邻枝自然交错遮挡，
// 杜绝水平圆环，也不会糊成均匀粒子云。BRANCHES 只生成一次，粒子与彩灯共用同一套骨架。
function makeBranches() {
  const br = rng(7319);
  const list = [];
  // 对径成对生成：112 对 = 224 根枝，枝数与粒子预算完全不变。
  // 每对两根枝落在相反方位、高度接近，保证任意高度层与任意观察角度下
  // 左右半圆的枝条覆盖严格均衡，杜绝因随机聚簇造成的一侧局部空缺；
  // 高度、角度、长度、下垂各带独立小抖动，保留自然不规则、不形成水平圆环。
  const PAIRS = 112;
  for (let i = 0; i < PAIRS; i++) {
    const u0Base = 0.045 + Math.pow(br(), 1.02) * 0.875; // 0.045 ~ 0.92
    // 黄金角铺方位 + 小抖动，相邻对交错，不排成同心圆
    const baseAngle = (i * PHI + (br() - 0.5) * 0.42) % TWO_PI;
    const bottomTaper = THREE.MathUtils.smoothstep(u0Base, 0.02, 0.20);
    const topTaper = 1 - 0.18 * THREE.MathUtils.smoothstep(u0Base, 0.72, 0.92);
    const reachBase = (0.90 + 0.20 * bottomTaper) * topTaper * (0.84 + br() * 0.30);
    const droopBase = (0.17 + 0.14 * (1 - u0Base)) * (0.55 + 0.45 * bottomTaper) * (0.30 + br() * 1.35);
    const widthBase = (0.26 + 0.16 * (1 - u0Base)) * (0.80 + br() * 0.50);
    const archBase = 0.03 + br() * 0.10;
    const weightBase = (0.86 + 0.34 * (1 - u0Base)) * (0.82 + br() * 0.36);
    for (let s = 0; s < 2; s++) {
      const u0 = THREE.MathUtils.clamp(u0Base + (br() - 0.5) * 0.028, 0.03, 0.93);
      const R = radiusAt(u0);
      // 第二根落在对径方位（+π）并带轻微角抖动
      const angle = (baseAngle + (s ? Math.PI : 0) + (br() - 0.5) * 0.30 + TWO_PI) % TWO_PI;
      const jitter = () => 0.92 + br() * 0.16;
      list.push({
        u0, R, angle,
        reach: reachBase * jitter(),
        droop: droopBase * jitter(),
        width: widthBase * jitter(),
        arch: archBase * jitter(),
        weight: weightBase * jitter(),
        cum: 0
      });
    }
  }
  let acc = 0;
  for (const b of list) { acc += b.weight; b.cum = acc; }
  list.totalWeight = acc;
  return list;
}
const BRANCHES = makeBranches();

function pickBranch(random) {
  const x = random() * BRANCHES.totalWeight;
  let lo = 0, hi = BRANCHES.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (BRANCHES[mid].cum < x) lo = mid + 1; else hi = mid;
  }
  return BRANCHES[lo];
}

/**
 * 在离散枝骨架与三层空间中采样一个点。
 * 五类粒子 + 分区密度：
 *  - core 内层核心（20%）：柔和连续发光核心，填实树心但不堆成白柱
 *  - fill 中层填充（24%）：覆盖枝根到外缘的三角空隙，消除黑色镂空
 *  - branch 外层枝条主体（36%）+ edge 枝梢松针（18%）：挂在离散枝轴上，
 *    向外伸展、末端下垂、细小分叉，构成清晰蓬松的松针枝叶
 *  - dust 外围星尘（2%）：少量独立漂浮
 * surface=true 时贴枝梢外缘供彩灯使用。返回 tier（0 底 1 顶）、s、kind。
 */
export function sampleTreeSurface(random, surface = false) {
  if (surface) {
    // 彩灯沿松枝外段一颗颗贴在枝梢，不悬空、不排成圆环
    const b = pickBranch(random);
    const t = 0.78 + random() * 0.28;
    const r = b.R * (0.12 + b.reach * t);
    const ang = b.angle + (random() + random() - 1) * b.width * 0.5;
    const y = topY(b.u0) + b.arch * Math.sin(Math.min(1, t) * Math.PI)
      - b.R * b.droop * Math.pow(t, 1.5);
    return { x: Math.cos(ang) * r, y, z: Math.sin(ang) * r, tier: b.u0, s: t, kind: 'edge' };
  }

  const roll = random();
  let kind, x, y, z, tier, s;

  if (roll < 0.20) {
    // 内层核心（20%）：中心柔和发光，填住树心且不形成刺眼白柱
    kind = 'core';
    tier = 0.04 + Math.pow(random(), 1.05) * 0.86;
    const R = radiusAt(tier);
    s = Math.pow(random(), 0.72) * 0.56;
    const r = R * s;
    const angle = random() * TWO_PI;
    x = Math.cos(angle) * r;
    z = Math.sin(angle) * r;
    y = topY(tier) + (random() - 0.5) * 0.20;
  } else if (roll < 0.44) {
    // 中层填充（24%）：一半沿枝轴宽幅铺开、一半径向填心，既补实空隙又不形成水平环
    kind = 'fill';
    if (random() < 0.5) {
      const b = pickBranch(random);
      const t = 0.06 + Math.pow(random(), 0.85) * 0.92;
      const spread = b.width * (1.15 + 0.35 * Math.sin(Math.min(1, t) * Math.PI));
      const ang = b.angle + (random() + random() - 1) * spread;
      const rad = b.R * (0.12 + b.reach * t) + (random() - 0.5) * 0.14;
      const arch = b.arch * Math.sin(Math.min(1, t) * Math.PI);
      y = topY(b.u0) + arch - b.R * b.droop * Math.pow(t, 1.5)
        + (random() + random() - 1) * 0.11;
      x = Math.cos(ang) * rad;
      z = Math.sin(ang) * rad;
      tier = b.u0;
      s = t * 0.85;
    } else {
      tier = 0.04 + Math.pow(random(), 1.08) * 0.86;
      const R = radiusAt(tier);
      s = 0.24 + Math.pow(random(), 0.82) * 0.62; // 0.24 ~ 0.86
      const r = R * s * (0.94 + random() * 0.12);
      const angle = random() * TWO_PI;
      x = Math.cos(angle) * r;
      z = Math.sin(angle) * r;
      // 轻微跟随枝的下垂起伏，避免成为光滑圆锥外壳
      y = topY(tier) - R * 0.06 * s + (random() - 0.5) * 0.24;
    }
  } else if (roll < 0.98) {
    // 外层枝条主体（36%）+ 枝梢松针（18%）：挂在同一套离散枝骨架上
    const b = pickBranch(random);
    const isTip = roll >= 0.80;
    kind = isTip ? 'edge' : 'branch';
    // 沿枝轴 t：主体覆盖枝根到枝梢、外层偏梢；略超 1 形成外凸蓬松针尖
    const t = isTip
      ? 0.50 + Math.pow(random(), 0.74) * 0.64   // 0.50 ~ 1.14，针尖参差外伸
      : 0.10 + Math.pow(random(), 0.76) * 0.88;  // 0.10 ~ 0.98
    // 纺锤形横向展幅：枝中段宽、根与梢收窄，外层更蓬松
    const profile = Math.sin(Math.min(1, t) * Math.PI) * 0.70 + 0.30;
    const spread = b.width * profile * (isTip ? 1.35 : 1.15);
    // 约 38% 枝梢粒子做次级角度偏转，形成细小分叉与自然不规则
    const fork = random() < 0.38 && t > 0.42
      ? (random() < 0.5 ? -1 : 1) * (0.45 + random() * 0.85) * b.width
      : 0;
    const ang = b.angle + (random() + random() - 1) * spread + fork;
    const rad = b.R * (0.12 + b.reach * t) + (random() - 0.5) * 0.08;
    const arch = b.arch * Math.sin(Math.min(1, t) * Math.PI);
    const needleThick = (isTip ? 0.092 : 0.080) * (0.45 + 0.55 * t);
    y = topY(b.u0) + arch - b.R * b.droop * Math.pow(t, 1.5)
      + (random() + random() - 1) * needleThick;
    x = Math.cos(ang) * rad;
    z = Math.sin(ang) * rad;
    tier = b.u0;
    s = t;
  } else {
    // 外围星尘（2%）：少量独立漂浮，避开树底与树顶
    kind = 'dust';
    tier = 0.22 + random() * 0.58; // 0.22 ~ 0.80
    const R = radiusAt(tier);
    s = 1.04 + random() * 0.20;
    const r = R * s;
    const angle = random() * TWO_PI;
    x = Math.cos(angle) * r;
    z = Math.sin(angle) * r;
    y = topY(tier) + (random() - 0.5) * 0.22;
  }

  // 树底收紧：形成自然裙摆、减少地面附近散乱粒子，让 9 个礼物盒完整清晰
  if (y < 0.72) {
    const k = THREE.MathUtils.clamp((0.72 - y) / 0.55, 0, 1);
    const maxR = 1.62 - 0.46 * k; // y 越低，允许半径越小
    const r = Math.hypot(x, z);
    if (r > maxR && r > 1e-4) {
      const sc = maxR / r;
      x *= sc; z *= sc;
    }
    if (y < 0.36) y = 0.36 + (0.36 - y) * 0.20;
  }
  // 树尖收束：星星下方不出现独立粒子团
  const ceiling = 3.86;
  if (y > ceiling) y = ceiling - (y - ceiling) * 0.35;

  return { x, y, z, tier, s, kind };
}

// 抖音参考图配色：柔粉主色 → 樱花粉 → 淡兰紫的柔和渐变，避免荧光感与过曝洗白
function makeGradient() {
  return [
    new THREE.Color('#ef7eb6'), // 底部：柔玫瑰粉
    new THREE.Color('#f597cb'), // 中下：柔樱粉
    new THREE.Color('#f7b0da'), // 中部：粉樱
    new THREE.Color('#dfa1e6'), // 中上：粉兰紫
    new THREE.Color('#c8a6ee')  // 树尖：淡兰紫
  ];
}

function gradientAt(stops, t) {
  const x = Math.min(0.9999, Math.max(0, t)) * (stops.length - 1);
  const i = Math.floor(x);
  return stops[i].clone().lerp(stops[i + 1], x - i);
}

const LAVENDER = new THREE.Color('#b48be8');
const SILVER = new THREE.Color('#fff4fb');
const ROSE_GOLD = new THREE.Color('#ffd3ae');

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
  uniform float uDim;      // 终章灯光渐暗：0 正常，1 最暗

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

    float twinkle = 0.80 + 0.20 * sin(uTime * (1.5 + aSeed.y * 2.2) + ph);
    float perspective = 9.0 / max(1.0, -mv.z);
    // 不同视距的粒子给不同亮度：近处枝叶稍亮、远处稍暗，强化 45°/90° 的空间厚度
    float depthShade = clamp(1.16 - (-mv.z - 6.0) * 0.075, 0.66, 1.16);
    float visible = emerge;
    // 汇聚途中粒子略大、透明度降低，形成柔和的运动拖影；落位后恢复清晰
    float inFlight = smoothstep(0.06, 0.34, uIntro) * (1.0 - grow);
    gl_PointSize = clamp(uSize * aSeed.x * visible * perspective * (0.82 + 0.18 * twinkle)
      * (1.0 + inFlight * 0.45), 0.0, 26.0) * uPixelRatio;

    // 心形显现时压暗树尖附近粒子，避免心形被密集亮点淹没
    float topFade = 1.0 - uHeartDim * smoothstep(3.05, 3.9, position.y);
    float dimFade = 1.0 - pow(uDim, 1.2) * 0.995;
    // 颜色不再被放大到过曝：保住玫瑰粉/樱花粉/兰紫的饱和度，仅靠 aSeed.w 与视距控制明暗层次
    vColor = aColor * (0.70 + 0.30 * uBright) * (0.90 + 0.10 * twinkle) * aSeed.w * depthShade * topFade * dimFade;
    vAlpha = visible * (0.55 + 0.30 * twinkle) * (0.55 + 0.45 * uBright) * topFade * (1.0 - 0.20 * inFlight) * dimFade;
  }
`;

const POINT_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    // 更实的粒子核心 + 收窄的柔边，避免大范围光晕把枝叶糊成雾
    float core = smoothstep(0.48, 0.10, d);
    float halo = pow(core, 2.0);
    float alpha = vAlpha * (halo * 0.78 + core * 0.28);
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

    // 色彩：柔粉→樱花粉→淡兰紫渐变，约 8% 兰紫点缀；玫瑰金/珍珠白作细碎晶莹高光
    const c = gradientAt(stops, Math.pow(tier, 1.12));
    if (random() < 0.08) c.lerp(LAVENDER, 0.22 + random() * 0.20);
    const highlight = random();
    // 更多细碎珍珠白亮点而非少量大白斑，贴近参考图「晶莹星点」质感
    const isStar = highlight < 0.048;
    if (isStar) c.lerp(SILVER, 0.76 + random() * 0.20);
    else if (highlight < 0.072) c.lerp(ROSE_GOLD, 0.42 + random() * 0.22);
    else if (kind === 'edge' && highlight < 0.22) c.lerp(SILVER, 0.22 + random() * 0.18);
    if (kind === 'core') c.lerp(SILVER, 0.10); // 核心柔和透亮，避免暗紫斑块
    // 核心柔和发光、中层填充补实枝间空隙、外层枝叶清晰，形成细腻明暗层次且不过曝
    const shade = kind === 'core' ? 0.90 : kind === 'fill' ? 0.96
      : kind === 'branch' ? 1.04 : kind === 'edge' ? 1.12 : 0.78;
    const bottomBoost = 1 + 0.05 * (1 - tier);
    c.multiplyScalar((0.90 + random() * 0.18) * (1 - 0.03 * tier) * shade * bottomBoost);
    if (isStar) c.multiplyScalar(1.30); // 细碎星点适度提亮，避免局部过曝白斑
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    // 尺寸分层：核心中等、填充偏小补实、枝叶主体最饱满清晰、枝梢松针略细，仅星芒略放大
    const sizeBase = kind === 'core' ? 0.58 : kind === 'fill' ? 0.72
      : kind === 'branch' ? 1.14 : kind === 'edge' ? 0.84 : 0.62;
    const sparkle = isStar ? 1.55 : 1.0;
    // 沿枝位置 s 影响尺寸与亮度：枝根偏小偏暗、枝梢偏大偏亮，避免所有粒子同一尺寸
    const radial = THREE.MathUtils.clamp(sp.s, 0, 1.1);
    seeds[i * 4] = (sizeBase + random() * 0.24) * sparkle * (0.80 + 0.28 * radial) * (1.14 - 0.20 * tier);
    seeds[i * 4 + 1] = random();                         // 闪烁相位 / 出场错落
    seeds[i * 4 + 2] = tier * 0.5 + random() * 0.1;      // 生长阈值（下先上后）
    const brightBase = kind === 'core' ? 0.76 : kind === 'fill' ? 0.84
      : kind === 'branch' ? 0.96 : kind === 'edge' ? 1.04 : 0.74;
    seeds[i * 4 + 3] = brightBase * (0.84 + random() * 0.22) * (0.86 + 0.20 * radial);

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
    uSize: { value: QUALITY.particleSize },
    uHeartDim: { value: 0 },
    uDim: { value: 0 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    // 正常混合保留粉紫饱和度：加法混合会让密集重叠粒子迅速累加成纯白雾团
    blending: THREE.NormalBlending,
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
    baseGlow.scale.setScalar(2.9);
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
  let sceneDim = 0; // 终章灯光渐暗强度，由 main.js 驱动
  const api = {
    group, points, halos, heart, starfield,
    get heartMorph() { return heartMorph; },
    get heartBurst() { return heartBurst; },
    setDim: (v) => { sceneDim = Math.max(0, Math.min(1, v)); uniformDim(); },
    onHeartBurst: null,
    stats: { particles: count, halos: halos.length, heartParticles: heartCount, starfield: starCount }
  };
  function uniformDim() { uniforms.uDim.value = sceneDim; }
  uniformDim();

  function update(elapsed, dt, intro) {
    const t = Math.max(0, Math.min(1, intro));
    const dimFade = 1 - Math.pow(sceneDim, 1.2) * 0.995;
    uniforms.uTime.value = elapsed;
    heartUniforms.uTime.value = elapsed;

    // 着色器内部按 uIntro 自行分幕，这里传原始进度；第四幕（约 10 秒后）整体提亮
    uniforms.uIntro.value = t;
    uniforms.uBright.value = 0.22 + 0.78 * THREE.MathUtils.smoothstep(t, 0.72, 0.94);

    // 光环：星空末亮起，粒子风暴期加速旋转，最终定格时收敛为微弱装饰
    const haloFade = THREE.MathUtils.smoothstep(t, 0.06, 0.20);
    const haloSteady = 1 - 0.99 * THREE.MathUtils.smoothstep(t, 0.88, 1);
    const haloSpin = 0.10 + 1.45 * THREE.MathUtils.smoothstep(t, 0.15, 0.66);
    halos.forEach((h, i) => {
      const d = h.userData;
      h.rotation.z = elapsed * d.speed * TWO_PI * haloSpin + i * 0.7;
      h.rotation.x = d.tilt + Math.sin(elapsed * 0.35 + i) * 0.06;
      h.material.opacity = d.opacity * haloFade * haloSteady * dimFade *
        (0.82 + Math.sin(elapsed * 1.6 + i * 1.3) * 0.18);
    });
    if (baseGlow) {
      baseGlow.material.opacity = 0.12 * haloFade * (1 - 0.85 * THREE.MathUtils.smoothstep(t, 0.82, 1)) * dimFade *
        (0.8 + 0.2 * Math.sin(elapsed * 0.9));
    }
    // 微弱星光：第一幕最亮，随后淡入背景持续闪烁
    starMat.opacity = (0.13 + 0.30 * (1 - THREE.MathUtils.smoothstep(t, 0.04, 0.46)) *
      (0.85 + Math.sin(elapsed * 0.7) * 0.15)) * dimFade;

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
    // 树尖星形轮廓只在心形变形期间显现，静止时彻底隐藏，避免星星下方出现独立粒子团
    heartUniforms.uOpacity.value = (introDoneAt >= 0 || introHeart > 0 ? 1 : 0) * heartMorph * dimFade;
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
