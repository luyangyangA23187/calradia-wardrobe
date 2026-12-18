"""Build the complete wearable/appearance catalog from the installed game."""
from __future__ import annotations

import json
import re
import time
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[2]
WORKSPACE = PROJECT.parent
ATLAS = WORKSPACE / "_scratch" / "atlas-full"
GAME_MODULES = Path(r"D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord\Modules")
OUT = PROJECT / "public" / "assets" / "v3"

SLOT_LABEL = {"head": "头饰", "cape": "披风与肩甲", "body": "上装", "hands": "手部", "legs": "腿装"}
STAT_KEY = {"head": "head_armor", "cape": "armor_override", "body": "body_armor", "hands": "arm_armor", "legs": "leg_armor"}


def load_localization():
    loc = {}
    for path in GAME_MODULES.glob("*/ModuleData/Languages/CNs/*.xml"):
        try:
            root = ET.parse(path).getroot()
        except Exception:
            continue
        for s in root.iter("string"):
            sid, text = s.get("id"), s.get("text")
            if sid and text:
                loc[sid] = text.strip()
    return loc


def parse_name(raw: str, loc: dict):
    m = re.match(r"^\{=([^}]+)\}(.*)$", raw or "")
    if not m:
        return raw or "", raw or ""
    key, en = m.group(1), m.group(2)
    return loc.get(key, en), en


def normalize_slot(src_slot: str):
    # Bannerlord exposes shoulder armor as `Cape`; all wearable armor lives in five slots.
    return src_slot if src_slot in SLOT_LABEL else "cape"


def clean_culture(v):
    if not v:
        return "中立"
    return v.split(".", 1)[-1]


def armor_value(slot, armor):
    if slot == "body":
        return armor.get("body_armor", armor.get("arm_armor", armor.get("head_armor", armor.get("leg_armor", ""))))
    if slot == "head":
        return armor.get("head_armor", "")
    if slot == "hands":
        return armor.get("arm_armor", "")
    if slot == "legs":
        return armor.get("leg_armor", "")
    return armor.get("body_armor", armor.get("arm_armor", ""))


def main():
    source = json.loads((ATLAS / "source_index.json").read_text(encoding="utf8"))
    models = json.loads((OUT / "models.json").read_text(encoding="utf8"))["models"]
    loc = load_localization()
    items, skipped = [], []
    for raw in source["items"]:
        if raw["id"].startswith("dummy_") or raw.get("name", "").startswith("{=!}"):
            skipped.append({"id": raw["id"], "reason": "debug/dummy item"})
            continue
        name, en = parse_name(raw.get("name", ""), loc)
        slot = normalize_slot(raw["slot"])
        armor = raw.get("armor", {}) or {}
        attrs = raw.get("allattrs", {}) or {}
        model = raw["mesh"]
        if model not in models:
            skipped.append({"id": raw["id"], "reason": "missing model " + model})
            continue
        items.append({
            "id": raw["id"], "name": name, "enName": en, "model": model, "type": raw["type"], "slot": slot,
            "slotLabel": SLOT_LABEL[slot], "culture": clean_culture(raw.get("culture")), "module": raw.get("module", "official"),
            "source": raw.get("source", ""), "armor": armor, "armorValue": armor_value(slot, armor),
            "weight": attrs.get("weight", ""), "appearance": attrs.get("appearance", ""),
            "value": attrs.get("value", ""), "flags": raw.get("flags", {}),
        })
    items.sort(key=lambda x: (["head", "cape", "body", "hands", "legs"].index(x["slot"]), 0 if x["module"] == "official" else 1, x["name"]))
    counts = Counter(i["slot"] for i in items)
    counts_module = Counter(i["module"] for i in items)
    appearances = {}
    for sk in ("woman", "man"):
        s = source["skins"][sk]
        appearances[sk] = {
            "hair": [{"id": h["name"], "model": h["name"], "index": i + 1} for i, h in enumerate(s.get("hair", []))],
            "beards": [{"id": b["name"], "model": b["name"], "index": i + 1} for i, b in enumerate(s.get("beards", []))],
            "eyebrows": [{"id": b["name"], "model": b["name"], "index": i + 1} for i, b in enumerate(s.get("eyebrows", []))],
            "faces": s.get("faces", []), "mouths": s.get("mouths", []), "tattoos": s.get("tattoos", []),
        }
    catalog = {
        "version": 3, "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "counts": {"items": len(items), "official": counts_module["official"], "cke": counts_module["cke"], "skipped": len(skipped), "bySlot": dict(counts)},
        "slots": [{"id": k, "label": SLOT_LABEL[k], "count": counts[k]} for k in ("head", "cape", "body", "hands", "legs")],
        "modules": {"official": "原版 + 官方 DLC", "cke": "Calradia Kingdom Expansion（已装 Mod）"},
        "items": items, "appearances": appearances, "skipped": skipped,
        "skins": {sk: {"deformKeys": source["skins"][sk].get("deform_keys", []), "palettes": source["skins"][sk].get("palettes", {})} for sk in ("woman", "man")},
        "localization": {"entries": len(loc), "namesResolved": sum(1 for i in items if i["name"] != i["enName"])},
    }
    (OUT / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print(json.dumps({k: catalog[k] for k in ("counts", "localization")}, ensure_ascii=False))
    print("skipped", skipped)
    print("appearances", {sk: {k: len(v) for k, v in d.items()} for sk, d in appearances.items()})


if __name__ == "__main__":
    main()
