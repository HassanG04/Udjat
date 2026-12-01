/* Lapis, turquoise and gold patterns for the whole site.
   Draws three images on canvases and hands them to the CSS as variables:
   --pat-rows    rows of gilded hieroglyphs on lapis stone, split by gold lines
   --pat-faint   the same rows, very faint, for the page background
   --pat-mosaic  turquoise glass mosaic with gold tiles
   --pat-sun     a mosaic with gold tiles radiating from a sun in the corner */
(function () {
  "use strict";
  var GLYPHS = Array.from("𓀀𓅓𓂋𓇋𓈖𓊪𓋹𓏏𓆑𓃀𓅱𓂀𓎛𓇳𓄿𓊃𓍿𓆣𓉐𓐍𓈎𓌳𓁐𓃒𓆓𓅃𓂝𓍯𓊹𓇯𓏤𓆄𓃭𓌂𓋴𓈗");
  var FONT = '"Noto Sans Egyptian Hieroglyphs", "Segoe UI Historic", sans-serif';
  var root = document.documentElement.style;
  var DPR = Math.min(window.devicePixelRatio || 1, 2);

  function seeded(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function canvas(w, h) {
    var c = document.createElement("canvas"); c.width = w * DPR; c.height = h * DPR;
    var g = c.getContext("2d"); g.scale(DPR, DPR); return { c: c, g: g };
  }
  function set(name, c) { root.setProperty(name, 'url("' + c.toDataURL("image/png") + '")'); }
  function goldFill(g, y, size) {
    var gr = g.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    gr.addColorStop(0, "#FFF1B0"); gr.addColorStop(.4, "#E2B740"); gr.addColorStop(.7, "#A9801F"); gr.addColorStop(1, "#F2CF63");
    return gr;
  }

  // rows of hieroglyphs (tile: 480 x 216, three rows)
  function rows(faint) {
    var W = 480, ROW = 72, H = ROW * 3, size = 34, rnd = seeded(faint ? 7 : 3);
    var t = canvas(W, H), g = t.g;
    if (!faint) {
      g.fillStyle = "#1C4F86"; g.fillRect(0, 0, W, H);
      for (var i = 0; i < 260; i++) { // mottled lapis
        var x = rnd() * W, y = rnd() * H, r = 6 + rnd() * 26;
        var m = g.createRadialGradient(x, y, 0, x, y, r);
        var tone = rnd() < .5 ? "20,60,110" : "52,118,168";
        m.addColorStop(0, "rgba(" + tone + "," + (.25 + rnd() * .3) + ")"); m.addColorStop(1, "rgba(" + tone + ",0)");
        g.fillStyle = m; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (var k = 0; k < W * H / 10; k++) { g.fillStyle = "rgba(255,255,255," + rnd() * .04 + ")"; g.fillRect(rnd() * W, rnd() * H, 1, 1); }
    }
    g.font = size + "px " + FONT; g.textBaseline = "middle"; g.textAlign = "left";
    for (var row = 0; row < 3; row++) {
      var top = row * ROW, mid = top + ROW / 2 + 3;
      // gold rule between rows
      var lineY = top + 1.5;
      if (faint) { g.fillStyle = "rgba(212,175,55,.38)"; g.fillRect(0, lineY - 1, W, 2); }
      else {
        var lg = g.createLinearGradient(0, lineY - 2, 0, lineY + 2);
        lg.addColorStop(0, "#7E5E14"); lg.addColorStop(.5, "#F6DC8A"); lg.addColorStop(1, "#8C6A18");
        g.fillStyle = lg; g.fillRect(0, lineY - 2, W, 4);
      }
      var x = 4;
      while (x < W - 10) {
        var ch = GLYPHS[Math.floor(rnd() * GLYPHS.length)], w = g.measureText(ch).width || size;
        if (x + w > W - 2) break;
        if (faint) { g.fillStyle = "rgba(160,125,30,.24)"; g.fillText(ch, x, mid); }
        else {
          g.fillStyle = "rgba(4,20,40,.75)"; g.fillText(ch, x + 1.2, mid + 1.6);   // carved shadow
          g.fillStyle = "rgba(140,190,230,.35)"; g.fillText(ch, x - .8, mid - .8); // stone lip
          g.fillStyle = goldFill(g, mid, size); g.fillText(ch, x, mid);           // gold leaf
        }
        x += w + 6 + rnd() * 4;
      }
    }
    return t.c;
  }

  // glass mosaic (tile: 240 x 240)
  var TEAL = ["#0E5E73", "#13758A", "#1B8FA0", "#2AA7B4", "#3FBFC4", "#0B4A66", "#1D6F9C", "#5CC9C6", "#14505F", "#2E8CB8"];
  var GOLD = ["#E9C459", "#D4AF37", "#F3DA86", "#B98E22", "#FFF0B5"];
  function tileAt(g, x, y, w, h, colour, rnd) {
    g.fillStyle = colour; g.fillRect(x, y, w, h);
    var sh = g.createLinearGradient(x, y, x + w, y + h);           // glassy sheen
    sh.addColorStop(0, "rgba(255,255,255," + (.18 + rnd() * .22) + ")"); sh.addColorStop(.5, "rgba(255,255,255,0)"); sh.addColorStop(1, "rgba(0,0,0,.18)");
    g.fillStyle = sh; g.fillRect(x, y, w, h);
  }
  function mosaic() {
    var S = 240, t = canvas(S, S), g = t.g, rnd = seeded(11), cell = 15;
    g.fillStyle = "#0A2C3A"; g.fillRect(0, 0, S, S);              // grout
    for (var y = 0; y < S; y += cell) for (var x = 0; x < S; x += cell) {
      var gold = rnd() < .08, j = 1.5 + rnd() * 1.5;
      var w = cell - j - (rnd() < .3 ? 3 : 0), h = cell - j - (rnd() < .3 ? 3 : 0);
      tileAt(g, x + j / 2, y + j / 2, w, h, gold ? GOLD[Math.floor(rnd() * GOLD.length)] : TEAL[Math.floor(rnd() * TEAL.length)], rnd);
    }
    return t.c;
  }
  function sun() {
    var W = 1200, H = 520, t = canvas(W, H), g = t.g, rnd = seeded(23);
    var cx = W * .92, cy = H * .12, maxD = Math.hypot(W, H);
    g.fillStyle = "#0A2C3A"; g.fillRect(0, 0, W, H);
    // tiles laid in rings around the sun, so they radiate like a real mosaic
    for (var rad = 70; rad < maxD; rad += 15) {
      var n = Math.ceil(2 * Math.PI * rad / 15);
      for (var i = 0; i < n; i++) {
        var a = (i + rnd() * .3) / n * 2 * Math.PI, x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
        if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
        var near = Math.max(0, 1 - rad / 650), ray = Math.pow(Math.max(0, Math.cos(a * 9)), 6) * .5;
        var gold = rnd() < near * .85 + ray * (1 - rad / maxD) + .04;
        var c = gold ? GOLD[Math.floor(rnd() * GOLD.length)] : TEAL[Math.floor(rnd() * TEAL.length)];
        var s = 10 + rnd() * 4;
        g.save(); g.translate(x, y); g.rotate(a + (rnd() - .5) * .3);
        tileAt(g, -s / 2, -s / 2, s * (gold && rnd() < .4 ? 1.8 : 1), s, c, rnd);
        g.restore();
      }
    }
    var glow = g.createRadialGradient(cx, cy, 0, cx, cy, 520);             // warm light from the sun
    glow.addColorStop(0, "rgba(255,226,140,.55)"); glow.addColorStop(.35, "rgba(240,190,80,.18)"); glow.addColorStop(1, "rgba(240,190,80,0)");
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    for (var d = 0; d < 7; d++) {                                          // hammered-gold discs of the sun
      var dx = cx + (rnd() - .5) * 170, dy = cy + (rnd() - .3) * 120, dr = 32 + rnd() * 26;
      var dg = g.createRadialGradient(dx - dr * .3, dy - dr * .3, 2, dx, dy, dr);
      dg.addColorStop(0, "#FFF4C4"); dg.addColorStop(.6, "#D9B13F"); dg.addColorStop(1, "#8E6A17");
      g.fillStyle = dg; g.beginPath(); g.arc(dx, dy, dr, 0, Math.PI * 2); g.fill();
    }
    return t.c;
  }

  set("--pat-mosaic", mosaic());
  set("--pat-sun", sun());
  function glyphs() { set("--pat-rows", rows(false)); set("--pat-faint", rows(true)); }
  glyphs();                                            // draw now, redraw once the hieroglyph font arrives
  // this script runs in <head>, before the font stylesheet is read, so ask for the font once the page has loaded
  window.addEventListener("load", function () {
    if (!document.fonts || !document.fonts.load) return;
    document.fonts.load('34px "Noto Sans Egyptian Hieroglyphs"', GLYPHS.join("")).then(function (faces) {
      if (faces && faces.length) glyphs();
    }, function () {});
  });
})();
