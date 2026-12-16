// KALIMA website — shared constants (v1).
// Pricing (approved 2026-12-10; free tier raised 25% -> 50% by Mohsen
// 2026-12-13, round 3.19): free = 50% of the dialogues in each book
// (every 2nd dialogue by position within its book — deterministic mixed
// spread, Task P round 3.3); full access = $2.99 USD / MONTH subscription
// (provider undecided, NOT Payhip). Payhip stays only for e-book sales.
window.KALIMA_CONFIG = {
  // Placement email reminders worker (Cloudflare). EMPTY = feature off:
  // no email field is shown and nothing is collected. Set to the deployed
  // worker origin (e.g. "https://kalima-email.xxx.workers.dev") only after
  // the worker + Resend domain verification are live and test-sent.
  EMAIL_REMINDERS_ENDPOINT: "https://kalima-email.mohsen-khedr.workers.dev",
  LIVE_BASE: "https://mohsenkhedr-star.github.io/real-english-in-pictures",
  PAYHIP_STORE: "https://payhip.com/kalimaenglish",
  FREE_EVERY: 2, // every 2nd dialogue per book is free (50%, deterministic spread)
  SUBSCRIPTION: {
    price: 2.99,
    currency: "USD",
    period: "month",
    provider: "stripe",
    paymentLink: "https://buy.stripe.com/dRm8wP1go5oE8h593o2cg00",
  },
  BOOKS: [
    { id: "vol1", num: 1, titleEn: "Volume 1 — Everyday Connections", titleAr: "المجلد الأول — تواصل يومي", payhipPrice: 8.99, blurbEn: "40 chapters of real-life English: greetings, shopping, work, travel and more.", blurbAr: "40 فصل من الإنجليزية الحقيقية: تحيات، تسوق، شغل، سفر والمزيد." },
    { id: "vol2-1", num: 2, titleEn: "Volume 2 · Part 01 — Everyday Connections", titleAr: "المجلد الثاني · الجزء الأول", payhipPrice: 7.99, blurbEn: "Everyday situations with phrasal verbs, idioms and model sentences.", blurbAr: "مواقف يومية بالأفعال المركبة والتعابير والجمل النموذجية." },
    { id: "vol2-2", num: 3, titleEn: "Volume 2 · Part 02 — Travel & Daily Life", titleAr: "المجلد الثاني · الجزء الثاني", payhipPrice: 6.99, blurbEn: "Airports, hotels, restaurants and daily life in English.", blurbAr: "مطارات وفنادق ومطاعم وحياة يومية بالإنجليزية." },
    { id: "vol2-3", num: 4, titleEn: "Volume 2 · Part 03 — Work & People", titleAr: "المجلد الثاني · الجزء الثالث", payhipPrice: 7.99, blurbEn: "Work, meetings, phone calls and talking with people.", blurbAr: "شغل واجتماعات ومكالمات وكلام مع الناس." },
    { id: "vol2-4", num: 5, titleEn: "Volume 2 · Part 04 — Feelings & Relationships", titleAr: "المجلد الثاني · الجزء الرابع", payhipPrice: 6.99, blurbEn: "Feelings, friendships, family and relationships.", blurbAr: "مشاعر وصداقة وعائلة وعلاقات." },
    { id: "vol2-5", num: 6, titleEn: "Volume 2 · Part 05 — Health & Services", titleAr: "المجلد الثاني · الجزء الخامس", payhipPrice: 6.99, blurbEn: "Doctors, appointments, services and asking for help.", blurbAr: "دكاترة ومواعيد وخدمات وطلب المساعدة." },
    { id: "vol2-6", num: 7, titleEn: "Volume 2 · Part 06 — Business & Advanced", titleAr: "المجلد الثاني · الجزء السادس", payhipPrice: 6.99, blurbEn: "Business English, negotiations and advanced situations.", blurbAr: "إنجليزية الأعمال والتفاوض ومواقف متقدمة." },
    { id: "vol3", num: 8, titleEn: "Volume 3 — Phrasal Verbs in Real Life", titleAr: "المجلد الثالث — الأفعال المركبة في الحياة اليومية", payhipPrice: 6.99, blurbEn: "31 dialogues, 120 phrasal verbs the way native speakers really use them.", blurbAr: "31 حوار و120 فعل مركب زي ما المتحدثين الأصليين بيستخدموهم فعلاً." },
  ],
};
