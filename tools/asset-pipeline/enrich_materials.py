"""Attach original Bannerlord shader, flags and coefficient metadata to v3 models.

`_scratch/matdump_all.txt` comes from MatProbe (`mats .`) over the installed
Modules tree. Materials in models.json came from export_meta GUIDs; this script
resolves them so the WebGL renderer can honour specular/metallic/face/hair/eye
shader families and the official specular/gloss/AO coefficients.
"""
from __future__ import annotations
import json, re, sys, shutil
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[2]
OUT = PROJECT / "public" / "assets" / "v3"
ATLAS = PROJECT.parent / "_scratch" / "atlas-full"
DUMP = PROJECT.parent / "_scratch" / "matdump_all.txt"

F = r"-?\d+(?:\.\d+)?(?:e[+-]?\d+)?"


def parse_dump():
    by_guid, by_name = {}, {}
    cur = None
    for line in DUMP.read_text(encoding="utf8", errors="ignore").splitlines():
        if line.startswith("MATERIAL "):
            m = re.match(r"MATERIAL (.+) guid=([0-9a-f-]+)", line)
            if not m:
                cur = None; continue
            cur = by_guid.setdefault(m.group(2), {"name": m.group(1), "guid": m.group(2)})
            by_name.setdefault(m.group(1), cur)
        elif cur is not None:
            if line.startswith("  shader="):
                m = re.search(r"shaderName=(\S+) shaderType=(\S+) blend=(\S+) alphaTest=(" + F + ")", line)
                if m:
                    cur["shader"] = m.group(1); cur["blend"] = m.group(3); cur["alphaTest"] = float(m.group(4))
            elif line.startswith("  shaderMaterialFlags="):
                m = re.search(r"shaderMaterialFlags=\[([^\]]*)\] flags=\[([^\]]*)\]", line)
                if m:
                    cur["shaderFlags"] = [x for x in m.group(1).split(",") if x]; cur["flags"] = [x for x in m.group(2).split(",") if x]
            elif line.startswith("  extra:"):
                ex = {}
                for kv in line[len("  extra:"):].split():
                    if "=" in kv:
                        k, v = kv.split("=", 1)
                        try: ex[k] = float(v)
                        except ValueError: pass
                cur["extra"] = ex
            elif line.startswith("  meshVectorArgument="):
                m = re.findall(r"\((" + F + "),(" + F + "),(" + F + "),(" + F + ")\)", line)
                if len(m) >= 2:
                    cur["meshArgument"] = [[float(x) for x in g] for g in m[:2]]
    return by_guid, by_name


def pick_guid(key, mat, info, md):
    """Resolve a material to a dumped GUID via matching texture slots."""
    maps = mat.get("maps", {})
    best = None
    if info:
        for mn, mv in (info.get("materials") or {}).items():
            tex = mv.get("tex") or {}
            names = {x.get("name") for x in tex.values() if isinstance(x, dict)}
            score = sum(1 for v in maps.values() if v in names)
            if score and (best is None or score > best[0]):
                best = (score, mv.get("guid"))
    return best[1] if best and best[1] in md else None


def main():
    md, mn = parse_dump()
    print("parsed materials", len(md), "named", len(mn))
    model_path = OUT / "models.json"
    if not (ATLAS / "models.pre_enrich.json").exists(): shutil.copyfile(model_path, ATLAS / "models.pre_enrich.json")
    data = json.loads(model_path.read_text(encoding="utf8"))
    meta = json.loads((ATLAS / "export_meta.json").read_text(encoding="utf8"))["assets"]
    unresolved = {}
    for key, model in data["models"].items():
        info = meta.get(key)
        for mat in model["materials"]:
            d = None
            guid = pick_guid(key, mat, info, md)
            if guid: d = md[guid]
            if d is None:
                raw = mat["name"]
                cands = [raw, raw.replace("-material", ""), raw.replace("_mat-material", "_mat"), raw.replace("-material", "_mat")]
                for c in cands:
                    if c in mn: d = mn[c]; break
            if d is None:
                unresolved.setdefault(key, []).append(mat["name"]); continue
            mat["guid"] = d["guid"]
            mat["sourceName"] = d["name"]
            mat["shader"] = d.get("shader", "unknown")
            mat["blend"] = d.get("blend", "")
            mat["alphaTest"] = d.get("alphaTest", 0.0)
            mat["shaderFlags"] = d.get("shaderFlags", [])
            mat["flags"] = d.get("flags", [])
            mat["extra"] = d.get("extra", {})
            mat["meshArgument"] = d.get("meshArgument")
    # print summary
    from collections import Counter
    sc = Counter(); resolved = 0; total = 0
    for model in data["models"].values():
        for mat in model["materials"]:
            total += 1
            if mat.get("shader"): resolved += 1
            sc[mat.get("shader", "<none>")] += 1
    print("resolved", resolved, "/", total, sc.most_common(18))
    print("unresolved", len(unresolved), list(unresolved.items())[:18])
    model_path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    (OUT / "materials_resolution.json").write_text(json.dumps({"resolved": resolved, "total": total, "shaders": sc, "unresolved": unresolved}, ensure_ascii=False, indent=1), encoding="utf8")


if __name__ == "__main__":
    main()
