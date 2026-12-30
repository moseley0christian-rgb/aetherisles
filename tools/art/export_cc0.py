"""
Convert verified CC0 packs into the GLBs the renderer loads.

Run from the repository root after unpacking the packs listed in
assets/CREDITS.md:

    blender -b -P tools/art/export_cc0.py -- /tmp/cc0

The source zips are not stored in the repository. This script only
repackages models whose download pages state CC0.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "assets", "models")
SRC = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "/tmp/cc0"

NATURE = os.path.join(SRC, "nature", "Ultimate Nature Pack - Jun 2019", "FBX")
CHARS = os.path.join(SRC, "chars", "Ultimate Animated Character Pack - Nov 2019", "FBX")
TOWN = os.path.join(SRC, "town", "Models", "GLB format")
NATUREKIT = os.path.join(SRC, "naturekit", "Models", "GLTF format")
PIRATE = os.path.join(SRC, "pirate", "Models", "GLB format")
SPACE = os.path.join(SRC, "space", "Models", "GLTF format")
SHIPS = os.path.join(SRC, "ships")


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_any(path):
    before = set(bpy.context.scene.objects)
    ext = os.path.splitext(path)[1].lower()
    if ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=True)
    elif ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    else:
        raise RuntimeError(path)
    return [obj for obj in bpy.context.scene.objects if obj not in before]


def mesh_objects():
    return [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]


def bounds():
    pts = []
    for obj in mesh_objects():
        for corner in obj.bound_box:
            pts.append(obj.matrix_world @ Vector(corner))
    if not pts:
        return Vector((0, 0, 0)), Vector((0, 0, 0))
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx


def normalize(height=None, length=None):
    bpy.context.view_layer.update()
    mn, mx = bounds()
    size = mx - mn
    scale = 1.0
    if height:
        scale = height / max(size.z, 0.001)
    elif length:
        scale = length / max(size.x, size.y, 0.001)
    roots = [obj for obj in bpy.context.scene.objects if obj.parent is None]
    holder = bpy.data.objects.new("fit", None)
    bpy.context.scene.collection.objects.link(holder)
    for obj in roots:
        obj.parent = holder
    holder.scale = (scale, scale, scale)
    bpy.context.view_layer.update()
    mn, mx = bounds()
    center = (mn + mx) * 0.5
    holder.location.x -= center.x
    holder.location.y -= center.y
    holder.location.z -= mn.z
    bpy.context.view_layer.update()


def recolor():
    """Push foliage toward a saturated jungle green and bark toward warm brown."""
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        name = mat.name.lower()
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        base = bsdf.inputs["Base Color"]
        if base.is_linked:
            continue
        r, g, b, a = base.default_value
        if any(key in name for key in ("green", "leaf", "bush", "grass", "plant")):
            base.default_value = (0.10, 0.34, 0.12, a)
        elif any(key in name for key in ("wood", "bark", "trunk")):
            base.default_value = (0.36, 0.22, 0.12, a)


def export(name, animations=False):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_animations=animations,
        export_animation_mode="NLA_TRACKS" if animations else "ACTIONS",
        export_apply=not animations,
        export_yup=True,
    )
    print("wrote", path, os.path.getsize(path))


def convert_file(src, dest, height=None, length=None, animations=False):
    reset()
    import_any(src)
    if not animations:
        recolor()
        normalize(height=height, length=length)
    else:
        normalize(height=height)
    export(dest, animations=animations)


def place(path, loc, rot=(0, 0, 0), scale=1.0):
    objs = import_any(path)
    roots = [obj for obj in objs if obj.parent is None or obj.parent not in objs]
    for obj in roots:
        obj.location = loc
        obj.rotation_euler = rot
        obj.scale = (scale, scale, scale)
    return objs


def place_oriented(path, loc, rot=(0, 0, 0), scale=1.0):
    """Place a kit piece and honor yaw.

    The glTF importer leaves roots in quaternion mode, so assigning
    rotation_euler alone does not turn Kenney walls. Houses need the yaw.
    Other composites keep the older place() so their accepted look stays.
    """
    objs = import_any(path)
    roots = [obj for obj in objs if obj.parent is None or obj.parent not in objs]
    for obj in roots:
        obj.rotation_mode = "XYZ"
        obj.location = loc
        obj.rotation_euler = rot
        obj.scale = (scale, scale, scale)
    return objs


def build_house(kind):
    reset()
    wood = os.path.join(TOWN, "wall-wood.glb")
    stone = os.path.join(TOWN, "wall.glb")
    door = os.path.join(TOWN, "wall-wood-door.glb")
    window = os.path.join(TOWN, "wall-wood-window-shutters.glb")
    stone_door = os.path.join(TOWN, "wall-door.glb")
    stone_window = os.path.join(TOWN, "wall-window-shutters.glb")
    stone_window_tall = os.path.join(TOWN, "wall-window-stone.glb")
    roof = os.path.join(TOWN, "roof-gable.glb")
    roof_high = os.path.join(TOWN, "roof-high-gable.glb")
    chimney = os.path.join(TOWN, "chimney.glb")
    pillar = os.path.join(TOWN, "pillar-wood.glb")
    # Kenney walls sit on the +X face of a 1 m cell. Yaw turns that face outward.
    south, north, west, east = (0, 0, -math.pi / 2), (0, 0, math.pi / 2), (0, 0, math.pi), (0, 0, 0)
    corners = []
    if kind == "thatch":
        walls = [
            (door, (0, 0, 0), south),
            (window, (0, 0, 0), north),
            (wood, (0, 0, 0), west),
            (wood, (0, 0, 0), east),
        ]
        corners = [(-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5)]
        roof_path = roof
        roof_z = 1.0
        roof_scale = 1.08
    elif kind == "cottage":
        walls = [
            (door, (0, 0, 0), south),
            (window, (0, 0, 0), north),
            (window, (0, 0, 0), west),
            (os.path.join(TOWN, "wall-wood-window-round.glb"), (0, 0, 0), east),
        ]
        corners = [(-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5)]
        roof_path = roof
        roof_z = 1.0
        roof_scale = 1.12
    elif kind == "hall":
        walls = []
        for x in (-0.5, 0.5):
            walls.append((door if x < 0 else window, (x, -0.5, 0), south))
            walls.append((window, (x, 0.5, 0), north))
        for y in (-0.5, 0.5):
            walls.append((window, (-0.5, y, 0), west))
            walls.append((wood, (0.5, y, 0), east))
        corners = [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)]
        roof_path = roof_high
        roof_z = 1.0
        roof_scale = 2.05
    elif kind == "brick":
        walls = []
        for z in (0.0, 1.0):
            walls.append((stone_door if z == 0 else stone_window, (0, 0, z), south))
            walls.append((stone_window, (0, 0, z), north))
            walls.append((stone_window, (0, 0, z), west))
            walls.append((stone, (0, 0, z), east))
        roof_path = roof
        roof_z = 2.0
        roof_scale = 1.12
    else:
        walls = []
        for z in (0.0, 1.0, 2.0):
            face = stone_door if z == 0 else stone_window_tall
            walls.append((face, (0, 0, z), south))
            walls.append((stone_window_tall, (0, 0, z), north))
            walls.append((stone, (0, 0, z), west))
            walls.append((stone_window, (0, 0, z), east))
        roof_path = os.path.join(TOWN, "roof-high-point.glb")
        roof_z = 3.0
        roof_scale = 1.15
    for path, loc, rot in walls:
        if os.path.exists(path):
            place_oriented(path, loc, rot)
    if kind in ("thatch", "cottage", "hall") and os.path.exists(pillar):
        height = 1.0
        for x, y in corners:
            place_oriented(pillar, (x, y, 0), scale=height)
    if os.path.exists(roof_path):
        place_oriented(roof_path, (0, 0, roof_z), scale=roof_scale)
    if kind in ("cottage", "hall", "brick") and os.path.exists(chimney):
        place_oriented(chimney, (0.28, 0.18, roof_z + 0.15), scale=0.85)
    if kind == "aether":
        banner = os.path.join(TOWN, "banner-green.glb")
        if os.path.exists(banner):
            place_oriented(banner, (0, -0.55, 1.7))
        if os.path.exists(chimney):
            place_oriented(chimney, (0.22, 0.16, roof_z + 0.2), scale=0.7)
    normalize(height={"thatch": 2.6, "cottage": 2.9, "hall": 3.6, "brick": 4.0, "aether": 4.6}[kind])
    export("house_" + kind)


def build_harbor():
    reset()
    planks = os.path.join(PIRATE, "platform-planks.glb")
    post = os.path.join(PIRATE, "mast.glb")
    crate = os.path.join(PIRATE, "crate.glb")
    for i, y in enumerate((-1.6, 0.0, 1.6)):
        if os.path.exists(planks):
            place(planks, (0, y, 0))
    if os.path.exists(post):
        place(post, (-0.8, -1.4, 0), scale=0.45)
        place(post, (0.8, 1.4, 0), scale=0.45)
    if os.path.exists(crate):
        place(crate, (1.1, 0.2, 0.15), scale=0.7)
    normalize(length=8.0)
    export("harbor")


def build_skyport():
    reset()
    hangar = os.path.join(SPACE, "hangar_smallA.glb")
    craft_pad = os.path.join(SPACE, "hangar_roundB.glb")
    if os.path.exists(hangar):
        place(hangar, (0, 0, 0))
    if os.path.exists(craft_pad):
        place(craft_pad, (0, 2.4, 0), scale=0.7)
    normalize(length=9.0)
    export("skyport")


def build_bridge():
    reset()
    mid = os.path.join(NATUREKIT, "bridge_wood.glb")
    if os.path.exists(mid):
        place(mid, (0, 0, 0))
    normalize(length=6.5)
    export("bridge")


def build_airship():
    reset()
    craft = os.path.join(SPACE, "craft_speederB.glb")
    if os.path.exists(craft):
        place(craft, (0, 0, 0))
    normalize(length=2.6)
    export("airship")


def build_roots():
    reset()
    for i, name in enumerate(("stump_oldTall.glb", "rock_tallC.glb", "stump_round.glb")):
        path = os.path.join(NATUREKIT, name)
        if os.path.exists(path):
            place(path, ((i - 1) * 0.4, 0, -i * 0.15), rot=(math.pi, 0, i), scale=0.8)
    normalize(height=3.2)
    export("roots")


def build_great_tree():
    """A hero tree with a visible trunk and several canopy masses, not one flat disc."""
    reset()
    pieces = [
        ("CommonTree_5.fbx", (0, 0, 0), 1.0),
        ("CommonTree_1.fbx", (1.6, 0.4, 0.2), 0.72),
        ("CommonTree_3.fbx", (-1.5, -0.3, 0.4), 0.68),
        ("PalmTree_1.fbx", (0.4, 1.7, 0), 0.62),
        ("PalmTree_4.fbx", (-0.3, -1.6, 0), 0.58),
    ]
    for name, loc, scale in pieces:
        path = os.path.join(NATURE, name)
        if os.path.exists(path):
            place(path, loc, scale=scale)
    recolor()
    normalize(height=18.0)
    export("great_tree")


def main():
    jobs = [
        (os.path.join(NATURE, "CommonTree_1.fbx"), "tree_0", 6.0),
        (os.path.join(NATURE, "CommonTree_3.fbx"), "tree_1", 6.4),
        (os.path.join(NATURE, "PalmTree_2.fbx"), "tree_2", 6.2),
        (os.path.join(NATURE, "Willow_3.fbx"), "tree_3", 5.6),
        (os.path.join(NATURE, "Plant_1.fbx"), "fern", 0.7),
        (os.path.join(NATURE, "Bush_1.fbx"), "bush", 1.1),
        (os.path.join(NATUREKIT, "mushroom_redTall.glb"), "glow_0", 1.15),
        (os.path.join(NATUREKIT, "mushroom_tanGroup.glb"), "glow_1", 0.95),
        (os.path.join(NATUREKIT, "flower_redA.glb"), "flower", 0.55),
        (os.path.join(NATURE, "Rock_Moss_1.fbx"), "rock_0", 1.3),
        (os.path.join(NATUREKIT, "rock_largeA.glb"), "rock_1", 1.6),
        (os.path.join(NATUREKIT, "cliff_large_rock.glb"), "cliff", 3.4),
        (os.path.join(SHIPS, "Ships by @Quaternius", "FBX", "BoatWSail.fbx"), "boat", None),
    ]
    # Boat is normalized by length below.
    for src, dest, height in jobs:
        if not os.path.exists(src):
            print("missing", src)
            continue
        if dest == "boat":
            convert_file(src, dest, length=2.4)
        else:
            convert_file(src, dest, height=height)
    build_great_tree()
    for kind in ("thatch", "cottage", "hall", "brick", "aether"):
        build_house(kind)
    build_bridge()
    build_harbor()
    build_skyport()
    build_airship()
    build_roots()
    citizen = os.path.join(CHARS, "Casual_Male.fbx")
    if os.path.exists(citizen):
        reset()
        import_any(citizen)
        arm = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
        arm.animation_data_create()
        keep = []
        for action in list(bpy.data.actions):
            short = action.name.split("|")[-1]
            if short in ("Idle", "Walk", "PickUp"):
                action.name = short
                track = arm.animation_data.nla_tracks.new()
                track.name = short
                track.strips.new(short, int(action.frame_range[0]), action)
                keep.append(short)
        arm.animation_data.action = None
        print("citizen clips", keep)
        normalize(height=1.56)
        export("citizen", animations=True)


if __name__ == "__main__":
    if "--houses" in sys.argv:
        for kind in ("thatch", "cottage", "hall", "brick", "aether"):
            build_house(kind)
    else:
        main()
