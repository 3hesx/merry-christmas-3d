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
  treeTiers: LOW_POWER ? 7 : 9,
  // 枝条化树冠：实例数是“针叶簇”数量，每簇由多片松针组成
  needleCount: LOW_POWER ? 680 : 1450,
  frostCount: LOW_POWER ? 70 : 190,
  ornamentCount: LOW_POWER ? 34 : 54,
  lightCount: LOW_POWER ? 46 : 86,
  snowCount: LOW_POWER ? 170 : 380,
  emberCount: LOW_POWER ? 18 : 42,
  maxPixelRatio: LOW_POWER ? 1.3 : 1.7,
  bloomStrength: LOW_POWER ? 0.62 : 0.82,
  bloomRadius: LOW_POWER ? 0.38 : 0.52,
  bloomThreshold: 0.78,
  fireworkParticles: LOW_POWER ? 42 : 78,
  starBurstParticles: LOW_POWER ? 70 : 130,
  maxMouseSparks: LOW_POWER ? 50 : 130
};

// 彩灯可切换的四种颜色：暖金、冰蓝、银白、薄荷绿
export const LIGHT_PALETTES = [
  { name: 'warm', hex: 0xffd48a, glow: 0xffb455 },
  { name: 'ice', hex: 0x87d8ff, glow: 0x4fb8ff },
  { name: 'silver', hex: 0xf2f7ff, glow: 0xcfe6ff },
  { name: 'mint', hex: 0x9ff3d2, glow: 0x4bd6a8 }
];
