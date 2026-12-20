import { QUALITY } from './config.js';

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const FIREWORK_PALETTES = [
  ['#ffd88a', '#ff9c5b', '#fff3cb'],
  ['#8fdcff', '#5b8dff', '#e4f7ff'],
  ['#a8f0d6', '#4fd1ae', '#f0fff8'],
  ['#ffb3d1', '#ff7ea8', '#ffe6f1'],
  ['#d6c2ff', '#9b8cff', '#f4efff']
];

export class OverlayFX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.rings = [];
    this.sprites = new Map();
    this.lastSpark = 0;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  sprite(color) {
    if (this.sprites.has(color)) return this.sprites.get(color);
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const [r, gg, b] = hexToRgb(color);
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, `rgba(255,255,255,1)`);
    grd.addColorStop(0.25, `rgba(${r},${gg},${b},0.95)`);
    grd.addColorStop(0.6, `rgba(${r},${gg},${b},0.28)`);
    grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
    this.sprites.set(color, c);
    return c;
  }

  add(p) {
    if (this.particles.length > QUALITY.maxMouseSparks * 4) this.particles.splice(0, 40);
    this.particles.push(p);
  }

  spark(x, y) {
    const now = performance.now();
    if (now - this.lastSpark < 44) return;
    this.lastSpark = now;
    const colors = ['#fff1c9', '#bfe9ff', '#ffffff', '#ffd9a0'];
    const color = colors[Math.floor(Math.random() * colors.length)];
    this.add({
      x, y, px: x, py: y,
      vx: (Math.random() - 0.5) * 12,
      vy: -8 - Math.random() * 20,
      life: 0.7 + Math.random() * 0.6,
      max: 0.7 + Math.random() * 0.6,
      size: 2 + Math.random() * 3,
      color, gravity: -2, drag: 0.98, trail: false, alpha: 0.75
    });
    // 让 max 与 life 一致
    const p = this.particles[this.particles.length - 1];
    p.max = p.life;
  }

  burst(x, y, kind = 'firework') {
    const isStar = kind === 'star';
    const isLight = kind === 'light';
    const isGift = kind === 'gift';
    const isHeart = kind === 'heart';
    const palette = isStar
      ? ['#fff4cf', '#ffd77e', '#ffe9a8', '#ffffff', '#9fe8ff']
      : isLight
        ? ['#ffffff', '#cceeff', '#ffe9b8']
        : isGift
          ? ['#ffe0a0', '#9fe4ff', '#fff8dc', '#ffd06e']
          : isHeart
            ? ['#ff9ed8', '#c79bff', '#fff0fb', '#ff6fb5']
            : FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
    const total = isStar ? QUALITY.starBurstParticles : isLight ? 20 : isGift ? 32 : isHeart ? 46 : QUALITY.fireworkParticles;

    for (let i = 0; i < total; i++) {
      const a = (i / total) * Math.PI * 2 + Math.random() * 0.28;
      const outer = Math.random() > 0.42;
      const speed = isLight
        ? 24 + Math.random() * 52
        : isGift
          ? 40 + Math.random() * 110
          : isHeart
            ? 36 + Math.random() * 96
            : outer ? 95 + Math.random() * 165 : 35 + Math.random() * 85;
      const life = isLight
        ? 0.45 + Math.random() * 0.4
        : isGift
          ? 0.7 + Math.random() * 0.7
          : isHeart
            ? 0.9 + Math.random() * 0.8
            : 0.85 + Math.random() * (isStar ? 1.25 : 0.85);
      const color = palette[i % palette.length];
      this.add({
        x, y, px: x, py: y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - (isStar ? 22 : 0),
        life, max: life,
        size: (isLight ? 2.5 : isGift ? 3 : isHeart ? 3 : outer ? 3 : 4.5) + Math.random() * 3,
        color, gravity: isGift ? 56 : isLight ? -6 : isStar ? 42 : isHeart ? 24 : 92, drag: 0.965,
        trail: !isLight, alpha: 0.95
      });
    }
    // 中心闪光
    const flashLife = isLight || isGift ? 0.24 : isHeart ? 0.3 : 0.34;
    this.add({
      x, y, px: x, py: y, vx: 0, vy: 0,
      life: flashLife, max: flashLife,
      size: isStar ? 46 : isLight || isGift ? 20 : isHeart ? 26 : 30,
      color: palette[0], gravity: 0, drag: 1, trail: false, alpha: 0.85
    });
    this.rings.push({
      x, y, r: 4,
      speed: isStar ? 210 : isLight ? 70 : isGift ? 120 : isHeart ? 100 : 155,
      life: isLight || isGift ? 0.45 : isHeart ? 0.55 : 0.65, max: isLight || isGift ? 0.45 : isHeart ? 0.55 : 0.65,
      color: palette[1]
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.px = p.x; p.py = p.y;
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.r += r.speed * dt;
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }
  }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = 'lighter';

    for (const r of this.rings) {
      const a = Math.max(0, r.life / r.max);
      ctx.globalAlpha = a * 0.42;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.6 * a + 0.4;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const p of this.particles) {
      const k = Math.max(0, p.life / p.max);
      const alpha = k * k * p.alpha;
      if (p.trail) {
        ctx.globalAlpha = alpha * 0.5;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(0.6, p.size * 0.35 * k);
        ctx.beginPath();
        ctx.moveTo(p.px, p.py);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.globalAlpha = alpha;
      const s = p.size * (0.55 + k * 0.65);
      ctx.drawImage(this.sprite(p.color), p.x - s, p.y - s, s * 2, s * 2);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
