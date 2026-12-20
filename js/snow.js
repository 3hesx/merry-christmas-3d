import * as THREE from 'three';
import { QUALITY } from './config.js';
import { rng, makeNightTexture, makeSnowTexture } from './utils.js';

export function createSnow(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // 窗外夜景（透过后墙洞口可见）
  const night = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 4.5),
    new THREE.MeshBasicMaterial({ map: makeNightTexture(), toneMapped: false })
  );
  night.position.set(-2.925, 2.15, -5.1);
  group.add(night);

  // 窗内外多层飘雪
  const count = QUALITY.snowCount;
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const phase = new Float32Array(count);
  const random = rng(404);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = -5.15 + random() * 4.5;
    pos[i * 3 + 1] = -0.4 + random() * 5.0;
    pos[i * 3 + 2] = -4.95 + random() * 0.85;
    speed[i] = 0.22 + random() * 0.48;
    phase[i] = random() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    map: makeSnowTexture(), color: 0xeaf7ff, size: 0.062,
    transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending,
    depthWrite: false, sizeAttenuation: true
  });
  const flakes = new THREE.Points(geo, mat);
  group.add(flakes);

  function update(elapsed, dt) {
    const arr = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      const ix = i * 3, iy = ix + 1;
      arr[iy] -= speed[i] * dt;
      arr[ix] += Math.sin(elapsed * 0.55 + phase[i]) * dt * 0.055;
      if (arr[iy] < -0.5) {
        arr[iy] = 4.6;
        arr[ix] = -5.15 + random() * 4.5;
      }
      if (arr[ix] > -0.7) arr[ix] = -5.15;
      if (arr[ix] < -5.2) arr[ix] = -0.75;
    }
    geo.attributes.position.needsUpdate = true;
  }

  // 相机绕到窗外（后墙背侧）时隐藏夜景平面与雪粒子，避免它们挡在树前面
  function updateCutaway(camera) {
    const outside = camera.position.z < -4.6;
    night.visible = !outside;
    flakes.visible = !outside;
  }

  return { group, update, updateCutaway };
}
