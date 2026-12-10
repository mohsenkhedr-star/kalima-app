# -*- coding: utf-8 -*-
"""Re-extract Volume 3 (31 dialogues) from the book's CURRENT build sources
(~/workspace/goals/goal/files/volume03/part01: content_part01..07.py UNITS +
dialogues.json / dialogues_part02..07.json) into scripts/content_v3_backup.json
— the file extract_all.py merges into the app's content.json.

Field mapping matches the original v1 extraction (see DATA-PLAN.md):
lines/speakers/titles/situations from dialogues*.json (which carry the
per-line transliteration), enrichment (phrasals, idioms, sentences, q1/q2/q3,
words, expr, tryit) from the UNITS dicts, sections by ID range per the book's
decided structure. Run this BEFORE extract_all.py whenever the Vol 3 book
sources change.
"""
import importlib.util, json, os, re, sys

V3DIR = os.path.expanduser("~/workspace/goals/goal/files/volume03/part01")
APP = os.path.expanduser("~/workspace/kalima-website")  # standalone site (NOT the Muse artifact)

SECTIONS = [
    (1, 5, "Everyday Life", "الحياة اليومية"),
    (6, 10, "Work & Business", "الشغل والأعمال"),
    (11, 15, "Friends & Relationships", "الأصدقاء والعلاقات"),
    (16, 20, "Travel", "السفر"),
    (21, 25, "Aussie Life", "الحياة في أستراليا"),
    (26, 31, "Feelings & Health", "المشاعر والصحة"),
]

def section_of(num):
    for lo, hi, en, ar in SECTIONS:
        if lo <= num <= hi:
            return {"en": en, "ar": ar}
    raise ValueError(num)

def load_py(path, tag):
    spec = importlib.util.spec_from_file_location(tag, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m

def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)

def strip_quotes(s):
    return (s or "").strip().strip("“”\"").strip()

def strip_opt(s):
    return re.sub(r"^[A-C]\.\s*", "", s or "")

def main():
    units = {}       # did -> UNITS row
    verbs = {}       # did -> DIALOGUE_VERBS
    dialogues = {}   # did -> dialogues*.json entry
    for part in range(1, 8):
        m = load_py(os.path.join(V3DIR, f"content_part{part:02d}.py"), f"v3p{part}")
        for did, u in m.UNITS.items():
            units[did] = u
        for did, v in getattr(m, "DIALOGUE_VERBS", {}).items():
            verbs[did] = v
        dj_name = "dialogues.json" if part == 1 else f"dialogues_part{part:02d}.json"
        for e in load_json(os.path.join(V3DIR, dj_name)):
            dialogues[e["id"]] = e

    out = []
    for num, did in enumerate(sorted(units.keys()), start=1):
        u = units[did]
        dj = dialogues[did]
        lines = [{
            "id": l["id"], "speaker": l["speaker"], "speakerAr": l.get("speaker_ar", ""),
            "gender": l.get("gender", "male"), "en": l["en"], "ar": l.get("ar", ""),
            "tr": l.get("tr", ""),
        } for l in dj["lines"]]
        speakers = [{"name": s["name"], "name_ar": s.get("name_ar", ""), "gender": s.get("gender", "male")}
                    for s in dj.get("speakers", [])]
        phrasals = [{"verb": p[0], "meaningAr": p[1], "example": strip_quotes(p[2]) if len(p) > 2 else ""}
                    for p in u.get("phrasals", [])]
        d = {
            "id": did, "num": num, "book": "vol3",
            "section": section_of(num),
            "titleEn": dj.get("title_en") or u.get("title_en", ""),
            "titleAr": dj.get("title_ar") or u.get("title_ar", ""),
            "situationEn": dj.get("situation_en") or u.get("situation_en", ""),
            "situationAr": dj.get("situation_ar") or u.get("situation_ar", ""),
            "speakers": speakers,
            "verbsTaught": list(verbs.get(did) or [p["verb"] for p in phrasals]),
            "lines": lines,
            "phrasals": phrasals,
            "idioms": [{"idiom": x[0], "meaningEn": x[1], "example": strip_quotes(x[2]),
                        "meaningAr": x[3] if len(x) > 3 else ""} for x in u.get("idioms", [])],
            "sentences": [{"en": s[0], "ar": s[1],
                           "gloss": [{"en": g[0], "ar": g[1]} for g in (s[2] if len(s) > 2 else [])]}
                          for s in u.get("sentences", [])],
            "q1": {"promptAr": u["q1_prompt_ar"], "opts": [strip_opt(o) for o in u["q1_opts"]],
                   "correct": u["q1_correct"]},
            "q3": {"q": u["q3_q"], "heading": u["q3_heading"],
                   "opts": [strip_opt(o) for o in u["q3_opts"]], "correct": u["q3_correct"]},
            "q2": {"en": u.get("q2_prompt_en", ""), "ar": u.get("q2_prompt_ar", "")},
            "words": [{"en": w[0], "ar": w[1]} for w in u.get("words", [])],
            "expr": [{"headEn": e[0], "headAr": e[1], "bodyEn": e[2], "bodyAr": e[3],
                      "exEn": e[4] if len(e) > 4 else "", "exAr": e[5] if len(e) > 5 else ""}
                     for e in u.get("expr", [])],
        }
        t = u.get("tryit")
        if t:
            d["tryit"] = {"promptEn": t[0], "promptAr": t[1], "replyEn": t[2], "replyAr": t[3]}
        out.append(d)

    dst = os.path.join(APP, "tools/content_v3_backup.json")
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    print(f"V3 re-extracted: {len(out)} dialogues -> {dst} ({os.path.getsize(dst)//1024} KB)")

if __name__ == "__main__":
    main()
