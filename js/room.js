import * as THREE from 'three';
import {
  makeWoodTexture, makeWallTexture, makePlaqueTexture,
  makeVinylTexture, makeRugTexture, makeNightDomeTexture
} from './utils.js';

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// 朝内可见的单面墙板：相机绕到墙外时由背面剔除自然隐去，
// 不需要按角度切换 visible，也不会出现闪烁或突然消失。
function panel(w, h, mat, x, y, z, rotY = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  m.receiveShadow = true;
  return m;
}

export function createRoom(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const woodTex = makeWoodTexture();
  const wallTex = makeWallTexture();
  // 墙面与木饰面整体偏冷紫，和粉紫粒子树同色系；壁炉仍保留暖色对比
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, color: 0x9a86a6, roughness: 0.96, metalness: 0 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x2b1828, roughness: 0.78, metalness: 0.06 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x50304a, roughness: 0.7 });

  // ---------- 夜空穹顶：任意角度都有稳定的远景，不再是空洞 ----------
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(30, 32, 16),
    new THREE.MeshBasicMaterial({
      map: makeNightDomeTexture(), side: THREE.BackSide,
      depthWrite: false, fog: false
    })
  );
  group.add(dome);

  // ---------- 地板 ----------
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshStandardMaterial({ map: woodTex, color: 0xb7a6b8, roughness: 0.82, metalness: 0.04 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // ---------- 后墙（单面，为窗户留出洞口） ----------
  const wallZ = -6.2;
  group.add(panel(2.2, 6.2, wallMat, -5.9, 3.1, wallZ));
  group.add(panel(8.2, 6.2, wallMat, 2.9, 3.1, wallZ));
  group.add(panel(3.6, 2.6, wallMat, -3.0, 4.9, wallZ));
  group.add(panel(3.6, 0.9, wallMat, -3.0, 0.45, wallZ));

  // 侧墙（单面，法线朝房间内侧）
  group.add(panel(10.7, 6.2, wallMat, -7, 3.1, -0.85, Math.PI / 2));
  group.add(panel(10.7, 6.2, wallMat, 7, 3.1, -0.85, -Math.PI / 2));

  // 低位踢脚线：不会遮挡树冠，同时保留房间轮廓
  group.add(box(14, 0.18, 0.26, trimMat, 0, 0.09, -6.05));
  group.add(box(0.26, 0.18, 10.7, trimMat, -6.9, 0.09, -0.85));
  group.add(box(0.26, 0.18, 10.7, trimMat, 6.9, 0.09, -0.85));

  // ---------- 窗户 ----------
  const win = new THREE.Group();
  const wz = -6.03;
  win.add(box(0.15, 2.7, 0.2, darkWood, -4.8, 2.2, wz));
  win.add(box(0.15, 2.7, 0.2, darkWood, -1.2, 2.2, wz));
  win.add(box(3.6, 0.15, 0.2, darkWood, -3.0, 3.6, wz));
  win.add(box(3.8, 0.14, 0.48, trimMat, -3.0, 0.93, -5.92));
  win.add(box(0.075, 2.5, 0.1, darkWood, -3.0, 2.2, wz + 0.02));
  win.add(box(3.3, 0.075, 0.1, darkWood, -3.0, 2.18, wz + 0.02));

  const curtainMat = new THREE.MeshStandardMaterial({ color: 0x1c4a4c, roughness: 1, side: THREE.DoubleSide });
  [-4.55, -1.45].forEach((x, i) => {
    win.add(box(0.5, 2.95, 0.12, curtainMat, x, 2.15, -5.9));
    for (let f = 0; f < 3; f++) {
      win.add(box(0.1, 2.9, 0.14, curtainMat,
        x + (f - 1) * 0.15 + (i ? 0.02 : -0.02), 2.15, -5.87));
    }
  });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.9, 10), darkWood);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(-3.0, 3.8, -5.86);
  win.add(rod);

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(3.5, 2.5),
    new THREE.MeshBasicMaterial({
      color: 0xbfe4ff, transparent: true, opacity: 0.07,
      depthWrite: false, side: THREE.DoubleSide
    })
  );
  glass.position.set(-3.0, 2.2, -6.13);
  win.add(glass);
  group.add(win);

  // ---------- 地毯 ----------
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(2.55, 56),
    new THREE.MeshStandardMaterial({ map: makeRugTexture(), roughness: 0.96 })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.008;
  rug.receiveShadow = true;
  group.add(rug);

  // ---------- 壁炉上方牌匾（跟随壁炉后移） ----------
  const plaqueBack = box(2.45, 0.66, 0.08, darkWood, 3.4, 3.0, -6.03);
  group.add(plaqueBack);
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(2.32, 0.55),
    new THREE.MeshStandardMaterial({
      map: makePlaqueTexture(), roughness: 0.72,
      emissive: 0x2a1d0d, emissiveIntensity: 0.32
    })
  );
  plaque.position.set(3.4, 3.0, -5.98);
  group.add(plaque);

  // ---------- 复古唱片机（移到左侧后方，避开树下礼物） ----------
  const phono = new THREE.Group();
  phono.position.set(-4.6, 0, -1.6);
  phono.rotation.y = 0.32;
  const tableTop = box(1.5, 0.08, 0.92, darkWood, 0, 0.8, 0);
  phono.add(tableTop);
  [[-0.66, -0.38], [0.66, -0.38], [-0.66, 0.38], [0.66, 0.38]].forEach(([x, z]) => {
    phono.add(box(0.07, 0.78, 0.07, trimMat, x, 0.39, z));
  });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x4a2b1d, roughness: 0.5, metalness: 0.08 });
  phono.add(box(0.78, 0.2, 0.56, baseMat, 0, 0.94, 0));
  const platter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.29, 0.29, 0.022, 32),
    new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.5, metalness: 0.3 })
  );
  platter.position.y = 1.05;
  phono.add(platter);
  const record = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 48),
    new THREE.MeshStandardMaterial({ map: makeVinylTexture(), roughness: 0.28, metalness: 0.22 })
  );
  record.rotation.x = -Math.PI / 2;
  record.position.y = 1.063;
  phono.add(record);
  const arm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8),
    new THREE.MeshStandardMaterial({ color: 0xc8b58a, metalness: 0.85, roughness: 0.25 })
  );
  arm.rotation.set(0.2, 0, Math.PI / 2.7);
  arm.position.set(0.24, 1.1, 0.05);
  phono.add(arm);
  phono.add(box(0.06, 0.05, 0.09, baseMat, 0.42, 1.08, 0.05));

  const hornPoints = [
    [0.024, 0], [0.03, 0.16], [0.045, 0.28], [0.09, 0.4],
    [0.17, 0.53], [0.27, 0.64], [0.34, 0.7]
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const hornGeo = new THREE.LatheGeometry(hornPoints, 28);
  const hornMat = new THREE.MeshStandardMaterial({
    color: 0xc79a52, metalness: 0.88, roughness: 0.24, side: THREE.DoubleSide
  });
  const horn = new THREE.Mesh(hornGeo, hornMat);
  horn.position.set(-0.16, 1.1, -0.02);
  horn.rotation.z = 0.78;
  horn.castShadow = true;
  phono.add(horn);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.5, 10), hornMat);
  pipe.position.set(-0.21, 1.02, -0.02);
  pipe.rotation.z = 0.78;
  phono.add(pipe);
  group.add(phono);

  // ---------- 暖色环境补光 ----------
  const warmFill = new THREE.PointLight(0xffb877, 0.65, 9, 2);
  warmFill.position.set(-4.6, 2.4, -0.4);
  group.add(warmFill);
  const ceilingGlow = new THREE.PointLight(0xffd9a8, 0.5, 12, 2);
  ceilingGlow.position.set(0, 4.6, 1.4);
  group.add(ceilingGlow);

  function update(elapsed) {
    record.rotation.z = elapsed * 0.55;
    warmFill.intensity = 0.6 + Math.sin(elapsed * 0.9) * 0.04;
  }

  // 保留接口兼容旧验收脚本：场景已改为稳定开放空间，不再按角度隐藏任何物体
  function updateCutaway() {}
  function getCutawayState() { return { back: true, left: true, right: true }; }

  return { group, update, updateCutaway, getCutawayState };
}
