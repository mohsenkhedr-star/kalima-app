/* ============================================================================
   تعلّم من الأفلام · Learn from Movies (FREE section)
   ----------------------------------------------------------------------------
   Short clips from PUBLIC-DOMAIN films/TV/cartoons, streamed from
   archive.org (nothing hosted in this repo). Watch the clip, then type the
   phrase you heard: «اكتب العبارة اللي اتقالت في الفيديو». The script
   stays hidden until the learner answers or taps reveal. Feedback teaches:
   the correct phrase, its meaning, and how the attempt differed.
   Data: data/clips.json — every clip carries its PD note + source link.
   ============================================================================ */
(function () {
  "use strict";

  var cache = null;

  function loadClips() {
    if (cache) return Promise.resolve(cache);
    return fetch("data/clips.json?v=3.27").then(function (r) {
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
      items.forEach(function (clip) { el.appendChild(clipCard(clip)); });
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
      '<video class="clip-video" controls preload="none" playsinline ' +
      'src="' + esc(clip.url) + '#t=' + clip.start + ',' + clip.end + '"></video>' +
      '<div class="clip-q"><h4>✍️ اكتب العبارة اللي اتقالت في الفيديو</h4>' +
      '<p class="muted small">استمع إلى المقطع ثم اكتب العبارة الإنجليزية كما سمعتها بالضبط.</p>' +
      '<input class="clip-input ltr" type="text" dir="ltr" autocomplete="off" ' +
      'placeholder="Type the phrase you heard…" aria-label="اكتب العبارة التي سمعتها">' +
      '<div class="clip-row">' +
      '<button class="btn btn-gold clip-check" type="button">تحقّق من إجابتي</button>' +
      '<button class="btn btn-ghost clip-replay" type="button">↺ إعادة المقطع</button>' +
      '<button class="btn btn-ghost clip-reveal" type="button">إظهار النص</button>' +
      '</div><div class="clip-feedback" aria-live="polite"></div></div>' +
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
    card.querySelector(".clip-check").addEventListener("click", check);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); check(); }
    });

    return card;
  }

  window.Clips = { loadClips: loadClips, renderPage: renderPage,
                   normalize: normalize, diffWords: diffWords };
})();
