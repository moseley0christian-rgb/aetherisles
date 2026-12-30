#!/usr/bin/env python3
"""Generate custom Aether Isles models and textures.

Usage (from the repository root):
    python3 tools/art/generate.py
"""
from __future__ import annotations

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)

from glb import Mesh, pbr, write_glb  # noqa: E402
from shapes import (  # noqa: E402
    TAU,
    add_box,
    add_cone,
    add_cylinder,
    add_frond,
    add_ico,
    add_leaf_card,
    add_sphere,
)
from textures import write_all  # noqa: E402

MODELS = os.path.join(ROOT, "assets", "models")
TEXTURES = os.path.join(ROOT, "assets", "textures")


def mesh() -> Mesh:
    return Mesh()


def save(name: str, meshes: list[Mesh], materials: list[dict]) -> None:
    os.makedirs(MODELS, exist_ok=True)
    path = os.path.join(MODELS, name)
    write_glb(path, meshes, materials)
    print("model", name, os.path.getsize(path))


def tree_variant(kind: int) -> None:
    bark, canopy, leaf = mesh(), mesh(), mesh()
    canopy.material = 1
    leaf.material = 2
    if kind == 0:
        add_cylinder(bark, 0, 0, 0, 0.32, 0.18, 4.6, 10)
        add_cylinder(bark, 0.2, 2.8, 0.05, 0.1, 0.05, 1.5, 7)
        canopy_y, cards, spread = 3.8, 28, 2.15
    elif kind == 1:
        add_cylinder(bark, 0, 0, 0, 0.24, 0.13, 5.8, 10)
        canopy_y, cards, spread = 5.0, 24, 1.7
    elif kind == 2:
        add_cylinder(bark, 0, 0, 0, 0.38, 0.22, 3.5, 11)
        add_cylinder(bark, -0.45, 2.2, 0.2, 0.12, 0.06, 1.3, 7)
        canopy_y, cards, spread = 2.9, 32, 2.45
    else:
        add_cylinder(bark, 0, 0, 0, 0.2, 0.11, 4.2, 9)
        for i in range(8):
            add_frond(leaf, 0, 3.9, 0, 2.1 + (i % 3) * 0.2, i / 8 * TAU, 0.55)
        canopy_y, cards, spread = 3.7, 12, 1.15
    rng = 17 + kind * 13
    for i in range(cards):
        rng = (rng * 1103515245 + 12345) & 0x7FFFFFFF
        a = (rng / 0x7FFFFFFF) * TAU
        rng = (rng * 1103515245 + 12345) & 0x7FFFFFFF
        r = ((rng / 0x7FFFFFFF) ** 0.5) * spread
        rng = (rng * 1103515245 + 12345) & 0x7FFFFFFF
        y = canopy_y + (rng / 0x7FFFFFFF) * 1.4
        rng = (rng * 1103515245 + 12345) & 0x7FFFFFFF
        yaw = (rng / 0x7FFFFFFF) * TAU
        add_leaf_card(leaf, math.cos(a) * r, y, math.sin(a) * r, 0.7, 0.95, yaw, 0.45)
    add_sphere(canopy, 0, canopy_y + 0.85, 0, spread * 0.95, 1.15, spread * 0.92, 12, 8)
    add_sphere(canopy, spread * 0.35, canopy_y + 0.45, spread * 0.15, spread * 0.55, 0.7, spread * 0.5, 9, 6)
    add_sphere(canopy, -spread * 0.32, canopy_y + 0.55, -spread * 0.2, spread * 0.5, 0.65, spread * 0.48, 9, 6)
    save(
        f"tree_{kind}.glb",
        [bark, canopy, leaf],
        [
            pbr("bark", (0.85, 0.78, 0.7, 1), roughness=0.9),
            pbr("canopy", (0.55, 0.95, 0.58, 1), roughness=0.72),
            pbr("leaf", (0.7, 1, 0.72, 1), roughness=0.7, alpha="MASK"),
        ],
    )


def great_tree() -> None:
    bark, leaf, glow = mesh(), mesh(), mesh()
    leaf.material = 1
    glow.material = 2
    add_cylinder(bark, 0, 0, 0, 1.35, 0.85, 11.5, 14)
    add_cylinder(bark, -1.4, 3.2, 0.3, 0.55, 0.28, 7.2, 10)
    add_cylinder(bark, 1.35, 3.0, -0.4, 0.58, 0.3, 6.8, 10)
    add_cylinder(bark, 0.3, 8.4, 0.4, 0.5, 0.28, 5.4, 10)
    for i in range(8):
        a = i / 8 * TAU
        add_cylinder(bark, math.cos(a) * 1.5, 0.05, math.sin(a) * 1.5, 0.38, 0.14, 1.8, 7)
    for i in range(70):
        a = i * 2.399
        r = 1.4 + (i % 9) * 0.5
        y = 12.4 + (i % 7) * 0.5
        add_leaf_card(leaf, math.cos(a) * r, y, math.sin(a) * r, 1.3, 1.7, a, 0.45)
    add_sphere(leaf, 0, 15.6, 0, 5.6, 2.8, 5.4, 14, 8)
    add_sphere(leaf, 3.5, 14.3, 1.2, 3.3, 1.9, 3.1, 10, 7)
    add_sphere(leaf, -3.6, 14.5, -0.8, 3.4, 2.0, 3.2, 10, 7)
    for i in range(16):
        a = i / 16 * TAU
        add_cylinder(glow, math.cos(a) * 2.4, 10.5, math.sin(a) * 2.4, 0.05, 0.03, 3.8, 5)
        add_sphere(glow, math.cos(a) * 2.4, 6.6, math.sin(a) * 2.4, 0.16, 0.22, 0.16, 6, 5)
    save(
        "great_tree.glb",
        [bark, leaf, glow],
        [
            pbr("bark", (0.82, 0.74, 0.64, 1), roughness=0.9),
            pbr("canopy", (0.5, 0.92, 0.55, 1), roughness=0.7),
            pbr("glow", (0.7, 1, 0.9, 1), roughness=0.3, emissive=(0.15, 0.7, 0.5)),
        ],
    )


def fern() -> None:
    m = mesh()
    for i in range(8):
        add_frond(m, 0, 0.05, 0, 0.95, i / 8 * TAU, 0.62)
    save("fern.glb", [m], [pbr("fern", (0.45, 0.85, 0.42, 1), roughness=0.78, alpha="MASK")])


def bush() -> None:
    m = mesh()
    add_ico(m, 0, 0.38, 0, 0.55, 1, 0.12, 3)
    add_ico(m, 0.28, 0.32, 0.1, 0.38, 1, 0.1, 5)
    add_ico(m, -0.22, 0.3, -0.12, 0.34, 1, 0.1, 7)
    save("bush.glb", [m], [pbr("bush", (0.4, 0.8, 0.4, 1), roughness=0.82)])


def glow_plant(kind: int) -> None:
    stem, cap = mesh(), mesh()
    cap.material = 1
    add_cylinder(stem, 0, 0, 0, 0.05, 0.035, 0.42, 6)
    if kind == 0:
        add_sphere(cap, 0, 0.46, 0, 0.22, 0.12, 0.22, 8, 5)
    else:
        for i in range(5):
            a = i / 5 * TAU
            add_leaf_card(cap, math.cos(a) * 0.08, 0.28, math.sin(a) * 0.08, 0.28, 0.42, a, 0.8)
        add_sphere(cap, 0, 0.5, 0, 0.08, 0.08, 0.08, 6, 4)
    emit = (0.12, 0.7, 0.42) if kind == 0 else (0.1, 0.55, 0.62)
    save(
        f"glow_{kind}.glb",
        [stem, cap],
        [pbr("stem", (0.7, 0.85, 0.7, 1)), pbr("glow", (0.8, 1, 0.9, 1), roughness=0.35, emissive=emit)],
    )


def rock(kind: int) -> None:
    m = mesh()
    add_ico(m, 0, 0.35, 0, 0.7, 2, 0.22, 11 + kind)
    if kind:
        add_ico(m, 0.4, 0.22, 0.15, 0.4, 1, 0.18, 4)
    save(f"rock_{kind}.glb", [m], [pbr("rock", (0.7, 0.78, 0.72, 1), roughness=0.94)])


def cliff() -> None:
    m = mesh()
    add_ico(m, 0, 1.1, 0, 1.6, 2, 0.28, 21)
    add_box(m, 0, 0.4, 0, 2.4, 0.8, 1.6)
    save("cliff.glb", [m], [pbr("cliff", (0.62, 0.7, 0.66, 1), roughness=0.95)])


def house_thatch() -> None:
    wall, roof, trim = mesh(), mesh(), mesh()
    roof.material = 1
    trim.material = 2
    add_cylinder(wall, 0, 0, 0, 1.05, 0.95, 1.55, 12)
    add_cone(roof, 0, 1.45, 0, 1.45, 1.25, 12)
    add_box(trim, 0, 0.55, 0.98, 0.42, 0.9, 0.08)
    add_box(trim, 0.55, 0.95, 0.82, 0.28, 0.32, 0.06)
    save("house_thatch.glb", [wall, roof, trim], [
        pbr("wall", (0.86, 0.72, 0.52, 1)),
        pbr("roof", (0.7, 0.52, 0.28, 1), roughness=0.9),
        pbr("trim", (0.55, 0.38, 0.22, 1)),
    ])


def house_cottage() -> None:
    wall, roof, trim = mesh(), mesh(), mesh()
    roof.material = 1
    trim.material = 2
    add_box(wall, 0, 0.85, 0, 1.9, 1.7, 1.5)
    add_box(roof, 0, 1.95, 0, 2.2, 0.18, 1.8)
    add_cone(roof, 0, 1.85, 0, 1.45, 1.05, 4)
    add_box(trim, 0.7, 0.7, 0.78, 0.12, 1.4, 0.12)
    add_box(trim, -0.7, 0.7, 0.78, 0.12, 1.4, 0.12)
    add_box(trim, 0, 0.55, 0.78, 0.4, 0.95, 0.08)
    add_box(trim, 0.45, 1.05, 0.78, 0.32, 0.36, 0.06)
    add_box(trim, -0.35, 2.35, -0.2, 0.22, 0.7, 0.22)
    save("house_cottage.glb", [wall, roof, trim], [
        pbr("wall", (0.9, 0.84, 0.72, 1)),
        pbr("roof", (0.55, 0.28, 0.22, 1)),
        pbr("trim", (0.7, 0.68, 0.62, 1)),
    ])


def house_hall() -> None:
    wall, roof, trim = mesh(), mesh(), mesh()
    roof.material = 1
    trim.material = 2
    add_box(wall, 0, 1.15, 0, 2.3, 2.3, 1.7)
    add_cone(roof, 0, 2.2, 0, 1.7, 1.5, 4)
    add_cylinder(trim, -0.85, 0, 0.9, 0.12, 0.12, 2.2, 8)
    add_cylinder(trim, 0.85, 0, 0.9, 0.12, 0.12, 2.2, 8)
    add_box(trim, 0, 0.7, 0.88, 0.5, 1.2, 0.08)
    add_box(trim, 0.7, 1.4, 0.88, 0.36, 0.5, 0.06)
    add_box(trim, -0.7, 1.4, 0.88, 0.36, 0.5, 0.06)
    save("house_hall.glb", [wall, roof, trim], [
        pbr("wall", (0.78, 0.76, 0.7, 1)),
        pbr("roof", (0.42, 0.22, 0.22, 1)),
        pbr("trim", (0.55, 0.42, 0.26, 1)),
    ])


def house_brick() -> None:
    wall, roof, trim = mesh(), mesh(), mesh()
    roof.material = 1
    trim.material = 2
    add_box(wall, 0, 1.35, 0, 1.8, 2.7, 1.55)
    add_box(roof, 0, 2.8, 0, 2.05, 0.22, 1.8)
    add_box(trim, 0, 2.15, 0, 1.85, 0.1, 1.6)
    add_box(trim, 0.55, 1.5, 0.8, 0.4, 0.55, 0.06)
    add_box(trim, -0.55, 1.5, 0.8, 0.4, 0.55, 0.06)
    add_box(trim, 0, 0.7, 0.8, 0.42, 1.15, 0.08)
    add_box(trim, -0.4, 3.15, -0.2, 0.24, 0.7, 0.24)
    save("house_brick.glb", [wall, roof, trim], [
        pbr("wall", (0.7, 0.38, 0.28, 1), roughness=0.78),
        pbr("roof", (0.28, 0.32, 0.36, 1)),
        pbr("glass", (0.7, 0.9, 0.85, 1), roughness=0.2, emissive=(0.4, 0.28, 0.1)),
    ])


def house_aether() -> None:
    wall, roof, glow = mesh(), mesh(), mesh()
    roof.material = 1
    glow.material = 2
    add_cylinder(wall, 0, 0, 0, 0.95, 0.8, 0.4, 10)
    add_cylinder(roof, 0, 0.4, 0, 0.42, 0.18, 3.3, 8)
    add_sphere(glow, 0, 3.9, 0, 0.38, 0.55, 0.38, 8, 6)
    add_box(glow, 0.35, 1.5, 0.35, 0.12, 0.7, 0.12)
    save("house_aether.glb", [wall, roof, glow], [
        pbr("wall", (0.75, 0.95, 0.9, 1), roughness=0.35, metallic=0.12),
        pbr("spire", (0.55, 0.9, 0.82, 1), roughness=0.28, metallic=0.18),
        pbr("glow", (0.7, 1, 0.95, 1), roughness=0.2, emissive=(0.2, 0.75, 0.65)),
    ])


def bridge() -> None:
    m = mesh()
    add_box(m, 0, 0.12, 0, 4.2, 0.18, 1.5)
    add_box(m, 0, 0.48, 0.7, 4.2, 0.1, 0.08)
    add_box(m, 0, 0.48, -0.7, 4.2, 0.1, 0.08)
    for x in (-1.8, -0.6, 0.6, 1.8):
        add_cylinder(m, x, 0, 0.7, 0.07, 0.07, 0.7, 6)
        add_cylinder(m, x, 0, -0.7, 0.07, 0.07, 0.7, 6)
    save("bridge.glb", [m], [pbr("wood", (0.7, 0.52, 0.32, 1))])


def harbor() -> None:
    m = mesh()
    for i in range(8):
        add_box(m, 0, 0.18, -2.8 + i * 0.8, 2.2, 0.1, 0.55)
    for z in (-2.6, 0.2, 2.6):
        add_cylinder(m, 1.15, 0, z, 0.1, 0.12, 1.1, 6)
    add_box(m, 2.4, 0.55, 0.6, 1.6, 0.9, 2.2)
    add_cone(m, 2.4, 1.0, 0.6, 1.3, 0.8, 4)
    save("harbor.glb", [m], [pbr("dock", (0.62, 0.46, 0.3, 1))])


def skyport() -> None:
    stone, glow = mesh(), mesh()
    glow.material = 1
    add_cylinder(stone, -2.4, 0, 0, 0.45, 0.35, 4.4, 8)
    add_cylinder(stone, 2.4, 0, 0, 0.45, 0.35, 4.4, 8)
    add_box(stone, 0, 4.4, 0, 5.4, 0.28, 0.55)
    add_cylinder(stone, 0, 0, 0.4, 2.4, 2.4, 0.18, 16)
    add_sphere(glow, -2.4, 4.8, 0, 0.32, 0.4, 0.32, 8, 6)
    add_sphere(glow, 2.4, 4.8, 0, 0.32, 0.4, 0.32, 8, 6)
    save("skyport.glb", [stone, glow], [
        pbr("stone", (0.55, 0.68, 0.64, 1)),
        pbr("glow", (0.7, 1, 0.95, 1), emissive=(0.15, 0.7, 0.65), roughness=0.25),
    ])


def boat() -> None:
    hull, sail = mesh(), mesh()
    sail.material = 1
    add_sphere(hull, 0, 0.22, 0, 1.15, 0.28, 0.42, 12, 8)
    add_box(hull, -0.35, 0.42, 0, 0.5, 0.28, 0.4)
    add_cylinder(hull, 0.05, 0.3, 0, 0.04, 0.035, 1.35, 6)
    add_box(sail, 0.08, 1.05, 0.02, 0.04, 1.05, 0.9)
    save("boat.glb", [hull, sail], [
        pbr("hull", (0.5, 0.34, 0.22, 1)),
        pbr("sail", (0.92, 0.9, 0.82, 1), roughness=0.7),
    ])


def airship() -> None:
    bag, wood, glow = mesh(), mesh(), mesh()
    wood.material = 1
    glow.material = 2
    add_sphere(bag, 0, 1.45, 0, 1.15, 0.7, 0.7, 12, 8)
    add_box(wood, 0, 0.7, 0, 1.0, 0.32, 0.45)
    add_cone(glow, -1.15, 1.45, 0, 0.18, 0.45, 6)
    save("airship.glb", [bag, wood, glow], [
        pbr("bag", (0.82, 0.74, 0.48, 1), roughness=0.45),
        pbr("gondola", (0.48, 0.34, 0.22, 1)),
        pbr("fin", (0.6, 0.95, 0.88, 1), emissive=(0.12, 0.5, 0.45)),
    ])


def roots() -> None:
    m = mesh()
    for i in range(7):
        a = i / 7 * TAU
        add_cylinder(m, math.cos(a) * 0.4, -2.4, math.sin(a) * 0.4, 0.16, 0.05, 2.6, 6)
    save("roots.glb", [m], [pbr("root", (0.38, 0.28, 0.2, 1), roughness=0.94)])


def citizen() -> None:
    """Low-poly citizen. Runtime tints tribe cloth; animation is applied in JS."""
    body, cloth, skin = mesh(), mesh(), mesh()
    cloth.material = 1
    skin.material = 2
    add_cylinder(body, 0, 0.55, 0, 0.16, 0.2, 0.7, 8)
    add_sphere(skin, 0, 1.42, 0, 0.2, 0.22, 0.2, 10, 8)
    add_sphere(cloth, 0, 1.52, 0, 0.21, 0.12, 0.21, 8, 5)
    add_cone(cloth, 0, 0.55, 0, 0.38, 0.7, 8)
    add_cylinder(body, -0.12, 0.08, 0, 0.055, 0.05, 0.55, 6)
    add_cylinder(body, 0.12, 0.08, 0, 0.055, 0.05, 0.55, 6)
    add_cylinder(body, -0.24, 0.85, 0, 0.045, 0.04, 0.48, 6)
    add_cylinder(body, 0.24, 0.85, 0, 0.045, 0.04, 0.48, 6)
    save("citizen.glb", [body, cloth, skin], [
        pbr("body", (0.25, 0.55, 0.62, 1), roughness=0.55),
        pbr("cloth", (0.85, 0.85, 0.85, 1), roughness=0.8),
        pbr("skin", (0.7, 0.92, 0.88, 1), roughness=0.48),
    ])


def main() -> None:
    os.makedirs(TEXTURES, exist_ok=True)
    written = write_all(TEXTURES)
    print("textures", len(written))
    for k in range(4):
        tree_variant(k)
    great_tree()
    fern()
    bush()
    glow_plant(0)
    glow_plant(1)
    rock(0)
    rock(1)
    cliff()
    house_thatch()
    house_cottage()
    house_hall()
    house_brick()
    house_aether()
    bridge()
    harbor()
    skyport()
    boat()
    airship()
    roots()
    citizen()
    print("done")


if __name__ == "__main__":
    main()
