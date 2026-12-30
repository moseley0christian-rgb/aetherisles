"""
Convert the free CC0 polish packs into the GLBs the renderer loads.

Run from the repository root:

    blender -b -P tools/art/export_polish.py -- /tmp/cc0

Keeps the earlier jungle models. Adds Stylized Nature pieces, Medieval
Village houses and bridges, Fantasy Props, a few Kenney Nature Kit plants,
and a weaponless KayKit citizen. Textures are capped at 256 so the phone
download stays small. Source zips are not stored in the repository.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "assets", "models")
SRC = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "/tmp/cc0"

NATURE = os.path.join(SRC, "stylized", "glTF")
VILLAGE = os.path.join(SRC, "village", "glTF")
PROPS = os.path.join(SRC, "props", "Exports", "glTF")
NATUREKIT = os.path.join(SRC, "naturekit", "Models", "GLTF format")
TOWN = os.path.join(SRC, "town", "Models", "GLB format")
KAYKIT = os.path.join(SRC, "kaykit-adventurers", "addons", "kaykit_character_pack_adventures", "Characters", "gltf", "Rogue.glb")

KEEP_CLIPS = {"Idle_Rig": "Idle", "Walking_A_Rig": "Walk", "Interact_Rig": "Interact", "PickUp_Rig": "PickUp"}
DROP_NODES = ("knife", "crossbow", "throwable", "shield", "sword", "bow", "axe", "icosphere")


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


def shrink_images(limit=512):
    for image in bpy.data.images:
        if image.size[0] <= 0 or image.size[1] <= 0:
            continue
        longest = max(image.size[0], image.size[1])
        if longest <= limit:
            continue
        scale = limit / longest
        image.scale(max(1, int(image.size[0] * scale)), max(1, int(image.size[1] * scale)))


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


def canonical_material(name):
    base = name or "mat"
    if "." in base and base.rsplit(".", 1)[-1].isdigit():
        base = base.rsplit(".", 1)[0]
    return base


def dedupe_materials():
    """Imported kit pieces clone materials. Point them at one copy so a join can merge."""
    canon = {}
    for mat in list(bpy.data.materials):
        key = canonical_material(mat.name)
        if key not in canon:
            canon[key] = mat
            mat.name = key
    for obj in mesh_objects():
        for slot in obj.material_slots:
            if slot.material:
                slot.material = canon[canonical_material(slot.material.name)]


def join_by_material():
    """Collapse a modular house into one mesh per material so phones draw fewer calls."""
    dedupe_materials()
    bpy.ops.object.select_all(action="DESELECT")
    for obj in list(bpy.context.scene.objects):
        if obj.parent:
            world = obj.matrix_world.copy()
            obj.parent = None
            obj.matrix_world = world
    meshes = mesh_objects()
    for obj in meshes:
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    groups = {}
    for obj in mesh_objects():
        key = obj.data.materials[0].name if obj.data.materials and obj.data.materials[0] else obj.name
        groups.setdefault(key, []).append(obj)
    for objs in groups.values():
        if len(objs) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()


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
        export_image_format="AUTO",
    )
    print("wrote", path, os.path.getsize(path))


def convert_file(src, dest, height=None, length=None):
    reset()
    import_any(src)
    shrink_images(256)
    normalize(height=height, length=length)
    export(dest)


def place(path, loc, rot=(0, 0, 0), scale=1.0):
    objs = import_any(path)
    roots = [obj for obj in objs if obj.parent is None or obj.parent not in objs]
    for obj in roots:
        obj.rotation_mode = "XYZ"
        obj.location = loc
        obj.rotation_euler = rot
        obj.scale = (scale, scale, scale)
    return objs


def kit(folder, name):
    return os.path.join(folder, name)


def ring(width, depth, z, straight, door, window, corner):
    """Closed rectangular shell. Walls face outward; the kit wall exterior is +Y."""
    hx, hy = width * 0.5, depth * 0.5
    xs = [(-hx + 1.0) + i * 2.0 for i in range(width // 2)]
    ys = [(-hy + 1.0) + i * 2.0 for i in range(depth // 2)]
    for i, x in enumerate(xs):
        south = door if i == len(xs) // 2 else (window if i % 2 == 0 else straight)
        place(south, (x, -hy, z), (0, 0, math.pi))
        north = window if i % 2 == 1 else straight
        place(north, (x, hy, z), (0, 0, 0))
    for i, y in enumerate(ys):
        piece = window if i % 2 == 0 else straight
        place(piece, (hx, y, z), (0, 0, -math.pi / 2))
        place(piece, (-hx, y, z), (0, 0, math.pi / 2))
    for sx, sy, yaw in ((hx, hy, 0), (-hx, hy, math.pi / 2), (-hx, -hy, math.pi), (hx, -hy, -math.pi / 2)):
        place(corner, (sx, sy, z), (0, 0, yaw))


def build_house(kind):
    reset()
    plaster = kit(VILLAGE, "Wall_Plaster_Straight.gltf")
    plaster_door = kit(VILLAGE, "Wall_Plaster_Door_Round.gltf")
    plaster_win = kit(VILLAGE, "Wall_Plaster_Window_Wide_Round.gltf")
    brick = kit(VILLAGE, "Wall_UnevenBrick_Straight.gltf")
    brick_door = kit(VILLAGE, "Wall_UnevenBrick_Door_Round.gltf")
    brick_win = kit(VILLAGE, "Wall_UnevenBrick_Window_Wide_Round.gltf")
    wood_corner = kit(VILLAGE, "Corner_Exterior_Wood.gltf")
    brick_corner = kit(VILLAGE, "Corner_Exterior_Brick.gltf")
    if kind == "thatch":
        ring(4, 4, 0, plaster, plaster_door, plaster_win, wood_corner)
        place(kit(VILLAGE, "Roof_RoundTiles_4x4.gltf"), (0, 0, 3.05))
        place(kit(VILLAGE, "Roof_Front_Brick4.gltf"), (0, -2.05, 3.05), (0, 0, math.pi))
        place(kit(VILLAGE, "Roof_Front_Brick4.gltf"), (0, 2.05, 3.05))
        place(kit(VILLAGE, "Prop_Vine1.gltf"), (1.6, -2.05, 2.4))
        height = 2.8
    elif kind == "cottage":
        ring(4, 4, 0, plaster, plaster_door, plaster_win, wood_corner)
        place(kit(VILLAGE, "Roof_RoundTiles_4x4.gltf"), (0, 0, 3.05))
        place(kit(VILLAGE, "Roof_Front_Brick4.gltf"), (0, -2.05, 3.05), (0, 0, math.pi))
        place(kit(VILLAGE, "Roof_Front_Brick4.gltf"), (0, 2.05, 3.05))
        place(kit(VILLAGE, "Prop_Chimney.gltf"), (1.15, 0.8, 3.2), scale=0.72)
        place(kit(VILLAGE, "Prop_Vine2.gltf"), (-1.7, -2.05, 2.2))
        height = 3.2
    elif kind == "hall":
        ring(6, 4, 0, plaster, plaster_door, plaster_win, wood_corner)
        place(kit(VILLAGE, "Roof_RoundTiles_6x4.gltf"), (0, 0, 3.05))
        place(kit(VILLAGE, "Roof_Front_Brick6.gltf"), (0, -2.05, 3.05), (0, 0, math.pi))
        place(kit(VILLAGE, "Roof_Front_Brick6.gltf"), (0, 2.05, 3.05))
        place(kit(VILLAGE, "Prop_Chimney.gltf"), (2.0, 0.6, 3.3), scale=0.8)
        place(kit(VILLAGE, "Stairs_Exterior_Straight.gltf"), (0, -3.15, 0), (0, 0, math.pi), 0.7)
        height = 3.8
    elif kind == "brick":
        ring(4, 4, 0, brick, brick_door, brick_win, brick_corner)
        ring(4, 4, 3.12, brick, brick, brick_win, brick_corner)
        place(kit(VILLAGE, "Roof_RoundTiles_4x4.gltf"), (0, 0, 6.2))
        place(kit(VILLAGE, "Roof_Front_Brick4.gltf"), (0, -2.05, 6.2), (0, 0, math.pi))
        place(kit(VILLAGE, "Roof_Front_Brick4.gltf"), (0, 2.05, 6.2))
        place(kit(VILLAGE, "Prop_Chimney2.gltf"), (1.2, 0.7, 6.3), scale=0.7)
        height = 4.4
    else:
        ring(4, 4, 0, brick, brick_door, brick_win, brick_corner)
        ring(4, 4, 3.12, brick, brick, brick_win, brick_corner)
        ring(4, 4, 6.24, plaster, plaster, plaster_win, wood_corner)
        place(kit(VILLAGE, "Roof_Tower_RoundTiles.gltf"), (0, 0, 9.3), scale=0.78)
        place(kit(VILLAGE, "Prop_Vine4.gltf"), (1.8, -2.1, 4.6))
        place(kit(VILLAGE, "Prop_Vine5.gltf"), (-1.8, 2.1, 5.2), (0, 0, math.pi))
        height = 5.2
    join_by_material()
    shrink_images(256)
    normalize(height=height)
    export("house_" + kind)


def build_bridge(kind):
    reset()
    if kind == "wood":
        floor = kit(VILLAGE, "Floor_WoodDark.gltf")
        rail = kit(VILLAGE, "Prop_WoodenFence_Single.gltf")
        post = kit(VILLAGE, "Prop_Support.gltf")
    else:
        floor = kit(VILLAGE, "Floor_Brick.gltf")
        rail = kit(VILLAGE, "Prop_ExteriorBorder_Straight1.gltf")
        post = kit(VILLAGE, "Corner_Exterior_Brick.gltf")
    for i, x in enumerate((-3, -1, 1, 3)):
        place(floor, (x, 0, 0.15))
        place(rail, (x, 1.05, 0.2))
        place(rail, (x, -1.05, 0.2), (0, 0, math.pi))
    for x in (-4.1, 4.1):
        place(post, (x, 1.05, 0))
        place(post, (x, -1.05, 0))
    join_by_material()
    shrink_images(256)
    normalize(length=8.0)
    export("bridge_" + kind)


def export_citizen():
    reset()
    import_any(KAYKIT)
    for obj in list(bpy.context.scene.objects):
        label = obj.name.lower()
        if any(token in label for token in DROP_NODES):
            bpy.data.objects.remove(obj, do_unlink=True)
    for action in list(bpy.data.actions):
        if action.name not in KEEP_CLIPS:
            bpy.data.actions.remove(action)
        else:
            action.name = KEEP_CLIPS[action.name]
    rig = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
    rig.animation_data_create()
    for track in list(rig.animation_data.nla_tracks):
        rig.animation_data.nla_tracks.remove(track)
    for action in bpy.data.actions:
        track = rig.animation_data.nla_tracks.new()
        track.name = action.name
        track.strips.new(action.name, int(action.frame_range[0]), action)
    shrink_images(256)
    normalize(height=1.7)
    print("citizen clips", [action.name for action in bpy.data.actions])
    export("citizen", animations=True)


def main():
    jobs = [
        (kit(NATURE, "CommonTree_3.gltf"), "tree_soft_0", 6.4, None),
        (kit(NATURE, "TwistedTree_2.gltf"), "tree_soft_1", 5.6, None),
        (kit(NATURE, "CommonTree_5.gltf"), "tree_soft_2", 7.2, None),
        (kit(NATURE, "Plant_1_Big.gltf"), "plant_big", 1.8, None),
        (kit(NATURE, "Plant_7_Big.gltf"), "plant_fan", 1.6, None),
        (kit(NATURE, "Fern_1.gltf"), "fern_soft", 1.1, None),
        (kit(NATURE, "Bush_Common.gltf"), "bush_soft", 1.3, None),
        (kit(NATURE, "Bush_Common_Flowers.gltf"), "bush_flower", 1.4, None),
        (kit(NATURE, "Flower_4_Group.gltf"), "flower_soft", 0.7, None),
        (kit(NATURE, "Grass_Common_Tall.gltf"), "grass_0", 0.55, None),
        (kit(NATURE, "Grass_Wispy_Tall.gltf"), "grass_1", 0.7, None),
        (kit(NATURE, "Rock_Medium_2.gltf"), "rock_soft", None, 1.6),
        (kit(NATURE, "Mushroom_Common.gltf"), "mushroom_soft", 0.55, None),
        (kit(NATUREKIT, "lily_large.glb"), "lily", 0.25, None),
        (kit(NATUREKIT, "crops_bambooStageB.glb"), "bamboo", 2.4, None),
        (kit(NATUREKIT, "cliff_waterfall_rock.glb"), "fall_rock", 3.2, None),
        (kit(NATUREKIT, "cliff_waterfallTop_rock.glb"), "fall_top", 2.4, None),
        (kit(NATUREKIT, "hanging_moss.glb"), "moss_hang", 2.6, None),
        (kit(VILLAGE, "Prop_Vine1.gltf"), "vine", 2.2, None),
        (kit(PROPS, "Stall_Empty.gltf"), "prop_stall", 2.2, None),
        (kit(PROPS, "Stall_Cart_Empty.gltf"), "prop_cart", None, 2.4),
        (kit(PROPS, "Barrel.gltf"), "prop_barrel", 0.9, None),
        (kit(PROPS, "Crate_Wooden.gltf"), "prop_crate", 0.7, None),
        (kit(PROPS, "Bench.gltf"), "prop_bench", 0.7, None),
        (kit(TOWN, "lantern.glb"), "prop_lantern", 1.6, None),
        (kit(VILLAGE, "Prop_WoodenFence_Single.gltf"), "prop_fence", 0.85, None),
    ]
    for src, dest, height, length in jobs:
        if not os.path.exists(src):
            raise RuntimeError("missing " + src)
        convert_file(src, dest, height=height, length=length)
    for kind in ("thatch", "cottage", "hall", "brick", "aether"):
        build_house(kind)
    build_bridge("wood")
    build_bridge("stone")
    export_citizen()


if __name__ == "__main__":
    main()
