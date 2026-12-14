/* ============================================================================
   تعلّم من الأفلام · Learn from Movies (FREE section)
   ----------------------------------------------------------------------------
   Short clips from PUBLIC-DOMAIN films/TV/cartoons, streamed from
   archive.org (nothing hosted in this repo). Watch the clip, then type the
   phrase you heard: «اكتب العبارة الأساسية اللي اتقالت». The script
   stays hidden until the learner answers or taps reveal. Feedback teaches:
   the correct phrase, its meaning, and how the attempt differed.
   Each clip also carries a Shadowing panel (🎙️ تدريب الترديد): listen to
   the segment, repeat aloud (SpeechRecognition, mirroring js/practice.js),
   then a word-by-word comparison with pronunciation teaching feedback.
   The target phrase stays hidden there too until the learner attempts it
   or explicitly reveals it for self-check. All shadowing CSS is injected
   from this file (classes prefixed shdw-); no other file is touched.
   Data: data/clips.json — every clip carries its PD note + source link.
   ============================================================================ */
(function () {
  "use strict";

  var cache = null;

  function loadClips() {
    if (cache) return Promise.resolve(cache);
    return fetch("data/clips.json?v=3.72").then(function (r) {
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

  /* ---------- Shadowing (تدريب الترديد) ---------- */
  // Contraction expansion mirrors App.scoreText in js/app.js, so a correct
  // reading is not penalised when the recogniser writes "that is" for
  // "that's" (or the reverse). clips.json carries no transliteration
  // field (question = phrase/meaningAr/note only), so pronunciation
  // teaching reuses App.pronGuideHtml: missed words + a listen button per
  // word + Arabic tips for known traps (th, p, v, …), plus meaningAr/note.
  var SHDW_FORMS = {
    "i'm": "i am", "you're": "you are", "he's": "he is", "she's": "she is",
    "it's": "it is", "we're": "we are", "they're": "they are",
    "that's": "that is", "there's": "there is", "here's": "here is",
    "what's": "what is", "who's": "who is", "let's": "let us",
    "don't": "do not", "doesn't": "does not", "didn't": "did not",
    "can't": "can not", "won't": "will not",
    "isn't": "is not", "aren't": "are not", "wasn't": "was not", "weren't": "were not",
    "haven't": "have not", "hasn't": "has not", "hadn't": "had not",
    "couldn't": "could not", "wouldn't": "would not", "shouldn't": "should not",
    "i've": "i have", "you've": "you have", "we've": "we have", "they've": "they have",
    "i'll": "i will", "you'll": "you will", "he'll": "he will", "she'll": "she will",
    "we'll": "we will", "they'll": "they will",
    "i'd": "i would", "you'd": "you would", "he'd": "he would", "she'd": "she would",
    "we'd": "we would", "they'd": "they would",
    "gonna": "going to", "wanna": "want to", "gotta": "got to",
    "kinda": "kind of", "sorta": "sort of", "yeah": "yes", "yep": "yes"
  };
  // Split into display tokens, each expanded to one or more comparable
  // units: [{disp:"That's", norm:"that", tok:0}, {disp:"That's", norm:"is", tok:0}, …]
  function shdwUnits(s) {
    var units = [], tok = 0;
    String(s == null ? "" : s).replace(/[’‘]/g, "'").split(/\s+/).forEach(function (raw) {
      var disp = raw.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, "");
      if (!disp) return;
      var low = disp.toLowerCase();
      var expanded = SHDW_FORMS[low] || low.replace(/[^a-z0-9']/g, " ");
      expanded.split(/\s+/).filter(Boolean).forEach(function (n) {
        units.push({ disp: disp, norm: n, tok: tok });
      });
      tok++;
    });
    return units;
  }
  // Ordered word-by-word alignment (LCS) of recognised speech vs target:
  // a word said in the wrong place, or a repeated target word said once,
  // is not counted twice. Returns display words (ok / partial / missed),
  // per-unit results for App.pronGuideHtml, extra heard words, and score %.
  function shdwAlign(heard, target) {
    var h = shdwUnits(heard), t = shdwUnits(target);
    var dp = [], i, j;
    for (i = 0; i <= t.length; i++) { dp.push([]); for (j = 0; j <= h.length; j++) dp[i].push(0); }
    for (i = t.length - 1; i >= 0; i--) {
      for (j = h.length - 1; j >= 0; j--) {
        dp[i][j] = t[i].norm === h[j].norm
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    var tOk = {}, hOk = {};
    i = 0; j = 0;
    while (i < t.length && j < h.length) {
      if (t[i].norm === h[j].norm) { tOk[i] = true; hOk[j] = true; i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
      else j++;
    }
    var byTok = {}, order = [];
    t.forEach(function (u, k) {
      if (!byTok[u.tok]) { byTok[u.tok] = { w: u.disp, hit: 0, all: 0 }; order.push(u.tok); }
      byTok[u.tok].all++; if (tOk[k]) byTok[u.tok].hit++;
    });
    var dispWords = order.map(function (k) {
      var b = byTok[k];
      return { w: b.w, ok: b.hit === b.all, partial: b.hit > 0 && b.hit < b.all };
    });
    var extra = [], extraUnits = [], seenTok = {};
    h.forEach(function (u, k) {
      if (hOk[k]) return;
      extraUnits.push(u.norm);
      if (!seenTok[u.tok]) { seenTok[u.tok] = true; extra.push(u.disp); }
    });
    var matched = Object.keys(tOk).length;
    return {
      words: dispWords,
      units: t.map(function (u, k) { return { w: u.norm, ok: !!tOk[k] }; }),
      missed: t.filter(function (u, k) { return !tOk[k]; }).map(function (u) { return u.norm; }),
      extra: extra, extraUnits: extraUnits,
      matched: matched, total: t.length,
      score: t.length ? Math.round((matched / t.length) * 100) : 0
    };
  }
  function shdwLev(a, b) {
    var dp = [], i, j;
    for (i = 0; i <= a.length; i++) { dp.push([i]); }
    for (j = 1; j <= b.length; j++) dp[0].push(j);
    for (i = 1; i <= a.length; i++) {
      for (j = 1; j <= b.length; j++) {
        dp[i].push(Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
      }
    }
    return dp[a.length][b.length];
  }
  // Pair a missed word with a similar heard word ("سمعناك تقول X بدل Y").
  function shdwNearMisses(align) {
    var pool = align.extraUnits.slice(), pairs = [], seen = {};
    align.missed.forEach(function (m) {
      if (seen[m]) return; seen[m] = true;
      var best = -1, bestD = 99;
      pool.forEach(function (e, k) {
        var d = shdwLev(m, e);
        var prefix = 0;
        while (prefix < Math.min(m.length, e.length) && m[prefix] === e[prefix]) prefix++;
        if ((d <= 2 || prefix >= 3) && d < bestD) { bestD = d; best = k; }
      });
      if (best >= 0) { pairs.push({ said: pool[best], want: m }); pool.splice(best, 1); }
    });
    return pairs;
  }
  // Teaching feedback for one shadowing attempt (formal Arabic).
  function shdwFeedbackHtml(clip, heard, esc) {
    var q = clip.question || {};
    var a = shdwAlign(heard, q.phrase || "");
    var html = '<p class="shdw-score">درجتك: <b>' + a.score + '%</b> — أصبت ' +
      a.matched + ' من ' + a.total + ' كلمات</p>';
    if (a.score === 100) {
      html += '<p class="shdw-ok">✅ ممتاز! كرّرت العبارة كاملة كما سمعتها. ' +
        'جرّب الآن بالسرعة الطبيعية 1x، أو مع الصوت في الوقت نفسه.</p>';
    } else if (a.score >= 70) {
      html += '<p class="shdw-near">👏 قريب جدًا! ركّز على الكلمات الحمراء أدناه، ' +
        'واستمع إلى كل كلمة منها ثم كرّرها وحدها، وبعدها كرّر العبارة كاملة.</p>';
    } else {
      html += '<p class="shdw-bad">💪 محاولة جيدة — الترديد يتحسّن بالتكرار. ' +
        'استمع إلى المقطع بالسرعة البطيئة 0.5x، وكرّر العبارة جزءًا جزءًا، ثم حاول مرة أخرى.</p>';
    }
    html += '<p>العبارة المستهدفة: <b class="ltr">' + esc(q.phrase) + '</b></p>' +
      '<p class="shdw-diff ltr" dir="ltr" aria-label="مقارنة كلمة بكلمة">' +
      a.words.map(function (w) {
        var cls = w.ok ? "shdw-w-ok" : (w.partial ? "shdw-w-part" : "shdw-w-bad");
        var mark = w.ok ? "✓" : (w.partial ? "◐" : "✗");
        return '<span class="' + cls + '" title="' + mark + '">' + esc(w.w) + '</span>';
      }).join(" ") + '</p>' +
      '<p>سمعناك تقول: <span class="ltr">“' + esc(heard) + '”</span></p>';
    var pairs = shdwNearMisses(a);
    pairs.forEach(function (p) {
      html += '<p>سمعناك تقول <b class="ltr">' + esc(p.said) + '</b> بدلًا من ' +
        '<b class="ltr">' + esc(p.want) + '</b> — استمع إلى نطق الكلمة الصحيحة أدناه وكرّرها.</p>';
    });
    if (a.extra.length) {
      html += '<p>كلمات زائدة سمعناها وليست في العبارة: <b class="ltr">' +
        esc(a.extra.join(" · ")) + '</b></p>';
    }
    if (a.missed.length) {
      if (window.App && App.pronGuideHtml) {
        // Missed words + per-word listen buttons + Arabic pronunciation
        // tips (th/p/v/…). No transliteration exists in clips.json, so
        // no line is passed; hearing each word is the guide.
        html += App.pronGuideHtml({ words: a.units }, null);
      } else {
        var seen = {}, missed = [];
        a.missed.forEach(function (m) { if (!seen[m]) { seen[m] = true; missed.push(m); } });
        html += '<p><b>🎯 كلمات تحتاج تدريبًا على النطق:</b> ' + missed.map(function (m) {
          return '<b class="ltr">' + esc(m) + '</b> ' +
            '<button type="button" class="shdw-word-btn" data-shdw-word="' + esc(m) +
            '" aria-label="استمع إلى نطق ' + esc(m) + '">🔊</button>';
        }).join(" · ") + '</p>';
      }
      html += '<p class="muted">طريقة الإصلاح: استمع إلى الكلمة، كرّرها وحدها ثلاث مرات ببطء، ' +
        'ثم ضعها في العبارة كاملة وكرّر العبارة مع المقطع بالسرعة البطيئة قبل السرعة الطبيعية.</p>';
    }
    if (q.meaningAr) html += '<p>معنى العبارة: ' + esc(q.meaningAr) + '</p>';
    if (q.note) html += '<p class="muted">💡 ' + esc(q.note) + '</p>';
    return html;
  }
  // Shadowing CSS lives here (not css/style.css); injected once.
  function ensureShdwStyle() {
    if (document.getElementById("shdw-style")) return;
    var st = document.createElement("style");
    st.id = "shdw-style";
    st.textContent =
      ".shdw-panel{border:2px solid var(--gold,#c9a227);border-radius:var(--radius,14px);" +
      "background:#fffdf0;padding:1rem 1.1rem;margin:1rem 0}" +
      ".shdw-panel h4{margin:.1rem 0 .5rem}" +
      ".shdw-steps{margin:.4rem 0;padding-inline-start:1.4rem}" +
      ".shdw-steps>li{margin-bottom:.9rem}" +
      ".shdw-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin-top:.5rem}" +
      ".shdw-lang-on{background:var(--teal,#0b3b3a)!important;color:#fff!important;" +
      "border-color:var(--teal,#0b3b3a)!important}" +
      ".shdw-with{display:inline-flex;gap:.35rem;align-items:center;cursor:pointer}" +
      ".shdw-with input{width:auto}" +
      ".shdw-status{margin-top:.5rem;min-height:1.6em}" +
      ".shdw-dot{display:inline-block;width:.7em;height:.7em;border-radius:50%;" +
      "background:var(--bad,#b3261e);margin-inline-end:.4em;animation:shdw-pulse 1s infinite}" +
      "@keyframes shdw-pulse{50%{opacity:.25}}" +
      ".shdw-result{margin-top:.5rem}" +
      ".shdw-score{font-size:1.15rem}" +
      ".shdw-ok{color:var(--ok,#1e7d4f);font-weight:700}" +
      ".shdw-near{color:#8a6d00;font-weight:700}" +
      ".shdw-bad{color:var(--bad,#b3261e);font-weight:700}" +
      ".shdw-diff{font-size:1.25rem;font-weight:700;line-height:2}" +
      ".shdw-w-ok{background:#e2f3e8;color:var(--ok,#1e7d4f);border-radius:6px;padding:.05em .3em}" +
      ".shdw-w-part{background:#fff3cd;color:#8a6d00;border-radius:6px;padding:.05em .3em}" +
      ".shdw-w-bad{background:#fdecea;color:var(--bad,#b3261e);border-radius:6px;" +
      "padding:.05em .3em;text-decoration:underline wavy}" +
      ".shdw-phrase{border:1px dashed var(--gold,#c9a227);border-radius:10px;" +
      "padding:.6rem .9rem;margin-top:.6rem;background:#fff}" +
      ".shdw-fallback{background:#fff8e1;border:1px solid var(--gold,#c9a227);" +
      "border-radius:10px;padding:.6rem .9rem;margin-top:.6rem}" +
      ".shdw-word-btn{border:1px solid var(--line,#e3ded0);background:#fff;" +
      "border-radius:50%;cursor:pointer;padding:.1em .45em}";
    (document.head || document.documentElement).appendChild(st);
  }

  /* ---------- UI ---------- */
  function renderPage(el, arg) {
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
      var state = { kind: "all", level: (["A1","A2","B1","B2","C1"].indexOf(arg) !== -1 ? arg : "all"), page: 1, per: 12 };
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
      bar.querySelector(".clip-f-level").value = state.level;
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
    var phraseLine = -1;
    (clip.lines || []).forEach(function (l, i) {
      if (phraseLine < 0 && l.en.toLowerCase().indexOf((clip.question.phrase || "").toLowerCase()) !== -1) phraseLine = i;
    });
    var phraseSpeaker = phraseLine >= 0 ? clip.lines[phraseLine].speaker : "";
    var phraseWords = words(clip.question.phrase).length;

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
      '<div class="clip-q"><h4>🎧 اكتب الجمل اللي قدرت تلقطها</h4>' +
      '<p class="muted small">المقطع فيه ' + clip.lines.length + ' جمل/أجزاء حوار. شاهد واستمع أكثر من مرة، ' +
      'واكتب كل جملة قدرت تلقطها (جملة في كل سطر). هنحسب لك كم جملة لقطت ودرجتك، ' +
      'وبعد المحاولة — أو لو استسلمت — تقدر تفتح نص المقطع الكامل.</p>' +
      '<textarea class="clip-catch ltr" dir="ltr" rows="4" autocomplete="off" ' +
      'placeholder="Type the sentences you could catch, one per line…" aria-label="اكتب الجمل التي استطعت التقاطها"></textarea>' +
      '<div class="clip-row">' +
      '<button class="btn btn-gold clip-catch-check" type="button">تحقّق: كم جملة لقطت؟</button>' +
      '<button class="btn btn-ghost clip-replay" type="button">↺ إعادة المقطع</button>' +
      '<button class="btn btn-ghost clip-giveup" type="button">🏳️ استسلمت — أظهر النص</button>' +
      '</div><div class="clip-catch-feedback" aria-live="polite"></div></div>' +
      '<div class="clip-q"><h4>🎯 عبارة مستهدفة من المقطع</h4>' +
      '<p class="muted small">ركّز الآن على عبارة واحدة محددة' +
      (phraseSpeaker ? ' قالها <b class="ltr">' + esc(phraseSpeaker) + '</b>' : '') +
      ' ومعناها: «' + esc(clip.question.meaningAr) + '» (' + phraseWords + ' كلمات). اكتبها كما سمعتها بالضبط.</p>' +
      '<input class="clip-input ltr" type="text" dir="ltr" autocomplete="off" ' +
      'placeholder="Type the target phrase…" aria-label="اكتب العبارة المستهدفة">' +
      '<div class="clip-row">' +
      '<button class="btn btn-gold clip-check" type="button">تحقّق من العبارة</button>' +
      '<button class="btn btn-ghost clip-reveal" type="button" disabled title="يُفتح بعد محاولة أو استسلام">📜 إظهار نص المقطع</button>' +
      '</div><div class="clip-feedback" aria-live="polite"></div></div>' +
      '<div class="shdw-panel">' +
      '<h4>🎙️ تدريب الترديد · <span class="ltr">Shadowing</span></h4>' +
      '<p class="muted small">الترديد أن تستمع إلى العبارة ثم تكرّرها بصوت عالٍ مع الصوت أو بعده مباشرة، ' +
      'محاولًا تقليد النطق والإيقاع. لن تظهر العبارة المستهدفة قبل محاولتك حتى لا تفسد سؤال الاستماع أعلاه؛ ' +
      'ويمكنك إظهارها إن أردت القراءة مع الصوت.</p>' +
      '<ol class="shdw-steps">' +
      '<li><b>استمع إلى العبارة:</b> شغّل المقطع بالسرعة التي اخترتها أعلاه، وركّز على العبارة المستهدفة.' +
      '<div class="shdw-row">' +
      '<button class="btn btn-gold shdw-listen" type="button">▶ استمع إلى المقطع</button>' +
      '<button class="btn btn-ghost shdw-slow" type="button">🐢 إعادة بطيئة 0.5x</button>' +
      '<button class="btn btn-ghost shdw-model" type="button">🔊 اسمع العبارة بنطق واضح</button>' +
      '</div></li>' +
      '<li><b>كرّر بصوت عالٍ مع الصوت أو بعده:</b> اضغط زر التسجيل وكرّر العبارة، ثم اضغط «أنهيتُ التسجيل».' +
      '<div class="shdw-row"><span>لهجة التعرّف على الصوت:</span>' +
      '<button class="btn btn-ghost shdw-lang" data-lang="en-GB" type="button">🇬🇧 بريطانية</button>' +
      '<button class="btn btn-ghost shdw-lang" data-lang="en-US" type="button">🇺🇸 أمريكية</button>' +
      '<label class="shdw-with"><input type="checkbox" class="shdw-with-audio"> ' +
      'تشغيل المقطع أثناء التسجيل (يُفضَّل استخدام سماعات)</label></div>' +
      '<div class="shdw-row">' +
      '<button class="btn btn-gold shdw-record" type="button">🎙️ ابدأ التسجيل وكرّر العبارة</button>' +
      '<button class="btn btn-ghost shdw-done" type="button" hidden>⏹ أنهيتُ التسجيل — قارن نطقي</button>' +
      '</div><div class="shdw-status" aria-live="polite"></div></li>' +
      '<li><b>المقارنة:</b> ستظهر نتيجتك هنا كلمةً كلمة — الأخضر ما أصبتَه، والأحمر ما يحتاج إلى إصلاح.' +
      '<div class="shdw-result" aria-live="polite"></div></li>' +
      '</ol>' +
      '<div class="shdw-row">' +
      '<button class="btn btn-ghost shdw-retry" type="button" hidden>↺ حاول مرة أخرى</button>' +
      '<button class="btn btn-ghost shdw-reveal" type="button">إظهار العبارة للمراجعة الذاتية</button>' +
      '</div>' +
      '<div class="shdw-phrase" hidden><p>العبارة المستهدفة: <b class="ltr">' +
      esc(clip.question.phrase) + '</b></p>' +
      '<p>معناها: ' + esc(clip.question.meaningAr) + '</p>' +
      (clip.question.note ? '<p class="muted">💡 ' + esc(clip.question.note) + '</p>' : '') +
      '<p class="muted small">مراجعة ذاتية: استمع إلى المقطع، ثم كرّر العبارة بصوت عالٍ وأنت تنظر إليها، ' +
      'ثم كرّرها دون النظر، وقارن نطقك بنطق الممثل في الإيقاع والتشديد على الكلمات.</p></div>' +
      '<div class="shdw-fallback" hidden></div>' +
      '</div>' +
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
    video.volume = 1; video.muted = false;
    try { video.preservesPitch = true; } catch (e) {}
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

    /* ----- Shadowing panel wiring ----- */
    ensureShdwStyle();
    var shdw = card.querySelector(".shdw-panel");
    var shdwStatus = shdw.querySelector(".shdw-status");
    var shdwResult = shdw.querySelector(".shdw-result");
    var shdwRecordBtn = shdw.querySelector(".shdw-record");
    var shdwDoneBtn = shdw.querySelector(".shdw-done");
    var shdwRetryBtn = shdw.querySelector(".shdw-retry");
    var shdwLang = (window.App && App.accent && App.accent() === "en-US") ? "en-US" : "en-GB";
    function playSegment(rate) {
      if (rate) {
        video.playbackRate = rate;
        card.querySelectorAll(".clip-sp").forEach(function (x) {
          x.classList.toggle("clip-sp-on", parseFloat(x.getAttribute("data-r")) === rate);
        });
      }
      try { video.currentTime = clip.start; } catch (e) {}
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    }
    shdw.querySelector(".shdw-listen").addEventListener("click", function () {
      playSegment(); // at the speed chosen with the clip speed buttons
    });
    shdw.querySelector(".shdw-slow").addEventListener("click", function () {
      playSegment(0.5);
    });
    shdw.querySelector(".shdw-model").addEventListener("click", function () {
      video.pause();
      if (window.App && App.speak) App.speak(clip.question.phrase, { lang: shdwLang });
    });
    shdw.querySelectorAll(".shdw-lang").forEach(function (b) {
      b.classList.toggle("shdw-lang-on", b.getAttribute("data-lang") === shdwLang);
      b.addEventListener("click", function () {
        shdwLang = b.getAttribute("data-lang");
        shdw.querySelectorAll(".shdw-lang").forEach(function (x) {
          x.classList.toggle("shdw-lang-on", x === b);
        });
      });
    });
    var shdwPhrase = shdw.querySelector(".shdw-phrase");
    var shdwRevealBtn = shdw.querySelector(".shdw-reveal");
    shdwRevealBtn.addEventListener("click", function () {
      shdwPhrase.hidden = !shdwPhrase.hidden;
      shdwRevealBtn.textContent = shdwPhrase.hidden
        ? "إظهار العبارة للمراجعة الذاتية" : "إخفاء العبارة";
    });
    // Per-word listen buttons in the fallback feedback (App.pronGuideHtml
    // buttons carry data-pron-word and are handled globally in app.js).
    shdw.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("[data-shdw-word]") : null;
      if (b && window.App && App.speak) App.speak(b.getAttribute("data-shdw-word"), { lang: shdwLang });
    });

    // Recording mirrors recordOnce in js/practice.js: continuous
    // recognition with interim results, best alternative per final result
    // (App.bestScore), auto-restart on pause, and nothing is scored until
    // the learner presses «أنهيتُ التسجيل».
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      shdwRecordBtn.disabled = true;
      shdw.querySelectorAll(".shdw-lang").forEach(function (b) { b.disabled = true; });
      shdw.querySelector(".shdw-with-audio").disabled = true;
      var fb = shdw.querySelector(".shdw-fallback");
      fb.hidden = false;
      fb.innerHTML = "<p>🎙️ هذا المتصفح لا يدعم التعرّف على الصوت، لذلك لا يمكن حساب درجة تلقائية هنا — " +
        "جرّب متصفح Chrome على الكمبيوتر أو الهاتف للحصول على المقارنة والدرجة.</p>" +
        "<p>وحتى ذلك الحين تدرّب بالمراجعة الذاتية: استمع إلى المقطع بالسرعة الطبيعية ثم البطيئة، " +
        "وكرّر العبارة بصوت عالٍ مع الصوت أو بعده، ثم اضغط «إظهار العبارة للمراجعة الذاتية» " +
        "وقارن نطقك بالنص وبنطق الممثل.</p>";
    }
    function shdwStart() {
      if (!SR) return;
      if (window.App && App.stopAudio) App.stopAudio();
      var rec;
      try { rec = new SR(); } catch (e) {
        shdwStatus.textContent = "تعذّر بدء التسجيل في هذا المتصفح — استمع وكرّر بصوت عالٍ للمراجعة الذاتية.";
        return;
      }
      rec.lang = shdwLang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 5;
      var finals = [], restarts = 0, active = true, finished = false;
      shdwResult.innerHTML = "";
      shdwRetryBtn.hidden = true;
      shdwRecordBtn.disabled = true;
      shdwDoneBtn.hidden = false;
      function heardSoFar() { return finals.join(" ").replace(/\s+/g, " ").trim(); }
      function showLive(interim) {
        var h = heardSoFar();
        shdwStatus.innerHTML = '<span class="shdw-dot"></span>يستمع إليك الآن… ' +
          (h || interim
            ? '<span class="ltr">“' + esc(h + (interim ? (h ? " " : "") + interim : "")) + '”</span>'
            : "كرّر العبارة بصوت عالٍ");
      }
      function cleanup() {
        shdwRecordBtn.disabled = false;
        shdwDoneBtn.hidden = true;
        shdwDoneBtn.onclick = null;
      }
      function finish() {
        if (finished) return;
        finished = true; active = false;
        try { rec.stop(); } catch (e) {}
        cleanup();
        var heard = heardSoFar();
        if (!heard) {
          shdwStatus.textContent = "لم يصلنا صوت — تأكد من السماح بالميكروفون، ثم حاول مرة أخرى.";
          shdwRetryBtn.hidden = false;
          return;
        }
        shdwStatus.textContent = "";
        shdwResult.innerHTML = shdwFeedbackHtml(clip, heard, esc);
        shdwRetryBtn.hidden = false;
      }
      function fail(ev) {
        if (finished) return;
        finished = true; active = false;
        try { rec.stop(); } catch (e) {}
        cleanup();
        shdwStatus.textContent = (window.App && App.srErrorMessage)
          ? App.srErrorMessage(ev)
          : "تعذّر سماعك — تأكد من أن الميكروفون مسموح به وحاول مرة أخرى. " +
            "ويمكنك دائمًا الاستماع والتكرار بصوت عالٍ للمراجعة الذاتية.";
        shdwRetryBtn.hidden = false;
      }
      shdwDoneBtn.onclick = finish;
      function startRec() {
        try { rec.start(); } catch (e) { finish(); }
      }
      rec.onresult = function (ev) {
        if (finished) return;
        for (var k = ev.resultIndex; k < ev.results.length; k++) {
          var res = ev.results[k];
          if (res.isFinal) {
            var b = (window.App && App.bestScore)
              ? App.bestScore(res, clip.question.phrase)
              : { heard: (res[0] && res[0].transcript) || "" };
            if (b.heard) finals.push(b.heard);
            showLive("");
          } else {
            showLive((res[0] && res[0].transcript) || "");
          }
        }
      };
      rec.onerror = function (ev) {
        var code = (ev && ev.error) || "";
        if (code === "no-speech" || code === "aborted") return; // keep listening; onend restarts
        fail(ev);
      };
      rec.onend = function () {
        if (!active || finished) return;
        if (restarts < 10) { restarts++; startRec(); }
        else finish();
      };
      showLive("");
      if (shdw.querySelector(".shdw-with-audio").checked) playSegment();
      startRec();
    }
    shdwRecordBtn.addEventListener("click", shdwStart);
    shdwRetryBtn.addEventListener("click", shdwStart);

    var revealBtn = card.querySelector(".clip-reveal");
    function unlockScript() {
      revealBtn.disabled = false;
      revealBtn.removeAttribute("title");
    }
    function showScript() {
      unlockScript();
      script.style.display = "";
      revealBtn.textContent = "إخفاء نص المقطع";
    }
    revealBtn.addEventListener("click", function () {
      if (revealBtn.disabled) return;
      script.style.display = script.style.display === "none" ? "" : "none";
      this.textContent = script.style.display === "none" ? "📜 إظهار نص المقطع" : "إخفاء نص المقطع";
    });
    card.querySelector(".clip-giveup").addEventListener("click", function () {
      showScript();
      script.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    // Catch-sentences scoring: fuzzy match each typed sentence to best transcript line.
    card.querySelector(".clip-catch-check").addEventListener("click", function () {
      var fb = card.querySelector(".clip-catch-feedback");
      var typed = card.querySelector(".clip-catch").value.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (!typed.length) {
        fb.innerHTML = '<p class="clip-fb-warn">اكتب جملة واحدة على الأقل مما لقطته، أو اضغط «استسلمت» لإظهار النص.</p>';
        return;
      }
      var used = {}, results = [];
      typed.forEach(function (t) {
        var best = -1, bestPct = 0;
        clip.lines.forEach(function (l, i) {
          if (used[i]) return;
          var d = diffWords(t, l.en);
          var pct = d.total ? d.matched / d.total : 0;
          // also credit catching a long phrase inside a line
          var tw = words(t), lw = words(l.en);
          var hit = tw.filter(function (w) { return lw.indexOf(w) !== -1; }).length;
          pct = Math.max(pct, tw.length ? (hit / tw.length) * Math.min(1, tw.length / Math.max(3, lw.length)) : 0);
          if (pct > bestPct) { bestPct = pct; best = i; }
        });
        if (best >= 0 && bestPct >= 0.5) { used[best] = true; results.push({ t: t, line: best, pct: Math.round(bestPct * 100) }); }
        else results.push({ t: t, line: -1, pct: Math.round(bestPct * 100) });
      });
      var caught = results.filter(function (r) { return r.line >= 0; }).length;
      var total = clip.lines.length;
      var score = Math.round(results.reduce(function (a, r) { return a + (r.line >= 0 ? r.pct : 0); }, 0) / total);
      var html = '<p class="' + (caught === total ? "clip-fb-ok" : caught ? "clip-fb-near" : "clip-fb-bad") + '">' +
        (caught === total ? "✅ مذهل! " : caught ? "👏 أحسنت! " : "💪 محاولة جيدة — ") +
        "لقطت <b>" + caught + " من " + total + "</b> جمل/أجزاء، ودرجتك <b>" + score + "%</b>.</p>";
      results.forEach(function (r) {
        html += r.line >= 0
          ? '<p>✅ <span class="ltr">“' + esc(r.t) + '”</span> — مطابقة ' + r.pct + '% للجملة رقم ' + (r.line + 1) + '.</p>'
          : '<p>❓ <span class="ltr">“' + esc(r.t) + '”</span> — لم نجدها بهذا الشكل في النص؛ قارنها بالنص الكامل أدناه.</p>';
      });
      var missed = clip.lines.map(function (l, i) { return i; }).filter(function (i) { return !used[i]; });
      if (missed.length) html += '<p class="muted">فاتتك الجمل أرقام: ' + missed.map(function (i) { return i + 1; }).join("، ") +
        ' — افتح النص الكامل وقارن، ثم أعد الاستماع وركّز عليها.</p>';
      fb.innerHTML = html;
      unlockScript();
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
      if (!answered) { answered = true; unlockScript(); }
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
                   normalize: normalize, diffWords: diffWords,
                   shadowingAlign: shdwAlign };
})();
