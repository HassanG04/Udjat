/* Copyright (c) 2026 Udjat contributors. All rights reserved. */
/* Procedural soundscape & UI audio engine (Web Audio API):
   - Tactile limestone/harp hover micro-sounds
   - Gilded bronze/sandstone click sounds
   - Distinct Light (sunlit harmonic) & Dark (obsidian sanctuary resonance) theme transitions
   - Adaptive Egyptian ambient background music theme, toggled on/off by the topbar Sound button */
(() => {
  "use strict";

  const BG_KEY = "udjat-bg-sound";
  const root = document.documentElement;
  let bgEnabled = true;
  try {
    const saved = localStorage.getItem(BG_KEY);
    if (saved === "off" || saved === "on") bgEnabled = saved !== "off";
  } catch { /* storage is optional */ }

  let ctx = null;
  let master = null;
  let sfxBus = null;
  let bgBus = null;
  let echoIn = null;
  let noiseBuf = null;
  let droneState = null;
  let bgTimer = null;
  let music = null;
  let useSynth = false;
  let weatherPlaying = false;
  let nextStepTime = 0;
  let stepIndex = 0;
  let hoverIndex = 0;
  let lastHoverAt = 0;
  let currentHoverEl = null;
  let activeSlider = null;
  let ducked = false;
  let lastTheme = root.dataset.theme || "dark";

  const sliderTrack = new WeakMap();
  const counts = { hover: 0, click: 0, themeSwitch: 0, bgSteps: 0, slider: 0 };

  // Egyptian scales around D: Light leans warm sunlit Hijaz/Major shimmer; Dark leans nocturnal Hijaz/Sanctuary
  const SCALE_LIGHT = [293.66, 311.13, 369.99, 392.00, 440.00, 466.16, 554.37, 587.33, 739.99, 880.00];
  const SCALE_DARK  = [146.83, 196.00, 220.00, 293.66, 311.13, 349.23, 392.00, 440.00, 466.16, 587.33];
  const HOVER_NOTES = [587.33, 739.99, 783.99, 880.00, 1108.73, 880.00];
  const PATTERN_A   = [0, -1, 4, 2, -1, 3, 5, -1, 4, 2, 1, -1, 0, -1, 7, -1];
  const PATTERN_B   = [4, -1, 7, 5, 4, -1, 3, 2, -1, 4, 2, -1, 1, -1, 0, -1];

  const isAr = () => root.lang === "ar";
  const currentTheme = () => (root.dataset.theme === "light" ? "light" : "dark");

  function syncToggleUI() {
    root.dataset.bgSound = bgEnabled ? "on" : "off";
    const btn = document.getElementById("sound-toggle");
    if (!btn) return;
    btn.classList.toggle("on", bgEnabled);
    btn.classList.toggle("off", !bgEnabled);
    btn.setAttribute("aria-pressed", String(bgEnabled));
    const label = isAr()
      ? (bgEnabled ? "إيقاف الموسيقى الخلفية" : "تشغيل الموسيقى الخلفية")
      : (bgEnabled ? "Disable background theme music" : "Enable background theme music");
    const tip = isAr()
      ? (bgEnabled ? "الموسيقى الخلفية: تعمل — اضغط للإيقاف" : "الموسيقى الخلفية: متوقفة — اضغط للتشغيل")
      : (bgEnabled ? "Background theme: On — click to disable" : "Background theme: Off — click to enable");
    btn.setAttribute("aria-label", label);
    btn.title = tip;
  }

  function makeNoiseBuffer(c) {
    const len = Math.floor(c.sampleRate * 3.0);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const ch = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      ch[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 0.45));
    }
    return buf;
  }

  function ensureGraph() {
    if (ctx) return ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      ctx = window.__udjatAudioCtx || new Ctx();
      window.__udjatAudioCtx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.2;

      master = ctx.createGain();
      master.gain.value = 0.92;
      master.connect(comp);
      comp.connect(ctx.destination);

      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.9;
      sfxBus.connect(master);

      bgBus = ctx.createGain();
      bgBus.gain.value = 0;
      bgBus.connect(master);

      // Temple stone stereo/feedback delay fed delicately by melodic bg notes & theme transitions
      const dL = ctx.createDelay(1.0);
      const dR = ctx.createDelay(1.0);
      dL.delayTime.value = 0.34;
      dR.delayTime.value = 0.49;
      const damp = ctx.createBiquadFilter();
      damp.type = "lowpass";
      damp.frequency.value = 1450;
      const fb = ctx.createGain();
      fb.gain.value = 0.28;
      const wet = ctx.createGain();
      wet.gain.value = 0.32;

      echoIn = ctx.createGain();
      echoIn.gain.value = 1.0;
      echoIn.connect(dL);
      dL.connect(dR);
      dR.connect(damp);
      damp.connect(fb);
      fb.connect(dL);
      dL.connect(wet);
      dR.connect(wet);
      wet.connect(bgBus);

      noiseBuf = makeNoiseBuffer(ctx);
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function hasGestureOrRunning() {
    if (ctx && ctx.state === "running") return true;
    return Boolean(navigator.userActivation && navigator.userActivation.hasBeenActive);
  }

  function unlock(startBgIfEnabled = true) {
    const c = ensureGraph();
    if (!c) return null;
    if (c.state === "suspended") {
      c.resume().then(() => {
        if (startBgIfEnabled && bgEnabled && !document.hidden) startBgLoop();
      }).catch(() => {});
    } else if (startBgIfEnabled && bgEnabled && !document.hidden && !bgTimer) {
      startBgLoop();
    }
    return c;
  }

  function targetBgGain() {
    if (!bgEnabled || document.hidden) return 0;
    const level = useSynth ? 0.135 : 0.34;
    return level * (ducked ? 0.18 : weatherPlaying ? 0.4 : 1);
  }

  function rampBgGain(tc = 0.35) {
    if (!ctx || !bgBus) return;
    const now = ctx.currentTime;
    try {
      bgBus.gain.cancelScheduledValues(now);
      bgBus.gain.setTargetAtTime(targetBgGain(), now, tc);
    } catch { /* ignore scheduling edge */ }
  }

  function startDrone() {
    if (!ctx || !bgBus || droneState) return;
    const now = ctx.currentTime;
    const isLight = currentTheme() === "light";

    const droneOut = ctx.createGain();
    droneOut.gain.value = 0.36;
    droneOut.connect(bgBus);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = isLight ? 440 : 280;
    filter.Q.value = 0.7;
    filter.connect(droneOut);

    const rootOsc = ctx.createOscillator();
    rootOsc.type = "sine";
    rootOsc.frequency.value = 73.42; // D2

    const fifthOsc = ctx.createOscillator();
    fifthOsc.type = "triangle";
    fifthOsc.frequency.value = 110.0; // A2

    const fifthGain = ctx.createGain();
    fifthGain.gain.value = 0.35;

    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const breeze = ctx.createBufferSource();
    breeze.buffer = noiseBuf;
    breeze.loop = true;
    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = "bandpass";
    breezeFilter.frequency.value = isLight ? 360 : 240;
    breezeFilter.Q.value = 1.4;
    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.045;
    breeze.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(bgBus);

    rootOsc.connect(filter);
    fifthOsc.connect(fifthGain);
    fifthGain.connect(filter);

    rootOsc.start(now);
    fifthOsc.start(now);
    lfo.start(now);
    breeze.start(now);

    droneState = { droneOut, filter, fifthGain, breezeFilter, rootOsc, fifthOsc, lfo, breeze };
  }

  function updateDroneTimbre() {
    if (!ctx || !droneState) return;
    const now = ctx.currentTime;
    const isLight = currentTheme() === "light";
    droneState.filter.frequency.setTargetAtTime(isLight ? 440 : 270, now, 0.45);
    droneState.breezeFilter.frequency.setTargetAtTime(isLight ? 370 : 230, now, 0.45);
  }

  function playOudNote(freq, when, dur = 0.95, vol = 0.14) {
    if (!ctx || !bgBus) return;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = "triangle";
    oscB.type = "sawtooth";
    oscA.frequency.setValueAtTime(freq, when);
    oscB.frequency.setValueAtTime(freq * 1.003, when);

    const mix = ctx.createGain();
    mix.gain.setValueAtTime(0.32, when);
    oscB.connect(mix);

    const filt = ctx.createBiquadFilter();
    filt.type = "lowpass";
    const startCut = currentTheme() === "light" ? Math.min(3400, freq * 6.5) : Math.min(2200, freq * 4.5);
    filt.frequency.setValueAtTime(startCut, when);
    filt.frequency.exponentialRampToValueAtTime(Math.max(220, freq * 1.1), when + dur * 0.65);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(vol, when + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    oscA.connect(filt);
    mix.connect(filt);
    filt.connect(env);
    env.connect(bgBus);
    if (echoIn) env.connect(echoIn);

    oscA.start(when);
    oscB.start(when);
    oscA.stop(when + dur + 0.04);
    oscB.stop(when + dur + 0.04);
  }

  function playNeyPhrase(freq, when, dur = 1.45, vol = 0.085) {
    if (!ctx || !bgBus) return;
    const osc = ctx.createOscillator();
    const over = ctx.createOscillator();
    osc.type = "sine";
    over.type = "sine";
    osc.frequency.setValueAtTime(freq * 0.985, when);
    osc.frequency.exponentialRampToValueAtTime(freq, when + 0.14);
    over.frequency.setValueAtTime(freq * 2, when);

    const overGain = ctx.createGain();
    overGain.gain.value = 0.16;

    const vib = ctx.createOscillator();
    vib.frequency.value = 4.6;
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(0, when);
    vibGain.gain.linearRampToValueAtTime(3.2, when + 0.25);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    const breath = ctx.createBufferSource();
    breath.buffer = noiseBuf;
    const bFilt = ctx.createBiquadFilter();
    bFilt.type = "bandpass";
    bFilt.frequency.setValueAtTime(freq * 2.2, when);
    bFilt.Q.value = 2.4;
    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.0001, when);
    bGain.gain.linearRampToValueAtTime(vol * 0.22, when + 0.18);
    bGain.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(vol, when + 0.18);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    osc.connect(env);
    over.connect(overGain);
    overGain.connect(env);
    breath.connect(bFilt);
    bFilt.connect(bGain);
    bGain.connect(bgBus);
    env.connect(bgBus);
    if (echoIn) env.connect(echoIn);

    osc.start(when);
    over.start(when);
    vib.start(when);
    breath.start(when);
    osc.stop(when + dur + 0.05);
    over.stop(when + dur + 0.05);
    vib.stop(when + dur + 0.05);
    breath.stop(when + dur + 0.05);
  }

  function tickBg() {
    if (!ctx || !bgEnabled || document.hidden || ctx.state !== "running") return;
    const horizon = ctx.currentTime + 0.28;
    const stepDur = 0.42; // ~71.4 BPM eighth-note pulse
    if (nextStepTime < ctx.currentTime) nextStepTime = ctx.currentTime + 0.04;
    while (nextStepTime < horizon) {
      const bar = Math.floor(stepIndex / 16) % 4;
      const pos = stepIndex % 16;
      const scale = currentTheme() === "light" ? SCALE_LIGHT : SCALE_DARK;
      const pat = bar % 2 === 0 ? PATTERN_A : PATTERN_B;
      const degree = pat[pos];
      if (degree >= 0) {
        const idx = Math.min(scale.length - 1, degree);
        playOudNote(scale[idx], nextStepTime, pos % 4 === 0 ? 1.15 : 0.8, pos === 0 ? 0.16 : 0.11);
      }
      if (pos === 2 && (bar === 1 || bar === 3)) {
        const leadIdx = bar === 1 ? 5 : 4;
        playNeyPhrase(scale[Math.min(scale.length - 1, leadIdx)], nextStepTime + 0.08, 1.5, 0.085);
      }
      counts.bgSteps += 1;
      stepIndex += 1;
      nextStepTime += stepDur;
    }
  }

  function startBgLoop() {
    if (!bgEnabled || document.hidden) return;
    const c = ensureGraph();
    if (!c || c.state !== "running") return;
    if (!useSynth) {
      if (!music) {
        music = new Audio("nile-at-dusk.mp3");
        music.loop = true;
        c.createMediaElementSource(music).connect(bgBus);
        music.addEventListener("error", useLocalMusic, { once: true });
      }
      if (music.paused) {
        rampBgGain(0.35);
        music.play().catch((err) => {
          if (err.name === "NotSupportedError") useLocalMusic();
        });
      }
      return;
    }
    startDrone();
    updateDroneTimbre();
    rampBgGain(0.55);
    if (!bgTimer) {
      nextStepTime = c.currentTime + 0.06;
      tickBg();
      bgTimer = setInterval(tickBg, 160);
    }
  }

  function useLocalMusic() {
    if (useSynth) return;
    useSynth = true;
    music?.pause();
    startBgLoop();
  }

  function stopBgLoop() {
    music?.pause();
    if (bgTimer) {
      clearInterval(bgTimer);
      bgTimer = null;
    }
    rampBgGain(0.12);
  }

  /* ---------------------------------------------------------------- UI SFX */
  function fireOsc(c, { type = "sine", f0, f1, dur = 0.04, gain = 0.08, attack = 0.003, when, bus = sfxBus }) {
    if (!c || !bus) return;
    const t0 = when ?? c.currentTime;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 != null && f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur * 0.85);
    }
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env);
    env.connect(bus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
  }

  function fireNoise(c, { freq = 1800, q = 2.0, dur = 0.03, gain = 0.03, attack = 0.003, when, offset, bus = sfxBus }) {
    if (!c || !bus || !noiseBuf) return;
    const t0 = when ?? c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const filt = c.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.setValueAtTime(freq, t0);
    filt.Q.value = q;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt);
    filt.connect(env);
    env.connect(bus);
    const startOff = offset ?? (Math.random() * Math.max(0.1, noiseBuf.duration - dur - 0.1));
    src.start(t0, startOff, dur + 0.01);
  }

  const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.5));

  function sliderMetrics(el) {
    const isNative = el?.tagName === "INPUT" && el.type === "range";
    const min = Number(isNative ? (el.min !== "" ? el.min : 0) : (el.getAttribute("aria-valuemin") ?? 0));
    const max = Number(isNative ? (el.max !== "" ? el.max : 100) : (el.getAttribute("aria-valuemax") ?? 100));
    const val = Number(isNative ? el.value : (el.getAttribute("aria-valuenow") ?? min));
    const span = max > min ? max - min : 1;
    const norm = clamp01((val - min) / span);
    const atMin = val <= min + 1e-6;
    const atMax = val >= max - 1e-6;
    return { min, max, val, norm, atMin, atMax, isEdge: atMin || atMax };
  }

  function sliderState(el) {
    let st = sliderTrack.get(el);
    if (!st) {
      const m = sliderMetrics(el);
      st = { lastVal: m.val, lastTickMs: 0, lastGlideMs: 0, lastPosX: 0, lastPosY: 0, moved: false, hitEdge: m.isEdge };
      sliderTrack.set(el, st);
    }
    return st;
  }

  function runWithAudio(startBg, fn) {
    const c = unlock(startBg);
    if (!c) return;
    if (c.state === "running") fn(c);
    else c.resume().then(() => { if (c.state === "running") fn(c); }).catch(() => {});
  }

  function playSliderGrip(el) {
    if (!el) return;
    runWithAudio(true, (c) => {
      const now = c.currentTime;
      const { norm } = sliderMetrics(el);
      fireOsc(c, { type: "triangle", f0: 122 + norm * 24, f1: 66, dur: 0.024, gain: 0.06, attack: 0.002, when: now });
      fireNoise(c, { freq: 1550, q: 1.8, dur: 0.016, gain: 0.022, attack: 0.002, when: now });
    });
  }

  function playSliderDetent(el, norm = 0.5, dir = 1, speed = 0, atMin = false, atMax = false) {
    counts.slider += 1;
    runWithAudio(true, (c) => {
      const now = c.currentTime;
      const isEdge = atMin || atMax;
      // 1) Tactile low-mid detent impulse so every drag step is physically felt
      fireOsc(c, {
        type: "sine",
        f0: 134 + norm * 76 + (dir > 0 ? 14 : -10),
        f1: 52 + norm * 22,
        dur: isEdge ? 0.052 : 0.032,
        gain: isEdge ? 0.21 : 0.14 + speed * 0.045,
        attack: 0.002,
        when: now,
      });
      // 2) Crisp carved limestone/wood notch click
      fireOsc(c, {
        type: "triangle",
        f0: 300 + norm * 240,
        f1: 180 + norm * 120,
        dur: 0.018,
        gain: 0.062,
        attack: 0.0015,
        when: now,
      });
      // 3) Sand-across-stone notch friction transient
      fireNoise(c, {
        freq: 1250 + norm * 1850 + speed * 600,
        q: 2.4,
        dur: 0.024,
        gain: 0.046 + speed * 0.026,
        attack: 0.002,
        when: now,
      });
      // 4) Subtle pitch-tracked positional chime (D4 -> D5)
      const pitch = 293.66 * Math.pow(2, norm);
      fireOsc(c, {
        type: "sine",
        f0: pitch,
        f1: pitch * (dir > 0 ? 1.015 : 0.985),
        dur: 0.046,
        gain: 0.026,
        attack: 0.003,
        when: now,
      });
      // 5) Firm endpoint lock at min/max stops
      if (atMin) {
        fireOsc(c, { type: "sine", f0: 84, f1: 42, dur: 0.062, gain: 0.105, attack: 0.002, when: now });
      } else if (atMax) {
        fireOsc(c, { type: "sine", f0: 880, f1: 884, dur: 0.085, gain: 0.036, attack: 0.004, when: now });
      }
    });
  }

  function playSliderGlide(norm = 0.5, speed = 0.3) {
    if (!hasGestureOrRunning()) return;
    const c = unlock(false);
    if (!c || c.state !== "running") return;
    fireNoise(c, {
      freq: 920 + norm * 1500,
      q: 2.0,
      dur: 0.036,
      gain: 0.018 + speed * 0.012,
      attack: 0.006,
      when: c.currentTime,
    });
  }

  function playSliderRelease(norm = 0.5) {
    if (!hasGestureOrRunning()) return;
    const c = unlock(false);
    if (!c || c.state !== "running") return;
    const now = c.currentTime;
    fireOsc(c, { type: "sine", f0: 112 + norm * 30, f1: 68, dur: 0.028, gain: 0.042, attack: 0.002, when: now });
    fireNoise(c, { freq: 1500, q: 1.9, dur: 0.018, gain: 0.014, attack: 0.002, when: now });
  }

  function handleSliderStep(el) {
    if (!el || el.disabled || el.getAttribute("aria-disabled") === "true") return;
    const st = sliderState(el);
    const m = sliderMetrics(el);
    const delta = m.val - st.lastVal;
    if (Math.abs(delta) < 1e-6 && (!m.isEdge || st.hitEdge)) return;
    const nowMs = performance.now();
    const dt = nowMs - st.lastTickMs;
    const isFreshEdge = m.isEdge && !st.hitEdge;
    if (!isFreshEdge && dt < 24) return;
    const dir = delta >= 0 ? 1 : -1;
    const stepFrac = m.max > m.min ? Math.abs(delta) / (m.max - m.min) : 0.05;
    const speed = clamp01(stepFrac * 8 + (dt > 0 && dt < 120 ? (120 - dt) / 160 : 0));
    st.lastVal = m.val;
    st.lastTickMs = nowMs;
    st.moved = true;
    st.hitEdge = m.isEdge;
    playSliderDetent(el, m.norm, dir, speed, m.atMin, m.atMax);
  }

  function playHover(target) {
    const nowMs = performance.now();
    if (nowMs - lastHoverAt < 58) return;
    lastHoverAt = nowMs;
    if (!hasGestureOrRunning()) return;
    const c = unlock(false);
    if (!c || c.state !== "running") return;

    counts.hover += 1;
    const now = c.currentTime;
    const isCard = Boolean(target?.closest?.(".card, .tile, .pkg-card, .ways > a, .rec-card, .kpi-card"));
    const baseFreq = isCard
      ? HOVER_NOTES[hoverIndex % HOVER_NOTES.length] * 0.75
      : HOVER_NOTES[hoverIndex % HOVER_NOTES.length];
    hoverIndex += 1;

    // Gentle papyrus whisper + warm harmonic pluck
    const osc = c.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.04, now + 0.055);

    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.042, now + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);
    osc.connect(env);
    env.connect(sfxBus);
    osc.start(now);
    osc.stop(now + 0.075);

    if (noiseBuf) {
      const air = c.createBufferSource();
      air.buffer = noiseBuf;
      const filt = c.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.setValueAtTime(isCard ? 1600 : 2300, now);
      filt.Q.value = 1.8;
      const nGain = c.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(0.018, now + 0.005);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      air.connect(filt);
      filt.connect(nGain);
      nGain.connect(sfxBus);
      air.start(now, Math.random() * 1.5, 0.05);
    }
  }

  function playClick(target) {
    const c = unlock(true);
    if (!c) return;
    const playNow = () => {
      if (c.state !== "running") return;
      counts.click += 1;
      const now = c.currentTime;
      const isPrimary = Boolean(target?.closest?.(".btn:not(.ghost), .top-cta, .nav-cta, #go, button[type=submit]"));
      const isChip = Boolean(target?.closest?.(".chip, .adv-chip, .tab, .sig-btn, .jdot, .pin"));

      // 1) Tactile limestone / bronze transient
      const knock = c.createOscillator();
      knock.type = "triangle";
      const kFreq = isChip ? 280 : isPrimary ? 210 : 240;
      knock.frequency.setValueAtTime(kFreq, now);
      knock.frequency.exponentialRampToValueAtTime(88, now + 0.042);

      const kEnv = c.createGain();
      kEnv.gain.setValueAtTime(0.0001, now);
      kEnv.gain.linearRampToValueAtTime(0.14, now + 0.004);
      kEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      knock.connect(kEnv);
      kEnv.connect(sfxBus);
      knock.start(now);
      knock.stop(now + 0.075);

      // 2) Sand-grain crisp transient burst matching band.js sand click
      if (noiseBuf) {
        const grain = c.createBufferSource();
        grain.buffer = noiseBuf;
        const gFilt = c.createBiquadFilter();
        gFilt.type = "bandpass";
        gFilt.frequency.setValueAtTime(isChip ? 2400 : 1850, now);
        gFilt.Q.value = 1.2;
        const gEnv = c.createGain();
        gEnv.gain.setValueAtTime(0.0001, now);
        gEnv.gain.linearRampToValueAtTime(0.055, now + 0.003);
        gEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
        grain.connect(gFilt);
        gFilt.connect(gEnv);
        gEnv.connect(sfxBus);
        grain.start(now, Math.random() * 1.5, 0.045);
      }

      // 3) Gilded bronze bell partial
      const freqs = isPrimary ? [587.33, 880.00] : isChip ? [739.99] : [659.25];
      freqs.forEach((f, idx) => {
        const t0 = now + idx * 0.028;
        const chime = c.createOscillator();
        chime.type = "sine";
        chime.frequency.setValueAtTime(f, t0);
        const env = c.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(isPrimary ? 0.095 : 0.075, t0 + 0.006);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
        chime.connect(env);
        env.connect(sfxBus);
        chime.start(t0);
        chime.stop(t0 + 0.15);
      });
    };

    if (c.state === "running") playNow();
    else c.resume().then(playNow).catch(() => {});
  }

  function playThemeChange(theme) {
    if (!hasGestureOrRunning() && !(ctx && ctx.state === "running")) return;
    const c = unlock(true);
    if (!c) return;
    const fire = () => {
      if (c.state !== "running") return;
      counts.themeSwitch += 1;
      const now = c.currentTime;
      const toLight = theme === "light";

      // Sunlit limestone ascending shimmer vs Obsidian night descending sanctuary chord
      const notes = toLight
        ? [293.66, 369.99, 440.00, 587.33, 739.99]  // D4 F#4 A4 D5 F#5 rising
        : [587.33, 466.16, 392.00, 293.66, 146.83]; // D5 Bb4 G4 D4 D3 descending

      notes.forEach((f, idx) => {
        const t0 = now + idx * (toLight ? 0.048 : 0.062);
        const osc = c.createOscillator();
        osc.type = toLight ? "triangle" : "sine";
        osc.frequency.setValueAtTime(f, t0);

        const filt = c.createBiquadFilter();
        filt.type = "lowpass";
        filt.frequency.setValueAtTime(toLight ? 2800 : 1200, t0);
        filt.frequency.exponentialRampToValueAtTime(toLight ? 900 : 320, t0 + 0.38);

        const env = c.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(toLight ? 0.09 : 0.11, t0 + 0.015);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + (idx === notes.length - 1 ? 0.65 : 0.36));

        osc.connect(filt);
        filt.connect(env);
        env.connect(sfxBus);
        osc.start(t0);
        osc.stop(t0 + 0.7);
      });

      if (noiseBuf) {
        const sweep = c.createBufferSource();
        sweep.buffer = noiseBuf;
        const sf = c.createBiquadFilter();
        sf.type = "bandpass";
        sf.Q.value = 1.6;
        sf.frequency.setValueAtTime(toLight ? 600 : 1600, now);
        sf.frequency.exponentialRampToValueAtTime(toLight ? 2400 : 340, now + 0.28);
        const se = c.createGain();
        se.gain.setValueAtTime(0.0001, now);
        se.gain.linearRampToValueAtTime(0.045, now + 0.04);
        se.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
        sweep.connect(sf);
        sf.connect(se);
        se.connect(sfxBus);
        sweep.start(now, 0.2, 0.35);
      }
      updateDroneTimbre();
    };
    if (c.state === "running") fire();
    else c.resume().then(fire).catch(() => {});
  }

  function sand(phase, seconds) {
    if (!bgEnabled || !ctx || ctx.state !== "running" || document.hidden) return;
    var t = ctx.currentTime, dur = Math.max(0.6, seconds || 1.2) + 0.3;
    var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    var bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 0.9;
    var hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 300;
    var g = ctx.createGain();
    if (phase === "form") { bp.frequency.setValueAtTime(700, t); bp.frequency.exponentialRampToValueAtTime(2600, t + dur); }
    else { bp.frequency.setValueAtTime(2600, t); bp.frequency.exponentialRampToValueAtTime(500, t + dur); }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp); hp.connect(bp); bp.connect(g); g.connect(sfxBus);
    src.start(t); src.stop(t + dur + 0.05);
  }
  var wxBus = null, wxLastQuiet = 0, wxDuckTimer = 0;
  function bed(bus, t, dur, filters, lvl, lfoRate, lfoDepth) {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    var n = s; filters.forEach(function (f) { n.connect(f); n = f; });
    var g = ctx.createGain(); g.gain.value = lvl;
    if (lfoRate) { var l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = lfoRate; lg.gain.value = lvl * lfoDepth; l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + dur); }
    n.connect(g); g.connect(bus); s.start(t); s.stop(t + dur);
  }
  function fl(type, f, q) { var b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; }
  function ping(bus, t, f, lvl, dec) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(lvl, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dec + 0.02);
  }
  function drops(bus, t, dur, n, lvl) { for (var i = 0; i < n; i++) ping(bus, t + Math.random() * dur, 1500 + Math.random() * 2800, lvl * (0.5 + Math.random() * 0.5), 0.03 + Math.random() * 0.03); }
  function bird(bus, t, f) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.35, t + 0.06); o.frequency.exponentialRampToValueAtTime(f * 1.1, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.025, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.16);
  }
  function cicadas(bus, t, dur, lvl) {
    var o = ctx.createOscillator(), g = ctx.createGain(), am = ctx.createOscillator(), amg = ctx.createGain(), b = fl("bandpass", 5200, 6);
    o.type = "sawtooth"; o.frequency.value = 4800; am.frequency.value = 22; amg.gain.value = lvl; g.gain.value = lvl;
    am.connect(amg); amg.connect(g.gain); o.connect(b); b.connect(g); g.connect(bus);
    o.start(t); am.start(t); o.stop(t + dur); am.stop(t + dur);
  }
  function thunder(bus, t) {
    var s = ctx.createBufferSource(), l = fl("lowpass", 160), g = ctx.createGain(); s.buffer = noiseBuf;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.15); g.gain.exponentialRampToValueAtTime(0.2, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    s.connect(l); l.connect(g); g.connect(bus); s.start(t); s.stop(t + 2.3);
  }
  var WX = {
    clear: function (b, t, d) { bed(b, t, d, [fl("lowpass", 500, 0.7)], 0.12, 0.3, 0.5); [0.5, 0.62, 1.6, 2.3, 2.4].forEach(function (x, i) { bird(b, t + x, 2400 + i * 180); }); },
    hot: function (b, t, d) { bed(b, t, d, [fl("highpass", 500), fl("bandpass", 1100, 0.6)], 0.1, 0.4, 0.5); cicadas(b, t, d, 0.012); },
    partly: function (b, t, d) { bed(b, t, d, [fl("lowpass", 700, 0.8)], 0.14, 0.25, 0.7); },
    cloud: function (b, t, d) { bed(b, t, d, [fl("lowpass", 300, 0.8)], 0.22, 0.15, 0.4); },
    fog: function (b, t, d) { bed(b, t, d, [fl("lowpass", 180, 0.5)], 0.25, 0.1, 0.3); ping(b, t + 0.6, 110, 0.03, 2.4); },
    rain: function (b, t, d) { bed(b, t, d, [fl("highpass", 900), fl("lowpass", 6500)], 0.07); drops(b, t, d - 0.4, 60, 0.015); },
    storm: function (b, t, d) { bed(b, t, d, [fl("highpass", 700), fl("lowpass", 5500)], 0.08); drops(b, t, d - 0.4, 70, 0.015); thunder(b, t + 0.9); },
    snow: function (b, t, d) { bed(b, t, d, [fl("bandpass", 1500, 0.5)], 0.03, 0.2, 0.5); for (var i = 0; i < 9; i++) ping(b, t + 0.3 + Math.random() * 2.5, 3000 + Math.random() * 2500, 0.008, 0.6); },
  };
  function weather(kind, hot, quiet) {
    if (!bgEnabled || !ctx || ctx.state !== "running" || document.hidden) return;
    if (quiet) { if (Date.now() - wxLastQuiet < 20000) return; wxLastQuiet = Date.now(); }   // the "card appeared" sound at most every 20 s
    var play = WX[kind === "clear" && hot ? "hot" : kind] || WX.partly;
    var t = ctx.currentTime + 0.03, dur = kind === "storm" ? 4.2 : 3.2;
    if (wxBus) { var old = wxBus; old.gain.cancelScheduledValues(t); old.gain.setTargetAtTime(0, t, 0.12); }   // crossfade from the previous day
    var bus = wxBus = ctx.createGain(), peak = quiet ? 0.5 : 1;
    bus.gain.setValueAtTime(0.0001, t); bus.gain.exponentialRampToValueAtTime(peak, t + 0.4);
    bus.gain.setValueAtTime(peak, t + dur - 0.8); bus.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    bus.connect(sfxBus);
    play(bus, t, dur);
    clearTimeout(wxDuckTimer);
    weatherPlaying = true;
    rampBgGain(0.14);
    wxDuckTimer = setTimeout(() => {
      weatherPlaying = false;
      rampBgGain();
    }, dur * 1000);
  }
  window.addEventListener("udjat:weather", ({ detail: d = {} }) => weather(d.kind, d.hot, d.quiet));
  window.addEventListener("udjat:sand", ({ detail: d = {} }) => sand(d.phase, d.seconds));

  function setBgEnabled(next) {
    bgEnabled = Boolean(next);
    try { localStorage.setItem(BG_KEY, bgEnabled ? "on" : "off"); } catch { /* storage optional */ }
    syncToggleUI();
    if (bgEnabled) {
      const c = unlock(true);
      if (c && c.state === "running") startBgLoop();
    } else {
      stopBgLoop();
    }
    window.dispatchEvent(new CustomEvent("udjat-bg-sound", { detail: bgEnabled }));
    return bgEnabled;
  }

  function toggleBg() {
    return setBgEnabled(!bgEnabled);
  }

  function setDucked(next) {
    ducked = Boolean(next);
    rampBgGain(ducked ? 0.14 : 0.45);
  }

  /* ---------------------------------------------------------------- event wiring */
  const SLIDER_SEL = "input[type='range'], [role='slider']";
  const INTERACTIVE = [
    "a[href]", "button", "summary",
    ".chip", ".adv-chip", ".tab", ".sig-btn",
    ".tile", ".card", ".ways > a", ".rec-card", ".pkg-card",
    ".wx-day", ".voice", ".jdot", ".pin",
    "[role='button']", "[role='tab']", "[role='menuitem']",
    SLIDER_SEL,
    "input[type='checkbox']", "input[type='submit']", "input[type='button']"
  ].join(",");

  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const hit = e.target?.closest?.(INTERACTIVE);
    if (!hit || hit.disabled || hit.getAttribute("aria-disabled") === "true") {
      currentHoverEl = null;
      return;
    }
    if (hit === currentHoverEl) return;
    currentHoverEl = hit;
    playHover(hit);
  }, true);

  document.addEventListener("pointerout", (e) => {
    if (!currentHoverEl) return;
    const to = e.relatedTarget?.closest?.(INTERACTIVE);
    if (to !== currentHoverEl) currentHoverEl = null;
  }, true);

  document.addEventListener("pointerdown", (e) => {
    unlock(true);
    const slider = e.target?.closest?.(SLIDER_SEL);
    if (!slider || slider.disabled || slider.getAttribute("aria-disabled") === "true") return;
    const m = sliderMetrics(slider);
    sliderTrack.set(slider, {
      lastVal: m.val,
      lastTickMs: 0,
      lastGlideMs: 0,
      lastPosX: e.clientX || 0,
      lastPosY: e.clientY || 0,
      moved: false,
      hitEdge: m.isEdge,
    });
    activeSlider = slider;
    playSliderGrip(slider);
  }, true);

  document.addEventListener("pointermove", (e) => {
    if (!activeSlider) return;
    if (!activeSlider.isConnected) {
      activeSlider = null;
      return;
    }
    const st = sliderState(activeSlider);
    const m = sliderMetrics(activeSlider);
    if (activeSlider.matches("[role='slider']") && Math.abs(m.val - st.lastVal) >= 1e-6) {
      handleSliderStep(activeSlider);
    }
    const nowMs = performance.now();
    const dist = Math.hypot((e.clientX || 0) - st.lastPosX, (e.clientY || 0) - st.lastPosY);
    if (dist >= 14 && nowMs - st.lastGlideMs >= 46 && nowMs - st.lastTickMs >= 20) {
      st.lastGlideMs = nowMs;
      st.lastPosX = e.clientX || 0;
      st.lastPosY = e.clientY || 0;
      st.moved = true;
      playSliderGlide(m.norm, clamp01(dist / 60));
    }
  }, { capture: true, passive: true });

  const endSliderDrag = () => {
    if (!activeSlider) return;
    const slider = activeSlider;
    activeSlider = null;
    const st = sliderTrack.get(slider);
    if (st?.moved && slider.isConnected) {
      playSliderRelease(sliderMetrics(slider).norm);
    }
  };
  document.addEventListener("pointerup", endSliderDrag, { capture: true, passive: true });
  document.addEventListener("pointercancel", endSliderDrag, { capture: true, passive: true });

  document.addEventListener("input", (e) => {
    const slider = e.target?.closest?.(SLIDER_SEL);
    if (slider) handleSliderStep(slider);
  }, true);

  // Unlock audio cleanly on first gesture anywhere on the page
  document.addEventListener("keydown", () => unlock(true), { capture: true, passive: true });

  document.addEventListener("click", (e) => {
    const hit = e.target?.closest?.(INTERACTIVE);
    if (!hit || hit.disabled) return;
    if (hit.matches(SLIDER_SEL)) {
      unlock(true);
      return;
    }
    // Theme toggle has its own signature sound; Sound toggle controls the background theme directly
    if (hit.closest(".theme-toggle")) {
      unlock(true);
      return;
    }
    if (hit.closest("#sound-toggle")) {
      const next = toggleBg();
      // Crisp feedback chime confirming background sound state
      playClick(hit);
      return next;
    }
    playClick(hit);
  }, true);

  window.addEventListener("udjat-theme", (e) => {
    const nextTheme = e?.detail || currentTheme();
    if (nextTheme === lastTheme && !counts.click && !ctx) return;
    lastTheme = nextTheme;
    playThemeChange(nextTheme);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopBgLoop();
    else if (bgEnabled && ctx && ctx.state === "running") startBgLoop();
  });

  document.addEventListener("DOMContentLoaded", syncToggleUI);
  syncToggleUI();

  window.UdjatSound = {
    isBgEnabled: () => bgEnabled,
    setBgEnabled,
    toggleBg,
    unlock: () => unlock(true),
    playHover,
    playClick,
    playThemeChange,
    playSlider: (el, dir = 1) => {
      const m = el ? sliderMetrics(el) : { norm: 0.5, atMin: false, atMax: false };
      playSliderDetent(el || null, m.norm, dir, 0.35, m.atMin, m.atMax);
    },
    setDucked,
    syncToggleUI,
    ctx: () => ctx,
    stats: () => ({
      unlocked: Boolean(ctx && ctx.state === "running"),
      state: ctx ? ctx.state : "uninitialized",
      bgEnabled,
      musicSource: useSynth ? "synth" : "recording",
      bgPlaying: Boolean((bgTimer || (music && !music.paused && music.readyState >= 2)) && bgEnabled && !document.hidden && ctx?.state === "running"),
      bgGain: Number(targetBgGain().toFixed(3)),
      theme: currentTheme(),
      ducked,
      counts: { ...counts },
    }),
  };
})();
