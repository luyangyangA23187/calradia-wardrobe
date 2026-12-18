"""Convert the 33 CalradiaKingdomExpansion wearable meshes and their mod textures to CW2M v2.

The upstream TpacTool DAE exporter used by this pipeline does not serialize
material libraries for every CKE mesh, so the material/texture bindings come
from the asset-manager probe (`cke_materials.json`).  Runtime manifest entries
are merged into public/assets/manifest.json, leaving the 71 official models in
place.
"""
from __future__ import annotations

import json
import re
import struct
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image

PROJECT = Path(__file__).resolve().parents[2]
RAW = PROJECT.parent / "_scratch" / "bannerlord-assets"
OUT = PROJECT / "public" / "assets"
NS = {"c": "http://www.collada.org/2005/11/COLLADASchema"}
MAGIC = b"CW2M"
TEX_MAX = 1024


def read_source(mesh: ET.Element) -> dict[str, np.ndarray]:
    srcmap = {s.get("id"): s for s in mesh.findall("c:source", NS)}
    vertices = mesh.find("c:vertices", NS)
    out: dict[str, np.ndarray] = {}
    if vertices is None:
        return out
    for inp in vertices.findall("c:input", NS):
        sem = inp.get("semantic")
        if sem not in ("POSITION", "NORMAL", "TEXCOORD"):
            continue
        arr = srcmap[inp.get("source").lstrip("#")].find("c:float_array", NS)
        values = np.fromstring(arr.text, sep=" ", dtype=np.float32)
        if sem == "TEXCOORD":
            out[sem] = values.reshape(-1, 2)
        else:
            out[sem] = values.reshape(-1, 3)
    return out


def safe_tex_stem(name: str) -> str:
    return "cke_" + re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")


def main() -> None:
    materials_raw = json.loads((RAW / "cke_materials.json").read_text(encoding="utf-8"))
    # `.1` is the second material slot of a multi-material metamesh. Both slots
    # share the same diffuse in the CKE catalogue, so bind them to the base entry.
    materials = {k: v for k, v in materials_raw.items() if not k.endswith(".1")}

    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest.setdefault("sources", {})["cke"] = {
        "module": "CalradiaKingdomExpansion (installed mod)",
        "models": len(materials),
        "textures": len({v["tex"].get("0", {}).get("name") for v in materials.values()}),
    }

    # ------------------------------------------------------------------ textures
    (OUT / "tex").mkdir(parents=True, exist_ok=True)
    tex_keys: dict[str, str] = {}
    for mesh, meta in materials.items():
        original = meta["tex"].get("0", {}).get("name")
        if not original:
            raise RuntimeError(f"{mesh}: missing diffuse slot 0")
        if original in tex_keys:
            continue
        src = RAW / "cke_tex" / f"{original}.png"
        if not src.exists():
            raise RuntimeError(f"missing extracted mod texture: {src}")
        stem = safe_tex_stem(original)
        im = Image.open(src).convert("RGB")
        # Store original dimensions before downsizing in the manifest so the
        # web size never hides what the game's mod actually shipped.
        original_size = list(im.size)
        if max(im.size) > TEX_MAX:
            r = TEX_MAX / max(im.size)
            im = im.resize((round(im.width * r), round(im.height * r)), Image.Resampling.LANCZOS)
        target = OUT / "tex" / f"{stem}.webp"
        im.save(target, "WEBP", quality=86, method=4)
        tex_keys[original] = stem
        manifest["textures"][stem] = {
            "file": f"tex/{stem}.webp",
            "width": im.width,
            "height": im.height,
            "originalSize": original_size,
            "hasAlpha": False,
            "bytes": target.stat().st_size,
            "source": f"CalradiaKingdomExpansion / {original}.png",
        }
        print(f"TEX {stem}: {im.width}x{im.height} {target.stat().st_size // 1024}KB <- {original}")

    # -------------------------------------------------------------------- models
    for mesh, meta in materials.items():
        dae = RAW / "cke_raw" / f"{mesh}.dae"
        root = ET.parse(dae).getroot()
        geoms = root.find("c:library_geometries", NS).findall("c:geometry", NS)
        base = next(g for g in geoms if g.get("id") == "meshId0")
        geom = base.find("c:mesh", NS)
        src = read_source(geom)
        positions, normals, uv = src["POSITION"], src["NORMAL"], src["TEXCOORD"]
        n = len(positions)
        if len(normals) != n or len(uv) != n:
            raise RuntimeError(f"{mesh}: inconsistent vertex sources {n}/{len(normals)}/{len(uv)}")
        pos_three = np.column_stack([positions[:, 0], positions[:, 2], -positions[:, 1]]).astype(np.float32)
        nor_three = np.column_stack([normals[:, 0], normals[:, 2], -normals[:, 1]]).astype(np.float32)
        uv_three = uv.copy()

        # Collapse the exported material buckets into a single bound material.
        # The two-slot CKE armors use matching diffuse on both slots.
        chunks, submeshes, start = [], [], 0
        for tri in geom.findall("c:triangles", NS):
            p = tri.find("c:p", NS)
            if p is None or not (p.text or "").strip():
                continue
            idx = np.fromstring(p.text, sep=" ", dtype=np.int64).reshape(-1, 3)
            indices = idx.reshape(-1).astype(np.uint32)
            chunks.append(indices)
            count = int(indices.size)
            if submeshes and submeshes[-1][0] + submeshes[-1][1] == start:
                submeshes[-1][1] += count
            else:
                submeshes.append([start, count, 0])
            start += count
        if not chunks:
            raise RuntimeError("no triangles: " + mesh)
        idx_all = np.concatenate(chunks).astype(np.uint32)
        if idx_all.max() >= n:
            raise RuntimeError(f"{mesh}: bad index max {idx_all.max()} >= {n}")

        original_diffuse = meta["tex"]["0"]["name"]
        material = {
            "name": "cke:" + meta["mat"],
            "map": tex_keys[original_diffuse],
            "sourceMaterial": meta["mat"],
            "sourceTexture": original_diffuse,
        }
        parts = [
            MAGIC,
            struct.pack("<6I", 2, n, int(idx_all.size), len(submeshes), 0, 0),
            pos_three.astype("<f4").tobytes(),
            nor_three.astype("<f4").tobytes(),
            uv_three.astype("<f4").tobytes(),
            idx_all.astype("<u4").tobytes(),
        ]
        for s0, cnt, mi in submeshes:
            parts.append(struct.pack("<3I", s0, cnt, mi))
        blob = b"".join(parts)
        (OUT / "models" / f"{mesh}.bin").write_bytes(blob)
        manifest["models"][mesh] = {
            "file": f"models/{mesh}.bin",
            "vertexCount": int(n),
            "triangleCount": int(idx_all.size // 3),
            "bytes": len(blob),
            "materials": [material],
            "morphs": [],
            "source": "CalradiaKingdomExpansion / " + mesh + ".dae",
        }
        print(f"MODEL {mesh}: {n}v {idx_all.size // 3}t {len(blob) // 1024}KB <- {meta['mat']} / {original_diffuse}")

    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"DONE models={len(manifest['models'])} textures={len(manifest['textures'])}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # make pipeline failures obvious in CI / terminal logs
        print("ERROR:", exc, file=sys.stderr)
        raise
