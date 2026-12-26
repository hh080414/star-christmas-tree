/*
 * Tiny Web Audio sound-effect layer for the interactive moments.
 * No files: notes are produced by oscillators. It stays silent until the
 * background music is enabled by the visitor (one tap / drag).
 */
export class StarSfx {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.lastPullStep = -1;
    this.graph = null;
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
    if (this.enabled) this.unlock();
  }

  unlock() {
    if (!this.enabled) return;
    if (!this._ensure()) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _ensure() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
      const master = this.ctx.createGain();
      master.gain.value = 0.5;
      master.connect(this.ctx.destination);
      // a small echoing space for the glassy notes
      const delay = this.ctx.createDelay(1.0);
      delay.delayTime.value = 0.21;
      const feedback = this.ctx.createGain();
      feedback.gain.value = 0.27;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.2;
      master.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(this.ctx.destination);
      this.graph = { master, delay, feedback, wet };
      return true;
    } catch (err) {
      this.ctx = null;
      return false;
    }
  }

  _ready() {
    if (!this.enabled) return false;
    if (!this._ensure()) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  _bell(freq, when = 0, duration = 0.8, gain = 0.06, pan = 0, bright = 1) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + Math.max(0, when);
    const out = ctx.createGain();
    out.gain.value = gain;
    let target = out;
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(panner);
      target = panner;
    }
    target.connect(this.graph.master);

    const partials = [
      [1, 1, 1.0],
      [2.001, 0.2, 0.56],
      [3.002, 0.08, 0.32],
      [2.756, 0.07 * bright, 0.15],
    ];
    for (const [ratio, amp, decay] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * ratio;
      const g = ctx.createGain();
      const end = t0 + Math.max(0.12, duration * decay + 0.25);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp), t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(g);
      g.connect(out);
      osc.start(t0);
      osc.stop(end + 0.03);
    }
  }

  _sweepNoise(when = 0, duration = 0.5, gain = 0.035, from = 400, to = 3200) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + Math.max(0, when);
    const length = Math.max(0.05, duration);
    const buffer = ctx.createBuffer(1, Math.ceil(length * ctx.sampleRate), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const k = i / data.length;
      data[i] = (Math.random() * 2 - 1) * (1 - k) * (1 - k);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(to, t0 + length);
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.graph.master);
    src.start(t0);
    src.stop(t0 + length + 0.05);
  }

  grab() {
    this._bell(659.25, 0, 0.55, 0.055, -0.12);
    this._bell(987.77, 0.08, 0.65, 0.04, 0.16);
  }

  pull(progress) {
    if (!this.enabled) return;
    if (progress <= 0.015) {
      this.lastPullStep = -1;
      return;
    }
    const step = Math.min(6, Math.floor(progress * 7));
    if (step <= this.lastPullStep) return;
    this.lastPullStep = step;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    this._bell(scale[step], 0, 0.35, 0.028, (step % 2 ? 0.25 : -0.2));
  }

  resetPull() {
    this.lastPullStep = -1;
  }

  reveal() {
    this._sweepNoise(0, 0.85, 0.04, 320, 4200);
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568.0];
    notes.forEach((f, i) => this._bell(f, i * 0.085, 0.85, 0.036, (i % 2 ? 0.35 : -0.35)));
    this._bell(261.63, 0.25, 1.8, 0.026, 0, 0.6);
  }

  treeReady() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this._bell(f, i * 0.07, 1.15, 0.03, (i - 2) * 0.16, 0.75));
  }

  paper() {
    this._sweepNoise(0, 0.28, 0.028, 1200, 5200);
    this._bell(783.99, 0.04, 0.5, 0.03, -0.15, 0.7);
    this._bell(1046.5, 0.12, 0.55, 0.022, 0.2, 0.7);
  }

  letter() {
    this._bell(880.0, 0, 0.5, 0.032, 0, 0.7);
    this._bell(1174.66, 0.09, 0.55, 0.022, 0.18, 0.7);
  }

  send() {
    [659.25, 783.99, 987.77, 1318.5].forEach((f, i) => this._bell(f, i * 0.07, 0.8, 0.038, (i % 2 ? 0.25 : -0.25), 0.9));
    this._sweepNoise(0.05, 0.42, 0.025, 700, 3000);
  }

  arrive() {
    this._bell(1568.0, 0, 0.8, 0.04, 0, 1);
    this._bell(2093.0, 0.06, 0.65, 0.025, 0.2, 0.8);
  }

  click() {
    this._bell(987.77, 0, 0.25, 0.018, 0, 0.5);
  }
}
