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
  crystalCount: LOW_POWER ? 90 : 210,        // 透明冰晶装饰（收敛，突出真实松针）
  // 螺旋灯带：4~5 圈沿锥形轮廓缠绕，暖白/香槟金/柔和金灯珠
  garlandTurns: 4.6,
  garlandBulbCount: LOW_POWER ? 130 : 280,
  // 圣诞装饰（InstancedMesh 批量，前后错落、部分嵌入枝叶）
  ballOrnamentCount: LOW_POWER ? 34 : 72,    // 香槟金圣诞球 + 少量红宝石小球
  bellCount: LOW_POWER ? 10 : 22,            // 精致小铃铛
  snowflakeCount: LOW_POWER ? 8 : 18,        // 金色雪花挂饰
  bowCount: LOW_POWER ? 5 : 11,              // 小型蝴蝶结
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

// 彩灯可切换的四种颜色：暖白、香槟金、柔和金、薄荷白（与墨绿树 + 金色灯带协调）
export const LIGHT_PALETTES = [
  { name: 'warmwhite', hex: 0xfff0d2, glow: 0xffd8a0 },
  { name: 'champagne', hex: 0xf0d29a, glow: 0xe6b866 },
  { name: 'softgold', hex: 0xffd98c, glow: 0xffbf58 },
  { name: 'mintwhite', hex: 0xdaf4e6, glow: 0xa6e6c8 }
];
