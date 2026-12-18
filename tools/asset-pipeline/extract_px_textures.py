"""Export TPAC pixel-data (`px=true`) textures needed by the v4 models.

Uses the Probe.exe asset-manager exporter (reads the game's Modules directory, loads all
AssetPackages, and writes PNG when the codec supports it, otherwise DDS).  Output files
are named `<texture name>.png` / `.dds` exactly like the source texture name; the v4
converter picks them up case-insensitively.

The script is re-runnable: already-exported files (in any known raw directory) are skipped
unless --all is given.  Nothing here waits on transient extraction jobs.

Example:
  python tools/asset-pipeline/extract_px_textures.py
  python tools/asset-pipeline/extract_px_textures.py --limit 5   # smoke test
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRATCH = REPO_ROOT.parent / "_scratch"
ASSETS = SCRATCH / "bannerlord-assets"
PBR = SCRATCH / "render-pbr"

DEFAULT_MODELS = REPO_ROOT / "public/assets/v4/models.json"
DEFAULT_TEXTURES = REPO_ROOT / "public/assets/v4/textures.json"
DEFAULT_MODULES = Path(r"D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord\Modules")
DEFAULT_PROBE = ASSETS / "Probe/bin/Release/net6.0/Probe.exe"
DEFAULT_DOTNET = ASSETS / "dotnet8"
DEFAULT_OUT = SCRATCH / "textures-v4/px_export"
DEFAULT_LOG = SCRATCH / "textures-v4/extract_px.log"

RAW_DIRS = [
    ASSETS / "textures_gt",
    PBR / "gt_extra",
    PBR / "export_px",
    DEFAULT_OUT,
    ASSETS / "export_raw",
    ASSETS / "export_hair",
]


def needed_stems(models_path: Path) -> list[str]:
    data = json.loads(models_path.read_text(encoding="utf-8"))
    stems: set[str] = set()
    for model in data["models"].values():
        for mat in model.get("materials", []):
            for stem in (mat.get("maps") or {}).values():
                if isinstance(stem, str) and stem.strip():
                    stems.add(stem)
    return sorted(stems)


def raw_index(dirs) -> dict[str, Path]:
    idx: dict[str, Path] = {}
    for d in dirs:
        if not d.is_dir():
            continue
        for p in d.iterdir():
            if p.is_file() and p.suffix.lower() in (".tga", ".png", ".dds", ".jpg") and p.stat().st_size > 0:
                idx.setdefault(p.stem.lower(), p)
    return idx


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", type=Path, default=DEFAULT_MODELS)
    ap.add_argument("--textures", type=Path, default=DEFAULT_TEXTURES)
    ap.add_argument("--modules", type=Path, default=DEFAULT_MODULES)
    ap.add_argument("--probe", type=Path, default=DEFAULT_PROBE)
    ap.add_argument("--dotnet-root", type=Path, default=DEFAULT_DOTNET)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--log", type=Path, default=DEFAULT_LOG)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--all", action="store_true", help="re-export even when a raw file exists")
    args = ap.parse_args()

    needed = needed_stems(args.models)
    tex = json.loads(args.textures.read_text(encoding="utf-8"))["textures"]
    px = {e["n"].lower() for e in tex if e.get("px")}
    have = raw_index(RAW_DIRS + [args.out])
    todo = [s for s in needed if s.lower() in px and (args.all or s.lower() not in have)]
    if args.limit:
        todo = todo[: args.limit]
    args.out.mkdir(parents=True, exist_ok=True)
    args.log.parent.mkdir(parents=True, exist_ok=True)
    print(f"needed={len(needed)} px_needed={sum(1 for s in needed if s.lower() in px)} to_export={len(todo)}", flush=True)
    if not todo:
        return 0
    regex = "^(?:" + "|".join(re.escape(s) for s in todo) + ")$"
    env = os.environ.copy()
    env["DOTNET_ROOT"] = str(args.dotnet_root)
    env["DOTNET_ROLL_FORWARD"] = "Major"
    cmd = [str(args.probe), str(args.modules), "tex", str(args.out), regex]
    t0 = time.time()
    with open(args.log, "w", encoding="utf-8", buffering=1) as log:
        log.write(f"CMD {cmd[0]} <modules> tex {args.out} <regex of {len(todo)} names>\n")
        log.write("TODO " + ",".join(todo) + "\n")
        log.flush()
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                encoding="utf-8", errors="replace", env=env)
        assert proc.stdout is not None
        for line in proc.stdout:
            log.write(line)
            if line.startswith("EXPORTED") or "ERROR" in line or line.startswith("Loaded"):
                print(line.rstrip(), flush=True)
        rc = proc.wait()
        log.write(f"\nEXIT rc={rc} elapsed={time.time()-t0:.1f}s\n")
    exported = [p.name for p in args.out.iterdir() if p.suffix.lower() in (".png", ".dds") and p.stat().st_size > 0]
    print(f"done rc={rc} elapsed={time.time()-t0:.1f}s exported_files_in_out={len(exported)}", flush=True)
    return 0 if rc == 0 else rc


if __name__ == "__main__":
    sys.exit(main())
