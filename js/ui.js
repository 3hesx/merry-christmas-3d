export function initUI(handlers) {
  const loading = document.getElementById('loading');
  const musicBtn = document.getElementById('musicBtn');
  const resetBtn = document.getElementById('resetBtn');
  const easter = document.getElementById('easter');
  const closeBtn = document.getElementById('easterClose');
  const blessing = document.getElementById('blessing');
  const blessingText = document.getElementById('blessingText');
  const blessingTitle = document.getElementById('blessingTitle');
  const blessingLetter = document.getElementById('blessingLetter');
  const blessingWord = document.getElementById('blessingWord');
  const blessingMeaning = document.getElementById('blessingMeaning');
  const blessingProgress = document.getElementById('blessingProgress');
  const blessingClose = document.getElementById('blessingClose');
  const letterTrack = document.getElementById('letterTrack');
  const grandBlessing = document.getElementById('grandBlessing');
  const grandKicker = document.getElementById('grandKicker');
  const grandTitle = document.getElementById('grandTitle');
  const grandLines = document.getElementById('grandLines');
  const grandSignature = document.getElementById('grandSignature');
  const grandClosing = document.getElementById('grandClosing');
  const grandClose = document.getElementById('grandClose');
  const grandReplay = document.getElementById('grandReplay');
  const letterGather = document.getElementById('letterGather');
  const brand = document.getElementById('brand');
  const hint = document.getElementById('hint');
  const label = musicBtn.querySelector('.label');
  let easterTimer = null;
  let blessingBackdropArmed = false;
  let grandHideTimer = null;

  musicBtn.addEventListener('click', () => handlers.onMusic());
  resetBtn.addEventListener('click', () => handlers.onReset());
  closeBtn.addEventListener('click', hideEaster);
  easter.addEventListener('click', (e) => { if (e.target === easter) hideEaster(); });
  // 打开卡片那次触屏手势会延迟补发一个合成 click，可能落到遮罩或「收下这份祝福」按钮上
  // （手机端按钮恰好压在下一只礼物位置，导致刚打开就被关掉）。
  // 该合成 click 不会伴随发生在遮罩内的 pointerdown，因此以「卡片打开后的全新 pointerdown」
  // 作为关闭前置条件，比固定时间窗更可靠，且不要求用户等待。
  blessing.addEventListener('pointerdown', () => {
    if (isBlessingOpen()) blessingBackdropArmed = true;
  });
  blessingClose.addEventListener('click', () => {
    if (!blessingBackdropArmed) return;
    blessingBackdropArmed = false;
    hideBlessing();
  });
  blessing.addEventListener('click', (e) => {
    if (e.target !== blessing) return;
    if (!blessingBackdropArmed) return;
    blessingBackdropArmed = false;
    hideBlessing();
  });
  grandClose.addEventListener('click', () => {
    hideGrandBlessing();
    if (handlers.onGrandClose) handlers.onGrandClose();
  });
  grandReplay.addEventListener('click', () => {
    hideGrandBlessing();
    if (handlers.onGrandReplay) handlers.onGrandReplay();
  });

  function setMusicState(on) {
    musicBtn.classList.toggle('on', on);
    musicBtn.setAttribute('aria-pressed', String(on));
    label.textContent = on ? '音乐开启' : '音乐关闭';
  }

  function showEaster() {
    easter.classList.remove('hidden');
    clearTimeout(easterTimer);
    easterTimer = setTimeout(hideEaster, 9000);
  }

  function hideEaster() {
    easter.classList.add('hidden');
    clearTimeout(easterTimer);
  }

  // 构建九个字母的收集进度条（未开启为暗淡轮廓，开启后点亮为金色）
  function initLetterTrack(letters) {
    letterTrack.replaceChildren();
    Array.from(letters).forEach((ch, i) => {
      const slot = document.createElement('span');
      slot.className = 'lt-slot';
      slot.dataset.index = String(i);
      slot.textContent = ch;
      letterTrack.appendChild(slot);
    });
  }

  function setLetterProgress(openedCount, letters) {
    if (letters && !letterTrack.children.length) initLetterTrack(letters);
    const slots = letterTrack.children;
    for (let i = 0; i < slots.length; i++) {
      const lit = i < openedCount;
      const justLit = lit && !slots[i].classList.contains('lit');
      slots[i].classList.toggle('lit', lit);
      if (justLit) {
        slots[i].classList.remove('pop');
        void slots[i].offsetWidth;
        slots[i].classList.add('pop');
      }
    }
  }

  function setLetterTrackVisible(on) {
    letterTrack.classList.toggle('hidden', !on);
  }

  // 单份礼物祝福卡片：醒目字母 + 英文单词 + 中文含义 + 专属祝福
  function showBlessing(gift, index, total) {
    const item = typeof gift === 'string'
      ? { letter: '', word: '', meaning: '', wish: gift }
      : gift;
    blessingLetter.textContent = item.letter || '';
    blessingWord.textContent = item.word || '';
    blessingMeaning.textContent = item.meaning ? `（${item.meaning}）` : '';
    blessingTitle.textContent = `第 ${index + 1} 份专属祝福`;
    blessingProgress.textContent = `${index + 1} / ${total || 9}`;
    blessingText.textContent = item.wish;
    blessingBackdropArmed = false;
    blessing.classList.remove('hidden');
    // 重播卡片入场动画
    const card = blessing.querySelector('.blessing-card');
    if (card) {
      card.style.animation = 'none';
      void card.offsetWidth;
      card.style.animation = '';
    }
  }

  function hideBlessing() {
    if (blessing.classList.contains('hidden')) return;
    blessingBackdropArmed = false;
    blessing.classList.add('hidden');
    if (handlers.onBlessingClose) handlers.onBlessingClose();
  }

  function isBlessingOpen() {
    return !blessing.classList.contains('hidden');
  }

  // 终章：九个字母依次汇聚成 CHRISTMAS → 金色光效/雪花 → 圣诞信逐段显现 → Merry Christmas / I Love You
  function showGrandBlessing(data) {
    clearTimeout(grandHideTimer);
    grandKicker.textContent = data.kicker || '';
    grandTitle.textContent = data.title || '';

    // 字母汇聚舞台：从四周散落依次飞入，拼成完整单词
    letterGather.replaceChildren();
    const word = data.word || 'CHRISTMAS';
    Array.from(word).forEach((ch, i) => {
      const el = document.createElement('span');
      el.className = 'lg-letter';
      el.textContent = ch;
      el.style.setProperty('--i', String(i));
      // 散落初始位（围绕中心，方向由索引确定，避免重叠）
      const angle = (i / word.length) * Math.PI * 2 + 0.4;
      const dist = 170 + (i % 3) * 55;
      el.style.setProperty('--dx', `${Math.round(Math.cos(angle) * dist)}px`);
      el.style.setProperty('--dy', `${Math.round(Math.sin(angle) * dist)}px`);
      el.style.setProperty('--rot', `${((i % 2 ? 1 : -1) * (28 + i * 7))}deg`);
      letterGather.appendChild(el);
    });
    letterGather.classList.remove('play');
    void letterGather.offsetWidth;
    letterGather.classList.add('play');

    // 长信逐段渐显：在字母汇聚完成后开始，营造认真读信的节奏
    grandLines.replaceChildren();
    const lineBase = 3.05;
    const lineStep = 0.62;
    (data.lines || []).forEach((line, i) => {
      const p = document.createElement('p');
      p.textContent = line;
      p.style.animationDelay = `${lineBase + i * lineStep}s`;
      grandLines.appendChild(p);
    });
    const afterLines = lineBase + (data.lines || []).length * lineStep + 0.2;
    grandSignature.textContent = data.signature || '';
    grandSignature.style.animationDelay = `${afterLines}s`;
    grandClosing.textContent = data.closing || '';
    grandClosing.style.animationDelay = `${afterLines + 0.75}s`;
    // 操作按钮不等待长文全部显现完，避免用户迟迟无法关闭
    const actions = grandBlessing.querySelector('.grand-actions');
    if (actions) actions.style.animationDelay = '3.6s';

    // 重播信纸入场动画（保证「再拆一次」后再次触发时同样有仪式感）
    const card = grandBlessing.querySelector('.grand-card');
    if (card) {
      card.style.animation = 'none';
      void card.offsetWidth;
      card.style.animation = '';
    }

    grandBlessing.classList.remove('hidden');
    void grandBlessing.offsetWidth;
    grandBlessing.classList.add('shown');
  }

  function hideGrandBlessing() {
    grandBlessing.classList.remove('shown');
    letterGather.classList.remove('play');
    clearTimeout(grandHideTimer);
    grandHideTimer = setTimeout(() => grandBlessing.classList.add('hidden'), 1600);
  }

  function isGrandBlessingOpen() {
    return !grandBlessing.classList.contains('hidden');
  }

  function hideLoading() {
    loading.classList.add('done');
  }

  // 入场动画最后一幕：标题与提示文字淡入（由主循环按 intro 进度触发）
  function setIntroText(on) {
    brand.classList.toggle('revealed', on);
    hint.classList.toggle('revealed', on);
    if (on) setLetterTrackVisible(true);
  }

  function showFallback() {
    loading.classList.add('hidden');
    document.getElementById('fallback').classList.remove('hidden');
  }

  return {
    setMusicState, showEaster, hideEaster, showFallback,
    initLetterTrack, setLetterProgress, setLetterTrackVisible,
    showBlessing, hideBlessing, isBlessingOpen,
    showGrandBlessing, hideGrandBlessing, isGrandBlessingOpen,
    hideLoading, setIntroText
  };
}
