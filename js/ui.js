export function initUI(handlers) {
  const loading = document.getElementById('loading');
  const musicBtn = document.getElementById('musicBtn');
  const resetBtn = document.getElementById('resetBtn');
  const easter = document.getElementById('easter');
  const closeBtn = document.getElementById('easterClose');
  const label = musicBtn.querySelector('.label');
  let easterTimer = null;

  musicBtn.addEventListener('click', () => handlers.onMusic());
  resetBtn.addEventListener('click', () => handlers.onReset());
  closeBtn.addEventListener('click', hideEaster);
  easter.addEventListener('click', (e) => { if (e.target === easter) hideEaster(); });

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

  function hideLoading() {
    loading.classList.add('done');
  }

  function showFallback() {
    loading.classList.add('hidden');
    document.getElementById('fallback').classList.remove('hidden');
  }

  return { setMusicState, showEaster, hideEaster, hideLoading, showFallback };
}
