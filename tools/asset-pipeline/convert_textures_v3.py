"""Convert every referenced original Bannerlord texture at full resolution to WebP.

Input: raw TGA layers produced by GraniteTextureReader into
`_scratch/bannerlord-assets/textures_gt`. Output: `public/assets/v3/tex` and
`textures.json`. No resizing is done: 2K normals and 4K maps keep their source
dimensions and RGBA cutout channels.
"""
from __future__ import annotations

import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

from PIL import Image

PROJECT = Path(__file__).resolve().parents[2]
B = Path(os.environ.get("BANNERLORD_ATELIER_RAW", str(PROJECT.parent / "_scratch" / "bannerlord-assets")))
OUT = Path(os.environ.get("BANNERLORD_ATELIER_OUT", str(PROJECT / "public" / "assets" / "v3")))
TEX_SRC = B / "textures_gt"
TEX_OUT = OUT / "tex"


def convert_one(task):
    stem, slot = task
    src = TEX_SRC / f"{stem}.tga"
    dst = TEX_OUT / f"{stem}.webp"
    if not src.exists():
        return {"name": stem, "error": "missing source TGA"}
    try:
        if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
            # Fast path: inspect the already converted file for the index.
            with Image.open(dst) as old:
                return {"name": stem, "file": f"tex/{stem}.webp", "width": old.width, "height": old.height,
                        "hasAlpha": old.mode == "RGBA", "bytes": dst.stat().st_size, "slot": slot}
        with Image.open(src) as im:
            size = im.size
            has_alpha = False
            if im.mode in ("RGBA", "LA"):
                a = im.getchannel("A")
                lo, hi = a.getextrema()
                has_alpha = lo < 250
            out = im.convert("RGBA" if has_alpha else "RGB")
            # Diffuse and normal maps get a high-quality encode; linear data
            # (spec/AO/masks) is kept at 92 as well. Original resolution is kept.
            quality = 92 if slot in ("d", "n") else 90
            out.save(dst, "WEBP", quality=quality, method=4, exact=has_alpha)
            return {"name": stem, "file": f"tex/{stem}.webp", "width": out.width, "height": out.height,
                    "hasAlpha": bool(has_alpha), "bytes": dst.stat().st_size, "slot": slot}
    except Exception as ex:
        return {"name": stem, "error": str(ex)}


def main():
    t0 = time.time()
    TEX_OUT.mkdir(parents=True, exist_ok=True)
    models = json.loads((OUT / "models.json").read_text(encoding="utf8"))["models"]
    slots: dict[str, str] = {}
    # slot assignment preference: d > n > s > c, useful for logging only.
    for key, m in models.items():
        for mat in m["materials"]:
            for slot, stem in mat.get("maps", {}).items():
                slots.setdefault(stem, slot)
    tasks = sorted(slots.items())
    print(f"converting {len(tasks)} original-resolution textures using {min(8, os.cpu_count() or 4)} workers", flush=True)
    result, errors = {}, []
    workers = min(8, os.cpu_count() or 4)
    with ProcessPoolExecutor(max_workers=workers) as pool:
        futs = {pool.submit(convert_one, task): task for task in tasks}
        done = 0
        for fut in as_completed(futs):
            r = fut.result()
            done += 1
            if "error" in r:
                errors.append(r)
                print("ERROR", r, flush=True)
            else:
                result[r["name"]] = {k: r[k] for k in ("file", "width", "height", "hasAlpha", "bytes")}
            if done % 40 == 0 or done == len(tasks):
                print(f"progress {done}/{len(tasks)} elapsed={time.time()-t0:.0f}s", flush=True)
                (OUT / "textures.json").write_text(json.dumps({"version": 3, "textures": result, "missing": errors}, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    (OUT / "textures.json").write_text(json.dumps({"version": 3, "textures": result, "missing": errors}, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print(f"DONE textures={len(result)} missing={len(errors)} bytes={sum(v['bytes'] for v in result.values())} elapsed={time.time()-t0:.0f}s", flush=True)


if __name__ == "__main__":
    main()
