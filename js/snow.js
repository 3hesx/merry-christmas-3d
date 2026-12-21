import * as THREE from 'three';
import { QUALITY } from './config.js';
import { rng, makeNightTexture, makeSnowTexture } from './utils.js';

export function createSnow(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // 窗外夜景（透过后墙洞口可见）
  const night = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 4.5),
    // 压暗窗外夜景，避免蓝色窗户与粉白粒子抢色；夜景与飘雪仍然可见
    new THREE.MeshBasicMaterial({ map: makeNightTexture(), color: 0x7d6a86, toneMapped: false })
  );
  night.position.set(-3.0, 2.15, -7.2);
  group.add(night);

  // 窗内外多层飘雪
  const count = QUALITY.snowCount;
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const phase = new Float32Array(count);
  const random = rng(404);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = -5.25 + random() * 4.5;
    pos[i * 3 + 1] = -0.4 + random() * 5.0;
    pos[i * 3 + 2] = -7.05 + random() * 0.85;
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

  // ---------- 环绕圣诞树的飘雪：360° 任意角度都能看到自然落雪 ----------
  const ac = QUALITY.ambientSnowCount;
  const apos = new Float32Array(ac * 3);
  const aspeed = new Float32Array(ac);
  const aphase = new Float32Array(ac);
  for (let i = 0; i < ac; i++) {
    const a = random() * Math.PI * 2;
    const r = 1.6 + random() * 6.2;
    apos[i * 3] = Math.cos(a) * r;
    apos[i * 3 + 1] = -0.2 + random() * 6.8;
    apos[i * 3 + 2] = Math.sin(a) * r;
    aspeed[i] = 0.18 + random() * 0.34;
    aphase[i] = random() * Math.PI * 2;
  }
  const ageo = new THREE.BufferGeometry();
  ageo.setAttribute('position', new THREE.BufferAttribute(apos, 3));
  const amat = new THREE.PointsMaterial({
    map: makeSnowTexture(), color: 0xf3d9ff, size: 0.075,
    transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending,
    depthWrite: false, sizeAttenuation: true
  });
  const ambient = new THREE.Points(ageo, amat);
  group.add(ambient);

  function update(elapsed, dt) {
    const arr = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      const ix = i * 3, iy = ix + 1;
      arr[iy] -= speed[i] * dt;
      arr[ix] += Math.sin(elapsed * 0.55 + phase[i]) * dt * 0.055;
      if (arr[iy] < -0.5) {
        arr[iy] = 4.6;
        arr[ix] = -5.25 + random() * 4.5;
      }
      if (arr[ix] > -0.8) arr[ix] = -5.25;
      if (arr[ix] < -5.3) arr[ix] = -0.85;
    }
    geo.attributes.position.needsUpdate = true;

    const aarr = ageo.attributes.position.array;
    for (let i = 0; i < ac; i++) {
      const ix = i * 3, iy = ix + 1;
      aarr[iy] -= aspeed[i] * dt;
      aarr[ix] += Math.sin(elapsed * 0.42 + aphase[i]) * dt * 0.09;
      if (aarr[iy] < -0.3) {
        aarr[iy] = 6.6;
        const a = random() * Math.PI * 2;
        const r = 1.6 + random() * 6.2;
        aarr[ix] = Math.cos(a) * r;
        aarr[ix + 2] = Math.sin(a) * r;
      }
    }
    ageo.attributes.position.needsUpdate = true;
  }

  // 夜景与飘雪始终稳定存在；单面后墙已从外侧自然背面剔除，无需切换可见性
  function updateCutaway() {}

  return { group, update, updateCutaway };
}
