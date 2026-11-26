// audio.js — everything is synthesised with WebAudio: engine hum that
// follows RPM, wind that follows airspeed, a ring chime, a touchdown thud
// and a warning beep. No audio files, no network.

export function makeAudio() {
  const a = {
    ctx: null,
    master: null,
    engineOsc1: null,
    engineOsc2: null,
    engineGain: null,
    engineFilter: null,
    windGain: null,
    windFilter: null,
    muted: false,
    ready: false,
  };

  // Must be called from a user gesture (or it stays suspended).
  a.unlock = function () {
    if (a.ready) {
      if (a.ctx.state === 'suspended') a.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      a.ctx = new Ctx();
      a.master = a.ctx.createGain();
      a.master.gain.value = 0.5;
      a.master.connect(a.ctx.destination);

      // Engine: two detuned saws through a low-pass, pitch follows RPM.
      a.engineOsc1 = a.ctx.createOscillator();
      a.engineOsc1.type = 'sawtooth';
      a.engineOsc1.frequency.value = 58;
      a.engineOsc2 = a.ctx.createOscillator();
      a.engineOsc2.type = 'sawtooth';
      a.engineOsc2.frequency.value = 87;
      a.engineFilter = a.ctx.createBiquadFilter();
      a.engineFilter.type = 'lowpass';
      a.engineFilter.frequency.value = 420;
      a.engineGain = a.ctx.createGain();
      a.engineGain.gain.value = 0.0;
      a.engineOsc1.connect(a.engineFilter);
      a.engineOsc2.connect(a.engineFilter);
      a.engineFilter.connect(a.engineGain);
      a.engineGain.connect(a.master);
      a.engineOsc1.start();
      a.engineOsc2.start();

      // Wind: looped noise buffer through a band-pass.
      const len = a.ctx.sampleRate * 2;
      const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = a.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      a.windFilter = a.ctx.createBiquadFilter();
      a.windFilter.type = 'bandpass';
      a.windFilter.frequency.value = 480;
      a.windFilter.Q.value = 0.6;
      a.windGain = a.ctx.createGain();
      a.windGain.gain.value = 0.0;
      src.connect(a.windFilter);
      a.windFilter.connect(a.windGain);
      a.windGain.connect(a.master);
      src.start();

      a.ready = true;
    } catch (e) {
      a.ready = false;
    }
  };

  // Per-frame: engine pitch/volume from throttle, wind from airspeed.
  a.update = function (throttle, speed, onGround, dt) {
    if (!a.ready || !a.ctx) return;
    const t = a.ctx.currentTime;
    const rpm = 0.25 + throttle * 0.75 + (onGround ? 0 : 0.08);
    const base = 46 + rpm * 62;
    a.engineOsc1.frequency.setTargetAtTime(base, t, 0.08);
    a.engineOsc2.frequency.setTargetAtTime(base * 1.5 + 3, t, 0.08);
    const vol = a.muted ? 0 : 0.05 + throttle * 0.075;
    a.engineGain.gain.setTargetAtTime(vol, t, 0.1);
    a.engineFilter.frequency.setTargetAtTime(300 + rpm * 700, t, 0.1);
    const wind = a.muted ? 0 : Math.min(0.16, Math.max(0, (speed - 18) / 68) * 0.16);
    a.windGain.gain.setTargetAtTime(wind, t, 0.15);
    a.windFilter.frequency.setTargetAtTime(320 + speed * 9, t, 0.15);
  };

  a.setMuted = function (m) {
    a.muted = m;
    if (a.ready && a.master) {
      a.master.gain.setTargetAtTime(m ? 0 : 0.5, a.ctx.currentTime, 0.05);
    }
  };

  function tone(freq, dur, type, vol, when = 0) {
    if (!a.ready || !a.ctx || a.muted) return;
    const t0 = a.ctx.currentTime + when;
    const o = a.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(a.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  a.chime = function () {
    tone(880, 0.5, 'sine', 0.22);
    tone(1318, 0.55, 'sine', 0.16, 0.07);
    tone(1760, 0.4, 'sine', 0.1, 0.14);
  };

  a.thud = function () {
    if (!a.ready || !a.ctx || a.muted) return;
    const t0 = a.ctx.currentTime;
    const o = a.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t0);
    o.frequency.exponentialRampToValueAtTime(38, t0 + 0.18);
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(0.5, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
    o.connect(g);
    g.connect(a.master);
    o.start(t0);
    o.stop(t0 + 0.3);
  };

  a.beep = function () {
    tone(1180, 0.12, 'square', 0.08);
  };

  a.fanfare = function () {
    tone(523, 0.4, 'triangle', 0.2);
    tone(659, 0.4, 'triangle', 0.2, 0.12);
    tone(784, 0.6, 'triangle', 0.22, 0.24);
    tone(1046, 0.7, 'triangle', 0.18, 0.38);
  };

  return a;
}
