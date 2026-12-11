// Auth: Firebase Auth (email/password) when firebase-config.js is filled in,
// otherwise DEMO MODE (local accounts in this browser only, clearly labelled).
// v1: every account is Free tier (subscribed:false). The $4.99/month
// subscription unlock flow is an open item (payment provider undecided).
(function () {
  var LS_USERS = "kalima_demo_users";
  var LS_SESSION = "kalima_demo_session";
  var listeners = [];
  var fb = { app: null, auth: null, db: null };
  var currentUser = null;
  var readyResolve;
  var ready = new Promise(function (res) { readyResolve = res; });

  function emit() { listeners.forEach(function (cb) { try { cb(currentUser); } catch (e) {} }); }
  function demoHash(s) { var h = 0; for (var i = 0; i < s.length; i++) { h = ((h << 5) - h + s.charCodeAt(i)) | 0; } return "d" + (h >>> 0).toString(36); }
  function loadUsers() { try { return JSON.parse(localStorage.getItem(LS_USERS) || "{}"); } catch (e) { return {}; } }
  function saveUsers(u) { localStorage.setItem(LS_USERS, JSON.stringify(u)); }

  function setDemoUser(u) {
    currentUser = u;
    if (u) localStorage.setItem(LS_SESSION, JSON.stringify(u));
    else localStorage.removeItem(LS_SESSION);
    emit();
  }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = function () { rej(new Error("failed to load " + src)); };
      document.head.appendChild(s);
    });
  }

  function initFirebase() {
    if (!window.FIREBASE_CONFIGURED || typeof firebase === "undefined") return Promise.resolve(false);
    try {
      fb.app = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(window.FIREBASE_CONFIG);
      fb.auth = firebase.auth();
      fb.db = firebase.firestore();
      window.KALIMA_FIREBASE = fb;
      fb.auth.onAuthStateChanged(function (fu) {
        if (fu) {
          fb.db.collection("users").doc(fu.uid).get().then(function (doc) {
            var data = doc.exists ? doc.data() : {};
            currentUser = { uid: fu.uid, email: fu.email, name: data.name || (fu.email || "").split("@")[0], subscribed: !!data.subscribed, provider: "firebase" };
            emit();
          }).catch(function () {
            currentUser = { uid: fu.uid, email: fu.email, name: (fu.email || "").split("@")[0], subscribed: false, provider: "firebase" };
            emit();
          });
        } else { currentUser = null; emit(); }
      });
      return Promise.resolve(true);
    } catch (e) { console.warn("Firebase init failed, demo mode:", e); return Promise.resolve(false); }
  }

  function boot() {
    if (window.FIREBASE_CONFIGURED) {
      Promise.all([
        loadScript("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"),
        loadScript("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"),
        loadScript("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"),
      ]).then(initFirebase).then(function (ok) {
        if (!ok) bootDemo();
        readyResolve();
      }).catch(function () { bootDemo(); readyResolve(); });
    } else {
      bootDemo();
      readyResolve();
    }
  }

  function bootDemo() {
    try {
      var s = JSON.parse(localStorage.getItem(LS_SESSION) || "null");
      if (s && s.provider === "demo") currentUser = s;
    } catch (e) {}
    emit();
  }

  var Auth = {
    ready: ready,
    get user() { return currentUser; },
    get isDemo() { return !window.FIREBASE_CONFIGURED; },
    get isFirebase() { return window.FIREBASE_CONFIGURED; },
    onChange: function (cb) { listeners.push(cb); if (currentUser !== undefined) { try { cb(currentUser); } catch (e) {} } },
    signUp: function (email, pass, name) {
      email = (email || "").trim().toLowerCase();
      name = (name || "").trim() || email.split("@")[0];
      if (!/.+@.+\..+/.test(email)) return Promise.reject(new Error("اكتب بريدًا إلكترونيًا صحيحًا"));
      if ((pass || "").length < 6) return Promise.reject(new Error("كلمة المرور ٦ أحرف على الأقل"));
      if (window.FIREBASE_CONFIGURED && fb.auth) {
        return fb.auth.createUserWithEmailAndPassword(email, pass).then(function (cred) {
          return fb.db.collection("users").doc(cred.user.uid).set({ name: name, email: email, subscribed: false, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).then(function () {
            currentUser = { uid: cred.user.uid, email: email, name: name, subscribed: false, provider: "firebase" };
            emit();
            return currentUser;
          });
        });
      }
      var users = loadUsers();
      if (users[email]) return Promise.reject(new Error("هذا البريد الإلكتروني مسجَّل من قبل — سجّل الدخول"));
      var u = { uid: "demo-" + demoHash(email), email: email, name: name, subscribed: false, provider: "demo" };
      users[email] = { name: name, pass: demoHash(pass + "|" + email) };
      saveUsers(users);
      setDemoUser(u);
      return Promise.resolve(u);
    },
    signIn: function (email, pass) {
      email = (email || "").trim().toLowerCase();
      if (window.FIREBASE_CONFIGURED && fb.auth) {
        return fb.auth.signInWithEmailAndPassword(email, pass).then(function (cred) {
          return fb.db.collection("users").doc(cred.user.uid).get().then(function (doc) {
            var data = doc.exists ? doc.data() : {};
            currentUser = { uid: cred.user.uid, email: cred.user.email, name: data.name || cred.user.email.split("@")[0], subscribed: !!data.subscribed, provider: "firebase" };
            emit();
            return currentUser;
          });
        });
      }
      var users = loadUsers();
      var rec = users[email];
      if (!rec || rec.pass !== demoHash(pass + "|" + email)) return Promise.reject(new Error("البريد الإلكتروني أو كلمة المرور غير صحيحة"));
      var u = { uid: "demo-" + demoHash(email), email: email, name: rec.name, subscribed: false, provider: "demo" };
      setDemoUser(u);
      return Promise.resolve(u);
    },
    signOut: function () {
      if (window.FIREBASE_CONFIGURED && fb.auth) return fb.auth.signOut().then(function () { currentUser = null; emit(); });
      setDemoUser(null);
      return Promise.resolve();
    },
  };

  window.Auth = Auth;
  boot();
})();
