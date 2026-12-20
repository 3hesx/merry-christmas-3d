import * as THREE from 'three';
import {
  makeWoodTexture, makeWallTexture, makePlaqueTexture,
  makeVinylTexture, makeRugTexture
} from './utils.js';

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function createRoom(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // 剖面式墙体分组：相机绕到墙外时整组隐藏，避免任意角度遮挡圣诞树主体
  const backWall = new THREE.Group();
  const leftWall = new THREE.Group();
  const rightWall = new THREE.Group();
  group.add(backWall, leftWall, rightWall);

  const woodTex = makeWoodTexture();
  const wallTex = makeWallTexture();
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.96, metalness: 0 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x2b1c17, roughness: 0.78, metalness: 0.06 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x503629, roughness: 0.7 });

  // ---------- 地板 ----------
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82, metalness: 0.04 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // ---------- 后墙（为窗户留出洞口） ----------
  const wallZ = -4.3;
  backWall.add(box(2.5, 6.2, 0.22, wallMat, -5.75, 3.1, wallZ));
  backWall.add(box(8.35, 6.2, 0.22, wallMat, 2.825, 3.1, wallZ));
  backWall.add(box(3.15, 2.75, 0.22, wallMat, -2.925, 4.825, wallZ));
  backWall.add(box(3.15, 0.95, 0.22, wallMat, -2.925, 0.475, wallZ));

  // 侧墙（完整 360° 旋转时会按相机位置剖面隐藏）
  const sideMat = wallMat.clone();
  leftWall.add(box(0.22, 6.2, 8.4, sideMat, -7, 3.1, -0.1));
  rightWall.add(box(0.22, 6.2, 8.4, sideMat.clone(), 7, 3.1, -0.1));

  // 踢脚线
  backWall.add(box(14, 0.18, 0.3, trimMat, 0, 0.09, -4.05));

  // ---------- 窗户 ----------
  const win = new THREE.Group();
  const wz = -4.1;
  win.add(box(0.15, 2.7, 0.2, darkWood, -4.5, 2.2, wz));
  win.add(box(0.15, 2.7, 0.2, darkWood, -1.35, 2.2, wz));
  win.add(box(3.3, 0.15, 0.2, darkWood, -2.925, 3.45, wz));
  win.add(box(3.55, 0.14, 0.48, trimMat, -2.925, 0.93, -3.98));
  win.add(box(0.075, 2.5, 0.1, darkWood, -2.925, 2.2, wz + 0.02));
  win.add(box(3.05, 0.075, 0.1, darkWood, -2.925, 2.18, wz + 0.02));
  // 窗帘
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0x1c4a4c, roughness: 1, side: THREE.DoubleSide });
  [-4.22, -1.63].forEach((x, i) => {
    const c = box(0.5, 2.95, 0.12, curtainMat, x, 2.15, -3.97);
    win.add(c);
    for (let f = 0; f < 3; f++) {
      win.add(box(0.1, 2.9, 0.14, curtainMat, x + (f - 1) * 0.15 + (i ? 0.02 : -0.02), 2.15, -3.94));
    }
  });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.6, 10), darkWood);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(-2.925, 3.65, -3.93);
  win.add(rod);
  // 玻璃：极淡的冷色反光，不遮挡雪景
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(3.02, 2.38),
    new THREE.MeshBasicMaterial({
      color: 0xbfe4ff, transparent: true, opacity: 0.07,
      depthWrite: false, side: THREE.DoubleSide
    })
  );
  glass.position.set(-2.925, 2.2, -4.16);
  win.add(glass);
  backWall.add(win);

  // ---------- 地毯 ----------
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(2.55, 56),
    new THREE.MeshStandardMaterial({ map: makeRugTexture(), roughness: 0.96 })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.008;
  rug.receiveShadow = true;
  group.add(rug);

  // ---------- 壁炉上方牌匾 ----------
  const plaqueBack = box(2.45, 0.66, 0.08, darkWood, 2.6, 3.0, -4.11);
  backWall.add(plaqueBack);
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(2.32, 0.55),
    new THREE.MeshStandardMaterial({
      map: makePlaqueTexture(), roughness: 0.72,
      emissive: 0x2a1d0d, emissiveIntensity: 0.32
    })
  );
  plaque.position.set(2.6, 3.0, -4.06);
  backWall.add(plaque);

  // ---------- 复古唱片机 ----------
  const phono = new THREE.Group();
  phono.position.set(-3.2, 0, 0.85);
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
  // 唱臂
  const arm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8),
    new THREE.MeshStandardMaterial({ color: 0xc8b58a, metalness: 0.85, roughness: 0.25 })
  );
  arm.rotation.set(0.2, 0, Math.PI / 2.7);
  arm.position.set(0.24, 1.1, 0.05);
  phono.add(arm);
  phono.add(box(0.06, 0.05, 0.09, baseMat, 0.42, 1.08, 0.05));

  // 铜制喇叭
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
  const pipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.035, 0.5, 10), hornMat
  );
  pipe.position.set(-0.21, 1.02, -0.02);
  pipe.rotation.z = 0.78;
  phono.add(pipe);
  group.add(phono);

  // 暖色环境补光
  const warmFill = new THREE.PointLight(0xffb877, 0.65, 9, 2);
  warmFill.position.set(-3.2, 2.4, 1.2);
  group.add(warmFill);
  const ceilingGlow = new THREE.PointLight(0xffd9a8, 0.5, 12, 2);
  ceilingGlow.position.set(0, 4.6, 1.4);
  group.add(ceilingGlow);

  function update(elapsed) {
    record.rotation.z = elapsed * 0.55;
    warmFill.intensity = 0.6 + Math.sin(elapsed * 0.9) * 0.04;
  }

  // 360° 剖面可见性：相机越过某面墙时隐藏该墙，
  // 正面视角仍是完整的客厅，转到背面则自然“切开”房间露出圣诞树。
  function updateCutaway(camera) {
    const p = camera.position;
    rightWall.visible = p.x < 6.6;
    leftWall.visible = p.x > -6.6;
    backWall.visible = p.z > -3.95;
    // 唱片机在相机远距绕到左侧时也会挡住树下礼物，仅在此时隐藏
    phono.visible = !(p.x < -8.5 && p.z > -3.5);
  }

  function getCutawayState() {
    return { back: backWall.visible, left: leftWall.visible, right: rightWall.visible };
  }

  return { group, update, updateCutaway, getCutawayState };
}
