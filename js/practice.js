// KALIMA website — practice module (v1). Vanilla JS, no libraries.
// Uses only window.KALIMA, window.Auth, window.Store and window.App helpers.
// Free tier: 25% of the dialogues in each book (App.isFree — every 4th)
// and 25% of the exam bank per type (App.isBankItemFree). Non-subscribers
// only ever train on free content; locked content is never shown to them.
(function () {
  "use strict";

  var App = window.App, Store = window.Store, Auth = window.Auth;
  function K() { return window.KALIMA || {}; }
  // Stop any playing audio before replacing audio-bearing content in-page.
  // (The hash router in app.js already stops on navigation; these cover
  // in-page re-renders, which never did — audio leaked into the next item.)
  function stopAudio() { if (App && App.stopAudio) App.stopAudio(); }
  function esc(s) { return App.esc(s); }
  function mkEl(tag, cls, html) { return App.el(tag, cls, html); }
  function subscribed() { return !!(App && App.isSubscribed && App.isSubscribed()); }

  // Dialogues this user may train on: everything for subscribers, free only otherwise.
  function pool() {
    var all = K().content || [];
    if (subscribed()) return all.slice();
    return all.filter(function (d) { return App.isFree(d); });
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function pickN(a, n) { return shuffle(a).slice(0, n); }
  function pickOne(a) { return a.length ? a[Math.floor(Math.random() * a.length)] : null; }
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9'\s]/g, " ").replace(/\s+/g, " ").trim(); }
  function wordsOf(s) { return norm(s).split(" ").filter(Boolean); }
  // Round 3.2 (bug 6): split a line into its sentences — a line can hold
  // two, e.g. "This part here. Do you need the original document?".
  // Grammar questions are built from ONE sentence only, so the prompt reads
  // as a complete punctuated sentence with a clear blank.
  function splitSentences(en) {
    var m = String(en || "").match(/[^.!?]+[.!?]+["'”)]?/g);
    if (!m) return [String(en || "")];
    return m.map(function (s) { return s.trim(); }).filter(Boolean);
  }

  // Round 3.3 (bug 7): grammar fill-in-the-blank. The old builder blanked
  // ANY word >= 4 letters, so it blanked function words ("from" in "I took
  // both from the shelf") and sentence-final subordinate verbs ("means" in
  // "...what the repeat authorisation means"), producing unnatural prompts
  // with wrong-part-of-speech distractors ("Most", "nonessential").
  // Rules now: blank only a CONTENT word (never a function word), never the
  // first or last word of the sentence (the blank needs a continuation to
  // constrain it); the sentence must start with a capital and end with
  // terminal punctuation. Distractors match the target's case class (a
  // lowercase target never gets a capitalised distractor like "Most"),
  // are never function words, and are within +/-3 letters of the target's
  // length, so the options are plausible words of the same rough class.
  var GRAMMAR_STOP = {};
  ["the", "a", "an",
   "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them",
   "my", "your", "his", "its", "our", "their", "this", "that", "these", "those",
   "who", "whom", "whose", "what", "which", "when", "where", "why", "how",
   "all", "any", "some", "none", "no", "both", "each", "every", "either", "neither",
   "one", "ones", "myself", "yourself", "himself", "herself", "itself", "ourselves", "themselves",
   "from", "under", "over", "on", "in", "at", "to", "of", "for", "with", "by", "about",
   "into", "through", "after", "before", "between", "among", "against", "without",
   "within", "upon", "off", "out", "up", "down", "per", "via", "near", "behind",
   "beside", "below", "above", "across", "along", "around", "beyond", "during",
   "inside", "outside", "toward", "towards", "until", "onto",
   "am", "is", "are", "was", "were", "be", "been", "being",
   "have", "has", "had", "having", "do", "does", "did", "doing",
   "will", "would", "shall", "should", "can", "could", "may", "might", "must",
   "and", "but", "or", "nor", "so", "yet", "because", "if", "although", "though",
   "while", "whereas", "since", "unless", "once", "as", "than", "then",
   "not", "very", "just", "really", "still", "also", "even", "only", "quite",
   "rather", "too", "such", "more", "most", "much", "many", "few", "little",
   "own", "same", "other", "another", "here", "there", "now", "today",
   "tomorrow", "yesterday", "always", "never", "sometimes", "often", "usually",
   "already", "ever",
   "don't", "doesn't", "didn't", "can't", "won't", "isn't", "aren't", "wasn't",
   "weren't", "haven't", "hasn't", "hadn't", "couldn't", "wouldn't", "shouldn't",
   "i'm", "you're", "he's", "she's", "it's", "we're", "they're", "that's",
   "there's", "here's", "what's", "who's", "let's",
   "i've", "you've", "we've", "they've", "i'll", "you'll", "he'll", "she'll",
   "we'll", "they'll", "i'd", "you'd", "he'd", "she'd", "we'd", "they'd"
  ].forEach(function (w) { GRAMMAR_STOP[w] = true; });
  // Round 3.4 (fix 4): hyphenated compounds ("sister-city") must never
  // collapse into a glued-together non-word — the hyphen becomes a space,
  // so the word is "sister city". Curly apostrophes (’ U+2019, used all
  // over the dialogue data) are normalised to straight ones FIRST — without
  // that, "you’re" became "youre", which dodged the GRAMMAR_STOP list
  // (it holds "you're") and could be blanked as a nonsense target.
  function cleanWord(w) {
    return String(w || "").replace(/[\u2018\u2019]/g, "'").replace(/-/g, " ").replace(/[^A-Za-z' ]/g, "").replace(/\s+/g, " ").trim();
  }
  // Blank one content word in a sentence. Returns
  // {shown, target, completed, opts} or null when no good blank exists.
  function blankGrammar(sent, allDlg) {
    var s = String(sent || "").trim();
    if (!/^[A-Z]/.test(s) || !/[.!?]["'”)]?$/.test(s)) return null;
    var ws = s.split(/\s+/);
    if (ws.length < 4) return null;
    var cands = ws.map(function (w, i) { return { w: w, i: i }; })
      .filter(function (o) {
        if (o.i === 0 || o.i === ws.length - 1) return false; // never first/last word
        var c = cleanWord(o.w);
        if (c.length < 4) return false;
        return !GRAMMAR_STOP[c.toLowerCase()];
      });
    if (!cands.length) return null;
    var pick = cands[Math.floor(Math.random() * cands.length)];
    var target = cleanWord(pick.w);
    // Keep the blanked word's trailing punctuation (e.g. "tea," ->
    // "________,") so the prompt stays a complete punctuated sentence.
    var trailingPunct = (pick.w.match(/[.!?,;:]+$/) || [""])[0];
    var shown = ws.slice(); shown[pick.i] = "________" + trailingPunct;
    var lowerTarget = target === target.toLowerCase();
    var others = [];
    (allDlg || []).forEach(function (x) { x.lines.forEach(function (l) { l.en.split(/\s+/).forEach(function (w) {
      var c = cleanWord(w);
      if (c.length < 4) return;
      if (norm(c) === norm(target) || others.indexOf(c) !== -1) return;
      if (GRAMMAR_STOP[c.toLowerCase()]) return;
      if (lowerTarget && c !== c.toLowerCase()) return;
      if (Math.abs(c.length - target.length) > 3) return;
      others.push(c);
    }); }); });
    if (others.length < 3) return null;
    var opts = shuffle([target].concat(pickN(others, 3)));
    var completed = ws.slice(); completed[pick.i] = target + trailingPunct;
    return { shown: shown.join(" "), target: target, completed: completed.join(" "), opts: opts };
  }

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function srSupported() { return !!SR; }
  function srNote() {
    return '<p class="card" style="background:#fff8e1">🎙️ المتصفح ده مش بيدعم التعرّف على الصوت — جرّب Chrome على الكمبيوتر أو الموبايل. لحد ما تدعمه، اسمع وكرر بصوت عالٍ من غير درجة.</p>';
  }
  // Session-based recording: the user may pause mid-sentence, so recognition
  // runs continuously (auto-restart on pause) and NOTHING is scored until
  // the user presses the "خلّصت التسجيل" button — or the restarts run out.
  // A pause must never trigger scoring on a partial sentence.
  // Calls done({heard, result} | null on error / nothing heard) exactly once.
  // target may be null (free speech: no scoring, result is null).
  function recordOnce(target, outEl, done) {
    if (!SR) { if (outEl) outEl.innerHTML = srNote(); if (done) done(null); return; }
    var rec = new SR();
    rec.lang = App.accent() === "en-GB" ? "en-GB" : "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    var finals = [], restarts = 0, active = true, finished = false;
    var statusEl = null, doneBtn = null;
    if (outEl) {
      outEl.innerHTML = "";
      statusEl = document.createElement("div");
      statusEl.className = "rec-live";
      statusEl.innerHTML = '<span class="rec-dot"></span> بيسمعك دلوقتي... اتكلم';
      doneBtn = document.createElement("button");
      doneBtn.className = "btn btn-gold";
      doneBtn.textContent = target ? "⏹ خلّصت التسجيل — احسب درجتي" : "⏹ خلّصت التسجيل";
      outEl.appendChild(statusEl);
      outEl.appendChild(doneBtn);
    }
    function heardSoFar() { return finals.join(" ").replace(/\s+/g, " ").trim(); }
    function showLive(interim) {
      if (!statusEl) return;
      var h = heardSoFar();
      statusEl.innerHTML = '<span class="rec-dot"></span> بيسمعك دلوقتي... ' +
        (h || interim ? '<span class="ltr">“' + esc(h + (interim ? (h ? " " : "") + interim : "")) + '”</span>' : "اتكلم");
    }
    function finishSession() {
      if (finished) return;
      finished = true; active = false;
      try { rec.stop(); } catch (e) {}
      var heard = heardSoFar();
      if (!heard) {
        if (outEl) outEl.textContent = "ما وصلناش صوت — حاول تاني.";
        if (done) done(null);
        return;
      }
      var r = target ? App.scoreText(heard, target) : null;
      if (outEl) {
        if (r) {
          outEl.innerHTML = "سمعك بتقول: <span class='ltr'>“" + esc(heard) + "”</span><br>درجتك: <b>" + r.score + "%</b> — " +
            r.words.map(function (w) { return '<span class="' + (w.ok ? "word-ok" : "word-bad") + '">' + esc(w.w) + "</span>"; }).join(" ");
        } else {
          outEl.innerHTML = "سمعك بتقول: <span class='ltr'>“" + esc(heard) + "”</span>";
        }
      }
      if (done) done({ heard: heard, result: r });
      try { Store.recordActivity(); } catch (e) {}
    }
    function finishError(ev) {
      if (finished) return;
      finished = true; active = false;
      try { rec.stop(); } catch (e) {}
      if (outEl) outEl.textContent = App.srErrorMessage ? App.srErrorMessage(ev) : "مقدرش يسمعك — اتأكد إن الميكروفون مسموح وحاول تاني.";
      if (done) done(null);
    }
    if (doneBtn) doneBtn.addEventListener("click", function () { finishSession(); });
    function startRec() {
      try { rec.start(); } catch (e) { finishSession(); }
    }
    rec.onresult = function (ev) {
      if (finished) return;
      for (var k = ev.resultIndex; k < ev.results.length; k++) {
        var res = ev.results[k];
        if (res.isFinal) {
          var b = target ? App.bestScore(res, target) : { heard: (res[0] && res[0].transcript) || "" };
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
      finishError(ev);
    };
    rec.onend = function () {
      if (!active || finished) return;
      if (restarts < 10) { restarts++; startRec(); }
      else finishSession();
    };
    startRec();
  }

  // Shared header for a mode run: title + dialogue info + "حوار تاني" + back link.
  function modeHead(container, mode, d, onNext) {
    var h = mkEl("div", "card");
    h.innerHTML = "<p class='muted'><a href='#/practice'>← كل التدريبات</a> · " + esc(mode.titleAr) + "</p>" +
      "<h2>" + esc(mode.titleAr) + " — " + esc(d.titleAr || d.titleEn) + "</h2>" +
      '<p class="ltr muted">' + esc(d.titleEn) + " · " + esc(d.section.ar || "") + "</p>" +
      (d.situationAr ? "<p>" + esc(d.situationAr) + "</p>" : "");
    var row = mkEl("div");
    row.style.cssText = "display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.6rem";
    var next = mkEl("button", "btn btn-gold", "🔀 حوار تاني");
    next.addEventListener("click", onNext);
    var open = mkEl("a", "btn btn-ghost", "افتح الحوار كامل");
    open.href = "#/dialogue/" + d.id;
    row.appendChild(next); row.appendChild(open);
    h.appendChild(row);
    container.appendChild(h);
    return h;
  }
  // Scene image for a dialogue (if any).
  function sceneImg(d) {
    var m = (K().media || {})[d.id] || {};
    if (!m.scene) return null;
    var img = mkEl("img", "scene");
    img.src = m.scene; img.alt = d.titleEn;
    img.onerror = function () { img.style.display = "none"; };
    return img;
  }
  // One line row: speaker, EN/AR, play button, optional record button.
  function lineRow(d, i, opts) {
    opts = opts || {};
    var line = d.lines[i];
    var row = mkEl("div", "line-row");
    row.innerHTML =
      '<div class="speaker-badge">' + esc(line.speaker) + (line.speakerAr ? " · " + esc(line.speakerAr) : "") + " " + (line.gender === "female" ? "👩" : "👨") + "</div>" +
      '<div class="line-en">' + esc(line.en) + "</div>" +
      (opts.hideAr ? "" : '<div class="line-ar">' + esc(line.ar) + "</div>") +
      (line.tr ? '<div class="line-tr">' + esc(line.tr) + "</div>" : "") +
      '<div class="line-actions">' +
      '<button class="audio-btn" data-play="' + i + '">🔊 اسمع</button>' +
      (App.speedSelectorHtml ? App.speedSelectorHtml() : "") +
      (opts.record ? '<button class="audio-btn" data-rec="' + i + '">🎙️ سجّل وقارن</button>' : "") +
      "</div><div class='rec-result small'></div>";
    row.querySelector("[data-play]").addEventListener("click", function (ev) { App.playLine(d, i, ev.currentTarget); });
    if (opts.record) {
      row.querySelector("[data-rec]").addEventListener("click", function () { App.recordLine(d, i, row); });
    }
    return row;
  }
  // MCQ block (same pattern as app.js dialogue view). onAnswer(ok) fires once per question.
  function mcqBox(q, onAnswer) {
    var box = mkEl("div", "card");
    var title = q.promptAr || q.q || "اختار الإجابة الصح";
    box.innerHTML = "<p><b>" + esc(title) + "</b>" +
      (q.q && q.promptAr ? "<br><span class='ltr small'>" + esc(q.q) + "</span>" : "") + "</p>";
    var fb = mkEl("div", "quiz-feedback");
    var answered = false;
    q.opts.forEach(function (opt, oi) {
      var b = mkEl("button", "quiz-opt ltr", esc(opt));
      b.addEventListener("click", function () {
        if (answered) return;
        answered = true;
        var ok = oi === q.correct;
        box.querySelectorAll(".quiz-opt").forEach(function (x, xj) {
          x.disabled = true;
          if (xj === q.correct) x.classList.add("opt-correct");
          else if (x === b) x.classList.add("opt-wrong");
        });
        fb.textContent = ok ? "✓ صح! أحسنت" : "✗ الإجابة الصح مظللة بالأخضر";
        fb.className = "quiz-feedback " + (ok ? "ok" : "no");
        if (onAnswer) onAnswer(ok);
      });
      box.appendChild(b);
    });
    box.appendChild(fb);
    return box;
  }
  function finishCard(container, title, bodyHtml, extraBtns) {
    var c = mkEl("div", "card center");
    c.innerHTML = "<h3>" + esc(title) + "</h3>" + bodyHtml;
    (extraBtns || []).forEach(function (b) { c.appendChild(b); });
    container.appendChild(c);
    return c;
  }

  /* ================= MODES ================= */
  var MODES = [
    { id: "listen-repeat", titleEn: "Listen & Repeat", titleAr: "اسمع وكرر", skill: "Listening", desc: "اسمع كل سطر وكرره بصوت عالٍ — وسجّل نفسك لو حابب.", icon: "👂" },
    { id: "shadow", titleEn: "Shadow the Scene", titleAr: "قلّد المشهد", skill: "Speaking", desc: "اسمع الحوار كامل وقلّده سطر بسطر من غير ما تشوف الترجمة الأول.", icon: "🎭" },
    { id: "record-compare", titleEn: "Record & Compare", titleAr: "سجّل وقارن", skill: "Speaking", desc: "سجّل كل سطر بصوتك وخد درجتك كلمة كلمة.", icon: "🎙️" },
    { id: "quiz", titleEn: "Dialogue Quiz", titleAr: "أسئلة الحوار", skill: "Reading", desc: "أسئلة فهم على الحوار — اختار الإجابة الصح.", icon: "❓" },
    { id: "fill-blank", titleEn: "Fill in the Blank", titleAr: "املأ الفراغ", skill: "Writing", desc: "كمّل الجملة بنفسك وقارنها بالنموذج.", icon: "✍️" },
    { id: "make-own", titleEn: "Make It Your Own", titleAr: "اكتبها بنفسك", skill: "Writing", desc: "جرّب الموقف بكلامك أنت من حياتك اليومية.", icon: "🗣️" },
    { id: "phrasal-drill", titleEn: "Phrasal Verb Drill", titleAr: "تحدّي الأفعال المركبة", skill: "Vocabulary", desc: "بطاقات سريعة: الفعل الأول، والمعنى يبان لما تدوس.", icon: "⚡" },
    { id: "idiom-drill", titleEn: "Idiom Drill", titleAr: "تحدّي التعابير", skill: "Vocabulary", desc: "بطاقات التعابير الإنجليزية ومعانيها بالعربي.", icon: "💡" },
    { id: "order-dialogue", titleEn: "Order the Dialogue", titleAr: "رتّب الحوار", skill: "Reading", desc: "الأسطر متلخبطة — دوس عليها بالترتيب الصح.", icon: "🔢" },
    { id: "zen", titleEn: "Zen Practice", titleAr: "تدرّب على دفعات", skill: "Mixed", desc: "٥ حوارات ورا بعض بأسئلة سريعة، وبعدين أعد الغلط بس.", icon: "🧘" },
    { id: "read-aloud", titleEn: "Read Aloud", titleAr: "اقرأ بصوت عالٍ", skill: "Speaking", desc: "اقرأ الجملة بصوت عالٍ وخد درجتك كلمة كلمة.", icon: "📖" },
    { id: "repeat-sentence", titleEn: "Repeat the Sentence", titleAr: "كرر الجملة", skill: "Listening", desc: "اسمع الجملة مرة واحدة، وبعدين كررها من ذاكرتك.", icon: "🔁" },
    { id: "vocab-review", titleEn: "Vocabulary Review", titleAr: "مراجعة المفردات", skill: "Vocabulary", desc: "بطاقات كل الأفعال المركبة والتعابير — ٢٠ في الصفحة.", icon: "🃏" },
    { id: "challenge", titleEn: "Challenge Test", titleAr: "اختبار التحدي", skill: "Mixed", desc: "اختبار مختلط ١٤ سؤال من كل الكتب — قراءة وكتابة واستماع ونطق.", icon: "🏆" },
  ];
  function modeById(id) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return MODES[i];
    return null;
  }

  /* ---------- hub ---------- */
  function renderHub(el) {
    stopAudio();
    el.appendChild(mkEl("h2", "section-title", "تدرّب 🏋️"));
    el.appendChild(mkEl("p", "muted", "١٤ وضع تدريب على الحوارات. اختار الوضع اللي يناسبك — والتدريبات بتستخدم الحوارات المجانية ليك (أول ٣ في كل كتاب) لو لسه مش مشترك."));
    // No sign-in needed anywhere here: progress saves in this browser.
    // Signing in (header button, optional) only syncs it across devices
    // once Firebase is live.
    el.appendChild(mkEl("p", "card center", "💡 تقدّمك ودرجاتك بيتحفظوا في المتصفح ده من غير حساب. لو عايز يتزامنوا على أجهزتك بعدين، سجّل دخول من الزرار اللي فوق — اختياري."));
    var grid = mkEl("div", "grid grid-2");
    MODES.forEach(function (m) {
      var card = mkEl("div", "card mode-card");
      card.innerHTML = "<div style='font-size:1.8rem'>" + m.icon + "</div><h3>" + esc(m.titleAr) + "</h3>" +
        "<p class='ltr small muted'>" + esc(m.titleEn) + " · " + esc(m.skill) + "</p><p class='muted'>" + esc(m.desc) + "</p>";
      card.addEventListener("click", function () {
        if (m.id === "vocab-review") { App.navigate("vocab"); return; }
        if (m.id === "challenge") { App.navigate("challenge"); return; }
        App.navigate("practice/" + m.id);
      });
      grid.appendChild(card);
    });
    el.appendChild(grid);
    var hint = mkEl("div", "card center");
    hint.innerHTML = "<h3>مش عارف تبدأ منين؟ 🎲</h3><p class='muted'>دوس هنا وهنختار لك حوار عشوائي من الحوارات المتاحة ليك وتبدأ تسمع وتكرر.</p>";
    var rnd = mkEl("button", "btn btn-gold", "حوار عشوائي — اسمع وكرر");
    rnd.addEventListener("click", function () { App.navigate("practice/listen-repeat"); });
    hint.appendChild(rnd);
    el.appendChild(hint);
  }

  /* ---------- mode runners ---------- */
  function renderMode(el, modeId) {
    stopAudio();
    var mode = modeById(modeId);
    if (!mode) { renderHub(el); return; }
    if (mode.id === "vocab-review") { App.navigate("vocab"); return; }
    if (mode.id === "challenge") { App.navigate("challenge"); return; }
    el.innerHTML = "";
    var run = RUNNERS[mode.id];
    if (run) run(el, mode);
  }

  function rerun(el, mode, fn) {
    stopAudio();
    el.innerHTML = "";
    fn(el, mode);
  }

  var RUNNERS = {};

  // --- listen-repeat ---
  RUNNERS["listen-repeat"] = function (el, mode) {
    var d = pickOne(pool());
    if (!d) { App.showUpgrade(); return; }
    modeHead(el, mode, d, function () { rerun(el, mode, RUNNERS["listen-repeat"]); });
    var img = sceneImg(d); if (img) el.appendChild(img);
    var ctrl = mkEl("div", "card");
    ctrl.innerHTML = '<button class="btn btn-teal" id="btn-all">▶ اسمع الحوار كامل</button> ' +
      '<button class="btn btn-ghost" id="btn-stop">⏹ إيقاف</button> ' +
      '<span class="small muted">اسمع كل سطر، وبعدين كرره بصوت عالٍ. زر 🎙️ يسجّلك ويقارن نطقك.</span>';
    el.appendChild(ctrl);
    ctrl.querySelector("#btn-all").addEventListener("click", function () {
      App.playAll(d, function (i) {
        el.querySelectorAll(".line-row").forEach(function (r, j) { r.classList.toggle("active", j === i); });
      });
    });
    ctrl.querySelector("#btn-stop").addEventListener("click", function () {
      App.stopAudio();
      el.querySelectorAll(".line-row").forEach(function (r) { r.classList.remove("active"); });
    });
    d.lines.forEach(function (line, i) { el.appendChild(lineRow(d, i, { record: true })); });
    var done = mkEl("div", "card center");
    done.innerHTML = '<button class="btn btn-gold" id="btn-done">✓ خلّصت الحوار ده</button>';
    done.querySelector("#btn-done").addEventListener("click", function () {
      Store.markComplete(d.id, 100).then(function () { App.toast("✓ اتسجّل إنك خلّصت الحوار"); });
    });
    el.appendChild(done);
  };

  // --- shadow ---
  RUNNERS["shadow"] = function (el, mode) {
    var d = pickOne(pool());
    if (!d) { App.showUpgrade(); return; }
    modeHead(el, mode, d, function () { rerun(el, mode, RUNNERS["shadow"]); });
    var img = sceneImg(d); if (img) el.appendChild(img);
    var intro = mkEl("div", "card");
    intro.innerHTML = "<p>🎭 <b>ازاي تقلّد المشهد:</b> الترجمة العربي مخفية. اسمع كل سطر وقلّده بنفس النبرة والسرعة، وبعدين دوس «أظهر الترجمة» لو احتجتها.</p>" +
      '<p><button class="btn btn-teal" id="btn-all">▶ شغّل الحوار كامل وقلّد</button> ' +
      '<button class="btn btn-ghost" id="btn-ar">👁️ أظهر / أخفي الترجمة</button></p>';
    el.appendChild(intro);
    var list = mkEl("div");
    d.lines.forEach(function (line, i) {
      var row = lineRow(d, i, { hideAr: true });
      row.querySelector(".line-ar") && row.querySelector(".line-ar").remove();
      list.appendChild(row);
    });
    el.appendChild(list);
    intro.querySelector("#btn-all").addEventListener("click", function () {
      App.playAll(d, function (i) {
        list.querySelectorAll(".line-row").forEach(function (r, j) { r.classList.toggle("active", j === i); });
      });
    });
    intro.querySelector("#btn-ar").addEventListener("click", function () {
      d.lines.forEach(function (line, i) {
        var row = list.querySelectorAll(".line-row")[i];
        var ar = row.querySelector(".line-ar");
        if (ar) { ar.remove(); return; }
        var div = mkEl("div", "line-ar", esc(line.ar));
        row.insertBefore(div, row.querySelector(".line-actions"));
      });
    });
  };

  // --- record-compare ---
  RUNNERS["record-compare"] = function (el, mode) {
    var d = pickOne(pool());
    if (!d) { App.showUpgrade(); return; }
    modeHead(el, mode, d, function () { rerun(el, mode, RUNNERS["record-compare"]); });
    if (!srSupported()) el.appendChild(mkEl("div", "", srNote()));
    var scores = {};
    d.lines.forEach(function (line, i) {
      var row = mkEl("div", "line-row");
      row.innerHTML =
        '<div class="speaker-badge">' + esc(line.speaker) + " " + (line.gender === "female" ? "👩" : "👨") + "</div>" +
        '<div class="line-en">' + esc(line.en) + "</div>" +
        '<div class="line-ar">' + esc(line.ar) + "</div>" +
        '<div class="line-actions"><button class="audio-btn" data-play="' + i + '">🔊 اسمع</button>' +
        (App.speedSelectorHtml ? App.speedSelectorHtml() : "") +
        '<button class="audio-btn" data-rec="' + i + '">🎙️ سجّل</button></div>' +
        "<div class='rec-result small'></div>";
      row.querySelector("[data-play]").addEventListener("click", function (ev) { App.playLine(d, i, ev.currentTarget); });
      row.querySelector("[data-rec]").addEventListener("click", function () {
        var out = row.querySelector(".rec-result");
        recordOnce(line.en, out, function (res) {
          if (res) {
            scores[i] = res.result.score;
            var vals = Object.keys(scores).map(function (k) { return scores[k]; });
            var avg = Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length);
            avgEl.textContent = "متوسط درجاتك لحد دلوقتي: " + avg + "% (" + vals.length + "/" + d.lines.length + " أسطر)";
            if (vals.length === d.lines.length) Store.markComplete(d.id, avg);
          }
        });
      });
      el.appendChild(row);
    });
    var avgEl = mkEl("p", "card center", "سجّل أول سطر عشان تشوف متوسط درجاتك هنا.");
    el.appendChild(avgEl);
  };

  // --- quiz ---
  RUNNERS["quiz"] = function (el, mode) {
    var cands = pool().filter(function (d) { return d.q1 || d.q3; });
    var d = pickOne(cands);
    if (!d) { App.showUpgrade(); return; }
    modeHead(el, mode, d, function () { rerun(el, mode, RUNNERS["quiz"]); });
    var qs = [d.q1, d.q3].filter(Boolean);
    var total = qs.length, correct = 0, answered = 0;
    var scoreEl = mkEl("p", "card center", "جاوب على " + total + " سؤال — درجتك هتظهر هنا.");
    el.appendChild(scoreEl);
    qs.forEach(function (q) {
      el.appendChild(mcqBox(q, function (ok) {
        answered++;
        if (ok) correct++;
        if (answered === total) {
          var pct = Math.round((correct / total) * 100);
          scoreEl.innerHTML = "درجتك: <b>" + correct + "/" + total + " (" + pct + "%)</b> " + (pct === 100 ? "🎉 ممتاز!" : pct >= 50 ? "👍 كويس، كمّل!" : "💪 حاول تاني بحوار تاني");
          Store.markComplete(d.id, pct);
        }
      }));
    });
  };

  // --- fill-blank ---
  RUNNERS["fill-blank"] = function (el, mode) {
    var cands = pool().filter(function (d) { return d.q2; });
    var d = pickOne(cands.length ? cands : pool());
    if (!d) { App.showUpgrade(); return; }
    modeHead(el, mode, d, function () { rerun(el, mode, RUNNERS["fill-blank"]); });
    var card = mkEl("div", "card");
    var blanked = null;
    if (d.q2) {
      card.innerHTML = "<h3>✍️ املأ الفراغ</h3><p><b>" + esc(d.q2.ar || "") + "</b></p>" +
        (d.q2.en ? "<p class='ltr muted'>" + esc(d.q2.en) + "</p>" : "");
    } else {
      // Fallback: blank one word out of a line.
      var li = Math.floor(Math.random() * d.lines.length);
      var ws = d.lines[li].en.split(/\s+/);
      var bi = 1 + Math.floor(Math.random() * Math.max(1, ws.length - 1));
      var target = (ws[bi] || "").replace(/[^A-Za-z']/g, "");
      blanked = { line: d.lines[li], word: target, idx: bi };
      var shown = ws.slice(); shown[bi] = "________";
      card.innerHTML = "<h3>✍️ املأ الفراغ</h3><p>كمّل الكلمة الناقصة في الجملة دي:</p>" +
        '<p class="ltr" style="font-size:1.15rem"><b>' + esc(shown.join(" ")) + "</b></p>" +
        '<p class="muted">' + esc(d.lines[li].ar) + "</p>";
    }
    card.innerHTML += '<div style="display:flex;gap:.5rem;flex-wrap:wrap"><input id="fb-in" placeholder="اكتب إجابتك هنا"><button class="btn btn-teal" id="fb-btn">تحقق</button></div>' +
      '<p class="quiz-feedback" id="fb-fb"></p>';
    if (d.sentences && d.sentences.length) {
      card.innerHTML += "<p class='small muted'>💡 تلميح — جملة نموذج من الحوار: <span class='ltr'>“" + esc(d.sentences[0].en) + "”</span><br>" + esc(d.sentences[0].ar) + "</p>";
    }
    el.appendChild(card);
    card.querySelector("#fb-btn").addEventListener("click", function () {
      var v = card.querySelector("#fb-in").value.trim();
      var fb = card.querySelector("#fb-fb");
      if (!v) { fb.textContent = "اكتب إجابة الأول"; fb.className = "quiz-feedback no"; return; }
      if (blanked) {
        var ok = norm(v) === norm(blanked.word);
        fb.innerHTML = ok ? "✓ صح! الكلمة هي <b class='ltr'>" + esc(blanked.word) + "</b>" :
          "الجملة الكاملة: <span class='ltr'>“" + esc(blanked.line.en) + "”</span><br>" + esc(blanked.line.ar);
        fb.className = "quiz-feedback " + (ok ? "ok" : "no");
      } else {
        fb.textContent = "✓ اتسجّلت! قارن جملتك بالنموذج في قسم الجمل تحت.";
        fb.className = "quiz-feedback ok";
      }
      try { Store.recordActivity(); } catch (e) {}
    });
  };

  // --- make-own ---
  RUNNERS["make-own"] = function (el, mode) {
    var cands = pool().filter(function (d) { return d.tryit; });
    var d = pickOne(cands.length ? cands : pool());
    if (!d) { App.showUpgrade(); return; }
    modeHead(el, mode, d, function () { rerun(el, mode, RUNNERS["make-own"]); });
    var card = mkEl("div", "card");
    if (d.tryit) {
      card.innerHTML = "<h3>🗣️ جرّبها بنفسك</h3><p><b>" + esc(d.tryit.promptAr) + "</b></p>" +
        "<p class='ltr'>" + esc(d.tryit.promptEn) + "</p>";
    } else if (d.phrasals && d.phrasals.length) {
      var p0 = d.phrasals[0];
      card.innerHTML = "<h3>🗣️ جرّبها بنفسك</h3><p><b>اكتب جملة من حياتك باستخدام الفعل المركب «" + esc(p0.verb) + "» (" + esc(p0.meaningAr) + ")</b></p>" +
        "<p class='ltr small muted'>Example: “" + esc(p0.example || "") + "”</p>";
    } else {
      card.innerHTML = "<h3>🗣️ جرّبها بنفسك</h3><p><b>اكتب جملة من حياتك عن موقف «" + esc(d.titleAr) + "»</b></p>";
    }
    card.innerHTML += '<textarea id="mo-in" rows="3" placeholder="اكتب جملتك هنا بالإنجليزي..."></textarea>' +
      '<p><button class="btn btn-teal" id="mo-btn">حفظ جملتي</button></p><p class="quiz-feedback" id="mo-fb"></p>';
    if (d.tryit) {
      card.innerHTML += "<p class='muted'>مثال للرد: <span class='ltr'>" + esc(d.tryit.replyEn) + "</span><br>" + esc(d.tryit.replyAr) + "</p>";
    }
    el.appendChild(card);
    card.querySelector("#mo-btn").addEventListener("click", function () {
      var v = card.querySelector("#mo-in").value.trim();
      var fb = card.querySelector("#mo-fb");
      if (!v) { fb.textContent = "اكتب جملتك الأول"; fb.className = "quiz-feedback no"; return; }
      Store.set("tryit:" + d.id, { text: v, at: Date.now() }).then(function () {
        fb.textContent = "✓ اتحفظت! قارنها بالمثال فوق — وجرّب تقولها بصوت عالٍ كمان.";
        fb.className = "quiz-feedback ok";
        try { Store.recordActivity(); } catch (e) {}
      });
    });
  };

  // --- flashcard drills (phrasal / idiom) ---
  function flashDrill(el, mode, kind) {
    var items = [];
    pool().forEach(function (d) {
      (kind === "pv" ? (d.phrasals || []) : (d.idioms || [])).forEach(function (x) {
        items.push({ d: d, x: x });
      });
    });
    if (!items.length) { App.showUpgrade(); return; }
    items = shuffle(items);
    var state = { i: 0, revealed: false, known: 0, total: items.length };
    Store.get("vocab", {}).then(function (v) {
      state.known = items.filter(function (it) {
        var key = (kind === "pv" ? "pv:" : "id:") + (kind === "pv" ? it.x.verb : it.x.idiom);
        return v[key] === "known";
      }).length;
      render();
    });
    function render() {
      el.innerHTML = "";
      modeHead(el, mode, items[state.i].d, function () { rerun(el, mode, function (e2, m2) { flashDrill(e2, m2, kind); }); });
      var head = mkEl("p", "card center", "بطاقة " + (state.i + 1) + " من " + state.total + " · عارف " + state.known + " لحد دلوقتي");
      el.appendChild(head);
      var it = items[state.i], x = it.x;
      var front = kind === "pv" ? x.verb : x.idiom;
      var card = mkEl("div", "flash-card");
      card.innerHTML = '<div class="verb">' + esc(front) + "</div>" +
        (state.revealed
          ? '<div class="meaning">' + esc(x.meaningAr || x.meaningEn || "") + "</div>" +
            (x.example ? '<div class="ltr small muted">“' + esc(x.example) + "”</div>" : "")
          : '<div class="muted">دوس على البطاقة عشان تشوف المعنى والمثال</div>');
      card.style.cursor = "pointer";
      card.addEventListener("click", function () { state.revealed = !state.revealed; render(); });
      el.appendChild(card);
      var row = mkEl("div");
      row.style.cssText = "display:flex;gap:.5rem;justify-content:center;margin-top:.8rem;flex-wrap:wrap";
      function mark(st, label) {
        var b = mkEl("button", "btn " + (st === "known" ? "btn-teal" : "btn-ghost"), label);
        b.addEventListener("click", function () {
          var key = (kind === "pv" ? "pv:" : "id:") + front;
          Store.markVocab(key, st).then(function () {
            if (st === "known") state.known++;
            state.i = (state.i + 1) % state.total;
            state.revealed = false;
            render();
          });
        });
        return b;
      }
      row.appendChild(mark("known", "✓ أعرفها"));
      row.appendChild(mark("unknown", "لسه مش عارفها"));
      var skip = mkEl("button", "btn btn-ghost", "تخطَّ →");
      skip.addEventListener("click", function () { state.i = (state.i + 1) % state.total; state.revealed = false; render(); });
      row.appendChild(skip);
      el.appendChild(row);
      el.appendChild(mkEl("p", "small muted center", "من حوار: " + esc(it.d.titleAr) + " · <a href='#/dialogue/" + it.d.id + "'>افتح الحوار</a>"));
    }
    render();
  }
  RUNNERS["phrasal-drill"] = function (el, mode) { flashDrill(el, mode, "pv"); };
  RUNNERS["idiom-drill"] = function (el, mode) { flashDrill(el, mode, "id"); };

  // --- order-dialogue ---
  RUNNERS["order-dialogue"] = function (el, mode) {
    var cands = pool().filter(function (d) { return d.lines.length >= 4; });
    var d = pickOne(cands);
    if (!d) { App.showUpgrade(); return; }
    modeHead(el, mode, d, function () { rerun(el, mode, RUNNERS["order-dialogue"]); });
    var n = Math.min(6, d.lines.length);
    var correct = d.lines.slice(0, n);
    var shuffled = shuffle(correct);
    var chosen = [];
    el.appendChild(mkEl("p", "card", "🔢 الأسطر دي متلخبطة — دوس عليها بالترتيب الصح اللي حصلت بيه في الحوار."));
    var btnWrap = mkEl("div");
    el.appendChild(btnWrap);
    var seqWrap = mkEl("div", "card");
    seqWrap.innerHTML = "<h4>ترتيبك:</h4>";
    var seqList = mkEl("div");
    seqWrap.appendChild(seqList);
    el.appendChild(seqWrap);
    var fb = mkEl("p", "quiz-feedback");
    el.appendChild(fb);
    function renderBtns() {
      btnWrap.innerHTML = "";
      shuffled.forEach(function (line, si) {
        if (chosen.indexOf(si) !== -1) return;
        var b = mkEl("button", "quiz-opt ltr", esc(line.en));
        b.addEventListener("click", function () {
          chosen.push(si);
          seqList.appendChild(mkEl("p", "ltr", (chosen.length) + ". " + esc(line.en)));
          renderBtns();
          if (chosen.length === n) check();
        });
        btnWrap.appendChild(b);
      });
    }
    function check() {
      var ok = 0;
      chosen.forEach(function (si, pos) { if (shuffled[si] === correct[pos]) ok++; });
      var pct = Math.round((ok / n) * 100);
      fb.innerHTML = (ok === n ? "🎉 ممتاز! الترتيب كله صح!" : "جبت " + ok + " من " + n + " في مكانها الصح.") +
        "<br>الترتيب الصح:<br>" + correct.map(function (l, i) { return (i + 1) + ". " + esc(l.en); }).join("<br>");
      fb.className = "quiz-feedback " + (ok === n ? "ok" : "no");
      Store.markComplete(d.id, pct);
    }
    var reset = mkEl("button", "btn btn-ghost", "↺ ابدأ من الأول");
    reset.addEventListener("click", function () { chosen = []; seqList.innerHTML = ""; fb.textContent = ""; renderBtns(); });
    el.appendChild(reset);
    renderBtns();
  };

  // --- zen: 5 dialogues, one quiz question each, retry only the wrong ones ---
  RUNNERS["zen"] = function (el, mode) {
    var cands = shuffle(pool().filter(function (d) { return d.q1 || d.q3; })).slice(0, 5);
    if (!cands.length) { App.showUpgrade(); return; }
    var wrong = [];
    var idx = 0, score = 0, total = 0;
    var head = mkEl("div", "card");
    head.innerHTML = "<h2>🧘 " + esc(mode.titleAr) + "</h2><p class='muted'>٥ حوارات ورا بعض، سؤال سريع على كل حوار. في الآخر هنعيد الغلط بس.</p>";
    el.appendChild(head);
    var prog = mkEl("p", "muted");
    el.appendChild(prog);
    var stage = mkEl("div");
    el.appendChild(stage);
    function runRound(list, roundLabel) {
      idx = 0; score = 0; total = list.length; wrong = [];
      prog.textContent = roundLabel + " — سؤال " + (idx + 1) + " من " + total;
      next();
    }
    function next() {
      stage.innerHTML = "";
      if (idx >= total) { finish(); return; }
      var d = cands[idx];
      prog.textContent = "سؤال " + (idx + 1) + " من " + total + " — «" + d.titleAr + "»";
      var q = d.q1 || d.q3;
      var box = mcqBox(q, function (ok) {
        if (ok) score++; else wrong.push(d);
        setTimeout(function () { idx++; next(); }, 900);
      });
      stage.appendChild(box);
      var open = mkEl("p", "small muted center", "<a href='#/dialogue/" + d.id + "' target='_blank'>راجع الحوار قبل ما تجاوب ↗</a>");
      stage.appendChild(open);
    }
    function finish() {
      stage.innerHTML = "";
      var pct = total ? Math.round((score / total) * 100) : 0;
      var html = "درجتك: <b>" + score + "/" + total + " (" + pct + "%)</b>";
      if (wrong.length) html += "<br>غلطت في " + wrong.length + " — دوس تحت عشان تعيد الغلط بس.";
      else html += "<br>🎉 ولا غلطة! ممتاز.";
      var c = finishCard(stage, "خلّصت الدفعة ✅", html);
      if (wrong.length) {
        var retry = mkEl("button", "btn btn-gold", "أعد الغلط بس (" + wrong.length + ")");
        retry.addEventListener("click", function () { cands = wrong.slice(); runRound(cands, "إعادة الغلط"); });
        c.appendChild(retry);
      }
      var again = mkEl("button", "btn btn-ghost", "دفعة جديدة 🔀");
      again.addEventListener("click", function () { rerun(el, mode, RUNNERS["zen"]); });
      c.appendChild(again);
      try { Store.recordActivity(); } catch (e) {}
    }
    runRound(cands, "الدفعة");
  };

  // --- read-aloud ---
  RUNNERS["read-aloud"] = function (el, mode) {
    var d = pickOne(pool());
    if (!d) { App.showUpgrade(); return; }
    var li = 0;
    function renderLine() {
      stopAudio();
      el.innerHTML = "";
      modeHead(el, mode, d, function () { rerun(el, mode, RUNNERS["read-aloud"]); });
      if (!srSupported()) el.appendChild(mkEl("div", "", srNote()));
      var line = d.lines[li];
      var card = mkEl("div", "card center");
      card.innerHTML = '<p class="muted">' + esc(line.speaker) + " يقول:</p>" +
        '<p class="ltr" style="font-size:1.5rem;font-weight:700;line-height:1.6">' + esc(line.en) + "</p>" +
        '<p class="muted">' + esc(line.ar) + "</p>" +
        '<p><button class="btn btn-teal" id="ra-listen">🔊 اسمعها الأول</button> ' +
        (App.speedSelectorHtml ? App.speedSelectorHtml() : "") +
        '<button class="btn btn-gold" id="ra-rec">🎙️ اقرأها بصوت عالٍ</button></p>' +
        '<div class="rec-result" id="ra-out"></div>';
      el.appendChild(card);
      card.querySelector("#ra-listen").addEventListener("click", function (ev) { App.playLine(d, li, ev.currentTarget); });
      card.querySelector("#ra-rec").addEventListener("click", function () {
        recordOnce(line.en, card.querySelector("#ra-out"), function (res) {
          if (res && res.result.score >= 80) Store.markComplete(d.id, res.result.score);
        });
      });
      var row = mkEl("div");
      row.style.cssText = "display:flex;gap:.5rem;justify-content:center;flex-wrap:wrap";
      var next = mkEl("button", "btn btn-ghost", "جملة تانية من نفس الحوار →");
      next.addEventListener("click", function () { li = (li + 1) % d.lines.length; renderLine(); });
      row.appendChild(next);
      el.appendChild(row);
    }
    renderLine();
  };

  // --- repeat-sentence ---
  RUNNERS["repeat-sentence"] = function (el, mode) {
    var d = pickOne(pool());
    if (!d) { App.showUpgrade(); return; }
    var li = Math.floor(Math.random() * d.lines.length);
    function render() {
      stopAudio();
      el.innerHTML = "";
      modeHead(el, mode, d, function () { rerun(el, mode, RUNNERS["repeat-sentence"]); });
      if (!srSupported()) el.appendChild(mkEl("div", "", srNote()));
      var line = d.lines[li];
      var card = mkEl("div", "card center");
      card.innerHTML = "<p>🔁 اسمع الجملة <b>مرة واحدة</b>، وبعدين كررها من ذاكرتك من غير ما تشوفها.</p>" +
        '<p><button class="btn btn-teal" id="rs-play">▶ اسمع الجملة</button> ' +
        (App.speedSelectorHtml ? App.speedSelectorHtml() : "") +
        '<button class="btn btn-ghost" id="rs-show">👁️ أظهر الجملة</button></p>' +
        '<p class="ltr" id="rs-text" style="display:none;font-size:1.3rem;font-weight:700">' + esc(line.en) + "</p>" +
        '<p><button class="btn btn-gold" id="rs-rec">🎙️ كررها دلوقتي</button></p>' +
        '<div class="rec-result" id="rs-out"></div>';
      el.appendChild(card);
      var played = false;
      card.querySelector("#rs-play").addEventListener("click", function (ev) {
        played = true;
        App.playLine(d, li, ev.currentTarget);
      });
      card.querySelector("#rs-show").addEventListener("click", function () {
        var t = card.querySelector("#rs-text");
        t.style.display = t.style.display === "none" ? "block" : "none";
      });
      card.querySelector("#rs-rec").addEventListener("click", function () {
        if (!played) { App.toast("اسمع الجملة الأول 🎧"); return; }
        recordOnce(line.en, card.querySelector("#rs-out"), function (res) {
          if (res && res.result.score >= 80) Store.markComplete(d.id, res.result.score);
        });
      });
      var next = mkEl("button", "btn btn-ghost", "جملة تانية →");
      next.addEventListener("click", function () { li = (li + 1) % d.lines.length; played = false; render(); });
      el.appendChild(next);
    }
    render();
  };

  /* ================= PLACEMENT (20 questions, CEFR) ================= */
  var PLACEMENT_SKILLS = ["Listening", "Reading", "Vocab", "Grammar", "Speaking", "Writing"];
  var PLACEMENT_NAMES = { Listening: "استماع", Reading: "قراءة", Vocab: "مفردات", Grammar: "قواعد", Speaking: "تحدث", Writing: "كتابة" };
  // Level descriptions in formal Arabic (فصحى) + English — used on the
  // placement result screen. The rest of the site stays in Egyptian dialect.
  var LEVEL_DESC = {
    A1: "يمكنك فهم الجمل البسيطة جداً والتحدث بها في مواقف مألوفة.",
    A2: "يمكنك التعامل مع المواقف اليومية البسيطة وفهم الجمل الواضحة.",
    B1: "يمكنك التحدث عن المواضيع المألوفة وفهم النقاط الأساسية.",
    B2: "يمكنك التحدث بطلاقة نسبية وفهم النصوص الأكثر صعوبة.",
    C1: "يمكنك استخدام اللغة الإنجليزية بمرونة ودقة في المواقف المعقدة."
  };
  var LEVEL_DESC_EN = {
    A1: "You can understand and use very simple sentences in familiar situations.",
    A2: "You can handle simple everyday situations and understand clear sentences.",
    B1: "You can talk about familiar topics and understand the main points.",
    B2: "You can speak with relative fluency and understand more difficult texts.",
    C1: "You can use English flexibly and accurately in complex situations."
  };
  // Bilingual per-question explanation (placement only): formal Arabic first,
  // English underneath. ok: correct verdict; wrong: verdict + correct answer.
  // detailAr/detailEn carry the question-specific explanation.
  // Round 3.5 (fix 3): `neutral` is for scored free-text answers (writing):
  // a preliminary assessment is not a right/wrong answer, so it must never
  // be labelled "Correct"/"Incorrect" (or صح/غلط).
  function explainHtml(ok, correctText, detailAr, detailEn, neutral) {
    var verdictAr = neutral ? "تقييم أولي لإجابتك."
      : ok ? "إجابة صحيحة. أحسنت."
      : "إجابة غير صحيحة." + (correctText ? " الإجابة الصحيحة هي: «" + esc(correctText) + "»" : "");
    var verdictEn = neutral ? "Preliminary assessment of your answer."
      : ok ? "Correct answer. Well done."
      : "Incorrect." + (correctText ? " The correct answer is: “" + esc(correctText) + "”" : "");
    return "<div class='explain-block'><p class='explain-verdict " + (ok ? "ok" : "no") + "'>" + verdictAr + "</p>" +
      "<p class='explain-en'>" + verdictEn + "</p>" +
      (detailAr ? "<p>" + detailAr + "</p>" : "") +
      (detailEn ? "<p class='explain-en ltr'>" + detailEn + "</p>" : "") + "</div>";
  }
  function skipExplainHtml() {
    return "<div class='explain-block'><p>تم تخطي هذا السؤال، ولن يُحتسب في النتيجة.</p>" +
      "<p class='explain-en'>This question was skipped and will not count toward your result.</p></div>";
  }
  // A quiz object is usable only with >=2 non-empty string options and an
  // integer `correct` index inside the options — same rule as the loadData
  // sanitizer in app.js, checked again here so a bad question can never
  // reach the test even if the data changes.
  function validQuiz(q) {
    if (!q || typeof q !== "object") return false;
    var opts = q.opts;
    if (!Array.isArray(opts) || opts.length < 2) return false;
    for (var i = 0; i < opts.length; i++) {
      if (typeof opts[i] !== "string" || !opts[i].trim()) return false;
    }
    return Number.isInteger(q.correct) && q.correct >= 0 && q.correct < opts.length;
  }
  // Levels by percentage (scale-free, so the test can grow or shrink).
  // 30-day plan start day per CEFR level — the "stage" a user starts from
  // after the placement test. Single source of truth: used by the results
  // screen and by the home level chip. Books are never the starting point.
  function stageDayFor(level) {
    return { A1: 1, A2: 5, B1: 11, B2: 18, C1: 25 }[level] || 1;
  }
  function levelFor(pct) {
    if (pct < 30) return "A1";
    if (pct < 50) return "A2";
    if (pct < 70) return "B1";
    if (pct < 85) return "B2";
    return "C1";
  }
  // Writing prompts (2 of 12 are picked at random each run).
  var WRITING_PROMPTS = [
    { ar: "اكتب رسالة قصيرة لزميلك في الشغل تأكّد فيها اجتماع بكرة الساعة ١٠ وتطلب منه يجيب التقرير.",
      en: "Write a short message to a colleague confirming the meeting tomorrow at 10 and asking them to bring the report.",
      keywords: ["meeting", "tomorrow", "10", "report"], minWords: 12 },
    { ar: "اكتب جملتين أو تلاتة تعرّف بيهم نفسك لجار جديد.",
      en: "Write 2–3 sentences introducing yourself to a new neighbour.",
      keywords: ["name", "moved", "live", "neighbour"], minWords: 12 },
    { ar: "اكتب إيميل قصير لمدرّسك تشرح فيه إنك مش هتقدر تحضر حصة بكرة وتطلب منه الواجب.",
      en: "Write a short email to your teacher explaining you cannot attend tomorrow's class and asking for the homework.",
      keywords: ["teacher", "tomorrow", "class", "homework"], minWords: 12 },
    { ar: "اكتب جملتين أو تلاتة عن اللي عملته في عطلة نهاية الأسبوع اللي فاتت.",
      en: "Write 2–3 sentences describing what you did last weekend.",
      keywords: ["weekend", "went", "saturday", "sunday"], minWords: 12 },
    { ar: "اكتب رسالة قصيرة لعيادة الدكتور تطلب فيها موعدًا يوم الثلاثاء الساعة ٤، وتشرح إن عندك ألم في ضهرك.",
      en: "Write a short message to a doctor's clinic asking for an appointment on Tuesday at 4, explaining you have back pain.",
      keywords: ["doctor", "appointment", "tuesday", "pain"], minWords: 12 },
    { ar: "اكتب جملتين أو تلاتة عن خطتك لعطلة الصيف: فين هتروح ومع مين وهتعمل إيه.",
      en: "Write 2–3 sentences about your summer holiday plan: where you will go, who with, and what you will do.",
      keywords: ["holiday", "summer", "go", "plan"], minWords: 12 },
    { ar: "اكتب رسالة قصيرة لمحل تشتكي فيها إن التليفون اللي اشتريته مش شغال وتطلب تبديله أو استرجاع فلوسك.",
      en: "Write a short message to a shop complaining that the phone you bought does not work and asking for a replacement or a refund.",
      keywords: ["phone", "work", "refund", "shop"], minWords: 12 },
    { ar: "اكتب رسالة شكر قصيرة لصديقك اللي ساعدك تنقل لبيتك الجديد.",
      en: "Write a short thank-you message to a friend who helped you move to your new house.",
      keywords: ["thank", "helped", "move", "friend"], minWords: 12 },
    { ar: "اكتب جملتين أو تلاتة تقدّم بيهم نفسك لوظيفة، وتقول خبرتك وليه عايز الشغل ده.",
      en: "Write 2–3 sentences introducing yourself for a job, saying what your experience is and why you want the job.",
      keywords: ["job", "experience", "apply", "work"], minWords: 12 },
    { ar: "اكتب جملتين أو تلاتة توصف بيهم مدينتك: إيه أحسن حاجة فيها وليه بتحب تعيش فيها.",
      en: "Write 2–3 sentences describing your city: what is the best thing about it and why you like living there.",
      keywords: ["city", "live", "like", "best"], minWords: 12 },
    { ar: "اكتب رسالة قصيرة لصديقك تقول له إنك اشتريت له هدية لعيد ميلاده وإمتى هتقابله تديهاله.",
      en: "Write a short message to a friend saying you bought them a birthday gift and when you will meet them to give it.",
      keywords: ["gift", "birthday", "bought", "meet"], minWords: 12 },
    { ar: "اكتب رسالة قصيرة لصاحب الشقة تبلّغه إن الحنفية في المطبخ بتسرّب وتطلب منه يصلّحها.",
      en: "Write a short message to your landlord reporting that the kitchen tap is leaking and asking them to fix it.",
      keywords: ["landlord", "kitchen", "leaking", "fix"], minWords: 12 }
  ];
  // Score a writing attempt: 60% keyword coverage + 40% length.
  // Returns {score, n, found, total} — labelled "تقييم أولي" in the UI.
  function scoreWriting(text, prompt) {
    var t = norm(text).replace(/\bneighbor\b/g, "neighbour");
    var n = wordsOf(t).length;
    // Round 3.4: a keyword also counts in possessive form ("tomorrow's
    // class" counts for "tomorrow") — the strict word-boundary check
    // docked 15 points for a correct answer. (Found by run 2: the teacher
    // prompt's mirror answer scored 85 instead of 100.)
    var found = prompt.keywords.filter(function (k) {
      return (" " + t + " ").indexOf(" " + k + " ") !== -1 || (" " + t + " ").indexOf(" " + k + "'s ") !== -1;
    });
    var kwPart = prompt.keywords.length ? (found.length / prompt.keywords.length) * 60 : 60;
    var lenPart = (n >= prompt.minWords && n <= 60) ? 40 : (n >= 8 ? 28 : 16);
    return { score: Math.round(kwPart + lenPart), n: n, found: found, total: prompt.keywords.length };
  }
  function levelAr(l) {
    return { A1: "مبتدئ", A2: "مبتدئ متقدم", B1: "متوسط", B2: "فوق المتوسط", C1: "متقدم" }[l] || l;
  }
  function levelEn(l) {
    return { A1: "Beginner", A2: "Elementary", B1: "Intermediate", B2: "Upper-Intermediate", C1: "Advanced" }[l] || l;
  }
  // Round 3.3 (bug 2): the placement RESULTS screen, extracted from
  // finish() so it can render from a live run OR from a saved result
  // (Store "placementResult"). `result` = {level, pct, correct, total,
  // skippedN, recDay, answers: [{skill, ok, score, skipped?}], at}.
  // `onRetake` re-renders the placement intro (retake button).
  function renderPlacementResults(container, result, onRetake) {
    var level = result.level, pct = result.pct, correct = result.correct,
        total = result.total, skippedN = result.skippedN, recDay = result.recDay;
    // Back from a guidance link must land back on THIS screen, not the
    // intro: any link clicked inside the results arms a session flag that
    // renderPlacement() reads (and clears) on its next render. Buttons
    // (e.g. retake) do not arm it.
    container.addEventListener("click", function (ev) {
      var t = ev.target;
      if (t && t.closest && t.closest("a")) {
        try { sessionStorage.setItem("kalima_show_placement_results", "1"); } catch (e) {}
      }
    });
  // ---- 3D donut pie: one slice per skill, sized by that skill's share
  // of TOTAL EARNED points (sum of numeric scores). A skill with 0
  // earned gets no slice but stays in the legend. The 3D effect is a
  // darker copy of the same slices shifted down beneath the main pie.
  var PIE_COLORS = { Listening: "#0e7490", Reading: "#c9a227", Vocab: "#2e7d32", Grammar: "#6d28d9", Speaking: "#dc2626", Writing: "#ea580c" };
  var PIE_NAMES_EN = { Listening: "Listening", Reading: "Reading", Vocab: "Vocabulary", Grammar: "Grammar", Speaking: "Speaking", Writing: "Writing" };
  function darken(hex, f) {
    var n = parseInt(hex.slice(1), 16);
    var r = Math.round(((n >> 16) & 255) * (1 - f));
    var g = Math.round(((n >> 8) & 255) * (1 - f));
    var b = Math.round((n & 255) * (1 - f));
    return "rgb(" + r + "," + g + "," + b + ")";
  }
  function polar(cx, cy, r, deg) {
    var a = (deg - 90) * Math.PI / 180;
    return [Math.round((cx + r * Math.cos(a)) * 10) / 10, Math.round((cy + r * Math.sin(a)) * 10) / 10];
  }
  function donutSlice(cx, cy, rO, rI, a0, a1) {
    if (a1 - a0 >= 359.99) {
      return "M " + (cx - rO) + " " + cy + " A " + rO + " " + rO + " 0 1 0 " + (cx + rO) + " " + cy +
        " A " + rO + " " + rO + " 0 1 0 " + (cx - rO) + " " + cy + " Z " +
        "M " + (cx - rI) + " " + cy + " A " + rI + " " + rI + " 0 1 0 " + (cx + rI) + " " + cy +
        " A " + rI + " " + rI + " 0 1 0 " + (cx - rI) + " " + cy + " Z";
    }
    var p1 = polar(cx, cy, rO, a0), p2 = polar(cx, cy, rO, a1), p3 = polar(cx, cy, rI, a1), p4 = polar(cx, cy, rI, a0);
    var large = (a1 - a0) > 180 ? 1 : 0;
    return "M " + p1.join(" ") + " A " + rO + " " + rO + " 0 " + large + " 1 " + p2.join(" ") +
      " L " + p3.join(" ") + " A " + rI + " " + rI + " 0 " + large + " 0 " + p4.join(" ") + " Z";
  }
  var earned = {};
  PLACEMENT_SKILLS.forEach(function (s) {
    earned[s] = result.answers.filter(function (a) { return a.skill === s && a.score != null; })
      .reduce(function (x, a) { return x + a.score; }, 0);
  });
  var totalEarned = PLACEMENT_SKILLS.reduce(function (x, s) { return x + earned[s]; }, 0);
  var pieSvg = (function () {
    var cx = 60, cy = 58, rO = 50, rI = 28, lift = 9;
    var slices = [], angle = 0;
    if (totalEarned > 0) {
      PLACEMENT_SKILLS.forEach(function (s) {
        if (!earned[s]) return;
        var span = earned[s] / totalEarned * 360;
        slices.push({ s: s, a0: angle, a1: angle + span });
        angle += span;
      });
    }
    var main = "", dark = "";
    if (!slices.length) {
      var grey = donutSlice(cx, cy, rO, rI, 0, 360);
      main = "<path class='pie-slice pie-empty' d='" + grey + "' fill='#d8d3c4' fill-rule='evenodd' stroke='#fff' stroke-width='1'/>";
      dark = "<path d='" + grey + "' fill='#b9b3a1' fill-rule='evenodd' stroke='#fff' stroke-width='1'/>";
    } else {
      slices.forEach(function (sl) {
        var d = donutSlice(cx, cy, rO, rI, sl.a0, sl.a1);
        main += "<path class='pie-slice' data-skill='" + sl.s + "' d='" + d + "' fill='" + PIE_COLORS[sl.s] + "' stroke='#fff' stroke-width='1'/>";
        dark += "<path d='" + d + "' fill='" + darken(PIE_COLORS[sl.s], 0.35) + "' stroke='#fff' stroke-width='1'/>";
      });
    }
    return "<div class='pie-wrap'><svg class='results-pie' viewBox='0 0 120 128'>" +
      "<g transform='translate(0," + lift + ")'>" + dark + "</g>" + main +
      "<ellipse cx='60' cy='24' rx='32' ry='9' fill='#fff' opacity='0.18'/>" +
      "<text x='60' y='62' text-anchor='middle' class='pie-num'>" + pct + "%</text>" +
      "<text x='60' y='76' text-anchor='middle' class='pie-num-sub'>النتيجة</text>" +
      "</svg></div>";
  })();
  var legend = "<div class='pie-legend'>" + PLACEMENT_SKILLS.map(function (s) {
    var rs = result.answers.filter(function (a) { return a.skill === s && a.score != null; });
    var label;
    if (!rs.length) label = "متخطَّى";
    else {
      var av = Math.round(rs.reduce(function (x, r) { return x + r.score; }, 0) / rs.length);
      var okN = rs.filter(function (r) { return r.ok; }).length;
      label = av + "% (" + okN + "/" + rs.length + ")";
    }
    return "<div class='pie-legend-row'><span class='pie-swatch' style='background:" + PIE_COLORS[s] + "'></span>" +
      "<span>" + PLACEMENT_NAMES[s] + " · " + PIE_NAMES_EN[s] + "</span><span class='pie-score'>" + label + "</span></div>";
  }).join("") + "</div>";
  // Round 3.2 (bug 4): one short formal-Arabic + English feedback
  // sentence per skill, reflecting that skill's result.
  function skillFeedback(avg, skipped) {
    if (skipped) return { ar: "تم تخطي هذه المهارة، ولن تُحتسب في النتيجة — جرّبها في المرة القادمة.", en: "This skill was skipped and does not count toward your result — try it next time." };
    if (avg >= 70) return { ar: "أداء قوي في هذه المهارة — واصل التقدم بنفس المستوى.", en: "Strong performance in this skill — keep it up." };
    if (avg >= 40) return { ar: "أداء مقبول في هذه المهارة — يحتاج إلى مزيد من التدريب.", en: "Fair performance in this skill — it needs more practice." };
    return { ar: "هذه المهارة تحتاج إلى تركيز وتدريب إضافي.", en: "This skill needs focused practice." };
  }
  // Round 3.2 (task O): per-skill improvement guidance — actionable,
  // computed from THIS run's per-skill scores, with links to real
  // in-site content at the user's level (the plan day's dialogues).
  // Days 1/7/14/21/30 have no dialogues (diagnostic/review/final),
  // so dialoguesNear walks outward from the day until it finds some.
  function dialoguesNear(day, n) {
    var out = [], seen = {};
    var order = [day];
    for (var k = 1; k < 30; k++) { order.push(day + k); order.push(day - k); }
    order.forEach(function (dd) {
      if (out.length >= n) return;
      var e = (K().plan || []).filter(function (pd) { return pd.day === dd; })[0];
      ((e && e.dialogues) || []).forEach(function (id) {
        if (out.length < n && !seen[id] && K().byId[id]) { seen[id] = true; out.push(K().byId[id]); }
      });
    });
    return out;
  }
  var levelDialogues = dialoguesNear(recDay, 2);
  if (!levelDialogues.length) levelDialogues = (K().content || []).filter(function (d) { return App.isFree(d); }).slice(0, 2);
  var harderDialogues = dialoguesNear(Math.min(30, recDay + 5), 1);
  if (!harderDialogues.length) harderDialogues = levelDialogues.slice();
  // Round 3.3 (bug 4): a guest must never be sent to a LOCKED
  // dialogue — the recommended next step would hit the paywall.
  // Guests get FREE dialogues (App.isFree) at their level: the
  // plan-day dialogues first, then free dialogues from the same
  // book, then any free dialogue (content order — deterministic).
  // Subscribers keep the plan dialogues as-is (locked allowed).
  function freeDialoguesNear(day, n) {
    var out = [], seen = {};
    function push(d) { if (d && App.isFree(d) && !seen[d.id]) { seen[d.id] = true; out.push(d); } }
    var near = dialoguesNear(day, 10);
    near.forEach(push);
    if (out.length < n) {
      var bookIds = {};
      near.forEach(function (d) { bookIds[d.book] = true; });
      (K().content || []).forEach(function (d) { if (out.length < n && bookIds[d.book]) push(d); });
      (K().content || []).forEach(function (d) { if (out.length < n) push(d); });
    }
    return out.slice(0, n);
  }
  if (!App.isSubscribed()) {
    levelDialogues = freeDialoguesNear(recDay, 2);
    harderDialogues = freeDialoguesNear(Math.min(30, recDay + 5), 1);
  }
  var GUIDE_TEXT = {
    Listening: {
      weak: { ar: "استمع إلى الحوارين التاليين وكرر كل سطر بصوت عالٍ بعد سماعه، ثم أعد الاستماع دون قراءة الترجمة.", en: "Listen to the two dialogues below and repeat each line aloud after hearing it, then listen again without reading the translation." },
      medium: { ar: "استمع إلى الحوار التالي دون قراءة الترجمة أولاً، وكرر الأسطر التي فاتتك حتى تسمعها بوضوح.", en: "Listen to the dialogue below without reading the translation first, and repeat the lines you missed until you hear them clearly." },
      strong: { ar: "أداء ممتاز في الاستماع — تحدَّ نفسك بحوار أصعب وبأسئلة بنك الامتحانات.", en: "Excellent listening — challenge yourself with a harder dialogue and the exam bank." },
      skipped: { ar: "تم تخطي مهارة الاستماع في هذا الاختبار — جرّبها الآن بالاستماع والتكرار.", en: "Listening was skipped in this test — try it now with listen and repeat." }
    },
    Reading: {
      weak: { ar: "اقرأ الحوارين التاليين ببطء، ولاحظ كيف تُستخدم الكلمات في سياقها، ثم أجب عن أسئلة الفهم على كل حوار.", en: "Read the two dialogues below slowly, notice how words are used in context, then answer the comprehension questions on each dialogue." },
      medium: { ar: "اقرأ الحوار التالي بتركيز، وحدد الفكرة الرئيسية قبل الإجابة عن الأسئلة.", en: "Read the dialogue below carefully, identify the main idea before answering the questions." },
      strong: { ar: "أداء ممتاز في القراءة — تحدَّ نفسك بحوار أصعب وبأسئلة القراءة في بنك الامتحانات.", en: "Excellent reading — challenge yourself with a harder dialogue and the reading questions in the exam bank." },
      skipped: { ar: "تم تخطي مهارة القراءة في هذا الاختبار — جرّبها الآن بأسئلة الفهم على الحوارات.", en: "Reading was skipped in this test — try it now with the comprehension questions on the dialogues." }
    },
    Vocab: {
      weak: { ar: "راجع بطاقات الأفعال المركبة والتعابير، واحفظ خمسة أفعال جديدة كل يوم مع أمثلتها، ولاحظها في الحوار التالي.", en: "Review the phrasal-verb and idiom cards, learn five new verbs a day with their examples, and notice them in the dialogue below." },
      medium: { ar: "راجع الأفعال المركبة التي أخطأت فيها، وتدرّب عليها بالبطاقات السريعة.", en: "Review the phrasal verbs you got wrong, and drill them with the flashcards." },
      strong: { ar: "أداء ممتاز في المفردات — تحدَّ نفسك بتعابير جديدة وبالاختبار المختلط.", en: "Excellent vocabulary — challenge yourself with new idioms and the mixed challenge test." },
      skipped: { ar: "تم تخطي مهارة المفردات في هذا الاختبار — جرّبها الآن ببطاقات الأفعال المركبة.", en: "Vocabulary was skipped in this test — try it now with the phrasal-verb cards." }
    },
    Grammar: {
      weak: { ar: "تدرّب على أسئلة الحوار واملأ الفراغ، ولاحظ ترتيب الكلمات في كل جملة من الحوار التالي.", en: "Practise the dialogue questions and fill-in-the-blank exercises, and notice the word order in each sentence of the dialogue below." },
      medium: { ar: "أعد أسئلة القواعد التي أخطأت فيها، وركز على الكلمة الناقصة في كل جملة.", en: "Redo the grammar questions you got wrong, focusing on the missing word in each sentence." },
      strong: { ar: "أداء ممتاز في القواعد — تحدَّ نفسك بالاختبار المختلط وبأسئلة بنك الامتحانات.", en: "Excellent grammar — challenge yourself with the mixed challenge test and the exam bank." },
      skipped: { ar: "تم تخطي مهارة القواعد في هذا الاختبار — جرّبها الآن بتمارين املأ الفراغ.", en: "Grammar was skipped in this test — try it now with the fill-in-the-blank exercises." }
    },
    Speaking: {
      weak: { ar: "سجّل كل سطر بصوتك وقارن نطقك بالنموذج، وكرر الأسطر التي حصلت فيها على درجة منخفضة، وابدأ بالحوار التالي.", en: "Record each line in your own voice and compare your pronunciation with the model, repeat the lines you scored low on, and start with the dialogue below." },
      medium: { ar: "سجّل الحوار التالي سطراً سطراً، وركز على نطق الكلمات التي صعُبت عليك.", en: "Record the dialogue below line by line, focusing on the words you found hard to pronounce." },
      strong: { ar: "أداء ممتاز في التحدث — تحدَّ نفسك بتقليد المشهد كاملاً وبالاختبار المختلط.", en: "Excellent speaking — challenge yourself by shadowing the whole scene and taking the mixed challenge test." },
      skipped: { ar: "تم تخطي مهارة التحدث في هذا الاختبار — جرّبها الآن بتسجيل سطر ومقارنة نطقك.", en: "Speaking was skipped in this test — try it now by recording a line and comparing your pronunciation." }
    },
    Writing: {
      weak: { ar: "اكتب جملاً قصيرة كل يوم عن مواقف من حياتك، وقارنها بالنموذج، وتدرّب على أسئلة الكتابة في بنك الامتحانات، وابدأ بالحوار التالي.", en: "Write short sentences every day about situations from your life, compare them with the model, practise the writing questions in the exam bank, and start with the dialogue below." },
      medium: { ar: "اكتب جملتين عن الحوار التالي بكلماتك أنت، ثم راجع عدد الكلمات والكلمات المفتاحية.", en: "Write two sentences about the dialogue below in your own words, then check the word count and keywords." },
      strong: { ar: "أداء ممتاز في الكتابة — تحدَّ نفسك بالاختبار المختلط وبأسئلة الكتابة في بنك الامتحانات.", en: "Excellent writing — challenge yourself with the mixed challenge test and the writing questions in the exam bank." },
      skipped: { ar: "تم تخطي مهارة الكتابة في هذا الاختبار — جرّبها الآن بكتابة جملة من حياتك.", en: "Writing was skipped in this test — try it now by writing a sentence from your own life." }
    }
  };
  function guideLinks(s, band) {
    var d0 = levelDialogues[0], d1 = levelDialogues[1], hd = harderDialogues[0];
    function dl(d) { return d ? { href: "#/dialogue/" + d.id, label: d.titleAr } : null; }
    var L = {
      Listening: { weak: [dl(d0), dl(d1), { href: "#/practice/listen-repeat", label: "اسمع وكرر" }],
                   medium: [dl(d0), { href: "#/practice/listen-repeat", label: "اسمع وكرر" }],
                   strong: [dl(hd), { href: "#/exam", label: "بنك الامتحانات" }],
                   skipped: [{ href: "#/practice/listen-repeat", label: "اسمع وكرر" }] },
      Reading: { weak: [dl(d0), dl(d1), { href: "#/practice/quiz", label: "أسئلة الحوار" }],
                 medium: [dl(d0), { href: "#/practice/quiz", label: "أسئلة الحوار" }],
                 strong: [dl(hd), { href: "#/exam", label: "بنك الامتحانات" }],
                 skipped: [{ href: "#/practice/quiz", label: "أسئلة الحوار" }] },
      Vocab: { weak: [{ href: "#/vocab", label: "كلماتي" }, { href: "#/practice/phrasal-drill", label: "تحدّي الأفعال المركبة" }, dl(d0)],
               medium: [{ href: "#/vocab", label: "كلماتي" }, { href: "#/practice/phrasal-drill", label: "تحدّي الأفعال المركبة" }],
               strong: [{ href: "#/practice/idiom-drill", label: "تحدّي التعابير" }, { href: "#/challenge", label: "اختبار التحدي" }],
               skipped: [{ href: "#/vocab", label: "كلماتي" }] },
      Grammar: { weak: [{ href: "#/practice/quiz", label: "أسئلة الحوار" }, { href: "#/practice/fill-blank", label: "املأ الفراغ" }, dl(d0)],
                 medium: [{ href: "#/practice/quiz", label: "أسئلة الحوار" }, { href: "#/practice/fill-blank", label: "املأ الفراغ" }],
                 strong: [{ href: "#/challenge", label: "اختبار التحدي" }, { href: "#/exam", label: "بنك الامتحانات" }],
                 skipped: [{ href: "#/practice/fill-blank", label: "املأ الفراغ" }] },
      Speaking: { weak: [{ href: "#/practice/record-compare", label: "سجّل وقارن" }, dl(d0), { href: "#/exam", label: "بنك الامتحانات" }],
                  medium: [{ href: "#/practice/record-compare", label: "سجّل وقارن" }, dl(d0)],
                  strong: [{ href: "#/challenge", label: "اختبار التحدي" }, { href: "#/practice/shadow", label: "قلّد المشهد" }],
                  skipped: [{ href: "#/practice/record-compare", label: "سجّل وقارن" }] },
      Writing: { weak: [{ href: "#/practice/make-own", label: "اكتبها بنفسك" }, { href: "#/exam", label: "بنك الامتحانات" }, dl(d0)],
                 medium: [{ href: "#/practice/make-own", label: "اكتبها بنفسك" }, { href: "#/exam", label: "بنك الامتحانات" }],
                 strong: [{ href: "#/challenge", label: "اختبار التحدي" }, { href: "#/exam", label: "بنك الامتحانات" }],
                 skipped: [{ href: "#/practice/make-own", label: "اكتبها بنفسك" }] }
    };
    return (L[s][band] || []).filter(Boolean);
  }
  function guideHtml(s, rs, avg, okN) {
    var band = !rs.length ? "skipped" : (okN === 0 || avg < 50) ? "weak" : (avg < 70 ? "medium" : "strong");
    var t = GUIDE_TEXT[s][band];
    var links = guideLinks(s, band);
    return "<div class='skill-guide'>" +
      "<p class='skill-guide-title'>كيف تحسّن هذه المهارة؟</p>" +
      "<p class='skill-guide-en ltr'>How to improve this skill?</p>" +
      "<p>" + t.ar + "</p>" +
      "<p class='skill-guide-en ltr'>" + t.en + "</p>" +
      "<p class='skill-guide-links'>" + links.map(function (l) { return "<a href='" + l.href + "'>" + esc(l.label) + "</a>"; }).join(" · ") + "</p></div>";
  }
  // from each test maker's official CEFR alignment. Where a test maker
  // publishes no mapping, the cell shows "—" + "غير محدد رسمياً" —
  // never an invented number.
  // Round 3.3 (bug 5): the TOEFL cell is labelled, not parenthetical.
  // The 0–120 range is the main value; the new 1–6 scale is a clearly
  // labelled sub-line. A2/A1 have NO official 0–120 mapping, so their
  // main value says so explicitly — the dash never sits next to a
  // range that looks invented.
  // Round 3.4 (fix 1): the A2/A1 main value now scopes the "not defined"
  // to the 0–120 scale — "غير محدد رسمياً على مقياس 0–120" — because
  // the 1–6 values ARE official ETS new-scale mappings; only the 0–120
  // mapping is unpublished for A2/A1.
  var CEFR_EQUIV = {
    C2: { ielts: "8.5–9.0", toefl: { range: "114–120", scale: "6.0" }, pte: "85–90" },
    C1: { ielts: "7.0–8.0", toefl: { range: "95–113", scale: "5.0–5.5" }, pte: "76–84" },
    B2: { ielts: "5.5–6.5", toefl: { range: "72–94", scale: "4.0–4.5" }, pte: "59–75" },
    B1: { ielts: "4.0–5.0", toefl: { range: "42–71", scale: "3.0–3.5" }, pte: "43–58" },
    A2: { ielts: null, toefl: { range: null, scale: "2.0–2.5" }, pte: "30–42" },
    A1: { ielts: null, toefl: { range: null, scale: "1.0–1.5" }, pte: "10–29" }
  };
  var EQUIV_ORDER = ["C2", "C1", "B2", "B1", "A2", "A1"];
  function equivCell(v) {
    if (v == null) return "—<span class='equiv-note'>غير محدد رسمياً</span>";
    return v;
  }
  function toeflCell(t) {
    var main = t.range ? t.range : "غير محدد رسمياً على مقياس 0–120";
    return main + "<span class='equiv-note'>المقياس الجديد (1–6): " + t.scale + "</span>";
  }
  var equivHtml = "<h3>مستواك يعادل تقريباً:</h3>" +
    "<p class='muted ltr'>Your level is approximately equivalent to:</p>" +
    "<div class='equiv-table-wrap'><table class='equiv-table'>" +
    "<thead><tr><th>المستوى<br><span class='small'>CEFR</span></th><th>IELTS<br><span class='small'>الدرجة الكلية</span></th><th>TOEFL iBT<br><span class='small'>0–120</span></th><th>PTE Academic<br><span class='small'>10–90</span></th></tr></thead><tbody>" +
    EQUIV_ORDER.map(function (lv) {
      var e = CEFR_EQUIV[lv];
      return "<tr" + (lv === level ? " class='equiv-user-row'" : "") + "><td><b>" + lv + "</b>" + (lv === level ? " ← مستواك" : "") + "</td>" +
        "<td>" + equivCell(e.ielts) + "</td>" +
        "<td>" + toeflCell(e.toefl) + "</td>" +
        "<td>" + e.pte + "</td></tr>";
    }).join("") + "</tbody></table></div>" +
    "<p class='muted'>هذه درجات تقريبية مكافئة حسب جداول المطابقة الرسمية لكل اختبار مع الإطار الأوروبي المرجعي (CEFR)، وليست توقعاً لدرجتك الفعلية في الاختبار — فكل اختبار له معاييره وشكله الخاص.</p>" +
    "<p class='muted ltr'>Approximate equivalents from each test maker's official CEFR alignment — not a prediction of your actual test score. Each test has its own format and criteria.</p>";
  var html = pieSvg +
    "<p style='font-size:1.6rem'>مستواك: <b class='gold'>" + level + " — " + levelAr(level) + "</b></p>" +
    "<p class='muted ltr'>Your level: <b>" + level + " — " + levelEn(level) + "</b></p>" +
    "<p class='muted'>" + esc(LEVEL_DESC[level]) + "</p>" +
    "<p class='muted ltr'>" + LEVEL_DESC_EN[level] + "</p>" +
    "<p>أجبت إجابة صحيحة عن <b>" + correct + " من أصل " + total + "</b> سؤال (" + pct + "%)" + (skippedN ? " · تم تخطي " + skippedN + " سؤال" : "") + "</p>" +
    "<p class='muted ltr'>You answered <b>" + correct + " out of " + total + "</b> questions correctly (" + pct + "%)." + (skippedN ? " " + skippedN + " question" + (skippedN > 1 ? "s" : "") + " skipped." : "") + "</p>" +
    legend +
    PLACEMENT_SKILLS.map(function (s) {
      var rs = result.answers.filter(function (a) { return a.skill === s && a.score != null; });
      if (!rs.length) {
        var fbSk = skillFeedback(0, true);
        return "<div class='skill-bar-row'><div class='skill-bar-label'><span>" + PLACEMENT_NAMES[s] + "</span><span>متخطَّى</span></div>" +
          "<p class='skill-feedback'>" + fbSk.ar + "</p><p class='skill-feedback-en ltr'>" + fbSk.en + "</p>" + guideHtml(s, rs, 0, 0) + "</div>";
      }
      var a = Math.round(rs.reduce(function (x, r) { return x + r.score; }, 0) / rs.length);
      var okN = rs.filter(function (r) { return r.ok; }).length;
      var fb = skillFeedback(a, false);
      return "<div class='skill-bar-row'><div class='skill-bar-label'><span>" + PLACEMENT_NAMES[s] + "</span><span>" + a + "% (" + okN + "/" + rs.length + ")</span></div>" +
        "<div class='progress-bar'><div data-w='" + a + "' style='width:0%'></div></div>" +
        "<p class='skill-feedback'>" + fb.ar + "</p><p class='skill-feedback-en ltr'>" + fb.en + "</p>" + guideHtml(s, rs, a, okN) + "</div>";
    }).join("") +
    equivHtml +
    "<p>🎯 مستواك: <b>" + level + "</b> — ابدأ من هذه المرحلة</p>" +
    "<p class='muted ltr'>Your level: <b>" + level + "</b> — start from this stage.</p>" +
    "<p><a class='btn btn-gold' href='#/plan/day-" + recDay + "'>ابدأ مرحلتك ←</a></p>" +
    "<p class='muted ltr'>Start your stage</p>" +
    "<p>🗓️ في خطة الثلاثين يوماً، ابدأ من <a href='#/plan/day-" + recDay + "'>اليوم " + recDay + "</a>.</p>" +
    "<p class='muted ltr'>In the 30-day plan, start from day " + recDay + ".</p>";
  var c = finishCard(container, "نتيجتك 🎉", html);
  var again = mkEl("button", "btn btn-ghost", "عيد الاختبار ↺");
  again.addEventListener("click", function () { if (onRetake) onRetake(); });
  c.appendChild(again);
  // Animate the skill bars now that they are in the DOM.
  setTimeout(function () {
    c.querySelectorAll(".skill-bar-row .progress-bar > div[data-w]").forEach(function (bar) {
      bar.style.width = bar.getAttribute("data-w") + "%";
    });
  }, 60);
  }

  function renderPlacement(el) {
    stopAudio();
    el.innerHTML = "";
    el.appendChild(mkEl("h2", "section-title", "اختبر مستواك 🎯"));
    el.appendChild(mkEl("p", "muted", "٢٠ سؤال — استماع، قراءة، مفردات، قواعد، تحدث، كتابة. حوالي ٧ دقايق. في الآخر هتعرف مستواك CEFR من A1 لـ C1 وهنرشّح لك تبدأ منين."));
    var start = mkEl("div", "card center");
    start.innerHTML = "<p>جاهز؟ الأسئلة مبنية على حوارات من كل الكتب.</p><button class='btn btn-gold' id='pl-start'>ابدأ الاختبار</button>";
    el.appendChild(start);

    // Round 3.3 (bug 2): the last completed result survives navigation and
    // reload. The intro shows a "نتيجتك الأخيرة" card (level, %, date)
    // with "شوف النتيجة" (restores the FULL results screen — pie,
    // equivalents table, per-skill feedback + guidance) and "عيد الاختبار"
    // (retake). Coming Back from a guidance link restores the results
    // screen directly: the results screen arms a session flag on any link
    // click inside it. The flag is read INSIDE the Store.get callback
    // below (not at render start), so it is consumed only when the saved
    // result is actually in hand to restore.
    function showSavedResults(saved) {
      el.innerHTML = "";
      el.appendChild(mkEl("h2", "section-title", "اختبر مستواك 🎯"));
      var stage2 = mkEl("div");
      el.appendChild(stage2);
      renderPlacementResults(stage2, saved, function () { renderPlacement(el); });
    }
    Store.get("placementResult", null).then(function (saved) {
      if (!saved || !saved.level || !Array.isArray(saved.answers)) {
        // Round 3.4 (fix 6): legacy save — level + % only (pre-3.3 profile),
        // no full result record. Show a retake-only card: no "شوف النتيجة",
        // because the per-skill result was never saved.
        Store.get("placement", null).then(function (legacy) {
          if (!legacy || !legacy.level) return;
          var whenL = "";
          try { whenL = new Date(legacy.at).toLocaleDateString("ar-EG"); } catch (e) {}
          var pctL = (legacy.score != null) ? legacy.score + "%" : "";
          var cardL = mkEl("div", "card center");
          cardL.innerHTML = "<h3>نتيجتك الأخيرة 🏅</h3>" +
            "<p>مستواك: <b class='gold'>" + esc(legacy.level) + " — " + esc(levelAr(legacy.level)) + "</b>" + (pctL ? " · " + pctL : "") + (whenL ? " · " + esc(whenL) : "") + "</p>" +
            "<p class='muted'>نتيجتك دي من اختبار قديم، والنتيجة الكاملة مش محفوظة — عيد الاختبار عشان تشوف التفاصيل.</p>" +
            "<p><button class='btn btn-gold' id='pl-retake-legacy'>عيد الاختبار ↺</button></p>";
          el.appendChild(cardL);
          cardL.querySelector("#pl-retake-legacy").addEventListener("click", function () { renderPlacement(el); });
        });
        return;
      }
      var when = "";
      try { when = new Date(saved.at).toLocaleDateString("ar-EG"); } catch (e) {}
      var card = mkEl("div", "card center");
      card.innerHTML = "<h3>نتيجتك الأخيرة 🏅</h3>" +
        "<p>مستواك: <b class='gold'>" + esc(saved.level) + " — " + esc(levelAr(saved.level)) + "</b> · " + saved.pct + "%" + (when ? " · " + esc(when) : "") + "</p>" +
        "<p><button class='btn btn-gold' id='pl-show-last'>شوف النتيجة</button> " +
        "<button class='btn btn-ghost' id='pl-retake'>عيد الاختبار ↺</button></p>";
      el.appendChild(card);
      card.querySelector("#pl-show-last").addEventListener("click", function () { showSavedResults(saved); });
      card.querySelector("#pl-retake").addEventListener("click", function () { renderPlacement(el); });
      // Restore the full results ONLY on a real Back/forward return
      // (App.lastNavWasBack — popstate fired before this hashchange).
      // A fresh navigation to #/placement always shows the intro; the
      // flag stays armed so a later Back still restores the results.
      var backToResults = false;
      try {
        backToResults = !!(window.App && window.App.lastNavWasBack) &&
          sessionStorage.getItem("kalima_show_placement_results") === "1";
        if (backToResults) sessionStorage.removeItem("kalima_show_placement_results");
      } catch (e) {}
      if (backToResults) showSavedResults(saved);
    });

    function buildQuestions() {
      // Task L: the test is a diagnostic built from single lines, single
      // quiz items and single verbs — NOT full-dialogue access — so it
      // draws from ALL 229 dialogues, not just the free pool. A guest still
      // cannot open a locked dialogue page (gating is untouched).
      // No duplicate inside one run: a dialogue, line, verb or quiz used by
      // one skill never reappears in another skill in the same run.
      var qs = [];
      var allDlg = K().content || [];
      var shuffled = shuffle(allDlg);
      var usedDlg = {}, usedVerbs = {}, usedLines = {};
      function markDlg(d) { usedDlg[d.id] = true; }
      function freeDlg(d) { return !usedDlg[d.id]; }
      function lineKey(en) { return norm(en); }
      function longLinesOf(d) {
        return d.lines.map(function (l, i) { return { l: l, i: i }; })
          .filter(function (o) { return o.l.en && o.l.en.trim().length >= 10 && !usedLines[lineKey(o.l.en)]; });
      }
      // 4 listening: play a line, "What did the speaker say?" + 3 distractor lines.
      // Only lines with real content (>= 10 chars) are used.
      var listenPool = shuffled.filter(function (d) {
        return freeDlg(d) && d.lines.length && d.lines.some(function (l) { return l.en && l.en.trim().length >= 10; });
      }).slice(0, 4);
      listenPool.forEach(function (d) {
        var longLines = longLinesOf(d);
        if (!longLines.length) return;
        var pick = longLines[Math.floor(Math.random() * longLines.length)];
        var line = pick.l, li = pick.i;
        markDlg(d); usedLines[lineKey(line.en)] = true;
        var distract = pickN(allDlg.filter(function (x) { return x.id !== d.id && freeDlg(x); })
          .map(function (x) { return pickOne(x.lines); }).filter(function (l) { return l && l.en && !usedLines[lineKey(l.en)] && norm(l.en) !== lineKey(line.en); })
          .map(function (l) { return l.en; }), 3);
        var opts = shuffle([line.en].concat(distract));
        qs.push({ skill: "Listening", skillAr: "استماع", d: d, li: li,
          prompt: "اسمع الجملة، وبعدين اختار اللي اتقال بالظبط:", opts: opts, correct: opts.indexOf(line.en), audio: true });
      });
      // 4 reading: q3 MCQs — only valid quiz objects (defence in depth: the
      // loadData sanitizer already dropped malformed ones, but never trust
      // the data blindly here either).
      pickN(allDlg.filter(function (d) { return validQuiz(d.q3) && freeDlg(d); }), 4).forEach(function (d) {
        markDlg(d);
        // Round 3.2 (bug 5): promptEn is only set when an Arabic prompt
        // exists and differs — otherwise the question rendered twice
        // (bold heading + identical plain line). show() also guards.
        qs.push({ skill: "Reading", skillAr: "قراءة", d: d, prompt: d.q3.promptAr || d.q3.q,
          promptEn: (d.q3.promptAr && d.q3.promptAr !== d.q3.q) ? d.q3.q : null, opts: d.q3.opts.slice(), correct: d.q3.correct });
      });
      // 4 vocabulary: correct phrasal-verb meaning (Arabic options).
      var pvAll = [];
      allDlg.forEach(function (d) { (d.phrasals || []).forEach(function (p) { pvAll.push({ p: p, d: d }); }); });
      pickN(pvAll.filter(function (e) { return freeDlg(e.d) && !usedVerbs[lineKey(e.p.verb)]; }), 4).forEach(function (e) {
        var p = e.p;
        usedVerbs[lineKey(p.verb)] = true; markDlg(e.d);
        // Round 3.5 (additional find): distractors must be unambiguous —
        // never another meaning of the SAME verb (47 verbs carry several
        // distinct meanings: "look into" is both "يتحقق من" and "يبحث في",
        // so a distractor "يبحث في" next to the correct "يتحقق من" gave
        // the question two defensible answers), and never a duplicate of
        // the correct meaning text (56 meanings are shared by 2+ verbs —
        // clicking the duplicate copy would score wrong although its text
        // is identical to the correct answer).
        var seenMeanings = {};
        seenMeanings[p.meaningAr] = true;
        var distractPool = [];
        pvAll.forEach(function (x) {
          if (norm(x.p.verb) === norm(p.verb)) return;
          if (seenMeanings[x.p.meaningAr]) return;
          seenMeanings[x.p.meaningAr] = true;
          distractPool.push(x.p.meaningAr);
        });
        var distract = pickN(distractPool, 3);
        var opts = shuffle([p.meaningAr].concat(distract));
        qs.push({ skill: "Vocab", skillAr: "مفردات", prompt: "معنى الفعل المركب «" + p.verb + "» إيه؟" + (p.example ? " — مثال: “" + p.example + "”" : ""),
          opts: opts, correct: opts.indexOf(p.meaningAr), example: p.example || "" });
      });
      // 4 grammar (fill-in-blank): blank a word in a line, 4 word options.
      // Round 3.4: keep trying dialogues until 4 are built (or the pool
      // runs out) — a dialogue whose lines yield no good blank must not
      // shrink the test below 20 questions.
      var grammarBuilt = 0;
      shuffle(allDlg.filter(function (d) { return d.lines.length && freeDlg(d) && longLinesOf(d).length; })).forEach(function (d) {
        if (grammarBuilt >= 4) return;
        var avail = longLinesOf(d);
        if (!avail.length) return;
        var line = avail[Math.floor(Math.random() * avail.length)].l;
        // Round 3.2 (bug 6): build from ONE sentence only — blanking a word
        // out of a two-sentence line produced a garbled prompt
        // ("This part ________ Do you need the original document?").
        // Round 3.3 (bug 7): blankGrammar() blanks only a content word,
        // never first/last, with same-class distractors — try each
        // sentence until one yields a good blank.
        var sents = shuffle(splitSentences(line.en).filter(function (s) { return s.split(/\s+/).length >= 4; }));
        var bg = null;
        for (var si = 0; si < sents.length && !bg; si++) bg = blankGrammar(sents[si], allDlg);
        if (!bg) return;
        markDlg(d); usedLines[lineKey(line.en)] = true;
        qs.push({ skill: "Grammar", skillAr: "قواعد", prompt: "كمّل الكلمة الناقصة:", promptEn: bg.shown,
          opts: bg.opts, correct: bg.opts.indexOf(bg.target), target: bg.target, completed: bg.completed });
        grammarBuilt++;
      });
      // 2 speaking: say a line aloud, scored with recordOnce (bestScore).
      pickN(allDlg.filter(function (d) {
        return freeDlg(d) && d.lines.length && longLinesOf(d).length;
      }), 2).forEach(function (d) {
        var longLines = longLinesOf(d);
        if (!longLines.length) return;
        var pick = longLines[Math.floor(Math.random() * longLines.length)];
        markDlg(d); usedLines[lineKey(pick.l.en)] = true;
        qs.push({ skill: "Speaking", skillAr: "تحدث", d: d, li: pick.i,
          prompt: "قول الجملة دي بصوتك:", promptEn: pick.l.en, speak: true });
      });
      // 2 writing: free-text prompts (2 of 12, random), scored on keywords + length.
      pickN(WRITING_PROMPTS, 2).forEach(function (p) {
        qs.push({ skill: "Writing", skillAr: "كتابة", prompt: p.ar, promptEn: p.en,
          keywords: p.keywords, minWords: p.minWords, write: true });
      });
      return shuffle(qs);
    }

    start.querySelector("#pl-start").addEventListener("click", function () {
      var qs = buildQuestions();
      if (qs.length < 8) { el.appendChild(mkEl("p", "card center", "مفيش أسئلة كفاية متاحة — جرّب بعد الاشتراك.")); return; }
      var idx = 0, answers = [];
      var stage = mkEl("div");
      el.innerHTML = "";
      el.appendChild(mkEl("h2", "section-title", "اختبر مستواك 🎯"));
      el.appendChild(stage);
      function show() {
        stopAudio();
        stage.innerHTML = "";
        if (idx >= qs.length) { finish(); return; }
        var q = qs[idx];
        var prog = mkEl("div", "progress-bar");
        prog.innerHTML = '<div style="width:' + Math.round((idx / qs.length) * 100) + '%"></div>';
        stage.appendChild(prog);
        stage.appendChild(mkEl("p", "muted", "سؤال " + (idx + 1) + " من " + qs.length + " · " + q.skillAr));
        var box = mkEl("div", "card");
        box.innerHTML = "<p class='quiz-q'><b>" + esc(q.prompt) + "</b></p>" +
          // Round 3.2 (bug 5): never render promptEn when it equals prompt.
          (q.promptEn && q.promptEn !== q.prompt ? "<p class='ltr'>" + esc(q.promptEn) + "</p>" : "");
        var pb = null, listenNote = null; // listening controls (bug 2 reset needs them below)
        if (q.audio) {
          // Listen button with a VISIBLE playing state (same treatment as the
          // dialogue listen buttons): while playing it shows "⏸ إيقاف" with
          // the gold playing style, and clicking it again stops playback.
          // The promise from playLine tells us whether any sound was actually
          // produced (MP3, else device voice); if neither worked, an Arabic
          // failure note is shown instead of silence.
          pb = mkEl("button", "btn btn-teal", "🔊 اسمع الجملة");
          listenNote = mkEl("p", "small muted listen-note", "اسمعها كذا مرة لو احتجت، وبعدين اختار.");
          var playing = false, playToken = 0;
          pb.addEventListener("click", function () {
            if (playing) {
              playToken++; // invalidate the in-flight promise so its late resolve can't reset the new state
              playing = false;
              App.stopAudio();
              pb.textContent = "🔊 اسمع الجملة";
              pb.classList.remove("playing");
              listenNote.textContent = "اسمعها كذا مرة لو احتجت، وبعدين اختار.";
              return;
            }
            playing = true;
            var token = ++playToken;
            pb.textContent = "⏸ إيقاف";
            pb.classList.add("playing");
            listenNote.textContent = "▶️ بيشغّل الجملة دلوقتي...";
            App.playLine(q.d, q.li, pb).then(function (ok) {
              if (token !== playToken) return; // superseded by a newer play/stop
              playing = false;
              pb.textContent = "🔊 اسمع الجملة";
              pb.classList.remove("playing");
              if (!ok) listenNote.textContent = "⚠️ الصوت مشتغلش — اتأكد إن الصوت مفتوح في جهازك وحاول تاني، أو جرّب من Chrome.";
              else listenNote.textContent = "اسمعها كذا مرة لو احتجت، وبعدين اختار.";
            });
          });
          box.appendChild(pb);
          if (App.speedSelectorHtml) box.appendChild(mkEl("span", "", App.speedSelectorHtml()));
          box.appendChild(listenNote);
        }
        var fb = mkEl("div", "quiz-feedback");
        function goNext() {
          var next = mkEl("button", "btn btn-gold", idx + 1 === qs.length ? "شوف النتيجة 🏁" : "السؤال اللي بعده →");
          next.addEventListener("click", function () { App.stopAudio(); idx++; show(); });
          box.appendChild(next);
        }
        if (q.speak) {
          // Speaking: say the line aloud; scored by recordOnce (bestScore).
          // ok = score >= 70. Skipped questions are excluded from the result.
          if (!srSupported()) box.appendChild(mkEl("div", "", srNote()));
          var recBtn = mkEl("button", "btn btn-gold", "🎙️ سجّل الجملة");
          var skipBtn = mkEl("button", "btn btn-ghost", "تخطَّ السؤال ده");
          var out = mkEl("div", "rec-result");
          var doneSpeak = false;
          recBtn.addEventListener("click", function () {
            if (doneSpeak) return;
            recordOnce(q.promptEn, out, function (res) {
              if (!res) {
                // No score (error / nothing heard): the message is already in
                // `out`; remind him the skip button still moves him forward.
                fb.innerHTML = "<div class='explain-block'><p>لم يتم تسجيل إجابة. يمكنك المحاولة مرة أخرى، أو الضغط على «تخطَّ السؤال ده» للمتابعة.</p>" +
                  "<p class='explain-en'>No answer was recorded. You can try again, or press “Skip this question” to continue.</p></div>";
                return;
              }
              doneSpeak = true;
              var sc = res.result.score;
              var okSpeak = sc >= 70;
              answers.push({ skill: q.skill, ok: okSpeak, score: sc });
              fb.innerHTML = explainHtml(okSpeak, null,
                "درجتك في النطق: <b>" + sc + "%</b>." + (okSpeak ? "" : " حاول مرة أخرى بنطق أوضح."),
                "Your pronunciation score: <b>" + sc + "%</b>." + (okSpeak ? "" : " Try again with clearer pronunciation."));
              fb.className = "quiz-feedback " + (okSpeak ? "ok" : "no");
              recBtn.disabled = true; skipBtn.disabled = true;
              goNext();
            });
          });
          skipBtn.addEventListener("click", function () {
            if (doneSpeak) return;
            doneSpeak = true;
            answers.push({ skill: q.skill, ok: false, score: null, skipped: true });
            fb.innerHTML = skipExplainHtml();
            recBtn.disabled = true; skipBtn.disabled = true;
            goNext();
          });
          var rowS = mkEl("div");
          rowS.style.cssText = "display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.6rem";
          rowS.appendChild(recBtn); rowS.appendChild(skipBtn);
          box.appendChild(rowS);
          box.appendChild(out);
          box.appendChild(fb);
          stage.appendChild(box);
          return;
        }
        if (q.write) {
          // Writing: free text, scored on keywords + length (تقييم أولي).
          // ok = score >= 60. Skippable, like speaking.
          var ta = mkEl("textarea", "");
          ta.placeholder = "اكتب إجابتك بالإنجليزي هنا...";
          ta.rows = 4;
          var submit = mkEl("button", "btn btn-gold", "✓ قيّم إجابتي");
          var skipW = mkEl("button", "btn btn-ghost", "تخطَّ السؤال ده");
          var doneWrite = false;
          submit.addEventListener("click", function () {
            if (doneWrite) return;
            var text = ta.value;
            if (!text.trim()) { fb.textContent = "اكتب إجابة الأول"; fb.className = "quiz-feedback no"; return; }
            doneWrite = true;
            var r = scoreWriting(text, q);
            var okWrite = r.score >= 60;
            answers.push({ skill: q.skill, ok: okWrite, score: r.score });
            // Round 3.5 (fix 2): list the EXPECTED keywords, so the user can
            // see what was missing — the old parenthetical showed only the
            // keywords found, i.e. "(—)" when none were used. The keyword
            // list is English, so it rides in an .ltr span (bidi safety).
            // Round 3.5 (fix 3): neutral verdict (5th arg) + neutral
            // feedback class — a preliminary score is never "Correct" or
            // "Incorrect", and never gets the red/green right/wrong styling.
            fb.innerHTML = explainHtml(okWrite, null,
              "التقييم الأولي: <b>" + r.score + "%</b>. كتبتَ " + r.n + " كلمة، وذُكرت " + r.found.length + " من أصل " + r.total + " من الكلمات المفتاحية. الكلمات المطلوبة: <span class=\"ltr\">" + esc(q.keywords.join(", ")) + "</span>." + (okWrite ? "" : " حاول إضافة مزيد من التفاصيل والكلمات المطلوبة."),
              "Preliminary score: <b>" + r.score + "%</b>. You wrote " + r.n + " words and used " + r.found.length + " of " + r.total + " keywords. Expected keywords: " + esc(q.keywords.join(", ")) + "." + (okWrite ? "" : " Try adding more detail and the required keywords."),
              true);
            fb.className = "quiz-feedback";
            ta.disabled = true; submit.disabled = true; skipW.disabled = true;
            goNext();
          });
          skipW.addEventListener("click", function () {
            if (doneWrite) return;
            doneWrite = true;
            answers.push({ skill: q.skill, ok: false, score: null, skipped: true });
            fb.innerHTML = skipExplainHtml();
            ta.disabled = true; submit.disabled = true; skipW.disabled = true;
            goNext();
          });
          box.appendChild(ta);
          var rowW = mkEl("div");
          rowW.style.cssText = "display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.6rem";
          rowW.appendChild(submit); rowW.appendChild(skipW);
          box.appendChild(rowW);
          box.appendChild(fb);
          stage.appendChild(box);
          return;
        }
        var answered = false;
        q.opts.forEach(function (opt, oi) {
          var b = mkEl("button", "quiz-opt ltr", esc(opt));
          b.addEventListener("click", function () {
            if (answered) return;
            answered = true;
            // Round 3.2 (bug 2): answering stops the listening audio — it
            // must not keep playing behind the explanation — and the listen
            // button goes back to its idle label/state.
            App.stopAudio();
            if (pb) { pb.textContent = "🔊 اسمع الجملة"; pb.classList.remove("playing"); }
            if (listenNote) listenNote.textContent = "اسمعها كذا مرة لو احتجت، وبعدين اختار.";
            var ok = oi === q.correct;
            answers.push({ skill: q.skill, ok: ok, score: ok ? 100 : 0 });
            box.querySelectorAll(".quiz-opt").forEach(function (x, xj) {
              x.disabled = true;
              if (xj === q.correct) x.classList.add("opt-correct");
              else if (x === b) x.classList.add("opt-wrong");
            });
            var correctText, detailAr, detailEn;
            if (q.skill === "Listening") {
              var heardLine = q.d.lines[q.li];
              correctText = heardLine.en;
              detailAr = "الترجمة: «" + heardLine.ar + "»";
              detailEn = "";
            } else if (q.skill === "Reading") {
              correctText = q.opts[q.correct];
              detailAr = "السؤال: " + (q.promptEn || q.prompt);
              detailEn = "Question: " + (q.promptEn || q.prompt);
            } else if (q.skill === "Vocab") {
              correctText = q.opts[q.correct];
              detailAr = q.example ? "مثال على الاستخدام: «" + q.example + "»" : "";
              detailEn = q.example ? "Example: “" + q.example + "”" : "";
            } else { // Grammar
              correctText = q.completed;
              detailAr = "الكلمة الناقصة هي: «" + q.target + "»";
              detailEn = "The missing word is: “" + q.target + "”";
            }
            fb.innerHTML = explainHtml(ok, correctText, detailAr, detailEn);
            fb.className = "quiz-feedback " + (ok ? "ok" : "no");
            goNext();
          });
          box.appendChild(b);
        });
        box.appendChild(fb);
        stage.appendChild(box);
      }
      function finish() {
        // Skipped questions (score null) are excluded from the average and
        // from the level — never divide by zero.
        var scored = answers.filter(function (a) { return a.score != null; });
        var correct = answers.filter(function (a) { return a.ok; }).length;
        var total = scored.length;
        var pct = total ? Math.round((correct / total) * 100) : 0;
        var level = levelFor(pct);
        var recDay = stageDayFor(level);
        var skippedN = answers.length - total;
        var result = { level: level, pct: pct, correct: correct, total: total,
          skippedN: skippedN, recDay: recDay, answers: answers, at: Date.now() };
        Store.savePlacement(level, pct);
        // Round 3.3 (bug 2): save the FULL result so the results screen
        // (pie, equivalents, per-skill feedback + guidance) can be restored
        // after navigation or reload — returning to #/placement no longer
        // means retaking the whole test.
        if (Store.savePlacementResult) Store.savePlacementResult(result);
        renderPlacementResults(stage, result, function () { renderPlacement(el); });
        try { Store.recordActivity(); } catch (e) {}
        try { Store.recordActivity(); } catch (e) {}
      }
      show();
    });
  }

  /* ================= VOCAB ================= */
  // Task I: the vocab list uses ALL dialogues, regardless of subscription —
  // the material is meant to be rich and visible. Dialogue access itself
  // stays gated (pool() / 25% free per book); only this list is open.
  function renderVocab(el) {
    stopAudio();
    el.innerHTML = "";
    el.appendChild(mkEl("h2", "section-title", "كلماتي 🃏"));
    el.appendChild(mkEl("p", "muted", "بطاقات الأفعال المركبة والتعابير من كل الحوارات — ٢٠ في الصفحة. دوس «أعرفها» أو «لسه» عشان نحفظ تقدّمك."));
    var tab = "pv";
    var page = 0;
    var PER = 20;
    var query = "";
    var bookFilter = "all";
    var wrap = mkEl("div");
    el.appendChild(wrap);
    var listWrap = null;
    function normKey(s) { return String(s || "").trim().toLowerCase(); }
    // Distinct items for the active tab, deduped by verb/idiom. A verb that
    // appears in several books is listed ONCE, but keeps every book it
    // appears in, so the book filter shows it under each of its books.
    function allItems() {
      var out = [], seen = {};
      (K().content || []).forEach(function (d) {
        if (tab === "pv") (d.phrasals || []).forEach(function (p) {
          var k = normKey(p.verb);
          if (!k) return;
          if (seen[k]) { if (seen[k].books.indexOf(d.book) === -1) seen[k].books.push(d.book); return; }
          var it = { kind: "pv", d: d, front: p.verb, meaning: p.meaningAr, example: p.example, book: d.book, books: [d.book] };
          seen[k] = it; out.push(it);
        });
        else (d.idioms || []).forEach(function (x) {
          var k = normKey(x.idiom);
          if (!k) return;
          if (seen[k]) { if (seen[k].books.indexOf(d.book) === -1) seen[k].books.push(d.book); return; }
          var it2 = { kind: "id", d: d, front: x.idiom, meaning: x.meaningAr || x.meaningEn, example: x.example, book: d.book, books: [d.book] };
          seen[k] = it2; out.push(it2);
        });
      });
      if (tab === "pv") (K().phrasalsExtra || []).forEach(function (p) {
        var k = normKey(p.verb);
        if (!k || seen[k]) return; seen[k] = true;
        out.push({ kind: "pv", d: null, front: p.verb, meaning: p.meaningAr, example: p.example, book: "extra", books: ["extra"], extra: true });
      });
      return out;
    }
    function totals() {
      var pv = 0, id = 0, seenPv = {}, seenId = {};
      (K().content || []).forEach(function (d) {
        (d.phrasals || []).forEach(function (p) { var k = normKey(p.verb); if (k && !seenPv[k]) { seenPv[k] = true; pv++; } });
        (d.idioms || []).forEach(function (x) { var k = normKey(x.idiom); if (k && !seenId[k]) { seenId[k] = true; id++; } });
      });
      (K().phrasalsExtra || []).forEach(function (p) { var k = normKey(p.verb); if (k && !seenPv[k]) { seenPv[k] = true; pv++; } });
      return { pv: pv, id: id };
    }
    function filtered() {
      var q = query.trim().toLowerCase();
      return allItems().filter(function (it) {
        if (bookFilter !== "all" && it.books.indexOf(bookFilter) === -1) return false;
        if (!q) return true;
        return normKey(it.front).indexOf(q) !== -1 ||
          String(it.meaning || "").toLowerCase().indexOf(q) !== -1 ||
          String(it.example || "").toLowerCase().indexOf(q) !== -1;
      });
    }
    function render() {
      wrap.innerHTML = "";
      // Prominent count header: full distinct totals, both tabs.
      var t = totals();
      wrap.appendChild(mkEl("p", "vocab-count", "⚡ " + App.arDigits(t.pv) + " فعل مركب · 💡 " + App.arDigits(t.id) + " تعبير"));
      var tabs = mkEl("div", "tabs");
      [["pv", "⚡ الأفعال المركبة"], ["id", "💡 التعابير"]].forEach(function (tt) {
        var b = mkEl("button", "btn btn-ghost" + (tab === tt[0] ? " tab-active" : ""), tt[1]);
        b.addEventListener("click", function () { tab = tt[0]; page = 0; render(); });
        tabs.appendChild(b);
      });
      wrap.appendChild(tabs);
      // Search + book filter. They live outside listWrap so typing never
      // loses focus when the list re-renders.
      var tools = mkEl("div", "vocab-tools");
      var search = mkEl("input", "vocab-search");
      search.type = "search";
      search.placeholder = "ابحث بالفعل أو المعنى أو المثال…";
      search.setAttribute("aria-label", "بحث في المفردات");
      search.value = query;
      search.addEventListener("input", function () { query = search.value; page = 0; renderList(); });
      tools.appendChild(search);
      var sel = mkEl("select", "vocab-filter");
      sel.setAttribute("aria-label", "تصفية حسب الكتاب");
      var optAll = mkEl("option", "", "كل الكتب");
      optAll.value = "all";
      sel.appendChild(optAll);
      (K().books || []).forEach(function (b) {
        var o = mkEl("option", "", esc(b.titleAr || b.id));
        o.value = b.id;
        sel.appendChild(o);
      });
      var optExtra = mkEl("option", "", "✦ إضافة KALIMA");
      optExtra.value = "extra";
      sel.appendChild(optExtra);
      sel.value = bookFilter;
      sel.addEventListener("change", function () { bookFilter = sel.value; page = 0; renderList(); });
      tools.appendChild(sel);
      wrap.appendChild(tools);
      listWrap = mkEl("div");
      wrap.appendChild(listWrap);
      renderList();
    }
    function renderList() {
      if (!listWrap) return;
      listWrap.innerHTML = "";
      var all = filtered();
      var pages = Math.max(1, Math.ceil(all.length / PER));
      if (page >= pages) page = pages - 1;
      if (page < 0) page = 0;
      Store.get("vocab", {}).then(function (v) {
        var known = all.filter(function (it) { return v[(it.kind === "pv" ? "pv:" : "id:") + it.front] === "known"; }).length;
        var counts = mkEl("p", "muted", "عارف " + App.arDigits(known) + " من " + App.arDigits(all.length) + " " + (tab === "pv" ? "فعل مركب" : "تعبير") + " · صفحة " + App.arDigits(page + 1) + " من " + App.arDigits(pages));
        listWrap.appendChild(counts);
        if (!all.length) {
          listWrap.appendChild(mkEl("p", "card center", "مفيش نتائج مطابقة — جرّب كلمة تانية أو غيّر الفلتر."));
        }
        all.slice(page * PER, page * PER + PER).forEach(function (it) {
          var key = (it.kind === "pv" ? "pv:" : "id:") + it.front;
          var card = mkEl("div", "flash-card vocab-card");
          card.innerHTML = '<div class="vocab-verb">' + esc(it.front) + "</div>" +
            '<div class="vocab-meaning">' + esc(it.meaning || "") + "</div>" +
            (it.example ? '<div class="vocab-example">“' + esc(it.example) + "”</div>" : "") +
            (it.extra
              ? '<div class="vocab-source"><span class="vocab-badge">✦ إضافة KALIMA</span></div>'
              : '<div class="vocab-source">من حوار: ' + esc(it.d.titleAr) + "</div>");
          var row = mkEl("div");
          row.style.cssText = "display:flex;gap:.5rem;justify-content:center;margin-top:.5rem;flex-wrap:wrap";
          var cur = v[key];
          var bk = mkEl("button", "btn " + (cur === "known" ? "btn-teal" : "btn-ghost"), "✓ أعرفها");
          bk.addEventListener("click", function () { Store.markVocab(key, "known").then(renderList); });
          var bu = mkEl("button", "btn " + (cur === "unknown" ? "btn-gold" : "btn-ghost"), "لسه");
          bu.addEventListener("click", function () { Store.markVocab(key, "unknown").then(renderList); });
          row.appendChild(bk); row.appendChild(bu);
          card.appendChild(row);
          listWrap.appendChild(card);
        });
        var pager = mkEl("div");
        pager.style.cssText = "display:flex;gap:.5rem;justify-content:center;margin-top:1rem";
        var prev = mkEl("button", "btn btn-ghost", "← اللي قبلها");
        prev.disabled = page === 0;
        prev.addEventListener("click", function () { page--; renderList(); });
        var next = mkEl("button", "btn btn-ghost", "اللي بعدها →");
        next.disabled = page >= pages - 1;
        next.addEventListener("click", function () { page++; renderList(); });
        pager.appendChild(prev); pager.appendChild(next);
        listWrap.appendChild(pager);
      });
    }
    render();
  }

  /* ================= EXAM BANK ================= */
  function renderPTE(el) {
    stopAudio();
    el.innerHTML = "";
    el.appendChild(mkEl("h2", "section-title", "بنك التدريب على الامتحانات 🎓"));
    el.appendChild(mkEl("p", "muted", App.arDigits((K().pte || []).length) + " سؤال تدريب على اختبارات <bdi>IELTS</bdi> و <bdi>TOEFL</bdi> و <bdi>PTE</bdi> — تحدث، استماع، قراءة، كتابة."));
    var section = "All", type = "All";
    var wrap = mkEl("div");
    el.appendChild(wrap);
    var pte = K().pte || [];
    var sections = ["All", "Speaking", "Listening", "Reading", "Writing"];
    // Task P (round 3.3): the bank lists ALL items. A guest may open the
    // free 25% (App.isBankItemFree — every 4th item within each type);
    // locked items show the lock treatment instead of a start button.
    function itemFree(it) { return subscribed() || App.isBankItemFree(it); }
    function render() {
      wrap.innerHTML = "";
      Store.get("pte", {}).then(function (done) {
        var doneCount = Object.keys(done).length;
        wrap.appendChild(mkEl("p", "muted", "حلّيت " + App.arDigits(doneCount) + " من " + App.arDigits(pte.length) + " سؤال."));
        var tabs = mkEl("div", "tabs");
        sections.forEach(function (s) {
          var b = mkEl("button", "btn btn-ghost" + (section === s ? " tab-active" : ""), s === "All" ? "الكل" : s);
          b.addEventListener("click", function () { section = s; type = "All"; render(); });
          tabs.appendChild(b);
        });
        wrap.appendChild(tabs);
        var items = pte.filter(function (it) { return section === "All" || it.section === section; });
        var types = ["All"].concat(items.map(function (it) { return it.type; }).filter(function (v, i, a) { return a.indexOf(v) === i; }));
        var sel = mkEl("select");
        sel.style.cssText = "width:100%;padding:.6rem;margin:.6rem 0";
        types.forEach(function (t) {
          var o = document.createElement("option");
          o.value = t; o.textContent = t === "All" ? "كل الأنواع" : t;
          if (t === type) o.selected = true;
          sel.appendChild(o);
        });
        sel.addEventListener("change", function () { type = sel.value; render(); });
        wrap.appendChild(sel);
        var list = items.filter(function (it) { return type === "All" || it.type === type; });
        if (!list.length) wrap.appendChild(mkEl("p", "card center", "مفيش أسئلة هنا لسه."));
        list.forEach(function (it, li) {
          var card = mkEl("div", "card");
          var locked = !itemFree(it);
          card.innerHTML = "<h3>" + esc(it.titleEn) + "</h3>" +
            '<p class="muted">' + esc(it.titleAr || "") + " · " + esc(it.section) + " · " + esc(it.type) +
            (it.time ? " · " + esc(it.time) : "") + "</p>" +
            (done[it.id] != null ? "<p><span class='badge-free'>✓ محلول — " + done[it.id] + "%</span></p>" : "") +
            (locked ? "<p><span class='badge-lock'>🔒 للمشتركين</span></p>" : "");
          if (locked) {
            var sub = mkEl("a", "btn btn-gold", "اشترك عشان تفتح السؤال ده — $٤٫٩٩/شهر");
            sub.href = "#/membership";
            card.appendChild(sub);
          } else {
            var b = mkEl("button", "btn btn-teal", "ابدأ السؤال");
            b.addEventListener("click", function () { runPTEItem(el, it, list, li); });
            card.appendChild(b);
          }
          wrap.appendChild(card);
        });
        if (!subscribed()) {
          wrap.appendChild(mkEl("p", "small muted center", App.arDigits(App.freeBankCount()) + " سؤال مجاني من أصل " + App.arDigits(pte.length) + " — <a href='#/membership'>اشترك عشان تفتح بنك التدريب على الامتحانات كامل ($٤٫٩٩/شهر)</a>."));
        }
      });
    }
    render();
  }

  function playPTEAudio(item, btn) {
    if (item.audio) {
      // Routed through the shared element (App.playUrl) so stopAudio()
      // can stop it; on a real load error, fall back to the dialogue line
      // or the prompt read aloud. A stop never triggers the fallback.
      App.playUrl(item.audio, btn).then(function (ok) {
        if (ok) return;
        var d = item.dialogueId && K().byId[item.dialogueId];
        if (d) {
          var li = 0;
          if (item.lineId) {
            d.lines.forEach(function (l, i) { if (l.id === item.lineId) li = i; });
          }
          App.playLine(d, li, btn);
        } else if (item.promptEn) { App.speak(item.promptEn, {}); }
      });
    } else if (item.dialogueId && K().byId[item.dialogueId]) {
      var d2 = K().byId[item.dialogueId];
      var li2 = 0;
      if (item.lineId) d2.lines.forEach(function (l, i) { if (l.id === item.lineId) li2 = i; });
      App.playLine(d2, li2, btn);
    } else if (item.promptEn) { App.speak(item.promptEn, {}); }
  }

  function runPTEItem(el, item, list, idx) {
    stopAudio();
    // Task P: a locked item can never be opened by a guest — not from the
    // list (no start button there) and not via "next question". Show the
    // lock card instead of the item.
    if (!subscribed() && !App.isBankItemFree(item)) {
      el.innerHTML = "";
      var price = ((window.KALIMA && KALIMA.subscription && KALIMA.subscription.price) || 4.99);
      var lock = mkEl("div", "card center");
      lock.innerHTML = "<div style='font-size:2.4rem'>🔒</div>" +
        "<h2>السؤال ده للمشتركين</h2>" +
        "<p>«" + esc(item.titleEn) + "»</p>" +
        "<p>بنك التدريب على الامتحانات فيه " + App.arDigits(App.freeBankCount()) + " سؤال مجاني من أصل " + App.arDigits((K().pte || []).length) + " — والباقي بالاشتراك الشهري.</p>" +
        "<div class='price-tag'>$" + price.toFixed(2) + " <small>/ شهر</small></div>" +
        "<p class='muted'>اشتراك شهري — إلغاء في أي وقت. الدفع لسه متوصلش: مزوّد الدفع (مثل Stripe) لسه متحددش، فالاشتراك هيتفعّل أول ما نوصّل الدفع.</p>" +
        "<p><button class='btn btn-gold' id='pte-lock-sub'>اشترك — $" + price.toFixed(2) + "/شهر</button></p>" +
        "<p><button class='btn btn-ghost' id='pte-lock-back'>رجوع للبنك ←</button></p>";
      el.appendChild(lock);
      lock.querySelector("#pte-lock-sub").addEventListener("click", function () {
        Store.set("interest", { subscribe: true, at: Date.now() }).then(function () {
          App.toast("تمام! سجّلنا اهتمامك — هنبلّغك أول ما الدفع يتوصّل");
        });
      });
      lock.querySelector("#pte-lock-back").addEventListener("click", function () { renderPTE(el); });
      return;
    }
    el.innerHTML = "";
    // Round 3.3 (bug 3): this page is rendered INSIDE the #/exam route, so
    // an <a href='#/exam'> never changes the hash and never fires
    // hashchange — the breadcrumb was dead. It is now a real button that
    // re-renders the bank list.
    var crumb = mkEl("p", "muted");
    crumb.innerHTML = "<button class='link-btn' id='pte-crumb'>← بنك التدريب على الامتحانات</button> · " + esc(item.section) + " · " + esc(item.type);
    el.appendChild(crumb);
    crumb.querySelector("#pte-crumb").addEventListener("click", function () { renderPTE(el); });
    el.appendChild(mkEl("h2", "section-title", item.titleEn));
    if (item.promptAr) el.appendChild(mkEl("p", "", esc(item.promptAr)));
    if (item.time) el.appendChild(mkEl("p", "small muted", "⏱ " + esc(item.time)));
    var card = mkEl("div", "card");
    el.appendChild(card);
    var out = mkEl("div");
    el.appendChild(out);
    function save(score, note) {
      Store.savePTE(item.id, score).then(function () {
        // "Next question" opens the NEXT item in the same bank-list order;
        // for a guest it SKIPS locked items (they may not open them); on
        // the last openable item it goes back to the bank instead.
        // (The old "رجوع للبنك" was a dead #/exam anchor — bug 3 — now a
        // real button that re-renders the list.)
        var nextIdx = -1;
        if (list) {
          for (var j = (idx == null ? -1 : idx) + 1; j < list.length; j++) {
            if (subscribed() || App.isBankItemFree(list[j])) { nextIdx = j; break; }
          }
        }
        var hasNext = nextIdx !== -1;
        var nextHtml = hasNext
          ? "<p><button class='btn btn-gold' id='pte-next'>السؤال اللي بعده →</button> <button class='btn btn-ghost' id='pte-back'>رجوع للبنك ←</button></p>"
          : "<p><button class='btn btn-gold' id='pte-back'>رجوع للبنك ←</button></p>";
        out.innerHTML = "<p class='quiz-feedback ok'>✓ اتحفظت درجتك: <b>" + score + "%</b>" + (note ? " — " + esc(note) : "") + "</p>" + nextHtml;
        var nb = out.querySelector("#pte-next");
        if (nb) nb.addEventListener("click", function () { runPTEItem(el, list[nextIdx], list, nextIdx); });
        var bb = out.querySelector("#pte-back");
        if (bb) bb.addEventListener("click", function () { renderPTE(el); });
        try { Store.recordActivity(); } catch (e) {}
      });
    }
    function recordBlock(target, label) {
      card.innerHTML = "<p class='ltr' dir='ltr' style='font-size:1.25rem;font-weight:700;line-height:1.6'>" + esc(item.promptEn) + "</p>" +
        // Round 3.2 (speed): Read Aloud (target set) gets a listen button so
        // the user can hear the sentence first, at the chosen speed.
        (target ? '<p><button class="btn btn-teal" id="pte-listen">🔊 اسمع الجملة</button> ' + (App.speedSelectorHtml ? App.speedSelectorHtml() : "") + "</p>" : "") +
        '<p><button class="btn btn-gold" id="pte-rec">🎙️ ' + esc(label || "سجّل إجابتك") + "</button></p>" +
        '<div class="rec-result" id="pte-out"></div>';
      if (target) {
        var lb = card.querySelector("#pte-listen");
        if (lb) lb.addEventListener("click", function (ev) { playPTEAudio(item, ev.currentTarget); });
      }
      if (!srSupported()) card.appendChild(mkEl("div", "", srNote()));
      card.querySelector("#pte-rec").addEventListener("click", function () {
        var o = card.querySelector("#pte-out");
        if (target) {
          recordOnce(target, o, function (res) {
            if (res) save(res.result.score);
          });
        } else {
          // No target text: session-based recording (pauses don't cut it off),
          // show transcript on Done, self-assessed save.
          if (!SR) { o.innerHTML = srNote(); return; }
          recordOnce(null, o, function (res) {
            if (!res) return; // error / no-speech text already shown
            var n = wordsOf(res.heard).length;
            o.innerHTML = "سمعك بتقول: <span class='ltr'>“" + esc(res.heard) + "”</span><br>عدد الكلمات: <b>" + n + "</b>";
            var ok = mkEl("button", "btn btn-teal", "✓ راضي عن محاولتي — احفظها");
            ok.addEventListener("click", function () { save(100, "تقييم ذاتي — محاولة مكتملة"); });
            o.appendChild(ok);
          });
        }
      });
    }

    switch (item.type) {
      case "Read Aloud":
        card.innerHTML = "<p class='muted'>اقرأ الجملة دي بصوت عالٍ زي ما هي مكتوبة.</p>";
        recordBlock(item.promptEn, "اقرأ بصوت عالٍ");
        break;
      case "Repeat Sentence": {
        card.innerHTML = "<p class='muted'>اسمع الجملة، وبعدين كررها من ذاكرتك.</p>" +
          '<p><button class="btn btn-teal" id="pte-play">▶ اسمع الجملة</button> ' + (App.speedSelectorHtml ? App.speedSelectorHtml() : "") + "</p>";
        var played = false;
        card.querySelector("#pte-play").addEventListener("click", function (ev) { played = true; playPTEAudio(item, ev.currentTarget); });
        var rb = mkEl("button", "btn btn-gold", "🎙️ كررها دلوقتي");
        rb.addEventListener("click", function () {
          if (!played) { App.toast("اسمع الجملة الأول 🎧"); return; }
          var o = mkEl("div", "rec-result");
          card.appendChild(o);
          recordOnce(item.promptEn, o, function (res) { if (res) save(res.result.score); });
        });
        card.appendChild(rb);
        if (!srSupported()) card.appendChild(mkEl("div", "", srNote()));
        break;
      }
      case "Describe Image": {
        var d = item.dialogueId && K().byId[item.dialogueId];
        var img = d ? sceneImg(d) : null;
        if (img) card.appendChild(img);
        card.innerHTML += "<p class='muted'>" + esc(item.promptEn) + "</p>";
        recordBlock(null, "اوصف الصورة بصوتك");
        break;
      }
      case "Re-tell Lecture": {
        card.innerHTML = "<p class='muted'>" + esc(item.promptEn) + "</p>" +
          '<p><button class="btn btn-teal" id="pte-play">▶ اسمع الحوار</button> ' + (App.speedSelectorHtml ? App.speedSelectorHtml() : "") + "</p>";
        card.querySelector("#pte-play").addEventListener("click", function (ev) { playPTEAudio(item, ev.currentTarget); });
        recordBlock(null, "أعد الحكاية بكلماتك");
        break;
      }
      case "Answer Short Question":
      case "Fill in the Blanks (R&W)":
      case "Fill in the Blanks (Listening)": {
        var isListen = item.type === "Fill in the Blanks (Listening)";
        var isASQ = item.type === "Answer Short Question";
        card.innerHTML = "<p class='ltr' dir='ltr' style='font-size:1.2rem;font-weight:700'>" + esc(item.promptEn) + "</p>" +
          // Round 3.2 (speed): the listening item keeps its play button, and
          // Answer Short Question gains one (reads the question aloud) —
          // both with the speed selector next to them.
          ((isListen || isASQ) ? '<p><button class="btn btn-teal" id="pte-play">▶ اسمع الجملة</button> ' + (App.speedSelectorHtml ? App.speedSelectorHtml() : "") + "</p>" : "") +
          '<div style="display:flex;gap:.5rem;flex-wrap:wrap"><input id="pte-in" placeholder="اكتب إجابتك هنا"><button class="btn btn-teal" id="pte-check">تحقق</button></div>' +
          '<p class="quiz-feedback" id="pte-fb"></p>';
        if (isListen || isASQ) card.querySelector("#pte-play").addEventListener("click", function (ev) { playPTEAudio(item, ev.currentTarget); });
        card.querySelector("#pte-check").addEventListener("click", function () {
          var v = card.querySelector("#pte-in").value.trim();
          var fb = card.querySelector("#pte-fb");
          if (!v) { fb.textContent = "اكتب إجابة الأول"; fb.className = "quiz-feedback no"; return; }
          var ok = norm(v) === norm(item.answer) || norm(item.answer || "").indexOf(norm(v)) !== -1 && norm(v).length > 1;
          fb.innerHTML = ok ? "✓ صح! الإجابة: <b class='ltr'>" + esc(item.answer || "") + "</b>"
            : "✗ الإجابة الصح: <b class='ltr'>" + esc(item.answer || "") + "</b>";
          fb.className = "quiz-feedback " + (ok ? "ok" : "no");
          save(ok ? 100 : 0);
        });
        break;
      }
      case "Summarize Written Text":
      case "Write Essay": {
        var isEssay = item.type === "Write Essay";
        var min = isEssay ? 150 : 10, max = isEssay ? 300 : 20;
        card.innerHTML = "<p class='ltr' dir='ltr'>" + esc(item.promptEn) + "</p>" +
          '<p class="muted">' + (isEssay ? "اكتب ٢٠٠–٣٠٠ كلمة." : "لخّص في جملة واحدة (١٠–٢٠ كلمة).") + "</p>" +
          '<textarea id="pte-ta" rows="6" placeholder="اكتب هنا..."></textarea>' +
          '<p><span id="pte-wc" class="small muted">٠ كلمة</span> ' +
          '<button class="btn btn-teal" id="pte-save">حفظ وتقييم أولي</button></p>' +
          '<p class="quiz-feedback" id="pte-fb"></p>';
        var ta = card.querySelector("#pte-ta");
        ta.addEventListener("input", function () {
          card.querySelector("#pte-wc").textContent = wordsOf(ta.value).length + " كلمة";
        });
        card.querySelector("#pte-save").addEventListener("click", function () {
          var n = wordsOf(ta.value).length;
          var fb = card.querySelector("#pte-fb");
          if (n < 3) { fb.textContent = "اكتب أكتر من كده الأول"; fb.className = "quiz-feedback no"; return; }
          var score = n >= min && n <= max ? 100 : (n >= min * 0.6 ? 70 : 40);
          fb.textContent = "درجة أولية حسب عدد الكلمات (" + n + " كلمة — المطلوب " + min + "–" + max + "): " + score + "%";
          fb.className = "quiz-feedback ok";
          Store.set("pte-text:" + item.id, { text: ta.value, at: Date.now() }).then(function () { save(score, "تقييم أولي بعدد الكلمات"); });
        });
        break;
      }
      case "Multiple Choice (Reading)": {
        var opts = (item.options || []).slice();
        var correct = opts.indexOf(item.answer);
        card.innerHTML = "<p class='ltr' dir='ltr' style='font-size:1.1rem'>" + esc(item.promptEn) + "</p>";
        var fb2 = mkEl("div", "quiz-feedback");
        var done2 = false;
        opts.forEach(function (opt, oi) {
          var b = mkEl("button", "quiz-opt ltr", esc(opt));
          b.addEventListener("click", function () {
            if (done2) return;
            done2 = true;
            var ok = oi === correct;
            card.querySelectorAll(".quiz-opt").forEach(function (x, xj) {
              x.disabled = true;
              if (xj === correct) x.classList.add("opt-correct");
              else if (x === b) x.classList.add("opt-wrong");
            });
            fb2.textContent = ok ? "✓ صح!" : "✗ الإجابة الصح مظللة بالأخضر";
            fb2.className = "quiz-feedback " + (ok ? "ok" : "no");
            save(ok ? 100 : 0);
          });
          card.appendChild(b);
        });
        card.appendChild(fb2);
        break;
      }
      case "Re-order Paragraphs": {
        var d3 = item.dialogueId && K().byId[item.dialogueId];
        var correctOrder = [];
        // The stored `answer` IS the correct order. Batch 1 stored
        // `options` shuffled while `answer` holds the right order, so
        // falling back to options order scored every correct attempt
        // wrong — prefer answer whenever it exists.
        if (item.answer && item.answer.length >= 2) {
          correctOrder = item.answer.slice();
        } else if (d3) {
          // Correct order = the dialogue's own line order, filtered to the given lines.
          correctOrder = d3.lines.filter(function (l) { return (item.options || []).indexOf(l.en) !== -1; }).map(function (l) { return l.en; });
        }
        if (correctOrder.length < 2) correctOrder = (item.options || []).slice();
        var shuffled3 = shuffle(item.options || []);
        var chosen3 = [];
        card.innerHTML = "<p class='muted'>دوس على الأسطر بالترتيب الصح.</p>";
        var seq = mkEl("div");
        card.appendChild(seq);
        var fb3 = mkEl("div", "quiz-feedback");
        shuffled3.forEach(function (line) {
          var b = mkEl("button", "quiz-opt ltr", esc(line));
          b.addEventListener("click", function () {
            if (chosen3.indexOf(line) !== -1) return;
            chosen3.push(line);
            b.disabled = true;
            seq.appendChild(mkEl("p", "ltr", chosen3.length + ". " + esc(line)));
            if (chosen3.length === shuffled3.length) {
              var okN = 0;
              chosen3.forEach(function (l, i) { if (l === correctOrder[i]) okN++; });
              var pct = Math.round((okN / shuffled3.length) * 100);
              fb3.innerHTML = (okN === shuffled3.length ? "🎉 الترتيب كله صح!" : "جبت " + okN + " من " + shuffled3.length + " في مكانها الصح.") +
                "<br>الترتيب الصح:<br>" + correctOrder.map(function (l, i) { return (i + 1) + ". " + esc(l); }).join("<br>");
              fb3.className = "quiz-feedback " + (okN === shuffled3.length ? "ok" : "no");
              save(pct);
            }
          });
          card.appendChild(b);
        });
        card.appendChild(fb3);
        break;
      }
      default: {
        card.innerHTML = "<p class='ltr' dir='ltr'>" + esc(item.promptEn) + "</p><p class='muted'>نوع السؤال ده لسه بيتطوّر — جرّب سؤال تاني.</p>";
        break;
      }
    }
  }

  /* ================= CHALLENGE (14 questions) ================= */
  function renderChallenge(el) {
    stopAudio();
    el.innerHTML = "";
    el.appendChild(mkEl("h2", "section-title", "اختبار التحدي 🏆"));
    el.appendChild(mkEl("p", "muted", "١٤ سؤال مختلط من كل الكتب: ٦ أسئلة فهم، ٤ املأ الفراغ (أفعال مركبة)، ٢ رتّب الحوار بعد ما تسمعه، ٢ سجّل وقارن. النتيجة بتتحفظ في تقدّمك."));
    var start = mkEl("div", "card center");
    start.innerHTML = "<p>جاهز؟ خد نفس عميق وابدأ 😄</p><button class='btn btn-gold' id='ch-start'>ابدأ التحدي</button>";
    el.appendChild(start);

    function build() {
      var all = pool();
      var qs = [];
      // 6 MCQ from q1/q3
      pickN(all.filter(function (d) { return d.q1 || d.q3; }), 6).forEach(function (d) {
        var q = d.q1 || d.q3;
        qs.push({ kind: "mcq", skill: "Reading", d: d, q: q });
      });
      // 4 fill-in-blank: blank a phrasal verb in its example sentence
      var pvOk = [];
      all.forEach(function (d) {
        (d.phrasals || []).forEach(function (p) {
          if (p.example && p.example.toLowerCase().indexOf(p.verb.toLowerCase()) !== -1) pvOk.push(p);
        });
      });
      pickN(pvOk, 4).forEach(function (p) {
        var others = pickN(pvOk.filter(function (x) { return x.verb !== p.verb; }).map(function (x) { return x.verb; }), 3);
        var opts = shuffle([p.verb].concat(others));
        var shown = p.example.replace(new RegExp(p.verb.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "________");
        qs.push({ kind: "fib", skill: "Writing", shown: shown, verb: p.verb, opts: opts, correct: opts.indexOf(p.verb) });
      });
      // 2 order-the-dialogue (listen first)
      pickN(all.filter(function (d) { return d.lines.length >= 4; }), 2).forEach(function (d) {
        qs.push({ kind: "order", skill: "Listening", d: d });
      });
      // 2 record-and-compare lines
      pickN(all.filter(function (d) { return d.lines.length; }), 2).forEach(function (d) {
        var li = Math.floor(Math.random() * d.lines.length);
        qs.push({ kind: "record", skill: "Speaking", d: d, li: li });
      });
      return shuffle(qs);
    }

    start.querySelector("#ch-start").addEventListener("click", function () {
      var qs = build();
      if (qs.length < 6) { el.appendChild(mkEl("p", "card center", "مفيش أسئلة كفاية متاحة — جرّب بعد الاشتراك.")); return; }
      var idx = 0, results = []; // {skill, score(0-100) | null if skipped}
      var stage = mkEl("div");
      el.innerHTML = "";
      el.appendChild(mkEl("h2", "section-title", "اختبار التحدي 🏆"));
      el.appendChild(stage);
      function show() {
        stopAudio();
        stage.innerHTML = "";
        if (idx >= qs.length) { finish(); return; }
        var q = qs[idx];
        var prog = mkEl("div", "progress-bar");
        prog.innerHTML = '<div style="width:' + Math.round((idx / qs.length) * 100) + '%"></div>';
        stage.appendChild(prog);
        stage.appendChild(mkEl("p", "muted", "سؤال " + (idx + 1) + " من " + qs.length + " · " + q.skill));
        var box = mkEl("div", "card");
        stage.appendChild(box);
        function next(score) { results.push({ skill: q.skill, score: score }); idx++; show(); }
        if (q.kind === "mcq") {
          var qb = mcqBox(q.q, function (ok) {
            setTimeout(function () { next(ok ? 100 : 0); }, 900);
          });
          var hint = mkEl("p", "muted", "من حوار «" + esc(q.d.titleAr) + "»");
          qb.insertBefore(hint, qb.firstChild);
          stage.appendChild(qb);
        } else if (q.kind === "fib") {
          box.innerHTML = "<p><b>كمّل الجملة بالفعل المركب الصح:</b></p><p class='ltr' style='font-size:1.15rem'>" + esc(q.shown) + "</p>";
          var fb = mkEl("div", "quiz-feedback");
          q.opts.forEach(function (opt, oi) {
            var b = mkEl("button", "quiz-opt ltr", esc(opt));
            b.addEventListener("click", function () {
              var ok = oi === q.correct;
              box.querySelectorAll(".quiz-opt").forEach(function (x, xj) {
                x.disabled = true;
                if (xj === q.correct) x.classList.add("opt-correct");
                else if (x === b) x.classList.add("opt-wrong");
              });
              fb.textContent = ok ? "✓ صح!" : "✗ الفعل الصح مظلل بالأخضر";
              fb.className = "quiz-feedback " + (ok ? "ok" : "no");
              setTimeout(function () { next(ok ? 100 : 0); }, 900);
            });
            box.appendChild(b);
          });
          box.appendChild(fb);
        } else if (q.kind === "order") {
          var n = Math.min(4, q.d.lines.length);
          var correct = q.d.lines.slice(0, n);
          var shuffled = shuffle(correct);
          var chosen = [];
          box.innerHTML = "<p><b>اسمع الحوار الأول، وبعدين رتّب الأسطر:</b> «" + esc(q.d.titleAr) + "»</p>" +
            '<p><button class="btn btn-teal" id="ch-play">▶ اسمع أول ' + n + " أسطر</button></p>";
          box.querySelector("#ch-play").addEventListener("click", function () {
            var chain = Promise.resolve();
            correct.forEach(function (l, i) { chain = chain.then(function () { return App.playLine(q.d, i); }); });
          });
          var seq = mkEl("div");
          box.appendChild(seq);
          shuffled.forEach(function (line) {
            var b = mkEl("button", "quiz-opt ltr", esc(line.en));
            b.addEventListener("click", function () {
              if (chosen.indexOf(line) !== -1) return;
              chosen.push(line);
              b.disabled = true;
              seq.appendChild(mkEl("p", "ltr", chosen.length + ". " + esc(line.en)));
              if (chosen.length === n) {
                var okN = 0;
                chosen.forEach(function (l, i) { if (l === correct[i]) okN++; });
                setTimeout(function () { next(Math.round((okN / n) * 100)); }, 600);
              }
            });
            box.appendChild(b);
          });
        } else if (q.kind === "record") {
          var line = q.d.lines[q.li];
          box.innerHTML = "<p><b>اسمع الجملة وسجّلها بصوتك:</b></p>" +
            '<p class="ltr" style="font-size:1.2rem;font-weight:700">' + esc(line.en) + "</p>" +
            '<p><button class="btn btn-teal" id="ch-listen">🔊 اسمع</button> ' +
            '<button class="btn btn-gold" id="ch-rec">🎙️ سجّل</button></p>' +
            '<div class="rec-result" id="ch-out"></div>' +
            '<p><button class="btn btn-ghost" id="ch-skip">تخطَّ السؤال ده</button></p>';
          if (!srSupported()) box.appendChild(mkEl("div", "", srNote()));
          box.querySelector("#ch-listen").addEventListener("click", function (ev) { App.playLine(q.d, q.li, ev.currentTarget); });
          box.querySelector("#ch-rec").addEventListener("click", function () {
            recordOnce(line.en, box.querySelector("#ch-out"), function (res) {
              if (res) setTimeout(function () { next(res.result.score); }, 900);
            });
          });
          box.querySelector("#ch-skip").addEventListener("click", function () { next(null); });
        }
      }
      function finish() {
        var scored = results.filter(function (r) { return r.score != null; });
        var avg = scored.length ? Math.round(scored.reduce(function (a, r) { return a + r.score; }, 0) / scored.length) : 0;
        var skills = ["Reading", "Writing", "Listening", "Speaking"];
        var skillNames = { Reading: "قراءة", Writing: "كتابة", Listening: "استماع", Speaking: "نطق" };
        var html = "<p style='font-size:1.6rem'>نتيجتك الكلية: <b class='gold'>" + avg + "%</b></p>" +
          "<p class='muted'>(" + scored.length + " سؤال محسوب" + (results.length - scored.length ? " · " + (results.length - scored.length) + " متخطَّى" : "") + ")</p>" +
          skills.map(function (s) {
            var rs = scored.filter(function (r) { return r.skill === s; });
            if (!rs.length) return "<p>" + skillNames[s] + ": — (مفيش أسئلة)</p>";
            var a = Math.round(rs.reduce(function (x, r) { return x + r.score; }, 0) / rs.length);
            return "<p>" + skillNames[s] + " — " + a + "%</p><div class='progress-bar'><div style='width:" + a + "%'></div></div>";
          }).join("");
        Store.set("challenge", { score: avg, at: Date.now() });
        var c = finishCard(stage, "نتيجة التحدي 🏆", html);
        var again = mkEl("button", "btn btn-gold", "عيد التحدي ↺");
        again.addEventListener("click", function () { renderChallenge(el); });
        var home = mkEl("a", "btn btn-ghost", "ارجع للتدريبات");
        home.href = "#/practice";
        c.appendChild(again); c.appendChild(home);
        try { Store.recordActivity(); } catch (e) {}
      }
      show();
    });
  }

  window.Practice = {
    MODES: MODES,
    renderHub: renderHub,
    renderMode: renderMode,
    renderPlacement: renderPlacement,
    renderVocab: renderVocab,
    renderPTE: renderPTE,
    renderChallenge: renderChallenge,
    stageDayFor: stageDayFor,
    splitSentences: splitSentences,
    blankGrammar: blankGrammar, // round 3.3 (bug 7) — unit-testable blanker
  };
})();
