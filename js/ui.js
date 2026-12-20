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
  const brand = document.getElementById('brand');
  const hint = document.getElementById('hint');
  const label = musicBtn.querySelector('.label');
  let easterTimer = null;
  let blessingOpenedAt = 0;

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
    blessing.classList.add('hidden');
  }

  function isBlessingOpen() {
    return !blessing.classList.contains('hidden');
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
    showBlessing, hideBlessing, isBlessingOpen, hideLoading, setIntroText
  };
}
