/* Udjat website. Talks to the backend API set in config.js */
const API = window.API_BASE;
const $app = document.getElementById("app");
const cache = new Map();
let activePage = null;

/* ================================================================ language (EN / AR) */
const LANG_KEY = "udjat-lang";
let currentLang = "en";
try {
  const savedLang = localStorage.getItem(LANG_KEY);
  if (savedLang === "ar" || savedLang === "en") currentLang = savedLang;
} catch { /* storage is optional */ }

const I18N = {
  en: {
    skip: "Skip to content",
    nav_museums: "Museums", nav_artifacts: "Artifacts", nav_people: "People",
    nav_hotels: "Hotels", nav_flights: "Flights", nav_guide: "Ask Udjat", nav_planner: "Plan a trip", nav_weather: "Weather",
    nav_privacy: "Privacy & Copyright", nav_admin: "Admin", nav_login: "Sign in / Register", nav_account: "My Trips",
    lang_btn: "AR", lang_label: "Switch language to Arabic",
    footer_tag: "The udjat, the Eye of Horus, was worn for protection on every journey. We built this one for yours.",
    hero_h1: "Follow the Nile through seven thousand years.",
    hero_lede: "Find Egypt's great museums and temples, the treasures inside them and the people behind them. Then plan a trip that fits your budget.",
    hero_plan: "Plan a trip", hero_explore: "Explore museums",
    cnt_museums: "Museums and temples", cnt_artifacts: "Artifacts", cnt_people: "People",
    ways_m_t: "Explore museums", ways_m_p: "Every site on one map, with its collection and the hotels nearby.",
    ways_a_t: "Meet the treasures", ways_a_p: "Search the artifacts by dynasty or material, and see who they belonged to.", ways_a_go: "Browse artifacts",
    ways_p_t: "Plan on your budget", ways_p_p: "Tell us how much you want to spend and for how many days. We'll plan each day and the hotels.", ways_p_go: "Start planning",
    journey_h2: "Sail the Nile from north to south",
    journey_p: "Scroll to travel from the Mediterranean to Abu Simbel, one city at a time.",
    teaser_h2: "Where can your budget take you?",
    teaser_p: "Start with three numbers. You can pick museums on the next step.",
    teaser_budget: "Budget (USD)", teaser_days: "Days", teaser_trav: "Travellers", teaser_go: "Plan my trip",
    spot_kicker: "From the collection", spot_btn: "Read its full story",
    voices_h2: "Ask the pharaohs yourself", voices_all: "Meet everyone",
    museums_h1: "Museums and temples", museums_search: "Search museums", all_cities: "All cities",
    artifacts_h1: "Artifacts", artifacts_search: "Search by name, material or findspot", all_museums: "All museums", all_dynasties: "All dynasties",
    people_h1: "People", people_search: "Search people",
    hotels_h1: "Hotels", hotels_search: "Search hotels",
    planner_h1: "Plan a trip", planner_p: "Tell us your budget and how long you have. We'll plan which museums to see each day and where to stay.",
    guide_h1: "Museum guide", guide_title: "Ask Udjat", guide_example: "What is the Dendera Zodiac?",
    guide_hint: "Ask in English or Arabic. Press Enter to send (Shift+Enter for a new line).",
    guide_use_ex: "Use example", guide_ask: "Ask Udjat",
    guide_hear_again: "Hear it again", guide_play: "Play answer", guide_sources: "Sources and evidence",
    back_museums: "← All museums", back_artifacts: "← All artifacts", back_people: "← All people",
    tab_artifacts: "Artifacts", tab_people: "People", tab_hotels: "Hotels nearby",
    tab_attractions: "Things to see nearby", tab_restaurants: "Where to eat", tab_flights: "Flights",
    credits_h1: "Photo credits", privacy_h1: "Privacy & Copyright Policy",
    not_found: "Page not found", go_home: "Go to the home page",
  },
  ar: {
    skip: "تخطي إلى المحتوى",
    nav_museums: "المتاحف", nav_artifacts: "الآثار", nav_people: "الشخصيات",
    nav_hotels: "الفنادق", nav_flights: "الطيران", nav_guide: "اسأل أوجات", nav_planner: "خطط لرحلتك", nav_weather: "الطقس",
    nav_privacy: "الخصوصية وحقوق النشر", nav_admin: "الإدارة", nav_login: "دخول / تسجيل", nav_account: "رحلاتي",
    lang_btn: "EN", lang_label: "التبديل إلى الإنجليزية",
    footer_tag: "كانت عين حورس (أوجات) تُحمل للحماية في كل رحلة، وقد صممنا هذا الدليل لرحلتك في مصر.",
    hero_h1: "اتبع النيل عبر سبعة آلاف عام من الحضارة.",
    hero_lede: "اكتشف متاحف ومعابد مصر الكبرى، والكنوز المحفوظة بداخلها، والشخصيات التي صنعت تاريخها، ثم خطط لرحلة تناسب ميزانيتك.",
    hero_plan: "خطط لرحلتك", hero_explore: "استكشف المتاحف",
    cnt_museums: "متاحف ومعابد", cnt_artifacts: "قطعة أثرية", cnt_people: "شخصية تاريخية",
    ways_m_t: "استكشف المتاحف", ways_m_p: "جميع المواقع على خريطة واحدة مع مقتنياتها والفنادق القريبة.",
    ways_a_t: "تعرّف على الكنوز", ways_a_p: "ابحث عن القطع الأثرية حسب الأسرة أو المادة، واكتشف لمن كانت تنتمي.", ways_a_go: "تصفح الآثار",
    ways_p_t: "خطط حسب ميزانيتك", ways_p_p: "أخبرنا بالميزانية وعدد الأيام، وسنرتب لك جدول كل يوم والفنادق القريبة.", ways_p_go: "ابدأ التخطيط",
    journey_h2: "أبحر في النيل من الشمال إلى الجنوب",
    journey_p: "مرّر لأسفل للانتقال من البحر المتوسط إلى أبو سمبل مدينة تلو الأخرى.",
    teaser_h2: "إلى أين تصل بك ميزانيتك؟",
    teaser_p: "ابدأ بثلاثة أرقام فقط، ويمكنك اختيار المتاحف في الخطوة التالية.",
    teaser_budget: "الميزانية (دولار)", teaser_days: "الأيام", teaser_trav: "المسافرون", teaser_go: "خطط رحلتي",
    spot_kicker: "من مقتنيات المجموعة", spot_btn: "اقرأ قصتها الكاملة",
    voices_h2: "اسأل الفراعنة بنفسك", voices_all: "تعرّف على جميع الشخصيات",
    museums_h1: "المتاحف والمعابد", museums_search: "ابحث في المتاحف", all_cities: "كل المدن",
    artifacts_h1: "القطع الأثرية", artifacts_search: "ابحث بالاسم أو المادة أو موقع الاكتشاف", all_museums: "كل المتاحف", all_dynasties: "كل الأسر",
    people_h1: "الشخصيات التاريخية", people_search: "ابحث عن شخصية",
    hotels_h1: "الفنادق", hotels_search: "ابحث في الفنادق",
    planner_h1: "خطط لرحلتك", planner_p: "حدد ميزانيتك ومدة رحلتك، وسنقترح عليك خط سير يومياً مع الفنادق القريبة.",
    guide_h1: "المرشد المتحفي", guide_title: "اسأل أوجات", guide_example: "ما هي دائرة البروج في دندرة؟",
    guide_hint: "اسأل بالعربية أو الإنجليزية. اضغط Enter للإرسال (وShift+Enter لسطر جديد).",
    guide_use_ex: "استخدم المثال", guide_ask: "اسأل أوجات",
    guide_hear_again: "استمع مرة أخرى", guide_play: "تشغيل الإجابة", guide_sources: "المصادر والأدلة",
    back_museums: "→ كل المتاحف", back_artifacts: "→ كل الآثار", back_people: "→ كل الشخصيات",
    tab_artifacts: "الآثار", tab_people: "الشخصيات", tab_hotels: "فنادق قريبة",
    tab_attractions: "أماكن قريبة للزيارة", tab_restaurants: "أماكن لتناول الطعام", tab_flights: "رحلات الطيران",
    credits_h1: "مصادر الصور", privacy_h1: "سياسة الخصوصية وحقوق الملكية الفكرية",
    not_found: "الصفحة غير موجودة", go_home: "العودة للصفحة الرئيسية",
  },
};

const CITY_AR = {
  Alexandria: "الإسكندرية",
  Cairo: "القاهرة",
  Giza: "الجيزة",
  Saqqara: "سقارة",
  Dendera: "دندرة",
  Luxor: "الأقصر",
  Edfu: "إدفو",
  Aswan: "أسوان",
  "Abu Simbel": "أبو سمبل",
  Qena: "قنا",
  Egypt: "مصر",
};
const cityLabel = (name) => (currentLang === "ar" ? CITY_AR[name] || name : name);
const t = (key) => I18N[currentLang]?.[key] ?? I18N.en[key] ?? key;


/* ---------------------------------------------------------------- Arabic for the rest of the interface
   Some labels are written in English inside the page templates (cards, hotel and place details, Google opening
   hours...). In Arabic, every text that appears on the page is checked against these phrases, the catalog
   translations (data_ar.js) and the city names, and swapped. Hotel and restaurant names and street addresses stay
   as their owners wrote them. */
const UI_AR = {
  "Speaks": "تتحدث", "Hotel": "فندق", "hotel": "فندق", "Vacation rental": "إيجار لقضاء العطلات", "Hotel page": "صفحة الفندق",
  "Book hotel ↗": "احجز الفندق ↗", "Restaurant": "مطعم", "Breakfast": "إفطار", "Restaurant page": "صفحة المطعم",
  "Activity page": "صفحة النشاط", "Menu / Website ↗": "القائمة / الموقع ↗", "Website ↗": "الموقع ↗", "Directions ↗": "الاتجاهات ↗",
  "Price not available": "السعر غير متاح", "Photo not found": "لا توجد صورة", "Place": "مكان", "male": "ذكر", "female": "أنثى",
  "No hotels found near this site.": "لا توجد فنادق قريبة من هذا الموقع.",
  "No restaurants found near this site yet.": "لا توجد مطاعم قريبة من هذا الموقع بعد.",
  "No artifacts recorded for this site yet.": "لا توجد قطع أثرية مسجلة لهذا الموقع بعد.",
  "No people recorded for this site yet.": "لا توجد شخصيات مسجلة لهذا الموقع بعد.",
  "Tourist attraction": "معلم سياحي", "Tour operator": "منظم رحلات", "Travel agency": "وكالة سفر", "Park": "حديقة",
  "Boat tour agency": "وكالة رحلات نيلية", "Tour agency": "وكالة رحلات", "Local attraction": "معلم محلي", "Waterfront walk": "ممشى على الماء",
  "Ancient monument": "أثر قديم", "Landmark experience": "تجربة في معلم شهير", "Park nature": "حدائق وطبيعة", "Museum heritage": "متحف وتراث",
  "Archaeological site": "موقع أثري", "Market bazaar": "سوق وبازار",
  "Egyptian restaurant": "مطعم مصري", "Seafood restaurant": "مطعم مأكولات بحرية", "Fast food restaurant": "مطعم وجبات سريعة",
  "Barbecue restaurant": "مطعم مشويات", "Italian restaurant": "مطعم إيطالي", "Eclectic restaurant": "مطعم متنوع", "Koshari restaurant": "مطعم كشري",
  "Family restaurant": "مطعم عائلي", "Buffet restaurant": "مطعم بوفيه", "Mediterranean restaurant": "مطعم متوسطي", "Arab restaurant": "مطعم عربي",
  "Meat dish restaurant": "مطعم لحوم", "Pizza restaurant": "مطعم بيتزا", "Fish & chips restaurant": "مطعم سمك وبطاطس", "Haute French restaurant": "مطعم فرنسي راقٍ",
  "Western restaurant": "مطعم غربي", "Lebanese restaurant": "مطعم لبناني", "Fine dining restaurant": "مطعم فاخر", "American restaurant": "مطعم أمريكي",
  "Coffee shop": "مقهى", "Nubian restaurant": "مطعم نوبي", "Cafe & restaurant": "مقهى ومطعم", "Chicken restaurant": "مطعم دجاج",
  "Fusion restaurant": "مطعم فيوجن", "Chinese restaurant": "مطعم صيني", "Dessert restaurant": "محل حلويات",
  "EGP": "ج.م", "USD": "دولار", "EUR": "يورو",
  // ticket notes from tickets.js
  "One ticket covers both temples (Ramesses II and Nefertari). Prices from the Ministry list of Nov 2024.": "تذكرة واحدة تشمل المعبدين (رمسيس الثاني ونفرتاري). الأسعار من قائمة الوزارة الصادرة في نوفمبر 2024.",
  "Prices from the Ministry list of Nov 2024.": "الأسعار من قائمة الوزارة الصادرة في نوفمبر 2024.",
  "Prices from 1 Nov 2026. Foreign residents of Egypt: adult 920, student 460. Egyptian children and seniors 60+: 110.": "الأسعار اعتبارًا من 1 نوفمبر 2026. الأجانب المقيمون في مصر: البالغ 920، الطالب 460. الأطفال المصريون وكبار السن 60+: 110.",
  "General entry to the plateau. Extra tickets: inside the Great Pyramid (Egyptian 100/50, foreign 1000/500), Khafre and Menkaure pyramids (30/10, 280/140), Tomb of Meresankh III (20/5, 200/100). Prices from the Ministry list of Nov 2024.": "الدخول العام للهضبة. تذاكر إضافية: داخل الهرم الأكبر (للمصريين 100/50، للأجانب 1000/500)، هرما خفرع ومنكاورع (30/10، 280/140)، مقبرة مرس عنخ الثالثة (20/5، 200/100). الأسعار من قائمة الوزارة الصادرة في نوفمبر 2024.",
  "Free for Egyptian seniors 60+ and children under 6.": "مجاني للمصريين من كبار السن 60+ والأطفال دون 6 سنوات.",
  "Temple of Mut is a separate ticket (Egyptian 10/5, foreign 200/100). Sound and Light show is extra. Egyptian prices from the Ministry list of Nov 2024.": "معبد موت بتذكرة منفصلة (للمصريين 10/5، للأجانب 200/100). عرض الصوت والضوء بتذكرة إضافية. أسعار المصريين من قائمة الوزارة الصادرة في نوفمبر 2024.",
  "Open until 8 pm. Prices from the Ministry list of Nov 2024.": "مفتوح حتى 8 مساءً. الأسعار من قائمة الوزارة الصادرة في نوفمبر 2024.",
  "Children under 6 free. A price increase is planned from 1 Apr 2027 (amounts not yet announced).": "مجاني للأطفال دون 6 سنوات. زيادة في الأسعار مقررة اعتبارًا من 1 أبريل 2027 (لم تُعلن قيمتها بعد).",
};
const AR_DAYS = { Daily: "يوميًا", Mon: "الاثنين", Tue: "الثلاثاء", Wed: "الأربعاء", Thu: "الخميس", Fri: "الجمعة", Sat: "السبت", Sun: "الأحد" };
const arHours = (t) => t.replace(/\b(Daily|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/g, (d) => AR_DAYS[d])
  .replace(/Open 24 hours/g, "مفتوح 24 ساعة").replace(/\bClosed\b/g, "مغلق").replace(/\bAM\b/g, "ص").replace(/\bPM\b/g, "م").replace(/;/g, "؛");
const arWord = (v) => UI_AR[v] || window.UDJAT_AR?.[v] || CITY_AR[v] || null;
const arCur = (c) => UI_AR[c] || c;
const UI_AR_RE = [
  [/^(\d[\d,.]*) artifacts?$/, (m, n) => `${n} قطعة أثرية`],
  [/^(\d[\d,.]*) people$/, (m, n) => `${n} شخصية`],
  [/^([\d.,]+) km from the museum$/, (m, n) => `على بعد ${n} كم من المتحف`],
  [/^([\d.,]+) km away$/, (m, n) => `على بعد ${n} كم`],
  [/^([\d.,]+) km$/, (m, n) => `${n} كم`],
  [/^([\d,]+) reviews?$/, (m, n) => `${n} مراجعة`],
  [/^(\d+) beds?$/, (m, n) => `${n} ${Number(n) === 1 ? "سرير" : "أسرّة"}`],
  [/^Near (.+)$/, (m, x) => `بالقرب من ${x}`],
  [/^Photo: (.+)$/, (m, x) => `الصورة: ${x}`],
  [/^(.*\d)\s+(EGP|USD|EUR)$/, (m, n, c) => `${n} ${arCur(c)}`],
  [/^(?:Daily|Mon|Tue|Wed|Thu|Fri|Sat|Sun):.*$/s, (m) => arHours(m)],
  // Google place descriptions written by the data pipeline
  [/^(.+?) \((.+?)\) located at (.+?) near (.+) \(([\d.]+) km away\), rated ([\d.]+)\/5 from ([\d,]+) reviews\.\s*(?:Hours: (.+))?$/s,
    (m, name, kind, addr, near, km, r, n, hours) => `${name} (${arWord(kind.replace(/^\w/, (c) => c.toUpperCase())) || kind}) يقع في ${addr}، بالقرب من ${arWord(near) || near} (على بعد ${km} كم)، بتقييم ${r}/5 من ${n} مراجعة.${hours ? ` المواعيد: ${arHours(hours)}` : ""}`],
  [/^(.+?) is an? (.+?) located at (.+?) near (.+) \(([\d.]+) km away\), rated ([\d.]+)\/5 from ([\d,]+) reviews\.\s*(?:Hours: (.+))?$/s,
    (m, name, kind, addr, near, km, r, n, hours) => `${name}، ${arWord(kind.replace(/^\w/, (c) => c.toUpperCase())) || kind}، يقع في ${addr}، بالقرب من ${arWord(near) || near} (على بعد ${km} كم)، بتقييم ${r}/5 من ${n} مراجعة.${hours ? ` المواعيد: ${arHours(hours)}` : ""}`],
];
function arText(text) {
  const k = text.trim();
  if (!k || !/[A-Za-z]/.test(k)) return null;
  const hit = arWord(k);
  if (hit) return text.replace(k, hit);
  for (const [re, fn] of UI_AR_RE) {
    if (re.test(k)) return text.replace(k, k.replace(re, fn));
  }
  if (/\d\+?\s(USD|EGP|EUR)\b/.test(k)) return text.replace(k, k.replace(/(\d[\d,.]*\+?)\s(USD|EGP|EUR)\b/g, (m, n, c) => `${n} ${arCur(c)}`));
  if (k.includes(" · ")) {                       // "Luxor · address", "Karnak · Luxor"
    const parts = k.split(" · "), done = parts.map((x) => arWord(x.trim()) || x);
    if (done.some((x, i) => x !== parts[i])) return text.replace(k, done.join(" · "));
  }
  return null;
}
const AR_SKIP = "script,style,textarea,input,[contenteditable],[data-no-ar],.guide-answer,.chat-log";
function translateTree(root) {
  if (currentLang !== "ar" || !root) return;
  if (root.nodeType === 3) {
    if (root.parentElement && !root.parentElement.closest(AR_SKIP)) { const r = arText(root.nodeValue); if (r != null && r !== root.nodeValue) root.nodeValue = r; }
    return;
  }
  if (root.nodeType !== 1 || root.closest?.(AR_SKIP)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && !n.parentElement.closest(AR_SKIP) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const todo = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) todo.push(n);
  for (const n of todo) { const r = arText(n.nodeValue); if (r != null && r !== n.nodeValue) n.nodeValue = r; }
}
new MutationObserver((list) => {
  if (currentLang !== "ar") return;
  for (const m of list) {
    if (m.type === "characterData") translateTree(m.target);
    else m.addedNodes.forEach(translateTree);
  }
}).observe(document.body, { childList: true, subtree: true, characterData: true });

function syncTopbarHeight() {
  const bar = document.querySelector(".topbar");
  if (bar) document.documentElement.style.setProperty("--topbar-h", `${Math.ceil(bar.getBoundingClientRect().height)}px`);
}

function applyLanguage() {
  const isAr = currentLang === "ar";
  document.documentElement.lang = isAr ? "ar" : "en";
  document.documentElement.dir = isAr ? "rtl" : "ltr";
  const langBtn = document.getElementById("lang-toggle");
  if (langBtn) {
    langBtn.textContent = t("lang_btn");
    langBtn.setAttribute("aria-label", t("lang_label"));
    langBtn.title = t("lang_label");
  }
  const skip = document.querySelector(".skip");
  if (skip) skip.textContent = t("skip");
  const navMap = { museums: "nav_museums", artifacts: "nav_artifacts", people: "nav_people", hotels: "nav_hotels", flights: "nav_flights", guide: "nav_guide", planner: "nav_planner", weather: "nav_weather", admin: "nav_admin" };
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const k = navMap[a.dataset.nav];
    if (k) a.textContent = t(k);
  });
  if (typeof syncAuthUI === "function") syncAuthUI();
  window.UdjatSound?.syncToggleUI();
  updateCatalogNotice();
  const fNav = document.querySelector("[data-footer-nav]");
  if (fNav) {
    const fMap = ["nav_museums", "nav_artifacts", "nav_people", "nav_hotels", "nav_flights", "nav_planner", "nav_privacy"];
    [...fNav.querySelectorAll("a")].forEach((a, idx) => { if (fMap[idx]) a.textContent = t(fMap[idx]); });
  }
  const fTag = document.querySelector("[data-footer-tagline]");
  if (fTag) fTag.textContent = t("footer_tag");
  const fCredit = document.querySelector("[data-footer-credit]");
  if (fCredit) {
    fCredit.innerHTML = isAr
      ? `<a href="#/privacy">سياسة الخصوصية وحقوق النشر</a> · <a href="#/credits">مصادر الصور</a> · الخرائط &copy; Esri وOpenStreetMap. أسعار الصرف عبر <a href="https://www.exchangerate-api.com">ExchangeRate-API</a>.`
      : `<a href="#/privacy">Privacy &amp; Copyright Policy</a> · <a href="#/credits">Photo credits</a> · Maps &copy; Esri, OpenStreetMap contributors. Currency estimates by <a href="https://www.exchangerate-api.com">ExchangeRate-API</a>.`;
  }
}

/* ================================================================ helpers */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const first = (row, keys) => { for (const k of keys) if (row && row[k] != null && row[k] !== "") return row[k]; return null; };
const pretty = (k) => k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const fmt = (n) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 }));
const HIDDEN = /(^|_)(ids?|key)$|loaded_at|updated_at|created_at|^sources?$|source_museums|latitude|longitude|^photo_|_photo$|avatar|media_status|^face_|_rank$|rules_version/i;
const uniq = (arr) => [...new Set(arr.filter(Boolean))];
const safeUrl = (value) => typeof value === "string" && /^https?:\/\//i.test(value) ? value : null;
const museumIds = (row) => row.museum_ids || (row.museum_id ? [row.museum_id] : []);
const mapsPlaceUrl = (row, fallbackQuery = "") => {
  if (row?.latitude != null && row?.longitude != null && row.latitude !== "" && row.longitude !== "") {
    return `https://www.google.com/maps/search/?api=1&query=${row.latitude},${row.longitude}`;
  }
  const q = String(fallbackQuery || "").trim();
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
};
const restaurantMenuUrl = (name, city, website) =>
  safeUrl(website) || `https://www.google.com/search?q=${encodeURIComponent(`${name || ""} ${city || ""} Egypt menu`.trim())}`;
const hotelBookingUrl = (hotel, city = "") =>
  hotelLink(hotel) || `https://www.google.com/travel/hotels?q=${encodeURIComponent(`${hotelName(hotel)} ${city || hotel?.city || ""} Egypt`.trim())}`;
const ticketPortalUrl = (museumId) => museumId === "gem" ? "https://tickets.gem.eg/" : "https://egymonuments.com/";
const placeId = (row, kind) => row?.id || row?.[`${kind}_id`] || row?.place_id || null;

/* Catalog data (museums, artifacts, people, hotels...) is kept in the browser after the first visit.
   Pages open instantly from that copy, and a fresh copy is fetched in the background for next time. */
const STORE = "udjat-cache-v2:";
const STORE_MAX_AGE = 7 * 24 * 3600 * 1000;
const fromStore = (path) => {
  try {
    const hit = JSON.parse(localStorage.getItem(STORE + path) || "null");
    return hit && Date.now() - hit.at < STORE_MAX_AGE ? hit.data : null;
  } catch { return null; }
};
const toStore = (path, data) => {
  try { localStorage.setItem(STORE + path, JSON.stringify({ at: Date.now(), data })); }
  catch { /* storage full or blocked: the site still works, just without the saved copy */ }
};
const storable = (path) => /^\/(museums|artifacts|people|hotels|restaurants|attractions)(\/|$|\?)/.test(path);

/* ---------------------------------------------------------------- Arabic catalog data
   data_ar.js (built from Data/Gold/gold_translation_ar.csv) is loaded only in Arabic. Names, types, dates and
   descriptions coming from the API are swapped for their Arabic text; the English stays in <field>_en.
   Images still look up the English name (media() maps the Arabic name back). */
let arLoading = null;
function ensureArabicData() {
  if (currentLang !== "ar" || window.UDJAT_AR_REV) return Promise.resolve();
  if (!arLoading) {
    arLoading = new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "data_ar.js?v=1";
      s.onload = s.onerror = () => resolve();
      document.head.appendChild(s);
    }).then(() => {
      const rev = {};
      for (const [en, ar] of Object.entries(window.UDJAT_AR || {})) rev[ar] = en;
      window.UDJAT_AR_REV = rev;
    });
  }
  return arLoading;
}
const AR_FIELDS = ["museum_name", "address", "artifact_name", "artifact_type", "dynasty", "creator", "creation_date_text",
  "material", "findspot", "about", "person_name", "role", "birth_text", "death_text", "reign_text", "name", "title"];
const toEnglish = (v) => (window.UDJAT_AR_REV && window.UDJAT_AR_REV[v]) || v;
function localizeAr(value, depth = 0) {
  const dict = window.UDJAT_AR;
  if (!dict || depth > 4 || value == null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => localizeAr(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = v && typeof v === "object" ? localizeAr(v, depth + 1) : v;
  for (const f of AR_FIELDS) {
    const v = value[f];
    if (typeof v === "string" && dict[v.trim()]) { out[`${f}_en`] = v; out[f] = dict[v.trim()]; }
  }
  return out;
}
function api(path, opts) {
  const pending = apiRaw(path, opts);
  return currentLang === "ar" && window.UDJAT_AR ? pending.then((data) => localizeAr(data)) : pending;
}

function apiRaw(path, opts) {
  const cacheable = !opts && !/^\/(me|admin|auth)(\/|$|\?)/.test(path);
  if (cacheable && cache.has(path)) return cache.get(path);
  if (cacheable && storable(path)) {
    const saved = fromStore(path);
    if (saved) {
      const ready = Promise.resolve(saved);
      cache.set(path, ready);
      fetchApi(path).then((fresh) => { toStore(path, fresh); cache.set(path, Promise.resolve(fresh)); }).catch(() => {});
      return ready;
    }
  }
  const pending = fetchApi(path, opts);
  if (cacheable) {
    cache.set(path, pending);
    pending.then((data) => { if (storable(path)) toStore(path, data); }, () => cache.delete(path));
  }
  return pending;
}

const AUTH_KEY = "udjat-auth-v1";
function getSession() {
  try {
    const raw = JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
    if (!raw || typeof raw.access_token !== "string" || !raw.user) return null;
    if (raw.expires_at && Number(raw.expires_at) <= Date.now()) {
      localStorage.removeItem(AUTH_KEY);
      return null;
    }
    return raw;
  } catch { return null; }
}
function setSession(payload) {
  const expiresAt = Date.now() + Math.max(60, Number(payload?.expires_in) || 7 * 86400) * 1000;
  const session = { access_token: payload.access_token, expires_at: expiresAt, user: payload.user };
  try { localStorage.setItem(AUTH_KEY, JSON.stringify(session)); } catch { /* storage optional */ }
  syncAuthUI();
  syncTopbarHeight();
  return session;
}
function clearSession() {
  try { localStorage.removeItem(AUTH_KEY); } catch { /* storage optional */ }
  syncAuthUI();
  syncTopbarHeight();
}
function syncAuthUI() {
  const s = getSession();
  const user = s?.user || null;
  const isAdmin = user?.role === "admin";
  const topBtn = document.getElementById("top-auth-btn");
  const topLabel = document.getElementById("top-auth-label");
  const navAuth = document.getElementById("nav-auth-link");
  const topAdmin = document.getElementById("top-admin-link");
  const navAdmin = document.getElementById("nav-admin-link");
  const isAr = currentLang === "ar";
  if (topAdmin) { topAdmin.hidden = !isAdmin; topAdmin.textContent = t("nav_admin"); }
  if (navAdmin) { navAdmin.hidden = !isAdmin; navAdmin.textContent = t("nav_admin"); }
  if (topBtn && topLabel) {
    if (user) {
      topBtn.href = "#/account";
      topBtn.classList.add("signed-in");
      topLabel.textContent = user.fname || user.username || t("nav_account");
      topBtn.setAttribute("aria-label", isAr ? `حسابي: ${user.username}` : `Account: ${user.username}`);
    } else {
      topBtn.href = "#/login";
      topBtn.classList.remove("signed-in");
      topLabel.textContent = t("nav_login");
      topBtn.setAttribute("aria-label", t("nav_login"));
    }
  }
  if (navAuth) {
    navAuth.href = user ? "#/account" : "#/login";
    navAuth.textContent = user ? `${t("nav_account")} (${user.username})` : t("nav_login");
  }
}

const needsAuth = (path) => /^\/(me|admin|auth\/logout)(\/|$|\?)/.test(path);

function authHeaders(path, baseHeaders = {}, forceAuth = false) {
  const headers = { ...baseHeaders };
  if (forceAuth || needsAuth(path)) {
    const token = getSession()?.access_token;
    if (token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function parseErrorDetail(data, status) {
  const detail = data?.detail;
  if (status === 503 && detail === "The account database is unavailable.") {
    return currentLang === "ar"
      ? "خدمات الحساب غير متاحة مؤقتًا. يمكنك التصفح والتخطيط كضيف، ثم المحاولة لاحقًا."
      : "Account services are temporarily unavailable. You can browse and plan as a guest. Please try again later.";
  }
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length) {
    const firstErr = detail[0];
    const loc = Array.isArray(firstErr?.loc) ? firstErr.loc.filter((x) => x !== "body").join(".") : "";
    const msg = typeof firstErr?.msg === "string" ? firstErr.msg : "";
    if (msg) return loc ? `${pretty(loc)}: ${msg}` : msg;
    return "Please check the values you entered and try again.";
  }
  return `The server returned error ${status}. Try again in a moment.`;
}

const wrapNetworkError = (err) => {
  if (err?.name === "AbortError") throw err;
  throw new Error(currentLang === "ar"
    ? "تعذّر الاتصال بخادم أوجات حالياً. يرجى المحاولة مرة أخرى بعد لحظات."
    : "Cannot reach the Udjat API right now. Please try again in a moment.");
};

function updateCatalogNotice(source) {
  const note = document.getElementById("catalog-notice");
  if (!note) return;
  if (source) note.hidden = !["bundled", "mixed", "cached"].includes(source);
  note.textContent = currentLang === "ar"
    ? "نعرض بعض البيانات من نسخة محفوظة. تأكد من الأسعار ومواعيد الزيارة قبل الحجز."
    : "Some details come from a saved catalog. Check prices and opening hours before booking.";
}

function fetchApi(path, opts = {}) {
  const { auth, ...fetchOpts } = opts || {};
  const headers = authHeaders(path, fetchOpts.headers || {}, Boolean(auth));
  return fetch(API + path, { ...fetchOpts, headers }).catch(wrapNetworkError).then(async (res) => {
    const source = res.headers.get("X-Udjat-Catalog");
    if (source) updateCatalogNotice(source);
    if (res.status === 204) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok || data == null) {
      if (res.status === 401 && (auth || needsAuth(path))) clearSession();
      const err = new Error(parseErrorDetail(data, res.status));
      err.status = res.status;
      throw err;
    }
    return data;
  });
}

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

function newUuid() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

async function sendHistorySignal(museumId, action, eventId = newUuid()) {
  if (!getSession()?.access_token) return null;
  return fetchApi("/me/history", {
    method: "POST",
    auth: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event_id: eventId, museum_id: museumId, action }),
  });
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

async function hydrateSession() {
  const s = getSession();
  if (!s) return null;
  try {
    const user = await fetchApi("/me", { auth: true });
    const next = { ...s, user };
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(next)); } catch { /* optional */ }
    syncAuthUI();
    return user;
  } catch (e) {
    if (e.status === 401) clearSession();
    return null;
  }
}

// once the first page is up, quietly load the main lists so the other pages open at once
const warmUp = () => ["/museums", "/artifacts", "/people", "/hotels"].forEach((p, i) => setTimeout(() => api(p).catch(() => {}), 400 * i));
if ("requestIdleCallback" in window) requestIdleCallback(warmUp, { timeout: 4000 }); else setTimeout(warmUp, 2500);

const loading = (msg = "Loading", size = 3) =>
  `<div class="loading" role="status">
    <span class="sr-only">${esc(msg)}</span>
    <div class="skeleton-grid" aria-hidden="true">${Array.from({ length: size }, () =>
      '<div class="skeleton"><div class="skeleton-photo"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>').join("")}</div>
  </div>`;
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
const hotelLink = (h) => safeUrl(first(h, ["link", "url", "website"]));
const initials = (s) => String(s || "?").replace(/\(.*?\)/g, "").split(/\s+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join("") || "𓂀";

const FACT_AR = {
  artifact_type: "النوع", dynasty: "الأسرة", creator: "الصانع أو صاحب القطعة", creation_date_text: "التاريخ", material: "المادة",
  findspot: "مكان الاكتشاف", about: "نبذة", role: "الدور", birth_text: "الميلاد", death_text: "الوفاة", reign_text: "فترة الحكم",
  city: "المدينة", governorate: "المحافظة", country: "الدولة", address: "العنوان", persona_gender: "النوع",
  person_count: "عدد الشخصيات", artifact_count: "عدد القطع", has_photo: "صورة", about_word_count: "عدد الكلمات",
  photo_credit: "حقوق الصورة", photo_license: "ترخيص الصورة", artifact_name: "اسم القطعة", person_name: "الاسم", museum_name: "المتحف",
};
const factLabel = (k) => (currentLang === "ar" && FACT_AR[k]) || pretty(k);
const factValue = (k, v) => (currentLang === "ar" && ["city", "governorate", "country"].includes(k) ? cityLabel(v) : v);
function extraFacts(row, skip = []) {
  return Object.entries(row)
    .filter(([k, v]) => v != null && v !== "" && !skip.includes(k) && !k.endsWith("_en") && !HIDDEN.test(k) && String(v).length < 300)
    .map(([k, v]) => `<div class="fact"><small>${esc(factLabel(k))}</small>${esc(factValue(k, v))}</div>`).join("");
}

/* ================================================================ images from Wikipedia */
const IMG_KEY = "udjat-img-v2";
const photos = window.UDJAT_PHOTOS || {};
let imgCache = {};
try { imgCache = JSON.parse(localStorage.getItem(IMG_KEY) || "{}"); } catch { imgCache = {}; }
const imgPending = new Map();
const wikiMisses = new Set();

function titlesFor(name, sources = "") {
  const n = String(name || "").trim();
  const paren = n.match(/\((.*?)\)/);
  const titles = [...String(sources || "").matchAll(/https?:\/\/en\.wikipedia\.org\/wiki\/([^<>\s,;\])'"]+)/g)].map((m) => {
    try { return decodeURIComponent(m[1]).replaceAll("_", " "); } catch { return m[1]; }
  });
  return uniq([n, n.replace(/\s*\(.*?\)\s*/g, " ").trim(), paren && paren[1], ...titles]);
}

async function wikiImage(name, sources) {
  if (!name || wikiMisses.has(name)) return null;
  if (Object.hasOwn(imgCache, name)) return imgCache[name];
  if (imgPending.has(name)) return imgPending.get(name);
  const pending = (async () => {
    const params = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", origin: "*", redirects: "1",
      prop: "pageimages", pithumbsize: "960", pilicense: "free", titles: titlesFor(name, sources).join("|"),
    });
    try {
      const response = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { signal: AbortSignal.timeout(7000) });
      if (!response.ok) return null;
      const data = await response.json();
      const src = data.query?.pages?.find((p) => p.thumbnail && p.pageimage)?.thumbnail.source;
      if (safeUrl(src)) {
        imgCache[name] = src;
        try { localStorage.setItem(IMG_KEY, JSON.stringify(imgCache)); } catch { /* storage is optional */ }
        return src;
      }
      wikiMisses.add(name);
    } catch { /* the card continues to display its monogram */ }
    return null;
  })().finally(() => imgPending.delete(name));
  imgPending.set(name, pending);
  return pending;
}

/* media(name, class, sources, options)
   options.src   a photo saved in the database (tried after the hand-picked photos.js)
   options.wiki  false = never guess a photo from Wikipedia (people: a guess can show the wrong person)
   options.empty text shown when there is no photo */
const media = (name, cls = "", sources = "", { src = null, wiki = true, empty = "" } = {}) =>
  `<div class="media ${cls}" data-img="${esc(toEnglish(name))}" data-label="${esc(name)}" data-sources="${esc(sources)}"${safeUrl(src) ? ` data-src="${esc(src)}"` : ""}${wiki ? "" : ' data-nowiki="1"'}${empty ? ` data-empty="${esc(empty)}"` : ""}><span class="ph" aria-hidden="true">${esc(initials(name))}</span></div>`;

const imgObserver = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
  entries.forEach((e) => { if (e.isIntersecting) { imgObserver.unobserve(e.target); fillImage(e.target); } });
}, { rootMargin: "200px" }) : null;

async function fillImage(el) {
  const name = el.dataset.img;
  const img = new Image();
  img.alt = el.dataset.label || name;
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.onload = () => {
    if (!el.isConnected) return;
    el.appendChild(img);
    requestAnimationFrame(() => el.classList.add("loaded"));
  };
  // Try in order: the hand-picked photo, the photo saved in the database, then Wikipedia.
  const tries = [];
  if (Object.hasOwn(photos, name)) {
    const big = el.classList.contains("banner-media") || el.classList.contains("spot-media");   // big frames get the 1280px photo,
    tries.push(() => big ? photos[name].thumbnail : photos[name].thumbnail.replace("/1280px-", "/960px-"));   // cards a lighter one
  }
  if (el.dataset.src) tries.push(() => el.dataset.src);
  if (!el.dataset.nowiki) tries.push(() => wikiImage(name, el.dataset.sources));
  const next = async () => {
    while (tries.length) {
      const src = await tries.shift()();
      if (!el.isConnected) return;
      if (src) { img.onerror = next; img.src = src; return; }
    }
    el.classList.add("none");
  };
  await next();
}
function hydrate(root = document) {
  root.querySelectorAll(".media[data-img]:not([data-seen])").forEach((el) => {
    el.dataset.seen = "1";
    imgObserver ? imgObserver.observe(el) : fillImage(el);
  });
  staggerCards(root);
  hydrateReveal(root);
}

/* ================================================================ motion helpers */
/* Scroll-triggered reveal: elements with .in-view get .visible when they enter the viewport.
   Always active regardless of OS reduced-motion setting so visual animations work everywhere. */
const revealObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("visible"); revealObserver.unobserve(e.target); }
      });
    }, { rootMargin: "120px 0px 120px 0px", threshold: 0.01 })
  : null;

function hydrateReveal(root = document) {
  const targets = [...(root.classList?.contains("in-view") && !root.classList.contains("visible") ? [root] : []), ...root.querySelectorAll(".in-view:not(.visible)")];
  if (!targets.length) return;
  if (!revealObserver) {
    targets.forEach((el) => el.classList.add("visible"));
    return;
  }
  const vh = window.innerHeight || 900;
  targets.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.top <= vh * 1.15) {
      requestAnimationFrame(() => el.classList.add("visible"));
    } else {
      revealObserver.observe(el);
    }
  });
}

/* Assign staggered --i index to cards and voice portraits for cascading entrance animation */
function staggerCards(root = document) {
  root.querySelectorAll(".grid, .voice-row").forEach((container) => {
    [...container.querySelectorAll(".card, .voice")].forEach((el, i) => {
      el.style.setProperty("--i", String(Math.min(i, 12)));  // cap at 12 to avoid long delays
    });
  });
}

function countUp(el) {
  const target = Number(el.dataset.count) || 0;
  if (!target) { el.textContent = fmt(target); return; }
  const t0 = performance.now(), dur = 1400;
  const step = (t) => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(Math.round(target * e));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ================================================================ cards */
/* ticket prices (tickets.js, from the Gold layer) and the small icons used with prices */
const TICKET_ICON = '<svg class="i-ticket" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5V14a2 2 0 0 0 0-4z"/><path d="M15 6.5v11" stroke-dasharray="1.6 2.2"/></svg>';
const NIGHT_ICON = '<svg class="i-night" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.6A7.8 7.8 0 1 1 9.4 4.5a6.2 6.2 0 0 0 10.1 10.1z"/><path d="M17 3.5v3M15.5 5h3"/></svg>';
const ticketsFor = (id) => (window.UDJAT_TICKETS || {})[id] || null;
const ticketTag = (m) => {
  const tk = ticketsFor(m.museum_id);
  if (!tk || tk.egyptian_adult == null) return "";
  const hi = tk.foreign_adult != null && tk.foreign_adult !== tk.egyptian_adult ? ` – ${fmt(tk.foreign_adult)}` : "";
  return `<span class="tag ticket-tag">${TICKET_ICON}${fmt(tk.egyptian_adult)}${hi} ${esc(tk.currency || "EGP")}</span>`;
};
const ticketBlock = (m, isAr) => {
  const tk = ticketsFor(m.museum_id), portal = safeUrl(m.ticket_booking_url) || ticketPortalUrl(m.museum_id);
  const head = `<div class="ticket-head">${TICKET_ICON}<h2>${isAr ? "أسعار التذاكر" : "Tickets"}</h2></div>`;
  const book = portal ? `<a class="btn small" href="${esc(portal)}" target="_blank" rel="noopener noreferrer">${isAr ? "احجز التذاكر ↗" : "Book tickets ↗"}</a>` : "";
  if (!tk) {
    return `<section class="ticket-card">${head}<p class="ticket-note">${isAr ? "أسعار التذاكر لهذا الموقع غير موجودة في بياناتنا بعد. راجع السعر الرسمي على بوابة التذاكر." : "Ticket prices for this site are not in our data yet. See the official price on the ticket portal."}</p>${book}</section>`;
  }
  const cur = esc(tk.currency || "EGP");
  const cell = (label, v) => v == null ? "" : `<div class="tk"><small>${label}</small><b>${fmt(v)}</b><span>${cur}</span></div>`;
  const src = safeUrl(tk.source);
  return `<section class="ticket-card">${head}
    <div class="ticket-grid">
      ${cell(isAr ? "مصري · بالغ" : "Egyptian · Adult", tk.egyptian_adult)}
      ${cell(isAr ? "مصري · طالب" : "Egyptian · Student", tk.egyptian_student)}
      ${cell(isAr ? "أجنبي · بالغ" : "Foreign · Adult", tk.foreign_adult)}
      ${cell(isAr ? "أجنبي · طالب" : "Foreign · Student", tk.foreign_student)}
    </div>
    <p class="ticket-note">${tk.note ? `${esc(tk.note)}. ` : ""}${src ? `<a href="${esc(src)}" target="_blank" rel="noopener noreferrer">${isAr ? "قائمة الأسعار الرسمية ↗" : "Official price list ↗"}</a>` : ""}${tk.checked ? ` · ${isAr ? "آخر مراجعة" : "Checked"} ${esc(tk.checked)}` : ""}</p>
    ${book}
  </section>`;
};
const priceBadge = (price, cur, isAr = currentLang === "ar") =>
  `<span class="price-badge">${NIGHT_ICON}<span class="pb-amount">${fmt(price)}</span><span class="pb-unit">${esc(cur || "EGP")}<small>${isAr ? "لليلة" : "per night"}</small></span></span>`;

/* ---------------------------------------------------------------- weather (Open-Meteo: free, no key, called from the browser) */
const WX_ICONS = {
  clear: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M18.7 5.3l-1.5 1.5M6.8 17.2l-1.5 1.5"/>',
  partly: '<circle cx="8.5" cy="8.5" r="3.2"/><path d="M8.5 2.5v1.4M2.5 8.5h1.4M4.3 4.3l1 1M12.7 4.3l-1 1"/><path d="M8 19.5h9.5a3.5 3.5 0 0 0 .3-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 8 19.5z"/>',
  cloud: '<path d="M6.5 19h11a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.8 1.3A3.4 3.4 0 0 0 6.5 19z"/>',
  fog: '<path d="M4 9h16M3 13h18M5 17h14"/>',
  rain: '<path d="M6.5 15h11a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.8 1.3A3.4 3.4 0 0 0 6.5 15z"/><path d="M8 18l-1 2.5M12 18l-1 2.5M16 18l-1 2.5"/>',
  snow: '<path d="M6.5 15h11a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.8 1.3A3.4 3.4 0 0 0 6.5 15z"/><path d="M8 19h.01M12 20.5h.01M16 19h.01"/>',
  storm: '<path d="M6.5 15h11a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.8 1.3A3.4 3.4 0 0 0 6.5 15z"/><path d="M12.5 15.5l-2 3.5h3l-2 3.5"/>',
};
const wxInfo = (code) => {
  const c = Number(code);
  if (c === 0) return ["clear", "Clear sky", "سماء صافية"];
  if (c === 1) return ["clear", "Mostly clear", "صافٍ غالباً"];
  if (c === 2) return ["partly", "Partly cloudy", "غائم جزئياً"];
  if (c === 3) return ["cloud", "Cloudy", "غائم"];
  if (c === 45 || c === 48) return ["fog", "Fog", "ضباب"];
  if (c >= 51 && c <= 67) return ["rain", c < 60 ? "Drizzle" : "Rain", c < 60 ? "رذاذ" : "مطر"];
  if (c >= 71 && c <= 77) return ["snow", "Snow", "ثلج"];
  if (c >= 80 && c <= 82) return ["rain", "Showers", "زخات مطر"];
  if (c >= 95) return ["storm", "Thunderstorm", "عاصفة رعدية"];
  return ["partly", "Mixed", "متقلب"];
};
const wxIcon = (kind) => `<svg class="i-wx" viewBox="0 0 24 24" aria-hidden="true">${WX_ICONS[kind] || WX_ICONS.partly}</svg>`;
const wxSceneHTML = (kind) => {
  const sun = kind === "clear" || kind === "partly" ? '<span class="wx-sun-glow"></span>' : "";
  const clouds = kind === "partly" || kind === "cloud" || kind === "rain" || kind === "storm"
    ? '<span class="wx-cloud c1"></span><span class="wx-cloud c2"></span>'
    : "";
  const precip = kind === "rain" || kind === "storm"
    ? '<span class="wx-drops"><i></i><i></i><i></i><i></i><i></i></span>'
    : (kind === "snow" ? '<span class="wx-flakes"><i></i><i></i><i></i><i></i><i></i></span>' : "");
  const extra = kind === "fog"
    ? '<span class="wx-mist m1"></span><span class="wx-mist m2"></span>'
    : (kind === "storm" ? '<span class="wx-bolt"></span>' : "");
  return `${sun}${clouds}${precip}${extra}`;
};
const wxDaysHTML = (d, dayName, isAr, maxDays = d.time.length) => d.time.slice(0, maxDays).map((t, i) => {
  const [k, e, a] = wxInfo(d.weather_code[i]);
  const r = Math.round;
  const label = i === 0 ? (isAr ? "اليوم" : "Today") : dayName.format(new Date(t + "T12:00:00"));
  const cond = isAr ? a : e;
  const uv = d.uv_index_max?.[i];
  const rain = d.precipitation_probability_max?.[i];
  const wind = d.wind_speed_10m_max?.[i];
  return `<li class="wx-day" tabindex="0" role="button" aria-pressed="false" data-idx="${i}" data-kind="${k}"
    data-label="${esc(label)}" data-cond="${esc(cond)}" data-max="${r(d.temperature_2m_max[i])}" data-min="${r(d.temperature_2m_min[i])}"
    data-uv="${uv != null ? r(uv) : ""}" data-rain="${rain != null ? r(rain) : ""}" data-wind="${wind != null ? r(wind) : ""}"
    title="${esc(cond)}"><div class="wx-fx" aria-hidden="true">${wxSceneHTML(k)}</div>
    <span class="wx-d-name">${esc(label)}</span>${wxIcon(k)}<b>${r(d.temperature_2m_max[i])}°</b><small>${r(d.temperature_2m_min[i])}°</small></li>`;
}).join("");

function wireWeatherCard(card, isAr) {
  const list = card?.querySelector(".wx-days");
  const nowEl = card?.querySelector(".wx-now");
  const head = card?.querySelector(".ticket-head");
  const backdrop = card?.querySelector(".wx-backdrop");
  if (!list || !nowEl || !backdrop) return;
  const baseNow = nowEl.innerHTML;
  const baseIcon = head?.querySelector(".i-wx")?.outerHTML || "";
  const baseKind = list.querySelector(".wx-day")?.dataset.kind || "partly";   // today's weather: the card always shows its sky
  card.dataset.fx = baseKind;
  backdrop.innerHTML = wxSceneHTML(baseKind);
  const sound = (kind, li, quiet) => window.dispatchEvent(new CustomEvent("udjat:weather", { detail: { kind, hot: Number(li?.dataset.max) >= 36, quiet } }));
  sound(baseKind, list.querySelector(".wx-day"), true);                        // a soft sound of today's weather when the card appears
  let lockedIdx = null, lastSoundIdx = null;
  const showDay = (li) => {
    const kind = li.dataset.kind || "partly";
    if (li.dataset.idx !== lastSoundIdx) { lastSoundIdx = li.dataset.idx; sound(kind, li, false); }
    const meta = [
      `${isAr ? "أعلى/أدنى" : "High/low"} ${li.dataset.max}° / ${li.dataset.min}°`,
      li.dataset.rain !== "" ? `${isAr ? "مطر" : "Rain"} ${li.dataset.rain}%` : "",
      li.dataset.uv !== "" ? `${isAr ? "الأشعة" : "UV"} ${li.dataset.uv}` : "",
      li.dataset.wind !== "" ? `${isAr ? "الرياح" : "Wind"} ${li.dataset.wind} ${isAr ? "كم/س" : "km/h"}` : "",
    ].filter(Boolean).join(" · ");
    nowEl.innerHTML = `<b class="wx-temp">${esc(li.dataset.max)}°</b><div><strong>${esc(li.dataset.label)} · ${esc(li.dataset.cond)}</strong><span>${esc(meta)}</span></div>`;
    const headIcon = head?.querySelector(".i-wx");
    if (headIcon) headIcon.outerHTML = wxIcon(kind);
    card.dataset.fx = kind;
    backdrop.innerHTML = wxSceneHTML(kind);
    list.querySelectorAll(".wx-day").forEach((el) => {
      const on = el === li;
      el.classList.toggle("is-active", on);
      el.setAttribute("aria-pressed", String(on && lockedIdx === li.dataset.idx));
    });
  };
  const reset = () => {
    lockedIdx = null;
    nowEl.innerHTML = baseNow;
    const headIcon = head?.querySelector(".i-wx");
    if (headIcon && baseIcon) headIcon.outerHTML = baseIcon;
    card.dataset.fx = baseKind;
    backdrop.innerHTML = wxSceneHTML(baseKind);
    lastSoundIdx = null;
    list.querySelectorAll(".wx-day").forEach((el) => {
      el.classList.remove("is-active");
      el.setAttribute("aria-pressed", "false");
    });
  };
  list.querySelectorAll(".wx-day").forEach((li) => {
    li.addEventListener("mouseenter", () => { if (lockedIdx == null) showDay(li); });
    li.addEventListener("focus", () => showDay(li));
    li.addEventListener("click", () => {
      if (lockedIdx === li.dataset.idx) reset();
      else { lockedIdx = li.dataset.idx; showDay(li); }
    });
    li.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); li.click(); }
      else if (e.key === "Escape") reset();
    });
  });
  list.addEventListener("mouseleave", () => {
    if (lockedIdx == null && !list.contains(document.activeElement)) reset();
  });
  card.addEventListener("focusout", (e) => {
    if (lockedIdx == null && !card.contains(e.relatedTarget)) reset();
  });
}

/* Which sites are mostly outdoors (temples, tombs, pyramids) and which are indoor museums */
const OUTDOOR_SITES = new Set(["abu_simbel", "deir_el_bahari", "dendera", "edfu", "giza_pyramids", "karnak", "luxor_temple", "saqqara", "valley_of_the_kings"]);
const isOutdoor = (id) => OUTDOOR_SITES.has(id);
/* how good a site is to visit with this weather: 4 excellent, 3 good, 2 fair, 1 not ideal */
const visitGrade = (id, max, code, uv) => {
  const c = Number(code), out = isOutdoor(id);
  let g = out ? (max <= 28 ? 4 : max <= 33 ? 3 : max <= 38 ? 2 : 1) : (max <= 40 ? 4 : 3);
  if (out && c >= 51) g -= 1;              // rain on an open-air site
  if (c >= 95) g -= 1;                     // thunderstorm anywhere
  if (out && uv >= 10 && g > 1) g -= 1;    // extreme sun
  return Math.max(1, Math.min(4, g));
};
const GRADE_TXT = { 4: ["Excellent", "ممتاز"], 3: ["Good", "جيد"], 2: ["Fair", "مقبول"], 1: ["Not ideal", "غير مناسب"] };
const gradeBadge = (g, isAr) => `<span class="grade g${g}">${esc(GRADE_TXT[g][isAr ? 1 : 0])}</span>`;
const gradeTip = (id, g, isAr) => {
  if (!isOutdoor(id)) return g >= 4
    ? (isAr ? "داخلي ومريح طوال اليوم." : "Indoors and comfortable all day.")
    : (isAr ? "داخلي: مكان جيد للاحتماء من الطقس." : "Indoors: a good place to escape the weather.");
  return ({
    4: isAr ? "يوم رائع لاستكشاف المواقع المفتوحة." : "A great day to explore outdoors.",
    3: isAr ? "زره قبل الظهر." : "Best before noon.",
    2: isAr ? "في الصباح الباكر فقط (قبل العاشرة)." : "Early morning only (before 10 am).",
    1: isAr ? "حار جداً: اذهب عند الشروق أو اختر متحفاً داخلياً." : "Too hot: go at sunrise or choose an indoor museum.",
  })[g];
};
/* one Open-Meteo request for several places; answers are kept for 10 minutes */
const wxCache = {};
async function fetchForecast(points, days = 7) {
  const key = days + "|" + points.map(([a, b]) => a.toFixed(2) + "," + b.toFixed(2)).join(";");
  if (wxCache[key] && Date.now() - wxCache[key].t < 600000) return wxCache[key].d;
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + points.map((p) => p[0].toFixed(3)).join(",") +
    "&longitude=" + points.map((p) => p[1].toFixed(3)).join(",") +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,uv_index_max,sunrise,sunset,precipitation_probability_max" +
    "&timezone=Africa%2FCairo&forecast_days=" + days;
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
    const res = await fetch(url, { signal: ctl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const j = await res.json(), d = Array.isArray(j) ? j : [j];
    wxCache[key] = { t: Date.now(), d };
    return d;
  } catch { return null; }
}
const ptOf = (o) => { const a = Number(o?.latitude), b = Number(o?.longitude); return o && o.latitude !== "" && o.latitude != null && Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null; };

/* ---------------------------------------------------------------- the Weather page: live weather at every site and how good each place is to visit */
async function pageWeather(page) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading(isAr ? "جاري تحميل الطقس" : "Loading the weather");
  const museums = await api("/museums");
  if (page !== activePage) return;
  const cities = {};
  museums.forEach((m) => {
    const p = ptOf(m); if (!p) return;
    const c = cities[m.city || m.museum_name] = cities[m.city || m.museum_name] || { name: m.city || m.museum_name, sites: [], pts: [] };
    c.sites.push(m); c.pts.push(p);
  });
  const list = Object.values(cities).map((c) => ({ ...c, at: [c.pts.reduce((s, p) => s + p[0], 0) / c.pts.length, c.pts.reduce((s, p) => s + p[1], 0) / c.pts.length] }))
    .sort((a, b) => b.at[0] - a.at[0]);                                   // north to south
  const head = `<header class="page-head"><h1>${isAr ? "الطقس وأين تذهب" : "Weather & where to go"}</h1>
    <p>${isAr ? "الطقس الآن في كل موقع، ومدى ملاءمة كل مكان للزيارة في هذه الحرارة." : "Live weather at every site, and how suitable each place is to visit in this temperature."}</p></header>`;
  const data = await fetchForecast(list.map((c) => c.at), 7);
  if (page !== activePage) return;
  if (!data) {
    $app.innerHTML = head + `<p class="notice">${isAr ? "تعذر تحميل الطقس الآن. حاول مرة أخرى بعد قليل." : "The weather could not be loaded right now. Please try again in a moment."}</p>`;
    return;
  }
  const r = Math.round;
  const dayName = new Intl.DateTimeFormat(isAr ? "ar-EG" : "en-GB", { weekday: "short", timeZone: "Africa/Cairo" });
  const timeOf = (iso) => (iso || "").slice(11, 16);
  const picks = [];
  const cards = list.map((c, ci) => {
    const w = data[ci]; if (!w?.current || !w?.daily) return "";
    const now = w.current, d = w.daily;
    const [kind, en, ar] = wxInfo(now.weather_code);
    const days = wxDaysHTML(d, dayName, isAr, 7);
    const sites = c.sites.map((m) => {
      const g = visitGrade(m.museum_id, d.temperature_2m_max[0], d.weather_code[0], d.uv_index_max[0]);
      picks.push({ m, g, max: d.temperature_2m_max[0], city: c.name });
      let best = "";
      if (isOutdoor(m.museum_id)) {                                      // the coolest good day this week for open-air sites
        let bi = 0;
        d.temperature_2m_max.forEach((v, i) => { if (visitGrade(m.museum_id, v, d.weather_code[i], d.uv_index_max[i]) > visitGrade(m.museum_id, d.temperature_2m_max[bi], d.weather_code[bi], d.uv_index_max[bi]) || (v < d.temperature_2m_max[bi] && visitGrade(m.museum_id, v, d.weather_code[i], d.uv_index_max[i]) >= visitGrade(m.museum_id, d.temperature_2m_max[bi], d.weather_code[bi], d.uv_index_max[bi]))) bi = i; });
        best = `<small class="wx-best">${isAr ? "أفضل يوم هذا الأسبوع:" : "Best day this week:"} ${bi === 0 ? (isAr ? "اليوم" : "today") : esc(dayName.format(new Date(d.time[bi] + "T12:00:00")))} (${r(d.temperature_2m_max[bi])}°)</small>`;
      }
      return `<li><a href="#/museum/${encodeURIComponent(m.museum_id)}">${esc(m.museum_name)}</a>
        <span class="tag">${isOutdoor(m.museum_id) ? (isAr ? "في الهواء الطلق" : "Open-air") : (isAr ? "داخلي" : "Indoor")}</span>
        ${gradeBadge(g, isAr)}<p>${esc(gradeTip(m.museum_id, g, isAr))}</p>${best}</li>`;
    }).join("");
    return `<section class="ticket-card wx-city weather-card">
      <div class="wx-backdrop" aria-hidden="true"></div>
      <div class="ticket-head">${wxIcon(kind)}<h2>${esc(cityLabel(c.name))}</h2></div>
      <div class="wx-now"><b class="wx-temp">${r(now.temperature_2m)}°</b>
        <div><strong>${esc(isAr ? ar : en)}</strong><span>${isAr ? "الإحساس" : "Feels like"} ${r(now.apparent_temperature)}° · ${isAr ? "أعلى/أدنى" : "High/low"} ${r(d.temperature_2m_max[0])}° / ${r(d.temperature_2m_min[0])}°</span></div></div>
      <dl class="wx-details">
        <div><dt>${isAr ? "الرطوبة" : "Humidity"}</dt><dd>${r(now.relative_humidity_2m)}%</dd></div>
        <div><dt>${isAr ? "الرياح" : "Wind"}</dt><dd>${r(now.wind_speed_10m)} ${isAr ? "كم/س" : "km/h"}</dd></div>
        <div><dt>${isAr ? "الأشعة فوق البنفسجية" : "UV index"}</dt><dd>${r(d.uv_index_max[0])}</dd></div>
        <div><dt>${isAr ? "فرصة المطر" : "Rain chance"}</dt><dd>${r(d.precipitation_probability_max?.[0] ?? 0)}%</dd></div>
        <div><dt>${isAr ? "الشروق" : "Sunrise"}</dt><dd>${esc(timeOf(d.sunrise[0]))}</dd></div>
        <div><dt>${isAr ? "الغروب" : "Sunset"}</dt><dd>${esc(timeOf(d.sunset[0]))}</dd></div>
      </dl>
      <ul class="wx-days">${days}</ul>
      <h3 class="wx-sites-h">${isAr ? "مدى ملاءمة المواقع للزيارة اليوم" : "How suitable each site is today"}</h3>
      <ul class="wx-sites">${sites}</ul>
    </section>`;
  }).join("");
  picks.sort((a, b) => b.g - a.g || a.max - b.max);
  const top = picks.slice(0, 4).map((p) => `<a class="wx-pick" href="#/museum/${encodeURIComponent(p.m.museum_id)}">${gradeBadge(p.g, isAr)}<b>${esc(p.m.museum_name)}</b><span>${esc(cityLabel(p.city))} · ${r(p.max)}°</span></a>`).join("");
  $app.innerHTML = head + `
    <section class="wx-top"><h2>${isAr ? "أفضل الأماكن للزيارة اليوم" : "Best places to visit today"}</h2><div class="wx-picks">${top}</div>
      <p class="wx-legend">${gradeBadge(4, isAr)} ${gradeBadge(3, isAr)} ${gradeBadge(2, isAr)} ${gradeBadge(1, isAr)}
        <span>${isAr ? "التقييم يعتمد على حرارة اليوم والشمس والمطر، وعلى كون الموقع مفتوحاً أو داخلياً." : "Grades use today's high temperature, sun and rain, and whether the site is open-air or indoors."}</span></p></section>
    <div class="wx-cities">${cards}</div>
    <p class="wx-credit"><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">${isAr ? "بيانات الطقس من Open-Meteo.com" : "Weather data by Open-Meteo.com"}</a></p>`;
  $app.querySelectorAll(".wx-city").forEach((card) => wireWeatherCard(card, isAr));
}

/* planner: mark the package that suits the coming days' weather best */
async function labelPackagesForWeather(out, packages, byMuseum) {
  const isAr = currentLang === "ar";
  const stops = packages.map((pkg) => (pkg.days || []).flatMap((d, di) => (d.items || []).filter((it) => byMuseum[it.id]).map((it) => ({ id: it.id, day: Math.min(6, di), m: byMuseum[it.id] }))));
  const pts = {}, keys = [];
  stops.flat().forEach((s) => { const p = ptOf(s.m); if (!p) return; const k = s.m.city || s.id; if (!(k in pts)) { pts[k] = p; keys.push(k); } });
  if (!keys.length) return;
  const data = await fetchForecast(keys.map((k) => pts[k]), 7);
  if (!data || !out.isConnected) return;
  const wxOf = Object.fromEntries(keys.map((k, i) => [k, data[i]]));
  const scores = stops.map((list) => {
    let sum = 0, n = 0, heat = 0, outdoorHot = 0;
    list.forEach((s) => {
      const d = wxOf[s.m.city || s.id]?.daily; if (!d) return;
      const max = d.temperature_2m_max[s.day];
      sum += visitGrade(s.id, max, d.weather_code[s.day], d.uv_index_max[s.day]); n++; heat += max;
      if (isOutdoor(s.id) && max > 33) outdoorHot++;
    });
    return n ? { avg: sum / n, heat: heat / n, outdoorHot } : null;
  });
  let best = -1;
  scores.forEach((sc, i) => { if (sc && (best < 0 || sc.avg > scores[best].avg + 1e-9 || (Math.abs(sc.avg - scores[best].avg) < 1e-9 && sc.heat < scores[best].heat))) best = i; });
  scores.forEach((sc, i) => {
    const el = out.querySelector(`[data-pkg-wx="${i}"]`); if (!el || !sc) return;
    const g = Math.max(1, Math.min(4, Math.round(sc.avg)));
    const why = sc.outdoorHot
      ? (isAr ? `${sc.outdoorHot} موقع مفتوح في أيام حارة` : `${sc.outdoorHot} open-air ${sc.outdoorHot === 1 ? "visit" : "visits"} on hot days`)
      : (isAr ? "حرارة مريحة للمواقع المختارة" : "Comfortable temperatures for its sites");
    el.innerHTML = `${wxIcon(g >= 3 ? "clear" : "partly")}<span><b>${i === best ? (isAr ? "الأفضل لهذا الطقس" : "Best choice for this weather") : (isAr ? "ملاءمة الطقس" : "Weather fit")}</b> ${gradeBadge(g, isAr)}<small>${isAr ? "متوسط" : "Avg"} ${Math.round(sc.heat)}° · ${esc(why)}</small></span>`;
    el.classList.toggle("best", i === best);
    el.hidden = false;
    if (i === best) el.closest(".pkg-card")?.classList.add("wx-best-pkg");
  });
}

async function loadWeather(el, m, isAr) {
  const lat = Number(m.latitude), lon = Number(m.longitude);
  if (!el || m.latitude === "" || m.latitude == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon +
    "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_probability_max,wind_speed_10m_max&timezone=Africa%2FCairo&forecast_days=5";
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(url, { signal: ctl.signal });
    clearTimeout(timer);
    if (!res.ok) return;
    const d = await res.json();
    if (!el.isConnected || !d.current || !d.daily) return;
    const r = Math.round, now = d.current, day = d.daily;
    const [kind, en, ar] = wxInfo(now.weather_code);
    const dayName = new Intl.DateTimeFormat(isAr ? "ar-EG" : "en-GB", { weekday: "short", timeZone: "Africa/Cairo" });
    const days = wxDaysHTML(day, dayName, isAr, 5);
    const maxToday = day.temperature_2m_max[0], uv = day.uv_index_max[0];
    const tips = [
      maxToday >= 38 && (isAr ? "حر شديد اليوم: زر المواقع المفتوحة في الصباح الباكر واحمل الماء." : "Very hot today: visit open-air sites early in the morning and carry water."),
      uv >= 8 && (isAr ? "الأشعة فوق البنفسجية مرتفعة جداً: قبعة وواقي شمس." : "Very high UV: bring a hat and sunscreen."),
    ].filter(Boolean);
    el.innerHTML = `
      <div class="wx-backdrop" aria-hidden="true"></div>
      <div class="ticket-head">${wxIcon(kind)}<h2>${isAr ? "الطقس في " : "Weather in "}${esc(cityLabel(m.city || m.museum_name))}</h2></div>
      <div class="wx-now">
        <b class="wx-temp">${r(now.temperature_2m)}°</b>
        <div><strong>${esc(isAr ? ar : en)}</strong>
          <span>${isAr ? "الإحساس" : "Feels like"} ${r(now.apparent_temperature)}° · ${isAr ? "الرياح" : "Wind"} ${r(now.wind_speed_10m)} ${isAr ? "كم/س" : "km/h"}</span></div>
      </div>
      <ul class="wx-days">${days}</ul>
      ${tips.map((x) => `<p class="wx-tip">${esc(x)}</p>`).join("")}
      <p class="wx-credit"><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">${isAr ? "بيانات الطقس من Open-Meteo.com" : "Weather data by Open-Meteo.com"}</a></p>`;
    el.insertAdjacentHTML("beforeend", `<p class="wx-more"><a href="#/weather">${isAr ? "الطقس في كل المواقع ←" : "See the weather at every site →"}</a></p>`);
    el.hidden = false;
    wireWeatherCard(el, isAr);
    // pressing the card (anywhere except a day tile or a link) opens the full Weather page
    if (!el.dataset.wxLink) {
      el.dataset.wxLink = "1";
      el.classList.add("wx-link");
      el.addEventListener("click", (e) => { if (!e.target.closest(".wx-day, a, button")) location.hash = "#/weather"; });
    }
  } catch { /* no weather: the page works without it */ }
}

const museumCard = (m) => `
  <a class="card has-media" href="#/museum/${encodeURIComponent(m.museum_id)}">
    ${media(m.museum_name, "card-media", "", { src: m.photo_url })}
    <div class="card-body">
      <p class="where">${esc(m.city || "")}</p>
      <h3>${esc(m.museum_name)}</h3>
      <div class="tags">
        <span class="tag accent">${fmt(m.artifact_count)} artifacts</span>
        <span class="tag">${fmt(m.person_count)} people</span>
        ${ticketTag(m)}
      </div>
    </div>
  </a>`;

const artifactCard = (a, museumsById = {}) => `
  <a class="card has-media" href="#/artifact/${a.artifact_id}">
    ${media(a.artifact_name, "card-media", a.sources, { src: a.photo_url })}
    <div class="card-body">
      <h3>${esc(a.artifact_name)}</h3>
      <div class="meta">${esc(a.artifact_type || "")}</div>
      <div class="tags">
        ${a.dynasty ? `<span class="tag accent">${esc(a.dynasty)}</span>` : ""}
        ${museumsById[a.museum_id] ? `<span class="tag">${esc(museumsById[a.museum_id].museum_name)}</span>` : ""}
      </div>
    </div>
  </a>`;

/* Who speaks with a moving face. The notebook's choice ("animate") is checked again in each visitor's browser by an
   exact face finder; the result is remembered, so the People list shows "Speaks" only where it really works. */
const TALK_KEY = "udjat-talk-v1";
let talkSeen = {};
try { talkSeen = JSON.parse(localStorage.getItem(TALK_KEY) || "{}"); } catch { talkSeen = {}; }
function rememberTalk(p, works) {
  talkSeen[p.person_id] = works;
  try { localStorage.setItem(TALK_KEY, JSON.stringify(talkSeen)); } catch { /* storage is optional */ }
}
const hasPhoto = (p) => !!safeUrl(p.photo_url) && p.media_status !== "no_photo";
const canTalk = (p) => hasPhoto(p) && talkSeen[p.person_id] !== false && (p.media_status === "animate" || talkSeen[p.person_id] === true);
/* People's photos come only from the database: guessing from Wikipedia can show the wrong person. */
const portrait = (p, cls) => media(personName(p), cls, "", { src: p.photo_url, wiki: false, empty: "Photo not found" });

const personCard = (p, museumsById = {}) => `
  <a class="card person" href="#/person/${encodeURIComponent(p.person_id)}">
    ${portrait(p, "person-thumb")}
    <div>
      <h3>${esc(personName(p))}</h3>
      ${personRole(p) ? `<div class="meta">${esc(personRole(p))}</div>` : ""}
      <div class="tags">
        ${canTalk(p) ? '<span class="tag talks">Speaks</span>' : ""}
        ${p.dynasty ? `<span class="tag accent">${esc(p.dynasty)}</span>` : ""}
        ${museumIds(p).filter((id) => museumsById[id]).map((id) => `<span class="tag">${esc(museumsById[id].museum_name)}</span>`).join("")}
      </div>
    </div>
  </a>`;

/* a tall portrait tile for the swipeable rows on the People page */
const personTile = (p) => `
  <a class="tile" href="#/person/${encodeURIComponent(p.person_id)}">
    ${portrait(p, "tile-media")}
    <span class="tile-body">
      <b>${esc(personName(p))}</b>
      ${personRole(p) ? `<span class="tile-role">${esc(personRole(p))}</span>` : ""}
      ${canTalk(p) ? `<span class="tag talks">${currentLang === "ar" ? "تتحدث" : "Speaks"}</span>` : ""}
    </span>
  </a>`;

const yes = (v) => v === true || v === "true" || v === 1 || v === "1";
const km = (v) => (v == null || v === "" || isNaN(v) ? null : `${Number(v).toLocaleString(undefined, { maximumFractionDigits: 1 })} km`);

const hotelCard = (h, museumsById = {}) => {
  const price = hotelPrice(h), rating = hotelRating(h), link = hotelLink(h);
  const addr = first(h, ["address", "location", "neighborhood"]);
  const stars = Math.round(Number(first(h, ["hotel_class", "stars", "extracted_hotel_class"])) || 0);
  const beds = Number(h.number_beds) || 0;
  const tags = [
    stars > 0 && stars <= 5 ? `<span class="tag hotel-stars" aria-label="${stars}-star hotel">${"★".repeat(stars)}</span>` : "",
    yes(h.has_breakfast) ? '<span class="tag accent">Breakfast</span>' : "",
    yes(h.has_restaurant) ? '<span class="tag">Restaurant</span>' : "",
    beds ? `<span class="tag">${beds} ${beds === 1 ? "bed" : "beds"}</span>` : "",
  ].join("");
  return `
  <div class="card hotel has-media">
    ${media(hotelName(h), "card-media", "", { src: first(h, ["photo_url", "photo_thumb_url"]), wiki: false })}
    <div class="card-body">
      <div class="hotel-top">
        <h3>${esc(hotelName(h))}</h3>
        ${rating ? `<span class="rating" aria-label="Rated ${esc(rating)} out of 5">★ ${esc(rating)}</span>` : ""}
      </div>
      ${addr ? `<div class="meta">${esc(addr)}</div>` : ""}
      ${museumsById[h.museum_id] ? `<div class="meta">Near ${esc(museumsById[h.museum_id].museum_name)}</div>` : ""}
      ${km(h.distance_km) ? `<div class="meta">${km(h.distance_km)} from the museum</div>` : ""}
      ${tags ? `<div class="tags">${tags}</div>` : ""}
      <div class="hotel-bottom">
        ${price != null ? priceBadge(price, h.currency) : `<span class="meta">Price not available</span>`}
        <span class="booking-links">
          <a class="btn small ghost" href="#/hotel/${encodeURIComponent(h.hotel_id)}">Hotel page</a>
          ${link ? `<a class="btn small" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Book hotel ↗</a>` : ""}
        </span>
      </div>
    </div>
  </div>`;
};

/* activities grouped by kind: ancient sites, museums, the Nile, parks, markets, tours, landmarks */
const ACTIVITY_GROUPS = [
  { key: "ancient", en: "Ancient sites", ar: "مواقع أثرية", icon: "𓉐" },
  { key: "museum", en: "Museums & heritage", ar: "متاحف وتراث", icon: "𓋹" },
  { key: "nile", en: "Nile & waterfront", ar: "النيل والكورنيش", icon: "𓈗" },
  { key: "nature", en: "Parks & nature", ar: "حدائق وطبيعة", icon: "𓆭" },
  { key: "market", en: "Markets & bazaars", ar: "أسواق وبازارات", icon: "𓎛" },
  { key: "tours", en: "Tours & boat trips", ar: "جولات ورحلات نيلية", icon: "𓊛" },
  { key: "landmark", en: "Landmarks & local spots", ar: "معالم وأماكن محلية", icon: "𓇳" },
];
const activityGroupOf = (p) => {
  const sub = String(p.activity_subtype || "").toLowerCase(), cat = String(p.category || "").toLowerCase();
  if (/tour|travel agency|boat/.test(cat)) return "tours";
  if (sub === "ancient_monument" || sub === "archaeological_site") return "ancient";
  if (sub === "museum_heritage") return "museum";
  if (sub === "waterfront_walk") return "nile";
  if (sub === "park_nature" || cat === "park") return "nature";
  if (sub === "market_bazaar") return "market";
  return "landmark";
};
function activityGroups(rows, isAr) {
  if (!rows.length) return `<p class="empty">${esc(isAr ? "لا توجد أماكن قريبة مسجلة بعد." : "No attractions found near this site yet.")}</p>`;
  const by = {};
  rows.forEach((p) => (by[activityGroupOf(p)] ||= []).push(p));
  return ACTIVITY_GROUPS.filter((g) => by[g.key]).map((g) =>
    `<section class="cat-group activity-group"><h2 class="cat-head"><span class="glyph" aria-hidden="true">${g.icon}</span> ${esc(isAr ? g.ar : g.en)} <span>${by[g.key].length}</span></h2>${grid(by[g.key], (p) => placeCard(p, "attraction"))}</section>`).join("");
}

/* restaurants grouped by kind of food */
const DINING_GROUPS = [
  { key: "egyptian", en: "Egyptian & Arab", ar: "مصري وعربي", icon: "𓎛" },
  { key: "seafood", en: "Seafood", ar: "مأكولات بحرية", icon: "𓆛" },
  { key: "grill", en: "Grill & BBQ", ar: "مشويات", icon: "𓊮" },
  { key: "italian", en: "Italian & pizza", ar: "إيطالي وبيتزا", icon: "𓌉" },
  { key: "world", en: "International", ar: "مطاعم عالمية", icon: "𓇳" },
  { key: "cafe", en: "Cafés & desserts", ar: "مقاهٍ وحلويات", icon: "𓏌" },
  { key: "fast", en: "Quick bites", ar: "وجبات سريعة", icon: "𓂻" },
  { key: "general", en: "Restaurants", ar: "مطاعم متنوعة", icon: "𓉐" },
];
const diningGroupOf = (r) => {
  const t = `${r.cuisine_type || ""} ${r.category || ""}`.toLowerCase();
  if (/egyptian|arab|lebanese|nubian|koshari|oriental/.test(t)) return "egyptian";
  if (/seafood|fish/.test(t)) return "seafood";
  if (/grill|bbq|barbecue|meat|chicken/.test(t)) return "grill";
  if (/italian|pizza/.test(t)) return "italian";
  if (/cafe|café|coffee|dessert|bakery/.test(t)) return "cafe";
  if (/fast food/.test(t)) return "fast";
  if (/french|western|american|fusion|chinese|mediterranean|eclectic|asian|indian|haute|fine dining/.test(t)) return "world";
  return "general";
};

/* attractions and restaurants near a museum (kind = "attraction" | "restaurant") */
const placeCard = (p, kind) => {
  const name = first(p, [`${kind}_name`, "name"]) || "Place";
  const rating = Number(p.rating) || null, reviews = Number(p.reviews) || 0;
  const label = kind === "attraction" && p.activity_subtype && (!p.category || p.category === "Tourist attraction")
    ? pretty(p.activity_subtype) : p.category;
  const maps = mapsPlaceUrl(p, `${name} ${p.city || ""} Egypt`);
  const site = safeUrl(p.website);
  const pid = placeId(p, kind);
  return `
  <div class="card place has-media">
    ${media(name, "card-media", "", { src: p.photo_url, wiki: false })}
    <div class="card-body">
      <div class="hotel-top">
        <h3>${esc(name)}</h3>
        ${rating ? `<span class="rating" aria-label="Rated ${rating} out of 5">★ ${rating}</span>` : ""}
      </div>
      ${label ? `<div class="where">${esc(label)}</div>` : ""}
      ${p.address ? `<div class="meta">${esc(p.address)}</div>` : ""}
      ${p.opening_hours_text ? `<div class="meta">${esc(p.opening_hours_text)}</div>` : ""}
      <div class="tags">
        ${km(p.distance_km) ? `<span class="tag accent">${km(p.distance_km)} away</span>` : ""}
        ${reviews ? `<span class="tag">${fmt(reviews)} reviews</span>` : ""}
        ${p.price_level ? `<span class="tag">${esc(p.price_level)}</span>` : ""}
      </div>
      <div class="hotel-bottom">
        ${pid ? `<a class="btn small ghost" href="#/${esc(kind)}/${encodeURIComponent(pid)}">${kind === "restaurant" ? "Restaurant page" : "Activity page"}</a>` : ""}
        ${site ? `<a class="btn small" href="${esc(site)}" target="_blank" rel="noopener noreferrer">${kind === "restaurant" ? "Menu / Website ↗" : "Website ↗"}</a>` : ""}
        ${maps ? `<a class="btn small ghost" href="${esc(maps)}" target="_blank" rel="noopener noreferrer">Directions ↗</a>` : ""}
      </div>
    </div>
  </div>`;
};

/* "Photo: <credit>, <licence>" with a link to the file page, when the record has one */
const photoCredit = (row, prefix = "Photo") => {
  const credit = first(row, ["photo_credit"]), licence = first(row, ["photo_license"]), page = safeUrl(row.photo_page);
  if (!credit && !licence) return "";
  const text = esc([credit, licence].filter(Boolean).join(", "));
  return `<p class="source photo-credit">${esc(prefix)}: ${page ? `<a href="${esc(page)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text}</p>`;
};

const grid = (items, render, emptyMsg = "Nothing here yet.") =>
  items.length ? `<div class="grid">${items.map(render).join("")}</div>` : `<p class="empty">${esc(emptyMsg)}</p>`;

async function museumsById() {
  const list = await api("/museums");
  return Object.fromEntries(list.map((m) => [m.museum_id, m]));
}

/* ================================================================ maps */
function baseMap(el) {
  const map = L.map(el, { scrollWheelZoom: false });
  const lightUrl = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
  const darkBaseUrl = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
  const darkRefUrl = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}";
  const osmUrl = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  const attr = '&copy; <a href="https://www.esri.com">Esri</a> &amp; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

  let fallback = false;
  let errCount = 0;
  const baseLayer = L.tileLayer(lightUrl, { attribution: attr, maxZoom: 19 }).addTo(map);
  const darkRefLayer = L.tileLayer(darkRefUrl, { maxNativeZoom: 16, maxZoom: 19, pane: "tilePane", zIndex: 250 });

  const syncTheme = (theme) => {
    const isDark = theme === "dark";
    el.classList.toggle("map-osm-dark", isDark && fallback);
    if (fallback) {
      if (map.hasLayer(darkRefLayer)) map.removeLayer(darkRefLayer);
      baseLayer.options.maxNativeZoom = 19;
      baseLayer.setUrl(osmUrl);
      return;
    }
    baseLayer.options.maxNativeZoom = isDark ? 16 : 19;
    baseLayer.setUrl(isDark ? darkBaseUrl : lightUrl);
    if (isDark) darkRefLayer.addTo(map);
    else if (map.hasLayer(darkRefLayer)) map.removeLayer(darkRefLayer);
  };

  baseLayer.on("tileerror", () => {
    if (fallback) return;
    if (++errCount >= 3) {
      fallback = true;
      syncTheme(document.documentElement.dataset.theme);
    }
  });

  syncTheme(document.documentElement.dataset.theme);
  const change = (event) => syncTheme(event.detail);
  window.addEventListener("udjat-theme", change);
  let ro = null;
  if ("ResizeObserver" in window) {
    ro = new ResizeObserver(() => { try { map.invalidateSize(); } catch { /* map unloaded */ } });
    ro.observe(el);
  }
  map.on("popupopen", () => {
    try { map.eachLayer((layer) => layer?.closeTooltip?.()); } catch { /* ignore */ }
  });
  map.on("unload", () => {
    window.removeEventListener("udjat-theme", change);
    ro?.disconnect();
  });
  setTimeout(() => { try { map.invalidateSize(); } catch { /* map unloaded */ } }, 150);
  return map;
}
const canHoverTooltip = () => window.innerWidth > 760 && window.matchMedia("(hover: hover) and (pointer: fine)").matches && !navigator.maxTouchPoints;
const pin = (label) => {
  const compact = window.innerWidth <= 760;
  const sz = compact ? 24 : 30;
  return L.divIcon({
    className: "pin",
    html: `<span>${label !== "" && label != null ? `<b class="pin-txt">${esc(label)}</b>` : ""}</span>`,
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, Math.round(sz * 1.15)],
    popupAnchor: [0, -Math.round(sz * 1.12)],
  });
};

function drawMap(el, museums, zoom) {
  const pts = museums.filter((m) => m.latitude !== "" && m.longitude !== "" && m.latitude != null && m.longitude != null);
  el.hidden = !window.L || !pts.length;
  if (el.hidden) return null;
  const map = baseMap(el);
  const isAr = currentLang === "ar";
  const hasHover = canHoverTooltip();
  const pad = window.innerWidth <= 760 ? 26 : 40;
  pts.forEach((m) => {
    const marker = L.marker([m.latitude, m.longitude], { icon: pin("") }).addTo(map)
      .bindPopup(`<b>${esc(m.museum_name)}</b><br>${esc(cityLabel(m.city || ""))}<br><a href="#/museum/${encodeURIComponent(m.museum_id)}">${isAr ? "افتح المتحف" : "Open museum"}</a>`);
    if (hasHover) marker.bindTooltip(esc(m.museum_name), { direction: "top", offset: [0, -24] });
  });
  if (pts.length === 1) map.setView([pts[0].latitude, pts[0].longitude], zoom || 13);
  else map.fitBounds(pts.map((m) => [m.latitude, m.longitude]), { padding: [pad, pad] });
  return map;
}

/* ================================================================ the Nile (journey section) */
const NILE_MAIN = [[31.45, 30.37], [31.1, 30.6], [30.6, 30.9], [30.12, 31.24], [29.6, 31.25], [29.07, 31.1], [28.1, 30.75], [27.5, 30.85],
  [27.18, 31.18], [26.56, 31.7], [26.16, 32.72], [25.7, 32.64], [25.3, 32.55], [24.98, 32.88], [24.5, 32.95], [24.09, 32.9],
  [23.6, 32.85], [23.1, 32.7], [22.7, 32.2], [22.3, 31.62], [22.1, 31.4]];
const NILE_DAMIETTA = [[30.12, 31.24], [30.6, 31.3], [31.0, 31.5], [31.45, 31.85]];

function nileGeometry(W = 460, H = 560, PAD = 32) {
  const lat0 = 31.75, lat1 = 21.95, lon0 = 28.7, lon1 = 33.7;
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
  museums.filter((m) => m.latitude != null && m.latitude !== "" && m.longitude != null && m.longitude !== "").forEach((m) => {
    const c = (cities[m.city || "Egypt"] ||= { name: m.city || "Egypt", lat: 0, lon: 0, museums: [] });
    c.lat += Number(m.latitude); c.lon += Number(m.longitude); c.museums.push(m);
  });
  return Object.values(cities).map((c) => ({ ...c, lat: c.lat / c.museums.length, lon: c.lon / c.museums.length }))
    .sort((a, b) => b.lat - a.lat);
}

/* Where each city's circle and name go. Cities that sit close together on the map (Cairo, Giza, Saqqara) are
   pushed apart so every circle and label stay clear of neighbors and the Nile path on all screens. */
function journeyLayout(cities, g = nileGeometry()) {
  const { W, H, X, Y } = g;
  const MIN = 22;
  const sampleRiver = (coords, steps) => {
    const out = [], pxy = coords.map(([la, lo]) => [X(lo), Y(la)]);
    for (let i = 1; i < pxy.length; i++) {
      const [x0, y0] = pxy[i - 1], [x1, y1] = pxy[i];
      for (let s = 0; s <= steps; s++) { const u = s / steps; out.push([x0 + (x1 - x0) * u, y0 + (y1 - y0) * u]); }
    }
    return out;
  };
  const riverPts = [...sampleRiver(NILE_MAIN, 12), ...sampleRiver(NILE_DAMIETTA, 8)];
  const pts = cities.map((c) => ({ c, tx: X(c.lon), ty: Y(c.lat), x: X(c.lon), y: Y(c.lat) }));
  for (let round = 0; round < 140; round++) {
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i], b = pts[j];
      let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= MIN) continue;
      if (d < 0.01) { dx = 1; dy = 0.3; d = Math.hypot(dx, dy); }
      const push = (MIN - d) / 2;
      a.x -= (dx / d) * push; a.y -= (dy / d) * push;
      b.x += (dx / d) * push; b.y += (dy / d) * push;
    }
    pts.forEach((p) => { p.x += (p.tx - p.x) * 0.02; p.y += (p.ty - p.y) * 0.02; });
  }
  const boxes = [];
  const hits = (box) => box.x1 < 8 || box.x2 > W - 8 || box.y1 < 34 || box.y2 > H - 8 ||
    boxes.some((o) => box.x1 - 3 < o.x2 && box.x2 + 3 > o.x1 && box.y1 - 3 < o.y2 && box.y2 + 3 > o.y1) ||
    pts.some((p) => p.x + 10 > box.x1 && p.x - 10 < box.x2 && p.y + 10 > box.y1 && p.y - 10 < box.y2) ||
    riverPts.some(([rx, ry]) => rx + 4 > box.x1 && rx - 4 < box.x2 && ry + 4 > box.y1 && ry - 4 < box.y2);
  pts.forEach((p) => {
    const label = cityLabel(p.c.name);
    const width = label.length * 8.8 + 8;
    const moved = p.x - p.tx;
    const prefer = p.c.name === "Alexandria" ? -1 : (Math.abs(moved) > 3 ? Math.sign(moved) : (p.x > W * 0.58 ? -1 : 1));
    let pick = null;
    for (const dy of [0, 14, -14, 24, -24, 34, -34]) {
      for (const side of [prefer, -prefer]) {
        const lx = side > 0 ? p.x + 13 : p.x - 13;
        const box = { x1: side > 0 ? lx : lx - width, x2: side > 0 ? lx + width : lx, y1: p.y + dy - 10, y2: p.y + dy + 10 };
        if (!hits(box)) { pick = { lx, ly: p.y + dy + 5, side, box }; break; }
      }
      if (pick) break;
    }
    pick ||= { lx: prefer > 0 ? p.x + 13 : p.x - 13, ly: p.y + 5, side: prefer, box: null };
    if (pick.box) boxes.push(pick.box);
    Object.assign(p, { lx: pick.lx, ly: pick.ly, label, anchor: pick.side > 0 ? "start" : "end" });
  });
  return pts;
}

function journeySVG(cities) {
  const g = nileGeometry();
  const { W, H, X, Y } = g;
  const coast = `M0,0 H${W} V${Y(31.3).toFixed(1)} C${(W * .8).toFixed(1)},${Y(31.62).toFixed(1)} ${(W * .55).toFixed(1)},${Y(31.58).toFixed(1)} ${X(30.4).toFixed(1)},${Y(31.52).toFixed(1)} S${X(29.75).toFixed(1)},${Y(31.18).toFixed(1)} 0,${Y(31.08).toFixed(1)} Z`;
  const f = (n) => n.toFixed(1);
  const seaLabel = currentLang === "ar" ? "البحر المتوسط" : "Mediterranean Sea";
  const dots = journeyLayout(cities, g).map((p, i) => {
    const moved = Math.hypot(p.x - p.tx, p.y - p.ty) > 4;
    return `<g class="jdot" data-i="${i}" data-x="${f(p.x)}" data-y="${f(p.y)}" tabindex="0" role="button" aria-label="${esc(p.label)}" aria-pressed="false">
      ${moved ? `<line class="jdot-lead" x1="${f(p.tx)}" y1="${f(p.ty)}" x2="${f(p.x)}" y2="${f(p.y)}"></line><circle class="jdot-spot" cx="${f(p.tx)}" cy="${f(p.ty)}" r="2.2"></circle>` : ""}
      <circle class="jdot-halo" cx="${f(p.x)}" cy="${f(p.y)}" r="8"></circle>
      <circle class="jdot-core" cx="${f(p.x)}" cy="${f(p.y)}" r="6.5"></circle>
      <text x="${f(p.lx)}" y="${f(p.ly)}" text-anchor="${p.anchor}">${esc(p.label)}</text></g>`;
  }).join("");
  const mainD = g.path(NILE_MAIN);
  return `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(currentLang === "ar" ? "خريطة النيل والمدن التي تضم متاحف" : "Map of the Nile with the cities that have museums")}">
    <defs>
      <linearGradient id="riverGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6DC8A"/><stop offset="1" stop-color="#B8901F"/></linearGradient>
      <linearGradient id="seaGrad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0.06" style="stop-color:var(--sea-fill, #143F66);stop-opacity:0"/>
        <stop offset="0.22" style="stop-color:var(--sea-fill, #143F66);stop-opacity:1"/>
        <stop offset="0.86" style="stop-color:var(--sea-fill, #143F66);stop-opacity:1"/>
        <stop offset="0.98" style="stop-color:var(--sea-fill, #143F66);stop-opacity:0"/>
      </linearGradient>
    </defs>
    <path class="sea" d="${coast}"></path>
    <text class="sea-label" x="${Math.round(W * 0.66)}" y="21" text-anchor="middle">${esc(seaLabel)}</text>
    <path class="river ghost" d="${mainD}"></path>
    <path class="river ghost thin" d="${g.path(NILE_DAMIETTA)}"></path>
    <path class="river travelled" id="travelled" d="${mainD}"></path>
    <path class="river flow" d="${mainD}"></path>
    <path class="river flow thin" d="${g.path(NILE_DAMIETTA)}"></path>
    ${dots}
    <g class="nile-beacon" id="nile-beacon"><circle cx="0" cy="0" r="3.5"></circle></g>
  </svg>`;
}

function startJourney(section, cities) {
  const svg = section.querySelector("svg");
  const river = svg.querySelector("#travelled");
  const beacon = svg.querySelector("#nile-beacon");
  const total = river.getTotalLength();
  const g = nileGeometry();
  // where along the river each city sits (closest point on the path)
  const samples = Array.from({ length: 400 }, (_, i) => { const l = (i / 399) * total; const p = river.getPointAtLength(l); return [l, p.x, p.y]; });
  const stopsAt = cities.map((c) => {
    const x = g.X(c.lon), y = g.Y(c.lat);
    return samples.reduce((best, s) => ((s[1] - x) ** 2 + (s[2] - y) ** 2 < best.d ? { l: s[0], d: (s[1] - x) ** 2 + (s[2] - y) ** 2 } : best), { l: 0, d: Infinity }).l;
  });
  river.style.strokeDasharray = total;
  const steps = [...section.querySelectorAll(".stop")];
  const dots = [...svg.querySelectorAll(".jdot")];
  const stopsPos = dots.map((d) => ({ x: Number(d.dataset.x) || 0, y: Number(d.dataset.y) || 0 }));
  let activeStop = 0, current = stopsAt[0] || 0, target = current, frame = null;
  let bx = stopsPos[0]?.x ?? 0, by = stopsPos[0]?.y ?? 0;
  const phone = window.matchMedia("(max-width: 860px)");
  const mapBox = svg.parentElement;
  const place = (len, x = bx, y = by) => {
    river.style.strokeDashoffset = total - len;
    if (beacon) beacon.setAttribute("transform", `translate(${x.toFixed(2)},${y.toFixed(2)})`);
  };
  let lastT = 0;
  const tick = (now) => {
    const dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 1 / 60;
    lastT = now;
    const k = 1 - Math.exp(-dt * (phone.matches ? 22 : 18));
    current += (target - current) * k;
    if (Math.abs(target - current) < 0.3) current = target;
    const goal = stopsPos[activeStop] || { x: bx, y: by };
    const distLeft = Math.abs(target - current);
    let gx = goal.x, gy = goal.y;
    if (distLeft > 10) {
      const pt = river.getPointAtLength(Math.min(total, Math.max(0, current)));
      const pull = distLeft < 28 ? 1 - (distLeft - 10) / 18 : 0;
      gx = pt.x + (goal.x - pt.x) * pull;
      gy = pt.y + (goal.y - pt.y) * pull;
    }
    bx += (gx - bx) * k;
    by += (gy - by) * k;
    const settledLen = current === target;
    if (settledLen && Math.hypot(goal.x - bx, goal.y - by) < 0.25) {
      bx = goal.x; by = goal.y;
    }
    place(current, bx, by);
    if (!settledLen || bx !== goal.x || by !== goal.y) frame = requestAnimationFrame(tick);
    else { frame = null; lastT = 0; }
  };
  const setActive = (i) => {
    steps.forEach((s, j) => s.classList.toggle("active", j === i));
    dots.forEach((d, j) => {
      d.classList.toggle("active", j === i);
      d.setAttribute("aria-pressed", String(j === i));
    });
  };
  const activate = (i) => {
    if (i < 0) return;
    activeStop = i;
    setActive(i);
    if (!phone.matches) {
      target = stopsAt[i];
      if (frame === null) frame = requestAnimationFrame(tick);
    }
  };
  dots.forEach((dot, i) => {
    const jump = (fromPointer) => {
      if (fromPointer) dot.blur?.();
      activeStop = i;
      setActive(i);
      target = stopsAt[i];
      if (frame === null) frame = requestAnimationFrame(tick);
      steps[i].scrollIntoView({ behavior: "smooth", block: phone.matches ? "start" : "center" });
    };
    dot.addEventListener("click", () => jump(true));
    dot.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); jump(false); }
    });
  });
  /* Phones: derive BOTH active card/dot AND beacon travel from the same reading anchor below the map strip */
  function follow() {
    if (!phone.matches || !steps.length) return;
    syncTopbarHeight();
    const line = mapBox.getBoundingClientRect().bottom + 48;
    const anchors = steps.map((s) => s.getBoundingClientRect().top + 36);
    const atEnd = section.getBoundingClientRect().bottom <= window.innerHeight + 4;
    let activeIdx = 0;
    if (atEnd || line >= anchors[anchors.length - 1]) {
      activeIdx = stopsAt.length - 1;
    } else if (line > anchors[0]) {
      const i = anchors.findIndex((a, j) => line >= a && line < anchors[j + 1]);
      if (i >= 0) {
        const f = (line - anchors[i]) / Math.max(1, anchors[i + 1] - anchors[i]);
        activeIdx = f >= 0.45 ? i + 1 : i;
      }
    }
    activeStop = activeIdx;
    setActive(activeIdx);
    target = stopsAt[activeIdx];
    if (frame === null) frame = requestAnimationFrame(tick);
  }
  let io = null;
  const watch = () => {
    io?.disconnect();
    io = null;
    if (phone.matches) {
      follow();
      return;
    }
    if (!("IntersectionObserver" in window)) return;
    io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) activate(steps.indexOf(e.target)); });
    }, { rootMargin: "-45% 0px -45% 0px" });
    steps.forEach((step) => io.observe(step));
  };
  let wt = 0;
  const onResize = () => {
    clearTimeout(wt);
    wt = setTimeout(() => { watch(); place(current, bx, by); }, 120);
  };
  window.addEventListener("scroll", follow, { passive: true });
  window.addEventListener("resize", onResize, { passive: true });
  phone.addEventListener?.("change", watch);
  place(current, bx, by);
  if (steps.length) setActive(0);
  watch();
  return () => {
    io?.disconnect(); if (frame !== null) cancelAnimationFrame(frame);
    clearTimeout(wt);
    phone.removeEventListener?.("change", watch);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("scroll", follow);
  };
}

/* ================================================================ landing page */
/* The video hero at the top of the landing page (the film and sand titles live in hero.js). */
function videoHeroHTML() {
  const isAr = currentLang === "ar";
  const sub = isAr
    ? { museums: "كل المواقع على خريطة واحدة", artifacts: "الكنوز وأصحابها", people: "الملوك والملكات والكتبة", hotels: "أماكن للإقامة بالقرب منها", guide: "اسأل المرشد المتحفي أي شيء" }
    : { museums: "Every site on one map", artifacts: "The treasures and who owned them", people: "Kings, queens and scribes", hotels: "Places to stay nearby", guide: "Ask the museum guide anything" };
  const item = (href, key, icon, wide = false) => `<li${wide ? ' class="wide"' : ""}><a href="#/${href}" role="menuitem">${icon}<b>${esc(t(key))}</b><span>${esc(sub[href])}</span></a></li>`;
  return `
    <section class="vhero" aria-label="${isAr ? "رحلة مصورة عبر مصر" : "A film journey through Egypt"}">
      <video class="vhero-film" data-src="egypt_hero.mp4?v=2" data-src-mobile="egypt_hero_mobile.mp4?v=2" poster="egypt_poster.jpg" muted autoplay loop playsinline webkit-playsinline disablepictureinpicture disableremoteplayback aria-hidden="true" tabindex="-1"></video>
      <div class="vhero-shade" aria-hidden="true"></div>
      <canvas class="sand" aria-hidden="true"></canvas>
      <p class="still-title" aria-hidden="true"></p>
      <h1 class="sr-only">${esc(t("hero_h1"))}</h1>
      <div class="hero-actions">
        <a class="btn" href="#/planner">${esc(t("hero_plan"))}</a>
        <div class="explore-wrap">
          <button type="button" class="btn outline" id="explore" aria-haspopup="true" aria-expanded="false" aria-controls="explore-menu">${isAr ? "استكشف" : "Explore"}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
          <ul class="explore-menu" id="explore-menu" role="menu" hidden>
            ${item("museums", "nav_museums", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-6 10 6z"/></svg>')}
            ${item("artifacts", "nav_artifacts", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a4 4 0 0 1 0 8 4 4 0 0 1 0-8zM12 11v10M7 15h10"/></svg>')}
            ${item("people", "nav_people", '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>')}
            ${item("hotels", "nav_hotels", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20V8M3 14h18v6M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="2"/></svg>')}
          </ul>
        </div>
      </div>
      <aside class="service" aria-live="polite"><span class="eye" aria-hidden="true">𓂀</span><p></p></aside>
    </section>`;
}

function wireVideoHero(page) {
  const hero = $app.querySelector(".vhero");
  if (!hero) return;
  if (window.UdjatHero) page.cleanups.push(window.UdjatHero.mount(hero, { lang: currentLang }));
  // Explore opens the menu of sections; Esc or a click outside closes it, arrow keys move between them
  const btn = hero.querySelector("#explore"), menu = hero.querySelector("#explore-menu");
  const links = [...menu.querySelectorAll("a")];
  const setOpen = (open, focusFirst = false) => {
    menu.hidden = !open; btn.setAttribute("aria-expanded", String(open));
    if (open && focusFirst) links[0].focus();
  };
  btn.addEventListener("click", () => setOpen(menu.hidden, false));
  btn.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true, true); } });
  menu.addEventListener("keydown", (e) => {
    const i = links.indexOf(document.activeElement);
    if (e.key === "Escape") { setOpen(false); btn.focus(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); links[(i + 1) % links.length].focus(); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); links[(i - 1 + links.length) % links.length].focus(); }
  });
  const outside = (e) => { if (!menu.hidden && !e.target.closest(".explore-wrap")) setOpen(false); };
  const esc = (e) => { if (e.key === "Escape" && !menu.hidden) { setOpen(false); btn.focus(); } };
  document.addEventListener("click", outside);
  document.addEventListener("keydown", esc);
  page.cleanups.push(() => { document.removeEventListener("click", outside); document.removeEventListener("keydown", esc); });
}

async function pageLanding(page) {
  $app.innerHTML = `${videoHeroHTML()}<div id="landing-rest">${loading()}</div>`;
  wireVideoHero(page);
  // Start all landing fetches concurrently instead of waiting sequentially across 3 waterfalls.
  const museumsReq = api("/museums");
  const artifactsReq = api("/artifacts").catch(() => null);
  const peopleReq = api("/people").catch(() => null);
  let museums;
  try {
    museums = await museumsReq;
  } catch (error) {
    if (page !== activePage) return;
    const rest = document.getElementById("landing-rest");
    if (rest) rest.innerHTML = `<div class="container">${errorBox(error)}</div>`;
    return;
  }
  if (page !== activePage) return;
  const cities = citiesOf(museums);

  const isAr = currentLang === "ar";
  document.getElementById("landing-rest").innerHTML = `
    <section class="band ways-band in-view">
      <div class="ways">
        <a href="#/museums"><span class="glyph" aria-hidden="true">𓉐</span><h3>${esc(t("ways_m_t"))}</h3>
          <p>${esc(t("ways_m_p"))}</p><span class="go">${isAr ? `عرض جميع المواقع (${museums.length})` : `See all ${museums.length} sites`}</span></a>
        <a href="#/artifacts"><span class="glyph" aria-hidden="true">𓋹</span><h3>${esc(t("ways_a_t"))}</h3>
          <p>${esc(t("ways_a_p"))}</p><span class="go">${esc(t("ways_a_go"))}</span></a>
        <a href="#/planner"><span class="glyph" aria-hidden="true">𓊛</span><h3>${esc(t("ways_p_t"))}</h3>
          <p>${esc(t("ways_p_p"))}</p><span class="go">${esc(t("ways_p_go"))}</span></a>
      </div>
    </section>

    <section class="journey" id="journey">
      <div class="journey-head band">
        <h2>${esc(t("journey_h2"))}</h2>
        <p>${esc(t("journey_p"))}</p>
      </div>
      <div class="journey-body">
        <div class="journey-map">${journeySVG(cities)}</div>
        <div class="journey-steps">
          ${cities.map((c) => `
            <article class="stop">
          ${media(c.museums[0].museum_name, "stop-media")}
              <div class="stop-text">
                <h3>${esc(cityLabel(c.name))}</h3>
                <p class="meta">${isAr ? `${c.museums.length} ${c.museums.length === 1 ? "موقع" : "مواقع"} للزيارة` : `${c.museums.length} ${c.museums.length === 1 ? "site" : "sites"} to visit`}</p>
                <ul>${c.museums.map((m) => `<li><a href="#/museum/${encodeURIComponent(m.museum_id)}">${esc(m.museum_name)}</a><span>${fmt(m.artifact_count)} ${isAr ? (Number(m.artifact_count) >= 3 && Number(m.artifact_count) <= 10 ? "قطع" : "قطعة") : (Number(m.artifact_count) === 1 ? "artifact" : "artifacts")}</span></li>`).join("")}</ul>
              </div>
            </article>`).join("")}
        </div>
      </div>
    </section>

    <section class="spotlight" id="spotlight" hidden></section>

    <section class="voices" id="voices" hidden></section>`;

  hydrate($app);
  page.cleanups.push(startJourney(document.getElementById("journey"), cities));



  const el = document.getElementById("spotlight");
  const loadSpotlight = (async () => {
    try {
      const allArts = await artifactsReq;
      const arts = (allArts || []).filter((a) => a.about);
      if (!el.isConnected) return;
      if (!arts.length) return;
      const a = arts.find((x) => /mask of tutankhamun/i.test(x.artifact_name)) || arts[Math.floor(Math.random() * arts.length)];
      const m = museums.find((x) => x.museum_id === a.museum_id);
      const intro = a.about.split("\n")[0].split(/(?<=\.)\s+/).slice(0, 2).join(" ");
      const facts = isAr
        ? [["الأسرة", a.dynasty], ["المادة", a.material], ["مكان الاكتشاف", a.findspot], ["المتحف", m && m.museum_name]].filter(([, v]) => v)
        : [["Dynasty", a.dynasty], ["Made of", a.material], ["Found at", a.findspot], ["Where to see it", m && m.museum_name]].filter(([, v]) => v);
      el.innerHTML = `
        <div class="band spot-grid">
          ${media(a.artifact_name, "spot-media", a.sources, { src: a.photo_url })}
          <div>
            <p class="kicker">${esc(t("spot_kicker"))}</p>
            <h2>${esc(a.artifact_name)}</h2>
            <p class="about">${esc(intro)}</p>
            <dl class="spot-facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
            <a class="btn" href="#/artifact/${a.artifact_id}">${esc(t("spot_btn"))}</a>
          </div>
        </div>`;
      el.hidden = false;
      hydrate(el);
    } catch { /* the landing page works without the spotlight */ }
  })();

  // People whose portraits speak
  const voices = document.getElementById("voices");
  const loadVoices = (async () => {
    try {
      const allPeople = await peopleReq;
      const speakers = (allPeople || []).filter(canTalk);
      if (!voices?.isConnected || !speakers.length) return;
      const famous = /tutankhamun|ramesses ii|nefertiti|cleopatra|hatshepsut|khufu|akhenaten|howard carter/i;
      const picks = [...speakers.filter((p) => famous.test(personName(p))), ...speakers.filter((p) => !famous.test(personName(p)))].slice(0, 12);
      voices.innerHTML = `
        <div class="band">
          <h2>${esc(t("voices_h2"))}</h2>
          <p>${isAr ? `يمكن لـ ${speakers.length} شخصية من المجموعات الإجابة عن أسئلتك صوتياً. اختر إحداها لبدء الحوار.` : `${speakers.length === 1 ? "One person" : `${speakers.length} people`} from the collections ${speakers.length === 1 ? "answers" : "answer"} your questions out loud. Choose one to start a conversation.`}</p>
          <div class="voice-row">${picks.map((p) => `
            <a class="voice" href="#/person/${encodeURIComponent(p.person_id)}">
              ${portrait(p, "voice-media")}
              <span>${esc(personName(p))}</span>
            </a>`).join("")}</div>
          <a class="btn outline" href="#/people">${esc(t("voices_all"))}</a>
        </div>`;
      voices.hidden = false;
      hydrate(voices);
    } catch { /* the landing page works without this section */ }
  })();

  await Promise.all([loadSpotlight, loadVoices]);
}

/* ================================================================ museums */
async function pageMuseums(page, params) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading(isAr ? "جاري تحميل المتاحف" : "Loading museums");
  const museums = await api("/museums");
  if (page !== activePage) return;
  const cities = uniq(museums.map((m) => m.city)).sort();
  let city = params.get("city") || "", q = "";

  $app.innerHTML = `
    <header class="page-head"><h1>${esc(t("museums_h1"))}</h1><p>${isAr ? `${museums.length} موقعاً أثرياً ومتحفاً في مصر. اختر من الخريطة أو القائمة.` : `${museums.length} sites across Egypt. Choose one on the map or in the list.`}</p></header>
    <div id="map" class="map"></div>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="${esc(t("museums_search"))}" aria-label="${esc(t("museums_search"))}">
      <div class="chips" id="chips">
        <button class="chip ${city ? "" : "on"}" data-city="">${esc(t("all_cities"))}</button>
        ${cities.map((c) => `<button class="chip ${c === city ? "on" : ""}" data-city="${esc(c)}">${esc(cityLabel(c))}</button>`).join("")}
      </div>
    </div>
    <div id="list"></div>`;

  let map = null;
  const mapEl = document.getElementById("map");
  const redraw = () => { map?.remove(); map = drawMap(mapEl, city ? museums.filter((m) => m.city === city) : museums, 12); };
  page.cleanups.push(() => map?.remove());
  redraw();
  const render = () => {
    const items = museums.filter((m) => (!city || m.city === city) && (!q || `${m.museum_name} ${m.city} ${m.address}`.toLowerCase().includes(q)));
    const list = document.getElementById("list");
    list.innerHTML = grid(items, museumCard, isAr ? "لا توجد متاحف مطابقة للبحث. جرّب اسماً آخر أو اختر كل المدن." : "No museums match your search. Try another name or choose All cities.");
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
  addChatDock(page);
}

async function pageMuseum(page, id) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading(isAr ? "جاري تحميل المتحف" : "Loading museum");
  const m = await api(`/museums/${encodeURIComponent(id)}`);
  if (page !== activePage) return;
  $app.innerHTML = `
    <section class="banner">
      ${media(m.museum_name, "banner-media", "", { src: m.photo_url })}
      <div class="banner-text container">
        <a class="back light" href="#/museums">${esc(t("back_museums"))}</a>
        <h1>${esc(m.museum_name)}</h1>
        <p>${esc(uniq([m.city, m.governorate, m.country]).map(cityLabel).join(isAr ? "، " : ", "))}</p>
      </div>
    </section>
    <div class="container">
      <div class="museum-top">
        <div class="facts">
          <div class="fact"><small>${isAr ? "العنوان" : "Address"}</small>${esc(m.address || "—")}</div>
          <div class="fact"><small>${esc(t("cnt_artifacts"))}</small>${fmt(m.artifact_count)}</div>
          <div class="fact"><small>${esc(t("cnt_people"))}</small>${fmt(m.person_count)}</div>
          ${extraFacts(m, ["museum_name", "city", "governorate", "country", "address", "artifact_count", "person_count"])}
        </div>
        <div class="museum-top-actions">
          <a class="btn" href="#/planner?museum=${encodeURIComponent(m.museum_id)}">${isAr ? "خطط لرحلة إلى هنا" : "Plan a trip here"}</a>
          <div class="museum-signals" id="museum-signals">
            <button type="button" class="sig-btn" data-sig="like">♡ ${isAr ? "إعجاب" : "Like"}</button>
            <button type="button" class="sig-btn" data-sig="wishlist">☆ ${isAr ? "قائمة الرغبات" : "Wishlist"}</button>
            <button type="button" class="sig-btn" data-sig="visit">✓ ${isAr ? "تمت الزيارة" : "Visited"}</button>
          </div>
          <p class="sig-note meta" id="sig-note" hidden></p>
        </div>
      </div>
      <div class="museum-info-cards">
        ${ticketBlock(m, isAr)}
        <section class="ticket-card weather-card" id="weather" hidden aria-live="polite"></section>
      </div>
      <div id="map" class="map small"></div>
      <div class="tabs" id="tabs" role="tablist">
        <button class="tab on" data-tab="artifacts" role="tab">${esc(t("tab_artifacts"))}</button>
        <button class="tab" data-tab="people" role="tab">${esc(t("tab_people"))}</button>
        <button class="tab" data-tab="hotels" role="tab">${esc(t("tab_hotels"))}</button>
        <button class="tab" data-tab="attractions" role="tab">${esc(t("tab_attractions"))}</button>
        <button class="tab" data-tab="restaurants" role="tab">${esc(t("tab_restaurants"))}</button>
        <button class="tab" data-tab="flights" role="tab">${esc(t("tab_flights"))}</button>
      </div>
      <div id="tabbody"></div>
      ${guidePanel(isAr ? "اسأل عن هذا المتحف" : "Ask about this museum", isAr ? `حدّثني عن ${m.museum_name}` : `Tell me about ${m.museum_name}`)}
    </div>`;
  $app.className = "";
  hydrate($app);
  wireMuseumSignals(page, m.museum_id, isAr);
  const map = drawMap(document.getElementById("map"), [m], 14);
  loadWeather(document.getElementById("weather"), m, isAr);
  page.cleanups.push(() => map?.remove());
  wireGuide(page, { museum_id: id });

  // Hotels, attractions and restaurants of the open tab also appear on the map.
  const nearby = map && window.L ? L.layerGroup().addTo(map) : null;
  const hasHover = canHoverTooltip();
  const plot = (rows, nameOf) => {
    if (!nearby) return;
    nearby.clearLayers();
    const pts = rows.filter((r) => r.latitude != null && r.longitude != null && r.latitude !== "" && r.longitude !== "")
      .map((r) => {
        const at = [Number(r.latitude), Number(r.longitude)];
        const mkr = L.circleMarker(at, { radius: 7, color: "#D4AF37", fillColor: "#D4AF37", weight: 2, fillOpacity: .9 })
          .addTo(nearby).bindPopup(esc(nameOf(r)));
        if (hasHover) mkr.bindTooltip(esc(nameOf(r)), { direction: "top" });
        return at;
      });
    if (m.latitude == null || m.latitude === "") return;
    const home = [Number(m.latitude), Number(m.longitude)];
    const pad = window.innerWidth <= 760 ? 24 : 30;
    if (pts.length) map.fitBounds([home, ...pts], { padding: [pad, pad], maxZoom: 15 });
    else map.setView(home, 14);
  };

  const body = document.getElementById("tabbody");
  const tabs = document.getElementById("tabs");
  let selection = 0, stopFlights = null;
  page.cleanups.push(() => stopFlights?.());
  const show = async (tab) => {
    const request = ++selection;
    tabs.querySelectorAll(".tab").forEach((t) => { t.classList.toggle("on", t.dataset.tab === tab); t.setAttribute("aria-selected", t.dataset.tab === tab); });
    stopFlights?.(); stopFlights = null;
    if (tab === "flights") {             // flights.js: live search, nothing to load from the catalog
      body.innerHTML = `<section class="ticket-card" id="flights"></section>`;
      plot([], () => "");
      stopFlights = window.UdjatFlights?.mount(body.querySelector("#flights"), { museumId: m.museum_id, isAr, apiBase: API }) || null;
      return;
    }
    body.innerHTML = loading();
    try {
      const rows = await api(`/museums/${encodeURIComponent(id)}/${tab}`);
      if (page !== activePage || request !== selection) return;
      if (tab === "artifacts") body.innerHTML = grid(rows, (a) => artifactCard(a), "No artifacts recorded for this site yet.");
      if (tab === "people") body.innerHTML = grid(rows, (p) => personCard(p), "No people recorded for this site yet.");
      if (tab === "hotels") body.innerHTML = grid(rows, (h) => hotelCard(h), "No hotels found near this site.");
      if (tab === "attractions") body.innerHTML = activityGroups(rows, currentLang === "ar");
      if (tab === "restaurants") body.innerHTML = grid(rows, (p) => placeCard(p, "restaurant"), "No restaurants found near this site yet.");
      plot(["hotels", "attractions", "restaurants"].includes(tab) ? rows : [],
        (r) => first(r, ["hotel_name", "attraction_name", "restaurant_name", "name"]) || "");
      hydrate(body);
    } catch (e) { if (page === activePage && request === selection) body.innerHTML = errorBox(e); }
  };
  tabs.onclick = (e) => e.target.dataset.tab && show(e.target.dataset.tab);
  show("artifacts");
}

/* ================================================================ artifacts */
async function pageArtifacts(page) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading(isAr ? "جاري تحميل الآثار" : "Loading artifacts");
  const [rows, byId] = await Promise.all([api("/artifacts"), museumsById()]);
  if (page !== activePage) return;
  const dynasties = uniq(rows.map((a) => a.dynasty)).sort();
  $app.innerHTML = `
    <header class="page-head"><h1>${esc(t("artifacts_h1"))}</h1><p>${isAr ? `${rows.length} قطعة أثرية في متاحف ومعابد مصر.` : `${rows.length} artifacts across Egypt's museums and temples.`}</p></header>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="${esc(t("artifacts_search"))}" aria-label="${esc(t("artifacts_search"))}">
      <select id="mus" aria-label="${esc(t("nav_museums"))}"><option value="">${esc(t("all_museums"))}</option>${Object.values(byId).map((m) => `<option value="${esc(m.museum_id)}">${esc(m.museum_name)}</option>`).join("")}</select>
      <select id="dyn" aria-label="${isAr ? "الأسرة" : "Dynasty"}"><option value="">${esc(t("all_dynasties"))}</option>${dynasties.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join("")}</select>
    </div>
    <div id="list"></div>`;
  const render = () => {
    const q = document.getElementById("q").value.toLowerCase(), mus = document.getElementById("mus").value, dyn = document.getElementById("dyn").value;
    const items = rows.filter((a) => (!mus || a.museum_id === mus) && (!dyn || a.dynasty === dyn) &&
      (!q || [a.artifact_name, a.artifact_type, a.material, a.findspot, a.dynasty].join(" ").toLowerCase().includes(q)));
    const list = document.getElementById("list");
    const empty = isAr ? "لا توجد قطع أثرية مطابقة. امسح الفلتر لعرض المزيد." : "No artifacts match. Clear a filter to see more.";
    if (!items.length) { list.innerHTML = grid(items, (a) => artifactCard(a, byId), empty); return; }
    // grouped by dynasty, in order (numbered dynasties first, then the rest A-Z, unknown last)
    const unknown = isAr ? "أسرة غير معروفة" : "Dynasty unknown";
    const groups = {};
    items.forEach((a) => { const d = (a.dynasty && a.dynasty !== "unknown") ? a.dynasty : unknown; (groups[d] = groups[d] || []).push(a); });
    const num = (d) => { const m = String(d).match(/\d+/); return m ? Number(m[0]) : Infinity; };
    const order = Object.keys(groups).sort((x, y) => (x === unknown) - (y === unknown) || num(x) - num(y) || x.localeCompare(y));
    list.innerHTML = order.map((d) => `<section class="cat-group"><h2 class="cat-head">${esc(d)} <span>${groups[d].length}</span></h2>${grid(groups[d], (a) => artifactCard(a, byId))}</section>`).join("");
    hydrate(list);
  };
  ["q", "mus", "dyn"].forEach((id) => (document.getElementById(id).oninput = render));
  render();
  addChatDock(page);
}

async function pageArtifact(page, id) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading(isAr ? "جاري تحميل القطعة" : "Loading artifact");
  const [a, byId] = await Promise.all([api(`/artifacts/${id}`), museumsById()]);
  if (page !== activePage) return;
  const m = byId[a.museum_id];
  $app.innerHTML = `
    <a class="back" href="${m ? `#/museum/${encodeURIComponent(m.museum_id)}` : "#/artifacts"}">${m ? `${isAr ? "→" : "←"} ${esc(m.museum_name)}` : esc(t("back_artifacts"))}</a>
    <div class="artifact-layout">
      ${media(a.artifact_name, "artifact-media", a.sources, { src: a.photo_url })}
      <div class="artifact-info">
        <p class="kicker">${esc(a.artifact_type || (isAr ? "قطعة أثرية" : "Artifact"))}</p>
        <h1>${esc(a.artifact_name)}</h1>
        ${m ? `<p class="meta">${isAr ? "معروضة في" : "On display at"} <a href="#/museum/${encodeURIComponent(m.museum_id)}">${esc(m.museum_name)}</a></p>` : ""}
        <div class="facts">${extraFacts(a, ["artifact_name", "artifact_type", "about"])}</div>
        ${a.about ? `<div class="about prose">${esc(a.about)}</div>` : ""}
        ${a.sources && a.sources !== "unknown" ? `<p class="source">${isAr ? "المصادر:" : "Sources:"} ${esc(a.sources)}</p>` : ""}
        ${photoCredit(a)}
      </div>
    </div>
    ${guidePanel(isAr ? "اسأل عن هذه القطعة الأثرية" : "Ask about this artifact", isAr ? `مم صُنع ${a.artifact_name}؟` : `What is ${a.artifact_name} made of?`)}
    <h2 class="section">${isAr ? "شخصيات مرتبطة" : "Related people"}</h2>
    <div id="people">${loading()}</div>`;
  hydrate($app);
  wireGuide(page, { artifact_id: id });
  const el = document.getElementById("people");
  try {
    const people = await api(`/artifacts/${id}/people`);
    if (el.isConnected) el.innerHTML = grid(people, (p) => personCard(p, byId), isAr ? "لا توجد شخصيات مرتبطة بهذه القطعة بعد." : "No people are linked to this artifact yet.");
  } catch (e) { if (el.isConnected) el.innerHTML = errorBox(e); }
}

/* ================================================================ people */
async function pagePeople(page) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading(isAr ? "جاري تحميل الشخصيات" : "Loading people");
  const [rows, byId] = await Promise.all([api("/people"), museumsById()]);
  if (page !== activePage) return;
  $app.innerHTML = `
    <header class="page-head"><h1>${esc(t("people_h1"))}</h1><p>${isAr ? `${rows.length} من الملوك والملكات وكبار المسؤولين والمكتشفين المرتبطين بالمجموعات. ${rows.some(canTalk) ? "افتح أي شخصية تحمل علامة <b>تتحدث</b> واسألها مباشرة." : ""}` : `${rows.length} kings, queens, officials and discoverers connected to the collections. ${rows.some(canTalk) ? "Open someone marked <b>Speaks</b> and ask them a question." : ""}`}</p></header>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="${esc(t("people_search"))}" aria-label="${esc(t("people_search"))}">
      <select id="mus" aria-label="${esc(t("nav_museums"))}"><option value="">${esc(t("all_museums"))}</option>${Object.values(byId).map((m) => `<option value="${esc(m.museum_id)}">${esc(m.museum_name)}</option>`).join("")}</select>
      ${rows.some(canTalk) ? `<label class="check"><input id="talk" type="checkbox"> ${isAr ? "الشخصيات المتحدثة فقط" : "Only people who speak"}</label>` : ""}
    </div>
    <div id="list"></div>`;
  const render = () => {
    const q = document.getElementById("q").value.toLowerCase(), mus = document.getElementById("mus").value;
    const talk = document.getElementById("talk")?.checked;
    const items = rows.filter((p) => (!mus || museumIds(p).includes(mus)) && (!talk || canTalk(p)) &&
      (!q || [personName(p), personRole(p), p.dynasty, p.about].join(" ").toLowerCase().includes(q)))
      .sort((a, b) => personName(a).localeCompare(personName(b)));
    const list = document.getElementById("list");
    const empty = isAr ? "لا توجد شخصيات مطابقة. امسح البحث لعرض الجميع." : "No people match. Clear the search to see everyone.";
    if (!items.length) { list.innerHTML = grid(items, (p) => personCard(p, byId), empty); return; }
    // grouped by museum (someone linked to two museums appears under both)
    const other = isAr ? "متاحف أخرى" : "Other museums";
    const groups = {};
    items.forEach((p) => {
      const ids = museumIds(p).filter((k) => byId[k] && (!mus || k === mus));
      (ids.length ? ids : [""]).forEach((k) => { (groups[k] = groups[k] || []).push(p); });
    });
    const name = (k) => (k ? byId[k].museum_name : other);
    const order = Object.keys(groups).sort((x, y) => (x === "") - (y === "") || name(x).localeCompare(name(y)));
    // one row per museum that you swipe sideways (arrow buttons on computers)
    list.innerHTML = order.map((k) => `<section class="cat-group"><h2 class="cat-head">${k ? `<a href="#/museum/${encodeURIComponent(k)}">${esc(name(k))}</a>` : esc(name(k))} <span>${groups[k].length}</span></h2>
      <div class="shelf-wrap">
        <button type="button" class="shelf-btn prev" aria-label="${isAr ? "السابق" : "Previous"}">‹</button>
        <div class="shelf">${groups[k].map(personTile).join("")}</div>
        <button type="button" class="shelf-btn next" aria-label="${isAr ? "التالي" : "Next"}">›</button>
      </div></section>`).join("");
    const dir = document.documentElement.dir === "rtl" ? -1 : 1;
    list.querySelectorAll(".shelf-wrap").forEach((w) => {
      const shelf = w.querySelector(".shelf"), prev = w.querySelector(".prev"), next = w.querySelector(".next");
      const update = () => {
        const max = shelf.scrollWidth - shelf.clientWidth, at = Math.abs(shelf.scrollLeft);
        prev.hidden = at < 4; next.hidden = at > max - 4;
      };
      prev.onclick = () => shelf.scrollBy({ left: -dir * shelf.clientWidth * 0.85, behavior: "smooth" });
      next.onclick = () => shelf.scrollBy({ left: dir * shelf.clientWidth * 0.85, behavior: "smooth" });
      shelf.addEventListener("scroll", update, { passive: true });
      update();
    });
    hydrate(list);
  };
  ["q", "mus", "talk"].forEach((id) => document.getElementById(id)?.addEventListener("input", render));
  render();
  addChatDock(page);
}

async function pagePerson(page, id) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading();
  const [p, byId] = await Promise.all([api(`/people/${id}`), museumsById()]);
  if (page !== activePage) return;
  const links = museumIds(p).filter((key) => byId[key]).map((key) =>
    `<a href="#/museum/${encodeURIComponent(key)}">${esc(byId[key].museum_name)}</a>`);
  const about = first(p, ["about", "biography", "description", "summary"]);
  const name = personName(p);
  const talks = canTalk(p);
  const tryFace = hasPhoto(p);   // every photo gets a chance: if a face is found, the person speaks
  const facts = extraFacts(p, ["person_name", "name", "full_name", "about", "biography", "description", "summary", "role", "title", "occupation"]);
  $app.innerHTML = `
    <a class="back" href="#/people">${esc(t("back_people"))}</a>
    <div class="person-layout">
      <figure class="person-figure">
        ${tryFace ? talkerMarkup(p) : portrait(p, "person-photo")}
        <figcaption>${tryFace ? `<span data-talk-note>${talks ? (isAr ? "صورة متحركة بصوت رقمي. " : "Animated portrait with a computer voice. ") : (isAr ? "صوت رقمي. " : "Computer voice. ")}</span>` : ""}${photoCredit(p)}</figcaption>
      </figure>
      <div class="person-info">
        ${tryFace ? `<p class="kicker" data-speaks-label${talks ? "" : " hidden"}>${isAr ? "يتحدث" : "Speaks"}</p>` : ""}
        <h1>${esc(name)}</h1>
        <p class="meta">${[esc(personRole(p) || ""), ...links].filter(Boolean).join(" · ")}</p>
        ${facts ? `<div class="facts">${facts}</div>` : ""}
        ${tryFace ? `<button class="btn" type="button" data-intro>${talks ? (isAr ? "استمع إلى" : "Hear") : (isAr ? "استمع إلى" : "Listen to")} ${esc(name)}</button>` : ""}
        ${about ? `<div class="about prose">${esc(about)}</div>` : ""}
      </div>
    </div>
    ${guidePanel(talks ? (isAr ? `اسأل ${name}` : `Ask ${name} a question`) : (isAr ? `اسأل عن ${name}` : `Ask about ${name}`), isAr ? `حدّثني عن ${name}` : `Tell me about ${name}`)}
    <h2 class="section">${isAr ? "آثار مرتبطة" : "Related artifacts"}</h2>
    <div id="arts">${loading()}</div>`;
  hydrate($app);
  const talker = tryFace ? makeTalker($app.querySelector("[data-talker]"), p) : null;
  if (talker) {
    page.cleanups.push(talker.stop);
    $app.querySelector("[data-intro]").onclick = () => {
      unlockAudio();
      talker.speak(introduction(p), currentLang === "ar" ? "ar" : "en", p.persona_gender || "neutral", "person");
    };
  }
  wireGuide(page, { person_id: id, about: name, gender: p.persona_gender || "neutral" }, talker);
  const el = document.getElementById("arts");
  try {
    const arts = await api(`/people/${id}/artifacts`);
    if (!el.isConnected) return;
    el.innerHTML = grid(arts, (a) => artifactCard(a, byId), isAr ? "لا توجد آثار مرتبطة بهذه الشخصية بعد." : "No artifacts are linked to this person yet.");
    hydrate(el);
  } catch (e) { if (el.isConnected) el.innerHTML = errorBox(e); }
}

/* ================================================================ hotels */
const BUDGET_RANGES = [
  { lo: 0, hi: Infinity, en: "Any", ar: "الكل" },
  { lo: 0, hi: 1500, en: "Under 1,500", ar: "أقل من 1,500" },
  { lo: 1500, hi: 3000, en: "1,500 – 3,000", ar: "1,500 – 3,000" },
  { lo: 3000, hi: 5000, en: "3,000 – 5,000", ar: "3,000 – 5,000" },
  { lo: 5000, hi: 10000, en: "5,000 – 10,000", ar: "5,000 – 10,000" },
  { lo: 10000, hi: Infinity, en: "10,000 +", ar: "أكثر من 10,000" },
];
/* today's weather for each city on the Hotels page: one Open-Meteo request for all the cities */
const cityWxCache = {};
async function cityWeather(list, groups, isAr) {
  const where = {};
  Object.entries(groups).forEach(([city, hs]) => {
    const pts = hs.map((h) => [Number(h.latitude), Number(h.longitude)]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && (a || b));
    if (pts.length) where[city] = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  });
  const need = Object.keys(where).filter((c) => !(c in cityWxCache));
  if (need.length) {
    try {
      const url = "https://api.open-meteo.com/v1/forecast?latitude=" + need.map((c) => where[c][0].toFixed(3)).join(",") +
        "&longitude=" + need.map((c) => where[c][1].toFixed(3)).join(",") + "&current=temperature_2m,weather_code&timezone=Africa%2FCairo";
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
      const res = await fetch(url, { signal: ctl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const d = await res.json(), arr = Array.isArray(d) ? d : [d];
        need.forEach((c, i) => { if (arr[i]?.current) cityWxCache[c] = arr[i].current; });
      }
    } catch { /* no weather: the list works without it */ }
  }
  if (!list.isConnected) return;
  list.querySelectorAll(".wx-chip").forEach((chip) => {
    const now = cityWxCache[chip.dataset.city];
    if (!now) return;
    const [kind, en, ar] = wxInfo(now.weather_code);
    chip.innerHTML = `${wxIcon(kind)}${Math.round(now.temperature_2m)}°`;
    chip.title = `${isAr ? ar : en} · ${isAr ? "الآن" : "now"}`;
    chip.hidden = false;
  });
}

/* ---------------------------------------------------------------- flights page (flights.js does the search box) */
async function pageFlights(page, params) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading(isAr ? "جاري التحميل" : "Loading");
  const list = await api("/museums");
  if (page !== activePage) return;
  const sites = [...list].map((m) => ({ ...m, city: cityLabel(m.city) })).sort((a, b) => String(a.museum_name).localeCompare(String(b.museum_name), isAr ? "ar" : "en"));
  const wanted = params.get("museum");
  $app.innerHTML = `
    <header class="page-head"><h1>${isAr ? "رحلات الطيران" : "Flights"}</h1>
      <p>${isAr ? "اختر الموقع الذي تريد زيارته ومدينتك، وسنعرض لك الرحلات المتاحة إلى أقرب مطار بأسعارها الحالية. الحجز يتم على Google Flights أو موقع شركة الطيران."
        : "Pick the site you want to visit and your city, and we'll show live flights to its nearest airport. You book on Google Flights or the airline's site."}</p></header>
    <section class="ticket-card" id="flights-page"></section>`;
  if (window.UdjatFlights) {
    page.cleanups.push(window.UdjatFlights.mount(document.getElementById("flights-page"), {
      museums: sites, museumId: sites.some((m) => m.museum_id === wanted) ? wanted : (sites.find((m) => m.museum_id === "gem") || sites[0])?.museum_id,
      isAr, apiBase: API, title: isAr ? "ابحث عن رحلة" : "Search flights",
    }));
  }
}

async function pageHotels(page) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading(isAr ? "جاري تحميل الفنادق" : "Loading hotels");
  const [allRows, byId] = await Promise.all([api("/hotels"), museumsById()]);
  if (page !== activePage) return;
  const rows = allRows.filter((h) => !h.museum_id || byId[h.museum_id]);   // hotels of sites still on the website
  $app.innerHTML = `
    <header class="page-head"><h1>${esc(t("hotels_h1"))}</h1><p>${isAr ? `أماكن للإقامة بالقرب من كل متحف، أو <a href="#/planner">دع المخطط يختار لك الأنسب</a>.` : `Places to stay near each museum. Or <a href="#/planner">let the planner choose for you</a>.`}</p></header>
    <div class="toolbar">
      <input id="q" type="search" class="search" placeholder="${esc(t("hotels_search"))}" aria-label="${esc(t("hotels_search"))}">
      <select id="mus" aria-label="${isAr ? "بالقرب من متحف" : "Near museum"}"><option value="">${isAr ? "قرب أي متحف" : "Near any museum"}</option>${Object.values(byId).map((m) => `<option value="${esc(m.museum_id)}">${esc(m.museum_name)}</option>`).join("")}</select>
      <label class="budget-input">${NIGHT_ICON}<span class="bi-label">${isAr ? "ميزانيتك" : "Your budget"}</span>
        <input id="budget" type="number" min="0" step="100" inputmode="numeric" placeholder="${isAr ? "مثلاً 3000" : "e.g. 3000"}" aria-label="${isAr ? "ميزانيتك لليلة بالجنيه" : "Your budget per night in EGP"}">
        <span class="bi-unit">${isAr ? "جنيه / ليلة" : "EGP / night"}</span></label>
      <select id="sort" aria-label="${isAr ? "الترتيب" : "Sort"}"><option value="price">${isAr ? "الأقل سعراً أولاً" : "Cheapest first"}</option><option value="rating">${isAr ? "الأعلى تقييماً أولاً" : "Best rated first"}</option></select>
    </div>
    <div class="budget-chips" role="group" aria-label="${isAr ? "نطاق السعر" : "Price range"}">
      <span class="bc-label">${isAr ? "نطاق السعر لليلة:" : "Price range per night:"}</span>
      ${BUDGET_RANGES.map((r, i) => `<button type="button" class="chip${i === 0 ? " on" : ""}" data-lo="${r.lo}" data-hi="${r.hi}" aria-pressed="${i === 0}">${esc(isAr ? r.ar : r.en)}</button>`).join("")}
    </div>
    <section class="ticket-card weather-card hotels-weather" id="weather" hidden aria-live="polite"></section>
    <div id="list"></div>`;
  const render = () => {
    const q = document.getElementById("q").value.toLowerCase(), mus = document.getElementById("mus").value;
    const budget = Number(document.getElementById("budget").value) || 0, sort = document.getElementById("sort").value;
    const on = document.querySelector(".budget-chips .chip.on"), lo = Number(on?.dataset.lo) || 0, hi = Number(on?.dataset.hi) || Infinity;
    const priceOk = (h) => {
      const p = hotelPrice(h);
      if (!budget && !lo && hi === Infinity) return true;            // no budget chosen: show every hotel
      return p != null && (!budget || p <= budget) && p >= lo && p < hi;
    };
    const items = rows.filter((h) => (!mus || h.museum_id === mus) && priceOk(h) &&
      (!q || Object.values(h).join(" ").toLowerCase().includes(q)));
    items.sort(sort === "price" ? (a, b) => (hotelPrice(a) ?? 1e12) - (hotelPrice(b) ?? 1e12) : (a, b) => (Number(hotelRating(b)) || 0) - (Number(hotelRating(a)) || 0));
    const distinct = [...new Map(items.map((h) => [h.hotel_id, h])).values()];
    const list = document.getElementById("list");
    const empty = isAr ? "لا توجد فنادق مطابقة. ارفع ميزانيتك أو اختر نطاقاً آخر أو متحفاً آخر." : "No hotels match. Raise your budget, pick another price range or choose another museum.";
    if (!distinct.length) { list.innerHTML = grid(distinct, (h) => hotelCard(h, byId), empty); return; }
    // grouped by region (city), from north to south, keeping the chosen sort inside each region
    const other = isAr ? "مناطق أخرى" : "Other areas";
    const groups = {}, lat = {};
    distinct.forEach((h) => {
      const r = h.city || byId[h.museum_id || h.nearest_museum_id]?.city || other;
      (groups[r] = groups[r] || []).push(h);
      const y = Number(h.latitude);
      if (Number.isFinite(y)) lat[r] = Math.max(lat[r] ?? -90, y);
    });
    const order = Object.keys(groups).sort((x, y) => (x === other) - (y === other) || (lat[y] ?? -90) - (lat[x] ?? -90));
    list.innerHTML = order.map((r) => `<section class="cat-group"><h2 class="cat-head">${esc(r)} <span>${groups[r].length}</span><em class="wx-chip" data-city="${esc(r)}" hidden></em></h2>${grid(groups[r], (h) => hotelCard(h, byId))}</section>`).join("");
    cityWeather(list, groups, isAr);
    hydrate(list);
  };
  ["q", "mus", "budget", "sort"].forEach((id) => document.getElementById(id)?.addEventListener("input", render));
  const wxFor = () => {
    const chosen = byId[document.getElementById("mus").value];
    const m = chosen || byId.egyptian_museum || Object.values(byId).find((x) => x.city === "Cairo") || Object.values(byId)[0];
    if (m) loadWeather(document.getElementById("weather"), m, isAr);
  };
  wxFor();
  document.getElementById("mus").addEventListener("change", wxFor);
  const chips = [...document.querySelectorAll(".budget-chips .chip")];
  chips.forEach((c) => c.addEventListener("click", () => {
    chips.forEach((o) => { o.classList.toggle("on", o === c); o.setAttribute("aria-pressed", String(o === c)); });
    render();
  }));
  render();
}

async function pageHotel(page, id) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading(isAr ? "جاري تحميل الفندق" : "Loading hotel");
  const [rows, byId] = await Promise.all([api("/hotels"), museumsById()]);
  if (page !== activePage) return;
  const matches = rows.filter((r) => String(r.hotel_id) === String(id));
  const h = matches[0];
  if (!h) {
    $app.innerHTML = `<h1>${isAr ? "الفندق غير موجود" : "Hotel not found"}</h1><a class="btn" href="#/hotels">${isAr ? "كل الفنادق" : "All hotels"}</a>`;
    return;
  }
  const nearMuseums = matches.map((r) => byId[r.museum_id]).filter(Boolean);
  const price = hotelPrice(h), rating = hotelRating(h);
  const link = hotelBookingUrl(h);
  const maps = mapsPlaceUrl(h, `${hotelName(h)} ${h.city || ""} Egypt`);
  $app.innerHTML = `
    <a class="back" href="#/hotels">${isAr ? "→ كل الفنادق" : "← All hotels"}</a>
    <div class="artifact-layout">
      ${media(hotelName(h), "artifact-media", "", { src: first(h, ["photo_url", "photo_thumb_url"]), wiki: false })}
      <div class="artifact-info">
        <p class="kicker">${esc(pretty(h.type || (isAr ? "فندق" : "Hotel")))}</p>
        <h1>${esc(hotelName(h))}</h1>
        <p class="meta">${esc(uniq([h.city, first(h, ["address", "location"])]).join(" · "))}</p>
        <div class="facts">
          <div class="fact"><small>${isAr ? "التقييم" : "Guest rating"}</small>${rating ? `★ ${esc(rating)}` : "—"}</div>
          <div class="fact"><small>${isAr ? "النجوم" : "Class"}</small>${Number(h.hotel_class) > 0 ? "★".repeat(Math.round(Number(h.hotel_class))) : "—"}</div>
          <div class="fact"><small>${isAr ? "السعر التقريبي" : "Nightly rate"}</small>${price != null ? priceBadge(price, h.currency, isAr) : (isAr ? "انظر موقع الحجز" : "Check live rate")}</div>
          <div class="fact"><small>${isAr ? "المرافق" : "Amenities"}</small>${[yes(h.has_breakfast) && (isAr ? "إفطار" : "Breakfast"), yes(h.has_restaurant) && (isAr ? "مطعم" : "Restaurant")].filter(Boolean).join(" · ") || "—"}</div>
        </div>
        <div class="booking-links">
          <a class="btn" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${isAr ? "احجز الفندق ↗" : "Book hotel ↗"}</a>
          ${maps ? `<a class="btn ghost" href="${esc(maps)}" target="_blank" rel="noopener noreferrer">${isAr ? "الموقع على الخريطة ↗" : "Open map ↗"}</a>` : ""}
        </div>
        ${nearMuseums.length ? `<div class="tags" style="margin-top:1rem">${nearMuseums.map((m) => `<a class="tag accent" href="#/museum/${encodeURIComponent(m.museum_id)}">${isAr ? "قريب من:" : "Near"} ${esc(m.museum_name)}</a>`).join("")}</div>` : ""}
      </div>
    </div>
    <section class="ticket-card weather-card hotel-weather" id="weather" hidden aria-live="polite"></section>
    ${h.latitude != null && h.longitude != null ? '<div id="map" class="map small"></div>' : ""}`;
  hydrate($app);
  loadWeather(document.getElementById("weather"), { latitude: h.latitude, longitude: h.longitude, city: h.city, museum_name: hotelName(h) }, isAr);
  if (h.latitude != null && h.longitude != null && window.L) {
    const map = baseMap(document.getElementById("map"));
    page.cleanups.push(() => map?.remove());
    L.marker([Number(h.latitude), Number(h.longitude)], { icon: pin("★") }).addTo(map).bindPopup(esc(hotelName(h)));
    map.setView([Number(h.latitude), Number(h.longitude)], 14);
  }
}

async function pagePlace(page, kind, id) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading();
  const [rows, byId] = await Promise.all([api(kind === "restaurant" ? "/restaurants" : "/attractions"), museumsById()]);
  if (page !== activePage) return;
  const idKey = kind === "restaurant" ? "restaurant_id" : "attraction_id";
  const matches = rows.filter((r) => String(r[idKey] || r.place_id || "") === String(id));
  const p = matches[0];
  if (!p) {
    $app.innerHTML = `<h1>${esc(t("not_found"))}</h1><a class="btn" href="#/planner">${esc(t("nav_planner"))}</a>`;
    return;
  }
  const name = first(p, [`${kind}_name`, "name"]) || "Place";
  const m = p.museum_id && byId[p.museum_id];
  const web = safeUrl(p.website);
  const menuUrl = kind === "restaurant" ? restaurantMenuUrl(name, p.city, web) : web;
  const maps = mapsPlaceUrl(p, `${name} ${p.city || ""} Egypt`);
  $app.innerHTML = `
    <a class="back" href="${m ? `#/museum/${encodeURIComponent(m.museum_id)}` : "#/planner"}">${m ? `← ${esc(m.museum_name)}` : `← ${esc(t("nav_planner"))}`}</a>
    <div class="artifact-layout">
      ${media(name, "artifact-media", "", { src: p.photo_url, wiki: false })}
      <div class="artifact-info">
        <p class="kicker">${esc(p.category || (kind === "restaurant" ? (isAr ? "مطعم" : "Dining") : (isAr ? "نشاط" : "Activity")))}</p>
        <h1>${esc(name)}</h1>
        <p class="meta">${esc(uniq([p.city, p.address]).join(" · "))}</p>
        <div class="facts">
          <div class="fact"><small>${isAr ? "التقييم" : "Rating"}</small>${p.rating ? `★ ${esc(p.rating)}` : "—"}</div>
          ${p.price_level ? `<div class="fact"><small>${isAr ? "الفئة السعرية" : "Price level"}</small>${esc(p.price_level)}</div>` : ""}
          ${p.opening_hours_text ? `<div class="fact"><small>${isAr ? "مواعيد العمل" : "Hours"}</small>${esc(p.opening_hours_text)}</div>` : ""}
        </div>
        ${p.enriched_description || p.description ? `<div class="about prose">${esc(p.enriched_description || p.description)}</div>` : ""}
        <div class="booking-links" style="margin-top:1rem">
          ${menuUrl ? `<a class="btn" href="${esc(menuUrl)}" target="_blank" rel="noopener noreferrer">${kind === "restaurant" ? (isAr ? "قائمة الطعام والموقع ↗" : "Menu & Website ↗") : (isAr ? "الموقع / الحجز ↗" : "Website / Book ↗")}</a>` : ""}
          ${maps ? `<a class="btn ghost" href="${esc(maps)}" target="_blank" rel="noopener noreferrer">${isAr ? "الاتجاهات ↗" : "Directions ↗"}</a>` : ""}
        </div>
      </div>
    </div>
    ${p.latitude != null && p.longitude != null ? '<div id="map" class="map small"></div>' : ""}`;
  hydrate($app);
  if (p.latitude != null && p.longitude != null && window.L) {
    const map = baseMap(document.getElementById("map"));
    page.cleanups.push(() => map?.remove());
    L.marker([Number(p.latitude), Number(p.longitude)], { icon: pin("★") }).addTo(map).bindPopup(esc(name));
    map.setView([Number(p.latitude), Number(p.longitude)], 15);
  }
}

/* ================================================================ planner */
async function pagePlanner(page, params) {
  const isAr = currentLang === "ar";
  $app.innerHTML = loading(isAr ? "جاري تحميل المخطط" : "Loading planner");
  const museums = await api("/museums");
  if (page !== activePage) return;
  const pre = (params.get("museums") || params.get("museum") || "").split(",").filter(Boolean);
  const cities = citiesOf(museums);
  const extrasReq = Promise.all([
    api("/hotels").catch(() => []),
    api("/restaurants").catch(() => []),
    api("/attractions").catch(() => []),
  ]);

  $app.innerHTML = `
    <header class="page-head"><h1>${esc(t("planner_h1"))}</h1><p>${esc(t("planner_p"))}</p></header>
    <div class="planner-stack">
      <form class="panel form" id="form">
        <label for="budget">${isAr ? "إجمالي الميزانية" : "Total budget"}</label>
        <div class="budget-row">
          <div class="budget-stepper">
            <button type="button" class="bs-btn" id="budget-down" aria-label="${isAr ? "خفض الميزانية" : "Lower the budget"}">−</button>
            <input id="budget" type="number" min="1" step="1" required placeholder="800" inputmode="numeric" value="${esc(params.get("budget") || 800)}">
            <button type="button" class="bs-btn" id="budget-up" aria-label="${isAr ? "رفع الميزانية" : "Raise the budget"}">+</button>
          </div>
          <select id="currency" aria-label="${isAr ? "العملة" : "Currency"}">${["USD", "EGP", "EUR"].map((c) => `<option value="${c}" ${c === (params.get("currency") || "USD") ? "selected" : ""}>${c}</option>`).join("")}</select>
        </div>
        <input id="budget-range" type="range" min="50" max="5000" step="50" value="${esc(Math.min(5000, params.get("budget") || 800))}" aria-label="${isAr ? "شريط الميزانية" : "Budget slider"}">
        <div class="budget-scale"><span id="budget-min"></span><span id="budget-max"></span></div>
        <div class="budget-presets" id="budget-presets" role="group" aria-label="${isAr ? "ميزانيات سريعة" : "Quick budgets"}"></div>
        <p class="hint" id="hint"></p>
        ${getSession()?.access_token
          ? `<label class="check personalize-toggle" id="personalize-wrap"><input id="use-personal" type="checkbox" ${params.get("personal") !== "0" ? "checked" : ""}><span>${isAr ? "تخصيص الرحلات حسب سجلي واهتماماتي المحفوظة" : "Personalize using my saved interests & history"}</span><a href="#/account">${isAr ? "إدارة الاهتمامات" : "Edit interests"}</a></label>`
          : `<p class="meta personalize-hint"><a href="#/login?next=planner">${isAr ? "سجّل الدخول" : "Sign in"}</a> ${isAr ? "لتخصيص الرحلات وحفظ خططك في قائمة السفر." : "to personalize routes from your history and save trips to your playlist."}</p>`}

        <div class="planner-primary-actions">
          <button class="btn" id="go" type="submit">${esc(t("teaser_go"))}</button>
          <button class="btn ghost adv-toggle" id="adv-toggle" type="button" aria-expanded="false" aria-controls="adv-panel">
            <span>▾</span> ${isAr ? "خيارات متقدمة" : "Advanced options"}
          </button>
          <span class="meta" id="adv-summary"></span>
        </div>

        <div id="adv-panel" class="adv-panel" hidden>
          <div class="adv-sections">
            <section class="adv-sec">
              <h3>${isAr ? "الأيام والمسافرون" : "Days & Travellers"}</h3>
              <div class="row2">
                <div><label for="days">${esc(t("teaser_days"))}</label><div class="stepper" data-for="days"><button type="button" data-d="-1" aria-label="${isAr ? "أيام أقل" : "Fewer days"}">−</button><input id="days" type="number" min="1" max="30" value="${esc(params.get("days") || 4)}" required><button type="button" data-d="1" aria-label="${isAr ? "أيام أكثر" : "More days"}">+</button></div></div>
                <div><label for="travelers">${esc(t("teaser_trav"))}</label><div class="stepper" data-for="travelers"><button type="button" data-d="-1" aria-label="${isAr ? "مسافرون أقل" : "Fewer travellers"}">−</button><input id="travelers" type="number" min="1" max="20" value="${esc(params.get("travelers") || 2)}" required><button type="button" data-d="1" aria-label="${isAr ? "مسافرون أكثر" : "More travellers"}">+</button></div></div>
              </div>
              <label class="check" style="margin-top:.85rem">
                <input id="multi-hotel" type="checkbox">
                <span>${isAr ? "السماح بأكثر من فندق واحد خلال الرحلة (الافتراضي: فندق واحد مريح)" : "Allow multiple hotels (default keeps 1 comfortable hotel)"}</span>
              </label>
              <div class="row2 fly-row">
                <div><label for="fly-from">${isAr ? "السفر من (اختياري)" : "Flying from (optional)"}</label>
                  <input id="fly-from" type="text" list="fly-from-list" autocomplete="off" placeholder="Jeddah (JED)" value="${esc(window.UdjatFlights?.savedOrigin() || "")}">
                  ${window.UdjatFlights?.datalist("fly-from-list") || ""}</div>
                <div><label for="fly-date">${isAr ? "تاريخ السفر (اختياري)" : "Travel date (optional)"}</label>
                  <input id="fly-date" type="date" min="${new Date().toISOString().slice(0, 10)}" value="${esc(window.UdjatFlights?.savedDate() || "")}"></div>
              </div>
              <p class="meta">${isAr ? "أضف مدينتك لنبحث عن الرحلات ونضيف أرخصها إلى إجمالي الرحلة." : "Add your city and we'll search flights and add the cheapest to your trip total."}</p>
            </section>

            <section class="adv-sec">
              <h3>${isAr ? "المتاحف والمعابد" : "Museums & Sites"}</h3>
              <p class="meta">${isAr ? "اختياري — اتركه فارغاً ليختار المخطط ٣ مسارات مختلفة." : "Optional — leave empty to generate 3 varied itineraries."}</p>
              <div class="checklist" id="museum-checklist">
                ${cities.map((c) => `<div class="city">${esc(c.name)}</div>
                  ${c.museums.map((m) => `<label><input type="checkbox" value="${esc(m.museum_id)}" ${pre.includes(m.museum_id) ? "checked" : ""}> ${esc(m.museum_name)}</label>`).join("")}`).join("")}
              </div>
            </section>

            <section class="adv-sec">
              <h3>${isAr ? "المطاعم وتفضيلات الطعام" : "Restaurants & Dining"}</h3>
              <div class="adv-chips" id="dining-chips">
                <button type="button" class="adv-chip" data-style="egyptian">${isAr ? "مطبخ مصري" : "Egyptian"}</button>
                <button type="button" class="adv-chip" data-style="seafood">${isAr ? "مأكولات بحرية" : "Seafood"}</button>
                <button type="button" class="adv-chip" data-style="cafe">${isAr ? "مقاهي" : "Café"}</button>
                <button type="button" class="adv-chip" data-style="nile">${isAr ? "إطلالة على النيل" : "Nile view"}</button>
              </div>
              <div class="checklist" id="rest-checklist"><span class="meta">${isAr ? "جاري تحميل المطاعم…" : "Loading restaurants…"}</span></div>
            </section>

            <section class="adv-sec">
              <h3>${isAr ? "الأنشطة وملاحظات إضافية" : "Activities & Notes"}</h3>
              <div class="checklist" id="attr-checklist"><span class="meta">${isAr ? "جاري تحميل الأنشطة…" : "Loading activities…"}</span></div>
              <label for="notes">${isAr ? "تفضيلات أخرى؟" : "Anything else?"}</label>
              <textarea id="notes" rows="2" maxlength="1200" placeholder="${isAr ? "نحب توت عنخ آمون، نسافر مع العائلة، نفضل فنادق هادئة" : "We love Tutankhamun, travelling with kids, prefer quiet hotels"}">${esc(params.get("notes") || "")}</textarea>
            </section>
          </div>
        </div>
      </form>

      <section id="result" class="panel result" aria-live="polite">
        <div class="result-empty">
          <span class="glyph" aria-hidden="true">𓊛</span>
          <h2>${isAr ? "ستظهر الباقات الثلاث المقترحة هنا" : "Your 3 trip packages will appear here"}</h2>
          <p>${isAr ? `أدخل ميزانيتك ثم اضغط <b>${esc(t("teaser_go"))}</b> لاستعراض ٣ رحلات مختلفة بفندق واحد مريح.` : `Enter your budget and choose <b>Plan my trip</b> to compare 3 distinct comfortable packages.`}</p>
        </div>
      </section>
    </div>
    <div class="pkg-scrim" id="pkg-scrim" aria-hidden="true"></div>`;

  const $ = (id) => document.getElementById(id);
  const updateSummary = () => {
    const d = Number($("days").value) || 4, tr = Number($("travelers").value) || 2;
    const multi = $("multi-hotel")?.checked;
    const picked = document.querySelectorAll("#museum-checklist input:checked").length;
    $("adv-summary").textContent = isAr
      ? `${d} أيام · ${tr} مسافرون · ${multi ? "فنادق متعددة" : "فندق واحد مريح"}${picked ? ` · ${picked} متاحف` : ""}`
      : `${d} days · ${tr} travellers · ${multi ? "Multi-hotel" : "1 comfortable hotel"}${picked ? ` · ${picked} sites` : ""}`;
  };
  const hint = () => {
    const b = Number($("budget").value) || 0, d = Number($("days").value) || 1, t = Number($("travelers").value) || 1;
    $("hint").textContent = b ? (isAr ? `أي نحو ${fmt(b / d / t)} ${$("currency").value} للفرد يومياً.` : `That's about ${fmt(b / d / t)} ${$("currency").value} per person per day.`) : "";
    updateSummary();
  };

  $("adv-toggle").onclick = () => {
    const panel = $("adv-panel");
    const open = panel.hidden;
    panel.hidden = !open;
    $("adv-toggle").setAttribute("aria-expanded", String(open));
    $("adv-toggle").querySelector("span").textContent = open ? "▴" : "▾";
  };
  $("dining-chips").onclick = (e) => {
    const chip = e.target.closest(".adv-chip");
    if (chip) chip.classList.toggle("on");
  };
  extrasReq.then(([, rests, attrs]) => {
    if (page !== activePage) return;
    // both lists are grouped by kind, each group sorted by rating
    const groupedList = (rows, groups, groupOf, item) => {
      const by = {};
      rows.forEach((r) => (by[groupOf(r)] ||= []).push(r));
      return groups.filter((g) => by[g.key]).map((g) => `<div class="cl-group"><h4 class="cl-head"><span class="glyph" aria-hidden="true">${g.icon}</span>${esc(isAr ? g.ar : g.en)} <small>${by[g.key].length}</small></h4>${by[g.key].map(item).join("")}</div>`).join("");
    };
    const byRating = (a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0);
    const uniqR = [...new Map((rests || []).filter((r) => r.restaurant_id && r.name).map((r) => [String(r.restaurant_id), r])).values()].sort(byRating);
    const rBox = $("rest-checklist");
    if (rBox) rBox.innerHTML = uniqR.length
      ? groupedList(uniqR, DINING_GROUPS, diningGroupOf, (r) => `<label><input type="checkbox" value="${esc(r.restaurant_id)}"> ${esc(r.name)} <span class="meta">(${esc(r.city || "")}${r.rating ? ` ★${r.rating}` : ""})</span></label>`)
      : `<span class="meta">${isAr ? "لا توجد مطاعم إضافية." : "Default dining picks will be paired automatically."}</span>`;
    const uniqA = [...new Map((attrs || []).filter((a) => a.attraction_id && a.name).map((a) => [String(a.attraction_id), a])).values()].sort(byRating);
    const aBox = $("attr-checklist");
    if (aBox) aBox.innerHTML = uniqA.length
      ? groupedList(uniqA, ACTIVITY_GROUPS, activityGroupOf, (a) => `<label><input type="checkbox" value="${esc(a.attraction_id)}"> ${esc(a.name)} <span class="meta">(${esc(a.city || "")})</span></label>`)
      : `<span class="meta">${isAr ? "سيتم اختيار أبرز الأنشطة القريبة تلقائياً." : "Nearby highlights will be paired automatically."}</span>`;
  });

  /* budget: − / + buttons, a gold slider that fills as it rises, quick amounts, and ranges that fit the currency */
  const BUDGET_SCALE = {
    USD: { min: 100, max: 6000, step: 50, presets: [300, 500, 800, 1500, 3000] },
    EUR: { min: 100, max: 6000, step: 50, presets: [300, 500, 800, 1500, 3000] },
    EGP: { min: 5000, max: 300000, step: 1000, presets: [15000, 25000, 40000, 75000, 150000] },
  };
  const scale = () => BUDGET_SCALE[$("currency").value] || BUDGET_SCALE.USD;
  const paintBudget = () => {
    const sc = scale(), r = $("budget-range"), v = Number($("budget").value) || 0;
    r.min = sc.min; r.max = sc.max; r.step = sc.step;
    r.value = Math.min(sc.max, Math.max(sc.min, v));
    r.style.setProperty("--pct", `${((Number(r.value) - sc.min) / (sc.max - sc.min)) * 100}%`);
    $("budget-min").textContent = `${fmt(sc.min)} ${$("currency").value}`;
    $("budget-max").textContent = `${fmt(sc.max)}+ ${$("currency").value}`;
    $("budget-presets").querySelectorAll("button").forEach((b) => b.classList.toggle("on", Number(b.dataset.v) === v));
    $("budget-down").disabled = v <= sc.step;
  };
  const drawPresets = () => {
    const sc = scale();
    $("budget-presets").innerHTML = sc.presets.map((v) => `<button type="button" class="chip" data-v="${v}">${fmt(v)}</button>`).join("");
    $("budget-presets").querySelectorAll("button").forEach((b) => b.onclick = () => setBudget(Number(b.dataset.v)));
  };
  const setBudget = (v) => {
    $("budget").value = Math.max(1, Math.round(v));
    $("budget").classList.remove("bump"); void $("budget").offsetWidth; $("budget").classList.add("bump");   // a small pulse when it changes
    paintBudget(); hint();
  };
  const nudge = (dir) => {
    const sc = scale(), v = Number($("budget").value) || 0;
    setBudget(dir > 0 ? Math.floor(v / sc.step) * sc.step + sc.step : Math.max(sc.step, Math.ceil(v / sc.step) * sc.step - sc.step));
  };
  // press and hold − or + to keep changing, faster the longer it is held
  const hold = (btn, dir) => {
    let timer = 0, delay = 380;
    const stop = () => { clearTimeout(timer); timer = 0; delay = 380; };
    const tick = () => { nudge(dir); delay = Math.max(45, delay * 0.78); timer = setTimeout(tick, delay); };
    btn.addEventListener("pointerdown", (e) => { e.preventDefault(); stop(); tick(); });
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => btn.addEventListener(ev, stop));
    btn.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); nudge(dir); } });
  };
  hold($("budget-down"), -1); hold($("budget-up"), 1);
  $("budget-range").oninput = (e) => { $("budget").value = e.target.value; paintBudget(); hint(); };
  $("budget").oninput = () => { paintBudget(); hint(); };
  $("budget").addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); nudge(e.key === "ArrowUp" ? 1 : -1); }
  });
  $("currency").addEventListener("change", () => {
    const sc = scale(), v = Number($("budget").value) || 0;
    if (v < sc.min || v > sc.max) setBudget(sc.presets[2]);   // switching USD <-> EGP: jump to a sensible amount
    drawPresets(); paintBudget(); hint();
  });
  drawPresets(); paintBudget();
  ["days", "travelers", "currency", "multi-hotel"].forEach((id) => $(id)?.addEventListener("input", hint));
  $("museum-checklist")?.addEventListener("change", updateSummary);
  document.querySelectorAll(".stepper").forEach((s) => s.addEventListener("click", (e) => {
    const d = Number(e.target.dataset.d); if (!d) return;
    const inp = $(s.dataset.for);
    inp.value = Math.min(Number(inp.max), Math.max(Number(inp.min), (Number(inp.value) || 0) + d)); hint();
  }));
  hint();

  let map = null;
  let slideTimers = [];
  const stopSlides = () => { slideTimers.forEach(clearInterval); slideTimers = []; };
  page.cleanups.push(() => {
    stopSlides();
    document.body.classList.remove("pkg-hovering");
    map?.remove();
  });

  const submit = async () => {
    const btn = $("go"), out = $("result");
    if (btn.disabled || !$("form").reportValidity()) return;
    const body = {
      budget: Number($("budget").value), currency: $("currency").value,
      days: Number($("days").value), travelers: Number($("travelers").value),
      museum_ids: [...document.querySelectorAll("#museum-checklist input:checked")].map((i) => i.value),
      cities: [], notes: $("notes").value,
      allow_multi_hotel: Boolean($("multi-hotel")?.checked),
      restaurant_ids: [...document.querySelectorAll("#rest-checklist input:checked")].map((i) => i.value),
      dining_styles: [...document.querySelectorAll("#dining-chips .adv-chip.on")].map((c) => c.dataset.style),
      attraction_ids: [...document.querySelectorAll("#attr-checklist input:checked")].map((i) => i.value),
    };
    window.UdjatFlights?.remember($("fly-from")?.value, $("fly-date")?.value);
    stopSlides();
    document.body.classList.remove("pkg-hovering");
    map?.remove();
    map = null;
    btn.disabled = true; btn.textContent = isAr ? "جاري تخطيط رحلتك…" : "Planning your trip…";
    out.innerHTML = loading(isAr ? "جاري تجهيز ٣ باقات مريحة" : "Building your 3 comfortable packages", 3);
    const usePersonal = Boolean(getSession()?.access_token && $("use-personal")?.checked);
    try {
      let accountUnavailable = false;
      const plannerCall = async () => {
        if (usePersonal) {
          try {
            return await api("/me/planner", {
              method: "POST", auth: true, headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body), signal: page.controller.signal,
            });
          } catch (err) {
            accountUnavailable = err.status === 503;
            if (accountUnavailable || (err.status === 422 && body.museum_ids?.length)) {
              return api("/planner", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body), signal: page.controller.signal,
              });
            }
            throw err;
          }
        }
        return api("/planner", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body), signal: page.controller.signal,
        });
      };
      const [plan, extras] = await Promise.all([plannerCall(), extrasReq]);
      if (page !== activePage) return;
      const [allHotels, allRestaurants, allAttractions] = extras;
      const byMuseum = Object.fromEntries(museums.map((m) => [m.museum_id, m]));
      const packages = ensureThreePackages(plan, body, byMuseum, allHotels, allRestaurants, allAttractions);
      if (page !== activePage) return;

      const srcLabel = accountUnavailable
        ? (isAr ? "الحساب غير متاح مؤقتًا. أعددنا خطة عامة دون حفظها." : "Account service unavailable. This guest plan hasn’t been saved.")
        : plan.personalization ? (({
        learned_history: isAr ? "مخصص بتوقع الذكاء الاصطناعي وسجل تفاعلاتك" : "Personalized by interest forecasting model + history",
        history: isAr ? "مخصص من سجل زياراتك وتفاعلاتك" : "Personalized from your interaction history",
        preferences: isAr ? "مخصص من المدن والاهتمامات المحفوظة" : "Personalized from your saved interests",
        catalog: isAr ? "ترتيب الدليل العام" : "Catalog ranking",
      })[plan.personalization] || plan.personalization) : "";
      out.innerHTML = `<div class="replan-bar"><p class="meta">${isAr ? "لم تعجبك الباقات؟ غيّر إجاباتك وأعد التخطيط، وستبقى اختياراتك كما هي." : "Not quite right? Change your answers and plan again. Everything you chose stays filled in."}</p>
        <button type="button" class="btn small ghost" data-replan>↺ ${isAr ? "أعد التخطيط" : "Replan"}</button></div>
        ${srcLabel ? `<div class="personalize-banner">✦ ${esc(srcLabel)}</div>` : ""}${renderPackagePicker(packages, body, byMuseum, allHotels)}`;
      out.querySelector("[data-replan]").onclick = () => show(0);
      hydrate(out);
      labelPackagesForWeather(out, packages, byMuseum);
      slideTimers = startPackageSlideshows(out);

      const gridEl = out.querySelector(".pkg-grid");
      const detailEl = out.querySelector("#pkg-detail");

      out.querySelectorAll(".pkg-card").forEach((card) => {
        card.addEventListener("pointerenter", (e) => {
          if (e.pointerType === "touch") return;
          card.classList.add("is-hovered");
          gridEl?.classList.add("is-hovering");
          document.body.classList.add("pkg-hovering");
        });
        card.addEventListener("pointerleave", () => {
          card.classList.remove("is-hovered");
          if (!gridEl?.querySelector(".pkg-card.is-hovered")) {
            gridEl?.classList.remove("is-hovering");
            document.body.classList.remove("pkg-hovering");
          }
        });
      });

      const choosePackage = (idx, scroll = true) => {
        const chosen = packages[idx];
        if (!chosen) return;
        document.body.classList.remove("pkg-hovering");
        gridEl?.classList.remove("is-hovering");
        out.querySelectorAll(".pkg-card").forEach((card) => {
          card.classList.remove("is-hovered");
          const on = Number(card.dataset.pkgIdx) === idx;
          card.classList.toggle("selected", on);
          const pickBtn = card.querySelector("[data-pick-pkg]");
          if (pickBtn) pickBtn.textContent = on ? (isAr ? "تم الاختيار ✓" : "Selected ✓") : (isAr ? "اختر هذه الباقة واحجز" : "Choose this trip & book");
        });
        map?.remove();
        map = null;
        detailEl.innerHTML = `<div class="pkg-detail">${renderPlan(chosen, body)}</div>`;
        map = wirePlan(detailEl, chosen, { ...body, personalized: Boolean(plan.personalization) }, museums);
        if (scroll) detailEl.scrollIntoView({ behavior: "smooth", block: "start" });
      };

      out.querySelectorAll("[data-pkg-idx]").forEach((card) => {
        card.addEventListener("click", (e) => {
          if (e.target.closest("a")) return;
          choosePackage(Number(card.dataset.pkgIdx), true);
        });
      });
      const presetPkg = params.get("pkg");
      if (presetPkg) {
        const presetIdx = packages.findIndex((p) => p.id === presetPkg);
        if (presetIdx >= 0) choosePackage(presetIdx, false);
      }
      out.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (err) { if (page === activePage) out.innerHTML = errorBox(err); }
    finally { btn.disabled = false; btn.textContent = t("teaser_go"); }
  };
  /* ---------- one step per screen, with Back (and step dots) to change anything */
  const form = $("form"), result = $("result");
  const advPanel = $("adv-panel"), primary = form.querySelector(".planner-primary-actions");
  const first = document.createElement("section");
  first.className = "adv-sec wz-step";
  first.innerHTML = `<h3>${isAr ? "الميزانية" : "Budget"}</h3>`;
  [...form.children].filter((el) => el !== advPanel && el !== primary).forEach((el) => first.appendChild(el));
  const steps = [first, ...advPanel.querySelectorAll(".adv-sec")];
  const names = isAr ? ["الميزانية", "الأيام", "المتاحف", "المطاعم", "الأنشطة", "رحلتك"] : ["Budget", "Days", "Museums", "Dining", "Activities", "Your trip"];
  const prevArrow = isAr ? "→" : "←", nextArrow = isAr ? "←" : "→";
  const head = document.createElement("div");
  head.className = "wz-head";
  head.innerHTML = `<button type="button" class="wz-back" id="wz-back" aria-label="${isAr ? "رجوع" : "Back"}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>
    <ol class="wz-dots">${names.map((n, i) => `<li><button type="button" data-i="${i}"><span>${i + 1}</span><em>${esc(n)}</em></button></li>`).join("")}</ol>`;
  const nav = document.createElement("div");
  nav.className = "wz-nav";
  nav.innerHTML = `<button type="button" class="btn ghost" id="wz-prev">${prevArrow} ${isAr ? "رجوع" : "Back"}</button><button type="button" class="btn" id="wz-next">${isAr ? "التالي" : "Next"} ${nextArrow}</button>`;
  form.prepend(head);
  steps.forEach((st) => { st.classList.add("wz-step"); form.insertBefore(st, primary); });
  form.insertBefore(nav, primary);
  nav.appendChild($("go"));
  primary.hidden = true; advPanel.hidden = true;
  form.after(result);                                       // results get their own screen, under the step dots
  let at = 0, reached = 0, planned = false;
  const show = (i) => {
    at = i; reached = Math.max(reached, i);
    const res = i >= steps.length;
    steps.forEach((st, j) => { st.hidden = j !== i; });
    nav.hidden = res; result.hidden = !res;
    $("wz-back").style.visibility = i === 0 ? "hidden" : "visible";
    $("wz-prev").hidden = i === 0;
    $("wz-next").hidden = i === steps.length - 1;
    $("go").hidden = i !== steps.length - 1;
    head.querySelectorAll("[data-i]").forEach((b) => {
      const j = Number(b.dataset.i);
      b.classList.toggle("on", j === i); b.classList.toggle("done", j < i);
      b.disabled = j > reached && !(j === steps.length && planned);
      j === i ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current");
    });
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const valid = (i) => [...steps[i].querySelectorAll("input,select,textarea")].every((el) => el.checkValidity() || (el.reportValidity(), false));
  $("wz-next").onclick = () => { if (valid(at)) show(at + 1); };
  $("wz-prev").onclick = () => show(Math.max(0, at - 1));
  $("wz-back").onclick = () => show(Math.max(0, at - 1));
  head.querySelector(".wz-dots").onclick = (e) => {
    const b = e.target.closest("[data-i]");
    if (b && !b.disabled) show(Number(b.dataset.i));
  };
  const plan = () => { planned = true; show(steps.length); submit(); };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (at < steps.length - 1) { if (valid(at)) show(at + 1); return; }   // Enter on an early step goes to the next step
    plan();
  };
  show(0);
  if (params.get("go")) plan();
}

function haversineKm(a, b) {
  const rad = (d) => d * Math.PI / 180;
  const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, s)));
}

function enrichPackageLinks(pkg, byMuseum, hotelCatalogById = {}, restByName = {}, attrByName = {}) {
  const seenH = new Set(), seenT = new Set(), seenP = new Set();
  const hotels = [], tickets = [], places = [];
  const days = (pkg.days || []).map((d) => {
    const items = (d.items || []).map((it) => {
      if (it.type !== "museum") return it;
      const m = byMuseum[it.id] || {};
      const city = it.city || m.city || d.city || "";
      const lat = it.latitude ?? (m.latitude != null ? Number(m.latitude) : null);
      const lon = it.longitude ?? (m.longitude != null ? Number(m.longitude) : null);
      const tUrl = safeUrl(it.ticket_booking_url) || ticketPortalUrl(it.id);
      const mUrl = safeUrl(it.maps_url) || mapsPlaceUrl({ latitude: lat, longitude: lon }, `${it.name} ${city} Egypt`);
      if (it.id && !seenT.has(it.id)) {
        seenT.add(it.id);
        tickets.push({
          day: d.day, city, museum_id: it.id, name: it.name,
          ticket_cost: it.ticket_cost ?? null, booking_url: tUrl,
          official_info_url: safeUrl(it.ticket_source_url), maps_url: mUrl,
        });
      }
      return { ...it, city, latitude: lat, longitude: lon, ticket_booking_url: tUrl, maps_url: mUrl };
    });
    let hotel = d.hotel ? { ...d.hotel } : null;
    if (hotel) {
      const cat = hotelCatalogById[String(hotel.id)] || {};
      const city = hotel.city || cat.city || d.city || "";
      const direct = safeUrl(hotel.link) || safeUrl(cat.link);
      const bUrl = (hotel.booking_is_direct ? safeUrl(hotel.booking_url) : null)
        || safeUrl(hotel.booking_url) || hotelBookingUrl(cat.link ? cat : hotel, city);
      const mUrl = safeUrl(hotel.maps_url) || mapsPlaceUrl(hotel, `${hotel.name || ""} ${city} Egypt`);
      hotel = {
        ...hotel, city,
        hotel_class: hotel.hotel_class ?? (Number(cat.hotel_class) || null),
        catalog_price: hotel.catalog_price ?? (Number(cat.price_per_night) || null),
        catalog_currency: hotel.catalog_currency || (cat.price_per_night ? (cat.currency || "EGP") : null),
        photo_url: safeUrl(hotel.photo_url) || safeUrl(cat.photo_url || cat.photo_thumb_url),
        booking_url: bUrl, booking_is_direct: Boolean(hotel.booking_is_direct || direct), maps_url: mUrl,
      };
      const hid = String(hotel.id || hotel.name);
      if (!seenH.has(hid)) {
        seenH.add(hid);
        hotels.push({ day: d.day, city, ...hotel });
      }
    }
    const dayMid = items[0]?.id || null;
    const normalizePlace = (row, kind, catalogMap) => {
      const cat = catalogMap[String(row.name || "").toLowerCase()] || {};
      const web = safeUrl(row.website) || safeUrl(cat.website);
      const mUrl = safeUrl(row.maps_url) || mapsPlaceUrl(row, `${row.name || ""} ${d.city || ""} Egypt`);
      const id = placeId(row, kind) || placeId(cat, kind);
      const out = { ...row, id, website: web, maps_url: mUrl, photo_url: safeUrl(row.photo_url) || safeUrl(cat.photo_url) };
      if (kind === "restaurant") out.menu_url = safeUrl(row.menu_url) || restaurantMenuUrl(row.name, d.city, web);
      return out;
    };
    const restaurants = (d.restaurants || []).map((r) => normalizePlace(r, "restaurant", restByName));
    const attractions = (d.attractions || []).map((a) => normalizePlace(a, "attraction", attrByName));
    [["restaurant", restaurants], ["attraction", attractions]].forEach(([kind, list]) => {
      list.forEach((pl) => {
        const key = JSON.stringify([kind, pl.id || pl.name, pl.menu_url || pl.website || pl.maps_url]);
        if (!pl.name || seenP.has(key)) return;
        seenP.add(key);
        places.push({
          id: pl.id, kind, museum_id: dayMid, day: d.day, city: d.city || "", name: pl.name,
          category: pl.category, rating: pl.rating ?? null, website: pl.website,
          menu_url: pl.menu_url || pl.website || pl.maps_url,
          booking_url: pl.menu_url || pl.website || pl.maps_url,
          has_direct_website: Boolean(pl.website), maps_url: pl.maps_url, photo_url: pl.photo_url,
        });
      });
    });
    return { ...d, items, hotel, restaurants, attractions };
  });
  return {
    ...pkg,
    single_hotel: hotels.length <= 1,
    hotel_count: hotels.length,
    days,
    booking_links: { hotels, tickets, places },
  };
}

function ensureThreePackages(plan, req, byMuseum, allHotels, preloadedRests, preloadedAttrs) {
  const hotelById = Object.fromEntries(allHotels.map((h) => [String(h.hotel_id), h]));
  const restByName = Object.fromEntries((preloadedRests || []).filter((r) => r.name).map((r) => [String(r.name).toLowerCase(), r]));
  const attrByName = Object.fromEntries((preloadedAttrs || []).filter((a) => a.name).map((a) => [String(a.name).toLowerCase(), a]));

  if (plan.packages?.length) {
    return plan.packages.map((pkg) => enrichPackageLinks(pkg, byMuseum, hotelById, restByName, attrByName));
  }

  const rooms = Math.ceil((Number(req.travelers) || 2) / 2);
  const promptedMulti = Boolean(req.allow_multi_hotel) || /multiple\s*hotels?|multi[- ]hotel|different\s*hotels?|change\s*hotels?/i.test(req.notes || "");

  const uniqHotels = Object.values(hotelById);
  const pickSingleHotelForRoute = (route, mode, avoidIds) => {
    const coords = route.filter((m) => m.latitude != null && m.longitude != null).map((m) => [Number(m.latitude), Number(m.longitude)]);
    if (!coords.length) return null;
    const findWithin = (radKm) => uniqHotels.filter((h) => {
      if (h.latitude == null || h.longitude == null) return false;
      const hc = [Number(h.latitude), Number(h.longitude)];
      return coords.every((mc) => haversineKm(mc, hc) <= radKm);
    });
    let pool = findWithin(10);
    if (!pool.length) pool = findWithin(16);
    if (!pool.length) return null;
    const scored = pool.map((h) => {
      const hc = [Number(h.latitude), Number(h.longitude)];
      const dist = coords.reduce((s, mc) => s + haversineKm(mc, hc), 0) / coords.length;
      const rating = Number(h.overall_rating) || 4.0;
      const cls = Number(h.hotel_class) || 0;
      const isRental = String(h.type || "").toLowerCase() === "vacation rental" ? 0.35 : 0;
      const price = Number(h.price_per_night) || 3000;
      const avoid = avoidIds.has(String(h.hotel_id)) && pool.length > 1 ? 0.6 : 0;
      const score = mode === "saver"
        ? rating - 0.12 * dist - 0.00025 * price - avoid
        : rating + 0.30 * cls - 0.08 * dist - isRental + (safeUrl(h.link) ? 0.15 : 0) - avoid;
      return { h, dist, score };
    }).sort((a, b) => b.score - a.score);
    const chosen = scored[0].h;
    return {
      id: chosen.hotel_id, name: chosen.name || chosen.hotel_name || "Hotel", city: chosen.city || route[0]?.city || "",
      hotel_class: Number(chosen.hotel_class) || null, distance_km: Number(scored[0].dist.toFixed(2)),
      latitude: Number(chosen.latitude), longitude: Number(chosen.longitude),
      price_per_night: null, catalog_price: Number(chosen.price_per_night) || null,
      catalog_currency: chosen.price_per_night ? (chosen.currency || "EGP") : null,
      photo_url: chosen.photo_url || chosen.photo_thumb_url || null,
      rooms, rating: Number(chosen.overall_rating) || null, link: chosen.link || null,
    };
  };

  const CLUSTERS = {
    saver: ["egyptian_museum", "nmec", "islamic_art", "coptic"],
    balanced: ["karnak", "luxor_temple", "valley_of_the_kings", "deir_el_bahari", "luxor_museum"],
    premium: ["gem", "giza_pyramids", "egyptian_museum", "nmec"],
  };
  const restByM = {};
  (preloadedRests || []).forEach((r) => { if (r.museum_id) (restByM[r.museum_id] ||= []).push(r); });
  const attrByM = {};
  (preloadedAttrs || []).forEach((a) => { if (a.museum_id) (attrByM[a.museum_id] ||= []).push(a); });

  const makeClusterPlan = (mode, avoidIds, title, titleAr, tagline, taglineAr, recommended = false) => {
    const requested = (req.museum_ids || []).length > 0;
    const rawRoute = requested
      ? (req.museum_ids || []).map((id) => byMuseum[id]).filter(Boolean).slice(0, Number(req.days || 3))
      : CLUSTERS[mode].map((id) => byMuseum[id]).filter(Boolean);
    const route = rawRoute.length ? rawRoute : Object.values(byMuseum).slice(0, Number(req.days || 3));
    const singleHotel = !promptedMulti ? pickSingleHotelForRoute(route, mode, avoidIds) : null;
    const days = Array.from({ length: Number(req.days || route.length || 1) }, (_, idx) => {
      const m = route[Math.min(idx, route.length - 1)] || {};
      const city = m.city || "Egypt";
      const h = singleHotel || pickSingleHotelForRoute([m], mode, avoidIds);
      const mc = m.latitude != null ? [Number(m.latitude), Number(m.longitude)] : null;
      const hotel = h ? { ...h, distance_km: mc && h.latitude != null ? Number(haversineKm(mc, [h.latitude, h.longitude]).toFixed(2)) : h.distance_km } : null;
      return {
        day: idx + 1, city, hotel,
        items: [{ type: "museum", id: m.museum_id, name: m.museum_name || "Museum", city }],
        restaurants: (restByM[m.museum_id] || []).slice(0, 3),
        attractions: (attrByM[m.museum_id] || []).slice(0, 3),
      };
    });
    const cities = uniq(days.map((d) => d.city)).join(", ");
    return enrichPackageLinks({
      id: mode, tier: mode, recommended, title, title_ar: titleAr, tagline, tagline_ar: taglineAr,
      source: plan.source || "hotel-regression", currency: req.currency, budget: req.budget,
      summary: `${req.days}-day trip for ${req.travelers} through ${cities}.`,
      estimated_hotel_cost: null, estimated_ticket_cost: null, remaining_budget: null,
      days, notes: plan.notes || [],
    }, byMuseum, hotelById, restByName, attrByName);
  };

  let balancedPkg = enrichPackageLinks({
    ...plan, id: plan.id || "balanced", tier: "balanced", recommended: true,
    title: plan.title || "Balanced Signature Route", title_ar: plan.title_ar || "الباقة المتوازنة (الموصى بها)",
    tagline: plan.tagline || "One well-rated base hotel near East & West Bank highlights with balanced stays and dining.",
    tagline_ar: plan.tagline_ar || "فندق واحد بتقييم متميز مع برنامج متكامل للمعابد والمتاحف والمطاعم القريبة.",
  }, byMuseum, hotelById, restByName, attrByName);
  // Enforce comfortable 1-hotel standard if legacy backend paired multiple hotels on default route
  if (!promptedMulti && (balancedPkg.hotel_count || 0) > 1 && !(req.museum_ids || []).length) {
    balancedPkg = makeClusterPlan(
      "balanced", new Set(),
      "Balanced Signature Route", "الباقة المتوازنة (الموصى بها)",
      "One well-rated base hotel near East & West Bank highlights with balanced stays and dining.",
      "فندق واحد بتقييم متميز مع برنامج متكامل للمعابد والمتاحف والمطاعم القريبة.",
      true,
    );
  }
  const usedBal = new Set((balancedPkg.days || []).map((d) => d.hotel && String(d.hotel.id)).filter(Boolean));
  const saverPkg = makeClusterPlan(
    "saver", usedBal,
    "Smart Saver Explorer", "باقة التوفير الذكية",
    "One comfortable value hotel paired with classic Cairo heritage stops & lower ticket costs.",
    "فندق واحد مريح واقتصادي بالقرب من معالم القاهرة التراثية مع توفير أكبر لبقية رحلتك.",
  );
  const usedSav = new Set((saverPkg.days || []).map((d) => d.hotel && String(d.hotel.id)).filter(Boolean));
  const premiumPkg = makeClusterPlan(
    "premium", new Set([...usedBal, ...usedSav]),
    "Grand Curated Comfort", "الباقة المميزة والراحة",
    "One luxury-tier comfort stay covering Giza & flagship Egyptian treasures with top amenities.",
    "إقامة واحدة فاخرة تغطي منطقة الجيزة وأبرز كنوز مصر الكبرى بأعلى مستوى من الراحة.",
  );
  return [saverPkg, balancedPkg, premiumPkg];
}

/* package costs as numbers, so they can be shown as tidy price tiles */
const HOTEL_ICON = '<svg class="i-night" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19V7M3 15h18v4M21 15v-2.5A3.5 3.5 0 0 0 17.5 9H11v6"/><circle cx="7" cy="11.5" r="2"/></svg>';
const COIN_ICON = '<svg class="i-night" viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/></svg>';
function packageCosts(pkg, req) {
  const cur = pkg.currency || req.currency || "EGP";
  let hotels = null, tickets = null;
  if (pkg.estimated_hotel_cost != null) hotels = { n: Number(pkg.estimated_hotel_cost), cur, approx: false };
  else {
    const sum = (pkg.days || []).reduce((s, d) => { const p = Number(d.hotel?.catalog_price), rooms = Number(d.hotel?.rooms || 1); return s + (Number.isFinite(p) && p > 0 ? p * rooms : 0); }, 0);
    if (sum > 0) hotels = { n: Math.round(sum), cur: "EGP", approx: true };
  }
  if (pkg.estimated_ticket_cost != null) tickets = { n: Number(pkg.estimated_ticket_cost), cur, approx: false };
  else {
    const sum = (pkg.days || []).reduce((s, d) => s + (Number(d.items?.[0]?.ticket_cost) || 0), 0);
    if (sum > 0) tickets = { n: sum, cur, approx: true };
  }
  return { hotels, tickets };
}
const costTile = (icon, label, c, fallback, total = false) => `<div class="pc${total ? " pc-total" : ""}">${icon}<small>${esc(label)}</small>${c
  ? `<b>${c.approx ? '<i title="estimate">≈</i>' : ""}${fmt(c.n)}</b><span>${esc(c.cur)}</span>`
  : `<em>${esc(fallback)}</em>`}</div>`;

function guideHotelSummary(pkg, req) {
  const cur = pkg.currency || req.currency;
  if (pkg.estimated_hotel_cost != null) return `${fmt(pkg.estimated_hotel_cost)} ${esc(cur)}`;
  const guideSum = (pkg.days || []).reduce((sum, d) => {
    const p = Number(d.hotel?.catalog_price);
    const rooms = Number(d.hotel?.rooms || 1);
    return sum + (Number.isFinite(p) && p > 0 ? p * rooms : 0);
  }, 0);
  if (guideSum > 0) return `~${fmt(Math.round(guideSum))} EGP`;
  return currentLang === "ar" ? "تحقق عبر الرابط" : "Check live rates";
}

function packageGallery(pkg, byMuseum, hotelCatalogById) {
  const isAr = currentLang === "ar";
  const slides = [], seen = new Set();
  const push = (label, photoUrl, wikiName) => {
    if (!label || seen.has(label)) return;
    seen.add(label);
    slides.push({ label, photoUrl: safeUrl(photoUrl), wikiName });
  };
  (pkg.days || []).forEach((d) => {
    const it = d.items?.[0];
    if (it?.type === "museum") {
      const m = byMuseum[it.id] || {};
      push(`${isAr ? `اليوم ${d.day}: ` : `Day ${d.day}: `}${it.name}`, m.photo_url || m.photo_thumb_url, it.name);
    }
    if (d.hotel?.name) {
      const hc = hotelCatalogById[String(d.hotel.id)] || {};
      push(
        `${isAr ? "الفندق: " : "Hotel: "}${d.hotel.name}`,
        d.hotel.photo_url || hc.photo_url || hc.photo_thumb_url,
        "",
      );
    }
    (d.restaurants || []).slice(0, 1).forEach((r) => {
      if (r?.name && safeUrl(r.photo_url)) push(`${isAr ? "مطعم: " : "Dining: "}${r.name}`, r.photo_url, "");
    });
    (d.attractions || []).slice(0, 1).forEach((a) => {
      if (a?.name && safeUrl(a.photo_url)) push(a.name, a.photo_url, "");
    });
  });
  return slides.slice(0, 5);
}

function startPackageSlideshows(root) {
  const timers = [];
  root.querySelectorAll("[data-pkg-slider]").forEach((slider, sIdx) => {
    const slides = [...slider.querySelectorAll(".pkg-slide")];
    const dots = [...slider.querySelectorAll(".pkg-dots i")];
    const cap = slider.querySelector("[data-slide-label]");
    if (slides.length <= 1) return;
    let cur = 0;
    const step = () => {
      if (!slider.isConnected) return;
      const prev = slides[cur];
      prev.classList.remove("on");
      prev.classList.add("leaving");
      setTimeout(() => prev.classList.remove("leaving"), 900);
      cur = (cur + 1) % slides.length;
      slides[cur].classList.add("on");
      dots.forEach((d, di) => d.classList.toggle("on", di === cur));
      if (cap) cap.textContent = slides[cur].dataset.label || "";
    };
    timers.push(setInterval(step, 2500 + sIdx * 350));
  });
  return timers;
}

function renderPackagePicker(packages, req, byMuseum = {}, allHotels = []) {
  const isAr = currentLang === "ar";
  const cur = req.currency || "USD";
  const hotelCatalogById = Object.fromEntries((allHotels || []).map((h) => [String(h.hotel_id), h]));
  const badgeLabel = (p) => {
    if (p.tier === "saver") return isAr ? "اقتصادي" : "Smart Saver";
    if (p.tier === "premium") return isAr ? "مميز" : "Grand Comfort";
    return isAr ? "موصى به" : "Recommended";
  };
  const renderCard = (pkg, idx) => {
    const title = isAr ? (pkg.title_ar || pkg.title || `باقة ${idx + 1}`) : (pkg.title || `Package ${idx + 1}`);
    const tagline = isAr ? (pkg.tagline_ar || pkg.tagline || "") : (pkg.tagline || "");
    const gallery = packageGallery(pkg, byMuseum, hotelCatalogById);
    const costs = packageCosts(pkg, req);
    const uniqueHotels = uniq((pkg.days || []).map((d) => d.hotel?.name).filter(Boolean));
    const singleStayName = uniqueHotels[0] || (isAr ? "فندق مرن" : "Paired hotel");
    const stops = (pkg.days || []).slice(0, 4).map((d) => {
      const site = d.items?.[0]?.name || d.city || "";
      return `<li><strong>${esc(isAr ? `اليوم ${d.day}:` : `Day ${d.day}:`)} ${esc(site)}</strong><span>${esc(d.city || "")}</span></li>`;
    }).join("");
    return `
      <article class="pkg-card" data-pkg-idx="${idx}" data-tier="${esc(pkg.tier || "balanced")}">
        <div class="pkg-media" data-pkg-slider>
          ${gallery.map((g, gi) => `<div class="pkg-slide ${gi === 0 ? "on" : ""}" data-label="${esc(g.label)}">
            ${g.photoUrl ? media(g.label, "", "", { src: g.photoUrl, wiki: false }) : media(g.wikiName || g.label, "", "", { wiki: Boolean(g.wikiName) })}
          </div>`).join("")}
          ${gallery.length ? `<div class="pkg-slide-cap"><span data-slide-label>${esc(gallery[0].label)}</span>${gallery.length > 1 ? `<span class="pkg-dots">${gallery.map((_, di) => `<i class="${di === 0 ? "on" : ""}"></i>`).join("")}</span>` : ""}</div>` : ""}
        </div>
        <div class="pkg-head">
          <span class="pkg-badge">${esc(badgeLabel(pkg))}</span>
          <span class="pkg-badge hotel-ok">${uniqueHotels.length <= 1 ? (isAr ? "فندق واحد مريح ✓" : "1 Hotel Stay ✓") : `${uniqueHotels.length} ${isAr ? "فنادق" : "hotels"}`}</span>
        </div>
        <h3>${esc(title)}</h3>
        ${tagline ? `<p class="pkg-tagline">${esc(tagline)}</p>` : ""}
        <div class="pkg-weather" data-pkg-wx="${idx}" hidden></div>
        <p class="pkg-stay">${HOTEL_ICON}<span>${isAr ? "الإقامة" : "Stay"}</span><b>${esc(singleStayName)}</b></p>
        <div class="pkg-costs">
          ${costTile(NIGHT_ICON, isAr ? "الفنادق" : "Hotels", costs.hotels, isAr ? "تحقق من السعر" : "Live rates")}
          ${costTile(TICKET_ICON, isAr ? "التذاكر" : "Tickets", costs.tickets, isAr ? "انظر البوابة" : "See portal")}
          ${costs.hotels && costs.tickets && costs.hotels.cur === costs.tickets.cur ? costTile(COIN_ICON, isAr ? "الإجمالي" : "Total", { n: costs.hotels.n + costs.tickets.n, cur: costs.hotels.cur, approx: costs.hotels.approx || costs.tickets.approx }, "", true) : ""}
        </div>
        <ul class="pkg-preview">${stops}</ul>
        <button type="button" class="btn small wide" data-pick-pkg="${idx}">${isAr ? "اختر هذه الباقة واحجز" : "Choose this trip & book"}</button>
      </article>`;
  };
  return `
    <div class="pkg-picker">
      <h2>${isAr ? `اختر من بين ${packages.length} باقات مقترحة لرحلتك` : `Choose one of ${packages.length} comfortable trip packages`}</h2>
      <p>${isAr ? "مرر المؤشر على أي باقة لتكبيرها ومشاهدة صور المواقع والفندق بوضوح، ثم اختر الباقة لفتح جميع روابط الحجز." : "Hover over any card to zoom in and view the changing site & hotel photos clearly. Click to select and unlock all booking links."}</p>
      <div class="pkg-grid">${packages.map(renderCard).join("")}</div>
    </div>
    <div id="pkg-detail">
      <div class="pkg-prompt">
        <b>${isAr ? "اختر إحدى الباقات أعلاه للبدء" : "Pick a package above to view links & book"}</b>
        <span>${isAr ? "افتح روابط الفنادق والتذاكر والمطاعم والأنشطة معًا أو كل رابط على حدة." : "Open hotel, ticket, dining and activity links together or individually."}</span>
      </div>
    </div>`;
}

/* copy text on every browser: the modern clipboard (needs https and permission), then the older copy command */
async function copyText(text) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch { /* fall back */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy"); ta.remove(); return ok;
  } catch { return false; }
}

function bookingUrl(...values) {
  for (const value of values) {
    if (!safeUrl(value)) continue;
    try {
      const url = new URL(value);
      if (!url.username && !url.password) return url.href;
    } catch { /* Try the next available destination. */ }
  }
  return null;
}

function openBookingTab(url) {
  // Opening with noopener returns null even on success. Isolate a blank tab
  // before navigating so the provider never has access to this window.
  let tab;
  try {
    tab = window.open("about:blank", "_blank");
    if (!tab || tab.closed) return false;
    tab.opener = null;
    const link = tab.document.createElement("a");
    link.href = url;
    link.rel = "noreferrer noopener";
    link.click();
    return true;
  } catch {
    tab?.close();
    return false;
  }
}

function wireBookingLinks(out) {
  const button = out.querySelector("[data-book-all]");
  if (!button) return;
  const links = new Map();
  for (const a of out.querySelectorAll("[data-booking-link]")) {
    if (!links.has(a.href)) links.set(a.href, a.closest(".booking-item").querySelector("strong").textContent);
  }
  const total = links.size;
  if (!total) return;
  const isAr = currentLang === "ar";
  const status = out.querySelector("#book-all-status");
  const label = button.textContent;
  button.closest(".book-all-bar").hidden = false;
  const targets = [...links];
  let next = 0;
  button.textContent = `${label} (${total})`;
  button.onclick = () => {
    while (next < total && openBookingTab(targets[next][0])) next++;
    status.hidden = false;
    if (next < total) {
      const name = targets[next][1];
      button.textContent = isAr ? `فتح المتبقي (${total - next}) ↗` : `Open remaining (${total - next}) ↗`;
      status.textContent = isAr
        ? `تم فتح ${next} من ${total}. التالي ${name}. اضغط مجددًا أو اسمح بالنوافذ المنبثقة أو استخدم الروابط أدناه.`
        : `Opened ${next} of ${total}. Next up is ${name}. Press again, allow pop-ups, or use the links below.`;
      return;
    }
    status.textContent = isAr ? `تم فتح جميع الصفحات (${total}).` : `Opened all ${total} booking pages.`;
    button.textContent = isAr ? "فتح الكل مجددًا ↗" : "Open all again ↗";
    next = 0;
  };
}

function renderBookingHub(plan, cur) {
  const isAr = currentLang === "ar";
  const links = plan.booking_links || {};
  const hotels = links.hotels || [];
  const tickets = links.tickets || [];
  const places = links.places || [];
  if (!hotels.length && !tickets.length && !places.length) return "";

  const hotelRows = hotels.map((h) => {
    const bUrl = bookingUrl(h.booking_url, h.link);
    const mUrl = safeUrl(h.maps_url);
    const rateTxt = h.price_per_night != null
      ? `${fmt(h.price_per_night)} ${cur}/${isAr ? "غرفة" : "night"}`
      : (h.catalog_price != null ? `~${fmt(h.catalog_price)} ${esc(h.catalog_currency || "EGP")}/${isAr ? "ليلة" : "night"}` : (isAr ? "تحقق من السعر" : "Check rate"));
    const stars = h.hotel_class ? `${"★".repeat(h.hotel_class)} · ` : (h.rating ? `★ ${h.rating} · ` : "");
    return `
      <div class="booking-item">
        <div>
          <strong>${esc(h.name)}</strong>
          <div class="meta">${stars}${esc(h.city || "")} · ${esc(h.distance_km)} km · ${esc(rateTxt)}</div>
        </div>
        <div class="booking-links">
          <a class="btn small ghost" href="#/hotel/${encodeURIComponent(h.id)}">${isAr ? "صفحة الفندق" : "Hotel page"}</a>
          ${bUrl ? `<a class="btn small" data-booking-link href="${esc(bUrl)}" target="_blank" rel="noopener noreferrer">${isAr ? "حجز الفندق ↗" : "Book hotel ↗"}</a>` : ""}
          ${mUrl ? `<a class="btn small ghost" href="${esc(mUrl)}" target="_blank" rel="noopener noreferrer">${isAr ? "الخريطة ↗" : "Map ↗"}</a>` : ""}
        </div>
      </div>`;
  }).join("");

  const ticketRows = tickets.map((tk) => {
    const tUrl = bookingUrl(tk.booking_url);
    const infoUrl = safeUrl(tk.official_info_url);
    const priceTxt = tk.ticket_cost != null ? `${fmt(tk.ticket_cost)} ${cur}` : (isAr ? "انظر بوابة التذاكر" : "Check portal tariff");
    return `
      <div class="booking-item">
        <div>
          <strong>${esc(tk.name)}</strong>
          <div class="meta">${isAr ? `اليوم ${tk.day}` : `Day ${tk.day}`} · ${esc(tk.city || "")} · ${esc(priceTxt)}</div>
        </div>
        <div class="booking-links">
          <a class="btn small ghost" href="#/museum/${encodeURIComponent(tk.museum_id)}">${isAr ? "صفحة المتحف" : "Museum page"}</a>
          ${tUrl ? `<a class="btn small" data-booking-link href="${esc(tUrl)}" target="_blank" rel="noopener noreferrer">${isAr ? "حجز التذكرة ↗" : "Book ticket ↗"}</a>` : ""}
          ${infoUrl && infoUrl !== tUrl ? `<a class="btn small ghost" href="${esc(infoUrl)}" target="_blank" rel="noopener noreferrer">${isAr ? "مصدر الأسعار ↗" : "Official prices ↗"}</a>` : ""}
        </div>
      </div>`;
  }).join("");

  const placeRows = places.map((pl) => {
    const isRest = pl.kind === "restaurant";
    const mUrl = bookingUrl(pl.maps_url);
    const extUrl = bookingUrl(pl.menu_url, pl.booking_url, pl.website) || mUrl;
    const elemHref = pl.id
      ? `#/${isRest ? "restaurant" : "attraction"}/${encodeURIComponent(pl.id)}`
      : (pl.museum_id ? `#/museum/${encodeURIComponent(pl.museum_id)}` : "#/museums");
    const kindTxt = isRest ? (isAr ? "مطعم" : "Restaurant") : (isAr ? "نشاط" : "Activity");
    return `
      <div class="booking-item">
        <div>
          <strong>${esc(pl.name)}</strong>
          <div class="meta">${esc(kindTxt)} · ${esc(pl.city || "")}${pl.rating ? ` · ★ ${esc(pl.rating)}` : ""}</div>
        </div>
        <div class="booking-links">
          <a class="btn small ghost" href="${elemHref}">${isRest ? (isAr ? "صفحة المطعم" : "Restaurant page") : (isAr ? "صفحة النشاط" : "Activity page")}</a>
          ${extUrl ? `<a class="btn small" data-booking-link href="${esc(extUrl)}" target="_blank" rel="noopener noreferrer">${extUrl === mUrl ? (isAr ? "الاتجاهات ↗" : "Directions ↗") : isRest ? (isAr ? "قائمة الطعام ↗" : "Menu & Book ↗") : (isAr ? "الموقع / الحجز ↗" : "Website / Book ↗")}</a>` : ""}
          ${mUrl && extUrl !== mUrl ? `<a class="btn small ghost" href="${esc(mUrl)}" target="_blank" rel="noopener noreferrer">${isAr ? "الاتجاهات ↗" : "Map ↗"}</a>` : ""}
        </div>
      </div>`;
  }).join("");

  return `
    <div class="book-all-bar" hidden>
      <div>
        <h3>${isAr ? "روابط حجز رحلتك" : "Booking links for this trip"}</h3>
        <p>${isAr ? "الفنادق والتذاكر والمطاعم والأنشطة. تفتح كل صفحة مرة واحدة فقط." : "Hotels, tickets, dining and activities. Shared pages open only once."}</p>
        <div class="book-all-status" id="book-all-status" role="status" hidden></div>
      </div>
      <div class="book-all-actions">
        <button type="button" class="btn" data-book-all>${isAr ? "فتح جميع روابط الحجز ↗" : "Open all booking pages ↗"}</button>
      </div>
    </div>
    <section class="booking-hub" aria-label="${isAr ? "روابط الحجز" : "Booking links"}">
      <div>
        <h3>${isAr ? "تفاصيل وروابط كل عنصر في خطتك" : "Individual booking links & element pages"}</h3>
        <p>${isAr ? "بجانب كل عنصر: زر لفتح صفحته داخل الموقع وزر لصفحة الحجز أو المنيو." : "Next to each element: open its Udjat detail page or jump straight to its booking / menu page."}</p>
      </div>
      <div class="booking-groups">
        ${hotelRows ? `<div class="booking-group"><h4>${isAr ? `١. الفندق (${hotels.length === 1 ? "فندق واحد لكامل الرحلة" : hotels.length})` : `1. Base hotel (${hotels.length === 1 ? "1 hotel for your entire stay" : `${hotels.length} hotels`})`}</h4><div class="booking-list">${hotelRows}</div></div>` : ""}
        ${ticketRows ? `<div class="booking-group"><h4>${isAr ? "٢. تذاكر المتاحف والمعابد" : "2. Museum & temple tickets"}</h4><div class="booking-list">${ticketRows}</div></div>` : ""}
        ${placeRows ? `<div class="booking-group"><h4>${isAr ? "٣. المطاعم والأنشطة القريبة" : "3. Restaurants & nearby activities"}</h4><div class="booking-list">${placeRows}</div></div>` : ""}
      </div>
    </section>`;
}

function renderPlan(plan, req, opts = {}) {
  const isAr = currentLang === "ar";
  const cur = plan.currency || req.currency;
  const budget = plan.budget ?? req.budget, hotels = plan.estimated_hotel_cost;
  const tickets = plan.estimated_ticket_cost, left = plan.remaining_budget;
  const pct = left != null ? (hotels + tickets) / budget * 100 : null;
  const money = (value) => value == null ? (isAr ? "السعر عند الحجز" : "See booking link") : `${fmt(value)} ${esc(cur)}`;
  const title = isAr ? (plan.title_ar || plan.title || "رحلتك") : (plan.title || "Your trip");
  return `
    <div class="plan-head"><h2>${esc(title)}</h2>${planActions(opts)}</div>
    ${opts.readonlySaved ? "" : `<form class="save-trip-bar" id="save-trip-form" hidden>
      <input type="text" id="save-trip-title" maxlength="120" required value="${esc(title)}" aria-label="${isAr ? "اسم الرحلة" : "Trip playlist title"}">
      <button class="btn small" type="submit">${isAr ? "تأكيد الحفظ" : "Save trip"}</button>
      <span class="meta" id="save-trip-msg"></span>
    </form>`}
    ${plan.summary ? `<p class="plan-summary">${esc(plan.summary)}</p>` : ""}
    ${renderBookingHub(plan, cur)}
    <div class="budget-bar">
      ${pct != null ? `<div class="bar" role="img" aria-label="Hotels and tickets use ${Math.round(pct)} percent of the budget"><span class="hotels" style="--w:${Math.min(100, pct)}%"></span></div>` : ""}
      <div class="legend">
        <span>${isAr ? "الفنادق" : "Hotels"} <b>${hotels == null ? guideHotelSummary(plan, req) : money(hotels)}</b></span>
        <span>${isAr ? "التذاكر" : "Tickets"} <b>${money(tickets)}</b></span>
        ${left != null ? `<span>${left < 0 ? (isAr ? "تجاوز الميزانية" : "Over budget") : (isAr ? "متبقي للطعام والمواصلات" : "Left for food and transport")} <b>${money(Math.abs(left))}</b></span>` : ""}
        <span class="total">${isAr ? "الميزانية" : "Budget"} <b>${money(budget)}</b></span>
      </div>
    </div>
    <section class="ticket-card plan-flights" id="plan-flights" hidden></section>
    <div id="route-map" class="map route" hidden></div>
    <ol class="timeline">
      ${plan.days.map((d, i) => {
        const h = d.hotel, link = h && (safeUrl(h.booking_url) || hotelLink(h));
        const hotel = h ? (h.id ? `<a href="#/hotel/${encodeURIComponent(h.id)}">${esc(h.name)}</a>` : esc(h.name)) : "";
        const mItem = d.items?.[0];
        const tLink = mItem?.type === "museum" ? safeUrl(mItem.ticket_booking_url) : null;
        return `<li style="--i:${i}">
          <div class="day">${isAr ? "اليوم" : "Day"} ${esc(d.day)}${d.city ? ` <span>${isAr ? "في" : "in"} ${esc(d.city)}</span>` : ""}</div>
          ${d.items.map((it) => it.type === "museum" ?
            `<div class="trip-pair">${hotel ? `<span>${hotel}</span><span aria-label="to">→</span>` : ""}<a href="#/museum/${encodeURIComponent(it.id)}">${esc(it.name)}</a></div>` :
            `<div class="trip-pair">${esc(it.name)}${hotel ? ` · ${hotel}` : ""}</div>`).join("")}
          ${h ? `<div class="hotel-line">${esc(h.distance_km)} km · ${h.price_per_night == null ? (h.catalog_price != null ? `~${fmt(h.catalog_price)} ${esc(h.catalog_currency || "EGP")}` : (isAr ? "تحقق عبر الرابط" : "Check live rate")) :
            `${money(h.price_per_night)} / ${h.rooms} ${h.rooms === 1 ? (isAr ? "غرفة" : "room") : (isAr ? "غرف" : "rooms")}`}</div>` :
            `<p class="meta">${isAr ? "لم يُعثر على فندق قريب ضمن الميزانية المقدرة." : "No nearby stay found within the planning budget."}</p>`}
          <div class="day-book">
            ${h?.id ? `<a class="btn small ghost" href="#/hotel/${encodeURIComponent(h.id)}">${isAr ? "صفحة الفندق" : "Hotel page"}</a>` : ""}
            ${link ? `<a class="btn small" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${isAr ? "حجز الفندق ↗" : "Book hotel ↗"}</a>` : ""}
            ${mItem?.type === "museum" ? `<a class="btn small ghost" href="#/museum/${encodeURIComponent(mItem.id)}">${isAr ? "صفحة المتحف" : "Museum page"}</a>` : ""}
            ${tLink ? `<a class="btn small" href="${esc(tLink)}" target="_blank" rel="noopener noreferrer">${isAr ? "حجز التذكرة ↗" : "Book ticket ↗"}</a>` : ""}
          </div>
          ${d.restaurants?.length ? `<div class="day-sublist">${d.restaurants.map((r) => {
            const rPage = r.id ? `#/restaurant/${encodeURIComponent(r.id)}` : (mItem?.id ? `#/museum/${encodeURIComponent(mItem.id)}` : "#/museums");
            const rMenu = safeUrl(r.menu_url) || safeUrl(r.website) || safeUrl(r.maps_url);
            return `<div class="day-subrow"><span>🍽️ <strong>${esc(r.name)}</strong>${r.rating ? ` <span class="meta">★ ${esc(r.rating)}</span>` : ""}</span><span class="booking-links"><a class="btn small ghost" href="${rPage}">${isAr ? "صفحة المطعم" : "Page"}</a>${rMenu ? `<a class="btn small ghost" href="${esc(rMenu)}" target="_blank" rel="noopener noreferrer">${isAr ? "القائمة ↗" : "Menu ↗"}</a>` : ""}</span></div>`;
          }).join("")}</div>` : ""}
          ${d.attractions?.length ? `<div class="day-sublist">${d.attractions.map((a) => {
            const aPage = a.id ? `#/attraction/${encodeURIComponent(a.id)}` : (mItem?.id ? `#/museum/${encodeURIComponent(mItem.id)}` : "#/museums");
            const aUrl = safeUrl(a.website) || safeUrl(a.maps_url);
            return `<div class="day-subrow"><span>🧭 <strong>${esc(a.name)}</strong>${a.rating ? ` <span class="meta">★ ${esc(a.rating)}</span>` : ""}</span><span class="booking-links"><a class="btn small ghost" href="${aPage}">${isAr ? "صفحة النشاط" : "Page"}</a>${aUrl ? `<a class="btn small ghost" href="${esc(aUrl)}" target="_blank" rel="noopener noreferrer">${a.website ? (isAr ? "الموقع ↗" : "Website ↗") : (isAr ? "الاتجاهات ↗" : "Map ↗")}</a>` : ""}</span></div>`;
          }).join("")}</div>` : ""}
        </li>`;
      }).join("")}
    </ol>
    ${plan.notes?.length ? `<div class="notes"><ul>${plan.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>` : ""}`;
}

const planActions = (opts = {}) => `<div class="plan-actions">
  ${opts.readonlySaved ? "" : `<button class="btn small" data-act="save-trip" type="button">${currentLang === "ar" ? "حفظ في رحلاتي" : "Save to my trips"}</button>`}
  <button class="btn small ghost" data-act="share" type="button">${currentLang === "ar" ? "مشاركة الخطة" : "Share plan"}</button>
  <button class="btn small ghost" data-act="print" type="button">${currentLang === "ar" ? "طباعة" : "Print plan"}</button></div>`;

function wirePlan(out, plan, req, museums) {
  /* flights.js: live flights to the first site of the trip; adds the cheapest one to the trip total */
  const flightBox = out.querySelector("#plan-flights");
  const firstSite = plan.days?.flatMap((d) => d.items || []).find((it) => it.type === "museum")?.id || req.museum_ids?.[0];
  if (flightBox && firstSite && window.UdjatFlights) {
    const base = plan.estimated_hotel_cost == null && plan.estimated_ticket_cost == null ? null
      : (Number(plan.estimated_hotel_cost) || 0) + (Number(plan.estimated_ticket_cost) || 0);
    window.UdjatFlights.mount(flightBox, { museumId: firstSite, isAr: currentLang === "ar", apiBase: API, compact: true,
      currency: plan.currency || req.currency || "USD", travelers: req.travelers || 1, baseCost: base,
      tripDays: req.days || plan.days?.length || 1, autoSearch: true });
  }
  const query = new URLSearchParams({ budget: req.budget, currency: req.currency, days: req.days, travelers: req.travelers, go: 1 });
  if (req.museum_ids?.length) query.set("museums", req.museum_ids.join(","));
  if (req.personalized === false) query.set("personal", "0");
  if (plan.id) query.set("pkg", plan.id);
  const link = `${location.origin}${location.pathname}#/planner?${query}`;
  const saveTrigger = out.querySelector("[data-act=save-trip]");
  const saveForm = out.querySelector("#save-trip-form");
  if (saveTrigger && saveForm) {
    saveTrigger.onclick = () => {
      if (!getSession()?.access_token) {
        location.hash = "#/login?next=planner";
        return;
      }
      saveForm.hidden = !saveForm.hidden;
      if (!saveForm.hidden) out.querySelector("#save-trip-title")?.focus();
    };
    saveForm.onsubmit = async (e) => {
      e.preventDefault();
      const titleInput = out.querySelector("#save-trip-title");
      const msg = out.querySelector("#save-trip-msg");
      const submitBtn = saveForm.querySelector("button[type=submit]");
      const title = (titleInput?.value || "").trim();
      if (!title) return;
      submitBtn.disabled = true;
      msg.textContent = currentLang === "ar" ? "جاري الحفظ…" : "Saving…";
      try {
        await api("/me/trips", {
          method: "POST", auth: true, headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...req, package_id: plan.id, title }),
        });
        saveTrigger.textContent = currentLang === "ar" ? "تم الحفظ ✓" : "Saved ✓";
        msg.innerHTML = currentLang === "ar"
          ? `تمت الإضافة لقائمتك · <a href="#/account">عرض رحلاتي →</a>`
          : `Added to your playlist · <a href="#/account">Open My Trips →</a>`;
      } catch (err) {
        msg.textContent = err.message || "Could not save trip.";
      } finally {
        submitBtn.disabled = false;
      }
    };
  }
  out.querySelector("[data-act=print]").onclick = () => window.print();
  out.querySelector("[data-act=share]").onclick = async (e) => {
    const btn = e.currentTarget, ar = currentLang === "ar";
    const copied = async () => {
      if (await copyText(link)) { btn.textContent = ar ? "تم نسخ الرابط" : "Link copied"; setTimeout(() => (btn.textContent = ar ? "مشاركة الخطة" : "Share plan"), 2000); }
      else window.prompt(ar ? "انسخ هذا الرابط:" : "Copy this link:", link);   // last resort: the link in a box to copy by hand
    };
    if (navigator.share) {
      try { await navigator.share({ title: "My Udjat trip", url: link }); }
      catch (err) { if (err?.name !== "AbortError") await copied(); }      // share sheet refused (not just closed): copy instead
    } else await copied();
  };
  wireBookingLinks(out);
  if (!window.L) return null;
  const byId = Object.fromEntries(museums.map((m) => [m.museum_id, m]));
  const stops = plan.days.flatMap((d) => d.items.flatMap((it) => {
    const m = byId[it.id];
    return m?.latitude != null && m?.longitude != null ? [{ m, day: d.day, hotel: d.hotel }] : [];
  }));
  if (!stops.length) return null;
  const el = out.querySelector("#route-map");
  el.hidden = false;
  const map = baseMap(el);
  const points = [];
  const museumPath = [];
  for (const { m, day, hotel } of stops) {
    const museum = [Number(m.latitude), Number(m.longitude)];
    points.push(museum);
    museumPath.push(museum);
    L.marker(museum, { icon: pin(day) }).addTo(map)
      .bindTooltip(`Day ${day}: ${esc(m.museum_name)}`, { direction: "top", offset: [0, -28] })
      .bindPopup(`<b>Day ${day}</b><br>${esc(m.museum_name)}`);
    if (hotel) {
      const stay = [hotel.latitude, hotel.longitude];
      points.push(stay);
      L.circleMarker(stay, { radius: 6, color: "#D4AF37", fillColor: "#D4AF37", fillOpacity: .9 })
        .addTo(map).bindTooltip(esc(hotel.name), { direction: "top" }).bindPopup(esc(hotel.name));
      L.polyline([stay, museum], { color: "#D4AF37", weight: 3, dashArray: "5 5" }).addTo(map);
    }
  }
  if (museumPath.length > 1) {
    L.polyline(museumPath, { color: "#D4AF37", weight: 2.5, opacity: 0.75, dashArray: "8 6" }).addTo(map);
  }
  map.fitBounds(points, { padding: [30, 30], maxZoom: 13 });
  return map;
}

/* ================================================================ talking portraits
   A person with media_status "animate" speaks with their photo while the browser reads the text aloud.
   Best case: the browser finds ~470 points on the face (MediaPipe Face Landmarker, free, runs on the visitor's
   device) and moves the real lips, jaw, eyelids and eyebrows on a 3D-like face mesh (WebGL).
   If that is not possible (old browser, the photo's server blocks it, no face found), a simpler effect is used:
   the jaw drops at the mouth (from the face points, or the face box the avatar notebook found).
   Animations remain active across all devices so talking portraits always feel alive. */
const hasSpeech = () => !!(window.speechSynthesis && window.SpeechSynthesisUtterance);

let cachedVoices = [];
function loadVoices() {
  if (!hasSpeech()) return [];
  cachedVoices = window.speechSynthesis.getVoices() || [];
  return cachedVoices;
}
if (hasSpeech()) {
  loadVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
}

const VOICE_FEMALE = /female|woman|salma|sondos|laila|leila|rana|zira|sonia|libby|hazel|samantha|victoria|karen|serena|susan|aria|jenny|ava|emma|fiona|moira|tessa|natural.*female/i;
const VOICE_MALE = /\bmale\b|\bman\b|shakir|hamed|naayf|tarik|george|ryan|david|mark|daniel|arthur|guy|andrew|brian|christopher|alex|oliver|natural.*male/i;
const ROYAL_ORDINALS = {
  I: "the First", II: "the Second", III: "the Third", IV: "the Fourth", V: "the Fifth",
  VI: "the Sixth", VII: "the Seventh", VIII: "the Eighth", IX: "the Ninth", X: "the Tenth",
  XI: "the Eleventh", XII: "the Twelfth", XIII: "the Thirteenth", XIV: "the Fourteenth", XV: "the Fifteenth",
};
const ROYAL_ROMAN_RE = new RegExp(
  `\\b(Ramesses|Ramses|Amenhotep|Thutmose|Ptolemy|Seti|Ahmose|Amenemhat|Senusret|Mentuhotep|Nectanebo|Cleopatra|Hetepheres|Meresankh|Nitocris|Shepenupet|Amenirdis|Sobekemsaf|Pinedjem|Khufu|Pepi|Teti|Unas)\\s+(${Object.keys(ROYAL_ORDINALS).join("|")})\\b`,
  "g"
);
const MONTHS_SPEECH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/* Put the catalog's Arabic names and descriptions into an Arabic answer that still holds English record text. */
let arPattern = null;
function arabizeText(text) {
  const dict = window.UDJAT_AR;
  if (!text || !dict) return text;
  if (!arPattern) {
    const lower = {};
    for (const [en, ar] of Object.entries(dict)) if (en.length >= 4 && !(en.toLowerCase() in lower)) lower[en.toLowerCase()] = ar;
    const keys = Object.keys(lower).sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    arPattern = { re: new RegExp(keys.join("|"), "gi"), lower };
  }
  return text.replace(arPattern.re, (m) => arPattern.lower[m.toLowerCase()] || m);
}
function detectScriptLang(text, hint = "en") {
  if (/[\u0600-\u06ff]/.test(String(text || ""))) return "ar";
  return hint === "ar" ? "ar" : "en";
}

function prepareSpeechText(text, language = "en") {
  let clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  clean = clean.replace(/https?:\/\/\S+/g, "").replace(/[*_`#]+/g, "");
  for (let i = 0; i < 2; i++) {
    clean = clean.replace(/\((?:\([^()]*\)|[^()])*?(?:Ancient Egyptian:|Egyptian:|transcribed|alt\.|ꜣ|ˁ|ḥ|ḫ|ṯ|ỉ|š|ḏ|ẖ|t3wy|niswt|nswt)(?:\([^()]*\)|[^()])*?\)/gi, "");
  }
  clean = clean.replace(/\s+([.,!?;:])/g, "$1");
  const lang = detectScriptLang(clean, language);
  if (lang === "ar") {
    return clean.replace(/\bEGP\b/gi, "جنيه مصري").replace(/\bUSD\b/gi, "دولار أمريكي").replace(/\bkm\b/gi, "كيلومتر").replace(/\s+/g, " ").trim();
  }
  return clean
    .replace(ROYAL_ROMAN_RE, (_, name, num) => `${name} ${ROYAL_ORDINALS[num]}`)
    .replace(/\bc\.\s*(\d)/g, "circa $1")
    .replace(/\bfl\.\s*/g, "flourished ")
    .replace(/\bBCE\b/g, "B C E")
    .replace(/\bBC\b/g, "B C")
    .replace(/\bCE\b/g, "C E")
    .replace(/\bAD\b/g, "A D")
    .replace(/\bEGP\s*(\d[\d,]*)/g, "$1 Egyptian pounds")
    .replace(/(\d[\d,]*)\s*EGP\b/g, "$1 Egyptian pounds")
    .replace(/\bUSD\s*(\d[\d,]*)/g, "$1 U S dollars")
    .replace(/(\d[\d,]*)\s*km\b/g, "$1 kilometers")
    .replace(/\b(KV|TT|QV)(\d+)\b/g, (_, pfx, num) => `${pfx.split("").join(" ")} ${num}`)
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (full, y, m, d) => {
      const mi = Number(m) - 1;
      return mi >= 0 && mi < 12 ? `${MONTHS_SPEECH[mi]} ${Number(d)}, ${y}` : full;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function configureUtterance(utterance, text, language = "en", gender = "neutral") {
  const lang = detectScriptLang(text, language);
  const voices = cachedVoices.length ? cachedVoices : loadVoices();
  const langPrefix = lang === "ar" ? "ar" : "en";
  const matching = voices.filter((v) => String(v.lang || "").toLowerCase().startsWith(langPrefix));
  const preferredLang = lang === "ar"
    ? (v) => /ar-eg/i.test(v.lang)
    : (v) => /en-gb/i.test(v.lang);
  const genderPattern = gender === "female" ? VOICE_FEMALE : gender === "male" ? VOICE_MALE : null;

  let chosen = null;
  if (genderPattern) {
    chosen = matching.find((v) => preferredLang(v) && genderPattern.test(v.name))
      || matching.find((v) => genderPattern.test(v.name));
  }
  if (!chosen) {
    chosen = matching.find(preferredLang) || matching[0] || null;
  }
  if (chosen) {
    utterance.voice = chosen;
    utterance.lang = chosen.lang;
  } else {
    utterance.lang = lang === "ar" ? "ar-EG" : "en-GB";
  }
  utterance.rate = lang === "ar" ? 0.96 : 0.95;
  // Adjust pitch subtly only if no gender-matched voice exists for the requested persona
  if (gender === "female" && (!chosen || !VOICE_FEMALE.test(chosen.name))) utterance.pitch = 1.12;
  else if (gender === "male" && (!chosen || !VOICE_MALE.test(chosen.name))) utterance.pitch = 0.88;
  else utterance.pitch = 1.0;
}

let activeAudio = null;
let sharedAudioCtx = null;
function unlockAudio() {
  const fromEngine = window.UdjatSound?.unlock?.();
  if (fromEngine) return fromEngine;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    sharedAudioCtx ||= window.__udjatAudioCtx || new Ctx();
    window.__udjatAudioCtx = sharedAudioCtx;
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}
function hasArabicVoice() {
  const voices = cachedVoices.length ? cachedVoices : loadVoices();
  return voices.some((v) => String(v.lang || "").toLowerCase().startsWith("ar"));
}
function stopActiveAudio() {
  if (activeAudio) {
    try { activeAudio.pause(); } catch { /* ignore */ }
    if (activeAudio._blobUrl) URL.revokeObjectURL(activeAudio._blobUrl);
    activeAudio = null;
  }
  window.speechSynthesis?.cancel();
  window.UdjatSound?.setDucked(false);
}

function voiceUnavailableText(lang) {
  if (currentLang === "ar") return lang === "ar" ? "الصوت العربي غير متاح الآن. حاول مرة أخرى بعد لحظات." : "الصوت غير متاح الآن. حاول مرة أخرى بعد لحظات.";
  return lang === "ar" ? "The Arabic voice is unavailable right now. Please try again in a moment." : "The voice is unavailable right now. Please try again in a moment.";
}

async function fetchNeuralAudio(text, language = "auto", gender = "neutral", persona = "guide") {
  const resolvedLang = detectScriptLang(text, language);
  const payload = JSON.stringify({
    text: String(text || "").slice(0, 2500),
    language: resolvedLang === "ar" ? "ar" : language === "en" ? "en" : "auto",
    gender: gender === "female" || gender === "male" ? gender : "neutral",
    persona: persona === "person" ? "person" : "guide",
  });
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${API}/speak`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        signal: AbortSignal.timeout(attempt === 0 ? 20000 : 25000),
      });
      if (res.status === 400 || res.status === 404) {
        const err = new Error(`TTS ${res.status}`);
        err.noRetry = true;
        throw err;
      }
      if (!res.ok) throw new Error(`TTS ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio._blobUrl = url;
      return audio;
    } catch (err) {
      lastErr = err;
      if (err && err.noRetry) break;
    }
  }
  throw lastErr || new Error("Neural TTS failed");
}

function introduction(p) {
  const role = personRole(p), dynasty = p.dynasty;
  const plainName = personName(p).replace(/\s*\(.*?\)\s*/g, " ").trim();
  if (currentLang === "ar") {
    const eraAr = dynasty && !String(role || "").includes(dynasty) ? `، من ${dynasty}` : "";
    return `أنا ${plainName}${role ? `، ${role}` : ""}${eraAr}. اسألني عن حياتي وعصري والكنوز التي تروي قصتي.`;
  }
  const era = dynasty && !String(role || "").includes(dynasty) ? (/dynasty/i.test(dynasty) ? `, of the ${dynasty}` : `, ${dynasty}`) : "";
  return `I am ${plainName}${role ? `, ${role}` : ""}${era}. Ask me about my life, my times and the treasures that tell my story.`;
}

const talkerMarkup = (p) => `
  <div class="talker" data-talker data-state="idle">
    <canvas class="flat" role="img" aria-label="Animated portrait of ${esc(personName(p))}"></canvas>
    <canvas class="mesh" aria-hidden="true" hidden></canvas>
    <span class="ph" aria-hidden="true">${esc(initials(personName(p)))}</span>
    <span class="talker-status" aria-live="polite"></span>
  </div>`;

/* Short pieces, because some browsers stop reading long texts after about 15 seconds. */
const speechPieces = (text) => (String(text).match(/[^.!?؟]+[.!?؟]*\s*/g) || [String(text)])
  .reduce((out, s) => { const last = out.length - 1; if (last >= 0 && (out[last] + s).length < 180) out[last] += s; else out.push(s); return out; }, [])
  .map((s) => s.trim()).filter(Boolean);

/* ---------------------------------------------------------------- face landmarks (MediaPipe) */
const MP_VERSION = "0.10.14";
let landmarkerPromise = null;
function faceLandmarker() {
  landmarkerPromise ||= (async () => {
    const vision = await import(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`);
    const files = await vision.FilesetResolver.forVisionTasks(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`);
    return vision.FaceLandmarker.createFromOptions(files, {
      baseOptions: {
        modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
        delegate: "CPU",
      },
      runningMode: "IMAGE", numFaces: 1, minFaceDetectionConfidence: 0.25, minFacePresenceConfidence: 0.25,
    });
  })().catch(() => null);
  return landmarkerPromise;
}

/* Landmark numbers of the MediaPipe face mesh */
const FM = {
  innerLips: [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95],
  upperLip: [191, 80, 81, 82, 13, 312, 311, 310, 415, 185, 40, 39, 37, 0, 267, 269, 270, 409],
  lowerLip: [95, 88, 178, 87, 14, 317, 402, 318, 324, 146, 91, 181, 84, 17, 314, 405, 321, 375],
  oval: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149,
    150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
  lids: [[159, 145], [158, 153], [157, 154], [160, 144], [161, 163], [386, 374], [385, 380], [384, 381], [387, 373], [388, 390]],
  brows: [70, 63, 105, 66, 107, 300, 293, 334, 296, 336],
};

/* Mouth shape for a letter: o = how open, w = wider (+) or rounder (-) */
function viseme(ch) {
  if (!ch || /[\s.,;:!?؟،-]/.test(ch)) return { o: 0.05, w: 0 };
  if (/[aàáâäا]/i.test(ch)) return { o: 1, w: 0.15 };
  if (/[eéèiíy]/i.test(ch) || ch === "ي") return { o: 0.45, w: 0.55 };
  if (/[oóöuúü]/i.test(ch) || ch === "و") return { o: 0.65, w: -0.6 };
  if (/[wq]/i.test(ch)) return { o: 0.3, w: -0.7 };
  if (/[mbp]/i.test(ch) || /[مبپ]/.test(ch)) return { o: 0, w: 0 };
  if (/[fv]/i.test(ch) || ch === "ف") return { o: 0.15, w: 0.1 };
  return { o: 0.3, w: 0.05 };
}

/* Find the face points. Statues are often small in the photo, or the photo shows a whole body, so after the full
   picture we also try closer crops: around the face the avatar notebook found, and the upper middle of the photo.
   A result is only accepted if it looks like a face the right way up (eyes above nose above mouth). */
async function findFacePoints(img, box) {
  const landmarker = await faceLandmarker();
  if (!landmarker) return undefined;   // the face finder couldn't load (network): not the photo's fault
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const attempt = (x, y, w, h) => {
    x = Math.max(0, x); y = Math.max(0, y); w = Math.min(iw - x, w); h = Math.min(ih - y, h);
    if (w < 40 || h < 40) return null;
    const scale = Math.min(4, Math.max(1, 768 / Math.max(w, h)));
    const c = document.createElement("canvas");
    c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    c.getContext("2d").drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
    const pts = landmarker.detect(c)?.faceLandmarks?.[0];
    if (!pts || pts.length < 468) return null;
    return pts.map((q) => ({ x: (x + q.x * w) / iw, y: (y + q.y * h) / ih, z: (q.z * w) / iw }));
  };
  const looksRight = (pts) => {
    const eyes = (pts[159].y + pts[386].y) / 2, nose = pts[1].y, mouth = (pts[13].y + pts[14].y) / 2;
    const width = Math.abs(pts[454].x - pts[234].x);
    return eyes < nose && nose < mouth && pts[152].y > mouth && width > 0.03 && width < 1.2;
  };
  const regions = [[0, 0, iw, ih]];
  if (box) {
    const size = Math.max(box.w * iw, box.h * ih) * 2.4, cx = (box.x + box.w / 2) * iw, cy = (box.y + box.h / 2) * ih;
    regions.push([cx - size / 2, cy - size / 2, size, size], [cx - size, cy - size, size * 2, size * 2]);
  }
  regions.push([iw * 0.15, 0, iw * 0.7, ih * 0.6], [iw * 0.25, ih * 0.03, iw * 0.5, ih * 0.4]);
  for (const r of regions) {
    try { const pts = attempt(...r); if (pts && looksRight(pts)) return pts; } catch { /* try the next crop */ }
  }
  return null;
}

/* Where the mouth is (fractions of the picture), from the face points: for the simple effect without WebGL */
function mouthFromPoints(pts) {
  const lx = pts[61].x, rx = pts[291].x, faceH = Math.max(0.02, pts[152].y - pts[10].y);
  return { cx: (lx + rx) / 2, half: Math.max(0.01, (rx - lx) / 2) * 1.6, lip: Math.max(0.006, (rx - lx) / 2) * 0.8,
           mouth: (pts[13].y + pts[14].y) / 2, chin: Math.min(1, pts[152].y + faceH * 0.04), faceH };
}

/* iPhones and iPads only allow speech that starts from a tap. Speaking an empty sentence during the tap unlocks it,
   so the answer can be read aloud when it arrives a moment later. */
let speechUnlocked = false;
function unlockSpeech() {
  if (speechUnlocked || !(hasSpeech())) return;
  speechUnlocked = true;
  try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; window.speechSynthesis.speak(u); } catch { /* not needed here */ }
}
document.addEventListener("pointerdown", unlockSpeech, { capture: true });
document.addEventListener("keydown", unlockSpeech, { capture: true });

/* Objects and flat pictures: never used as a talking face */
const NOT_PORTRAIT = /coffin|sarcophag|canopic|stela|stele|false.?door|relief|king.?list|abydos_kl|block|ostrac|papyrus|axe|offering|table|tomb|wall|painting|group|family|halage|ciste/i;

/* Load a photo so its pixels can be read (needed to find the face). If the photo's server refuses that, load it
   anyway for showing (then img.crossOrigin is empty and no face can be searched). */
function loadPhoto(url, readable = true) {
  return new Promise((resolve) => {
    const im = new Image();
    im.decoding = "async";
    im.referrerPolicy = "no-referrer";
    if (readable) im.crossOrigin = "anonymous";
    im.onload = () => resolve(im);
    im.onerror = () => (readable ? loadPhoto(url, false).then(resolve) : resolve(null));
    im.src = url;
  });
}

/* Delaunay triangulation (Bowyer-Watson). points: [[x, y], ...] → [[i, j, k], ...] */
function delaunay(points) {
  const n = points.length;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const d = Math.max(maxX - minX, maxY - minY) * 20, mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const pts = [...points, [mx - d, my - d], [mx, my + d], [mx + d, my - d]];
  const circle = (a, b, c) => {
    const [ax, ay] = pts[a], [bx, by] = pts[b], [cx, cy] = pts[c];
    const D = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)) || 1e-12;
    const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / D;
    const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / D;
    return { x: ux, y: uy, r2: (ax - ux) ** 2 + (ay - uy) ** 2 };
  };
  let tris = [{ v: [n, n + 1, n + 2], c: circle(n, n + 1, n + 2) }];
  for (let i = 0; i < n; i++) {
    const [px, py] = pts[i];
    const bad = [], keep = [];
    for (const t of tris) ((px - t.c.x) ** 2 + (py - t.c.y) ** 2 < t.c.r2 ? bad : keep).push(t);
    const edges = new Map();
    for (const t of bad) for (const [a, b] of [[t.v[0], t.v[1]], [t.v[1], t.v[2]], [t.v[2], t.v[0]]]) {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(key, edges.has(key) ? null : [a, b]);
    }
    for (const e of edges.values()) if (e) keep.push({ v: [e[0], e[1], i], c: circle(e[0], e[1], i) });
    tris = keep;
  }
  return tris.filter((t) => t.v.every((v) => v < n)).map((t) => t.v);
}

/* A WebGL face mesh: the photo is cut into triangles between the face points, and the points are moved each frame. */
function makeFaceMesh(canvas, img, landmarks) {
  const gl = canvas.getContext("webgl", { antialias: true, premultipliedAlpha: false });
  if (!gl) return null;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const P = (i) => [landmarks[i].x * iw, landmarks[i].y * ih];
  const base = landmarks.slice(0, 468).map((p) => [p.x * iw, p.y * ih]);
  const depth = landmarks.slice(0, 468).map((p) => p.z * iw);
  // fixed points around the face and along the picture's edges, so only the face moves
  const centre = FM.oval.map(P).reduce((a, b) => [a[0] + b[0] / FM.oval.length, a[1] + b[1] / FM.oval.length], [0, 0]);
  const clampPt = ([x, y]) => [Math.min(iw, Math.max(0, x)), Math.min(ih, Math.max(0, y))];
  const fixed = [];
  for (const k of [1.3, 1.75]) for (const i of FM.oval) {
    const [x, y] = P(i);
    fixed.push(clampPt([centre[0] + (x - centre[0]) * k, centre[1] + (y - centre[1]) * k]));
  }
  for (let s = 0; s <= 8; s++) {
    const f = s / 8;
    fixed.push([f * iw, 0], [f * iw, ih], [0, f * ih], [iw, f * ih]);
  }
  // drop fixed points that sit on top of each other or inside the face
  const all = [...base];
  for (const p of fixed) if (!all.some((q) => Math.abs(q[0] - p[0]) < 2 && Math.abs(q[1] - p[1]) < 2)) all.push(p);
  const inner = new Set(FM.innerLips);
  const tris = delaunay(all);
  const isHole = (t) => t.every((v) => inner.has(v));   // between the lips: shows the inside of the mouth when it opens
  const triangles = [...tris.filter((t) => !isHole(t)), ...tris.filter(isHole)];
  const faceCount = tris.filter((t) => !isHole(t)).length * 3, holeCount = triangles.length * 3 - faceCount;

  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER,
    "attribute vec2 p;attribute vec2 u;attribute float k;varying vec2 v;varying float tk;void main(){v=u;tk=k;gl_Position=vec4(p,0.,1.);}"));
  // inside the open mouth: a dark cavity, with the upper teeth showing just under the upper lip,
  // both tinted with the statue's own colour so stone stays stone
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, [
    "precision mediump float;uniform sampler2D t;uniform float d;uniform float teeth;uniform vec3 skin;varying vec2 v;varying float tk;",
    "void main(){vec4 c=texture2D(t,v);vec3 cave=skin*.16;vec3 tooth=min(vec3(1.),skin*1.18+.08);",
    "float band=smoothstep(.62,.95,tk)*teeth;vec3 inside=mix(cave,tooth,band);",
    "gl_FragColor=vec4(mix(c.rgb,inside,d),1.);}"].join(""))); 
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); } catch { return null; }
  [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]
    .forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
  const uv = new Float32Array(all.flatMap(([x, y]) => [x / iw, y / ih]));
  const uvBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
  const uLoc = gl.getAttribLocation(prog, "u"); gl.enableVertexAttribArray(uLoc); gl.vertexAttribPointer(uLoc, 2, gl.FLOAT, false, 0, 0);
  const posBuf = gl.createBuffer();
  const pLoc = gl.getAttribLocation(prog, "p");
  const dLoc = gl.getUniformLocation(prog, "d"), teethLoc = gl.getUniformLocation(prog, "teeth"), skinLoc = gl.getUniformLocation(prog, "skin");
  // teeth sit along the upper inner lip
  const upperInner = new Set([191, 80, 81, 82, 13, 312, 311, 310, 415]);
  const kBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, kBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(all.map((_, i) => (upperInner.has(i) ? 1 : 0))), gl.STATIC_DRAW);
  const kLoc = gl.getAttribLocation(prog, "k"); gl.enableVertexAttribArray(kLoc); gl.vertexAttribPointer(kLoc, 1, gl.FLOAT, false, 0, 0);
  // the statue's colour, from the cheeks and chin
  let skin = [0.55, 0.42, 0.32];
  try {
    const c = document.createElement("canvas"); c.width = iw; c.height = ih;
    const cx2 = c.getContext("2d"); cx2.drawImage(img, 0, 0);
    const sum = [0, 0, 0]; let n = 0;
    for (const i of [50, 280, 205, 425, 199, 175]) {
      const [x, y] = P(i); const px = cx2.getImageData(Math.round(x), Math.round(y), 1, 1).data;
      sum[0] += px[0]; sum[1] += px[1]; sum[2] += px[2]; n++;
    }
    skin = sum.map((v) => v / n / 255);
  } catch { /* keep the default colour */ }
  const idx = new Uint16Array(triangles.flat());
  const idxBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  const pos = new Float32Array(all.length * 2), pix = new Float32Array(468 * 2 + all.length * 2);

  // measurements of this face
  const dist = (a, b) => Math.hypot(P(a)[0] - P(b)[0], P(a)[1] - P(b)[1]);
  const faceW = dist(234, 454), faceH = dist(10, 152);
  const mouthY = (P(13)[1] + P(14)[1]) / 2, mouthX = (P(61)[0] + P(291)[0]) / 2, lipHalf = Math.max(2, dist(61, 291) / 2);
  const lower = new Set(FM.lowerLip), upper = new Set(FM.upperLip), brows = new Set(FM.brows);
  const lidTarget = new Map(FM.lids.map(([u, l]) => [u, l]));
  const hingeY = (P(234)[1] + P(454)[1]) / 2 - faceH * 0.05;   // the jaw's hinge, near the ears
  const smooth = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

  return {
    focus: { x: mouthX / iw, y: (mouthY - faceH * 0.3) / ih, h: faceH / ih },
    /* m = { open, widen, blink, brow, yaw, pitch }, view = { ox, oy, s, cw, ch } */
    draw(m, view) {
      const { ox, oy, s, cw, ch } = view;
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      // the jaw turns around the ear (its hinge), so the chin goes down more than the lower lip
      const angle = 0.12 * m.open;
      for (let i = 0; i < all.length; i++) {
        let [x, y] = all[i];
        if (i < 468) {
          const [bx, by] = base[i];
          let dx = 0, dy = 0;
          // jaw: everything below the lips goes down, most in the middle of the face
          const below = by - mouthY;
          if (below > -lipHalf * 0.05 && !upper.has(i)) {
            const across = smooth(1 - Math.abs(bx - mouthX) / (faceW * 0.6));
            const down = lower.has(i) ? 1 : smooth(below / (lipHalf * 0.35));
            const arm = Math.max(0, by - hingeY);                    // distance from the hinge
            dy += angle * arm * across * down;
            dx -= angle * (bx - mouthX) * 0.08 * across * down;      // the jaw narrows a little as it opens
            if (lower.has(i)) dy += faceH * 0.012 * m.open;          // the lower lip drops away from the teeth
          }
          if (upper.has(i)) dy -= faceH * (0.006 + 0.01 * Math.max(0, m.widen)) * m.open;   // upper lip lifts, more on "ee"
          // a small smile after speaking: the corners of the mouth go up
          const corner = smooth(1 - Math.hypot(Math.abs(bx - mouthX) - lipHalf, (by - mouthY) * 1.5) / (lipHalf * 0.6));
          dy -= m.smile * lipHalf * 0.14 * corner;
          dx += Math.sign(bx - mouthX) * m.smile * lipHalf * 0.05 * corner;
          // lip shape: wider for "ee", rounder for "oo"
          const near = smooth(1 - Math.hypot(bx - mouthX, (by - mouthY) * 1.6) / (lipHalf * 1.9));
          dx += (bx - mouthX) * (m.widen * 0.2 - m.open * 0.06) * near;   // an open mouth is a little narrower
          if (m.widen < 0) dy += (by - mouthY) * m.widen * -0.25 * near;    // "oo": the lips push together and forward
          // blinking and eyebrows
          if (lidTarget.has(i)) dy += (base[lidTarget.get(i)][1] - by) * 0.85 * m.blink;
          if (brows.has(i)) dy -= faceH * 0.025 * m.brow;
          // 3D-like head turn: points nearer the camera (nose) move more than the sides of the face
          dx += depth[i] * m.yaw * -1 + m.yaw * faceW * 0.04;
          dy += depth[i] * m.pitch * -1 + m.pitch * faceH * 0.03;
          x = bx + dx; y = by + dy;
        }
        pix[i * 2] = ox + x * s; pix[i * 2 + 1] = oy + y * s;
        pos[i * 2] = pix[i * 2] / cw * 2 - 1;
        pos[i * 2 + 1] = 1 - pix[i * 2 + 1] / ch * 2;
      }
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0.11, 0.05, 0.035, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(pLoc); gl.vertexAttribPointer(pLoc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform3f(skinLoc, skin[0], skin[1], skin[2]);
      gl.uniform1f(teethLoc, smooth((m.open - 0.25) / 0.45) * 0.85);
      gl.uniform1f(dLoc, 0);
      gl.drawElements(gl.TRIANGLES, faceCount, gl.UNSIGNED_SHORT, 0);
      gl.uniform1f(dLoc, Math.min(0.95, m.open * 2.2));   // the gap between the lips fills with the inside of the mouth
      if (holeCount) gl.drawElements(gl.TRIANGLES, holeCount, gl.UNSIGNED_SHORT, faceCount * 2);
      return pix;
    },
  };
}

/* ---------------------------------------------------------------- the talking portrait */
function makeTalker(el, p) {
  const flat = el.querySelector("canvas.flat"), ctx = flat.getContext("2d");
  const meshCanvas = el.querySelector("canvas.mesh");
  const status = el.querySelector(".talker-status");
  const name = personName(p);
  const box = ["face_x", "face_y", "face_w", "face_h"].map((k) => (p[k] == null || p[k] === "" ? NaN : Number(p[k])));
  const face = box.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) && box[2] > 0.03 && box[3] > 0.03
    ? { x: box[0], y: box[1], w: box[2], h: box[3] } : null;
  let mesh = null, flatMouth = null, noFace = false, ready = false, speaking = false, frame = null, current = null, t = 0;
  let audioAnalyser = null, audioBins = null;
  const showPoints = /[?&]points=1/.test(location.hash);   // add ?points=1 to the page address to see the face points
  // animation state: current values ease towards targets
  const m = { open: 0, widen: 0, blink: 0, brow: 0, yaw: 0, pitch: 0, smile: 0 };
  let smileUntil = 0;
  let pulse = 0, word = null, nextBlink = 2 + Math.random() * 3, blinkStart = -1;

  let img = null;
  (async () => {
    img = await loadPhoto(p.photo_url);
    if (!img) { el.classList.add("none"); return; }
    ready = true; el.classList.add("loaded"); render();
    if (face) animate();
    let checked = false, pts = null, usedPhoto = null;   // checked: the face finder really ran
    try {
      pts = img.crossOrigin ? await findFacePoints(img, face) : undefined;
      checked = pts !== undefined;
      if (!pts && checked) {   // no face in the main photo: try a couple of this person's other photos
        const others = (await api(`/people/${encodeURIComponent(p.person_id)}/photos`).catch(() => []))
          .filter((o) => safeUrl(o.image_url) && o.image_url !== p.photo_url && !o.looks_like_remains && !NOT_PORTRAIT.test(o.image_url))
          .slice(0, 2);
        for (const other of others) {
          const im = await loadPhoto(other.image_url);
          if (!im?.crossOrigin || !el.isConnected) continue;
          const found = await findFacePoints(im, null).catch(() => null);
          if (found) { img = im; pts = found; usedPhoto = other; break; }
        }
      }
      if (pts) {
        mesh = makeFaceMesh(meshCanvas, img, pts);
        if (!mesh) flatMouth = mouthFromPoints(pts);   // no WebGL on this device: simple effect at the exact mouth
        if (usedPhoto) {   // show the credit of the photo that is now used
          const credit = el.closest(".person-figure")?.querySelector(".photo-credit");
          const html = photoCredit(usedPhoto);
          if (credit) credit.outerHTML = html;
          else el.closest(".person-figure")?.querySelector("figcaption")?.insertAdjacentHTML("beforeend", html);
        }
        if (mesh) { meshCanvas.hidden = false; flat.hidden = true; el.classList.add("meshed"); }
        rememberTalk(p, true);
        const page = el.closest(".person-layout");
        const label = page?.querySelector("[data-speaks-label]"); if (label) label.hidden = false;
        const note = page?.querySelector("[data-talk-note]"); if (note) note.textContent = currentLang === "ar" ? "صورة متحركة بصوت حاسوبي. " : "Animated portrait with a computer voice. ";
        const button = page?.querySelector("[data-intro]"); if (button) button.textContent = currentLang === "ar" ? `استمع إلى ${name}` : `Hear ${name}`;
        render(); animate();
      }
    } catch { mesh = null; flatMouth = null; }
    if (!mesh && !flatMouth) {
      if (checked || !face) {   // confirmed no face (or no saved face box): voice-only mode
        noFace = true; el.classList.add("voice-only"); render();
        if (checked) rememberTalk(p, false);
        const page = el.closest(".person-layout");
        page?.querySelector("[data-speaks-label]")?.remove();
        const note = page?.querySelector("[data-talk-note]");
        if (note) note.textContent = currentLang === "ar" ? "صوت حاسوبي. " : "Computer voice. ";
        const button = page?.querySelector("[data-intro]");
        if (button) button.textContent = currentLang === "ar" ? `استمع إلى ${name}` : `Listen to ${name}`;
      } else {   // MediaPipe unavailable/blocked (e.g., CORS): still animate jaw using saved Databricks face box
        animate();
      }
    }
  })();

  // how the photo fills the frame, keeping the mouth area in view
  function view() {
    const r = el.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(r.width * dpr), ch = Math.round(r.height * dpr);
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const cover = Math.max(cw / iw, ch / ih), contain = Math.min(cw / iw, ch / ih);
    if (!mesh && !flatMouth && (noFace || !face)) {   // no face known: show the whole photo, nothing cut off
      return { cw, ch, iw, ih, s: contain, ox: (cw - iw * contain) / 2, oy: (ch - ih * contain) / 2, whole: true };
    }
    // with a face: fill the frame, zoomed so the face is large (about 45% of the frame's height, at most 2.5x)
    const s = mesh ? Math.max(cover, Math.min(cover * 2.5, (ch * 0.45) / (mesh.focus.h * ih))) : cover;
    const focus = mesh?.focus || (flatMouth ? { x: flatMouth.cx, y: flatMouth.mouth - flatMouth.faceH * 0.3 } : { x: face.x + face.w / 2, y: face.y + face.h * 0.55 });
    const ox = Math.min(0, Math.max(cw - iw * s, cw / 2 - focus.x * iw * s));
    const oy = Math.min(0, Math.max(ch - ih * s, ch * 0.45 - focus.y * ih * s));
    return { cw, ch, iw, ih, s, ox, oy };
  }

  function render() {
    if (!ready) return;
    const v = view();
    if (!v.cw || !v.ch) return;
    if (mesh) {
      const pix = mesh.draw(m, v);
      if (showPoints && pix) {   // check where the face points landed
        flat.hidden = false; flat.style.zIndex = "1";
        if (flat.width !== v.cw || flat.height !== v.ch) { flat.width = v.cw; flat.height = v.ch; }
        ctx.clearRect(0, 0, v.cw, v.ch); ctx.fillStyle = "#3fe0d0";
        for (let i = 0; i < 468; i++) { ctx.beginPath(); ctx.arc(pix[i * 2], pix[i * 2 + 1], 1.6, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = "#ff4d4d";
        for (const i of FM.innerLips) { ctx.beginPath(); ctx.arc(pix[i * 2], pix[i * 2 + 1], 2.4, 0, Math.PI * 2); ctx.fill(); }
      }
      return;
    }
    drawFlat(v);
  }

  /* simpler effect without the face mesh: the jaw area moves down */
  function drawFlat({ cw, ch, iw, ih, s, ox, oy, whole }) {
    if (flat.width !== cw || flat.height !== ch) { flat.width = cw; flat.height = ch; }
    const X = (u) => ox + u * iw * s, Y = (v) => oy + v * ih * s;
    ctx.clearRect(0, 0, cw, ch);
    if (whole) {   // a soft, blurred copy of the photo fills the empty space around it
      const c = Math.max(cw / iw, ch / ih);
      ctx.save(); ctx.filter = "blur(18px) brightness(.65)";
      ctx.drawImage(img, (cw - iw * c) / 2 - 20, (ch - ih * c) / 2 - 20, iw * c + 40, ih * c + 40);
      ctx.restore();
    }
    ctx.save();
    const g = flatMouth || (face && !noFace ? { cx: face.x + face.w / 2, half: face.w * 0.28, lip: face.w * 0.12,
      mouth: face.y + face.h * 0.76, chin: Math.min(1, face.y + face.h * 1.12), faceH: face.h } : null);
    if (g) {
      const px = X(g.cx), py = Y(Math.min(1, g.chin + g.faceH * 0.3));
      const breath = 1 + (speaking ? 0.028 : 0.008 * Math.sin(t * 1.5));
      ctx.translate(px, py); ctx.rotate(m.yaw * (speaking ? 0.28 : 0.14)); ctx.scale(breath, breath); ctx.translate(-px, -py);
    }
    ctx.drawImage(img, ox, oy, iw * s, ih * s);
    if (g && m.open > 0.02) {
      const mouth = Y(g.mouth), chin = Y(g.chin), cx = X(g.cx), rx = g.half * iw * s;
      const drop = m.open * g.faceH * ih * s * 0.07;
      ctx.save();
      ctx.beginPath(); ctx.ellipse(cx, (mouth + chin) / 2 + drop / 2, rx, (chin - mouth) / 2 + drop, 0, 0, Math.PI * 2); ctx.clip();
      ctx.beginPath(); ctx.rect(0, mouth + drop, cw, ch); ctx.clip();
      ctx.drawImage(img, ox, oy + drop, iw * s, ih * s);
      ctx.restore();
      ctx.save();
      ctx.fillStyle = "rgba(28, 14, 8, .85)"; ctx.shadowColor = "rgba(28, 14, 8, .6)"; ctx.shadowBlur = drop;
      ctx.beginPath(); ctx.ellipse(cx, mouth + drop / 2, g.lip * iw * s, Math.max(0.5, drop / 2), 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  const ease = (key, target, k) => { m[key] += (target - m[key]) * k; };
  const loop = (now) => {
    t = now / 1000;
    // mouth: follow the letters of the word being spoken; without word timings, a natural-looking babble
    let target = { o: 0, w: 0 };
    if (speaking) {
      if (audioAnalyser && audioBins) {
        audioAnalyser.getByteFrequencyData(audioBins);
        let energy = 0;
        const limit = Math.min(28, audioBins.length);
        for (let bi = 1; bi < limit; bi++) energy += audioBins[bi];
        const ampAudio = Math.min(1, (energy / Math.max(1, limit - 1)) / 95);
        target = {
          o: ampAudio > 0.04 ? Math.min(1, 0.08 + ampAudio * 1.15) : 0.03,
          w: Math.sin(t * 7.5) * 0.25 * ampAudio,
        };
        if (ampAudio > 0.45) pulse = Math.max(pulse, ampAudio * 0.7);
      } else if (word && t - word.start < word.total + 0.12) {
        // the current letter, blending smoothly into the next one (as lips do between sounds)
        const at = t - word.start;
        let i = word.ends.findIndex((end) => at < end);
        if (i < 0) i = word.letters.length - 1;
        const startI = i ? word.ends[i - 1] : 0, frac = (at - startI) / Math.max(0.01, word.ends[i] - startI);
        const a = viseme(word.letters[i]), b = viseme(word.letters[i + 1] || " ");
        const mix = Math.max(0, (frac - 0.45) / 0.55);
        target = { o: a.o + (b.o - a.o) * mix, w: a.w + (b.w - a.w) * mix };
      } else if (!word || t - word.start > 0.6) {
        target = { o: 0.25 + 0.45 * Math.abs(Math.sin(t * 10)) * (0.6 + 0.4 * Math.sin(t * 3.3)), w: 0.2 * Math.sin(t * 4.1) };
      }
    }
    pulse *= 0.9;
    // mouths open fast and close a bit slower
    ease("open", target.o, target.o > m.open ? 0.45 : 0.3); ease("widen", target.w, 0.22);
    ease("brow", pulse * 0.8, 0.2);
    ease("smile", !speaking && t < smileUntil ? 0.7 : 0, 0.06);
    // head: a slow, natural turn (more expressive while speaking)
    const amp = speaking ? 1.15 : 0.5;
    ease("yaw", amp * (0.07 * Math.sin(t * 0.9) + 0.03 * Math.sin(t * 2.3)), 0.1);
    ease("pitch", amp * (0.04 * Math.sin(t * 1.3 + 1)), 0.1);
    // blinking every few seconds
    if (t > nextBlink && blinkStart < 0) blinkStart = t;
    if (blinkStart >= 0) {
      const b = (t - blinkStart) / 0.18;
      m.blink = b < 1 ? Math.sin(b * Math.PI) : 0;
      if (b >= 1) { blinkStart = -1; nextBlink = t + 2.5 + Math.random() * 4; }
    }
    render();
    const keepGoing = Boolean(mesh || flatMouth || (!noFace && face) || speaking || m.open > 0.01 || m.smile > 0.01);
    frame = keepGoing ? requestAnimationFrame(loop) : null;
  };
  const animate = () => { if (frame === null) frame = requestAnimationFrame(loop); };
  const done = (token) => {
    if (current !== token) return;
    current = null; speaking = false; word = null; audioAnalyser = null; audioBins = null; el.dataset.state = "idle"; status.textContent = "";
    window.UdjatSound?.setDucked(false);
    smileUntil = performance.now() / 1000 + 2.2; animate();
  };

  function stop() {
    current = null; speaking = false; word = null; audioAnalyser = null; audioBins = null; el.dataset.state = "idle"; status.textContent = "";
    stopActiveAudio();
  }

  async function speak(text, language = "en", gender = "neutral", persona = "person") {
    const resolvedLang = detectScriptLang(text, language);
    const cleanText = prepareSpeechText(text, resolvedLang) || String(text || "");
    unlockAudio();
    stop();
    const token = {};
    current = token;
    status.textContent = currentLang === "ar" ? `جارٍ تجهيز صوت ${name}…` : `Preparing ${name}'s voice…`;
    try {
      const audio = await fetchNeuralAudio(cleanText, resolvedLang, gender, persona);
      if (current !== token) { URL.revokeObjectURL(audio._blobUrl); return; }
      activeAudio = audio;
      const ctx = unlockAudio();
      if (ctx) {
        try {
          if (ctx.state === "suspended") await ctx.resume();
          // Only route through MediaElementAudioSourceNode when AudioContext is actively running;
          // a suspended AudioContext would mute the audio element completely.
          if (ctx.state === "running") {
            const src = ctx.createMediaElementSource(audio);
            audioAnalyser = ctx.createAnalyser();
            audioAnalyser.fftSize = 128;
            audioBins = new Uint8Array(audioAnalyser.frequencyBinCount);
            src.connect(audioAnalyser);
            audioAnalyser.connect(ctx.destination);
          }
        } catch { audioAnalyser = null; audioBins = null; }
      }
      audio.onplay = () => {
        if (current !== token) return;
        window.UdjatSound?.setDucked(true);
        speaking = true; el.dataset.state = "speaking"; status.textContent = currentLang === "ar" ? `${name} يتحدث الآن` : `${name} is speaking`; animate();
      };
      audio.onended = () => { stopActiveAudio(); done(token); };
      audio.onerror = () => { stopActiveAudio(); done(token); };
      await audio.play();
      return;
    } catch {
      if (current !== token) return;
    }
    if (!hasSpeech() || (resolvedLang === "ar" && !hasArabicVoice())) {   // never pass Arabic to an English-only browser voice that drops Arabic script
      done(token);
      status.textContent = voiceUnavailableText(resolvedLang);
      return;
    }
    const rate = resolvedLang === "ar" ? 0.96 : 0.95;
    const pieces = speechPieces(cleanText);
    pieces.forEach((piece, i) => {
      const u = new SpeechSynthesisUtterance(piece);
      configureUtterance(u, piece, resolvedLang, gender);
      u.onstart = () => {
        if (current !== token) return;
        window.UdjatSound?.setDucked(true);
        speaking = true; el.dataset.state = "speaking"; status.textContent = currentLang === "ar" ? `${name} يتحدث الآن` : `${name} is speaking`; animate();
      };
      u.onboundary = (e) => {
        if (current !== token || (e.name && e.name !== "word")) return;
        const from = e.charIndex || 0;
        const len = e.charLength || (piece.slice(from).search(/\s|$/));
        const letters = piece.slice(from, from + Math.max(1, len)).toLowerCase();
        const weight = (c) => (/[aeiouyاوي]/i.test(c) ? 1.4 : /[hjk']/i.test(c) ? 0.5 : 0.85);
        const step = 1 / (13 * rate);
        let sum = 0; const ends = [...letters].map((c) => (sum += weight(c) * step));
        word = { letters, start: performance.now() / 1000, ends, total: sum };
        pulse = /[A-Z]/.test(piece[from] || "") || letters.length > 7 ? 1 : 0.4;
      };
      u.onerror = () => done(token);
      if (i === pieces.length - 1) u.onend = () => done(token);
      window.speechSynthesis.speak(u);
    });
  }

  const resize = "ResizeObserver" in window ? new ResizeObserver(() => render()) : null;
  resize?.observe(el);
  return { speak, stop: () => { stop(); resize?.disconnect(); if (frame !== null) cancelAnimationFrame(frame); frame = null; } };
}

/* ================================================================ museum assistant */
/* A chat button in the corner that opens the Ask Udjat guide in a small window (Museums, Artifacts, People). */
function addChatDock(page) {
  if ($app.querySelector("[data-guide]")) return;          // the page already has the guide in it
  const isAr = currentLang === "ar";
  $app.insertAdjacentHTML("beforeend", `
    <button type="button" class="chat-fab" id="chat-fab" aria-expanded="false" aria-controls="chat-dock" aria-label="${esc(t("nav_guide"))}" title="${esc(t("nav_guide"))}">
      <svg class="i-chat i-pharaoh" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4c-3.4 0-5.3 2-5.7 4.9L4.6 16.6l3.3 1.5M12 2.4c3.4 0 5.3 2 5.7 4.9l1.7 9.3-3.3 1.5"/><path d="M9 9.6c0-1.9 1.3-3 3-3s3 1.1 3 3v2.2c0 2-1.3 3.4-3 3.4s-3-1.4-3-3.4z"/><path d="M8.9 7.3h6.2"/><path d="M12 2.4v2.2"/><path d="M11 15.2h2v3.4l-1 1.4-1-1.4z"/><path d="M6.1 10.6l2.2.7M5.6 13.3l2.5.8M17.9 10.6l-2.2.7M18.4 13.3l-2.5.8"/><path d="M4.6 16.6c2 2.9 4.6 4.3 7.4 4.3s5.4-1.4 7.4-4.3"/></svg>
      <svg class="i-close" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>
    <div class="chat-dock" id="chat-dock" role="dialog" aria-label="${esc(t("nav_guide"))}" hidden>
      ${guidePanel(t("guide_title"), t("guide_example"))}
    </div>`);
  wireGuide(page);
  const fab = document.getElementById("chat-fab"), dock = document.getElementById("chat-dock");
  const setOpen = (open) => {
    dock.hidden = !open; fab.classList.toggle("open", open); fab.setAttribute("aria-expanded", String(open));
    fab.setAttribute("aria-label", open ? (isAr ? "إغلاق" : "Close") : t("nav_guide"));
    if (open) dock.querySelector("textarea")?.focus();
  };
  fab.onclick = () => setOpen(dock.hidden);
  const onKey = (e) => { if (e.key === "Escape" && !dock.hidden) { setOpen(false); fab.focus(); } };
  document.addEventListener("keydown", onKey);
  page.cleanups.push(() => document.removeEventListener("keydown", onKey));
}

function guidePanel(title, example) {
  const isAr = currentLang === "ar";
  return `<section class="panel guide" data-guide>
    <h2>${esc(title)}</h2>
    <p>${esc(t("guide_hint"))}</p>
    <form class="guide-form">
      <label class="sr-only" for="museum-question">${isAr ? "سؤالك" : "Your question"}</label>
      <textarea id="museum-question" rows="3" maxlength="1200" placeholder="${esc(example)}" required></textarea>
      <div class="guide-actions">
        <button class="btn small ghost" type="button" data-example="${esc(example)}">${esc(t("guide_use_ex"))}</button>
        <button class="btn" type="submit">${esc(t("guide_ask"))}</button>
      </div>
    </form>
    <div class="guide-answer" aria-live="polite"></div>
  </section>`;
}

/* context.about = a person's name: added to questions like "What did you build?" so the catalog search finds them.
   talker = the person's talking portrait: answers are spoken by the portrait. */
function wireGuide(page, context = {}, talker = null) {
  const { about, gender, ...request } = context;
  const panel = $app.querySelector("[data-guide]");
  const form = panel.querySelector("form");
  const input = form.querySelector("textarea");
  const submit = form.querySelector('[type="submit"]');
  const output = panel.querySelector(".guide-answer");
  let previousArtifact = null;
  panel.querySelector("[data-example]").onclick = (event) => {
    input.value = event.target.dataset.example;
    input.focus();
  };
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      unlockAudio();
      if (!submit.disabled) {
        if (typeof form.requestSubmit === "function") form.requestSubmit();
        else submit.click();
      }
    }
  });
  form.onsubmit = async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || submit.disabled) return;
    unlockAudio();
    submit.disabled = true;
    output.innerHTML = loading(currentLang === "ar" ? "جاري البحث في سجلات المتحف" : "Reading the museum records", 1);
    try {
      const isSmalltalk = /^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|how\s+are\s+you(?:\s+doing|\s+today)?|how(?:'s|\s+is)\s+it\s+going|what(?:'s|\s+is)\s+up|thanks?(?:\s+you)?|bye|goodbye|مرحبا|اهلا|السلام\s+عليكم|ازيك|عامل\s+ايه|عامله\s+ايه|اخبارك|شكرا)[?!.,\s]*$/i.test(question);
      const asked = (about && !request.person_id && !request.artifact_id && !request.museum_id && !isSmalltalk && !question.toLowerCase().includes(about.toLowerCase()))
        ? `${question} (${about})`.slice(0, 1200) : question;
      const reply = await api("/assistant", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: asked, previous_artifact: previousArtifact, ...request }),
        signal: page.controller.signal,
      });
      if (page !== activePage) return;
      const citations = reply.citations || [];
      if (reply.status === "answer") {
        previousArtifact = citations.find((ref) => ref.doc_id.startsWith("artifact:"))?.doc_id.split(":")[1] ?? null;
      }

      if (reply.language === "ar") {
        await ensureArabicData();
        if (!window.UDJAT_AR) await new Promise((done) => { const sc = document.createElement("script"); sc.src = "data_ar.js?v=1"; sc.onload = sc.onerror = done; document.head.appendChild(sc); });
        reply.text = arabizeText(reply.text);
        if (reply.speech_text) reply.speech_text = arabizeText(reply.speech_text);
        if (reply.persona_name) reply.persona_name = arabizeText(reply.persona_name);
        (reply.citations || []).forEach((ref) => { if (ref.title) ref.title = arabizeText(ref.title); });
      }
      const replyLang = detectScriptLang(reply.text, reply.language);
      const spokenText = reply.speech_text || prepareSpeechText(reply.text, replyLang);
      const voiceGender = reply.persona_gender || gender || "neutral";
      const voicePersona = reply.persona || (request.person_id ? "person" : "guide");
      const personaBadge = reply.persona_name && (reply.status === "answer" || reply.status === "greeting" || reply.status === "insufficient")
        ? `<div class="meta">${voicePersona === "person" ? (currentLang === "ar" ? "يتحدث بصوت " : "Speaking as ") : ""}${esc(reply.persona_name)}</div>` : "";
      const canSpeak = reply.status !== "blocked" && Boolean(spokenText);
      output.innerHTML = `${personaBadge}<p dir="auto" lang="${replyLang === "ar" ? "ar" : "en"}">${esc(reply.text)}</p>
        ${canSpeak ? `<button class="btn small ghost" type="button" data-speak>${esc(t("guide_play"))}</button>` : ""}
        ${citations.length ? `<details><summary>${esc(t("guide_sources"))}</summary><ul>${citations.map((ref) => {
          const links = (ref.sources || []).map(safeUrl).filter(Boolean);
          return `<li><b>${esc(ref.title)}</b><blockquote>${esc(ref.quote)}</blockquote>
            ${links.map((url, i) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${currentLang === "ar" ? `المصدر ${i + 1}` : `Source ${i + 1}`}</a>`).join(" · ")}</li>`;
        }).join("")}</ul></details>` : ""}`;
      if (canSpeak) {
        const play = async () => {
          unlockAudio();
          if (talker) return talker.speak(spokenText, replyLang, voiceGender, voicePersona);
          stopActiveAudio();
          try {
            const audio = await fetchNeuralAudio(spokenText, replyLang, voiceGender, voicePersona);
            if (page !== activePage) { URL.revokeObjectURL(audio._blobUrl); return; }
            activeAudio = audio;
            audio.onplay = () => window.UdjatSound?.setDucked(true);
            audio.onerror = audio.onended = stopActiveAudio;
            await audio.play();
            return;
          } catch { /* fall back to browser speech */ }
          if (!hasSpeech() || (replyLang === "ar" && !hasArabicVoice())) {
            const btn = output.querySelector("[data-speak]");
            if (btn && !output.querySelector("[data-voice-note]")) btn.insertAdjacentHTML("afterend", `<p class="meta" data-voice-note>${esc(voiceUnavailableText(replyLang))}</p>`);
            return;
          }
          const pieces = speechPieces(spokenText);
          pieces.forEach((piece, index) => {
            const utterance = new SpeechSynthesisUtterance(piece);
            configureUtterance(utterance, piece, replyLang, voiceGender);
            utterance.onstart = () => window.UdjatSound?.setDucked(true);
            utterance.onerror = () => window.UdjatSound?.setDucked(false);
            if (index === pieces.length - 1) utterance.onend = utterance.onerror;
            window.speechSynthesis.speak(utterance);
          });
        };
        output.querySelector("[data-speak]").onclick = play;
      }
    } catch (error) {
      if (page === activePage) output.innerHTML = errorBox(error);
    } finally {
      submit.disabled = false;
    }
  };
  page.cleanups.push(stopActiveAudio);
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
        if (await copyText(text)) e.target.textContent = "Copied";
        else document.getElementById("fc-sql").select();
      };
    } catch (error) {
      progress.textContent = "";
      result.innerHTML = errorBox(error);
      event.target.disabled = false;
    }
  };
}

function pageCredits() {
  const isAr = currentLang === "ar";
  $app.innerHTML = `<header class="page-head"><h1>${esc(t("credits_h1"))}</h1>
    <p>${isAr ? "تُظهر كل صفحة ملف على ويكيميديا كومنز اسم المصور والترخيص المعتمد. وبعض صور المقتنيات مختارة من مقالات ويكيبيديا المقابلة." : "Each Wikimedia Commons file page lists its photographer and licence. Some collection images are selected from the corresponding Wikipedia article."}</p></header>
    <ul class="credits-list">${Object.entries(photos).map(([name, photo]) =>
      `<li><a href="${esc(photo.source)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>${photo.credit ? ` · ${isAr ? "تصوير" : "Photo"}: ${esc(photo.credit)}` : ""}${photo.license ? ` (${esc(photo.license)})` : ""}</li>`).join("")}</ul>`;
}

function pagePrivacy() {
  const isAr = currentLang === "ar";
  $app.innerHTML = isAr
    ? `<header class="page-head">
        <h1>سياسة الخصوصية وحقوق الملكية الفكرية</h1>
        <p>كيفية التعامل مع الصور والمحتوى التاريخي وبيانات المتصفح في منصة أوجات (Udjat).</p>
      </header>
      <div class="policy-grid">
        <article class="panel policy-card">
          <h2>١. حقوق النشر والصور الفوتوغرافية</h2>
          <p>تُعرض صور المتاحف والقطع الأثرية والشخصيات التاريخية في هذا الموقع لأغراض تعليمية وتوثيقية غير تجارية فقط.</p>
          <ul>
            <li>تعتمد المنصة على صور منشورة عبر <strong>ويكيميديا كومنز (Wikimedia Commons)</strong> و<strong>ويكيبيديا</strong> بموجب تراخيص مشاع إبداعي مفتوحة (مثل CC BY وCC BY-SA) أو ضمن الملكية العامة (Public Domain).</li>
            <li>يظهر رابط المصدر الأصلي والترخيص أسفل كل صورة وعلى صفحة <a href="#/credits">مصادر الصور</a> التي توثّق المصوّر وشروط إعادة الاستخدام.</li>
            <li>لا يدّعي مشروع أوجات ملكية أي صورة أو مادة تاريخية محمية لطرف ثالث، وتبقى جميع الحقوق محفوظة لأصحابها الأصليين وفق تراخيصهم.</li>
          </ul>
        </article>
        <article class="panel policy-card">
          <h2>٢. الاستخدام المسموح وطلبات التصحيح أو الإزالة</h2>
          <ul>
            <li>عند إعادة استخدام أي صورة خارج المنصة، يجب الالتزام بشروط الترخيص الأصلي على صفحة ويكيميديا كومنز (مثل ذكر اسم المؤلف والترخيص بالمثل).</li>
            <li>إذا كنت صاحب حق نشر وترى أن صورة أو نصاً معروضاً يحتاج لتحديث الإسناد أو التعديل أو الإزالة الفورية، يُرجى فتح بلاغ عبر <a href="https://github.com/HassanG04/depi_museum/issues" target="_blank" rel="noopener noreferrer">صفحة المشروع على GitHub</a> مع رابط المادة واسم الصفحة ليتم التعامل معه فوراً.</li>
          </ul>
        </article>
        <article class="panel policy-card">
          <h2>٣. الخصوصية والتخزين المحلي والميزات الصوتية</h2>
          <ul>
            <li><strong>حسابات اختيارية وبدون تتبع إعلاني:</strong> إنشاء الحساب اختياري لحفظ قوائم رحلاتك وتخصيص المسارات؛ تبقى رموز الجلسة داخل متصفحك فقط ولا تُستخدم أي ملفات تعريف أو تحليلات تتبع إعلانية.</li>
            <li><strong>التخزين المحلي:</strong> يحفظ المتصفح فقط تفضيلاتك في <code>localStorage</code> مثل المظهر (<code>udjat-theme</code>) واللغة (<code>udjat-lang</code>).</li>
            <li><strong>تحريك الصور:</strong> يعمل رصد ملامح التماثيل والصور محلياً داخل متصفحك (MediaPipe FaceMesh) دون استخدام الكاميرا أو جمع أي بيانات حيوية للزوار.</li>
            <li><strong>اسأل أوجات:</strong> تُعالج الأسئلة محلياً عبر مرشد القواعد والبحث أولاً، وتخضع لمرشح أمان قبل المعالجة؛ وعند تفعيل رمز <code>HF_TOKEN</code> تُرسل مقتطفات الاستعلام عبر واجهة Hugging Face لصياغة الإجابة فقط.</li>
            <li><strong>مزوّدو الخدمة الخارجيون:</strong> تعتمد الخرائط والخطوط وأسعار الصرف على Esri وOpenStreetMap وGoogle Fonts وExchangeRate-API وفق سياسات الخصوصية الخاصة بكل مزود.</li>
          </ul>
        </article>
      </div>`
    : `<header class="page-head">
        <h1>Privacy &amp; Copyright Policy</h1>
        <p>How Udjat handles museum photography, copyrighted material, open licences, and visitor privacy.</p>
      </header>
      <div class="policy-grid">
        <article class="panel policy-card">
          <h2>1. Copyrighted Material &amp; Photographs</h2>
          <p>Photographs of Egyptian museums, temples, artifacts, and historical figures on Udjat are presented strictly for non-commercial educational and cultural guidance.</p>
          <ul>
            <li>Visual media is sourced from <strong>Wikimedia Commons</strong> and <strong>Wikipedia</strong> under open Creative Commons licences (such as CC BY and CC BY-SA) or public domain dedications.</li>
            <li>Every item retains its source link and licence note on its detail card and in the <a href="#/credits">Photo credits</a> directory documenting photographer attribution.</li>
            <li>Udjat does not claim copyright ownership over third-party photographs or historical texts; original rights remain with the credited creators and institutions.</li>
          </ul>
        </article>
        <article class="panel policy-card">
          <h2>2. Attribution, Reuse &amp; Takedown Requests</h2>
          <ul>
            <li>Before reusing or redistributing any photograph outside Udjat, visitors must inspect and follow the licence terms (attribution / ShareAlike) listed on its linked Wikimedia Commons file page.</li>
            <li>If you are a rights holder or institution and believe any photograph, caption, or citation requires updated attribution or removal, please open a notice on the <a href="https://github.com/HassanG04/depi_museum/issues" target="_blank" rel="noopener noreferrer">Udjat GitHub repository issues page</a> with the exact URL and item name for prompt review and removal.</li>
          </ul>
        </article>
        <article class="panel policy-card">
          <h2>3. Visitor Privacy, Camera &amp; Browser Storage</h2>
          <ul>
            <li><strong>Optional accounts &amp; zero ad tracking:</strong> Creating a traveler account is optional for saved trip playlists and personalized itineraries; bearer tokens stay in your browser and zero third-party advertising trackers are used.</li>
            <li><strong>Local preferences:</strong> Only lightweight UI settings (<code>udjat-theme</code>, <code>udjat-lang</code>, and optional avatar cache metadata) are saved locally in your browser's <code>localStorage</code>.</li>
            <li><strong>Portrait lip-sync &amp; face mesh:</strong> Landmark detection runs purely in-browser against curated static artwork images—it never opens your camera or processes visitor biometrics.</li>
            <li><strong>Ask Udjat &amp; AI routing:</strong> Questions are safety-checked and answered primarily against the local museum catalog; when an optional <code>HF_TOKEN</code> is configured on the server, queries may be formatted via the Hugging Face Inference Router.</li>
            <li><strong>External map &amp; media providers:</strong> Map tiles (Esri / OpenStreetMap), typography (Google Fonts), and exchange rates (ExchangeRate-API) follow their respective service policies.</li>
          </ul>
        </article>
      </div>`;
}

/* ================================================================ accounts, playlists & admin analytics */
function wireMuseumSignals(page, museumId, isAr) {
  const wrap = document.getElementById("museum-signals");
  const note = document.getElementById("sig-note");
  if (!wrap) return;
  const session = getSession();
  const uuids = {};
  if (session?.access_token) {
    sendHistorySignal(museumId, "view").catch(() => {});
    api("/me/history?limit=100", { auth: true }).then((rows) => {
      if (page !== activePage || !Array.isArray(rows)) return;
      const seen = new Set(rows.filter((r) => r.museum_id === museumId).map((r) => r.action));
      wrap.querySelectorAll("[data-sig]").forEach((btn) => btn.classList.toggle("on", seen.has(btn.dataset.sig)));
    }).catch(() => {});
  }
  wrap.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-sig]");
    if (!btn) return;
    const act = btn.dataset.sig;
    if (!getSession()?.access_token) {
      if (note) {
        note.hidden = false;
        note.innerHTML = isAr
          ? `<a href="#/login?next=${encodeURIComponent(`museum/${museumId}`)}">سجّل الدخول أولاً</a> لحفظ إعجابك وتخصيص رحلاتك.`
          : `<a href="#/login?next=${encodeURIComponent(`museum/${museumId}`)}">Sign in</a> to save likes, wishlists &amp; personalize trips.`;
      }
      return;
    }
    btn.disabled = true;
    uuids[act] ||= newUuid();
    try {
      await sendHistorySignal(museumId, act, uuids[act]);
      if (page !== activePage) return;
      btn.classList.add("on");
      if (note) {
        note.hidden = false;
        note.textContent = ({
          like: isAr ? "تمت إضافة إعجابك إلى سجل اهتماماتك." : "Saved Like to your travel history.",
          wishlist: isAr ? "تمت الإضافة لقائمة رغباتك." : "Added to your trip wishlist.",
          visit: isAr ? "تم تسجيل زيارتك بنجاح." : "Marked as visited in your history.",
        })[act] || "";
      }
    } catch (err) {
      if (err.status !== 409) delete uuids[act];
      if (note) { note.hidden = false; note.textContent = err.message || "Could not record signal."; }
    } finally {
      btn.disabled = false;
    }
  });
}

function safeNextHash(raw, user) {
  const clean = String(raw || "").replace(/^#?\/?/, "");
  if (!clean) return user?.role === "admin" ? "#/admin" : "#/account";
  if (clean.startsWith("admin") && user?.role !== "admin") return "#/account";
  if (/^[a-z0-9_/-]+(?:\?.*)?$/i.test(clean)) return `#/${clean}`;
  return "#/account";
}

async function pageAuth(page, mode = "login", params = new URLSearchParams()) {
  const isAr = currentLang === "ar";
  const existing = getSession();
  const nextParam = params.get("next") || "";
  if (existing?.user) {
    location.hash = safeNextHash(nextParam, existing.user);
    return;
  }
  let tab = mode === "register" ? "register" : "login";
  $app.innerHTML = `
    <header class="page-head">
      <h1>${isAr ? "حسابي في أوجات" : "Udjat Traveler Account"}</h1>
      <p>${isAr ? "سجّل دخولك أو أنشئ حساباً جديداً للحصول على خطط سفر مخصصة لك، أو لفتح لوحة تحكم المشرف." : "Sign in or create an account for personalized trip playlists, saved itineraries, or admin analytics access."}</p>
    </header>
    <div class="auth-shell">
      <section class="panel auth-card">
        <div class="auth-tabs" role="tablist">
          <button type="button" class="auth-tab${tab === "login" ? " on" : ""}" data-auth-tab="login" role="tab" aria-selected="${tab === "login"}">${isAr ? "تسجيل الدخول" : "Sign in"}</button>
          <button type="button" class="auth-tab${tab === "register" ? " on" : ""}" data-auth-tab="register" role="tab" aria-selected="${tab === "register"}">${isAr ? "إنشاء حساب" : "Create account"}</button>
        </div>

        <form id="login-form" class="auth-form" ${tab === "login" ? "" : "hidden"}>
          <label for="login-id">${isAr ? "اسم المستخدم أو البريد الإلكتروني" : "Username or email"}</label>
          <input id="login-id" type="text" autocomplete="username" required maxlength="254" placeholder="${isAr ? "traveler أو name@example.com" : "traveler or you@example.com"}">
          <label for="login-pass">${isAr ? "كلمة المرور" : "Password"}</label>
          <div class="pass-wrap">
            <input id="login-pass" type="password" autocomplete="current-password" required minlength="1" maxlength="128">
            <button type="button" class="pass-eye" data-toggle-pass="login-pass">${isAr ? "إظهار" : "Show"}</button>
          </div>
          <p class="auth-err" id="login-err" hidden role="alert"></p>
          <button class="btn wide" type="submit" id="login-submit">${isAr ? "تسجيل الدخول" : "Sign in"}</button>
        </form>

        <form id="reg-form" class="auth-form" ${tab === "register" ? "" : "hidden"}>
          <div class="row2">
            <div>
              <label for="reg-fname">${isAr ? "الاسم الأول" : "First name"}</label>
              <input id="reg-fname" type="text" autocomplete="given-name" required minlength="1" maxlength="80">
            </div>
            <div>
              <label for="reg-lname">${isAr ? "اسم العائلة" : "Last name"}</label>
              <input id="reg-lname" type="text" autocomplete="family-name" required minlength="1" maxlength="80">
            </div>
          </div>
          <label for="reg-user">${isAr ? "اسم المستخدم" : "Username"}</label>
          <input id="reg-user" type="text" autocomplete="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9_.\\-]+" placeholder="explorer_egypt">
          <span class="meta auth-hint">${isAr ? "٣ إلى ٣٢ حرفاً (أحرف إنجليزية وأرقام و _ . -)" : "3–32 characters using letters, numbers, _ . -"}</span>
          <label for="reg-email">${isAr ? "البريد الإلكتروني" : "Email"}</label>
          <input id="reg-email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com">
          <label for="reg-pass">${isAr ? "كلمة المرور" : "Password"}</label>
          <div class="pass-wrap">
            <input id="reg-pass" type="password" autocomplete="new-password" required minlength="12" maxlength="128">
            <button type="button" class="pass-eye" data-toggle-pass="reg-pass">${isAr ? "إظهار" : "Show"}</button>
          </div>
          <span class="meta auth-hint" id="reg-pass-hint">${isAr ? "١٢ حرفاً على الأقل" : "At least 12 characters required (0/12)"}</span>
          <label for="reg-pass2">${isAr ? "تأكيد كلمة المرور" : "Confirm password"}</label>
          <input id="reg-pass2" type="password" autocomplete="new-password" required minlength="12" maxlength="128">
          <p class="auth-err" id="reg-err" hidden role="alert"></p>
          <button class="btn wide" type="submit" id="reg-submit">${isAr ? "إنشاء الحساب والمتابعة" : "Create account & continue"}</button>
        </form>
      </section>

      <aside class="panel auth-info">
        <span class="kicker">${isAr ? "مزايا الحساب" : "Traveler playlists & intelligence"}</span>
        <h2>${isAr ? "رحلات مصممة لذوقك — وتحليلات فورية للمشرفين" : "Your Egypt trips, remembered — plus Admin Power BI"}</h2>
        <ul>
          <li><strong>${isAr ? "قوائم سفر مخصصة:" : "Spotify-style trip playlists:"}</strong> ${isAr ? "احفظ تفضيلاتك وإعجاباتك بالمتاحف لتوليد خطط يومية تناسب اهتماماتك." : "Like or wishlist destinations and select favorite cities/themes to tailor recommendations."}</li>
          <li><strong>${isAr ? "حفظ الخطط:" : "Save itineraries:"}</strong> ${isAr ? "احتفظ ببرامج رحلاتك الكاملة وروابط الحجز في صفحة رحلاتي." : "Bookmark multi-day itineraries and reopen hotel & ticket booking links anytime."}</li>
          <li><strong>${isAr ? "لوحة تحكم المشرف:" : "Admin Analytics & Power BI:"}</strong> ${isAr ? "يمكن لحسابات المشرفين (role=admin) فتح لوحة التنبؤ ونموذج الذكاء الاصطناعي وتقرير Power BI ذي الصفحات الثلاث." : "Admin accounts unlock the forecasting model trainer, demand likelihood rankings, CSV exports, and 3-page Power BI insights."}</li>
        </ul>
      </aside>
    </div>`;

  const switchTab = (next) => {
    tab = next;
    $app.querySelectorAll("[data-auth-tab]").forEach((b) => {
      const on = b.dataset.authTab === next;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });
    document.getElementById("login-form").hidden = next !== "login";
    document.getElementById("reg-form").hidden = next !== "register";
  };
  $app.querySelectorAll("[data-auth-tab]").forEach((b) => { b.onclick = () => switchTab(b.dataset.authTab); });
  $app.querySelectorAll("[data-toggle-pass]").forEach((btn) => {
    btn.onclick = () => {
      const inp = document.getElementById(btn.dataset.togglePass);
      if (!inp) return;
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.textContent = show ? (isAr ? "إخفاء" : "Hide") : (isAr ? "إظهار" : "Show");
    };
  });

  const regPass = document.getElementById("reg-pass");
  const regPassHint = document.getElementById("reg-pass-hint");
  if (regPass && regPassHint) {
    regPass.oninput = () => {
      const n = regPass.value.length;
      regPassHint.textContent = isAr
        ? `${n}/١٢ حرفاً — ${n >= 12 ? "طول كلمة المرور مناسب ✓" : "مطلوب ١٢ حرفاً على الأقل"}`
        : `${n}/12 characters — ${n >= 12 ? "Minimum length met ✓" : "At least 12 characters required"}`;
    };
  }

  document.getElementById("login-form").onsubmit = async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("login-err");
    const btn = document.getElementById("login-submit");
    errEl.hidden = true;
    btn.disabled = true;
    try {
      const payload = await fetchApi("/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: document.getElementById("login-id").value.trim(),
          password: document.getElementById("login-pass").value,
        }),
      });
      if (page !== activePage) return;
      setSession(payload);
      location.hash = safeNextHash(nextParam, payload.user);
    } catch (err) {
      errEl.hidden = false;
      errEl.textContent = err.message || (isAr ? "فشل تسجيل الدخول." : "Invalid username, email, or password.");
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById("reg-form").onsubmit = async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("reg-err");
    const btn = document.getElementById("reg-submit");
    errEl.hidden = true;
    const p1 = document.getElementById("reg-pass").value;
    const p2 = document.getElementById("reg-pass2").value;
    if (p1 !== p2) {
      errEl.hidden = false;
      errEl.textContent = isAr ? "كلمتا المرور غير متطابقتين." : "Passwords do not match.";
      return;
    }
    btn.disabled = true;
    const username = document.getElementById("reg-user").value.trim();
    const fname = document.getElementById("reg-fname").value.trim();
    const lname = document.getElementById("reg-lname").value.trim();
    const email = document.getElementById("reg-email").value.trim();
    try {
      await fetchApi("/auth/register", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, fname, lname, email, password: p1 }),
      });
      const session = await fetchApi("/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: username, password: p1 }),
      });
      if (page !== activePage) return;
      setSession(session);
      location.hash = safeNextHash(nextParam, session.user);
    } catch (err) {
      errEl.hidden = false;
      errEl.textContent = err.message || (isAr ? "تعذّر إنشاء الحساب." : "Registration failed.");
    } finally {
      btn.disabled = false;
    }
  };
}

/* The profile page talks to the accounts database, which can be slow to wake up.
   So it opens straight away: anything that has not arrived within 3.5 seconds uses what we already know
   (the signed-in user, last visit's answers, or an empty placeholder), and the page quietly refreshes once
   when the rest arrives. Answers are kept per user, so a second visit opens instantly. */
const accountCache = {};
const ACCOUNT_WAIT_MS = 3500;
async function pageAccount(page, refreshed = false) {
  const isAr = currentLang === "ar";
  const session = getSession();
  if (!session?.access_token) {
    $app.innerHTML = `<header class="page-head"><h1>${esc(t("nav_account"))}</h1><p>${isAr ? "سجّل الدخول لعرض اهتماماتك ورحلاتك المحفوظة وتوصياتك." : "Sign in to manage your travel interests, history, and saved trip playlists."}</p></header>
      <div class="panel"><a class="btn" href="#/login?next=account">${esc(t("nav_login"))}</a></div>`;
    return;
  }
  if (!refreshed) $app.innerHTML = loading(isAr ? "جاري تحميل حسابك" : "Loading your travel profile");
  const known = accountCache[session.user?.user_id || "me"] ||= {};
  const late = [];
  const WAIT = Symbol("wait");
  const want = [
    ["me", () => api("/me", { auth: true }), session.user || {}],
    ["options", () => api("/preferences/options"), { cities: [], interests: [] }],
    ["prefs", () => api("/me/preferences", { auth: true }), { cities: [], interests: [] }],
    ["recs", () => api("/me/recommendations", { auth: true }), { destinations: [], source: "", score_meaning: "" }],
    ["trips", () => api("/me/trips", { auth: true }), []],
    ["hist", () => api("/me/history?limit=25", { auth: true }), []],
    ["museums", () => api("/museums"), []],
  ];
  let me, options, prefs, recs, trips, hist, museums;
  try {
    [me, options, prefs, recs, trips, hist, museums] = await Promise.all(want.map(([key, load, fallback]) => {
      const live = load().then((v) => { known[key] = v; return v; });
      const has = Object.hasOwn(known, key);
      const timer = new Promise((res) => setTimeout(() => res(WAIT), refreshed || has ? 0 : ACCOUNT_WAIT_MS));
      const safe = live.catch((e) => { if (e?.status === 401) throw e; return has ? known[key] : fallback; });   // one failing part never blocks the page
      return Promise.race([safe, timer]).then((v) => {
        if (v !== WAIT) return v;
        late.push(live.catch((e) => { if (e?.status === 401) clearSession(); }));
        return has ? known[key] : fallback;
      });
    }));
  } catch (err) {
    if (page !== activePage) return;
    if (err.status === 401) {
      $app.innerHTML = `<header class="page-head"><h1>${esc(t("nav_account"))}</h1><p>${isAr ? "انتهت الجلسة — سجّل الدخول للمتابعة." : "Your session expired. Sign in again to continue."}</p></header>
        <div class="panel"><a class="btn" href="#/login?next=account">${esc(t("nav_login"))}</a></div>`;
      return;
    }
    throw err;
  }
  if (page !== activePage) return;
  // whatever was still on its way: refresh the page once with it
  if (late.length && !refreshed) Promise.allSettled(late).then(() => { if (page === activePage && getSession()) pageAccount(page, true).catch(() => {}); });
  me = me && me.username ? me : (session.user || me);
  const current = getSession();
  if (current && me?.username) {
    try { localStorage.setItem(AUTH_KEY, JSON.stringify({ ...current, user: me })); } catch { /* optional */ }
    syncAuthUI();
  }
  const byMuseum = Object.fromEntries(museums.map((m) => [m.museum_id, m]));
  const selectedCities = new Set(prefs.cities || []);
  const selectedInterests = new Set(prefs.interests || []);
  const srcMap = {
    learned_history: isAr ? "نموذج الذكاء الاصطناعي + السجل" : "AI Interest Model + History",
    history: isAr ? "مخصص من تفاعلاتك" : "Recent History",
    preferences: isAr ? "مخصص من اهتماماتك" : "Saved Preferences",
    catalog: isAr ? "ترتيب الدليل العام" : "Catalog Default",
  };
  const fmtTime = (ts) => {
    if (!ts) return "—";
    try { return new Date(Number(ts) * 1000).toLocaleDateString(isAr ? "ar-EG" : undefined, { dateStyle: "medium" }); }
    catch { return "—"; }
  };

  $app.innerHTML = `
    <header class="page-head account-head">
      <div>
        <span class="role-badge ${me.role === "admin" ? "admin" : ""}">${esc(me.role === "admin" ? (isAr ? "مشرف النظام" : "Admin") : (isAr ? "مسافر" : "Traveler"))}</span>
        <h1>${esc(`${me.fname} ${me.lname}`)}</h1>
        <p class="meta">@${esc(me.username)} · ${esc(me.email)}</p>
      </div>
      <div class="account-head-actions">
        ${me.role === "admin" ? `<a class="btn" href="#/admin">${isAr ? "لوحة تحكم المشرف و Power BI →" : "Open Admin Analytics & Power BI →"}</a>` : ""}
        <a class="btn ghost" href="#/planner">${esc(t("nav_planner"))}</a>
        <button class="btn ghost" id="logout-btn" type="button">${isAr ? "تسجيل الخروج" : "Sign out"}</button>
      </div>
    </header>

    <div class="account-grid">
      <section class="panel" id="account-prefs">
        <h2>${isAr ? "مدني واهتماماتي المفضلة" : "My Preferred Cities & Themes"}</h2>
        <p class="meta">${isAr ? "اختر المدن والموضوعات لتخصيص باقات السفر فوراً." : "Pick cities and themes to tailor recommendations and trip packages immediately."}</p>
        <h3>${isAr ? "المدن" : "Cities"}</h3>
        <div class="pref-chips" id="pref-cities">
          ${(options.cities || []).map((c) => `<button type="button" class="chip${selectedCities.has(c) ? " on" : ""}" data-city="${esc(c)}">${esc(cityLabel(c))}</button>`).join("")}
        </div>
        <h3 style="margin-top:1rem">${isAr ? "الاهتمامات" : "Heritage Themes"}</h3>
        <div class="pref-chips" id="pref-interests">
          ${(options.interests || []).map((tName) => `<button type="button" class="chip${selectedInterests.has(tName) ? " on" : ""}" data-interest="${esc(tName)}">${esc(tName)}</button>`).join("")}
        </div>
        <div class="pref-actions">
          <button type="button" class="btn small" id="save-prefs-btn">${isAr ? "حفظ الاهتمامات" : "Save interests"}</button>
          <span class="meta" id="prefs-status"></span>
        </div>
      </section>

      <section class="panel">
        <div class="section-row">
          <h2>${isAr ? "رحلاتي المحفوظة (قوائم السفر)" : "My Saved Trip Playlists"}</h2>
          <a class="btn small ghost" href="#/planner">+ ${isAr ? "خطة جديدة" : "Plan another"}</a>
        </div>
        <div id="saved-trips-list">
          ${trips.length ? trips.map((tr) => `
            <article class="saved-trip-row" data-trip-row="${esc(tr.trip_id)}">
              <div>
                <strong>${esc(tr.title)}</strong>
                <span class="meta">${esc(fmtTime(tr.created_at))}</span>
              </div>
              <div class="saved-trip-acts">
                <button type="button" class="btn small" data-open-trip="${esc(tr.trip_id)}">${isAr ? "عرض الخطة" : "Open itinerary"}</button>
                <button type="button" class="btn small ghost" data-replan-trip="${esc(tr.trip_id)}">↺ ${isAr ? "عدّل وأعد التخطيط" : "Edit and replan"}</button>
                <button type="button" class="btn small ghost" data-del-trip="${esc(tr.trip_id)}">${isAr ? "حذف" : "Delete"}</button>
              </div>
            </article>`).join("")
            : `<p class="meta">${isAr ? "لم تحفظ أي رحلات بعد. افتح المخطط واختر باقة ثم اضغط حفظ في رحلاتي." : "No saved trips yet. Build a plan in the Trip Planner and click Save to my trips."}</p>`}
        </div>
        <div id="saved-trip-preview" class="saved-trip-preview" hidden></div>
      </section>
    </div>

    <section class="panel" style="margin-top:1.5rem">
      <div class="section-row">
        <div>
          <h2>${isAr ? "توصيات السفر المخصصة لك" : "Personalized Destination Playlist"}</h2>
          <p class="meta">${esc(recs.score_meaning || "")}</p>
        </div>
        <span class="pkg-badge">${esc(srcMap[recs.source] || recs.source)}</span>
      </div>
      <div class="rec-grid" id="rec-grid">
        ${(recs.destinations || []).slice(0, 9).map((d, idx) => {
          const sharePct = d.interest_share != null ? Math.round(Number(d.interest_share) * 1000) / 10 : null;
          return `<article class="rec-card">
            <div class="rec-top">
              <span class="rec-rank">#${idx + 1}</span>
              ${d.previously_visited ? `<span class="rec-visited">${isAr ? "زرته سابقاً" : "Visited"}</span>` : ""}
              ${sharePct != null ? `<span class="rec-share">${sharePct}%</span>` : ""}
            </div>
            <h3><a href="#/museum/${encodeURIComponent(d.museum_id)}">${esc(d.museum_name)}</a></h3>
            <p class="meta">${esc(cityLabel(d.city))} · ${esc(d.interest)}</p>
            ${sharePct != null ? `<div class="share-bar"><span style="width:${Math.min(100, sharePct * 2.5)}%"></span></div>` : ""}
            <ul class="rec-reasons">${(d.reasons || []).slice(0, 2).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
            <div class="rec-actions">
              <a class="btn small" href="#/planner?museum=${encodeURIComponent(d.museum_id)}">${isAr ? "خطط إلى هنا" : "Plan trip"}</a>
              <a class="btn small ghost" href="#/museum/${encodeURIComponent(d.museum_id)}">${isAr ? "المتحف" : "Details"}</a>
            </div>
          </article>`;
        }).join("")}
      </div>
    </section>

    <section class="panel" style="margin-top:1.5rem">
      <h2>${isAr ? "سجل نشاطك الأخير" : "Recent Museum Activity"}</h2>
      ${hist.length ? `<ul class="hist-list">${hist.map((h) => {
        const mName = byMuseum[h.museum_id]?.museum_name || h.museum_id;
        return `<li><span class="hist-act">${esc(h.action)}</span><a href="#/museum/${encodeURIComponent(h.museum_id)}">${esc(mName)}</a><span class="meta">${esc(fmtTime(h.occurred_at))}</span></li>`;
      }).join("")}</ul>` : `<p class="meta">${isAr ? "لا توجد تفاعلات مسجلة بعد — تصفح أي متحف واضغط إعجاب أو قائمة الرغبات." : "No recorded signals yet — open any museum page and tap Like, Wishlist, or Visited."}</p>`}
    </section>`;

  document.getElementById("logout-btn").onclick = async () => {
    try { await fetchApi("/auth/logout", { method: "POST", auth: true }); } catch { /* clear locally regardless */ }
    clearSession();
    location.hash = "#/";
  };
  document.querySelectorAll("#pref-cities .chip, #pref-interests .chip").forEach((c) => {
    c.onclick = () => c.classList.toggle("on");
  });
  document.getElementById("save-prefs-btn").onclick = async () => {
    const cities = [...document.querySelectorAll("#pref-cities .chip.on")].map((c) => c.dataset.city);
    const interests = [...document.querySelectorAll("#pref-interests .chip.on")].map((c) => c.dataset.interest);
    const status = document.getElementById("prefs-status");
    const btn = document.getElementById("save-prefs-btn");
    btn.disabled = true;
    status.textContent = isAr ? "جاري الحفظ…" : "Saving…";
    try {
      await fetchApi("/me/preferences", {
        method: "PUT", auth: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cities, interests }),
      });
      if (page !== activePage) return;
      status.textContent = isAr ? "تم الحفظ ✓" : "Saved ✓ — refreshing playlist…";
      setTimeout(() => { if (page === activePage) router(); }, 350);
    } catch (err) {
      status.textContent = err.message || "Error saving preferences.";
    } finally {
      btn.disabled = false;
    }
  };

  let previewMap = null;
  page.cleanups.push(() => previewMap?.remove());
  const tripsBox = document.getElementById("saved-trips-list");
  const previewEl = document.getElementById("saved-trip-preview");
  tripsBox.onclick = async (e) => {
    const replanBtn = e.target.closest("[data-replan-trip]");
    if (replanBtn) {                       // open the planner with this trip's answers filled in
      replanBtn.disabled = true;
      try {
        const saved = await fetchApi(`/me/trips/${encodeURIComponent(replanBtn.dataset.replanTrip)}`, { auth: true });
        const r = saved.request || {};
        const q = new URLSearchParams();
        if (r.budget) q.set("budget", r.budget);
        if (r.currency) q.set("currency", r.currency);
        if (r.days) q.set("days", r.days);
        if (r.travelers) q.set("travelers", r.travelers);
        if (r.museum_ids?.length) q.set("museums", r.museum_ids.join(","));
        if (r.notes) q.set("notes", r.notes);
        location.hash = `#/planner?${q}`;
      } catch (err) {
        replanBtn.disabled = false;
        previewEl.hidden = false;
        previewEl.innerHTML = errorBox(err);
      }
      return;
    }
    const openBtn = e.target.closest("[data-open-trip]");
    if (openBtn) {
      const id = openBtn.dataset.openTrip;
      previewEl.dataset.tripId = id;
      previewEl.hidden = false;
      previewEl.innerHTML = loading();
      try {
        const saved = await fetchApi(`/me/trips/${encodeURIComponent(id)}`, { auth: true });
        if (page !== activePage || previewEl.dataset.tripId !== id) return;
        previewMap?.remove();
        previewEl.innerHTML = `<div class="pkg-detail">${renderPlan({ ...saved.plan, title: saved.title }, saved.request || {}, { readonlySaved: true })}</div>`;
        previewMap = wirePlan(previewEl, { ...saved.plan, title: saved.title }, saved.request || { museum_ids: [] }, museums);
        previewEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } catch (err) {
        if (previewEl.dataset.tripId === id) previewEl.innerHTML = errorBox(err);
      }
      return;
    }
    const delBtn = e.target.closest("[data-del-trip]");
    if (delBtn) {
      const id = delBtn.dataset.delTrip;
      delBtn.disabled = true;
      try {
        await fetchApi(`/me/trips/${encodeURIComponent(id)}`, { method: "DELETE", auth: true });
        if (page !== activePage) return;
        delBtn.closest("[data-trip-row]")?.remove();
        if (previewEl.dataset.tripId === id) {
          previewMap?.remove();
          previewMap = null;
          delete previewEl.dataset.tripId;
          previewEl.hidden = true;
          previewEl.replaceChildren();
        }
        if (!tripsBox.querySelector("[data-trip-row]")) {
          tripsBox.innerHTML = `<p class="meta">${isAr ? "لا توجد رحلات محفوظة." : "No saved trips left."}</p>`;
        }
      } catch (err) {
        delBtn.disabled = false;
        previewEl.hidden = false;
        previewEl.innerHTML = errorBox(err);
      }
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
async function router() {
  if (activePage) {
    activePage.controller.abort();
    activePage.cleanups.forEach((cleanup) => cleanup());
  }
  const page = { controller: new AbortController(), cleanups: [] };
  activePage = page;
  document.body.classList.remove("menu-open");
  document.querySelector(".menu-btn").setAttribute("aria-expanded", "false");
  try {
    const [path, qs] = (location.hash.slice(1) || "/").split("?");
    const params = new URLSearchParams(qs || "");
    const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
    const [section = "home", id] = parts;
    document.querySelectorAll("[data-nav]").forEach((a) => {
      const nav = a.dataset.nav;
      const on = nav === section || ({ museum: "museums", artifact: "artifacts", person: "people", hotel: "hotels", login: "account", register: "account" })[section] === nav;
      a.classList.toggle("active", on);
      on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
    });
    document.querySelector(".top-icon")?.classList.toggle("active", section === "weather");
    document.body.dataset.page = section;
    window.scrollTo(0, 0);
    $app.className = section === "home" ? "" : "container";
    if (section !== "login" && section !== "register") await ensureArabicData();
    if (page !== activePage) return;
    if (section === "home") await pageLanding(page);
    else if (section === "museums") await pageMuseums(page, params);
    else if (section === "museum" && id) await pageMuseum(page, id);
    else if (section === "artifacts") await pageArtifacts(page);
    else if (section === "artifact" && /^\d+$/.test(id || "")) await pageArtifact(page, id);
    else if (section === "people") await pagePeople(page);
    else if (section === "person" && /^\d+$/.test(id || "")) await pagePerson(page, id);
    else if (section === "hotels") await pageHotels(page);
    else if (section === "flights") await pageFlights(page, params);
    else if (section === "weather") await pageWeather(page);
    else if (section === "hotel" && id) await pageHotel(page, id);
    else if (section === "restaurant" && id) await pagePlace(page, "restaurant", id);
    else if (section === "attraction" && id) await pagePlace(page, "attraction", id);
    else if (section === "planner") await pagePlanner(page, params);
    else if (section === "login") await pageAuth(page, "login", params);
    else if (section === "register") await pageAuth(page, "register", params);
    else if (section === "account") await pageAccount(page);
    else if (section === "admin") await pageAdmin(page, params);
    else if (section === "guide") {
      $app.innerHTML = `<header class="page-head"><h1>${esc(t("guide_h1"))}</h1></header>
        ${guidePanel(t("guide_title"), t("guide_example"))}`;
      wireGuide(page);
    } else if (section === "credits") pageCredits();
    else if (section === "privacy") pagePrivacy();
    else if (section === "face-check") await pageFaceCheck(page);
    else $app.innerHTML = `<h1>${esc(t("not_found"))}</h1><a class="btn" href="#/">${esc(t("go_home"))}</a>`;
  } catch (error) {
    if (page !== activePage) return;
    $app.className = "container";
    $app.innerHTML = errorBox(error);
  }
}

document.querySelector(".skip").addEventListener("click", (event) => {
  event.preventDefault();
  $app.focus();
});
document.querySelector(".menu-btn").addEventListener("click", (event) => {
  event.currentTarget.setAttribute("aria-expanded", String(document.body.classList.toggle("menu-open")));
});
document.getElementById("lang-toggle")?.addEventListener("click", () => {
  currentLang = currentLang === "ar" ? "en" : "ar";
  try { localStorage.setItem(LANG_KEY, currentLang); } catch { /* storage is optional */ }
  applyLanguage();
  syncTopbarHeight();
  router();
});
window.addEventListener("hashchange", router);
window.addEventListener("resize", syncTopbarHeight, { passive: true });
window.addEventListener("scroll", () => document.body.classList.toggle("scrolled", window.scrollY > 10), { passive: true });
applyLanguage();
syncAuthUI();
syncTopbarHeight();
document.fonts?.ready?.then(syncTopbarHeight);
hydrateSession();
router();
