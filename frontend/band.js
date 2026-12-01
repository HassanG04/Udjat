/* Top bar pattern: a lapis-blue band of gilded hieroglyphs between two gold lines.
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

    // mottled lapis stone
    g.fillStyle = "#2A6496"; g.fillRect(0, 0, W, H);
    for (var i = 0; i < 160; i++) {
      var x = rnd() * W, y = rnd() * H, r = 6 + rnd() * 24, tone = rnd() < .5 ? "18,62,110" : "70,140,190";
      var m = g.createRadialGradient(x, y, 0, x, y, r);
      m.addColorStop(0, "rgba(" + tone + "," + (.25 + rnd() * .3) + ")"); m.addColorStop(1, "rgba(" + tone + ",0)");
      g.fillStyle = m; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (var k = 0; k < W * H / 8; k++) { g.fillStyle = "rgba(255,255,255," + rnd() * .05 + ")"; g.fillRect(rnd() * W, rnd() * H, 1, 1); }

    // gold lines along the top and bottom
    function rule(y) {
      var lg = g.createLinearGradient(0, y - 2, 0, y + 2);
      lg.addColorStop(0, "#7E5E14"); lg.addColorStop(.5, "#F6DC8A"); lg.addColorStop(1, "#8C6A18");
      g.fillStyle = lg; g.fillRect(0, y - 2, W, 4);
    }
    rule(3); rule(H - 3);

    // one row of carved, gilded hieroglyphs
    var size = 40, mid = H / 2 + 2;
    g.font = size + "px " + FONT; g.textBaseline = "middle";
    var x0 = 6;
    while (true) {
      var ch = GLYPHS[Math.floor(rnd() * GLYPHS.length)], w = g.measureText(ch).width || size;
      if (x0 + w > W - 4) break;
      var gold = g.createLinearGradient(0, mid - size / 2, 0, mid + size / 2);
      gold.addColorStop(0, "#FFF1B0"); gold.addColorStop(.4, "#E2B740"); gold.addColorStop(.7, "#A9801F"); gold.addColorStop(1, "#F2CF63");
      g.fillStyle = "rgba(6,24,48,.75)"; g.fillText(ch, x0 + 1.3, mid + 1.7);    // carved shadow
      g.fillStyle = "rgba(150,200,240,.35)"; g.fillText(ch, x0 - .8, mid - .8);  // stone lip
      g.fillStyle = gold; g.fillText(ch, x0, mid);                               // gold leaf
      x0 += w + 7 + rnd() * 5;
    }
    document.documentElement.style.setProperty("--band", 'url("' + c.toDataURL("image/png") + '")');
  }

  draw();
  // this runs in <head> before the font stylesheet, so redraw once the hieroglyph font has arrived
  window.addEventListener("load", function () {
    if (!document.fonts || !document.fonts.load) return;
    document.fonts.load('40px "Noto Sans Egyptian Hieroglyphs"', GLYPHS.join("")).then(function (f) { if (f && f.length) draw(); }, function () {});
  });
})();
