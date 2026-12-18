// Progress store. Firestore when Firebase is configured AND the user is
// signed in with Firebase; otherwise localStorage (per-account key).
// Keys: completed {id:{score,at}}, vocab {key:'known'|'unknown'},
// streak {last, days}, placement {level,score,at}, placementResult {full
// result incl. per-skill answers}, pte {id:score},
// planDay number, interest {subscribe:true} (local only).
(function () {
  var cache = null; // in-memory copy of the progress object
  var cacheUid = null;

  function lsKey(uid) { return "kalima_progress_" + (uid || "guest"); }
  function loadLocal(uid) {
    try { return JSON.parse(localStorage.getItem(lsKey(uid)) || "{}"); } catch (e) { return {}; }
  }
  function saveLocal(uid, data) {
    try { localStorage.setItem(lsKey(uid), JSON.stringify(data)); } catch (e) {}
  }
  function uid() { return (window.Auth && Auth.user && Auth.user.uid) || "guest"; }

  function firestoreDoc() {
    var fb = window.KALIMA_FIREBASE;
    var u = window.Auth && Auth.user;
    if (!fb || !fb.db || !u || u.provider !== "firebase") return null;
    return fb.db.collection("users").doc(u.uid).collection("data").doc("progress");
  }

  function ensureCache() {
    var u = uid();
    if (cache && cacheUid === u) return Promise.resolve(cache);
    cacheUid = u;
    cache = loadLocal(u);
    var doc = firestoreDoc();
    if (!doc) return Promise.resolve(cache);
    return doc.get().then(function (snap) {
      if (snap.exists) {
        var remote = snap.data() || {};
        if ((remote.updatedAt || 0) >= (cache.updatedAt || 0)) cache = remote;
        saveLocal(u, cache);
      }
      return cache;
    }).catch(function () { return cache; });
  }

  function persist() {
    if (!cache) return Promise.resolve();
    cache.updatedAt = Date.now();
    saveLocal(cacheUid, cache);
    var doc = firestoreDoc();
    if (!doc) return Promise.resolve();
    return doc.set(cache, { merge: true }).catch(function () {});
  }

  function todayStr() { return new Date().toISOString().slice(0, 10); }

  window.Store = {
    get: function (key, def) {
      return ensureCache().then(function (c) { return (key in c) ? c[key] : def; });
    },
    set: function (key, val) {
      return ensureCache().then(function (c) { c[key] = val; return persist(); });
    },
    markComplete: function (dialogueId, score) {
      return ensureCache().then(function (c) {
        c.completed = c.completed || {};
        c.completed[dialogueId] = { score: score, at: Date.now() };
        return persist().then(function () { return Store.recordActivity(); });
      });
    },
    markVocab: function (key, state) {
      return ensureCache().then(function (c) {
        c.vocab = c.vocab || {};
        if (state) c.vocab[key] = state; else delete c.vocab[key];
        return persist();
      });
    },
    recordActivity: function () {
      return ensureCache().then(function (c) {
        var t = todayStr();
        c.streak = c.streak || { last: null, days: 0 };
        if (c.streak.last === t) return persist();
        var y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
        c.streak.days = (c.streak.last === y) ? (c.streak.days || 0) + 1 : 1;
        c.streak.last = t;
        return persist();
      });
    },
    savePlacement: function (level, score) {
      return ensureCache().then(function (c) {
        c.placement = { level: level, score: score, at: Date.now() };
        return persist();
      });
    },
    // Round 3.3 (bug 2): the FULL placement result — level, %, per-skill
    // answers, counts and timestamp — so #/placement can restore the whole
    // results screen (pie, equivalents, guidance) after navigation or reload.
    savePlacementResult: function (result) {
      return ensureCache().then(function (c) {
        c.placementResult = result;
        return persist();
      });
    },
    savePTE: function (itemId, score) {
      return ensureCache().then(function (c) {
        c.pte = c.pte || {};
        // Keep the learner's BEST score: retrying and doing worse must
        // not erase a previous 100% (human test 2026-12-18).
        c.pte[itemId] = Math.max(c.pte[itemId] || 0, score);
        var best = c.pte[itemId];
        return persist().then(function () { return best; });
      });
    },
    getStats: function () {
      return ensureCache().then(function (c) {
        var completed = c.completed || {};
        var scores = Object.keys(completed).map(function (k) { return completed[k].score || 0; });
        var avg = scores.length ? Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) : 0;
        var vocab = c.vocab || {};
        var known = Object.keys(vocab).filter(function (k) { return vocab[k] === "known"; }).length;
        return {
          completedCount: Object.keys(completed).length,
          totalDialogues: (window.KALIMA ? KALIMA.content.length : 229),
          avgScore: avg,
          streakDays: (c.streak && c.streak.days) || 0,
          vocabKnown: known,
          vocabTotal: Object.keys(vocab).length,
          placement: c.placement || null,
          pteDone: Object.keys(c.pte || {}).length,
        };
      });
    },
  };
})();
