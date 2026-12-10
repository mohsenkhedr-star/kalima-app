# KALIMA Website — standalone public site (v1)

Interactive English-learning website for Arabic speakers, built from the
KALIMA e-books (8 books, 229 dialogues). Static files only — deployable to
GitHub Pages. User accounts + progress via Firebase Auth + Firestore (free
Spark plan); until Firebase is configured the site runs in clearly-labelled
**demo mode** (accounts + progress in the browser only).

## Pricing (approved 2026-12-10)
- **Free:** first **3 dialogues in each section** (per book → 24 free dialogues).
- **Full access: $4.99 USD / month subscription** — NOT one-time, NOT Payhip.
- **Payment provider UNDECIDED** (e.g. Stripe). v1 has NO checkout: the
  Subscribe button records local interest only. Plug-in point:
  `js/config.js` → `SUBSCRIPTION.provider` + the `#btn-sub` / `#btn-subscribe`
  handlers in `js/app.js`.
- **Payhip stays only for e-book sales** (`payhip.com/kalimaenglish`):
  Vol 1 $8.99, Parts $6.99–$7.99, Complete Collection $24.99.

## Structure
```
index.html            SPA shell (hash router)
css/style.css         KALIMA gold/teal, RTL-first
js/
  config.js           books, FREE_PER_SECTION=3, subscription, Payhip links
  firebase-config.js  PLACEHOLDER config — paste real Firebase config here
  auth.js             Firebase Auth (email/password) + demo-mode fallback
  store.js            progress: Firestore when configured, else localStorage
  app.js              router, dialogue player, books, home, progress,
                      membership, auth, 30-day plan views
  practice.js         14 practice modes, placement test, vocab, PTE bank,
                      challenge test
data/
  content.json        229 dialogues (EN/AR/transliteration, quizzes, vocab)
  media.json          live audio/video URL candidates per dialogue
  pte.json            75 PTE-format items (grounded in book content)
  plan.json           30-day study plan
assets/scenes/        229 small scene thumbnails (480px, ~6.8 MB total)
tools/                data builders (run again after book corrections):
  extract_v3.py, extract_all.py   dialogue data from the book sources
  build_media.py, build_scenes.py, build_pte.py, build_plan.py
DATA-CONTRACT.md      data shapes + module contract
```

## Media
Audio/video are **linked** from the live book site
`https://mohsenkhedr-star.github.io/real-english-in-pictures/` (no large
binaries copied). The player tries video candidates in order and falls back
to the scene thumbnail; audio falls back to device text-to-speech when no
human recording exists (see Known gaps).

## Run locally
```sh
cd ~/workspace/kalima-website
python3 -m http.server 8000
# open http://localhost:8000/
```
Do NOT open `index.html` via `file://` — `fetch()` of the JSON data requires
http(s). Check JS syntax: `node --check js/*.js`.

## Deploy to GitHub Pages (manual — not done by the builder)
1. Create a repo (e.g. `kalima-website`) and push this folder's contents to
   `main` (or copy into the existing `real-english-in-pictures` repo as a
   subfolder — note the data URLs are absolute to the live site, so either
   works).
2. Repo Settings → Pages → Source: Deploy from branch `main`, folder `/ (root)`.
3. Site appears at `https://<user>.github.io/kalima-website/`.
4. Custom domain later (needs Mohsen's approval of the exact cost first).

## Firebase setup (needs Mohsen's Google account)
1. https://console.firebase.google.com → create project (Spark plan, free).
2. Authentication → Sign-in method → enable **Email/Password**.
3. Firestore Database → create (production mode, region near AU).
4. Project settings → Your apps → Web app → copy config into
   `js/firebase-config.js` (replace the TODO values).
5. Firestore rules (starter — tighten before launch):
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid}/{document=**} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```

## Known gaps (v1)
- **No payment provider / unlock flow** — subscribe button is a placeholder.
- **01-01..01-08 have no human audio live** — player uses device TTS for them.
- **Vol 1 chapters 7, 8, 9, 10, 11, 12, 30 have no chapter video** — player
  falls back to the scene thumbnail.
- Part 04 dialogues have no extracted phrasal verbs (0 in data); Part 03 has
  no transliteration; several books lack q1 — drills skip dialogues that lack
  the needed data.
- Volume 3 videos are interim Ken Burns pans except V3-01–V3-08 (real Flow
  clips); Flow batch 3 (V3-09+) is a separate workstream.
- Demo mode: progress is per-browser only until Firebase is configured.
- No admin dashboard, no community/Circle, no teacher mode (design-doc
  items, not built in v1).

## Rebuilding data after book corrections
```sh
cd tools
python3 extract_v3.py && python3 extract_all.py   # content.json
python3 build_media.py                             # media.json
python3 build_scenes.py                            # scene thumbnails
python3 build_pte.py && python3 build_plan.py      # pte.json, plan.json
```
These scripts only READ the book sources under `~/workspace/goals/goal/` and
write into this folder. They never touch the live GitHub repo or the Muse
artifact.
