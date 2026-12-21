// 全局运行参数：按设备能力分级，保证手机端也能流畅运行
export const IS_TOUCH =
  (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) ||
  (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));

export const IS_SMALL_SCREEN = typeof window !== 'undefined' && window.innerWidth < 820;
export const IS_MOBILE = IS_TOUCH || IS_SMALL_SCREEN;
export const LOW_POWER = IS_MOBILE || (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) <= 4);
export const REDUCED_MOTION =
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const QUALITY = {
  // 粒子圣诞树：单个 Points 绘制，手机上减半以控制发热与帧率
  // 单个 Points 绘制，提高到 22000 / 9000 才能形成参考图那种细密粉尘质感
  particleCount: LOW_POWER ? 10500 : 26000,
  heartParticleCount: LOW_POWER ? 180 : 320,
  lightCount: LOW_POWER ? 46 : 86,
  snowCount: LOW_POWER ? 170 : 380,
  ambientSnowCount: LOW_POWER ? 130 : 300,
  emberCount: LOW_POWER ? 18 : 42,
  maxPixelRatio: LOW_POWER ? 1.3 : 1.7,
  // Bloom：让粉紫粒子形成柔和光晕，同时保留细密枝叶轮廓
  bloomStrength: LOW_POWER ? 0.88 : 1.15,
  bloomRadius: LOW_POWER ? 0.54 : 0.62,
  bloomThreshold: 0.62,
  // 粒子基础尺寸：抖音参考图是明亮密集的粉白树体，略增大光点让枝叶连成整体
  particleSize: LOW_POWER ? 2.45 : 2.70,
  fireworkParticles: LOW_POWER ? 42 : 78,
  starBurstParticles: LOW_POWER ? 70 : 130,
  maxMouseSparks: LOW_POWER ? 50 : 130,
  // 电影感入场动画总时长（秒）：五幕运镜，桌面 13 秒，手机略短以控制等待
  introDuration: LOW_POWER ? 11.5 : 13.0
};

// 彩灯可切换的四种颜色：玫瑰粉、紫罗兰、银白、玫瑰金（与粒子树同色系）
export const LIGHT_PALETTES = [
  { name: 'rose', hex: 0xff9ed8, glow: 0xff6fb5 },
  { name: 'violet', hex: 0xb79cff, glow: 0x8a6bff },
  { name: 'silver', hex: 0xf3e9ff, glow: 0xdcc8ff },
  { name: 'gold', hex: 0xffd9a8, glow: 0xffb46b }
];
