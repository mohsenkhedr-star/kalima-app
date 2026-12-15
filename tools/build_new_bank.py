#!/usr/bin/env python3
"""Append new-section question types to data/pte.json (idempotent).

Sources: training6.json (dictation/correct/order-dialogue/guess/phone/
challenge60), ai-chat.json, silent-videos.json, idioms-extra.json,
collocations.json. Items carry category + cefr + difficulty tags.
"""
import json, random, re

random.seed(20261216)
D = "data/"
pte = [q for q in json.load(open(D + "pte.json")) if not q["id"].startswith("NEW-")]
t = json.load(open(D + "training6.json"))
ai = json.load(open(D + "ai-chat.json"))["scenarios"]
sv = json.load(open(D + "silent-videos.json"))
idioms = json.load(open(D + "idioms-extra.json"))
colls = json.load(open(D + "collocations.json"))

def diff(cefr):
    return "easy" if cefr in ("A1", "A2", "B1") else ("medium" if cefr == "B2" else "hard")

out = []
def add(cat, section, typ, title_en, title_ar, cefr, **kw):
    n = sum(1 for q in out if q["category"] == cat) + 1
    q = {"id": f"NEW-{cat}-{n:03d}", "category": cat, "section": section,
         "type": typ, "titleEn": title_en, "titleAr": title_ar,
         "cefr": cefr, "difficulty": diff(cefr), "skill": section}
    q.update(kw)
    out.append(q)

for x in t["dictation"]:
    add("dictation", "Listening", "Dictation", "Dictation: listen and write",
        "اسمع واكتب", x["level"], promptEn="Listen and write the sentence you hear.",
        promptAr="استمع واكتب الجملة التي تسمعها.", audioText=x["en"],
        answer=x["en"], meaningAr=x["ar"], time="1 دقيقة")
for x in t["correct"]:
    add("correct-sentence", "Writing", "Correct the Sentence",
        "Correct the sentence", "صحّح الجملة", x["level"],
        promptEn=x["wrong"], promptAr="صحّح الخطأ في هذه الجملة.",
        answer=x["answers"][0], accept=x["answers"], explainAr=x["ruleAr"], time="1 دقيقة")
for x in t["dialogues"]:
    add("order-dialogue", "Reading", "Order the Dialogue",
        f"Order the dialogue: {x['titleEn']}", "رتّب الحوار: " + x["titleAr"],
        x["level"], promptEn="Put the dialogue lines in the correct order.",
        promptAr="رتّب أسطر الحوار بالترتيب الصحيح.",
        options=x["lines"], answer=x["lines"], time="2 دقيقة")
for x in t["context"]:
    add("guess-word", "Reading", "Guess the Word from Context",
        f"Guess the word: {x['word']}", "خمّن الكلمة من السياق", x["level"],
        promptEn=x["passage"].replace("**", ""),
        promptAr=f"ما معنى كلمة «{x['word']}» في هذا السياق؟",
        options=x["options"], answer=x["options"][x["answer"]],
        explainAr=x["explainAr"], time="1 دقيقة")

def turn_item(cat, section, typ, title_en, title_ar, sc):
    turns = sc["turns"]
    kws = [g[0] for g in turns[0]["groups"]]
    add(cat, section, typ, f"{title_en}: {sc['titleEn']}",
        title_ar + ": " + sc["titleAr"], sc["level"],
        promptEn=turns[0]["say"], promptAr=turns[0]["promptAr"],
        character=sc.get("character", ""), keywords=kws, keywordGroups=turns[0]["groups"],
        model=turns[0]["model"], turns=turns, time="2 دقيقة")

for sc in t["scenarios"]:
    turn_item("phone-call", "Speaking", "Phone Call Role-Play",
              "Phone call", "مكالمة تليفونية مع شخصية", sc)
for sc in ai:
    turn_item("ai-chat", "Speaking", "AI Chat & Correction",
              "AI chat", "دردشة وتصحيح مع مساعد ذكي", sc)
for x in sv:
    add("silent-video", "Speaking", "Describe the Situation (Silent Video)",
        "Describe the situation", "صِف الموقف", x["level"],
        promptEn="Describe the situation that you have seen in the video.",
        promptAr="صِف الموقف الذي شاهدته في الفيديو الصامت.",
        video=x["url"], videoUrls=x.get("urls", [x["url"]]), poster=x.get("poster", ""),
        keywords=[g[0] for g in x["keywords"]], keywordGroups=x["keywords"],
        model=x["model"], modelAr=x.get("modelAr", ""), time="1 دقيقة")
for x in t["topics"]:
    add("challenge60", "Speaking", "60-Second Challenge",
        f"60-second challenge: {x['topicEn']}", "تحدي 60 ثانية", x["level"],
        promptEn=x["topicEn"], promptAr=x["topicAr"] + " — " + x["ideasAr"],
        keywords=[g[0] for g in x["keywords"]], keywordGroups=x["keywords"], time="1 دقيقة")

# Idiom meaning MCQ (Arabic meanings, unambiguous distractors)
meanings = list({x["meaningAr"] for x in idioms if x.get("meaningAr")})
for x in idioms[:150]:
    if not x.get("meaningAr"):
        continue
    pool = [m for m in meanings if m != x["meaningAr"]]
    opts = [x["meaningAr"]] + random.sample(pool, 3)
    random.shuffle(opts)
    add("idiom", "Reading", "Idiom Meaning", f"Idiom: {x['idiom']}",
        "معنى التعبير الاصطلاحي", "B2",
        promptEn=f"What does “{x['idiom']}” mean? Example: {x.get('example','')}",
        promptAr=f"ما معنى التعبير «{x['idiom']}»؟",
        options=opts, answer=x["meaningAr"], time="1 دقيقة")
# Collocation fill-in-blank MCQ (same-cat distractors)
by_cat = {}
for c in colls:
    by_cat.setdefault(c["cat"], []).append(c)
made = 0
for c in colls:
    if made >= 150:
        break
    ex = c.get("example", "")
    if c["phrase"].lower() not in ex.lower():
        continue
    peers = [p["phrase"] for p in by_cat[c["cat"]] if p["phrase"] != c["phrase"]]
    if len(peers) < 3:
        continue
    opts = [c["phrase"]] + random.sample(peers, 3)
    random.shuffle(opts)
    shown = re.sub(re.escape(c["phrase"]), "________", ex, flags=re.I)
    add("collocation", "Reading", "Collocation",
        f"Collocation: {c['phrase']}", "التركيب الثابت", "B2",
        promptEn=shown, promptAr="اختر التركيب الثابت الصحيح لإكمال الجملة.",
        options=opts, answer=c["phrase"], meaningAr=c["meaningAr"], time="1 دقيقة")
    made += 1

pte.extend(out)
json.dump(pte, open(D + "pte.json", "w"), ensure_ascii=False)
import collections
print("total", len(pte))
print(collections.Counter(q["type"] for q in out))
