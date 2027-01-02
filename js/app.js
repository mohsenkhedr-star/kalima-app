// KALIMA website — core app (v1). Vanilla JS SPA, hash router.
// Data: content.json (1016 dialogues), media.json, pte.json, plan.json.
// Practice views (hub/modes/placement/vocab/exam bank/challenge) live in js/practice.js.
(function () {
  "use strict";
  var CFG = window.KALIMA_CONFIG;
  var view = document.getElementById("view");
  var nav = document.getElementById("mainnav");
  var chip = document.getElementById("userchip");

  // Round 3.35 (friend feedback, phone): the tab menu ate too much
  // vertical space on mobile. Hamburger toggles it on small screens
  // (CSS hides the nav there until .open); desktop is unchanged.
  var navToggle = document.getElementById("nav-toggle");
  function setNavOpen(open) {
    if (!nav || !navToggle) return;
    nav.classList.toggle("open", !!open);
    navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    navToggle.setAttribute("aria-label", open ? "إغلاق القائمة" : "فتح القائمة");
    // Icon is inline SVG in index.html (glyph fonts rendered ☰ as a box).
  }
  if (navToggle && nav) {
    navToggle.addEventListener("click", function () {
      setNavOpen(!nav.classList.contains("open"));
    });
    // Choosing a tab closes the menu again (mobile); harmless on desktop.
    nav.addEventListener("click", function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest(".nav-link")) setNavOpen(false);
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") setNavOpen(false);
    });
  }
  window.addEventListener("hashchange", function () { setNavOpen(false); });

  // Sticky mobile placement CTA (2026-12-21): hide while typing (mobile
  // keyboard) or when a modal/dialog is open, so it never covers controls.
  document.addEventListener("focusin", function (ev) {
    var t = ev.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) {
      document.body.classList.add("sticky-cta-hidden");
    }
  });
  document.addEventListener("focusout", function () {
    setTimeout(function () {
      var t = document.activeElement;
      if (!t || !(t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) {
        document.body.classList.remove("sticky-cta-hidden");
      }
    }, 80);
  });


  window.KALIMA = window.KALIMA || {};
  KALIMA.config = CFG;
  KALIMA.subscription = CFG.SUBSCRIPTION;
  KALIMA.books = CFG.BOOKS;

  var accent = localStorage.getItem("kalima_accent") || "en-GB";
  var audioEl = null;
  var stopAll = false;
  // Round 3.3 (bug 6): safety caps for audio that never reports back.
  // If neither onend nor onerror fires, the listen button must not stay
  // stuck on "⏸ إيقاف" — the cap resolves the play as failure so the
  // button resets and the failure note shows. TTS_SAFETY_MS scales with
  // the chosen playback speed at the call site (slow speech legitimately
  // takes longer). Both are testable via window.App (the harness sets
  // them short). Defaults: TTS 10s (longest line is 108 chars ≈ 7s of
  // speech at 1x), MP3 30s (a dialogue-line clip is only a few seconds).
  var TTS_SAFETY_MS = 10000;
  var AUDIO_SAFETY_MS = 30000;
  // Generation token for all audio playback (Task G): bumped by
  // stopAudio(). Every playLine/speak callback checks it and stays silent
  // when stale, so stopping can never START audio (the old src="" onerror
  // -> tts() leak) and a stale playAll chain step can never resume.
  var audioGen = 0;

  // Playback speed (round 3.2): 1 / 0.75 / 0.5, applied to MP3 playback
  // (audioEl.playbackRate) and to the TTS fallback (utterance.rate).
  // Persisted in Store ("playbackSpeed") and mirrored in localStorage
  // ("kalima_speed") so it is available synchronously at play time and
  // survives reloads. Default 1x.
  var SPEEDS = [1, 0.75, 0.5];
  var playRate = 1;
  try {
    var savedRate = parseFloat(localStorage.getItem("kalima_speed") || "1");
    if (SPEEDS.indexOf(savedRate) !== -1) playRate = savedRate;
  } catch (e) {}
  // Reconcile with the Store value once it loads (setPlayRate writes both,
  // so they agree in practice — but Store is the canonical record).
  if (window.Store) {
    try {
      Store.get("playbackSpeed", null).then(function (v) {
        var r = parseFloat(v);
        if (SPEEDS.indexOf(r) !== -1 && r !== playRate) { playRate = r; syncSpeedSelectors(); }
      }).catch(function () {});
    } catch (e) {}
  }
  function setPlayRate(r) {
    r = parseFloat(r);
    if (SPEEDS.indexOf(r) === -1) r = 1;
    playRate = r;
    try { localStorage.setItem("kalima_speed", String(r)); } catch (e) {}
    if (window.Store) { try { Store.set("playbackSpeed", r); } catch (e) {} }
    if (audioEl) { try { audioEl.playbackRate = r; } catch (e) {} }
    syncSpeedSelectors();
  }
  function getPlayRate() { return playRate; }
  function speedLabel(r) { return r === 1 ? "طبيعي 1×" : (r === 0.75 ? "بطيء 0.75×" : "أبطأ 0.5×"); }
  // One shared speed selector, rendered next to every listen/play button
  // (dialogue lines, placement listening, exam-bank listening/speaking).
  // A single delegated change listener keeps every copy in sync, so a
  // choice made in one place applies everywhere, including later renders.
  function speedSelectorHtml() {
    return '<label class="speed-ctl">السرعة: <select class="speed-select" aria-label="سرعة التشغيل">' +
      SPEEDS.map(function (r) {
        return '<option value="' + r + '"' + (r === playRate ? " selected" : "") + ">" + speedLabel(r) + "</option>";
      }).join("") + "</select></label>";
  }
  function syncSpeedSelectors() {
    document.querySelectorAll(".speed-select").forEach(function (s) { s.value = String(playRate); });
  }
  document.addEventListener("change", function (ev) {
    var t = ev.target;
    if (t && t.classList && t.classList.contains("speed-select")) setPlayRate(t.value);
  });

  /* ---------- tiny helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function toast(msg) {
    var t = document.querySelector(".toast");
    if (t) t.remove();
    t = el("div", "toast", esc(msg));
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3200);
  }
  function navigate(route) { location.hash = "#/" + route; }
  function bookOf(id) { return CFG.BOOKS.find(function (b) { return b.id === id; }); }
  function byId(id) { return KALIMA.byId[id]; }
  function dialoguesOf(bookId) { return KALIMA.byBook[bookId] || []; }
  // Task P (round 3.3; raised to 50% round 3.19, Mohsen 2026-12-13):
  // FREE = 50% of each book, DETERMINISTIC mixed spread — every 2nd
  // dialogue by position within its book (num is 1..N unique per book),
  // so the free set covers all sections/topics, not just the start.
  // Same set on every load, for every user — never Math.random.
  // 115 free of 229 (50.2%): vol1 44, vol2-1 8, vol2-2 9, vol2-3 10,
  // vol2-4 8, vol2-5 10, vol2-6 10, vol3 16.
  function isFree(d) { return ((d.num - 1) % 4) !== 3; } // 75% free (Mohsen 2026-12-14)
  function isSubscribed() { return !!(window.Auth && Auth.user && Auth.user.subscribed); }
  // Stripe automatic activation (2026-12-14): the Payment Link must carry
  // the Firebase uid as client_reference_id so the webhook can unlock
  // exactly this account. No login = no uid = payment cannot be matched,
  // so send the user to sign in first instead of taking an orphan payment.
  function openSubscribe() {
    var u = window.Auth && Auth.user;
    if (!u || !u.uid || u.provider === "demo") {
      toast("سجّل دخولك أولًا عشان اشتراكك يتفعّل على حسابك تلقائيًا بعد الدفع");
      location.hash = "#/auth";
      return;
    }
    var link = (CFG.SUBSCRIPTION && CFG.SUBSCRIPTION.paymentLink) || "";
    var url = link + "?client_reference_id=" + encodeURIComponent(u.uid);
    if (u.email) url += "&prefilled_email=" + encodeURIComponent(u.email);
    window.open(url, "_blank", "noopener");
  }
  function isLocked(d) { return !isSubscribed() && !isFree(d); }
  function freeDialogueCount() { return (KALIMA.content || []).filter(isFree).length; }
  // Task P (round 3.3; raised to 50% round 3.19): free bank items =
  // deterministic 50% spread within EACH item type, by ID order within
  // the type (every 2nd item). 90 free of 175 (51%): each of the 11
  // types is 50–53% free. Replaces the old dialogue-linked gating.
  function isBankItemFree(it) {
    var pte = KALIMA.pte || [];
    var same = pte.filter(function (x) { return x.type === it.type; });
    same.sort(function (a, b) { return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0); });
    for (var i = 0; i < same.length; i++) if (same[i].id === it.id) return i % 4 !== 3;
    return false;
  }
  function freeBankCount() { return (KALIMA.pte || []).filter(isBankItemFree).length; }
  // Phrases free tier (round 3.8; raised to 50% round 3.19): same Task P
  // rule as the bank — every 2nd phrase by ID order within EACH category
  // (deterministic mixed spread, never random). 5,050 free of 10,100
  // (50%). Counts are always computed live, never hardcoded.
  function phraseById(id) {
    if (!id || !KALIMA.phraseById) return undefined;
    var p = KALIMA.phraseById[id];
    if (p) return p;
    // Accept zero-padded variants (DP-0001 == DP-001): the canonical IDs
    // in phrases.json / Volume 4 are "DP-" + number padded to at least
    // 3 digits, but PDF links may carry extra leading zeros.
    var m = String(id).match(/^DP-0*(\d+)$/);
    if (m) return KALIMA.phraseById["DP-" + m[1].padStart(3, "0")];
    return undefined;
  }
  function phrasesOfCat(cat) { return (KALIMA.phraseCats && KALIMA.phraseCats[cat]) || []; }
  function isPhraseFree(p) {
    var same = phrasesOfCat(p.category);
    for (var i = 0; i < same.length; i++) if (same[i].id === p.id) return i % 4 !== 3;
    return false;
  }
  function freePhraseCount() { return (KALIMA.phrases || []).filter(isPhraseFree).length; }
  // Round 3.10 (fix 4): DISPLAY order for a category — all the FREE
  // phrases first (consecutive, in original order), then the locked ones
  // (in original order), so a user entering a category sees free content
  // immediately instead of hitting locks and getting bored. The FREE SET
  // NEVER changes: isPhraseFree still reads the ORIGINAL phrasesOfCat
  // order (every 4th by index) — this only reorders a COPY for display.
  function phrasesDisplayOrder(cat) {
    var list = phrasesOfCat(cat);
    var free = [], locked = [];
    list.forEach(function (p) { (isPhraseFree(p) ? free : locked).push(p); });
    return free.concat(locked);
  }
  function freeFirst(list) {
    var free = [], locked = [];
    list.forEach(function (p) { (isPhraseFree(p) ? free : locked).push(p); });
    return free.concat(locked);
  }
  // Phrases bank themes (Volume 4 parts): every one of the 100 categories
  // belongs to exactly one theme. Slugs verified against PARTS.md.
  var PHRASE_THEMES = [
    { en: "Everyday Talk & People", ar: "الحياة اليومية والناس", cats: ["greetings", "small talk", "social", "apologies", "requests", "daily routines", "emotions & feelings", "opinions & discussion", "dating & friendship", "family & relationships", "parenting-children", "celebrations & events", "gifts & birthdays", "festivals & holidays", "religious occasions", "weddings & family events", "wedding planning", "funerals & condolences"] },
    { en: "Work & Money", ar: "العمل والمال", cats: ["work", "workplace-problems", "job-interviews", "jobs-interviews", "meetings-presentations", "networking", "business & startups", "leaving-job", "graduation-first-job", "appointments & bookings", "banking & money", "loans-credit", "insurance-claims", "retirement-planning", "tax-super", "money & economy"] },
    { en: "Study, Health & Sport", ar: "الدراسة والصحة والرياضة", cats: ["education", "school-study", "university-life", "exams-revision", "library-research", "online-courses", "health", "doctors & dentist", "gym & training", "yoga & wellbeing", "running & cycling", "sport & fitness", "team sports", "sports talk", "sports watching & fans", "music & movies", "hobbies"] },
    { en: "Home, Food & Shopping", ar: "البيت والطعام والتسوق", cats: ["food & cooking", "cooking-methods", "baking-desserts", "diets-allergies", "restaurants & cafes", "eating-out-complaints", "markets-groceries", "shopping", "shopping online", "customer-service", "housing & home", "home-repairs", "cleaning-housekeeping", "gardening-outdoors", "moving house", "buying-home", "renting-problems"] },
    { en: "Travel & the Outdoors", ar: "السفر والطبيعة", cats: ["travel", "planning-trip", "at-airport", "hotels & travel", "hotel-problems", "tours-sightseeing", "beach-nature", "transport & cities", "cars & driving", "directions & places", "weather & seasons", "environment", "environment action", "animals-nature", "pets-animals"] },
    { en: "Communication, Media & Civic Life", ar: "التواصل والإعلام والحياة المدنية", cats: ["phone", "phones & apps", "email & messaging", "social media", "tech support", "technology & internet", "video calls", "news & media", "news discussion", "politics & civic life", "politics debate", "community & volunteering", "government-services", "visas-immigration", "legal-courts", "voting-citizenship", "emergencies & safety"] },
  ];
  // "food & cooking" -> "Food & Cooking", "at-airport" -> "At Airport".
  function catName(slug) {
    return String(slug || "").replace(/-/g, " ").split(" ").map(function (w) {
      return w ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    }).join(" ");
  }
  function fmtDate(ts) { try { return new Date(ts).toLocaleDateString("ar-EG-u-nu-latn"); } catch (e) { return ""; } }

  /* ---------- speech (device TTS fallback — only for lines with no MP3) ---------- */
  // Voices load asynchronously: getVoices() is often empty on first call, and
  // picking fresh per line lets the voice drift (on Windows Chrome the old
  // default male voice kept taking over). So: wait for voices once, prefer
  // young Google/Microsoft voices, never share one voice between genders,
  // and keep the choice stable per (language, gender) for the whole session.
  var voiceCache = {}; // "en-GB/female" -> voice (only non-null choices cached)
  var voicesPromise = null;
  function voicesReady() {
    if (voicesPromise) return voicesPromise;
    voicesPromise = new Promise(function (resolve) {
      if (!("speechSynthesis" in window)) { resolve([]); return; }
      var vs = [];
      try { vs = window.speechSynthesis.getVoices() || []; } catch (e) {}
      if (vs.length) { resolve(vs); return; }
      var done = false;
      function fin() {
        if (done) return;
        done = true;
        try { resolve(window.speechSynthesis.getVoices() || []); } catch (e) { resolve([]); }
      }
      try { window.speechSynthesis.addEventListener("voiceschanged", fin); } catch (e) {}
      setTimeout(fin, 1200);
    });
    return voicesPromise;
  }
  var BAD_VOICE = /ana|child|junior|baby|kid|whisper/i;
  var VOICE_PREF = {
    female: [/google uk english female/i, /google us english female/i, /zira/i, /samantha/i, /female|woman/i],
    male: [/google uk english male/i, /google us english male/i, /\bmark\b/i, /daniel/i, /david/i, /male|\bman\b/i]
  };
  function pickVoice(lang, gender) {
    var key = lang + "/" + (gender === "female" ? "female" : "male");
    if (voiceCache[key]) return voiceCache[key];
    var vs = [];
    try { vs = window.speechSynthesis.getVoices() || []; } catch (e) {}
    if (!vs.length) return null;
    var pool = vs.filter(function (v) { return v.lang && v.lang.toLowerCase().indexOf(lang.slice(0, 2).toLowerCase()) === 0 && !BAD_VOICE.test(v.name); });
    if (!pool.length) pool = vs.filter(function (v) { return !BAD_VOICE.test(v.name); });
    if (!pool.length) pool = vs.slice();
    var exact = pool.filter(function (v) { return v.lang === lang; });
    if (exact.length) pool = exact;
    // Never reuse the voice already chosen for the other gender.
    var otherKey = lang + "/" + (gender === "female" ? "male" : "female");
    var other = voiceCache[otherKey];
    var avail = pool;
    if (other) {
      var rest = pool.filter(function (v) { return v.voiceURI !== other.voiceURI && v.name !== other.name; });
      if (rest.length) avail = rest;
    }
    var prefs = VOICE_PREF[gender === "female" ? "female" : "male"];
    var choice = null;
    for (var p = 0; p < prefs.length && !choice; p++) {
      var m = avail.filter(function (v) { return prefs[p].test(v.name); });
      if (m.length) choice = m[0];
    }
    if (!choice) choice = avail[0] || null;
    if (choice) voiceCache[key] = choice;
    return choice;
  }
  function speak(text, opts) {
    opts = opts || {};
    var gen = audioGen; // captured now; re-checked after voices load —
    // a stop during voicesReady() must not speak afterwards.
    return voicesReady().then(function () {
      return new Promise(function (resolve) {
        if (gen !== audioGen) { resolve(false); return; }
        if (!("speechSynthesis" in window)) { resolve(false); return; }
        try {
          window.speechSynthesis.cancel();
          var u = new SpeechSynthesisUtterance(text);
          u.lang = opts.lang || (accent === "en-GB" ? "en-GB" : "en-US");
          var v = pickVoice(u.lang, opts.gender);
          if (v) u.voice = v;
          u.rate = playRate; // round 3.2: the chosen playback speed (1 / 0.75 / 0.5)
          var settled = false;
          function settle(ok) {
            if (settled) return; settled = true;
            clearTimeout(estTimer); clearTimeout(safeTimer);
            resolve(ok);
          }
          u.onend = function () { settle(true); };
          u.onerror = function () { settle(false); };
          window.speechSynthesis.speak(u);
          // "Probably finished" estimate (unchanged): some voices never
          // fire onend for long lines — assume the line played through.
          var estTimer = setTimeout(function () { settle(true); }, Math.max(4000, text.length * 160));
          // Round 3.3 (bug 6): HARD safety cap — if neither onend nor
          // onerror fires at all (dead TTS, no audio device), the listen
          // button must not stay stuck on "⏸ إيقاف": resolve as failure
          // so the button resets and the failure note shows. Scales with
          // the chosen speed, because slow speech legitimately takes
          // longer. Testable via App.TTS_SAFETY_MS (harness sets it short).
          var safeTimer = setTimeout(function () { settle(false); }, TTS_SAFETY_MS / (playRate || 1));
        } catch (e) { resolve(false); }
      });
    });
  }
  function stopAudio(except) {
    stopAll = true;
    audioGen++; // invalidate every in-flight playLine/speak callback
    pauseVideo();
    // Run 20: a film clip kept playing after navigating to Podcast —
    // pauseVideo only knew .video-wrap. Pause EVERY media element.
    try { document.querySelectorAll("video, audio").forEach(function (m) { if (m === except) return; try { m.pause(); } catch (e) {} }); } catch (e) {}
    try {
      if (audioEl) {
        // Detach FIRST: setting src="" fires onerror, whose old handler
        // called tts() — stopping itself started the line speaking.
        audioEl.onended = null;
        audioEl.onerror = null;
        audioEl.pause();
        audioEl.src = "";
      }
    } catch (e) {}
    try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (e) {}
    document.querySelectorAll(".audio-btn.playing, .btn.playing").forEach(function (b) { b.classList.remove("playing"); });
  }

  /* ---------- dialogue video sync ---------- */
  // The dialogue video is a silent looped clip: it must move whenever ANY
  // dialogue audio plays (full play-all AND per-line listen), and stop when
  // playback stops or ends — otherwise line-by-line listening is a still
  // picture with sound. No-ops on pages without a video (practice modes).
  var playAllActive = false;
  function dialogueVideo() { return document.querySelector(".video-wrap video"); }
  function playVideo() {
    var v = dialogueVideo();
    if (v) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  }
  function pauseVideo() {
    var v = dialogueVideo();
    if (v) { try { v.pause(); } catch (e) {} }
  }

  /* ---------- audio playback (MP3 -> TTS fallback) ---------- */
  function playLine(d, i, btn, gen) {
    // gen: callers in a playAll chain pass the chain's generation; a
    // direct user play (no gen) starts a fresh generation and clears the
    // stop flag. A stale chain step (gen != audioGen) does NOTHING — it
    // must not reset stopAll or restart audio after a stop.
    if (gen == null) { gen = ++audioGen; stopAll = false; }
    if (gen !== audioGen) return Promise.resolve(false);
    if (btn) btn.classList.add("playing");
    playVideo();
    var line = d.lines[i];
    var media = KALIMA.media[d.id] || {};
    var urls = media.audio && media.audio[accent];
    var url = urls ? urls[i] : null;
    return new Promise(function (resolve) {
      var finished = false;
      var ttsStarted = false;
      var mp3Timer = null;
      function done(ok) { if (finished) return; finished = true; if (mp3Timer) clearTimeout(mp3Timer); if (btn) btn.classList.remove("playing"); resolve(ok); }
      function tts() {
        if (ttsStarted) return; ttsStarted = true;
        if (mp3Timer) { clearTimeout(mp3Timer); mp3Timer = null; }
        if (gen !== audioGen) { done(false); return; } // stopped: stay silent
        speak(line.en, { gender: line.gender }).then(done);
      }
      if (!url) { tts(); return; }
      try {
        if (!audioEl) audioEl = new Audio();
        audioEl.pause();
        audioEl.src = url;
        audioEl.playbackRate = playRate; // round 3.2: chosen playback speed
        audioEl.onended = function () { done(true); };
        audioEl.onerror = function () { tts(); };
        // Round 3.3 (bug 6): safety cap — an MP3 that never ends or errors
        // (stalled load, dead audio) must not leave the button stuck.
        mp3Timer = setTimeout(function () { done(false); }, AUDIO_SAFETY_MS);
        var p = audioEl.play();
        if (p && p.catch) p.catch(function () { tts(); });
      } catch (e) { tts(); }
    });
  }
  // Play a raw MP3 URL through the SHARED audio element with the same
  // generation-token guard as playLine (Task G). playPTEAudio used to
  // create its own `new Audio()` here, which stopAudio() could never stop
  // — audio leaked into the next item after navigation. Resolves false on
  // error (caller falls back); never resolves after a stop, so stopping
  // can never trigger the caller's fallback speech.
  function playUrl(url, btn) {
    var gen = ++audioGen; stopAll = false;
    if (btn) btn.classList.add("playing");
    return new Promise(function (resolve) {
      var finished = false;
      var mp3Timer = null;
      function done(ok) { if (finished) return; finished = true; if (mp3Timer) clearTimeout(mp3Timer); if (btn) btn.classList.remove("playing"); resolve(ok); }
      try {
        if (!audioEl) audioEl = new Audio();
        audioEl.pause();
        audioEl.src = url;
        audioEl.playbackRate = playRate; // round 3.2: chosen playback speed
        audioEl.onended = function () { done(true); };
        audioEl.onerror = function () { done(false); };
        // Round 3.3 (bug 6): same safety cap as playLine — a clip that
        // never ends/errors must not leave the button stuck.
        mp3Timer = setTimeout(function () { done(false); }, AUDIO_SAFETY_MS);
        var p = audioEl.play();
        if (p && p.catch) p.catch(function () { done(false); });
      } catch (e) { done(false); }
    });
  }
  function playAll(d, onLine) {
    var gen = ++audioGen; // this chain's generation; a stop bumps it
    stopAll = false;
    playAllActive = true;
    var chain = Promise.resolve();
    d.lines.forEach(function (line, i) {
      chain = chain.then(function () {
        if (stopAll || gen !== audioGen) return; // stopped: never resume
        if (onLine) onLine(i);
        var btn = document.querySelector('[data-line-btn="' + i + '"]');
        return playLine(d, i, btn, gen);
      });
    });
    return chain.then(function () { playAllActive = false; pauseVideo(); if (onLine) onLine(-1); });
  }

  /* ---------- scoring (word-level compare) ---------- */
  // The recogniser often writes a phrase differently from the book text
  // ("I am" for "I'm", "cup of" for "cuppa", "1" for "one"), even when the
  // user said the line correctly. Expand both sides to the same plain form
  // before comparing, so a correct reading is not penalised for the
  // recogniser's spelling.
  var SPOKEN_FORMS = {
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
    "kinda": "kind of", "sorta": "sort of", "yeah": "yes", "yep": "yes", "nope": "no",
    "cuppa": "cup of", "brekkie": "breakfast",
    "cannot": "can not", "ain't": "is not", "shan't": "shall not",
    "dunno": "do not know", "gimme": "give me", "lemme": "let me",
    "okay": "ok", "mister": "mr", "missis": "mrs", "doctor": "dr"
  };
  // UK/US spelling fold (audit gap 2): the recogniser may write either
  // spelling for the same spoken word ("centre" heard, "center" written),
  // so both sides fold to one canonical form before comparing. Irregular
  // pairs are listed; the regular patterns (-our/-or, -re/-er, -ise/-ize,
  // -isation/-ization, -yse/-yze, -ogue/-og, -ae-/-e-, doubled -l- in
  // travelled/cancelled, -eable/-able) are generic rules in foldSpelling.
  var SPELLING_FOLD = {
    "licence": "license", "licences": "licenses", "defence": "defense",
    "offence": "offense", "pretence": "pretense",
    "practise": "practice", "practises": "practices", "practised": "practiced", "practising": "practicing",
    "aluminium": "aluminum", "grey": "gray", "cheque": "check", "cheques": "checks",
    "kerb": "curb", "tyre": "tire", "tyres": "tires", "pyjamas": "pajamas",
    "storey": "story", "storeys": "stories", "sceptic": "skeptic", "sceptics": "skeptics",
    "sceptical": "skeptical", "sceptically": "skeptically", "scepticism": "skepticism",
    "aeroplane": "airplane", "aeroplanes": "airplanes",
    "programme": "program", "programmes": "programs",
    "enrol": "enroll", "enrols": "enrolls", "enrolment": "enrollment", "enrolments": "enrollments",
    "fulfil": "fulfill", "fulfilment": "fulfillment", "skilful": "skillful", "wilful": "willful",
    "distil": "distill", "instil": "instill", "enthral": "enthrall", "appal": "appall",
    "ageing": "aging", "judgement": "judgment", "judgements": "judgments",
    "acknowledgement": "acknowledgment", "acknowledgements": "acknowledgments",
    "mould": "mold", "moulds": "molds", "moult": "molt", "smoulder": "smolder",
    "foetus": "fetus", "foetal": "fetal", "diarrhoea": "diarrhea", "amoeba": "ameba",
    "coeliac": "celiac", "manoeuvre": "maneuver", "manoeuvres": "maneuvers",
    "towards": "toward", "afterwards": "afterward", "amongst": "among", "whilst": "while",
    "learnt": "learned", "spelt": "spelled", "burnt": "burned", "dreamt": "dreamed",
    "leapt": "leaped", "spoilt": "spoiled", "gotten": "got", "maths": "math", "mum": "mom",
    "moustache": "mustache", "plough": "plow", "draught": "draft"
  };
  // Words whose "our" is not the colour/neighbour pattern: folding them
  // would merge distinct words (four/for), so they keep their spelling.
  var OUR_KEEP = { "your": 1, "yours": 1, "four": 1, "tour": 1, "tours": 1, "pour": 1,
    "pours": 1, "sour": 1, "flour": 1, "our": 1, "ours": 1, "contour": 1, "detour": 1 };
  function foldSpelling(w) {
    if (SPELLING_FOLD[w]) return SPELLING_FOLD[w];
    if (w.length < 4) return w;
    var x = w;
    x = x.replace(/isations$/, "izations").replace(/isation$/, "ization")
         .replace(/ising$/, "izing").replace(/ised$/, "ized")
         .replace(/isers$/, "izers").replace(/iser$/, "izer").replace(/ise$/, "ize")
         .replace(/ysing$/, "yzing").replace(/ysed$/, "yzed").replace(/yse$/, "yze");
    if (!OUR_KEEP[x]) x = x.replace(/our/g, "or");
    x = x.replace(/([^aeiou])tred$/, "$1tered").replace(/([^aeiou])res$/, "$1ers")
         .replace(/([^aeiou])re$/, "$1er");
    x = x.replace(/ogues$/, "ogs").replace(/ogue$/, "og");
    x = x.replace(/ae/g, "e").replace(/^oe/, "e");
    x = x.replace(/(travel|cancel|model|label|fuel|counsel|marvel|level|signal|total|equal|rival|quarrel|panel|channel)l(ed|ing|er|ers|est|ous|ously)$/, "$1$2");
    x = x.replace(/eable$/, "able");
    return SPELLING_FOLD[x] || x;
  }
  // Digits expand to number words ("21" -> "twenty one", "105" -> "one
  // hundred five") so a digit transcript matches a written-out target and
  // vice versa; "one hundred and five" loses its "and" below to match.
  var NUM_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight",
    "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
    "seventeen", "eighteen", "nineteen"];
  var NUM_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  function numberWords(n) {
    if (n < 20) return NUM_ONES[n];
    if (n < 100) return NUM_TENS[Math.floor(n / 10)] + (n % 10 ? " " + NUM_ONES[n % 10] : "");
    if (n < 1000) return NUM_ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + numberWords(n % 100) : "");
    var scales = [[1000000000000, "trillion"], [1000000000, "billion"], [1000000, "million"], [1000, "thousand"]];
    for (var i = 0; i < scales.length; i++) {
      if (n >= scales[i][0]) {
        var q = Math.floor(n / scales[i][0]), r = n % scales[i][0];
        return numberWords(q) + " " + scales[i][1] + (r ? " " + numberWords(r) : "");
      }
    }
    return String(n);
  }
  // Years are spoken in pairs ("1928" = "nineteen twenty eight", "1940s" =
  // "nineteen forties"), not as quantities ("one thousand nine hundred
  // twenty eight"); expandForms canonicalises both digit and spelled-out
  // forms to the pair form so a correctly read year scores full marks
  // (bank audit 2026-12-21: natural year reading scored 53-71 in probes).
  function yearWords(n) {
    if (n === 2000) return "two thousand";
    var hi = Math.floor(n / 100), lo = n % 100;
    if (!lo) return numberWords(hi) + " hundred";
    if (hi === 20 && lo < 10) return "two thousand " + NUM_ONES[lo];
    if (lo < 10) return numberWords(hi) + " oh " + NUM_ONES[lo];
    return numberWords(hi) + " " + numberWords(lo);
  }
  function decadeWords(n) {
    var hi = Math.floor(n / 100), lo = n % 100;
    if (!lo) return numberWords(hi) + " hundreds";
    var tens = NUM_TENS[Math.floor(lo / 10)];
    return numberWords(hi) + " " + tens.replace(/y$/, "ies");
  }
  function smallWordValue(s) {
    var parts = s.split(" "), v = 0;
    for (var i = 0; i < parts.length; i++) {
      var a = NUM_ONES.indexOf(parts[i]), b = NUM_TENS.indexOf(parts[i]);
      v += a >= 0 ? a : (b > 0 ? b * 10 : 0);
    }
    return v;
  }
  var ORDINAL_WORDS = { "one": "first", "two": "second", "three": "third", "five": "fifth",
    "eight": "eighth", "nine": "ninth", "twelve": "twelfth" };
  function ordinalWords(n) {
    var parts = numberWords(n).split(" "), last = parts[parts.length - 1];
    if (ORDINAL_WORDS[last]) last = ORDINAL_WORDS[last];
    else if (/y$/.test(last)) last = last.slice(0, -1) + "ieth";
    else last = last + "th";
    parts[parts.length - 1] = last;
    return parts.join(" ");
  }
  function expandForms(s) {
    var out = String(s || "").toLowerCase()
      // Accents are not heard: "cafe" for "café" is the same word
      // (bank audit 2026-12-26 Dictation 114 scored 89 without the é).
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      // Curly/typographic apostrophes (don’t) are the same contraction.
      .replace(/[‘’ʼ`´]/g, "'").replace(/[“”]/g, '"');
    // Ambiguous contractions (bank audit 2026-12-26 Dictation 51-250):
    // "he's never travelled / he's written / he's been waiting" is
    // he HAS, not he is — SPOKEN_FORMS alone scored those correct
    // writings 89-90. The practice.js answerAccepted sibling already
    // accepts both readings; here the following participle/adverb
    // decides. Adjective readings (he's tired/married/interested)
    // keep "is". Same for she'd + participle = she HAD.
    var PARTICIPLE = "(?:been|gone|done|seen|written|taken|given|known|shown|chosen|spoken|broken|driven|eaten|fallen|grown|forgotten|drawn|worn|become|come|run|taught|bought|thought|caught|brought|left|kept|slept|met|paid|said|sold|told|found|heard|held|made|read|put|set|cut|hit|let|built|sent|spent|lost|won|understood|begun|drunk|sung|swum|woken|stolen|hidden|bitten|blown|flown|thrown|shaken|ridden|risen|shone|stuck|struck|dug|fed|fought|led|lent|meant|shot|sat|stood|undergone|withdrawn)";
    var ED_ADJ = { tired:1, married:1, interested:1, worried:1, bored:1,
      excited:1, surprised:1, pleased:1, used:1, believed:1, supposed:1,
      located:1, situated:1, dressed:1, closed:1, retired:1,
      divorced:1, engaged:1, scared:1, confused:1, amazed:1, delighted:1,
      satisfied:1, disappointed:1, embarrassed:1, exhausted:1, relaxed:1,
      stressed:1, shocked:1, annoyed:1, concerned:1, involved:1 };
    out = out.replace(/\b(he|she|it)'s\s+(?=(?:never|already|just|always|often|recently|finally|ever)\s+(?:\w+ed\b|been\b))/g, "$1 has ")
             .replace(new RegExp("\\b(he|she|it)'s\\s+(?=" + PARTICIPLE + "\\b)", "g"), "$1 has ")
             .replace(/\b(he|she|it)'s\s+(\w+ed)\b/g, function (m, p, w) {
               return ED_ADJ[w] ? m : p + " has " + w;
             })
             .replace(/\b(\w+)'s\s+(?=been\b)/g, "$1 has ")
             .replace(new RegExp("\\b(i|you|he|she|it|we|they)'d\\s+(?=(?:never|already|just|always|often|recently|finally|ever)\\s+(?:\\w+ed\\b|been\\b)|" + PARTICIPLE + "\\b)", "g"), "$1 had ")
             .replace(/\b(i|you|he|she|it|we|they)'d\s+(\w+ed)\b/g, function (m, p, w) {
               return ED_ADJ[w] ? m : p + " had " + w;
             });
    out = out.replace(/(\d),(\d)/g, "$1$2").replace(/(\d),(\d)/g, "$1$2");
    // "short-listed" is the same word as "shortlisted" (bank audit
    // 2026-12-27 Dictation 452 scored 87); hyphenated adjectives
    // (cutting-edge) already split the same both ways.
    out = out.replace(/\bshort[- ]listed\b/g, "shortlisted");
    // Bank audit 2026-12-26 (Dictation 1-50): equivalent time/currency
    // writings of the heard words scored 40-94 at word level ("half past
    // four" vs "4:30", "$20" vs "twenty dollars", "6.30" vs "six
    // thirty"). Canonicalise both sides to hour+minute / amount+unit.
    var HOUR_WORDS = { one:1, two:2, three:3, four:4, five:5, six:6, seven:7,
      eight:8, nine:9, ten:10, eleven:11, twelve:12 };
    out = out.replace(/\bhalf past (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g,
      function (m, h) { return (HOUR_WORDS[h] || h) + " thirty"; });
    out = out.replace(/\bquarter past (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g,
      function (m, h) { return (HOUR_WORDS[h] || h) + " fifteen"; });
    out = out.replace(/\bquarter to (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g,
      function (m, h) { var n = +(HOUR_WORDS[h] || h); return ((n + 10) % 12 + 1) + " forty five"; });
    out = out.replace(/\b(\d{1,2})[:.]00\b/g, "$1")
             .replace(/\b(\d{1,2})\.(\d{2})\b/g, "$1 $2")
             .replace(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) o'clock\b/g, "$1");
    out = out.replace(/\$\s?(\d[\d,]*)/g, "$1 dollars")
             .replace(/\u00a3\s?(\d[\d,]*)/g, "$1 pounds")
             .replace(/\u20ac\s?(\d[\d,]*)/g, "$1 euros");
    // "per cent" / "%" / "percent" are the same spoken word; the recogniser
    // writes one word (or the symbol) where the target may write two
    // (bank audit 2026-12-21: correct "sixty percent" scored 87).
    out = out.replace(/%/g, " percent ").replace(/\bper cent\b/g, "percent");
    // Emergency/phone digits are spoken digit by digit: "triple zero",
    // "000" and "zero zero zero" are the same spoken form; canonicalise
    // all three to the repeated digit words (bank audit 2026-12-22:
    // correct "zero zero zero" scored 57 vs a "triple zero" target).
    out = out.replace(/\b(double|triple) (zero|one|two|three|four|five|six|seven|eight|nine)\b/g,
      function (m, k, d) { return k === "double" ? d + " " + d : d + " " + d + " " + d; });
    out = out.replace(/\b(double|triple) (\d)\b/g, function (m, k, d) {
      var w = NUM_ONES[+d];
      return k === "double" ? w + " " + w : w + " " + w + " " + w;
    });
    out = out.replace(/\b0\d+\b/g, function (m) {
      return m.split("").map(function (d) { return NUM_ONES[+d]; }).join(" ");
    });
    out = out.replace(/\b(\d+)(?:st|nd|rd|th)\b/g, function (m, d) { return ordinalWords(parseInt(d, 10)); });
    out = out.replace(/\b(\d+)\.(\d+)\b/g, function (m, a, b) {
      return numberWords(parseInt(a, 10)) + " point " +
        b.split("").map(function (d) { return NUM_ONES[+d]; }).join(" ");
    });
    out = out.replace(/\b(1\d{3}|20\d{2})s\b/g, function (m, d) { return decadeWords(parseInt(d, 10)); });
    out = out.replace(/\b(1\d{3}|20\d{2})\b/g, function (m, d) { return yearWords(parseInt(d, 10)); });
    out = out.replace(/[a-z']+|\d+/g, function (w) {
      if (/^\d+$/.test(w)) return numberWords(parseInt(w, 10));
      w = w.replace(/^'+|'+$/g, "");
      if (!w) return "";
      if (SPOKEN_FORMS[w]) return SPOKEN_FORMS[w];
      // Generic contractions the table does not list (mustn't, there're,
      // it'll) and inaudible possessive 's (John's -> john).
      if (/n't$/.test(w)) return foldSpelling(w.slice(0, -3)) + " not";
      var m = w.match(/^(.+)'(m|re|ve|ll|d)$/);
      if (m) return foldSpelling(m[1]) + " " +
        ({ "m": "am", "re": "are", "ve": "have", "ll": "will", "d": "would" })[m[2]];
      if (/'s$/.test(w)) w = w.slice(0, -2);
      return foldSpelling(w);
    });
    out = out.replace(/\b(hundred|thousand|million|billion|trillion) and (?=(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b)/g, "$1 ");
    out = out.replace(/\b(?:a|an) (hundred|thousand|million|billion|trillion)\b/g, "one $1");
    // Spelled-out quantity forms of a year canonicalise to the pair form:
    // "one thousand nine hundred twenty eight" -> "nineteen twenty eight",
    // "two thousand twenty five" -> "twenty twenty five",
    // "twenty oh five" -> "two thousand five" (the 2005 form above).
    out = out.replace(/\btwo thousands\b/g, "twenty hundreds");
    out = out.replace(/\btwenty oh (one|two|three|four|five|six|seven|eight|nine)\b/g, "two thousand $1");
    out = out.replace(/\bone thousand (one|two|three|four|five|six|seven|eight|nine) hundred(?: ((?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?: (?:one|two|three|four|five|six|seven|eight|nine))?|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|one|two|three|four|five|six|seven|eight|nine))?\b/g,
      function (m, h, r) { return yearWords(1000 + NUM_ONES.indexOf(h) * 100 + (r ? smallWordValue(r) : 0)); });
    out = out.replace(/\btwo thousand ((?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?: (?:one|two|three|four|five|six|seven|eight|nine))?|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/g,
      "twenty $1");
    return out;
  }
  function normWords(s) {
    return expandForms(s).replace(/[^a-z0-9'\s]/g, " ").split(/\s+/).filter(Boolean);
  }
  // Ordered alignment scoring (audit gap 2): a longest-common-subsequence
  // alignment between spoken and target words, so word ORDER matters,
  // repeated target words need repeated spoken words (multiplicity), and
  // extra spoken words are penalised. Score is the Dice coefficient over
  // the alignment: 200*LCS/(target+spoken) — exact = 100, shuffled words
  // or exact-plus-nonsense-extras score well below 100. `words[i].ok`
  // marks target words matched in order, for pronGuideHtml.
  function scoreText(spoken, target) {
    var t = normWords(target), s = normWords(spoken);
    var words = t.map(function (w) { return { w: w, ok: false }; });
    if (!t.length || !s.length) return { score: 0, words: words };
    var dp = [], i, j;
    for (i = 0; i <= t.length; i++) { dp.push([]); for (j = 0; j <= s.length; j++) dp[i].push(0); }
    for (i = 1; i <= t.length; i++) {
      for (j = 1; j <= s.length; j++) {
        dp[i][j] = t[i - 1] === s[j - 1]
          ? dp[i - 1][j - 1] + 1
          : Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
    i = t.length; j = s.length;
    while (i > 0 && j > 0) {
      if (t[i - 1] === s[j - 1]) { words[i - 1].ok = true; i--; j--; }
      else if (dp[i - 1][j] >= dp[i][j - 1]) i--;
      else j--;
    }
    var score = Math.round((200 * dp[t.length][s.length]) / (t.length + s.length));
    return { score: score, words: words };
  }
  // Fisher-Yates shuffle of a copy (audit gap 4): MCQ options must not
  // sit in data order, where the correct answer is usually first.
  function shuffledCopy(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), tmp = a[i];
      a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }
  /* ---------- عبارة اليوم answer check (audit gap 7) ---------- */
  // The stored meaning is formal Arabic; learners answer in Egyptian (or
  // other dialect) Arabic. Normalise hamza/ة/ي, fold dialect synonyms and
  // whole greeting phrases to the formal form, then require covering a
  // proportion of the DISTINCT content words — repeating one stored word
  // twice no longer passes, and a word salad is held back by precision.
  var AR_SYNONYMS = {
    // Run 42: «الطرق مزحلقة، سوق على مهلك» rejected for icy roads.
    "مزحلقه": "جليديه", "مزحلق": "جليديه", "بتزحلق": "جليديه", "زحلقه": "جليديه",
    "سوق": "قد", "مهلك": "بحذر", "بهدوء": "بحذر",
    // Run 42 re-test: «الجو هوا جامد النهاردة» rejected for windy.
    "هوا": "عاصف", "هواء": "عاصف", "جامد": "جدا", "حقا": "جدا", "عاصفه": "عاصف",
    "ازاي": "كيف", "ازي": "كيف", "ايه": "ما", "شو": "ما", "ايش": "ما", "شنو": "ما", "ماذا": "ما",
    "فين": "اين", "امتي": "متي", "ليه": "لماذا", "ليش": "لماذا", "كام": "كم",
    "عايز": "اريد", "عاوز": "اريد", "عايزه": "اريد", "عاوزه": "اريد", "عايزين": "اريد",
    "ابغي": "اريد", "بدي": "اريد", "تريد": "اريد", "يريد": "اريد", "نريد": "اريد",
    "دلوقتي": "الان", "الحين": "الان", "هلق": "الان", "النهارده": "اليوم",
    "بكره": "غدا", "امبارح": "امس", "كده": "هكذا", "هيك": "هكذا",
    "ده": "هذا", "دي": "هذه", "دول": "هولاء", "اللي": "الذي",
    "علشان": "لان", "عشان": "لان", "اوي": "جدا", "كتير": "كثير", "وايد": "كثير",
    "شويه": "قليلا", "شوي": "قليلا", "برضه": "ايضا", "كمان": "ايضا",
    "مش": "ليس", "مو": "ليس", "اه": "نعم", "ايوه": "نعم", "ايوا": "نعم",
    "ماشي": "حسنا", "طب": "حسنا", "طيب": "حسنا", "اوك": "حسنا", "اوكي": "حسنا",
    "يلا": "هيا", "معلش": "اسف", "متشكر": "شكرا", "ممنون": "شكرا",
    "عربيه": "سياره", "اوضه": "غرفه", "هدوم": "ملابس", "فلوس": "مال", "مصاري": "مال",
    "نقود": "مال", "شغل": "عمل", "وظيفه": "عمل", "بيت": "منزل", "دار": "منزل",
    "صاحب": "صديق", "صحاب": "اصدقاء", "راجل": "رجل", "عيل": "طفل",
    "جعان": "جايع", "عطشان": "ظمان", "تعبان": "متعب", "مرهق": "متعب",
    "زعلان": "حزين", "مبسوط": "سعيد", "فرحان": "سعيد", "مسرور": "سعيد",
    "حلو": "جميل", "وحش": "سيء", "ميه": "ماء", "مايه": "ماء", "اكيد": "بالتاكيد",
    "يمكن": "ربما", "لازم": "يجب", "ينفع": "ممكن",
    "عارف": "اعرف", "عارفه": "اعرف", "يعرف": "اعرف", "تعرف": "اعرف",
    "رايح": "اذهب", "رايحه": "اذهب", "يذهب": "اذهب", "تذهب": "اذهب",
    "اروح": "اذهب", "يروح": "اذهب", "تروح": "اذهب", "ذهاب": "اذهب",
    "جاي": "قادم", "جايه": "قادم", "بحب": "احب", "بتحب": "احب", "يحب": "احب", "تحب": "احب",
    "حاسس": "اشعر", "حاسه": "اشعر", "فاكر": "اعتقد", "فاكره": "اعتقد", "اظن": "اعتقد",
    "شايف": "اري", "سامع": "اسمع", "معاك": "معك", "معايا": "معي",
    "خالص": "تماما", "بس": "فقط", "بسرعه": "سريعا", "براحه": "بهدوء",
    "غلط": "خطا", "صح": "صحيح", "كويس": "جيد", "منيح": "جيد", "زين": "جيد", "بخير": "خير",
    "اهلا": "مرحبا", "هلا": "مرحبا", "اشوفك": "اراك", "بعدين": "لاحقا",
    "استني": "انتظر", "ثانيه": "لحظه", "لله": "الله", "شي": "شيء", "سيي": "سيء",
    "سما": "سماء", "مسا": "مساء",
    "شكل": "يبدو", "هتمطر": "ستمطر", "حتمطر": "ستمطر", "تمطر": "ستمطر",
    // Live re-test 2026-12-30: «لو الدنيا مطّرت، هننقل الحفلة جوه البيت»
    // rejected for «إذا أمطرت، سننقل الحفلة إلى الداخل».
    "مطرت": "ستمطر", "امطرت": "ستمطر", "بتمطر": "ستمطر",
    "هننقل": "سننقل", "ننقل": "سننقل", "هنقل": "سننقل", "نقل": "سننقل",
    // Run 86: «الجو والمناخ بيتغيروا بسرعة أكبر من أي وقت فات» rejected
    // for «المناخ يتغير أسرع من أي وقت مضى».
    // Run 87: «لازم نتكلم عن الجفاف في المنطقة دي» rejected for
    // "We need to address the drought in this region" (stored
    // «يجب أن نعالج الجفاف في هذه المنطقة») — dialect address.
    "نتكلم": "تحدث", "نتحدث": "تحدث", "نتناقش": "تحدث", "نتحاور": "تحدث", "نتناول": "نعالج", "نواجه": "نعالج", "نحل": "نعالج",
    // Run 88: «لازم نتكلم عن الجفاف اللي في المنطقة دي» rejected for
    // «نحتاج إلى التحدث عن الجفاف في هذه المنطقة» — لازم = نحتاج (need)
    // and نتكلم = التحدث (talk), not only نعالج (address, run 87; that
    // item still passes on يجب/جفاف/منطقة coverage). Need-words fold
    // to one form both sides.
    "نحتاج": "يجب", "يحتاج": "يجب", "تحتاج": "يجب", "محتاج": "يجب", "محتاجين": "يجب", "ينبغي": "يجب",
    "بيتغيروا": "يتغير", "بيتغير": "يتغير", "بتتغير": "يتغير", "يتغيروا": "يتغير", "بيتبدل": "يتغير", "بيتبدلوا": "يتغير",
    "بسرعه": "اسرع", "بسرعة": "اسرع", "اكبر": "اسرع", "فات": "مضى", "مضي": "مضى",
    "هيمطر": "ستمطر", "حيمطر": "ستمطر", "شمسيه": "مظلت", "مظله": "مظلت",
    "اتغرقت": "ابتلل", "اتغرقنا": "ابتلل", "اتبلينا": "ابتلل", "اتبللنا": "ابتلل", "تبللنا": "ابتلل", "الاخر": "تماما",
    "ابتللنا": "ابتلل", "راجعين": "عايدون", "راجع": "عايد", "ماشيين": "مشي", "مشيا": "مشي",
    "واحنا": "نحن",
    "انتهي": "توقف", "انتهت": "توقف", "خلص": "توقف", "وقف": "توقف",
    "دعنا": "لنخرج", "نخرج": "لنخرج", "نطلع": "لنخرج", "نمشي": "لنخرج",
    "طقس": "جو", "حراره": "حار", "حرار": "حار", "ساخن": "حار", "حر": "حار",
    "شديد": "جدا", "شديده": "جدا", "بارد": "برد",
    // Run 14: «الشمس حارقة جداً فوق رؤوسنا» rejected for "The sun is
    // beating down on us" (stored «الشمس تسطع علينا بقوة»).
    "حارق": "بقو", "حارقه": "بقو", "ملتهب": "بقو", "تضرب": "تسطع", "تلهب": "تسطع",
    // Run 16: Egyptian «أنا بسيح من الحر ده» rejected for "I'm melting
    // in this heat" (stored «أنا أذوب في هذا الحر») — same meaning.
    "بسيح": "اذوب", "يسيح": "اذوب", "هسيح": "اذوب", "سيح": "اذوب",
    "دايب": "اذوب", "ذايب": "اذوب", "سايح": "اذوب",
    // Run 18: «لازم ألبس طاقية وأحط كريم شمس» rejected for "slip on a
    // hat and put on some sunscreen" (stored «أحتاج أن ألبس قبعة وأضع
    // بعض واقي الشمس») — same meaning in Egyptian dialect.
    "طاقيه": "قبعه", "احط": "اضع", "حط": "اضع", "بحط": "اضع",
    "البس": "ارتد", "البسي": "ارتد", "ارتدي": "ارتد", "واقي": "واقي", "كريم": "واقي", "احطي": "اضع",
    // Run 24: «يلا ندور على مكان فيه تكييف» / «خلينا نلاقي مكان مكيف»
    // rejected for "Let's find somewhere air-conditioned" (stored
    // «لنجد مكانًا مكيف الهواء») — same meaning in Egyptian dialect.
    // خلينا/يلا deliberately NOT folded to لنجد: «خلينا نقعد في مكان
    // حر من غير تكييف» (opposite) must stay rejected.
    "ندور": "لنجد", "نلاقي": "لنجد", "نوجد": "لنجد", "نبحث": "لنجد",
    "تكييف": "مكيف", "مكيفه": "مكيف", "مبرد": "مكيف",
    // مكانًا canon-strips to مكا (نا suffix) while مكان does not — fold both.
    "مكان": "مكا", "مكانا": "مكا",
    // Run 26: «أنا بعرق جامد أوي في الجو الحر ده» rejected for
    // "I'm sweating buckets" (stored «أتصبب عرقًا في هذا الطقس»).
    "بعرق": "عرقا", "عرق": "عرقا", "عرقان": "عرقا", "بتصبب": "اتصبب", "جامد": "جدا",
    // «أنا بصب عرق من الحر ده» — pouring sweat, same meaning.
    "بصب": "اتصبب", "يصب": "اتصبب", "بصبب": "اتصبب", "متصبب": "اتصبب",
    "الجو": "جو", "الحر": "حار", "البرد": "برد", "الشمس": "شمس", "المطر": "مطر",
    // Run 30: «شايف بخار نفسي طالع في الهوا» rejected for "I can see
    // my breath in the air" (stored «أستطيع رؤية أنفاسي في الهواء»).
    "اري": "رويه", "اشوف": "رويه", "بخار": "انفاس", "نفس": "انفاس",
    "الهوا": "هواء", "هوا": "هواء", "طالع": "يخرج",
    // Run 32: «البرد متغلغل في جسمي كله حتى وصل إلى العظم» rejected
    // for "I'm chilled to the bone" (stored «أشعر بالبرد حتى العظام»).
    "عظم": "عظام", "متغلغل": "اشعر", "بردان": "برد", "سقعان": "برد", "بالحر": "حار", "بالحار": "حار",
    // Run 33: «أنا متجمّد من البرد لدرجة العضم» rejected for "I'm
    // chilled to the bone" (stored «أشعر بالبرد حتى العظام»).
    "متجمد": "برد", "متجمده": "برد", "متجمدين": "برد", "سقيع": "برد", "قارس": "برد", "عضم": "عظام", "عضمي": "عظام",
    // Run 34: «الجو برد قوي لدرجة إني مش حاسس بصوابعي» rejected for
    // "It's so cold my fingers are numb" (stored «الجو بارد لدرجة أن
    // أصابعي مخدرة») — صوابع = أصابع, مش حاسس = مخدرة (numb).
    "صوابع": "اصابع", "بصوابع": "اصابع", "صباعي": "اصابع", "قوي": "جدا",
    // Run 36: three correct paraphrases rejected for "There's frost
    // on the grass this morning" (stored «هناك صقيع على العشب هذا
    // الصباح»): «النهارده الصبح في صقيع على النجيلة», «يوجد صقيع على
    // الحشائش صباح اليوم», «فيه صقيع على العشب الصبح ده».
    "صبح": "صباح", "الصبح": "صباح", "نجيل": "عشب", "نجيله": "عشب",
    "حشايش": "عشب", "حشيش": "عشب", "يوجد": "هناك",
    // Run 36 re-test: phrase rotated to "I need a hot drink to warm
    // up" (stored «أحتاج إلى مشروب ساخن لأشعر بالدفء»); correct
    // dialect «محتاج مشروب سخن عشان أدفى» was rejected.
    "محتاج": "احتاج", "محتاجه": "احتاج", "سخن": "ساخن", "سخنه": "ساخن",
    "ادفي": "دفء", "اتدفي": "دفء", "دفيان": "دفء", "تدفيه": "دفء",
    // Run 38: correct dialect «الهوا الساقع بيخلّي الإحساس بالبرد أشد
    // بكتير» / «برودة الهوا بتخليه يبان أبرد» rejected for "The wind
    // chill makes it feel even colder" (stored «برودة الرياح تجعله
    // يبدو أبرد») — هوا = رياح here, ساقع = برودة, بيخلي = تجعل.
    "هواء": "رياح", "ساقع": "برود", "ساقعه": "برود", "بروده": "برود",
    "بيخلي": "تجعل", "بتخلي": "تجعل", "يخلي": "تجعل", "تخلي": "تجعل",
    "بيخليه": "تجعل", "بتخليه": "تجعل", "يجعله": "تجعل", "يجعل": "تجعل",
    "يبان": "يبدو", "تبان": "يبدو", "اشد": "ابرد", "احساس": "يبدو",
    "بكتير": "كثير", "ادفي": "دفء",
    // Run 40: «عمري ما بحس بالدفا في البيت ده أبدًا» rejected for
    // "I can never get warm in this house" (stored «لا أستطيع
    // الشعور بالدفء أبدًا في هذا المنزل») — بحس = الشعور, الدفا =
    // الدفء, عمري ما = أبدًا لا.
    "بحس": "شعور", "احس": "شعور", "حس": "شعور", "بحسس": "شعور",
    "دفا": "دفء", "الدفا": "دفء", "بالدفا": "دفء", "عمري": "ابدا",
    "بيتي": "منزل", "البيت": "منزل",
    // Run 40 re-test: phrase rotated to "It's snowing outside —
    // look!" (stored «إنها تثلج في الخارج — انظر»); correct dialect
    // «الدنيا بتلج برّه — بص!» and «الثلج بينزل بره — شوف!» rejected.
    // Run 49: خوف/خوّف = أخاف (dialect verb); salad «رعد كلب خوف»
    // passed like «صوت الرعد خوّف الكلب» on nouns alone.
    "خوف": "اخاف", "مخيف": "اخاف", "خايف": "خائف",
    // Run 49 re-test: «نوّر البرق السما كلها» / «أنار البرق السماء
    // بأكملها» rejected for أضاء البرق السماء كلها.
    "انار": "اضاء", "نور": "اضاء", "سما": "سماء",
    "بتلج": "تثلج", "تلج": "تثلج", "ثلج": "تثلج", "بينزل": "تثلج",
    "ينزل": "تثلج", "بره": "خارج", "برا": "خارج", "بص": "انظر",
    "شوف": "انظر", "شوفي": "انظر",     "بصي": "انظر",
    // Run 51: «العاصفة قطعت الكهربا عننا» rejected for "The storm
    // knocked the power out" (stored «تسببت العاصفة في انقطاع
    // الكهرباء») — قطعت = انقطاع, كهربا = كهرباء in Egyptian.
    "قطعت": "انقطاع", "قطع": "انقطاع", "انقطعت": "انقطاع",
    "انقطع": "انقطاع", "كهرب": "كهرباء", "كهربا": "كهرباء",
    "الكهربا": "كهرباء", "عننا": "عنا",
    // Run 53: «العاصفة قطعت النور خالص» rejected identically to the
    // opposite and to salad — النور = electricity/power in Egyptian
    // (bare نور stays = أضاء for the lightning phrase, run 49), and
    // خالص is a plain intensifier.
    "النور": "كهرباء", "خالص": "جدا",
    // Run 57: «خلينا قاعدين جوه لحد ما العاصفة تعدي» rejected for
    // "Let's stay inside until the storm passes" (stored «لنبقَ في
    // الداخل حتى تمر العاصفة») — قاعدين = لنبقَ, جوه = الداخل,
    // تعدي = تمر in Egyptian.
    "قاعدين": "لنبق", "قاعد": "لنبق", "نقعد": "لنبق", "نفضل": "لنبق",
    "جوه": "داخل", "جوا": "داخل", "تعدي": "تمر", "يعدي": "تمر", "تعدى": "تمر",
    // Run 63: «أيام الصيف تحسها ما بتخلصش أبدًا» rejected for
    // "Summer days seem to last forever" (stored now «يبدو أن أيام
    // الصيف لا تنتهي أبدًا») — تحسها = يبدو, ما بتخلصش = لا تنتهي.
    "تحسها": "يبدو", "تحس": "يبدو", "بتخلصش": "تنتهي", "تخلصش": "تنتهي",
    "بيخلصش": "ينتهي", "يخلصش": "ينتهي", "مابتخلصش": "تنتهي",
    // Run 65: «الجنينة بتصحى وترجع لها الحياة في الربيع» rejected
    // identically to the opposite for "The garden comes alive in
    // spring" (stored «تنبض الحديقة بالحياة في الربيع») — جنينة =
    // حديقة, بتصحى (wakes up) = تنبض بالحياة in Egyptian.
    "جنينه": "حديقه", "الجنينه": "حديقه", "بتصحي": "تنبض",
    "تصحي": "تنبض", "بيصحي": "ينبض", "يصحي": "ينبض",
    // Run 66: «بحب هوا الخريف المنعش الصبح بدري» rejected for
    // "I love the crisp air of an autumn morning" (stored «أحب
    // الهواء النقي في صباح الخريف») — منعش = نقي for crisp air.
    "منعش": "نقي", "المنعش": "نقي", "منعشه": "نقي", "بدري": "صباح",
    // Run 66 final re-test: «أجازة الصيف خلاص قربت أوي» rejected
    // for "Summer holidays are just around the corner" (stored
    // «عطلة الصيف على الأبواب») — أجازة = عطلة, قربت = على الأبواب.
    "اجازه": "عطله", "الاجازه": "عطله", "قربت": "ابواب",
    "صيفي": "صيف", "صيفيه": "صيف", "خلاص": "تماما",
    "قرب": "ابواب", "قريبه": "ابواب", "قريب": "ابواب",
    // Run 68: «النشرة بتقول إن الجو هيصفى على العصر» rejected for
    // «تقول التوقعات إن الطقس سيتحسن بعد الظهر» — نشرة = forecast,
    // هيصفى = will clear up, العصر = afternoon in Egyptian.
    "نشره": "توقعات", "النشرة": "توقعات",
    "بتقول": "تقول", "بيقول": "تقول",
    "هيصفي": "سيتحسن", "هيصفى": "سيتحسن", "تصفي": "سيتحسن",
    "يصفي": "سيتحسن", "يتحسن": "سيتحسن", "تحسن": "سيتحسن",
    "هيتحسن": "سيتحسن", "اتحسن": "سيتحسن", "عصر": "ظهر", "العصر": "ظهر",
    // Run 70: «بيقولوا إنها هتمطّر طول الويك إند» rejected for
    // «يتوقعون المطر طوال عطلة نهاية الأسبوع» — بيقولوا (they're
    // saying) = يتوقعون in a forecast, هتمطر = المطر (rain verb =
    // noun), طول = طوال, الويك إند = عطلة نهاية الأسبوع (phrase).
    "بيقولوا": "يتوقعون", "بيقولو": "يتوقعون", "بيتوقعوا": "يتوقعون",
    "متوقعين": "يتوقعون", "ستمطر": "مطر", "طول": "طوال",
    // Run 70 re-check (29 Dec item): «بصيت على توقعات الجو قبل ما
    // أمشي» rejected for «تحققت من التوقعات قبل أن أغادر» — بصيت =
    // تحققت (checked), أمشي = أغادر (leave).
    "بصيت": "تحققت", "راجعت": "تحققت", "اطلعت": "تحققت",
    "امشي": "غادر", "اغادر": "غادر", "غادرت": "غادر", "يغادر": "غادر",
    "مشيت": "غادر",
    // Run 72: «بتاع الأرصاد غلط في توقعاته تاني» rejected while
    // opposite «أصاب خبير الأرصاد...» accepted for «أخطأ خبير
    // الأرصاد مرة أخرى» — بتاع = the weather man/expert, غلط =
    // أخطأ, تاني = again.
    "بتاع": "خبير", "خطا": "اخطا", "غلطت": "اخطا", "تاني": "اخري",
    "توقعاته": "توقعات", "توقعاتها": "توقعات",
    // Run 74: «ممكن تمطر بعدين، فخد معاك جاكيت» rejected = opposite
    // = salad for «قد تمطر لاحقًا، لذا أحضر سترة» — ممكن/ربما = قد
    // (possibility, a stop word), خد/هات = أحضر, جاكيت = سترة.
    "ممكن": "قد", "ربما": "قد", "احتمال": "قد", "يمكن": "قد",
    "خد": "احضر", "فخد": "احضر", "خذ": "احضر", "هات": "احضر",
    "جيب": "احضر", "جاكيت": "ستره", "الجاكيت": "ستره", "معطف": "ستره",
    // Run 78: «الجو هيبرد الليلة ودرجة الحرارة هتنزل» rejected =
    // opposite = salad for «من المتوقع أن تنخفض درجة الحرارة الليلة».
    // Dialect temperature verbs: هتنزل/تنزل = تنخفض, هيبرد = برد,
    // هترتفع/ترتفع = ارتفع (so the opposite pair can fire),
    // المفروض = من المتوقع (supposed to).
    "هتنزل": "تنخفض", "تنزل": "تنخفض", "نزلت": "تنخفض", "هتقل": "تنخفض",
    "تقل": "تنخفض", "انخفاض": "تنخفض", "هينخفض": "تنخفض",
    "هيبرد": "برد", "يبرد": "برد", "تبرد": "برد", "هتبرد": "برد",
    "هترتفع": "ارتفع", "ترتفع": "ارتفع", "ارتفعت": "ارتفع",
    "هتزيد": "ارتفع", "تزيد": "ارتفع", "هيسخن": "ساخن", "يسخن": "ساخن",
    "مفروض": "متوقع", "المفروض": "متوقع",
    // Run 80: «يلا نخطط نقعد جوه احتياطي» rejected = opposite = salad
    // for «لنخطط لأنشطة داخلية، تحسبًا» — نخطط=لنخطط, داخل/داخلية same
    // canon, احتياط/احتياطي=تحسبًا (canon تحسب).
    "نخطط": "لنخطط", "خطط": "لنخطط", "نخططوا": "لنخطط",
    "داخل": "داخلي", "احتياط": "تحسب", "احتياطي": "تحسب",
    "الاحتياط": "تحسب", "تحسبا": "تحسب",
    // Run 81: «خلينا نخطط إننا نقعد جوه البيت، احتياطي لأي ظرف»
    // rejected = opposite = salad (precision gate: filler خلينا/إننا/
    // لأي ظرف counted as unrelated content; البيت=منزل never matched
    // داخلية). منزل = داخلي on both sides, filler words are stops.
    "منزل": "داخلي", "بيت": "داخلي",
    // Run 82: «خلينا نجهّز خطة للقعدة جوه البيت احتياطي، عشان لو
    // الظروف اتغيرت» rejected = opposite = salad — نجهّز (prepare)
    // = لنخطط, القعدة (staying in) = لأنشطة داخلية's activity word.
    "نجهز": "لنخطط", "نجهّز": "لنخطط", "اجهز": "لنخطط", "يجهز": "لنخطط",
    "نتجهز": "نستعد", "اتجهز": "نستعد", "يستعد": "نستعد", "استعد": "نستعد", // run101 prepare family
    "للطقس": "جو", "لطقس": "جو", "الطقس": "جو", "لجو": "جو", "للجو": "جو", // run101 ل-prefixed weather
    "قعد": "لانشط", "قعدة": "لانشط", "القعدة": "لانشط",
    // Run 90: «حرايق الغابات بتقلقنا كل صيف» rejected = opposite =
    // salad for «حرائق الغابات مصدر قلق حقيقي كل صيف» — the worry
    // verb family (بتقلق/تقلق/مقلقة/قلقان) is قلق in dialect.
    "بتقلق": "قلق", "بيقلق": "قلق", "تقلق": "قلق", "يقلق": "قلق",
    "نقلق": "قلق", "قلقان": "قلق", "قلقانه": "قلق", "مقلق": "قلق",
    "مقلقه": "قلق", "بيقلقنا": "قلق", "تقلقنا": "قلق", "مقلقنا": "قلق",
    // trailing-ا strip turns بتقلقنا into بتقلقن before suffix rules
    "بتقلقن": "قلق", "بيقلقن": "قلق", "تقلقن": "قلق", "مقلقن": "قلق",
    // Run 91: dialect «النهر فاض بعد كذا يوم من المطر الشديد» rejected
    // = opposite for stored «غمر النهر بعد أيام من الأمطار الغزيرة»
    // (model itself unnatural; data fixed to فاض النهر...). Flood
    // verb family فاض/فيضان = غمر, أمطار = مطر, غزيرة = شديدة
    // (intensifier, folds with شديد to جدا), كذا يوم = أيام.
    "فاض": "غمر", "فاضت": "غمر", "فيضان": "غمر", "غمرت": "غمر",
    "امطار": "مطر", "غزير": "جدا", "غزيره": "جدا", "غزيرة": "جدا",
    // Run 92: «مستوى البحر بيزيد على مهله بس أكيد» (dialect) and
    // «منسوب مياه البحار يزداد ببطء واطراد» (formal) both rejected =
    // opposite = salad for «مستويات البحر ترتفع ببطء ولكن بثبات» —
    // rise family بيزيد/يزداد = ترتفع, level مستوى/منسوب = مستويات,
    // بحار = بحر, steadiness أكيد/اطراد/استمرار = بثبات, على مهله =
    // ببطء (phrase below). Opposite تنخفض still rejected via the
    // ارتفع/تنخفض pair; salad still held by the order gate.
    "بيزيد": "ارتفع", "يزيد": "ارتفع", "يزداد": "ارتفع", "ازداد": "ارتفع",
    "تزايد": "ارتفع", "يرتفع": "ارتفع", "ارتفاع": "ارتفع", "زياده": "ارتفع",
    "بيعلي": "ارتفع", "يعلي": "ارتفع", "بيقل": "تنخفض", "يقل": "تنخفض",
    "بينخفض": "تنخفض", "ينخفض": "تنخفض", "انخفض": "تنخفض",
    "مستوي": "مستويات", "منسوب": "مستويات", "بحار": "بحر", "مياه": "ماء",
    "اطراد": "بثبات", "ثبات": "بثبات", "تاكيد": "بثبات",
    "باستمرار": "بثبات", "استمرار": "بثبات", "بانتظام": "بثبات",
    "مهله": "ببطء", "مهل": "ببطء", "بطء": "ببطء",
    // Run 94: fresh dialect «منسوب البحر عمال يعلى على مهله بس
    // أكيد» — ترتفع/بتزيد/تزيد/بتعلى/تعلى join the rise family so
    // stored ترتفع matches learner ارتفع forms; عمال (continuous
    // marker) is a stop word below.
    "ترتفع": "ارتفع", "بتزيد": "ارتفع", "تزيد": "ارتفع",
    "بتعلى": "ارتفع", "تعلى": "ارتفع", "بيعلى": "ارتفع",
    // Run 95: dialect «كان عندنا أحرّ يوم اتسجّل على الإطلاق» rejected
    // for «كان لدينا أحر يوم مسجل» (عندن/لدين + اتسجل/مسجل never
    // matched, only 2/4) while opposite أبرد was accepted.
    "عندن": "لدين", "اتسجل": "مسجل", "تسجل": "مسجل",
    "اسخن": "احر", "اطلاق": "مسجل",
    // Run 99: dialect «ده أجف شتا من سنين طويلة» rejected for
    // «كان هذا أجف شتاء منذ سنوات» (شتا/سنين never matched) while
    // opposite «أكثر شتاء ممطر» was accepted. شتا = شتاء, سنين =
    // سنوات, ناشف = جاف/أجف, ده = هذا (stop word).
    "شتا": "شتاء", "سنين": "سنوات", "ناشف": "اجف", "ناشفه": "اجف",
    "بيبرد": "يبرد", "بتبرد": "يبرد", "هيبرد": "يبرد", "هتبرد": "يبرد", "برد": "يبرد", // run103
    // Run100: fresh dialect «الشتا ده أنشف شتا عدى علينا من سنين»
    // still rejected — أنشف (superlative of ناشف) = أجف.
    "انشف": "اجف", "أنشف": "اجف", "انشفه": "اجف", "الشتا": "شتاء", "الشت": "شتاء",
    "ده": "هذا", "دي": "هذه", "دول": "هولاء",
    // Run105: «هتحتاج بالطو مطر، الشمسية لوحدها مش هتكفي» rejected =
    // opposite = salad for «ستحتاج إلى معطف مطر، وليس مظلة فقط» —
    // dialect future-need family (هتحتاج/حتحتاج/ستحتاج + conjugations)
    // is احتاج, بالطو/جاكت = معطف (ستره), لوحدها/وحدها = فقط,
    // للمطر = مطر, ليست/ليس = وليس (stored form), شمسيتها = مظلة.
    "ستحتاج": "احتاج", "هتحتاج": "احتاج", "حتحتاج": "احتاج",
    "هتحتاجي": "احتاج", "حتحتاجي": "احتاج", "ستحتاجين": "احتاج",
    "هتحتاجوا": "احتاج", "حتحتاجوا": "احتاج", "تحتاجوا": "احتاج",
    "يحتاجوا": "احتاج", "محتاجين": "احتاج",
    "بالطو": "ستره", "البالطو": "ستره", "جاكت": "ستره", "الجاكت": "ستره",
    "لوحد": "فقط", "وحد": "فقط", "لوحدها": "فقط", "لوحده": "فقط",
    "وحدها": "فقط", "وحده": "فقط", "للمطر": "مطر", "بالمطر": "مطر",
    "ليست": "وليس", "ليس": "وليس", "شمسيت": "مظلت", "شمسيتها": "مظلت"
  };
  var AR_PHRASES = [
    ["صباح النور", "صباح الخير"], ["صباح الفل", "صباح الخير"], ["صباح الورد", "صباح الخير"],
    ["مساء النور", "مساء الخير"], ["مساء الفل", "مساء الخير"],
    ["عامل ايه", "كيف حالك"], ["عامله ايه", "كيف حالك"], ["عاملين ايه", "كيف حالكم"],
    ["اخبارك ايه", "كيف حالك"], ["شو اخبارك", "كيف حالك"],
    ["ازيك", "كيف حالك"], ["ازيكم", "كيف حالكم"], ["ايه الاخبار", "ما الاخبار"],
    ["لو سمحت", "من فضلك"], ["بعد اذنك", "من فضلك"],
    ["ما زال", "مازال"], ["لسه", "مازال"], ["علي مهلك", "بهدوء"],
    ["خد بالك", "انتبه"], ["خلي بالك", "انتبه"],
    ["انا تمام", "انا بخير"], ["انا كويس", "انا بخير"],
    ["اهلا وسهلا", "مرحبا"], ["اهلا بيك", "مرحبا"], ["اهلا بك", "مرحبا"],
    ["شكرا جزيلا", "شكرا"], ["شكرا كثيرا", "شكرا"], ["شكرا كتير", "شكرا"],
    ["مع السلامه", "وداعا"], ["الي اللقاء", "وداعا"],
    ["تصبح علي خير", "ليله سعيده"], ["بالتوفيق", "حظ سعيد"],
    ["كل سنه وانت طيب", "عيد ميلاد سعيد"],
    ["كريم شمس", "واقي الشمس"], ["كريم الشمس", "واقي الشمس"],
    ["لازم البس", "احتاج ان البس"], ["لازم احط", "احتاج ان اضع"],
    // Run 101: «لازم نجهّز نفسنا لجو قاسي جدًا» rejected for prepare
    // for extreme weather (نجهز alone maps to لنخطط from an older item).
    ["نجهز نفسنا", "نستعد"], ["نجهّز نفسنا", "نستعد"], ["نتجهز", "نستعد"],
    ["نحضر نفسنا", "نستعد"], ["لازم نجهز", "يجب ان نستعد"], ["لازم نتجهز", "يجب ان نستعد"],
    ["طقس شديد", "طقس قاسي"], ["جو شديد", "جو قاسي"], ["طقس قاسي جدا", "طقس قاسي"],
    ["مش حاسس", "مخدر"], ["مش حاسه", "مخدر"], ["لا اشعر", "مخدر"],
    // Run 43: «الجو هوا جامد النهاردة» still rejected live — the
    // run-42 هوا=عاصف entry is overwritten by later duplicate keys
    // (هوا=هواء run 30, هواء=رياح run 38). Fold the windy phrase.
    ["هوا جامد", "عاصف جدا"], ["الهوا جامد", "جو عاصف جدا"],
    ["هواء شديد", "عاصف جدا"], ["رياح شديده", "عاصف جدا"],
    ["رياح قويه", "عاصف جدا"], ["هوا شديد", "عاصف جدا"], ["مش حاسس بصوابعي", "اصابع مخدر"],
    // Run 47: «كان عندنا جو وحش أوي إمبارح بالليل» rejected for
    // "We had wild weather last night" (stored «كان لدينا طقس عاصف
    // الليلة الماضية») — جو وحش = wild/stormy weather in Egyptian,
    // إمبارح بالليل = last night. Opposite «الجو هادي وجميل» stays
    // rejected via the هادي/عاصف opposite pair.
    ["جو وحش", "جو عاصف"], ["الجو وحش", "جو عاصف"],
    ["طقس وحش", "طقس عاصف"], ["امبارح بالليل", "الليله الماضيه"],
    ["الليل اللي فات", "الليله الماضيه"], ["ليلة امبارح", "الليله الماضيه"],
    // Run 70: الويك إند = عطلة نهاية الأسبوع.
    ["الويك اند", "عطله نهايه الاسبوع"], ["ويك اند", "عطله نهايه الاسبوع"],
    ["الويكند", "عطله نهايه الاسبوع"],
    ["توقعات الجو", "توقعات"], ["نشرة الجو", "توقعات"],
    ["مره اخري", "اخري"], ["مرة اخرى", "اخري"],
    ["راجل النشره", "خبير الارصاد"], ["بتاع النشره", "خبير الارصاد"], ["رجل الارصاد", "خبير الارصاد"],
    ["علي سبيل الاحتياط", "تحسبا"], ["على سبيل الاحتياط", "تحسبا"], ["سبيل الاحتياط", "تحسبا"],
    ["كذا يوم", "ايام"], ["كام يوم", "ايام"], ["عدة ايام", "ايام"], ["عده ايام", "ايام"],
    ["علي مهله", "ببطء"], ["علي مهل", "ببطء"],
    // Run103: «البس هدوم فوق بعض عشان الجو بيبرد بالليل» rejected for
    // «ارتدِ طبقات — يبرد الجو ليلًا» (dress in layers) = opposite/salad.
    ["هدوم فوق بعض", "طبقات"], ["ملابس فوق بعض", "طبقات"], ["لبس فوق بعض", "طبقات"], ["هدوم علي بعض", "طبقات"],
    // Run105: negated sufficiency («مش هتكفي/مش كفاية/مش هتنفع/لا تكفي»)
    // confirms «not just» — it is وليس فقط, not a meaning flip.
    ["مش هتكفي", "وليس فقط"], ["مش كفايه", "وليس فقط"], ["مش هتنفع", "وليس فقط"],
    ["لا تكفي", "وليس فقط"], ["لن تكفي", "وليس فقط"], ["ما تنفعش", "وليس فقط"],
    ["مش كافي", "وليس فقط"], ["ليست كافيه", "وليس فقط"]
  ];
  var AR_STOP = { "مافيش": 1, "مفيش": 1, "علين": 1, "في": 1, // run100: negation particle + علينا are structure, not content "من": 1, "الي": 1, "علي": 1, "ان": 1, "ما": 1, "لا": 1, "لم": 1,
    "لن": 1, "هو": 1, "هي": 1, "انا": 1, "انت": 1, "انتي": 1, "نحن": 1, "هم": 1, "هن": 1,
    "كان": 1, "كانت": 1, "يكون": 1, "مع": 1, "عند": 1, "بعد": 1, "قبل": 1, "بين": 1,
    "عن": 1, "او": 1, "ام": 1, "ثم": 1, "قد": 1, "لقد": 1, "كل": 1, "اي": 1, "غير": 1,
    "لدي": 1, "اثناء": 1, "نحو": 1, "هل": 1, "يا": 1, "هذا": 1, "هذه": 1, "ذلك": 1, "تلك": 1,
    "هولاء": 1, "الذي": 1, "الذ": 1, "التي": 1, "عليه": 1, "عليها": 1, "فيه": 1, "فيها": 1,
    "منه": 1, "منها": 1, "به": 1, "بها": 1, "له": 1, "لها": 1, "لي": 1, "لك": 1,
    "لنا": 1, "لكم": 1, "ذو": 1, "ذات": 1, "اذا": 1, "لو": 1, "حتي": 1, "منذ": 1,
    "عندما": 1, "بينما": 1, "اما": 1, "بل": 1, "لكن": 1, "سوف": 1,
    "خلين": 1, "انن": 1, "نفسنا": 1, "نفسن": 1, "نفسك": 1, "نفسي": 1, // run101 reflexive structure, not content "لاي": 1, "ظرف": 1, "دنيا": 1, "دني": 1,
    "لان": 1, "عشان": 1, "ظروف": 1, "اتغيرت": 1, "تتغير": 1, "حصل": 1, "حاجة": 1, "عمال": 1, "عماله": 1 };
  function arCanonWord(w) {
    if (AR_SYNONYMS[w]) w = AR_SYNONYMS[w];
    // Run 36 re-test: MSA tanwin «أحتاج مشروباً ساخناً كي أشعر
    // بالدفء» rejected — stripping ً leaves a trailing ا
    // (مشروبا/ساخنا) that never matches مشروب/ساخن. Drop it, except
    // words whose final ا is real (هذا/إذا/لذا/كذا/أنا).
    if (w.length >= 4 && w.charAt(w.length - 1) === "ا" &&
        ["هذا", "اذا", "لذا", "كذا", "انا"].indexOf(w) === -1)
      w = w.slice(0, -1);
    if (AR_SYNONYMS[w]) w = AR_SYNONYMS[w];
    if (w.length >= 6 && w.indexOf("بال") === 0) w = w.slice(3);
    else if (w.length >= 6 && w.indexOf("لل") === 0) w = w.slice(2);
    else if (w.length > 5 && w.indexOf("وال") === 0) w = w.slice(3);
    else if (w.length > 4 && w.indexOf("ال") === 0 && w !== "الله" && w !== "الذي" && w !== "التي") w = w.slice(2);
    else if (w.length >= 5 && w.charAt(0) === "و") w = w.slice(1);
    if (AR_SYNONYMS[w]) w = AR_SYNONYMS[w];
    // Pronoun/feminine suffixes: حالك/حاله/حالي -> حال, سعيده -> سعيد.
    var suffixes = ["هما", "كما", "ها", "هم", "هن", "كم", "كن", "نا", "ك", "ه", "ي"];
    for (var i = 0; i < suffixes.length; i++) {
      var suf = suffixes[i];
      if (w.length - suf.length >= 3 && w.slice(w.length - suf.length) === suf) {
        w = w.slice(0, w.length - suf.length);
        break;
      }
    }
    if (AR_SYNONYMS[w]) w = AR_SYNONYMS[w];
    return w;
  }
  function arContentWords(text) {
    var s = " " + String(text || "")
      .replace(/[ً-ٰٟـ]/g, "")
      .replace(/[إأآٱ]/g, "ا").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
      .replace(/ة/g, "ه").replace(/ى/g, "ي")
      .replace(/[^ء-ي٠-٩۰-۹]+/g, " ")
      .replace(/\s+/g, " ") + " ";
    AR_PHRASES.forEach(function (p) { s = s.split(" " + p[0] + " ").join(" " + p[1] + " "); });
    var all = s.split(/\s+/).filter(Boolean).map(arCanonWord).filter(function (w) { return w.length >= 2; });
    var content = all.filter(function (w) { return !AR_STOP[w]; });
    return content.length ? content : all;
  }
  // True when `guess` covers >=60% of the distinct content words of the
  // stored meaning (or of any stored variant, if the data carries them:
  // alt/alts/variants/synonyms/arAlt/accept) without mostly guessing
  // unrelated words (precision >= 40%).
  function checkDailyPhrase(guess, phrase) {
    var answers = [];
    if (typeof phrase === "string") answers.push(phrase);
    else if (phrase) {
      if (phrase.ar) answers.push(phrase.ar);
      ["alt", "alts", "variants", "synonyms", "arAlt", "accept"].forEach(function (k) {
        var v = phrase[k];
        if (typeof v === "string") answers.push(v);
        else if (Array.isArray(v)) v.forEach(function (x) {
          if (typeof x === "string") answers.push(x);
          else if (x && typeof x.ar === "string") answers.push(x.ar);
        });
      });
    }
    var gw = {}, gCount = 0;
    arContentWords(guess).forEach(function (w) { if (!gw[w]) { gw[w] = true; gCount++; } });
    if (!gCount) return false;
    // Run 20: «الحرارة نزلت لصفر درجة امبارح» passed for «وصلت درجة
    // الحرارة إلى أربعين درجة أمس» — shared حرارة/درجة/أمس reached 60%
    // while the number and direction were opposite. A stated number is
    // part of the meaning: if the stored meaning names one, the guess
    // must name the same one (word or digit, either script).
    var AR_NUM = { "صفر":0,"واحد":1,"واحده":1,"اثنين":2,"اثنان":2,"اتنين":2,"ثلاثه":3,"تلاته":3,"اربعه":4,"خمسه":5,"سته":6,"سبعه":7,"ثمانيه":8,"تسعه":9,"عشره":10,"عشرين":20,"ثلاثين":30,"تلاتين":30,"اربعين":40,"خمسين":50,"ستين":60,"سبعين":70,"ثمانين":80,"تسعين":90,"ميه":100,"مائه":100,"الف":1000 };
    function arNumbers(text) {
      var out = {};
      String(text || "").replace(/[٠-٩]/g, function (c) { return "٠١٢٣٤٥٦٧٨٩".indexOf(c); })
        .replace(/[۰-۹]/g, function (c) { return "۰۱۲۳۴۵۶۷۸۹".indexOf(c); })
        .replace(/[إأآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
        .split(/[^ء-ي0-9]+/).forEach(function (w) {
          var c = arCanonWord(w.replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي"));
          var bare = w.replace(/^[لبو]/, "");
          if (/^\d+$/.test(w)) out[Number(w)] = true;
          else if (AR_NUM[w] !== undefined) out[AR_NUM[w]] = true;
          else if (AR_NUM[bare] !== undefined) out[AR_NUM[bare]] = true;
          else if (AR_NUM[c] !== undefined) out[AR_NUM[c]] = true;
        });
      return out;
    }
    var guessNums = arNumbers(guess);
    // Opposite-direction verbs/adjectives also flip the meaning.
    var AR_OPPOSITES = [["نزل","وصل"],["انخفض","ارتفع"],["نزلت","وصلت"],["انخفضت","ارتفعت"],["بارد","حار"],["تلج","حار"],["ثلج","حار"],["بارد","ساخن"],["ساقع","ساخن"],["انتعاش","دفء"],["ابرد","دفء"],["ابرد","حار"],["زاد","قل"],["زادت","قلت"],["فتح","قفل"],["فتح","اغلق"],["دائما","ابدا"],["دايما","ابدا"],["هادي","عاصف"],["هدوء","عاصف"],["اظلم","اضاء"],["مظلم","اضاء"],["رجعت","انقطاع"],["اشتغلت","انقطاع"],["رجع","انقطاع"],
      // Run 57 re-test: «الربيع أسوأ وقت في السنة عندي» accepted for
      // المفضل (shared ربيع/وقت/سنة) — worst vs favourite is opposite.
      ["اسوا","مفضل"],["اسوا","احلي"],["اكره","احب"],["اكره","مفضل"],
      // Run 68: opposite «سيزداد سوءًا» accepted for «سيتحسن» on
      // shared تقول/التوقعات/الطقس/الظهر alone.
      ["سوء","سيتحسن"],["سيزداد","سيتحسن"],["يزداد","سيتحسن"],
      ["يسوء","سيتحسن"],["سيتدهور","سيتحسن"],["تدهور","سيتحسن"],
      // Run 72: أصاب (got it right) is the opposite of أخطأ.
      ["اصاب","اخطا"],["اصابت","اخطا"],["نجح","اخطا"],["صح","اخطا"],
      // Run 78: stored verb is تنخفض (not انخفض), so ارتفع needs its
      // own pair or «درجة الحرارة هترتفع الليلة» passes as correct.
      ["ارتفع","تنخفض"],["ارتفعت","تنخفض"],["يزداد","تنخفض"],
      // Run 87: «لازم نتجاهل الجفاف» must not pass for address-the-drought.
      ["نتجاهل","نعالج"],["تجاهل","نعالج"],["نهمل","نعالج"],
      // Run 91: جفّ (dried up) is the opposite of فاض/غمر (flooded).
      ["جف","غمر"],["جفت","غمر"],["جفاف","غمر"],["نشف","غمر"],
      // Run 95: أبرد (coldest) accepted for أحر (hottest) on shared
      // لدينا/يوم/مسجل — superlative antonyms need their own pairs.
      ["ابرد","احر"],["ابرد","اسخن"],["احر","ابرد"],["اسخن","ابرد"],
      // Run 99: أجف (driest) vs ممطر/ماطر/مطر (rainiest) — opposite
      // «أكثر شتاء ممطر منذ سنوات» was accepted for driest winter.
      ["ممطر","اجف"],["ماطر","اجف"],["مطر","اجف"],["ممطر","جاف"],["ماطر","جاف"],
      // Run103: light clothes / hot night is the opposite of layers/cold.
      ["خفيف","طبقات"],["حر","يبرد"],["حار","يبرد"]];
    function arHas(text, word) { return arContentWords(text).indexOf(arCanonWord(word)) !== -1; }
    for (var a = 0; a < answers.length; a++) {
      var seen = {}, total = 0, matched = 0;
      arContentWords(answers[a]).forEach(function (w) {
        if (seen[w]) return;
        seen[w] = true; total++;
        if (gw[w]) matched++;
      });
      var storedNums = arNumbers(answers[a]);
      var numsOk = Object.keys(storedNums).every(function (n) { return guessNums[n]; });
      var opposite = AR_OPPOSITES.some(function (pair) {
        // Run 78: حار here can come from درجة الحرارة (temperature),
        // not "hot" — «درجة الحرارة هتبقى أبرد الليلة» is correct, not
        // the opposite. Skip حار pairs when both sides name درجة.
        if ((pair[0] === "حار" || pair[1] === "حار") &&
            arHas(answers[a], "درجة") && arHas(guess, "درجة")) return false;
        return (arHas(answers[a], pair[1]) && arHas(guess, pair[0]) && !arHas(guess, pair[1])) ||
               (arHas(answers[a], pair[0]) && arHas(guess, pair[1]) && !arHas(guess, pair[0]));
      });
      // Run 27: scrambled keywords «الطقس عرق في أتصبب هذا جامد حر»
      // passed like a correct sentence. Arabic allows fronting
      // («في هذا الطقس أتصبب عرقًا»), so require that more than half
      // the matched words keep their stored relative order (longest
      // increasing subsequence). Run 27 follow-up: the gate must also
      // apply at matched == 2 — reversed «ده الجو في أوي كتير بعرق أنا»
      // and salad «كتير الجو أنا في عرق ده بعرق أوي الطقس» matched only
      // جو+عرقًا (2 of 3 stored) and slipped past a 3+ gate, while the
      // correct «أنا بعرق جامد أوي من الجو ده» keeps stored order.
      // Sole exception: a fronted prepositional phrase («في الجو ده
      // بعرق جامد») — first matched word is the last stored word, the
      // rest keep order, and a preposition directly precedes it.
      var orderOkAr = true;
      if (matched >= 2) {
        var pos = {}, seq = [], seqWords = [], seenG = {};
        arContentWords(answers[a]).forEach(function (w, i) { if (pos[w] === undefined) pos[w] = i; });
        arContentWords(guess).forEach(function (w) {
          if (pos[w] !== undefined && !seenG[w]) { seenG[w] = true; seq.push(pos[w]); seqWords.push(w); }
        });
        var lis = seq.map(function () { return 1; }), bestLis = seq.length ? 1 : 0;
        for (var x = 0; x < seq.length; x++) for (var y = 0; y < x; y++)
          if (seq[y] < seq[x] && lis[y] + 1 > lis[x]) { lis[x] = lis[y] + 1; if (lis[x] > bestLis) bestLis = lis[x]; }
        // >= 3/4 in order: one moved word in 4 is natural Arabic, but
        // 2-of-3 («عرق جو أتصبب») is a shuffled keyword list.
        orderOkAr = bestLis / seq.length >= 0.75;
        // Run 78: natural dialect «الجو هيبرد الليلة ودرجة الحرارة
        // هتنزل» fronts the time word AND puts subject before verb
        // (SVO), so LIS is only half although coverage is 4/5. A
        // dialect-verb sentence covering >=80% with LIS >= half is a
        // sentence, not a salad (reversed salads sit at LIS <= 2/5).
        if (!orderOkAr && matched / total >= 0.8 && bestLis / seq.length >= 0.5 &&
            String(guess || "").split(/[^ء-ي]+/).some(function (w) {
              return /^(بت|بي|هي|ها|حا|هت|هن|حت)/.test(w.replace(/[إأآٱ]/g, "ا").replace(/ة/g, "ه")) && w.length >= 4;
            })) orderOkAr = true;
        // Run 95: fronted time word + possessive at end («النهارده كان
        // أسخن يوم اتسجل عندنا», full coverage, LIS half) is a natural
        // sentence; a reversed salad sits at LIS 1/4 and stays out.
        if (!orderOkAr && matched / total >= 0.8 && bestLis / seq.length >= 0.5 &&
            /(^|\s)(كان|كانت|عندنا|لدينا)(\s|$)/.test(String(guess || "").replace(/[إأآٱ]/g, "ا")))
          orderOkAr = true;
        // Run 32: natural topicalisation «البرد متغلغل… أشعر» swaps only
        // the first two matched words; a shuffled list does not become
        // ordered by that one swap, so it stays rejected.
        if (!orderOkAr && seq.length >= 3) {
          var swapped = [seq[1], seq[0]].concat(seq.slice(2)), swapOrdered = true;
          for (var sw = 1; sw < swapped.length; sw++) if (swapped[sw] <= swapped[sw - 1]) swapOrdered = false;
          if (swapOrdered) orderOkAr = true;
        }
        if (!orderOkAr && seq.length >= 2 && seq[0] === Math.max.apply(null, seq)) {
          var restOrdered = true;
          for (var r = 2; r < seq.length; r++) if (seq[r] <= seq[r - 1]) restOrdered = false;
          var rawToks = String(guess || "")
            .replace(/[ً-ٰٟـ]/g, "")
            .replace(/[إأآٱ]/g, "ا").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
            .replace(/ة/g, "ه").replace(/ى/g, "ي")
            .split(/[^ء-ي0-9]+/).filter(Boolean);
          var firstIdx = -1;
          for (var t = 0; t < rawToks.length; t++)
            if (arCanonWord(rawToks[t]) === seqWords[0]) { firstIdx = t; break; }
          var PREPS = { "في": 1, "من": 1, "على": 1, "علي": 1, "الى": 1, "لدى": 1, "عند": 1, "بين": 1, "امام": 1, "وراء": 1, "تحت": 1, "فوق": 1 };
          // «في هذا الطقس…» — demonstrative sits between prep and noun.
          var pIdx = firstIdx - 1;
          while (pIdx >= 0 && ["هذا", "هذه", "ده", "دي", "ذلك", "تلك"].indexOf(rawToks[pIdx]) !== -1) pIdx--;
          if (restOrdered && pIdx >= 0 && PREPS[rawToks[pIdx]]) orderOkAr = true;
          // Run 36: fronted time adverbial is natural Arabic too —
          // «النهارده الصبح في صقيع على النجيلة» for stored «هناك صقيع
          // على العشب هذا الصباح» (time word first, rest in order).
          var TIME_WORDS = { "صباح": 1, "مساء": 1, "ليل": 1, "ليله": 1, "يوم": 1, "غدا": 1, "امس": 1, "الان": 1 };
          if (restOrdered && TIME_WORDS[seqWords[0]]) orderOkAr = true;
        }
      }
      // Negation flips meaning: «أنا مش بعرق خالص والجو بارد» matched
      // عرقًا+جو and passed. Reject when the guess negates but the
      // stored meaning does not (and vice versa).
      var NEG = { "مش": 1, "مو": 1, "ليس": 1, "ليست": 1, "وليس": 1, "وليست": 1, "لا": 1, "لم": 1, "لن": 1, "مفيش": 1, "مافيش": 1, "غير": 1, "بدون": 1, "منغير": 1, "ما": 1 };
      function hasNeg(text) {
        // Run 34: «مش حاسس» (numb) is a lexicalised negative phrase for
        // a positive stored word (مخدرة) — not a meaning-flipping negation.
        var t = " " + String(text || "").replace(/[إأآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي") + " ";
        ["مش حاسس", "مش حاسه", "لا اشعر"].forEach(function (ph) { t = t.split(" " + ph + " ").join(" مخدر "); });
        // Run 57: «لحد ما العاصفة تعدي» — ما after لحد/بعد/قبل/زي is a
        // relative particle (until/after/before/as), not negation;
        // it rejected a correct dialect paraphrase as negated.
        ["لحد ما", "لغايه ما", "بعد ما", "قبل ما", "زي ما", "اول ما"].forEach(function (ph) { t = t.split(" " + ph + " ").join(" حتى "); });
        return t
          .split(/[^ء-ي]+/).some(function (w) { return NEG[w] || NEG[arCanonWord(w)]; });
      }
      var negOk = hasNeg(guess) === hasNeg(answers[a]);
      // Run100: «مافيش مطر خالص» (no rain at all) REINFORCES driest —
      // negating the opposite of a stored word is not a meaning flip.
      // Exempt when every negation in the guess directly precedes an
      // opposite-of-stored word.
      if (!negOk && hasNeg(guess) && !hasNeg(answers[a])) {
        var gToks = String(guess || "").replace(/[إأآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").split(/[^ء-ي]+/).filter(Boolean);
        var oppOfStored = {};
        AR_OPPOSITES.forEach(function (pair) {
          if (arHas(answers[a], pair[1])) oppOfStored[arCanonWord(pair[0])] = 1;
          if (arHas(answers[a], pair[0])) oppOfStored[arCanonWord(pair[1])] = 1;
        });
        var negs = gToks.filter(function (w) { return NEG[w] || NEG[arCanonWord(w)]; });
        if (negs.length && gToks.every(function (w, i) {
          return !(NEG[w] || NEG[arCanonWord(w)]) ||
            (gToks[i + 1] && oppOfStored[arCanonWord(gToks[i + 1])]);
        })) negOk = true;
      }
      // Run105: «المظلة فقط تكفي تمامًا» / «لن تحتاج إلى معطف مطر» is
      // the opposite of «ستحتاج… وليس مظلة فقط», but shared words +
      // a negation on both sides passed every gate. Unnegated
      // sufficiency (تكفي/كفاية/كافية/تنفع) against a stored
      // «ليس…فقط», or negating the need verb the stored meaning
      // states positively (and vice versa), flips the meaning.
      // Negated sufficiency («مش هتكفي/لا تكفي») confirms not-just.
      var flipToksOf = function (x) { return String(x || "").replace(/[ً-ٰٟـ]/g, "").replace(/[إأآٱ]/g, "ا").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ة/g, "ه").replace(/ى/g, "ي").split(/[^ء-ي0-9]+/).filter(Boolean); };
      var suffState = function (x) {
        var toks = flipToksOf(x), out = { has: false, negated: false };
        toks.forEach(function (w, i) {
          if (/^(تكف|يكف|هتكف|كفاي|كافي|تنفع|ينفع|هتنفع|نافع)/.test(arCanonWord(w)) ||
              /^(تكفي|يكفي|هتكفي|كفايه|كافيه|تنفع|ينفع|هتنفع|تنفعش|يكفيش)/.test(w)) {
            out.has = true;
            // «ليست المظلة وحدها كافية» — negation scopes over the
            // clause, up to 3 tokens back; a distant لن in an earlier
            // clause («لن تحتاج… المظلة فقط تكفي») does not.
            for (var k = Math.max(0, i - 3); k < i; k++)
              if (NEG[toks[k]]) out.negated = true;
          }
        });
        return out;
      };
      var needState = function (x) {
        var toks = flipToksOf(x), out = { has: false, negated: false };
        toks.forEach(function (w, i) {
          if (/^(تحتاج|يحتاج|نحتاج|هتحتاج|حتحتاج|ستحتاج|محتاج)/.test(w)) {
            out.has = true;
            if (i > 0 && NEG[toks[i - 1]]) out.negated = true;
          }
        });
        return out;
      };
      var gSuff = suffState(guess), gNeed = needState(guess), sNeed = needState(answers[a]);
      var meaningFlip =
        (arHas(answers[a], "فقط") && hasNeg(answers[a]) && gSuff.has && !gSuff.negated) ||
        (sNeed.has && !sNeed.negated && gNeed.has && gNeed.negated) ||
        (sNeed.has && sNeed.negated && gNeed.has && !gNeed.negated);
      // Repetition salad: «عرق عرق عرق جو جو» — distinct words are
      // under 60% of content tokens. Natural emphasis («جدا جدا»)
      // stays above that.
      var gTokens = arContentWords(guess);
      var dupOk = gTokens.length < 4 || gCount / gTokens.length >= 0.6;
      // Run 49: a 3-word answer with an unmatched content word is a
      // keyword list, not a sentence («رعد كلب خوف»); longer answers
      // keep the 40% precision allowance for natural extra words.
      var shortOk = gCount > 3 || matched === gCount;
      // Run 54: salad «تحذير طقس شديد الليلة» (stored words, no
      // sentence) was accepted ✅ like a real paraphrase. When the
      // stored meaning carries a function word, a 4+ word guess with
      // none at all is a keyword list, not a sentence.
      var rawToksOf = function (x) { return String(x || "").replace(/[ً-ٰٟـ]/g, "").replace(/[إأآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").split(/[^ء-ي0-9]+/).filter(Boolean); };
      var FUNC_AR = { "في":1,"من":1,"الي":1,"علي":1,"ان":1,"أن":1,"إن":1,"ما":1,"لا":1,"لم":1,"لن":1,"هو":1,"هي":1,"انا":1,"انت":1,"نحن":1,"كان":1,"مع":1,"عند":1,"بعد":1,"قبل":1,"بين":1,"عن":1,"او":1,"ثم":1,"قد":1,"كل":1,"هذا":1,"هذه":1,"ذلك":1,"الذي":1,"التي":1,"فيه":1,"فيها":1,"هناك":1,"يوجد":1,"لان":1,"لأن":1,"علشان":1,"عشان":1,"اذا":1,"لو":1,"حتي":1,"عندما":1,"لكن":1,"سوف":1,"هل":1,"يا":1,"خلاص":1,"اوي":1,"قوي":1,"يعني":1,"بقي":1,"لسه":1,"كده":1,"بدري":1,"بحب":1,"عايز":1,"عاوز":1,"ممكن":1,"يمكن":1,"ربما":1,"فخد":1,"خد":1,"هات":1,"معاك":1,"معايا":1,"بعدين":1,"مفروض":1,"المفروض":1,"هيبقى":1,"هيبقي":1,"لازم":1,"يجب":1,"ينبغي":1,"نستعد":1,"نتجهز":1,"نجهز":1 }; // run74/78 + run101 modal/prepare verbs are sentence structure: dialect possibility/imperative/modal words are sentence structure, not a bare list
      var guessHasFunc = rawToksOf(guess).some(function (w) { return FUNC_AR[w]; });
      var storedHasFunc = rawToksOf(answers[a]).some(function (w) { return FUNC_AR[w]; });
      var guessHasVerb = rawToksOf(guess).some(function (w) {
        return ["قطعت","انقطعت","رجعت","اشتغلت","تسببت","انتهت","خوف","نور","انار","اضاء","بتلج","بينزل","ينزل","هتمطر","تمطر","بعرق","اتصبب","اشعر","احب","اريد","اذهب","يوجد","هناك","نازل","جاي","رايح","ماشي","تعوي","يعوي","بيصفر","تصفر","واقف","قاعد","نايم","صاحي"].indexOf(w) !== -1 ||
          (w.length >= 4 && w.charAt(w.length - 1) === "ت" && ["وقت","بنت","صوت","موت","زيت","بيت"].indexOf(w) === -1);
      });
      var storedContent = {}; arContentWords(answers[a]).forEach(function (w) { storedContent[w] = 1; });
      var verbNotStored = rawToksOf(guess).some(function (w) {
        var isVerb = ["قطعت","انقطعت","رجعت","اشتغلت","تسببت","انتهت","خوف","نور","انار","اضاء","بتلج","بينزل","ينزل","هتمطر","تمطر","بعرق","اتصبب","اشعر","احب","اريد","اذهب","نازل","جاي","رايح","ماشي","تعوي","يعوي","بيصفر","تصفر","واقف","قاعد","نايم","صاحي"].indexOf(w) !== -1 ||
          (w.length >= 4 && w.charAt(w.length - 1) === "ت" && ["وقت","بنت","صوت","موت","زيت","بيت"].indexOf(w) === -1);
        return isVerb && !storedContent[arCanonWord(w)];
      });
      // Run 68: salad «توقعات طقس بعد ظهر يتحسن» accepted — بعد alone
      // counted as the sentence function word. A 4+ word guess whose
      // only function words are بعد/قبل/عند/بين and with no dialect
      // verb prefix (بتقول/هيصفى) is a keyword list, not a sentence.
      var WEAK_FUNC = { "بعد":1, "قبل":1, "عند":1, "بين":1, "انا":1, "هو":1, "هي":1, "انت":1, "نحن":1 }; // run71: salad «توقعات قبل تحققت غادرت أنا الجو» passed — a lone pronoun is not sentence structure
      var guessHasStrongFunc = rawToksOf(guess).some(function (w) { return FUNC_AR[w] && !WEAK_FUNC[w]; });
      var guessHasDialectVerb = rawToksOf(guess).some(function (w) { return /^(بت|بي|هي|ها|حا|هت|هن|حت)/.test(w) && w.length >= 4; });
      // Run104: salad «طبقات بارد ليل ملابس ارتد» passed for stored
      // «ارتدِ طبقات — يبرد الجو ليلًا» — the stored meaning itself
      // has no function word, so the bare-list gate never fired and
      // LIS 3/4 cleared the order gate. A 4+ word guess with no
      // sentence structure whose matched words are NOT in stored
      // order is a keyword list even then; repeating the stored
      // order (or a real sentence with عشان/لأن/بيبرد) still passes.
      var seqOrderedAr = typeof seq !== "undefined" && seq && seq.length >= 2 &&
        seq.every(function (v, i) { return i === 0 || v > seq[i - 1]; });
      var bareListAr = gCount >= 4 && !guessHasStrongFunc && !guessHasDialectVerb && !verbNotStored &&
        (storedHasFunc || !seqOrderedAr);
      // Run 78: a dialect-verb sentence («الجو هيبرد الليلة...»)
      // has sentence structure even with no function word — it was
      // rejected identically to the opposite and the salad.
      var sentenceOk = !bareListAr && (gCount < 4 || guessHasFunc || guessHasDialectVerb || !storedHasFunc || verbNotStored || (guessHasVerb && matched / gCount >= 0.75));
      // Run 84: salad «مطر حفلة داخل سننقل أمطرت إذا إلى» accepted —
      // stored words near-order with function words dumped at the end.
      // A sentence never ends in a preposition/conditional particle.
      var rawGuessToks = rawToksOf(guess);
      var trailingFunc = rawGuessToks.length >= 4 &&
        ["الي","في","من","علي","اذا","لو","ان","لان","عشان","علشان","حتي","عندما","لكن","او","ثم","مع","بعد","قبل"].indexOf(rawGuessToks[rawGuessToks.length - 1]) !== -1;
      if (numsOk && !opposite && !meaningFlip && negOk && dupOk && orderOkAr && shortOk && sentenceOk && !trailingFunc && total && matched / total >= 0.6 && matched / gCount >= 0.4) return true;
    }
    return false;
  }
  // Score every recognition alternative and keep the best: the recogniser's
  // first guess is often wrong on accented speech while a later guess is
  // right. `result` is one SpeechRecognitionResult (list of alternatives).
  function bestScore(result, target) {
    var best = { heard: "", score: -1, result: null };
    // SpeechRecognitionResult is array-like (length + indexed alternatives);
    // tolerate a bare single-alternative object too.
    var n = result && typeof result.length === "number" ? result.length : (result && result[0] ? 1 : 0);
    for (var i = 0; i < n; i++) {
      var heard = (result[i] && result[i].transcript) || "";
      if (!heard) continue;
      var r = scoreText(heard, target);
      if (r.score > best.score) best = { heard: heard, score: r.score, result: r };
    }
    if (best.score < 0) {
      var r0 = scoreText("", target);
      best = { heard: "", score: r0.score, result: r0 };
    }
    return best;
  }

  // Round 3.18 (Mohsen): pronunciation feedback must TEACH, not just
  // red-mark wrong words. For each missed word: Arabic transliteration
  // (aligned by position when the line's `tr` token count matches the
  // scored word count, else the full-line transliteration once), a
  // listen button speaking just that word (TTS), and one short Arabic
  // tip where a known Arabic-speaker trap truly applies. No IPA — the
  // data carries none; transliteration + hearing the word is the guide.
  var PRON_TIPS = [
    { re: /th/, tip: "حرفا «th»: ضع طرف لسانك بين أسنانك وانفخ — ليست «س» ولا «ز» ولا «ت»." },
    { re: /^kn/, tip: "حرف «k» في أول الكلمة قبل «n» صامت لا يُنطق." },
    { re: /^wr/, tip: "حرف «w» في أول الكلمة قبل «r» صامت لا يُنطق." },
    { re: /mb$/, tip: "حرف «b» في آخر الكلمة بعد «m» صامت لا يُنطق." },
    { re: /ight$/, tip: "حرفا «gh» هنا صامتان — تُنطق الكلمة وكأنها تنتهي بـ«ايت»." },
    { re: /p/, tip: "حرف «p» ليس «ب»: أغلق شفتيك ثم ادفع الهواء بقوة صغيرة عند فتحهما." },
    { re: /v/, tip: "حرف «v» ليس «ف»: أسنانك العليا على شفتك السفلى مع اهتزاز صوتي." },
    { re: /ch/, tip: "حرفا «ch» يُنطقان «تش» كما في «تشاي»." },
    { re: /sh/, tip: "حرفا «sh» يُنطقان «ش»." },
    { re: /ed$/, tip: "نهاية «ed» في الماضي قصيرة جدًا — غالبًا «ت» أو «د» خفيفة، لا «إد» كاملة." }
  ];
  function pronTip(word) {
    var w = String(word || "").toLowerCase();
    for (var i = 0; i < PRON_TIPS.length; i++) if (PRON_TIPS[i].re.test(w)) return PRON_TIPS[i].tip;
    return "";
  }
  function pronGuideHtml(result, line) {
    if (!result || !result.words) return "";
    var missed = [], seen = {};
    result.words.forEach(function (w, i) {
      if (!w.ok && !seen[w.w]) { seen[w.w] = true; missed.push({ w: w.w, i: i }); }
    });
    if (!missed.length) return "";
    var trTokens = line && line.tr ? String(line.tr).split(/\s+/).filter(Boolean) : [];
    var aligned = trTokens.length && trTokens.length === result.words.length;
    var items = missed.map(function (m) {
      var tr = aligned ? trTokens[m.i].replace(/[؟?.,!،؛:]+$/, "") : "";
      var tip = pronTip(m.w);
      return "<li><b class='ltr'>" + esc(m.w) + "</b> " +
        "<button type='button' class='pron-listen' data-pron-word='" + esc(m.w) + "' aria-label='استمع إلى نطق " + esc(m.w) + "'>🔊</button>" +
        (tr ? " تُنطق: «" + esc(tr) + "»" : "") +
        (tip ? "<br><span class='pron-tip'>💡 " + esc(tip) + "</span>" : "") + "</li>";
    }).join("");
    var foot = (!aligned && line && line.tr)
      ? "<p class='pron-line-tr'>نطق الجملة كاملة: «" + esc(line.tr) + "»</p>" : "";
    return "<div class='pron-guide'><p><b>🎯 كلمات تحتاج تدريبًا على النطق:</b></p><ul>" + items + "</ul>" + foot + "</div>";
  }
  // One delegated listener for every pron-listen button, wherever the
  // guide was rendered (placement, dialogue player, exam bank).
  document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("[data-pron-word]") : null;
    if (b) speak(b.getAttribute("data-pron-word"));
  });

  // Western digits -> Arabic-Indic digits, for counts shown in Arabic text
  // (e.g. bank size). Keeps counts dynamic: they follow the loaded data.
  function arDigits(n) { return Number(n).toLocaleString("en-US"); }

  /* ---------- gating ---------- */
  // Free dialogues (every 2nd per book — 50%, Task P) open WITHOUT an
  // account — viewing lines, playing audio/video and doing the quiz need
  // no sign-in. Only locked dialogues show the paywall, and no sign-in is
  // needed to see it. Saving progress needs no account either: guests save
  // locally in this browser (Store "guest" bucket); signing in (header
  // button, optional) only syncs progress across devices once Firebase
  // is live.
  function requireAccess(d) {
    if (isLocked(d)) { showUpgrade(d); return false; }
    return true;
  }
  function showUpgrade(d) {
    var sub = CFG.SUBSCRIPTION;
    var html = '<div class="lock-card">' +
      '<div style="font-size:2.4rem">🔒</div>' +
      '<h2>هذا الحوار للمشتركين</h2>' +
      (d ? "<p>«" + esc(d.titleEn) + "» — " + esc(d.titleAr) + "</p>" : "") +
      "<p>الموقع مجانًا للتدريب والتعليم — تدرّب على الحوارات والجمل والأفلام والأخبار كل يوم.</p>" +
      '<div class="price-tag">$' + sub.price.toFixed(2) + ' <small>/ شهر</small></div>' +
      '<p class="muted">اشتراك شهري — يمكن إلغاؤه في أي وقت. الدفع آمن عبر Stripe — سجّل دخولك أولًا، وبعد الدفع يتفعّل اشتراكك تلقائيًا على حسابك.</p>' +
      '<p><button class="btn btn-gold" id="btn-subscribe">اشترك — $' + sub.price.toFixed(2) + '/شهر</button></p>' +
      '<p class="small muted">الكتب نفسها (PDF/EPUB) تُباع بشكل منفصل على <a href="' + CFG.PAYHIP_STORE + '" target="_blank" rel="noopener">Payhip</a>.</p>' +
      "</div>";
    view.innerHTML = html;
    document.getElementById("btn-subscribe").addEventListener("click", function () {
      openSubscribe();
    });
    window.scrollTo(0, 0);
  }

  /* ---------- shared bits ---------- */
  function bookCard(b) {
    var ds = dialoguesOf(b.id);
    var card = el("div", "card book-card");
    card.innerHTML =
      "<h3>" + esc(b.titleAr) + "</h3>" +
      '<p class="ltr small muted">' + esc(b.titleEn) + "</p>" +
      "<p>" + esc(b.blurbAr) + "</p>" +
      "<p><span class='chip'>" + ds.length + " حوار</span>" +
      "</p>" +
      '<p><span class="price">الكتاب على Payhip: $' + b.payhipPrice.toFixed(2) + "</span> " +
      '<a href="' + CFG.PAYHIP_STORE + '" target="_blank" rel="noopener">اشترِ الكتاب</a></p>' +
      '<button class="btn btn-teal btn-block">افتح الحوارات</button>';
    card.addEventListener("click", function () { navigate("book/" + b.id); });
    return card;
  }
  function dlgRow(d, opts) {
    opts = opts || {};
    var media = KALIMA.media[d.id] || {};
    var locked = isLocked(d);
    var row = el("div", "dlg-row" + (locked ? " locked" : ""));
    row.innerHTML =
      '<img src="' + esc(media.scene || "") + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' +
      '<div class="t"><b>' + esc(d.titleAr || d.titleEn) + '</b>' +
      '<span class="ltr">' + esc(d.titleEn) + "</span><br>" +
      '<span>' + esc(d.section.ar || "") + " · " + d.lines.length + " أسطر</span></div>" +
      (opts.done ? '<span class="done-mark">✓ تم</span>' : "") +
      (locked ? '<span class="badge-lock">🔒 مشتركين</span>' : '<span class="badge-free">مجاني</span>');
    row.addEventListener("click", function () {
      if (!requireAccess(d)) return;
      navigate("dialogue/" + d.id);
    });
    return row;
  }
  function setActiveNav(route) {
    var top = (route || "home").split("/")[0];
    nav.querySelectorAll(".nav-link").forEach(function (a) {
      a.classList.toggle("active", a.getAttribute("data-route") === top);
    });
  }
  function updateChip() {
    var u = window.Auth && Auth.user;
    if (!u) {
      chip.innerHTML = '<a class="btn btn-gold" href="#/auth" style="padding:.35em .9em">دخول / تسجيل</a>';
      return;
    }
    chip.innerHTML = "<span>👤 " + esc(u.name || u.email) + "</span> " +
      (u.provider === "demo" ? '<span class="demo-badge">وضع تجريبي</span>' : "") +
      (u.subscribed ? '<span class="badge-sub">مشترك</span>' : '<span class="badge-free">مجاني</span>') +
      ' <button class="btn btn-ghost" id="btn-logout" style="padding:.3em .8em">خروج</button>';
    document.getElementById("btn-logout").addEventListener("click", function () {
      Auth.signOut().then(function () { toast("تم تسجيل الخروج"); navigate("home"); });
    });
    // Round 3.13 §1b: show the account photo (if uploaded) in the
    // profile chip, replacing the generic person glyph.
    getProfilePhoto().then(function (photo) {
      var u2 = window.Auth && Auth.user;
      if (!photo || !u2 || !document.body.contains(chip)) return;
      var name = chip.querySelector("span");
      if (!name) return;
      name.textContent = "";
      var img = document.createElement("img");
      img.className = "chip-photo"; img.src = photo; img.alt = "صورتك · Your photo";
      name.appendChild(img);
      name.appendChild(document.createTextNode(" " + (u2.name || u2.email)));
    });
  }

  /* ---------- views ---------- */
  // Round 3.2 (bug 10): the stats strip renders its final live numbers
  // immediately, with NO count-up animation — the animation showed wrong
  // intermediate values on load. animateStats was removed entirely.
  function vHome() {
    // Task M: new-user onboarding slot — the FIRST thing on the home page.
    // Filled asynchronously below (banner while no placement is saved, level
    // chip once there is one); empty until then, so nothing flashes.
    var onboard = el("div", "onboard-slot");
    view.appendChild(onboard);
    // Daily pick (fixed 2026-12-16, Mohsen: it looked frozen day after
    // day): the old formula used only the day-of-month (1-31) with a
    // step of 7, so consecutive days landed a few dialogues apart in
    // the same book and the pick repeated every month. Now the pick
    // is a deterministic function of the full local date: days since
    // epoch x 137 (coprime with the pool size), so it is stable all
    // day, different tomorrow, jumps across books, and does not
    // repeat until the whole free pool has cycled.
    // Daily pick must always be a FREE dialogue (75% free), so a
    // visitor without a subscription can actually open it.
    var freePool = KALIMA.content.filter(function (d) { return isFree(d); });
    var nowD = new Date();
    var epochDay = Math.floor(Date.UTC(nowD.getFullYear(), nowD.getMonth(), nowD.getDate()) / 86400000);
    var pick = freePool[((epochDay * 137) % freePool.length + freePool.length) % freePool.length];
    // v3.64 (Mohsen approved preview): highlighted placement box FIRST.
    var placementBox = el("section", "placement-hero");
    placementBox.setAttribute("aria-label", "اختبار تحديد المستوى");
    placementBox.innerHTML =
      '<div class="placement-inner"><div>' +
      '<span class="placement-badge">🎯 إبدأ من هنا — مجانًا</span>' +
      '<h2>حدّد مستواك الآن</h2>' +
      '<p class="placement-lead">اختبار تحديد مستوى مجاني، وبعده تقرير مفصّل في المهارات الأربع وخطة تحسين أسبوعية شاملة تناسب مستواك — تعرف تبدأ منين بالظبط.</p>' +
      '<div class="placement-steps"><span>1 · اختبار المستوى</span><span>2 · تقرير المهارات الأربع</span><span>3 · خطة تحسين أسبوعية</span></div>' +
      '</div><div class="placement-cta">' +
      '<a class="btn-placement" href="#/placement">🎯 اختبر مستواك في حوالي 7 دقائق</a>' +
      '<small>مجاني — من غير تسجيل مسبق</small>' +
      '</div></div>';
    view.appendChild(placementBox);
    var hero = el("div", "hero");
    // Round 3.10 (fix 1): the placement test is the FIRST thing a new
    // user must do, so its CTA sits on its OWN ROW at the very top of
    // the hero — big, gold, 3D — right under the headline, with the
    // "start by finding your level" line above it. The books button
    // moves to a second row underneath. (Nav item unchanged.)
    hero.innerHTML =
      "<p class='hero-start'>تعلّم الإنجليزية كما تُقال في الحياة اليومية</p>" +
      '<div class="cta-row cta-hero"><a class="btn btn-gold btn-3d btn-daily-phrases" href="#/phrases">💬 إبدأ بالجمل اليومية <span class="en-gloss">· <bdi>Daily Phrases</bdi></span></a><button class="btn btn-ghost" type="button" id="btn-browse-sections">🧭 تصفّح الأقسام</button></div>' +
      "<p>الموقع مجانًا للتدريب والتعليم.</p>" +
      '<div class="support-box"><div class="support-text"><h3>❤️ إدعم KALIMA</h3><p>الموقع مجاني للتدريب والتعليم، والدعم اختياري — دعمك يساعدنا نكمل ونضيف محتوى جديد كل يوم.</p></div><a class="support-square" href="https://paypal.me/kalimaenglish" target="_blank" rel="noopener" aria-label="إدعم KALIMA"><span class="support-heart">❤️</span><span>إدعم<br>KALIMA</span></a></div>' +
      '<div class="cta-row hero-trio"><a class="btn btn-ghost" href="#/clips">🎬 تعلم من الأفلام</a><a class="btn btn-ghost" href="#/news">📰 أخبار اليوم</a><a class="btn btn-ghost" href="#/podcast">🎧 Podcast</a></div>';
    view.appendChild(hero);
    hero.querySelector("#btn-browse-sections").addEventListener("click", function () {
      var t = document.getElementById("learning-sections");
      if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    // Task K: site statistics strip — every number is computed LIVE from
    // the loaded data, never hardcoded, so the strip grows automatically
    // with later merges (175 now -> 675 -> 2,675) with no code change.
    // Phrasal verbs / idioms use the same distinct-count dedup as Task I.
    var siteStats = el("div", "stats-strip");
    var pvCount = 0, idCount = 0, seenPv = {}, seenId = {};
    (KALIMA.content || []).forEach(function (d) {
      (d.phrasals || []).forEach(function (p) { var k = String(p.verb || "").trim().toLowerCase(); if (k && !seenPv[k]) { seenPv[k] = true; pvCount++; } });
      (d.idioms || []).forEach(function (x) { var k = String(x.idiom || "").trim().toLowerCase(); if (k && !seenId[k]) { seenId[k] = true; idCount++; } });
    });
    (KALIMA.phrasalsExtra || []).forEach(function (p) { var k = String(p.verb || "").trim().toLowerCase(); if (k && !seenPv[k]) { seenPv[k] = true; pvCount++; } });
    (KALIMA.idiomsExtra || []).forEach(function (x) { var k = String(x.idiom || "").trim().toLowerCase(); if (k && !seenId[k]) { seenId[k] = true; idCount++; } });
    function statCell(num, ar, en, href) {
      // Round 3.17 (Mohsen): stats-strip numbers in Latin digits with
      // comma separators (229, 10,100) — strip only; arDigits stays
      // everywhere else on the site.
      // v3.87 (Mohsen): each stats square is clickable to its content.
      return '<a class="stats-cell" href="' + href + '" aria-label="' + ar + '"><div class="stats-num" data-n="' + num + '">' + Number(num).toLocaleString("en-US") + '</div><div class="stats-label">' + ar + '</div><div class="en-sub">' + en + '</div></a>';
    }
    // Round 3.29 (Mohsen): biggest numbers first — 10,100 phrases first,
    // 229 dialogues last (far left in RTL).
    var cells = "";
    if (KALIMA.phrases && KALIMA.phrases.length) {
      cells += statCell(KALIMA.phrases.length, "جملة محادثة يومية", "Daily phrases", "#/phrases");
    }
    cells += statCell((KALIMA.pte || []).length, "سؤال تدريب", "Exam questions", "#/exam") +
      statCell(pvCount, "فعل مركب", "Phrasal verbs", "#/phrasals") +
      ((KALIMA.collocations || []).length ? statCell(KALIMA.collocations.length, "تركيب ثابت", "Collocations", "#/collocations") : "") +
      statCell(idCount, "تعبير", "Idioms", "#/idioms") +
      statCell((KALIMA.content || []).length, "حوار", "Dialogues", "#/books") +
      '<a class="stats-cell" href="#/podcast" aria-label="حلقة Podcast"><div class="stats-num" id="stats-podcast">…</div><div class="stats-label">حلقة Podcast</div><div class="en-sub">Podcast episodes</div></a>';
    siteStats.innerHTML = cells;
    view.appendChild(siteStats);
    fetch("data/podcast.json?v=4.44").then(function (r) { return r.json(); }).then(function (eps) {
      var n = document.getElementById("stats-podcast");
      if (n && Array.isArray(eps)) n.textContent = eps.length.toLocaleString("en-US");
    }).catch(function () {});

    // v3.36: عبارة اليوم (flip card) + تحدي الدقيقة (one quick MCQ)
    (function(){
      var pool=(KALIMA.phrases||[]); if(!pool.length) return;
      var now=new Date(), seed=Math.floor(now.getTime()/(6*3600*1000)); // rotate every 6 hours (Mohsen)
      var ph=pool[seed%pool.length];
      var wrap=el("div","daily-duo");
      wrap.innerHTML=
        "<div class='daily-card flip' id='daily-flip' role='button' tabindex='0'>"+
        "<div class='daily-tag'>✨ عبارة اليوم</div>"+
        "<div class='daily-en' dir='ltr'>"+esc(ph.en)+"</div>"+
        "<div class='daily-hint'>اسمعها، واكتب معناها بالعربي:</div>"+
        "<input class='daily-guess' type='text' placeholder='اكتب المعنى هنا…' style='width:90%;padding:9px;border-radius:10px;text-align:center'>"+
        "<div class='daily-ar' hidden></div>"+
        "<button class='btn btn-gold daily-check' type='button'>صحّح لي</button> "+
        "<button class='btn btn-ghost daily-say' type='button'>🔊 اسمعها</button></div>"+
        "<div class='daily-card' id='minute-card'><div class='daily-tag'>⏱️ تحدي الدقيقة</div><div id='minute-body'></div></div>";
      view.appendChild(wrap);
      var flip=wrap.querySelector("#daily-flip");
      // Editing the guess clears the old verdict — a stale ✅ must never
      // sit under a changed (possibly opposite) answer (run 20).
      flip.querySelector(".daily-guess").addEventListener("input",function(){
        var ar=flip.querySelector(".daily-ar"); ar.hidden=true; ar.innerHTML="";
      });
      flip.addEventListener("click",function(e){
        if(e.target.closest(".daily-say")){ if(window.speechSynthesis){var u=new SpeechSynthesisUtterance(ph.en);u.lang="en-GB";speechSynthesis.speak(u);} return; }
        if(e.target.closest(".daily-check")){
          var g=(flip.querySelector(".daily-guess").value||"").trim();
          // Egyptian/dialect variants accepted; distinct content-word
          // coverage required (see checkDailyPhrase, audit gap 7).
          var ok=checkDailyPhrase(g, ph);
          var ar=flip.querySelector(".daily-ar"); ar.hidden=false;
          ar.innerHTML=(ok?"✅ صح! أحسنت.<br>":"❌ مش بالظبط.<br>")+"المعنى الصحيح: <b>"+esc(ph.ar)+"</b>";
          return;
        }
      });
      var q=pool[(seed*13+7)%pool.length];
      var opts=[q]; var i=1;
      while(opts.length<4){ var c=pool[(seed*29+i*101)%pool.length];
        if(opts.indexOf(c)<0 && !opts.some(function(o){return o.ar===c.ar;})) opts.push(c); i++; }
      // Real shuffle (audit gap 4): the old seed sort left the correct
      // option in a predictable slot.
      opts=shuffledCopy(opts);
      var body=wrap.querySelector("#minute-body");
      body.innerHTML="<p class='minute-q'>ما معنى هذه العبارة؟</p><div class='daily-en' dir='ltr'>"+esc(q.en)+"</div>"+
        opts.map(function(o){return "<button class='btn btn-ghost minute-opt' type='button' data-id='"+esc(o.id)+"'>"+esc(o.ar)+"</button>";}).join("")+
        "<div class='minute-fb' hidden></div>";
      body.querySelectorAll(".minute-opt").forEach(function(b){
        b.addEventListener("click",function(){
          var ok=b.getAttribute("data-id")===q.id, fb=body.querySelector(".minute-fb");
          fb.hidden=false;
          if(!ok && !b.dataset.tried){ // run31: first wrong = retry, no reveal/lock
            b.dataset.tried="1"; b.disabled=true; b.classList.add("opt-wrong");
            fb.innerHTML="❌ ليست هذه — جرّب مرة أخرى."; return;
          }
          fb.innerHTML= ok? "✅ أحسنت! المعنى الصحيح: <b>"+esc(q.ar)+"</b><br><a href='#/phrases'>تدرّب على عبارات أكثر ←</a>"
                         : "❌ ليست هذه — اختيارك كان معنى عبارة أخرى. المعنى الصحيح: <b>"+esc(q.ar)+"</b><br><a href='#/phrases'>تدرّب على عبارات أكثر ←</a>";
          body.querySelectorAll(".minute-opt").forEach(function(x){x.disabled=true;});
        });
      });
    })();

    // Daily News English (free section): homepage card, today's top 3.
    if (window.News) {
      var newsHome = el("div", "news-home-slot");
      view.appendChild(newsHome);
      News.renderHomeCard(newsHome);
    }

    var stats = el("div", "grid grid-3");
    view.appendChild(stats);
    Store.getStats().then(function (s) {
      var unlocked = !!localStorage.getItem("kalimaFollowUnlocked");
      stats.innerHTML =
        '<div class="stat-card"><div class="num">' + s.completedCount + "/" + arDigits(s.totalDialogues) + '</div><div>حوارات منجزة</div><div class="en-sub">Dialogues completed</div></div>' +
        '<div class="stat-card"><div class="num">' + s.streakDays + ' 🔥</div><div>أيام متتالية</div><div class="en-sub">Day streak</div></div>' +
        '<div class="stat-card"><div class="num">' + (s.placement && unlocked ? s.placement.level : "—") + '</div><div>مستواك' + (s.placement && unlocked ? " (" + s.placement.score + "%)" : (s.placement ? " — نتيجتك جاهزة، افتحها بكود المتابعين" : "")) + '</div><div class="en-sub">Your level</div></div>';
      // Task M: onboarding banner / level chip.
      Store.get("onboardDismissed", null).then(function (dismissed) {
        if (s.placement && !localStorage.getItem("kalimaFollowUnlocked")) {
          onboard.innerHTML = "<div class='level-chip'>" +
            "<span>🔑 نتيجتك جاهزة — افتحها بكود المتابعين</span>" +
            "<a class='btn btn-gold' href='#/placement'>اعرض نتيجتي ←</a></div>";
        } else if (s.placement) {
          // Saved placement → compact chip: level + stage wording + the
          // stage button (same destination as the results screen) + retake.
          var lvl = s.placement.level;
          var stageMap = { A1: 1, A2: 5, B1: 11, B2: 18, C1: 25, C2: 30 }; // fallback; source of truth is Practice.stageDayFor
          var dayN = (window.Practice && Practice.stageDayFor) ? Practice.stageDayFor(lvl) : (stageMap[lvl] || 1);
          onboard.innerHTML = "<div class='level-chip'>" +
            "<span>🎯 مستواك: <b>" + esc(lvl) + "</b> — إبدأ من هذه المرحلة</span>" +
            "<span class='en-sub'>Your level: <b>" + esc(lvl) + "</b> — start from this stage.</span>" +
            "<a class='btn btn-gold' href='#/plan/day-" + dayN + "'>إبدأ مرحلتك <span class='en-gloss'>· <bdi>Start Your Stage</bdi></span> ←</a>" +
            "<a class='level-retake' href='#/placement'>أعد الاختبار <span class='en-gloss'>· <bdi>Retake Test</bdi></span> ↺</a></div>";
        } else if (!dismissed) { onboard.innerHTML = ""; }
      });
    });

    var h2 = el("h2", "section-title", "حوار اليوم المقترح");
    view.appendChild(h2);
    view.appendChild(el("p", "en-sub", "Suggested dialogue of the day"));
    var pickRow = dlgRow(pick); pickRow.classList.add("daily-dlg"); view.appendChild(pickRow);

    var h3 = el("h2", "section-title", "أقسام التعلم"); h3.id = "learning-sections";
    view.appendChild(h3);
    view.appendChild(el("p", "en-sub", "Learning sections — choose where to start"));
    var grid = el("div", "grid grid-2");
    var CARD_ICONS = {"#/phrases": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z\"/></svg>", "#/clips": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\"/><path d=\"M2 9h20M7 4v5M17 4v5M10 13.5l5 2.5-5 2.5z\"/></svg>", "#/news": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 22h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0V9\"/><path d=\"M18 14h-8M15 18h-5M10 6h8v4h-8z\"/></svg>", "#/podcast": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 18v-6a9 9 0 0 1 18 0v6\"/><path d=\"M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z\"/></svg>", "#/phrasals": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 3 4 7l4 4\"/><path d=\"M4 7h16\"/><path d=\"m16 21 4-4-4-4\"/><path d=\"M20 17H4\"/></svg>", "#/collocations": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71\"/><path d=\"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71\"/></svg>", "#/idioms": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z\"/><path d=\"M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z\"/></svg>", "#/books": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20\"/><path d=\"M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z\"/></svg>", "#/practice": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"12\" cy=\"12\" r=\"6\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/></svg>", "#/plan": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3\" y=\"4\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M16 2v4M8 2v4M3 10h18M9 16l2 2 4-4\"/></svg>", "#/vocab": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z\"/></svg>", "#/exam": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M22 10 12 5 2 10l10 5 10-5z\"/><path d=\"M6 12.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-3.5\"/><path d=\"M22 10v6\"/></svg>"};
    [["#/phrases", "💬", "جمل يومية", "Daily Phrases", arDigits((KALIMA.phrases || []).length) + " جملة محادثة يومية في " + arDigits(Object.keys(KALIMA.phraseCats || {}).length) + " قسم — استمع وانطق وتعلّم"],
     ["#/clips", "🎬", "تعلم من الأفلام", "Learn from Movies", "مقاطع قصيرة من أفلام ومسلسلات مع أسئلة فهم وتدريب ترديد"],
     ["#/silent-speaking", "🎙️", "صِف الموقف", "Describe the Situation", "250 فيديو صامتًا (10 ثوانٍ) من أفلام ومسلسلات — شاهده ثم صِف الموقف بصوتك واحصل على درجتك"],
     ["#/ai-chat", "🤖", "دردشة وتصحيح مع مساعد ذكي", "AI Chat & Correction", "300 حوار: المساعد الذكي يسألك والمايك يفتح تلقائيًا، يصحّح جملتك بعد كل إجابة ويقولك الأفضل تقول إيه، لحد التقييم النهائي"],
     ["#/conversation", "📞", "مكالمة تليفونية مع شخصية", "Phone Call Role-Play", "200 موقف حقيقي: مكالمة صوتية مع نادل أو مدير أو طبيب، ترد بصوتك على كل سؤال وتحصل على درجتك في نهاية المكالمة"],
     ["#/dictation", "🎧", "اسمع واكتب", "Listen & Write", "500 جملة بلهجات بريطانية وأمريكية وأسترالية وهندية — اكتب ما سمعته بالضبط"],
     ["#/correct-sentence", "✏️", "صحّح الجملة", "Correct the Sentence", "500 جملة في كل منها خطأ قواعد واحد — صحّحه وتعلّم القاعدة"],
     ["#/order-dialogue", "🔀", "رتّب الحوار", "Order the Dialogue", "500 حوار ملخبط الجمل — رتّبه بالترتيب الصحيح"],
     ["#/guess-word", "🔍", "خمّن الكلمة من السياق", "Guess from Context", "500 فقرة: خمّن معنى الكلمة من السياق كما في اختبارات IELTS / TOEFL"],
     ["#/challenge60", "⏱️", "تحدي 60 ثانية", "60-Second Challenge", "500 موضوع مفاجئ: تحدث دقيقة كاملة من غير توقف واحصل على درجتك"],
     ["#/news", "📰", "أخبار اليوم", "Live News", "أخبار اليوم بالإنجليزية المبسطة مع عبارات من الميديا"],
     ["#/podcast", "🎧", "Podcast", "Podcast", "حلقات إنجليزية مبسطة مع النص والكلمات المفتاحية وأسئلة فهم"],
     ["#/books", "📚", "مجموعات الحوارات", "Dialogue Collections", arDigits(CFG.BOOKS.length) + " مجموعات فيها " + arDigits((KALIMA.content || []).length) + " حوار مصوّر موزّع عليها — افتح مجموعة وتدرّب"],
     ["#/practice", "🏋️", "تدرّب", "Practice", "14 وضع تدريب: استماع، نطق، كتابة، مفردات"],
     ["#/plan", "🗓️", "خطتي — 30 يوم", "My 30-Day Plan", "خطة يومية تُوصلك إلى الطلاقة خطوة بخطوة"],
     ["#/vocab", "🃏", "كلماتي", "My Words", "بطاقات الأفعال المركبة والتعابير"],
     ["#/phrasals", "⚡", "أفعال مركبة", "Phrasal Verbs", arDigits(phrasalList().length) + " فعل مركب بالمعنى والمثال — ابحث واستمع وتعلّم"],
     ["#/collocations", "🧩", "تراكيب ثابتة", "Collocations", arDigits((KALIMA.collocations || []).length) + " تركيب شائع بالمعنى والمثال — تحدّث كما يتحدث أهل اللغة"],
     ["#/idioms", "💡", "تعابير اصطلاحية", "Idioms", arDigits(idiomList().length) + " تعبير اصطلاحي بالمعنى والمثال — تحدّث بطبيعية أهل اللغة"],
     ["#/exam", "🎓", "تدريب الامتحانات", "Exam Practice", arDigits((KALIMA.pte || []).length) + " سؤال تدريب على اختبارات <bdi dir='ltr'>IELTS / TOEFL / PTE</bdi>"]]
      .forEach(function (c) {
        var card = el("div", "card mode-card");
        card.innerHTML = "<span class='card-icon'>" + (CARD_ICONS[c[0]] || c[1]) + "</span><h3>" + c[2] + "</h3><p class='en-sub'>" + c[3] + "</p><p class='muted'>" + c[4] + "</p>";
        card.addEventListener("click", function () { location.hash = c[0]; });
        grid.appendChild(card);
      });
    view.appendChild(grid);
    if (window.Auth && Auth.isDemo) {
      var note = el("p", "small muted center", "وضع تجريبي: إعدادات Firebase لم تُستكمَل بعد — تُحفَظ الحسابات والتقدّم في هذا المتصفح فقط حتى نوصّل Firebase.");
      view.appendChild(note);
      view.appendChild(el("p", "en-sub center", "Demo mode: Firebase settings are not filled in yet — accounts and progress are saved in this browser only until Firebase is connected."));
    }
  }

  function newDialogues() {
    return (KALIMA.content || []).filter(function (d) { return String(d.id).indexOf("X-") === 0; });
  }
  function vBooks() {
    view.appendChild(el("h2", "section-title", bi("مجموعات الحوارات — " + arDigits((KALIMA.content || []).length) + " حوار", "Dialogue Collections")));
    view.appendChild(el("p", "muted", "افتح الحوارات الجديدة المضافة مباشرة وتدرّب عليها، ومجلدات الكتب تحتها. الموقع مجانًا للتدريب والتعليم، والكتب نفسها (PDF/EPUB) متوفرة على Payhip."));
    var nd = newDialogues();
    var folder = el("div", "card book-card");
    folder.style.cssText = "border:3px solid #c9a227;margin-bottom:1.2rem;cursor:pointer";
    folder.innerHTML = "<h3>🆕 حوارات جديدة مضافة</h3>" +
      '<p class="ltr small muted">New Dialogues</p>' +
      "<p>" + arDigits(nd.length) + " حوار جديد مضاف للموقع، يفتح مباشرة من غير ما تدخل على مجلدات الكتب — ابحث وصفِّ حسب الموضوع وتدرّب.</p>" +
      '<button class="btn btn-gold btn-block">افتح الحوارات الجديدة</button>';
    folder.addEventListener("click", function () { navigate("dialogues"); });
    view.appendChild(folder);
    view.appendChild(el("h2", "section-title", bi("مجلدات الكتب", "Book Volumes")));
    var grid = el("div", "grid grid-books");
    CFG.BOOKS.forEach(function (b) { grid.appendChild(bookCard(b)); });
    view.appendChild(grid);
  }
  function vDialogues() {
    var nd = newDialogues();
    view.appendChild(el("h2", "section-title", bi("🆕 الحوارات الجديدة — " + arDigits(nd.length) + " حوار", "New Dialogues")));
    view.appendChild(el("p", "muted", "حوارات جديدة مضافة للموقع، مستقلة عن مجلدات الكتب — افتح أي حوار مباشرة وتدرّب. الموقع مجانًا للتدريب والتعليم."));
    var back = el("p", "", '<a href="#/books">← رجوع لمجموعات الحوارات ومجلدات الكتب</a>');
    view.appendChild(back);
    var secs = [];
    nd.forEach(function (d) { var a = d.section && d.section.ar; if (a && secs.indexOf(a) === -1) secs.push(a); });
    secs.sort();
    var tools = el("div", "vocab-tools");
    var search = el("input", "vocab-search"); search.type = "search";
    search.placeholder = "ابحث بعنوان الحوار…"; search.setAttribute("aria-label", "بحث في الحوارات الجديدة");
    var sel = el("select", "vocab-filter"); sel.setAttribute("aria-label", "تصفية حسب الموضوع");
    var o0 = el("option", "", "كل الموضوعات"); o0.value = "all"; sel.appendChild(o0);
    secs.forEach(function (a) { var o = el("option", "", esc(a)); o.value = a; sel.appendChild(o); });
    tools.appendChild(search); tools.appendChild(sel); view.appendChild(tools);
    var listWrap = el("div"); view.appendChild(listWrap);
    var shown = 60;
    function renderList() {
      var q = search.value.trim().toLowerCase(), cat = sel.value;
      var all = nd.filter(function (d) {
        if (cat !== "all" && (!d.section || d.section.ar !== cat)) return false;
        if (!q) return true;
        return String(d.titleAr || "").indexOf(q) !== -1 || String(d.titleEn || "").toLowerCase().indexOf(q) !== -1;
      });
      listWrap.innerHTML = "";
      listWrap.appendChild(el("p", "muted", arDigits(all.length) + " حوار"));
      if (!all.length) listWrap.appendChild(el("p", "card center", "لا توجد نتائج مطابقة — جرّب كلمة أخرى."));
      Store.get("completed", {}).then(function (done) {
        all.slice(0, shown).forEach(function (d) { listWrap.appendChild(dlgRow(d, { done: !!done[d.id] })); });
        if (all.length > shown) {
          var more = el("button", "btn btn-gold btn-block", "عرض المزيد (" + arDigits(all.length - shown) + " حوار متبقٍّ)");
          more.addEventListener("click", function () { shown += 60; renderList(); });
          listWrap.appendChild(more);
        }
      });
    }
    search.addEventListener("input", function () { shown = 60; renderList(); });
    sel.addEventListener("change", function () { shown = 60; renderList(); });
    renderList();
  }

  function vBook(bookId) {
    var b = bookOf(bookId);
    if (!b) { vHome(); return; }
    view.appendChild(el("h2", "section-title", b.titleAr));
    view.appendChild(el("p", "muted ltr", b.titleEn + " — " + b.blurbEn));
    var ds = dialoguesOf(bookId);
    Store.get("completed", {}).then(function (done) {
      ds.forEach(function (d) { view.appendChild(dlgRow(d, { done: !!done[d.id] })); });
      var sub = el("div", "card center");
      sub.innerHTML = "<p>أكمل تدريبك على كل الحوارات والجمل والأفلام — الموقع مجانًا للتدريب والتعليم.</p>" +
        '<a class="btn btn-gold" href="#/membership">اشترك — $2.99/شهر</a>';
      view.appendChild(sub);
    });
  }

  function vDialogue(id) {
    var d = byId(id);
    if (!d) { vHome(); return; }
    if (!requireAccess(d)) return;
    var media = KALIMA.media[id] || {};
    Store.recordActivity();
    var head = el("div", "card");
    // Round 3.2 (bug 9): show the title ONCE. The head used to render the
    // title in Arabic (h2) AND in English (a line below), and for 96/229
    // dialogues the "situation" paragraphs repeat the title verbatim too —
    // so the same words appeared two or three times. Now: one h2, and the
    // situation lines render only when they actually add new text.
    head.innerHTML =
      "<p class='muted'>" + esc(d.section.ar) + " · " + esc(bookOf(d.book).titleAr) + "</p>" +
      "<h2>" + esc(d.titleAr || d.titleEn) + "</h2>" +
      ((d.situationAr && d.situationAr !== d.titleAr && d.situationAr !== d.titleEn) ? "<p>" + esc(d.situationAr) + "</p>" : "") +
      ((d.situationEn && d.situationEn !== d.titleEn && d.situationEn !== d.titleAr) ? '<p class="muted ltr">' + esc(d.situationEn) + "</p>" : "");
    view.appendChild(head);

    // video (try candidates in order) or scene image
    var vw = el("div", "video-wrap");
    view.appendChild(vw);
    var vids = media.video || [];
    var vi = 0;
    function tryVideo() {
      vw.innerHTML = "";
      if (vi >= vids.length) {
        // No video at all: animate the scene picture (slow Ken Burns pan)
        // so the page never looks dead while the audio plays. Dialogues
        // without a scene picture (787 of 1016 have no media entry) get a
        // branded fallback panel instead of a broken img on black. The K logo
        // is inlined as the same data URI the header uses: assets/logo-k.png
        // was never pushed to the repo, so the file path 404s live.
        if (!media.scene) { sceneFallback(); return; }
        var img = el("img", "scene kenburns");
        img.alt = d.titleEn;
        img.addEventListener("error", sceneFallback);
        img.src = media.scene;
        vw.appendChild(img);
        return;
      }
      function sceneFallback() {
        vw.innerHTML = "";
        var fb = el("div", "scene-fallback");
        fb.innerHTML =
          '<img class="scene-fallback-logo" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAMAAABrrFhUAAAB/lBMVEUAPUfct2nkvGvtwm4LQ0oAAAA0WE9veVlPZ1PGrGi2pGd7gVwALUKnmmOJiFyYk2QjTEqJimFccFiZkV5CXU4uXGX///8AKj5VVVUaTVcAPz+nl15/f38BMj4AVVUbUFp3gmM3YmtsiI08YFd5lJiSp6g/Pz/62ZFXd31hblMA//8iU1vRpVr95aY/P39LbGRXdGZbe4QaUFskVV4xXmUoWGIzYmtNbHJRc3oAf39CaXNVeIJremKsq6ettbU7Z24AAFUrV18mV2BVVapFbnRKcXpifIJ7nJyDf1SUn5+Dmpq7oF28tIS4uMa7ybvcsF/CtILPz8//0HT23aH/5JTh4eEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABRYBdkAAAAgHRSTlP+/////gD///////////////////+NBP8D1QT/Av8D0f91LP8lGgT/OP8Bw///BP//Oeu3eayJNkYCYUb/ERRdA4bBA1xqMR//GCH//xIT//8Q////EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMIqrxoAABQISURBVHja7V0JQ+M4stZlSXbiKxcNNE03fU/PsXPu7Mzs7L5j9933e///r7yqkmQ7IQMkDtixowYaAoTUp7pVqmLRlvX8Aj/e/LT8pGixo1346j99/5c3K6Dn4vk2WtkW8l9E0erD8vqYCd+E4Xz5M2Dw4rOHAADkv301IOoDBtev3hJx9wDwLIr+eTk06gMGy38gAu8C4CJa/TBM8h0Er1bRxR0AgIh8fT1Y8gmC8x9Byf0WAMAdrwZNPkGwXBcD1qT/1+8HTz8g8O2vTTGoAXgX3VyPgH5A4PpD9OVtAP4u+usoyCcIPsB2bwDwLLoZDf2EwLN1AJ5Hb75hI1rqTUCAefp/vWajWuf/5q0h8/7Pt2pcAKhvvSlgTgG8Ghn9gMArJwSM6P96dPQDAl8TAgjAi9X5CAFg16sXDoAXIxQALwQXCMBn0R9HST8g8MdoBQBcRN+NFYAlEM/GywCAwL9HK/ZupBrAa4F3LFqds9Guc9QBH9R4AQBfgEXLMQOwBABGLAEoA+yNGjMA6g37+3ED8Ce2HDcAS/Zp3AB8z75ho17nTI0bgG/GDsDIyT8BcFqndVqndVqndVp9dVGUGjX9Ok2SxFZfq9HRzyWX6Rrxqmcc+qjPXnDBRYKfX2WcJ/nE9o4F9JalmML/DoBAAvTHCnHOJBdCSslz2ye9oBNxa3E5YRpeLm//IlOgnxdI/1xyvyTX/REFFVevq7EQAHEIAEqEUW/Qn+DTTozuAQSKzbbRz6WZHgQAA88uLJKZ1/TnCvkORCHtXh0oNnk8ABSzAp6K6E+rPyMMfMvCc8OnMjaqpwBM2gOgUIoASvhEJeGvCI4OQVZ9KYXtGIDssQBwBhCUSZN+Un86qdlBZMVwOSAG+rN1+lH9Ofb3X+sB6wA0gDl5AhX9JaBRSlGxg6mtoRocAKD2yQGs6Beo/mr2F2H74W8UemgcQM+LDiD5GaJSf5bL5vYr92Y4WMRB6QAwgJIcQFIEQdynoHFF2P68CNtvCaLOAIDXtGW1AwAjQHIAG/SnaqobxsCG7bf4IPlGnagBxUycxLdWErcRAaKfI/2Fp1/Ikk0r9gfbpzz5RS6F237VmRa8grXx4NXVGds/FlC07+jgFN7ggfprsL+MafsRgQmGyrj9SL6ynahCm8MqcWX+vcRH7LRFNAhcLW1j//liWiCni/XtN8gS0ku/nsSyEwCUfv16Ixfw+rX9SrcIh8EAggNc0S+T4qxyfmS88NsPwi8cHLQNwAlcdaEG1OvXX1m7JSGypwiQXZEvYUs9zZgNM0LU20+7r1Mk37kChaGUBKUNn1oVKPby/RdfvIcX8/nnn/9Hwwr8sqcSJAMIDnCgH9WfCqGgjEMiJHPcb9iULXKOhohCY2Vj87RcsAYAr8gX+ztC+Gvzmn4xm2qv/YWYOG3nhF+IUk3VLKU/SH6QmsVSJk+eEfvqq9+BDNjFYmEbS+8lAhgBcpGqin6uz5D9q8BHVcIPX56pkpMVzIkx6HHOn1oTYm+KooA3WJo+tNEBYABF4ujHXEBMjhZ+ivtN5JPwk+7Xc+L9mAJiZRMHlHxiGQDckyRNwfDN57lfeI4x288KABVxtf+g/kIk5LYfhV9IpwspJwZ84FJCs8R7CVKap5aBKXo+Wx7chwNKiSwc6M+C9aM4UAXLD1RbZHdQNT4paCvyRa6f2grYdGMhQ6TIAbsCoCgFqqfaW7zZmXF0he13dIp4Yoh8nhGxFfPz8MiTB0OSlgjvZAV2D4YoBSpsoB84wSWC3fZ7tx9WmpHVD+nQwPzi6Xffuy3iMOGwiwBr+gt/4OC3XxlvDJMYD16c1W8yPy+7cYQPlQ8gzYfeA9EP1twnvsUkxPyiygQRp5NBTEWIFjLdVTh8qIQIGED8JUd/zpz4+6xXMa/zgE7vq/XdR0vYTTh8uJRYCk5voN848Qdr57m/Il84lw81fyplIF91d0R2DwfED35dmRC5s39CWmf9vedf50G8lsfndO5Qtfu9PRd4IAAKw73E0S+59jiUa5QC+WURyM/r3e/2XOQwOgANINBfOO+3mAVfF75TihAIOvLJHoYHw2PHDoBzfZWjP1WldDnQJvdD4EuaD8nPQp5AdKX5DwyASwEWiujPfOrLrMm5cFqeYgHetPvdF0gchAPAs9OK0puGYn/n+0yqjKh3eeHtZUgNUATci/qQAwCQg95neLghraU0X+lPO5zuSysPz3Dv9Xbg8z+iH5BhBJtQdh+DIZf0Dp4PfeXjbu8MStEf8u8F4F4zqNgMs35AP1h9LDXAEyAWPB/BqwIQW8U8aY/Ibw0AVUHmRH8COs8fAKchB5gHDzfoQyHSBWNHBMA9IoApQJli/Y+caxB6PACtlJ9MwgmAzkVPyb+jROZhOgB83oTOQTIM/mTGppTqiRNf/KBUSIG7RBBj/QOglRJMZQz6Dn7akBI8w/IPCPZzXkl6yAP0k/x2ANDvFiXRL+kAbAGKXqaTpNb9XvULeET18m6fy+PtBQCdAZHmN7k7DIKIUMbADDJTa6ofH2U9vdr4mwDc6wjhwYFcYN7DoIq3mAEWYgL6Pmy/V/2+GrKntwT29gTJAIDnI2KTgHwXtP2ptkJO3BmvDwRFt/mOx3SFL6X5iPRzCewP7gAGwPOQAQ9ur+hJzLMXAPJORyiTmcGDHaDcwpOAg4somDXdF8JA1mcA9tIB+GuZkTI1lAFKJO78JGy/DrqvX17vAQHAIvtL3P8S67vgE/B6ilhmLuGTCZcQT+0RXGrfywyCAQC3hsvLEgJBlQMjFGczKoNWIQ3QV7/nQI6QAtsP7j/EvBYzILMpuMOu9MklwURVBTxQABKB9F/CpoMeyNRUc1fq5S2/5OZo7gbuAQDGT5NY5qlMF87rMZgCVXj2L6qDjuECQAYgkfNYlsDvsP0QEX70Ca8qCTBgADACSBN5GVMEBNu/4HQA5M/+xRFYvpYcUMgE6ActWFKF8wSNHyvmgg6DXA5k2ADEMQg/j02MxbAqoTpn487CYsuOrp3NzjnBnF+KS54YAfEP+L6YAnUZcJcAPbqb4bsCYPgl/EszYnzjU6Ci6zPupwIAD0GR/stUEPvH+sxXfMtcs+Ncu+gAzIEn/F94mjj2zykFGm4/qeEBcKtQUuFlEuCAnLErAw6wonS3v/8wAg4ABQj0p+Tm53Hhzn/kceq+vXSA4XibCO1ekZRT3bzvwIYHwGY+ABQgp/tUGkM+yyZ4BYIyHmqYAGyIACpAuk4G6i9LFJ6D8WMJ+Q/EATEqALzflRpfAm+G0A/nwdfncwH0Z2yqU4vb74RfjQUALIMj+pnJNB7/DUD4dxEBqgOP0fyVkwXeCUzsYHp4PgQAfxPWTFVpJljqbdhw1sOUYCKQfu0uOhxXxucgAOQCk572ZQa67/hSHm0BcCcHls3K5Iiy3YfkALoIc2XyWA7F9O0GQIEFkOD9HXXQ28YVTrD+P61afowNAFZKCa6fa/kxxFaQ94XDRghjjzznsS8Ar92d3wwin8lwm7ffDQDQnyTDVH4PEwHu7z4MuBHs3aWysDI19T85Oh2g6RtpWk5mVquhgnAvAHSVmvM4zYweIgb3+QHVnc84xp7AdmyeYGzjCoEkSRMe+qCqsXBA3Q0wjpM0vcxS3/BmOBmh+8rkQhMgTIpfXiapyapOD8PA4P6EiDOU1GMu+cc5T8zHVMrYFIOA4P6jMeW6IwMYQH/KUwMcYRZYCz0Ilfiws0HrCr/TJM4Skdk5QKBtgmygj50NHgSACv0wkAMyDvEhcoGmS/CpPe4s0cPOBisE4ozjBZHYLpL/FqYoQCEeuTZ44OFoaA4leJ7IDBRArrE0KiuUiWWjMcRgAagRkGkmEzADwmjjSqNQGYijlYQHV4jUDcLwkogxmCUqStj90kMQH2elyC4lMkVokZeBGCxSvCZAHdGACxapgE8mxfEFSzuVyVUITOYyXriLIhYvR9GxOT9KZbBboaRvE0iJQmkW2P9RqxLPSyfsDNsDNvoEDRKARqNUsgRYKlBiZ0BihjNdHh8EuwGgagQSsH98gbdFuWUf8ep4bEAQSsygHFPR9I4c0ECAYy8sU2DvgFQxHBqAdRNTnWGfzORoTMKuxdK+XSi1CTZgBVNlsDmgOaPCIZnqKUIQ2gWqowdg640R4REQeFGca42TNJLiyhAyeTFlBAFYRXUU9wZ3vzPkEKCkgcXeQTRLApiAeigh3QQBdlLoulHYowCA0bHvkw6GwOK5KfsoiAnOiAncxRGdk8nM9BABoOlUjgdSjXUjRUFDIgzmz0IFrRcE0XMI9myjUyUSZYw3RoSlDorABG6Kgp8eRN1jRL8h2A+Axm8JvsjAEpZXlnSgCZcIXDWRxqahveaCvRspZaErmuugJZOrwhVQ4ywBWd+e1pdUVT/XxwbAy3s6SFzV48KEtW6mYO466QET0CVK3z6A+iaLXjQP3AWA+1to5LKaGmE06jvjGsmDc+SYAHh/UnfOFiLvIwRt+gjVI9PkRFMjqTPfVdT6kSoi1NbQ1ULZRwjaNFPDaaLVDMWCiqgVzRVE12AaOgn4y8SmpxC0AECtIZDiEZrgejqR7iaZ1wTVtSLlZ8r0TBe0a6dXzZGiQXql84gXzhMwVU/VaqyUHyzSKwe5ZT/BMEkJzWFc4FPhTBXXVhlb66WNdjKur57stpP2rlbgPg6o0gOuoTy11EwUc5110RfyvSWrMmPt3aTecEHLztJurGqFgHZhkp5ad58+V9PQS7KqtSTnsD+Xrdu21l5HQGgXKtsp3atzBtFPmanbKrlmEz25ctq6t/hahYWQrq+4nJy5Obs4XqCaslffNnCdtgSfqL4rwQf1FW7WmAjrOmznjLnZojItppg5910lF77Npp+20j0XHGS+QLPW0vVY9pGxqCZtxi6H4q8bqkbbjY4hCACIVgMW8iYChiVeFTpFIKjXTl7NEzC+12zhRg757qs9BeChAxbSLQiAKvQFVlRu7YLkxrDZ0H3DB87qSJXgLacYQ2kXEaAzOPG9tWZ1v+VKGaoNCI4XAESgyUMyc0LhYiIRxmoGg1j3XK7GzzgIujhZPtDs8TWXkPxh5wwm1ahZGjii49tjV33zza7aD7bsLN1EQDQRyB1nCSAbOy8TG6D2q+Zuk1RUc5cJrU5uZB8KgHWX0E8aCkZw4gZukhhUw0fBMyycQQwz6IAT5vpYOeBW0a1MzxwCFBd7BFAMinRz+DZpw7nrw/nkUdLhANhwiACBK4eInGBdgRMDRKPWhfVdzLoTq3ziiZNtByz8tjtA88b83EHmSq6DNbg9gb0RIUjbJwB2HLjYyBAFBNzEMcXC6E236TVSzTtpWHTIxdOO3DwoABvGEBFYOARQ+ENYjOq/FgNe9eIOBmFyvABsGkMg3NdVuYgoTBrATnTBJVjrxYUQ5NkTA5BJsWXtMXFyizHEsbMeAew/p9cmsJb1BELvFrHgGTwpAMbfBnGLLkfh/3sPXl6/gSLdCC5BMVIl+8QQDV3YnMbTn7UnAM4JbiQKKwSQ8ydh2M4Ec8r12VI9lOHJl83LzYWzh+3eAKwbQ+QBbxxoAJutKg1VjQdB0BUT6JndXL+DpfcHYC02rhAgE1g0td9iXQzEE+v/6uVqrQt4U276No3fxnHcbA9HaPO45BYPUAP2JMxhQrew9oy5SLvJB7z/n/c4fR4UX20EQn3AfgBsGENEgMWy1n5BSzgxqD3jjgD43y++eC+dLZT1agMAzZ9Z04Sx8nJB5tCPpA1TSXWYwZd0owNevnz5yy8GZd/Qx9kMtMJMtxCB29cxqRuLrPW/DWXnHNuShyPEbgCgPJS6vdoAsBkZNhFw5lBXwzhzFsSgxV9rIwKzhKatr01fT/71P2fTdgBczcUa/U0EclarQjINimxDJwDc4wi1eUnrxpA0YdL0AeZVktgyFy12A4DNw8qyDP8r6d22BEBtGkOMC1jqBzGS8jNVhhTVAptx3lFWeMvaNxjaiI03IkxfQuQdAuWzBf478PNpJwCYh3eWbhcZUn4g6AFBfF+rwlixbs4I7zgXeN2OA25HhusISMz81OFQT4evt31d+TYERHWCptyhAe/QABw2I7TFFGxBIN1wAcgH6ikALTdm48xwQwo8AuQVJmyQANxKk24gIJz2x4PBgQKwxRRwOWfBH3Bnh6gK590BYB4VABpMdxcC5BCwNO2uQMI8qhLcymMo+0ETOoeA6e44wN5hBvlhrFN+C4GsQsDlhTpdpXSJkGZChFxhvBJ9GMZMbumB0qfIXUqk42WzW4uCobLMDpSrXj8z9AjQyPJcDbdZ5YYx3Dx6Iikoe1IvvJELYuGo7lBVS9hmZHPFoPwMG/NS7LROGJzWiZtO67RO67RO60D+7AkAdeKAEa9zdj1uAK7ZctwSsGQ/jRuAP7GbcQNww1bno9aBKxaNWQmov4lY9PWYAfgAAIxZBs5XEXsXfTdaFlDfRRfsefR2vAD8U/ScRRejVYNqCcSzaLwsoN4C8SyKnkWv1Eg1wIsIAYhejNMQnK/+EDkAnkUfRsgC6kcg3AEQvRuhHgQNiPQ7AKKL1bdjQ+DT6kVUA/CH6O31uBD4Bi1ADQBww7jCYnXjBKACAL78/YgQUL8P9FcARF+OCAGg/8toEwAwBTfno+H/iv4GAIDA278dQ+3Vp7cN+psAgFisfhg8Amq5quR/EwA0DD+eDxoCdf5j5O3fNgDAI4r+74fhDoxWavlfQGJ0BwAYH71ZDhMCIP8NEXgnANFnBMH54CYlq3Mi/7PoPgDALwYIVj//cK2GAgIQcr38eRVFf35+m9otAICWQDlZ3bz6fncQHh20nV+P+rT86WaF+u35Nlr/HzEl/DaeBmsYAAAAAElFTkSuQmCC" alt="">' +
          '<p class="scene-fallback-title">' + esc(d.titleAr || d.titleEn) + "</p>" +
          '<p class="scene-fallback-en" dir="ltr">' + esc(d.titleEn || "") + "</p>";
        vw.appendChild(fb);
      }
      var v = document.createElement("video");
      v.src = vids[vi];
      // Show the scene picture as poster while the video loads,
      // instead of a black box with a buffering indicator.
      if (media.scene) v.poster = media.scene;
      v.controls = true;
      v.playsInline = true;
      v.preload = "metadata";
      v.muted = true;
      v.loop = true;
      v.addEventListener("error", function () { vi++; tryVideo(); });
      v.addEventListener("loadeddata", function () { /* first frame shows as poster */ });
      vw.appendChild(v);
    }
    tryVideo();

    // controls
    var ctrl = el("div", "card");
    ctrl.innerHTML =
      '<div style="display:flex;gap:.6rem;flex-wrap:wrap;align-items:center">' +
      '<button class="btn btn-teal" id="btn-playall">▶ استمع إلى الحوار كاملًا</button>' +
      speedSelectorHtml() +
      '<button class="btn btn-gold" id="btn-record">🎙️ سجّل صوتك</button>' +
      '<button class="btn btn-ghost" id="btn-stop">⏹ إيقاف</button>' +
      '<span class="accent-toggle"><button id="acc-gb" class="' + (accent === "en-GB" ? "on" : "") + '">🇬🇧 بريطاني</button>' +
      '<button id="acc-us" class="' + (accent === "en-US" ? "on" : "") + '">🇺🇸 أمريكي</button></span>' +
      '<span class="small muted" id="audio-note"></span></div>';
    view.appendChild(ctrl);
    var note = ctrl.querySelector("#audio-note");
    if (!media.audio) note.textContent = "ملاحظة: هذا الحوار ليس له تسجيل بشري بعد — الصوت من جهازك (TTS).";
    ctrl.querySelector("#btn-playall").addEventListener("click", function () {
      var v = vw.querySelector("video");
      if (v) { v.play().catch(function () {}); }
      playAll(d, function (i) {
        document.querySelectorAll(".line-row").forEach(function (r, j) { r.classList.toggle("active", j === i); });
        if (i < 0 && v) v.pause();
      });
    });
    // Prominent record button: scrolls to the full-dialogue record card
    // ("دورك الآن") and starts it, so recording is unmissable.
    ctrl.querySelector("#btn-record").addEventListener("click", function () {
      var card = document.getElementById("fullrec-card");
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "start" });
        var s = document.getElementById("fullrec-start");
        if (s && !s.disabled) s.click();
      }
    });
    ctrl.querySelector("#btn-stop").addEventListener("click", function () {
      stopAudio();
      var v = vw.querySelector("video");
      if (v) v.pause();
      document.querySelectorAll(".line-row").forEach(function (r) { r.classList.remove("active"); });
    });
    ctrl.querySelector("#acc-gb").addEventListener("click", function () { setAccent("en-GB"); });
    ctrl.querySelector("#acc-us").addEventListener("click", function () { setAccent("en-US"); });

    // lines
    d.lines.forEach(function (line, i) {
      var row = el("div", "line-row");
      row.innerHTML =
        '<div class="speaker-badge">' + esc(line.speaker) + (line.speakerAr ? " · " + esc(line.speakerAr) : "") + " " + (line.gender === "female" ? "👩" : "👨") + "</div>" +
        '<div class="line-en">' + esc(line.en) + "</div>" +
        '<div class="line-ar">' + esc(line.ar) + "</div>" +
        (line.tr ? '<div class="line-tr">' + esc(line.tr) + "</div>" : "") +
        '<div class="line-actions">' +
        '<button class="audio-btn" data-line-btn="' + i + '">🔊 استمع</button>' +
        speedSelectorHtml() +
        '<button class="audio-btn" data-rec-btn="' + i + '">🎙️ سجّل وقارن</button>' +
        "</div><div class='rec-result small'></div>";
      row.querySelector("[data-line-btn]").addEventListener("click", function (ev) {
        // Single-line listen: the video plays with the line and pauses when
        // it ends (unless a full play-all chain is running).
        playLine(d, i, ev.currentTarget).then(function () { if (!playAllActive) pauseVideo(); });
      });
      row.querySelector("[data-rec-btn]").addEventListener("click", function (ev) { recordLine(d, i, row); });
      view.appendChild(row);
    });

    view.appendChild(shadowingPanel(d));
    // full-dialogue record & repeat ("دورك الآن")
    view.appendChild(recordFullDialogue(d));

    // quiz + extras
    if (d.q1 || d.q3) {
      var qcard = el("div", "card");
      qcard.innerHTML = "<h3>❓ أسئلة الحوار</h3>";
      view.appendChild(qcard);
      [d.q1, d.q3].forEach(function (q, qi) {
        if (!q) return;
        var box = el("div");
        box.innerHTML = "<p><b>" + esc(q.promptAr || q.q || "اختر الإجابة الصحيحة") + "</b>" + (q.q && q.promptAr ? "<br><span class='ltr small'>" + esc(q.q) + "</span>" : "") + "</p>";
        var fb = el("div", "quiz-feedback");
        // Shuffle display order (audit gap 4) without mutating q.opts:
        // data order puts the correct answer first far too often. `oi`
        // stays the original index, so q.correct still identifies it.
        var order = shuffledCopy(q.opts.map(function (opt, oi) { return oi; }));
        var attempts = 0;
        order.forEach(function (oi) {
          var opt = q.opts[oi];
          var b = el("button", "quiz-opt ltr", esc(opt));
          b.addEventListener("click", function () {
            var ok = oi === q.correct;
            attempts++;
            if (!ok && attempts === 1) {
              // Real retry (human test 2026-12-17): first wrong answer
              // disables only that option and does not reveal the key.
              b.disabled = true; b.classList.add("opt-wrong");
              fb.textContent = "✗ ليست هذه الإجابة — حاول مرة أخرى";
              fb.className = "quiz-feedback no";
              return;
            }
            box.querySelectorAll(".quiz-opt").forEach(function (x, xj) {
              x.disabled = true;
              if (order[xj] === q.correct) x.classList.add("opt-correct");
              else if (x === b) x.classList.add("opt-wrong");
            });
            fb.innerHTML = ok
              ? "✓ صحيح! أحسنت — الإجابة: <b class='ltr'>" + esc(q.opts[q.correct]) + "</b>. راجع سطر الحوار الذي وردت فيه لتثبيت معناها في السياق."
              : "✗ الإجابة الصحيحة: <b class='ltr'>" + esc(q.opts[q.correct]) + "</b> — قارنها بسطر الحوار الذي وردت فيه لترى لماذا تناسب السياق.";
            fb.className = "quiz-feedback " + (ok ? "ok" : "no");
            if (ok) Store.recordActivity();
          });
          box.appendChild(b);
        });
        box.appendChild(fb);
        qcard.appendChild(box);
      });
    }
    if (d.q2) {
      var q2 = el("div", "card");
      q2.innerHTML = "<h3>✍️ املأ الفراغ</h3><p>" + esc(d.q2.ar || "") + "</p>" +
        (d.q2.en ? "<p class='ltr muted'>" + esc(d.q2.en) + "</p>" : "") +
        '<div style="display:flex;gap:.5rem"><input id="q2-in" dir="ltr" lang="en" style="text-align:left" placeholder="اكتب إجابتك هنا"><button class="btn btn-teal" id="q2-btn">تحقق</button></div>' +
        '<p class="quiz-feedback" id="q2-fb"></p><p class="small muted">تلميح: هذه الجملة من قسم "Make it your own" — اكتب جملة من حياتك بالفعل أو التعبير.</p>';
      view.appendChild(q2);
      q2.querySelector("#q2-btn").addEventListener("click", function () {
        var v = q2.querySelector("#q2-in").value.trim();
        var fb = q2.querySelector("#q2-fb");
        if (!v) { fb.textContent = "اكتب إجابتك أولًا"; return; }
        fb.textContent = "✓ تم تسجيلها! قارن جملتك بالنموذج في قسم الجمل أدناه.";
        fb.className = "quiz-feedback ok";
        Store.recordActivity();
      });
    }
    if (d.sentences && d.sentences.length) {
      var sc = el("div", "card");
      sc.innerHTML = "<h3>💬 جمل مهمة للتدرّب على الموضوع</h3>" + d.sentences.map(function (s) {
        return "<p><span class='ltr'><b>" + esc(s.en) + "</b></span><br>" + esc(s.ar) +
          (s.gloss && s.gloss.length ? "<br><span class='small muted'>" + s.gloss.map(function (g) { return esc(g.en) + " = " + esc(g.ar); }).join(" · ") + "</span>" : "") + "</p>";
      }).join("");
      view.appendChild(sc);
    }
    if ((d.phrasals && d.phrasals.length) || (d.idioms && d.idioms.length)) {
      var vc = el("div", "card");
      var h = "<h3>📖 مفردات الحوار</h3>";
      // Honesty (human test run 25): expressions not in the dialogue
      // lines were presented as dialogue vocabulary. Split in-lines
      // vs extra topic practice and label the extra ones plainly.
      var linesText = " " + (d.lines || []).map(function (l) { return String(l.en || "").toLowerCase(); }).join(" ") + " ";
      var inLines = function (phrase) {
        var w = String(phrase || "").toLowerCase().replace(/[^a-z' ]/g, " ").split(" ").filter(Boolean);
        if (!w.length) return false;
        if (linesText.indexOf(" " + w.join(" ") + " ") !== -1 || linesText.indexOf(" " + w.join(" ") + ".") !== -1) return true;
        if (w.length > 1) {
          var stem = w[0].replace(/(ing|ed|es|s)$/, "");
          return linesText.indexOf(stem) !== -1 && linesText.indexOf(" " + w.slice(1).join(" ")) !== -1;
        }
        return linesText.indexOf(" " + w[0] + " ") !== -1;
      };
      var phrHtml = function (list) {
        return list.map(function (p) {
          return "<p><b class='ltr'>" + esc(p.verb) + "</b> — " + esc(p.meaningAr) +
            (p.example ? "<br><span class='ltr small muted'>\u201c" + esc(p.example) + "\u201d</span>" : "") + "</p>";
        }).join("");
      };
      var idiHtml = function (list) {
        return list.map(function (x) {
          return "<p><b class='ltr'>" + esc(x.idiom) + "</b> — " + esc(x.meaningAr) +
            (x.meaningEn ? " <span class='small muted ltr'>(" + esc(x.meaningEn) + ")</span>" : "") +
            (x.example ? "<br><span class='ltr small muted'>\u201c" + esc(x.example) + "\u201d</span>" : "") + "</p>";
        }).join("");
      };
      if (d.phrasals && d.phrasals.length) {
        var phrIn = d.phrasals.filter(function (p) { return inLines(p.verb); });
        var phrOut = d.phrasals.filter(function (p) { return !inLines(p.verb); });
        if (phrIn.length) h += "<h4>" + (phrIn.every(function (p) { return String(p.verb || "").trim().indexOf(" ") === -1; }) ? "أفعال مهمة من الحوار" : "الأفعال المركبة من الحوار") + "</h4>" + phrHtml(phrIn);
        if (phrOut.length) h += "<h4>أفعال إضافية للتدرّب على الموضوع (ليست في نص الحوار)</h4>" + phrHtml(phrOut);
      }
      if (d.idioms && d.idioms.length) {
        var idiIn = d.idioms.filter(function (x) { return inLines(x.idiom); });
        var idiOut = d.idioms.filter(function (x) { return !inLines(x.idiom); });
        if (idiIn.length) h += "<h4>تعابير من الحوار (Expressions)</h4>" + idiHtml(idiIn);
        if (idiOut.length) h += "<h4>تعابير إضافية للتدرّب على الموضوع (ليست في نص الحوار)</h4>" + idiHtml(idiOut);
      }
      vc.innerHTML = h;
      view.appendChild(vc);
    }
    if (d.tryit) {
      var tc = el("div", "card");
      tc.innerHTML = "<h3>🗣️ جرّبها بنفسك (Make it your own)</h3><p><b>" + esc(d.tryit.promptAr) + "</b></p>" +
        "<p class='ltr'>" + esc(d.tryit.promptEn) + "</p>" +
        "<p class='muted'>مثال للرد: <span class='ltr'>" + esc(d.tryit.replyEn) + "</span><br>" + esc(d.tryit.replyAr) + "</p>" +
        '<textarea id="tryit-in" rows="2" dir="ltr" lang="en" style="text-align:left" placeholder="اكتب جملتك هنا..."></textarea>' +
        '<p><button class="btn btn-teal" id="tryit-btn">حفظ جملتي</button></p><p class="quiz-feedback" id="tryit-fb"></p>';
      view.appendChild(tc);
      tc.querySelector("#tryit-btn").addEventListener("click", function () {
        var v = tc.querySelector("#tryit-in").value.trim();
        var fb = tc.querySelector("#tryit-fb");
        if (!v) { fb.textContent = "اكتب جملتك أولًا"; return; }
        fb.textContent = "✓ تم حفظها في تقدّمك";
        fb.className = "quiz-feedback ok";
        Store.recordActivity();
      });
    }
    var done = el("div", "card center");
    done.innerHTML = '<button class="btn btn-gold" id="btn-done">✓ أنهيتُ هذا الحوار</button> ' +
      '<a class="btn btn-ghost" href="#/practice">أكمل التدريب</a>';
    view.appendChild(done);
    done.querySelector("#btn-done").addEventListener("click", function () {
      // No account needed: guests save locally in this browser (Store guest
      // bucket); signing in only syncs later. Never prompt for sign-in here.
      Store.markComplete(d.id, 100).then(function () { toast("✓ تم تسجيل أنك أنهيت الحوار"); });
    });
    window.scrollTo(0, 0);
  }

  function setAccent(a) {
    accent = a;
    localStorage.setItem("kalima_accent", a);
    var g = document.getElementById("acc-gb"), u = document.getElementById("acc-us");
    if (g) g.classList.toggle("on", a === "en-GB");
    if (u) u.classList.toggle("on", a === "en-US");
    toast(a === "en-GB" ? "الصوت: بريطاني 🇬🇧" : "الصوت: أمريكي 🇺🇸");
  }

  // Human Arabic message for a SpeechRecognition error, telling the user
  // what to do. "not-allowed" (mic blocked) is the common one: the user must
  // allow the mic in the browser (lock icon next to the address bar).
  function srErrorMessage(ev) {
    var code = (ev && ev.error) || "";
    if (code === "not-allowed" || code === "service-not-allowed")
      return "الميكروفون غير مسموح به — فعّل إذن الميكروفون من إعدادات المتصفح (اضغط على أيقونة القفل 🔒 بجانب عنوان الموقع واسمح بالميكروفون) وحاول مرة أخرى.";
    if (code === "no-speech")
      return "لم نسمع صوتًا — تحدث بصوت أوضح واقترب من الميكروفون وحاول مرة أخرى.";
    if (code === "audio-capture")
      return "لا يوجد ميكروفون متصل بهذا الجهاز — وصّل ميكروفونًا وحاول مرة أخرى.";
    if (code === "network")
      return "خدمة التعرّف على الصوت تحتاج إلى الإنترنت — تأكد من اتصالك بالإنترنت وحاول مرة أخرى.";
    return "تعذّر سماعك — تأكد من أن الميكروفون مسموح به وحاول مرة أخرى.";
  }

  // Session-based per-line recording: the user may pause mid-sentence, so
  // recognition runs continuously (auto-restart on pause) and NOTHING is
  // scored until the user presses "أنهيت التسجيل" — or the restarts run out.
  // A pause must never trigger scoring on a partial sentence.
  function recordLine(d, i, row, onDone) {
    var line = d.lines[i];
    var out = row.querySelector(".rec-result");
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { out.innerHTML = "هذا المتصفح لا يدعم التعرّف على الصوت — جرّب Chrome على الكمبيوتر أو الهاتف."; return; }
    var rec = new SR();
    rec.lang = accent === "en-GB" ? "en-GB" : "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    var finals = [], restarts = 0, active = true, finished = false;
    out.innerHTML = "";
    var statusEl = document.createElement("div");
    statusEl.className = "rec-live";
    statusEl.innerHTML = '<span class="rec-dot"></span> يستمع إليك الآن... قُل: <b class="ltr">' + esc(line.en) + "</b>";
    var doneBtn = document.createElement("button");
    doneBtn.className = "btn btn-gold";
    doneBtn.textContent = "⏹ أنهيتُ التسجيل — احسب درجتي";
    out.appendChild(statusEl);
    out.appendChild(doneBtn);
    function heardSoFar() { return finals.join(" ").replace(/\s+/g, " ").trim(); }
    function showLive(interim) {
      var h = heardSoFar();
      statusEl.innerHTML = '<span class="rec-dot"></span> يستمع إليك الآن... ' +
        (h || interim ? '<span class="ltr">“' + esc(h + (interim ? (h ? " " : "") + interim : "")) + '”</span>' : "قُل: <b class='ltr'>" + esc(line.en) + "</b>");
    }
    function finishSession() {
      if (finished) return;
      finished = true; active = false;
      try { rec.stop(); } catch (e) {}
      var heard = heardSoFar();
      if (!heard) { out.textContent = "لم يصلنا صوت — حاول مرة أخرى."; return; }
      var r = scoreText(heard, line.en);
      out.innerHTML = "سمعناك تقول: <span class='ltr'>“" + esc(heard) + "”</span><br>درجتك: <b>" + r.score + "%</b> — " +
        r.words.map(function (w) { return '<span class="' + (w.ok ? "word-ok" : "word-bad") + '">' + esc(w.w) + "</span>"; }).join(" ") +
        pronGuideHtml(r, line);
      Store.recordActivity();
      if (onDone) onDone(r.score);
    }
    doneBtn.addEventListener("click", function () { finishSession(); });
    function startRec() {
      try { rec.start(); } catch (e) { finishSession(); }
    }
    rec.onresult = function (ev) {
      if (finished) return;
      for (var k = ev.resultIndex; k < ev.results.length; k++) {
        var res = ev.results[k];
        if (res.isFinal) {
          var b = bestScore(res, line.en);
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
      if (finished) return;
      finished = true; active = false;
      try { rec.stop(); } catch (e) {}
      out.textContent = srErrorMessage(ev);
    };
    rec.onend = function () {
      if (!active || finished) return;
      if (restarts < 10) { restarts++; startRec(); }
      else finishSession();
    };
    startRec();
  }


  // Shadowing (round 3.29, Mohsen): listen to each line slowly, repeat it
  // aloud right after the voice, get word-by-word comparison + pron guide.
  function shadowingPanel(d) {
    var card = el("div", "card shdw-panel");
    card.innerHTML = "<h3>🎙️ تدريب الترديد · <bdi>Shadowing</bdi></h3>" +
      "<p class='muted'>استمع إلى كل سطر ببطء، ثم كرّره بصوت عالٍ مباشرة بعد الصوت، وقارن نطقك كلمة بكلمة.</p>" +
      '<div class="line-actions"><button class="btn btn-gold" data-shdw-start>▶ إبدأ الترديد سطرًا سطرًا</button>' +
      '<button class="btn btn-ghost" data-shdw-stop>⏹ إيقاف</button></div>' +
      '<div class="shdw-stage"></div>';
    var stage = card.querySelector(".shdw-stage");
    var stopped = false;
    card.querySelector("[data-shdw-stop]").addEventListener("click", function () {
      stopped = true; stopAudio(); stage.innerHTML = "<p class='muted'>توقف تدريب الترديد.</p>";
    });
    card.querySelector("[data-shdw-start]").addEventListener("click", function () {
      stopped = false;
      var scores = [];
      function step(i) {
        if (stopped) return;
        if (i >= d.lines.length) {
          var avg = scores.length ? Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) : 0;
          stage.innerHTML = "<p><b>🎉 أنهيت تدريب الترديد — متوسط درجتك: " + avg + "%</b></p>" +
            "<p class='muted'>كرّر التدريب بسرعة طبيعية عندما تتقن الأسطر ببطء.</p>";
          Store.recordActivity();
          return;
        }
        var line = d.lines[i];
        stage.innerHTML = "<p><b>السطر " + (i + 1) + " من " + d.lines.length + "</b> — استمع أولًا…</p>" +
          "<p class='line-en'>" + esc(line.en) + "</p>" +
          (line.tr ? "<p class='line-tr'>" + esc(line.tr) + "</p>" : "") +
          "<p class='line-ar'>" + esc(line.ar || "") + "</p><div class='rec-result small'></div>";
        var prevRate = playRate; setPlayRate(0.75);
        playLine(d, i, null).then(function () {
          setPlayRate(prevRate);
          if (stopped) return;
          var msg = document.createElement("p");
          msg.innerHTML = "<b>🎙️ دورك الآن — كرّر السطر بصوت عالٍ:</b>";
          stage.insertBefore(msg, stage.querySelector(".rec-result"));
          recordLine(d, i, stage, function (score) {
            scores.push(score);
            var next = document.createElement("button");
            next.className = "btn btn-teal";
            next.textContent = i + 1 < d.lines.length ? "السطر التالي ←" : "إنهاء وعرض النتيجة";
            next.addEventListener("click", function () { step(i + 1); });
            stage.appendChild(next);
          });
        });
      }
      step(0);
    });
    return card;
  }

  // Full-dialogue record & repeat ("دورك الآن"): one continuous mic session.
  // The user speaks the lines in order; each line is scored as it is heard,
  // then the average for the whole dialogue is shown. Chrome stops
  // recognition after a pause, so the session restarts itself while live.
  function recordFullDialogue(d) {
    var card = el("div", "card");
    card.id = "fullrec-card";
    card.innerHTML =
      "<h3>🗣️ دورك الآن — سجّل الحوار كاملًا</h3>" +
      "<p class='muted'>اضغط «إبدأ التسجيل» وقُل أسطر الحوار واحدًا تلو الآخر بالترتيب نفسه. سنستمع إليك سطرًا سطرًا ونمنحك درجة على كل سطر ومتوسطًا للحوار كله.</p>";
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      card.innerHTML += '<p class="quiz-feedback no">هذا المتصفح لا يدعم التعرّف على الصوت — جرّب Chrome على الكمبيوتر أو الهاتف.</p>';
      return card;
    }
    var list = el("div");
    d.lines.forEach(function (line, i) {
      var r = el("div", "line-row full-rec-row");
      r.innerHTML =
        '<div class="speaker-badge">' + esc(line.speaker) + " " + (line.gender === "female" ? "👩" : "👨") + "</div>" +
        '<div class="line-en">' + esc(line.en) + "</div>" +
        '<div class="line-ar">' + esc(line.ar) + "</div>" +
        '<div class="rec-result small" data-full-score="' + i + '">—</div>';
      list.appendChild(r);
    });
    card.appendChild(list);
    var ctrl = el("div");
    ctrl.innerHTML =
      '<p><button class="btn btn-gold" id="fullrec-start">🎙️ إبدأ التسجيل</button> ' +
      '<button class="btn btn-ghost" id="fullrec-stop" disabled>⏹ إيقاف</button></p>' +
      '<div class="rec-result" id="fullrec-out"></div>' +
      '<p class="quiz-feedback" id="fullrec-avg"></p>';
    card.appendChild(ctrl);
    var startBtn = ctrl.querySelector("#fullrec-start");
    var stopBtn = ctrl.querySelector("#fullrec-stop");
    var out = ctrl.querySelector("#fullrec-out");
    var avgEl = ctrl.querySelector("#fullrec-avg");
    var rows = list.querySelectorAll(".full-rec-row");
    var scores = {};
    var cur = 0, active = false, rec = null, restarts = 0, sessionDone = false;
    function markRow(i) {
      rows.forEach(function (r, j) { r.classList.toggle("active", j === i && active); });
    }
    function showAvg() {
      var vals = Object.keys(scores).map(function (k) { return scores[k]; });
      if (!vals.length) return;
      var avg = Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length);
      avgEl.textContent = "متوسط درجاتك للحوار: " + avg + "% (" + vals.length + "/" + d.lines.length + " أسطر)";
      avgEl.className = "quiz-feedback " + (avg >= 80 ? "ok" : "no");
      if (vals.length === d.lines.length) {
        // Always save — guests save locally, no sign-in prompt.
        Store.markComplete(d.id, avg).then(function () { avgEl.textContent += " — تم حفظها في تقدّمك ✓"; });
      }
    }
    function finishSession(msg) {
      active = false;
      sessionDone = true;
      try { if (rec) rec.stop(); } catch (e) {}
      startBtn.disabled = false;
      stopBtn.disabled = true;
      markRow(-1);
      if (msg) out.textContent = msg;
      showAvg();
    }
    function startRec() {
      rec = new SR();
      rec.lang = accent === "en-GB" ? "en-GB" : "en-US";
      rec.continuous = true;
      rec.interimResults = false;
      rec.maxAlternatives = 5;
      rec.onresult = function (ev) {
        for (var k = ev.resultIndex; k < ev.results.length; k++) {
          if (!ev.results[k].isFinal) continue;
          var b = bestScore(ev.results[k], d.lines[cur].en);
          var heard = b.heard;
          if (cur >= d.lines.length) continue;
          var r = b.result;
          scores[cur] = r.score;
          var cell = rows[cur].querySelector("[data-full-score]");
          cell.innerHTML = "سمعناك: <span class='ltr'>“" + esc(heard) + "”</span> — درجتك: <b>" + r.score + "%</b> — " +
            r.words.map(function (w) { return '<span class="' + (w.ok ? "word-ok" : "word-bad") + '">' + esc(w.w) + "</span>"; }).join(" ") +
            pronGuideHtml(r, d.lines[cur]);
          cur++;
          markRow(cur);
          if (cur >= d.lines.length) { finishSession("🎉 أنهيتَ الحوار كاملًا — هذه درجاتك:"); return; }
          out.innerHTML = '<span class="rec-dot"></span> قُل السطر التالي: <b class="ltr">' + esc(d.lines[cur].en) + "</b>";
        }
      };
      rec.onerror = function (ev) {
        var code = (ev && ev.error) || "";
        if (code === "no-speech") return; // keep listening; onend restarts
        if (code === "aborted") return; // we stopped it ourselves
        finishSession(srErrorMessage(ev));
      };
      rec.onend = function () {
        if (!active || sessionDone) return;
        if (cur >= d.lines.length) { finishSession(); return; }
        if (restarts < 10) {
          restarts++;
          try { startRec(); } catch (e) { finishSession("توقف التسجيل — حاول مرة أخرى."); }
        } else finishSession("توقف التسجيل — حاول مرة أخرى.");
      };
      try { rec.start(); } catch (e) { finishSession("التسجيل لم يعمل في هذا المتصفح."); }
    }
    startBtn.addEventListener("click", function () {
      scores = {}; cur = 0; restarts = 0; sessionDone = false; active = true;
      rows.forEach(function (r) { r.querySelector("[data-full-score]").textContent = "—"; });
      avgEl.textContent = "";
      out.innerHTML = '<span class="rec-dot"></span> يستمع إليك الآن... قُل السطر الأول: <b class="ltr">' + esc(d.lines[0].en) + "</b>";
      startBtn.disabled = true;
      stopBtn.disabled = false;
      markRow(0);
      startRec();
    });
    stopBtn.addEventListener("click", function () { finishSession("⏹ أوقفتَ التسجيل — هذه درجاتك حتى الآن:"); });
    return card;
  }

  function vProgress() {
    view.appendChild(el("h2", "section-title", bi("تقدّمي", "My Progress")));
    Store.getStats().then(function (s) {
      var pct = s.totalDialogues ? Math.round((s.completedCount / s.totalDialogues) * 100) : 0;
      var c = el("div", "grid grid-3");
      c.innerHTML =
        '<div class="stat-card"><div class="num">' + s.completedCount + "/" + arDigits(s.totalDialogues) + '</div><div>حوارات منجزة (' + pct + '%)</div><div class="progress-bar"><div style="width:' + pct + '%"></div></div></div>' +
        '<div class="stat-card"><div class="num">' + s.avgScore + '%</div><div>متوسط درجاتك</div></div>' +
        '<div class="stat-card"><div class="num">' + s.streakDays + ' 🔥</div><div>أيام متتالية</div></div>' +
        '<div class="stat-card"><div class="num">' + s.vocabKnown + '</div><div>كلمات تعرفها (' + s.vocabTotal + ' مُتعلَّمة)</div></div>' +
        '<div class="stat-card"><div class="num">' + (s.placement && localStorage.getItem("kalimaFollowUnlocked") ? s.placement.level : "—") + '</div><div>مستواك' + (s.placement && localStorage.getItem("kalimaFollowUnlocked") ? " · " + s.placement.score + "% · " + fmtDate(s.placement.at) : (s.placement ? " — نتيجتك جاهزة، افتحها بكود المتابعين" : "")) + '</div></div>' +
        '<div class="stat-card"><div class="num">' + s.pteDone + '/' + (KALIMA.pte || []).length + '</div><div>أسئلة بنك الامتحانات محلولة</div></div>';
      view.appendChild(c);
      var perBook = el("div", "card");
      var h = "<h3>التقدّم حسب الكتاب</h3>";
      Store.get("completed", {}).then(function (done) {
        CFG.BOOKS.forEach(function (b) {
          var ds = dialoguesOf(b.id);
          var n = ds.filter(function (d) { return done[d.id]; }).length;
          var p = ds.length ? Math.round((n / ds.length) * 100) : 0;
          h += "<p>" + esc(b.titleAr) + " — " + n + "/" + ds.length + "</p><div class='progress-bar' style='margin-bottom:.6rem'><div style='width:" + p + "%'></div></div>";
        });
        perBook.innerHTML = h;
      });
      view.appendChild(perBook);
    });
  }

  function vMembership() {
    var sub = CFG.SUBSCRIPTION;
    var u = window.Auth && Auth.user;
    var wrap = el("div");
    wrap.innerHTML =
      "<h2 class='section-title'>" + bi("اشتراكي", "Membership") + "</h2>" +
      '<div class="grid grid-2">' +
      '<div class="card"><h3>🆓 مجاني</h3><p class="price-tag">$0</p><p>الموقع مجانًا للتدريب والتعليم.</p><ul><li>حوارات من الحياة اليومية</li><li>جمل يومية مع النطق والترجمة</li><li>أسئلة من بنك التدريب على الامتحانات</li><li>تعلم من الأفلام وأخبار اليوم وPodcast</li><li>اختبار تحديد المستوى</li><li>بطاقات المفردات الأساسية</li></ul>' +
      (u ? "<p><span class='badge-free'>باقتك الحالية</span></p>" : '<p><a class="btn btn-teal" href="#/auth">سجّل مجانًا</a></p>') + "</div>" +
      '<div class="card" style="border:2px solid var(--gold)"><h3>⭐ اشتراك شهري — Full</h3><p class="price-tag">$' + sub.price.toFixed(2) + ' <small>/ شهر</small></p>' +
      "<ul><li>كل الحوارات الـ " + arDigits((KALIMA.content || []).length) + "</li><li>كل الجمل اليومية الـ " + arDigits((KALIMA.phrases || []).length) + " مع النطق والترجمة</li><li>كل أوضاع التدريب الـ 14</li><li>بنك التدريب على الامتحانات كامل (" + arDigits((KALIMA.pte || []).length) + " سؤال)</li><li>خطة الـ 30 يوم كاملة</li><li>تقدّمك محفوظ في حسابك على أي جهاز</li><li>إلغاء في أي وقت</li></ul>" +
      '<p><button class="btn btn-gold btn-block" id="btn-sub">اشترك — $' + sub.price.toFixed(2) + '/شهر</button></p>' +
      '<p class="small muted">الدفع آمن عبر Stripe. إلغاء في أي وقت.</p></div>' +
      "</div>" +
      '<div class="card"><h3>📚 الكتب (E-books)</h3><p>الكتب نفسها (PDF/EPUB التفاعلية) تُباع بشكل منفصل على <a href="' + CFG.PAYHIP_STORE + '" target="_blank" rel="noopener">Payhip — payhip.com/kalimaenglish</a>: المجلد الأول $8.99، الأجزاء $6.99–$7.99، المجموعة الكاملة $24.99. الاشتراك الشهري للموقع منفصل عن شراء الكتب.</p></div>' +
      (u ? '<div class="card"><h3>📷 صورتك · Your photo</h3><p class="muted">صورتك تظهر في تقرير نتيجة اختبار تحديد المستوى وفي حسابك. اضغط على المربع لرفع صورة من جهازك — وإلا يبقى فارغًا.</p><div class="report-photo" id="profile-photo">' + profilePhotoSquareHtml(null) + '</div></div>' : "");
    view.appendChild(wrap);
    if (u) wireProfilePhoto(wrap.querySelector("#profile-photo"));
    document.getElementById("btn-sub").addEventListener("click", function () {
      openSubscribe();
    });
  }

  // All world countries/territories in English (embedded, works for everyone, no fetch).
  var COUNTRIES_EN = ["Afghanistan", "Aland Islands", "Albania", "Algeria", "American Samoa", "Andorra", "Angola", "Anguilla", "Antarctica", "Antigua and Barbuda", "Argentina", "Armenia", "Aruba", "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bermuda", "Bhutan", "Bolivia", "Bosnia and Herzegovina", "Botswana", "Bouvet Island", "Brazil", "British Indian Ocean Territory", "Brunei", "Bulgaria", "Burkina Faso", "Burundi", "Cambodia", "Cameroon", "Canada", "Cape Verde", "Caribbean Netherlands", "Cayman Islands", "Central African Republic", "Chad", "Chile", "China", "Christmas Island", "Cocos (Keeling) Islands", "Colombia", "Comoros", "Congo (Democratic Republic)", "Congo (Republic)", "Cook Islands", "Costa Rica", "Cote d'Ivoire", "Croatia", "Cuba", "Curacao", "Cyprus", "Czech Republic", "Denmark", "Djibouti", "Dominica", "Dominican Republic", "Ecuador", "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Falkland Islands", "Faroe Islands", "Fiji", "Finland", "France", "French Guiana", "French Polynesia", "French Southern Territories", "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Gibraltar", "Greece", "Greenland", "Grenada", "Guadeloupe", "Guam", "Guatemala", "Guernsey", "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Heard Island and McDonald Islands", "Honduras", "Hong Kong", "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Isle of Man", "Israel", "Italy", "Jamaica", "Japan", "Jersey", "Jordan", "Kazakhstan", "Kenya", "Kiribati", "Kosovo", "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg", "Macau", "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands", "Martinique", "Mauritania", "Mauritius", "Mayotte", "Mexico", "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Montserrat", "Morocco", "Mozambique", "Myanmar", "Namibia", "Nauru", "Nepal", "Netherlands", "New Caledonia", "New Zealand", "Nicaragua", "Niger", "Nigeria", "Niue", "Norfolk Island", "North Korea", "North Macedonia", "Northern Mariana Islands", "Norway", "Oman", "Pakistan", "Palau", "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Pitcairn", "Poland", "Portugal", "Puerto Rico", "Qatar", "Reunion", "Romania", "Russia", "Rwanda", "Saint Barthelemy", "Saint Helena", "Saint Kitts and Nevis", "Saint Lucia", "Saint Martin", "Saint Pierre and Miquelon", "Saint Vincent and the Grenadines", "Samoa", "San Marino", "Sao Tome and Principe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Sint Maarten", "Slovakia", "Slovenia", "Solomon Islands", "Somalia", "South Africa", "South Georgia and the South Sandwich Islands", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan", "Suriname", "Svalbard and Jan Mayen", "Sweden", "Switzerland", "Syria", "Taiwan", "Tajikistan", "Tanzania", "Thailand", "Timor-Leste", "Togo", "Tokelau", "Tonga", "Trinidad and Tobago", "Tunisia", "Turkey", "Turkmenistan", "Turks and Caicos Islands", "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "United States Minor Outlying Islands", "Uruguay", "Uzbekistan", "Vanuatu", "Vatican City", "Venezuela", "Vietnam", "Virgin Islands (British)", "Virgin Islands (U.S.)", "Wallis and Futuna", "Western Sahara", "Yemen", "Zambia", "Zimbabwe"];
  function countryOptionsHtml() {
    return '<option value="">اختر بلدك (اختياري) / Select your country (optional)</option>' +
      COUNTRIES_EN.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + "</option>"; }).join("") +
      '<option value="__other__">أخرى / Other</option>';
  }

  function vAuth() {
    var wrap = el("div", "card form-card");
    wrap.innerHTML =
      "<h2 class='center'>أهلًا بك في KALIMA 👋</h2>" +
      (window.Auth && Auth.isDemo ? "<p class='small muted center'>وضع تجريبي: إعدادات Firebase لم تُستكمَل بعد — سيُحفَظ حسابك في هذا المتصفح فقط.</p>" : "") +
      '<div class="tabs"><button class="btn btn-ghost tab-active" id="tab-in" type="button">دخول</button> <button class="btn btn-ghost" id="tab-up" type="button">حساب جديد</button></div>' +
      '<label>الاسم (للحساب الجديد)</label><input id="f-name" placeholder="اسمك" autocomplete="name">' +
      '<div id="f-country-wrap" hidden><label for="f-country">من أي بلد؟ (اختياري)</label><select id="f-country" dir="ltr" style="text-align:left" autocomplete="country-name">' + countryOptionsHtml() + '</select>' +
      '<div id="f-country-other-wrap" hidden><label for="f-country-other">اكتب بلدك</label><input id="f-country-other" placeholder="اكتب اسم بلدك / Write your country" autocomplete="country-name"></div></div>' +
      '<label>الإيميل</label><input id="f-email" type="email" placeholder="name@email.com" dir="ltr" style="text-align:left" autocomplete="email">' +
      '<label id="f-pass-label">كلمة المرور</label><input id="f-pass" type="password" placeholder="••••••••" dir="ltr" style="text-align:left" autocomplete="current-password">' +
      // Round 3.35 (friend feedback): signup accepted any weak password.
      // Strong-password checklist, live as the user types (signup only).
      '<div class="pass-rules" id="f-pass-rules" hidden>' +
      '<p class="pass-rules-title">كلمة مرور قوية — لازم تحتوي على:</p>' +
      '<ul>' +
      '<li data-rule="len"><span class="rule-mark">○</span> 8 أحرف على الأقل</li>' +
      '<li data-rule="letter"><span class="rule-mark">○</span> حرف واحد على الأقل (a–z)</li>' +
      '<li data-rule="digit"><span class="rule-mark">○</span> رقم واحد على الأقل (0–9)</li>' +
      '</ul></div>' +
      '<p class="form-error" id="f-err" role="alert"></p>' +
      '<button class="btn btn-gold btn-block" id="f-go" type="button">دخول</button>';
    view.appendChild(wrap);
    var mode = "in";
    var go = wrap.querySelector("#f-go");
    var passInput = wrap.querySelector("#f-pass");
    var rulesBox = wrap.querySelector("#f-pass-rules");
    function passChecks(pass) {
      return {
        len: (pass || "").length >= 8,
        letter: /[A-Za-z]/.test(pass || ""),
        digit: /[0-9]/.test(pass || "")
      };
    }
    function passValid(pass) {
      var c = passChecks(pass);
      return c.len && c.letter && c.digit;
    }
    function refreshPassRules() {
      var c = passChecks(passInput.value);
      rulesBox.querySelectorAll("[data-rule]").forEach(function (li) {
        var ok = !!c[li.getAttribute("data-rule")];
        li.classList.toggle("rule-ok", ok);
        li.querySelector(".rule-mark").textContent = ok ? "✓" : "○";
      });
      // Block signup submit until the password is strong. Sign-in is
      // never blocked by the new rule (existing accounts keep working).
      go.disabled = mode === "up" && !passValid(passInput.value);
    }
    function setMode(m) {
      mode = m;
      wrap.querySelector("#tab-in").classList.toggle("tab-active", m === "in");
      wrap.querySelector("#tab-up").classList.toggle("tab-active", m === "up");
      go.textContent = m === "in" ? "دخول" : "أنشئ حسابي";
      wrap.querySelector("#f-country-wrap").hidden = m !== "up";
      rulesBox.hidden = m !== "up";
      passInput.setAttribute("autocomplete", m === "up" ? "new-password" : "current-password");
      wrap.querySelector("#f-err").textContent = "";
      refreshPassRules();
    }
    wrap.querySelector("#f-country").addEventListener("change", function () {
      var isOther = this.value === "__other__";
      wrap.querySelector("#f-country-other-wrap").hidden = !isOther;
      if (isOther) wrap.querySelector("#f-country-other").focus();
    });
    wrap.querySelector("#tab-in").addEventListener("click", function () { setMode("in"); });
    wrap.querySelector("#tab-up").addEventListener("click", function () { setMode("up"); });
    passInput.addEventListener("input", refreshPassRules);
    wrap.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" && !go.disabled) { ev.preventDefault(); go.click(); }
    });
    go.addEventListener("click", function () {
      var err = wrap.querySelector("#f-err");
      err.textContent = "";
      var email = wrap.querySelector("#f-email").value;
      var pass = passInput.value;
      var name = wrap.querySelector("#f-name").value;
      var country = wrap.querySelector("#f-country").value;
      if (country === "__other__") country = wrap.querySelector("#f-country-other").value.trim();
      if (mode === "up" && !passValid(pass)) {
        err.textContent = "كلمة المرور ضعيفة — لازم 8 أحرف على الأقل وفيها حرف ورقم.";
        refreshPassRules();
        return;
      }
      var p = mode === "in" ? Auth.signIn(email, pass) : Auth.signUp(email, pass, name, country);
      go.disabled = true;
      p.then(function (u) {
        if (mode === "up" && window.kalimaMetaEvent) { try { window.kalimaMetaEvent("CompleteRegistration", {}, true); } catch (e) {} }
        toast("أهلاً " + (u.name || "") + " 👋");
        navigate("home");
      }).catch(function (e) {
        err.textContent = e && e.message ? e.message : "حدثت مشكلة — حاول مرة أخرى";
      }).finally(function () { refreshPassRules(); });
    });
    setMode("in");
  }

  // Deep link #/plan/day-N (from the placement stage button / home level
  // chip): jump straight to that stage's day, remember it as the current
  // day, and highlight + scroll to its card. An invalid day is ignored.
  function vPlan(dayArg) {
    view.appendChild(el("h2", "section-title", bi("خطتي — 30 يوم", "My 30-Day Plan")));
    view.appendChild(el("p", "muted", "كل يوم حوارين وتدريبين. أيام المراجعة 7 و14 و21، واليوم 30 اختبار نهائي وشهادة."));
    var deepDay = null;
    if (dayArg) {
      var m = /^day-(\d+)$/.exec(dayArg);
      if (m) { var n = parseInt(m[1], 10); if (n >= 1 && n <= 30) deepDay = n; }
    }
    var wantDay = deepDay != null
      ? Store.set("planDay", deepDay).then(function () { return deepDay; }, function () { return deepDay; })
      : Store.get("planDay", 1);
    wantDay.then(function (day) {
      KALIMA.plan.forEach(function (d) {
        var card = el("div", "card plan-day-card");
        var isToday = d.day === day;
        if (isToday && deepDay != null) card.className = "card plan-day-card plan-day-target";
        card.innerHTML = "<h3>اليوم " + d.day + (isToday ? " — 👈 اليوم" : "") + ": " + esc(d.titleAr) + "</h3>" +
          '<p class="muted">' + esc(d.focusAr) + "</p>" +
          (d.dialogues || []).map(function (id) {
            var dd = byId(id);
            return dd ? "<p>📖 <a href='#/dialogue/" + id + "'>" + esc(dd.titleAr) + "</a></p>" : "";
          }).join("") +
          "<p>" + (d.tasks || []).map(function (t) { return "<span class='chip'>" + esc(t) + "</span>"; }).join("") + "</p>" +
          (d.kind === "diagnostic" ? '<a class="btn btn-teal" href="#/placement">إبدأ الاختبار</a> ' : "") +
          (d.kind === "review" ? '<a class="btn btn-teal" href="#/vocab">راجع كلماتك</a> <a class="btn btn-ghost" href="#/challenge">اختبار قصير</a> ' : "") +
          (d.kind === "final" ? '<a class="btn btn-gold" href="#/challenge">الاختبار النهائي</a> ' : "") +
          (isToday ? "" : '<button class="btn btn-ghost" data-setday="' + d.day + '">إبدأ من هذا اليوم</button>');
        var sd = card.querySelector("[data-setday]");
        if (sd) sd.addEventListener("click", function () { Store.set("planDay", d.day).then(function () { toast("أصبحت خطتك تبدأ من اليوم " + d.day); vPlan(); }); });
        view.appendChild(card);
        if (isToday && deepDay != null) { try { card.scrollIntoView(); } catch (e) {} }
      });
    });
  }

  /* ---------- daily phrases bank (round 3.8) ---------- */
  // Phrase card: free phrases show everything (play + transliteration +
  // translation + note); locked phrases show only the English line with
  // the lock treatment, mirroring the exam-bank list (practice.js).
  function phraseCard(p) {
    var locked = !isSubscribed() && !isPhraseFree(p);
    var card = el("div", "line-row phrase-card" + (locked ? " locked" : ""));
    if (locked) {
      card.innerHTML =
        '<div class="line-en">' + esc(p.en) + "</div>" +
        "<p><span class='badge-lock'>🔒 للمشتركين</span></p>" +
        '<p><a class="btn btn-gold" href="#/membership">اشترك لتسمع هذه الجملة — $2.99/شهر</a></p>';
      return card;
    }
    card.innerHTML =
      '<div class="line-en">' + esc(p.en) + "</div>" +
      (p.tr ? '<div class="line-tr">' + esc(p.tr) + "</div>" : "") +
      '<div class="line-ar">' + esc(p.ar) + "</div>" +
      (p.note ? "<p class='small muted'>" + esc(p.note) + "</p>" : "") +
      '<div class="line-actions">' +
      '<button class="audio-btn phrase-play">▶ استمع</button>' +
      '<a class="audio-btn" href="#/phrase/' + esc(p.id) + '">🔗 صفحة الجملة</a>' +
      "</div>";
    var btn = card.querySelector(".phrase-play");
    btn.addEventListener("click", function () {
      if (btn.classList.contains("playing")) { stopAudio(); btn.classList.remove("playing"); return; }
      btn.classList.add("playing");
      // App.speak waits for voices (voiceschanged) and picks the
      // gender-matched en-GB voice — the Volume 4 v4.js bug (no wait)
      // does not exist here.
      speak(p.en, { lang: "en-GB", gender: p.voice || "female" }).then(function (ok) {
        btn.classList.remove("playing");
        if (!ok) toast("التشغيل غير متاح — أعد فتح الصفحة وحاول مرة أخرى");
      });
    });
    return card;
  }

  // Bank home: search + 6 theme sections with their categories.
  function vPhrases(arg) {
    if (arg) { vPhraseCategory(arg); return; }
    var phrases = KALIMA.phrases || [];
    view.appendChild(el("h2", "section-title", bi("جمل يومية 💬", "Daily Phrases")));
    view.appendChild(el("p", "en-sub", "Daily Phrases — real everyday English"));
    view.appendChild(el("p", "muted", arDigits(phrases.length) + " جملة محادثة يومية في " + arDigits(Object.keys(KALIMA.phraseCats || {}).length) + " قسم — استمع إلى كل جملة بصوت إنجليزي بريطاني، مع النطق بالعربية والترجمة. الموقع مجانًا للتدريب والتعليم."));
    var searchWrap = el("div", "card");
    searchWrap.innerHTML = "<label><b>🔍 ابحث في الجمل</b></label>" +
      '<input id="phrase-search" placeholder="اكتب كلمة إنجليزية أو عربية...">';
    view.appendChild(searchWrap);
    var results = el("div");
    view.appendChild(results);
    var input = searchWrap.querySelector("#phrase-search");
    var shown = 0, lastHits = [];
    function renderHits() {
      results.innerHTML = "";
      if (!lastHits.length) return;
      results.appendChild(el("p", "muted", "وجدنا " + arDigits(lastHits.length) + " جملة — يظهر أول " + arDigits(Math.min(shown, lastHits.length)) + " منها."));
      lastHits.slice(0, shown).forEach(function (p) { results.appendChild(phraseCard(p)); });
      if (shown < lastHits.length) {
        var more = el("button", "btn btn-teal btn-block", "اعرض المزيد");
        more.addEventListener("click", function () { shown += 50; renderHits(); });
        results.appendChild(more);
      }
    }
    input.addEventListener("input", function () {
      var raw = input.value.trim();
      var q = raw.toLowerCase();
      lastHits = [];
      shown = 50;
      if (raw.length < 2) { renderHits(); return; }
      lastHits = phrases.filter(function (p) {
        return (p.en || "").toLowerCase().indexOf(q) !== -1 ||
          (p.ar || "").indexOf(raw) !== -1 ||
          (p.tr || "").indexOf(raw) !== -1;
      });
      lastHits = freeFirst(lastHits); // free matches first (round 3.10 fix 4)
      renderHits();
    });
    PHRASE_THEMES.forEach(function (t) {
      var total = 0, free = 0;
      t.cats.forEach(function (c) {
        total += phrasesOfCat(c).length;
        free += phrasesOfCat(c).filter(isPhraseFree).length;
      });
      var sec = el("div", "card");
      var h = "<h3>" + esc(t.ar) + "</h3><p class='en-sub'>" + esc(t.en) + "</p>" +
        "<p class='muted'>" + arDigits(total) + " جملة</p><p>";
      t.cats.forEach(function (c) {
        h += "<a class='chip' href='#/phrases/" + encodeURIComponent(c) + "'>" + esc(catName(c)) + " — " + arDigits(phrasesOfCat(c).length) + "</a>";
      });
      h += "</p>";
      sec.innerHTML = h;
      view.appendChild(sec);
    });
    if (!isSubscribed()) {
      view.appendChild(el("p", "small muted center", "الموقع مجانًا للتدريب والتعليم — تدرّب على الجمل اليومية كل يوم."));
    }
  }

  // One category: its phrases, 50 per page — free phrases first
  // (consecutive), then locked (round 3.10 fix 4).
  function vPhraseCategory(cat) {
    var list = phrasesDisplayOrder(cat);
    if (!list.length) { vPhrases(); return; }
    view.appendChild(el("p", "", '<a href="#/phrases">← كل الجمل اليومية</a>'));
    view.appendChild(el("h2", "section-title", catName(cat)));
    view.appendChild(el("p", "muted", arDigits(list.length) + " جملة"));
    var ctl = el("div", "card");
    ctl.innerHTML = speedSelectorHtml();
    view.appendChild(ctl);
    var page = 0, PER = 50;
    var holder = el("div");
    view.appendChild(holder);
    var pager = el("div");
    view.appendChild(pager);
    function renderPage() {
      holder.innerHTML = "";
      list.slice(page * PER, (page + 1) * PER).forEach(function (p) { holder.appendChild(phraseCard(p)); });
      pager.innerHTML = "";
      var pages = Math.ceil(list.length / PER);
      if (pages > 1) {
        pager.appendChild(el("span", "muted", "صفحة " + arDigits(page + 1) + " من " + arDigits(pages) + " "));
        if (page > 0) {
          var prev = el("button", "btn btn-ghost", "← السابق");
          prev.addEventListener("click", function () { page--; renderPage(); window.scrollTo(0, 0); });
          pager.appendChild(prev);
        }
        if (page < pages - 1) {
          var next = el("button", "btn btn-teal", "التالي →");
          next.addEventListener("click", function () { page++; renderPage(); window.scrollTo(0, 0); });
          pager.appendChild(next);
        }
      }
    }
    renderPage();
  }

  // Phrase paywall (mirrors showUpgrade, phrase-worded).
  function showPhraseUpgrade(p) {
    var sub = CFG.SUBSCRIPTION;
    var html = '<div class="lock-card">' +
      '<div style="font-size:2.4rem">🔒</div>' +
      "<h2>هذه الجملة للمشتركين</h2>" +
      "<p>«" + esc(p.en) + "»</p>" +
      "<p>الموقع مجانًا للتدريب والتعليم — استمع إلى الجمل اليومية وانطقها وتدرّب عليها.</p>" +
      '<div class="price-tag">$' + sub.price.toFixed(2) + ' <small>/ شهر</small></div>' +
      '<p class="muted">اشتراك شهري — يمكن إلغاؤه في أي وقت. الدفع آمن عبر Stripe — سجّل دخولك أولًا، وبعد الدفع يتفعّل اشتراكك تلقائيًا على حسابك.</p>' +
      '<p><button class="btn btn-gold" id="btn-subscribe">اشترك — $' + sub.price.toFixed(2) + '/شهر</button></p>' +
      '<p><a href="#/phrases">← العودة إلى بنك الجمل اليومية</a></p>' +
      "</div>";
    view.innerHTML = html;
    document.getElementById("btn-subscribe").addEventListener("click", function () {
      openSubscribe();
    });
    window.scrollTo(0, 0);
  }

  // Single phrase page (#/phrase/DP-XXXX). Book readers use
  // #/book-phrase/DP-XXXX (same page, no paywall — see the `free`
  // flag below); the Volume 4 PDFs should link to the book route.
  // Attempts auto-play on load (opened from a PDF
  // link tap); if the browser blocks autoplay, the big ▶ stays visible
  // and one tap plays it — the hint line is always shown, so a silent
  // blocked attempt never looks like a broken button.
  // `free` (book routes) skips the paywall gate entirely: a reader who
  // tapped ▶ in a Volume 4 PDF owns the book, so the phrase just plays.
  function vPhrase(id, free) {
    var p = phraseById(id);
    if (!p) { vHome(); return; }
    if (!free && !isSubscribed() && !isPhraseFree(p)) { showPhraseUpgrade(p); return; }
    // Prev/next follow the DISPLAY order (free first), like the category
    // view (round 3.10 fix 4).
    var cat = phrasesDisplayOrder(p.category);
    var idx = -1;
    for (var i = 0; i < cat.length; i++) if (cat[i].id === p.id) idx = i;
    var prev = idx > 0 ? cat[idx - 1] : null;
    var next = idx >= 0 && idx < cat.length - 1 ? cat[idx + 1] : null;
    var base = free ? "#/book-phrase/" : "#/phrase/";
    var head = el("div", "card center phrase-page");
    head.innerHTML =
      "<p class='muted'><a href='#/phrases/" + encodeURIComponent(p.category) + "'>" + esc(catName(p.category)) + "</a> · جملة " + esc(p.id) + "</p>" +
      (free ? "<p class='small muted'>📖 من كتاب KALIMA — الجزء الأول · مجانية من الكتاب</p>" : "") +
      '<button class="phrase-big-play" id="ph-big-play" aria-label="استمع إلى الجملة">▶</button>' +
      '<div class="phrase-en-big ltr">' + esc(p.en) + "</div>" +
      (p.tr ? '<div class="line-tr phrase-tr-big">' + esc(p.tr) + "</div>" : "") +
      '<div class="phrase-ar-big">' + esc(p.ar) + "</div>" +
      (p.note ? "<p class='small muted'>" + esc(p.note) + "</p>" : "") +
      '<p><span class="small muted" id="ph-status"></span></p>' +
      "<p class='small muted'>إذا لم يعمل الصوت تلقائيًا، اضغط زر التشغيل ▶ — الصوت بصوت إنجليزي بريطاني من جهازك.</p>" +
      speedSelectorHtml();
    view.appendChild(head);
    var bigBtn = head.querySelector("#ph-big-play");
    var status = head.querySelector("#ph-status");
    var playing = false;
    function play() {
      if (playing) { stopAudio(); return; }
      playing = true;
      bigBtn.classList.add("playing");
      status.textContent = "جارٍ التشغيل…";
      speak(p.en, { lang: "en-GB", gender: p.voice || "female" }).then(function (ok) {
        playing = false;
        bigBtn.classList.remove("playing");
        status.textContent = ok ? "" : "منع المتصفح التشغيل التلقائي — اضغط ▶ لتسمع الجملة.";
      });
    }
    bigBtn.addEventListener("click", play);
    play(); // auto-play attempt on load (PDF link tap)
    var nav2 = el("div", "card center");
    nav2.innerHTML =
      (prev ? '<a class="btn btn-ghost" href="' + base + prev.id + '">← الجملة السابقة</a> ' : "") +
      '<a class="btn btn-teal" href="#/phrases/' + encodeURIComponent(p.category) + '">كل جمل ' + esc(catName(p.category)) + "</a> " +
      (next ? '<a class="btn btn-ghost" href="' + base + next.id + '">الجملة التالية →</a>' : "");
    view.appendChild(nav2);
    window.scrollTo(0, 0);
  }

  /* ---------- listen to a whole PDF page ----------
     Two forms (both open from a PDF link tap):
     - range: #/listen/DP-001-DP-012 (contiguous IDs, in numeric order)
     - list:  #/listen/DP-001,DP-002,DP-005 (explicit IDs, exactly those,
              in the order listed — this is what the PDF page bands use,
              because phrase IDs interleave across categories: a numeric
              range like DP-001–DP-102 would also cover other categories'
              phrases. A single ID is a one-item list.) */
  // `free` (book routes) plays every listed phrase — nothing is skipped
  // as locked and no paywall is shown, even if all of them are locked
  // on the site: a reader who tapped a PDF page band owns the book.
  function vListen(arg, free) {
    var items = [];
    var mode = "range";
    if (arg && arg.indexOf(",") !== -1) {
      mode = "list";
      var seen = {};
      arg.split(",").forEach(function (raw) {
        var id = raw.trim();
        if (!id || items.length >= 200) return;
        var p = phraseById(id);
        if (p && !seen[p.id]) { seen[p.id] = true; items.push(p); }
      });
      if (!items.length) { vPhrases(); return; }
    } else if (arg && phraseById(arg)) {
      mode = "list";
      items.push(phraseById(arg));
    } else {
      var m = arg && arg.match(/^(DP-\d+)-(DP-\d+)$/);
      if (!m) { vPhrases(); return; }
      var sNum = parseInt(m[1].slice(3), 10), eNum = parseInt(m[2].slice(3), 10);
      if (isNaN(sNum) || isNaN(eNum) || eNum < sNum || eNum - sNum > 200) { vPhrases(); return; }
      for (var n = sNum; n <= eNum; n++) {
        var pp = phraseById("DP-" + String(n).padStart(3, "0"));
        if (pp) items.push(pp);
      }
      if (!items.length) { vPhrases(); return; }
    }
    var freeIdx = [];
    for (var i = 0; i < items.length; i++) if (free || isSubscribed() || isPhraseFree(items[i])) freeIdx.push(i);
    if (!freeIdx.length) { showPhraseUpgrade(items[0]); return; }
    var lockedCount = free ? 0 : items.length - freeIdx.length;

    var head = el("div", "card center");
    head.innerHTML =
      "<p class='muted'>استمع إلى الصفحة · " + (mode === "list"
        ? "قائمة جمل محددة"
        : "من " + esc(items[0].id) + " إلى " + esc(items[items.length - 1].id)) + "</p>" +
      (free ? "<p class='small muted'>📖 من كتاب KALIMA — الجزء الأول · مجانية من الكتاب</p>" : "") +
      "<h2>🎧 استمع إلى جمل هذه الصفحة</h2>" +
      "<p class='muted'>" + arDigits(items.length) + " جملة" +
      (free ? " · كلها مجانية من الكتاب" :
        "" +
        (lockedCount ? " · " + arDigits(lockedCount) + " جملة للمشتركين لن تُقال أثناء التشغيل" : "")) + "</p>" +
      "<p class='small muted'>إذا لم يعمل الصوت تلقائيًا، اضغط زر التشغيل ▶ — الصوت بصوت إنجليزي بريطاني من جهازك.</p>";
    view.appendChild(head);

    var player = el("div", "card center");
    player.innerHTML =
      '<button class="phrase-big-play" id="listen-play" aria-label="تشغيل الصفحة">▶</button>' +
      '<div id="listen-now"></div>' +
      '<p><span class="small muted" id="listen-progress"></span></p>' +
      '<div class="progress-bar" style="max-width:320px;margin:.4rem auto"><div id="listen-bar" style="width:0%"></div></div>' +
      '<p><span class="small muted" id="listen-status"></span></p>' +
      '<div class="listen-controls">' +
      '<button class="btn btn-ghost" id="listen-prev">⏮ السابقة</button>' +
      '<button class="btn btn-ghost" id="listen-stop">⏹ إيقاف</button>' +
      '<button class="btn btn-ghost" id="listen-next">التالية ⏭</button>' +
      "</div>" +
      speedSelectorHtml();
    view.appendChild(player);

    var listCard = el("div", "card");
    var listHtml = "<h3>جمل الصفحة</h3>";
    items.forEach(function (p, i) {
      var locked = freeIdx.indexOf(i) === -1;
      listHtml += '<div class="listen-row" data-idx="' + i + '">' +
        '<div class="ltr">' + esc(p.en) + "</div>" +
        (p.tr ? '<div class="line-tr">' + esc(p.tr) + "</div>" : "") +
        (locked ? ' <span class="lock-badge">🔒 للمشتركين</span>' : "") +
        "</div>";
    });
    listCard.innerHTML = listHtml;
    view.appendChild(listCard);
    var foot = el("div", "card center");
    foot.innerHTML = '<a class="btn btn-teal" href="#/phrases">كل الجمل اليومية</a> ' +
      (lockedCount ? '<a class="btn btn-gold" href="#/membership">اشترك — $2.99/شهر</a>' : "");
    view.appendChild(foot);

    var playBtn = player.querySelector("#listen-play");
    var nowEl = player.querySelector("#listen-now");
    var progEl = player.querySelector("#listen-progress");
    var barEl = player.querySelector("#listen-bar");
    var statusEl = player.querySelector("#listen-status");
    var pos = 0;            // position inside freeIdx
    var state = "idle";     // idle | playing | paused | done
    var gen = 0;            // generation guard: stale speak resolutions do nothing

    function curItem() { return items[freeIdx[pos]]; }
    function renderNow() {
      var p = curItem();
      nowEl.innerHTML =
        '<div class="phrase-en-big ltr">' + esc(p.en) + "</div>" +
        (p.tr ? '<div class="line-tr phrase-tr-big">' + esc(p.tr) + "</div>" : "") +
        '<div class="phrase-ar-big">' + esc(p.ar) + "</div>" +
        (p.note ? "<p class='small muted'>" + esc(p.note) + "</p>" : "");
      progEl.textContent = "الجملة " + arDigits(freeIdx[pos] + 1) + " من " + arDigits(items.length) +
        (free ? "" : " · تستمع إلى " + arDigits(pos + 1) + " من " + arDigits(freeIdx.length) + " مجانية");
      barEl.style.width = Math.round(((freeIdx[pos] + 1) / items.length) * 100) + "%";
      var rows = listCard.querySelectorAll(".listen-row");
      for (var i = 0; i < rows.length; i++) rows[i].classList.toggle("active", i === freeIdx[pos]);
      var active = listCard.querySelector(".listen-row.active");
      if (active && active.scrollIntoView) { try { active.scrollIntoView({ block: "nearest" }); } catch (e) {} }
    }
    function updateButtons() {
      playBtn.textContent = state === "playing" ? "⏸" : "▶";
      playBtn.classList.toggle("playing", state === "playing");
      playBtn.setAttribute("aria-label", state === "playing" ? "إيقاف مؤقت" : "تشغيل الصفحة");
    }
    function playCurrent() {
      var myGen = ++gen;
      state = "playing";
      updateButtons();
      statusEl.textContent = "جارٍ التشغيل…";
      var p = curItem();
      speak(p.en, { lang: "en-GB", gender: p.voice || "female" }).then(function (ok) {
        if (myGen !== gen || state !== "playing") return;
        if (!ok) {
          state = "paused";
          updateButtons();
          statusEl.textContent = "منع المتصفح التشغيل التلقائي — اضغط ▶ لتكمل الصفحة.";
          return;
        }
        if (pos + 1 < freeIdx.length) { pos++; renderNow(); playCurrent(); }
        else {
          state = "done";
          barEl.style.width = "100%";
          updateButtons();
          statusEl.textContent = "أنهيتَ الصفحة 🎉 — اضغط ▶ لتسمعها من البداية.";
        }
      });
    }
    function pause() { if (state !== "playing") return; state = "paused"; gen++; stopAudio(); updateButtons(); statusEl.textContent = ""; }
    function stopAll() { state = "idle"; gen++; stopAudio(); pos = 0; renderNow(); updateButtons(); statusEl.textContent = ""; }
    playBtn.addEventListener("click", function () {
      if (state === "playing") { pause(); return; }
      if (state === "done") { pos = 0; renderNow(); }
      playCurrent();
    });
    player.querySelector("#listen-prev").addEventListener("click", function () {
      if (pos <= 0) return;
      gen++; stopAudio(); pos--; renderNow();
      if (state === "playing") playCurrent(); else { state = "paused"; updateButtons(); }
    });
    player.querySelector("#listen-next").addEventListener("click", function () {
      if (pos + 1 >= freeIdx.length) return;
      gen++; stopAudio(); pos++; renderNow();
      if (state === "playing") playCurrent(); else { state = "paused"; updateButtons(); }
    });
    player.querySelector("#listen-stop").addEventListener("click", stopAll);
    renderNow();
    updateButtons();
    playCurrent(); // auto-play attempt on load (PDF link tap)
    window.scrollTo(0, 0);
  }


  /* ---------- Phrasal Verbs + Collocations sections (2026-12-15) ---------- */
  function phrasalList() {
    if (KALIMA._phrasalList) return KALIMA._phrasalList;
    var seen = {}, out = [];
    (KALIMA.content || []).forEach(function (d) {
      (d.phrasals || []).forEach(function (p) {
        var k = String(p.verb || "").trim().toLowerCase();
        if (!k || seen[k]) return; seen[k] = true;
        out.push({ front: p.verb, meaning: p.meaningAr, example: p.example, source: d.titleAr });
      });
    });
    (KALIMA.phrasalsExtra || []).forEach(function (p) {
      var k = String(p.verb || "").trim().toLowerCase();
      if (!k || seen[k]) return; seen[k] = true;
      out.push({ front: p.verb, meaning: p.meaningAr, example: p.example, source: "✦ إضافة KALIMA" });
    });
    out.sort(function (a, b) { return a.front.toLowerCase() < b.front.toLowerCase() ? -1 : 1; });
    KALIMA._phrasalList = out;
    return out;
  }
  var COLLOC_CATS = [["all","الكل"],["make","make"],["do","do"],["take","take"],["have","have"],["get","get"],
    ["adj-noun","صفة + اسم"],["verb-adv","فعل + حال"],["adv-adj","حال + صفة"],["business","أعمال"],["daily","الحياة اليومية"]];
  function vWordList(opts) {
    view.appendChild(el("h2", "section-title", bi(opts.titleAr, opts.titleEn)));
    view.appendChild(el("p", "muted", opts.intro));
    var query = opts.query || "", cat = opts.cat || "all", page = 0, PER = 20;
    var wrap = el("div"); view.appendChild(wrap);
    var tools = el("div", "vocab-tools");
    var search = el("input", "vocab-search"); search.type = "search";
    search.placeholder = "ابحث بالعبارة أو المعنى أو المثال…";
    if (query) search.value = query;
    search.setAttribute("aria-label", "بحث");
    tools.appendChild(search);
    var sel = null;
    if (opts.cats) {
      sel = el("select", "vocab-filter"); sel.setAttribute("aria-label", "تصفية حسب القسم");
      opts.cats.forEach(function (c) { var o = el("option", "", esc(c[1])); o.value = c[0]; sel.appendChild(o); });
      sel.value = cat;
      tools.appendChild(sel);
    }
    wrap.appendChild(tools);
    var listWrap = el("div"); wrap.appendChild(listWrap);
    function filtered() {
      var q = query.trim().toLowerCase();
      return opts.items.filter(function (it, idx) {
        it._idx = idx;
        if (cat !== "all" && it.cat !== cat) return false;
        if (!q) return true;
        return String(it.front).toLowerCase().indexOf(q) !== -1 ||
          String(it.meaning || "").indexOf(q) !== -1 ||
          String(it.example || "").toLowerCase().indexOf(q) !== -1;
      });
    }
    function renderList() {
      listWrap.innerHTML = "";
      var all = filtered();
      var pages = Math.max(1, Math.ceil(all.length / PER));
      if (page >= pages) page = pages - 1; if (page < 0) page = 0;
      listWrap.appendChild(el("p", "muted", arDigits(all.length) + " " + opts.unit + " · صفحة " + arDigits(page + 1) + " من " + arDigits(pages)));
      if (!all.length) listWrap.appendChild(el("p", "card center", "لا توجد نتائج مطابقة — جرّب كلمة أخرى."));
      all.slice(page * PER, page * PER + PER).forEach(function (it) {
        var locked = !isSubscribed() && (it._idx % 4 === 3);
        var card = el("div", "flash-card vocab-card");
        if (locked) {
          card.innerHTML = '<div class="vocab-verb">' + esc(it.front) + '</div>' +
            '<div class="vocab-meaning">🔒 أكمل بالاشتراك لفتح المعنى والمثال</div>';
          var b = el("button", "btn btn-gold", "اشترك — $2.99/شهر");
          b.addEventListener("click", openSubscribe);
          card.appendChild(b);
        } else {
          card.innerHTML = '<div class="vocab-verb">' + esc(it.front) + '</div>' +
            '<div class="vocab-meaning">' + esc(it.meaning || "") + '</div>' +
            (it.example ? '<div class="vocab-example">“' + esc(it.example) + '”</div>' : "") +
            (it.source ? '<div class="vocab-source">' + esc(it.source) + '</div>' : "");
          var row = el("div");
          row.style.cssText = "display:flex;gap:.5rem;justify-content:center;margin-top:.5rem;flex-wrap:wrap";
          var say = el("button", "btn btn-ghost", "🔊 استمع");
          say.addEventListener("click", function () { speak(it.example || it.front, { lang: "en-GB" }); });
          row.appendChild(say); card.appendChild(row);
        }
        listWrap.appendChild(card);
      });
      var pager = el("div");
      pager.style.cssText = "display:flex;gap:.5rem;justify-content:center;margin-top:1rem";
      var prev = el("button", "btn btn-ghost", "← السابقة"); prev.disabled = page === 0;
      prev.addEventListener("click", function () { page--; renderList(); window.scrollTo(0,0); });
      var next = el("button", "btn btn-ghost", "التالية →"); next.disabled = page >= pages - 1;
      next.addEventListener("click", function () { page++; renderList(); window.scrollTo(0,0); });
      pager.appendChild(prev); pager.appendChild(next); listWrap.appendChild(pager);
    }
    search.addEventListener("input", function () { query = search.value; page = 0; renderList(); });
    if (sel) sel.addEventListener("change", function () { cat = sel.value; page = 0; renderList(); });
    renderList();
  }
  // Deep links from the improvement plan: #/phrasals/<search term> and
  // #/collocations/<category> (or a search term) open pre-filtered.
  function vPhrasals(arg) {
    vWordList({ titleAr: "⚡ أفعال مركبة", titleEn: "Phrasal Verbs", unit: "فعل مركب", query: arg || "",
      intro: arDigits(phrasalList().length) + " فعل مركب بالمعنى العربي ومثال من الحياة — ابحث واستمع وتدرّب. الموقع مجانًا للتدريب والتعليم.",
      items: phrasalList() });
  }
  function vCollocations(arg) {
    var items = (KALIMA.collocations || []).map(function (c) {
      return { front: c.phrase, meaning: c.meaningAr, example: c.example, cat: c.cat };
    });
    var isCat = COLLOC_CATS.some(function (c) { return c[0] === arg; });
    vWordList({ titleAr: "🧩 تراكيب ثابتة", titleEn: "Collocations", unit: "تركيب", cats: COLLOC_CATS,
      cat: isCat ? arg : "all", query: (!isCat && arg) ? arg : "",
      intro: arDigits(items.length) + " تركيب ثابت شائع بالمعنى العربي ومثال — الكلمات التي تأتي معًا دائمًا، لتتحدث بطبيعية. الموقع مجانًا للتدريب والتعليم.",
      items: items });
  }

  function idiomList() {
    if (KALIMA._idiomList) return KALIMA._idiomList;
    var seen = {}, out = [];
    (KALIMA.content || []).forEach(function (d) {
      (d.idioms || []).forEach(function (x) {
        var k = String(x.idiom || "").trim().toLowerCase();
        if (!k || seen[k]) return; seen[k] = true;
        out.push({ front: x.idiom, meaning: x.meaningAr, example: x.example, source: d.titleAr });
      });
    });
    (KALIMA.idiomsExtra || []).forEach(function (x) {
      var k = String(x.idiom || "").trim().toLowerCase();
      if (!k || seen[k]) return; seen[k] = true;
      out.push({ front: x.idiom, meaning: x.meaningAr, example: x.example, source: "✦ إضافة KALIMA" });
    });
    out.sort(function (a, b) { return a.front.toLowerCase() < b.front.toLowerCase() ? -1 : 1; });
    KALIMA._idiomList = out;
    return out;
  }
  function vIdioms(arg) {
    vWordList({ titleAr: "💡 تعابير اصطلاحية", titleEn: "Idioms", unit: "تعبير", query: arg || "",
      intro: arDigits(idiomList().length) + " تعبير اصطلاحي بالمعنى العربي ومثال — افهم ما يقصده أهل اللغة فعلًا. الموقع مجانًا للتدريب والتعليم.",
      items: idiomList() });
  }

  /* ---------- router ---------- */
  function render() {
    stopAudio();
    var hash = (location.hash || "#/home").replace(/^#\/?/, "");
    var parts = hash.split("/");
    var route = parts[0] || "home";
    var arg = parts[1] ? decodeURIComponent(parts.slice(1).join("/")) : null;
    view.innerHTML = "";
    document.body.classList.toggle("route-home", route === "home");
    document.body.classList.toggle("route-placement", route === "placement");
    document.body.classList.toggle("route-auth", route === "auth");
    setActiveNav(route);
    if (!KALIMA.content) { view.innerHTML = '<div class="card center"><p>… جاري تحميل المحتوى</p></div>'; return; }
    switch (route) {
      case "home": vHome(); break;
      case "books": vBooks(); break;
      case "dialogues": vDialogues(); break;
      case "book": vBook(arg); break;
      case "dialogue": vDialogue(arg); break;
      case "phrases": vPhrases(arg); break;
      case "phrase": vPhrase(arg); break;
      case "listen": vListen(arg); break;
      // Book routes (Volume 4 PDF links): same players, no paywall.
      case "book-phrase": vPhrase(arg, true); break;
      case "book-listen": vListen(arg, true); break;
      case "progress": vProgress(); break;
      case "membership": vMembership(); break;
      case "auth": vAuth(); break;
      case "plan": vPlan(arg); break;
      case "improve": // Round 3.15: personalised improvement plan from the last placement result.
        if (window.Practice && Practice.renderImprove) Practice.renderImprove(view);
        else vHome();
        break;
      case "practice":
        if (window.Practice) { if (arg) Practice.renderMode(view, arg); else Practice.renderHub(view); }
        else view.innerHTML = '<div class="card center"><p>وضع التدريب ما زال يُحمَّل...</p></div>';
        break;
      case "placement":
        if (window.Practice) Practice.renderPlacement(view); else vHome();
        break;
      case "phrasals": vPhrasals(arg); break;
      case "collocations": vCollocations(arg); break;
      case "idioms": vIdioms(arg); break;
      case "vocab":
        if (window.Practice) Practice.renderVocab(view); else vHome();
        break;
      case "exam":
        if (window.Practice) Practice.renderPTE(view, arg); else vHome(); // arg = exam type filter (round 3.21 plan links)
        break;
      case "news":
        if (window.News) News.renderPage(view); else vHome();
        break;
      case "clips":
        if (window.Clips) Clips.renderPage(view, arg); else vHome();
        break;
      case "silent-speaking":
        if (window.SilentSpeaking) SilentSpeaking.renderPage(view, arg); else vHome();
        break;
      case "ai-chat":
        if (window.AiChat) AiChat.renderPage(view); else vHome(); break;
      case "conversation":
        if (window.Training6) Training6.renderConversation(view); else vHome(); break;
      case "dictation":
        if (window.Training6) Training6.renderDictation(view); else vHome(); break;
      case "correct-sentence":
        if (window.Training6) Training6.renderCorrect(view); else vHome(); break;
      case "order-dialogue":
        if (window.Training6) Training6.renderOrder(view); else vHome(); break;
      case "guess-word":
        if (window.Training6) Training6.renderGuess(view); else vHome(); break;
      case "challenge60":
        if (window.Training6) Training6.renderChallenge60(view); else vHome(); break;
      case "podcast":
        if (window.Podcast) Podcast.renderPage(view, arg); else vHome();
        break;
      case "challenge":
        if (window.Practice && Practice.renderChallenge) Practice.renderChallenge(view);
        else if (window.Practice) Practice.renderPlacement(view);
        else vHome();
        break;
      default: vHome();
    }
    window.scrollTo(0, 0);
  }

  // A quiz object (q1/q3) is usable only with >=2 non-empty string options
  // and an integer `correct` index inside the options. Malformed data is
  // nulled in loadData so no quiz consumer can render garbage.
  function isValidQuiz(q) {
    if (!q || typeof q !== "object") return false;
    var opts = q.opts;
    if (!Array.isArray(opts) || opts.length < 2) return false;
    for (var i = 0; i < opts.length; i++) {
      if (typeof opts[i] !== "string" || !opts[i].trim()) return false;
    }
    return Number.isInteger(q.correct) && q.correct >= 0 && q.correct < opts.length;
  }

  function loadData() {
    return Promise.all([
      fetch("data/content.json?v=5.53").then(function (r) { return r.json(); }),
      fetch("data/content2.json?v=6.04").then(function (r) { return r.json(); }).catch(function () { return []; }),
      fetch("data/media.json").then(function (r) { return r.json(); }),
      // Exam bank split in two files (v4.17): pte.json + pte2.json
      // (the NEW-section types), merged below into KALIMA.pte.
      Promise.all([
        fetch("data/pte.json?v=5.84").then(function (r) { return r.json(); }),
        fetch("data/pte2.json?v=6.19").then(function (r) { return r.json(); }).catch(function () { return []; })
      ]).then(function (parts) { return parts[0].concat(parts[1] || []); }),
      fetch("data/plan.json").then(function (r) { return r.json(); }),
      fetch("data/phrasals-extra.json?v=4.96").then(function (r) { return r.json(); }).catch(function () { return []; }),
      // Daily phrases (round 3.8): the 10,100-phrase bank. The meta file
      // carries the Volume 4 transliteration + voice tag per phrase ID;
      // a missing file degrades to no transliteration / default voice.
      fetch("data/phrases.json?v=6.26").then(function (r) { return r.json(); }).catch(function () { return []; }),
      fetch("data/phrases-meta.json?v=3.21").then(function (r) { return r.json(); }).catch(function () { return []; }),
      // Extra original idioms (2026-12-14): same pattern as phrasalsExtra.
      fetch("data/idioms-extra.json?v=3.35").then(function (r) { return r.json(); }).catch(function () { return []; }),
      fetch("data/collocations.json?v=3.58").then(function (r) { return r.json(); }).catch(function () { return []; }),
    ]).then(function (all) {
      KALIMA.content = all[0].concat(all[1] || []); // 704 + 312 = 1016 dialogues
      // Sanitize quiz objects (round 3): drop any malformed q1/q3 so the
      // dialogue quiz, quiz modes, challenge and placement never render
      // garbage option buttons (e.g. the old Part 03/06 q3s whose opts were
      // the question split into single characters).
      var dropped = 0;
      KALIMA.content.forEach(function (d) {
        ["q1", "q3"].forEach(function (f) {
          if (d[f] && !isValidQuiz(d[f])) { d[f] = null; dropped++; }
        });
      });
      if (dropped) console.warn("KALIMA: dropped " + dropped + " invalid quiz object(s) (q1/q3).");
      KALIMA.media = all[2];
      KALIMA.pte = all[3];
      KALIMA.plan = all[4];
      // Extra original phrasal verbs (round 3.1, Task I): merged into the
      // vocab section only; a missing file degrades to an empty list.
      KALIMA.phrasalsExtra = all[5] || [];
      KALIMA.idiomsExtra = all[8] || [];
      KALIMA.collocations = all[9] || [];
      // Daily phrases (round 3.8): merge the Volume 4 meta (tr + voice)
      // onto the phrases by ID, and index by ID and by category (each
      // category array in ID order, so the free-tier rule is stable).
      KALIMA.phrases = all[6] || [];
      var metaById = {};
      (all[7] || []).forEach(function (m) { if (m && m.id) metaById[m.id] = m; });
      KALIMA.phraseById = {};
      KALIMA.phraseCats = {};
      KALIMA.phrases.forEach(function (p) {
        var m = metaById[p.id] || {};
        p.tr = m.tr || "";
        p.voice = (m.voice === "male" || m.voice === "female") ? m.voice : "female";
        KALIMA.phraseById[p.id] = p;
        (KALIMA.phraseCats[p.category] = KALIMA.phraseCats[p.category] || []).push(p);
      });
      Object.keys(KALIMA.phraseCats).forEach(function (c) {
        KALIMA.phraseCats[c].sort(function (a, b) { return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0); });
      });
      KALIMA.byId = {};
      KALIMA.byBook = {};
      KALIMA.content.forEach(function (d) {
        KALIMA.byId[d.id] = d;
        (KALIMA.byBook[d.book] = KALIMA.byBook[d.book] || []).push(d);
      });
    });
  }

  // Round 3.10 (fix 9): bilingual label — Arabic primary + English gloss
  // beside it, isolated with <bdi> so the English never flips or detaches
  // in the RTL line. Used for nav, section titles and key buttons.
  function bi(ar, en) { return esc(ar) + " <span class='en-gloss'>· <bdi>" + esc(en) + "</bdi></span>"; }

  // Round 3.13 §1b: account photo. Stored in the Store cache under
  // "profilePhoto" (per-account localStorage key; Firestore sync rides
  // along via Store.persist when Firebase is configured) — the UI never
  // touches the storage backend directly, so real auth replaces demo
  // storage without changing the UI. The photo is downscaled to a small
  // JPEG (max 256px, quality 0.8) so it stays tiny in localStorage.
  function getProfilePhoto() { return Store.get("profilePhoto", null); }
  function setProfilePhoto(dataUrl) { return Store.set("profilePhoto", dataUrl); }
  function readPhotoFile(file) {
    return new Promise(function (resolve) {
      if (!file || !/^image\//.test(file.type || "")) { resolve(null); return; }
      var reader = new FileReader();
      reader.onerror = function () { resolve(null); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { resolve(null); };
        img.onload = function () {
          try {
            var max = 256, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
            var scale = Math.min(1, max / Math.max(w, h));
            var cv = document.createElement("canvas");
            cv.width = Math.max(1, Math.round(w * scale));
            cv.height = Math.max(1, Math.round(h * scale));
            cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
            resolve(cv.toDataURL("image/jpeg", 0.8));
          } catch (e) { resolve(null); }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  // The account-photo square — shared by the placement results header
  // and the profile (membership) view. Empty by default (never a default
  // stranger's photo, never Mohsen's photo); the user clicks it to browse
  // and upload their own picture.
  function profilePhotoSquareHtml(photo) {
    var inner = photo
      ? "<img class='report-photo-img' src='" + esc(photo) + "' alt='صورتك · Your photo'>"
      : "<span class='report-photo-empty'>📷<span>أضف صورتك</span><span class='report-photo-hint-en'>Add your photo</span></span>";
    return "<button class='report-photo-btn' type='button' aria-label='أضف صورتك · Add your photo'>" + inner + "</button>" +
      "<input type='file' class='report-photo-input' accept='image/*' hidden>" +
      (photo ? "<button class='report-photo-remove' type='button' aria-label='إزالة الصورة · Remove photo'>✕</button>" : "");
  }
  function wireProfilePhoto(box) {
    if (!box || !window.Store) return;
    function render(photo) {
      if (!document.body.contains(box)) return;
      box.innerHTML = profilePhotoSquareHtml(photo);
      bind();
    }
    function bind() {
      var btn = box.querySelector(".report-photo-btn");
      var input = box.querySelector(".report-photo-input");
      var rm = box.querySelector(".report-photo-remove");
      if (btn && input) btn.addEventListener("click", function () { input.click(); });
      if (input) input.addEventListener("change", function () {
        var f = input.files && input.files[0];
        if (!f) return;
        readPhotoFile(f).then(function (dataUrl) {
          if (!document.body.contains(box)) return;
          if (!dataUrl) {
            box.insertAdjacentHTML("beforeend", "<p class='report-photo-err'>تعذّر تحميل هذه الصورة — جرّب صورة أخرى.</p>");
            try { input.value = ""; } catch (e) {}
            return;
          }
          setProfilePhoto(dataUrl).then(function () { render(dataUrl); updateChip(); });
        });
      });
      if (rm) rm.addEventListener("click", function () {
        setProfilePhoto(null).then(function () { render(null); updateChip(); });
      });
    }
    getProfilePhoto().then(function (photo) {
      if (!document.body.contains(box)) return;
      if (photo) render(photo); else bind();
    });
  }

  /* ---------- public API ---------- */
  window.App = {
    el: el, esc: esc, bi: bi, toast: toast, navigate: navigate,
    isFree: isFree, isLocked: isLocked, isSubscribed: isSubscribed, openSubscribe: openSubscribe, requireAccess: requireAccess,
    isBankItemFree: isBankItemFree, freeBankCount: freeBankCount, freeDialogueCount: freeDialogueCount,
    isPhraseFree: isPhraseFree, freePhraseCount: freePhraseCount, phraseById: phraseById,
    phrasesOfCat: phrasesOfCat, PHRASE_THEMES: PHRASE_THEMES, catName: catName,
    get TTS_SAFETY_MS() { return TTS_SAFETY_MS; },
    set TTS_SAFETY_MS(v) { TTS_SAFETY_MS = v; },
    get AUDIO_SAFETY_MS() { return AUDIO_SAFETY_MS; },
    set AUDIO_SAFETY_MS(v) { AUDIO_SAFETY_MS = v; },
    showUpgrade: showUpgrade, playLine: playLine, playAll: playAll, playUrl: playUrl, speak: speak,
    scoreText: scoreText, bestScore: bestScore, pronGuideHtml: pronGuideHtml, arDigits: arDigits, isValidQuiz: isValidQuiz, stopAudio: stopAudio, setAccent: setAccent, recordLine: recordLine,
    checkDailyPhrase: checkDailyPhrase, shuffledCopy: shuffledCopy,
    getPlayRate: getPlayRate, setPlayRate: setPlayRate, speedSelectorHtml: speedSelectorHtml,
    srErrorMessage: srErrorMessage, recordFullDialogue: recordFullDialogue,
    accent: function () { return accent; },
    bookOf: bookOf, byId: byId, dialoguesOf: dialoguesOf,
    getProfilePhoto: getProfilePhoto, setProfilePhoto: setProfilePhoto,
    readPhotoFile: readPhotoFile, profilePhotoSquareHtml: profilePhotoSquareHtml,
    wireProfilePhoto: wireProfilePhoto,
    lastNavWasBack: false, // round 3.3 (bug 2): set by the hashchange wrapper below
  };

  // Round 3.3 (bug 2): tell a real Back/forward apart from a fresh
  // navigation. A Back press fires popstate AND hashchange (popstate
  // first); a link click, menu tap or location.hash assignment fires
  // hashchange only. renderPlacement() restores the saved results only
  // on a Back/forward return — a fresh navigation to #/placement always
  // shows the intro, so a placement run started by navigation is never
  // hijacked by a stale flag.
  var backNav = false;
  window.addEventListener("popstate", function () { backNav = true; });
  window.addEventListener("hashchange", function () {
    window.App.lastNavWasBack = backNav;
    backNav = false;
    render();
  });
  if (window.Auth) Auth.onChange(updateChip);
  updateChip();
  loadData().then(function () {
    if ("speechSynthesis" in window) { try { window.speechSynthesis.getVoices(); } catch (e) {} }
    render();
  }).catch(function (e) {
    view.innerHTML = '<div class="card center"><p>⚠️ لم يُحمَّل المحتوى — تأكد من أنك تفتح الموقع من خادم (وليس file:// مباشرة).</p><p class="small muted">' + esc(e.message || e) + "</p></div>";
  });
})();
