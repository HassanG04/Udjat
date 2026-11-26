/* Udjat website. Talks to the backend API set in config.js */
const API = window.API_BASE;
const $app = document.getElementById("app");
const cache = {};
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ================================================================ helpers */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const first = (row, keys) => { for (const k of keys) if (row && row[k] != null && row[k] !== "") return row[k]; return null; };
const pretty = (k) => k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const fmt = (n) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 }));
const HIDDEN = /(^|_)(id|key)$|loaded_at|updated_at|created_at|^sources?$|latitude|longitude/i;
const uniq = (arr) => [...new Set(arr.filter(Boolean))];

async function api(path, opts) {
  if (!opts && cache[path]) return cache[path];
  const res = await fetch(API + path, opts);
  let data;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) throw new Error((data && data.detail) || `The server answered with error ${res.status}. Try again in a moment.`);
  if (!opts) cache[path] = data;
  return data;
}

const loading = (msg = "Loading") =>
  `<div class="loading"><span class="eye" aria-hidden="true">𓂀</span>${esc(msg)}<small>The first visit can take a few seconds while the data wakes up.</small></div>`;
const errorBox = (e) => `<div class="error"><b>We couldn't load this.</b> ${esc(e.message || e)}</div>`;

/* field readers that work whatever the exact column names are */
const personName = (p) => first(p, ["person_name", "name", "full_name", "display_name"]) || "Unknown";
const personRole = (p) => first(p, ["role", "title", "occupation", "person_type"]);
const hotelName = (h) => first(h, ["hotel_name", "name", "title"]) || "Hotel";
const hotelPrice = (h) => {
  let v = first(h, ["price_per_night", "rate_per_night", "extracted_price", "lowest_price", "price", "extracted_lowest", "rate"]);
  if (v == null) { const k = Object.keys(h).find((k) => /price/i.test(k) && h[k] != null && h[k] !== ""); v = k ? h[k] : null; }
  if (v == null) return null;
  if (typeof v === "number") return v;
  const m = String(v).replace(/,/g, "").match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};
const hotelRating = (h) => first(h, ["overall_rating", "rating", "hotel_rating"]);
const hotelLink = (h) => { const v = first(h, ["link", "url", "website"]); return v && /^https?:/.test(v) ? v : null; };
const initials = (s) => String(s || "?").replace(/\(.*?\)/g, "").split(/\s+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join("") || "𓂀";

function extraFacts(row, skip = []) {
  return Object.entries(row)
    .filter(([k, v]) => v != null && v !== "" && !skip.includes(k) && !HIDDEN.test(k) && String(v).length < 300)
    .map(([k, v]) => `<div class="fact"><small>${esc(pretty(k))}</small>${esc(v)}</div>`).join("");
}

/* ================================================================ images from Wikipedia */
const IMG_KEY = "udjat-img-v1";
let imgCache = {};
try { imgCache = JSON.parse(localStorage.getItem(IMG_KEY) || "{}"); } catch { imgCache = {}; }
const imgPending = {};

function titlesFor(name) {
  const n = String(name || "").trim();
  const paren = n.match(/\((.*?)\)/);
  return uniq([n, n.replace(/\s*\(.*?\)\s*/g, " ").trim(), paren && paren[1], n.replace(/ Complex$/i, " complex")]);
}

async function wikiImage(name) {
  if (!name) return null;
  if (name in imgCache) return imgCache[name];
  if (imgPending[name]) return imgPending[name];
  imgPending[name] = (async () => {
    let src = null;
    for (const t of titlesFor(name)) {
      try {
        const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, "_"))}`);
        if (!r.ok) continue;
        const d = await r.json();
        src = (d.thumbnail && d.thumbnail.source) || (d.originalimage && d.originalimage.source) || null;
        if (src) break;
      } catch { /* try the next title */ }
    }
    imgCache[name] = src;
    try { localStorage.setItem(IMG_KEY, JSON.stringify(imgCache)); } catch { /* storage full or blocked */ }
    return src;
  })();
  return imgPending[name];
}
const sized = (src, w) => (src && /\/\d+px-/.test(src) ? src.replace(/\/\d+px-/, `/${w}px-`) : src);

/* <div class="media" data-img="Name" data-w="640"> gets its picture when it scrolls into view */
const media = (name, cls = "", w = 640) =>
  `<div class="media ${cls}" data-img="${esc(name)}" data-w="${w}"><span class="ph" aria-hidden="true">${esc(initials(name))}</span></div>`;

const imgObserver = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
  entries.forEach((e) => { if (e.isIntersecting) { imgObserver.unobserve(e.target); fillImage(e.target); } });
}, { rootMargin: "200px" }) : null;

async function fillImage(el) {
  const src = sized(await wikiImage(el.dataset.img), el.dataset.w || 640);
  if (!src) { el.classList.add("none"); return; }
  const img = new Image();
  img.alt = el.dataset.img;
  img.decoding = "async";
  img.onload = () => { el.appendChild(img); requestAnimationFrame(() => el.classList.add("loaded")); };
  img.onerror = () => el.classList.add("none");
  img.src = src;
}
function hydrate(root = document) {
  root.querySelectorAll(".media[data-img]:not([data-seen])").forEach((el) => {
    el.dataset.seen = "1";
    imgObserver ? imgObserver.observe(el) : fillImage(el);
  });
}

/* ================================================================ motion helpers */
function countUp(el) {
  const target = Number(el.dataset.count) || 0;
  if (REDUCED || !target) { el.textContent = fmt(target); return; }
  const t0 = performance.now(), dur = 1400;
  const step = (t) => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(Math.round(target * e));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ================================================================ cards */
const museumCard = (m) => `
  <a class="card has-media" href="#/museum/${encodeURIComponent(m.museum_id)}">
    ${media(m.museum_name, "card-media")}
    <div class="card-body">
      <p class="where">${esc(m.city || "")}</p>
      <h3>${esc(m.museum_name)}</h3>
      <div class="tags">
        <span class="tag accent">${fmt(m.artifact_count)} artifacts</span>
        <span class="tag">${fmt(m.person_count)} people</span>
      </div>
    </div>
  </a>`;

const artifactCard = (a, museumsById = {}) => `
  <a class="card has-media" href="#/artifact/${a.artifact_id}">
    ${media(a.artifact_name, "card-media")}
    <div class="card-body">
      <h3>${esc(a.artifact_name)}</h3>
      <div class="meta">${esc(a.artifact_type || "")}</div>
      <div class="tags">
        ${a.dynasty ? `<span class="tag accent">${esc(a.dynasty)}</span>` : ""}
        ${museumsById[a.museum_id] ? `<span class="tag">${esc(museumsById[a.museum_id].museum_name)}</span>` : ""}
      </div>
    </div>
  </a>`;

const personCard = (p, museumsById = {}) => `
  <a class="card person" href="#/person/${encodeURIComponent(p.person_id)}">
    <span class="monogram" aria-hidden="true">${esc(initials(personName(p)))}</span>
    <div>
      <h3>${esc(personName(p))}</h3>
      ${personRole(p) ? `<div class="meta">${esc(personRole(p))}</div>` : ""}
      <div class="tags">
        ${p.dynasty ? `<span class="tag accent">${esc(p.dynasty)}</span>` : ""}
        ${museumsById[p.museum_id] ? `<span class="tag">${esc(museumsById[p.museum_id].museum_name)}</span>` : ""}
      </div>
    </div>
  </a>`;

const hotelCard = (h, museumsById = {}) => {
  const price = hotelPrice(h), rating = hotelRating(h), link = hotelLink(h);
  const addr = first(h, ["address", "location", "neighborhood"]);
  return `
  <div class="card hotel">
    <div class="hotel-top">
      <h3>${esc(hotelName(h))}</h3>
      ${rating ? `<span class="rating" aria-label="Rated ${esc(rating)}">★ ${esc(rating)}</span>` : ""}
    </div>
    ${addr ? `<div class="meta">${esc(addr)}</div>` : ""}
    ${museumsById[h.museum_id] ? `<div class="meta">Near ${esc(museumsById[h.museum_id].museum_name)}</div>` : ""}
    <div class="hotel-bottom">
      ${price != null ? `<span class="price">${fmt(price)}</span><span class="meta"> a night</span>` : `<span class="meta">Price not available</span>`}
      ${link ? `<a class="btn small ghost" href="${esc(link)}" target="_blank" rel="noopener">View hotel</a>` : ""}
    </div>
  </div>`;
};

const grid = (items, render, emptyMsg = "Nothing here yet.") =>
  items.length ? `<div class="grid">${items.map(render).join("")}</div>` : `<p class="empty">${esc(emptyMsg)}</p>`;

async function museumsById() {
  const list = await api("/museums");
  return Object.fromEntries(list.map((m) => [m.museum_id, m]));
}

/* ================================================================ maps */
function baseMap(elId) {
  const map = L.map(elId, { scrollWheelZoom: false });
  L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; CARTO', maxZoom: 19,
  }).addTo(map);
  return map;
}
const pin = (label) => L.divIcon({ className: "pin", html: `<span>${esc(label)}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] });

function drawMap(elId, museums, zoom) {
  if (!window.L) return null;
  const pts = museums.filter((m) => m.latitude != null && m.longitude != null);
  if (!pts.length) return null;
  const map = baseMap(elId);
  pts.forEach((m) =>
    L.marker([m.latitude, m.longitude], { icon: pin("") }).addTo(map)
      .bindPopup(`<b>${esc(m.museum_name)}</b><br>${esc(m.city || "")}<br><a href="#/museum/${encodeURIComponent(m.museum_id)}">Open museum</a>`));
  if (pts.length === 1) map.setView([pts[0].latitude, pts[0].longitude], zoom || 13);
  else map.fitBounds(pts.map((m) => [m.latitude, m.longitude]), { padding: [40, 40] });
  return map;
}

/* ================================================================ the Nile (journey section) */
const NILE_MAIN = [[31.45, 30.37], [31.1, 30.6], [30.6, 30.9], [30.12, 31.24], [29.6, 31.25], [29.07, 31.1], [28.1, 30.75], [27.5, 30.85],
  [27.18, 31.18], [26.56, 31.7], [26.16, 32.72], [25.7, 32.64], [25.3, 32.55], [24.98, 32.88], [24.5, 32.95], [24.09, 32.9],
  [23.6, 32.85], [23.1, 32.7], [22.7, 32.2], [22.3, 31.62], [22.1, 31.4]];
const NILE_DAMIETTA = [[30.12, 31.24], [30.6, 31.3], [31.0, 31.5], [31.45, 31.85]];

function nileGeometry(W = 420, H = 680, PAD = 34) {
  const lat0 = 31.75, lat1 = 21.9, lon0 = 29.3, lon1 = 33.7;
  const X = (lon) => PAD + ((lon - lon0) / (lon1 - lon0)) * (W - 2 * PAD);
  const Y = (lat) => PAD + ((lat0 - lat) / (lat0 - lat1)) * (H - 2 * PAD);
  const path = (pts) => {
    const p = pts.map(([la, lo]) => [X(lo), Y(la)]);
    let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
    for (let i = 1; i < p.length; i++) {
      const [x0, y0] = p[i - 1], [x1, y1] = p[i];
      d += ` Q${x0.toFixed(1)},${y0.toFixed(1)} ${((x0 + x1) / 2).toFixed(1)},${((y0 + y1) / 2).toFixed(1)}`;
    }
    const l = p[p.length - 1];
    return d + ` L${l[0].toFixed(1)},${l[1].toFixed(1)}`;
  };
  return { W, H, X, Y, path };
}

function citiesOf(museums) {
  const cities = {};
  museums.filter((m) => m.latitude != null && m.longitude != null).forEach((m) => {
    const c = (cities[m.city || "Egypt"] ||= { name: m.city || "Egypt", lat: 0, lon: 0, museums: [] });
    c.lat += m.latitude; c.lon += m.longitude; c.museums.push(m);
  });
  return Object.values(cities).map((c) => ({ ...c, lat: c.lat / c.museums.length, lon: c.lon / c.museums.length }))
    .sort((a, b) => b.lat - a.lat);
}

function journeySVG(cities) {
  const g = nileGeometry();
  const { W, H, X, Y } = g;
  const coast = `M0,0 H${W} V${Y(31.3).toFixed(1)} C${(W * .8).toFixed(1)},${Y(31.62).toFixed(1)} ${(W * .55).toFixed(1)},${Y(31.58).toFixed(1)} ${X(30.4).toFixed(1)},${Y(31.52).toFixed(1)} S${X(29.75).toFixed(1)},${Y(31.18).toFixed(1)} 0,${Y(31.08).toFixed(1)} Z`;
  let lastY = -100, side = 1;
  const dots = cities.map((c, i) => {
    const x = X(c.lon), y = Y(c.lat);
    side = y - lastY < 34 ? -side : (x > W * 0.6 ? -1 : 1);
    lastY = y;
    const tx = side > 0 ? x + 15 : x - 15;
    return `<g class="jdot" data-i="${i}">
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"></circle>
      <text x="${tx.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="${side > 0 ? "start" : "end"}">${esc(c.name)}</text></g>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of the Nile with the cities that have museums">
    <defs>
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <linearGradient id="riverGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3fb8ae"/><stop offset="1" stop-color="#1f8a84"/></linearGradient>
    </defs>
    <path class="sea" d="${coast}"></path>
    <text class="sea-label" x="${W - 18}" y="24" text-anchor="end">Mediterranean Sea</text>
    <path class="river ghost" d="${g.path(NILE_MAIN)}"></path>
    <path class="river ghost thin" d="${g.path(NILE_DAMIETTA)}"></path>
    <path class="river travelled" id="travelled" d="${g.path(NILE_MAIN)}"></path>
    ${dots}
    <g id="boat" class="boat" filter="url(#glow)"><circle r="9"></circle><circle r="3.5" class="core"></circle></g>
  </svg>`;
}

function startJourney(section, cities) {
  const svg = section.querySelector("svg");
  const river = svg.querySelector("#travelled");
  const boat = svg.querySelector("#boat");
  const total = river.getTotalLength();
  const g = nileGeometry();
  // where along the river each city sits (closest point on the path)
  const samples = Array.from({ length: 400 }, (_, i) => { const l = (i / 399) * total; const p = river.getPointAtLength(l); return [l, p.x, p.y]; });
  const stopsAt = cities.map((c) => {
    const x = g.X(c.lon), y = g.Y(c.lat);
    return samples.reduce((best, s) => ((s[1] - x) ** 2 + (s[2] - y) ** 2 < best.d ? { l: s[0], d: (s[1] - x) ** 2 + (s[2] - y) ** 2 } : best), { l: 0, d: Infinity }).l;
  });
  river.style.strokeDasharray = total;
  let current = stopsAt[0] || 0, target = current, running = false;
  const place = (len) => {
    const p = river.getPointAtLength(len);
    boat.setAttribute("transform", `translate(${p.x},${p.y})`);
    river.style.strokeDashoffset = total - len;
  };
  const tick = () => {
    current += (target - current) * 0.08;
    if (Math.abs(target - current) < 0.5) current = target;
    place(current);
    if (current !== target) requestAnimationFrame(tick); else running = false;
  };
  const steps = [...section.querySelectorAll(".stop")];
  const dots = [...svg.querySelectorAll(".jdot")];
  const activate = (i) => {
    steps.forEach((s, j) => s.classList.toggle("active", j === i));
    dots.forEach((d, j) => d.classList.toggle("active", j === i));
    target = stopsAt[i];
    if (REDUCED) { current = target; place(current); return; }
    if (!running) { running = true; requestAnimationFrame(tick); }
  };
  place(current);
  activate(0);
  if (!("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) activate(steps.indexOf(e.target)); });
  }, { rootMargin: "-45% 0px -45% 0px" });
  steps.forEach((s) => io.observe(s));
  dots.forEach((d) => d.addEventListener("click", () => steps[Number(d.dataset.i)].scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "center" })));
}

/* ================================================================ landing page */
async function pageLanding() {
  $app.innerHTML = `<section class="hero"><div class="hero-inner">${loading()}</div></section>`;
  const museums = await api("/museums");
  const cities = citiesOf(museums);
  const totalArt = museums.reduce((s, m) => s + (Number(m.artifact_count) || 0), 0);
  const totalPeople = museums.reduce((s, m) => s + (Number(m.person_count) || 0), 0);
  const heroSites = ["abu_simbel", "karnak", "giza_pyramids", "gem", "deir_el_bahari"]
    .map((id) => museums.find((m) => m.museum_id === id)).filter(Boolean);
  if (heroSites.length < 3) heroSites.push(...museums.slice(0, 4));

  $app.innerHTML = `
    <section class="hero">
      <div class="stars" aria-hidden="true"></div>
      <div class="hero-inner">
        <div class="hero-text">
          <h1>Follow the Nile through seven thousand years.</h1>
          <p class="lede">Find Egypt's great museums and temples, the treasures inside them and the people behind them. Then plan a trip that fits your budget.</p>
          <div class="actions">
            <a class="btn" href="#/planner">Plan a trip</a>
            <a class="btn outline" href="#/museums">Explore museums</a>
          </div>
          <dl class="counts">
            <div><dt>Museums and temples</dt><dd data-count="${museums.length}">0</dd></div>
            <div><dt>Artifacts</dt><dd data-count="${totalArt}">0</dd></div>
            <div><dt>People</dt><dd data-count="${totalPeople}">0</dd></div>
          </dl>
        </div>
        <figure class="pylon">
          <div class="pylon-frame">
            ${heroSites.slice(0, 5).map((m, i) => `<a class="slide ${i === 0 ? "on" : ""}" href="#/museum/${encodeURIComponent(m.museum_id)}" tabindex="${i === 0 ? 0 : -1}">${media(m.museum_name, "", 960)}</a>`).join("")}
          </div>
          <figcaption id="slide-cap"><a href="#/museum/${encodeURIComponent(heroSites[0].museum_id)}">${esc(heroSites[0].museum_name)}</a>, ${esc(heroSites[0].city || "")}</figcaption>
        </figure>
      </div>
      <div class="frieze" aria-hidden="true"></div>
    </section>

    <section class="band ways-band">
      <div class="ways">
        <a href="#/museums"><span class="glyph" aria-hidden="true">𓉐</span><h3>Explore museums</h3>
          <p>Every site on one map, with its collection and the hotels nearby.</p><span class="go">See all ${museums.length} sites</span></a>
        <a href="#/artifacts"><span class="glyph" aria-hidden="true">𓋹</span><h3>Meet the treasures</h3>
          <p>Search the artifacts by dynasty or material, and see who they belonged to.</p><span class="go">Browse artifacts</span></a>
        <a href="#/planner"><span class="glyph" aria-hidden="true">𓊛</span><h3>Plan on your budget</h3>
          <p>Tell us how much you want to spend and for how many days. We'll plan each day and the hotels.</p><span class="go">Start planning</span></a>
      </div>
    </section>

    <section class="journey" id="journey">
      <div class="journey-head band">
        <h2>Sail the Nile from north to south</h2>
        <p>Scroll to travel from the Mediterranean to Abu Simbel, one city at a time.</p>
      </div>
      <div class="journey-body">
        <div class="journey-map">${journeySVG(cities)}</div>
        <div class="journey-steps">
          ${cities.map((c) => `
            <article class="stop">
              ${media(c.museums[0].museum_name, "stop-media", 960)}
              <div class="stop-text">
                <h3>${esc(c.name)}</h3>
                <p class="meta">${c.museums.length} ${c.museums.length === 1 ? "site" : "sites"} to visit</p>
                <ul>${c.museums.map((m) => `<li><a href="#/museum/${encodeURIComponent(m.museum_id)}">${esc(m.museum_name)}</a><span>${fmt(m.artifact_count)} artifacts</span></li>`).join("")}</ul>
              </div>
            </article>`).join("")}
        </div>
      </div>
    </section>

    <section class="spotlight" id="spotlight" hidden></section>

    <section class="plan-teaser">
      <div class="band">
        <div>
          <h2>Where can your budget take you?</h2>
          <p>Start with three numbers. You can pick museums on the next step.</p>
        </div>
        <form class="quick" id="quick">
          <div><label for="qb">Budget (USD)</label><input id="qb" type="number" min="1" placeholder="800" required></div>
          <div><label for="qd">Days</label><input id="qd" type="number" min="1" max="30" value="4" required></div>
          <div><label for="qt">Travellers</label><input id="qt" type="number" min="1" max="20" value="2" required></div>
          <button class="btn dark" type="submit">Plan my trip</button>
        </form>
      </div>
    </section>`;

  hydrate($app);
  $app.querySelectorAll("[data-count]").forEach(countUp);
  startJourney(document.getElementById("journey"), cities);

  // hero slideshow: one image at a time, paused for reduced motion
  const slides = [...$app.querySelectorAll(".slide")], cap = document.getElementById("slide-cap");
  if (slides.length > 1 && !REDUCED) {
    let i = 0;
    const timer = setInterval(() => {
      if (!document.body.contains(cap)) return clearInterval(timer);
      slides[i].classList.remove("on"); slides[i].tabIndex = -1;
      i = (i + 1) % slides.length;
      slides[i].classList.add("on"); slides[i].tabIndex = 0;
      const m = heroSites[i];
      cap.innerHTML = `<a href="#/museum/${encodeURIComponent(m.museum_id)}">${esc(m.museum_name)}</a>, ${esc(m.city || "")}`;
    }, 5500);
  }

  document.getElementById("quick").onsubmit = (e) => {
    e.preventDefault();
    const v = (id) => encodeURIComponent(document.getElementById(id).value);
    location.hash = `#/planner?budget=${v("qb")}&days=${v("qd")}&travelers=${v("qt")}&go=1`;
  };

  try {
    const arts = (await api("/artifacts")).filter((a) => a.about);
    if (!arts.length) return;
    const a = arts.find((x) => /mask of tutankhamun/i.test(x.artifact_name)) || arts[Math.floor(Math.random() * arts.length)];
    const m = museums.find((x) => x.museum_id === a.museum_id);
    const intro = a.about.split("\n")[0].split(/(?<=\.)\s+/).slice(0, 2).join(" ");
    const facts = [["Dynasty", a.dynasty], ["Made of", a.material], ["Found at", a.findspot], ["Where to see it", m && m.museum_name]].filter(([, v]) => v);
    const el = document.getElementById("spotlight");
    el.innerHTML = `
      <div class="band spot-grid">
        ${media(a.artifact_name, "spot-media", 960)}
        <div>
          <p class="kicker">From the collection</p>
          <h2>${esc(a.artifact_name)}</h2>
          <p class="about">${esc(intro)}</p>
          <dl class="spot-facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
          <a class="btn" href="#/artifact/${a.artifact_id}">Read its full story</a>
        </div>
      </div>`;
    el.hidden = false;
    hydrate(el);
  } catch { /* the landing page works without the spotlight */ }
}

/* ================================================================ museums */
async function pageMuseums(params) {
  $app.innerHTML = loading("Loading museums");
  const museums = await api("/museums");
  const cities = uniq(museums.map((m) => m.city)).sort();
  let city = params.get("city") || "", q = "";

  $app.innerHTML = `
    <header class="page-head"><h1>Museums and temples</h1><p>${museums.length} sites across Egypt. Choose one on the map or in the list.</p></header>
    <div id="map" class="map"></div>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="Search museums" aria-label="Search museums">
      <div class="chips" id="chips">
        <button class="chip ${city ? "" : "on"}" data-city="">All cities</button>
        ${cities.map((c) => `<button class="chip ${c === city ? "on" : ""}" data-city="${esc(c)}">${esc(c)}</button>`).join("")}
      </div>
    </div>
    <div id="list"></div>`;

  let map = null;
  const redraw = () => { if (map) map.remove(); map = drawMap("map", city ? museums.filter((m) => m.city === city) : museums, 12); };
  redraw();
  const render = () => {
    const items = museums.filter((m) => (!city || m.city === city) && (!q || `${m.museum_name} ${m.city} ${m.address}`.toLowerCase().includes(q)));
    const list = document.getElementById("list");
    list.innerHTML = grid(items, museumCard, "No museums match your search. Try another name or choose All cities.");
    hydrate(list);
  };
  document.getElementById("q").oninput = (e) => { q = e.target.value.toLowerCase(); render(); };
  document.getElementById("chips").onclick = (e) => {
    if (!e.target.dataset || e.target.dataset.city === undefined) return;
    city = e.target.dataset.city;
    document.querySelectorAll("#chips .chip").forEach((c) => c.classList.toggle("on", c === e.target));
    render(); redraw();
  };
  render();
}

async function pageMuseum(id) {
  $app.innerHTML = loading("Loading museum");
  const m = await api(`/museums/${encodeURIComponent(id)}`);
  $app.innerHTML = `
    <section class="banner">
      ${media(m.museum_name, "banner-media", 1600)}
      <div class="banner-text container">
        <a class="back light" href="#/museums">← All museums</a>
        <h1>${esc(m.museum_name)}</h1>
        <p>${esc(uniq([m.city, m.governorate, m.country]).join(", "))}</p>
      </div>
    </section>
    <div class="container">
      <div class="museum-top">
        <div class="facts">
          <div class="fact"><small>Address</small>${esc(m.address || "—")}</div>
          <div class="fact"><small>Artifacts</small>${fmt(m.artifact_count)}</div>
          <div class="fact"><small>People</small>${fmt(m.person_count)}</div>
          ${extraFacts(m, ["museum_name", "city", "governorate", "country", "address", "artifact_count", "person_count"])}
        </div>
        <a class="btn" href="#/planner?museum=${encodeURIComponent(m.museum_id)}">Plan a trip here</a>
      </div>
      <div id="map" class="map small"></div>
      <div class="tabs" id="tabs" role="tablist">
        <button class="tab on" data-tab="artifacts" role="tab">Artifacts</button>
        <button class="tab" data-tab="people" role="tab">People</button>
        <button class="tab" data-tab="hotels" role="tab">Hotels nearby</button>
      </div>
      <div id="tabbody"></div>
    </div>`;
  $app.className = "";
  hydrate($app);
  drawMap("map", [m], 14);

  const body = document.getElementById("tabbody");
  const show = async (tab) => {
    document.querySelectorAll("#tabs .tab").forEach((t) => { t.classList.toggle("on", t.dataset.tab === tab); t.setAttribute("aria-selected", t.dataset.tab === tab); });
    body.innerHTML = loading();
    try {
      const rows = await api(`/museums/${encodeURIComponent(id)}/${tab}`);
      if (tab === "artifacts") body.innerHTML = grid(rows, (a) => artifactCard(a), "No artifacts recorded for this site yet.");
      if (tab === "people") body.innerHTML = grid(rows, (p) => personCard(p), "No people recorded for this site yet.");
      if (tab === "hotels") body.innerHTML = grid(rows.sort((a, b) => (hotelPrice(a) ?? 1e12) - (hotelPrice(b) ?? 1e12)), (h) => hotelCard(h), "No hotels found near this site.");
      hydrate(body);
    } catch (e) { body.innerHTML = errorBox(e); }
  };
  document.getElementById("tabs").onclick = (e) => e.target.dataset.tab && show(e.target.dataset.tab);
  show("artifacts");
}

/* ================================================================ artifacts */
async function pageArtifacts() {
  $app.innerHTML = loading("Loading artifacts");
  const [rows, byId] = await Promise.all([api("/artifacts"), museumsById()]);
  const dynasties = uniq(rows.map((a) => a.dynasty)).sort();
  $app.innerHTML = `
    <header class="page-head"><h1>Artifacts</h1><p>${rows.length} artifacts across Egypt's museums and temples.</p></header>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="Search by name, material or findspot" aria-label="Search artifacts">
      <select id="mus" aria-label="Museum"><option value="">All museums</option>${Object.values(byId).map((m) => `<option value="${esc(m.museum_id)}">${esc(m.museum_name)}</option>`).join("")}</select>
      <select id="dyn" aria-label="Dynasty"><option value="">All dynasties</option>${dynasties.map((d) => `<option>${esc(d)}</option>`).join("")}</select>
    </div>
    <div id="list"></div>`;
  const render = () => {
    const q = document.getElementById("q").value.toLowerCase(), mus = document.getElementById("mus").value, dyn = document.getElementById("dyn").value;
    const items = rows.filter((a) => (!mus || a.museum_id === mus) && (!dyn || a.dynasty === dyn) &&
      (!q || [a.artifact_name, a.artifact_type, a.material, a.findspot, a.dynasty].join(" ").toLowerCase().includes(q)));
    const list = document.getElementById("list");
    list.innerHTML = grid(items, (a) => artifactCard(a, byId), "No artifacts match. Clear a filter to see more.");
    hydrate(list);
  };
  ["q", "mus", "dyn"].forEach((id) => (document.getElementById(id).oninput = render));
  render();
}

async function pageArtifact(id) {
  $app.innerHTML = loading("Loading artifact");
  const [a, byId] = await Promise.all([api(`/artifacts/${id}`), museumsById()]);
  const m = byId[a.museum_id];
  $app.innerHTML = `
    <a class="back" href="${m ? `#/museum/${encodeURIComponent(m.museum_id)}` : "#/artifacts"}">← ${m ? esc(m.museum_name) : "All artifacts"}</a>
    <div class="artifact-layout">
      ${media(a.artifact_name, "artifact-media", 960)}
      <div>
        <p class="kicker">${esc(a.artifact_type || "Artifact")}</p>
        <h1>${esc(a.artifact_name)}</h1>
        ${m ? `<p class="meta">On display at <a href="#/museum/${encodeURIComponent(m.museum_id)}">${esc(m.museum_name)}</a></p>` : ""}
        <div class="facts">${extraFacts(a, ["artifact_name", "artifact_type", "about"])}</div>
      </div>
    </div>
    ${a.about ? `<div class="about prose">${esc(a.about)}</div>` : ""}
    ${a.sources && a.sources !== "unknown" ? `<p class="source">Sources: ${esc(a.sources)}</p>` : ""}
    <h2 class="section">Related people</h2>
    <div id="people">${loading()}</div>`;
  hydrate($app);
  try {
    const people = await api(`/artifacts/${id}/people`);
    document.getElementById("people").innerHTML = grid(people, (p) => personCard(p, byId), "No people are linked to this artifact yet.");
  } catch (e) { document.getElementById("people").innerHTML = errorBox(e); }
}

/* ================================================================ people */
async function pagePeople() {
  $app.innerHTML = loading("Loading people");
  const [rows, byId] = await Promise.all([api("/people"), museumsById()]);
  $app.innerHTML = `
    <header class="page-head"><h1>People</h1><p>The kings, queens, gods and discoverers connected to the collections.</p></header>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="Search people" aria-label="Search people">
      <select id="mus" aria-label="Museum"><option value="">All museums</option>${Object.values(byId).map((m) => `<option value="${esc(m.museum_id)}">${esc(m.museum_name)}</option>`).join("")}</select>
    </div>
    <div id="list"></div>`;
  const render = () => {
    const q = document.getElementById("q").value.toLowerCase(), mus = document.getElementById("mus").value;
    const items = rows.filter((p) => (!mus || p.museum_id === mus) && (!q || Object.values(p).join(" ").toLowerCase().includes(q)))
      .sort((a, b) => personName(a).localeCompare(personName(b)));
    document.getElementById("list").innerHTML = grid(items, (p) => personCard(p, byId), "No people match. Clear the search to see everyone.");
  };
  ["q", "mus"].forEach((id) => (document.getElementById(id).oninput = render));
  render();
}

async function pagePerson(id) {
  $app.innerHTML = loading();
  const [p, byId] = await Promise.all([api(`/people/${id}`), museumsById()]);
  const m = byId[p.museum_id];
  const about = first(p, ["about", "biography", "description", "summary"]);
  $app.innerHTML = `
    <a class="back" href="#/people">← All people</a>
    <div class="person-head">
      <span class="monogram big" aria-hidden="true">${esc(initials(personName(p)))}</span>
      <div>
        <h1>${esc(personName(p))}</h1>
        <p class="meta">${esc(personRole(p) || "")}${m ? `${personRole(p) ? ", " : ""}<a href="#/museum/${encodeURIComponent(m.museum_id)}">${esc(m.museum_name)}</a>` : ""}</p>
      </div>
    </div>
    <div class="facts">${extraFacts(p, ["person_name", "name", "full_name", "about", "biography", "description", "summary", "role", "title", "occupation"])}</div>
    ${about ? `<div class="about prose">${esc(about)}</div>` : ""}
    <h2 class="section">Related artifacts</h2>
    <div id="arts">${loading()}</div>`;
  try {
    const arts = await api(`/people/${id}/artifacts`);
    const el = document.getElementById("arts");
    el.innerHTML = grid(arts, (a) => artifactCard(a, byId), "No artifacts are linked to this person yet.");
    hydrate(el);
  } catch (e) { document.getElementById("arts").innerHTML = errorBox(e); }
}

/* ================================================================ hotels */
async function pageHotels() {
  $app.innerHTML = loading("Loading hotels");
  const [rows, byId] = await Promise.all([api("/hotels"), museumsById()]);
  const prices = rows.map(hotelPrice).filter((p) => p != null);
  const maxP = prices.length ? Math.ceil(Math.max(...prices) / 10) * 10 : 500;
  $app.innerHTML = `
    <header class="page-head"><h1>Hotels</h1><p>Places to stay near each museum. Or <a href="#/planner">let the planner choose for you</a>.</p></header>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="Search hotels" aria-label="Search hotels">
      <select id="mus" aria-label="Near museum"><option value="">Near any museum</option>${Object.values(byId).map((m) => `<option value="${esc(m.museum_id)}">${esc(m.museum_name)}</option>`).join("")}</select>
      <label class="range-label">Up to <b id="maxv">${fmt(maxP)}</b> a night
        <input id="max" type="range" min="0" max="${maxP}" step="5" value="${maxP}"></label>
      <select id="sort" aria-label="Sort"><option value="price">Cheapest first</option><option value="rating">Best rated first</option></select>
    </div>
    <div id="list"></div>`;
  const render = () => {
    const q = document.getElementById("q").value.toLowerCase(), mus = document.getElementById("mus").value;
    const max = Number(document.getElementById("max").value), sort = document.getElementById("sort").value;
    document.getElementById("maxv").textContent = fmt(max);
    const items = rows.filter((h) => (!mus || h.museum_id === mus) && (hotelPrice(h) ?? 0) <= max && (!q || Object.values(h).join(" ").toLowerCase().includes(q)));
    items.sort(sort === "price" ? (a, b) => (hotelPrice(a) ?? 1e12) - (hotelPrice(b) ?? 1e12) : (a, b) => (Number(hotelRating(b)) || 0) - (Number(hotelRating(a)) || 0));
    document.getElementById("list").innerHTML = grid(items, (h) => hotelCard(h, byId), "No hotels match. Raise the price limit or choose another museum.");
  };
  ["q", "mus", "max", "sort"].forEach((id) => (document.getElementById(id).oninput = render));
  render();
}

/* ================================================================ planner */
async function pagePlanner(params) {
  $app.innerHTML = loading("Loading planner");
  const museums = await api("/museums");
  const pre = (params.get("museums") || params.get("museum") || "").split(",").filter(Boolean);
  const cities = citiesOf(museums);

  $app.innerHTML = `
    <header class="page-head"><h1>Plan a trip</h1><p>Tell us your budget and how long you have. We'll plan which museums to see each day and where to stay.</p></header>
    <div class="planner">
      <form class="panel form" id="form">
        <label for="budget">Total budget</label>
        <div class="budget-row">
          <input id="budget" type="number" min="1" step="1" required placeholder="800" value="${esc(params.get("budget") || 800)}">
          <select id="currency" aria-label="Currency">${["USD", "EGP", "EUR"].map((c) => `<option ${c === (params.get("currency") || "USD") ? "selected" : ""}>${c}</option>`).join("")}</select>
        </div>
        <input id="budget-range" type="range" min="50" max="5000" step="50" value="${esc(Math.min(5000, params.get("budget") || 800))}" aria-label="Budget slider">
        <div class="row2">
          <div><label>Days</label><div class="stepper" data-for="days"><button type="button" data-d="-1" aria-label="Fewer days">−</button><input id="days" type="number" min="1" max="30" value="${esc(params.get("days") || 4)}" required><button type="button" data-d="1" aria-label="More days">+</button></div></div>
          <div><label>Travellers</label><div class="stepper" data-for="travelers"><button type="button" data-d="-1" aria-label="Fewer travellers">−</button><input id="travelers" type="number" min="1" max="20" value="${esc(params.get("travelers") || 2)}" required><button type="button" data-d="1" aria-label="More travellers">+</button></div></div>
        </div>
        <p class="hint" id="hint"></p>
        <label>Museums to visit <span class="meta">(optional)</span></label>
        <div class="checklist">
          ${cities.map((c) => `<div class="city">${esc(c.name)}</div>
            ${c.museums.map((m) => `<label><input type="checkbox" value="${esc(m.museum_id)}" ${pre.includes(m.museum_id) ? "checked" : ""}> ${esc(m.museum_name)}</label>`).join("")}`).join("")}
        </div>
        <label for="notes">Anything else? <span class="meta">(optional)</span></label>
        <textarea id="notes" rows="3" placeholder="We love Tutankhamun, travelling with kids, prefer quiet hotels">${esc(params.get("notes") || "")}</textarea>
        <button class="btn wide" id="go" type="submit">Plan my trip</button>
      </form>
      <section id="result" class="panel result" aria-live="polite">
        <div class="result-empty">
          <span class="glyph" aria-hidden="true">𓊛</span>
          <h2>Your trip will appear here</h2>
          <p>Set your budget and days, then choose <b>Plan my trip</b>.</p>
          <p>Not sure which museums to pick? Leave them empty and the planner will choose a route from north to south.</p>
        </div>
      </section>
    </div>`;

  const $ = (id) => document.getElementById(id);
  const hint = () => {
    const b = Number($("budget").value) || 0, d = Number($("days").value) || 1, t = Number($("travelers").value) || 1;
    $("hint").textContent = b ? `That's about ${fmt(b / d / t)} ${$("currency").value} per person per day.` : "";
  };
  $("budget-range").oninput = (e) => { $("budget").value = e.target.value; hint(); };
  $("budget").oninput = (e) => { $("budget-range").value = e.target.value; hint(); };
  ["days", "travelers", "currency"].forEach((id) => ($(id).oninput = hint));
  document.querySelectorAll(".stepper").forEach((s) => s.addEventListener("click", (e) => {
    const d = Number(e.target.dataset.d); if (!d) return;
    const inp = $(s.dataset.for);
    inp.value = Math.min(Number(inp.max), Math.max(Number(inp.min), (Number(inp.value) || 0) + d)); hint();
  }));
  hint();

  const submit = async () => {
    const btn = $("go"), out = $("result");
    const body = {
      budget: Number($("budget").value), currency: $("currency").value,
      days: Number($("days").value), travelers: Number($("travelers").value),
      museum_ids: [...document.querySelectorAll(".checklist input:checked")].map((i) => i.value),
      cities: [], notes: $("notes").value,
    };
    btn.disabled = true; btn.textContent = "Planning your trip…";
    out.innerHTML = loading("Planning your journey");
    try {
      const plan = await api("/planner", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      out.innerHTML = renderPlan(plan, body);
      wirePlan(plan, body, museums);
      if (window.innerWidth < 920) out.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth" });
    } catch (err) { out.innerHTML = errorBox(err); }
    btn.disabled = false; btn.textContent = "Plan my trip";
  };
  $("form").onsubmit = (e) => { e.preventDefault(); submit(); };
  if (params.get("go")) submit();
}

function renderPlan(plan, req) {
  const cur = plan.currency || req.currency;
  if (!Array.isArray(plan.days)) {   // the team AI may answer in plain text
    const text = first(plan, ["text", "plan", "answer", "response", "output", "message"]);
    return `<div class="plan-head"><h2>Your trip</h2>${planActions()}</div>
      <div class="ai-text">${esc(text != null ? (typeof text === "string" ? text : JSON.stringify(text, null, 2)) : JSON.stringify(plan, null, 2))}</div>`;
  }
  const budget = plan.budget ?? req.budget, hotels = plan.estimated_hotel_cost, left = plan.remaining_budget;
  const pct = budget && hotels != null ? Math.min(100, (hotels / budget) * 100) : null;
  // hotel cost per city
  const perCity = {};
  plan.days.forEach((d) => { if (d.hotel && d.hotel.price_per_night != null) perCity[d.city] = (perCity[d.city] || 0) + d.hotel.price_per_night * (d.hotel.rooms || 1); });
  let lastHotel = null;
  return `
    <div class="plan-head"><h2>Your trip</h2>${planActions()}</div>
    ${plan.summary ? `<p class="plan-summary">${esc(plan.summary)}</p>` : ""}
    ${pct != null ? `
    <div class="budget-bar" role="img" aria-label="Hotels use ${Math.round(pct)} percent of the budget">
      <div class="bar"><span class="hotels" style="--w:${pct}%"></span></div>
      <div class="legend">
        <span><i class="k hotels"></i>Hotels <b>${fmt(hotels)} ${esc(cur)}</b></span>
        <span><i class="k left ${left < 0 ? "over" : ""}"></i>${left < 0 ? "Over budget" : "Left for tickets, food and transport"} <b>${fmt(Math.abs(left))} ${esc(cur)}</b></span>
        <span class="total">Budget <b>${fmt(budget)} ${esc(cur)}</b></span>
      </div>
      ${Object.keys(perCity).length > 1 ? `<div class="per-city">${Object.entries(perCity).map(([c, v]) => `<span>${esc(c)}: ${fmt(v)} ${esc(cur)}</span>`).join("")}</div>` : ""}
    </div>` : ""}
    <div id="route-map" class="map route"></div>
    <ol class="timeline">
      ${plan.days.map((d, i) => {
        const h = d.hotel, showHotel = h && h.name !== lastHotel;
        if (h) lastHotel = h.name;
        return `<li style="--i:${i}">
          <div class="day">Day ${esc(d.day)}${d.city ? ` <span>in ${esc(d.city)}</span>` : ""}</div>
          <ul>${(d.items || d.activities || []).map((it) => typeof it === "string" ? `<li>${esc(it)}</li>` :
            `<li>${it.type === "museum" && it.id ? `<a href="#/museum/${encodeURIComponent(it.id)}">${esc(it.name)}</a>` : esc(it.name)}</li>`).join("")}</ul>
          ${showHotel ? `<div class="hotel-line">Stay at ${esc(h.name)}${h.price_per_night != null ? `, ${fmt(h.price_per_night)} ${esc(cur)} a night${h.rooms > 1 ? ` for ${h.rooms} rooms` : ""}` : ""}${h.link ? ` (<a href="${esc(h.link)}" target="_blank" rel="noopener">view hotel</a>)` : ""}</div>` : ""}
        </li>`;
      }).join("")}
    </ol>
    ${plan.notes && plan.notes.length ? `<div class="notes"><ul>${plan.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>` : ""}
    <p class="source">Planned by the ${plan.source === "team-ai" ? "Udjat AI planner" : "Udjat route planner"}.</p>`;
}

const planActions = () => `<div class="plan-actions">
  <button class="btn small ghost" data-act="share" type="button">Share plan</button>
  <button class="btn small ghost" data-act="print" type="button">Print plan</button></div>`;

function wirePlan(plan, req, museums) {
  const out = document.getElementById("result");
  const link = `${location.origin}${location.pathname}#/planner?budget=${req.budget}&currency=${req.currency}&days=${req.days}&travelers=${req.travelers}` +
    (req.museum_ids.length ? `&museums=${req.museum_ids.join(",")}` : "") + "&go=1";
  out.querySelector("[data-act=print]").onclick = () => window.print();
  out.querySelector("[data-act=share]").onclick = async (e) => {
    try {
      if (navigator.share) await navigator.share({ title: "My Udjat trip", url: link });
      else { await navigator.clipboard.writeText(link); e.target.textContent = "Link copied"; setTimeout(() => (e.target.textContent = "Share plan"), 2000); }
    } catch { /* user closed the share sheet */ }
  };
  // route map: museums in visiting order
  if (!Array.isArray(plan.days) || !window.L) return;
  const byId = Object.fromEntries(museums.map((m) => [m.museum_id, m]));
  const stops = [];
  plan.days.forEach((d) => (d.items || []).forEach((it) => { const m = it && it.id && byId[it.id]; if (m && m.latitude != null) stops.push({ m, day: d.day }); }));
  const el = document.getElementById("route-map");
  if (!stops.length) { el.remove(); return; }
  const map = baseMap("route-map");
  const line = stops.map((s) => [s.m.latitude, s.m.longitude]);
  L.polyline(line, { color: "#1f8a84", weight: 4, opacity: .85, dashArray: "8 8" }).addTo(map);
  stops.forEach((s, i) => L.marker([s.m.latitude, s.m.longitude], { icon: pin(i + 1) }).addTo(map).bindPopup(`<b>Day ${s.day}</b><br>${esc(s.m.museum_name)}`));
  if (line.length === 1) map.setView(line[0], 13); else map.fitBounds(line, { padding: [30, 30] });
}

/* ================================================================ router */
async function render() {
  document.body.classList.remove("menu-open");
  const [path, qs] = (location.hash.slice(1) || "/").split("?");
  const params = new URLSearchParams(qs || "");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  const section = parts[0] || "home";
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const nav = a.dataset.nav;
    const on = nav === section || (nav === "museums" && section === "museum") || (nav === "artifacts" && section === "artifact") || (nav === "people" && section === "person");
    a.classList.toggle("active", on);
    on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  document.body.dataset.page = section;
  window.scrollTo(0, 0);
  $app.className = section === "home" ? "" : "container";
  try {
    if (section === "home") await pageLanding();
    else if (section === "museums") await pageMuseums(params);
    else if (section === "museum") await pageMuseum(parts[1]);
    else if (section === "artifacts") await pageArtifacts();
    else if (section === "artifact") await pageArtifact(parts[1]);
    else if (section === "people") await pagePeople();
    else if (section === "person") await pagePerson(parts[1]);
    else if (section === "hotels") await pageHotels();
    else if (section === "planner") await pagePlanner(params);
    else $app.innerHTML = `<h1>Page not found</h1><p>This address doesn't exist on Udjat.</p><a class="btn" href="#/">Go to the home page</a>`;
  } catch (e) {
    $app.className = "container";
    $app.innerHTML = errorBox(e);
  }
}
// smooth fade between pages where the browser supports it
function router() {
  if (document.startViewTransition && !REDUCED) document.startViewTransition(() => { render(); });
  else render();
}
window.addEventListener("hashchange", router);
window.addEventListener("scroll", () => document.body.classList.toggle("scrolled", window.scrollY > 10), { passive: true });
router();
