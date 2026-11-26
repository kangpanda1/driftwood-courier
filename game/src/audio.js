// audio.js — procedural cockpit sound, WebAudio only, no samples: an engine
// note that tracks throttle and rpm, wind that tracks airspeed, a stall horn,
// a touchdown thump and the ring chime.

export function buildAudio() {
  let ctx = null;
  let engineOsc = null, engineGain = null, engineFilter = null;
  let windSrc = null, windGain = null, windFilter = null;
  let hornOsc = null, hornGain = null;
  let ready = false;

  function boot() {
    if (ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 400;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    // wind: looped noise buffer through a band-pass
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) | 0;
      data[i] = ((seed >>> 16) % 1000) / 500 - 1;
    }
    windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 500;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter).connect(windGain).connect(ctx.destination);
    windSrc.start();

    hornOsc = ctx.createOscillator();
    hornOsc.type = 'square';
    hornOsc.frequency.value = 440;
    hornGain = ctx.createGain();
    hornGain.gain.value = 0;
    hornOsc.connect(hornGain).connect(ctx.destination);
    hornOsc.start();

    ready = true;
  }

  function resume() {
    boot();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  function frame(state, dt) {
    if (!ready || !ctx || ctx.state !== 'running') return;
    const rpmHz = 38 + (state.rpm || 0) * 92;
    const speed = Number.isFinite(state.airspeed) ? state.airspeed : 0;
    engineOsc.frequency.setTargetAtTime(rpmHz, ctx.currentTime, 0.05);
    engineFilter.frequency.setTargetAtTime(220 + rpmHz * 6, ctx.currentTime, 0.08);
    engineGain.gain.setTargetAtTime(state.engineDead ? 0 : 0.05 + state.throttle * 0.09, ctx.currentTime, 0.1);
    windGain.gain.setTargetAtTime(Math.min(0.05, speed / 90 * 0.05), ctx.currentTime, 0.15);
    windFilter.frequency.setTargetAtTime(300 + speed * 8, ctx.currentTime, 0.2);
    hornGain.gain.setTargetAtTime(state.stalled ? 0.045 : 0, ctx.currentTime, 0.03);
    hornOsc.frequency.setTargetAtTime(state.stalled ? 620 : 440, ctx.currentTime, 0.03);
  }

  function blip(freq, dur, gain = 0.06, type = 'sine') {
    if (!ready) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  return {
    resume,
    frame,
    ringChime: () => { blip(880, 0.18); setTimeout(() => blip(1320, 0.22), 90); },
    touchThump: (hardness) => { blip(70 + hardness * 40, 0.25, 0.05 + hardness * 0.08, 'triangle'); },
    cargoDrop: () => { blip(520, 0.15); setTimeout(() => blip(780, 0.2), 80); },
    crashNoise: () => { blip(120, 0.7, 0.12, 'sawtooth'); blip(60, 0.9, 0.1, 'square'); },
    alarm: () => blip(990, 0.12, 0.05, 'square'),
  };
}
