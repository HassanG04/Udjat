/* Golden hieroglyph frame around the edges of the site.
   Draws one engraved column of gilded hieroglyphs on a canvas (using the
   site's Noto Sans Egyptian Hieroglyphs font) and repeats it down both sides. */
(function () {
  "use strict";
  var GLYPHS = "𓀀𓅓𓂋𓇋𓈖𓊪𓋹𓏏𓆑𓃀𓅱𓂀𓎛𓇳𓄿𓊃𓍿𓆣𓉐𓐍𓈎𓌳𓁐𓃒";
  var FONT = '"Noto Sans Egyptian Hieroglyphs", "Segoe UI Historic", sans-serif';

  function build() {
    var frame = document.createElement("div");
    frame.className = "site-frame";
    frame.setAttribute("aria-hidden", "true");
    frame.innerHTML =
      '<div class="sf-strip sf-left"></div><div class="sf-strip sf-right"></div>' +
      '<span class="sf-corner tl"></span><span class="sf-corner tr"></span>' +
      '<span class="sf-corner bl"></span><span class="sf-corner br"></span>';
    document.body.appendChild(frame);
    paint();
  }

  function tile(width) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var chars = Array.from(GLYPHS);
    var size = Math.round(width * 0.62), step = Math.round(size * 1.45);
    var w = width * dpr, h = step * chars.length * dpr;
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    var g = c.getContext("2d");
    g.scale(dpr, dpr);
    var H = step * chars.length;

    // dark carved stone
    var stone = g.createLinearGradient(0, 0, width, 0);
    stone.addColorStop(0, "#0b0a08"); stone.addColorStop(.5, "#1a1712"); stone.addColorStop(1, "#0b0a08");
    g.fillStyle = stone; g.fillRect(0, 0, width, H);
    for (var i = 0; i < width * H / 6; i++) { // grain
      g.fillStyle = "rgba(255,240,200," + (Math.random() * .035) + ")";
      g.fillRect(Math.random() * width, Math.random() * H, 1, 1);
    }

    g.font = size + "px " + FONT;
    g.textAlign = "center"; g.textBaseline = "middle";
    chars.forEach(function (ch, k) {
      var x = width / 2, y = step * k + step / 2;
      var gold = g.createLinearGradient(0, y - size / 2, 0, y + size / 2);
      gold.addColorStop(0, "#fff2b8"); gold.addColorStop(.35, "#e3b94a");
      gold.addColorStop(.65, "#a87c1c"); gold.addColorStop(1, "#f0cf6a");
      g.fillStyle = "rgba(0,0,0,.85)"; g.fillText(ch, x + 1, y + 1.5);       // carved shadow
      g.fillStyle = "rgba(255,248,215,.55)"; g.fillText(ch, x - .5, y - .7); // top highlight
      g.fillStyle = gold; g.fillText(ch, x, y);                             // gold leaf
    });
    return { url: c.toDataURL("image/png"), h: H };
  }

  function paint() {
    var strip = document.querySelector(".site-frame .sf-strip");
    if (!strip) return;
    var width = Math.round(strip.getBoundingClientRect().width) || 30;
    var t = tile(width);
    var root = document.documentElement.style;
    root.setProperty("--sf-tile", 'url("' + t.url + '")');
    root.setProperty("--sf-tile-h", t.h + "px");
  }

  function start() {
    build();
    if (document.fonts && document.fonts.load) {
      document.fonts.load('24px "Noto Sans Egyptian Hieroglyphs"', GLYPHS).then(paint, paint);
    }
    var last = 0, timer;
    window.addEventListener("resize", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var s = document.querySelector(".site-frame .sf-strip");
        var w = s ? Math.round(s.getBoundingClientRect().width) : 0;
        if (w && w !== last) { last = w; paint(); }
      }, 200);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
