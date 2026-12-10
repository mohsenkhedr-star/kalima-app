# -*- coding: utf-8 -*-
"""Build data/media.json: live media URL candidates for every dialogue.

Audio/video link to the existing live GitHub Pages site
https://mohsenkhedr-star.github.io/real-english-in-pictures/ (no binaries copied).
Scene pictures are NOT separate live files, so the player uses the small local
thumbnails built by build_scenes.py (assets/scenes/{id}.jpg).

Verified live URL patterns (GitHub API tree, 2026-12-10):
- vol1 audio:  volume01/audio/{accent}/{lineId}.mp3
- vol2-1 new (01-09..01-16) audio: part01-expanded/audio/{accent}/{lineId}.mp3
- vol2-1 main (01-01..01-08): NO human audio live -> TTS fallback only
- vol2-2..6 audio: part0N/audio/{accent}/{lineId}.mp3
- vol3 audio: volume03/part01/html/audio/{accent}/{lineId}.mp3
- vol1 video: per-dialogue volume01/{id}.mp4 if it exists, else chapter
  volume01/V01-{ch}.mp4; chapters 7,8,9,10,11,12,30 have NO chapter video.
- vol2-1 video: {id}.mp4 at repo root
- vol2-2..6 video: part0N/{id}.mp4
- vol3 video: volume03/part01/html/{id}.mp4

The player tries the candidate list in order and falls back on error.
"""
import json, os

SITE = os.path.expanduser("~/workspace/kalima-website")
LIVE = "https://mohsenkhedr-star.github.io/real-english-in-pictures"

NO_CHAPTER_VIDEO = {7, 8, 9, 10, 11, 12, 30}

def audio_candidates(d):
    book, did = d["book"], d["id"]
    if book == "vol1":
        base = f"{LIVE}/volume01/audio"
    elif book == "vol2-1":
        if did <= "01-08":
            return None  # known gap: no human audio live for 01-01..01-08
        base = f"{LIVE}/part01-expanded/audio"
    elif book.startswith("vol2-"):
        n = book[-1]
        base = f"{LIVE}/part0{n}/audio"
    elif book == "vol3":
        base = f"{LIVE}/volume03/part01/html/audio"
    else:
        return None
    out = {}
    for accent in ("en-GB", "en-US"):
        out[accent] = [f"{base}/{accent}/{l['id']}.mp3" for l in d["lines"]]
    return out

def video_candidates(d):
    book, did = d["book"], d["id"]
    if book == "vol1":
        ch = int(did.split("-")[1])
        cands = [f"{LIVE}/volume01/{did}.mp4"]
        if ch not in NO_CHAPTER_VIDEO:
            cands.append(f"{LIVE}/volume01/V01-{ch:02d}.mp4")
        return cands
    if book == "vol2-1":
        return [f"{LIVE}/{did}.mp4"]
    if book.startswith("vol2-"):
        n = book[-1]
        return [f"{LIVE}/part0{n}/{did}.mp4"]
    if book == "vol3":
        return [f"{LIVE}/volume03/part01/html/{did}.mp4"]
    return []

def main():
    content = json.load(open(os.path.join(SITE, "data/content.json"), encoding="utf-8"))
    media = {}
    stats = {"tts_only": [], "no_video_candidates": []}
    for d in content:
        aud = audio_candidates(d)
        if aud is None:
            stats["tts_only"].append(d["id"])
        vid = video_candidates(d)
        if not vid:
            stats["no_video_candidates"].append(d["id"])
        media[d["id"]] = {
            "audio": aud,
            "video": vid,
            "scene": f"assets/scenes/{d['id']}.jpg",
        }
    out = os.path.join(SITE, "data/media.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(media, f, ensure_ascii=False)
    print(f"media.json: {len(media)} dialogues -> {out}")
    print("TTS-only dialogues (no human audio live):", len(stats["tts_only"]), stats["tts_only"])
    print("No video candidates:", stats["no_video_candidates"])

if __name__ == "__main__":
    main()
