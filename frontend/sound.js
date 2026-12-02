/* Udjat sound
   - background music for the whole site: "Ancient Ambient" by SamuelFJohanns (Pixabay), file: ancient-ambient.mp3
   - a soft sand whoosh when the golden sand forms a title on the landing film, and when it blows away
   - a felt piano note for buttons: on press, and softer when the mouse moves onto them (tabs, chips and the weather day tiles stay silent)
   - weather sounds on the weather cards: softly for today's weather when a card appears, and for each day you point at or press
   Browsers only allow sound after the visitor clicks or presses a key, so the music starts then, fading in gently.
   The speaker button in the top bar turns all sound on or off; the choice is remembered. */
(function () {
  "use strict";
  var KEY = "udjat-sound";
  var MUSIC_SRC = "ancient-ambient.mp3";
  var MUSIC_VOLUME = 0.22;            // quiet, so it stays in the background
  var on = true;
  try { on = localStorage.getItem(KEY) !== "off"; } catch (e) { /* storage blocked: sound stays on */ }
  var ctx = null, master = null, noise = null, music = null, fadeTimer = 0, ducked = false;

  /* ---------- background music */
  function getMusic() {
    if (music) return music;
    music = new Audio();
    music.src = MUSIC_SRC;
    music.loop = true;
    music.preload = "auto";
    music.volume = 0;
    music.addEventListener("error", function () { music = null; });   // no file yet: the site stays silent
    return music;
  }
  function fadeTo(target, ms, then) {
    var m = music; if (!m) return;
    clearInterval(fadeTimer);
    var start = m.volume, steps = Math.max(1, Math.round(ms / 50)), i = 0;
    fadeTimer = setInterval(function () {
      i++;
      m.volume = Math.max(0, Math.min(1, start + (target - start) * (i / steps)));
      if (i >= steps) { clearInterval(fadeTimer); if (then) then(); }
    }, 50);
  }
  function playMusic() {
    if (!on || document.hidden) return;
    var m = getMusic(); if (!m) return;
    var p = m.play();
    if (p && p.catch) p.catch(function () { /* not allowed yet: tried again on the next click */ });
    fadeTo(ducked ? MUSIC_VOLUME * 0.3 : MUSIC_VOLUME, 2500);
  }
  function stopMusic() {
    if (!music) return;
    fadeTo(0, 600, function () { if (music) music.pause(); });
  }
  // pause in a background tab, carry on when the visitor comes back
  document.addEventListener("visibilitychange", function () { if (document.hidden) stopMusic(); else if (started) playMusic(); });
  // softer music while a pharaoh is speaking
  setInterval(function () {
    var speaking = !!(window.speechSynthesis && speechSynthesis.speaking);
    if (speaking !== ducked && music && !music.paused) { ducked = speaking; fadeTo(speaking ? MUSIC_VOLUME * 0.3 : MUSIC_VOLUME, 500); }
  }, 400);

  /* ---------- sand whoosh */
  var started = false;
  function unlock() {
    if (!started) { started = true; playMusic(); }
    else if (on && music && music.paused && !document.hidden) playMusic();
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);          // 2 s of white noise, reused
    var d = noise.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  var reduced = function () { return window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; };
  function sand(phase, seconds) {
    if (!on || !ctx || ctx.state !== "running" || reduced() || document.hidden) return;
    var t = ctx.currentTime, dur = Math.max(0.6, seconds || 1.2) + 0.3;
    var src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
    var bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 0.9;
    var hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 300;
    var g = ctx.createGain();
    if (phase === "form") { bp.frequency.setValueAtTime(700, t); bp.frequency.exponentialRampToValueAtTime(2600, t + dur); }
    else { bp.frequency.setValueAtTime(2600, t); bp.frequency.exponentialRampToValueAtTime(500, t + dur); }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp); hp.connect(bp); bp.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.05);
  }
  /* ---------- felt piano for buttons: a soft note when a button is pressed, a quieter one when the mouse moves onto it.
     Each note comes from a calm five-note scale, so several buttons in a row sound like a small melody. */
  var SCALE = [261.63, 293.66, 329.63, 392.0, 440.0], noteIdx = 0, verb = null, lastHover = null, lastHoverAt = 0;
  function reverb() {
    if (verb || !ctx) return verb;
    var c = ctx.createConvolver(), len = Math.round(ctx.sampleRate * 1.6), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) { var d = ir.getChannelData(ch); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    c.buffer = ir; verb = ctx.createGain(); verb.gain.value = 0.25; c.connect(verb); verb.connect(ctx.destination); verb.input = c;
    return verb;
  }
  function felt(level) {
    if (!on || !ctx || ctx.state !== "running") return;
    var t = ctx.currentTime + 0.005, f = SCALE[noteIdx++ % SCALE.length], out = ctx.createGain(), r = reverb();
    out.gain.value = level; out.connect(master); if (r) out.connect(r.input);
    [[1, 0.06, 0.9], [2, 0.015, 0.5], [3, 0.004, 0.3]].forEach(function (p) {
      var o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = "sine"; o.frequency.value = f * p[0]; lp.type = "lowpass"; lp.frequency.value = 1400;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(p[1], t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012 + p[2]);
      o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + p[2] + 0.06);
    });
  }
  var BUTTONS = 'button, .btn, .top-cta, .nav-cta, .chat-fab, [role="button"], input[type="submit"], input[type="button"]';
  var SILENT = '.tab, .tabs, .chip, .adv-chip, .budget-chips, .wz-dots, .nav, .wx-day, [role="tab"], .sound-toggle';
  var buttonOf = function (el) { var b = el && el.closest && el.closest(BUTTONS); return b && !b.closest(SILENT) ? b : null; };
  document.addEventListener("click", function (e) { if (buttonOf(e.target)) felt(1); }, true);
  document.addEventListener("pointerover", function (e) {
    if (e.pointerType && e.pointerType !== "mouse") return;            // touch screens: no hover sound
    var b = buttonOf(e.target);
    if (!b) { lastHover = null; return; }
    if (b === lastHover || Date.now() - lastHoverAt < 90) return;      // once per button, never a rapid stream
    lastHover = b; lastHoverAt = Date.now();
    felt(0.45);
  }, true);

  /* ---------- weather sounds (about 3 seconds each) */
  var wxBus = null, wxLastQuiet = 0, wxDuckTimer = 0;
  function bed(bus, t, dur, filters, lvl, lfoRate, lfoDepth) {
    var s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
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
    var s = ctx.createBufferSource(), l = fl("lowpass", 160), g = ctx.createGain(); s.buffer = noise;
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
    if (!on || !ctx || ctx.state !== "running" || document.hidden) return;
    if (quiet) { if (Date.now() - wxLastQuiet < 20000) return; wxLastQuiet = Date.now(); }   // the "card appeared" sound at most every 20 s
    var play = WX[kind === "clear" && hot ? "hot" : kind] || WX.partly;
    var t = ctx.currentTime + 0.03, dur = kind === "storm" ? 4.2 : 3.2;
    if (wxBus) { var old = wxBus; old.gain.cancelScheduledValues(t); old.gain.setTargetAtTime(0, t, 0.12); }   // crossfade from the previous day
    var bus = wxBus = ctx.createGain(), peak = quiet ? 0.5 : 1;
    bus.gain.setValueAtTime(0.0001, t); bus.gain.exponentialRampToValueAtTime(peak, t + 0.4);
    bus.gain.setValueAtTime(peak, t + dur - 0.8); bus.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    bus.connect(master);
    play(bus, t, dur);
    if (music && !music.paused) {                                                                  // music steps back while the weather plays
      clearTimeout(wxDuckTimer); fadeTo(MUSIC_VOLUME * 0.4, 300);
      wxDuckTimer = setTimeout(function () { if (music && !music.paused) fadeTo(ducked ? MUSIC_VOLUME * 0.3 : MUSIC_VOLUME, 900); }, dur * 1000);
    }
  }
  window.addEventListener("udjat:weather", function (e) { var d = e.detail || {}; weather(d.kind, d.hot, d.quiet); });

  document.addEventListener("pointerdown", unlock, true);
  document.addEventListener("keydown", unlock, true);
  window.addEventListener("udjat:sand", function (e) { sand(e.detail && e.detail.phase, e.detail && e.detail.seconds); });

  /* ---------- the speaker button in the top bar */
  function paint(btn) {
    btn.setAttribute("aria-pressed", String(on));
    btn.setAttribute("aria-label", on ? "Turn sound off" : "Turn sound on");
    btn.title = on ? "Sound on" : "Sound off";
    btn.classList.toggle("off", !on);
  }
  function wire() {
    var btn = document.getElementById("sound-toggle");
    if (!btn) return;
    paint(btn);
    btn.addEventListener("click", function () {
      on = !on;
      try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (e) { /* not remembered */ }
      paint(btn);
      if (on) { started = true; playMusic(); } else stopMusic();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
})();
