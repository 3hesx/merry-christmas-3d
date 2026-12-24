// 九份礼物全部拆完后，九个字母依次汇聚成 CHRISTMAS，
// 随后以「圣诞信」的方式逐段显现下面这段她亲笔写下的话。
// 原文逐字保留，不润色、不修改任何措辞。
const LETTER =
  'Merry Christmas！也是我们谈的第81天了，时间过得真快啊，从最开始出去吃饭，到现在竟然已经过了半年之久了。' +
  '说来我也是很幸运吧，能遇到一个爱我的人，像你说的如果不做那个梦，可能我们现在的生活不会有一点交集，有些时候是要相信一点科学之外的东西的。' +
  '在这快三个月的时间里，很感谢你能原谅我一次次的犯错，也给予我能够改正回去的信心，能够包容我，现在看来相比最开始那会，确实也更少说出一些不过脑子的话了？' +
  '从初中开始你就一直在教我很多东西，谢谢你宝贝。' +
  '希望你在十二月底的雅思考试一次拿下7.0，然后希望我们能长长久久的，跟你在一起是一件特别幸福的事！' +
  '我爱你。';

// 按句末标点断句用于逐段渐显，保留全部字符（含标点），拼接后与 LETTER 完全一致
function splitLetter(text) {
  const out = [];
  let buf = '';
  for (const ch of text) {
    buf += ch;
    if (ch === '。' || ch === '！' || ch === '？') {
      out.push(buf);
      buf = '';
    }
  }
  if (buf) out.push(buf);
  return out;
}

export const GRAND_BLESSING = {
  word: 'CHRISTMAS',
  kicker: 'NINE GIFTS · ONE LETTER · JUST FOR YOU',
  title: '一封写给你的圣诞信',
  letter: LETTER,
  lines: splitLetter(LETTER),
  signature: 'Merry Christmas',
  closing: 'I Love You'
};
