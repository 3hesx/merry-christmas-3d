import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { IS_MOBILE, LOW_POWER, QUALITY } from './config.js';
import { lerp, easeOutCubic } from './utils.js';
import { createRoom } from './room.js';
import { createFireplace } from './fireplace.js';
import { createSnow } from './snow.js';
import { createTree } from './tree.js';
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
    onCloseEaster: () => ui.hideEaster()
  });

  const audio = new ChristmasAudio();
  const fx = new OverlayFX(fxCanvas);

  // ---------- 渲染器 ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x061021);
  scene.fog = new THREE.FogExp2(0x081a30, 0.018);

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
  renderer.toneMappingExposure = 1.16;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // ---------- 基础光照 ----------
  scene.add(new THREE.HemisphereLight(0x9fc9ff, 0x352318, 0.62));
  scene.add(new THREE.AmbientLight(0xffffff, 0.14));
  const key = new THREE.DirectionalLight(0xffd6a5, 0.85);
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
  const coolFill = new THREE.DirectionalLight(0x78b9e8, 0.42);
  coolFill.position.set(-5, 3, -2);
  scene.add(coolFill);

  // ---------- 场景模块 ----------
  const room = createRoom(scene);
  const fireplace = createFireplace(scene);
  const snow = createSnow(scene);
  const tree = createTree(scene);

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
  controls.minAzimuthAngle = -1.05;
  controls.maxAzimuthAngle = 1.05;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.78;
  controls.enabled = false;
  controls.update();

  function resetView() {
    camera.position.set(0, CAM_Y, HOME_Z);
    controls.target.set(0, TARGET_Y, 0);
    controls.update();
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

  function handleTap(x, y) {
    ndc.x = (x / window.innerWidth) * 2 - 1;
    ndc.y = -(y / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(tree.targets, false);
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
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || e.pointerId !== down.id) return;
    const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const dur = performance.now() - down.t;
    down = null;
    if (dist < 10 && dur < 700) handleTap(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointercancel', () => { down = null; });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') fx.spark(e.clientX, e.clientY);
    else if (down) fx.spark(e.clientX, e.clientY);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') ui.hideEaster();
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
    scene, camera, renderer, controls, tree, audio, fx, ui, room, snow, fireplace,
    get usingComposer() { return !!composer; },
    get frameCount() { return frameCount; },
    lightScreen: (i) => toScreen(tree.lights[i].pos),
    starScreen: () => toScreen(tree.starWorldPosition()),
    get intro() { return intro; }
  };

  // ---------- 主循环 ----------
  const clock = new THREE.Clock();
  let elapsed = 0;
  let intro = 0;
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

    if (intro < 1) {
      intro = Math.min(1, intro + timeDt / (LOW_POWER ? 2.2 : 2.9));
      camera.position.z = lerp(HOME_Z + 1.8, HOME_Z, easeOutCubic(intro));
      if (intro >= 1) controls.enabled = true;
    }

    controls.update();
    room.update(elapsed);
    fireplace.update(elapsed, dt, intro);
    snow.update(elapsed, dt);
    tree.update(elapsed, dt, intro);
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
