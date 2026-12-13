#!/usr/bin/env python3
"""Validate a Daily News English day file (news-YYYY-MM-DD.json).

Usage: python3 tools/validate_news.py data/news-2026-12-11.json
Exit 0 = all checks pass; exit 1 = problems found (listed).
Same rules as the loader's validateDay() in js/news.js.
Also importable: validate_items(items) -> list of problem strings.
"""
import json
import re
import sys
from collections import Counter

CATEGORIES = {"economy", "politics", "health", "sports", "social", "science"}
REQUIRED = ["id", "date", "category", "categoryAr", "headlineEn", "headlineAr",
            "summaryEn", "summaryAr", "phrases", "sourceName", "sourceCountry", "sourceUrl"]


def validate_items(items):
    problems = []
    if not isinstance(items, list):
        return ["top level must be a JSON array"]
    if not (8 <= len(items) <= 10):
        problems.append(f"item count {len(items)} (need 8-10)")
    cats = Counter()
    headlines = Counter()
    ids = Counter()
    for i, it in enumerate(items):
        tag = it.get("id", f"item#{i}")
        for f in REQUIRED:
            if f not in it or it[f] in (None, "", []):
                problems.append(f"{tag}: empty/missing {f}")
        if it.get("category") not in CATEGORIES:
            problems.append(f"{tag}: bad category {it.get('category')!r}")
        cats[it.get("category")] += 1
        headlines[(it.get("headlineEn") or "").strip().lower()] += 1
        ids[it.get("id")] += 1
        if it.get("date") and not re.match(r"^\d{4}-\d{2}-\d{2}$", it["date"]):
            problems.append(f"{tag}: bad date {it['date']!r}")
        if it.get("sourceUrl") and not it["sourceUrl"].startswith("http"):
            problems.append(f"{tag}: bad sourceUrl")
        phrases = it.get("phrases") or []
        if not (3 <= len(phrases) <= 4):
            problems.append(f"{tag}: {len(phrases)} phrases (need 3-4)")
        for p in phrases:
            for f in ("en", "ar", "note"):
                if not p.get(f):
                    problems.append(f"{tag}: phrase missing {f}")
        if len((it.get("summaryEn") or "").split()) < 20:
            problems.append(f"{tag}: summaryEn too short")
    for c in sorted(CATEGORIES):
        if cats[c] < 1:
            problems.append(f"category {c} has no item")
    for h, n in headlines.items():
        if n > 1 and h:
            problems.append(f"duplicate headline: {h!r}")
    for k, n in ids.items():
        if n > 1:
            problems.append(f"duplicate id: {k}")
    return problems


def main(path):
    try:
        with open(path, encoding="utf-8") as f:
            items = json.load(f)
    except Exception as e:
        print(f"FAIL: cannot parse {path}: {e}")
        return 1
    if isinstance(items, dict) and "items" in items:
        items = items["items"]
    problems = validate_items(items)
    cats = Counter(it.get("category") for it in items if isinstance(it, dict))
    print(f"items: {len(items)} | per category: {dict(sorted(cats.items()))}")
    if problems:
        print(f"FAIL ({len(problems)} problems):")
        for p in problems:
            print(f"  - {p}")
        return 1
    print("PASS: all validation checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "data/news-2026-12-11.json"))
