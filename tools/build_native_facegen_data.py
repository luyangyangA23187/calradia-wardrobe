#!/usr/bin/env python3
"""Build public/assets/v4/native_tabs.json for the native FaceGen renderer.

Usage (from anywhere):
    python tools/build_native_facegen_data.py
    python tools/build_native_facegen_data.py --spec research/facegen/spec.json --out public/assets/v4/native_tabs.json

Inputs
  * research/facegen/spec.json (preferred), or the checked-in fallback snapshot
    research/ui/native_v4/spec_snapshot.json when the primary is absent/invalid.
  * public/assets/ui/native/ (real extracted sprites; optional manifest.json is
    read when present, otherwise the directory is scanned).

The output is renderer-ready for src/ui/native/native-facegen.js: every tab has
id/icon/layout/labels and a controls[] array containing only renderer fields
(plus harmless labels). Adapter-only metadata lives under controlIndex,
palettes, options and counts so normalizeControl() simply ignores it.
"""
from __future__ import annotations

import argparse
import copy
import datetime as _dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SPEC = ROOT / "research" / "facegen" / "spec.json"
FALLBACK_SPEC = ROOT / "research" / "ui" / "native_v4" / "spec_snapshot.json"
DEFAULT_NATIVE = ROOT / "public" / "assets" / "ui" / "native"
DEFAULT_OUT = ROOT / "public" / "assets" / "v4" / "native_tabs.json"
REPORT_OUT = ROOT / "research" / "ui" / "native_v4" / "build_report.json"

# id, icon sprite prefix, layout, spec enumName
TAB_DEFS = [
    ("body", "Body", "body", "Body"),
    ("face", "Face", "rows", "Face"),
    ("eyes", "Eyes", "rows", "Eyes"),
    ("nose", "Nose", "list", "Nose"),
    ("mouth", "Mouth", "rows", "Mouth"),
    ("hair", "Hair", "picker", "Hair"),
    ("taint", "Taint", "picker", "Taint"),
]

SLIDER_TABS = ("Face", "Eyes", "Nose", "Mouth")
SLIDER_TAB_ID = {n: n.lower() for n in SLIDER_TABS}

# Labels absent from the CN ViewModel table (labelZh=null in spec) get a label
# from the corresponding original UI text. Everything else comes from the spec.
FALLBACK_ZH = {
    "hairColor": "发色",
    "hairType": "发型",
    "beardType": "胡须",
    "tattooType": "战痕",
    "tattooColor": "战痕颜色",
}


def _load_json(path: Path):
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def _valid_spec(spec) -> bool:
    try:
        skins = spec["skins"]
        return (
            isinstance(spec.get("faceGenTabs"), list)
            and len(spec["faceGenTabs"]) >= 7
            and all(k in skins for k in ("man", "woman"))
            and len(skins["man"]["deformKeys"]) == 63
            and len(skins["woman"]["deformKeys"]) == 63
            and isinstance(spec.get("nonMorphControls"), list)
        )
    except Exception:
        return False


def load_spec(explicit: str | None):
    candidates = []
    if explicit:
        candidates.append(Path(explicit).resolve())
    candidates += [DEFAULT_SPEC, FALLBACK_SPEC]
    problems = []
    for path in candidates:
        if not path.exists():
            problems.append(f"{path}: not found")
            continue
        try:
            spec = _load_json(path)
        except Exception as exc:  # corrupt partial write while another agent updates it
            problems.append(f"{path}: invalid JSON ({exc})")
            continue
        if not _valid_spec(spec):
            problems.append(f"{path}: missing expected skins/man|woman/deformKeys/nonMorphControls")
            continue
        return spec, path, problems
    raise SystemExit("No usable FaceGen spec. Tried:\n  " + "\n  ".join(problems))


class NativeAssets:
    def __init__(self, directory: Path):
        self.directory = directory
        self.manifest = None
        mf = directory / "manifest.json"
        if mf.exists():
            try:
                self.manifest = _load_json(mf)
            except Exception:
                self.manifest = None
        self._cache: dict[str, bool] = {}

    def has(self, rel: str) -> bool:
        if rel not in self._cache:
            self._cache[rel] = (self.directory / rel).is_file()
        return self._cache[rel]

    def image_or_none(self, rel: str | None):
        if rel and self.has(rel):
            return rel
        return None


def label_obj(zh, en):
    return {"zh": zh if zh is not None else en, "en": en}


def expected_thumb_rel(ui_image: str | None, category: str, skin_id: str) -> str | None:
    """Map spec uiImage ('FaceGen/Hair/Male/img0') to public native thumbs path.

    The real extracted directories are thumbs/{hair_male,hair_female,beard,
    tattoo_male,tattoo_female}/img{N}.png. beard only has one gender-neutral
    directory (female has no beard entries except the empty slot).
    """
    if not ui_image:
        return None
    parts = str(ui_image).replace("\\", "/").split("/")
    tail = parts[-1]
    if not tail.startswith("img"):
        return None
    if category == "beard":
        folder = "beard"
    else:
        # skins are keyed man/woman in spec, but the extracted directories are
        # thumbs/hair_male, thumbs/hair_female, thumbs/tattoo_male, thumbs/tattoo_female.
        folder = f"{category}_{'male' if skin_id == 'man' else 'female'}"
    return f"thumbs/{folder}/{tail}.png"


def build_mesh_options(skin_id: str, skin: dict, category: str, assets: NativeAssets, missing: list):
    key = {
        "hair": "hairMeshes",
        "eyebrow": "eyebrowMeshes",
        "beard": "beardMeshes",
        "tattoo": "tattooMaterials",
    }[category]
    source = skin.get(key, [])
    options = []
    meta = []
    for pos, entry in enumerate(source):
        index = entry.get("index", pos)
        if category == "tattoo":
            ui_image = entry.get("uiImageMale") if skin_id == "man" else entry.get("uiImageFemale")
        else:
            ui_image = entry.get("uiImage")
        rel = expected_thumb_rel(ui_image, category, skin_id)
        image = assets.image_or_none(rel)
        if rel and image is None:
            missing.append({"category": category, "skin": skin_id, "index": index, "expected": rel})
        empty = bool(entry.get("emptySlot")) or not entry.get("name")
        name = entry.get("name")
        if empty and index == 0:
            label = label_obj("无", "None")
        else:
            label = name or label_obj("无", "None")
        opt = {
            "value": index,
            "label": label,
            "image": image,
            "name": name,
            "index": index,
            "emptySlot": empty,
            "thumbnailExpected": rel,
        }
        options.append(opt)
        meta.append({k: opt[k] for k in ("value", "label", "image", "name", "index", "emptySlot", "thumbnailExpected")})
    return options, meta


def build_palette(color_list: list, swatch_folder: str, assets: NativeAssets):
    palette = []
    for pos, entry in enumerate(color_list):
        index = entry.get("index", pos)
        rel = f"swatches/{swatch_folder}/sw{index}.png"
        palette.append(
            {
                "value": index,
                "index": index,
                "selectorIndex": entry.get("selectorIndex", index),
                "offset": entry.get("offset"),
                "hex": entry.get("hex"),
                "rgb": entry.get("rgb"),
                "rgb255": entry.get("rgb255"),
                "image": assets.image_or_none(rel),
            }
        )
    return palette


def color_control(control_id: str, label_zh: str, label_en: str, palette: list, default_value=0):
    options = []
    for sw in palette:
        options.append(
            {
                "value": sw["value"],
                "color": sw.get("hex") or "#888888",
                "image": sw.get("image"),
                "label": sw.get("hex") or str(sw["value"]),
            }
        )
    return {
        "id": control_id,
        "type": "color",
        "label": label_obj(label_zh, label_en),
        "labelZh": label_zh,
        "labelEn": label_en,
        "options": options,
        "defaultValue": default_value,
    }


def label_from_nonmorph(non: dict, key: str):
    c = non[key]
    en = c.get("labelEn") or key
    zh = c.get("labelZh") or FALLBACK_ZH.get(key) or en
    return zh, en


def build_profile(spec: dict, skin_id: str, assets: NativeAssets, missing: list, issues: list):
    skin = spec["skins"][skin_id]
    non = {c["id"]: c for c in spec["nonMorphControls"]}
    tabs_meta = {t["enumName"]: t for t in spec["faceGenTabs"]}
    deform = {d["id"]: d for d in skin["deformKeys"]}
    d_list = skin["deformKeys"]
    sliders_by_tab = skin.get("slidersByTab", {})
    palettes = {
        "skin": build_palette(skin.get("skinColors", []), "skin", assets),
        "hair": build_palette(skin.get("hairColors", []), "hairColor", assets),
        "tattoo": build_palette(skin.get("tattooColors", []), "taintColor", assets),
        "eye": [
            {
                "value": pos,
                "index": e.get("index", pos),
                "offset": e.get("offset"),
                "hex": e.get("hex"),
                "rgb": e.get("rgb"),
                "rgb255": e.get("rgb255"),
                "image": None,
            }
            for pos, e in enumerate(skin.get("eyeColors", []))
        ],
    }
    # swatch images for spec palettes that are absent from the extracted assets
    for pname in ("skin", "hair", "tattoo"):
        for sw in palettes[pname]:
            if sw["image"] is None:
                missing.append({"category": f"swatch:{pname}", "skin": skin_id, "index": sw["index"],
                                "expected": f"swatches/{ {'skin': 'skin', 'hair': 'hairColor', 'tattoo': 'taintColor'}[pname] }/sw{sw['index']}.png"})

    hair_opts, hair_meta = build_mesh_options(skin_id, skin, "hair", assets, missing)
    brow_opts, brow_meta = build_mesh_options(skin_id, skin, "eyebrow", assets, missing)
    beard_opts, beard_meta = build_mesh_options(skin_id, skin, "beard", assets, missing)
    tattoo_opts, tattoo_meta = build_mesh_options(skin_id, skin, "tattoo", assets, missing)
    options = {"hair": hair_meta, "eyebrow": brow_meta, "beard": beard_meta, "tattoo": tattoo_meta}

    control_index = {}
    default_values = {}
    tabs = []
    counts = {}

    def register(control, tab_id, *, kind, source_widget, label_zh, label_en, **extra):
        cid = control["id"]
        if cid in control_index:
            issues.append(f"duplicate control id {cid} in {skin_id}")
        entry = {
            "controlId": cid,
            "id": cid,
            "key": cid,
            "tab": tab_id,
            "kind": kind,
            "sourceWidget": source_widget,
            "label": label_obj(label_zh, label_en),
            "labelZh": label_zh,
            "labelEn": label_en,
            **extra,
        }
        if control.get("type") in ("slider", "numeric"):
            entry.update({"min": control["min"], "max": control["max"], "step": control["step"],
                          "defaultValue": control["defaultValue"]})
        else:
            entry["defaultValue"] = control.get("defaultValue")
            if isinstance(control.get("options"), list) and control["options"]:
                entry["optionMax"] = max(int(o.get("value", 0)) for o in control["options"])
        control_index[cid] = entry
        default_values[cid] = control["defaultValue"]
        return control

    def slider_from_deform(d: dict, tab_name: str):
        cid = d["id"]
        zh = d.get("labelZh") or d.get("labelEn") or cid
        en = d.get("labelEn") or cid
        # FaceGenVM.Refresh: FaceGenPropertyVM(i, 0.0, 1.0, ... KeyWeights[i]) — no
        # per-slider default exists in the spec. FaceGenerationParams.Create() zeroes
        # the params, so the neutral default is 0.0. A host can override via values.
        control = {
            "id": cid,
            "type": "slider",
            "label": label_obj(zh, en),
            "labelZh": zh,
            "labelEn": en,
            "min": float(d["sliderMin"]) if d.get("sliderMin") is not None else 0.0,
            "max": float(d["sliderMax"]) if d.get("sliderMax") is not None else 1.0,
            "step": 0.01,
            "defaultValue": 0.0,
        }
        register(control, SLIDER_TAB_ID[tab_name], kind="slider", source_widget="deform_key",
                 label_zh=zh, label_en=en, morphKey=cid, slot=d.get("slot"), groupId=d.get("groupId"),
                 keyTimePoint=d.get("keyTimePoint"), keyMin=d.get("keyMin"), keyMax=d.get("keyMax"),
                 paramField=f"KeyWeights[{d.get('slot')}]", valueSemantics="slider0to1")
        return control

    def numeric_from_non(key: str, tab_id: str, *, kind="numeric", extra=None):
        c = non[key]
        zh, en = label_from_nonmorph(non, key)
        rng = (c.get("rangeBySkin") or {}).get(skin_id) or c.get("range")
        mn, mx = (rng[0], rng[1]) if rng else (0, 0)
        dv = c.get("default", 0)
        control = {
            "id": key,
            "type": kind,
            "label": label_obj(zh, en),
            "labelZh": zh,
            "labelEn": en,
            "min": mn,
            "max": mx,
            "step": 1,
            "defaultValue": dv,
        }
        if extra:
            control.update(extra)
        register(control, tab_id, kind=kind, source_widget=c.get("widget") or kind, label_zh=zh, label_en=en,
                 morphKey=None, slot=None, paramField=c.get("paramField"), valueSemantics=c.get("valueKind"))
        return control

    def slider_from_non(key: str, tab_id: str, **extra):
        c = non[key]
        zh, en = label_from_nonmorph(non, key)
        rng = c.get("range")
        mn, mx = float(rng[0]), float(rng[1])
        step = 1 if key == "age" else 0.01
        dv = c.get("default", mn)
        if key == "age":
            # FaceGenVM.Refresh uses the UI-facing Age range [3,128] in single player.
            mn, mx, dv = float(rng[0]), float(rng[1]), float(dv)
        control = {
            "id": key,
            "type": "slider",
            "label": label_obj(zh, en),
            "labelZh": zh,
            "labelEn": en,
            "min": mn,
            "max": mx,
            "step": step,
            "defaultValue": dv,
        }
        reg_extra = {
            "morphKey": None,
            "slot": None,
            "paramField": c.get("paramField"),
            "valueSemantics": c.get("valueKind"),
            "rangeMultiplayer": c.get("rangeMultiplayer"),
        }
        reg_extra.update(extra)
        register(control, tab_id, kind="slider", source_widget="nonmorph", label_zh=zh, label_en=en,
                 **reg_extra)
        return control

    # ------------------------------------------------------------------ Body
    body_controls = []
    gender = {
        "id": "gender",
        "type": "cards",
        "label": label_obj("性别", "Gender"),
        "labelZh": "性别",
        "labelEn": "Gender",
        "options": [
            {"value": 0, "label": label_obj("男", "Male"), "icon": assets.image_or_none("ui/gender_symbol_male.png"), "glyphOffsetY": 0},
            {"value": 1, "label": label_obj("女", "Female"), "icon": assets.image_or_none("ui/gender_symbol_female.png"), "glyphOffsetY": 6},
        ],
        "defaultValue": 0,
    }
    register(gender, "body", kind="cards", source_widget="gender_buttons", label_zh="性别", label_en="Gender",
             morphKey=None, slot=None, paramField="Presets.Gender")
    body_controls.append(gender)
    # skin color swatch grid
    sc = non["skinColor"]
    sc_zh = sc.get("labelZh") or "肤色"
    sc_en = sc.get("labelEn") or "Skin Color"
    skin_control = color_control("skinColor", sc_zh, sc_en, palettes["skin"], 0)
    register(skin_control, "body", kind="color", source_widget="colorSelector", label_zh=sc_zh, label_en=sc_en,
             morphKey=None, slot=None, paramField=sc.get("paramField"), valueSemantics="gradientIndex0To23",
             palette="skin")
    body_controls.append(skin_control)
    # Voice numeric selector with preview button
    vc = non["voice"]
    v_zh, v_en = label_from_nonmorph(non, "voice")
    vrange = (vc.get("rangeBySkin") or {}).get(skin_id) or [0, 0]
    voice = {
        "id": "voice",
        "type": "numeric",
        "label": label_obj(v_zh, v_en),
        "labelZh": v_zh,
        "labelEn": v_en,
        "min": vrange[0],
        "max": vrange[1],
        "step": 1,
        "defaultValue": vc.get("default", 0),
        "preview": {
            "label": {"zh": "试听声线", "en": "Preview voice"},
            "hint": {"zh": "试听当前声线", "en": "Preview the current voice"},
        },
    }
    register(voice, "body", kind="numeric", source_widget="selector", label_zh=v_zh, label_en=v_en,
             morphKey=None, slot=None, paramField=vc.get("paramField"), valueSemantics="int-index",
             countField="voiceTypes", optionCount=len(skin.get("voiceTypes", [])),
             voiceNames=[v.get("name") for v in skin.get("voiceTypes", [])])
    body_controls.append(voice)
    # Exact FaceGenVM.Refresh insertion order for the five Body sliders.
    for key in ("voicePitch", "height", "age", "weight", "build"):
        body_controls.append(slider_from_non(key, "body"))
    counts["Body"] = len(body_controls)
    tabs.append({"id": "body", "icon": "Body", "layout": "body", "controls": body_controls})

    # Face / Eyes / Nose / Mouth: numeric header controls + deform sliders.
    for tab_name in SLIDER_TABS:
        tab_id = SLIDER_TAB_ID[tab_name]
        controls = []
        if tab_name == "Face":
            controls.append(numeric_from_non("skinType", tab_id))
        elif tab_name == "Eyes":
            controls.append(numeric_from_non("eyebrowType", tab_id))
        elif tab_name == "Mouth":
            controls.append(numeric_from_non("teethType", tab_id))
        ids = sliders_by_tab.get(tab_name, [])
        for cid in ids:
            d = deform.get(cid)
            if not d:
                issues.append(f"{skin_id}: slidersByTab.{tab_name} references missing deform key {cid}")
                continue
            controls.append(slider_from_deform(d, tab_name))
        if tab_name == "Eyes":
            # FaceGenVM.Refresh appends Eye Color AFTER the deform sliders:
            # FaceGenPropertyVM(-12, 0.0, 1.0, "Eye Color:", …CurrentEyeColorOffset…).
            # It is a continuous 0..1 gradient slider (NOT an integer index selector);
            # palettes.eye holds the 20 colour anchors at offsets i / (20 - 1).
            controls.append(slider_from_non(
                "eyeColor", tab_id,
                palette="eye",
                valueSemantics="eyeColorOffset0To1",
                valueIndexRule="anchorIndex = Math.round(value * (palettes.eye.length - 1)); anchor = palettes.eye[anchorIndex]; anchor.offset == index/19 and anchor.hex is the swatch colour; no image is shipped for eye anchors.",
            ))
        counts[tab_id] = len(controls)
        tabs.append({"id": tab_id, "icon": tab_name, "layout": "rows" if tab_name != "Nose" else "list", "controls": controls})

    # ------------------------------------------------------------------ Hair
    hair_controls = []
    hc = non["hairColor"]
    hc_zh, hc_en = label_from_nonmorph(non, "hairColor")
    hair_color = color_control("hairColor", hc_zh, hc_en, palettes["hair"], 0)
    register(hair_color, "hair", kind="color", source_widget="colorSelector", label_zh=hc_zh, label_en=hc_en,
             morphKey=None, slot=None, paramField=hc.get("paramField"), valueSemantics="gradientIndex0To31",
             palette="hair")
    hair_controls.append(hair_color)
    hair_type = {
        "id": "hairType",
        "type": "grid",
        "label": label_obj("发型", "Hair"),
        "labelZh": "发型",
        "labelEn": "Hair",
        "options": hair_opts,
        "defaultValue": 0,
    }
    register(hair_type, "hair", kind="grid", source_widget="iconList", label_zh="发型", label_en="Hair",
             morphKey=None, slot=None, paramField="CurrentHair", optionGroup="hair", optionCount=len(hair_opts))
    hair_controls.append(hair_type)
    beard_zh, beard_en = label_from_nonmorph(non, "beardType")
    beard_type = {
        "id": "beardType",
        "type": "grid",
        "label": label_obj("胡须", "Beard"),
        "labelZh": "胡须",
        "labelEn": "Beard",
        "options": beard_opts,
        "defaultValue": 0,
    }
    register(beard_type, "hair", kind="grid", source_widget="iconList", label_zh="胡须", label_en="Beard",
             morphKey=None, slot=None, paramField="CurrentBeard", optionGroup="beard", optionCount=len(beard_opts),
             hiddenWhenFemale=True)
    # FaceGenHair.xml: <FaceGenGrid Id="BeardTypes" IsHidden="@IsFemale">.
    if skin_id == "man":
        hair_controls.append(beard_type)
    counts["hair"] = len(hair_controls)
    tabs.append({"id": "hair", "icon": "Hair", "layout": "picker", "controls": hair_controls})

    # ------------------------------------------------------------------ Taint
    taint_controls = []
    tc = non["tattooColor"]
    tc_zh, tc_en = label_from_nonmorph(non, "tattooColor")
    tattoo_color = color_control("tattooColor", tc_zh, tc_en, palettes["tattoo"], 0)
    register(tattoo_color, "taint", kind="color", source_widget="colorSelector", label_zh=tc_zh, label_en=tc_en,
             morphKey=None, slot=None, paramField=tc.get("paramField"), valueSemantics="gradientIndex0To19",
             palette="tattoo")
    taint_controls.append(tattoo_color)
    tattoo_type = {
        "id": "tattooType",
        "type": "grid",
        "label": label_obj("战痕", "Markings"),
        "labelZh": "战痕",
        "labelEn": "Markings",
        "options": tattoo_opts,
        "defaultValue": 0,
    }
    register(tattoo_type, "taint", kind="grid", source_widget="iconList", label_zh="战痕", label_en="Markings",
             morphKey=None, slot=None, paramField="CurrentFaceTattoo", optionGroup="tattoo", optionCount=len(tattoo_opts))
    taint_controls.append(tattoo_type)
    counts["taint"] = len(taint_controls)
    tabs.append({"id": "taint", "icon": "Taint", "layout": "picker", "controls": taint_controls})

    # Merge real spec labels/icons/layout with the renderer's canonical order.
    for tab, (tid, icon, layout, enum_name) in zip(tabs, TAB_DEFS):
        meta = tabs_meta.get(enum_name, {})
        tab["id"] = tid
        tab["icon"] = icon
        tab["layout"] = layout
        zh = meta.get("labelZh")
        en = meta.get("labelEn") or enum_name
        tab["labelZh"] = zh or en
        tab["labelEn"] = en
        tab["label"] = label_obj(zh, en)
        # Preserve key order id, icon, layout, labels, controls for readability.
        ordered = {k: tab[k] for k in ("id", "icon", "layout", "label", "labelZh", "labelEn", "controls")}
        tab.clear()
        tab.update(ordered)

    # Hidden/aux controls that still need value mapping (female beardType=0).
    if skin_id == "woman":
        b_zh, b_en = label_from_nonmorph(non, "beardType")
        control_index["beardType"].update({"hidden": True, "hiddenReason": "FaceGenHair.xml IsHidden=@IsFemale"})
        default_values["beardType"] = 0

    default_values = {k: control_index[k]["defaultValue"] for k in control_index}
    index_by_slot = {str(d["slot"]): d["id"] for d in d_list if d.get("shownAsGenericSlider") and not d.get("isHidden")}

    visible_controls = sum(len(t["controls"]) for t in tabs)
    profile = {
        "skinId": skin_id,
        "gender": "male" if skin_id == "man" else "female",
        "genderCode": "0" if skin_id == "man" else "1",
        "labelEn": "Male" if skin_id == "man" else "Female",
        "labelZh": "男" if skin_id == "man" else "女",
        "tabs": tabs,
        "defaultValues": default_values,
        "controlIndex": control_index,
        "indexBySlot": index_by_slot,
        "palettes": palettes,
        "options": options,
        "counts": {
            "tabs": len(tabs),
            "visibleControls": visible_controls,
            "indexedControls": len(control_index),
            "deformKeys": len(d_list),
            "genericMorphSliders": len(index_by_slot),
            "byTab": counts,
            "palette": {k: len(v) for k, v in palettes.items()},
            "options": {k: len(v) for k, v in options.items()},
            "thumbnailsAvailable": {k: sum(1 for o in v if o.get("image")) for k, v in options.items()},
            "voiceTypes": len(skin.get("voiceTypes", [])),
            "faceTextures": len(skin.get("faceTextures", [])),
            "mouthTextures": len(skin.get("mouthTextures", [])),
        },
    }
    return profile


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--spec", default=None, help="spec.json to use (falls back to the checked-in snapshot)")
    ap.add_argument("--native-dir", default=str(DEFAULT_NATIVE), help="public/assets/ui/native directory")
    ap.add_argument("--out", default=str(DEFAULT_OUT), help="output native_tabs.json")
    ap.add_argument("--report", default=str(REPORT_OUT), help="build verification report JSON")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args(argv)

    spec, spec_path, problems = load_spec(args.spec)
    assets = NativeAssets(Path(args.native_dir))
    if not assets.directory.is_dir():
        raise SystemExit(f"native asset dir not found: {assets.directory}")
    missing: list = []
    issues: list = []
    profiles = {}
    for skin_id in ("man", "woman"):
        profiles[skin_id] = build_profile(spec, skin_id, assets, missing, issues)

    # ---- verification against spec counts (fail loudly on structural drift) ----
    def spec_count_check(skin_id: str, profile: dict):
        skin = spec["skins"][skin_id]
        errors = []
        if len(profile["tabs"]) != 7:
            errors.append(f"tab count {len(profile['tabs'])} != 7")
        for tab in profile["tabs"]:
            for c in tab["controls"]:
                if c["type"] not in ("cards", "slider", "numeric", "color", "grid"):
                    errors.append(f"unsupported type {c['type']} in {c['id']}")
        dk = [d for d in skin["deformKeys"] if d.get("shownAsGenericSlider") and not d.get("isHidden")]
        if profile["counts"]["genericMorphSliders"] != len(dk):
            errors.append(f"generic sliders {profile['counts']['genericMorphSliders']} != spec {len(dk)}")
        for tab_name in SLIDER_TABS:
            want = skin.get("slidersByTab", {}).get(tab_name, [])
            got = [c["id"] for c in next(t for t in profile["tabs"] if t["id"] == SLIDER_TAB_ID[tab_name])["controls"]
                   if c["id"] in want]
            if got != want:
                errors.append(f"{tab_name} slider order differs from spec.slidersByTab")
        for key, field in (("hair", "hairMeshes"), ("eyebrow", "eyebrowMeshes"), ("beard", "beardMeshes"), ("tattoo", "tattooMaterials")):
            want = len(skin.get(field, []))
            if profile["counts"]["options"][key] != want:
                errors.append(f"{key} options {profile['counts']['options'][key]} != spec {want}")
        for key, pkey in (("skinColor", "skin"), ("hairColor", "hair"), ("tattooColor", "tattoo"), ("eyeColor", "eye")):
            c = next(x for x in spec["nonMorphControls"] if x["id"] == key)
            want = c.get("valueCountBySkin", {}).get(skin_id) or len(skin.get({"skinColor": "skinColors", "hairColor": "hairColors", "tattooColor": "tattooColors", "eyeColor": "eyeColors"}[key], []))
            if profile["counts"]["palette"][pkey] != want:
                errors.append(f"palette {pkey} {profile['counts']['palette'][pkey]} != spec {want}")
        # real range check for every slider/numeric against spec
        non = {c["id"]: c for c in spec["nonMorphControls"]}
        dimap = {d["id"]: d for d in skin["deformKeys"]}
        for tab in profile["tabs"]:
            for c in tab["controls"]:
                if c["id"] in dimap and dimap[c["id"]].get("shownAsGenericSlider"):
                    d = dimap[c["id"]]
                    if c["min"] != float(d["sliderMin"]) or c["max"] != float(d["sliderMax"]):
                        errors.append(f"range mismatch {c['id']}")
                elif c["id"] in ("skinType", "eyebrowType", "teethType", "voice"):
                    rng = (non[c["id"]].get("rangeBySkin") or {}).get(skin_id)
                    if not rng or c["min"] != rng[0] or c["max"] != rng[1]:
                        errors.append(f"range mismatch {c['id']}: {c['min']}..{c['max']} vs {rng}")
                elif c["id"] in ("age", "height", "weight", "build", "voicePitch", "eyeColor"):
                    rng = non[c["id"]].get("range")
                    if c["min"] != float(rng[0]) or c["max"] != float(rng[1]):
                        errors.append(f"range mismatch {c['id']}")
        eyes_tab = next((t for t in profile["tabs"] if t["id"] == "eyes"), None)
        if not eyes_tab or not eyes_tab["controls"] or eyes_tab["controls"][-1]["id"] != "eyeColor":
            errors.append("Eyes tab must end with the eyeColor gradient slider")
        if "eyeColor" not in profile["controlIndex"] or "eyeColor" not in profile["defaultValues"]:
            errors.append("eyeColor missing from controlIndex/defaultValues")
        return errors

    verification = {}
    for skin_id, profile in profiles.items():
        errors = spec_count_check(skin_id, profile)
        issues.extend(f"{skin_id}: {e}" for e in errors)
        verification[skin_id] = {"ok": not errors, "errors": errors, "counts": profile["counts"]}

    out = {
        "schema": "calradia-wardrobe/native-tabs",
        "schemaVersion": "4.0.0",
        "generatedAt": _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "source": {
            "spec": str(spec_path.relative_to(ROOT)).replace("\\", "/") if spec_path.is_relative_to(ROOT) else str(spec_path),
            "specSchema": spec.get("schema"),
            "specSchemaVersion": spec.get("schemaVersion"),
            "specGeneratedAt": spec.get("generatedAt"),
            "game": spec.get("game"),
            "nativeAssets": str(assets.directory.relative_to(ROOT)).replace("\\", "/") if assets.directory.is_relative_to(ROOT) else str(assets.directory),
            "nativeManifest": "manifest.json" if assets.manifest is not None else None,
        },
        "assetBase": "assets/ui/native/",
        "defaultProfile": "man",
        "tabOrder": [d[0] for d in TAB_DEFS],
        "byGender": {"male": "man", "female": "woman", "0": "man", "1": "woman"},
        "tabs": profiles["man"]["tabs"],
        "defaultValues": profiles["man"]["defaultValues"],
        "controlIndex": profiles["man"]["controlIndex"],
        "palettes": profiles["man"]["palettes"],
        "options": profiles["man"]["options"],
        "counts": profiles["man"]["counts"],
        "valueRules": {
            "eyeColor": {
                "controlId": "eyeColor",
                "tab": "eyes",
                "kind": "slider",
                "type": "slider",
                "min": 0.0,
                "max": 1.0,
                "step": 0.01,
                "defaultValue": 0.0,
                "unit": "float offset (not an integer index)",
                "paramField": "CurrentEyeColorOffset",
                "palette": "palettes.eye",
                "paletteLength": 20,
                "anchorCount": 20,
                "anchorOffsets": "index / (paletteLength - 1) = index / 19 (0 … 1)",
                "valueToAnchorIndex": "Math.round(value * (paletteLength - 1))",
                "anchorToValue": "anchor.offset",
                "anchorToHex": "palettes.eye[Math.round(value * 19)].hex",
                "swatchImage": None,
                "note": "FaceGenVM.Refresh creates FaceGenPropertyVM(-12, 0.0, 1.0, CurrentEyeColorOffset). palettes.eye[].image is null because the eye atlas has no extracted swatch image; use hex/rgb for a gradient or swatch. Do not feed 0..19 into this slider.",
            },
        },
        "profiles": profiles,
        "verification": verification,
        "missingAssets": missing,
        "notes": [
            "tabs/defaultValues/controlIndex/palettes/options/counts at top level are aliases of profiles.man for convenience.",
            "Control ids, value keys, and controlIndex keys are identical (flat renderer store); use profiles[skinId].controlIndex to map to deform slot/morphKey/paramField.",
            "Values are presentation-domain values: colors -> palette index (int), sliders -> min..max float, voice/numeric -> int index.",
            "Generic deform slider defaults: spec has no per-slider default; FaceGenerationParams.Create() zeroes params, so defaultValue=0.0, min=sliderMin, max=sliderMax, step=0.01 (presentation step).",
            "Female: FaceGenHair.xml hides the BeardTypes grid (IsHidden=@IsFemale); beardType stays in controlIndex/defaultValues (0) for mapping but is not rendered. Female has 1 eyebrow option so numeric min=max=0 and renderer disables both arrows.",
            "Missing real thumbnail files are kept as options with image=null (never substituted with another gender's art); see missingAssets. Female hair 25/36 and female tattoo 44/54 real thumbnails exist.",
            "Voice: skin.voiceTypes is the raw effective list; the original UI filters by usable-for-player voices (MBBodyProperties.GetVoiceTypeUsableForPlayerData) which was not recorded in spec, so min..max is the raw list index range. Preview is a UI hint label only.",
            "Eye Color is the LAST control of the Eyes tab: a continuous 0..1 gradient slider (step 0.01, default 0.0) bound to FaceGenerationParams.CurrentEyeColorOffset — NOT an integer index. palettes.eye has 20 anchors at offset index/19; anchorIndex = round(value * 19). See valueRules.eyeColor. It is appended after the 14 Eyes deform sliders; both genders have 16 Eyes controls (eyebrowType + 14 deform + eyeColor).",
            "Hair/beard/tattoo thumbnails are the original grayscale clay renders; the game tints them with the selected colour at runtime — the renderer shows the untinted originals.",
        ],
    }
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    report = {
        "generatedAt": out["generatedAt"],
        "spec": out["source"],
        "specFallbackUsed": spec_path == FALLBACK_SPEC.resolve(),
        "specLoadProblems": problems,
        "output": str(out_path),
        "outputBytes": out_path.stat().st_size,
        "verification": verification,
        "issues": issues,
        "missingAssets": missing,
        "summary": {
            "profiles": {sid: profiles[sid]["counts"] for sid in profiles},
            "missingThumbnails": [m for m in missing if m["category"] in ("hair", "eyebrow", "beard", "tattoo")],
        },
    }
    report_path = Path(args.report)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if not args.quiet:
        print(f"spec: {spec_path} (fallback={report['specFallbackUsed']})")
        for sid in profiles:
            c = profiles[sid]["counts"]
            print(f"{sid}: {c['visibleControls']} visible controls / {c['indexedControls']} indexed / "
                  f"sliders by tab {c['byTab']} / palettes {c['palette']} / options {c['options']} / "
                  f"thumbs {c['thumbnailsAvailable']}")
        print(f"wrote {out_path} ({report['outputBytes']} bytes)")
        print(f"wrote {report_path}")
        if issues:
            print("ISSUES:")
            for issue in issues:
                print("  -", issue)
            return 2
        for m in missing:
            if m["category"] not in ("hair", "eyebrow", "beard", "tattoo"):
                print("missing asset:", m)
    return 2 if issues else 0


if __name__ == "__main__":
    sys.exit(main())
