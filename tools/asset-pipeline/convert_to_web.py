"""Convert exported Bannerlord DAE/TPAC textures into the compact CW2M runtime format."""
from __future__ import annotations
import json, os, re, struct, sys, time
from pathlib import Path
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image

PROJECT = Path(__file__).resolve().parents[2]
# Raw DAE/decoded textures are kept outside the web project because they are large.
# Override these two paths when the workspace or the game extraction moves.
RAW_DEFAULT = PROJECT.parent / "_scratch" / "bannerlord-assets"
B = Path(os.environ.get("BANNERLORD_ATELIER_RAW", str(RAW_DEFAULT)))
OUT = Path(os.environ.get("BANNERLORD_ATELIER_OUT", str(PROJECT / "public" / "assets")))
NS = {'c': 'http://www.collada.org/2005/11/COLLADASchema'}
MAGIC = b'CW2M'

TEX_MAX = 1024

FEMALE_HAIR = ['female_hair_l','female_hair_m','female_hair_n','female_hair_o','female_hair_p','female_hair_r','female_hair_s','female_hair_z_a','female_hair_z_b','female_hair_z_d','female_hair_z_i']
MALE_HAIR = ['hair_male_g_a','hair_male_g_d','hair_male_g_f','hair_male_g_g','hair_male_g_h','hair_male_g_k','hair_male_g_l','hair_male_g_m','hair_male_g_n','hair_male_g_o','hair_male_g_p','hair_male_h_e']
BEARDS = ['beards_c_a','beards_c_d','beards_c_k','beards_c_o','beards_c_s','beards_c_y']
SKIP_ITEMS = {'battanian_chainmail_armor_c','fur_cloak_a'}
ITEMS = sorted(p.stem for p in (B/'export_items').glob('*.dae') if p.stem not in SKIP_ITEMS)
HAIR_STEMS = {'female_hair','male_hair',*[f'beards_{x}_d' for x in 'cdefghi']}
NO_ALPHA = {'head_female_a_d','head_male_a_d','body_female_a_d','body_male_a_d','mouth_a_d','eye_a_d'}

manifest = {'version': 2, 'textures': {}, 'models': {}}
needed_textures: set[str] = set()

def find_texture(stem: str) -> Path | None:
    for cand in [B/'textures_gt'/f'{stem}.tga', B/'export_raw'/f'{stem}.dds', B/'export_hair'/f'{stem}.dds', B/'export_raw'/f'{stem}.tga']:
        if cand.exists(): return cand
    return None

def find_material_image(img: str) -> str | None:
    stem = Path(img).stem
    if find_texture(stem): return stem
    # TpacTool sometimes exports realname.dds while texture was renamed with a layer suffix.
    return None

def resolve_images(root):
    imgs = {i.get('id'): i.find('c:init_from', NS).text for i in root.findall('c:library_images/c:image', NS)}
    effs = {}
    for e in root.findall('c:library_effects/c:effect', NS):
        info = {}
        for slot in ('diffuse','specular','bump','emission'):
            el = e.find(f'.//c:{slot}', NS)
            if el is None: continue
            t = el.find('c:texture', NS)
            if t is not None:
                sampler = t.get('texture')
                base = sampler.replace('-sampler','')
                image = imgs.get(base)
                if image is None:
                    for k,v in imgs.items():
                        if sampler.startswith(k): image = v; break
                info[slot] = find_material_image(image) if image else None
            else:
                c = el.find('c:color', NS)
                if c is not None: info[slot + '_color'] = [float(x) for x in c.text.split()[:3]]
        effs[e.get('id')] = info
    mats = {}
    for m in root.findall('c:library_materials/c:material', NS):
        eff = m.find('c:instance_effect', NS).get('url').lstrip('#')
        mats[m.get('id')] = effs.get(eff, {})
    return mats


def read_source(mesh, kind: str):
    srcmap = {s.get('id'): s for s in mesh.findall('c:source', NS)}
    v = mesh.find('c:vertices', NS)
    out = {}
    if v is not None:
        for inp in v.findall('c:input', NS):
            sem = inp.get('semantic')
            if sem in ('POSITION','NORMAL','TEXCOORD'):
                arr = srcmap[inp.get('source').lstrip('#')].find('c:float_array', NS)
                a = np.fromstring(arr.text, sep=' ', dtype=np.float32)
                if sem == 'POSITION': out[sem] = a.reshape(-1,3)
                elif sem == 'NORMAL': out[sem] = a.reshape(-1,3)
                else: out[sem] = a.reshape(-1,2)
    return out


def gid_order(gid: str):
    m = re.match(r'meshId0(?:_morph(\d+))?$', gid)
    if not m: return None
    return 0 if m.group(1) is None else int(m.group(1))


def build_model(file_key: str, dae: Path, overload_map: str | None = None, with_morphs=False):
    t0 = time.time()
    root = ET.parse(dae).getroot()
    mats = resolve_images(root)
    geoms = root.find('c:library_geometries', NS).findall('c:geometry', NS)
    base = next(g for g in geoms if g.get('id') == 'meshId0')
    mesh = base.find('c:mesh', NS)
    src = read_source(mesh, '')
    positions = src['POSITION']; normals = src['NORMAL']; uv = src['TEXCOORD']
    n = len(positions)
    if len(normals) != n or len(uv) != n: raise RuntimeError(f'{file_key}: inconsistent vertex sources {n}/{len(normals)}/{len(uv)}')
    # Convert Z-up (X lateral, +Y forward) into Three.js Y-up (X lateral, +Y up, -Z forward).
    # Kept right-handed; runtime rotates the character so it faces the +Z camera.
    pos_three = np.column_stack([positions[:,0], positions[:,2], -positions[:,1]]).astype(np.float32)
    nor_three = np.column_stack([normals[:,0], normals[:,2], -normals[:,1]]).astype(np.float32) if len(normals) else None
    uv_three = uv.copy()
    mat_names = []
    submeshes = []
    indices_chunks = []
    start = 0
    for t in mesh.findall('c:triangles', NS):
        p = t.find('c:p', NS)
        if p is None or not (p.text or '').strip(): continue
        idx = np.fromstring(p.text, sep=' ', dtype=np.int64).reshape(-1,3)
        # Some exported primitives use interleaved indices; TpacTool in this project uses single VERTEX offset 0.
        mat_name = t.get('material') or 'default'
        if mat_name not in mat_names: mat_names.append(mat_name)
        mi = mat_names.index(mat_name)
        indices_chunks.append(idx.reshape(-1).astype(np.uint32))
        cnt = int(idx.size)
        if submeshes and submeshes[-1][2] == mi and submeshes[-1][0] + submeshes[-1][1] == start:
            submeshes[-1][1] += cnt
        else: submeshes.append([start, cnt, mi])
        start += cnt
    if not indices_chunks: raise RuntimeError('no triangles: '+file_key)
    idx_all = np.concatenate(indices_chunks).astype(np.uint32)
    if idx_all.max() >= n: raise RuntimeError(f'{file_key}: bad index max {idx_all.max()} >= {n}')
    # Resolve material maps.
    materials = []
    for mn in mat_names:
        info = mats.get(mn, {})
        img = overload_map or info.get('diffuse')
        if img and not find_texture(img):
            print(' WARN missing tex', file_key, mn, img)
            img = None
        if img: needed_textures.add(img)
        mat = {'name': mn, 'map': img}
        if img is None:
            col = info.get('diffuse_color')
            if col: mat['color'] = col
        materials.append(mat)
    # Morph targets (official head shape keys); store position deltas only.
    morph_names = []
    morph_deltas = []
    if with_morphs:
        by_idx = {}
        for g in geoms:
            idx = gid_order(g.get('id'))
            if idx is not None: by_idx[idx] = g
        for idx in range(1, 59):
            g = by_idx.get(idx)
            if g is None: raise RuntimeError(f'{file_key}: no morph {idx}')
            tgt = read_source(g.find('c:mesh', NS), '')
            tp = tgt['POSITION']
            if len(tp) != n: raise RuntimeError(f'{file_key}: morph {idx} vertex count {len(tp)} != {n}')
            d = np.zeros((n,3), dtype=np.float32)
            d[:,0] = tp[:,0] - positions[:,0]
            d[:,1] = tp[:,2] - positions[:,2]
            d[:,2] = -(tp[:,1] - positions[:,1])
            morph_deltas.append(d.reshape(-1))
            nm = g.get('name') or ''
            nm = re.sub(r'_\d+$', '', nm)
            morph_names.append(nm)
    # Serialize CW2M v2.
    safe_normals = nor_three if nor_three is not None else np.zeros((n,3), dtype=np.float32)
    parts = [MAGIC, struct.pack('<6I', 2, n, int(idx_all.size), len(submeshes), len(morph_names), 0),
             pos_three.astype('<f4').tobytes(), safe_normals.astype('<f4').tobytes(), uv_three.astype('<f4').tobytes(), idx_all.astype('<u4').tobytes()]
    for s0,cnt,mi in submeshes: parts.append(struct.pack('<3I', s0, cnt, mi))
    for d in morph_deltas: parts.append(d.astype('<f4').tobytes())
    blob = b''.join(parts)
    (OUT/'models').mkdir(parents=True, exist_ok=True)
    (OUT/'models'/f'{file_key}.bin').write_bytes(blob)
    manifest['models'][file_key] = {
        'file': f'models/{file_key}.bin', 'vertexCount': int(n), 'triangleCount': int(idx_all.size // 3),
        'bytes': len(blob), 'materials': materials, 'morphs': morph_names,
    }
    print(f'MODEL {file_key}: {n}v {idx_all.size//3}t {len(blob)/1024:.0f}KB mats={len(materials)} morphs={len(morph_names)} ({time.time()-t0:.1f}s)')
    return blob


def convert_texture(stem: str, has_alpha_hint: bool):
    src = find_texture(stem)
    if not src: raise RuntimeError('texture not found: '+stem)
    im = Image.open(src)
    # DDS eye can be 512, TGA up to 4096. Keep detail for face/hair; downsample everything to 1024 max.
    if max(im.size) > TEX_MAX:
        r = TEX_MAX / max(im.size)
        im = im.resize((max(1,round(im.width*r)), max(1,round(im.height*r))), Image.Resampling.LANCZOS)
    alpha = False
    if im.mode in ('RGBA','LA'):
        a = im.getchannel('A'); lo, hi = a.getextrema()
        alpha = has_alpha_hint and lo < 245
    # For opaque maps drop alpha first, then save lossy WebP.
    if alpha:
        out = im.convert('RGBA')
        target = OUT/'tex'/f'{stem}.webp'
        out.save(target, 'WEBP', quality=88, method=4, exact=True)
    else:
        out = im.convert('RGB')
        target = OUT/'tex'/f'{stem}.webp'
        out.save(target, 'WEBP', quality=88, method=4)
    manifest['textures'][stem] = {'file': f'tex/{stem}.webp', 'width': out.width, 'height': out.height, 'hasAlpha': bool(alpha), 'bytes': target.stat().st_size}
    print(f'TEX {stem}: {out.width}x{out.height} alpha={alpha} {target.stat().st_size/1024:.0f}KB')
    return bool(alpha)

# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------
(OUT/'tex').mkdir(parents=True, exist_ok=True)
build_model('body_female', B/'export_raw'/'body_female_a.dae')
build_model('body_male', B/'export_raw'/'body_male_a.dae')
build_model('hands_female', B/'export_raw'/'hands_female_a.dae')
build_model('hands_male', B/'export_raw'/'hands_male_a.dae')
build_model('feet_female', B/'export_raw'/'feet_female_a.dae')
build_model('feet_male', B/'export_raw'/'feet_male_a.dae')
build_model('head_female', B/'export_raw'/'head_female_a.dae', with_morphs=True)
build_model('head_male', B/'export_raw'/'head_male_a.dae', with_morphs=True)
for h in FEMALE_HAIR: build_model(h, B/'export_hair'/f'{h}.dae', overload_map='female_hair')
for h in MALE_HAIR: build_model(h, B/'export_hair'/f'{h}.dae', overload_map='male_hair')
for h in BEARDS: build_model(h, B/'export_hair'/f'{h}.dae')
for it in ITEMS: build_model(it, B/'export_items'/f'{it}.dae')

# ---------------------------------------------------------------------------
# Textures (only those referenced by a material)
# ---------------------------------------------------------------------------
for stem in sorted(needed_textures):
    hint = stem in HAIR_STEMS or stem not in NO_ALPHA
    # Skin/eyes/mouth are opaque even when their source alpha is not 255.
    if stem in NO_ALPHA: hint = False
    convert_texture(stem, hint)
    manifest['textures'][stem]['hasAlpha'] = manifest['textures'][stem]['hasAlpha'] and hint

# Attach material metadata to manifest for runtime tint/role logic.
manifest['generatedAt'] = time.strftime('%Y-%m-%d')
manifest['source'] = {
    'game': 'Mount & Blade II Bannerlord 1.5.7 (Steam)',
    'pipeline': 'TpacTool 0.4.2 (hunharibo fork) DAE export + GraniteTextureReader 1.1.5 (Bannerlord project XML width/height compatibility fix) + CW2M converter',
    'preserved': ['official head/body meshes', '58 official facial morph targets (indices 1-58)', 'official hair, beard and wearable meshes', 'original albedo textures']
}
(OUT/'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, separators=(',',':')), encoding='utf-8')
print('DONE models', len(manifest['models']), 'textures', len(manifest['textures']), 'total', sum(v['bytes'] for v in manifest['models'].values())/1e6, 'MB meshes +', sum(v['bytes'] for v in manifest['textures'].values())/1e6, 'MB tex')
