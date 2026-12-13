#!/usr/bin/env python3
"""Daily News English — fetch the day's stories and prepare a supervised draft.

What it does (run once a day, ~06:00 AEDT, server-side — curl/urllib works
from this VM; the in-chat browser fetch is blocked for news domains):
  1. Fetches the category RSS feeds (BBC section feeds first, Google News /
     VOA podcast feeds as fallback) with a browser User-Agent.
  2. Keeps items published in the last 36 hours, dedupes by headline.
  3. Picks up to 2 stories per category (economy, politics, health, sports,
     social) and writes a DRAFT file for supervised review.

The draft is NOT publishable as-is: it contains only a factual headline
pointer, the source link and the feed description (reviewer reference only).
A human/agent reviewer must then write the original summaryEn/summaryAr and
the 3-4 media phrases for every item. Only after that:
  python3 tools/build_news.py --finalize <draft.json>
validates the filled draft (same rules as tools/validate_news.py) and, only
if it passes, writes data/news-YYYY-MM-DD.json + updates data/news-index.json.

Usage:
  python3 tools/build_news.py [--date YYYY-MM-DD] [--out PATH]
  python3 tools/build_news.py --finalize drafts/news-draft-2026-12-11.json
Exit 0 = draft written (or finalize succeeded). Exit 1 = no usable stories
(or finalize validation failed).
"""
import html
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

try:
    from zoneinfo import ZoneInfo
    SYDNEY = ZoneInfo("Australia/Sydney")
except Exception:
    SYDNEY = timezone(timedelta(hours=11))

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0 Safari/537.36")
RECENCY_HOURS = 36
PER_CATEGORY = 2

CATEGORIES = [
    ("economy", "اقتصاد"),
    ("politics", "سياسة"),
    ("health", "صحة"),
    ("sports", "رياضة"),
    ("social", "مجتمع"),
    ("science", "علوم"),
]

SOURCE_COUNTRIES = {"BBC News": "بريطانيا", "Reuters": "بريطانيا",
                    "VOA Learning English": "أمريكا", "Google News": "عالمي"}

# (category, url, source name, primary?)
FEEDS = [
    ("economy", "https://feeds.bbci.co.uk/news/business/rss.xml", "BBC News", True),
    ("economy", "https://news.google.com/rss/search?q=site:reuters.com%2Fbusiness+when:24h&hl=en-US&gl=US&ceid=US:en", "Reuters", False),
    ("politics", "https://feeds.bbci.co.uk/news/politics/rss.xml", "BBC News", True),
    ("politics", "https://news.google.com/rss/search?q=site:reuters.com%2Fworld+when:24h&hl=en-US&gl=US&ceid=US:en", "Reuters", False),
    ("health", "https://feeds.bbci.co.uk/news/health/rss.xml", "BBC News", True),
    ("health", "https://learningenglish.voanews.com/podcast/?count=20&zoneId=955", "VOA Learning English", False),
    ("sports", "https://feeds.bbci.co.uk/sport/rss.xml", "BBC News", True),
    ("sports", "https://news.google.com/rss/search?q=sport+when:24h&hl=en-US&gl=US&ceid=US:en", "Google News", False),
    ("social", "https://feeds.bbci.co.uk/news/rss.xml", "BBC News", True),
    ("social", "https://news.google.com/rss/search?q=Australia+when:24h&hl=en-US&gl=US&ceid=US:en", "Google News", False),
    ("science", "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", "BBC News", True),
    ("science", "https://learningenglish.voanews.com/podcast/?count=50&zoneId=1579", "VOA Learning English", False),
]

PUBLISH_FIELDS = ["id", "date", "category", "categoryAr", "headlineEn",
                  "headlineAr", "summaryEn", "summaryAr", "phrases",
                  "sourceName", "sourceCountry", "sourceUrl"]


def strip_tags(text):
    text = re.sub(r"<[^>]+>", " ", text or "")
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def norm_headline(title):
    return re.sub(r"[^a-z0-9]+", " ", (title or "").lower()).strip()


def fetch_feed(url):
    """Return (status, items) where items are dicts with title/link/pubDate/description."""
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            raw = r.read()
    except urllib.error.HTTPError as e:
        return f"HTTP {e.code}", []
    except Exception as e:
        return f"ERROR {type(e).__name__}: {e}", []
    try:
        root = ET.fromstring(raw)
    except Exception as e:
        return f"ERROR bad XML: {e}", []
    items = []
    for it in root.iter("item"):
        title = strip_tags(it.findtext("title"))
        link = (it.findtext("link") or "").strip()
        pub = (it.findtext("pubDate") or "").strip()
        desc = strip_tags(it.findtext("description"))
        if not title or not link:
            continue
        dt = None
        if pub:
            try:
                dt = parsedate_to_datetime(pub)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
            except Exception:
                dt = None
        items.append({"title": title, "link": link, "pubDate": dt,
                      "description": desc[:600]})
    return "OK", items


def build_draft(date_str):
    now = datetime.now(SYDNEY)
    cutoff = now - timedelta(hours=RECENCY_HOURS)
    feeds_checked = []
    picked = {c: [] for c, _ in CATEGORIES}
    seen = set()
    for category, url, source, primary in FEEDS:
        status, items = fetch_feed(url)
        # Count fresh items over the WHOLE feed first (before picking stops
        # the loop), so feedsChecked reports the true fresh total.
        fresh = sum(1 for it in items
                    if it["pubDate"] is not None and it["pubDate"] >= cutoff)
        for it in items:
            if it["pubDate"] is not None and it["pubDate"] < cutoff:
                continue
            key = norm_headline(it["title"])
            if not key or key in seen:
                continue
            # Skip rolling live blogs and video/audio-only items — no stable
            # text to summarise.
            low = it["title"].strip().lower()
            if key.startswith("live ") or low.startswith("live:"):
                continue
            if low.startswith(("watch:", "listen:", "in pictures:", "pictures:")):
                continue
            if len(picked[category]) >= PER_CATEGORY:
                break
            seen.add(key)
            picked[category].append({
                "category": category,
                "categoryAr": dict(CATEGORIES)[category],
                "headlinePointer": it["title"],
                "sourceName": source,
                "sourceCountry": SOURCE_COUNTRIES.get(source, "عالمي"),
                "sourceUrl": it["link"],
                "publishedAt": it["pubDate"].isoformat() if it["pubDate"] else None,
                "feedDescription": it["description"],
                "headlineEn": "", "headlineAr": "",
                "summaryEn": "", "summaryAr": "", "phrases": [],
            })
        feeds_checked.append({"category": category, "primary": primary,
                              "url": url, "status": status,
                              "fetched": len(items), "fresh": fresh})
    draft_items = []
    for c, _ in CATEGORIES:
        draft_items.extend(picked[c])
    draft = {
        "date": date_str,
        "generatedAt": now.isoformat(),
        "status": "draft — needs supervised rewrite before publishing. "
                  "feedDescription is reviewer reference ONLY, never publish it.",
        "feedsChecked": feeds_checked,
        "items": draft_items,
    }
    return draft


def finalize(draft_path, site_dir):
    """Validate a filled draft and, only if it passes, publish it."""
    import os
    sys.path.insert(0, os.path.join(site_dir, "tools"))
    from validate_news import validate_items
    with open(draft_path, encoding="utf-8") as f:
        draft = json.load(f)
    date_str = draft["date"]
    raw_items = draft["items"]
    items = []
    for i, it in enumerate(raw_items, 1):
        pub = {f: it.get(f) for f in PUBLISH_FIELDS}
        pub["id"] = f"NEWS-{date_str}-{i:02d}"
        pub["date"] = date_str
        # Never let reviewer-reference text leak into the published file.
        pub.pop("feedDescription", None)
        pub.pop("headlinePointer", None)
        pub.pop("publishedAt", None)
        items.append(pub)
    problems = validate_items(items)
    if problems:
        print(f"FINALIZE REFUSED ({len(problems)} problems):")
        for p in problems:
            print(f"  - {p}")
        return 1
    data_dir = os.path.join(site_dir, "data")
    os.makedirs(data_dir, exist_ok=True)
    out_path = os.path.join(data_dir, f"news-{date_str}.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=1)
    index_path = os.path.join(data_dir, "news-index.json")
    dates = []
    if os.path.exists(index_path):
        with open(index_path, encoding="utf-8") as f:
            dates = json.load(f).get("dates", [])
    if date_str not in dates:
        dates.append(date_str)
    dates = sorted(set(dates), reverse=True)
    with open(index_path, "w", encoding="utf-8") as f:
        json.dump({"dates": dates}, f, ensure_ascii=False, indent=1)
    print(f"Published {len(items)} items -> {out_path}")
    print(f"news-index.json now lists {len(dates)} day(s): {dates}")
    print("Next: push via the usual GitHub snapshot procedure and verify the live blob SHA.")
    return 0


def main(argv):
    import argparse
    import os
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--date", default=None, help="YYYY-MM-DD (default: today, Australia/Sydney)")
    ap.add_argument("--out", default=None, help="draft output path")
    ap.add_argument("--finalize", default=None, help="filled draft JSON to validate + publish")
    args = ap.parse_args(argv)

    tools_dir = os.path.dirname(os.path.abspath(__file__))
    site_dir = os.path.dirname(tools_dir)

    if args.finalize:
        return finalize(args.finalize, site_dir)

    date_str = args.date or datetime.now(SYDNEY).strftime("%Y-%m-%d")
    draft = build_draft(date_str)
    if args.out:
        out_path = args.out
    else:
        workspace = os.path.dirname(site_dir)
        drafts_dir = os.path.join(workspace, "goals", "goal", "hidden_files",
                                  "news-section", "drafts")
        os.makedirs(drafts_dir, exist_ok=True)
        out_path = os.path.join(drafts_dir, f"news-draft-{date_str}.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(draft, f, ensure_ascii=False, indent=1)
    print(f"Draft for {date_str}: {len(draft['items'])} stories -> {out_path}")
    for c, _ in CATEGORIES:
        n = sum(1 for it in draft["items"] if it["category"] == c)
        print(f"  {c}: {n} item(s)")
    for fc in draft["feedsChecked"]:
        print(f"  [{fc['category']}{' primary' if fc['primary'] else ' fallback'}] "
              f"{fc['status']} fetched={fc['fetched']} fresh={fc['fresh']} :: {fc['url'][:80]}")
    missing = [c for c, _ in CATEGORIES
               if not any(it["category"] == c for it in draft["items"])]
    if missing:
        print(f"WARNING: no fresh stories for: {', '.join(missing)} — "
              "fill from another source or run with 1 item in that category.")
    if len(draft["items"]) < 5:
        print("WARNING: fewer than 5 stories — do not publish this day as-is.")
        return 1
    print("Next: reviewer fills headlineEn/headlineAr/summaryEn/summaryAr/phrases "
          "for every item (original wording only), then run --finalize.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
