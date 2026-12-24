/* Copyright (c) 2026 Udjat contributors. All rights reserved. */
/* Top bar pattern: a row of gilded hieroglyphs between two gold lines, on a transparent background.
   Drawn on a canvas with the site's hieroglyph font and given to the CSS as --band. */
(function () {
  "use strict";
  var GLYPHS = Array.from("𓀀𓅓𓂋𓇋𓈖𓊪𓋹𓏏𓆑𓃀𓅱𓂀𓎛𓇳𓄿𓊃𓍿𓆣𓉐𓐍𓈎𓌳𓁐𓃒𓆓𓅃𓂝𓍯𓊹𓇯𓆄𓃭𓌂𓋴𓈗");
  var FONT = '"Noto Sans Egyptian Hieroglyphs", "Segoe UI Historic", sans-serif';

  function rand(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

  function draw() {
    var W = 720, H = 80, dpr = Math.min(window.devicePixelRatio || 1, 2), rnd = rand(5);
    var c = document.createElement("canvas"); c.width = W * dpr; c.height = H * dpr;
    var g = c.getContext("2d"); g.scale(dpr, dpr);

    // no background: only the gold lines and hieroglyphs are drawn, the bar keeps its own colour

    // gold lines along the top and bottom
    function rule(y) {
      var lg = g.createLinearGradient(0, y - 2, 0, y + 2);
      lg.addColorStop(0, "#7E5E14"); lg.addColorStop(.5, "#F6DC8A"); lg.addColorStop(1, "#8C6A18");
      g.fillStyle = lg; g.fillRect(0, y - 2, W, 4);
    }
    g.globalAlpha = .55;                 // keep the pattern soft behind the logo and tabs
    rule(3); rule(H - 3);
    g.globalAlpha = .32;

    // one row of carved, gilded hieroglyphs
    var size = 40, mid = H / 2 + 2;
    g.font = size + "px " + FONT; g.textBaseline = "middle";
    var x0 = 6;
    while (true) {
      var ch = GLYPHS[Math.floor(rnd() * GLYPHS.length)], w = g.measureText(ch).width || size;
      if (x0 + w > W - 4) break;
      var gold = g.createLinearGradient(0, mid - size / 2, 0, mid + size / 2);
      gold.addColorStop(0, "#FFF1B0"); gold.addColorStop(.4, "#E2B740"); gold.addColorStop(.7, "#A9801F"); gold.addColorStop(1, "#F2CF63");
      g.fillStyle = "rgba(0,0,0,.6)"; g.fillText(ch, x0 + 1.2, mid + 1.6);       // carved shadow
      g.fillStyle = gold; g.fillText(ch, x0, mid);                               // gold leaf
      x0 += w + 7 + rnd() * 5;
    }
    document.documentElement.style.setProperty("--band", 'url("' + c.toDataURL("image/png") + '")');
  }

  // light-gold rows of hieroglyphs with gold lines between them, for the chat window's background
  function drawRows(name, glyph, line, seed) {
    var W = 480, ROW = 64, H = ROW * 3, size = 30, dpr = Math.min(window.devicePixelRatio || 1, 2), rnd = rand(seed);
    var c = document.createElement("canvas"); c.width = W * dpr; c.height = H * dpr;
    var g = c.getContext("2d"); g.scale(dpr, dpr);
    g.font = size + "px " + FONT; g.textBaseline = "middle";
    for (var row = 0; row < 3; row++) {
      var top = row * ROW, mid = top + ROW / 2 + 2;
      g.fillStyle = line; g.fillRect(0, top, W, 1.5);
      var x = 4;
      while (true) {
        var ch = GLYPHS[Math.floor(rnd() * GLYPHS.length)], w = g.measureText(ch).width || size;
        if (x + w > W - 2) break;
        g.fillStyle = glyph; g.fillText(ch, x, mid);
        x += w + 6 + rnd() * 4;
      }
    }
    document.documentElement.style.setProperty(name, 'url("' + c.toDataURL("image/png") + '")');
  }

  function drawAll() {
    draw();
    drawRows("--rows-light", "rgba(212,175,55,.15)", "rgba(212,175,55,.25)", 9);   // chat window
    drawRows("--rows-page", "rgba(150,112,40,.15)", "rgba(196,154,46,.3)", 4);     // page background: bronze-gold glyphs, gold lines
    drawRows("--rows-nile", "rgba(236,196,92,.17)", "rgba(222,184,70,.38)", 12);  // the Nile section: gold on the dark background
    // brighter copies of the same rows (same seed, so they line up exactly): shown only where the moving light falls
    drawRows("--rows-page-glow", "rgba(200,158,52,.26)", "rgba(226,190,90,.42)", 4);
    drawRows("--rows-light-glow", "rgba(255,226,140,.22)", "rgba(255,230,150,.36)", 9);
    drawRows("--rows-nile-glow", "rgba(255,228,140,.3)", "rgba(255,232,150,.5)", 12);
  }
  drawAll();
  // this runs in <head> before the font stylesheet, so redraw once the hieroglyph font has arrived
  window.addEventListener("load", function () {
    if (!document.fonts || !document.fonts.load) return;
    document.fonts.load('40px "Noto Sans Egyptian Hieroglyphs"', GLYPHS.join("")).then(function (f) { if (f && f.length) drawAll(); }, function () {});
  });

  // pressing any button throws up a little burst of sand
  var SAND = ["#E9CF95", "#D8B46A", "#C89B4E", "#F3E0B0", "#B98A3E"];
  var TABS = '.tab, .tabs, .chip, .adv-chip, .budget-chips, .wz-dots, .nav, [role="tab"], [role="tablist"]';
  var BUTTONS = 'button, .btn, .top-cta, .nav-cta, .chat-fab, [role="button"], input[type="submit"], input[type="button"]';
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(BUTTONS);
    if (b && b.closest(TABS)) return;   // no sand on tabs and filter chips
    if (!b || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    var x = e.clientX, y = e.clientY;
    if (!x && !y) { var r = b.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }   // keyboard press
    for (var i = 0; i < 22; i++) {
      var d = document.createElement("span"), size = 2 + Math.random() * 3.5;
      d.className = "sand-grain";
      d.style.cssText = "left:" + (x - size / 2) + "px;top:" + (y - size / 2) + "px;width:" + size + "px;height:" + size + "px;background:" + SAND[i % SAND.length];
      document.body.appendChild(d);
      var a = -Math.PI / 2 + (Math.random() - .5) * Math.PI * 1.3, v = 30 + Math.random() * 60;
      var dx = Math.cos(a) * v, dy = Math.sin(a) * v, fall = 50 + Math.random() * 60;
      var anim = d.animate([
        { transform: "translate(0,0)", opacity: 1 },
        { transform: "translate(" + dx * .8 + "px," + dy * .8 + "px)", opacity: 1, offset: .35 },
        { transform: "translate(" + dx * 1.2 + "px," + (dy + fall) + "px)", opacity: 0 }
      ], { duration: 650 + Math.random() * 500, easing: "cubic-bezier(.2,.6,.4,1)" });
      anim.onfinish = (function (el) { return function () { el.remove(); }; })(d);
    }
  }, true);
})();
