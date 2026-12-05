/* Flight search box (museum page + trip planner).
   Asks our backend (/flights/...), which searches Google Flights live through SerpApi.
   Udjat never sells tickets: the Book button opens Google Flights, where the visitor books and pays. */
(() => {
  const ORIGIN_KEY = "udjat-flight-origin";
  const DATE_KEY = "udjat-flight-date";
  const PLANE = '<svg class="i-ticket" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 13.5 21 7.2a1.6 1.6 0 0 1 1 3L4.6 16.4 2.5 13.5Z"/><path d="m8.5 11.6-3-4.4 2-.7 5.3 2.7M10.6 14.8l1.6 4.7 2-.7 1-5.6"/><path d="M3 21h18"/></svg>';
  // a small airliner seen from above, nose to the right (drawn for Udjat)
  const JET = '<svg class="fl-jet" viewBox="0 0 32 32" aria-hidden="true"><path d="M30 16c0-1-1-1.6-2.2-1.6h-7.1L13.6 4.2h-2.8l3.5 10.2H8.6L6 11H3.8l1.6 5-1.6 5H6l2.6-3.4h5.7l-3.5 10.2h2.8l7.1-10.2h7.1C29 17.6 30 17 30 16Z"/></svg>';
  const SKY = `<div class="fl-sky" aria-hidden="true"><span class="fl-cloud c1"></span><span class="fl-cloud c2"></span><span class="fl-cloud c3"></span><span class="fl-flight"><span class="fl-trail"></span>${JET}</span></div>`;
  const AIRPORTS = [
    ["Jeddah", "JED"], ["Riyadh", "RUH"], ["Dammam", "DMM"], ["Medina", "MED"], ["Dubai", "DXB"], ["Abu Dhabi", "AUH"],
    ["Sharjah", "SHJ"], ["Doha", "DOH"], ["Kuwait", "KWI"], ["Bahrain", "BAH"], ["Muscat", "MCT"], ["Amman", "AMM"],
    ["Beirut", "BEY"], ["Baghdad", "BGW"], ["Istanbul", "IST"], ["London Heathrow", "LHR"], ["London Gatwick", "LGW"],
    ["Manchester", "MAN"], ["Paris", "CDG"], ["Frankfurt", "FRA"], ["Munich", "MUC"], ["Berlin", "BER"],
    ["Amsterdam", "AMS"], ["Brussels", "BRU"], ["Rome", "FCO"], ["Milan", "MXP"], ["Madrid", "MAD"],
    ["Barcelona", "BCN"], ["Vienna", "VIE"], ["Zurich", "ZRH"], ["Athens", "ATH"], ["Warsaw", "WAW"],
    ["Prague", "PRG"], ["Copenhagen", "CPH"], ["Stockholm", "ARN"], ["Oslo", "OSL"], ["New York", "JFK"],
    ["Washington", "IAD"], ["Chicago", "ORD"], ["Los Angeles", "LAX"], ["Toronto", "YYZ"], ["Delhi", "DEL"],
    ["Mumbai", "BOM"], ["Beijing", "PEK"], ["Shanghai", "PVG"], ["Tokyo", "NRT"], ["Seoul", "ICN"],
    ["Singapore", "SIN"], ["Kuala Lumpur", "KUL"], ["Sydney", "SYD"], ["Johannesburg", "JNB"], ["Nairobi", "NBO"],
    ["Addis Ababa", "ADD"], ["Casablanca", "CMN"], ["Tunis", "TUN"], ["Algiers", "ALG"], ["Khartoum", "KRT"],
    ["Cairo", "CAI"], ["Alexandria (Borg El Arab)", "HBE"], ["Hurghada", "HRG"], ["Sharm El Sheikh", "SSH"],
    ["Luxor", "LXR"], ["Aswan", "ASW"],
  ];

  const AIRPORT_AR = { CAI: "مطار القاهرة الدولي", SPX: "مطار سفنكس الدولي", LXR: "مطار الأقصر الدولي", ASW: "مطار أسوان الدولي",
    ABS: "مطار أبو سمبل", HBE: "مطار برج العرب الدولي", HRG: "مطار الغردقة الدولي", SSH: "مطار شرم الشيخ الدولي" };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n, cur) => `${Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 })} ${esc(cur)}`;
  const safeUrl = (v) => (typeof v === "string" && /^https:\/\//i.test(v) ? v : null);
  const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return isoDay(d); };
  const hhmm = (s) => (typeof s === "string" && /\d{2}:\d{2}$/.test(s) ? s.slice(-5) : "");
  const codeFrom = (text) => {
    const v = String(text || "").trim().toUpperCase();
    const m = v.match(/\(([A-Z]{3})\)\s*$/) || v.match(/^([A-Z]{3})$/);
    if (m) return m[1];
    const hit = AIRPORTS.find(([name]) => name.toUpperCase() === v);
    return hit ? hit[1] : null;
  };
  const savedOrigin = () => { try { return localStorage.getItem(ORIGIN_KEY) || ""; } catch { return ""; } };
  const saveOrigin = (v) => { try { localStorage.setItem(ORIGIN_KEY, v); } catch { /* optional */ } };
  const savedDate = () => { try { return localStorage.getItem(DATE_KEY) || ""; } catch { return ""; } };
  const datalist = (id) => `<datalist id="${id}">${AIRPORTS.map(([n, c]) => `<option value="${esc(n)} (${c})"></option>`).join("")}</datalist>`;
  /* the planner form saves "Flying from" and the travel date here; the plan's flight box then searches by itself */
  const remember = (origin, day) => {
    try {
      if (origin && String(origin).trim()) localStorage.setItem(ORIGIN_KEY, String(origin).trim());
      if (day) localStorage.setItem(DATE_KEY, day); else localStorage.removeItem(DATE_KEY);
    } catch { /* optional */ }
  };

  async function getJson(base, path, signal) {
    let res;
    try { res = await fetch(base + path, { signal }); } catch (e) {
      if (e?.name === "AbortError") throw e;
      throw new Error("network");
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(typeof data?.detail === "string" ? data.detail : `HTTP ${res.status}`);
    return data;
  }

  /* opts: museumId, museums (adds a "Flying to" list), isAr, apiBase, currency, outbound, returnDate, tripDays,
     travelers, baseCost, compact, autoSearch, title */
  function mount(el, opts) {
    if (!el || !(opts?.museumId || opts?.museums?.length)) return () => {};
    let museumId = opts.museumId || opts.museums[0].museum_id;
    const ar = Boolean(opts.isAr);
    const L = (en, arText) => (ar ? arText : en);
    const cur = opts.currency || "USD";
    const travelers = Math.max(1, Number(opts.travelers) || 1);
    const today = isoDay(new Date());
    const pickedDay = opts.autoSearch && savedDate() >= today ? savedDate() : "";
    const outbound = pickedDay || (opts.outbound && opts.outbound >= today ? opts.outbound : addDays(today, 30));
    const returnDate = opts.tripDays ? addDays(outbound, Math.max(1, Number(opts.tripDays))) : (opts.returnDate || "");
    const ctl = new AbortController();
    const uid = `fl-${Math.random().toString(36).slice(2, 8)}`;

    el.hidden = false;
    el.classList.add("flight-card");
    el.innerHTML = `${SKY}
      <div class="ticket-head">${PLANE}<h2>${esc(opts.title || (opts.compact ? L("Flights for this trip", "رحلات الطيران لهذه الرحلة") : L("Flights", "الطيران")))}</h2></div>
      <p class="ticket-note fl-airports" data-airports>${L("Finding the nearest airport…", "جاري البحث عن أقرب مطار…")}</p>
      <form class="fl-form${opts.museums ? " with-to" : ""}" novalidate>
        ${opts.museums ? `<label class="fl-field fl-to"><small>${L("Flying to", "السفر إلى")}</small>
          <select name="to">${opts.museums.map((m) => `<option value="${esc(m.museum_id)}"${m.museum_id === museumId ? " selected" : ""}>${esc(m.museum_name)}${m.city ? ` · ${esc(m.city)}` : ""}</option>`).join("")}</select></label>` : ""}
        <label class="fl-field fl-from"><small>${L("Flying from", "السفر من")}</small>
          <input type="text" name="origin" list="${uid}-list" autocomplete="off" placeholder="Jeddah (JED)" value="${esc(savedOrigin())}"></label>
        <label class="fl-field"><small>${L("Departure", "المغادرة")}</small>
          <input type="date" name="out" min="${today}" value="${outbound}"></label>
        <label class="fl-field"><small>${L("Return (optional)", "العودة (اختياري)")}</small>
          <input type="date" name="ret" min="${today}" value="${esc(returnDate)}"></label>
        <button class="btn small" type="submit">${L("Search flights", "ابحث عن رحلات")}</button>
        ${datalist(`${uid}-list`)}
      </form>
      <p class="fl-error" data-error role="alert" hidden></p>
      <div class="fl-results" data-results aria-live="polite"></div>
      <p class="ticket-note fl-foot">${L(
        "Prices are per person, live from Google Flights, and may change. You book and pay on Google Flights or the airline's site.",
        "الأسعار للفرد، مباشرة من Google Flights، وقد تتغير. الحجز والدفع يتمان على Google Flights أو موقع شركة الطيران.")}</p>`;

    const form = el.querySelector("form");
    const errEl = el.querySelector("[data-error]");
    const out = el.querySelector("[data-results]");
    const showErr = (msg) => { errEl.textContent = msg; errEl.hidden = !msg; };
    form.addEventListener("input", () => showErr(""));

    let destCodes = [];
    const showAirports = () => {
      const want = museumId;
      destCodes = [];
      getJson(opts.apiBase, `/flights/airports/${encodeURIComponent(want)}`, ctl.signal)
        .then((list) => {
          const box = el.querySelector("[data-airports]");
          if (!box || want !== museumId) return;
          destCodes = (list || []).map((a) => a.code);
          box.textContent = list?.length
            ? `${L("Nearest airport", "أقرب مطار")}: ${list.map((a) => `${ar ? AIRPORT_AR[a.code] || a.name : a.name} (${a.code})`).join(L(" or ", " أو "))}`
            : L("No airport is set for this site yet.", "لم يُحدَّد مطار لهذا الموقع بعد.");
        })
        .catch(() => { const box = el.querySelector("[data-airports]"); if (box) box.textContent = ""; });
    };
    showAirports();
    form.to?.addEventListener("change", () => { museumId = form.to.value; out.innerHTML = ""; showAirports(); });

    let request = 0;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const origin = codeFrom(form.origin.value);
      const dep = form.out.value, ret = form.ret.value;
      if (!origin) { showErr(L("Choose a city from the list, or type a 3-letter airport code such as JED.", "اختر مدينة من القائمة أو اكتب رمز المطار المكوّن من 3 أحرف مثل JED.")); return; }
      if (!dep || dep < today) { showErr(L("Choose a departure date from today on.", "اختر تاريخ مغادرة من اليوم فصاعدًا.")); return; }
      if (ret && ret < dep) { showErr(L("The return date must be after the departure date.", "يجب أن يكون تاريخ العودة بعد تاريخ المغادرة.")); return; }
      saveOrigin(form.origin.value.trim());
      const mine = ++request;
      const btn = form.querySelector("button");
      btn.disabled = true;
      out.innerHTML = `<div class="fl-loading" role="status">
          <b class="fl-code">${esc(origin)}</b>
          <span class="fl-route" aria-hidden="true"><span class="fl-dash"></span><span class="fl-route-jet">${JET}</span></span>
          <b class="fl-code">${esc(destCodes.filter((c) => c !== origin).join(" · ") || "…")}</b>
          <small>${L("Searching flights… this can take up to 20 seconds.", "جاري البحث عن الرحلات… قد يستغرق ذلك حتى 20 ثانية.")}</small>
        </div>`;
      const q = new URLSearchParams({ origin, museum_id: museumId, outbound_date: dep, adults: "1", currency: cur });
      if (ret) q.set("return_date", ret);
      try {
        const data = await getJson(opts.apiBase, `/flights/search?${q}`, ctl.signal);
        if (mine !== request) return;
        render(data);
      } catch (err) {
        if (err?.name === "AbortError" || mine !== request) return;
        out.innerHTML = "";
        showErr(err.message === "network"
          ? L("Can't reach the Udjat API right now. Try again in a moment.", "تعذّر الاتصال بخادم أوجات حالياً. حاول مرة أخرى بعد لحظات.")
          : err.message);
      } finally { if (mine === request) btn.disabled = false; }
    });

    function render(data) {
      const list = data?.flights || [];
      const more = safeUrl(data?.google_flights_url);
      if (!list.length) {
        out.innerHTML = `<p class="ticket-note">${L("No flights found for this date. Try another date or a nearby airport.", "لا توجد رحلات في هذا التاريخ. جرّب تاريخًا آخر أو مطارًا قريبًا.")}</p>`;
        return;
      }
      const kind = data.round_trip ? L("round trip", "ذهاب وعودة") : L("one way", "ذهاب فقط");
      const rows = list.map((f, idx) => {
        const stops = f.stops === 0 ? L("Direct", "مباشر")
          : `${f.stops} ${f.stops === 1 ? L("stop", "توقف") : L("stops", "توقفات")}${f.layovers?.length ? ` (${esc(f.layovers.join(", "))})` : ""}`;
        const book = safeUrl(f.book_url) || more;
        const logo = safeUrl(f.airline_logo);
        return `<div class="fl-row" style="--i:${idx}"><span class="fl-row-jet" aria-hidden="true">${JET}</span>
          ${logo ? `<img class="fl-logo" src="${esc(logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}
          <div class="fl-main"><b>${esc(f.airline)}${hhmm(f.depart_time) ? ` · ${esc(hhmm(f.depart_time))} → ${esc(hhmm(f.arrive_time))}` : ""}</b>
            <small>${stops}${f.duration ? ` · ${esc(f.duration)}` : ""} · ${esc(f.from_code || "")} → ${esc(f.to_code || "")}</small></div>
          ${f.cheapest ? `<span class="fl-badge">${L("Cheapest", "الأرخص")}</span>` : ""}
          <div class="fl-price"><b>${money(f.price, data.currency || cur)}</b><small>${kind}</small></div>
          ${book ? `<a class="btn small" href="${esc(book)}" target="_blank" rel="noopener noreferrer">${L("Book ↗", "احجز ↗")}</a>` : ""}
        </div>`;
      }).join("");
      const cheapest = list.reduce((a, b) => (b.price < a.price ? b : a));
      const flightsTotal = cheapest.price * travelers;
      const total = opts.baseCost != null ? `<div class="fl-total">
          <span>${L("Cheapest flight", "أرخص رحلة")} <b>${money(cheapest.price, data.currency || cur)}</b> × ${travelers} = <b>${money(flightsTotal, data.currency || cur)}</b></span>
          <span>${L("Trip total with flights", "إجمالي الرحلة مع الطيران")} <b>${money(Number(opts.baseCost) + flightsTotal, data.currency || cur)}</b></span>
        </div>` : "";
      out.innerHTML = `<div class="fl-list">${rows}</div>${total}${more ? `<p class="ticket-note"><a href="${esc(more)}" target="_blank" rel="noopener noreferrer">${L("See all flights on Google Flights ↗", "اعرض كل الرحلات على Google Flights ↗")}</a></p>` : ""}`;
    }

    if (opts.autoSearch && codeFrom(form.origin.value)) form.requestSubmit();
    return () => ctl.abort();
  }

  window.UdjatFlights = { mount, remember, datalist, savedOrigin, savedDate };
})();
