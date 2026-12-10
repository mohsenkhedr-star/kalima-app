# KALIMA Website — Data & Module Contract (v1)

Single-page static app. No build step. Hash router. Arabic-first RTL UI,
KALIMA gold (#C9A227 / #E3B505) on deep teal (#0B3B3A).

## Data files (data/)
- `content.json` — 229 dialogues. Each: `{id, num, book, section:{en,ar},
  titleEn, titleAr, situationEn, situationAr, speakers:[{name,name_ar,gender}],
  verbsTaught:[], lines:[{id,speaker,speakerAr,gender,en,ar,tr}], phrasals:[{verb,meaningAr,example}],
  idioms:[{idiom,meaningEn,example,meaningAr}], sentences:[{en,ar,gloss:[{en,ar}]}],
  words:[{en,ar}], expr:[...], q1?:{promptAr,opts[],correct}, q3?:{q,heading,opts[],correct},
  q2?:{en,ar}, tryit?:{promptEn,promptAr,replyEn,replyAr}}`
  `num` is the dialogue's order **within its book** (1-based). `book` is one of
  `vol1, vol2-1..vol2-6, vol3`.
- `media.json` — keyed by dialogue id: `{audio: {en-GB:[url...], en-US:[url...]} | null,
  video: [url...] (try in order), scene: "assets/scenes/{id}.jpg"}`.
  `audio: null` means NO human audio live (dialogues 01-01..01-08 only) → TTS fallback.
- `pte.json` — 75 items: `{id, section, type, titleEn, titleAr, promptEn, promptAr,
  dialogueId?, lineId?, audio?, options?, answer?, skill, time?}`.
  Types: Read Aloud, Repeat Sentence, Describe Image, Re-tell Lecture,
  Answer Short Question, Summarize Written Text, Write Essay,
  Fill in the Blanks (R&W), Multiple Choice (Reading), Re-order Paragraphs,
  Fill in the Blanks (Listening).
- `plan.json` — 30 days: `{day, kind: diagnostic|learn|review|final,
  titleEn, titleAr, focusEn, focusAr, dialogues:[ids], tasks:[names]}`.

## Books (js/config.js — BOOKS)
`[{id:'vol1', titleEn:'Volume 1 — Everyday Connections', titleAr:'المجلد الأول',
   payhipPrice: 8.99, blurbEn, blurbAr}, ...]` — 8 books. Payhip e-book prices
are SEPARATE from the website subscription (see Pricing).

## Pricing (corrected 2026-12-10)
- **Free tier: first 3 dialogues of each book free** (`FREE_PER_SECTION = 3`,
  `d.num <= 3`). Applies to signed-up users; guests can browse but must sign
  up to open a dialogue.
- **Full access: $4.99 USD / month subscription** — NOT one-time, NOT Payhip.
  Payment provider UNDECIDED (e.g. Stripe). v1 has NO checkout: the Subscribe
  button shows a placeholder state and records local interest only.
  `window.KALIMA.subscription = {price: 4.99, currency:'USD', period:'month',
  provider: null /* TODO: plug in Stripe/etc */}`.
- Payhip stays ONLY for e-book sales: book cards link to
  `https://payhip.com/kalimaenglish` ("اشترِ الكتاب").

## Globals (loaded before practice.js)
- `window.KALIMA = {content, media, pte, plan, books, byId, byBook}`
- `window.Auth` — `{user, ready, onChange(cb), signUp(email,pass,name),
  signIn(email,pass), signOut(), isDemo}`. `user = null | {uid, email, name,
  subscribed:false, provider:'firebase'|'demo'}`. Demo mode (Firebase config
  still placeholder) signs up/in against localStorage and is labelled as demo.
  `subscribed` is always `false` in v1 (no payment provider yet).
- `window.Store` — progress, Firestore when configured+authed else localStorage:
  `get(key, def) / set(key, val)` (async, promise), `markComplete(dialogueId, score)`,
  `markVocab(key, state)` (`known|unknown`), `recordActivity()` (streak),
  `savePlacement(level, score)`, `savePTE(itemId, score)`, `getStats()` →
  `{completedCount, totalDialogues, avgScore, streakDays, vocabKnown, testsTaken}`.
  Keys: `completed:{id:{score,at}}`, `vocab:{key:state}`, `streak:{last, days}`,
  `placement:{level,score,at}`, `pte:{id:score}`, `planDay:number`.
- `window.App` helpers (app.js) — `el(tag, cls, html)`, `esc(s)`, `toast(msg)`,
  `navigate(route)`, `isFree(d)`, `isLocked(d)`, `requireAccess(d)` (returns true
  or shows upgrade + navigates to membership), `playLine(d, i, accent)` (MP3
  with TTS fallback), `playAll(d, accent)`, `speak(text, {lang, gender})`,
  `scoreText(spoken, target)` → `{score, words:[{w, ok}]}`,
  `accent()` (current 'en-GB'|'en-US'), `setAccent(a)`, `showUpgrade(d?)`.

## Router (hash)
`#/home #/books #/book/:bookId #/dialogue/:id #/practice #/practice/:mode
#/placement #/plan #/vocab #/pte #/progress #/membership #/auth`
`App.render(route)` renders into `#view`. Unknown routes → home.

## Practice module (js/practice.js — built by a separate worker)
Must define `window.Practice = { MODES:[{id,titleEn,titleAr,skill,desc,icon}],
renderHub(el), renderMode(el, modeId), renderPlacement(el), renderVocab(el),
renderPTE(el), renderChallenge(el) }`. Rules:
- Use only `KALIMA`, `Auth`, `Store`, `App` helpers and the CSS classes below.
- Drills draw from **free dialogues only** for non-subscribers (filter
  `d.num <= FREE_PER_SECTION`); full pool for subscribers.
- Record & Compare: use `SpeechRecognition`/`webkitSpeechRecognition` when
  available; otherwise show a clear "not supported in this browser" note and
  fall back to listen+repeat. Score with `App.scoreText`.
- Placement test: 16 questions (listening uses line audio via `App.playLine`;
  reading/grammar/vocab from content). Result → CEFR level (A1/A2/B1/B2/C1),
  saved with `Store.savePlacement`, shown with a per-skill breakdown.
- Vocab: flashcards from all `phrasals` (verb+meaningAr+example) and `idioms`,
  paged 20/page, Familiar/Unfamiliar buttons → `Store.markVocab`.
- PTE view: filter by section/type, run one item at a time; record/playback
  via MediaRecorder + SpeechRecognition where the type needs it; save score
  with `Store.savePTE`.
- Challenge test (`renderChallenge`): a 14-question mixed test drawn from all
  books (MCQ from q1/q3, fill-in-blank from q2/phrasals, one record-and-compare
  line), timed loosely, with a score report (overall + per-skill) saved as a
  placement-style result via `Store.savePlacement('challenge', score)` — keep
  it distinct from the CEFR placement result (store under key `challenge`
  instead: `Store.set('challenge', {score, at})`).
- Never invent payment UI beyond the shared `App.showUpgrade` placeholder.

## CSS classes (css/style.css)
`.btn .btn-gold .btn-ghost .btn-teal .card .grid .grid-books .chip .badge-free
.badge-lock .lock-card .line-row .line-en .line-ar .line-tr .speaker-badge
.quiz-opt .opt-correct .opt-wrong .flash-card .stat-card .nav .nav-link
.hero .section-title .muted .gold .toast .tabs .tab-active .progress-bar
.video-wrap .audio-btn .accent-toggle`
