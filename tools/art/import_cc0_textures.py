"""
Turn downloaded Poly Haven 1K maps into the WebP textures the page loads.

    python3 tools/art/import_cc0_textures.py /tmp/cc0/tex

Grass is graded toward a saturated jungle green. Other maps are resized
and compressed. Sources and licenses are listed in assets/CREDITS.md.
"""
import os
import sys

from PIL import Image, ImageEnhance

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "assets", "textures")
SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/cc0/tex"

MAPS = {
    "grass_albedo": ("leafy_grass_diff_1k.jpg", True),
    "grass_normal": ("leafy_grass_nor_gl_1k.jpg", False),
    "grass_rough": ("leafy_grass_rough_1k.jpg", False),
    "dirt_albedo": ("forrest_ground_01_diff_1k.jpg", True),
    "dirt_normal": ("forrest_ground_01_nor_gl_1k.jpg", False),
    "rock_albedo": ("aerial_rocks_02_diff_1k.jpg", True),
    "rock_normal": ("aerial_rocks_02_nor_gl_1k.jpg", False),
    "thatch_albedo": ("thatch_roof_angled_diff_1k.jpg", True),
    "thatch_normal": ("thatch_roof_angled_nor_gl_1k.jpg", False),
    "wood_albedo": ("brown_planks_03_diff_1k.jpg", True),
    "wood_normal": ("brown_planks_03_nor_gl_1k.jpg", False),
    "bark_albedo": ("brown_planks_03_diff_1k.jpg", True),
    "bark_normal": ("brown_planks_03_nor_gl_1k.jpg", False),
    "brick_albedo": ("brick_wall_001_diffuse_1k.jpg", True),
    "brick_normal": ("brick_wall_001_nor_gl_1k.jpg", False),
    "path_albedo": ("forrest_ground_01_diff_1k.jpg", True),
    "path_normal": ("forrest_ground_01_nor_gl_1k.jpg", False),
}


def grade_grass(im):
    im = ImageEnhance.Color(im).enhance(1.18)
    im = ImageEnhance.Contrast(im).enhance(1.22)
    im = ImageEnhance.Brightness(im).enhance(1.12)
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            px[x, y] = (min(255, int(r * 0.94)), min(255, int(g * 1.02)), min(255, int(b * 0.78)))
    return im


def main():
    os.makedirs(OUT, exist_ok=True)
    for dest, (src_name, srgb) in MAPS.items():
        path = os.path.join(SRC, src_name)
        im = Image.open(path).convert("RGB")
        im = im.resize((1024, 1024), Image.Resampling.LANCZOS)
        if dest == "grass_albedo":
            im = grade_grass(im)
        elif dest == "path_albedo":
            im = ImageEnhance.Color(im).enhance(0.85)
        out = os.path.join(OUT, dest + ".webp")
        im.save(out, "WEBP", quality=78, method=6)
        print(dest, os.path.getsize(out), "srgb" if srgb else "linear")


if __name__ == "__main__":
    main()
