/* ============================================================================
   بودكاست · Podcast (قسم مجاني)
   ----------------------------------------------------------------------------
   حلقات إنجليزية مبسّطة من VOA Learning English (صوت أمريكا) — نصوصها
   وملفاتها الصوتية ملكية عامة (Public Domain) مع ذكر المصدر، وتُبث مباشرة
   من خوادم VOA؛ لا يُستضاف أي ملف صوتي في هذا المستودع.
   كل حلقة: مشغّل صوت بسرعات 0.5/0.75/1، ملخص نصي قابل للإظهار، كلمات
   مفتاحية تُنطق عند اللمس (App.speak)، و3 أسئلة فهم بتغذية تعليمية تشرح
   لماذا الإجابة صحيحة ولماذا بقية الخيارات خاطئة، مع معنى الجملة بالعربية.
   Data: data/podcast.json — المستوى بصيغة CEFR فقط (A1–C1).
   ============================================================================ */
(function () {
  "use strict";

  var cache = null;
  var blobCache = {}; // ep.id -> Promise<objectURL> (iOS Safari: VOA host ignores Range)
  var LEVELS = ["A1", "A2", "B1", "B2", "C1"];
  var LEVEL_COLORS = { A1: "#2e7d32", A2: "#0e7490", B1: "#14635f", B2: "#6d28d9", C1: "#9a3412" };

  function loadPodcast() {
    if (cache) return Promise.resolve(cache);
    return fetch("data/podcast.json?v=4.84").then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (items) { cache = items; return items; });
  }

  // Fisher-Yates order of 0..n-1. MCQ options render in this order with
  // data-o carrying the ORIGINAL index, so q.correctIndex keeps pointing
  // at the right option while position stops cueing it (scoring audit
  // gap 4: stored order must not be the displayed order).
  function shuffleIndices(n) {
    var a = [], i, j, tmp;
    for (i = 0; i < n; i++) a.push(i);
    for (i = n - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  /* ---------- CSS (injected once; classes prefixed pod-) ---------- */
  function injectCss() {
    if (document.getElementById("pod-style")) return;
    var s = document.createElement("style");
    s.id = "pod-style";
    s.textContent =
      ".pod-intro{font-size:1.08rem}" +
      ".pod-filters{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center}" +
      ".pod-filters .tab-active{background:var(--gold,#c9a227);color:var(--teal,#0b3b3a);font-weight:800}" +
      ".pod-card{margin-bottom:1rem}" +
      ".pod-badge{display:inline-block;color:#fff;border-radius:20px;padding:.12em .8em;font-size:.92rem;font-weight:800;margin-inline-end:.4rem}" +
      ".pod-badge-series{background:var(--teal,#0b3b3a)}" +
      ".pod-title{margin:.5rem 0 .1rem}" +
      ".pod-title-ar{font-weight:700;color:var(--muted,#3f514d);margin:.1rem 0 .6rem}" +
      ".pod-player{display:none}" +
      ".pod-ui{display:flex;align-items:center;gap:.8rem;background:var(--teal,#0b3b3a);border-radius:16px;padding:.7rem .9rem;margin:.5rem 0}" +
      ".pod-play{flex:0 0 auto;width:64px;height:64px;border-radius:50%;border:3px solid var(--gold,#c9a227);background:var(--gold,#c9a227);color:var(--teal,#0b3b3a);font-size:1.7rem;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}" +
      ".pod-play:active{transform:scale(.96)}" +
      ".pod-play[disabled]{opacity:.65;cursor:wait}" +
      ".pod-mid{flex:1 1 auto;min-width:0}" +
      ".pod-seek{width:100%;accent-color:var(--gold,#c9a227);height:28px;cursor:pointer;margin:0}" +
      ".pod-time{color:#fff;font-weight:700;font-size:.95rem;direction:ltr;text-align:left}" +
      ".pod-state{color:#ffe9a8;font-weight:700;font-size:.95rem;min-height:1.2em}" +
      ".pod-speed{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.3rem 0 .6rem}" +
      ".pod-sp-on{background:var(--gold,#c9a227)!important;color:var(--teal,#0b3b3a)!important;font-weight:800}" +
      ".pod-transcript{background:#fffdf0;border:1px solid var(--gold-soft,#f7eec8);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}" +
      ".pod-kw{display:block;width:100%;text-align:start;background:#fff;border:1px solid var(--line,#ddd);border-radius:12px;padding:.6rem .9rem;margin:.4rem 0;cursor:pointer;font:inherit}" +
      ".pod-kw:hover{border-color:var(--gold,#c9a227)}" +
      ".pod-mcq{border-top:1px solid var(--line,#ddd);padding:.7rem 0}" +
      ".pod-opt{display:block;width:100%;text-align:start;margin:.35rem 0}" +
      ".pod-opt-right{background:#e2f3e8!important;border-color:#2e7d32!important;font-weight:800}" +
      ".pod-opt-wrong{background:#fdecea!important;border-color:#dc2626!important}" +
      ".pod-fb-ok{color:#2e7d32;font-weight:800}" +
      ".pod-fb-bad{color:#b91c1c;font-weight:800}" +
      ".pod-loading{color:var(--muted,#3f514d);font-weight:700;margin:.2rem 0}" +
      ".pod-source{font-size:.95rem;color:var(--muted,#3f514d)}";
    document.head.appendChild(s);
  }

  /* ---------- UI ---------- */
  function renderPage(el, arg) {
    injectCss();
    if (window.App) App.stopAudio();
    el.innerHTML = '<div class="card center"><p>… جاري تحميل الحلقات</p></div>';
    return loadPodcast().then(function (items) {
      el.innerHTML = "";
      var head = document.createElement("div");
      head.innerHTML =
        '<h2 class="section-title">🎧 بودكاست · Podcast</h2>' +
        '<p class="en-sub">Simplified-English listening from VOA Learning English.</p>' +
        '<p class="pod-intro">الموقع مجانًا للتدريب والتعليم. استمع إلى الحلقة، ثم اقرأ الملخص النصي، ' +
        'وتعلّم الكلمات المفتاحية، وأجب عن أسئلة الفهم. الحلقات من <b>VOA Learning English</b> ' +
        '(صوت أمريكا) — ملكية عامة مع ذكر المصدر، وتُقرأ بسرعة أبطأ من الإنجليزية المعتادة.</p>';
      el.appendChild(head);

      var state = { level: (LEVELS.indexOf(arg) !== -1 ? arg : "all"), q: "", shown: 20 };
      var bar = document.createElement("div");
      bar.className = "card pod-filters";
      var counts = { all: items.length };
      items.forEach(function (ep) { counts[ep.level] = (counts[ep.level] || 0) + 1; });
      var defs = [{ id: "all", label: "كل المستويات" }].concat(
        LEVELS.map(function (l) { return { id: l, label: l }; }));
      defs.forEach(function (d) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "btn btn-ghost" + (state.level === d.id ? " tab-active" : "");
        b.textContent = d.label + " (" + (counts[d.id] || 0) + ")";
        b.setAttribute("data-level", d.id);
        b.addEventListener("click", function () { state.level = d.id; state.shown = 20; draw(); });
        bar.appendChild(b);
      });
      var search = document.createElement("input");
      search.type = "search"; search.placeholder = "ابحث في الحلقات…";
      search.setAttribute("aria-label", "ابحث في الحلقات");
      search.style.cssText = "flex:1 1 180px;padding:.55rem .8rem;border-radius:12px;border:1px solid var(--line,#ddd);font:inherit";
      search.addEventListener("input", function () { state.q = search.value.trim().toLowerCase(); state.shown = 20; draw(); });
      bar.appendChild(search);
      var countEl = document.createElement("span");
      countEl.className = "muted";
      bar.appendChild(countEl);
      el.appendChild(bar);

      var list = document.createElement("div");
      el.appendChild(list);

      function draw() {
        if (window.App) App.stopAudio();
        Array.prototype.forEach.call(bar.querySelectorAll("[data-level]"), function (b) {
          b.classList.toggle("tab-active", b.getAttribute("data-level") === state.level);
        });
        var f = items.filter(function (ep) {
          if (state.level !== "all" && ep.level !== state.level) return false;
          if (!state.q) return true;
          return (ep.titleEn + " " + ep.titleAr + " " + (ep.series || "")).toLowerCase().indexOf(state.q) !== -1;
        });
        countEl.textContent = f.length + " حلقة";
        list.innerHTML = "";
        if (!f.length) {
          list.innerHTML = '<div class="card center"><p>لا توجد حلقات في هذا المستوى بعد.</p></div>';
          return;
        }
        f.slice(0, state.shown).forEach(function (ep) { list.appendChild(episodeCard(ep)); });
        if (f.length > state.shown) {
          var more = document.createElement("button");
          more.type = "button"; more.className = "btn btn-ghost";
          more.textContent = "عرض المزيد (" + (f.length - state.shown) + " حلقة متبقية)";
          more.style.cssText = "display:block;margin:0 auto 1rem";
          more.addEventListener("click", function () { state.shown += 20; draw(); });
          list.appendChild(more);
        }
      }
      draw();

      var foot = document.createElement("p");
      foot.className = "small muted";
      foot.textContent = "المصدر: VOA Learning English (learningenglish.voanews.com) — " +
        "نصوص VOA وملفاتها الصوتية ملكية عامة ويجوز إعادة نشرها لأغراض تعليمية وتجارية مع ذكر المصدر؛ " +
        "الملخصات العربية والأسئلة من إعداد KALIMA.";
      el.appendChild(foot);
    }).catch(function () {
      el.innerHTML = '<div class="card center"><h2>🎧 بودكاست · Podcast</h2>' +
        '<p>تعذّر تحميل الحلقات الآن — حاول مرة أخرى.</p></div>';
    });
  }

  function episodeCard(ep) {
    var esc = window.App ? App.esc : function (s) { return String(s == null ? "" : s); };
    var card = document.createElement("div");
    card.className = "card pod-card";
    card.setAttribute("data-podcast-id", ep.id);

    var h =
      '<div><span class="pod-badge" style="background:' +
        (LEVEL_COLORS[ep.level] || "#14635f") + '">' + esc(ep.level) + '</span>' +
      '<span class="pod-badge pod-badge-series">' + esc(ep.series || "VOA Learning English") + '</span>' +
      '<span class="muted">⏱ ' + esc(ep.duration) + '</span></div>' +
      '<h3 class="pod-title ltr">' + esc(ep.titleEn) + '</h3>' +
      '<p class="pod-title-ar">' + esc(ep.titleAr) + '</p>' +
      '<audio class="pod-player" preload="none"></audio>' +
      '<div class="pod-ui">' +
      '<button class="pod-play" type="button" aria-label="تشغيل الحلقة">▶</button>' +
      '<div class="pod-mid">' +
      '<input class="pod-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="تقديم أو تأخير الحلقة">' +
      '<div class="pod-time"><span class="pod-cur">0:00</span> / <span class="pod-dur">' + esc(ep.duration || "0:00") + '</span></div>' +
      '<div class="pod-state" aria-live="polite"></div>' +
      '</div></div>' +
      '<div class="pod-speed"><span>السرعة:</span>' +
      '<button class="btn btn-ghost pod-sp" data-r="0.5" type="button">0.5x بطيء</button>' +
      '<button class="btn btn-ghost pod-sp" data-r="0.75" type="button">0.75x</button>' +
      '<button class="btn btn-ghost pod-sp pod-sp-on" data-r="1" type="button">1x طبيعي</button>' +
      '<button class="btn btn-ghost pod-toggle" type="button">إظهار الملخص النصي</button></div>' +
      '<div class="pod-transcript" style="display:none"><h4>📜 الملخص النصي | Episode summary</h4>' +
      (ep.transcriptEn || []).map(function (p) {
        return '<p class="ltr">' + esc(p) + '</p>';
      }).join("") +
      '<p>' + esc(ep.summaryAr || "") + '</p></div>' +
      '<div class="pod-keywords"><h4>🔑 كلمات مفتاحية — اضغط لتسمع النطق</h4>' +
      (ep.keyWords || []).map(function (k) {
        return '<button class="pod-kw" type="button"><b class="ltr">' + esc(k.en) + '</b> — ' +
          esc(k.ar) + '<br><span class="muted small ltr">' + esc(k.example) + '</span>' +
          '<span class="muted small"> 🔊</span></button>';
      }).join("") + '</div>' +
      '<div class="pod-quiz"><h4>🧠 أسئلة فهم من الحلقة</h4>' +
      (ep.questions || []).map(function (q, qi) {
        return '<div class="pod-mcq" data-q="' + qi + '"><p><b>' + (qi + 1) + ". " +
          esc(q.questionAr) + '</b><br><span class="ltr muted">' + esc(q.questionEn) + "</span></p>" +
          shuffleIndices(q.options.length).map(function (oi) {
            return '<button class="btn btn-ghost pod-opt" type="button" data-q="' + qi +
              '" data-o="' + oi + '"><span class="ltr">' + esc(q.options[oi]) + "</span></button>";
          }).join("") + '<div class="pod-mcq-fb" aria-live="polite"></div></div>';
      }).join("") + '</div>' +
      '<p class="pod-source">🎙️ المصدر: <b>' + esc(ep.source || "VOA Learning English") + '</b> — ' +
      esc(ep.pdNote || "ملكية عامة مع ذكر المصدر.") + '</p>';
    card.innerHTML = h;

    var audio = card.querySelector(".pod-player");
    var playBtn = card.querySelector(".pod-play");
    var seek = card.querySelector(".pod-seek");
    var curEl = card.querySelector(".pod-cur");
    var durEl = card.querySelector(".pod-dur");
    var stateEl = card.querySelector(".pod-state");
    var rate = 1, loading = false, pendingFrac = null, seeking = false;
    function fmt(t) {
      if (!isFinite(t) || t < 0) t = 0;
      var m = Math.floor(t / 60), sec = Math.floor(t % 60);
      return m + ":" + (sec < 10 ? "0" : "") + sec;
    }
    function setState(txt) { stateEl.textContent = txt || ""; }
    function syncUi() {
      var playing = !audio.paused && !audio.ended;
      playBtn.textContent = loading ? "⏳" : (playing ? "⏸" : "▶");
      playBtn.setAttribute("aria-label", playing ? "إيقاف الحلقة مؤقتًا" : "تشغيل الحلقة");
      if (isFinite(audio.duration) && audio.duration > 0) {
        durEl.textContent = fmt(audio.duration);
        if (!seeking) seek.value = Math.round(1000 * audio.currentTime / audio.duration);
      }
      curEl.textContent = fmt(audio.currentTime || 0);
    }
    function startPlay() {
      audio.playbackRate = rate;
      var pr = audio.play();
      if (pr && pr.catch) pr.catch(function () {
        setState("▶ اضغط زر التشغيل للاستماع");
        syncUi();
      });
    }
    function loadThenPlay() {
      if (loading) return;
      if (audio.src) { startPlay(); return; }
      loading = true;
      playBtn.disabled = true;
      setState("⏳ جاري تحميل الحلقة…");
      syncUi();
      if (!blobCache[ep.id]) {
        blobCache[ep.id] = fetch(ep.audioUrl).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.blob();
        }).then(function (b) { return URL.createObjectURL(b); });
      }
      blobCache[ep.id].then(function (url) {
        audio.src = url;
      }).catch(function () {
        delete blobCache[ep.id];
        audio.src = ep.audioUrl; // fallback: direct stream
      }).then(function () {
        loading = false;
        playBtn.disabled = false;
        setState("");
        if (pendingFrac != null) {
          var f = pendingFrac; pendingFrac = null;
          var applySeek = function () {
            if (isFinite(audio.duration) && audio.duration > 0)
              audio.currentTime = f * audio.duration;
            audio.removeEventListener("loadedmetadata", applySeek);
          };
          if (audio.readyState >= 1) applySeek();
          else audio.addEventListener("loadedmetadata", applySeek);
        }
        startPlay();
        syncUi();
      });
    }
    playBtn.addEventListener("click", function () {
      if (loading) return;
      if (audio.src && !audio.paused && !audio.ended) { audio.pause(); return; }
      if (audio.ended) audio.currentTime = 0;
      loadThenPlay();
    });
    seek.addEventListener("input", function () {
      seeking = true;
      var f = seek.value / 1000;
      if (isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = f * audio.duration;
        curEl.textContent = fmt(audio.currentTime);
      } else {
        pendingFrac = f;
      }
    });
    seek.addEventListener("change", function () {
      seeking = false;
      if (!audio.src) loadThenPlay();
      syncUi();
    });
    ["play", "pause", "ended", "timeupdate", "loadedmetadata", "durationchange"]
      .forEach(function (ev) { audio.addEventListener(ev, syncUi); });
    audio.addEventListener("play", function () { setState(""); });
    audio.addEventListener("error", function () {
      if (audio.src) setState("تعذّر تشغيل الحلقة — حاول مرة أخرى.");
      syncUi();
    });
    card.querySelectorAll(".pod-sp").forEach(function (b) {
      b.addEventListener("click", function () {
        rate = parseFloat(b.getAttribute("data-r"));
        audio.playbackRate = rate;
        card.querySelectorAll(".pod-sp").forEach(function (x) { x.classList.remove("pod-sp-on"); });
        b.classList.add("pod-sp-on");
      });
    });
    // One episode at a time: pause every other player on the page.
    audio.addEventListener("play", function () {
      document.querySelectorAll(".pod-player").forEach(function (a) {
        if (a !== audio && !a.paused) a.pause();
      });
      if (window.App) App.stopAudio(audio); // except self: stopAudio pauses every media element (run 34)
    });
    syncUi();

    var transcript = card.querySelector(".pod-transcript");
    card.querySelector(".pod-toggle").addEventListener("click", function () {
      var show = transcript.style.display === "none";
      transcript.style.display = show ? "" : "none";
      this.textContent = show ? "إخفاء الملخص النصي" : "إظهار الملخص النصي";
    });

    Array.prototype.forEach.call(card.querySelectorAll(".pod-kw"), function (btn, i) {
      btn.addEventListener("click", function () {
        if (window.App) App.speak(ep.keyWords[i].en, {});
      });
    });

    card.querySelectorAll(".pod-opt").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var qi = +btn.getAttribute("data-q");
        var oi = +btn.getAttribute("data-o");
        var q = ep.questions[qi];
        var box = btn.parentElement;
        var fb = box.querySelector(".pod-mcq-fb");
        var right = oi === q.correctIndex;
        box.querySelectorAll(".pod-opt").forEach(function (o) {
          o.disabled = true; // run 32: feedback reveals the key, so the first answer stands
          var oIdx = +o.getAttribute("data-o"); // original index; DOM order is shuffled
          o.classList.toggle("pod-opt-right", oIdx === q.correctIndex);
          o.classList.toggle("pod-opt-wrong", oIdx === oi && !right);
        });
        var html = right
          ? '<p class="pod-fb-ok">✅ إجابة صحيحة! أحسنت.</p>'
          : '<p class="pod-fb-bad">❌ ليست الإجابة الصحيحة — الإجابة الصحيحة مظللة بالأخضر.</p>';
        html += "<p><b>لماذا هذه الإجابة صحيحة؟</b> " + esc(q.whyCorrectAr) + "</p>";
        html += "<p><b>لماذا بقية الخيارات خاطئة؟</b> " + esc(q.whyWrongAr) + "</p>";
        html += "<p><b>معنى الجملة:</b> " + esc(q.meaningAr) + "</p>";
        fb.innerHTML = html;
      });
    });

    return card;
  }

  window.Podcast = { loadPodcast: loadPodcast, renderPage: renderPage, shuffleIndices: shuffleIndices };
})();
