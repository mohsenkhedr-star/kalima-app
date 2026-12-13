/* ============================================================================
   تعلّم من الأفلام · Learn from Movies (FREE section)
   ----------------------------------------------------------------------------
   Short clips from PUBLIC-DOMAIN films/TV/cartoons, streamed from
   archive.org (nothing hosted in this repo). Watch the clip, then type the
   phrase you heard: «اكتب العبارة الأساسية اللي اتقالت». The script
   stays hidden until the learner answers or taps reveal. Feedback teaches:
   the correct phrase, its meaning, and how the attempt differed.
   Data: data/clips.json — every clip carries its PD note + source link.
   ============================================================================ */
(function () {
  "use strict";

  var cache = null;

  function loadClips() {
    if (cache) return Promise.resolve(cache);
    return fetch("data/clips.json?v=3.28").then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (items) { cache = items; return items; });
  }

  /* ---------- tolerant answer matching ---------- */
  function normalize(s) {
    return String(s == null ? "" : s)
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[^a-z0-9' ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^'|'$/g, "");
  }
  function words(s) { var n = normalize(s); return n ? n.split(" ") : []; }

  // Compare attempt vs target word by word; report missing/extra words.
  function diffWords(attempt, target) {
    var a = words(attempt), t = words(target);
    var aCount = {}, missing = [], extra = [];
    a.forEach(function (w) { aCount[w] = (aCount[w] || 0) + 1; });
    t.forEach(function (w) {
      if (aCount[w]) aCount[w]--; else missing.push(w);
    });
    var tCount = {};
    t.forEach(function (w) { tCount[w] = (tCount[w] || 0) + 1; });
    a.forEach(function (w) {
      if (tCount[w]) tCount[w]--; else extra.push(w);
    });
    var matched = t.length - missing.length;
    return { missing: missing, extra: extra, matched: matched, total: t.length,
             exact: normalize(attempt) === normalize(target) };
  }

  /* ---------- UI ---------- */
  function renderPage(el) {
    if (window.App) App.stopAudio();
    el.innerHTML = '<div class="card center"><p>… جاري تحميل المقاطع</p></div>';
    return loadClips().then(function (items) {
      el.innerHTML = "";
      var head = document.createElement("div");
      head.innerHTML =
        '<h2 class="section-title">🎬 تعلّم الإنجليزية من الأفلام والمسلسلات</h2>' +
        '<p class="en-sub">Learn from Movies — real scenes, real English.</p>' +
        '<p>شاهد المقطع، واستمع جيدًا، ثم اكتب العبارة التي سمعتها. ' +
        'كل المقاطع من أعمال <b>ملكية عامة</b> (Public Domain) وتُبث من Internet Archive.</p>';
      el.appendChild(head);
      // Filters + pagination (100+ clips)
      var state = { kind: "all", level: "all", page: 1, per: 12 };
      var bar = document.createElement("div");
      bar.className = "card clip-filters";
      bar.innerHTML =
        '<label>النوع: <select class="clip-f-kind">' +
        '<option value="all">الكل</option><option value="film">فيلم</option>' +
        '<option value="tv">مسلسل</option><option value="cartoon">كرتون</option></select></label> ' +
        '<label>المستوى: <select class="clip-f-level">' +
        '<option value="all">الكل</option><option>A1</option><option>A2</option>' +
        '<option>B1</option><option>B2</option><option>C1</option></select></label> ' +
        '<span class="clip-count muted"></span>';
      el.appendChild(bar);
      var list = document.createElement("div");
      el.appendChild(list);
      var pager = document.createElement("div");
      pager.className = "clip-pager center";
      el.appendChild(pager);
      function draw() {
        var f = items.filter(function (c) {
          return (state.kind === "all" || c.kind === state.kind) &&
                 (state.level === "all" || c.level === state.level);
        });
        var pages = Math.max(1, Math.ceil(f.length / state.per));
        if (state.page > pages) state.page = pages;
        bar.querySelector(".clip-count").textContent =
          f.length + " مقطعًا · صفحة " + state.page + " من " + pages;
        list.innerHTML = "";
        f.slice((state.page - 1) * state.per, state.page * state.per)
          .forEach(function (clip) { list.appendChild(clipCard(clip)); });
        pager.innerHTML =
          '<button class="btn btn-ghost clip-prev" type="button"' +
          (state.page <= 1 ? " disabled" : "") + '>→ السابق</button> ' +
          '<button class="btn btn-ghost clip-next" type="button"' +
          (state.page >= pages ? " disabled" : "") + '>التالي ←</button>';
        var prev = pager.querySelector(".clip-prev"), next = pager.querySelector(".clip-next");
        if (prev) prev.addEventListener("click", function () { state.page--; draw(); window.scrollTo(0, 0); });
        if (next) next.addEventListener("click", function () { state.page++; draw(); window.scrollTo(0, 0); });
      }
      bar.querySelector(".clip-f-kind").addEventListener("change", function () {
        state.kind = this.value; state.page = 1; draw();
      });
      bar.querySelector(".clip-f-level").addEventListener("change", function () {
        state.level = this.value; state.page = 1; draw();
      });
      draw();
      var foot = document.createElement("p");
      foot.className = "small muted";
      foot.textContent = "ملاحظة: الملكية العامة هنا وفق القانون الأمريكي؛ قد تختلف الحالة في دول أخرى. " +
        "الموسيقى والأغاني قد تكون لها حقوق منفصلة، لذلك كل مقاطعنا حوار منطوق فقط.";
      el.appendChild(foot);
    }).catch(function () {
      el.innerHTML = '<div class="card center"><h2>🎬 تعلّم من الأفلام</h2>' +
        '<p>تعذّر تحميل المقاطع الآن — حاول مرة أخرى.</p></div>';
    });
  }

  function clipCard(clip) {
    var esc = window.App ? App.esc : function (s) { return String(s == null ? "" : s); };
    var card = document.createElement("div");
    card.className = "card clip-card";
    card.setAttribute("data-clip-id", clip.id);
    var answered = false;

    var h = '<div><span class="news-badge" style="background:#6d28d9">' + esc(clip.kindAr) + '</span> ' +
      '<span class="news-badge" style="background:#0e7490">' + esc(clip.level) + '</span></div>' +
      '<h3 class="clip-title ltr">' + esc(clip.title) + ' (' + clip.year + ')</h3>' +
      '<p class="clip-title-ar">' + esc(clip.titleAr) + ' — ' + esc(clip.sceneAr) + '</p>' +
      '<video class="clip-video" preload="none" playsinline ' +
      'src="' + esc(clip.url) + '#t=' + clip.start + ',' + clip.end + '"></video>' +
      '<div class="clip-controls">' +
      '<button class="btn btn-gold clip-play" type="button">▶ تشغيل المقطع</button>' +
      '<span class="clip-speed">السرعة: ' +
      '<button class="btn btn-ghost clip-sp" data-r="0.5" type="button">0.5x بطيء</button>' +
      '<button class="btn btn-ghost clip-sp" data-r="0.75" type="button">0.75x</button>' +
      '<button class="btn btn-ghost clip-sp" data-r="1" type="button">1x طبيعي</button></span>' +
      '<div class="clip-progress"><div class="clip-progress-bar"></div></div>' +
      '<span class="clip-time muted small"></span></div>' +
      '<div class="clip-q"><h4>✍️ اكتب العبارة الأساسية اللي اتقالت</h4>' +
      '<p class="muted small">استمع إلى المقطع القصير ثم اكتب العبارة الأساسية كما سمعتها بالضبط.</p>' +
      '<input class="clip-input ltr" type="text" dir="ltr" autocomplete="off" ' +
      'placeholder="Type the phrase you heard…" aria-label="اكتب العبارة التي سمعتها">' +
      '<div class="clip-row">' +
      '<button class="btn btn-gold clip-check" type="button">تحقّق من إجابتي</button>' +
      '<button class="btn btn-ghost clip-replay" type="button">↺ إعادة المقطع</button>' +
      '<button class="btn btn-ghost clip-reveal" type="button">إظهار النص</button>' +
      '</div><div class="clip-feedback" aria-live="polite"></div></div>' +
      '<div class="clip-comp"></div>' +
      '<div class="clip-script" style="display:none"><h4>📜 نص المقطع | Script</h4>' +
      clip.lines.map(function (l) {
        return '<p class="clip-line"><b class="ltr">' + esc(l.speaker) + ':</b> ' +
          '<span class="ltr">' + esc(l.en) + '</span><br><span class="muted">' + esc(l.ar) + '</span></p>';
      }).join("") + '</div>' +
      '<p class="news-source">🎞️ المصدر: <b>' + esc(clip.source) + '</b> — ' + esc(clip.pdNote) +
      ' <a href="' + esc(clip.pdSource) + '" target="_blank" rel="noopener">التحقق من الملكية العامة ←</a></p>';
    card.innerHTML = h;

    var video = card.querySelector(".clip-video");
    var input = card.querySelector(".clip-input");
    var feedback = card.querySelector(".clip-feedback");
    var script = card.querySelector(".clip-script");

    // Media fragments are not honoured everywhere: enforce start/end in JS.
    video.addEventListener("loadedmetadata", function () {
      if (video.currentTime < clip.start || video.currentTime >= clip.end) {
        try { video.currentTime = clip.start; } catch (e) {}
      }
    });
    video.addEventListener("timeupdate", function () {
      if (video.currentTime >= clip.end) { video.pause(); }
    });
    video.addEventListener("play", function () {
      if (video.currentTime < clip.start || video.currentTime >= clip.end - 0.3) {
        try { video.currentTime = clip.start; } catch (e) {}
      }
    });

    card.querySelector(".clip-replay").addEventListener("click", function () {
      try { video.currentTime = clip.start; } catch (e) {}
      video.play();
    });
    // Segment-only custom controls: learner never sees full film/duration.
    var playBtn = card.querySelector(".clip-play");
    var barEl = card.querySelector(".clip-progress-bar");
    var timeEl = card.querySelector(".clip-time");
    var segLen = Math.max(1, clip.end - clip.start);
    function fmt(t) { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ":" + ("0" + (t % 60)).slice(-2); }
    function paint() {
      var pos = Math.min(segLen, Math.max(0, video.currentTime - clip.start));
      if (barEl) barEl.style.width = (pos / segLen * 100) + "%";
      if (timeEl) timeEl.textContent = fmt(pos) + " / " + fmt(segLen);
      if (playBtn) playBtn.textContent = video.paused ? "▶ تشغيل المقطع" : "⏸ إيقاف";
    }
    playBtn.addEventListener("click", function () {
      if (video.paused) {
        if (video.currentTime < clip.start || video.currentTime >= clip.end - 0.3) {
          try { video.currentTime = clip.start; } catch (e) {}
        }
        video.play();
      } else { video.pause(); }
    });
    card.querySelectorAll(".clip-sp").forEach(function (b) {
      b.addEventListener("click", function () {
        video.playbackRate = parseFloat(b.getAttribute("data-r"));
        card.querySelectorAll(".clip-sp").forEach(function (x) { x.classList.remove("clip-sp-on"); });
        b.classList.add("clip-sp-on");
      });
    });
    video.addEventListener("timeupdate", paint);
    video.addEventListener("play", paint);
    video.addEventListener("pause", paint);
    paint();
    card.querySelector(".clip-reveal").addEventListener("click", function () {
      script.style.display = script.style.display === "none" ? "" : "none";
      this.textContent = script.style.display === "none" ? "إظهار النص" : "إخفاء النص";
    });

    function check() {
      var attempt = input.value;
      if (!normalize(attempt)) {
        feedback.innerHTML = '<p class="clip-fb-warn">اكتب العبارة أولًا ثم اضغط «تحقّق».</p>';
        return;
      }
      var d = diffWords(attempt, clip.question.phrase);
      var pct = d.total ? Math.round((d.matched / d.total) * 100) : 0;
      var html = "";
      if (d.exact) {
        html += '<p class="clip-fb-ok">✅ أحسنت! كتبت العبارة صحيحة تمامًا.</p>';
      } else if (pct >= 70) {
        html += '<p class="clip-fb-near">👏 قريب جدًا! أصبت ' + d.matched + ' من ' + d.total + ' كلمات.</p>';
      } else {
        html += '<p class="clip-fb-bad">💪 محاولة جيدة — أصبت ' + d.matched + ' من ' + d.total +
          ' كلمات. استمع مرة أخرى وقارن.</p>';
      }
      html += '<p>العبارة الصحيحة: <b class="ltr">' + esc(clip.question.phrase) + '</b></p>' +
        '<p>معناها: ' + esc(clip.question.meaningAr) + '</p>';
      if (!d.exact) {
        if (d.missing.length) {
          html += '<p>كلمات فاتتك: <b class="ltr">' + esc(d.missing.join(" · ")) + '</b></p>';
        }
        if (d.extra.length) {
          html += '<p>كلمات زائدة في إجابتك: <b class="ltr">' + esc(d.extra.join(" · ")) + '</b></p>';
        }
      }
      html += '<p class="muted">💡 ' + esc(clip.question.note) + '</p>';
      feedback.innerHTML = html;
      if (!answered) { answered = true; script.style.display = ""; }
    }
    // Comprehension MCQs (2-3 per clip) with teaching feedback
    var comp = card.querySelector(".clip-comp");
    if (clip.comprehension && clip.comprehension.length) {
      comp.innerHTML = "<h4>🧠 أسئلة فهم من المقطع</h4>" + clip.comprehension.map(function (q, qi) {
        return '<div class="clip-mcq" data-q="' + qi + '"><p><b>' + (qi + 1) + ". " + esc(q.qAr) +
          '</b><br><span class="ltr muted">' + esc(q.qEn || "") + "</span></p>" +
          q.options.map(function (o, oi) {
            return '<button class="btn btn-ghost clip-opt" type="button" data-q="' + qi +
              '" data-o="' + oi + '"><span class="ltr">' + esc(o.en) + "</span> — " + esc(o.ar) + "</button>";
          }).join(" ") + '<div class="clip-mcq-fb" aria-live="polite"></div></div>';
      }).join("");
      comp.querySelectorAll(".clip-opt").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var q = clip.comprehension[+btn.getAttribute("data-q")];
          var oi = +btn.getAttribute("data-o");
          var fb = btn.parentElement.querySelector(".clip-mcq-fb");
          var right = oi === q.answer;
          var html = right ? '<p class="clip-fb-ok">✅ إجابة صحيحة!</p>'
                           : '<p class="clip-fb-bad">❌ ليست الإجابة الصحيحة.</p>';
          html += "<p>" + esc(q.whyAr) + "</p>";
          q.options.forEach(function (o, i) {
            if (i !== q.answer && o.whyWrongAr) {
              html += '<p class="muted">لماذا «<span class="ltr">' + esc(o.en) + "</span>» خطأ؟ " +
                esc(o.whyWrongAr) + "</p>";
            }
          });
          fb.innerHTML = html;
        });
      });
    }
    card.querySelector(".clip-check").addEventListener("click", check);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); check(); }
    });

    return card;
  }

  window.Clips = { loadClips: loadClips, renderPage: renderPage,
                   normalize: normalize, diffWords: diffWords };
})();
