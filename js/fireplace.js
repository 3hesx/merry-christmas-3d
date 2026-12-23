import * as THREE from 'three';
import { QUALITY } from './config.js';
import { rng, makeGlowTexture, makeSnowTexture, makeStoneTexture } from './utils.js';

const flameVert = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const flameFrag = `
uniform float uTime;
uniform float uIntensity;
uniform float uSeed;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}
void main() {
  vec2 uv = vUv;
  float n = fbm(vec2(uv.x * 3.1 + uSeed, uv.y * 2.3 - uTime * 1.35));
  float sway = sin(uTime * 2.2 + uSeed * 5.0 + uv.y * 4.5) * 0.05;
  float x = abs(uv.x - 0.5 + sway);
  float shape = smoothstep(0.5, 0.03, x + uv.y * 0.26 + n * 0.2 - 0.1);
  float tip = smoothstep(1.18, 0.58, uv.y + n * 0.16);
  float base = smoothstep(0.0, 0.08, uv.y);
  float a = shape * tip * base * uIntensity;
  vec3 col = mix(vec3(1.0, 0.16, 0.01), vec3(1.0, 0.86, 0.38), pow(clamp(a, 0.0, 1.0), 1.2));
  gl_FragColor = vec4(col * 1.75, a * 0.92);
}`;

export function createFireplace(scene) {
  const group = new THREE.Group();
  // 后移到开放空间边缘：正面仍清晰可见，背面也不会挡在相机与圣诞树之间
  group.position.set(3.4, 0, -5.6);
  scene.add(group);

  const stoneMat = new THREE.MeshStandardMaterial({
    map: makeStoneTexture(), color: 0xb8afa4, roughness: 0.93, metalness: 0.02
  });
  const darkStone = new THREE.MeshStandardMaterial({ color: 0x24201e, roughness: 1 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x33231c, roughness: 0.72, metalness: 0.05 });

  function b(w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }

  // 炉膛与石材外框
  b(2.0, 1.5, 0.14, darkStone, 0, 0.86, 0.02);
  b(0.12, 1.3, 0.52, stoneMat, -0.95, 0.86, 0.3);
  b(0.12, 1.3, 0.52, stoneMat, 0.95, 0.86, 0.3);
  b(2.32, 0.14, 0.9, stoneMat, 0, 0.07, 0.42);
  b(0.34, 2.24, 0.56, stoneMat, -1.17, 1.12, 0.3);
  b(0.34, 2.24, 0.56, stoneMat, 1.17, 1.12, 0.3);
  b(2.68, 0.36, 0.58, stoneMat, 0, 2.4, 0.3);
  b(3.0, 0.15, 0.78, woodMat, 0, 2.65, 0.34);

  // 木柴
  const logMat = new THREE.MeshStandardMaterial({
    color: 0x3b2418, roughness: 1, emissive: 0x4a1403, emissiveIntensity: 0.45
  });
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.86, 9), logMat);
    log.rotation.z = Math.PI / 2 + (i % 2 ? 0.07 : -0.06);
    log.position.set(0, 0.23 + (i > 1 ? 0.12 : 0), 0.22 + i * 0.11);
    log.castShadow = true;
    group.add(log);
  }

  // 动态火焰（多层噪声着色器）
  const flames = [];
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uSeed: { value: i * 3.7 + 1.3 }
      },
      vertexShader: flameVert,
      fragmentShader: flameFrag,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.15 - i * 0.1, 1.2 - i * 0.08), mat);
    mesh.position.set((i - 1) * 0.08, 0.78, 0.35 + i * 0.13);
    mesh.rotation.y = (i - 1) * 0.16;
    group.add(mesh);
    flames.push(mat);
  }

  const glowTex = makeGlowTexture();
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xff8536, transparent: true, opacity: 0.4,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0, 0.72, 0.58);
  glow.scale.setScalar(2.4);
  group.add(glow);

  const fireLight = new THREE.PointLight(0xff8a3c, 0, 6.2, 2);
  fireLight.position.set(0, 0.85, 0.85);
  group.add(fireLight);

  // 上升火星
  const emberCount = QUALITY.emberCount;
  const positions = new Float32Array(emberCount * 3);
  const speeds = new Float32Array(emberCount);
  const random = rng(88);
  for (let i = 0; i < emberCount; i++) {
    positions[i * 3] = (random() - 0.5) * 1.1;
    positions[i * 3 + 1] = 0.3 + random() * 1.4;
    positions[i * 3 + 2] = 0.4 + random() * 0.3;
    speeds[i] = 0.25 + random() * 0.5;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const emberMat = new THREE.PointsMaterial({
    map: makeSnowTexture(), color: 0xffb257, size: 0.045,
    transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
    depthWrite: false, sizeAttenuation: true
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  group.add(embers);

  // 圣诞袜
  const sockRed = new THREE.MeshStandardMaterial({ color: 0xa72730, roughness: 0.92 });
  const sockWhite = new THREE.MeshStandardMaterial({ color: 0xf1e7d8, roughness: 0.95 });
  [-0.82, 0.82].forEach((x, i) => {
    const sock = new THREE.Group();
    sock.position.set(x, 2.4, 0.72);
    sock.rotation.z = i ? -0.08 : 0.08;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.08), sockRed);
    body.position.y = -0.18;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.1, 0.08), sockRed);
    foot.position.set(i ? -0.05 : 0.05, -0.36, 0);
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.095), sockWhite);
    cuff.position.y = -0.01;
    sock.add(body, foot, cuff);
    group.add(sock);
  });

  // 炉膛命中盒：点击火焰可熄灭 / 复燃
  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.4, 0.8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hit.position.set(0, 0.84, 0.48);
  hit.userData.fireplace = true;
  group.add(hit);
  const hitTargets = [hit];

  let level = 0;
  let lit = true; // 点火开关：true 燃烧，false 熄灭
  function toggle() { lit = !lit; return lit; }
  function update(elapsed, dt, intro, timeDt = dt) {
    // 用真实时钟推进熄灭/复燃，低帧率下也能在约 0.6 秒内完成过渡
    const target = lit ? Math.min(1, intro) : 0;
    level += (target - level) * Math.min(1, timeDt * 5.5);
    if (Math.abs(target - level) < 0.001) level = target;
    const flicker = 0.82 + Math.sin(elapsed * 7.3) * 0.08 + Math.sin(elapsed * 13.7) * 0.05 + Math.sin(elapsed * 3.1) * 0.05;
    const intensity = level * flicker;
    flames.forEach((m, i) => {
      m.uniforms.uTime.value = elapsed;
      m.uniforms.uIntensity.value = intensity * (1 - i * 0.1) * 1.35;
    });
    glowMat.opacity = intensity * 0.5;
    glow.scale.setScalar(2.2 + intensity * 0.35 + Math.sin(elapsed * 4) * 0.08);
    fireLight.intensity = intensity * 1.9;
    logMat.emissiveIntensity = 0.05 + level * 0.4;
    emberMat.opacity = level * 0.85;
    embers.visible = level > 0.01;

    const arr = emberGeo.attributes.position.array;
    for (let i = 0; i < emberCount; i++) {
      const iy = i * 3 + 1;
      arr[iy] += speeds[i] * dt * (0.5 + intensity * 0.6);
      arr[i * 3] += Math.sin(elapsed * 1.7 + i) * dt * 0.03;
      if (arr[iy] > 2.0) {
        arr[iy] = 0.32;
        arr[i * 3] = (random() - 0.5) * 1.0;
      }
    }
    emberGeo.attributes.position.needsUpdate = true;
  }

  // 壁炉主体、火焰、火星与光照始终存在，不再随相机角度切换可见性。
  function updateCutaway() {}

  return {
    group, update, updateCutaway, hitTargets, toggle,
    get lit() { return lit; },
    get level() { return level; },
    fireWorldPosition: () => group.localToWorld(new THREE.Vector3(0, 0.85, 0.55))
  };
}
