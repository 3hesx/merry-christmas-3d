import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

function canvas(sizeW, sizeH) {
  const c = document.createElement('canvas');
  c.width = sizeW;
  c.height = sizeH;
  return c;
}

function tex(c, repeatX = 1, repeatY = 1) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  return t;
}

/** 柔和径向光晕，用于精灵光斑 */
export function makeGlowTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,255,255,0.82)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.24)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 360° 开放式展示空间的夜空穹顶：渐变夜色 + 细星 */
export function makeNightDomeTexture() {
  const c = canvas(1024, 512);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#020610');
  grd.addColorStop(0.55, '#071629');
  grd.addColorStop(1, '#102a44');
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 512);
  const r = rng(9821);
  for (let i = 0; i < 520; i++) {
    const x = r() * 1024;
    const y = r() * 430;
    const s = 0.35 + r() * 1.35;
    g.fillStyle = `rgba(220,238,255,${0.18 + r() * 0.62})`;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 柔边雪花点 */
export function makeSnowTexture() {
  const c = canvas(64, 64);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(226,244,255,0.78)');
  grd.addColorStop(1, 'rgba(190,225,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 木地板：深色胡桃木长板 */
export function makeWoodTexture() {
  const c = canvas(256, 512);
  const g = c.getContext('2d');
  const r = rng(7);
  g.fillStyle = '#33231a';
  g.fillRect(0, 0, 256, 512);
  const plankW = 256 / 4;
  for (let p = 0; p < 4; p++) {
    const x = p * plankW;
    const tone = 40 + Math.floor(r() * 16);
    g.fillStyle = `rgb(${tone + 22},${tone + 4},${tone - 8})`;
    g.fillRect(x + 1, 0, plankW - 2, 512);
    for (let i = 0; i < 42; i++) {
      const yy = r() * 512;
      g.strokeStyle = `rgba(${r() > 0.5 ? '20,12,8' : '120,84,54'},${0.05 + r() * 0.14})`;
      g.lineWidth = 0.5 + r() * 1.4;
      g.beginPath();
      g.moveTo(x + 3 + r() * (plankW - 6), yy);
      g.bezierCurveTo(x + r() * plankW, yy + 20, x + r() * plankW, yy + 50, x + r() * plankW, yy + 90);
      g.stroke();
    }
    g.fillStyle = 'rgba(12,7,4,0.55)';
    g.fillRect(x, 0, 1.5, 512);
    // 板缝错落
    const seamY = (p % 2 ? 170 : 350) + r() * 60;
    g.fillStyle = 'rgba(10,6,4,0.5)';
    g.fillRect(x, seamY, plankW, 2);
  }
  return tex(c, 5, 5);
}

/** 墙面：暖褐色灰泥 */
export function makeWallTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  const r = rng(23);
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#3b2c28');
  grd.addColorStop(0.55, '#514037');
  grd.addColorStop(1, '#634a3b');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? '255,225,190' : '18,10,8'},${r() * 0.05})`;
    g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
  }
  return tex(c, 4, 2);
}

/** 壁炉石材 */
export function makeStoneTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  const r = rng(91);
  g.fillStyle = '#7a7269';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const v = 90 + r() * 70;
    g.fillStyle = `rgba(${v},${v - 6},${v - 14},${r() * 0.3})`;
    g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3);
  }
  g.strokeStyle = 'rgba(40,35,32,0.22)';
  g.lineWidth = 1;
  for (let y = 0; y < 256; y += 42) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke();
  }
  return tex(c, 2, 2);
}

/** 窗外雪夜 */
export function makeNightTexture() {
  const W = 1024, H = 640;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  const r = rng(314);

  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#020915');
  sky.addColorStop(0.42, '#0a203c');
  sky.addColorStop(0.78, '#1b4668');
  sky.addColorStop(1, '#2c607c');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);

  // 极光微光
  const aur = g.createRadialGradient(W * 0.25, H * 0.35, 10, W * 0.25, H * 0.35, 380);
  aur.addColorStop(0, 'rgba(94,202,190,0.18)');
  aur.addColorStop(1, 'rgba(94,202,190,0)');
  g.fillStyle = aur;
  g.fillRect(0, 0, W, H);

  // 月亮与光晕
  const mx = W * 0.78, my = H * 0.2;
  const halo = g.createRadialGradient(mx, my, 6, mx, my, 150);
  halo.addColorStop(0, 'rgba(236,246,255,0.85)');
  halo.addColorStop(0.12, 'rgba(200,229,255,0.4)');
  halo.addColorStop(1, 'rgba(180,220,255,0)');
  g.fillStyle = halo;
  g.fillRect(mx - 160, my - 160, 320, 320);
  g.fillStyle = '#f2f8ff';
  g.beginPath(); g.arc(mx, my, 27, 0, Math.PI * 2); g.fill();

  // 星点
  for (let i = 0; i < 180; i++) {
    const x = r() * W, y = r() * H * 0.66;
    const a = 0.2 + r() * 0.75;
    g.fillStyle = `rgba(226,242,255,${a})`;
    g.beginPath(); g.arc(x, y, r() < 0.1 ? 1.6 : 0.8, 0, Math.PI * 2); g.fill();
  }

  // 远山
  g.fillStyle = 'rgba(12,35,54,0.85)';
  g.beginPath();
  g.moveTo(0, H);
  for (let x = 0; x <= W; x += 40) {
    g.lineTo(x, H * 0.66 + Math.sin(x * 0.008) * 30 + Math.sin(x * 0.021) * 14);
  }
  g.lineTo(W, H); g.closePath(); g.fill();

  // 近处松林剪影
  for (let i = 0; i < 46; i++) {
    const x = r() * W;
    const h = 70 + r() * 150;
    const y = H - 10;
    g.fillStyle = `rgba(6,24,36,${0.55 + r() * 0.4})`;
    g.beginPath();
    g.moveTo(x, y - h);
    g.lineTo(x - h * 0.19, y);
    g.lineTo(x + h * 0.19, y);
    g.closePath(); g.fill();
    g.beginPath();
    g.moveTo(x, y - h * 0.72);
    g.lineTo(x - h * 0.26, y + 10);
    g.lineTo(x + h * 0.26, y + 10);
    g.closePath(); g.fill();
  }

  // 地平线雪光
  const snowGlow = g.createLinearGradient(0, H - 100, 0, H);
  snowGlow.addColorStop(0, 'rgba(190,224,244,0)');
  snowGlow.addColorStop(1, 'rgba(196,229,246,0.26)');
  g.fillStyle = snowGlow;
  g.fillRect(0, H - 100, W, 100);

  return tex(c);
}

/** 圣诞树下的深红地毯 */
export function makeRugTexture() {
  const S = 512;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 30, S / 2, S / 2, S / 2);
  grd.addColorStop(0, '#571726');
  grd.addColorStop(0.7, '#3d0f1c');
  grd.addColorStop(1, '#250812');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(222,183,104,0.55)';
  [210, 186, 120].forEach((rad, i) => {
    g.lineWidth = i === 0 ? 5 : 2;
    g.beginPath(); g.arc(S / 2, S / 2, rad, 0, Math.PI * 2); g.stroke();
  });
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    g.save();
    g.translate(S / 2 + Math.cos(a) * 157, S / 2 + Math.sin(a) * 157);
    g.rotate(a);
    g.fillStyle = 'rgba(226,190,112,0.42)';
    g.beginPath(); g.moveTo(0, -8); g.lineTo(4, 0); g.lineTo(0, 8); g.lineTo(-4, 0); g.closePath(); g.fill();
    g.restore();
  }
  return tex(c);
}

/** 黑胶唱片 */
export function makeVinylTexture() {
  const S = 256;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#0a0a0d';
  g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
  for (let r = 30; r < 124; r += 5) {
    g.strokeStyle = `rgba(140,150,165,${0.03 + (r % 3) * 0.02})`;
    g.lineWidth = 1.2;
    g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.stroke();
  }
  g.fillStyle = '#a3342c';
  g.beginPath(); g.arc(128, 128, 28, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#e8c98a';
  g.font = 'bold 11px Georgia';
  g.textAlign = 'center';
  g.fillText('NOEL', 128, 132);
  g.fillStyle = '#08080a';
  g.beginPath(); g.arc(128, 128, 3.5, 0, Math.PI * 2); g.fill();
  return tex(c);
}

/** 壁炉上方的木质牌匾 */
export function makePlaqueTexture() {
  const W = 640, H = 160;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#261a13');
  grd.addColorStop(1, '#3a271b');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(232,201,138,0.5)';
  g.lineWidth = 2;
  g.strokeRect(12, 12, W - 24, H - 24);
  g.textAlign = 'center';
  g.fillStyle = '#ecd39a';
  g.font = 'italic 58px Georgia, serif';
  g.fillText('Merry Christmas', W / 2, 102);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
