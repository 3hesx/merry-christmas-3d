export function initUI(handlers) {
  const loading = document.getElementById('loading');
  const musicBtn = document.getElementById('musicBtn');
  const resetBtn = document.getElementById('resetBtn');
  const easter = document.getElementById('easter');
  const closeBtn = document.getElementById('easterClose');
  const blessing = document.getElementById('blessing');
  const blessingText = document.getElementById('blessingText');
  const blessingTitle = document.getElementById('blessingTitle');
  const blessingClose = document.getElementById('blessingClose');
  const grandBlessing = document.getElementById('grandBlessing');
  const grandKicker = document.getElementById('grandKicker');
  const grandTitle = document.getElementById('grandTitle');
  const grandLines = document.getElementById('grandLines');
  const grandSignature = document.getElementById('grandSignature');
  const grandClosing = document.getElementById('grandClosing');
  const grandClose = document.getElementById('grandClose');
  const grandReplay = document.getElementById('grandReplay');
  const brand = document.getElementById('brand');
  const hint = document.getElementById('hint');
  const label = musicBtn.querySelector('.label');
  let easterTimer = null;
  let blessingOpenedAt = 0;
  let grandHideTimer = null;

  musicBtn.addEventListener('click', () => handlers.onMusic());
  resetBtn.addEventListener('click', () => handlers.onReset());
  closeBtn.addEventListener('click', hideEaster);
  easter.addEventListener('click', (e) => { if (e.target === easter) hideEaster(); });
  blessingClose.addEventListener('click', hideBlessing);
  blessing.addEventListener('click', (e) => {
    // 触屏打开卡片的同一次手势会补发一个 click，可能落到刚出现的遮罩上；
    // 短暂忽略，避免“刚打开就被关掉”。
    if (performance.now() - blessingOpenedAt < 400) return;
    if (e.target === blessing) hideBlessing();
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

  function showBlessing(text, index) {
    blessingText.textContent = text;
    blessingTitle.textContent = `第 ${index + 1} 份专属祝福`;
    blessingOpenedAt = performance.now();
    blessing.classList.remove('hidden');
  }

  function hideBlessing() {
    if (blessing.classList.contains('hidden')) return;
    blessing.classList.add('hidden');
    if (handlers.onBlessingClose) handlers.onBlessingClose();
  }

  function isBlessingOpen() {
    return !blessing.classList.contains('hidden');
  }

  function showGrandBlessing(data) {
    clearTimeout(grandHideTimer);
    grandKicker.textContent = data.kicker || '';
    grandTitle.textContent = data.title || '';
    grandLines.replaceChildren();
    (data.lines || []).forEach((line, i) => {
      const p = document.createElement('p');
      p.textContent = line;
      p.style.animationDelay = `${0.95 + i * 0.16}s`;
      grandLines.appendChild(p);
    });
    grandSignature.textContent = data.signature || '';
    grandClosing.textContent = data.closing || '';
    grandBlessing.classList.remove('hidden');
    // 触发淡入（下一帧再加 shown，保证 transition 生效）
    void grandBlessing.offsetWidth;
    grandBlessing.classList.add('shown');
  }

  function hideGrandBlessing() {
    grandBlessing.classList.remove('shown');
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
  }

  function showFallback() {
    loading.classList.add('hidden');
    document.getElementById('fallback').classList.remove('hidden');
  }

  return {
    setMusicState, showEaster, hideEaster, showFallback,
    showBlessing, hideBlessing, isBlessingOpen,
    showGrandBlessing, hideGrandBlessing, isGrandBlessingOpen,
    hideLoading, setIntroText
  };
}
