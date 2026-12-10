# -*- coding: utf-8 -*-
"""Generate data/pte.json: 75 PTE-format practice items (B2-C1) grounded in the
real KALIMA dialogue content (no invented dialogues). Sections mirror the
Muse app's PTE bank: 14 PTE-style task types.

Counts: Read Aloud 10, Repeat Sentence 10, Describe Image 5, Re-tell Lecture 5,
Answer Short Question 10, Summarize Written Text 5, Essay 5,
Fill in the Blanks (Reading & Writing) 10, MCQ Reading 5,
Re-order Paragraphs 5, Fill in the Blanks (Listening) 5 = 75.
"""
import json, os, random, re

SITE = os.path.expanduser("~/workspace/kalima-website")
random.seed(20261210)

content = json.load(open(os.path.join(SITE, "data/content.json"), encoding="utf-8"))
media = json.load(open(os.path.join(SITE, "data/media.json"), encoding="utf-8"))

def lines_of(d):
    return [l for l in d["lines"] if len(l["en"].split()) >= 4]

pool = [d for d in content if len(lines_of(d)) >= 4]
with_audio = [d for d in pool if media[d["id"]]["audio"]]
random.shuffle(pool)
random.shuffle(with_audio)

items = []
n = [0]
def add(section, type_, **kw):
    n[0] += 1
    it = {"id": f"PTE-{n[0]:03d}", "section": section, "type": type_}
    it.update(kw)
    items.append(it)
    return it

# --- Read Aloud (10): a full dialogue line to read aloud ---
for d in pool[:10]:
    ln = max(lines_of(d), key=lambda l: len(l["en"]))
    add("Speaking", "Read Aloud",
        titleEn=f"Read aloud: {d['titleEn']}", titleAr="اقرأ بصوت عالٍ",
        promptEn=ln["en"], promptAr=ln["ar"], dialogueId=d["id"], lineId=ln["id"],
        audio=media[d["id"]]["audio"]["en-GB"][d["lines"].index(ln)] if media[d["id"]]["audio"] else None,
        skill="Speaking & Reading", time="35s prep · 40s answer")

# --- Repeat Sentence (10): listen, then repeat ---
for d in with_audio[10:20]:
    ln = lines_of(d)[1]
    add("Listening", "Repeat Sentence",
        titleEn=f"Repeat the sentence", titleAr="اسمع وكرر الجملة",
        promptEn=ln["en"], promptAr=ln["ar"], dialogueId=d["id"], lineId=ln["id"],
        audio=media[d["id"]]["audio"]["en-GB"][d["lines"].index(ln)],
        skill="Listening & Speaking", time="3s prep · one take")

# --- Describe Image (5): describe the dialogue scene ---
for d in pool[20:25]:
    add("Speaking", "Describe Image",
        titleEn=f"Describe the scene: {d['titleEn']}", titleAr="اوصف الصورة",
        promptEn=f"Look at the scene picture and describe what is happening in 30-40 seconds. Situation: {d['situationEn']}",
        promptAr=d["situationAr"], dialogueId=d["id"],
        skill="Speaking", time="25s prep · 40s answer")

# --- Re-tell Lecture (5): retell the situation in your own words ---
for d in pool[25:30]:
    add("Listening", "Re-tell Lecture",
        titleEn=f"Retell: {d['titleEn']}", titleAr="أعد الحكاية بكلماتك",
        promptEn=f"Listen to the dialogue, then retell the situation in your own words. Situation: {d['situationEn']}",
        promptAr=d["situationAr"], dialogueId=d["id"],
        skill="Listening & Speaking", time="10s prep · 40s answer")

# --- Answer Short Question (10): one-word/short answers about dialogues ---
qs = []
for d in pool[30:45]:
    ln = lines_of(d)[0]
    qs.append((d, ln))
for i, (d, ln) in enumerate(qs[:10]):
    q = [
        (f"Who is speaking in this line: “{ln['en']}”?", ln["speaker"]),
        (f"What is the dialogue “{d['titleEn']}” about?", d["section"]["en"]),
    ][i % 2]
    add("Listening", "Answer Short Question",
        titleEn="Answer in a few words", titleAr="جاوب بكلمة أو كلمتين",
        promptEn=q[0], promptAr="جاوب إجابة قصيرة", dialogueId=d["id"],
        answer=q[1], skill="Listening & Vocabulary", time="10s answer")

# --- Summarize Written Text (5) ---
for d in pool[45:50]:
    text = " ".join(l["en"] for l in d["lines"][:4])
    add("Writing", "Summarize Written Text",
        titleEn=f"Summarize: {d['titleEn']}", titleAr="لخّص الحوار في جملة واحدة",
        promptEn=text, promptAr="اكتب جملة واحدة تلخّص الحوار (10-20 كلمة)",
        dialogueId=d["id"], skill="Writing", time="10 min")

# --- Essay (5): topic-based writing prompts ---
topics = []
for d in pool[50:70]:
    topics.append((d["section"]["en"], d["titleEn"]))
seen = set()
for sec, title in topics:
    if sec in seen:
        continue
    seen.add(sec)
    add("Writing", "Write Essay",
        titleEn=f"Essay: {sec}", titleAr="اكتب مقال قصير",
        promptEn=f"Some people think learning English through real-life dialogues like “{title}” is the best way to become fluent. Others prefer grammar books. Discuss both views and give your opinion (200-300 words).",
        promptAr="اكتب مقال 200-300 كلمة عن الموضوع", skill="Writing", time="20 min")
    if len([i for i in items if i["type"] == "Write Essay"]) >= 5:
        break

# --- Fill in the Blanks, Reading & Writing (10): blank the phrasal verb ---
fib = 0
for d in pool:
    if fib >= 10:
        break
    for p in d["phrasals"]:
        ex = p.get("example", "")
        verb = p["verb"]
        if not ex or verb.lower() not in ex.lower():
            continue
        blanked = re.sub(re.escape(verb), "________", ex, flags=re.I, count=1)
        if blanked == ex:
            continue
        add("Reading", "Fill in the Blanks (R&W)",
            titleEn="Complete the sentence", titleAr="املأ الفراغ بالفعل المناسب",
            promptEn=blanked, promptAr=p.get("meaningAr", ""),
            options=None, answer=verb, dialogueId=d["id"], skill="Reading & Vocabulary")
        fib += 1
        break

# --- MCQ Reading (5): reuse dialogue quiz questions ---
mcq = 0
for d in pool:
    if mcq >= 5:
        break
    q = d.get("q3")
    if not q or not q.get("opts"):
        continue
    add("Reading", "Multiple Choice (Reading)",
        titleEn="Choose the best answer", titleAr="اختار الإجابة الصح",
        promptEn=q["q"], promptAr="", options=list(q["opts"]),
        answer=q["opts"][q["correct"]], dialogueId=d["id"], skill="Reading")
    mcq += 1

# --- Re-order Paragraphs (5): shuffled dialogue lines ---
for d in pool[70:75]:
    ls = [l["en"] for l in d["lines"][:4]]
    order = list(range(len(ls)))
    random.shuffle(order)
    shuffled = [ls[i] for i in order]
    add("Reading", "Re-order Paragraphs",
        titleEn=f"Put the dialogue in order: {d['titleEn']}", titleAr="رتّب أسطر الحوار",
        promptEn="Drag the lines into the correct order.",
        promptAr="رتّب الأسطر بالترتيب الصحيح",
        options=shuffled, answer=ls, dialogueId=d["id"], skill="Reading")

# --- Fill in the Blanks, Listening (5): listen + type the missing word ---
for d in with_audio[20:25]:
    ln = lines_of(d)[2]
    words = ln["en"].split()
    if len(words) < 6:
        continue
    wi = len(words) // 2
    target = re.sub(r"[^A-Za-z']", "", words[wi])
    blanked = " ".join(w if i != wi else "________" for i, w in enumerate(words))
    add("Listening", "Fill in the Blanks (Listening)",
        titleEn="Listen and complete", titleAr="اسمع وكمّل الكلمة الناقصة",
        promptEn=blanked, promptAr=ln["ar"], dialogueId=d["id"], lineId=ln["id"],
        audio=media[d["id"]]["audio"]["en-GB"][d["lines"].index(ln)],
        answer=target, skill="Listening & Writing", time="one listen")

out = os.path.join(SITE, "data/pte.json")
with open(out, "w", encoding="utf-8") as f:
    json.dump(items, f, ensure_ascii=False)
from collections import Counter
print(f"pte.json: {len(items)} items -> {out}")
print(Counter((i["section"], i["type"]) for i in items))
