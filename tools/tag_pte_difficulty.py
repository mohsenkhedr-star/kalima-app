# -*- coding: utf-8 -*-
"""Tag every exam-bank item (data/pte.json) with INTERNAL difficulty.

Mohsen (2026-12-15): difficulty is internal only — no visible filter or
labels on questions. Fields added per item: `cefr` (A2/B1/B2/C1/C2) and
`difficulty` (easy/medium/hard, derived: A2+B1=easy, B2=medium,
C1+C2=hard). The UI never renders them; selection code uses them to
balance practice sets.

Scoring: task-type base demand + prompt length + lexical complexity
(long/uncommon words) + syntactic complexity (subordination, commas,
nominalisations). Thresholds are calibrated on the bank's own score
distribution so the gradation is reasonable (~30% easy / ~40% medium /
~30% hard) while type demand still shifts items (an essay prompt can
never land at A2, a one-word answer rarely reaches C1).
"""
import json, os, re, collections

SITE = os.path.expanduser("~/workspace/kalima-website")
PATH = os.path.join(SITE, "data/pte.json")

TYPE_BASE = {
    "Answer Short Question": 0.0,
    "Fill in the Blanks (Listening)": 0.4,
    "Fill in the Blanks (R&W)": 0.6,
    "Repeat Sentence": 0.7,
    "Multiple Choice (Reading)": 1.0,
    "Read Aloud": 1.1,
    "Describe Image": 1.3,
    "Re-order Paragraphs": 1.7,
    "Re-tell Lecture": 1.9,
    "Summarize Written Text": 2.1,
    "Write Essay": 2.3,
}
# Floor/ceiling per type: task demand bounds the plausible CEFR band.
TYPE_BAND = {
    "Answer Short Question": ("A2", "C1"),
    "Fill in the Blanks (Listening)": ("A2", "C1"),
    "Fill in the Blanks (R&W)": ("A2", "C2"),
    "Repeat Sentence": ("A2", "C2"),
    "Multiple Choice (Reading)": ("A2", "C2"),
    "Read Aloud": ("A2", "C2"),
    "Describe Image": ("B1", "C2"),
    "Re-order Paragraphs": ("B1", "C2"),
    "Re-tell Lecture": ("B1", "C2"),
    "Summarize Written Text": ("B2", "C2"),
    "Write Essay": ("B2", "C2"),
}
CEFR = ["A2", "B1", "B2", "C1", "C2"]
# Target shares of the bank (easy 30 / medium 40 / hard 30).
TARGET = {"A2": 0.12, "B1": 0.18, "B2": 0.40, "C1": 0.21, "C2": 0.09}

COMMON = set("""the of and a an to in is are was were be been being have has had do does did will would can could should may might must shall i you he she it we they me him her us them my your his its our their this that these those there here what when where who whom which why how all any some no not only own same so than too very just as at by for with about into through after over between out against during without before under around among of on off up down from but or if then because while although however therefore moreover furthermore nevertheless meanwhile instead otherwise besides finally first second also often always never sometimes usually really quite rather almost already still even back well way ways thing things people time year years day days way man woman child world life hand part place case week company system program question work government number night point home water room mother area money story fact month lot right study book eye job word business issue side kind head house service friend father power hour game line end member law car city community name team minute idea body information back parent face others level office door health person art war history party result change morning reason research girl boy moment air teacher force education love human""".split())

SUBORDINATORS = {"although", "though", "whereas", "unless", "provided", "despite", "nevertheless",
                 "moreover", "furthermore", "consequently", "therefore", "however", "meanwhile",
                 "otherwise", "instead", "besides", "whether", "wherever", "whenever", "whoever",
                 "whichever", "hence", "thus", "accordingly", "notwithstanding", "inasmuch"}
NOMINAL_SUFFIX = ("tion", "sion", "ness", "ment", "ity", "ance", "ence", "ship", "ism", "ology")

def score(it):
    text = it.get("promptEn") or ""
    # Re-order options carry the real text; essay/summary prompts are the text.
    if it["type"] == "Re-order Paragraphs" and it.get("options"):
        text = " ".join(it["options"] if isinstance(it["options"], list) else [])
    words = re.findall(r"[A-Za-z']+", text.lower())
    n = max(len(words), 1)
    avg_len = sum(len(w) for w in words) / n
    long_ratio = sum(1 for w in words if len(w) >= 8) / n
    uncommon = sum(1 for w in words if w not in COMMON and len(w) >= 6) / n
    nominal = sum(1 for w in words if w.endswith(NOMINAL_SUFFIX)) / n
    subord = sum(1 for w in words if w in SUBORDINATORS)
    commas = text.count(",") + text.count(";") + text.count("—")
    sentences = max(len(re.findall(r"[.!?]", text)), 1)
    s = 0.0  # raw material complexity; type demand added later
    s += min(n, 90) / 90 * 1.1            # length of material to process
    s += max(0.0, avg_len - 4.2) * 0.55   # word length
    s += long_ratio * 2.2
    s += uncommon * 1.6
    s += nominal * 2.0
    s += min(subord, 4) * 0.18
    s += min(commas / sentences, 3) * 0.12
    # Answer demand for closed items.
    ans = it.get("answer")
    if isinstance(ans, str) and ans:
        aw = re.findall(r"[A-Za-z']+", ans.lower())
        s += min(len(aw), 6) * 0.05
        if aw and max(len(w) for w in aw) >= 9:
            s += 0.15
    if it["type"] == "Multiple Choice (Reading)" and it.get("options"):
        ow = [len(re.findall(r"[A-Za-z']+", str(o))) for o in it["options"]]
        s += min(sum(ow) / max(len(ow), 1), 8) * 0.04
    return s

def main():
    items = json.load(open(PATH, encoding="utf-8"))
    # Combine within-type material percentile (spread inside every type)
    # with type demand (essay > one-word answer), so no type is all-hard
    # or all-easy merely because of its format.
    by_type = {}
    for it in items:
        by_type.setdefault(it["type"], []).append(it)
    for t, xs in by_type.items():
        xs_sorted = sorted(xs, key=score)
        for i, it in enumerate(xs_sorted):
            pct = i / max(len(xs_sorted) - 1, 1)
            it["_score"] = TYPE_BASE.get(t, 1.0) * 0.62 + pct * 2.3
    scored = sorted(items, key=lambda it: it["_score"])
    total = len(scored)
    # Assign by calibrated quantiles, then clamp to each type's band.
    # Clamping shifts shares slightly; iterate thresholds once to compensate
    # is unnecessary — report the true final distribution.
    bounds, acc = {}, 0.0
    for lv in CEFR:
        acc += TARGET[lv]
        bounds[lv] = acc
    for i, it in enumerate(scored):
        frac = (i + 0.5) / total
        lv = next(l for l in CEFR if frac <= bounds[l])
        lo, hi = TYPE_BAND.get(it["type"], ("A2", "C2"))
        lv = CEFR[max(CEFR.index(lo), min(CEFR.index(hi), CEFR.index(lv)))]
        it["cefr"] = lv
        it["difficulty"] = "easy" if lv in ("A2", "B1") else ("medium" if lv == "B2" else "hard")
    # Preserve original bank order.
    order = {it["id"]: i for i, it in enumerate(items)}
    items.sort(key=lambda it: order[it["id"]])
    for it in items:
        it.pop("_score", None)
    with open(PATH, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=1)
    print("total", total)
    print("cefr", collections.Counter(it["cefr"] for it in items))
    print("difficulty", collections.Counter(it["difficulty"] for it in items))
    for t in sorted(set(it["type"] for it in items)):
        xs = [it for it in items if it["type"] == t]
        print(t, len(xs), dict(sorted(collections.Counter(it["cefr"] for it in xs).items())))

if __name__ == "__main__":
    main()
