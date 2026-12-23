// Sound: everything is synthesised with WebAudio — a pitch-tracking
// engine, drift and boost noise, item chimes, countdown beeps, a
// finish jingle and a looping harbour-synth music pattern. Audio only
// starts after a user gesture; M mutes.

export class HarborAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.musicTimer = null;
    this.step = 0;
    this.nextNoteTime = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    return true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  startEngine() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    this.engineSub = sub;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineFilter.Q.value = 2.2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    sub.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();
  }

  // speed01: 0..1.25 of top speed; revving during the countdown.
  setEngine(speed01, active, drifting) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const freq = 52 + speed01 * 168 + (drifting ? 14 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(380 + speed01 * 1500, t, 0.08);
    this.engineGain.gain.setTargetAtTime(active ? 0.045 + speed01 * 0.035 : 0, t, 0.09);
  }

  tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise(dur, vol = 0.12, filterFreq = 1200, delay = 0, type = 'bandpass') {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  sfx(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'countBeep': this.tone(440, 0.16, 'square', 0.10); break;
      case 'goBeep':
        this.tone(880, 0.42, 'square', 0.13);
        this.tone(1320, 0.42, 'sine', 0.08);
        break;
      case 'pickup':
        this.tone(784, 0.10, 'sine', 0.14);
        this.tone(1047, 0.12, 'sine', 0.14, null, 0.07);
        this.tone(1319, 0.18, 'sine', 0.14, null, 0.14);
        break;
      case 'boost':
        this.noise(0.55, 0.16, 900, 0, 'lowpass');
        this.tone(220, 0.5, 'sawtooth', 0.05, 660);
        break;
      case 'driftBoost':
        this.noise(0.4, 0.13, 1400, 0, 'bandpass');
        this.tone(330, 0.38, 'sawtooth', 0.045, 880);
        break;
      case 'oilDrop': this.tone(300, 0.22, 'sine', 0.10, 90); break;
      case 'gull':
        this.tone(1560, 0.14, 'sawtooth', 0.05, 1900);
        this.tone(1560, 0.14, 'sawtooth', 0.05, 1900, 0.16);
        break;
      case 'spin':
        this.tone(620, 0.55, 'triangle', 0.13, 140);
        this.noise(0.4, 0.10, 700);
        break;
      case 'bump': this.noise(0.14, 0.18, 300, 0, 'lowpass'); this.tone(90, 0.16, 'sine', 0.16, 55); break;
      case 'glow':
        [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, 0.3, 'sine', 0.09, null, i * 0.06));
        break;
      case 'lap':
        this.tone(880, 0.12, 'square', 0.08);
        this.tone(1175, 0.2, 'square', 0.08, null, 0.1);
        break;
      case 'finalLap':
        [659, 880, 1047].forEach((f, i) => this.tone(f, 0.18, 'square', 0.09, null, i * 0.11));
        break;
      case 'click': this.tone(660, 0.06, 'sine', 0.08); break;
      case 'stall':
        this.tone(160, 0.5, 'sawtooth', 0.09, 60);
        this.noise(0.4, 0.08, 500, 0, 'lowpass');
        break;
      case 'finish':
        [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
          this.tone(f, 0.34, 'triangle', 0.15, null, i * 0.14));
        break;
      case 'trophy':
        [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.12, null, i * 0.16));
        break;
    }
  }

  // Looping synth pattern: Am – F – C – G, bass pulse + bright arp.
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.06;
    const chords = [
      { bass: 110.0, arp: [440.0, 523.25, 659.25, 880.0] },
      { bass: 87.31, arp: [349.23, 440.0, 523.25, 698.46] },
      { bass: 130.81, arp: [523.25, 659.25, 783.99, 1046.5] },
      { bass: 98.0, arp: [392.0, 493.88, 587.33, 783.99] },
    ];
    const stepDur = 60 / 132 / 2; // eighth notes at 132 bpm
    this.musicTimer = setInterval(() => {
      if (!this.ctx) return;
      while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
        const delay = Math.max(0, this.nextNoteTime - this.ctx.currentTime);
        const bar = Math.floor(this.step / 8) % 4;
        const beat = this.step % 8;
        const chord = chords[bar];
        if (beat % 2 === 0) this.tone(chord.bass, stepDur * 1.7, 'triangle', 0.13, null, delay);
        if (beat === 4) this.tone(chord.bass * 1.5, stepDur * 1.4, 'triangle', 0.09, null, delay);
        const arpNote = chord.arp[[0, 1, 2, 3, 2, 1, 2, 3][beat]];
        this.tone(arpNote, stepDur * 0.95, 'square', 0.028, null, delay);
        if (beat % 2 === 1) this.noise(0.03, 0.018, 7000, delay, 'highpass');
        this.step += 1;
        this.nextNoteTime += stepDur;
      }
    }, 40);
  }

  stopMusic() {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
}
