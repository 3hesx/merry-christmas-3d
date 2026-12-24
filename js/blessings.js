// 九个礼物盒各自对应的 CHRISTMAS 九个字母（顺序与 tree.js 的 giftDefs 一一对应）。
// 每份祝福包含：醒目英文字母、对应英文单词、中文含义、专属祝福。
// 文案由她亲自指定，逐字保留，不做删减或改写。
export const CHRISTMAS_GIFTS = [
  {
    letter: 'C',
    word: 'Cherish',
    meaning: '珍惜',
    wish: '愿你永远拥有值得珍惜的人和事，珍惜每一次相遇，也珍惜生活中那些微小却闪闪发光的幸福。'
  },
  {
    letter: 'H',
    word: 'Happiness',
    meaning: '幸福',
    wish: '愿幸福不只是偶尔降临的惊喜，而是融入你生活的每一天。愿你有爱相伴，有笑容常在。'
  },
  {
    letter: 'R',
    word: 'Romance',
    meaning: '浪漫',
    wish: '愿生活永远保留浪漫的能力，哪怕是平凡的一天，也有人愿意为你准备惊喜，让心动不止发生在节日。'
  },
  {
    letter: 'I',
    word: 'Inspiration',
    meaning: '灵感与希望',
    wish: '愿你永远对世界充满好奇，拥有追逐梦想的勇气。即使偶尔迷茫，也总能找到继续向前的方向。'
  },
  {
    letter: 'S',
    word: 'Serenity',
    meaning: '平静与安宁',
    wish: '愿你在喧嚣的世界里拥有一份内心的宁静，不被烦恼困住，不被焦虑追赶，所遇皆温柔，所行皆从容。'
  },
  {
    letter: 'T',
    word: 'Togetherness',
    meaning: '相伴',
    wish: '愿你从不缺少真诚的陪伴。有人与你分享快乐，也有人在你疲惫时给予拥抱。愿重要的人始终在身边。'
  },
  {
    letter: 'M',
    word: 'Magic',
    meaning: '奇迹',
    wish: '愿生活永远有意想不到的惊喜，愿那些看似遥远的愿望慢慢实现，愿你始终相信平凡日子里也藏着奇迹。'
  },
  {
    letter: 'A',
    word: 'Abundance',
    meaning: '丰盛与富足',
    wish: '愿你拥有丰盛的人生，不仅有物质上的富足，更有精神上的充实、真挚的友情、温暖的爱情和自由的灵魂。'
  },
  {
    letter: 'S',
    word: 'Sparkle',
    meaning: '闪耀',
    wish: '愿你永远闪闪发光，不必迎合任何人的期待，也不必成为别人眼中的模样。愿你按照自己的节奏，活成独一无二的自己。'
  }
];

// 九个字母按礼物顺序拼成 CHRISTMAS
export const CHRISTMAS_WORD = CHRISTMAS_GIFTS.map(g => g.letter).join('');

// 兼容导出：纯祝福文本数组，供场景与测试读取
export const GIFT_BLESSINGS = CHRISTMAS_GIFTS.map(g => g.wish);
