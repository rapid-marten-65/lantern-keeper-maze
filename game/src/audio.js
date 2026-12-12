// All sound is synthesised with WebAudio — no audio files to load.
// A soft wind bed, felt footsteps, ember chimes that climb a pentatonic
// ladder as you gather more, and a small fanfare when the lamp relights.

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.emberCount = 0;
  }

  ensure() {
    if (this.ctx || typeof window === 'undefined') return;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startWind();
  }

  startWind() {
    const ctx = this.ctx;
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = last * 0.97 + white * 0.03; // brown-ish, soft
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.055;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.025;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    lfo.start();
  }

  tone(freq, { type = 'sine', seconds = 0.4, gain = 0.16, delay = 0, slideTo = null } = {}) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(env);
    env.connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  footstep() {
    this.tone(90 + Math.random() * 30, { type: 'triangle', seconds: 0.09, gain: 0.035, slideTo: 55 });
  }

  bump() {
    this.tone(70, { type: 'triangle', seconds: 0.12, gain: 0.05, slideTo: 48 });
  }

  ember() {
    const note = PENTATONIC[Math.min(this.emberCount, PENTATONIC.length - 1)];
    this.emberCount += 1;
    this.tone(note, { seconds: 0.7, gain: 0.14 });
    this.tone(note * 2, { seconds: 0.45, gain: 0.05 });
    this.tone(note * 1.5, { seconds: 0.5, gain: 0.06, delay: 0.07 });
  }

  click() {
    this.tone(660, { type: 'triangle', seconds: 0.08, gain: 0.06 });
  }

  win() {
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      this.tone(freq, { seconds: 1.1, gain: 0.13, delay: i * 0.13 });
      this.tone(freq / 2, { type: 'triangle', seconds: 1.2, gain: 0.07, delay: i * 0.13 });
    });
    this.tone(1567.98, { seconds: 1.6, gain: 0.05, delay: 0.7 });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
