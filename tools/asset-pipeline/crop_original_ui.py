"""Crop original Bannerlord FaceGen sprites and CKE mod art for the web UI.

Sources are the decoded native sprite atlas `ui_facegen_1.dds` (BC7) and the
two texture atlases shipped in the installed CalradiaKingdomExpansion module.
The sprite rectangles were read from NativeSpriteData.xml and matched against
Native/GUI/Brushes/FaceGen.xml (Btn1 idle / Btn2 hover / Btn3 selected).
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

PROJECT = Path(__file__).resolve().parents[2]
RAW = PROJECT.parent / "_scratch" / "bannerlord-assets"
OUT = PROJECT / "public" / "assets" / "ui"
OUT.mkdir(parents=True, exist_ok=True)

# sprite: (sheet x, y, w, h); coordinates in ui_facegen_1 (4096 x 1024)
SPRITES: dict[str, tuple[int, int, int, int]] = {
    "body-1": (2743, 544, 84, 84), "body-2": (2651, 596, 84, 84), "body-3": (2559, 544, 84, 84),
    "face-1": (2465, 596, 86, 84), "face-2": (2371, 544, 86, 84), "face-3": (2277, 596, 86, 84),
    "eyes-1": (1713, 596, 86, 86), "eyes-2": (2183, 544, 86, 86), "eyes-3": (1995, 544, 86, 86),
    "nose-1": (1431, 544, 86, 86), "nose-2": (2089, 596, 86, 86), "nose-3": (1619, 544, 86, 86),
    "mouth-1": (1337, 596, 86, 86), "mouth-2": (4000, 314, 86, 86), "mouth-3": (4000, 220, 86, 86),
    "hair-1": (4000, 408, 86, 86), "hair-2": (1243, 544, 86, 86), "hair-3": (4000, 502, 86, 86),
    "taints-1": (1807, 544, 86, 86), "taints-2": (1901, 596, 86, 86), "taints-3": (1525, 596, 86, 86),
    "clothes-on": (2977, 544, 34, 25), "clothes-off": (3019, 544, 34, 25),
    "slider-bed": (868, 544, 367, 25), "slider-knob": (3061, 544, 11, 27),
    "slider-fill": (3080, 544, 15, 19), "slider-glow": (2891, 544, 78, 17),
    "voice": (2835, 596, 48, 48), "gender-female": (4, 4, 141, 195), "gender-male": (153, 4, 141, 195),
}


def save(im: Image.Image, name: str, quality: int = 94) -> None:
    target = OUT / f"{name}.webp"
    im.save(target, "WEBP", quality=quality, method=6, exact=True)
    print(f"{target.name}: {im.size[0]}x{im.size[1]} {target.stat().st_size // 1024}KB")


def main() -> None:
    fg = Image.open(RAW / "ui_native" / "ui_facegen_1.dds").convert("RGBA")
    for name, (x, y, w, h) in SPRITES.items():
        im = fg.crop((x, y, x + w, y + h))
        if name.endswith("-1"):
            save(im, name[:-2] + "-default", 95)
        elif name.endswith("-2"):
            save(im, name[:-2] + "-hover", 95)
        elif name.endswith("-3"):
            save(im, name[:-2] + "-active", 95)
        else:
            save(im, name, 95)

    # Imported mod artwork from Modules/CalradiaKingdomExpansion.
    oval = Image.open(RAW / "cke_ui_raw" / "ui_charactercreation_amazonian_1.png").convert("RGBA")
    oval = oval.crop(oval.getbbox())
    save(oval, "mod-amazonian-oval", 86)
    gallery = Image.open(RAW / "cke_ui_raw" / "ui_fullbackgrounds_amazonian_1.png").convert("RGBA")
    gallery = gallery.crop(gallery.getbbox())
    gallery = gallery.resize((1424, 645), Image.Resampling.LANCZOS)  # 1780x806 -> 0.8x
    save(gallery, "mod-amazonian-gallery", 86)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("ERROR:", exc, file=sys.stderr)
        raise
