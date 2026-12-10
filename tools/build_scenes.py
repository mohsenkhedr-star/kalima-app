# -*- coding: utf-8 -*-
"""Build small local scene thumbnails (assets/scenes/{id}.jpg, 480px, q70).

Scene pictures are NOT separate files on the live site (dialogue pages embed
them as base64), so the website ships small thumbnails generated from the
books' own scene pictures. Sources follow the same resolution logic as the
earlier app media extraction (extract_media.py):
- vol1: hidden_files/volume01/scenes/ch{ch}-scene.jpg (ch 1-6: square xref
  illustration <=600px), per-dialogue {did}-scene.jpg wins, else
  hidden_files/volume01/frames/V01-{ch}/f02.jpg
- vol2-1: hidden_files/part01/scenes/{did}-scene.jpg, else a frame of the
  local silent clip (kalima-live-videos.zip or hidden_files/part01/silent/)
- vol2-2..6: hidden_files/part0N/scenes/{did}-scene.jpg (incl. {did}-*-scene
  variants), else a frame of hidden_files/part0N/silent/{did}.mp4
- vol3: files/volume03/part01/scenes/{did}-scene.jpg, else a frame of
  files/volume03/part01/silent/{did}.mp4
"""
import glob, json, os, subprocess, zipfile
from PIL import Image

GOAL = os.path.expanduser("~/workspace/goals/goal")
HF = os.path.join(GOAL, "hidden_files")
SITE = os.path.expanduser("~/workspace/kalima-website")
OUT = os.path.join(SITE, "assets/scenes")
os.makedirs(OUT, exist_ok=True)

def save_thumb(src, did):
    dst = os.path.join(OUT, f"{did}.jpg")
    try:
        im = Image.open(src).convert("RGB")
        if im.width > 480:
            im = im.resize((480, round(im.height * 480 / im.width)), Image.LANCZOS)
        im.save(dst, "JPEG", quality=70)
        return True
    except Exception as e:
        print("thumb fail", did, src, e)
        return False

def frame_from_video(video, did, t=1.0):
    dst = os.path.join(OUT, f"{did}.jpg")
    r = subprocess.run(["ffmpeg", "-y", "-ss", str(t), "-i", video, "-frames:v", "1",
                        "-vf", "scale='min(480,iw)':-2", "-q:v", "4", dst],
                       capture_output=True)
    return r.returncode == 0 and os.path.exists(dst)

def v1_scene(did):
    ch = did.split("-")[1]
    own = os.path.join(HF, f"volume01/scenes/{did}-scene.jpg")
    if os.path.exists(own):
        return own
    cand = os.path.join(HF, f"volume01/scenes/ch{ch}-scene.jpg")
    if os.path.exists(cand):
        return cand
    for xf in sorted(glob.glob(os.path.join(HF, f"volume01/scenes/ch{ch}-xref*.jpg"))):
        try:
            with Image.open(xf) as im:
                if im.width <= 600 and im.height <= 600:
                    return xf
        except Exception:
            pass
    frame = os.path.join(HF, f"volume01/frames/V01-{ch}/f02.jpg")
    return frame if os.path.exists(frame) else None

def p1_scene(did):
    own = os.path.join(HF, f"part01/scenes/{did}-scene.jpg")
    if os.path.exists(own):
        return own
    return None

def p1_video(did):
    own = os.path.join(HF, f"part01/silent/{did}.mp4")
    if os.path.exists(own):
        return own
    z = os.path.join(GOAL, "files/kalima-live-videos.zip")
    if os.path.exists(z):
        tmp = f"/tmp/kalima-p1v-{did}.mp4"
        if not os.path.exists(tmp):
            try:
                with zipfile.ZipFile(z) as zf:
                    zf.extract(f"videos/{did}.mp4", "/tmp")
                    os.rename(f"/tmp/videos/{did}.mp4", tmp)
            except Exception:
                return None
        return tmp if os.path.exists(tmp) else None
    return None

def part_scene(part, did):
    pdir = os.path.join(HF, f"part0{part}")
    variants = [v for v in sorted(glob.glob(os.path.join(pdir, f"scenes/{did}-*-scene.jpg")))
                if os.path.basename(v) != f"{did}-scene.jpg"]
    if variants:
        return variants[0]
    scene = os.path.join(pdir, f"scenes/{did}-scene.jpg")
    if os.path.exists(scene):
        return scene
    alts = sorted(glob.glob(os.path.join(pdir, f"scenes/{did}*.jpg")))
    return alts[0] if alts else None

def part_video(part, did):
    vid = os.path.join(HF, f"part0{part}/silent/{did}.mp4")
    return vid if os.path.exists(vid) else None

def main():
    content = json.load(open(os.path.join(SITE, "data/content.json"), encoding="utf-8"))
    done, missing = [], []
    for d in content:
        did, book = d["id"], d["book"]
        ok = False
        if book == "vol1":
            src = v1_scene(did)
            ok = save_thumb(src, did) if src else False
        elif book == "vol2-1":
            src = p1_scene(did)
            if src:
                ok = save_thumb(src, did)
            else:
                vid = p1_video(did)
                ok = frame_from_video(vid, did) if vid else False
        elif book.startswith("vol2-"):
            part = int(book[-1])
            src = part_scene(part, did)
            if src:
                ok = save_thumb(src, did)
            else:
                vid = part_video(part, did)
                ok = frame_from_video(vid, did) if vid else False
        elif book == "vol3":
            src = os.path.join(GOAL, f"files/volume03/part01/scenes/{did}-scene.jpg")
            if os.path.exists(src):
                ok = save_thumb(src, did)
            else:
                vid = os.path.join(GOAL, f"files/volume03/part01/silent/{did}.mp4")
                ok = frame_from_video(vid, did) if os.path.exists(vid) else False
        (done if ok else missing).append(did)
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith(".jpg"))
    print(f"scenes: {len(done)} built, {len(missing)} missing, total {total//1024} KB")
    if missing:
        print("missing:", missing)

if __name__ == "__main__":
    main()
