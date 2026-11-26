/* Udjat website — talks to the backend API in config.js */
const API = window.API_BASE;
const $app = document.getElementById("app");
const cache = {};

/* ------------------------------------------------------------ helpers */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const first = (row, keys) => { for (const k of keys) if (row && row[k] != null && row[k] !== "") return row[k]; return null; };
const pretty = (k) => k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const fmt = (n) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 }));
const HIDDEN = /(^|_)(id|key)$|loaded_at|updated_at|created_at|^sources?$|latitude|longitude/i;

async function api(path, opts) {
  if (!opts && cache[path]) return cache[path];
  const res = await fetch(API + path, opts);
  let data;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) throw new Error((data && data.detail) || `Request failed (${res.status})`);
  if (!opts) cache[path] = data;
  return data;
}

const loading = (msg = "Loading…") =>
  `<div class="loading"><span class="eye">𓂀</span>${esc(msg)}<br><small>The first load can take a few seconds while the data warehouse wakes up.</small></div>`;
const errorBox = (e) => `<div class="error"><b>Something went wrong.</b><br>${esc(e.message || e)}</div>`;

/* field readers that tolerate different column names */
const personName = (p) => first(p, ["person_name", "name", "full_name", "display_name"]) || "Unknown";
const personRole = (p) => first(p, ["role", "title", "occupation", "person_type", "description_short"]);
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

/* shows all remaining columns of a row as "facts" */
function extraFacts(row, skip = []) {
  return Object.entries(row)
    .filter(([k, v]) => v != null && v !== "" && !skip.includes(k) && !HIDDEN.test(k) && String(v).length < 300)
    .map(([k, v]) => `<div class="fact"><small>${esc(pretty(k))}</small>${esc(v)}</div>`)
    .join("");
}

/* ------------------------------------------------------------ cards */
const museumCard = (m) => `
  <a class="card" href="#/museum/${encodeURIComponent(m.museum_id)}">
    <h3>${esc(m.museum_name)}</h3>
    <div class="meta">${esc(m.city || "")}${m.governorate && m.governorate !== m.city ? ", " + esc(m.governorate) : ""}</div>
    <div class="meta">${esc(m.address || "")}</div>
    <div class="tags">
      <span class="tag gold">${fmt(m.artifact_count)} artifacts</span>
      <span class="tag">${fmt(m.person_count)} people</span>
    </div>
  </a>`;

const artifactCard = (a, museumsById = {}) => `
  <a class="card" href="#/artifact/${a.artifact_id}">
    <h3>${esc(a.artifact_name)}</h3>
    <div class="meta">${esc(a.artifact_type || "")}${a.creation_date_text ? " · " + esc(a.creation_date_text) : ""}</div>
    <div class="tags">
      ${a.dynasty ? `<span class="tag gold">${esc(a.dynasty)}</span>` : ""}
      ${museumsById[a.museum_id] ? `<span class="tag">${esc(museumsById[a.museum_id].museum_name)}</span>` : ""}
    </div>
  </a>`;

const personCard = (p, museumsById = {}) => `
  <a class="card" href="#/person/${encodeURIComponent(p.person_id)}">
    <h3>${esc(personName(p))}</h3>
    ${personRole(p) ? `<div class="meta">${esc(personRole(p))}</div>` : ""}
    <div class="tags">
      ${p.dynasty ? `<span class="tag gold">${esc(p.dynasty)}</span>` : ""}
      ${museumsById[p.museum_id] ? `<span class="tag">${esc(museumsById[p.museum_id].museum_name)}</span>` : ""}
    </div>
  </a>`;

const hotelCard = (h, museumsById = {}) => {
  const price = hotelPrice(h), rating = hotelRating(h), link = hotelLink(h);
  const addr = first(h, ["address", "location", "neighborhood"]);
  return `
  <div class="card">
    <h3>${esc(hotelName(h))}</h3>
    ${addr ? `<div class="meta">${esc(addr)}</div>` : ""}
    <div>${price != null ? `<span class="price">${fmt(price)}</span> <span class="meta">/ night</span>` : `<span class="meta">Price not available</span>`}</div>
    <div class="tags">
      ${rating ? `<span class="tag gold">★ ${esc(rating)}</span>` : ""}
      ${museumsById[h.museum_id] ? `<span class="tag">Near ${esc(museumsById[h.museum_id].museum_name)}</span>` : ""}
      ${link ? `<a class="tag" href="${esc(link)}" target="_blank" rel="noopener">View ↗</a>` : ""}
    </div>
  </div>`;
};

const grid = (items, render, emptyMsg = "Nothing here yet.") =>
  items.length ? `<div class="grid">${items.map(render).join("")}</div>` : `<p class="empty">${esc(emptyMsg)}</p>`;

async function museumsById() {
  const list = await api("/museums");
  return Object.fromEntries(list.map((m) => [m.museum_id, m]));
}

/* ------------------------------------------------------------ map */
function drawMap(elId, museums, zoom) {
  if (!window.L) return;
  const pts = museums.filter((m) => m.latitude != null && m.longitude != null);
  if (!pts.length) return;
  const map = L.map(elId, { scrollWheelZoom: false });
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors", maxZoom: 18,
  }).addTo(map);
  pts.forEach((m) =>
    L.marker([m.latitude, m.longitude]).addTo(map)
      .bindPopup(`<b>${esc(m.museum_name)}</b><br>${esc(m.city || "")}<br><a href="#/museum/${encodeURIComponent(m.museum_id)}">Open →</a>`)
  );
  if (pts.length === 1) map.setView([pts[0].latitude, pts[0].longitude], zoom || 13);
  else map.fitBounds(pts.map((m) => [m.latitude, m.longitude]), { padding: [30, 30] });
}

/* ------------------------------------------------------------ pages */
async function pageHome() {
  $app.innerHTML = loading("Loading museums…");
  const museums = await api("/museums");
  const cities = [...new Set(museums.map((m) => m.city).filter(Boolean))].sort();
  const totalArt = museums.reduce((s, m) => s + (Number(m.artifact_count) || 0), 0);
  const totalPeople = museums.reduce((s, m) => s + (Number(m.person_count) || 0), 0);
  let city = "", q = "";

  $app.innerHTML = `
    <section class="hero">
      <h1>Egypt's museums, connected.</h1>
      <p>Explore museums and temples across Egypt, the artifacts they hold and the people behind them, then plan your journey.</p>
      <div class="stats">
        <div class="stat"><b>${museums.length}</b><span>museums & sites</span></div>
        <div class="stat"><b>${fmt(totalArt)}</b><span>artifacts</span></div>
        <div class="stat"><b>${fmt(totalPeople)}</b><span>people</span></div>
      </div>
    </section>
    <div id="map" class="map"></div>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="Search museums…">
      <div class="chips" id="chips">
        <button class="chip on" data-city="">All</button>
        ${cities.map((c) => `<button class="chip" data-city="${esc(c)}">${esc(c)}</button>`).join("")}
      </div>
    </div>
    <div id="list"></div>`;

  drawMap("map", museums);
  const render = () => {
    const items = museums.filter((m) =>
      (!city || m.city === city) &&
      (!q || `${m.museum_name} ${m.city} ${m.address}`.toLowerCase().includes(q)));
    document.getElementById("list").innerHTML = grid(items, museumCard, "No museums match your search.");
  };
  document.getElementById("q").oninput = (e) => { q = e.target.value.toLowerCase(); render(); };
  document.getElementById("chips").onclick = (e) => {
    if (!e.target.dataset || e.target.dataset.city === undefined) return;
    city = e.target.dataset.city;
    document.querySelectorAll("#chips .chip").forEach((c) => c.classList.toggle("on", c === e.target));
    render();
  };
  render();
}

async function pageMuseum(id) {
  $app.innerHTML = loading("Loading museum…");
  const m = await api(`/museums/${encodeURIComponent(id)}`);
  $app.innerHTML = `
    <a class="back" href="#/">← All museums</a>
    <div class="detail-head">
      <div>
        <h1>${esc(m.museum_name)}</h1>
        <div class="meta">${esc([m.city, m.governorate, m.country].filter(Boolean).join(", "))}</div>
      </div>
      <a class="btn" href="#/planner?museum=${encodeURIComponent(m.museum_id)}">Plan a trip here</a>
    </div>
    <div class="facts">
      <div class="fact"><small>Address</small>${esc(m.address || "—")}</div>
      <div class="fact"><small>Artifacts</small>${fmt(m.artifact_count)}</div>
      <div class="fact"><small>People</small>${fmt(m.person_count)}</div>
      ${extraFacts(m, ["museum_name", "city", "governorate", "country", "address", "artifact_count", "person_count"])}
    </div>
    <div id="map" class="map small"></div>
    <div class="tabs" id="tabs">
      <button class="tab on" data-tab="artifacts">Artifacts</button>
      <button class="tab" data-tab="people">People</button>
      <button class="tab" data-tab="hotels">Hotels nearby</button>
    </div>
    <div id="tabbody"></div>`;
  drawMap("map", [m], 14);

  const body = document.getElementById("tabbody");
  const show = async (tab) => {
    document.querySelectorAll("#tabs .tab").forEach((t) => t.classList.toggle("on", t.dataset.tab === tab));
    body.innerHTML = loading();
    try {
      const rows = await api(`/museums/${encodeURIComponent(id)}/${tab}`);
      if (tab === "artifacts") body.innerHTML = grid(rows, (a) => artifactCard(a), "No artifacts recorded yet.");
      if (tab === "people") body.innerHTML = grid(rows, (p) => personCard(p), "No people recorded yet.");
      if (tab === "hotels") body.innerHTML = grid(
        rows.sort((a, b) => (hotelPrice(a) ?? 1e12) - (hotelPrice(b) ?? 1e12)), (h) => hotelCard(h), "No hotels found nearby.");
    } catch (e) { body.innerHTML = errorBox(e); }
  };
  document.getElementById("tabs").onclick = (e) => e.target.dataset.tab && show(e.target.dataset.tab);
  show("artifacts");
}

async function pageArtifacts() {
  $app.innerHTML = loading("Loading artifacts…");
  const [rows, byId] = await Promise.all([api("/artifacts"), museumsById()]);
  const dynasties = [...new Set(rows.map((a) => a.dynasty).filter(Boolean))].sort();
  $app.innerHTML = `
    <h1>Artifacts</h1>
    <p class="meta">${rows.length} artifacts across Egypt's museums.</p>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="Search by name, material, findspot…">
      <select id="mus"><option value="">All museums</option>
        ${Object.values(byId).map((m) => `<option value="${esc(m.museum_id)}">${esc(m.museum_name)}</option>`).join("")}</select>
      <select id="dyn"><option value="">All dynasties</option>
        ${dynasties.map((d) => `<option>${esc(d)}</option>`).join("")}</select>
    </div>
    <div id="list"></div>`;
  const render = () => {
    const q = document.getElementById("q").value.toLowerCase();
    const mus = document.getElementById("mus").value, dyn = document.getElementById("dyn").value;
    const items = rows.filter((a) => (!mus || a.museum_id === mus) && (!dyn || a.dynasty === dyn) &&
      (!q || [a.artifact_name, a.artifact_type, a.material, a.findspot, a.dynasty].join(" ").toLowerCase().includes(q)));
    document.getElementById("list").innerHTML = grid(items, (a) => artifactCard(a, byId), "No artifacts match.");
  };
  ["q", "mus", "dyn"].forEach((id) => (document.getElementById(id).oninput = render));
  render();
}

async function pageArtifact(id) {
  $app.innerHTML = loading("Loading artifact…");
  const [a, byId] = await Promise.all([api(`/artifacts/${id}`), museumsById()]);
  const m = byId[a.museum_id];
  $app.innerHTML = `
    <a class="back" href="${m ? `#/museum/${encodeURIComponent(m.museum_id)}` : "#/artifacts"}">← ${m ? esc(m.museum_name) : "All artifacts"}</a>
    <h1>${esc(a.artifact_name)}</h1>
    <div class="meta">${esc(a.artifact_type || "")}${m ? ` · <a href="#/museum/${encodeURIComponent(m.museum_id)}">${esc(m.museum_name)}</a>` : ""}</div>
    <div class="facts">
      ${extraFacts(a, ["artifact_name", "artifact_type", "about"])}
    </div>
    ${a.about ? `<div class="panel about">${esc(a.about)}</div>` : ""}
    ${a.sources && a.sources !== "unknown" ? `<p class="source">Sources: ${esc(a.sources)}</p>` : ""}
    <h2>Related people</h2>
    <div id="people">${loading()}</div>`;
  try {
    const people = await api(`/artifacts/${id}/people`);
    document.getElementById("people").innerHTML = grid(people, (p) => personCard(p, byId), "No people linked to this artifact.");
  } catch (e) { document.getElementById("people").innerHTML = errorBox(e); }
}

async function pagePeople() {
  $app.innerHTML = loading("Loading people…");
  const [rows, byId] = await Promise.all([api("/people"), museumsById()]);
  $app.innerHTML = `
    <h1>People</h1>
    <p class="meta">Kings, queens, gods and discoverers connected to the collections.</p>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="Search people…">
      <select id="mus"><option value="">All museums</option>
        ${Object.values(byId).map((m) => `<option value="${esc(m.museum_id)}">${esc(m.museum_name)}</option>`).join("")}</select>
    </div>
    <div id="list"></div>`;
  const render = () => {
    const q = document.getElementById("q").value.toLowerCase(), mus = document.getElementById("mus").value;
    const items = rows
      .filter((p) => (!mus || p.museum_id === mus) && (!q || Object.values(p).join(" ").toLowerCase().includes(q)))
      .sort((a, b) => personName(a).localeCompare(personName(b)));
    document.getElementById("list").innerHTML = grid(items, (p) => personCard(p, byId), "No people match.");
  };
  ["q", "mus"].forEach((id) => (document.getElementById(id).oninput = render));
  render();
}

async function pagePerson(id) {
  $app.innerHTML = loading("Loading…");
  const [p, byId] = await Promise.all([api(`/people/${id}`), museumsById()]);
  const m = byId[p.museum_id];
  const about = first(p, ["about", "biography", "description", "summary"]);
  $app.innerHTML = `
    <a class="back" href="#/people">← All people</a>
    <h1>${esc(personName(p))}</h1>
    <div class="meta">${esc(personRole(p) || "")}${m ? ` · <a href="#/museum/${encodeURIComponent(m.museum_id)}">${esc(m.museum_name)}</a>` : ""}</div>
    <div class="facts">${extraFacts(p, ["person_name", "name", "full_name", "about", "biography", "description", "summary"])}</div>
    ${about ? `<div class="panel about">${esc(about)}</div>` : ""}
    <h2>Related artifacts</h2>
    <div id="arts">${loading()}</div>`;
  try {
    const arts = await api(`/people/${id}/artifacts`);
    document.getElementById("arts").innerHTML = grid(arts, (a) => artifactCard(a, byId), "No artifacts linked to this person.");
  } catch (e) { document.getElementById("arts").innerHTML = errorBox(e); }
}

async function pageHotels() {
  $app.innerHTML = loading("Loading hotels…");
  const [rows, byId] = await Promise.all([api("/hotels"), museumsById()]);
  $app.innerHTML = `
    <h1>Hotels</h1>
    <p class="meta">Places to stay near each museum. Want the full trip worked out? <a href="#/planner">Try the Trip Planner →</a></p>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="Search hotels…">
      <select id="mus"><option value="">Near any museum</option>
        ${Object.values(byId).map((m) => `<option value="${esc(m.museum_id)}">${esc(m.museum_name)}</option>`).join("")}</select>
      <input id="max" type="number" min="0" placeholder="Max price / night" style="width:170px">
      <select id="sort"><option value="price">Cheapest first</option><option value="rating">Best rated first</option></select>
    </div>
    <div id="list"></div>`;
  const render = () => {
    const q = document.getElementById("q").value.toLowerCase(), mus = document.getElementById("mus").value;
    const max = Number(document.getElementById("max").value) || Infinity, sort = document.getElementById("sort").value;
    const items = rows.filter((h) => (!mus || h.museum_id === mus) && (hotelPrice(h) ?? 0) <= max &&
      (!q || Object.values(h).join(" ").toLowerCase().includes(q)));
    items.sort(sort === "price"
      ? (a, b) => (hotelPrice(a) ?? 1e12) - (hotelPrice(b) ?? 1e12)
      : (a, b) => (Number(hotelRating(b)) || 0) - (Number(hotelRating(a)) || 0));
    document.getElementById("list").innerHTML = grid(items, (h) => hotelCard(h, byId), "No hotels match.");
  };
  ["q", "mus", "max", "sort"].forEach((id) => (document.getElementById(id).oninput = render));
  render();
}

async function pagePlanner(params) {
  $app.innerHTML = loading("Loading planner…");
  const museums = await api("/museums");
  const preselect = params.get("museum");
  const byCity = {};
  museums.forEach((m) => (byCity[m.city || "Other"] ||= []).push(m));

  $app.innerHTML = `
    <h1>Trip Planner</h1>
    <p class="meta">Tell us your budget and how long you have, and we'll plan your journey: which museums to see each day and where to stay.</p>
    <div class="planner">
      <form class="panel form" id="form">
        <div class="row2">
          <div><label>Total budget</label><input id="budget" type="number" min="1" step="1" required placeholder="e.g. 800"></div>
          <div><label>Currency</label><select id="currency"><option>USD</option><option>EGP</option><option>EUR</option></select></div>
        </div>
        <div class="row2">
          <div><label>Days</label><input id="days" type="number" min="1" max="30" value="4" required></div>
          <div><label>Travellers</label><input id="travelers" type="number" min="1" max="20" value="2" required></div>
        </div>
        <label>Museums you want to visit <span class="meta">(leave empty and we'll choose)</span></label>
        <div class="checklist">
          ${Object.keys(byCity).sort().map((c) => `
            <div class="city">${esc(c)}</div>
            ${byCity[c].map((m) => `<label><input type="checkbox" value="${esc(m.museum_id)}" ${m.museum_id === preselect ? "checked" : ""}> ${esc(m.museum_name)}</label>`).join("")}
          `).join("")}
        </div>
        <label>Anything else? <span class="meta">(optional)</span></label>
        <textarea id="notes" rows="3" placeholder="e.g. We love Tutankhamun, travelling with kids, prefer quiet hotels…"></textarea>
        <div style="margin-top:1.2rem"><button class="btn" id="go" type="submit">Plan my trip</button></div>
      </form>
      <div id="result" class="panel">
        <p class="empty">Your plan will appear here.</p>
      </div>
    </div>`;

  document.getElementById("form").onsubmit = async (e) => {
    e.preventDefault();
    const btn = document.getElementById("go"), out = document.getElementById("result");
    const body = {
      budget: Number(document.getElementById("budget").value),
      currency: document.getElementById("currency").value,
      days: Number(document.getElementById("days").value),
      travelers: Number(document.getElementById("travelers").value),
      museum_ids: [...document.querySelectorAll(".checklist input:checked")].map((i) => i.value),
      cities: [],
      notes: document.getElementById("notes").value,
    };
    btn.disabled = true; btn.textContent = "Planning…";
    out.innerHTML = loading("Planning your journey…");
    try {
      const plan = await api("/planner", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      out.innerHTML = renderPlan(plan, body);
    } catch (err) { out.innerHTML = errorBox(err); }
    btn.disabled = false; btn.textContent = "Plan my trip";
  };
}

function renderPlan(plan, req) {
  const cur = plan.currency || req.currency;
  // the team AI may answer with plain text instead of a day list
  if (!Array.isArray(plan.days)) {
    const text = first(plan, ["text", "plan", "answer", "response", "output", "message"]);
    return `<h2 style="margin-top:0">Your trip</h2>
      <div class="ai-text">${esc(text != null ? (typeof text === "string" ? text : JSON.stringify(text, null, 2)) : JSON.stringify(plan, null, 2))}</div>`;
  }
  let lastHotel = null;
  return `
    <h2 style="margin-top:0">Your trip</h2>
    ${plan.summary ? `<p>${esc(plan.summary)}</p>` : ""}
    <div class="summary-box">
      <div class="stat-box"><small>Budget</small><b>${fmt(plan.budget ?? req.budget)} ${esc(cur)}</b></div>
      ${plan.estimated_hotel_cost != null ? `<div class="stat-box"><small>Hotels (est.)</small><b>${fmt(plan.estimated_hotel_cost)} ${esc(cur)}</b></div>` : ""}
      ${plan.remaining_budget != null ? `<div class="stat-box"><small>Left for tickets, food, transport</small><b style="color:${plan.remaining_budget < 0 ? "var(--red)" : "var(--nile)"}">${fmt(plan.remaining_budget)} ${esc(cur)}</b></div>` : ""}
    </div>
    <ol class="timeline">
      ${plan.days.map((d) => {
        const h = d.hotel, showHotel = h && h.name !== lastHotel;
        if (h) lastHotel = h.name;
        return `<li>
          <div class="day">Day ${esc(d.day)}${d.city ? ` · ${esc(d.city)}` : ""}</div>
          <ul>${(d.items || d.activities || []).map((it) => typeof it === "string" ? `<li>${esc(it)}</li>` :
            `<li>${it.type === "museum" && it.id ? `<a href="#/museum/${encodeURIComponent(it.id)}">${esc(it.name)}</a>` : esc(it.name)}</li>`).join("")}</ul>
          ${showHotel ? `<div class="hotel-line">🛏 ${esc(h.name)}${h.price_per_night != null ? ` · ${fmt(h.price_per_night)} ${esc(cur)}/night${h.rooms > 1 ? ` × ${h.rooms} rooms` : ""}` : ""}${h.link ? ` · <a href="${esc(h.link)}" target="_blank" rel="noopener">view</a>` : ""}</div>` : ""}
        </li>`;
      }).join("")}
    </ol>
    ${plan.notes && plan.notes.length ? `<div class="notes">${plan.notes.map((n) => `• ${esc(n)}`).join("<br>")}</div>` : ""}
    <p class="source">Planned by: ${plan.source === "team-ai" ? "Udjat AI planner" : "Udjat planner"}</p>`;
}

/* ------------------------------------------------------------ router */
async function router() {
  document.body.classList.remove("menu-open");
  const [path, qs] = (location.hash.slice(1) || "/").split("?");
  const params = new URLSearchParams(qs || "");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  const section = parts[0] || "home";
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const nav = a.dataset.nav;
    a.classList.toggle("active", nav === section || (nav === "home" && section === "museum") ||
      (nav === "artifacts" && section === "artifact") || (nav === "people" && section === "person"));
  });
  window.scrollTo(0, 0);
  try {
    if (section === "home") await pageHome();
    else if (section === "museum") await pageMuseum(parts[1]);
    else if (section === "artifacts") await pageArtifacts();
    else if (section === "artifact") await pageArtifact(parts[1]);
    else if (section === "people") await pagePeople();
    else if (section === "person") await pagePerson(parts[1]);
    else if (section === "hotels") await pageHotels();
    else if (section === "planner") await pagePlanner(params);
    else $app.innerHTML = `<h1>Page not found</h1><a href="#/">Back to museums</a>`;
  } catch (e) {
    $app.innerHTML = errorBox(e);
  }
}
window.addEventListener("hashchange", router);
router();
