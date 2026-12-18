// 100% procedural Web Audio: engine, tire skid, police siren, SFX, and a small synthwave radio.
// No audio files, no network requests.

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.radioOn = true;
    this._step = 0;
    this._nextTime = 0;
  }

  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(ctx.destination);

      // noise buffer shared by skid, crash, hats
      const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const nd = nb.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      this.noiseBuf = nb;

      // engine: saw + triangle -> lowpass -> gain
      this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
      this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 600;
      this.engOsc = ctx.createOscillator(); this.engOsc.type = 'sawtooth'; this.engOsc.frequency.value = 55;
      this.engOsc2 = ctx.createOscillator(); this.engOsc2.type = 'triangle'; this.engOsc2.frequency.value = 55;
      this.engOsc.connect(this.engFilter); this.engOsc2.connect(this.engFilter);
      this.engFilter.connect(this.engGain); this.engGain.connect(this.master);
      this.engOsc.start(); this.engOsc2.start();

      // skid noise
      this.skidSrc = ctx.createBufferSource(); this.skidSrc.buffer = nb; this.skidSrc.loop = true;
      this.skidFilter = ctx.createBiquadFilter(); this.skidFilter.type = 'bandpass'; this.skidFilter.frequency.value = 1500; this.skidFilter.Q.value = 0.7;
      this.skidGain = ctx.createGain(); this.skidGain.gain.value = 0;
      this.skidSrc.connect(this.skidFilter); this.skidFilter.connect(this.skidGain); this.skidGain.connect(this.master);
      this.skidSrc.start();

      // siren
      this.sirGain = ctx.createGain(); this.sirGain.gain.value = 0;
      this.sirOsc = ctx.createOscillator(); this.sirOsc.type = 'square'; this.sirOsc.frequency.value = 720;
      this.sirFilter = ctx.createBiquadFilter(); this.sirFilter.type = 'lowpass'; this.sirFilter.frequency.value = 1400;
      this.sirOsc.connect(this.sirFilter); this.sirFilter.connect(this.sirGain); this.sirGain.connect(this.master);
      this.sirOsc.start();
      this._sirPhase = 0;

      // music bus
      this.musicGain = ctx.createGain(); this.musicGain.gain.value = this.radioOn ? 0.5 : 0;
      this.musicGain.connect(this.master);
      this._nextTime = ctx.currentTime + 0.1;
      this.ready = true;
    } catch (e) {
      this.ready = false;
    }
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }
  setMuted(m) { this.muted = !!m; if (this.master) this.master.gain.value = this.muted ? 0 : 0.9; }
  setRadio(on) { this.radioOn = !!on; if (this.musicGain) this.musicGain.gain.value = this.radioOn ? 0.5 : 0; }

  // Continuous layers driven every frame.
  update(dt, s) {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;
    const sr = Math.min(1, Math.abs(s.speed || 0) / 520);
    const targetF = 46 + sr * 120 + (s.throttle || 0) * 14 + (s.boost ? 22 : 0);
    this.engOsc.frequency.setTargetAtTime(targetF, now, 0.05);
    this.engOsc2.frequency.setTargetAtTime(targetF * 0.5, now, 0.05);
    this.engFilter.frequency.setTargetAtTime(380 + sr * 1500 + (s.throttle || 0) * 300, now, 0.06);
    this.engGain.gain.setTargetAtTime(s.kind === 'police' ? 0.0 : 0.035 + sr * 0.05 + (s.throttle || 0) * 0.02, now, 0.08);

    // police siren for nearby cruisers
    if (s.sirenDist < 1) {
      this._sirPhase += dt * 2.6;
      const freq = 690 + (Math.sin(this._sirPhase * Math.PI * 2) > 0 ? 0 : 250);
      this.sirOsc.frequency.setTargetAtTime(freq, now, 0.04);
      this.sirGain.gain.setTargetAtTime((1 - s.sirenDist) * 0.035, now, 0.1);
    } else {
      this.sirGain.gain.setTargetAtTime(0, now, 0.2);
    }

    // tire skid
    this.skidGain.gain.setTargetAtTime(s.drifting ? Math.min(0.11, 0.04 + (s.slip || 0) / 2200) : 0, now, 0.05);

    // radio sequencer (look-ahead scheduling)
    if (this.radioOn) this._scheduleMusic();
  }

  _scheduleMusic() {
    const ctx = this.ctx;
    const STEP = 60 / 112 / 4; // 16th note @112 BPM
    const CHORDS = [
      { root: 55.0, notes: [220.0, 261.63, 329.63] },      // Am
      { root: 43.65, notes: [174.61, 220.0, 261.63] },     // F
      { root: 65.41, notes: [261.63, 329.63, 392.0] },     // C
      { root: 49.0, notes: [196.0, 246.94, 293.66] },      // G
    ];
    const ARP = [0, 1, 2, 1, 0, 2, 1, 2];
    let guard = 0;
    while (this._nextTime < ctx.currentTime + 0.18 && guard++ < 8) {
      const step = this._step;
      const bar = Math.floor(step / 16) % 4;
      const s16 = step % 16;
      const ch = CHORDS[bar];
      const t = this._nextTime;

      // bass (8ths)
      if (s16 % 2 === 0) {
        const octave = (s16 === 6 || s16 === 14) ? 2 : 1;
        this._tone(ch.root * octave, t, STEP * 1.7, 'triangle', 0.11, 900);
      }
      // pad chord on bar start
      if (s16 === 0) {
        for (const n of ch.notes) this._tone(n, t, STEP * 14, 'sine', 0.022, 3000);
      }
      // arpeggio
      const an = ch.notes[ARP[(step % 8)]] * (s16 % 8 === 7 ? 2 : 1);
      this._tone(an, t, STEP * 0.9, 'square', 0.013, 2400);
      // hats
      if (s16 % 2 === 0) this._noise(t, 0.03, 0.02, 9000);
      if (s16 === 4 || s16 === 12) this._noise(t, 0.09, 0.035, 1800);
      this._nextTime += STEP;
      this._step++;
    }
  }

  _tone(freq, t, dur, type, gain, cutoff) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (cutoff) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; o.connect(f); f.connect(g); }
    else o.connect(g);
    g.connect(this.musicGain);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _noise(t, dur, gain, cutoff) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.musicGain);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }

  sfx(name) {
    if (!this.ready || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const beep = (freq, when, dur, type = 'sine', gain = 0.09, endFreq = null) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t + when);
      if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + when + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t + when);
      g.gain.linearRampToValueAtTime(gain, t + when + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + when + dur);
      o.connect(g); g.connect(this.master);
      o.start(t + when); o.stop(t + when + dur + 0.05);
    };
    const burst = (when, dur, gain, cutoff) => {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t + when);
      g.gain.exponentialRampToValueAtTime(0.0001, t + when + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t + when); src.stop(t + when + dur + 0.05);
    };
    switch (name) {
      case 'ui': beep(680, 0, 0.05, 'square', 0.035); break;
      case 'pickup': beep(660, 0, 0.09, 'triangle', 0.1); beep(990, 0.09, 0.14, 'triangle', 0.1); break;
      case 'checkpoint': beep(880, 0, 0.08, 'triangle', 0.09); beep(1175, 0.07, 0.12, 'triangle', 0.08); break;
      case 'complete': [523, 659, 784, 1047].forEach((f, i) => beep(f, i * 0.085, 0.2, 'triangle', 0.085)); break;
      case 'fail': [392, 330, 262, 196].forEach((f, i) => beep(f, i * 0.12, 0.24, 'sawtooth', 0.05)); break;
      case 'cash': beep(1175, 0, 0.07, 'square', 0.045); beep(1568, 0.06, 0.1, 'square', 0.04); break;
      case 'crash': burst(0, 0.22, 0.22, 900); beep(70, 0, 0.18, 'sine', 0.2, 38); break;
      case 'nitro': burst(0, 0.5, 0.08, 2200); beep(180, 0, 0.45, 'sawtooth', 0.05, 620); break;
      case 'twist': beep(880, 0, 0.08, 'square', 0.06); beep(660, 0.1, 0.08, 'square', 0.06); beep(990, 0.2, 0.14, 'square', 0.06); break;
      case 'rankup': [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, i * 0.09, 0.26, 'triangle', 0.08)); break;
      case 'busted': beep(330, 0, 0.25, 'sawtooth', 0.07, 220); beep(220, 0.26, 0.4, 'sawtooth', 0.07, 110); break;
      case 'wreck': burst(0, 0.4, 0.25, 500); beep(120, 0, 0.5, 'sawtooth', 0.08, 40); break;
      default: break;
    }
  }
}
