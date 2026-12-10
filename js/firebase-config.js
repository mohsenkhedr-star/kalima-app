// Firebase configuration — PLACEHOLDER.
// ---------------------------------------------------------------------------
// TODO (Mohsen): create a Firebase project (free Spark plan, no card) on your
// Google account, enable Authentication (Email/Password) + Cloud Firestore,
// then paste the real config here, replacing every "TODO-..." value.
// Until then the site runs in DEMO MODE: sign-up/sign-in work locally and
// progress is saved in this browser only (localStorage), clearly labelled.
// No real credentials exist in this file — never paste secrets into git.
// ---------------------------------------------------------------------------
window.FIREBASE_CONFIG = {
  apiKey: "TODO-PASTE-YOUR-API-KEY",
  authDomain: "TODO-YOUR-PROJECT.firebaseapp.com",
  projectId: "TODO-YOUR-PROJECT-ID",
  storageBucket: "TODO-YOUR-PROJECT.appspot.com",
  messagingSenderId: "TODO-SENDER-ID",
  appId: "TODO-APP-ID",
};
window.FIREBASE_CONFIGURED =
  !!window.FIREBASE_CONFIG &&
  typeof window.FIREBASE_CONFIG.apiKey === "string" &&
  !window.FIREBASE_CONFIG.apiKey.startsWith("TODO-");
