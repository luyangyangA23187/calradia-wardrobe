#!/usr/bin/env python3
"""Build the two Calradia Atelier resource packs from the current public assets."""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import sys
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
V4 = PUBLIC / "assets" / "v4"
RELEASE = ROOT / "release"
VERSION = "4.0.0"
GAME_VERSION = "1.5.7"
PACK_SCHEMA = "calradia-atelier-pack/1"
APPEARANCE_ZIP = f"calradia-atelier-appearance-{VERSION}.zip"
EQUIPMENT_ZIP = f"calradia-atelier-equipment-{VERSION}.zip"
STORE_SUFFIXES = {".webp", ".png", ".jpg", ".jpeg", ".hdr"}


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def json_bytes(value) -> bytes:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def digest_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(4 * 1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def v4_rel(entry_file: str) -> str:
    return f"assets/v4/{entry_file}"


def model_stems(model: dict) -> set[str]:
    stems: set[str] = set()
    for material in model.get("materials", []) or []:
        for stem in (material.get("maps") or {}).values():
            if isinstance(stem, str) and stem:
                stems.add(stem)
    return stems


def load_sources():
    catalog = load_json(V4 / "catalog.json")
    models = load_json(V4 / "models.json")
    textures = load_json(V4 / "textures_v4.json")
    native_tabs = load_json(V4 / "native_tabs.json")
    facegen_spec = load_json(V4 / "facegen-spec.json")
    return catalog, models, textures, native_tabs, facegen_spec


def partition(catalog, models, textures):
    model_map = models["models"]
    texture_stems = {k for k in textures if not k.startswith("_")}
    armor_refs: set[str] = set()
    missing_refs: list[str] = []
    for row in catalog["armor"]:
        refs = [row.get("equippedMesh"), (row.get("attrs") or {}).get("mesh")]
        refs += [ref.get("name") for ref in (row.get("meshRefs") or [])]
        for name in refs:
            if not name:
                continue
            armor_refs.add(name)
            if name not in model_map:
                missing_refs.append(name)
    if missing_refs:
        raise RuntimeError(f"armor references missing models: {sorted(set(missing_refs))[:10]}")
    eq_models = {name for name, model in model_map.items() if model.get("set") == "armor"}
    if eq_models != armor_refs:
        raise RuntimeError(
            f"armor model boundary mismatch: set-only={sorted(eq_models - armor_refs)[:10]}, "
            f"refs-only={sorted(armor_refs - eq_models)[:10]}"
        )
    app_models = set(model_map) - eq_models

    eq_stems: set[str] = set()
    app_stems: set[str] = set()
    missing_stems: list[str] = []
    for name in eq_models:
        for stem in model_stems(model_map[name]):
            (eq_stems if stem in texture_stems else missing_stems).add(stem)
    for name in app_models:
        for stem in model_stems(model_map[name]):
            (app_stems if stem in texture_stems else missing_stems).add(stem)
    if missing_stems:
        raise RuntimeError(f"models reference stems missing from texture manifest: {sorted(missing_stems)[:10]}")
    # Two utility textures are shared by both sets. They travel with the required
    # appearance pack so the optional equipment pack can rely on them.
    shared_stems = eq_stems & app_stems
    eq_stems = eq_stems - app_stems
    print(f"shared utility textures shipped with appearance: {sorted(shared_stems)}", flush=True)
    if eq_stems | app_stems != texture_stems:
        raise RuntimeError(
            f"texture boundary does not partition manifest: unused={sorted(texture_stems - eq_stems - app_stems)[:10]}"
        )
    for model_name, model in model_map.items():
        if not (V4 / model["file"]).is_file():
            raise FileNotFoundError(V4 / model["file"])
    for stem in texture_stems:
        if not (V4 / textures[stem]["file"]).is_file():
            raise FileNotFoundError(V4 / textures[stem]["file"])
    return app_models, eq_models, app_stems, eq_stems, model_map, texture_stems


def adjust_texture_coverage(original: dict, included: set[str], model_names: set[str], model_map: dict) -> dict:
    cov = copy.deepcopy(original["_coverage"])
    missing = set(cov.get("missing", [])) & included
    fallback = set(cov.get("fallbackStems", [])) & included
    cov["neededUniqueStems"] = len(included)
    cov["converted"] = len(included)
    cov["convertedReal"] = len(included - missing)
    cov["fallbackCount"] = len(fallback)
    cov["missing"] = sorted(missing)
    cov["fallbackStems"] = sorted(fallback)
    cov["pending"] = []
    if "fallbackDetails" in cov:
        cov["fallbackDetails"] = [d for d in cov["fallbackDetails"] if d.get("stem") in fallback]
    entries = [original[s] for s in included]
    cov["totalBytes"] = sum(int(e.get("bytes", 0)) for e in entries)
    by_source: dict[str, int] = {}
    by_kind: dict[str, int] = {}
    for stem in included:
        entry = original[stem]
        by_source[entry.get("source", "unknown")] = by_source.get(entry.get("source", "unknown"), 0) + 1
        by_kind[entry.get("kind", "other")] = by_kind.get(entry.get("kind", "other"), 0) + 1
    cov["bySource"] = by_source
    cov["byKind"] = by_kind
    cov["realCoveragePct"] = round(100.0 * cov["convertedReal"] / len(included), 3) if included else 100.0
    fully_real = 0
    fully_covered = 0
    maps_total = 0
    maps_resolved = 0
    for name in model_names:
        stems = model_stems(model_map[name])
        maps_total += sum(
            1
            for material in (model_map[name].get("materials") or [])
            for stem in (material.get("maps") or {}).values()
            if isinstance(stem, str) and stem
        )
        maps_resolved += sum(
            1
            for material in (model_map[name].get("materials") or [])
            for stem in (material.get("maps") or {}).values()
            if isinstance(stem, str) and stem in original
        )
        if stems and not (stems & fallback):
            fully_real += 1
        if stems <= set(original) - {"_coverage"}:
            fully_covered += 1
    cov["modelsTotal"] = len(model_names)
    cov["modelsFullyCovered"] = fully_covered
    cov["modelsFullyReal"] = fully_real
    cov["mapsTotal"] = maps_total
    cov["mapsResolved"] = maps_resolved
    # complete means every required stem has a WebP (real pixels or the declared
    # neutral fallback). Fallback stems stay listed in missing/fallbackStems.
    cov["complete"] = len(included) > 0 and cov["converted"] == len(included) and not cov["pending"]
    return cov


def write_zip(zip_path: Path, entries: list[tuple[str, Path | bytes | None]], progress_every: int = 120):
    tmp = zip_path.with_suffix(zip_path.suffix + ".tmp")
    if tmp.exists():
        tmp.unlink()
    started = time.time()
    with zipfile.ZipFile(tmp, "w", allowZip64=True) as zf:
        for index, (arcname, payload) in enumerate(entries, 1):
            if isinstance(payload, (bytes, bytearray)):
                suffix = Path(arcname).suffix.lower()
                compress = zipfile.ZIP_STORED if suffix in STORE_SUFFIXES else zipfile.ZIP_DEFLATED
                zf.writestr(arcname, payload, compress_type=compress, compresslevel=3 if compress == zipfile.ZIP_DEFLATED else None)
            else:
                suffix = payload.suffix.lower()
                compress = zipfile.ZIP_STORED if suffix in STORE_SUFFIXES else zipfile.ZIP_DEFLATED
                zf.write(payload, arcname, compress_type=compress, compresslevel=3 if compress == zipfile.ZIP_DEFLATED else None)
            if progress_every and (index % progress_every == 0 or index == len(entries)):
                print(f"  packed {index}/{len(entries)} ({time.time() - started:.1f}s)", flush=True)
    tmp.replace(zip_path)


def build(dry_run: bool = False):
    catalog, models, textures, native_tabs, facegen_spec = load_sources()
    app_models, eq_models, app_stems, eq_stems, model_map, all_stems = partition(catalog, models, textures)
    print(
        f"partition: models app={len(app_models)} eq={len(eq_models)}; textures app={len(app_stems)} "
        f"eq={len(eq_stems)}; armorRows={len(catalog['armor'])} items={len(catalog['items'])} "
        f"crafted={len(catalog.get('craftedItems', []))}",
        flush=True,
    )
    generated_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    generated_day = time.strftime("%Y-%m-%d", time.gmtime())
    overrides: dict[str, bytes] = {}

    # ----- appearance JSONs -----
    app_cat = copy.deepcopy(catalog)
    app_cat["armor"] = []
    app_cat["items"] = []
    app_cat["craftedItems"] = []
    app_cat["equipmentAssets"] = {}
    app_cat["armorBySlot"] = {slot: 0 for slot in (catalog.get("armorBySlot") or {})}
    orig_counts = catalog.get("counts") or {}
    app_cat["counts"] = {
        "armor": 0,
        "items": 0,
        "craftedItems": 0,
        "appearanceItems": len(catalog.get("appearanceItems") or []),
        "skins": len(catalog.get("skins") or []),
        "armorBySlot": app_cat["armorBySlot"],
        "packagedAppearanceOnly": True,
        "fullCatalogCounts": orig_counts,
    }
    app_cat["packagedWith"] = {"appearancePack": VERSION, "equipmentIncluded": False}
    overrides["assets/v4/catalog.json"] = json_bytes(app_cat)

    app_models_doc = copy.deepcopy(models)
    app_models_doc["models"] = {name: models["models"][name] for name in sorted(app_models)}
    app_models_doc["counts"] = {
        "models": len(app_models),
        "bytes": sum(int(models["models"][name].get("bytes", 0)) for name in app_models),
        "packagedAppearanceOnly": True,
    }
    app_models_doc["packagedWith"] = {"appearancePack": VERSION, "equipmentIncluded": False}
    overrides["assets/v4/models.json"] = json_bytes(app_models_doc)

    app_tex = {stem: textures[stem] for stem in sorted(app_stems)}
    app_tex["_coverage"] = adjust_texture_coverage(textures, app_stems, app_models, model_map)
    app_tex["_packaging"] = {"appearancePack": VERSION, "equipmentIncluded": False}
    overrides["assets/v4/textures_v4.json"] = json_bytes(app_tex)

    # ----- equipment JSON -----
    equipment = {
        "schema": "calradia-atelier-equipment/1",
        "version": VERSION,
        "gameVersion": GAME_VERSION,
        "generatedAt": generated_at,
        "description": "Calradia Atelier equipment pack: all 1300 armored definitions and their real meshes/textures.",
        "counts": {
            "armor": len(catalog["armor"]),
            "items": len(catalog["items"]),
            "craftedItems": len(catalog.get("craftedItems", [])),
            "models": len(eq_models),
            "textures": len(eq_stems),
            "armorBySlot": catalog.get("armorBySlot") or {},
        },
        "armor": catalog["armor"],
        "items": catalog["items"],
        "craftedItems": catalog.get("craftedItems", []),
        "equipmentAssets": catalog.get("equipmentAssets") or {},
        "modelManifest": catalog.get("modelManifest"),
        "textureIndex": catalog.get("textureIndex"),
        "models": {name: models["models"][name] for name in sorted(eq_models)},
        "textures": {stem: textures[stem] for stem in sorted(eq_stems)},
        "_coverage": adjust_texture_coverage(textures, eq_stems, eq_models, model_map),
    }
    overrides["assets/v4/equipment.json"] = json_bytes(equipment)

    # ----- file lists -----
    ui_files = sorted(p.relative_to(PUBLIC).as_posix() for p in (PUBLIC / "assets" / "ui").rglob("*") if p.is_file())
    env_files = sorted(p.relative_to(PUBLIC).as_posix() for p in (PUBLIC / "assets" / "env").rglob("*") if p.is_file())
    app_json = ["assets/v4/catalog.json", "assets/v4/models.json", "assets/v4/textures_v4.json", "assets/v4/native_tabs.json", "assets/v4/facegen-spec.json"]
    app_bin = [v4_rel(model_map[name]["file"]) for name in sorted(app_models)]
    app_webp = [v4_rel(textures[stem]["file"]) for stem in sorted(app_stems)]
    app_files = app_json + ui_files + env_files + app_bin + app_webp
    eq_files = ["assets/v4/equipment.json"] + [v4_rel(model_map[name]["file"]) for name in sorted(eq_models)] + [v4_rel(textures[stem]["file"]) for stem in sorted(eq_stems)]
    if set(app_files) & set(eq_files):
        raise RuntimeError(f"package path overlap: {sorted(set(app_files) & set(eq_files))[:10]}")
    for rel in app_files + eq_files:
        if rel not in overrides and not (PUBLIC / rel).is_file():
            raise FileNotFoundError(PUBLIC / rel)
    if not dry_run:
        missing_ui = [rel for rel in app_json if not (V4 / Path(rel).name).is_file() and rel not in overrides]
        if missing_ui:
            raise FileNotFoundError(missing_ui)

    def file_entries(paths: list[str]):
        result = []
        total = 0
        for rel in paths:
            if rel in overrides:
                data = overrides[rel]
                size = len(data)
                sha = hashlib.sha256(data).hexdigest()
            else:
                source = PUBLIC / rel
                size = source.stat().st_size
                sha = digest_file(source)
            total += size
            result.append({"path": rel, "bytes": size, "sha256": sha})
        return result, total

    app_file_entries, app_total = file_entries(app_files)
    eq_file_entries, eq_total = file_entries(eq_files)
    app_summary = {
        "models": len(app_models),
        "textures": len(app_stems),
        "uiFiles": len(ui_files),
        "envFiles": len(env_files),
        "skins": len(native_tabs.get("skins") or []) + len(facegen_spec.get("skins") or []),
        "armor": 0,
    }
    eq_summary = {
        "armor": len(catalog["armor"]),
        "items": len(catalog["items"]),
        "craftedItems": len(catalog.get("craftedItems", [])),
        "models": len(eq_models),
        "textures": len(eq_stems),
        "modules": sorted({row.get("module") for row in catalog["armor"] if row.get("module")}),
    }
    app_manifest = {
        "schema": PACK_SCHEMA,
        "kind": "appearance",
        "name": "卡拉克迪亚工坊 · 捏脸包",
        "nameEn": "Calradia Atelier — Appearance Pack",
        "version": VERSION,
        "appVersion": VERSION,
        "gameVersion": GAME_VERSION,
        "generatedAt": generated_at,
        "required": True,
        "description": "原版＋Mod 的真实皮肤、脸部形变/毛发/捏脸控制器、原生 UI 与 PBR 环境贴图。装备包可另行安装。",
        "summary": app_summary,
        "totalBytes": app_total,
        "files": app_file_entries,
    }
    eq_manifest = {
        "schema": PACK_SCHEMA,
        "kind": "equipment",
        "name": "卡拉克迪亚工坊 · 装备包",
        "nameEn": "Calradia Atelier — Equipment Pack",
        "version": VERSION,
        "appVersion": VERSION,
        "gameVersion": GAME_VERSION,
        "generatedAt": generated_at,
        "required": False,
        "description": "全部 1300 条合法护甲定义（含头饰/披风/肩甲/上装/手部/腿装）及真实网格与 PBR 贴图。",
        "summary": eq_summary,
        "totalBytes": eq_total,
        "files": eq_file_entries,
    }
    app_manifest_bytes = json_bytes(app_manifest)
    eq_manifest_bytes = json_bytes(eq_manifest)
    print(f"appearance: {len(app_files)} files, {app_total:,} B; equipment: {len(eq_files)} files, {eq_total:,} B", flush=True)

    if dry_run:
        return
    RELEASE.mkdir(exist_ok=True)
    (RELEASE / "manifests").mkdir(exist_ok=True)
    (RELEASE / "manifests" / "appearance.json").write_bytes(app_manifest_bytes)
    (RELEASE / "manifests" / "equipment.json").write_bytes(eq_manifest_bytes)
    for kind, manifest, manifest_bytes, files in (
        ("appearance", app_manifest, app_manifest_bytes, app_files),
        ("equipment", eq_manifest, eq_manifest_bytes, eq_files),
    ):
        target = RELEASE / (APPEARANCE_ZIP if kind == "appearance" else EQUIPMENT_ZIP)
        entries: list[tuple[str, Path | bytes | None]] = [
            ("public/packs/" + kind + ".json", manifest_bytes),
        ]
        for rel in files:
            entries.append(("public/" + rel, overrides[rel] if rel in overrides else PUBLIC / rel))
        print(f"writing {target.name} ({len(entries)} entries)...", flush=True)
        write_zip(target, entries)
        print(f"  done {target.name}: {target.stat().st_size:,} B", flush=True)
    checksums = []
    for name in (APPEARANCE_ZIP, EQUIPMENT_ZIP):
        checksums.append(f"{digest_file(RELEASE / name)}  {name}")
    (RELEASE / "checksums.sha256").write_text("\n".join(checksums) + "\n", encoding="utf-8")
    info = {
        "version": VERSION,
        "generatedAt": generated_at,
        "appearance": {"file": APPEARANCE_ZIP, "bytes": (RELEASE / APPEARANCE_ZIP).stat().st_size, "sha256": checksums[0].split()[0], "summary": app_summary},
        "equipment": {"file": EQUIPMENT_ZIP, "bytes": (RELEASE / EQUIPMENT_ZIP).stat().st_size, "sha256": checksums[1].split()[0], "summary": eq_summary},
    }
    (RELEASE / "packages.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(info, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    try:
        build(dry_run=args.dry_run)
    except Exception as exc:  # noqa: BLE001 - CLI boundary
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
