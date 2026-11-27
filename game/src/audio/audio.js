// The Kestrel's whole soundscape is synthesised at runtime: an engine drone that tracks the
// propeller, breathing beds of wind and rain, four slow pads and a library of one-shots. Nothing
// is fetched or decoded, the context is only built inside a real user gesture, and every entry
// point is a no-op when it is missing, suspended or already disposed.

const DEFAULT_VOLUME = 0.55;
const FADE_SECONDS = 0.12;
const CROSSFADE_SECONDS = 1.2;
const MUSIC_MODES = ['menu', 'briefing', 'flight', 'result', 'off'];
const PAD_NOTES = {
  menu: [146.83, 220, 293.66, 440], // open fifths
  briefing: [110, 130.81, 164.81, 220], // A minor, head down
  flight: [98, 146.83, 196, 293.66], // G root and fifth, out of the way
  result: [130.81, 164.81, 196, 261.63], // C major, landed
};
const ARPEGGIO_NOTES = [587.33, 783.99, 659.25, 987.77];

// --- helpers ---------------------------------------------------------------------------------
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const finite = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);

/** Move a parameter only when it actually moved, so a frame of updates stays cheap. */
function ramp(param, target, when, tau = 0.08) {
  if (param && Math.abs(param.value - target) > 0.0005) param.setTargetAtTime(target, when, tau);
}

/** StereoPanner where it exists, a plain gain where it does not. */
function panNode(ctx, pan) {
  const node = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : ctx.createGain();
  if (node.pan) node.pan.value = clamp(pan, -1, 1);
  return node;
}
function makeFilter(ctx, type, freq, q = 0.7) {
  const filter = ctx.createBiquadFilter();
  filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
  return filter;
}

/** Create, start and track an oscillator feeding `amount` into `destination`. */
function startOsc(state, type, freq, amount, destination, detune = 0) {
  const osc = state.ctx.createOscillator();
  const gain = state.ctx.createGain();
  osc.type = type; osc.frequency.value = freq; osc.detune.value = detune; gain.gain.value = amount;
  osc.connect(gain); gain.connect(destination); osc.start(); state.sources.push(osc);
  return { osc, gain };
}
/** Soft clip shared by the engine grit and the crash: no hard edges, no aliasing spikes. */
function makeDriveCurve(amount) {
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i += 1) curve[i] = Math.tanh((i / 511.5 - 1) * amount) / Math.tanh(amount);
  return curve;
}

function buildNoiseBuffer(ctx, seconds) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let warm = 0;
  for (let i = 0; i < data.length; i += 1) {
    warm = warm * 0.86 + (Math.random() * 2 - 1) * 0.14; // tilted noise, no white-hiss edge
    data[i] = Math.tanh(warm * 4.2);
  }
  return buffer;
}

// --- one-shot voices -------------------------------------------------------------------------
const tone = (freq, duration, volume, extra = {}) => ({ freq, duration, volume, ...extra });
const burst = (freq, duration, volume, extra = {}) => ({ noise: true, freq, duration, volume, ...extra });

/** Play one spec: filtered noise, or an oscillator through an optional soft lowpass. */
function playVoice(state, spec, shared) {
  const ctx = state.ctx;
  const when = shared.when + (spec.delay ?? 0);
  const pitch = (spec.pitch ?? 1) * shared.pitch;
  const duration = Math.max(0.03, spec.duration);
  const gain = ctx.createGain();
  const attack = Math.min(spec.attack ?? 0.005, duration * 0.5);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.linearRampToValueAtTime(Math.max(0.001, (spec.volume ?? 0.2) * shared.volume), when + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  const panner = panNode(ctx, clamp(shared.pan + (spec.pan ?? 0), -1, 1));
  gain.connect(panner); panner.connect(state.cueBus);
  let source;
  let tail = gain;
  if (spec.noise) {
    source = ctx.createBufferSource(); source.buffer = state.noise; source.loop = true;
    const filter = makeFilter(ctx, spec.filter ?? 'lowpass', spec.freq * pitch, spec.quality ?? 0.9);
    filter.frequency.setValueAtTime(Math.max(40, spec.freq * pitch), when);
    if (spec.freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(40, spec.freqEnd * pitch), when + duration);
    source.connect(filter); tail = filter;
    if (spec.drive) {
      const shaper = ctx.createWaveShaper(); shaper.curve = makeDriveCurve(spec.drive);
      filter.connect(shaper); tail = shaper;
    }
    source.start(when, Math.random() * 1.5);
  } else {
    source = ctx.createOscillator(); source.type = spec.wave ?? 'sine'; source.detune.value = spec.detune ?? 0;
    source.frequency.setValueAtTime(Math.max(20, spec.freq * pitch), when);
    if (spec.freqEnd) source.frequency.exponentialRampToValueAtTime(Math.max(20, spec.freqEnd * pitch), when + duration);
    if (spec.cutoff) {
      const filter = makeFilter(ctx, 'lowpass', spec.cutoff * pitch, spec.quality ?? 0.7);
      source.connect(filter); tail = filter;
    } else tail = source;
    source.start(when);
  }
  tail.connect(gain); source.stop(when + duration + 0.1);
}

/** Tyre chirp plus thump; the hard landing adds two short metallic rattles. */
function touchdownCue(volume, duration, rattle) {
  const cue = [burst(5200, duration, volume, { freqEnd: 420, quality: 1.1, attack: 0.002 }), tone(90, duration * 1.6, volume * 0.85, { freqEnd: 45 })];
  if (rattle) cue.push(burst(1900, 0.05, volume * 0.4, { filter: 'bandpass', quality: 14, delay: 0.03 }), burst(2350, 0.045, volume * 0.3, { filter: 'bandpass', quality: 16, delay: 0.1 }));
  return cue;
}

/** Two soft square beeps; `buzz` adds a detuned twin so damage beats instead of shrieking. */
function warningCue(freq, buzz) {
  return [0, 1].flatMap((i) => {
    const beep = [tone(freq, 0.1, 0.1, { wave: 'square', delay: i * 0.16, cutoff: 1100 })];
    if (buzz) beep.push(tone(freq * 1.04, 0.1, 0.05, { wave: 'square', delay: i * 0.16, cutoff: 700 }));
    return beep;
  });
}

// --- cue library -----------------------------------------------------------------------------
const CUES = {
  'ui-move': [burst(2600, 0.02, 0.05, { filter: 'highpass' })],
  'ui-select': [tone(523.25, 0.1, 0.14, { wave: 'triangle' }), tone(783.99, 0.13, 0.12, { wave: 'triangle', delay: 0.055 })],
  'ui-back': [tone(440, 0.16, 0.12, { wave: 'triangle', freqEnd: 320 })],
  'engine-start': [
    burst(380, 0.12, 0.22, { quality: 1.6, attack: 0.01 }), burst(470, 0.12, 0.17, { quality: 1.6, delay: 0.16, attack: 0.01 }),
    burst(560, 0.12, 0.12, { quality: 1.6, delay: 0.32, attack: 0.01 }), tone(46, 0.9, 0.15, { wave: 'sawtooth', freqEnd: 58, delay: 0.44, attack: 0.12, cutoff: 520 }),
  ],
  takeoff: [burst(320, 1.1, 0.2, { filter: 'bandpass', freqEnd: 2400, quality: 0.7, attack: 0.3 }), tone(150, 0.9, 0.09, { freqEnd: 240, attack: 0.28 })],
  'touchdown-butter': touchdownCue(0.2, 0.14, false),
  'touchdown-firm': touchdownCue(0.4, 0.18, false),
  'touchdown-hard': touchdownCue(0.62, 0.26, true),
  crash: [burst(1900, 1.3, 0.55, { freqEnd: 90, quality: 0.8, drive: 5 }), tone(70, 1.1, 0.3, { freqEnd: 28 }), burst(420, 0.4, 0.2, { quality: 2, delay: 0.05 })],
  'ring-pass': [tone(880, 0.65, 0.16, { attack: 0.004 }), tone(1318.5, 0.45, 0.11, { attack: 0.005 })],
  'ring-miss': [tone(170, 0.22, 0.18, { freqEnd: 108, cutoff: 420 }), burst(600, 0.12, 0.07)],
  'canister-drop': [burst(900, 0.09, 0.15, { quality: 2.4 }), tone(900, 0.55, 0.08, { freqEnd: 260, delay: 0.05, attack: 0.02 })],
  'canister-hit': [tone(120, 0.5, 0.16, { freqEnd: 70 }), burst(500, 0.35, 0.09), tone(1568, 0.25, 0.05, { delay: 0.06 })],
  'warning-stall': warningCue(720, false),
  'warning-fuel': warningCue(520, false),
  'warning-damage': warningCue(380, true),
  'mission-complete': [261.63, 329.63, 392, 523.25].flatMap((freq, i) => [
    tone(freq, 1.1, 0.12, { wave: 'triangle', delay: i * 0.28, attack: 0.08, cutoff: 2400 }), tone(freq / 2, 1.2, 0.05, { delay: i * 0.28, attack: 0.1 }),
  ]),
  'mission-failed': [tone(392, 0.5, 0.13, { wave: 'triangle', cutoff: 900, attack: 0.02 }), tone(311.13, 0.7, 0.12, { wave: 'triangle', delay: 0.3, cutoff: 800, attack: 0.03 })],
  unlock: [1046.5, 1318.5, 1568].flatMap((freq, i) => [tone(freq, 0.8, 0.07, { delay: i * 0.09, attack: 0.01 }), tone(freq, 0.7, 0.04, { delay: i * 0.09 + 0.012, detune: 9, attack: 0.01 })]),
  beacon: [tone(660, 1.4, 0.055, { attack: 0.004 })],
};

// --- continuous layers -----------------------------------------------------------------------
function startEngine(state) {
  const ctx = state.ctx;
  const filter = makeFilter(ctx, 'lowpass', 420, 1.1);
  const shaper = ctx.createWaveShaper(); shaper.curve = makeDriveCurve(1.7); shaper.oversample = '2x';
  const chop = ctx.createGain(); chop.gain.value = 0.875;
  const level = ctx.createGain(); level.gain.value = 0;
  filter.connect(shaper); shaper.connect(chop); chop.connect(level); level.connect(state.master);
  // sub, body and upper: three detuned sources under one lowpass
  const oscillators = [['sine', 44, 0.5, 0], ['sawtooth', 88, 0.2, -7], ['triangle', 132, 0.14, 6]]
    .map(([type, freq, amount, detune]) => startOsc(state, type, freq, amount, filter, detune).osc);
  // two blades: one chop per half turn, plus a slow lump that only shows while taxiing
  const chopLfo = ctx.createOscillator(); chopLfo.frequency.value = 21; const chopDepth = ctx.createGain(); chopDepth.gain.value = 0.125;
  const lump = ctx.createOscillator(); lump.frequency.value = 6.4;
  const lumpGain = ctx.createGain(); const lumpFilter = ctx.createGain();
  chopLfo.connect(chopDepth); chopDepth.connect(chop.gain); chopLfo.start(); state.sources.push(chopLfo);
  lump.connect(lumpGain); lumpGain.connect(chop.gain); lump.connect(lumpFilter); lumpFilter.connect(filter.frequency);
  lump.start(); state.sources.push(lump);
  state.engine = { level, filter, chop, chopLfo, oscillators, lumpGain, lumpFilter };
}
function updateEngine(state, t) {
  const engine = state.engine;
  if (!engine) return;
  const now = state.ctx.currentTime;
  const rpm = clamp(finite(t.rpm, 0), 0, 2600), throttle = clamp(finite(t.throttle, 0), 0, 1);
  const running = t.running === undefined ? rpm > 150 : Boolean(t.running);
  const norm = clamp((rpm - 620) / 1580, 0, 1), root = 38 + 80 * norm;
  engine.oscillators.forEach((osc, i) => ramp(osc.frequency, root * (i + 1), now, 0.06));
  ramp(engine.filter.frequency, 400 + 2200 * throttle, now, 0.09);
  const awake = running && now >= state.engineHold;
  ramp(engine.level.gain, awake ? 0.03 + 0.2 * norm * (0.55 + 0.45 * throttle) : 0, now, awake ? 0.09 : 0.2);
  ramp(engine.chopLfo.frequency, clamp(rpm / 30, 6, 90), now, 0.12);
  const rough = t.onGround === true && finite(t.speed, 0) < 12 ? 0.09 : 0;
  ramp(engine.lumpGain.gain, rough, now, 0.15); ramp(engine.lumpFilter.gain, rough * 500, now, 0.15);
  ramp(engine.chop.gain, 0.875 - rough, now, 0.2);
}
/** A looping noise bed: a filter chain, an output gain and an optional pan. */
function buildNoiseBed(state, chain, offset, pan = 0) {
  const ctx = state.ctx;
  const source = ctx.createBufferSource(); source.buffer = state.noise; source.loop = true;
  const filters = chain.map(([type, freq, q = 0.7]) => makeFilter(ctx, type, freq, q));
  let tail = source;
  filters.forEach((filter) => { tail.connect(filter); tail = filter; });
  const gain = ctx.createGain(); gain.gain.value = 0;
  const panner = panNode(ctx, pan);
  tail.connect(gain); gain.connect(panner); panner.connect(state.ambienceBus);
  source.start(0, offset); state.sources.push(source);
  return { gain, filter: filters[filters.length - 1], pan: panner.pan ?? null };
}
function startWeatherBeds(state) {
  state.wind = buildNoiseBed(state, [['bandpass', 420, 0.8]], 0.37, -0.18);
  // two detuned, very slow wanderers: the wind band breathes instead of sitting still
  [[0.061, 150], [0.173, 70]].forEach(([freq, depth]) => {
    const lfo = state.ctx.createOscillator(); lfo.frequency.value = freq;
    const amount = state.ctx.createGain(); amount.gain.value = depth;
    lfo.connect(amount); amount.connect(state.wind.filter.frequency); lfo.start(); state.sources.push(lfo);
  });
  state.rain = buildNoiseBed(state, [['highpass', 880, 0.6], ['lowpass', 5400, 0.5]], 0.83);
  state.rain.rumble = buildNoiseBed(state, [['lowpass', 150, 0.9]], 1.5).gain;
}
function updateWeatherBeds(state, t) {
  const wind = state.wind, rain = state.rain;
  if (!wind || !rain) return;
  const now = state.ctx.currentTime, ambience = state.ambience;
  const gust = clamp(finite(t.windSpeed, state.lastWind) / 14, 0, 1);
  const air = clamp(finite(t.speed, state.lastSpeed) / 116, 0, 1);
  const altitude = Math.min(ambience.altitudeMetres, 3000);
  ramp(wind.gain.gain, clamp(0.42 * gust + 0.3 * air + 0.5 * ambience.wind + 0.3 * ambience.storm, 0, 1) * 0.55, now, 0.25);
  ramp(wind.filter.frequency, clamp(300 + 900 * air + 260 * gust + altitude * 0.12, 180, 1900), now, 0.3);
  if (wind.pan) ramp(wind.pan, -0.18 - 0.12 * gust, now, 0.4);
  ramp(rain.gain.gain, clamp(ambience.rain + ambience.storm * 0.6, 0, 1) * 0.32, now, 0.4);
  ramp(rain.rumble.gain, ambience.storm * 0.18, now, 0.5);
}
function startPads(state) {
  const ctx = state.ctx;
  const filter = makeFilter(ctx, 'lowpass', 640, 0.5);
  const breathe = ctx.createGain(); breathe.gain.value = 0.86;
  filter.connect(breathe); breathe.connect(state.musicBus);
  // one very slow wanderer moves the cutoff and the level together, for every voicing
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
  const filterDepth = ctx.createGain(); filterDepth.gain.value = 180;
  const levelDepth = ctx.createGain(); levelDepth.gain.value = 0.12;
  lfo.connect(filterDepth); filterDepth.connect(filter.frequency);
  lfo.connect(levelDepth); levelDepth.connect(breathe.gain);
  lfo.start(); state.sources.push(lfo);
  state.pads = {};
  Object.entries(PAD_NOTES).forEach(([mode, notes]) => {
    const modeGain = ctx.createGain(); modeGain.gain.value = 0; modeGain.connect(filter);
    notes.forEach((freq, i) => startOsc(state, i < 2 ? 'triangle' : 'sine', freq, 0.026, modeGain, (i - 1.5) * 5));
    state.pads[mode] = { modeGain };
  });
}
function applyMusic(state, mode, fade) {
  if (!state.ctx || !state.pads) return;
  const now = state.ctx.currentTime;
  Object.entries(state.pads).forEach(([name, pad]) => {
    const gain = pad.modeGain.gain;
    gain.cancelScheduledValues(now); gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(name === mode ? 1 : 0, now + fade);
  });
}
function startArpeggio(state) {
  // one voice retriggered: at 1.15 s spacing a pool of them would only add nodes
  state.arpVoice = startOsc(state, 'triangle', ARPEGGIO_NOTES[0], 0.0001, state.musicBus);
}
function playArpeggioNote(state, when) {
  state.arpNote = (state.arpNote + 1) % ARPEGGIO_NOTES.length;
  const { osc, gain } = state.arpVoice;
  const level = gain.gain;
  osc.frequency.setValueAtTime(ARPEGGIO_NOTES[state.arpNote], when);
  level.cancelScheduledValues(when); level.setValueAtTime(0.0001, when);
  level.linearRampToValueAtTime(0.032, when + 0.05); level.exponentialRampToValueAtTime(0.0001, when + 0.95);
}

/** Schedule the flight arpeggio ahead of the clock from the frame loop - no timers anywhere. */
function scheduleFlightArpeggio(state) {
  if (state.musicMode !== 'flight' || !state.arpVoice) return;
  const ctx = state.ctx;
  for (let guard = 0; guard < 6 && state.arpAt < ctx.currentTime + 0.25; guard += 1) {
    const when = state.arpAt < ctx.currentTime ? ctx.currentTime + 0.02 : state.arpAt;
    playArpeggioNote(state, when); state.arpAt = when + 1.15;
  }
}

// --- graph -----------------------------------------------------------------------------------
function buildGraph(state) {
  const ctx = state.ctx;
  state.master = ctx.createGain(); state.master.gain.value = 0; state.master.connect(ctx.destination);
  state.master.gain.linearRampToValueAtTime(state.muted ? 0 : state.volume, ctx.currentTime + 0.3);
  state.noise = buildNoiseBuffer(ctx, 2.4);
  state.ambienceBus = ctx.createGain(); state.musicBus = ctx.createGain(); state.cueBus = ctx.createGain();
  [state.ambienceBus, state.musicBus, state.cueBus].forEach((bus) => bus.connect(state.master));
  startEngine(state); startWeatherBeds(state); startPads(state); startArpeggio(state);
  state.arpAt = ctx.currentTime + 0.8;
  applyMusic(state, state.musicMode, 0.05);
}

// --- public surface --------------------------------------------------------------------------
/** Master level and mute share one smooth ramp, so nothing ever clicks. */
function applyMaster(state) {
  if (!state.ctx || !state.master) return;
  const now = state.ctx.currentTime, gain = state.master.gain;
  gain.cancelScheduledValues(now); gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(state.muted ? 0 : state.volume, now + FADE_SECONDS);
}

function ensureGraph(state) {
  if (state.ctx) return;
  const Ctor = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  if (typeof Ctor !== 'function') return;
  try {
    state.ctx = new Ctor({ latencyHint: 'interactive' });
    buildGraph(state);
  } catch { state.ctx = null; } // a context we cannot build stays a silent no-op
}
function resumeContext(state) {
  const ctx = state.ctx;
  try {
    if (!ctx || ctx.state !== 'suspended' || typeof ctx.resume !== 'function') return;
    const pending = ctx.resume();
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  } catch { /* a context that refuses to resume must never stop the game */ }
}
function playCue(state, name, options) {
  const cue = CUES[name];
  if (!state.ctx || state.disposed || !cue) return; // unknown names are ignored in silence
  const extra = options && typeof options === 'object' ? options : {};
  const shared = {
    when: state.ctx.currentTime, volume: clamp(finite(extra.volume, 1), 0, 1),
    pan: clamp(finite(extra.pan, 0), -1, 1), pitch: clamp(finite(extra.pitch, 1), 0.25, 4),
  };
  if (name === 'engine-start') state.engineHold = shared.when + 0.52; // let the chuffs lead
  try { cue.forEach((spec) => playVoice(state, spec, shared)); } catch { /* silence, not an error */ }
}
function teardown(state) {
  if (state.disposed) return;
  state.disposed = true;
  const ctx = state.ctx;
  state.ctx = null;
  state.engine = state.wind = state.rain = state.pads = state.arpVoice = null;
  if (!ctx) return;
  state.sources.forEach((source) => { try { source.stop(); } catch { /* already stopped */ } });
  state.sources.length = 0;
  try {
    const closing = typeof ctx.close === 'function' ? ctx.close() : null;
    if (closing && typeof closing.catch === 'function') closing.catch(() => {});
  } catch { /* nothing left to close */ }
}

export function createAudio() {
  const state = {
    ctx: null, master: null, cueBus: null, ambienceBus: null, musicBus: null, noise: null,
    engine: null, wind: null, rain: null, pads: null, arpVoice: null, sources: [],
    arpNote: 0, arpAt: 0, musicMode: 'off', engineHold: 0, muted: false, volume: DEFAULT_VOLUME, disposed: false,
    ambience: { wind: 0, rain: 0, storm: 0, altitudeMetres: 0 }, lastWind: 0, lastSpeed: 0,
  };
  return {
    get muted() { return state.muted; },
    unlock() { if (!state.disposed) { ensureGraph(state); resumeContext(state); } },
    setMuted(flag) { state.muted = Boolean(flag); applyMaster(state); },
    toggleMute() { state.muted = !state.muted; applyMaster(state); return state.muted; },
    setVolume(value) { state.volume = clamp(finite(value, DEFAULT_VOLUME), 0, 1); applyMaster(state); },
    update(dt, telemetry) {
      // dt is unused on purpose: layers follow telemetry and context time, so a skipped frame is harmless
      if (!state.ctx || state.disposed) return;
      const t = telemetry && typeof telemetry === 'object' ? telemetry : {};
      if (typeof t.windSpeed === 'number') state.lastWind = t.windSpeed;
      if (typeof t.speed === 'number') state.lastSpeed = t.speed;
      try { updateEngine(state, t); updateWeatherBeds(state, t); scheduleFlightArpeggio(state); } catch { /* never break the loop */ }
    },
    cue(name, options) { playCue(state, name, options); },
    setAmbience(levels) {
      if (!levels || typeof levels !== 'object') return;
      const ambience = state.ambience;
      ambience.wind = clamp(finite(levels.wind, ambience.wind), 0, 1);
      ambience.rain = clamp(finite(levels.rain, ambience.rain), 0, 1);
      ambience.storm = clamp(finite(levels.storm, ambience.storm), 0, 1);
      ambience.altitudeMetres = Math.max(0, finite(levels.altitudeMetres, ambience.altitudeMetres));
      if (state.ctx) try { updateWeatherBeds(state, {}); } catch { /* suspended: keep the beds */ }
    },
    setMusic(mode) {
      if (!MUSIC_MODES.includes(mode)) return; // unknown modes are ignored
      state.musicMode = mode;
      applyMusic(state, mode, CROSSFADE_SECONDS);
    },
    dispose() { teardown(state); },
  };
}
