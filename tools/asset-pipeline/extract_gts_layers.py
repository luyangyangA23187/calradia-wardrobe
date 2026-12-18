#!/usr/bin/env python3
"""Extract the needed Granite TileSet (GTS) texture layers for textures_v4 with GtsLayerExtract.

The stock/texture CLI extracts most single-layer TGAs, but the s maps (spec/gloss/colour mask layer 2)
and the color masks / vlandia_helmet layers need the custom layer extractor in
`tools/asset-pipeline/gts_layer_extract/`:

  * `gts_layer_jobs_native.tsv` / `gts_layer_jobs_naval.tsv`: columns stem, textureDescriptorId, layer
    - 112+24 s-map layers (layer 2, materialized from the colour layer's tile set)
    - 211 native + 12 naval corrected jobs: 220 color masks (`*_c`, `*_color`, descriptor layer 0,
      512x512) and vlandia_helmet_d/n/s (descriptor 4096x4096, layers 0/1/2). These assets have a
      project layer LARGER than the GTS texture descriptor; the extractor falls back to the descriptor
      grid instead of dividing to step 0 (the stock path produced one-tile-repeated garbage).

Outputs `<raw-dir>/<stem>.tga` (scratch/bannerlord-assets/textures_gt). Existing raw TGAs are skipped
unless --force is given, so re-running is cheap and never waits on transient jobs. Build the tool once
with `--build` (or whenever the DLL is missing).

Example:
  python tools/asset-pipeline/extract_gts_layers.py --build
  python tools/asset-pipeline/extract_gts_layers.py --force --only naval
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
SCRATCH = REPO_ROOT.parent / "_scratch"
LOG_DIR = HERE / "logs"
TOOL_DIR = HERE / "gts_layer_extract"
DEFAULT_DOTNET = SCRATCH / "bannerlord-assets/dotnet8/dotnet.exe"
DEFAULT_MODULES = Path(r"D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord\Modules")
DEFAULT_RAW = SCRATCH / "bannerlord-assets/textures_gt"
MODULES = {
    "native": ("Native", "gts_layer_jobs_native.tsv"),
    "naval": ("NavalDLC", "gts_layer_jobs_naval.tsv"),
}


def build_tool(dotnet: Path) -> Path:
    csproj = TOOL_DIR / "GtsLayerExtract.csproj"
    print(f"building {csproj}", flush=True)
    r = subprocess.run([str(dotnet), "build", str(csproj), "-c", "Release", "--nologo", "-v", "q"])
    if r.returncode != 0:
        raise SystemExit(f"dotnet build failed rc={r.returncode}")
    dll = TOOL_DIR / "bin/Release/net8.0/GtsLayerExtract.dll"
    if not dll.is_file():
        raise SystemExit(f"built DLL not found: {dll}")
    return dll


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW)
    ap.add_argument("--modules", type=Path, default=DEFAULT_MODULES)
    ap.add_argument("--dotnet", type=Path, default=DEFAULT_DOTNET)
    ap.add_argument("--log-dir", type=Path, default=LOG_DIR)
    ap.add_argument("--jobs-dir", type=Path, default=SCRATCH / "textures-v4")
    ap.add_argument("--only", choices=sorted(MODULES), action="append", default=None)
    ap.add_argument("--force", action="store_true", help="re-extract stems whose raw TGA already exists")
    ap.add_argument("--build", action="store_true", help="rebuild GtsLayerExtract before extracting")
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()

    dll = TOOL_DIR / "bin/Release/net8.0/GtsLayerExtract.dll"
    if args.build or not dll.is_file():
        dll = build_tool(args.dotnet)
    args.raw_dir.mkdir(parents=True, exist_ok=True)
    args.log_dir.mkdir(parents=True, exist_ok=True)
    args.jobs_dir.mkdir(parents=True, exist_ok=True)
    total_ok = total_skip = total_fail = 0
    for key in args.only or ["native", "naval"]:
        module, jobs_name = MODULES[key]
        gts = args.modules / module / "TileSets/Bannerlord.gts"
        if not gts.is_file():
            print(f"[{key}] missing GTS: {gts}", flush=True)
            total_fail += 1
            continue
        rows = []
        skipped = 0
        for line in (TOOL_DIR / jobs_name).read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            stem, tid, layer = line.split("\t")[:3]
            dst = args.raw_dir / f"{stem}.tga"
            if dst.exists() and dst.stat().st_size > 0 and not args.force:
                skipped += 1
                continue
            rows.append(f"{dst}\t{tid}\t{layer}\t{stem}")
        if args.limit:
            rows = rows[: args.limit]
        total_skip += skipped
        print(f"[{key}] jobs={len(rows)} skipped_existing={skipped} gts={gts}", flush=True)
        if not rows:
            continue
        jobs_file = args.jobs_dir / f"gts_jobs_{key}.tsv"
        jobs_file.write_text("\n".join(rows) + "\n", encoding="utf-8", newline="\n")
        t0 = time.time()
        log_path = args.log_dir / f"extract_gts_{key}.log"
        cmd = [str(args.dotnet), str(dll), str(gts), str(jobs_file), str(args.raw_dir)]
        with open(log_path, "a", encoding="utf-8", errors="replace", newline="") as lf:
            lf.write(f"\n===== RUN {time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())} jobs={len(rows)} =====\n")
            lf.flush()
            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                    encoding="utf-8", errors="replace")
            assert proc.stdout is not None
            summary = None
            for line in proc.stdout:
                lf.write(line)
                if line.startswith(("FAIL", "SUMMARY", "WARN", "project read failed")):
                    print(f"[{key}] {line.rstrip()}", flush=True)
                if line.startswith("SUMMARY "):
                    summary = line.strip()
            rc = proc.wait()
        ok = fail = 0
        if summary:
            for part in summary.split()[1:]:
                k, v = part.split("=")
                if k == "ok":
                    ok = int(v)
                elif k == "fail":
                    fail = int(v)
        total_ok += ok
        total_fail += fail + (0 if rc == 0 and summary else 1)
        print(f"[{key}] rc={rc} {summary} elapsed={time.time()-t0:.1f}s log={log_path}", flush=True)
    print(f"GTS EXTRACTION DONE ok={total_ok} existing_skipped={total_skip} fail_or_missing_module={total_fail}", flush=True)
    return 0 if total_fail == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
