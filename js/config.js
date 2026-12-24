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
  // 单个 Points 绘制，更密集的细密粉尘质感，且已消除离散分层
  particleCount: LOW_POWER ? 19000 : 46000,
  heartParticleCount: LOW_POWER ? 180 : 320,
  lightCount: LOW_POWER ? 46 : 86,
  snowCount: LOW_POWER ? 170 : 380,
  ambientSnowCount: LOW_POWER ? 130 : 300,
  emberCount: LOW_POWER ? 18 : 42,
  maxPixelRatio: LOW_POWER ? 1.3 : 1.7,
  // Bloom：只让星芒与树顶星星泛光，普通粉紫枝叶不过曝洗白
  bloomStrength: LOW_POWER ? 0.46 : 0.62,
  bloomRadius: LOW_POWER ? 0.38 : 0.44,
  bloomThreshold: 0.76,
  // 粒子基础尺寸：加大主体光点，让一簇簇松针可辨，减少细碎噪点
  particleSize: LOW_POWER ? 2.85 : 3.25,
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
