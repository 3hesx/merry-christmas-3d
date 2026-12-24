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
  // ===== 3D 几何松针树（InstancedMesh 批量渲染，绝不为单根松针建独立 Mesh）=====
  // 松针簇数量与每簇针数：桌面饱满蓬松，手机按性能分级减量但保持树形比例一致
  needleTuftCount: LOW_POWER ? 1850 : 4200,
  needlesPerTuft: LOW_POWER ? 7 : 11,
  crystalCount: LOW_POWER ? 180 : 460,       // 梦幻水晶装饰片数量
  // 氛围粒子只负责星尘 / 环绕光点 / 枝叶闪烁 / 入场汇聚，不再承担树体结构
  ambientCount: LOW_POWER ? 1100 : 2600,
  particleCount: LOW_POWER ? 1100 : 2600,    // 兼容历史字段
  heartParticleCount: LOW_POWER ? 180 : 320,
  lightCount: LOW_POWER ? 46 : 86,
  snowCount: LOW_POWER ? 170 : 380,
  ambientSnowCount: LOW_POWER ? 130 : 300,
  emberCount: LOW_POWER ? 18 : 42,
  maxPixelRatio: LOW_POWER ? 1.3 : 1.7,
  // Bloom：只让水晶、星芒与树顶星星泛光，真实松针枝叶不过曝洗白
  bloomStrength: LOW_POWER ? 0.50 : 0.68,
  bloomRadius: LOW_POWER ? 0.38 : 0.44,
  bloomThreshold: 0.72,
  particleSize: LOW_POWER ? 2.85 : 3.25,
  fireworkParticles: LOW_POWER ? 42 : 78,
  starBurstParticles: LOW_POWER ? 70 : 130,
  maxMouseSparks: LOW_POWER ? 50 : 130,
  // 五幕电影级入场总时长（秒）：约 10 秒
  introDuration: LOW_POWER ? 9.5 : 10.0
};

// 彩灯可切换的四种颜色：玫瑰粉、紫罗兰、银白、玫瑰金（与粒子树同色系）
export const LIGHT_PALETTES = [
  { name: 'rose', hex: 0xff9ed8, glow: 0xff6fb5 },
  { name: 'violet', hex: 0xb79cff, glow: 0x8a6bff },
  { name: 'silver', hex: 0xf3e9ff, glow: 0xdcc8ff },
  { name: 'gold', hex: 0xffd9a8, glow: 0xffb46b }
];
