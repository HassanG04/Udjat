/* Udjat sound
   - background music for the whole site: "Ancient Ambient" by SamuelFJohanns (Pixabay), file: ancient-ambient.mp3
   - a soft sand whoosh when the golden sand forms a title on the landing film, and when it blows away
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
