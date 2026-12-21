/* ============================================================================
   Daily News English — loader + UI (FREE section)
   ----------------------------------------------------------------------------
   One new set of 8-10 news items every day (2 per category): headline, short
   summary in clear English, 3-4 real media phrases with Arabic meanings.
   Data: data/news-YYYY-MM-DD.json (one file per day) + data/news-index.json
   listing available dates, newest first. The loader always shows the newest
   available day with its TRUE date — never an empty page, never a wrong date.
   Summaries are KALIMA's own original words; every story links its source.
   Uses the site's own helpers (App.el / App.esc / App.speak / App.stopAudio)
   and the same Arabic-first, big-clear-text rules as the rest of the site.
   ============================================================================ */
(function () {
  "use strict";

  var NEWS_DIR = "data/";
  var CATEGORIES = [
    { id: "economy",  ar: "اقتصاد", color: "#c9a227" },
    { id: "politics", ar: "سياسة",  color: "#6d28d9" },
    { id: "health",   ar: "صحة",    color: "#2e7d32" },
    { id: "sports",   ar: "رياضة",  color: "#dc2626" },
    { id: "social",   ar: "مجتمع",  color: "#0e7490" },
    { id: "science",  ar: "علوم",   color: "#7c3aed" }
  ];
  var MIN_ITEMS = 5; // never show a day with fewer (validator requires 8-10)

  var cache = {}; // iso date -> { date, items, dates }

  /* ---------- dates ---------- */
  function todayStr(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }
  function arDate(iso) {
    // "2026-12-11" -> "الجمعة 11 ديسمبر 2026" (Arabic, Australia/Sydney)
    try {
      return new Date(iso + "T12:00:00+11:00").toLocaleDateString("ar-EG-u-nu-latn", {
        weekday: "long", day: "numeric", month: "long", year: "numeric",
        timeZone: "Australia/Sydney"
      });
    } catch (e) { return iso; }
  }

  /* ---------- loading (newest available day wins — never an empty page) ---------- */
  function fetchJson(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status + " for " + url);
      return r.json();
    });
  }
  function loadByDates(dates) {
    // Try each date in order; first file that loads wins.
    var chain = Promise.reject();
    dates.forEach(function (iso) {
      chain = chain.catch(function () {
        if (cache[iso]) return cache[iso];
        return fetchJson(NEWS_DIR + "news-" + iso + ".json?v=4.99").then(function (items) {
          var day = { date: iso, items: items, dates: dates };
          cache[iso] = day;
          return day;
        });
      });
    });
    return chain.catch(function () {
      return { date: null, items: [], dates: dates };
    });
  }
  function loadNews() {
    return fetchJson(NEWS_DIR + "news-index.json?v=4.99")
      .then(function (idx) { return loadByDates(idx.dates || []); })
      .catch(function () {
        // No index (very first day, or index failed): try the last 7 days.
        var dates = [];
        for (var i = 0; i < 7; i++) {
          var d = new Date(); d.setDate(d.getDate() - i);
          dates.push(todayStr(d));
        }
        return loadByDates(dates);
      });
  }
  function loadDay(iso) {
    if (cache[iso]) return Promise.resolve(cache[iso]);
    return fetchJson(NEWS_DIR + "news-" + iso + ".json?v=4.99").then(function (items) {
      var day = { date: iso, items: items, dates: Object.keys(cache).sort().reverse() };
      cache[iso] = day;
      return day;
    });
  }

  /* ---------- validation (same rules as tools/validate_news.py) ---------- */
  function validateDay(day) {
    var problems = [];
    if (!day.items || day.items.length < MIN_ITEMS)
      problems.push("only " + (day.items || []).length + " items");
    var cats = {};
    (day.items || []).forEach(function (it) {
      cats[it.category] = (cats[it.category] || 0) + 1;
      ["id", "date", "category", "headlineEn", "summaryEn", "sourceName", "sourceCountry", "sourceUrl"].forEach(function (f) {
        if (!it[f]) problems.push(it.id + ": empty " + f);
      });
      if (!it.phrases || !it.phrases.length) problems.push(it.id + ": no phrases");
      (it.phrases || []).forEach(function (p) {
        if (!p.en || !p.ar || !p.note) problems.push(it.id + ": phrase missing en/ar/note");
      });
      if (it.sourceUrl && it.sourceUrl.indexOf("http") !== 0)
        problems.push(it.id + ": bad sourceUrl");
    });
    CATEGORIES.forEach(function (c) {
      if (!cats[c.id]) problems.push("no " + c.id + " item");
    });
    return problems;
  }

  /* ---------- UI: homepage card (top 3 headlines of the day) ---------- */
  // Called from vHome(); el is an empty container. Hides itself when no
  // news file is available, so the home page never shows a broken card.
  function renderHomeCard(el) {
    if (!el) return Promise.resolve();
    return loadNews().then(function (day) {
      if (!day.items.length) { el.style.display = "none"; return; }
      var esc = window.App ? App.esc : function (s) { return String(s == null ? "" : s); };
      var h = '<div class="card news-home-card"><h3>📰 أخبار اليوم | Daily News</h3>' +
        '<p class="muted">' + esc(arDate(day.date)) + '</p>';
      day.items.slice(0, 3).forEach(function (it) {
        var c = catOf(it.category);
        h += '<p><span style="color:' + c.color + '">●</span> ' +
          esc(it.headlineEn) + ' <span class="muted">(' + esc(it.categoryAr || "") + ')</span></p>';
      });
      h += '<p><a class="btn btn-gold" href="#/news">اقرأ أخبار اليوم ←</a></p></div>';
      el.innerHTML = h;
    }).catch(function () { el.style.display = "none"; });
  }

  function catOf(id) {
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === id) return CATEGORIES[i];
    }
    return { id: id, ar: id, color: "#888" };
  }

  /* ---------- UI: #/news page ---------- */
  // el: page container. iso: optional specific date to show (past days).
  function renderPage(el, iso) {
    if (window.App) App.stopAudio();
    el.innerHTML = '<div class="card center"><p>… جاري تحميل الأخبار</p></div>';
    var load = iso ? loadDay(iso).catch(function () { return loadNews(); }) : loadNews();
    return load.then(function (day) {
      if (window.App) App.stopAudio();
      el.innerHTML = "";
      if (!day.items.length || validateDay(day).length) {
        el.innerHTML = '<div class="card center"><h2>📰 أخبار اليوم</h2>' +
          '<p>لا توجد أخبار بعد اليوم — ارجع غداً صباحاً.</p></div>';
        return;
      }
      renderNews(el, day);
    }).catch(function () {
      el.innerHTML = '<div class="card center"><h2>📰 أخبار اليوم</h2>' +
        '<p>لا توجد أخبار بعد اليوم — ارجع غداً صباحاً.</p></div>';
    });
  }

  function renderNews(el, day) {
    var esc = window.App ? App.esc : function (s) { return String(s == null ? "" : s); };
    var filter = "all";
    var head = document.createElement("div");
    head.innerHTML = '<h2 class="section-title">📰 أخبار اليوم | Daily News</h2>' +
      '<p class="muted">' + esc(arDate(day.date)) +
      (day.date !== todayStr() ? ' — هذه أخبار ' + esc(arDate(day.date)) + ' (أحدث يوم متوفر)' : '') + '</p>' +
      '<p class="en-sub">Real world news, rewritten as English lessons — free every day.</p>';
    el.appendChild(head);

    var chips = document.createElement("div");
    chips.className = "tabs";
    var counts = { all: day.items.length };
    day.items.forEach(function (it) { counts[it.category] = (counts[it.category] || 0) + 1; });
    var chipDefs = [{ id: "all", ar: "الكل" }].concat(CATEGORIES);
    chipDefs.forEach(function (c) {
      var b = document.createElement("button");
      b.className = "btn btn-ghost" + (filter === c.id ? " tab-active" : "");
      b.textContent = (c.id === "all" ? "📰 " : "") + c.ar + " (" + (counts[c.id] || 0) + ")";
      b.addEventListener("click", function () { filter = c.id; renderList(); });
      chips.appendChild(b);
    });
    el.appendChild(chips);

    var list = document.createElement("div");
    el.appendChild(list);

    // Past days (from the index). Hidden when only one day exists.
    var dates = (day.dates || []).filter(function (d) { return d !== day.date; });
    if (dates.length) {
      var past = document.createElement("div");
      past.className = "card";
      past.innerHTML = "<h3>🗓️ أخبار الأيام السابقة</h3>";
      var row = document.createElement("div");
      row.className = "news-date-list";
      dates.forEach(function (d) {
        var b = document.createElement("button");
        b.className = "btn btn-ghost";
        b.textContent = arDate(d);
        b.addEventListener("click", function () { renderPage(el, d); });
        row.appendChild(b);
      });
      past.appendChild(row);
      el.appendChild(past);
    }

    function renderList() {
      if (window.App) App.stopAudio();
      list.innerHTML = "";
      day.items.filter(function (it) { return filter === "all" || it.category === filter; })
        .forEach(function (it) { list.appendChild(storyCard(it)); });
      Array.prototype.forEach.call(chips.children, function (b, i) {
        b.classList.toggle("tab-active", filter === chipDefs[i].id);
      });
    }

    function storyCard(it) {
      var c = catOf(it.category);
      var card = document.createElement("div");
      card.className = "card news-card";
      var showAr = false;
      card.innerHTML =
        '<div><span class="news-badge" style="background:' + c.color + '">' +
        esc(it.categoryAr || "") + '</span></div>' +
        '<h3 class="news-headline ltr">' + esc(it.headlineEn) + '</h3>' +
        '<p class="news-headline-ar">' + esc(it.headlineAr || "") + '</p>' +
        '<p class="news-summary ltr">' + esc(it.summaryEn) + '</p>' +
        '<p class="news-summary-ar" style="display:none">' + esc(it.summaryAr || "") + '</p>' +
        '<div class="news-phrases"><h4>🗣️ عبارات من الخبر | Phrases from the news</h4>' +
        it.phrases.map(function (p) {
          return '<button class="news-phrase" type="button"><b class="ltr">' + esc(p.en) + '</b> — ' +
            esc(p.ar) + '<br><span class="muted small">' + esc(p.note) + '</span>' +
            '<span class="muted small"> 🔊</span></button>';
        }).join("") + '</div>' +
        '<p class="news-source">📰 المصدر: <b>' + esc(it.sourceName) + '</b> — ' +
        esc(it.sourceCountry || "") +
        ' · <a href="' + esc(it.sourceUrl) + '" target="_blank" rel="noopener">اقرأ الخبر كاملاً ←</a></p>';
      // Phrase buttons: tap to hear the phrase (device TTS).
      Array.prototype.forEach.call(card.querySelectorAll(".news-phrase"), function (btn, i) {
        btn.addEventListener("click", function () {
          if (window.App) App.speak(it.phrases[i].en, {});
        });
      });
      // Buttons row: listen to the summary, show/hide the Arabic translation.
      var row = document.createElement("div");
      row.style.cssText = "display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.6rem";
      var listen = document.createElement("button");
      listen.className = "btn btn-gold"; listen.textContent = "🔊 استمع إلى الملخص";
      // Run 36: clicking listen gave no visible playing state, so a
      // learner could not tell whether audio started. Toggle to a
      // stop state while speaking; second click stops.
      var listening = false;
      listen.addEventListener("click", function () {
        if (!window.App) return;
        if (listening) {
          listening = false;
          if (App.stopAudio) App.stopAudio();
          listen.textContent = "🔊 استمع إلى الملخص";
          listen.classList.remove("playing");
          return;
        }
        listening = true;
        listen.textContent = "⏸ إيقاف الاستماع";
        listen.classList.add("playing");
        var done = function (ok) {
          if (!listening) return;
          listening = false;
          listen.classList.remove("playing");
          if (ok === false) {
            // TTS failed/no voice in this browser: say so instead of
            // silently reverting (run 36 re-test could not tell).
            listen.textContent = "⚠️ تعذّر تشغيل الصوت في هذا المتصفح";
            setTimeout(function () {
              if (!listening) listen.textContent = "🔊 استمع إلى الملخص";
            }, 3000);
          } else {
            listen.textContent = "🔊 استمع إلى الملخص";
          }
        };
        var p = App.speak(it.summaryEn, {});
        if (p && p.then) p.then(done, done); else setTimeout(done, 4000);
      });
      var tr = document.createElement("button");
      tr.className = "btn btn-ghost"; tr.textContent = "الترجمة";
      tr.addEventListener("click", function () {
        showAr = !showAr;
        card.querySelector(".news-summary-ar").style.display = showAr ? "" : "none";
        tr.textContent = showAr ? "إخفاء الترجمة" : "الترجمة";
      });
      row.appendChild(listen); row.appendChild(tr);
      card.insertBefore(row, card.querySelector(".news-phrases"));
      return card;
    }

    renderList();
  }

  /* ---------- exports ---------- */
  window.News = {
    loadNews: loadNews, loadDay: loadDay, validateDay: validateDay,
    renderHomeCard: renderHomeCard, renderPage: renderPage,
    CATEGORIES: CATEGORIES, todayStr: todayStr, arDate: arDate
  };
})();
