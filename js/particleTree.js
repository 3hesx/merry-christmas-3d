import * as THREE from 'three';
import { QUALITY } from './config.js';
import { rng } from './utils.js';

/**
 * 3D 几何梦幻圣诞树（独立视觉模块）
 * ------------------------------------------------------------------
 * 树体由真实 Three.js 几何构成，不再依赖粒子堆砌：
 *   1. 树干 + 多层主枝（InstancedMesh 批量渲染）
 *   2. 松针簇（InstancedMesh，每簇由多根细长三棱松针组成，沿枝伸展、末端下垂）
 *   3. 梦幻水晶装饰（InstancedMesh 半透明自发光水晶片 / 羽毛状几何）
 *   4. 氛围粒子（单个 Points：星尘、环绕光点、枝叶闪烁、入场汇聚）
 *   5. 开场光环 + 深空星光 + 树顶心形彩蛋
 *
 * 所有批量对象使用 InstancedMesh / BufferGeometry，绝不为单根松针建独立 Mesh。
 * 生长动画通过材质 onBeforeCompile 注入 aGrow 属性，在 GPU 上逐实例完成，
 * 无需每帧回写矩阵。对外 api 兼容历史调用（points / heart / halos / setDim / update）。
 */

const PHI = 2.399963;
const TWO_PI = Math.PI * 2;
const X_AXIS = new THREE.Vector3(1, 0, 0);

// 树体轮廓常量：与彩灯、礼物、运镜共用，保证树高/树宽/位置一致
export const TREE_SHAPE = {
  baseRadius: 1.80,
  bottomY: 0.34,
  height: 3.70,
  layers: 13,       // 枝轮层数：软分层 + 枝梢下垂跨层咬合，无水平圆盘缝
  arms: 16,         // 每层基础枝数
  turns: 1.25,      // 兼容旧字段
  scallop: (t) => 1 + 0.014 * Math.sin(t * Math.PI * 9.3 + 0.3) + 0.008 * Math.sin(t * Math.PI * 21.7 + 1.1)
};

function radiusAt(tier, ripple = true) {
  const t = Math.min(1, Math.max(0, tier));
  const base = TREE_SHAPE.baseRadius * Math.pow(1 - t * 0.985, 0.78);
  return ripple ? base * TREE_SHAPE.scallop(t) : base;
}
function topY(tier) {
  return TREE_SHAPE.bottomY + TREE_SHAPE.height * Math.min(1, Math.max(0, tier));
}

/**
 * 构建整棵树的枝条骨架。
 * 每层枝数自下而上递减，相邻层半枝位错开 + 黄金角相位，360° 均匀铺满，
 * 因此左右与背面密度一致，不出现半边空缺或规则同心圆。
 */
function buildSkeleton(random) {
  const branches = [];
  const L = TREE_SHAPE.layers;
  for (let layer = 0; layer < L; layer++) {
    const u = layer / (L - 1);
    const R = radiusAt(u);
    // 枝轮基准高度带轻微随机，打散整齐的水平层线
    const count = Math.max(7, Math.round(TREE_SHAPE.arms * (0.52 + 0.56 * (1 - u))));
    const phase = layer * PHI;
    for (let b = 0; b < count; b++) {
      const jitter = (random() - 0.5) * (TWO_PI / count) * 0.42;
      const angle = ((b + (layer % 2) * 0.5) / count) * TWO_PI + phase + jitter;
      // 同层枝根随方位做波浪起伏，枝轮边缘自然错落，不出现齐平的水平环
      const wave = Math.sin(angle * 3.0 + layer * 1.7) * 0.07 * (1 - 0.4 * u);
      const y0 = topY(u) - 0.04 + (random() - 0.5) * 0.05 + wave;
      const droop = (0.21 + 0.11 * (1 - u)) * (0.86 + random() * 0.30);
      const len = R * (0.88 + random() * 0.22);
      branches.push({ layer, u, y0, angle, len, droop, R });
    }
  }
  return branches;
}

/** 沿一根枝条在 s∈[0,1.1] 处取点；lateral 为横向（枝宽）偏移 */
function branchPoint(br, s, lateral = 0, out = new THREE.Vector3()) {
  const r = br.len * s;
  const y = br.y0 + 0.10 * (1 - s) - br.R * br.droop * Math.pow(Math.max(0, s), 1.55);
  const ca = Math.cos(br.angle), sa = Math.sin(br.angle);
  return out.set(ca * r - sa * lateral, y, sa * r + ca * lateral);
}

// 供 tree.js 彩灯贴附与历史脚本共用的固定骨架（确定性种子）
const SURFACE_SKELETON = buildSkeleton(rng(202511));

/**
 * 在真实枝条外缘采样一个点（供彩灯贴附）。
 * surface=true 时只取枝梢外缘；否则按四类用途返回 torso/fill/branch/edge/dust。
 * 返回 tier（0 底 1 顶）、s、kind，与旧实现字段兼容。
 */
export function sampleTreeSurface(random, surface = false) {
  const br = SURFACE_SKELETON[Math.floor(random() * SURFACE_SKELETON.length)];
  let s, lateral, kind;
  if (surface) {
    // 彩灯：贴在松枝外缘枝梢，避免被密集松针埋住，角度与高度充分散开
    s = 0.90 + random() * 0.26;
    lateral = (random() - 0.5) * 0.12;
    kind = 'edge';
  } else {
    const roll = random();
    if (roll < 0.18) {
      // 内部填充：靠近树干与枝根，托起树体体积
      s = 0.06 + random() * 0.46;
      lateral = (random() - 0.5) * 0.16;
      kind = 'fill';
    } else if (roll < 0.86) {
      // 枝叶主体：沿整条枝分布，末端更密
      s = 0.14 + Math.pow(random(), 0.75) * 0.92;
      lateral = (random() - 0.5) * (0.08 + s * 0.14);
      kind = 'branch';
    } else if (roll < 0.975) {
      // 枝梢外缘蓬松针叶
      s = 0.84 + Math.pow(random(), 0.7) * 0.28;
      lateral = (random() - 0.5) * 0.12;
      kind = 'edge';
    } else {
      // 少量漂浮星尘
      s = 0.98 + random() * 0.20;
      lateral = (random() - 0.5) * 0.22;
      kind = 'dust';
    }
  }
  const p = branchPoint(br, s, lateral);
  const tier = Math.min(1, Math.max(0,
    (p.y - TREE_SHAPE.bottomY) / TREE_SHAPE.height));
  return { x: p.x, y: p.y, z: p.z, tier, s, kind };
}

// ---------- 粉紫梦幻渐变配色（对照参考图：柔粉紫 + 珍珠白高光，克制玫红饱和） ----------
const GRADIENT = [
  new THREE.Color('#d98ab8'), // 底部柔玫瑰粉
  new THREE.Color('#e9a0cc'), // 中下樱花粉
  new THREE.Color('#f0b0da'), // 中部柔樱粉
  new THREE.Color('#d5a6e6'), // 中上粉兰紫
  new THREE.Color('#bba4ee')  // 树尖兰紫
];
const LAVENDER = new THREE.Color('#bfa0f0');
const PEARL = new THREE.Color('#fff4fc');
const ROSE_GOLD = new THREE.Color('#ffe0c6');

function gradientAt(t) {
  const x = Math.min(0.9999, Math.max(0, t)) * (GRADIENT.length - 1);
  const i = Math.floor(x);
  return GRADIENT[i].clone().lerp(GRADIENT[i + 1], x - i);
}

/**
 * 单个「松针簇」几何体：多根细长三棱松针从簇根向外呈扇形散开。
 * 局部 +X 为生长主方向（实例矩阵把 +X 对齐到枝条向外切线），
 * 每根针是一枚带脊的三棱薄片，针尖略亮，绝不是几条简单线段。
 */
function makeNeedleTuftGeometry(random, needleCount) {
  const pos = [];
  const col = [];
  const pushTri = (a, b, c, ca, cb, cc) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
  };
  for (let i = 0; i < needleCount; i++) {
    // 围绕 +X 的锥形散布：极角决定张开程度，方位角均匀 + 抖动
    const az = (i / needleCount) * TWO_PI + (random() - 0.5) * 0.55;
    const polar = (0.20 + random() * 0.50) * (i % 3 === 0 ? 1.25 : 0.85);
    const len = 0.17 + random() * 0.14;
    const halfW = 0.013 + random() * 0.008;
    // 针尖方向（+X 为主，径向张开）
    const dx = Math.cos(polar);
    const dy = Math.sin(polar) * Math.cos(az);
    const dz = Math.sin(polar) * Math.sin(az);
    // 侧向基向量，构造有脊的细长三棱针
    const px = -dy, py = dx * Math.cos(az + 1.5708), pz = dx * Math.sin(az + 1.5708);
    const plen = Math.hypot(px, py, pz) || 1;
    const sx = px / plen, sy = py / plen, sz = pz / plen;
    // 针根、中部（脊略凸起）、针尖
    const root = [0, 0, 0];
    const mid = [dx * len * 0.55 + sx * halfW, dy * len * 0.55 + sy * halfW, dz * len * 0.55 + sz * halfW];
    const mid2 = [dx * len * 0.55 - sx * halfW, dy * len * 0.55 - sy * halfW, dz * len * 0.55 - sz * halfW];
    const ridge = [dx * len * 0.55 + 0.010, dy * len * 0.55 + 0.010, dz * len * 0.55 + 0.010];
    const tip = [dx * len, dy * len, dz * len];
    const cRoot = [0.66, 0.58, 0.70];
    const cMid = [0.88, 0.84, 0.92];
    const cTip = [1.0, 0.97, 1.0];
    // 两侧面，构成带脊的立体针叶
    pushTri(root, mid, ridge, cRoot, cMid, cMid);
    pushTri(root, ridge, mid2, cRoot, cMid, cMid);
    pushTri(mid, tip, ridge, cMid, cTip, cMid);
    pushTri(ridge, tip, mid2, cMid, cTip, cMid);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/** 水晶装饰几何体：细长的菱形双锥晶片（羽毛状轮廓） */
function makeCrystalGeometry() {
  const g = new THREE.OctahedronGeometry(0.5, 0);
  g.scale(0.34, 1.0, 0.12); // 拉长为修长晶片
  return g;
}

/**
 * 给标准材质注入生长 + 终章压暗 + 流动光泽。
 * aGrow 为逐实例生长阈值（0 底先长、1 顶后长），uIntro 驱动 scale 0→1，
 * 使枝条沿枝根向外逐层展开，而不是整棵树突然出现。
 */
function injectGrowth(material, shared, opts = {}) {
  const flowAmp = opts.flowAmp || 0.0;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uIntro = shared.uIntro;
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uDim = shared.uDim;
    shader.vertexShader = 'attribute float aGrow;\nvarying float vGrow;\nuniform float uIntro;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float g = smoothstep(aGrow - 0.075, aGrow + 0.065, uIntro);
       transformed *= g;
       vGrow = g;`
    );
    shader.fragmentShader = 'varying float vGrow;\nuniform float uTime;\nuniform float uDim;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
       float flow = 0.5 + 0.5 * sin(vWorldPos.y * 2.4 - uTime * 2.2 + atan(vWorldPos.z, vWorldPos.x) * 2.0);
       gl_FragColor.rgb += vec3(0.16, 0.05, 0.13) * ${flowAmp.toFixed(3)} * flow * vGrow;
       gl_FragColor.rgb *= (1.0 - pow(uDim, 1.2) * 0.995);`
    );
    // 传入世界坐标供流动光泽采样
    shader.vertexShader = 'varying vec3 vWorldPos;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`
    );
    shader.fragmentShader = 'varying vec3 vWorldPos;\n' + shader.fragmentShader;
  };
  material.customProgramCacheKey = () => 'xmastree-' + flowAmp;
  return material;
}

// ---------- 氛围粒子 Shader（仅星尘 / 环绕 / 闪烁 / 入场汇聚，不参与树体建模） ----------
const POINT_VERT = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aColor;
  attribute vec4 aSeed;
  attribute vec4 aFlow;

  uniform float uTime;
  uniform float uIntro;
  uniform float uBright;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uHeartDim;
  uniform float uDim;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float ph = aSeed.y * 6.2831853;
    // 第一幕星尘升起，第三幕汇聚到环绕轨道，落位后成为缓慢环绕光点
    float emerge = smoothstep(0.02 + aSeed.y * 0.10, 0.24 + aSeed.y * 0.10, uIntro);
    float settle = smoothstep(0.36 + aSeed.z * 0.26, 0.66 + aSeed.z * 0.26, uIntro);

    vec3 target = position;
    target.x += sin(uTime * 0.65 + ph) * 0.06;
    target.y += sin(uTime * 0.95 + ph * 1.7) * 0.05;
    target.z += cos(uTime * 0.60 + ph) * 0.06;

    float ang = aFlow.z * uTime * (0.45 + 1.2 * smoothstep(0.10, 0.60, uIntro)) + ph;
    vec3 orbit = vec3(
      cos(ang) * aFlow.x,
      aFlow.y + sin(ang * 2.0 + ph) * 0.12,
      sin(ang) * aFlow.x
    );
    vec3 p = mix(aStart, orbit, emerge);
    p = mix(p, target, settle);
    float twist = (1.0 - settle) * (0.40 + aFlow.z * 0.8);
    float cs = cos(twist), sn = sin(twist);
    p.xz = mat2(cs, -sn, sn, cs) * p.xz;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float twinkle = 0.72 + 0.28 * sin(uTime * (1.6 + aSeed.y * 2.4) + ph);
    float perspective = 9.0 / max(1.0, -mv.z);
    float inFlight = smoothstep(0.04, 0.30, uIntro) * (1.0 - settle);
    gl_PointSize = clamp(uSize * aSeed.x * emerge * perspective * (0.78 + 0.22 * twinkle)
      * (1.0 + inFlight * 0.5), 0.0, 22.0) * uPixelRatio;

    float topFade = 1.0 - uHeartDim * smoothstep(3.05, 3.9, position.y);
    float dimFade = 1.0 - pow(uDim, 1.2) * 0.995;
    vColor = aColor * (0.72 + 0.28 * uBright) * (0.88 + 0.12 * twinkle) * aSeed.w * topFade * dimFade;
    vAlpha = emerge * (0.45 + 0.40 * twinkle) * (0.50 + 0.50 * uBright) * topFade * dimFade;
  }
`;

const POINT_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = smoothstep(0.48, 0.08, d);
    float halo = pow(core, 2.2);
    gl_FragColor = vec4(vColor, vAlpha * (halo * 0.72 + core * 0.30));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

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
  const pixelRatio = Math.min(window.devicePixelRatio || 1, QUALITY.maxPixelRatio);

  // 共享 uniform：枝条、松针、水晶的生长与终章压暗同步
  const shared = {
    uIntro: { value: 0 },
    uTime: { value: 0 },
    uDim: { value: 0 }
  };

  const skeleton = buildSkeleton(rng(202511));
  const dummy = new THREE.Object3D();
  const tmpPos = new THREE.Vector3();
  const tmpNext = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  // ---------- 1. 树干（随枝条生长自下而上抽出，始终藏在松针内；含终章压暗） ----------
  const trunkH = TREE_SHAPE.height + 0.30;
  const trunkGeo = new THREE.CylinderGeometry(0.028, 0.088, trunkH, 10);
  trunkGeo.translate(0, trunkH / 2, 0); // 原点移到底部，便于从下往上生长
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x1c1020, roughness: 0.98, metalness: 0.0 });
  trunkMat.onBeforeCompile = (sh) => {
    sh.uniforms.uDim = shared.uDim;
    sh.uniforms.uIntro = shared.uIntro;
    sh.vertexShader = 'uniform float uIntro;\n' + sh.vertexShader;
    sh.vertexShader = sh.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n transformed.y *= smoothstep(0.10, 0.80, uIntro);'
    );
    sh.fragmentShader = 'uniform float uDim;\n' + sh.fragmentShader;
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <dithering_fragment>',
      '#include <dithering_fragment>\n gl_FragColor.rgb *= (1.0 - pow(uDim, 1.2) * 0.995);'
    );
  };
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  group.add(trunk);

  // ---------- 2. 主枝（InstancedMesh） ----------
  const branchGeo = new THREE.CylinderGeometry(0.006, 0.020, 1, 5, 1);
  branchGeo.translate(0, 0.5, 0); // 原点在枝根，向 +Y 伸展
  // 旋转几何体使 +Y 对齐 +X，方便用 setFromUnitVectors(X_AXIS, dir)
  branchGeo.rotateZ(-Math.PI / 2);
  const branchMat = injectGrowth(new THREE.MeshStandardMaterial({
    color: 0x6a3a5c, roughness: 0.85, metalness: 0.05
  }), shared, { flowAmp: 0.0 });
  const branchMesh = new THREE.InstancedMesh(branchGeo, branchMat, skeleton.length);
  const branchGrow = new Float32Array(skeleton.length);
  skeleton.forEach((br, i) => {
    branchPoint(br, 0, 0, tmpPos);
    branchPoint(br, 1, 0, tmpNext);
    tmpDir.subVectors(tmpNext, tmpPos);
    const len = tmpDir.length();
    tmpDir.normalize();
    dummy.position.copy(tmpPos);
    dummy.quaternion.setFromUnitVectors(X_AXIS, tmpDir);
    dummy.scale.set(len, 1, 1);
    dummy.updateMatrix();
    branchMesh.setMatrixAt(i, dummy.matrix);
    // 生长阈值：底部先长、顶部后长，同层枝条错落
    branchGrow[i] = Math.min(0.88, 0.14 + br.u * 0.66 + (random() - 0.5) * 0.05);
    tmpColor.copy(gradientAt(Math.pow(br.u, 1.1))).multiplyScalar(0.26);
    branchMesh.setColorAt(i, tmpColor);
  });
  branchGeo.setAttribute('aGrow', new THREE.InstancedBufferAttribute(branchGrow, 1));
  branchMesh.instanceMatrix.needsUpdate = true;
  if (branchMesh.instanceColor) branchMesh.instanceColor.needsUpdate = true;
  branchMesh.frustumCulled = false;
  group.add(branchMesh);

  // ---------- 3. 松针簇（InstancedMesh，核心视觉） ----------
  const tuftCount = options.tuftCount || QUALITY.needleTuftCount;
  const needlesPerTuft = QUALITY.needlesPerTuft;
  const tuftGeo = makeNeedleTuftGeometry(rng(4242), needlesPerTuft);
  const tuftMat = injectGrowth(new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.64, metalness: 0.04,
    emissive: new THREE.Color(0x6b3a72), emissiveIntensity: 0.16,
    side: THREE.DoubleSide
  }), shared, { flowAmp: 0.42 });
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  const tuftGrow = new Float32Array(tuftCount);

  // 按枝条数分配松针簇，宽底枝条获得更多簇，保证整体轮廓与内部饱满
  const branchWeights = skeleton.map((br) => 0.55 + 1.15 * (1 - br.u));
  const weightSum = branchWeights.reduce((a, b) => a + b, 0);
  let cursor = 0;
  for (let bi = 0; bi < skeleton.length; bi++) {
    const br = skeleton[bi];
    const quota = bi === skeleton.length - 1
      ? tuftCount - cursor
      : Math.round((branchWeights[bi] / weightSum) * tuftCount);
    for (let k = 0; k < quota && cursor < tuftCount; k++, cursor++) {
      // 沿枝分布：内部到外梢都有簇，末端略密，形成蓬松针叶裙边
      const s = 0.08 + Math.pow(random(), 0.78) * 1.02;
      const lateral = (random() - 0.5) * (0.05 + s * 0.13);
      branchPoint(br, s, lateral, tmpPos);
      branchPoint(br, Math.min(1.12, s + 0.05), lateral, tmpNext);
      tmpDir.subVectors(tmpNext, tmpPos);
      if (tmpDir.lengthSq() < 1e-6) tmpDir.set(Math.cos(br.angle), -0.2, Math.sin(br.angle));
      tmpDir.normalize();
      // 松针簇朝向：沿枝切线为主，附带向上/侧向张开，末端自然下垂
      const az = (random() - 0.5) * 1.1;
      tmpDir.x += -Math.sin(br.angle) * az;
      tmpDir.z += Math.cos(br.angle) * az;
      tmpDir.y += (random() - 0.35) * 0.36;
      tmpDir.normalize();

      dummy.position.copy(tmpPos);
      dummy.quaternion.setFromUnitVectors(X_AXIS, tmpDir);
      dummy.rotateX(random() * TWO_PI); // 沿枝轴自转，松针朝向更自然
      // 簇大小：树冠中下部饱满、末端细密；近树干略大
      const scale = (0.78 + random() * 0.46) * (1.10 - 0.24 * br.u) * (0.86 + 0.22 * (1 - s * 0.5));
      dummy.scale.set(scale, scale * (0.85 + random() * 0.30), scale * (0.85 + random() * 0.30));
      dummy.updateMatrix();
      tuftMesh.setMatrixAt(cursor, dummy.matrix);

      // 生长阈值：与枝条一致的自下而上，同层内按枝长错落
      tuftGrow[cursor] = Math.min(0.90, 0.14 + br.u * 0.66 + s * 0.05 + (random() - 0.5) * 0.06);

      // 粉紫渐变 + 珍珠白 / 玫瑰金 / 兰紫点缀；内部压暗、外缘提亮形成层次
      const tier = Math.min(1, Math.max(0, (tmpPos.y - TREE_SHAPE.bottomY) / TREE_SHAPE.height));
      tmpColor.copy(gradientAt(Math.pow(tier, 1.10)));
      const spark = random();
      if (spark < 0.09) tmpColor.lerp(PEARL, 0.55 + random() * 0.35);
      else if (spark < 0.12) tmpColor.lerp(ROSE_GOLD, 0.30 + random() * 0.25);
      else if (spark < 0.24) tmpColor.lerp(LAVENDER, 0.25 + random() * 0.28);
      const shade = (s < 0.42 ? 0.66 : s > 0.86 ? 1.22 : 0.92) * (0.88 + random() * 0.24);
      tmpColor.multiplyScalar(shade);
      tuftMesh.setColorAt(cursor, tmpColor);
    }
  }
  tuftGeo.setAttribute('aGrow', new THREE.InstancedBufferAttribute(tuftGrow, 1));
  tuftMesh.instanceMatrix.needsUpdate = true;
  if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
  tuftMesh.frustumCulled = false;
  group.add(tuftMesh);

  // ---------- 4. 梦幻水晶装饰（InstancedMesh，半透明自发光） ----------
  const crystalCount = options.crystalCount || QUALITY.crystalCount;
  const crystalGeo = makeCrystalGeometry();
  const crystalMat = injectGrowth(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.10, metalness: 0.25,
    emissive: new THREE.Color(0xe8a8e0), emissiveIntensity: 0.58,
    transparent: true, opacity: 0.78, depthWrite: false,
    side: THREE.DoubleSide
  }), shared, { flowAmp: 0.85 });
  const crystalMesh = new THREE.InstancedMesh(crystalGeo, crystalMat, crystalCount);
  const crystalGrow = new Float32Array(crystalCount);
  const crystalPal = [0xffc0e6, 0xd9b6ff, 0xffffff, 0xffe4cc];
  for (let i = 0; i < crystalCount; i++) {
    const br = skeleton[Math.floor(random() * skeleton.length)];
    // 水晶点缀在外层枝叶之间，不堆积遮挡松针
    const s = 0.56 + random() * 0.52;
    const lateral = (random() - 0.5) * 0.20;
    branchPoint(br, s, lateral, tmpPos);
    branchPoint(br, s + 0.04, lateral, tmpNext);
    tmpDir.subVectors(tmpNext, tmpPos).normalize();
    dummy.position.copy(tmpPos);
    dummy.quaternion.setFromUnitVectors(X_AXIS, tmpDir);
    dummy.rotateX(random() * TWO_PI);
    dummy.rotateY((random() - 0.5) * 0.9);
    const sc = (0.11 + random() * 0.12) * (1.08 - 0.22 * br.u);
    dummy.scale.set(sc * 0.85, sc * (1.25 + random() * 0.60), sc * 0.72);
    dummy.updateMatrix();
    crystalMesh.setMatrixAt(i, dummy.matrix);
    // 水晶在第三幕「树体绽放」逐渐出现
    crystalGrow[i] = 0.40 + random() * 0.30;
    tmpColor.setHex(crystalPal[i % crystalPal.length]).multiplyScalar(0.95 + random() * 0.25);
    crystalMesh.setColorAt(i, tmpColor);
  }
  crystalGeo.setAttribute('aGrow', new THREE.InstancedBufferAttribute(crystalGrow, 1));
  crystalMesh.instanceMatrix.needsUpdate = true;
  if (crystalMesh.instanceColor) crystalMesh.instanceColor.needsUpdate = true;
  crystalMesh.frustumCulled = false;
  group.add(crystalMesh);

  // ---------- 5. 氛围粒子（单个 Points：星尘 / 环绕光点 / 枝叶闪烁 / 入场汇聚） ----------
  const count = options.count || QUALITY.ambientCount;
  const heartCount = options.heartCount || QUALITY.heartParticleCount;
  const positions = new Float32Array(count * 3);
  const starts = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  const flows = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    // 约半数贴近松枝外缘做闪烁，半数环绕树体与自由飘散
    let sp, x, y, z, tier;
    if (random() < 0.55) {
      sp = sampleTreeSurface(random, true);
      x = sp.x * (0.98 + random() * 0.10);
      y = sp.y + (random() - 0.5) * 0.14;
      z = sp.z * (0.98 + random() * 0.10);
      tier = sp.tier;
    } else {
      tier = random();
      const R = radiusAt(tier) * (1.06 + random() * 0.38);
      const a = random() * TWO_PI;
      x = Math.cos(a) * R;
      z = Math.sin(a) * R;
      y = topY(tier) + (random() - 0.5) * 0.35;
    }
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    // 汇聚起点：远处球壳，少量从镜头近处掠过
    if (random() < 0.05) {
      starts[i * 3] = (random() - 0.5) * 8.4;
      starts[i * 3 + 1] = 0.3 + random() * 4.2;
      starts[i * 3 + 2] = 5.2 + random() * 3.4;
    } else {
      const sa = random() * TWO_PI;
      const se = Math.acos(2 * random() - 1);
      const sr = 3.8 + random() * 4.0;
      starts[i * 3] = sr * Math.sin(se) * Math.cos(sa);
      starts[i * 3 + 1] = 0.2 + random() * 4.8;
      starts[i * 3 + 2] = sr * Math.sin(se) * Math.sin(sa);
    }

    const c = gradientAt(Math.pow(tier, 1.12));
    const spark = random();
    if (spark < 0.12) c.lerp(PEARL, 0.7 + random() * 0.25);
    else if (spark < 0.20) c.lerp(ROSE_GOLD, 0.35);
    c.multiplyScalar((0.90 + random() * 0.30) * (spark < 0.12 ? 1.4 : 1.0));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    seeds[i * 4] = 0.55 + random() * 0.75 + (spark < 0.08 ? 1.2 : 0); // 尺寸
    seeds[i * 4 + 1] = random();                         // 闪烁相位
    seeds[i * 4 + 2] = tier * 0.5 + random() * 0.1;      // 生长阈值
    seeds[i * 4 + 3] = 0.78 + random() * 0.30;           // 明暗层次

    const ring = i % 4;
    flows[i * 4] = [2.85, 2.00, 1.25, 0.62][ring] * (0.82 + random() * 0.36);
    flows[i * 4 + 1] = [0.58, 1.48, 2.48, 3.32][ring] + (random() - 0.5) * 0.46;
    flows[i * 4 + 2] = [0.16, -0.24, 0.32, -0.42][ring] * (0.78 + random() * 0.44);
    flows[i * 4 + 3] = (random() - 0.5) * 0.95;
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
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms, vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
    transparent: true, depthWrite: false,
    blending: THREE.NormalBlending, toneMapped: true
  }));
  points.frustumCulled = false;
  group.add(points);

  // ---------- 6. 开场地面光环（第一幕出现，第二幕旋转上扩，最终收敛） ----------
  const halos = [
    { r: 2.55, y: 0.09, tilt: 0.04, speed: 0.14, color: 0xff8fd0, opacity: 0.55 },
    { r: 1.92, y: 0.62, tilt: -0.18, speed: -0.22, color: 0xb69cff, opacity: 0.40 },
    { r: 1.18, y: 1.50, tilt: 0.28, speed: 0.32, color: 0xffc6e8, opacity: 0.32 }
  ].map((d) => {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(d.r, 0.018, 6, 96),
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
    baseGlow.position.y = 0.30;
    baseGlow.scale.setScalar(3.4);
    group.add(baseGlow);
  }

  // ---------- 7. 深空微弱星光 ----------
  const starCount = Math.max(48, Math.round(count * 0.04));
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

  // ---------- 8. 树顶心形粒子彩蛋 ----------
  const heartGeo = new THREE.BufferGeometry();
  const hPos = new Float32Array(heartCount * 3);
  const hStart = new Float32Array(heartCount * 3);
  const hColor = new Float32Array(heartCount * 3);
  const hSeed = new Float32Array(heartCount * 3);
  const heartStops = [
    new THREE.Color('#ff9ed8'), new THREE.Color('#c79bff'), new THREE.Color('#fff0fb')
  ];
  for (let i = 0; i < heartCount; i++) {
    const a = (i / heartCount) * TWO_PI;
    const sr = 0.25 + 0.13 * Math.cos(5 * a);
    hStart[i * 3] = Math.cos(a) * sr;
    hStart[i * 3 + 1] = Math.sin(a) * sr;
    hStart[i * 3 + 2] = (random() - 0.5) * 0.02;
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
    hSeed[i * 3] = 4.4 + random() * 3.2;
    hSeed[i * 3 + 1] = random() * 1.4;
    hSeed[i * 3 + 2] = random();
  }
  heartGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
  heartGeo.setAttribute('aStart', new THREE.BufferAttribute(hStart, 3));
  heartGeo.setAttribute('aColor', new THREE.BufferAttribute(hColor, 3));
  heartGeo.setAttribute('aSeed', new THREE.BufferAttribute(hSeed, 3));
  const heartUniforms = {
    uTime: { value: 0 }, uMorph: { value: 0 },
    uOpacity: { value: 0 }, uPixelRatio: { value: pixelRatio }
  };
  const heart = new THREE.Points(heartGeo, new THREE.ShaderMaterial({
    uniforms: heartUniforms, vertexShader: HEART_VERT, fragmentShader: POINT_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true
  }));
  heart.position.set(0, 4.1, 0.04);
  heart.frustumCulled = false;
  group.add(heart);

  // ---------- 状态与更新 ----------
  let introDoneAt = -1;
  let heartMorph = 0;
  let heartBurst = false;
  let lastMorph = 0;
  let sceneDim = 0;
  const api = {
    group, points, halos, heart, starfield,
    trunk, branchMesh, tuftMesh, crystalMesh,
    get heartMorph() { return heartMorph; },
    get heartBurst() { return heartBurst; },
    setDim: (v) => { sceneDim = Math.max(0, Math.min(1, v)); shared.uDim.value = sceneDim; uniforms.uDim.value = sceneDim; },
    onHeartBurst: null,
    stats: {
      particles: count, halos: halos.length, heartParticles: heartCount, starfield: starCount,
      branches: skeleton.length, tufts: tuftCount, crystals: crystalCount,
      needlesPerTuft
    }
  };

  function update(elapsed, dt, intro) {
    const t = Math.max(0, Math.min(1, intro));
    const dimFade = 1 - Math.pow(sceneDim, 1.2) * 0.995;
    shared.uIntro.value = t;
    shared.uTime.value = elapsed;
    uniforms.uTime.value = elapsed;
    heartUniforms.uTime.value = elapsed;
    uniforms.uIntro.value = t;
    uniforms.uBright.value = 0.25 + 0.75 * THREE.MathUtils.smoothstep(t, 0.68, 0.92);

    // 星光材质随终章压暗
    starMat.opacity = (0.13 + 0.30 * (1 - THREE.MathUtils.smoothstep(t, 0.04, 0.46)) *
      (0.85 + Math.sin(elapsed * 0.7) * 0.15)) * dimFade;

    // 地面光环：第一幕亮起、第二幕加速旋转上扩、第三幕环绕前彻底收敛
    // （若拖到环绕阶段，倾斜圆环侧视会投影成贯穿树体的亮弧，故在 0.44~0.62 淡出）
    const haloFade = THREE.MathUtils.smoothstep(t, 0.02, 0.16);
    const haloSteady = 1 - THREE.MathUtils.smoothstep(t, 0.44, 0.62);
    const haloSpin = 0.35 + 1.55 * THREE.MathUtils.smoothstep(t, 0.14, 0.50);
    halos.forEach((h, i) => {
      const d = h.userData;
      h.rotation.z = elapsed * d.speed * TWO_PI * haloSpin + i * 0.7;
      h.rotation.x = d.tilt + Math.sin(elapsed * 0.35 + i) * 0.05;
      // 第二幕光环向上扩散
      h.position.y = d.y + 0.45 * THREE.MathUtils.smoothstep(t, 0.18, 0.44);
      h.material.opacity = d.opacity * haloFade * haloSteady * dimFade *
        (0.82 + Math.sin(elapsed * 1.6 + i * 1.3) * 0.18);
    });
    if (baseGlow) {
      baseGlow.material.opacity = 0.22 * haloFade *
        (1 - 0.88 * THREE.MathUtils.smoothstep(t, 0.78, 1)) * dimFade *
        (0.8 + 0.2 * Math.sin(elapsed * 0.9));
    }

    // 树顶心形彩蛋：入场第四幕短暂变成心形，之后进入 16 秒循环
    const introHeart = t < 1
      ? THREE.MathUtils.smoothstep(t, 0.86, 0.90) * (1 - THREE.MathUtils.smoothstep(t, 0.93, 0.98))
      : 0;
    if (introDoneAt < 0 && t >= 1) introDoneAt = elapsed;
    let cycleMorph = 0;
    if (introDoneAt >= 0) {
      // 入场结束后先完整展示约 4 秒亮星星，再进入 16 秒循环心形彩蛋
      const since = elapsed - introDoneAt - 4.0;
      if (since >= 0) {
        const cycle = since % 16;
        if (cycle < 1.2) cycleMorph = THREE.MathUtils.smoothstep(cycle, 0, 1.2);
        else if (cycle < 4.2) cycleMorph = 1;
        else if (cycle < 5.4) cycleMorph = 1 - THREE.MathUtils.smoothstep(cycle - 4.2, 0, 1.2);
      }
    }
    heartMorph = Math.max(introHeart, cycleMorph);
    heartUniforms.uMorph.value = heartMorph;
    heartUniforms.uOpacity.value = (introDoneAt >= 0 || introHeart > 0 ? 1 : 0) *
      (0.12 + 0.88 * heartMorph) * dimFade;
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
