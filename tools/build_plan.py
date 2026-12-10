# -*- coding: utf-8 -*-
"""Generate data/plan.json: a 30-day study plan grounded in the real books.
Day 1: placement diagnostic. Days 7/14/21: review + mini-test. Day 30: final
challenge + certificate. Other days: 2 dialogues + 2 practice tasks, cycling
through the 8 books by topic so the plan touches every book.
"""
import json, os

SITE = os.path.expanduser("~/workspace/kalima-website")
content = json.load(open(os.path.join(SITE, "data/content.json"), encoding="utf-8"))

by_book = {}
for d in content:
    by_book.setdefault(d["book"], []).append(d)

BOOK_ORDER = ["vol1", "vol2-1", "vol2-2", "vol2-3", "vol2-4", "vol2-5", "vol2-6", "vol3"]
BOOK_AR = {
    "vol1": "المجلد الأول", "vol2-1": "الجزء الأول", "vol2-2": "الجزء الثاني",
    "vol2-3": "الجزء الثالث", "vol2-4": "الجزء الرابع", "vol2-5": "الجزء الخامس",
    "vol2-6": "الجزء السادس", "vol3": "المجلد الثالث — الأفعال المركبة",
}

practice_pool = [
    ("Listen & Repeat", "اسمع وكرر"),
    ("Dialogue Quiz", "أسئلة الحوار"),
    ("Fill in the Blank", "املأ الفراغ"),
    ("Record & Compare", "سجّل وقارن"),
    ("Shadow the Scene", "قلّد المشهد"),
    ("Phrasal Verb Drill", "تحدّي الأفعال المركبة"),
    ("Idiom Drill", "تحدّي التعابير"),
    ("Order the Dialogue", "رتّب الحوار"),
]

days = []
learn_days = [d for d in range(1, 31) if d not in (1, 7, 14, 21, 30)]
idx = 0
for day in range(1, 31):
    if day == 1:
        days.append({"day": 1, "kind": "diagnostic", "titleEn": "Placement test — find your level",
                     "titleAr": "اختبار تحديد المستوى", "focusEn": "CEFR placement (A1-C1)",
                     "focusAr": "حدّد مستواك", "dialogues": [], "tasks": ["Placement Test"]})
        continue
    if day in (7, 14, 21):
        days.append({"day": day, "kind": "review", "titleEn": f"Review & mini-test (week {day // 7})",
                     "titleAr": "مراجعة واختبار قصير", "focusEn": "Vocab review + challenge test",
                     "focusAr": "راجع بطاقاتك واختبر نفسك", "dialogues": [], "tasks": ["Vocab Review", "Challenge Test"]})
        continue
    if day == 30:
        days.append({"day": 30, "kind": "final", "titleEn": "Final challenge + certificate",
                     "titleAr": "الاختبار النهائي والشهادة", "focusEn": "Full challenge test",
                     "focusAr": "اختبار شامل", "dialogues": [], "tasks": ["Challenge Test", "Certificate"]})
        continue
    book = BOOK_ORDER[idx % len(BOOK_ORDER)]
    ds = by_book[book]
    pick = [ds[(idx * 2) % len(ds)], ds[(idx * 2 + 1) % len(ds)]]
    t1 = practice_pool[(idx * 2) % len(practice_pool)]
    t2 = practice_pool[(idx * 2 + 1) % len(practice_pool)]
    days.append({
        "day": day, "kind": "learn",
        "titleEn": f"{pick[0]['section']['en']} · {BOOK_AR[book]}",
        "titleAr": f"{pick[0]['section']['ar']} · {BOOK_AR[book]}",
        "focusEn": pick[0]["section"]["en"], "focusAr": pick[0]["section"]["ar"],
        "dialogues": [p["id"] for p in pick],
        "tasks": [t1[0], t2[0]],
    })
    idx += 1

out = os.path.join(SITE, "data/plan.json")
with open(out, "w", encoding="utf-8") as f:
    json.dump(days, f, ensure_ascii=False)
print(f"plan.json: {len(days)} days -> {out}")
print("kinds:", {k: sum(1 for d in days if d['kind'] == k) for k in ('diagnostic', 'review', 'final', 'learn')})
