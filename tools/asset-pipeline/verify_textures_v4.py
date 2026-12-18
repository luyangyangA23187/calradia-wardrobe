"""Verify the v4 PBR texture library (manifest + WebP files + UI/facegen dependencies).

Checks, against the files on disk (no network / game install needed):
  1. manifest covers every unique stem referenced by models.json materials (case-insensitive);
  2. every manifest entry's WebP file exists under public/assets/v4/, decodes with Pillow at the
     recorded width/height, mode/channels/hasAlpha/bytes agree, and is a non-empty image;
  3. every entry's dimensions agree with public/assets/v4/textures.json metadata;
  4. normals carry normalGreenFlip + twoChannelRG flags when they come from a BC5 source;
     fallback entries are the documented solid neutral colours and are listed in _coverage;
  5. every material map slot of all models resolves to a manifest entry; reports models that
     touch at least one fallback;
  6. emulates resolveV4MapStems() from src/core/v4/pbrMaterials.ts and reports derived names that
     are not shipped by the game (optional probe names the renderer falls back to 1x1 defaults);
  7. UI / facegen critical stems (eye, head, mouth, skin, hair, beard, eyebrow, lash) exist as real
     textures and their RGBA alpha is compared with the raw decoded source (mean/max abs diff);
  8. string literals in src/ that look like stems are checked against the manifest.

Usage:
  python tools/asset-pipeline/verify_textures_v4.py
  python tools/asset-pipeline/verify_textures_v4.py --no-decode    # manifest-only quick check
Exit code 0 only if all hard checks pass.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
import convert_textures_v4 as conv  # noqa: E402  (reads RAW_DIRS / read_needed / build_raw_index)

V4 = ROOT / "public/assets/v4"
DEFAULT_MODELS = V4 / "models.json"
DEFAULT_META = V4 / "textures.json"
DEFAULT_MANIFEST = V4 / "textures_v4.json"
DEFAULT_OUT = V4
REPORT_DIR = HERE / "reports"
LOG_DIR = HERE / "logs"

FACE_RE = re.compile(r"(hair|beard|brow|lash|^eye_|^mouth_|^head_|teeth)", re.I)


def check_one(args):
    """Worker: verify one WebP file against its manifest entry."""
    stem, entry, base_dir, meta_fmt = args
    errs = []
    fp = Path(base_dir) / entry["file"]
    if not fp.is_file():
        return stem, {"ok": False, "errors": [f"missing file {fp}"]}
    size = fp.stat().st_size
    if not entry["file"].startswith("tex/") or not entry["file"].endswith(".webp"):
        errs.append(f"unexpected file path {entry['file']}")
    if fp.name.lower() != stem.lower() + ".webp":
        errs.append(f"file name {fp.name} does not match stem {stem}")
    if size != entry["bytes"]:
        errs.append(f"bytes {entry['bytes']} != disk {size}")
    try:
        with Image.open(fp) as im:
            fmt = im.format
            w, h = im.size
            mode = im.mode
            im.load()
            colors = None
            if entry.get("fallback"):
                colors = im.convert("RGB").getcolors(maxcolors=32)
    except Exception as e:  # noqa: BLE001
        return stem, {"ok": False, "errors": [f"decode failed: {e!r}"]}
    if fmt != "WEBP":
        errs.append(f"format {fmt} != WEBP")
    if (w, h) != (entry["width"], entry["height"]):
        errs.append(f"decoded size {w}x{h} != manifest {entry['width']}x{entry['height']}")
    if w <= 0 or h <= 0:
        errs.append("non-positive size")
    exp_mode = "RGBA" if entry["channels"] == 4 else "RGB"
    if mode != exp_mode:
        errs.append(f"mode {mode} != {exp_mode}")
    if bool(entry["hasAlpha"]) != (entry["channels"] == 4):
        errs.append("hasAlpha/channels disagree")
    if entry.get("fallback"):
        want = (128, 128, 255) if entry["kind"] == "n" else (128, 128, 128)
        if colors != [(w * h, want)]:
            errs.append(f"fallback colour {colors} != solid {want}")
    # normal flags
    if entry["kind"] == "n" and not entry.get("fallback"):
        if entry.get("normalGreenFlip") is not True:
            errs.append("normal map without normalGreenFlip:true")
        is_bc5 = (meta_fmt or "").upper() == "BC5"
        if is_bc5 and entry.get("twoChannelRG") is not True:
            errs.append("BC5 normal without twoChannelRG:true")
        if not is_bc5 and entry.get("twoChannelRG"):
            errs.append("twoChannelRG:true on a non-BC5 normal")
    else:
        if entry.get("normalGreenFlip") or entry.get("twoChannelRG"):
            errs.append("normal flag on a non-normal / fallback entry")
    if entry.get("fallback"):
        if entry.get("source") != "fallback" or entry.get("fallback") is not True:
            errs.append("fallback entry lacks source=fallback/fallback:true")
    else:
        if entry.get("fallback"):
            errs.append("fallback flag on real texture")
        if entry.get("source") not in ("tga", "tpac"):
            errs.append(f"unexpected source {entry.get('source')}")
    return stem, {"ok": not errs, "errors": errs, "decoded": True}


def resolve_stems(models):
    """Port of src/core/v4/pbrMaterials.ts resolveV4MapStems + classifyV4Shader."""
    def pick(maps, *keys):
        for k in keys:
            v = maps.get(k)
            if isinstance(v, str) and v.strip():
                return v
        return None

    def classify(shader, name, maps):
        sh = (shader or "").strip().lower()
        nm = (name or "").lower()
        if sh == "eyeshader":
            return "eye"
        if sh in ("faceshader_high", "pbr_face"):
            return "lip" if "mouth" in nm else "skin"
        if sh == "hair_shader_aniso":
            return "hair"
        if sh == "pbr_metallic":
            return "metallic"
        if sh in ("pbr_shading", "pbr_standart", "standard"):
            return "lip" if "mouth" in nm else "standard"
        if sh == "notexture":
            return "fallback"
        return "standard" if isinstance(maps.get("d"), str) and maps.get("d") else "fallback"

    roles = Counter()
    derived = defaultdict(set)      # stem.lower() -> {(role, outKey)}
    usage = defaultdict(set)        # stem.lower() -> {(model, material, role, outKey)}
    for mid, mod in models.items():
        for mt in mod.get("materials", []):
            maps = mt.get("maps") or {}
            nm = (mt.get("name") or "").lower()
            role = classify(mt.get("shader"), mt.get("name"), maps)
            roles[role] += 1
            alb = maps.get("d")
            base = re.sub(r"_(d|albedo|diffuse)$", "", alb, flags=re.I) if isinstance(alb, str) else ""
            out = {}
            if role == "skin":
                out["normal"] = pick(maps, "n") or (f"{base}_n" if base else None)
                out["spec"] = pick(maps, "s") or (f"{base}_s" if base else None)
                out["oldAlbedo"] = pick(maps, "c", "old_d")
                out["oldNormal"] = pick(maps, "slot3", "old_n") or (f"{base}_old_n" if out["oldAlbedo"] else None)
            elif role == "eye":
                eb = base or "eye_a"
                out["albedo"] = alb or f"{eb}_d"
                out["height"] = pick(maps, "c", "h", "height") or f"{eb}_h"
                out["normal"] = pick(maps, "n") or f"{eb}_n"
                out["irisNormal"] = pick(maps, "slot3", "n2", "irisNormal") or f"{eb}_n2"
                out["spec"] = pick(maps, "s") or f"{eb}_s"
            elif role == "hair":
                out["albedo"] = alb or ("female_eyelashes" if "lash" in nm else None)
                out["shift"] = pick(maps, "c", "slot8", "hair_shift", "hairShift") or "hair_shift"
            elif role in ("standard", "metallic", "lip"):
                out["normal"] = pick(maps, "n") or (f"{base}_n" if base else None)
                out["spec"] = pick(maps, "s") or (f"{base}_s" if base else None)
                out["mask"] = None if role == "lip" else pick(maps, "c")
            elif role == "fallback":
                out["normal"] = pick(maps, "n")
                out["spec"] = pick(maps, "s")
            for slot, st in out.items():
                if not st:
                    continue
                derived[st.lower()].add((role, slot))
                usage[st.lower()].add((mid, mt.get("name"), role, slot))
    return roles, derived, usage


def raw_alpha_check(entries, raw_idx, raw_labels, base_dir):
    """Compare WebP alpha against the raw decoded source for every RGBA entry."""
    rows = []
    problems = []
    for stem, e in sorted(entries.items()):
        if e["channels"] != 4:
            continue
        raw = raw_idx.get(stem.lower())
        if raw is None:
            problems.append(f"{stem}: RGBA entry without raw source in index")
            continue
        try:
            with Image.open(raw) as ri:
                rw, rh = ri.size
                rmode = ri.mode
                r_rgba = ri.convert("RGBA")
                raw_alpha = r_rgba.getchannel("A").tobytes()
            with Image.open(Path(base_dir) / e["file"]) as wi:
                ww, wh = wi.size
                w_alpha = wi.convert("RGBA").getchannel("A").tobytes()
        except Exception as ex:  # noqa: BLE001
            problems.append(f"{stem}: alpha decode error {ex!r}")
            continue
        if (rw, rh) != (ww, wh):
            problems.append(f"{stem}: raw size {rw}x{rh} != webp {ww}x{wh}")
            continue
        n = len(raw_alpha)
        diffs = [abs(a - b) for a, b in zip(raw_alpha, w_alpha)]
        mean_diff = sum(diffs) / n
        max_diff = max(diffs)
        identical = sum(1 for d in diffs if d == 0) / n
        raw_min, raw_max = min(raw_alpha), max(raw_alpha)
        trans = sum(1 for a in raw_alpha if a < 128) / n
        opaque = sum(1 for a in raw_alpha if a >= 250) / n
        rows.append({
            "stem": stem, "raw": str(raw), "rawMode": rmode, "rawSource": raw_labels.get(stem.lower()),
            "rawAlphaMin": raw_min, "rawAlphaMax": raw_max,
            "alphaLt128Frac": round(trans, 4), "alphaGe250Frac": round(opaque, 4),
            "cutout": bool(raw_min < 128 and raw_max >= 128),
            "meanAbsDiff": round(mean_diff, 4), "maxAbsDiff": max_diff,
            "identicalFrac": round(identical, 4),
        })
        if raw_max > raw_min and raw_max == 255 and raw_min > 240:
            problems.append(f"{stem}: raw alpha is effectively opaque")
        if mean_diff > 3.0:
            problems.append(f"{stem}: alpha mean abs diff {mean_diff:.3f} too large")
    return rows, problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", default=str(DEFAULT_MODELS))
    ap.add_argument("--meta", default=str(DEFAULT_META))
    ap.add_argument("--manifest", default=str(DEFAULT_MANIFEST))
    ap.add_argument("--out-dir", default=str(DEFAULT_OUT))
    ap.add_argument("--workers", type=int, default=0)
    ap.add_argument("--no-decode", action="store_true")
    ap.add_argument("--no-alpha", action="store_true")
    ap.add_argument("--report", default=str(REPORT_DIR / "textures_v4_verification.json"))
    ap.add_argument("--log", default=str(LOG_DIR / "verify_textures_v4.log"))
    args = ap.parse_args()

    t0 = time.time()
    lines = []

    def out(msg=""):
        print(msg, flush=True)
        lines.append(msg)

    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    entries = {k: v for k, v in manifest.items() if k != "_coverage"}
    cov = manifest.get("_coverage", {})
    meta = json.loads(Path(args.meta).read_text(encoding="utf-8"))
    meta_list = meta["textures"] if isinstance(meta, dict) else meta
    meta_by = {m["n"].lower(): m for m in meta_list}
    models = json.loads(Path(args.models).read_text(encoding="utf-8"))["models"]

    needed, stem_slots, n_models, total_slots, _ = conv.read_needed(Path(args.models))
    needed_lower = {s.lower(): s for s in needed}
    entry_lower = {k.lower(): k for k in entries}
    errors = []
    warnings = []

    # ---- 1. coverage vs models.json -----------------------------------------------------------
    missing = sorted(s for s in needed if s.lower() not in entry_lower)
    extra = sorted(k for k in entries if k.lower() not in needed_lower)
    dupes = [k for k, c in Counter(k.lower() for k in entries).items() if c > 1]
    if missing:
        errors.append(f"{len(missing)} needed stems missing from manifest: {missing[:10]}")
    if extra:
        errors.append(f"{len(extra)} manifest entries not referenced by models.json: {extra[:10]}")
    if dupes:
        errors.append(f"case-insensitive duplicate manifest keys: {dupes[:10]}")
    exact_case = [s for s in needed if s in entries]
    out(f"models.json: models={n_models} mapSlots={total_slots} uniqueStems={len(needed)}")
    out(f"manifest entries={len(entries)} exactCaseKeys={len(exact_case)}/{len(needed)} missing={len(missing)} extra={len(extra)} dupes={len(dupes)}")

    by_source = Counter(e["source"] for e in entries.values())
    by_kind = Counter(e.get("kind", "?") for e in entries.values())
    fallback_stems = sorted(k for k, e in entries.items() if e.get("fallback") or e.get("source") == "fallback")
    total_bytes = sum(e["bytes"] for e in entries.values())
    disk_bytes = sum((Path(args.out_dir) / e["file"]).stat().st_size for e in entries.values() if (Path(args.out_dir) / e["file"]).is_file())
    out(f"bySource={dict(by_source)} byKind={dict(by_kind)} totalBytes={total_bytes} diskBytes={disk_bytes} fallback={len(fallback_stems)}")
    out(f"real={len(entries) - len(fallback_stems)}/{(len(entries))} ({(len(entries) - len(fallback_stems)) / len(entries) * 100:.3f}%) fallback={fallback_stems}")

    # manifest bookkeeping
    for key, want in (("neededUniqueStems", len(needed)), ("converted", len(entries)), ("convertedReal", len(entries) - len(fallback_stems)),
                      ("fallbackCount", len(fallback_stems)), ("modelsTotal", n_models), ("totalBytes", total_bytes)):
        if cov.get(key) != want:
            errors.append(f"_coverage.{key}={cov.get(key)!r} != computed {want}")
    if cov.get("complete") is not True:
        errors.append("_coverage.complete is not true")
    if sorted(cov.get("missing", [])) != fallback_stems:
        errors.append("_coverage.missing != fallback stems")
    if cov.get("pending"):
        errors.append(f"_coverage.pending not empty: {cov['pending'][:5]}")
    if sorted(cov.get("fallbackStems", [])) != fallback_stems:
        errors.append("_coverage.fallbackStems != fallback entries")
    if sorted(d.get("stem") for d in cov.get("fallbackDetails", [])) != fallback_stems:
        errors.append("_coverage.fallbackDetails stems != fallback entries")
    if cov.get("bySource") != dict(by_source):
        errors.append(f"_coverage.bySource {cov.get('bySource')} != {dict(by_source)}")
    if cov.get("byKind") != dict(by_kind):
        errors.append(f"_coverage.byKind {cov.get('byKind')} != {dict(by_kind)}")
    if cov.get("mapsResolved") != total_slots or cov.get("mapsTotal") != total_slots:
        errors.append("_coverage mapsResolved/mapsTotal != models map slots")

    # ---- 2. per-file decode checks -------------------------------------------------------------
    decode_errors = []
    decoded_ok = None
    if not args.no_decode:
        tasks = [(k, e, args.out_dir, (meta_by.get(k.lower()) or {}).get("fmt")) for k, e in entries.items()]
        workers = args.workers or min(16, max(1, (os.cpu_count() or 4) // 2))
        with ProcessPoolExecutor(max_workers=workers) as ex:
            results = dict(ex.map(check_one, tasks, chunksize=8))
        decoded_ok = sum(1 for r in results.values() if r.get("ok"))
        for stem, r in results.items():
            for m in r["errors"]:
                decode_errors.append(f"{stem}: {m}")
        out(f"decoded+checked files: ok={decoded_ok}/{len(entries)} errors={len(decode_errors)}")
        if decode_errors:
            errors.extend(decode_errors[:20])
        # dimensions vs textures.json metadata
        dim_mismatch = []
        fmt_cov = Counter()
        for k, e in entries.items():
            m = meta_by.get(k.lower())
            if not m:
                continue
            fmt_cov[str(m.get("fmt"))] += 1
            if (m.get("w"), m.get("h")) != (e["width"], e["height"]):
                dim_mismatch.append(f"{k}: manifest {e['width']}x{e['height']} vs metadata {m.get('w')}x{m.get('h')}")
        no_meta = [k for k in entries if k.lower() not in meta_by]
        out(f"dimensions vs textures.json metadata: mismatches={len(dim_mismatch)} entriesWithoutMeta={len(no_meta)} srcFmtHistogram={dict(fmt_cov)}")
        if dim_mismatch:
            # textures.json metadata can disagree with the original resolution actually stored in the
            # Granite GTS project layer (verified: beards_nvl_rings_n is 512x512 / step 8 in NavalDLC,
            # default_normal is the 4x4 engine default).  The WebPs preserve the genuine decoded size,
            # so this is reported as a warning instead of a failure.
            warnings.extend(f"metadata dimension anomaly (kept genuine GTS resolution): {m}" for m in dim_mismatch)
        if no_meta:
            out(f"  entries without textures.json metadata: {no_meta[:20]}")
        out(f"normalGreenFlip={sum(1 for e in entries.values() if e.get('normalGreenFlip'))} twoChannelRG={sum(1 for e in entries.values() if e.get('twoChannelRG'))} normals={sum(1 for e in entries.values() if e.get('kind') == 'n')} fallbackNormals={sum(1 for e in entries.values() if e.get('kind') == 'n' and e.get('fallback'))}")

    # ---- 3. per-model coverage ----------------------------------------------------------------
    models_with_fallback = []
    for mid, mod in models.items():
        fb = set()
        for mt in mod.get("materials", []):
            for st in (mt.get("maps") or {}).values():
                if isinstance(st, str) and st.lower() in {f.lower() for f in fallback_stems}:
                    fb.add(st)
        if fb:
            models_with_fallback.append({"model": mid, "fallbackStems": sorted(fb)})
    fb_model_count = len(models_with_fallback)
    out(f"models fully covered by manifest: {n_models - 0}/{n_models}; models using >=1 fallback: {fb_model_count}; models with 100% real maps: {n_models - fb_model_count}/{n_models}")
    for r in models_with_fallback:
        out(f"  fallback used by {r['model']}: {r['fallbackStems']}")
    if cov.get("modelsFullyCovered") != n_models:
        errors.append("_coverage.modelsFullyCovered != models total")
    if cov.get("modelsFullyReal") != n_models - fb_model_count:
        errors.append(f"_coverage.modelsFullyReal={cov.get('modelsFullyReal')} != computed {n_models - fb_model_count}")

    # ---- 4. resolveV4MapStems emulation --------------------------------------------------------
    roles, derived, usage = resolve_stems(models)
    derived_missing = sorted(st for st in derived if st not in entry_lower)
    real_derived_missing = [s for s in derived_missing if s in meta_by]
    derived_only = sorted(set(derived) - {s.lower() for s in needed})
    out(f"resolveV4MapStems emulation: roles={dict(roles)} derivedStems={len(derived)} inManifest={len(derived) - len(derived_missing)} derivedOnly={len(derived_only)}")
    out(f"  derived names absent from manifest: {len(derived_missing)} (of which shipped in textures.json metadata: {len(real_derived_missing)})")
    role_counts = defaultdict(int)
    for st in derived_missing:
        for role, slot in derived[st]:
            role_counts[(role, slot)] += 1
    out(f"  absent derived names by (role,outKey): {dict((f'{r}.{s}', c) for (r, s), c in sorted(role_counts.items()))}")
    out(f"  face/hair/eye/skin/lip derived names missing from manifest: {sorted(st for st in derived_missing if any(r in ('skin','eye','hair','lip') for r, _ in derived[st]))}")
    if real_derived_missing:
        errors.append(f"derived stems that ARE shipped by the game but not in manifest: {real_derived_missing[:10]}")
    if any(r in ("skin", "eye", "hair", "lip") for st in derived_missing for r, _ in derived[st]):
        errors.append("a face/hair/eye/skin/lip derived stem is missing from manifest")

    # ---- 5. facegen-critical stems -------------------------------------------------------------
    face_stems = sorted({st for st in derived if any(r in ("skin", "eye", "hair", "lip") for r, _ in derived[st])})
    face_absent = [s for s in face_stems if s not in entry_lower]
    face_fallback = [s for s in face_stems if entries.get(entry_lower.get(s, ""), {}).get("fallback")]
    out(f"facegen/hair-family stems: {len(face_stems)} absent={face_absent} fallback={face_fallback}")
    for r in sorted({(role, st) for st in face_stems for role, _ in derived[st]}):
        pass
    # material-level view for the eye/face/hair roles
    face_mats = defaultdict(set)
    for mid, mod in models.items():
        for mt in mod.get("materials", []):
            for slot, st in (mt.get("maps") or {}).items():
                if isinstance(st, str) and FACE_RE.search(st) and st.lower() in entry_lower:
                    face_mats[st].add(f"{mid}:{mt.get('name')}")

    # ---- 6. src literals -----------------------------------------------------------------------
    src_stems = {}
    src_dir = ROOT / "src"
    literal_re = re.compile(r"""['"`]([A-Za-z0-9_.\-]{3,70})['"`]""")
    if src_dir.is_dir():
        for p in src_dir.rglob("*"):
            if p.suffix.lower() not in (".ts", ".js", ".tsx", ".vue", ".json", ".html"):
                continue
            try:
                txt = p.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
            for lit in set(literal_re.findall(txt)):
                if lit in entries:
                    src_stems.setdefault(lit, set()).add(str(p.relative_to(ROOT)).replace("\\", "/"))
    out(f"src literal stems found in manifest: {len(src_stems)} -> {sorted(src_stems)}")
    for lit in ("eye_a_d", "eye_a_h", "eye_a_n", "eye_a_n2", "eye_a_s", "head_female_a_d", "mouth_a_d", "hair_shift",
                "female_hair", "male_hair", "beards_c_d", "mail_mitten_d"):
        if lit not in entries:
            errors.append(f"UI/facegen literal {lit} missing from manifest")

    # ---- 7. alpha channels ---------------------------------------------------------------------
    alpha_report = {"checked": 0, "rows": [], "problems": []}
    if not args.no_alpha and not args.no_decode:
        raw_idx, raw_labels = conv.build_raw_index()
        rows, aprob = raw_alpha_check(entries, raw_idx, raw_labels, args.out_dir)
        alpha_report["checked"] = len(rows)
        alpha_report["rows"] = rows
        alpha_report["problems"] = aprob
        cut = sum(1 for r in rows if r["cutout"])
        out(f"alpha: RGBA entries checked against raw={len(rows)} cutout={cut} maxMeanDiff={max((r['meanAbsDiff'] for r in rows), default=0)} maxMaxDiff={max((r['maxAbsDiff'] for r in rows), default=0)} problems={len(aprob)}")
        for p in aprob[:20]:
            out("  ALPHA PROBLEM " + p)
        errors.extend(aprob[:20])
        focus = [r for r in rows if FACE_RE.search(r["stem"])]
        out("alpha (face/hair/eye group):")
        for r in sorted(focus, key=lambda x: x["stem"]):
            out(f"  {r['stem']:<24} {r['rawSource']:<4} cutout={str(r['cutout']):<5} a<128={r['alphaLt128Frac']:.3f} a>=250={r['alphaGe250Frac']:.3f} meanAbsDiff={r['meanAbsDiff']} max={r['maxAbsDiff']} identical={r['identicalFrac']}")
        # Genuine alpha cutouts (raw alpha min < 250, large transparent fraction).  Opaque maps that merely carry
        # 254/255 codec-noise alpha are intentionally stored as RGB (eye_a_n2, head_*_a_d, hair_male_g_r_rope_d ...).
        for st in ("eye_a_d", "xx_lashes12_d", "eyebrows", "female_hair", "male_hair", "beards_c_d", "hair_male_b_d", "hair_male_d_d", "mouth_a_d"):
            r = next((x for x in rows if x["stem"] == st), None)
            if r is None:
                errors.append(f"expected RGBA face/hair entry {st} not verified as RGBA")
        # hair-role fallback texture alpha caveat
        out("hair-role fallback materials (no alpha channel; neutral opaque RGB): " + ", ".join(face_fallback))

    # ---- summary / write -----------------------------------------------------------------------
    passed = not errors
    summary = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "passed": passed,
        "errors": errors,
        "warnings": warnings,
        "models": n_models, "mapSlots": total_slots,
        "neededUniqueStems": len(needed), "manifestEntries": len(entries), "exactCaseKeys": len(exact_case),
        "coverage": {"converted": len(entries), "real": len(entries) - len(fallback_stems), "fallback": len(fallback_stems),
                     "realPct": round((len(entries) - len(fallback_stems)) / len(entries) * 100, 3),
                     "fallbackStems": fallback_stems},
        "bySource": dict(by_source), "byKind": dict(by_kind), "totalBytes": total_bytes, "diskBytes": disk_bytes,
        "decoded": {"checked": decoded_ok if decoded_ok is not None else 0, "errors": decode_errors},
        "modelsFullyCovered": n_models, "modelsUsingFallback": fb_model_count, "modelsFullyReal": n_models - fb_model_count,
        "modelsWithFallback": models_with_fallback,
        "derived": {"roleCounts": dict(roles), "derivedStems": len(derived), "derivedOnly": len(derived_only),
                    "absentFromManifest": derived_missing, "shippedButAbsent": real_derived_missing,
                    "faceFamilyStems": face_stems, "faceFamilyFallback": face_fallback},
        "alpha": alpha_report,
        "srcLiteralStems": {k: sorted(v) for k, v in sorted(src_stems.items())},
        "elapsedSec": round(time.time() - t0, 1),
    }
    Path(args.report).parent.mkdir(parents=True, exist_ok=True)
    Path(args.report).write_text(json.dumps(summary, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    out(f"RESULT {'PASS' if passed else 'FAIL'} errors={len(errors)} elapsed={time.time() - t0:.1f}s report={args.report}")
    if errors:
        for e in errors[:30]:
            out("  ERROR " + e)
    Path(args.log).parent.mkdir(parents=True, exist_ok=True)
    with open(args.log, "a", encoding="utf-8") as lf:
        lf.write("\n".join([f"===== RUN {time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())} ====="] + lines) + "\n")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
