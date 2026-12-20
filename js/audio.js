// 原创 synthesised Christmas ambient —— 由 Web Audio 实时合成，不引用任何第三方音乐文件
const MELODY = {
  0: 76, 2: 79, 4: 81, 7: 79,
  8: 76, 10: 72, 12: 74, 15: 76,
  16: 77, 18: 81, 20: 84, 23: 81,
  24: 79, 26: 76, 28: 74, 31: 72
};
const CHORDS = [
  [48, 52, 55], // C
  [43, 47, 50], // G
  [45, 48, 52], // Am
  [41, 45, 48]  // F
];
const STEP_DUR = 60 / 72 / 2;
const STEPS = 32;

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class ChristmasAudio {
  constructor() {
    this.ctx = null;
    this.playing = false;
    this.timer = null;
    this.step = 0;
    this.nextTime = 0;
    this.stopTimer = null;
  }

  ensure() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.bus = this.ctx.createGain();
    this.bus.gain.value = 1;

    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.bus.connect(this.master);
    this.master.connect(this.ctx.destination);

    // 生成一段空间混响脉冲，营造温暖大厅感
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * 1.9);
    const impulse = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
    }
    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = impulse;
    this.wet = this.ctx.createGain();
    this.wet.gain.value = 0.3;
    this.master.connect(this.reverb);
    this.reverb.connect(this.wet);
    this.wet.connect(this.ctx.destination);
  }

  bell(midi, time, dur, vol = 0.16) {
    if (!this.ctx) return;
    const freq = midiToFreq(midi);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(vol, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 4200;
    const o1 = this.ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = freq;
    const o2 = this.ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2.01;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.32;
    o1.connect(g);
    o2.connect(g2); g2.connect(g);
    g.connect(filter); filter.connect(this.bus);
    o1.start(time); o2.start(time);
    o1.stop(time + dur + 0.05); o2.stop(time + dur + 0.05);
  }

  pad(notes, time, dur, vol = 0.022) {
    if (!this.ctx) return;
    notes.forEach((n, idx) => {
      const o = this.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = midiToFreq(n) * (idx === 1 ? 1.001 : 1);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol, time + 0.85);
      g.gain.linearRampToValueAtTime(vol * 0.7, time + dur - 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 900;
      o.connect(g); g.connect(f); f.connect(this.bus);
      o.start(time); o.stop(time + dur + 0.05);
    });
  }

  bass(midi, time, dur, vol = 0.055) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = midiToFreq(midi);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(g); g.connect(this.bus);
    o.start(time); o.stop(time + dur + 0.05);
  }

  playStep(step, time) {
    if (MELODY[step] !== undefined) {
      this.bell(MELODY[step], time, 1.5, 0.15);
      if (step % 8 === 4) this.bell(MELODY[step] + 12, time + 0.03, 0.9, 0.045);
    }
    if (step % 8 === 0) {
      const chord = CHORDS[Math.floor(step / 8) % CHORDS.length];
      this.pad(chord, time, STEP_DUR * 8.6, 0.02);
      this.bass(chord[0], time, 1.1, 0.05);
    }
    if (step === 16) this.bell(88, time, 1.6, 0.05);
  }

  schedule() {
    if (!this.ctx || !this.playing) return;
    while (this.nextTime < this.ctx.currentTime + 0.35) {
      this.playStep(this.step, this.nextTime);
      this.step = (this.step + 1) % STEPS;
      this.nextTime += STEP_DUR;
    }
  }

  async start() {
    this.ensure();
    if (!this.ctx) return false;
    if (this.stopTimer) { clearTimeout(this.stopTimer); this.stopTimer = null; }
    try { await this.ctx.resume(); } catch (e) { /* iOS 需在用户手势中恢复 */ }
    this.playing = true;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.linearRampToValueAtTime(0.42, now + 1.6);
    this.step = 0;
    this.nextTime = now + 0.12;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 90);
    return true;
  }

  stop() {
    if (!this.ctx || !this.playing) return false;
    this.playing = false;
    clearInterval(this.timer);
    this.timer = null;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.linearRampToValueAtTime(0.0001, now + 0.45);
    this.stopTimer = setTimeout(() => {
      if (!this.playing && this.ctx && this.ctx.state === 'running') this.ctx.suspend();
    }, 600);
    return true;
  }

  toggle() {
    return this.playing ? (this.stop(), false) : !!this.start();
  }

  chime() {
    if (!this.playing || !this.ctx) return;
    const t = this.ctx.currentTime + 0.02;
    this.bell(88, t, 1.2, 0.13);
    this.bell(91, t + 0.09, 1.1, 0.09);
  }

  async celebrate() {
    if (!this.playing || !this.ctx) return;
    const t = this.ctx.currentTime + 0.02;
    [72, 76, 79, 84, 88].forEach((n, i) => this.bell(n, t + i * 0.11, 1.8, 0.13));
  }

  // 开礼物时的轻柔铃音：仅在音乐已开启时发声，绝不强制播放
  giftChime(index = 0) {
    if (!this.playing || !this.ctx) return;
    const t = this.ctx.currentTime + 0.01;
    const shift = index % 3;
    [79, 83, 86].forEach((n, i) => this.bell(n + shift, t + i * 0.075, 0.95, 0.075));
  }
}
