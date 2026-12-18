"""Build the complete CW3M character library from the Bannerlord asset export.

Reads all exported DAEs (official + NavalDLC items and CKE content), the official
human base meshes and the real material metadata. Geometry is written losslessly;
textures are converted separately at their original resolution by
`convert_textures_v3.py`.
"""
from __future__ import annotations

import json
import os
import re
import struct
import time
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np

PROJECT = Path(__file__).resolve().parents[2]
B = Path(os.environ.get("BANNERLORD_ATELIER_RAW", str(PROJECT.parent / "_scratch" / "bannerlord-assets")))
ATLAS = PROJECT.parent / "_scratch" / "atlas-full"
OUT = Path(os.environ.get("BANNERLORD_ATELIER_OUT", str(PROJECT / "public" / "assets" / "v3")))
DAE_EXPORT = ATLAS / "dae"
NS = {"c": "http://www.collada.org/2005/11/COLLADASchema"}
MAGIC = b"CW3M"
HEAD_KEYS = ["head_female", "head_male"]


def read_source(mesh):
    srcmap = {s.get("id"): s for s in mesh.findall("c:source", NS)}
    verts = mesh.find("c:vertices", NS)
    out = {}
    for inp in verts.findall("c:input", NS):
        sem = inp.get("semantic")
        if sem in ("POSITION", "NORMAL", "TEXCOORD"):
            arr = srcmap[inp.get("source").lstrip("#")].find("c:float_array", NS)
            a = np.fromstring(arr.text, sep=" ", dtype=np.float32)
            out[sem] = a.reshape(-1, 3 if sem != "TEXCOORD" else 2)
    return out


def parse_dae(dae: Path, with_morphs: bool):
    root = ET.parse(dae).getroot()
    geoms = root.find("c:library_geometries", NS).findall("c:geometry", NS)
    base = next((g for g in geoms if g.get("id") == "meshId0"), None)
    if base is None:
        # Some exporters prefix the geometry id; prefer the first non-morph geometry.
        base = next((g for g in geoms if "morph" not in (g.get("id") or "")), None)
    if base is None:
        raise RuntimeError("no base geometry")
    mesh = base.find("c:mesh", NS)
    src = read_source(mesh)
    positions, normals, uv = src["POSITION"], src["NORMAL"], src["TEXCOORD"]
    n = len(positions)
    if not (len(normals) == n == len(uv)):
        raise RuntimeError(f"inconsistent vertex sources {n}/{len(normals)}/{len(uv)}")
    # Z-up / +Y forward to Three.js Y-up / -Z forward, mirrored on Z to face camera.
    pos = np.column_stack([positions[:, 0], positions[:, 2], -positions[:, 1]]).astype("<f4")
    nor = np.column_stack([normals[:, 0], normals[:, 2], -normals[:, 1]]).astype("<f4")
    # COLLADA/TpacTool UV origin is top-left, texture.flipY=false at runtime.
    uv = uv.astype("<f4")
    mat_names, submeshes, chunks = [], [], []
    start = 0
    for tri in mesh.findall("c:triangles", NS):
        p = tri.find("c:p", NS)
        if p is None or not (p.text or "").strip():
            continue
        idx = np.fromstring(p.text, sep=" ", dtype=np.int64).reshape(-1, 3)
        # TpacTool omits the material attribute on some first/merged primitives.
        # Keep each anonymous primitive distinct; make_materials resolves it
        # against the ordered material list exported in export_meta.json.
        mat_name = tri.get("material") or "__AUTO__"
        if mat_name not in mat_names:
            mat_names.append(mat_name)
        mi = mat_names.index(mat_name)
        chunks.append(idx.reshape(-1).astype("<u4"))
        count = idx.size
        if submeshes and submeshes[-1][2] == mi and submeshes[-1][0] + submeshes[-1][1] == start:
            submeshes[-1][1] += count
        else:
            submeshes.append([start, count, mi])
        start += count
    if not chunks:
        raise RuntimeError("no triangles")
    indices = np.concatenate(chunks)
    if int(indices.max()) >= n:
        raise RuntimeError(f"index out of range {int(indices.max())} >= {n}")
    morph_names, morph_deltas = [], []
    if with_morphs:
        by_idx = {}
        for g in geoms:
            m = re.search(r"(?:_morph)(\d+)$", g.get("id") or "")
            if m:
                by_idx[int(m.group(1))] = g
        for i in sorted(by_idx):
            g = by_idx[i]
            ts = read_source(g.find("c:mesh", NS))["POSITION"]
            if len(ts) != n:
                raise RuntimeError(f"morph {i} vertex mismatch {len(ts)} != {n}")
            d = np.zeros((n, 3), dtype="<f4")
            d[:, 0] = ts[:, 0] - positions[:, 0]
            d[:, 1] = ts[:, 2] - positions[:, 2]
            d[:, 2] = -(ts[:, 1] - positions[:, 1])
            morph_deltas.append(d.astype("<f4").tobytes())
            morph_names.append(re.sub(r"_\d+$", "", g.get("name") or f"morph_{i}"))
    return pos, nor, uv, indices, submeshes, mat_names, morph_names, morph_deltas


def normalize_material_name(name: str):
    if name.endswith("-material"):
        return name[: -len("-material")]
    return name


def slot_maps(raw_tex: dict):
    slot_key = {"0": "d", "1": "c", "2": "n", "4": "s"}
    maps = {}
    for sk, tex in (raw_tex or {}).items():
        if not tex.get("name"):
            continue
        key = slot_key.get(str(sk), "slot" + str(sk))
        if key in maps:
            key += "_b"
        maps[key] = tex["name"]
    return maps


def make_materials(key: str, mat_names: list[str], info: dict, base_old_mats: dict):
    materials = []
    meta_mats = info.get("materials", {})
    explicit = {normalize_material_name(x) for x in mat_names if x != "__AUTO__"}
    auto_meta = [m for m in meta_mats if m not in explicit]
    auto_i = 0
    for raw_name in mat_names:
        norm = normalize_material_name(raw_name)
        if raw_name == "__AUTO__":
            chosen = auto_meta[auto_i] if auto_i < len(auto_meta) else None
            auto_i += 1
            m = meta_mats.get(chosen) if chosen else None
        else:
            m = meta_mats.get(norm) or (next(iter(meta_mats.values())) if len(meta_mats) == 1 else None)
        if m is None and key in base_old_mats:
            old = next((x for x in base_old_mats[key] if x.get("name") == raw_name), None)
            materials.append({"name": raw_name, "maps": {"d": old.get("map")} if old and old.get("map") else {}, "alpha": 0.0})
            continue
        if m is None:
            # Some exports use a named material that metadata didn't carry; fall back to empty maps.
            materials.append({"name": raw_name, "maps": {}, "alpha": 0.0})
            continue
        materials.append({"name": raw_name, "maps": slot_maps(m.get("tex", {})), "alpha": float(m.get("alpha", 0.0))})
    return materials


def build_model(key: str, dae: Path, with_morphs: bool, info: dict, base_old_mats: dict):
    pos, nor, uv, indices, submeshes, mat_names, morph_names, morph_deltas = parse_dae(dae, with_morphs)
    materials = make_materials(key, mat_names, info, base_old_mats)
    n = len(pos)
    parts = [
        MAGIC,
        struct.pack("<6I", 3, n, int(indices.size), len(submeshes), len(morph_names), 0),
        pos.tobytes(), nor.tobytes(), uv.tobytes(), indices.astype("<u4").tobytes(),
    ]
    for s0, count, mi in submeshes:
        parts.append(struct.pack("<3I", s0, count, mi))
    parts.extend(morph_deltas)
    blob = b"".join(parts)
    (OUT / "models").mkdir(parents=True, exist_ok=True)
    (OUT / "models" / f"{key}.bin").write_bytes(blob)
    return {
        "file": f"models/{key}.bin", "vertexCount": n, "triangleCount": int(indices.size // 3),
        "bytes": len(blob), "materials": materials, "morphs": morph_names,
        "morphCount": len(morph_names),
    }


def main():
    t0 = time.time()
    OUT.mkdir(parents=True, exist_ok=True)
    metadata = json.loads((ATLAS / "export_meta.json").read_text(encoding="utf8"))
    meta_assets: dict = metadata["assets"]
    old_manifest = json.loads((PROJECT / "public" / "assets" / "manifest.json").read_text(encoding="utf8"))
    old_mats = {k: v.get("materials", []) for k, v in old_manifest.get("models", {}).items()}
    models = {}
    errors = []
    # 1) Official base characters (with all 101 FaceGen morphs on the heads).
    base_files = {
        "head_female": B / "export_raw" / "head_female_a.dae", "head_male": B / "export_raw" / "head_male_a.dae",
        "body_female": B / "export_raw" / "body_female_a.dae", "body_male": B / "export_raw" / "body_male_a.dae",
        "hands_female": B / "export_raw" / "hands_female_a.dae", "hands_male": B / "export_raw" / "hands_male_a.dae",
        "feet_female": B / "export_raw" / "feet_female_a.dae", "feet_male": B / "export_raw" / "feet_male_a.dae",
    }
    for key, path in base_files.items():
        try:
            models[key] = build_model(key, path, key in HEAD_KEYS, {}, old_mats)
            print(f"MODEL {key}: {models[key]['vertexCount']}v {models[key]['triangleCount']}t morphs={models[key]['morphCount']}", flush=True)
        except Exception as ex:
            errors.append({"key": key, "error": str(ex)})
            print("ERROR", key, ex, flush=True)
    # 2) Every exported wearable/appearance asset. Same keys as export_meta / source index.
    all_keys = sorted(meta_assets)
    for i, key in enumerate(all_keys):
        info = meta_assets[key]
        path = DAE_EXPORT / f"{key}.dae"
        if not path.exists():
            errors.append({"key": key, "error": "DAE missing"})
            continue
        try:
            models[key] = build_model(key, path, False, info, old_mats)
            if (i + 1) % 50 == 0 or i == 0:
                print(f"PROGRESS {i+1}/{len(all_keys)} last={key} v={models[key]['vertexCount']} elapsed={time.time()-t0:.0f}s", flush=True)
        except Exception as ex:
            errors.append({"key": key, "error": str(ex)})
            print("ERROR", key, ex, flush=True)
    result = {"version": 3, "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"), "models": models, "errors": errors}
    (OUT / "models.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    total_v = sum(m["vertexCount"] for m in models.values())
    total_t = sum(m["triangleCount"] for m in models.values())
    total_b = sum(m["bytes"] for m in models.values())
    print(f"DONE models={len(models)} errors={len(errors)} verts={total_v} tris={total_t} bytes={total_b} elapsed={time.time()-t0:.0f}s", flush=True)


if __name__ == "__main__":
    main()
