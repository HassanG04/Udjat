/* Copyright (c) 2026 Udjat contributors. All rights reserved. */
async function fetchAuthText(path) {
  const headers = authHeaders(path, {}, true);
  const res = await fetch(API + path, { headers }).catch(wrapNetworkError);
  if (!res.ok) {
    if (res.status === 401) clearSession();
    const errPayload = await res.json().catch(() => null);
    const err = new Error(parseErrorDetail(errPayload, res.status));
    err.status = res.status;
    throw err;
  }
  return res.text();
}

function parseCsv(text) {
  const clean = String(text || "").replace(/^\ufeff/, "").trim();
  if (!clean) return [];
  const rows = [];
  let row = [], cell = "", inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  row.push(cell); rows.push(row);
  const [header, ...body] = rows;
  if (!header?.length) return [];
  return body.filter((r) => r.length && r.some((v) => v !== ""))
    .map((r) => Object.fromEntries(header.map((k, idx) => [k.trim(), r[idx] ?? ""])));
}

/* ================================================================ face check (for the team)
   Open #/face-check. It looks for a face in every person's photos with the same face finder the website uses,
   then gives the SQL that saves the best photo per person in Databricks. After running it, everyone who has a
   usable face is marked "Speaks" for all visitors. */
async function pageFaceCheck(page) {
  $app.innerHTML = `<header class="page-head"><h1>Face check</h1>
      <p>Finds a talking face for every person, using all the photos the avatar notebook downloaded. It runs in this browser and takes a few minutes. Keep this tab open until it finishes.</p></header>
    <button class="btn" type="button" id="fc-start">Check all photos</button>
    <p class="meta" id="fc-progress" aria-live="polite"></p>
    <div id="fc-result"></div>`;
  document.getElementById("fc-start").onclick = async (event) => {
    event.target.disabled = true;
    const progress = document.getElementById("fc-progress"), result = document.getElementById("fc-result");
    try {
      const [people, photos] = await Promise.all([api("/people"), api("/photos")]);
      const byPerson = new Map();
      photos.forEach((ph) => { const key = String(ph.person_id); if (!byPerson.has(key)) byPerson.set(key, []); byPerson.get(key).push(ph); });
      if (!(await faceLandmarker())) throw new Error("The face finder could not load. Check the internet connection and try again.");
      const rows = [], sql = [];
      for (const [n, person] of people.entries()) {
        if (page !== activePage) return;
        progress.textContent = `Checking ${n + 1} of ${people.length}: ${personName(person)}`;
        const options = (byPerson.get(String(person.person_id)) || [])
          .filter((ph) => safeUrl(ph.image_url) && !ph.looks_like_remains && !NOT_PORTRAIT.test(ph.image_url));
        let found = null;
        for (const ph of options.slice(0, 8)) {
          const im = await loadPhoto(ph.image_url);
          if (!im?.crossOrigin) continue;
          const pts = await findFacePoints(im, null).catch(() => null);
          if (pts) { found = ph; break; }
        }
        const id = Number(person.person_id);
        if (!Number.isFinite(id)) continue;
        if (found) {
          sql.push(`UPDATE udjat.gold.person_avatar_candidate SET chosen = (candidate_no = ${Number(found.candidate_no)}) WHERE person_id = ${id};`);
          rememberTalk(person, true);
        } else if (options.length) {
          sql.push(`UPDATE udjat.gold.person_avatar_candidate SET chosen = false WHERE person_id = ${id};`);
          rememberTalk(person, false);
        }
        rows.push({ person, found, tried: options.length });
      }
      const talking = rows.filter((r) => r.found).length;
      progress.textContent = `Done: ${talking} of ${rows.length} people have a face that can talk.`;
      const text = sql.join("\n");
      result.innerHTML = `
        <h2 class="section">Save it for every visitor</h2>
        <p>Copy this, paste it in the Databricks SQL Editor and click Run all. Then run the <b>udjat_person_avatars</b> notebook once, so the website reads the new choices. The site picks them up within 5 minutes.</p>
        <textarea id="fc-sql" rows="10" readonly style="width:100%;font-family:monospace">${esc(text)}</textarea>
        <div class="guide-actions" style="justify-content:flex-start;margin:.6rem 0 2rem">
          <button class="btn" type="button" id="fc-copy">Copy SQL</button>
          <a class="btn ghost" download="face_check.sql" href="data:text/plain;charset=utf-8,${encodeURIComponent(text)}">Download as a file</a>
        </div>
        <h2 class="section">Results</h2>
        <ul class="credits-list">${rows.map((r) => `<li><a href="#/person/${encodeURIComponent(r.person.person_id)}">${esc(personName(r.person))}</a>:
          ${r.found ? `talks (photo ${esc(r.found.candidate_no)})` : r.tried ? "no face found" : "no photos"}</li>`).join("")}</ul>`;
      document.getElementById("fc-copy").onclick = async (e) => {
        try { await navigator.clipboard.writeText(text); e.target.textContent = "Copied"; }
        catch { document.getElementById("fc-sql").select(); }
      };
    } catch (error) {
      progress.textContent = "";
      result.innerHTML = errorBox(error);
      event.target.disabled = false;
    }
  };
}

function svgTrendChart(rows, series, emptyLabel) {
  if (!rows?.length) return `<div class="pbi-empty">${esc(emptyLabel)}</div>`;
  const W = 640, H = 220, P = { t: 18, r: 18, b: 32, l: 38 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const maxVal = Math.max(1, ...rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0)));
  const xAt = (i) => P.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
  const yAt = (v) => P.t + ih - (Number(v) / maxVal) * ih;
  const grid = [0, 0.5, 1].map((g) => {
    const y = P.t + ih * (1 - g);
    return `<line x1="${P.l}" y1="${y}" x2="${W - P.r}" y2="${y}" stroke="currentColor" stroke-opacity=".14" stroke-dasharray="3 3"/>
      <text x="${P.l - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="currentColor" opacity=".65">${Math.round(maxVal * g)}</text>`;
  }).join("");
  const lines = series.map((s) => {
    const pts = rows.map((r, i) => `${xAt(i).toFixed(1)},${yAt(r[s.key] || 0).toFixed(1)}`);
    const dots = rows.map((r, i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(r[s.key] || 0).toFixed(1)}" r="3.4" fill="${s.color}"><title>${esc(r.activity_date)}: ${esc(s.label)} = ${fmt(r[s.key] || 0)}</title></circle>`).join("");
    return `<polyline fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(" ")}"/>${dots}`;
  }).join("");
  const xLabels = rows.filter((_, i) => i === 0 || i === rows.length - 1 || i === Math.floor(rows.length / 2)).map((r) => {
    const idx = rows.indexOf(r);
    return `<text x="${xAt(idx).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="currentColor" opacity=".7">${esc(String(r.activity_date || "").slice(5))}</text>`;
  }).join("");
  return `<svg class="pbi-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map((s) => s.label).join(", "))}">${grid}${lines}${xLabels}</svg>
    <div class="pbi-legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join("")}</div>`;
}

function pbiBarsHTML(items, valueKey, labelKey, subKey = "", formatVal = (v) => fmt(v)) {
  if (!items?.length) return `<p class="meta">—</p>`;
  const maxV = Math.max(0.0001, ...items.map((it) => Number(it[valueKey]) || 0));
  return `<div class="pbi-bars">${items.map((it) => {
    const val = Number(it[valueKey]) || 0;
    const w = Math.max(2, (val / maxV) * 100);
    return `<div class="pbi-bar-row">
      <div class="pbi-bar-head"><span><b>${esc(it[labelKey])}</b>${subKey && it[subKey] ? ` <small class="meta">· ${esc(it[subKey])}</small>` : ""}</span><span>${esc(formatVal(val, it))}</span></div>
      <div class="pbi-bar-track"><span style="width:${w.toFixed(1)}%"></span></div>
    </div>`;
  }).join("")}</div>`;
}

async function pageAdmin(page, params = new URLSearchParams()) {
  const isAr = currentLang === "ar";
  const session = getSession();
  if (!session?.access_token) {
    $app.innerHTML = `
      <header class="page-head"><h1>${isAr ? "لوحة تحكم المشرف والتحليلات" : "Admin Analytics & Power BI"}</h1>
      <p>${isAr ? "يلزم تسجيل الدخول بحساب مشرف للوصول إلى التنبؤات وتقارير Power BI." : "Administrator sign-in is required to view forecasting intelligence, metrics, and Power BI reports."}</p></header>
      <div class="panel"><a class="btn" href="#/login?next=admin">${esc(t("nav_login"))}</a></div>`;
    return;
  }
  const days = [7, 30, 90, 365].includes(Number(params.get("days"))) ? Number(params.get("days")) : 30;
  let activePbiPage = ["activity", "interest", "quality"].includes(params.get("pbi")) ? params.get("pbi") : "interest";
  $app.innerHTML = loading(isAr ? "جاري تحميل لوحة التحليلات والتنبؤ" : "Loading admin analytics & forecasting dashboard");
  let dash, museums, tripCsv;
  try {
    [dash, museums, tripCsv] = await Promise.all([
      api(`/admin/dashboard?days=${days}`, { auth: true }),
      api("/museums").catch(() => []),
      fetchAuthText("/admin/exports/trip_activity").catch(() => ""),
    ]);
  } catch (err) {
    if (page !== activePage) return;
    if (err.status === 403 || err.status === 401) {
      $app.innerHTML = `
        <header class="page-head"><h1>${isAr ? "صلاحيات المشرف مطلوبة" : "Administrator Access Required"}</h1></header>
        <div class="panel">
          <p>${esc(err.message)}</p>
          <p class="meta">${isAr ? "يمكن ترقية أو إنشاء حساب مشرف فقط من سطر الأوامر الآمن على الخادم." : "Admin accounts are provisioned strictly via trusted CLI (`python Backend/manage_accounts.py create-admin`)."}</p>
          <div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:1rem">
            <a class="btn" href="#/account">${isAr ? "العودة لحسابي" : "Back to My Account"}</a>
            <a class="btn ghost" href="#/login?next=admin">${isAr ? "تبديل الحساب" : "Switch account"}</a>
          </div>
        </div>`;
      return;
    }
    throw err;
  }
  if (page !== activePage) return;

  const byMuseum = Object.fromEntries((museums || []).map((m) => [m.museum_id, m]));
  const summary = dash.summary || {};
  const model = dash.model || {};
  const mMetrics = model.metrics || {};
  const forecast = (dash.interest_forecast || dash.destination_forecast || []).map((row) => ({
    ...row,
    share_pct: Number(row.forecast_share || 0) * 100,
    total_signals: Number(row.liking_travelers || 0) + Number(row.wishing_travelers || 0) + Number(row.visiting_travelers || 0),
    artifact_count: Number(byMuseum[row.museum_id]?.artifact_count || 0),
  }));
  const rankedForecast = [...forecast].sort((a, b) =>
    (b.share_pct - a.share_pct) || (b.total_signals - a.total_signals) || (b.artifact_count - a.artifact_count));
  const topPlace = rankedForecast[0] || null;
  const catGroups = Object.values(rankedForecast.reduce((acc, r) => {
    const k = r.interest || "Other";
    const cur = (acc[k] ||= { name: k, share: 0, signals: 0, count: 0 });
    cur.share += r.share_pct; cur.signals += r.total_signals; cur.count += 1;
    return acc;
  }, {})).sort((a, b) => (b.share - a.share) || (b.signals - a.signals));
  const cityGroups = Object.values(rankedForecast.reduce((acc, r) => {
    const k = r.city || "Other";
    const cur = (acc[k] ||= { name: cityLabel(k), share: 0, signals: 0, count: 0 });
    cur.share += r.share_pct; cur.signals += r.total_signals; cur.count += 1;
    return acc;
  }, {})).sort((a, b) => (b.share - a.share) || (b.signals - a.signals));
  const tripRows = parseCsv(tripCsv).map((r) => ({
    activity_date: r.activity_date,
    saved_trips: Number(r.saved_trips || 0),
    trip_planners: Number(r.trip_planners || 0),
  }));
  const dailyRows = dash.daily_activity || [];
  const citiesList = uniq(rankedForecast.map((r) => r.city));
  const fmtPct = (v) => v == null || Number.isNaN(Number(v)) ? "—" : `${(Number(v) * 100).toFixed(1)}%`;
  const fmtDate = (ts) => ts ? new Date(Number(ts) * 1000).toLocaleString(isAr ? "ar-EG" : undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
  const statusLabels = {
    trained: isAr ? "مُدرَّب ونشط" : "Trained & active",
    not_trained: isAr ? "غير مُدرَّب بعد" : "Not trained yet",
    insufficient_data: isAr ? "البيانات غير كافية للتدريب" : "Insufficient history",
    baseline_preferred: isAr ? "القواعد المرجعية مفضّلة" : "Baseline preferred",
  };
  const reasonText = (status, rawReason) => {
    if (!isAr) {
      return rawReason || "Uses learned next-intent weights when trained, or explainable interaction rules while gathering data.";
    }
    return ({
      trained: "اجتاز التقييم الزمني مقارنة بخط الأساس الشائع ويعمل الآن في التوصيات.",
      insufficient_data: "يلزم وجود ٣٠ مثالاً على الأقل لتفاعلات متتالية من ٥ مسافرين وموقعين مختلفين لتدريب النموذج.",
      baseline_preferred: "أداء النموذج الحالي أقل من خط الأساس الشائع؛ القواعد التفسيرية لا تزال فعالة.",
      not_trained: "يعتمد الترتيب على التفاعلات الفعلية أو القواعد المرجعية حتى تتوفر بيانات تدريب كافية.",
    })[status] || rawReason || "يعتمد الترتيب على التفاعلات الفعلية والقواعد التفسيرية.";
  };
  const savedPbiUrl = (() => { try { return safeUrl(localStorage.getItem("udjat-pbi-url") || ""); } catch { return null; } })();

  $app.innerHTML = `
    <header class="page-head admin-head">
      <div>
        <span class="role-badge admin">${isAr ? "مركز تحليلات المشرف والذكاء الاصطناعي" : "Admin Intelligence & Power BI"}</span>
        <h1>${isAr ? "لوحة التحليلات، توقّع الطلب، وتقرير Power BI" : "Admin Analytics, Demand Forecast & Power BI"}</h1>
        <p>${isAr ? "تحليل مباشر لإقبال المسافرين، التنبؤ بالوجهات والخدمات الأكثر جذباً للحجوزات، وعرض تقرير Power BI ذي الصفحات الثلاث." : "Monitor live traveler activity, run the next-destination AI forecasting model to see which destinations are most likely to draw bookings & nearby services, and explore the 3-page Power BI report."}</p>
      </div>
      <div class="admin-toolbar">
        <div class="days-switch" role="group" aria-label="${isAr ? "النطاق الزمني" : "Timeframe"}">
          ${[7, 30, 90, 365].map((d) => `<button type="button" class="chip${days === d ? " on" : ""}" data-days="${d}">${d}${isAr ? "ي" : "d"}</button>`).join("")}
        </div>
        <button type="button" class="btn" id="train-model-btn">${isAr ? "تدريب / تحديث نموذج التنبؤ" : "Retrain forecasting model"}</button>
      </div>
    </header>

    <div id="train-banner" class="notes admin-train-note">
      <strong>${isAr ? "حالة نموذج التنبؤ بالاهتمامات:" : "Forecasting model status:"}</strong>
      <span class="status-pill st-${esc(model.status || "not_trained")}">${esc(statusLabels[model.status] || model.status || "not_trained")}</span>
      <span>${esc(reasonText(model.status, mMetrics.reason))}</span>
    </div>

    <section class="kpi-grid" aria-label="${isAr ? "مؤشرات الأداء الرئيسية" : "Summary KPIs"}">
      <article class="panel kpi-card"><small>${isAr ? "إجمالي المسافرين" : "Total travelers"}</small><strong>${fmt(summary.total_travelers)}</strong><span>${isAr ? `+${fmt(summary.registrations)} خلال ${days} يوم` : `+${fmt(summary.registrations)} joined (${days}d UTC)`}</span></article>
      <article class="panel kpi-card"><small>${isAr ? "المسافرون النشطون الفريدون" : "Unique active travelers"}</small><strong>${fmt(summary.active_travelers)}</strong><span>${isAr ? `أعضاء مميزون خلال ${days} يوم` : `Distinct users in ${days}d window`}</span></article>
      <article class="panel kpi-card"><small>${isAr ? "تفاعلات المواقع" : "Recorded events"}</small><strong>${fmt(summary.events)}</strong><span>${isAr ? "مشاهدة · إعجاب · مفضلة · زيارة" : "Views, likes, wishlists & visits"}</span></article>
      <article class="panel kpi-card"><small>${isAr ? "الرحلات المحفوظة" : "Saved trips"}</small><strong>${fmt(summary.saved_trips)}</strong><span>${isAr ? `${fmt(summary.trip_planners)} مخطط رحلة فريد` : `${fmt(summary.trip_planners)} unique trip planners`}</span></article>
      <article class="panel kpi-card"><small>${isAr ? "الوجهة الأعلى توقعاً" : "Top forecasted place"}</small><strong class="kpi-place">${esc(topPlace?.museum_name || "—")}</strong><span>${topPlace ? `${topPlace.share_pct.toFixed(1)}% ${isAr ? "حصة الطلب النسبي" : "relative affinity share"}` : "—"}</span></article>
      <article class="panel kpi-card"><small>${isAr ? "معدل الإصابة @3 / MRR" : "Hit Rate @3 / MRR"}</small><strong>${mMetrics.hit_rate_at_3 != null ? `${fmtPct(mMetrics.hit_rate_at_3)} / ${Number(mMetrics.mrr || 0).toFixed(2)}` : "—"}</strong><span>${isAr ? `خط الأساس: ${fmtPct(mMetrics.baseline_hit_rate_at_3)}` : `Baseline @3: ${fmtPct(mMetrics.baseline_hit_rate_at_3)}`}</span></article>
    </section>

    <section class="panel pbi-workspace" style="margin-top:1.5rem">
      <div class="pbi-chrome">
        <div class="pbi-title-wrap">
          <span class="pbi-badge">${isAr ? "Power BI · ٣ صفحات" : "Power BI · 3 Pages"}</span>
          <h2>${isAr ? "تقرير Power BI التفاعلي (Udjat.pbip)" : "Three-Page Power BI Analytics Workspace"}</h2>
        </div>
        <div class="pbi-tabs" role="tablist">
          <button type="button" class="tab${activePbiPage === "activity" ? " on" : ""}" data-pbi-tab="activity" role="tab">1. ${isAr ? "نشاط المسافرين" : "Traveler activity"}</button>
          <button type="button" class="tab${activePbiPage === "interest" ? " on" : ""}" data-pbi-tab="interest" role="tab">2. ${isAr ? "اهتمامات الوجهات والتوقع" : "Destination interest"}</button>
          <button type="button" class="tab${activePbiPage === "quality" ? " on" : ""}" data-pbi-tab="quality" role="tab">3. ${isAr ? "جودة النموذج والرحلات" : "Model quality & saved trips"}</button>
        </div>
      </div>

      <div class="pbi-page" id="pbi-page-activity" ${activePbiPage === "activity" ? "" : "hidden"}>
        <div class="pbi-grid-2">
          <div class="pbi-visual">
            <h3>${isAr ? "النشاط اليومي (المستخدمون النشطون والتفاعلات والتسجيلات)" : "Daily Activity Trend (Signups, Active Users & Events)"}</h3>
            ${svgTrendChart(dailyRows, [
              { key: "events", label: isAr ? "التفاعلات" : "Events", color: "#D4AF37" },
              { key: "active_users", label: isAr ? "المستخدمون النشطون" : "Active users", color: "#0B6E4F" },
              { key: "signups", label: isAr ? "التسجيلات" : "Signups", color: "#1F6BA0" },
            ], isAr ? "لا توجد أنشطة يومية مسجلة بعد في هذه الفترة." : "No daily activity recorded in this timeframe yet.")}
          </div>
          <div class="pbi-visual">
            <h3>${isAr ? "إشارات النية (الإعجابات وقوائم الرغبات والزيارات)" : "Traveler Intent Signals (Likes, Wishlists & Visits)"}</h3>
            ${svgTrendChart(dailyRows, [
              { key: "wishlists", label: isAr ? "قوائم الرغبات" : "Wishlists", color: "#C9A227" },
              { key: "likes", label: isAr ? "الإعجابات" : "Likes", color: "#12936A" },
              { key: "visits", label: isAr ? "الزيارات" : "Visits", color: "#7C5B32" },
            ], isAr ? "ستظهر إشارات الإعجاب وقائمة الرغبات هنا عند تفاعل المسافرين." : "Wishlist, like, and visit curves appear once travelers interact with destinations.")}
          </div>
        </div>
      </div>

      <div class="pbi-page" id="pbi-page-interest" ${activePbiPage === "interest" ? "" : "hidden"}>
        <div class="pbi-grid-2">
          <div class="pbi-visual">
            <h3>${isAr ? "أكثر الوجهات المتوقع اختيارها وحجزها (% من الطلب النسبي)" : "Top Predicted Destinations (Relative Demand Share)"}</h3>
            ${pbiBarsHTML(rankedForecast.slice(0, 8), "share_pct", "museum_name", "city", (v) => `${v.toFixed(1)}%`)}
          </div>
          <div class="pbi-visual">
            <h3>${isAr ? "الطلب حسب الفئة والمدينة" : "Predicted Interest by Heritage Category & City"}</h3>
            ${pbiBarsHTML(catGroups, "share", "name", "", (v, it) => `${v.toFixed(1)}% · ${fmt(it.signals)} ${isAr ? "تفاعل" : "signals"}`)}
            <h4 style="margin:1.1rem 0 .45rem">${isAr ? "توزيع المدن" : "Demand by City"}</h4>
            ${pbiBarsHTML(cityGroups.slice(0, 5), "share", "name", "", (v) => `${v.toFixed(1)}%`)}
          </div>
        </div>
      </div>

      <div class="pbi-page" id="pbi-page-quality" ${activePbiPage === "quality" ? "" : "hidden"}>
        <div class="pbi-health-cards">
          <div class="pbi-mini"><small>${isAr ? "الحالة" : "Status"}</small><b>${esc(statusLabels[model.status] || model.status || "not_trained")}</b></div>
          <div class="pbi-mini"><small>${isAr ? "آخر تدريب" : "Trained at"}</small><b>${esc(fmtDate(model.trained_at))}</b></div>
          <div class="pbi-mini"><small>${isAr ? "صفوف التدريب" : "Training rows"}</small><b>${fmt(mMetrics.training_rows)}</b></div>
          <div class="pbi-mini"><small>${isAr ? "صفوف الاختبار" : "Validation rows"}</small><b>${fmt(mMetrics.validation_rows)}</b></div>
          <div class="pbi-mini"><small>Hit Rate @3</small><b>${fmtPct(mMetrics.hit_rate_at_3)}</b></div>
          <div class="pbi-mini"><small>${isAr ? "خط الأساس @3" : "Baseline @3"}</small><b>${fmtPct(mMetrics.baseline_hit_rate_at_3)}</b></div>
          <div class="pbi-mini"><small>MRR</small><b>${mMetrics.mrr != null ? Number(mMetrics.mrr).toFixed(3) : "—"}</b></div>
          <div class="pbi-mini"><small>${isAr ? "مسافرون مُنمذجون" : "Modeled travelers"}</small><b>${fmt(mMetrics.modeled_travelers)}</b></div>
        </div>
        <div class="pbi-visual" style="margin-top:1rem">
          <h3>${isAr ? "الرحلات المحفوظة يومياً ومخططو الرحلات" : "Daily Saved Trips & Active Trip Planners"}</h3>
          ${svgTrendChart(tripRows, [
            { key: "saved_trips", label: isAr ? "رحلات محفوظة" : "Saved trips", color: "#0B6E4F" },
            { key: "trip_planners", label: isAr ? "مستخدمون حفظوا خططاً" : "Trip planners", color: "#D4AF37" },
          ], isAr ? "لا توجد خطط رحلات محفوظة بعد." : "No saved trips recorded yet.")}
        </div>
      </div>

      <div class="pbi-footer-bar">
        <div class="pbi-exports">
          <span class="meta">${isAr ? "تصدير مجموعات بيانات Power BI (CSV):" : "Export Power BI datasets (CSV):"}</span>
          ${["daily_activity", "interest_forecast", "model_health", "trip_activity"].map((ds) =>
            `<button type="button" class="btn small ghost" data-export-csv="${esc(ds)}">↓ ${esc(ds)}.csv</button>`).join("")}
        </div>
        <div class="pbi-connect">
          <span class="meta">${isAr ? "ملفات المشروع الخاصة: Analytics/PowerBI/Udjat.pbip و Backend/instance/PowerBI/Udjat.pbip" : "PBIP files: <code>Analytics/PowerBI/Udjat.pbip</code> &amp; local snapshot <code>Backend/instance/PowerBI/Udjat.pbip</code>"}</span>
          ${savedPbiUrl ? `<a class="btn small" href="${esc(savedPbiUrl)}" target="_blank" rel="noopener noreferrer">${isAr ? "فتح Power BI Web ↗" : "Open Power BI Service ↗"}</a>` : ""}
          <button type="button" class="btn small ghost" id="pbi-link-toggle">${savedPbiUrl ? (isAr ? "تعديل رابط Power BI" : "Edit Power BI link") : (isAr ? "ربط رابط Power BI الخاص" : "Link workspace URL")}</button>
        </div>
        <form id="pbi-url-form" class="pbi-url-form" hidden>
          <input type="url" id="pbi-url-input" value="${esc(savedPbiUrl || "")}" placeholder="https://app.powerbi.com/groups/.../reports/...">
          <button type="submit" class="btn small">${isAr ? "حفظ الرابط محلياً" : "Save link locally"}</button>
        </form>
      </div>
    </section>

    <section class="panel" style="margin-top:1.5rem">
      <div class="section-row">
        <div>
          <h2>${isAr ? "ترتيب الأماكن الأكثر ترجيحاً للحجز واستخدام الخدمات" : "Destination Booking & Service Demand Likelihood"}</h2>
          <p class="meta">${isAr ? "تمثّل نسبة التوقّع الاهتمام النسبي المتوقع من نموذج الذكاء الاصطناعي وتفاعلات المسافرين، وترتبط بمراكز الفنادق والتذاكر والمطاعم القريبة." : "Ranked by relative affinity share from the AI interest model + traveler intent signals (likes, wishlists, visits) to highlight where ticket and nearby service demand concentrates."}</p>
        </div>
        <div class="forecast-filters">
          <select id="fc-city" aria-label="${isAr ? "تصفية بالمدينة" : "Filter by city"}">
            <option value="">${isAr ? "كل المدن" : "All cities"}</option>
            ${citiesList.map((c) => `<option value="${esc(c)}">${esc(cityLabel(c))}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="table-scroll">
        <table class="forecast-table" id="forecast-table">
          <thead>
            <tr>
              <th>#</th>
              <th>${isAr ? "المتحف / الموقع" : "Destination"}</th>
              <th>${isAr ? "المدينة والفئة" : "City & Theme"}</th>
              <th>${isAr ? "الطلب النسبي المتوقع" : "Forecast affinity"}</th>
              <th>${isAr ? "إعجاب / رغبة / زيارة" : "Likes · Wishlists · Visits"}</th>
              <th>${isAr ? "الخدمات المرتبطة" : "Tickets & Services Hub"}</th>
            </tr>
          </thead>
          <tbody id="forecast-tbody"></tbody>
        </table>
      </div>
    </section>`;

  const renderForecastRows = (cityFilter = "") => {
    const filtered = cityFilter ? rankedForecast.filter((r) => r.city === cityFilter) : rankedForecast;
    const tbody = document.getElementById("forecast-tbody");
    tbody.innerHTML = filtered.map((r, i) => `
      <tr>
        <td><b>${i + 1}</b></td>
        <td><a href="#/museum/${encodeURIComponent(r.museum_id)}"><strong>${esc(r.museum_name)}</strong></a></td>
        <td><span>${esc(cityLabel(r.city))}</span><br><small class="meta">${esc(r.interest)}</small></td>
        <td>
          <div class="fc-share-cell">
            <strong>${r.share_pct.toFixed(1)}%</strong>
            <div class="share-bar"><span style="width:${Math.min(100, r.share_pct * 2.5)}%"></span></div>
            <small class="meta">${fmt(r.modeled_travelers)} ${isAr ? "مسافر منمذج" : "modeled"}</small>
          </div>
        </td>
        <td>♥ ${fmt(r.liking_travelers)} · ☆ ${fmt(r.wishing_travelers)} · ✓ ${fmt(r.visiting_travelers)}</td>
        <td>
          <a class="btn small ghost" href="#/museum/${encodeURIComponent(r.museum_id)}">${isAr ? "الموقع" : "Site"}</a>
          <a class="btn small ghost" href="#/planner?museum=${encodeURIComponent(r.museum_id)}">${isAr ? "التذاكر والفنادق" : "Plan services"}</a>
        </td>
      </tr>`).join("");
  };
  renderForecastRows();

  document.getElementById("fc-city").onchange = (e) => renderForecastRows(e.target.value);
  $app.querySelectorAll("[data-days]").forEach((b) => {
    b.onclick = () => { location.hash = `#/admin?days=${b.dataset.days}&pbi=${activePbiPage}`; };
  });
  $app.querySelectorAll("[data-pbi-tab]").forEach((b) => {
    b.onclick = () => {
      activePbiPage = b.dataset.pbiTab;
      $app.querySelectorAll("[data-pbi-tab]").forEach((x) => x.classList.toggle("on", x.dataset.pbiTab === activePbiPage));
      ["activity", "interest", "quality"].forEach((k) => {
        const el = document.getElementById(`pbi-page-${k}`);
        if (el) el.hidden = k !== activePbiPage;
      });
    };
  });

  document.getElementById("train-model-btn").onclick = async () => {
    const btn = document.getElementById("train-model-btn");
    const banner = document.getElementById("train-banner");
    btn.disabled = true;
    btn.textContent = isAr ? "جاري التدريب والتقييم…" : "Training & evaluating…";
    try {
      const res = await fetchApi("/admin/model/train", { method: "POST", auth: true });
      if (page !== activePage) return;
      banner.innerHTML = `<strong>${isAr ? "نتيجة التدريب:" : "Training completed:"}</strong>
        <span class="status-pill st-${esc(res.status)}">${esc(statusLabels[res.status] || res.status)}</span>
        <span>${esc(reasonText(res.status, res.reason))} (${isAr ? "أمثلة" : "examples"}: ${fmt(res.examples)})</span>`;
      setTimeout(() => { if (page === activePage) pageAdmin(page, new URLSearchParams({ days: String(days), pbi: activePbiPage })); }, 650);
    } catch (err) {
      banner.innerHTML = errorBox(err);
    } finally {
      btn.disabled = false;
      btn.textContent = isAr ? "تدريب / تحديث نموذج التنبؤ" : "Retrain forecasting model";
    }
  };

  $app.querySelectorAll("[data-export-csv]").forEach((btn) => {
    btn.onclick = async () => {
      const ds = btn.dataset.exportCsv;
      btn.disabled = true;
      try {
        const csv = await fetchAuthText(`/admin/exports/${encodeURIComponent(ds)}`);
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = `${ds}.csv`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (err) {
        alert(err.message || "Export failed.");
      } finally {
        btn.disabled = false;
      }
    };
  });

  const pbiToggle = document.getElementById("pbi-link-toggle");
  const pbiForm = document.getElementById("pbi-url-form");
  if (pbiToggle && pbiForm) {
    pbiToggle.onclick = () => { pbiForm.hidden = !pbiForm.hidden; };
    pbiForm.onsubmit = (e) => {
      e.preventDefault();
      const raw = safeUrl(document.getElementById("pbi-url-input").value.trim());
      const val = raw && /^https:\/\//i.test(raw) ? raw : null;
      try {
        if (val) localStorage.setItem("udjat-pbi-url", val);
        else localStorage.removeItem("udjat-pbi-url");
      } catch { /* optional */ }
      pageAdmin(page, new URLSearchParams({ days: String(days), pbi: activePbiPage }));
    };
  }
}

/* ================================================================ router */
