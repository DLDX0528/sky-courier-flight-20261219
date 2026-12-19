// Generated sound only — no audio files. A puttering engine whose pitch
// follows the throttle, wind rush that grows with speed, and little
// chimes for rings, deliveries, landings and the stall horn.
export function createAudio() {
  let ctx = null, engine = null, engineGain = null, wind = null, windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return false; }
    engine = ctx.createOscillator();
    engine.type = 'sawtooth';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engine.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engine.start();

    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    wind = ctx.createBufferSource();
    wind.buffer = buffer; wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 900; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(ctx.destination);
    wind.start();
    return true;
  }

  function tone(freq, dur, type = 'sine', gain = 0.16, slideTo = null) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    update(plane) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const rpm = muted ? 0 : 0.04 + plane.throttle * 0.11;
      engineGain.gain.setTargetAtTime(plane.crashed ? 0 : rpm, t, 0.1);
      engine.frequency.setTargetAtTime(52 + plane.throttle * 88, t, 0.08);
      windGain.gain.setTargetAtTime(muted ? 0 : Math.min(0.16, plane.speed / 900), t, 0.15);
    },
    event(name) {
      if (!ctx || muted) return;
      if (name === 'ring') { tone(880, 0.16); setTimeout(() => tone(1318, 0.22), 90); }
      else if (name === 'delivery') { tone(659, 0.15); setTimeout(() => tone(988, 0.25), 110); }
      else if (name === 'greased') { tone(523, 0.2); setTimeout(() => tone(784, 0.3), 130); }
      else if (name === 'landed' || name === 'liftoff') tone(392, 0.18, 'triangle', 0.14);
      else if (name === 'stall') tone(1180, 0.14, 'square', 0.05);
      else if (name === 'crashed' || name === 'ditched') tone(160, 0.7, 'sawtooth', 0.22, 40);
      else if (name === 'miss') tone(330, 0.3, 'triangle', 0.12, 220);
      else if (name === 'drop') tone(700, 0.35, 'sine', 0.1, 300);
    },
  };
}
