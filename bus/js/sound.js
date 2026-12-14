// Tiny synthesized sounds: diesel engine hum, horn and turn-signal clicks.
// Browsers only allow audio after a click, so start() is called from the Start button.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  start() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(ctx.destination);

    // Engine: two detuned low oscillators through a low-pass filter.
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 300;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0.08;
    this.engFilter.connect(this.engGain).connect(this.master);
    this.osc = [['sawtooth', 1], ['square', 0.5], ['sawtooth', 2.01]].map(([type, mul]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = 30 * mul;
      const g = ctx.createGain();
      g.gain.value = mul === 2.01 ? 0.25 : 0.5;
      o.connect(g).connect(this.engFilter);
      o.start();
      return { o, mul };
    });

    // Horn: two square waves a third apart, gated.
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    const hf = ctx.createBiquadFilter();
    hf.type = 'lowpass';
    hf.frequency.value = 1800;
    hf.connect(this.hornGain).connect(this.master);
    for (const f of [311, 392]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      o.connect(hf);
      o.start();
    }
  }

  // rpm: 0..1, load: 0..1
  update(rpm, load) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 26 + rpm * 62;
    for (const { o, mul } of this.osc) o.frequency.setTargetAtTime(base * mul, t, 0.08);
    this.engFilter.frequency.setTargetAtTime(220 + load * 500 + rpm * 300, t, 0.1);
    this.engGain.gain.setTargetAtTime(0.05 + load * 0.06 + rpm * 0.03, t, 0.1);
  }

  horn(on) {
    if (!this.ctx) return;
    this.hornGain.gain.setTargetAtTime(on ? 0.12 : 0, this.ctx.currentTime, 0.02);
  }

  click(high) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = high ? 1900 : 1500;
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.03);
    o.connect(g).connect(this.master);
    o.start();
    o.stop(ctx.currentTime + 0.04);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.6;
    return this.muted;
  }
}
