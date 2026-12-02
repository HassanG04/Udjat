/* Udjat sound: soft sounds made in the browser (no audio files).
   - a sand whoosh when the golden sand forms a title on the landing film, and when it blows away
   - a soft gold tap when a button is pressed (a lighter tick for tabs and chips)
   Browsers only allow sound after the visitor has clicked or pressed a key, so nothing plays before that.
   The speaker button in the top bar turns sound on or off; the choice is remembered. */
(function () {
  "use strict";
  var KEY = "udjat-sound";
  var on = true;
  try { on = localStorage.getItem(KEY) !== "off"; } catch (e) { /* storage blocked: sound stays on */ }
  var ctx = null, master = null, noise = null;

  function unlock() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);          // 2 s of white noise, reused
    var d = noise.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  var ready = function () { return on && ctx && ctx.state === "running"; };
  var reduced = function () { return window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; };

  // sand: filtered noise that swells and moves in pitch, with a soft chime when the title has formed
  function sand(phase, seconds) {
    if (!ready() || reduced() || document.hidden) return;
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
    if (phase === "form") chime(t + dur * 0.85, 0.03);
  }
  // a soft, bell-like gold note
  function chime(at, level) {
    [1318.5, 1975.5].forEach(function (f, i) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(level / (i + 1), at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
      o.connect(g); g.connect(master); o.start(at); o.stop(at + 0.95);
    });
  }
  // button tap: a short warm note with a tiny click of noise
  function tap(light) {
    if (!ready()) return;
    var t = ctx.currentTime;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(light ? 1100 : 880, t);
    o.frequency.exponentialRampToValueAtTime(light ? 900 : 620, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(light ? 0.035 : 0.06, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (light ? 0.1 : 0.18));
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.2);
    var n = ctx.createBufferSource(), ng = ctx.createGain(), hp = ctx.createBiquadFilter();
    n.buffer = noise; hp.type = "highpass"; hp.frequency.value = 3000;
    ng.gain.setValueAtTime(light ? 0.015 : 0.025, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    n.connect(hp); hp.connect(ng); ng.connect(master); n.start(t); n.stop(t + 0.04);
  }

  var BUTTONS = 'button, .btn, .top-cta, .nav-cta, .chat-fab, [role="button"], input[type="submit"], input[type="button"], .nav a';
  var LIGHT = '.tab, .chip, .adv-chip, .wz-dots button, .nav a, [role="tab"]';
  document.addEventListener("pointerdown", unlock, true);
  document.addEventListener("keydown", unlock, true);
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(BUTTONS);
    if (!b || b.classList.contains("sound-toggle")) return;
    tap(!!b.closest(LIGHT));
  }, true);
  window.addEventListener("udjat:sand", function (e) { sand(e.detail && e.detail.phase, e.detail && e.detail.seconds); });

  // the speaker button in the top bar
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
      unlock();
      if (on) setTimeout(function () { tap(false); }, 30);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
})();
