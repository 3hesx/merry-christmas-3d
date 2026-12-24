import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { IS_MOBILE, LOW_POWER, QUALITY } from './config.js';
import { lerp } from './utils.js';
import { createRoom } from './room.js';
import { createFireplace } from './fireplace.js';
import { createSnow } from './snow.js';
import { createTree } from './tree.js';
import { CHRISTMAS_GIFTS, CHRISTMAS_WORD, GIFT_BLESSINGS } from './blessings.js';
import { GRAND_BLESSING } from './grandBlessing.js';
import { OverlayFX } from './effects.js';
import { ChristmasAudio } from './audio.js';
import { initUI } from './ui.js';

const canvas = document.getElementById('scene');
const fxCanvas = document.getElementById('fx');

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) {
    return false;
  }
}

function boot() {
  const ui = initUI({
    onMusic: () => {
      const on = audio.toggle();
      ui.setMusicState(on);
    },
    onReset: resetView,
    onCloseEaster: () => ui.hideEaster(),
    // 关闭最后一份礼物祝福卡片时，若九份祝福已全部拆完则开启终章
    onBlessingClose: () => {
      if (intro >= 1 && finalePhase === 'idle' && tree.allGiftsOpened()) startFinale();
    },
    onGrandClose: () => startRestore(),
    onGrandReplay: () => {
      tree.resetGifts();
      ui.setLetterProgress(0, CHRISTMAS_WORD);
      startRestore();
    }
  });
  ui.initLetterTrack(CHRISTMAS_WORD);

  const audio = new ChristmasAudio();
  const fx = new OverlayFX(fxCanvas);

  // ---------- 渲染器 ----------
  const scene = new THREE.Scene();
  // 深墨绿夜色，与墨绿松针和暖金灯带呼应，同时保留壁炉暖光的冷暖对比
  scene.background = new THREE.Color(0x07110d);
  scene.fog = new THREE.FogExp2(0x0e1c16, 0.016);

  const portrait = window.innerHeight > window.innerWidth;
  const camera = new THREE.PerspectiveCamera(portrait ? 51 : 43, window.innerWidth / window.innerHeight, 0.1, 80);
  const HOME_Z = portrait ? 10.6 : 8.5;
  const TARGET_Y = portrait ? 2.05 : 2.28;
  const CAM_Y = portrait ? 2.15 : 2.25;
  camera.position.set(0, CAM_Y, HOME_Z + 1.8);

  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: !LOW_POWER, alpha: false, powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY.maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = !LOW_POWER;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // ---------- 基础光照：暖白主光 + 柔和绿调补光，衬出墨绿层次与香槟金反光 ----------
  const hemi = new THREE.HemisphereLight(0xd6e6d0, 0x16241a, 0.60);
  const amb = new THREE.AmbientLight(0xf6ecd8, 0.16);
  scene.add(hemi, amb);
  const key = new THREE.DirectionalLight(0xfff0d4, 0.80);
  key.position.set(-3.4, 6.2, 4.4);
  if (!LOW_POWER) {
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 7;
    key.shadow.camera.bottom = -3;
    key.shadow.bias = -0.0015;
    key.shadow.normalBias = 0.02;
  }
  scene.add(key);
  const coolFill = new THREE.DirectionalLight(0xc2d8c6, 0.38);
  coolFill.position.set(-5, 3, -2);
  scene.add(coolFill);

  // ---------- 场景模块 ----------
  const room = createRoom(scene);
  const fireplace = createFireplace(scene);
  const snow = createSnow(scene);
  const tree = createTree(scene);
  tree.setCamera(camera);
  // 星星变成心形时，在屏幕空间撒一小把粉紫色粒子
  tree.onHeartBurst = () => {
    const s = toScreen(tree.starWorldPosition());
    fx.burst(s.x, s.y, 'heart');
  };

  // ---------- 泛光后处理（失败则降级为直接渲染） ----------
  let composer = null;
  try {
    if (new URLSearchParams(location.search).has('nobloom')) throw new Error('post disabled by query');
    // 使用 8 位颜色缓冲：半浮点缓冲在部分 WebGL 实现（软件渲染 / 旧移动 GPU）上会导致黑屏
    const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
      type: THREE.UnsignedByteType,
      samples: 0
    });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.max(2, window.innerWidth / 2), Math.max(2, window.innerHeight / 2)),
      QUALITY.bloomStrength, QUALITY.bloomRadius, QUALITY.bloomThreshold
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.setSize(window.innerWidth, window.innerHeight);
  } catch (err) {
    console.warn('Bloom unavailable, using direct rendering.', err);
    composer = null;
  }

  // ---------- 相机控制 ----------
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, TARGET_Y, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.058;
  controls.enablePan = false;
  controls.minDistance = IS_MOBILE ? 5.6 : 4.9;
  controls.maxDistance = IS_MOBILE ? 12 : 11.5;
  controls.minPolarAngle = 0.72;
  controls.maxPolarAngle = 1.53;
  // 完整 360° 水平旋转：房间采用朝内可见的单面墙板与开放式布局，
  // 不靠限制相机角度，也不需要按角度切换任何场景物体的可见性。
  controls.minAzimuthAngle = -Infinity;
  controls.maxAzimuthAngle = Infinity;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.78;
  controls.enabled = false;
  controls.update();

  // ---------- 五幕电影级运镜（约 10 秒） ----------
  // 关键帧：[进度, 距离偏移(正=远), 高度偏移, 方位角(弧度), 视点高度偏移]
  // 第一幕 0~0.20 黑暗降临缓推 → 第二幕 0.20~0.40 枝条生长 →
  // 第三幕 0.40~0.70 树体绽放 + 环绕约 120° → 第四幕 0.70~0.90 上仰看星星 →
  // 第五幕 0.90~1.00 拉回完整展示。全程 smoothstep 平滑衔接，距离始终在树体外不穿模。
  // 手机端按比例缩小运镜幅度，避免树体与礼物盒被裁切出画。
  const CAM_KEYS = [
    { t: 0.00, dz: +5.6, dy: +0.30, az:  0.00, ty: -0.28 }, // 第一幕：暗场远景，缓推
    { t: 0.20, dz: +2.9, dy: +0.10, az:  0.00, ty: -0.06 }, // 枝条生长开始，机位略低
    { t: 0.40, dz: +1.5, dy: -0.20, az: -0.35, ty: +0.10 }, // 第二幕末：仰看骨架自下而上生长
    { t: 0.55, dz: +0.9, dy: +0.45, az: +0.70, ty: +0.22 }, // 第三幕：环绕看真实立体枝叶
    { t: 0.70, dz: +0.7, dy: +0.55, az: +1.78, ty: +0.24 }, // 环绕约 120° 完成，水晶绽放
    { t: 0.80, dz: +0.5, dy: +1.30, az: +0.90, ty: +0.95 }, // 第四幕：镜头上仰，星星亮起
    { t: 0.90, dz: +1.0, dy: +0.70, az: +0.18, ty: +0.35 }, // 星光回落，准备拉远
    { t: 1.00, dz:  0.0, dy:  0.00, az:  0.00, ty:  0.00 }  // 第五幕：定格归位，交还 OrbitControls
  ];
  const CAM_SCALE = IS_MOBILE ? 0.68 : 1;

  function applyCinematicCamera(p) {
    let i = 0;
    while (i < CAM_KEYS.length - 2 && p > CAM_KEYS[i + 1].t) i++;
    const a = CAM_KEYS[i], b = CAM_KEYS[i + 1];
    const u = Math.max(0, Math.min(1, (p - a.t) / (b.t - a.t)));
    const k = u * u * (3 - 2 * u); // smoothstep 缓动，镜头升降旋转都平滑
    const dz = lerp(a.dz, b.dz, k) * CAM_SCALE;
    const dy = lerp(a.dy, b.dy, k) * CAM_SCALE;
    const az = lerp(a.az, b.az, k) * CAM_SCALE;
    const ty = lerp(a.ty, b.ty, k) * CAM_SCALE;
    const radius = HOME_Z + dz;
    camera.position.set(Math.sin(az) * radius, CAM_Y + dy, Math.cos(az) * radius);
    controls.target.set(0, TARGET_Y + ty, 0);
    camera.lookAt(controls.target);
  }
  applyCinematicCamera(0);

  function resetView() {
    // 入场动画期间相机由电影镜头控制，禁用手动复位
    if (intro < 1 || ui.isGrandBlessingOpen()) return;
    camera.position.set(0, CAM_Y, HOME_Z);
    controls.target.set(0, TARGET_Y, 0);
    controls.update();
  }

  // ---------- 终章：九份礼物拆完 → 灯光渐暗再渐亮 → 大祝福 ----------
  const veil = document.getElementById('finaleVeil');
  const BASE_EXPOSURE = renderer.toneMappingExposure;
  const BASE_LIGHT = {
    hemi: hemi.intensity, amb: amb.intensity,
    key: key.intensity, cool: coolFill.intensity
  };
  const FINALE = { dim: 3.0, hold: 1.2, rise: 3.0, restore: 1.6 };
  let finalePhase = 'idle'; // idle | dim | hold | rise | blessing | restore
  let finaleT = 0;
  let sceneDim = 0;
  let lastDimApplied = -1;

  function applySceneDim(force = false) {
    if (!force && Math.abs(sceneDim - lastDimApplied) < 0.0005) return;
    lastDimApplied = sceneDim;
    // 高段急剧压暗：终章最暗时几乎全黑（曝光 0.015、光照仅剩 0.5%、遮罩 0.96）；
    // 低段保持柔和，让大祝福浮现时背景树依旧清晰发亮。
    const deep = Math.pow(sceneDim, 1.2);
    const f = 1 - deep * 0.995;
    renderer.toneMappingExposure = lerp(BASE_EXPOSURE, 0.015, Math.pow(sceneDim, 1.4));
    hemi.intensity = BASE_LIGHT.hemi * f;
    amb.intensity = BASE_LIGHT.amb * f;
    key.intensity = BASE_LIGHT.key * f;
    coolFill.intensity = BASE_LIGHT.cool * f;
    tree.setDim(sceneDim);
    // 遮罩 z-index 高于标题/提示/按钮，最暗时一并盖住，实现近乎全黑且平滑过渡
    veil.style.opacity = String(Math.pow(sceneDim, 2.2) * 0.96);
  }

  function startFinale() {
    if (finalePhase !== 'idle') return;
    finalePhase = 'dim';
    finaleT = 0;
  }

  function startRestore() {
    finalePhase = 'restore';
    finaleT = 0;
  }

  function revealGrandBlessing() {
    finalePhase = 'blessing';
    tree.boostStar();
    ui.showGrandBlessing(GRAND_BLESSING);
    audio.celebrate();
    const s = toScreen(tree.starWorldPosition());
    fx.burst(s.x, s.y, 'star');
    const w = window.innerWidth, h = window.innerHeight;
    setTimeout(() => { if (finalePhase === 'blessing') fx.burst(w * 0.22, h * 0.28, 'firework'); }, 420);
    setTimeout(() => { if (finalePhase === 'blessing') fx.burst(w * 0.78, h * 0.32, 'firework'); }, 900);
    setTimeout(() => { if (finalePhase === 'blessing') fx.burst(w * 0.50, h * 0.22, 'heart'); }, 1400);
    // 九个字母汇聚成 CHRISTMAS 的瞬间，中心绽放一束金色礼花
    setTimeout(() => { if (finalePhase === 'blessing') fx.burst(w * 0.50, h * 0.46, 'star'); }, 2150);
  }

  function updateFinale(timeDt) {
    if (finalePhase === 'idle') return;
    finaleT += timeDt;
    const ss = (u) => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x); };
    if (finalePhase === 'dim') {
      sceneDim = ss(finaleT / FINALE.dim);
      if (finaleT >= FINALE.dim) { sceneDim = 1; finalePhase = 'hold'; finaleT = 0; }
    } else if (finalePhase === 'hold') {
      sceneDim = 1;
      if (finaleT >= FINALE.hold) { finalePhase = 'rise'; finaleT = 0; }
    } else if (finalePhase === 'rise') {
      sceneDim = 1 - 0.58 * ss(finaleT / FINALE.rise);
      if (finaleT >= FINALE.rise) { sceneDim = 0.42; revealGrandBlessing(); }
    } else if (finalePhase === 'blessing') {
      sceneDim = 0.42;
    } else if (finalePhase === 'restore') {
      sceneDim = 0.42 * (1 - ss(finaleT / FINALE.restore));
      if (finaleT >= FINALE.restore) { sceneDim = 0; finalePhase = 'idle'; }
    }
    applySceneDim();
  }

  // 第一幕「黑暗降临」：房间与基础光照短暂压暗，再随光环与枝条生长逐幕点亮
  let introDimActive = false;
  function applyIntroRoomDim(intro) {
    if (intro >= 1) {
      // 无条件恢复基准曝光与光照（避免冻结跳帧残留暗场）
      if (introDimActive) introDimActive = false;
      applySceneDim(true);
      return;
    }
    introDimActive = true;
    const dark = 1 - 0.62 * (1 - THREE.MathUtils.smoothstep(intro, 0.05, 0.30));
    renderer.toneMappingExposure = BASE_EXPOSURE * dark;
    hemi.intensity = BASE_LIGHT.hemi * dark;
    amb.intensity = BASE_LIGHT.amb * dark;
    key.intensity = BASE_LIGHT.key * dark;
    coolFill.intensity = BASE_LIGHT.cool * dark;
    tree.setDim(0);
    veil.style.opacity = String((1 - dark) * 0.55);
  }

  // 第四幕「星光降临」：树顶星星亮起时释放一次粉紫烟花与星尘
  let introStarFired = false;
  function maybeIntroStar(intro) {
    if (intro >= 0.76 && !introStarFired) {
      introStarFired = true;
      tree.boostStar();
      const s = toScreen(tree.starWorldPosition());
      fx.burst(s.x, s.y, 'star');
      audio.celebrate();
      setTimeout(() => { if (intro >= 0.76) fx.burst(s.x - 130, s.y + 70, 'firework'); }, 260);
      setTimeout(() => { if (intro >= 0.76) fx.burst(s.x + 140, s.y + 50, 'heart'); }, 540);
    }
  }

  // ---------- 点击 / 触摸交互 ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down = null;

  function toScreen(v3) {
    const p = v3.clone().project(camera);
    return {
      x: (p.x + 1) * 0.5 * window.innerWidth,
      y: (-p.y + 1) * 0.5 * window.innerHeight
    };
  }

  function easterEgg() {
    tree.boostStar();
    const s = toScreen(tree.starWorldPosition());
    fx.burst(s.x, s.y, 'star');
    audio.celebrate();
    ui.showEaster();
  }

  let hoveredGift = -1;

  function clearGiftHover() {
    if (hoveredGift >= 0) tree.setGiftHover(hoveredGift, false);
    hoveredGift = -1;
    canvas.style.cursor = 'grab';
  }

  // 礼物命中盒在屏幕上可能互相重叠：按“屏幕中心距离点击点最近”挑选，
  // 而不是取 3D 最近交点，保证每一只礼物都能独立点中。
  function pickGift(x, y) {
    ndc.x = (x / window.innerWidth) * 2 - 1;
    ndc.y = -(y / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(tree.giftTargets, false);
    if (!hits.length) return -1;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (const hit of hits) {
      const idx = hit.object.userData.giftIndex;
      // 只有当前解锁且未拆开的那一只礼物接受悬停或点击，保证按 CHRISTMAS 顺序拆
      if (!tree.isGiftAvailable(idx)) continue;
      const s = toScreen(tree.giftWorldPosition(idx));
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bestDist) { bestDist = d; bestIdx = idx; }
    }
    return bestIdx;
  }

  function updateGiftHover(x, y) {
    // 入场动画尚未结束、祝福卡片或终章大祝福打开时，不接受礼物/炉火悬停
    if (intro < 1 || ui.isBlessingOpen() || ui.isGrandBlessingOpen()) { clearGiftHover(); return; }
    const idx = pickGift(x, y);
    if (idx !== hoveredGift) {
      clearGiftHover();
      hoveredGift = idx;
      if (idx >= 0) tree.setGiftHover(idx, true);
    }
    if (idx >= 0) {
      canvas.style.cursor = 'pointer';
      return;
    }
    // 悬停炉膛时给出可点击光标
    ndc.x = (x / window.innerWidth) * 2 - 1;
    ndc.y = -(y / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    canvas.style.cursor = raycaster.intersectObjects(fireplace.hitTargets, false).length ? 'pointer' : 'grab';
  }

  function openGift(index) {
    // 只处理尚未拆开的礼物；同一只礼物不会重复弹出祝福
    if (!tree.openGift(index)) return;
    const s = toScreen(tree.giftWorldPosition(index));
    fx.burst(s.x, s.y, 'gift');
    ui.showBlessing(CHRISTMAS_GIFTS[index], index, CHRISTMAS_GIFTS.length);
    ui.setLetterProgress(tree.openedGiftCount, CHRISTMAS_WORD);
    audio.giftChime(index);
    clearGiftHover();
  }

  function handleTap(x, y) {
    // 入场动画期间屏蔽礼物/彩灯/星星/烟花，结束后自动恢复
    if (intro < 1) return;
    // 祝福卡片或终章大祝福打开时，屏蔽烟花 / 彩灯 / 星星等一切场景点击
    if (ui.isBlessingOpen() || ui.isGrandBlessingOpen()) return;
    ndc.x = (x / window.innerWidth) * 2 - 1;
    ndc.y = -(y / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    // 礼物优先命中，避免与彩灯、星星的射线检测互相抢事件
    const giftIndex = pickGift(x, y);
    if (giftIndex >= 0) {
      openGift(giftIndex);
      return;
    }

    const hits = raycaster.intersectObjects(tree.targets, false);
    const fireHits = raycaster.intersectObjects(fireplace.hitTargets, false);
    // 炉火与树体按射线距离择优：相机绕到侧后方时壁炉可能更靠前
    if (fireHits.length && (!hits.length || fireHits[0].distance < hits[0].distance)) {
      const lit = fireplace.toggle();
      const s = toScreen(fireplace.fireWorldPosition());
      fx.burst(s.x, s.y, lit ? 'star' : 'light');
      audio.chime();
      return;
    }
    if (hits.length) {
      const obj = hits[0].object;
      if (obj.userData.light) {
        tree.cycleLight(obj.userData.light);
        const s = toScreen(tree.lightWorldPosition(obj.userData.light));
        fx.burst(s.x, s.y, 'light');
        audio.chime();
      } else if (obj.userData.star) {
        easterEgg();
      }
    } else {
      fx.burst(x, y, 'firework');
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    if (e.pointerType !== 'mouse') updateGiftHover(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || e.pointerId !== down.id) return;
    const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const dur = performance.now() - down.t;
    down = null;
    if (dist < 10 && dur < 700) handleTap(e.clientX, e.clientY);
    if (e.pointerType !== 'mouse') clearGiftHover();
  });
  canvas.addEventListener('pointercancel', () => { down = null; clearGiftHover(); });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      if (intro >= 1) fx.spark(e.clientX, e.clientY);
      updateGiftHover(e.clientX, e.clientY);
    } else if (down) {
      fx.spark(e.clientX, e.clientY);
    }
  });
  canvas.addEventListener('pointerleave', clearGiftHover);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (ui.isGrandBlessingOpen()) { ui.hideGrandBlessing(); startRestore(); }
      ui.hideEaster();
      ui.hideBlessing();
    }
    if (e.key.toLowerCase() === 'm') {
      ui.setMusicState(audio.toggle());
    }
  });

  // ---------- 尺寸响应 ----------
  let resizeTimer = null;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const w = window.innerWidth, h = window.innerHeight;
      camera.aspect = w / h;
      camera.fov = h > w ? 51 : 43;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY.maxPixelRatio));
      renderer.setSize(w, h, false);
      if (composer) composer.setSize(w, h);
      fx.resize();
    }, 90);
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);

  // 供自动化测试与后续维护使用的只读调试入口
  window.__XMAS__ = {
    scene, camera, renderer, controls, tree, particles: tree.particles, audio, fx, ui, room, snow, fireplace,
    get usingComposer() { return !!composer; },
    get frameCount() { return frameCount; },
    lightScreen: (i) => toScreen(tree.lights[i].pos),
    starScreen: () => toScreen(tree.starWorldPosition()),
    fireScreen: () => toScreen(fireplace.fireWorldPosition()),
    giftScreen: (i) => toScreen(tree.giftWorldPosition(i)),
    blessings: GIFT_BLESSINGS,
    christmasGifts: CHRISTMAS_GIFTS,
    christmasWord: CHRISTMAS_WORD,
    grandBlessing: GRAND_BLESSING,
    giftCount: tree.gifts.length,
    activeGiftIndex: () => tree.activeGiftIndex(),
    giftStates: () => tree.gifts.map(g => ({
      revealed: g.userData.revealed, reveal: g.userData.reveal,
      opened: g.userData.opened, vanish: g.userData.vanish, visible: g.visible
    })),
    get blessingOpen() { return ui.isBlessingOpen(); },
    get grandBlessingOpen() { return ui.isGrandBlessingOpen(); },
    get finaleState() {
      return { phase: finalePhase, dim: sceneDim, opened: tree.openedGiftCount, total: tree.gifts.length };
    },
    startFinale,
    openGift: (i) => openGift(i),
    get intro() { return intro; },
    // 冻结/设定开场进度，便于视觉验收逐帧截图；传 null 恢复自动推进
    setIntro: (v) => {
      if (v === null) { introFrozen = false; return; }
      introFrozen = true;
      intro = Math.max(0, Math.min(1, v));
      if (intro < 1) {
        applyCinematicCamera(intro);
        controls.enabled = false;
      } else {
        camera.position.set(0, CAM_Y, HOME_Z);
        controls.target.set(0, TARGET_Y, 0);
        controls.enabled = true;
        controls.update();
      }
      introTextRevealed = intro >= 0.92;
      ui.setIntroText(introTextRevealed);
    }
  };

  // ---------- 主循环 ----------
  const clock = new THREE.Clock();
  let elapsed = 0;
  let intro = 0;
  let introFrozen = false;
  let introTextRevealed = false;
  let ready = false;
  let frameCount = 0;

  function animate() {
    requestAnimationFrame(animate);
    frameCount++;
    const raw = clock.getDelta();
    if (document.hidden) return;
    // 动画与开场按真实时钟推进；粒子物理单独限幅，避免掉帧时数值爆炸
    const dt = Math.min(raw, 0.05);
    const timeDt = Math.min(raw, 0.6);
    elapsed += timeDt;

    if (intro < 1 && !introFrozen) {
      intro = Math.min(1, intro + timeDt / QUALITY.introDuration);
      if (intro < 1) {
        applyCinematicCamera(intro);
      } else {
        // 结束帧精确归位到最佳正面展示位，再无缝交还 OrbitControls
        camera.position.set(0, CAM_Y, HOME_Z);
        controls.target.set(0, TARGET_Y, 0);
        controls.enabled = true;
      }
    }
    // 第五幕文字淡入（进度 92%）；冻结验收时由 setIntro 同步控制
    if ((intro >= 0.92) !== introTextRevealed) {
      introTextRevealed = intro >= 0.92;
      ui.setIntroText(introTextRevealed);
    }

    // 入场期间相机由运镜函数直接控制，避免 OrbitControls 的距离/角度钳制干扰
    if (intro >= 1) controls.update();
    room.update(elapsed);
    fireplace.update(elapsed, dt, intro, timeDt);
    snow.update(elapsed, dt);
    tree.update(elapsed, dt, intro, timeDt);
    applyIntroRoomDim(intro);
    maybeIntroStar(intro);
    updateFinale(timeDt);
    fx.update(dt);
    fx.draw();

    if (composer) composer.render();
    else renderer.render(scene, camera);

    if (!ready) {
      ready = true;
      setTimeout(() => ui.hideLoading(), 420);
    }
  }
  animate();
}

if (hasWebGL()) {
  try {
    boot();
  } catch (err) {
    console.error('Scene boot failed:', err);
    const loading = document.getElementById('loading');
    loading.classList.add('hidden');
    document.getElementById('fallback').classList.remove('hidden');
  }
} else {
  const loading = document.getElementById('loading');
  loading.classList.add('hidden');
  document.getElementById('fallback').classList.remove('hidden');
}
