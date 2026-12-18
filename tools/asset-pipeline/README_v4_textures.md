# v4 PBR texture library (`public/assets/v4/tex/` + `textures_v4.json`)

Complete texture pipeline for all **1056** models in `public/assets/v4/models.json`.
Only `public/assets/v4/tex/`, `public/assets/v4/textures_v4.json`, this directory and
`_scratch/` are produced/modified by these tools.

## Final result (2026-12-18)

| metric | value |
|---|---|
| unique map stems needed | **1529** (4327 map slots, 1056 models) |
| manifest entries / files on disk | **1529 / 1529** (exact-case keys, no duplicates) |
| real textures | **1523 (99.608%)** — `tga` 1420 + `tpac` 103 |
| neutral fallbacks (last resort) | **6** |
| total WebP bytes | **1,226,066,696** (~1.14 GiB) |
| models with every map present | **1056 / 1056** |
| models with 100% real maps | **1042 / 1056** (14 touch >=1 fallback) |
| decoded WebP check | 1529 / 1529 OK, 0 errors, 0 dimension mismatches against the manifest |
| verification | `RESULT PASS errors=0 warnings=2` (`reports/textures_v4_verification.json`) |

Kinds: `d` 442, `n` 416, `s` 382, `other` 289. Channels: RGB 1360, RGBA 169.
Sources: `tga` 1420, `tpac` 103, `fallback` 6.

### Fallbacks (no pixels exist in any installed module)

All six are flat neutral images sized from `textures.json`, encoded **lossless WebP** so neutral
values decode exactly, with `fallback:true` and `source:"fallback"` in the manifest:

| stem | kind | size | fill |
|---|---|---|---|
| `body_teenmale_a_s` | s | 2048x2048 | RGB(128,128,128) |
| `female_peasant_cape_a_c` | other | 512x512 | RGB(128,128,128) |
| `hairtexture_xxa` | d | 703x703 | RGB(128,128,128) opaque |
| `hairtexture_xxb` | d | 703x703 | RGB(128,128,128) opaque |
| `tuareg_a_n` | n | 2048x2048 | RGB(128,128,255) flat normal |
| `tuareg_a_s` | s | 2048x2048 | RGB(128,128,128) |

Reasons (also in `_coverage.fallbackDetails`): `body_teenmale_a_s`, `female_peasant_cape_a_c`,
`tuareg_a_n`, `tuareg_a_s` are `px=false` metadata-only TPAC stubs whose GTS layers do not hold the
map; `hairtexture_xxa` / `hairtexture_xxb` are 517-byte metadata-only TPAC stubs from the
`MultipleFix` module while the original `XXexpandHairsAndSkin` module is not installed (703x703).
Models using a fallback (14): `add_xx_female_hair_2/4/6/7/9/10/13/14/17`, `body_male_a_teen`,
`tuareg_b`, `womens_headwrap`, `womens_headwrap_b`, `womens_headwrap_c`.

## Manifest (`public/assets/v4/textures_v4.json`)

`{ "<canonical map stem>": { file, width, height, bytes, hasAlpha, channels, kind?, source,
normalGreenFlip?, twoChannelRG?, flipY? }, ..., "_coverage": {...} }`

* Keys are the exact map stem names from `models.json` (case-insensitive dedupe by stem).
* `file` is relative to `public/assets/v4/` (`tex/<stem>.webp`).
* `_coverage` carries `neededUniqueStems`, `converted`, `convertedReal`, `fallbackCount`,
  `missing` (plus `pending`, `fallbackStems`, `fallbackDetails`, `fallbackPolicy`), `realCoveragePct`,
  `bySource`, `byKind`, `totalBytes`, `modelsTotal`, `modelsFullyCovered`, `modelsFullyReal`,
  `mapsTotal`, `mapsResolved`, `complete`, `qualityPolicy`, `alphaThreshold`, `fallbackEncoding`.

### Encoding / channel policy

* Real maps: **WebP lossy q90 method 4** for every map (including 4096/8192 maps; original resolution
  preserved), alpha quality 90. Fallbacks: lossless WebP. `_coverage.qualityPolicy` records this.
* Normals: raw decoded DirectX-style (green-down) orientation, **not** normalized or rewritten;
  `normalGreenFlip:true` on the 415 real normal entries. 343 normals came from BC5 and carry
  `twoChannelRG:true` (only RG stored; Z reconstructed by the consumer).
* `s` maps keep full RGB (never flattened to grayscale); `slot3`/`c` and other auxiliary maps keep
  their original pixels.
* Alpha cutouts: RGBA retained when source alpha genuinely varies, `amin < 250` (169 entries; 166 are
  alpha-test cutouts: hair, beards, eyebrows, lashes, eyes, mouth ...). Near-opaque codec noise
  (alpha 250..255 only) is dropped and the map stored RGB with `hasAlpha:false, channels:3`.

### Orientation

TGA/TPAC layers are converted in their decoded (bottom-up TGA) orientation; three maps of the
`head_xxfemale_a` (`head_female_x3`) material are the exception: `head_female_x25_d`,
`head_female_x4_n`, `head_female_x10_s` were found vertically flipped relative to every other v4
texture (render-pbr's CharacterV4 in-engine test) and are vertically flipped at conversion time with
`flipY:true` recorded in the manifest. Consumers must **not** apply an additional flip to these
three (render-pbr removes them from `V4_FLIP_Y_STEMS`).

## Reproduce

From the repo root, using a Python with Pillow (WebP enabled):

```powershell
# 1. TPAC pixel-data (px=true) maps via Probe.exe asset manager exporter -> _scratch/textures-v4/px_export
python tools/asset-pipeline/extract_px_textures.py
# 2. Granite TileSet layers (s maps, color masks, corrected vlandia_helmet maps) -> _scratch/bannerlord-assets/textures_gt
python tools/asset-pipeline/extract_gts_layers.py            # --build to rebuild C# tool, --force to re-extract
# 3. Convert every needed stem (ProcessPoolExecutor; incremental; --final creates the 6 neutral fallbacks)
python tools/asset-pipeline/convert_textures_v4.py --final
# 4. Verify manifest, decode every WebP, check alpha and coverage
python tools/asset-pipeline/verify_textures_v4.py
```

None of the scripts wait on transient background jobs. Raw inputs are read from the fixed raw
directories declared in `convert_textures_v4.py` (`textures_gt`, `render-pbr/gt_extra`,
`textures-v4/px_export`, `render-pbr/export_px`, `export_raw`, `export_hair`, `export_cke`,
`export_cke_all`, `export_items`); existing raw files are reused first. `--raw-dir`, `--out`,
`--log-dir`, `--modules`, `--dotnet` etc. are overridable for tests.

### 1. TPAC pixel data — `extract_px_textures.py`

Exports `px=true` textures with `Probe.exe <modules> tex <outdir> <regex of stems>` (PNG when the
codec is supported, otherwise DDS/BCn opened by Pillow). Existing exports are skipped unless
`--all`. Final run: `extract_tpac_px.log`; 103 manifest entries have `source:"tpac"`.

### 2. GTS layers — `extract_gts_layers.py` + `gts_layer_extract/`

`gts_layer_extract/` is a self-contained .NET 8 console tool (`Program.cs`, csproj + `lib/*.dll`,
built output in `bin/Release/net8.0/`) that reads a Granite TileSet via `GraniteLib.dll` and writes
decoded RGBA TGA at the original layer size. Job lists (stem, textureDescriptorId, layer):

* `gts_layer_extract/gts_layer_jobs_native.tsv` — 322 unique jobs
* `gts_layer_extract/gts_layer_jobs_naval.tsv` — 36 unique jobs

They consolidate: 112 native + 24 naval `s` maps (layer 2) and 211 native + 12 naval corrected
jobs (220 `*_c`/`*_color` color masks from descriptor layer 0, 512x512, plus
`vlandia_helmet_d/n/s` from descriptor layers 0/1/2, 4096x4096). Root cause: for those assets the
project layer is larger than the GTS texture descriptor, so the old path computed grid step 0 and
repeated one tile's pixels across the whole image (aserai_archer_armor_c was a red grid, vlandia_helmet
was flat). The extractor now detects `projectLayer > descriptorLayer`, logs
`WARN project layer ... larger than descriptor ... using descriptor grid step=1`, and samples the
tile grid at the descriptor size; where project layer is the descriptor divided by an integer it
keeps the stride-sampled layout that matches the stock TGA extraction. All 322 + 36 jobs were
re-run with the packaged DLL: `SUMMARY ok=322 fail=0` and `SUMMARY ok=36 fail=0`, pixel-identical to
the production raw TGAs.

### 3. Converter — `convert_textures_v4.py`

`ProcessPoolExecutor` (default 14 workers) WebP conversion, atomic manifest write, incremental
skip of existing entries, re-validates RGBA entries each run against the alpha policy. Logs to
`logs/convert_v4.log`, `logs/convert_v4_details.log`. Final run took 15.8 s (173 RGBA maps
re-encoded). `--final` writes neutral fallbacks only for genuinely missing stems.

### 4. Verification — `verify_textures_v4.py`

Writes `logs/verify_textures_v4.log` and `reports/textures_v4_verification.json`. Final run
(91.8 s) decoded **all 1529** WebPs: 0 errors; keys 1529/1529 exact case, missing=0, extra=0,
dupes=0; every model fully covered; alpha check: 169 RGBA entries compared against raw (alpha mean
abs diff <= 0.212, max abs diff 1 level, 0 problems); derived face/hair stems all present.
Two **warnings** only — genuine GTS layers whose pixel size differs from the metadata in
`textures.json`: `beards_nvl_rings_n` is 512x512 on disk (metadata says 4096x4096; layer dims 512
verified against descriptor; the 4096 grid would just tile it 8x) and `default_normal` is 4x4
(metadata 16x16). Genuine resolution was preserved.

## Logs archived in `logs/`

`final_convert_run.log`, `final_verify_run.log`, `extract_tpac_px.log`,
`extract_gts_pending_{native,naval}.log` (s maps), `extract_gts_fix_{native,naval}.log` (220+12
corrected color/mask layers), `probe_missing_stems.log` (metadata-only stub audit), `bench_quality.log`.
`convert_v4.log`, `convert_v4_details.log`, `verify_textures_v4.log` are the latest standard logs.
