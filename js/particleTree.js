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

// 采样一根「松枝」的骨架：软分层高度 + 交错方位。
// 层内高度用三角分布连续散布、且枝梢大幅下垂跨越相邻层，因此俯仰角看不到圆盘缝；
// 但同一枝轮的枝共享起 elevation，正面能读出参考图那种一层层向外伸展下垂的枝轮。
function branchCluster(random) {
  const L = TREE_SHAPE.layers;
  // 层号偏下：宽底需要更多枝轮密度
  const layer = Math.floor(Math.pow(random(), 1.18) * L);
  const gap = 1 / (L - 1);
  // 枝轮基准高度带随机偏移，打散整齐的水平条纹
  const u = Math.min(1, Math.max(0, layer / (L - 1) + (random() - 0.5) * gap * 0.62));
  // 层内连续散布（三角分布）：带宽略大于层间距，既让枝轮蓬松咬合无水平圆盘缝，
  // 又保留一层层向外伸展、略微下垂的松枝簇轮廓
  const tier = Math.min(1, Math.max(0,
    u + (random() + random() - 1) * gap * 1.10));
  const R = radiusAt(u);
  // 每层枝数：底部多而长、顶部少而短
  const branches = Math.max(8, Math.round(TREE_SHAPE.arms * (0.52 + 0.58 * (1 - u))));
  const b = Math.floor(random() * branches);
  // 相邻层半枝位错开 + 层间旋转，避免枝簇排成机械同心圆
  const angle = ((b + (layer % 2) * 0.5) / branches) * TWO_PI + layer * 0.42
    + (random() - 0.5) * (TWO_PI / branches) * 0.34;
  return { tier, u, R, angle, branches };
}

/**
 * 在密集蓬松的圣诞树上采样一个点。
 * 四类粒子：A 主体填充（连续体积，填补中心）、B 枝叶主体（一簇簇向外伸展下垂的松枝束）、
 * C 枝叶边缘（枝梢外凸的细密蓬松针叶）、D 漂浮星尘。surface=true 时只取外缘，供彩灯贴附。
 * 返回 tier（0 底 1 顶，用于生长顺序与色彩渐变）、s、kind。
 */
export function sampleTreeSurface(random, surface = false) {
  if (surface) {
    // 彩灯：贴在下垂枝轮的外缘枝梢，角度充分散开，避免灯珠排成直线或埋进树体
    const L = TREE_SHAPE.layers;
    const layer = Math.floor(Math.pow(random(), 1.06) * L);
    const u = layer / (L - 1);
    const R = radiusAt(u);
    const branches = Math.max(8, Math.round(TREE_SHAPE.arms * (0.52 + 0.58 * (1 - u))));
    const b = Math.floor(random() * branches);
    const angle = ((b + (layer % 2) * 0.5) / branches) * TWO_PI + layer * 0.42
      + (random() - 0.5) * (TWO_PI / branches) * 0.90;
    const s = 0.84 + random() * 0.24;
    const r = R * s;
    const droop = 0.24 + 0.10 * (1 - u);
    const y = topY(u) + 0.09 * (1 - s) - R * droop * Math.pow(s, 1.5) + (random() - 0.5) * 0.10;
    return { x: Math.cos(angle) * r, y, z: Math.sin(angle) * r, tier: u, s, kind: 'edge' };
  }

  const roll = random();
  let kind, tier, s, r, angle, y;

  if (roll < 0.22) {
    // A 主体填充（约22%）：柔和暗底托起外层松枝束，收在树体内侧，不与外围枝叶混成均匀雾团
    kind = 'fill';
    tier = Math.pow(random(), 1.18);
    const R = radiusAt(tier);
    s = Math.pow(random(), 0.92) * 0.78;
    r = R * s;
    angle = random() * TWO_PI;
    y = topY(tier) + (random() - 0.5) * 0.18;
  } else if (roll < 0.88) {
    // B 枝叶主体（约66%）：一簇簇从枝轮向外伸展、末端明显下垂的松针束。
    // 角度扩散更窄，让同一枝路的粒子堆成清晰的「小刷子」，簇间留缝读出松枝层次。
    kind = 'branch';
    const c = branchCluster(random);
    tier = c.tier;
    const sub = random() < 0.5 ? -1 : 1;
    // 枝路偏向外梢但中段更密（pow<1），s 可达 1.16 使枝尖外凸，边缘呈蓬松锯齿而非笔直锥边
    s = 0.10 + Math.pow(random(), 0.68) * 1.06;
    const twig = sub * (random() < 0.42 ? (TWO_PI / c.branches) * 0.30 : 0);
    // 更窄角度抖动：粒子沿同一条松枝聚成清晰的「小刷子」，簇间留缝读出枝束
    angle = c.angle + twig + (random() - 0.5) * (0.014 + s * 0.048);
    r = c.R * s * (0.94 + random() * 0.12);
    const droop = (0.22 + 0.10 * (1 - c.u)) * (0.88 + random() * 0.28);
    y = topY(c.u) + 0.09 * (1 - s) - c.R * droop * Math.pow(s, 1.5) + (random() - 0.5) * 0.06;
  } else if (roll < 0.985) {
    // C 枝叶边缘（约10.5%）：枝梢外伸的蓬松针叶，成小簇聚集、外凸偏亮
    kind = 'edge';
    const c = branchCluster(random);
    tier = c.tier;
    s = 0.90 + Math.pow(random(), 0.68) * 0.30;
    angle = c.angle + (random() - 0.5) * (0.03 + s * 0.07);
    r = c.R * s;
    const droop = (0.22 + 0.10 * (1 - c.u)) * (0.88 + random() * 0.28);
    y = topY(c.u) - c.R * droop * Math.pow(s, 1.5) + (random() - 0.5) * 0.07;
  } else {
    // D 漂浮星尘（约1.5%）：仅少量从边缘缓慢飘散，减少底部过度扩散
    kind = 'dust';
    tier = 0.18 + random() * 0.80;
    const R = radiusAt(tier);
    s = 1.02 + random() * 0.20;
    r = R * s;
    angle = random() * TWO_PI;
    y = topY(tier) + (random() - 0.5) * 0.30;
  }

  return { x: Math.cos(angle) * r, y, z: Math.sin(angle) * r, tier, s, kind };
}

// 抖音参考图配色：柔和玫瑰粉 → 樱花粉 → 兰紫的明显渐变，避免荧光感与过曝洗白
function makeGradient() {
  return [
    new THREE.Color('#e86ca8'), // 底部：玫瑰粉（柔和饱和）
    new THREE.Color('#f489c4'), // 中下：樱花粉
    new THREE.Color('#f6a0d2'), // 中部：柔樱粉
    new THREE.Color('#d99be2'), // 中上：粉兰紫
    new THREE.Color('#c3a2ec')  // 树尖：兰紫
  ];
}

function gradientAt(stops, t) {
  const x = Math.min(0.9999, Math.max(0, t)) * (stops.length - 1);
  const i = Math.floor(x);
  return stops[i].clone().lerp(stops[i + 1], x - i);
}

const LAVENDER = new THREE.Color('#b48be8');
const SILVER = new THREE.Color('#fff4fb');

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
    float visible = emerge;
    // 汇聚途中粒子略大、透明度降低，形成柔和的运动拖影；落位后恢复清晰
    float inFlight = smoothstep(0.06, 0.34, uIntro) * (1.0 - grow);
    gl_PointSize = clamp(uSize * aSeed.x * visible * perspective * (0.82 + 0.18 * twinkle)
      * (1.0 + inFlight * 0.45), 0.0, 26.0) * uPixelRatio;

    // 心形显现时压暗树尖附近粒子，避免心形被密集亮点淹没
    float topFade = 1.0 - uHeartDim * smoothstep(3.05, 3.9, position.y);
    float dimFade = 1.0 - pow(uDim, 1.2) * 0.995;
    // 颜色不再被放大到过曝：保住玫瑰粉/樱花粉/兰紫的饱和度，仅靠 aSeed.w 控制明暗层次
    vColor = aColor * (0.70 + 0.30 * uBright) * (0.90 + 0.10 * twinkle) * aSeed.w * topFade * dimFade;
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

    // 色彩：玫瑰粉→樱花粉→兰紫渐变，约 12% 兰紫点缀；
    // 约 3.2% 银白星芒 + 枝梢少量浅白高光，模拟参考图粉色主体上的精致亮点而不占大面积
    const c = gradientAt(stops, Math.pow(tier, 1.12));
    if (random() < 0.12) c.lerp(LAVENDER, 0.28 + random() * 0.24);
    const highlight = random();
    const isStar = highlight < 0.032;
    if (isStar) c.lerp(SILVER, 0.80 + random() * 0.18);
    else if (kind === 'edge' && highlight < 0.24) c.lerp(SILVER, 0.28 + random() * 0.22);
    // 内部填充压暗做底托，外围枝叶/边缘更亮，形成空间层次而非均匀粉雾
    const shade = kind === 'fill' ? 0.54 : kind === 'branch' ? 0.96 : kind === 'edge' ? 1.10 : 0.82;
    const bottomBoost = 1 + 0.06 * (1 - tier);
    c.multiplyScalar((0.90 + random() * 0.18) * (1 - 0.03 * tier) * shade * bottomBoost);
    if (isStar) c.multiplyScalar(1.65); // 少量星芒提亮，制造精致高光
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    // 尺寸分层：填充粒子小而暗，枝叶主体最大最清晰，边缘略小，仅少量星芒放大
    const sizeBase = kind === 'fill' ? 0.42 : kind === 'branch' ? 1.05 : kind === 'edge' ? 0.88 : 0.58;
    const sparkle = isStar ? 2.0 : 1.0;
    seeds[i * 4] = (sizeBase + random() * 0.26) * sparkle * (1.20 - 0.22 * tier);
    seeds[i * 4 + 1] = random();                         // 闪烁相位 / 出场错落
    seeds[i * 4 + 2] = tier * 0.5 + random() * 0.1;      // 生长阈值（下先上后）
    const brightBase = kind === 'fill' ? 0.55 : kind === 'branch' ? 0.90 : kind === 'edge' ? 1.04 : 0.76;
    seeds[i * 4 + 3] = brightBase * (0.88 + random() * 0.20);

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
    heartUniforms.uOpacity.value = (introDoneAt >= 0 || introHeart > 0 ? 1 : 0) * (0.12 + 0.88 * heartMorph) * dimFade;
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
