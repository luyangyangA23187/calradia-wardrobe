#!/usr/bin/env python3
"""Convert every texture referenced by public/assets/v4/models.json to WebP for the browser.

Inputs (read-only):
  public/assets/v4/models.json     v4 model -> materials[].maps{slot: stem}
  public/assets/v4/textures.json   asset metadata (format/w/h/px flag/module) used for kind hints
  raw pixel data, in priority order:
      _scratch/bannerlord-assets/textures_gt/*.tga        (Granite GTS layers extracted from game)
      _scratch/render-pbr/gt_extra/*.tga                   (extra raw layers)
      _scratch/textures-v4/px_export/*.{png,dds}           (exported from TPAC pixel data by extract_px_textures.py)
      _scratch/render-pbr/export_px/*.{png,dds}            (earlier TPAC exports)
      _scratch/bannerlord-assets/export_*/*.{dds,png,tga}  (earlier raw exports)

Outputs (only these locations are written):
  public/assets/v4/tex/<stem>.webp               flat, original stem case preserved, native resolution
  public/assets/v4/textures_v4.json              manifest: 1529 stems + "_coverage"
  tools/asset-pipeline/logs/convert_v4.log       conversion log (concise)
  tools/asset-pipeline/logs/convert_v4_details.log  per-stem details / errors

Manifest entry (stem -> object):
  file            URL relative to public/assets/v4/  ("tex/<stem>.webp")
  width,height    decoded WebP size (equals source size; never up/down-scaled)
  bytes           WebP file size on disk
  hasAlpha        True iff the WebP is RGBA (source alpha actually varies: hair/beard/lashes/cutout d maps)
  channels        3 (RGB) or 4 (RGBA)
  kind            'n' | 's' | 'd' | 'other' from the model slots that use the stem (priority n>s>d>other)
  source          'tga' | 'tpac' | 'fallback'
  normalGreenFlip True for kind 'n' (raw DirectX-style green-down normal, not flipped/normalised)
  twoChannelRG    True for kind 'n' whose original TPAC format was BC5
  flipY           True for the three head_female_x3 face maps whose TPAC PNGs were stored vertically
                  inverted; their pixels are flipped top<->bottom once here (see VERTICAL_FLIP_STEMS)
  fallback        True only for generated neutral fallbacks (real texture unavailable)

Coverage object has: complete, neededUniqueStems, converted, convertedReal, fallbackCount,
missing (stems with no real texture: pending or fallback), pending (not converted yet),
fallbackStems, fallbackDetails (per-stem reason/size/kind), fallbackPolicy, realCoveragePct,
bySource, byKind, totalBytes, modelsTotal, modelsFullyCovered, modelsFullyReal, mapsTotal,
mapsResolved, qualityPolicy, generatedAt.

Typical usage:
  python tools/asset-pipeline/convert_textures_v4.py            # incremental: convert what is available now
  python tools/asset-pipeline/convert_textures_v4.py --final    # + generate fallback for still-missing stems
  python tools/asset-pipeline/convert_textures_v4.py --force    # re-encode everything available
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import traceback
from concurrent.futures import ProcessPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageOps

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRATCH = REPO_ROOT.parent / "_scratch"
ASSETS = SCRATCH / "bannerlord-assets"
PBR = SCRATCH / "render-pbr"
V4 = REPO_ROOT / "public/assets/v4"

DEFAULT_MODELS = V4 / "models.json"
DEFAULT_TEXTURES = V4 / "textures.json"
DEFAULT_OUT = V4 / "tex"
DEFAULT_MANIFEST = V4 / "textures_v4.json"
LOG_DIR = REPO_ROOT / "tools/asset-pipeline/logs"
DEFAULT_LOG = LOG_DIR / "convert_v4.log"
DETAILS_LOG = LOG_DIR / "convert_v4_details.log"

# source directories, in priority order; (path, source label)
RAW_DIRS = [
    (ASSETS / "textures_gt", "tga"),
    (PBR / "gt_extra", "tga"),
    (SCRATCH / "textures-v4/px_export", "tpac"),
    (PBR / "export_px", "tpac"),
    (ASSETS / "export_raw", "tpac"),
    (ASSETS / "export_hair", "tpac"),
]
# any extra export_* dirs from earlier extraction passes (files only, no recursion)
for _d in sorted(ASSETS.glob("export_*")):
    if _d.is_dir() and all(_d != p for p, _ in RAW_DIRS):
        RAW_DIRS.append((_d, "tpac"))

RAW_EXTENSIONS = (".tga", ".png", ".dds")
IGNORE_PREFIXES = ("prev_", "preview_", "prev.", "preview.")

# model slot -> manifest kind.  A stem used by several slots gets the highest priority kind.
KIND_BY_SLOT = {"n": "n", "s": "s", "d": "d", "c": "other"}
KIND_PRIORITY = ["n", "s", "d", "other"]

# Three TPAC-exported PNGs of the `head_female_x3` face texture set (`head_xxfemale_a`) are stored
# vertically inverted relative to every other v4 texture.  render-pbr verified this against the real
# CharacterV4 head geometry (eyeshadow/blush/lip paint land correctly only when these are flipped
# back while all other maps render with flipY=false).  We correct the orientation once, here, and
# record flipY:true so the manifest documents the conversion; raw exports stay untouched.
VERTICAL_FLIP_STEMS = {"head_female_x25_d", "head_female_x4_n", "head_female_x10_s"}

# Alpha values 250..255 are codec quantization noise on opaque BCn/GTS layers (many raw TGAs decode
# with 254 or 252 in an otherwise fully opaque alpha channel).  Only a real cutout/transparency
# (alpha min < 250, e.g. hair/beard/lashes/eyebrows or cutout diffuse maps) is kept as RGBA.
ALPHA_KEEP_THRESHOLD = 250
FALLBACK_ENCODING = "webp-lossless"

# Exhaustive-lookup outcome for the stems whose pixels are not shipped by the installed game/modules.
# They receive a neutral generated fallback (source:'fallback', fallback:true); see FALLBACK_POLICY.
DEFAULT_FALLBACK_REASON = "no pixel data in GTS tilesets, TPAC packages or raw exports after exhaustive lookup"
FALLBACK_REASONS = {
    "body_teenmale_a_s": "Probe: px=false metadata-only TPAC stub (DXT1 2048, text4a/body_teenmale_a_s.psd). GTS asset body_teenmale_a_d has only 2 layers (d + body_kid_a_n); no raw/TPAC pixel data anywhere.",
    "female_peasant_cape_a_c": "Probe: px=false metadata-only TPAC stub (DXT1 512, text7/female_peasant_cape_a_c.PSD). GTS asset female_peasant_cape_a_d holds only d,n,s layers; female_peasant_cape_b_c and _c_c exist separately but are different textures. No raw/TPAC pixel data.",
    "hairtexture_xxa": "MultipleFix module TPAC Assets/xx_add_meta/hairtexture_xxa_tex.tpac is a 517-byte metadata-only stub (R8G8B8A8_UNORM 703x703, px=false); original XXexpandHairsAndSkin module is not installed and no loose PNG/asset exists. No pixel data to decode.",
    "hairtexture_xxb": "MultipleFix module TPAC Assets/xx_add_meta/hairtexture_xxb_tex.tpac is a 517-byte metadata-only stub (R8G8B8A8_UNORM 703x703, px=false); original XXexpandHairsAndSkin module is not installed and no loose PNG/asset exists. No pixel data to decode.",
    "tuareg_a_n": "Probe: px=false metadata-only TPAC stub (DXT1 2048, text1/tuareg_a_n.dds). GTS asset tuareg_a_d holds only 2 layers (d + trunks_snowy_normalmap, which is the normal the material actually references); no tuareg_a_n pixels exist.",
    "tuareg_a_s": "Probe: px=false metadata-only TPAC stub (DXT1 2048, text1/tuareg_a_s.dds). GTS asset tuareg_a_d holds only 2 layers (d + trunks_snowy_normalmap); no tuareg_a_s pixels exist.",
}
FALLBACK_POLICY = {
    "n": "flat tangent-space normal RGB(128,128,255), raw green-down convention",
    "s": "neutral RGB(128,128,128) spec/gloss/AO",
    "d": "neutral RGB(128,128,128) albedo (opaque; not a real skin/hair texture)",
    "other": "neutral RGB(128,128,128) (c color-mask / unknown channel maps)",
}


def log_line(msg: str) -> None:
    line = f"[{datetime.now().strftime('%H:%M:%S')}] {msg}"
    print(line, flush=True)


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def read_needed(models_path: Path):
    """Return (ordered unique stems, stem -> set(slots), model_count, total map slots, models dict)."""
    data = json.loads(models_path.read_text(encoding="utf-8"))
    models = data["models"]
    stem_slots: dict[str, set[str]] = {}
    total_slots = 0
    for model in models.values():
        for mat in model.get("materials", []):
            maps = mat.get("maps") or {}
            for slot, stem in maps.items():
                if not isinstance(stem, str) or not stem.strip():
                    continue
                total_slots += 1
                stem_slots.setdefault(stem, set()).add(slot)
    order = sorted(stem_slots)
    return order, stem_slots, len(models), total_slots, models


def kind_for(slots: set[str]) -> str:
    kinds = {KIND_BY_SLOT.get(s, "other") for s in slots}
    for k in KIND_PRIORITY:
        if k in kinds:
            return k
    return "other"


def build_raw_index() -> tuple[dict[str, Path], dict[str, str]]:
    """lower(stem) -> path, lower(stem) -> source label ('tga' if the raw file is a TGA)."""
    idx: dict[str, Path] = {}
    labels: dict[str, str] = {}
    for d, label in RAW_DIRS:
        if not d.is_dir():
            continue
        for p in sorted(d.iterdir()):
            if not p.is_file():
                continue
            sfx = p.suffix.lower()
            if sfx not in RAW_EXTENSIONS:
                continue
            low = p.name.lower()
            if low.startswith(IGNORE_PREFIXES) or ".dds." in low:
                continue
            key = p.stem.lower()
            if key in idx:  # higher-priority directory already provided this stem
                continue
            if p.stat().st_size <= 0:
                continue
            idx[key] = p
            labels[key] = "tga" if sfx == ".tga" else "tpac"
    return idx, labels


def convert_one(job: tuple) -> dict:
    """Worker: decode one raw file, drop constant alpha, encode WebP atomically. Must be top-level."""
    stem, src, dst, kind, quality, alpha_quality, method = job
    src = Path(src)
    dst = Path(dst)
    t0 = time.time()
    tmp = dst.with_name(dst.name + f".{os.getpid()}.tmp")
    try:
        with Image.open(src) as im:
            im.load()
            mode = im.mode
            if mode == "RGBA" or mode == "LA" or (mode == "P" and "transparency" in im.info):
                rgba = im.convert("RGBA")
                amin, _amax = rgba.getchannel("A").getextrema()
                if amin < ALPHA_KEEP_THRESHOLD:
                    out_im = rgba
                    has_alpha = True
                else:
                    out_im = rgba.convert("RGB")
                    has_alpha = False
            elif mode == "RGB":
                out_im = im
                has_alpha = False
            else:  # L, P without transparency, I;16, RGBX ... -> RGB
                out_im = im.convert("RGB")
                has_alpha = False
            if stem in VERTICAL_FLIP_STEMS:
                out_im = ImageOps.flip(out_im)  # TPAC PNG orientation correction (top<->bottom)
            width, height = out_im.size
            dst.parent.mkdir(parents=True, exist_ok=True)
            kw = dict(format="WEBP", quality=int(quality), method=int(method))
            if has_alpha:
                kw["alpha_quality"] = int(alpha_quality)
            out_im.save(tmp, **kw)
        os.replace(tmp, dst)
        return {
            "stem": stem, "ok": True, "width": width, "height": height,
            "bytes": dst.stat().st_size, "hasAlpha": has_alpha,
            "channels": 4 if has_alpha else 3, "seconds": round(time.time() - t0, 2),
            "srcName": Path(src).name,
        }
    except Exception as e:  # noqa: BLE001 - report every failure back to the parent
        try:
            if tmp.exists():
                tmp.unlink()
        except OSError:
            pass
        return {
            "stem": stem, "ok": False, "error": f"{type(e).__name__}: {e}",
            "trace": traceback.format_exc(limit=4), "seconds": round(time.time() - t0, 2),
            "srcName": str(src),
        }


def make_fallback(stem: str, kind: str, dst: Path, textures_meta: dict, quality: int, method: int) -> dict:
    """Flat neutral placeholder for a genuinely unavailable stem (never used when real pixels exist)."""
    meta = textures_meta.get(stem.lower(), {})
    w = int(meta.get("w") or 4)
    h = int(meta.get("h") or 4)
    if not (1 <= w <= 8192 and 1 <= h <= 8192):
        w, h = 4, 4
    if kind == "n":
        color = (128, 128, 255)  # flat tangent-space normal, DirectX green-down convention
    elif kind == "s":
        color = (128, 128, 128)  # neutral spec/gloss/AO
    else:
        color = (128, 128, 128)  # neutral gray albedo / unused channel map
    im = Image.new("RGB", (w, h), color)
    tmp = dst.with_name(dst.name + f".{os.getpid()}.tmp")
    dst.parent.mkdir(parents=True, exist_ok=True)
    # Flat colours must decode back to the exact neutral values (lossy YUV shifts 128 -> 127).
    im.save(tmp, format="WEBP", lossless=True, method=int(method))
    os.replace(tmp, dst)
    return {
        "file": f"tex/{stem}.webp", "width": w, "height": h,
        "bytes": dst.stat().st_size, "hasAlpha": False, "channels": 3,
        "kind": kind, "source": "fallback", "fallback": True,
    }


def load_existing_manifest(path: Path, needed_set: set[str]) -> dict[str, dict]:
    """Reuse entries whose WebP still exists with the recorded size; anything else is reconverted."""
    if not path.exists():
        return {}
    try:
        old = json.loads(path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return {}
    kept: dict[str, dict] = {}
    for stem, e in old.items():
        if stem.startswith("_") or stem not in needed_set or not isinstance(e, dict):
            continue
        if stem in VERTICAL_FLIP_STEMS and not e.get("flipY"):
            continue  # pre-flip-fix entry -> re-encode from the original export
        rel = e.get("file")
        if not isinstance(rel, str) or not rel.startswith("tex/"):
            continue
        p = path.parent / rel
        try:
            if p.is_file() and p.stat().st_size > 0 and p.stat().st_size == int(e.get("bytes", -1)):
                kept[stem] = e
        except OSError:
            continue
    return kept


def build_coverage(needed, entries, kinds, models, total_slots, quality_policy, final):
    converted = [s for s in needed if s in entries]
    pending = [s for s in needed if s not in entries]
    fallback_stems = [s for s in needed if entries.get(s, {}).get("fallback")]
    missing = [s for s in needed if s not in entries or entries[s].get("fallback")]
    by_source: dict[str, int] = {"tga": 0, "tpac": 0, "fallback": 0}
    by_kind: dict[str, int] = {"d": 0, "n": 0, "s": 0, "other": 0}
    total_bytes = 0
    for s in converted:
        e = entries[s]
        by_source[e.get("source", "fallback")] = by_source.get(e.get("source", "fallback"), 0) + 1
        by_kind[e.get("kind", "other")] = by_kind.get(e.get("kind", "other"), 0) + 1
        total_bytes += int(e.get("bytes", 0))
    models_covered = 0
    for model in models.values():
        ok = True
        for mat in model.get("materials", []):
            for stem in (mat.get("maps") or {}).values():
                if stem not in entries:
                    ok = False
                    break
            if not ok:
                break
        if ok:
            models_covered += 1
    maps_resolved = 0
    for model in models.values():
        for mat in model.get("materials", []):
            for stem in (mat.get("maps") or {}).values():
                if stem in entries:
                    maps_resolved += 1
    complete = len(pending) == 0
    real_count = len(converted) - len(fallback_stems)
    real_pct = round(100.0 * real_count / len(needed), 3) if needed else 100.0
    models_real = 0
    for model in models.values():
        ok = True
        for mat in model.get("materials", []):
            for stem in (mat.get("maps") or {}).values():
                if stem not in entries or entries[stem].get("fallback"):
                    ok = False
                    break
            if not ok:
                break
        if ok:
            models_real += 1
    fallback_details = [
        {
            "stem": s, "kind": entries[s].get("kind"),
            "width": entries[s].get("width"), "height": entries[s].get("height"),
            "file": entries[s].get("file"),
            "reason": FALLBACK_REASONS.get(s, DEFAULT_FALLBACK_REASON),
        }
        for s in fallback_stems
    ]
    return {
        "schemaVersion": 1,
        "complete": bool(complete),
        "neededUniqueStems": len(needed),
        "converted": len(converted),
        "convertedReal": len(converted) - len(fallback_stems),
        "fallbackCount": len(fallback_stems),
        "missing": missing,
        "pending": pending,
        "fallbackStems": fallback_stems,
        "fallbackDetails": fallback_details,
        "fallbackPolicy": FALLBACK_POLICY,
        "realCoveragePct": real_pct,
        "bySource": by_source,
        "byKind": by_kind,
        "totalBytes": total_bytes,
        "modelsTotal": len(models),
        "modelsFullyCovered": models_covered,
        "modelsFullyReal": models_real,
        "mapsTotal": total_slots,
        "mapsResolved": maps_resolved,
        "qualityPolicy": quality_policy,
        "alphaThreshold": quality_policy.get("alphaThreshold"),
        "fallbackEncoding": quality_policy.get("fallbackEncoding"),
        "generatedAt": now_iso(),
    }


def write_manifest(path: Path, entries: dict[str, dict], coverage: dict) -> None:
    ordered = {stem: entries[stem] for stem in sorted(entries)}
    ordered["_coverage"] = coverage
    tmp = path.with_name(path.name + f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(ordered, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, path)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--models", type=Path, default=DEFAULT_MODELS)
    ap.add_argument("--textures", type=Path, default=DEFAULT_TEXTURES)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    ap.add_argument("--log", type=Path, default=DEFAULT_LOG)
    ap.add_argument("--details-log", type=Path, default=DETAILS_LOG)
    ap.add_argument("--workers", type=int, default=max(1, min(14, (os.cpu_count() or 8) - 2)))
    ap.add_argument("--quality", type=int, default=90, help="WebP quality for all real textures (default 90)")
    ap.add_argument("--big-quality", type=int, default=90, help="quality for textures with max dim >= 4096")
    ap.add_argument("--alpha-quality", type=int, default=90)
    ap.add_argument("--method", type=int, default=4)
    ap.add_argument("--force", action="store_true", help="re-encode all available real textures")
    ap.add_argument("--final", action="store_true", help="generate flat fallbacks for still-unresolved stems")
    ap.add_argument("--limit", type=int, default=0, help="max conversions this run (debug)")
    args = ap.parse_args()

    t_start = time.time()
    args.log.parent.mkdir(parents=True, exist_ok=True)
    args.details_log.parent.mkdir(parents=True, exist_ok=True)
    args.out.mkdir(parents=True, exist_ok=True)
    # remove stale temp files from earlier aborted runs
    for stale in args.out.glob("*.tmp"):
        try:
            stale.unlink()
        except OSError:
            pass

    needed, stem_slots, model_count, total_slots, models = read_needed(args.models)
    needed_set = set(needed)
    kinds = {s: kind_for(stem_slots[s]) for s in needed}
    tex_list = json.loads(args.textures.read_text(encoding="utf-8"))["textures"]
    textures_meta = {e["n"].lower(): e for e in tex_list}
    unknown_slots = sorted({sl for sls in stem_slots.values() for sl in sls if sl not in KIND_BY_SLOT})
    fmt_by_stem = {s: (textures_meta.get(s.lower(), {}).get("fmt") or "") for s in needed}

    raw_idx, source_labels = build_raw_index()
    existing = load_existing_manifest(args.manifest, needed_set)
    # Self-heal entries produced by older converter policies (near-opaque RGBA TGA encodes, lossy
    # fallbacks): re-encode them once with the current policy without touching valid entries.
    old_cov: dict = {}
    if args.manifest.exists():
        try:
            old_cov = json.loads(args.manifest.read_text(encoding="utf-8")).get("_coverage", {}) or {}
        except Exception:  # noqa: BLE001
            old_cov = {}
    # RGBA entries are always re-validated against the raw alpha (cheap: only ~170 files): the
    # alpha-presence policy changed late (near-opaque codec noise 250..255 must be stored as RGB),
    # so never trust an old 4-channel manifest record as-is.
    existing = {k: v for k, v in existing.items() if v.get("channels") != 4}
    if existing and old_cov.get("fallbackEncoding") != FALLBACK_ENCODING:
        existing = {k: v for k, v in existing.items() if not v.get("fallback")}

    jobs = []
    for stem in needed:
        low = stem.lower()
        if low not in raw_idx:
            continue
        if stem in existing and not args.force and not existing[stem].get("fallback"):
            continue
        src = raw_idx[low]
        q = args.big_quality if max(int(textures_meta.get(low, {}).get("w", 0)), int(textures_meta.get(low, {}).get("h", 0))) >= 4096 else args.quality
        dst = args.out / f"{stem}.webp"
        jobs.append((stem, str(src), str(dst), kinds[stem], q, args.alpha_quality, args.method))
    if args.limit:
        jobs = jobs[: args.limit]

    raw_available = sum(1 for s in needed if s.lower() in raw_idx)
    log_line(f"START needed={len(needed)} raw_available={raw_available} existing_ok={len(existing)} jobs={len(jobs)} workers={args.workers} final={args.final}")
    log_line(f"raw dirs: {', '.join(str(d) for d, _ in RAW_DIRS if d.is_dir())}; unknown slots: {unknown_slots or 'none'}")

    quality_policy = {
        "format": "webp-lossy", "quality": args.quality, "bigQuality": args.big_quality,
        "bigThreshold": 4096, "alphaQuality": args.alpha_quality, "method": args.method,
        "alphaPolicy": f"RGBA only when source alpha is genuinely transparent/varying (min<{ALPHA_KEEP_THRESHOLD}); near-opaque codec noise 250..255 is dropped and the map is stored RGB (hasAlpha=false, channels=3)",
        "alphaThreshold": ALPHA_KEEP_THRESHOLD,
        "fallbackEncoding": FALLBACK_ENCODING,
        "normalPolicy": "raw decoded DirectX green-down; no normalization; normalGreenFlip=true",
        "orientationPolicy": "TGA layers converted in decoded (bottom-up) orientation; three head_female_x3 face maps (head_female_x25_d, head_female_x4_n, head_female_x10_s) are vertically flipped at conversion (flipY=true) to match all other v4 textures",
    }

    failures: list[dict] = []
    ok_count = 0
    done_meta: dict[str, dict] = {}

    with open(args.details_log, "a", encoding="utf-8", buffering=1) as dlog:
        dlog.write(f"\n=== RUN {now_iso()} needed={len(needed)} jobs={len(jobs)} final={args.final} ===\n")
        if jobs:
            with ProcessPoolExecutor(max_workers=args.workers) as ex:
                futures = {ex.submit(convert_one, j): j for j in jobs}
                last_report = time.time()
                for fut in as_completed(futures):
                    stem, src, dst, kind, q, aq, method = futures[fut]
                    try:
                        r = fut.result()
                    except Exception as e:  # worker crashed (rare)
                        r = {"stem": stem, "ok": False, "error": f"worker:{type(e).__name__}: {e}", "srcName": src}
                    if r.get("ok"):
                        ok_count += 1
                        low = stem.lower()
                        e = {
                            "file": f"tex/{stem}.webp", "width": r["width"], "height": r["height"],
                            "bytes": r["bytes"], "hasAlpha": r["hasAlpha"], "channels": r["channels"],
                            "kind": kind, "source": source_labels.get(low, "tga" if str(src).lower().endswith(".tga") else "tpac"),
                        }
                        if kind == "n":
                            e["normalGreenFlip"] = True
                            if fmt_by_stem.get(stem) == "BC5":
                                e["twoChannelRG"] = True
                        if stem in VERTICAL_FLIP_STEMS:
                            e["flipY"] = True  # vertical orientation corrected at conversion time (see VERTICAL_FLIP_STEMS)
                        done_meta[stem] = e
                        dlog.write(f"OK\t{stem}\t{e['source']}\t{r['srcName']}\t{e['width']}x{e['height']}\t{e['channels']}ch\t{e['bytes']}B\t{r['seconds']}s\n")
                    else:
                        failures.append(r)
                        dlog.write(f"FAIL\t{stem}\t{r.get('srcName')}\t{r.get('error')}\n{r.get('trace','')}\n")
                    if time.time() - last_report >= 10 or len(done_meta) + len(failures) == len(jobs):
                        last_report = time.time()
                        log_line(f"PROGRESS {len(done_meta)+len(failures)}/{len(jobs)} ok={ok_count} fail={len(failures)} elapsed={time.time()-t_start:.0f}s")

    entries = dict(existing)
    entries.update(done_meta)

    # real source may be available now for stems previously written as fallback -> drop stale fallback entry
    for stem in list(entries):
        if entries[stem].get("fallback") and stem.lower() in raw_idx and stem not in done_meta:
            # only drop if a conversion was attempted for it (jobs list) or not? keep until converted successfully
            pass

    # drop entries whose output file vanished (defensive)
    for stem in list(entries):
        p = args.out / f"{stem}.webp"
        if not p.is_file():
            entries.pop(stem, None)

    fallbacks_made = []
    if args.final:
        for stem in needed:
            if stem in entries and not entries[stem].get("fallback"):
                continue
            e = make_fallback(stem, kinds[stem], args.out / f"{stem}.webp", textures_meta, args.quality, args.method)
            entries[stem] = e
            fallbacks_made.append(stem)
        for stem in list(entries):  # entries no longer needed should not normally exist
            if stem not in needed_set:
                entries.pop(stem, None)
    else:
        # retire fallback entries that now have real pixels available (converted this run or already)
        for stem in list(entries):
            if entries[stem].get("fallback") and stem in done_meta:
                entries[stem] = done_meta[stem]

    coverage = build_coverage(needed, entries, kinds, models, total_slots, quality_policy, args.final)
    write_manifest(args.manifest, entries, coverage)

    log_line(
        f"DONE ok={ok_count} fail={len(failures)} total_entries={coverage['converted']}/{coverage['neededUniqueStems']} "
        f"real={coverage['convertedReal']} fallback={coverage['fallbackCount']} pending={len(coverage['pending'])} "
        f"source={coverage['bySource']} totalBytes={coverage['totalBytes']:,} modelsFullyCovered={coverage['modelsFullyCovered']}/{coverage['modelsTotal']} "
        f"elapsed={time.time()-t_start:.1f}s complete={coverage['complete']}"
    )
    if fallbacks_made:
        log_line(f"fallbacks_generated={len(fallbacks_made)}: {', '.join(fallbacks_made[:20])}{' ...' if len(fallbacks_made)>20 else ''}")
        with open(args.details_log, "a", encoding="utf-8") as dlog:
            for s in fallbacks_made:
                dlog.write(f"FALLBACK\t{s}\t{entries[s]['width']}x{entries[s]['height']}\t{entries[s]['bytes']}B\n")
    if failures:
        for f in failures[:10]:
            log_line(f"  FAIL {f.get('stem')}: {f.get('error')}")
        log_line(f"  ... {len(failures)} failure(s); see {args.details_log}")
    with open(args.log, "a", encoding="utf-8") as lf:
        lf.write(f"[{now_iso()}] RUN ok={ok_count} fail={len(failures)} entries={coverage['converted']}/{coverage['neededUniqueStems']} real={coverage['convertedReal']} fallback={coverage['fallbackCount']} pending={len(coverage['pending'])} totalBytes={coverage['totalBytes']} elapsed={time.time()-t_start:.1f}s\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
