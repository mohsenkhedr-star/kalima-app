# -*- coding: utf-8 -*-
"""Extract ALL KALIMA books (Vol 1, Vol 2 parts 1-6) into the app's content.json,
merging with the existing Volume 3 entries. Sources are Mohsen's own book build
directories (see DATA-PLAN.md). Companion HTML pages (hidden_files/repo) are the
base for dialogue lines (speaker names, gender, EN/AR text, topic, title);
per-book content files add transliteration, sentences, phrasals, idioms,
questions, words, expressions and try-it prompts where the book has them.
"""
import importlib.util, json, os, re, sys, html as ihtml

GOAL = os.path.expanduser("~/workspace/goals/goal")
REPO = os.path.join(GOAL, "hidden_files/repo")
APP = os.path.expanduser("~/workspace/kalima-website")  # standalone site (NOT the Muse artifact)

def load_py(path, tag):
    spec = importlib.util.spec_from_file_location(tag, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m

def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)

# ---------------- companion page parser ----------------

LINE_RE = re.compile(
    r'<li class="dialogue-line" id="([^"]+)" data-speaker="[^"]*" data-voice-gender="([^"]*)">'
    r'\s*<p class="speaker">(.*?)</p>'
    r'\s*<p class="english">(.*?)</p>'
    r'\s*<p class="translation"[^>]*>(.*?)</p>', re.S)

def clean(s):
    s = re.sub(r"<[^>]+>", "", s or "")
    return ihtml.unescape(s).strip()

def parse_page(path):
    with open(path, encoding="utf-8") as f:
        h = f.read()
    m = re.search(r'<div class="chapter bilingual">\s*<span>(.*?)</span>\s*<span[^>]*>(.*?)</span>', h, re.S)
    topic_en = clean(m.group(1)) if m else ""
    topic_ar = clean(m.group(2)) if m else ""
    topic_en = re.sub(r"^\S+\s*·\s*", "", topic_en)
    t = re.search(r"<h1>(.*?)</h1>", h, re.S)
    title_en = clean(t.group(1)) if t else ""
    st = re.search(r'<div class="page-title">.*?<p lang="ar" dir="rtl">(.*?)</p>', h, re.S)
    title_ar = clean(st.group(1)) if st else ""
    lines = []
    for lm in LINE_RE.finditer(h):
        lid, gender, spk_html, en, ar = lm.groups()
        spk_en = clean(spk_html.split("<span")[0])
        am = re.search(r'<span lang="ar"[^>]*>(.*?)</span>', spk_html, re.S)
        spk_ar = clean(am.group(1)) if am else ""
        lines.append({
            "id": lid, "speaker": spk_en, "speakerAr": spk_ar,
            "gender": gender or "male", "en": clean(en), "ar": clean(ar), "tr": "",
        })
    speakers = []
    seen = set()
    for l in lines:
        if l["speaker"] not in seen:
            seen.add(l["speaker"])
            speakers.append({"name": l["speaker"], "name_ar": l["speakerAr"], "gender": l["gender"]})
    return {"topic_en": topic_en, "topic_ar": topic_ar, "title_en": title_en,
            "title_ar": title_ar, "lines": lines, "speakers": speakers}

def strip_quotes(s):
    return (s or "").strip().strip("“”\"").strip()

def gloss_pairs(pairs):
    out = []
    for p in pairs or []:
        if isinstance(p, dict) and "en" in p:
            out.append({"en": str(p.get("en", "")), "ar": str(p.get("ar", ""))})
        elif isinstance(p, (list, tuple)) and len(p) >= 2:
            out.append({"en": str(p[0]), "ar": str(p[1])})
    return out

REPORT = []
def note(msg):
    REPORT.append(msg)
    print(msg)

DIALOGUES = []
def add_dialogue(**kw):
    base = {
        "id": "", "num": 0, "book": "", "section": {"en": "", "ar": ""},
        "titleEn": "", "titleAr": "", "situationEn": "", "situationAr": "",
        "speakers": [], "verbsTaught": [], "lines": [], "phrasals": [],
        "idioms": [], "sentences": [], "words": [], "expr": [],
    }
    base.update(kw)
    DIALOGUES.append(base)

# ---------------- Volume 2 Part 01 ----------------

def p1_pdf_situations():
    """Situation lines (EN) for Part 01 units, from the book PDF text layer."""
    import subprocess
    pdf = os.path.join(GOAL, "hidden_files/vol2/part01/work.pdf")
    try:
        txt = subprocess.run(["pdftotext", pdf, "-"], capture_output=True, text=True, timeout=120).stdout
    except Exception:
        return {}
    out = {}
    parts = re.split(r"PART 01 / (01-0\d) / PICTURE THE SITUATION", txt)
    for i in range(1, len(parts) - 1, 2):
        did, body = parts[i], parts[i + 1]
        lines = [l.strip() for l in body.splitlines() if l.strip()]
        # after the topic EN line and the (garbled) topic AR line comes the situation EN
        for j, l in enumerate(lines[:8]):
            if re.fullmatch(r"[A-Z][A-Za-z ,:'’\-]+\.", l) and len(l) > 25 and "REAL ENGLISH" not in l:
                out[did] = l
                break
    return out

def book_vol2_part01():
    m = load_py(os.path.join(GOAL, "files/enhanced-vol2/part01/content.py"), "p1")
    book = "vol2-1"
    sits = p1_pdf_situations()
    num = 0
    # original dialogues 01-01..01-08: lines from the book's MAIN data
    # (their companion pages use an older template without names; the book
    # itself labels them Speaker A / Speaker B).
    for did in sorted(m.MAIN.keys()):
        num += 1
        pair_id = f"01-{int(did.split('-')[1]) + 8:02d}"
        page = parse_page(os.path.join(REPO, f"{pair_id}.html"))
        topic_en, topic_ar = page["topic_en"], page["topic_ar"]
        lines = []
        for i, row in enumerate(m.MAIN[did]):
            letter, en, ar, tr = row[0], row[1], row[2], row[3] if len(row) > 3 else ""
            lines.append({
                "id": f"{did}-S{i + 1:02d}",
                "speaker": f"Speaker {letter}",
                "speakerAr": "المتحدث أ" if letter == "A" else "المتحدث ب",
                "gender": "female" if letter == "A" else "male",
                "en": en, "ar": ar, "tr": tr,
            })
        speakers = [
            {"name": "Speaker A", "name_ar": "المتحدث أ", "gender": "female"},
            {"name": "Speaker B", "name_ar": "المتحدث ب", "gender": "male"},
        ]
        phrasals = [{"verb": p[0], "meaningAr": p[1], "example": strip_quotes(p[3])}
                    for p in m.PHRASALS.get(did, [])]
        idioms = [{"idiom": x[0], "meaningEn": x[1], "example": strip_quotes(x[2]), "meaningAr": x[3]}
                  for x in m.IDIOMS.get(did, [])]
        sentences = [{"en": s[0], "ar": s[1], "gloss": gloss_pairs(s[3])}
                     for s in m.SENT.get(did, [])]
        q1raw = m.Q1.get(did)
        q3raw = m.Q3.get(did)
        words = []
        for pair in m.WORDS.get(did, []):
            words.extend(gloss_pairs(pair))
        expr = []
        te = m.THIRD_EXPR.get(did)
        if te:
            expr.append({"headEn": te[0], "headAr": te[1], "bodyEn": te[3], "bodyAr": te[4],
                         "exEn": te[5], "exAr": te[6]})
        d = dict(
            id=did, num=num, book=book,
            section={"en": topic_en, "ar": topic_ar},
            titleEn=topic_en, titleAr=topic_ar,
            situationEn=sits.get(did, topic_en), situationAr=topic_ar,
            speakers=speakers,
            verbsTaught=[p["verb"] for p in phrasals], lines=lines,
            phrasals=phrasals, idioms=idioms, sentences=sentences, words=words, expr=expr,
        )
        if q1raw:
            d["q1"] = {"promptAr": q1raw[0], "opts": [re.sub(r"^[A-C]\.\s*", "", o) for o in q1raw[1]], "correct": q1raw[2]}
        if q3raw:
            d["q3"] = {"q": q3raw[0], "heading": "Choose the best reply", "opts": [re.sub(r"^[A-C]\.\s*", "", o) for o in q3raw[1]], "correct": q3raw[2]}
        if did in m.Q2:
            d["q2"] = {"en": m.MIO_EN.get(did, ""), "ar": m.Q2[did]}
        add_dialogue(**d)
    # new dialogues 01-09..01-16
    for did in sorted(m.NEW_EN.keys()):
        num += 1
        page = parse_page(os.path.join(REPO, f"{did}.html"))
        lines = page["lines"]
        trs = m.NEW_TR.get(did, [])
        for i, l in enumerate(lines):
            if i < len(trs):
                l["tr"] = trs[i]
        d = dict(
            id=did, num=num, book=book,
            section={"en": page["topic_en"], "ar": page["topic_ar"]},
            titleEn=page["title_en"], titleAr=page["title_ar"], situationEn=page["topic_en"],
            situationAr=page["topic_ar"], speakers=page["speakers"],
            verbsTaught=[], lines=lines, phrasals=[], idioms=[], sentences=[],
            words=[], expr=[])
        hn = m.HTML_NEW.get(did)
        if hn:
            d["q1"] = {"promptAr": hn[1], "opts": [re.sub(r"^[A-C]\.\s*", "", o) for o in hn[2]], "correct": hn[3]}
            d["q3"] = {"q": hn[4], "heading": "Choose the best answer", "opts": [re.sub(r"^[A-C]\.\s*", "", o) for o in hn[5]], "correct": hn[6]}
            d["q2"] = {"en": hn[7], "ar": hn[8]}
        add_dialogue(**d)
    note(f"P1: {num} dialogues")

# ---------------- Volume 2 Part 02 ----------------

def book_vol2_part02():
    book = "vol2-2"
    hd = load_json(os.path.join(GOAL, "hidden_files/vol2/part02/html_dialogues.json"))
    tr_map = load_json(os.path.join(GOAL, "hidden_files/vol2/part02/translit_part02.json"))
    m = load_py(os.path.join(GOAL, "hidden_files/vol2/part02/content_part02.py"), "p2")
    titles = {}
    dj = load_json(os.path.join(REPO, "part02/dialogues.json"))
    for e in dj:
        titles[e["id"]] = (e.get("title_en", ""), e.get("title_ar", ""))
    num = 0
    for did in sorted(hd.keys()):
        num += 1
        page = parse_page(os.path.join(REPO, f"{did}.html"))
        lines = page["lines"]
        trs = tr_map.get(f"main:{did}", [])
        # Enhanced-edition lines: UNITS main carries all 6 lines for 02-02..02-09
        u_pre = m.UNITS.get(did)
        if u_pre and len(u_pre.get("main", [])) == 6 and len(lines) == 4:
            spk = {}
            for l in lines:
                spk.setdefault(l["speaker"], l)
            ordered = list(dict.fromkeys(l["speaker"] for l in lines))
            built = []
            for i, row in enumerate(u_pre["main"]):
                letter, en, ar = row[0], row[1], row[2]
                ref = lines[i] if i < len(lines) else None
                if ref is None:
                    ref = spk.get(ordered[0] if letter == "A" else ordered[-1], lines[0])
                built.append({"id": f"{did}-S{i + 1:02d}", "speaker": ref["speaker"],
                              "speakerAr": ref["speakerAr"], "gender": ref["gender"],
                              "en": en, "ar": ar, "tr": trs[i] if i < len(trs) else ""})
            lines = built
        elif did == "02-01" and len(lines) == 4:
            # Lines 5-6 as printed in the Part 02 enhanced PDF (page 006).
            extra = [
                ("Lovely, thanks. Could you let me know if the flight is on time?",
                 "رائع، شكرًا. هل يمكنك إخباري إن كانت الرحلة في موعدها؟"),
                ("It certainly is. You’re all set — just keep an eye on the departures board.",
                 "بالتأكيد. تم تسجيل سفرك — فقط تابعي لوحة المغادرة."),
            ]
            for j, (en, ar) in enumerate(extra):
                ref = lines[0] if j == 0 else lines[1]
                lines.append({"id": f"{did}-S{5 + j:02d}", "speaker": ref["speaker"],
                              "speakerAr": ref["speakerAr"], "gender": ref["gender"],
                              "en": en, "ar": ar, "tr": trs[4 + j] if len(trs) > 4 + j else ""})
        else:
            for i, l in enumerate(lines):
                if i < len(trs):
                    l["tr"] = trs[i]
        d = dict(
            id=did, num=num, book=book,
            section={"en": page["topic_en"], "ar": page["topic_ar"]},
            titleEn=titles.get(did, (page["title_en"], ""))[0] or page["title_en"],
            titleAr=titles.get(did, ("", ""))[1],
            situationEn=page["topic_en"], situationAr=page["topic_ar"],
            speakers=page["speakers"], verbsTaught=[], lines=lines,
            phrasals=[], idioms=[], sentences=[], words=[], expr=[])
        u = m.UNITS.get(did)
        if u:
            d["phrasals"] = [{"verb": p[0], "meaningAr": p[1], "example": strip_quotes(p[2]) if len(p) > 2 else ""}
                             for p in u.get("phrasals", [])]
            d["idioms"] = [{"idiom": x[0], "meaningEn": x[1], "example": strip_quotes(x[2]), "meaningAr": x[3]}
                           for x in u.get("idioms", [])]
            d["sentences"] = [{"en": s[0], "ar": s[1], "gloss": gloss_pairs(s[2])}
                              for s in u.get("sentences", [])]
            d["verbsTaught"] = [p["verb"] for p in d["phrasals"]]
            d["q1"] = {"promptAr": u["q1_prompt_ar"], "opts": list(u["q1_opts"]), "correct": u["q1_correct"]}
            d["q3"] = {"q": u["q3_q"], "heading": u["q3_heading"], "opts": list(u["q3_opts"]), "correct": u["q3_correct"]}
            d["q2"] = {"en": "", "ar": u["q2_prompt_ar"]}
            d["words"] = gloss_pairs(u.get("words", []))
            expr = [[*e] for e in u.get("expr", [])]
            if u.get("third"):
                expr.append(list(u["third"]))
            d["expr"] = [{"headEn": e[0], "headAr": e[1], "bodyEn": e[2], "bodyAr": e[3],
                          "exEn": e[4] if len(e) > 4 else "", "exAr": e[5] if len(e) > 5 else ""}
                         for e in expr]
            t = u.get("tryit")
            if t:
                d["tryit"] = {"promptEn": t[0], "promptAr": t[1], "replyEn": t[2], "replyAr": t[3]}
        if did == "02-01":
            # Idioms in Focus box as printed in the Part 02 enhanced PDF.
            d["idioms"] = [
                {"idiom": "check in", "meaningEn": "register for your flight", "example": "Could I check in for my flight?", "meaningAr": "يسجّل السفر"},
                {"idiom": "all set", "meaningEn": "ready; everything is done", "example": "You’re all set.", "meaningAr": "جاهز تمامًا"},
                {"idiom": "look into", "meaningEn": "find out about; investigate", "example": "Let me look into what’s available.", "meaningAr": "يبحث في / يتحقق من"},
                {"idiom": "keep an eye on", "meaningEn": "watch carefully", "example": "Keep an eye on the departures board.", "meaningAr": "يتابع بانتباه / يراقب"},
            ]
        add_dialogue(**d)
    note(f"P2: {num} dialogues, enriched: {sum(1 for d in DIALOGUES if d['book']==book and d['phrasals'])}")

# ---------------- generic page-only book (fallback enrichment) ----------------

def page_dialogue(did, num, book):
    page = parse_page(os.path.join(REPO, f"{did}.html"))
    return dict(
        id=did, num=num, book=book,
        section={"en": page["topic_en"], "ar": page["topic_ar"]},
        titleEn=page["title_en"], titleAr=page["title_ar"],
        situationEn=page["topic_en"], situationAr=page["topic_ar"],
        speakers=page["speakers"], verbsTaught=[], lines=page["lines"],
        phrasals=[], idioms=[], sentences=[], words=[], expr=[])

# ---------------- Volume 2 Part 03 ----------------

def book_vol2_part03():
    book = "vol2-3"
    parsed = load_json(os.path.join(GOAL, "hidden_files/vol2/part03/parsed.json"))
    m = load_py(os.path.join(GOAL, "files/enhanced-vol2/part03/content.py"), "p3")
    units = {u["id"]: u for u in parsed["units"]}
    num = 0
    ids = [f"03-{i:02d}" for i in range(1, 21)]
    for did in ids:
        num += 1
        d = page_dialogue(did, num, book)
        unit = None
        is_new = False
        if did in units:
            unit = units[did]
        else:
            for u in parsed["units"]:
                if u.get("new_id") == did:
                    unit = u
                    is_new = True
                    break
        if unit:
            if not is_new:
                # enhanced edition: wording upgrades + the 2 added lines (MAIN_NEW)
                ups = m.MAIN_UPGRADES.get(did, {})
                for k, v in ups.items():
                    idx = int(k)
                    if idx < len(d["lines"]) and isinstance(v, (list, tuple)) and len(v) >= 2:
                        d["lines"][idx]["en"] = v[0]
                        d["lines"][idx]["ar"] = v[1]
                added = m.MAIN_NEW.get(did, [])
                if len(d["lines"]) == 4 and added:
                    ordered = list(dict.fromkeys(l["speaker"] for l in d["lines"]))
                    by_letter = {}
                    for l in d["lines"]:
                        by_letter.setdefault(l["speaker"], l)
                    for j, row in enumerate(added):
                        letter = row[0]
                        ref = by_letter.get(ordered[0] if letter == "A" else ordered[-1], d["lines"][0])
                        d["lines"].append({"id": f"{did}-S{5 + j:02d}", "speaker": ref["speaker"],
                                           "speakerAr": ref["speakerAr"], "gender": ref["gender"],
                                           "en": row[1], "ar": row[2], "tr": ""})
                d["situationEn"] = unit.get("sit_en") or d["situationEn"]
                d["situationAr"] = unit.get("sit_ar") or d["situationAr"]
                d["sentences"] = [{"en": s.get("en", ""), "ar": s.get("ar", ""),
                                    "gloss": gloss_pairs([[s.get("focus", ""), s.get("gloss", "")]] if s.get("focus") else [])}
                                   if isinstance(s, dict) else {"en": s[0], "ar": s[1], "gloss": gloss_pairs(s[2] if len(s) > 2 else [])}
                                   for s in unit.get("sentences", [])]
                if unit.get("q1_opts"):
                    d["q1"] = {"promptAr": unit.get("q1_prompt_ar", ""), "opts": list(unit["q1_opts"]), "correct": 0} \
                        if "q1_correct" in unit else None
                    if d["q1"] is None:
                        del d["q1"]
                d["words"] = gloss_pairs(unit.get("words", []))
                d["expr"] = [{"headEn": e.get("head_en", ""), "headAr": e.get("head_ar", ""),
                              "bodyEn": e.get("body_en", ""), "bodyAr": e.get("body_ar", ""),
                              "exEn": e.get("ex_en", ""), "exAr": e.get("ex_ar", "")}
                             for e in unit.get("expressions", []) if isinstance(e, dict)]
                ex = unit.get("your_turn_ex")
                if isinstance(ex, dict) and ex:
                    vals = list(ex.values())
                    if len(vals) >= 2:
                        d["q2"] = {"en": str(vals[0]), "ar": str(vals[1])}
            ph = m.PHRASALS.get(did) or (m.PHRASALS.get(unit["id"]) if not is_new else None)
            if ph:
                d["phrasals"] = [{"verb": p[0], "meaningAr": p[1], "example": strip_quotes(p[2]) if len(p) > 2 else ""}
                                 for p in ph]
                d["verbsTaught"] = [p["verb"] for p in d["phrasals"]]
            idm = m.IDIOMS.get(did) or (m.IDIOMS.get(unit["id"]) if not is_new else None)
            if idm:
                d["idioms"] = [{"idiom": x[0], "meaningEn": x[1], "example": strip_quotes(x[2]), "meaningAr": x[3] if len(x) > 3 else ""}
                               for x in idm]
            q3 = m.Q3.get(did) or (m.Q3.get(unit["id"]) if not is_new else None)
            if q3:
                if isinstance(q3, dict):
                    d["q3"] = {"q": q3.get("q", ""), "heading": q3.get("heading", "Choose the best answer"),
                               "opts": list(q3.get("opts", [])), "correct": q3.get("correct", 0)}
                elif isinstance(q3, (list, tuple)) and len(q3) >= 3:
                    d["q3"] = {"q": q3[0], "heading": "Choose the best answer", "opts": list(q3[1]), "correct": q3[2]}
        add_dialogue(**d)
    note(f"P3: {num} dialogues, enriched: {sum(1 for d in DIALOGUES if d['book']==book and d['phrasals'])}")

# ---------------- Volume 2 Part 04 ----------------

def book_vol2_part04():
    book = "vol2-4"
    raw = load_json(os.path.join(GOAL, "hidden_files/vol2/part04/content_raw.json"))["units"]
    harness = load_json(os.path.join(GOAL, "hidden_files/vol2/part04/expected_harness.json"))
    try_map = harness.get("try", {})
    tr_map = harness.get("tr", {})
    num = 0
    ids = [f"04-{i:02d}" for i in range(1, 17)]
    for did in ids:
        num += 1
        d = page_dialogue(did, num, book)
        unit_id = did if did in raw else None
        u = raw.get(did)
        if u is None:
            # new dialogues 04-09..04-16 live inside their unit's newconv
            for uid, uu in raw.items():
                nc = uu.get("newconv", {})
                if isinstance(nc, dict) and nc.get("id") == did:
                    u = uu
                    unit_id = uid
                    break
        trs = tr_map.get(did, [])
        for i, l in enumerate(d["lines"]):
            if i < len(trs):
                l["tr"] = trs[i]
        if u is not None and unit_id == did:
            d["sentences"] = [{"en": s.get("en", ""), "ar": s.get("ar", ""), "gloss": []}
                              if isinstance(s, dict) else {"en": s[0], "ar": s[1], "gloss": []}
                              for s in u.get("sentences", [])]
            pr = u.get("practice", {})
            if isinstance(pr, dict):
                d["words"] = gloss_pairs(pr.get("words", []))
            t = try_map.get(did)
            if t:
                d["q1"] = {"promptAr": t["q1ar"], "opts": list(t["opts"]), "correct": t["correct"]}
                d["q3"] = {"q": t["q3"], "heading": "Choose the best answer", "opts": list(t["q3opts"]), "correct": t["q3correct"]}
                d["q2"] = {"en": t.get("miyo_en", ""), "ar": t.get("miyo_ar", "")}
        add_dialogue(**d)
    note(f"P4: {num} dialogues, with sentences: {sum(1 for d in DIALOGUES if d['book']==book and d['sentences'])}")

# ---------------- Volume 2 Part 05 ----------------

def book_vol2_part05():
    book = "vol2-5"
    full = load_json(os.path.join(GOAL, "hidden_files/vol2/part05/content05_full.json"))
    num = 0
    for uid in sorted(full.keys()):
        u = full[uid]
        for suffix in ("main", "new"):
            base = int(uid.split("-")[1])
            did = uid if suffix == "main" else f"05-{base + 10:02d}"
            num += 1
            d = page_dialogue(did, num, book)
            # lines from the book's own full data (6 lines, with names + translit)
            src_lines = u.get(suffix, [])
            if len(src_lines) >= 6 and all(isinstance(r, dict) and r.get("en") for r in src_lines):
                d["lines"] = [{
                    "id": r.get("id") or f"{did}-S{i + 1:02d}",
                    "speaker": r.get("name_en") or r.get("label") or r.get("speaker", ""),
                    "speakerAr": r.get("name_ar") or "",
                    "gender": r.get("gender", "male"),
                    "en": r["en"], "ar": r.get("ar", ""), "tr": r.get("tr", ""),
                } for i, r in enumerate(src_lines)]
                seen = {}
                for l in d["lines"]:
                    seen.setdefault(l["speaker"], {"name": l["speaker"], "name_ar": l["speakerAr"], "gender": l["gender"]})
                d["speakers"] = list(seen.values())
            sit = u.get("situation", {})
            if suffix == "main":
                if isinstance(sit, dict):
                    if sit.get("title_en"):
                        d["section"] = {"en": sit["title_en"], "ar": sit.get("title_ar", d["section"]["ar"])}
                    d["situationEn"] = sit.get("sit_en", d["situationEn"])
                    d["situationAr"] = sit.get("sit_ar", sit.get("title_ar", d["situationAr"]))
                d["phrasals"] = [{"verb": p[0], "meaningAr": p[1], "example": strip_quotes(p[2]) if len(p) > 2 else ""}
                                 if isinstance(p, (list, tuple)) else
                                 {"verb": p.get("verb", ""), "meaningAr": p.get("ar", ""), "example": strip_quotes(p.get("example", ""))}
                                 for p in u.get("phrasals", [])]
                d["verbsTaught"] = [p["verb"] for p in d["phrasals"]]
                d["idioms"] = [{"idiom": x[0], "meaningEn": x[1], "example": strip_quotes(x[2]), "meaningAr": x[3] if len(x) > 3 else ""}
                               if isinstance(x, (list, tuple)) else
                               {"idiom": x.get("idiom", ""), "meaningEn": x.get("meaning", x.get("meaning_en", "")), "example": strip_quotes(x.get("example", "")), "meaningAr": x.get("ar", x.get("meaning_ar", ""))}
                               for x in u.get("idioms", [])]
                d["sentences"] = [{"en": s[0], "ar": s[1], "gloss": gloss_pairs(s[2] if len(s) > 2 else [])}
                                  if isinstance(s, (list, tuple)) else
                                  {"en": s.get("en", ""), "ar": s.get("ar", ""), "gloss": gloss_pairs(s.get("notes", s.get("gloss", [])))}
                                  for s in u.get("sentences", [])]
                q3 = u.get("q3")
                if isinstance(q3, dict) and q3.get("options"):
                    opts = [o.get("en", "") if isinstance(o, dict) else str(o) for o in q3["options"]]
                    d["q3"] = {"q": q3.get("question", ""), "heading": "Choose the best reply", "opts": opts, "correct": q3.get("correct", 0)}
                if u.get("q2_ar"):
                    d["q2"] = {"en": "", "ar": u["q2_ar"]}
                d["words"] = gloss_pairs(u.get("words", []))
            add_dialogue(**d)
    note(f"P5: {num} dialogues, enriched: {sum(1 for d in DIALOGUES if d['book']==book and d['phrasals'])}")

# ---------------- Volume 2 Part 06 ----------------

def book_vol2_part06():
    book = "vol2-6"
    m = load_py(os.path.join(GOAL, "files/enhanced-vol2/part06/content.py"), "p6")
    num = 0
    for uid in sorted(m.UNITS.keys()):
        u = m.UNITS[uid]
        base = int(uid.split("-")[1])
        for suffix in ("main", "new"):
            did = uid if suffix == "main" else f"06-{base + 10:02d}"
            num += 1
            d = page_dialogue(did, num, book)
            if suffix == "main":
                # lines from UNITS main (6 lines with transliteration)
                rows = u.get("main", [])
                if len(rows) == 6 and len(d["lines"]) >= 4:
                    ordered = list(dict.fromkeys(l["speaker"] for l in d["lines"]))
                    by_letter = {}
                    for l in d["lines"]:
                        by_letter.setdefault(l["speaker"], l)
                    built = []
                    for i, row in enumerate(rows):
                        letter, en, ar = row[0], row[1], row[2]
                        tr = row[3] if len(row) > 3 else ""
                        ref = d["lines"][i] if i < len(d["lines"]) else by_letter.get(
                            ordered[0] if letter == "A" else ordered[-1], d["lines"][0])
                        built.append({"id": f"{did}-S{i + 1:02d}", "speaker": ref["speaker"],
                                      "speakerAr": ref["speakerAr"], "gender": ref["gender"],
                                      "en": en, "ar": ar, "tr": tr})
                    d["lines"] = built
                d["phrasals"] = [{"verb": p[0], "meaningAr": p[1], "example": strip_quotes(p[3]) if len(p) > 3 else ""}
                                 if isinstance(p, (list, tuple)) else
                                 {"verb": p.get("verb", ""), "meaningAr": p.get("ar", ""), "example": p.get("example", "")}
                                 for p in u.get("phrasals", [])]
                d["verbsTaught"] = [p["verb"] for p in d["phrasals"]]
                d["idioms"] = [{"idiom": x[0], "meaningEn": x[1], "example": strip_quotes(x[2]), "meaningAr": x[3] if len(x) > 3 else ""}
                              if isinstance(x, (list, tuple)) else
                              {"idiom": x.get("idiom", ""), "meaningEn": x.get("meaning_en", ""), "example": x.get("example", ""), "meaningAr": x.get("ar", "")}
                              for x in u.get("idioms", [])]
                d["sentences"] = [{"en": s[0], "ar": s[1], "gloss": gloss_pairs(s[3] if len(s) > 3 else [])}
                                  if isinstance(s, (list, tuple)) else
                                  {"en": s.get("en", ""), "ar": s.get("ar", ""), "gloss": gloss_pairs(s.get("gloss", []))}
                                  for s in u.get("sentences", [])]
                q3 = u.get("q3")
                if isinstance(q3, dict) and q3.get("opts"):
                    correct = m.Q1_CORRECT.get(uid, q3.get("correct", 0)) if False else q3.get("correct", 0)
                    d["q3"] = {"q": q3.get("q", ""), "heading": q3.get("heading", "Choose the best answer"), "opts": list(q3["opts"]), "correct": correct}
                elif isinstance(q3, (list, tuple)) and len(q3) >= 3:
                    d["q3"] = {"q": q3[0], "heading": "Choose the best answer", "opts": list(q3[1]), "correct": q3[2]}
                d["words"] = gloss_pairs(u.get("words", []))
                expr = u.get("expr", [])
                d["expr"] = [{"headEn": e[0], "headAr": e[1], "bodyEn": e[2], "bodyAr": e[3],
                              "exEn": e[4] if len(e) > 4 else "", "exAr": e[5] if len(e) > 5 else ""}
                             for e in expr if isinstance(e, (list, tuple)) and len(e) >= 4]
                yt = u.get("your_turn")
                if isinstance(yt, (list, tuple)) and len(yt) >= 4:
                    d["tryit"] = {"promptEn": yt[0], "promptAr": yt[1], "replyEn": yt[2], "replyAr": yt[3]}
                elif isinstance(yt, dict) and yt:
                    d["tryit"] = {"promptEn": yt.get("prompt_en", ""), "promptAr": yt.get("prompt_ar", ""),
                                  "replyEn": yt.get("reply_en", ""), "replyAr": yt.get("reply_ar", "")}
            add_dialogue(**d)
    note(f"P6: {num} dialogues, enriched: {sum(1 for d in DIALOGUES if d['book']==book and d['phrasals'])}")

# ---------------- Volume 1 ----------------

def book_vol1():
    book = "vol1"
    data = load_json(os.path.join(GOAL, "files/enhanced-build/data.json"))["chapters"]
    content = load_json(os.path.join(GOAL, "files/enhanced-build/content.json"))["chapters"]
    newdlg = load_json(os.path.join(GOAL, "files/enhanced-build/newdlg.json"))
    tr_mod = load_py(os.path.join(GOAL, "files/enhanced-build/translit.py"), "tr1")
    num = 0
    for ch in range(1, 41):
        chs = f"{ch:02d}"
        chdata = data[str(ch)]
        chcontent = content.get(str(ch), {})
        for suffix in ("01", "02", "03"):
            did = f"V01-{chs}-{suffix}"
            page_path = os.path.join(REPO, f"{did}.html")
            if not os.path.exists(page_path):
                continue
            num += 1
            page = parse_page(page_path)
            d = dict(
                id=did, num=num, book=book,
                section={"en": page["topic_en"], "ar": page["topic_ar"]},
                titleEn=page["title_en"], titleAr=page["topic_ar"],
                situationEn=page["topic_en"], situationAr=page["topic_ar"],
                speakers=page["speakers"], verbsTaught=[], lines=page["lines"],
                phrasals=[], idioms=[], sentences=[], words=[], expr=[])
            if suffix == "02":
                # enhanced edition adds 2 lines to each mini dialogue (mini_extra)
                extra = chcontent.get("mini_extra", [])
                if len(d["lines"]) == 4 and extra:
                    by_letter = {}
                    for l in d["lines"]:
                        by_letter.setdefault(l["speaker"], l)
                    for j, row in enumerate(extra):
                        if isinstance(row, dict):
                            letter, en, ar, tr = row.get("speaker", "A"), row.get("en", ""), row.get("ar", ""), row.get("tr", "")
                        else:
                            letter, en, ar, tr = row[0], row[1], row[2], ""
                        ref = by_letter.get(letter, d["lines"][j % len(d["lines"])])
                        d["lines"].append({"id": f"{did}-S{5 + j:02d}", "speaker": ref["speaker"],
                                           "speakerAr": ref["speakerAr"], "gender": ref["gender"],
                                           "en": en, "ar": ar, "tr": tr})
            if suffix == "01":
                pv = chcontent.get("pv", [])
                d["phrasals"] = [{"verb": p["verb"], "meaningAr": p["ar"], "example": p.get("example", "")} for p in pv]
                d["verbsTaught"] = [p["verb"] for p in d["phrasals"]]
                d["idioms"] = [{"idiom": x["phrase"], "meaningEn": x["meaning_en"], "example": x["example"], "meaningAr": x["ar"]}
                               for x in chcontent.get("idioms", [])]
                sents = []
                for mk in ("models1", "models2"):
                    for mo in chdata.get(mk, {}).get("models", []):
                        sents.append({"en": mo["en"], "ar": mo["ar"],
                                      "gloss": [{"en": mo.get("focus", ""), "ar": mo.get("gloss", "")}] if mo.get("focus") else []})
                d["sentences"] = sents
                q4 = chcontent.get("q4")
                if q4 and q4.get("options"):
                    d["q3"] = {"q": q4["question"], "heading": "Try the situation", "opts": list(q4["options"]), "correct": q4["correct"]}
                # transliteration: the enhanced edition's own generator (translit.py)
                for l in d["lines"]:
                    try:
                        l["tr"] = tr_mod.transliterate(l["en"])
                    except Exception:
                        l["tr"] = ""
            add_dialogue(**d)
    note(f"V1: {num} dialogues")

def main():
    book_vol1()
    book_vol2_part01()
    book_vol2_part02()
    book_vol2_part03()
    book_vol2_part04()
    book_vol2_part05()
    book_vol2_part06()
    # Volume 3: keep the extracted entries, tag the book. The backup file is
    # regenerated from the book's current sources by scripts/extract_v3.py —
    # run that first whenever the Vol 3 book files change.
    v3 = load_json(os.path.join(APP, "tools/content_v3_backup.json"))
    for d in v3:
        d.setdefault("book", "vol3")
    all_d = DIALOGUES + v3
    # Author correction (2026-12-09): the book source writes the Arabic
    # meaning of "pick someone up" as «يأتي الصطحاب شخص» — a typo for
    # «يأتي لاصطحاب شخص». Fix it in the extracted data until the book
    # source itself is corrected.
    blob = json.dumps(all_d, ensure_ascii=False)
    blob = blob.replace("يأتي الصطحاب شخص", "يأتي لاصطحاب شخص")
    all_d = json.loads(blob)
    out = os.path.join(APP, "data/content.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(all_d, f, ensure_ascii=False)
    print(f"TOTAL dialogues: {len(all_d)} -> {out} ({os.path.getsize(out)//1024} KB)")
    for b in ("vol1", "vol2-1", "vol2-2", "vol2-3", "vol2-4", "vol2-5", "vol2-6", "vol3"):
        ds = [d for d in all_d if d.get("book") == b]
        withlines = sum(1 for d in ds if len(d["lines"]) >= 4)
        print(f"  {b}: {len(ds)} dialogues, {withlines} with >=4 lines, "
              f"{sum(1 for d in ds if d['phrasals'])} with phrasals, "
              f"{sum(1 for d in ds if d['sentences'])} with sentences, "
              f"{sum(1 for d in ds if d.get('q1'))} q1, {sum(1 for d in ds if d.get('q3'))} q3, "
              f"{sum(1 for d in ds if any(l['tr'] for l in d['lines']))} with translit")

if __name__ == "__main__":
    main()
