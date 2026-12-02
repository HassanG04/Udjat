/* Udjat video hero
   The Egypt film plays full screen. At each place, golden sand drifts in, forms the place's name,
   holds, then blows away. Everything is drawn from video.currentTime, so pausing, seeking and
   looping always stay in sync. */
(() => {
  /* ================================================================== editable timeline
     start: when the sand starts forming the title (seconds into egypt_video.mp4)
     end:   when the last grain has blown away (just before the next title)
     quote: the line in the small card at the bottom left (changes with each title)       */
  const TIMELINE = [
    { logo: true, en: "Udjat", ar: "أوجات", start: 0.3, end: 6.9,
      quote: { en: "Your guide to Egypt's museums and temples.", ar: "دليلك إلى متاحف مصر ومعابدها." } },
    { en: "The Pyramids", ar: "الأهرامات", start: 7, end: 18.9,
      quote: { en: "Plan your trip, with hotels close to every site.", ar: "خطط لرحلتك مع فنادق قريبة من كل موقع." } },
    { en: "The Sphinx", ar: "أبو الهول", start: 19, end: 30.9,
      quote: { en: "Ask Udjat anything, any time of day.", ar: "اسأل أوجات أي شيء، في أي وقت." } },
    { en: "The Valley of the Kings", ar: "وادي الملوك", start: 31, end: 37.9,
      quote: { en: "Meet the kings and queens behind the treasures.", ar: "تعرّف على الملوك والملكات أصحاب الكنوز." } },
    { en: "Karnak", ar: "الكرنك", start: 38, end: 49.9,
      quote: { en: "Explore the artifacts of every temple.", ar: "استكشف قطع كل معبد." } },
    { en: "Abu Simbel", ar: "أبو سمبل", start: 50, end: 65.7,          // the video ends at 65.9 s, then loops
      quote: { en: "From Giza to Abu Simbel, one journey, one guide.", ar: "من الجيزة إلى أبو سمبل: رحلة واحدة ودليل واحد." } },
  ];
  const DURATION = 65.88;
  const FORM = 1.2;          // seconds for the sand to build a title
  const BLOW = 1.3;          // seconds for it to blow away
  const TITLE_Y = 0.42;      // the title's centre, as a share of the hero's height
  const COLOURS = ["#F4E9D7", "#E6C35C", "#D4AF37", "#A9864F"];   // bright gold to old gold
  const EYE = "\u{13080}";

  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const smooth = (a, b, x) => { const u = clamp01((x - a) / (b - a)); return u * u * (3 - 2 * u); };
  function seeded(n) {                       // same grains every time, so seeking looks identical
    let s = n * 2654435761 >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function mount(root, { lang = "en" } = {}) {
    const ar = lang === "ar";
    const video = root.querySelector("video");
    const canvas = root.querySelector(".sand");
    const ctx = canvas.getContext("2d");
    const still = root.querySelector(".still-title");
    const service = root.querySelector(".service");
    const serviceText = service.querySelector("p");
    const actions = root.querySelector(".hero-actions");
    const reduce = false;   // the sand titles always animate, on every device and setting
    const saveData = false;   // the film plays even when the device is set to save data (the phone copy is only ~2 MB)
    const titleFont = ar ? '"Cairo", "Segoe UI", sans-serif' : '"Cormorant Garamond", Georgia, serif';
    const eyeFamily = '"Noto Sans Egyptian Hieroglyphs", "Segoe UI Historic", sans-serif';

    let W = 0, H = 0, DPR = 1, entries = [], raf = 0, alive = true, visible = true, userPaused = false;
    let quality = 1;                                          // drops if the device can't keep up
    let fallbackClock = saveData, t0 = performance.now();   // used when the video can't play

    const syncPlay = () => {};
    let frozenAt = null;
    // whenever the film really is playing, the titles follow the film
    video.addEventListener("playing", () => {
      if (fallbackClock && !video.error && root.classList.contains("blocked")) { fallbackClock = false; root.classList.remove("blocked"); syncPlay(); }
    });

    /* three copies of the film, all 720p:
         hq       near-lossless, for computers and tablets on a good connection
         standard a little lighter, for slower connections (and the step down if hq stalls)
         mobile   for phones and slow connections
       If the film keeps stopping to buffer, the page steps down to the next copy at the same moment. */
    const conn = navigator.connection || {};
    // the browser's speed figure is only a rough early guess, so only a clear 2G/3G reading counts;
    // real trouble is caught below by watching for buffering
    const slow = /(^|-)2g$|^3g$/.test(conn.effectiveType || "");
    const phone = Math.min(screen.width || 9999, screen.height || 9999) < 600;   // phones are under 600 px on their short side
    const LADDER = [video.dataset.srcHq, video.dataset.src, video.dataset.srcMobile].filter(Boolean);
    let rung = phone || slow ? LADDER.length - 1 : 0;
    rung = Math.min(rung, LADDER.length - 1);
    video.muted = true; video.defaultMuted = true;            // muted + inline is what lets iOS and Android autoplay
    video.playsInline = true; video.setAttribute("playsinline", ""); video.setAttribute("webkit-playsinline", "");
    video.loop = true;
    video.preload = "auto";
    const noVideo = () => { fallbackClock = true; root.classList.add("no-video"); syncPlay(); };
    // play() returns nothing on old browsers and a promise on new ones; if autoplay is refused
    // (iPhone low-power mode, some Android data savers) the poster stays and the sand titles keep running
    const tryPlay = () => {
      let r;
      try { r = video.play(); } catch { r = null; }
      if (r && r.then) r.then(() => { if (fallbackClock && !video.error) { video.currentTime = clock(); fallbackClock = false; root.classList.remove("blocked"); } syncPlay(); })
        .catch(() => { if (!fallbackClock) { t0 = performance.now() - (video.currentTime || 0) * 1000; fallbackClock = true; root.classList.add("blocked"); } syncPlay(); });
    };
    if (saveData) noVideo();
    else {
      video.addEventListener("error", noVideo);
      video.src = LADDER[rung];
      tryPlay();
      // step down to a lighter copy if this one keeps stalling
      let stallStart = 0, stalled = 0, stalls = 0;
      const stepDown = () => {
        if (rung >= LADDER.length - 1) return;
        const at = video.currentTime;
        rung++; stalled = 0; stalls = 0; stallStart = 0; started = false;
        video.src = LADDER[rung];
        video.addEventListener("loadedmetadata", () => { try { video.currentTime = at; } catch { /* ignore */ } }, { once: true });
        tryPlay();
      };
      let started = false;                                  // the first load isn't a stall
      video.addEventListener("waiting", () => { if (started && !video.seeking && !userPaused) { stallStart = performance.now(); stalls++; } });
      video.addEventListener("playing", () => {
        started = true;
        if (stallStart) { stalled += performance.now() - stallStart; stallStart = 0; }
        if (stalled > 4000 || stalls >= 5) stepDown();
      });
      // a copy that hasn't even started after 6 s is too heavy for this connection
      const startCheck = setTimeout(() => { if (alive && visible && !userPaused && video.readyState < 3 && !fallbackClock) stepDown(); }, 9000);
      video.addEventListener("playing", () => clearTimeout(startCheck), { once: true });
      // if the phone refused to autoplay, the first tap on the hero starts the film
      // a touch or click anywhere on the page counts (iPhones in low-power mode, data savers)
      const unblock = () => { if (alive && root.classList.contains("blocked")) tryPlay(); };
      ["pointerdown", "touchend", "click", "keydown"].forEach((ev) => document.addEventListener(ev, unblock, { passive: true }));
      video.addEventListener("loadedmetadata", () => { placeService(); lastW = -1; });
    }

    /* ---------- the service card: where the video's own labels were (x 0-505, y 520-598 in the 1280x720 film),
       mapped through object-fit: cover; its width follows that band scene by scene */
    // one width per place (the widest band during that place), so the card changes only with the title
    const BLUR = [
      { from: 0,  to: 7,   w: 376 },   // Udjat
      { from: 7,  to: 19,  w: 376 },   // The Pyramids
      { from: 19, to: 31,  w: 502 },   // The Sphinx (covers the smudge and the blue blot)
      { from: 31, to: 38,  w: 502 },   // The Valley of the Kings
      { from: 38, to: 50,  w: 378 },   // Karnak
      { from: 50, to: 999, w: 308 },   // Abu Simbel
    ];
    const BAND_TOP = 520, BAND_BOTTOM = 598;
    let geo = null, lastW = -1;
    function placeService() {
      const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
      const sc = Math.max(W / vw, H / vh), offX = (W - vw * sc) / 2, offY = (H - vh * sc) / 2;
      const fx = vw / 1280, fy = vh / 720;
      const top = offY + BAND_TOP * fy * sc, h = (BAND_BOTTOM - BAND_TOP) * fy * sc;
      geo = { offX, sc: sc * fx };
      service.style.top = Math.round(top) + "px";
      service.style.height = Math.round(h) + "px";
      service.style.setProperty("--fs", Math.max(11, Math.min(19, h * 0.21)).toFixed(1) + "px");
      service.style.setProperty("--eye", Math.max(16, Math.min(28, h * 0.32)).toFixed(1) + "px");
      lastW = -1;
    }
    function widthAt(t) {
      if (!geo) return;
      const b = BLUR.find((x) => t >= x.from && t < x.to) || { w: 0 };
      const minW = W < 760 ? 250 : 300;
      const w = Math.round(Math.min(W - 12, Math.max(minW, geo.offX + b.w * geo.sc + 6)));
      if (w !== lastW) { lastW = w; service.style.width = w + "px"; }
    }

    /* ---------- build the grains for every title */
    function lines(text, maxW, font) {
      ctx.font = font;
      const words = text.split(" "), out = [];
      let cur = "";
      for (const w of words) {
        const next = cur ? cur + " " + w : w;
        if (cur && ctx.measureText(next).width > maxW) { out.push(cur); cur = w; } else cur = next;
      }
      if (cur) out.push(cur);
      return out;
    }

    function build() {
      const r = root.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      // as sharp as the screen allows, within a sensible canvas size (about one 4K screen)
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      if (W * H * DPR * DPR > 8.3e6) DPR = Math.max(1, Math.sqrt(8.3e6 / (W * H)));
      canvas.width = W * DPR; canvas.height = H * DPR;
      canvas.style.width = W + "px"; canvas.style.height = H + "px";
      const small = W < 760;
      const weak = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
      const cap = Math.round((small ? 4200 : 9500) * (weak ? 0.55 : 1) * quality);
      let maxHalf = 0;

      entries = TIMELINE.map((e, idx) => {
        const title = ar ? e.ar : e.en;
        let size = Math.max(40, Math.min(small ? W * 0.12 : W * 0.068, 120));
        let font = `${ar ? "400" : "italic 500"} ${size}px ${titleFont}`;
        const maxW = W * (small ? 0.88 : 0.8);
        let ls = lines(title, maxW, font);
        const widest = Math.max(...ls.map((l) => ctx.measureText(l).width));
        if (widest > maxW) { size *= maxW / widest; font = `${ar ? "400" : "italic 500"} ${size}px ${titleFont}`; ls = lines(title, maxW * 1.01, font); }
        const cy = H * TITLE_Y, cx = W / 2;

        // what to draw: the title's lines, or for the logo the eye next to the word
        let parts;
        if (e.logo) {
          const eyeFont = `400 ${size * 1.05}px ${eyeFamily}`;
          ctx.font = eyeFont; const eyeW = ctx.measureText(EYE).width;
          ctx.font = font; const wordW = ctx.measureText(title).width;
          const gap = size * 0.32, x0 = cx - (eyeW + gap + wordW) / 2;
          const eyeX = x0 + eyeW / 2, wordX = x0 + eyeW + gap + wordW / 2;
          parts = [{ text: EYE, font: eyeFont, x: ar ? 2 * cx - eyeX : eyeX, y: cy }, { text: title, font, x: ar ? 2 * cx - wordX : wordX, y: cy }];
        } else {
          parts = ls.map((l, i) => ({ text: l, font, x: cx, y: cy + (i - (ls.length - 1) / 2) * size * 1.08 }));
          maxHalf = Math.max(maxHalf, (ls.length * size * 1.08) / 2);
        }

        // the finished letters, in gold, drawn once at full resolution
        const boxTop = Math.max(0, Math.floor(cy - size * (ls.length * 0.6 + 0.9)));
        const boxH = Math.min(H, Math.ceil(cy + size * (ls.length * 0.6 + 0.9))) - boxTop;
        const solid = document.createElement("canvas");
        solid.width = W * DPR; solid.height = Math.max(1, boxH * DPR);
        const sc = solid.getContext("2d");
        sc.scale(DPR, DPR); sc.translate(0, -boxTop); sc.textAlign = "center"; sc.textBaseline = "middle"; sc.direction = ar ? "rtl" : "ltr";
        const g = sc.createLinearGradient(0, cy - size * 0.8, 0, cy + size * 0.8 * Math.max(1, ls.length));
        g.addColorStop(0, "#F4E9D7"); g.addColorStop(0.55, "#D4AF37"); g.addColorStop(1, "#80603C");
        sc.fillStyle = g;
        sc.shadowColor = "rgba(0,0,0,.35)"; sc.shadowBlur = 18; sc.shadowOffsetY = 2;
        parts.forEach((q) => { sc.font = q.font; sc.fillText(q.text, q.x, q.y); });

        // sample the letters into grain targets
        const m = document.createElement("canvas");
        m.width = W; m.height = H;
        const mc = m.getContext("2d", { willReadFrequently: true });
        mc.textAlign = "center"; mc.textBaseline = "middle"; mc.direction = ar ? "rtl" : "ltr"; mc.fillStyle = "#fff";
        parts.forEach((q) => { mc.font = q.font; mc.fillText(q.text, q.x, q.y); });
        const top = Math.max(0, Math.floor(cy - size * 2)), bottom = Math.min(H, Math.ceil(cy + size * 2));
        const data = mc.getImageData(0, top, W, bottom - top).data;
        const pts = [];
        const rand = seeded(idx + 1);
        const step = small ? 1.6 : 1.4;                     // dense sampling, jittered so the grains don't sit on a grid
        let minX = W, maxX = 0;
        for (let y = 0; y < bottom - top; y += step) {
          for (let x = 0; x < W; x += step) {
            const px = Math.min(W - 1, x + rand() * step), py = Math.min(bottom - top - 1, y + rand() * step);
            const a = data[((py | 0) * W + (px | 0)) * 4 + 3];
            if (a > 60 && rand() < a / 255) { pts.push(px, py + top); if (px < minX) minX = px; if (px > maxX) maxX = px; }
          }
        }
        let n = pts.length / 2;
        const order = Array.from({ length: n }, (_, i) => i);
        for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        n = Math.min(n, cap);

        // stride 9: tx, ty, sx, sy, arrive delay, flight, release delay, life, sway/seed
        const P = new Float32Array(n * 9);
        const buckets = COLOURS.map(() => []);
        const span = Math.max(1, maxX - minX);
        for (let k = 0; k < n; k++) {
          const i = order[k], tx = pts[i * 2], ty = pts[i * 2 + 1];
          const u = (tx - minX) / span;                         // 0 at the left of the title, 1 at the right
          const o = k * 9;
          P[o] = tx; P[o + 1] = ty;
          P[o + 2] = tx - (0.22 + rand() * 0.4) * W;            // drifts in from the left, carried by the wind
          P[o + 3] = ty + (rand() - 0.5) * H * 0.38;
          P[o + 4] = u * 0.4 + rand() * 0.15;                  // arrive delay (all in within FORM)
          P[o + 5] = 0.5 + rand() * 0.15;                      // flight time
          P[o + 6] = 0.05 + u * 0.6 + rand() * 0.15;           // release delay when blowing away (all gone within BLOW)
          P[o + 7] = 0.35 + rand() * 0.15;                     // life once released
          P[o + 8] = rand();
          buckets[Math.floor(rand() * COLOURS.length)].push(k);
        }
        return { e, title, P, buckets, solid, boxTop, n };
      });

      placeService();
      // Plan a trip / Explore sit right under the titles, same place for every title (room for the tallest)
      actions.style.top = Math.round(H * TITLE_Y + maxHalf + (W < 760 ? 44 : 34)) + "px";
    }

    /* ---------- draw one frame for time t */
    let lastCur = -2, lastDrawEmpty = false, swapToken = 0;
    let lastSandKey = null;
    function clock() {
      if (fallbackClock) return frozenAt !== null ? frozenAt : ((performance.now() - t0) / 1000) % DURATION;
      return video.currentTime || 0;
    }

    let slowFrames = 0, lastStamp = 0;
    function frame(stamp) {
      raf = 0;
      if (!alive) return;
      if (lastStamp && stamp && !lastDrawEmpty) {
        const dt = stamp - lastStamp;
        slowFrames = dt > 34 && dt < 250 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
        if (slowFrames > 60 && quality > 0.35) { quality *= 0.6; slowFrames = 0; build(); }
      }
      lastStamp = stamp || 0;
      const t = clock();

      // which place we're at, for the card, the bar and the still title
      let cur = -1;
      for (let i = 0; i < TIMELINE.length; i++) if (t >= TIMELINE[i].start - 0.05) cur = i;
      if (cur !== lastCur) {
        lastCur = cur;
        const q = TIMELINE[Math.max(0, cur)].quote[ar ? "ar" : "en"];
        const token = ++swapToken;                 // only the latest change wins after quick jumps
        serviceText.classList.add("swap");
        setTimeout(() => { if (token !== swapToken) return; serviceText.textContent = q; serviceText.classList.remove("swap"); }, serviceText.textContent ? 450 : 0);
      }
      widthAt(t);
      // sand sound cues: tell the page when the sand starts to form a title or to blow away (sound.js listens)
      {
        const e = TIMELINE[cur];
        const ph = !e || t >= e.end ? "" : t < e.start + FORM ? "form" : t >= e.end - BLOW ? "blow" : "hold";
        const key = cur + ph;
        if (key !== lastSandKey) {
          if ((ph === "form" || ph === "blow") && lastSandKey !== null) window.dispatchEvent(new CustomEvent("udjat:sand", { detail: { phase: ph, seconds: ph === "form" ? FORM : BLOW } }));
          lastSandKey = key;
        }
      }

      if (reduce) {
        const e = TIMELINE[cur];
        const on = e && t < e.end;
        still.textContent = on ? (ar ? e.ar : e.en) : "";
        still.classList.toggle("logo", !!(on && e.logo));
      } else {
        const active = entries.filter((x) => t >= x.e.start && t <= x.e.end);
        if (active.length || !lastDrawEmpty) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
          active.forEach((x) => drawEntry(x, t));
          ctx.globalAlpha = 1;
          lastDrawEmpty = !active.length;
        }
      }
      schedule();
    }

    const ALPHAS = [0.3, 0.55, 0.8, 1];
    const BATCH = Array.from({ length: 16 }, () => []);
    function drawEntry(x, t) {
      const { e, P, buckets, solid, boxTop } = x;
      const tau = t - e.start, blowAt = e.end - BLOW;
      const base = W < 760 ? 1.05 : 1.15;                    // fine grains (css px), each a little different

      // the solid letters settle in once most of the sand has arrived, and go as the wind takes them
      const fill = smooth(FORM * 0.7, FORM + 0.2, tau) * (1 - smooth(blowAt, blowAt + 0.35, t));
      if (fill > 0.01) {
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = fill * 0.95; ctx.drawImage(solid, 0, boxTop * DPR);
        ctx.restore();
      }
      const holdAlpha = 1 - fill * 0.55;                    // grains stay visible as texture over the letters
      for (const b of BATCH) b.length = 0;
      buckets.forEach((list, ci) => {
        for (let j = 0; j < list.length; j++) {
          const o = list[j] * 9;
          let px, py, a;
          const sw = P[o + 8];
          let s = base * (0.65 + sw * 0.75);
          if (t < blowAt) {
            const p = clamp01((tau - P[o + 4]) / P[o + 5]);
            if (p <= 0) continue;
            const q = 1 - (1 - p) * (1 - p) * (1 - p);
            const sway = (sw - 0.5) * 90 * Math.sin(p * Math.PI);
            px = P[o + 2] + (P[o] - P[o + 2]) * q;
            py = P[o + 3] + (P[o + 1] - P[o + 3]) * q + sway;
            a = Math.min(1, p * 2.2) * (p >= 1 ? holdAlpha : 1);
            if (p >= 1) { px += Math.sin(t * 2.3 + sw * 40) * 0.25; py += Math.cos(t * 1.9 + sw * 30) * 0.25; }
          } else {
            const r = clamp01((t - blowAt - P[o + 6]) / P[o + 7]);
            if (r >= 1) continue;
            const rr = Math.pow(r, 1.5);
            px = P[o] + rr * (W * 0.16 + sw * W * 0.12) + Math.sin(r * 7 + sw * 20) * 5 * r;
            py = P[o + 1] - Math.pow(r, 1.3) * (18 + sw * 70) + Math.sin(r * 5 + sw * 12) * 7 * r;
            a = (r > 0 ? 1 - r : 1) * (r > 0 ? 1 : holdAlpha);
            s *= 1 - r * 0.45;
          }
          const ai = a > 0.88 ? 3 : a > 0.65 ? 2 : a > 0.4 ? 1 : a > 0.1 ? 0 : -1;
          if (ai < 0) continue;
          BATCH[ci * 4 + ai].push(px, py, s);
        }
      });
      for (let ci = 0; ci < COLOURS.length; ci++) for (let ai = 0; ai < 4; ai++) {
        const b = BATCH[ci * 4 + ai]; if (!b.length) continue;
        ctx.globalAlpha = ALPHAS[ai]; ctx.fillStyle = COLOURS[ci]; ctx.beginPath();
        for (let k = 0; k < b.length; k += 3) ctx.rect(b[k], b[k + 1], b[k + 2], b[k + 2]);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function schedule() { if (alive && visible && !raf) raf = requestAnimationFrame(frame); }

    /* ---------- keep it light: stop when the hero is off screen or the tab is hidden */
    const setVisible = (v) => {
      visible = v && !document.hidden;
      if (visible) { if (!userPaused && !fallbackClock) tryPlay(); schedule(); }
      else if (!fallbackClock) video.pause();
    };
    let onScreen = true;
    const io = "IntersectionObserver" in window ? new IntersectionObserver(([en]) => { onScreen = en.isIntersecting; setVisible(onScreen); }, { threshold: 0.05 }) : null;
    if (io) io.observe(root);
    const onVis = () => setVisible(onScreen);
    document.addEventListener("visibilitychange", onVis);

    let rt = 0;
    const onResize = () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        const r = root.getBoundingClientRect();
        if (Math.round(r.width) === W && Math.abs(r.height - H) < H * 0.2) return;
        build(); lastDrawEmpty = false; schedule();
      }, 150);
    };
    window.addEventListener("resize", onResize);

    // build once now, and again when the fonts arrive so the grains follow the real letter shapes
    build(); schedule(); syncPlay();
    const fontsReady = document.fonts && document.fonts.load ? Promise.all([
      document.fonts.load(`${ar ? "400" : "italic 500"} 80px ${titleFont}`, ar ? "أوجات" : "Udjat"),
      document.fonts.load(`400 80px ${eyeFamily}`, EYE),
    ]).catch(() => {}) : Promise.resolve();
    fontsReady.then(() => { if (alive) { build(); lastDrawEmpty = false; } });

    return function destroy() {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      if (io) io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", onResize);
      clearTimeout(rt);
      video.pause(); video.removeAttribute("src"); video.load();
    };
  }

  window.UdjatHero = { mount, TIMELINE };
})();
