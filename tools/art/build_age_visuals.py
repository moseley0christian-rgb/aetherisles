"""Assemble the age-landmark models the renderer loads.

Run from the repository root after unpacking the CC0 kits named below:

    blender -b -P tools/art/build_age_visuals.py -- /tmp/cc0-age

Castle pieces come from Kenney Castle Kit. Town walls, roofs, stairs,
pillars, chimneys, and lanterns come from Kenney Fantasy Town Kit.
Factory walls come from Kenney Factory Kit. Each zip's License.txt states
CC0. Domes, crystals, smoke, and the living star are modeled here so those
shapes stay soft. Source zips are not stored in the repository.
"""
from __future__ import annotations

import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "assets", "models")
SRC = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "/tmp/cc0-age"

CASTLE = os.path.join(SRC, "castle", "Models", "GLB format")
TOWN = os.path.join(SRC, "fantasy", "Models", "GLB format")
FACTORY = os.path.join(SRC, "factory", "Models", "GLB format")


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"


def mat(name, color, roughness=0.72, emission=None, emit=0.0, metallic=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit
    return material


def link(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(material)
    return obj


def import_glb(path):
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [obj for obj in bpy.context.scene.objects if obj not in before]


def piece_bounds(objs):
    pts = []
    for obj in objs:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            pts.append(obj.matrix_world @ Vector(corner))
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx


def place(folder, name, loc, rot_z=0.0, scale=1.0):
    """Place a kit piece so its footprint is centered on loc and its base sits at loc.z.

    Several Kenney pieces are authored off the origin, so a raw location leaves gaps.
    """
    path = os.path.join(folder, name + ".glb")
    objs = import_glb(path)
    roots = [obj for obj in objs if obj.parent is None]
    for obj in roots:
        # glTF roots arrive in quaternion mode, which ignores rotation_euler.
        obj.rotation_mode = "XYZ"
        obj.rotation_euler = (0.0, 0.0, rot_z)
        obj.scale = (scale, scale, scale)
    bpy.context.view_layer.update()
    mn, mx = piece_bounds(objs)
    dx = loc[0] - (mn.x + mx.x) * 0.5
    dy = loc[1] - (mn.y + mx.y) * 0.5
    dz = loc[2] - mn.z
    for obj in roots:
        obj.location.x += dx
        obj.location.y += dy
        obj.location.z += dz
    bpy.context.view_layer.update()
    return roots


def cube(name, loc, scale, material):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    link(obj, material)
    bpy.ops.object.shade_flat()
    return obj


def cyl(name, loc, radius, depth, material, verts=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    link(obj, material)
    bpy.ops.object.shade_smooth()
    return obj


def cone(name, loc, radius, depth, material, verts=8):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=radius, radius2=0.02, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    link(obj, material)
    bpy.ops.object.shade_flat()
    return obj


def ico(name, loc, radius, material, subdiv=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    link(obj, material)
    bpy.ops.object.shade_smooth()
    return obj


def gem(name, loc, radius, material, tall=1.6):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (1, 1, tall)
    bpy.ops.object.transform_apply(scale=True)
    link(obj, material)
    bpy.ops.object.shade_flat()
    return obj


def mesh_objects():
    return [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]


def bounds():
    pts = []
    for obj in mesh_objects():
        for corner in obj.bound_box:
            pts.append(obj.matrix_world @ Vector(corner))
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx


def sit_on_ground(target_height):
    bpy.context.view_layer.update()
    mn, mx = bounds()
    height = max(0.001, mx.z - mn.z)
    scale = target_height / height
    for obj in bpy.context.scene.objects:
        if obj.parent is None:
            obj.scale *= scale
            obj.location *= scale
    bpy.context.view_layer.update()
    mn, mx = bounds()
    for obj in bpy.context.scene.objects:
        if obj.parent is None:
            obj.location.z -= mn.z
            obj.location.x -= (mn.x + mx.x) * 0.5
            obj.location.y -= (mn.y + mx.y) * 0.5


def export(name):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
    )
    tris = 0
    for obj in mesh_objects():
        obj.data.calc_loop_triangles()
        tris += len(obj.data.loop_triangles)
    print(f"WROTE {name} tris={tris} bytes={os.path.getsize(path)}")


def build_wonder():
    reset()
    stone = mat("WonderStone", (0.86, 0.78, 0.62), 0.78)
    trim = mat("WonderTrim", (0.72, 0.58, 0.36), 0.55)
    roof = mat("WonderTile", (0.62, 0.32, 0.22), 0.62)
    gold = mat("WonderGold", (0.83, 0.66, 0.32), 0.38, metallic=0.35)
    crystal = mat("WonderCrystal", (0.55, 0.92, 0.82), 0.18, emission=(0.35, 0.9, 0.75), emit=1.4)
    # Stepped approach, then a colonnade of town pillars.
    place(TOWN, "stairs-wide-stone", (0, -2.45, 0), math.pi / 2, 1.45)
    cube("plinth", (0, 0.2, 0.18), (4.8, 3.8, 0.36), stone)
    cube("step", (0, 0.2, 0.46), (4.0, 3.1, 0.22), trim)
    for x in (-1.4, -0.47, 0.47, 1.4):
        place(TOWN, "pillar-stone", (x, -0.9, 0.56), 0, 2.15)
        place(TOWN, "pillar-stone", (x, 1.15, 0.56), 0, 2.15)
    cube("cella", (0, 0.15, 1.7), (1.55, 1.8, 2.05), stone)
    cube("door", (0, -0.78, 1.25), (0.46, 0.08, 1.2), trim)
    cube("architrave", (0, 0.12, 2.78), (3.6, 2.6, 0.2), trim)
    place(TOWN, "roof-high-gable", (0, 0.12, 2.88), math.pi / 2, 1.85)
    cyl("finial", (0, 0.12, 4.15), 0.07, 0.28, gold, 8)
    gem("crystal", (0, 0.12, 4.55), 0.24, crystal, 1.45)
    sit_on_ground(6.2)
    export("wonder")


def build_castle():
    reset()
    # A small keep: four roofed towers, curtain walls, a gate, and a banner.
    corners = ((-1.6, -1.6), (1.6, -1.6), (-1.6, 1.6), (1.6, 1.6))
    for x, y in corners:
        place(CASTLE, "tower-square-base", (x, y, 0))
        place(CASTLE, "tower-square-mid-windows", (x, y, 1.15))
        place(CASTLE, "tower-square-top-roof-high", (x, y, 2.4))
    for x in (-0.5, 0.5):
        place(CASTLE, "wall", (x, -1.6, 0), 0)
        place(CASTLE, "wall", (x, 1.6, 0), 0)
    for y in (-0.5, 0.5):
        place(CASTLE, "wall", (-1.6, y, 0), math.pi / 2)
        place(CASTLE, "wall", (1.6, y, 0), math.pi / 2)
    place(CASTLE, "gate", (0, -1.72, 0), 0, 1.15)
    place(CASTLE, "tower-square", (0, 0.15, 0), 0, 1.15)
    place(CASTLE, "tower-square-top-roof", (0, 0.15, 1.5), 0, 1.15)
    place(CASTLE, "flag-banner-long", (0.15, -1.85, 1.7), 0, 1.1)
    sit_on_ground(7.0)
    export("castle")


def build_cathedral():
    reset()
    glow = mat("CathedralGlow", (1.0, 0.86, 0.55), 0.3, emission=(1.0, 0.78, 0.4), emit=0.7)
    # Kit walls are one unit wide and thin on X, so side walls keep rot 0
    # and front walls turn a quarter turn. Centers sit one unit apart.
    for y in (-1.5, -0.5, 0.5, 1.5):
        place(TOWN, "wall-window-round", (-1.05, y, 0), 0)
        place(TOWN, "wall-window-round", (1.05, y, 0), math.pi)
        place(TOWN, "wall-window-round", (-1.05, y, 1.0), 0)
        place(TOWN, "wall-window-round", (1.05, y, 1.0), math.pi)
    for x in (-1.0, 0.0, 1.0):
        if x == 0:
            place(TOWN, "wall-doorway-round", (x, -2.05, 0), math.pi / 2)
        else:
            place(TOWN, "wall-window-round", (x, -2.05, 0), math.pi / 2)
        place(TOWN, "wall-window-round", (x, -2.05, 1.0), math.pi / 2)
        place(TOWN, "wall", (x, 2.05, 0), -math.pi / 2)
        place(TOWN, "wall-window-small", (x, 2.05, 1.0), -math.pi / 2)
    roof = mat("CathedralRoof", (0.62, 0.3, 0.24), 0.68)
    mesh = bpy.data.meshes.new("nave-roof")
    # One closed gable, so the two slopes meet on the ridge.
    verts = [
        (-1.85, -2.35, 2.05), (0.0, -2.35, 3.55), (1.85, -2.35, 2.05),
        (-1.85, 2.45, 2.05), (0.0, 2.45, 3.55), (1.85, 2.45, 2.05),
    ]
    faces = [(0, 1, 4, 3), (1, 2, 5, 4), (0, 3, 5, 2), (0, 2, 1), (3, 4, 5)]
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    roof_obj = bpy.data.objects.new("nave-roof", mesh)
    bpy.context.scene.collection.objects.link(roof_obj)
    link(roof_obj, roof)
    for x in (-1.55, 1.55):
        for yaw, dx, dy in ((0, -0.42, 0), (math.pi, 0.42, 0), (math.pi / 2, 0, -0.42), (-math.pi / 2, 0, 0.42)):
            place(TOWN, "wall", (x + dx, -2.55 + dy, 2.0), yaw, 0.85)
            place(TOWN, "wall-window-small", (x + dx, -2.55 + dy, 2.85), yaw, 0.85)
        place(TOWN, "roof-high-point", (x, -2.55, 3.7), 0, 1.15)
    rose = cyl("rose", (0, -2.16, 1.55), 0.28, 0.06, glow, 14)
    rose.rotation_mode = "XYZ"
    rose.rotation_euler[0] = math.pi / 2
    sit_on_ground(7.6)
    export("cathedral")


def build_observatory():
    reset()
    wall = mat("ObsWall", (0.82, 0.76, 0.64), 0.78)
    dome_mat = mat("ObsDome", (0.42, 0.62, 0.58), 0.38, metallic=0.18)
    brass = mat("ObsBrass", (0.72, 0.56, 0.28), 0.35, metallic=0.4)
    glass = mat("ObsGlass", (0.55, 0.78, 0.86), 0.2, emission=(0.3, 0.55, 0.7), emit=0.55)
    place(TOWN, "stairs-stone", (0, -1.7, 0), math.pi / 2, 1.05)
    cyl("drum", (0, 0, 1.2), 1.35, 2.4, wall, 18)
    cyl("cornice", (0, 0, 2.42), 1.48, 0.16, brass, 18)
    for i in range(6):
        a = i * math.tau / 6 + 0.3
        pane = cube("pane", (math.cos(a) * 1.36, math.sin(a) * 1.36, 1.25), (0.08, 0.42, 0.7), glass)
        pane.rotation_euler[2] = a
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=10, radius=1.42, location=(0, 0, 2.48))
    dome = bpy.context.active_object
    dome.name = "dome"
    dome.scale = (1, 1, 0.62)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.bisect(plane_co=(0, 0, 2.48), plane_no=(0, 0, 1), clear_inner=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    link(dome, dome_mat)
    bpy.ops.object.shade_smooth()
    cube("slit", (0, -0.15, 2.95), (0.24, 1.15, 0.5), glass)
    scope = cyl("scope", (0, -1.05, 3.05), 0.07, 1.15, brass, 8)
    scope.rotation_mode = "XYZ"
    scope.rotation_euler[0] = math.radians(28)
    sit_on_ground(5.6)
    export("observatory")


def build_smokestack():
    reset()
    smoke = mat("StackSmoke", (0.9, 0.88, 0.84), 0.95)
    # Front walls face Y, side walls face X. Kit walls are one unit wide.
    for x, piece in ((-1.0, "wall-window-shutters"), (0.0, "wall-doorway-square"), (1.0, "wall-window-shutters")):
        place(TOWN, piece, (x, -0.55, 0), math.pi / 2)
    for x in (-1.0, 0.0, 1.0):
        place(TOWN, "wall-window-small", (x, 0.55, 0), -math.pi / 2)
    place(TOWN, "wall", (-1.55, 0, 0), 0)
    place(TOWN, "wall", (1.55, 0, 0), math.pi)
    place(TOWN, "roof-gable", (0, 0, 1.02), math.pi / 2, 2.85)
    brick = mat("StackBrick", (0.52, 0.3, 0.24), 0.84)
    iron = mat("StackIron", (0.28, 0.27, 0.26), 0.46, metallic=0.35)
    cyl("shaft", (-0.95, 0.05, 2.85), 0.22, 3.3, brick, 12)
    cyl("band", (-0.95, 0.05, 3.7), 0.26, 0.1, iron, 12)
    place(TOWN, "chimney-top", (-0.95, 0.05, 4.45), 0, 1.15)
    ico("Smoke_0", (-0.95, 0.05, 5.15), 0.24, smoke, 1)
    ico("Smoke_1", (-0.78, 0.16, 5.55), 0.32, smoke, 1)
    ico("Smoke_2", (-1.02, 0.12, 6.0), 0.4, smoke, 1)
    sit_on_ground(6.4)
    export("smokestack")


def build_lift_crystal():
    reset()
    crystal = mat("LiftCrystal", (0.45, 0.9, 0.86), 0.16, emission=(0.25, 0.85, 0.8), emit=1.8)
    ring = mat("LiftRing", (0.75, 0.62, 0.32), 0.4, metallic=0.3)
    place(TOWN, "fountain-round", (0, 0, 0), 0, 1.15)
    place(TOWN, "pillar-stone", (0, 0, 0.35), 0, 1.3)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.55, minor_radius=0.045, location=(0, 0, 1.85))
    torus = bpy.context.active_object
    torus.name = "ring"
    link(torus, ring)
    gem("crystal", (0, 0, 2.45), 0.38, crystal, 1.7)
    gem("shardL", (-0.48, 0.08, 2.05), 0.14, crystal, 1.5)
    gem("shardR", (0.46, -0.12, 2.15), 0.12, crystal, 1.45)
    sit_on_ground(4.4)
    export("lift_crystal")


def build_lamp():
    reset()
    # The town lantern is already a street lamp. A taller copy reads around the plaza.
    place(TOWN, "lantern", (0, 0, 0), 0, 1.85)
    sit_on_ground(3.0)
    export("lamp")


def build_arcology():
    reset()
    plaster = mat("ArcologyWall", (0.8, 0.84, 0.78), 0.62)
    glass = mat("ArcologyGlass", (0.42, 0.82, 0.78), 0.18, emission=(0.25, 0.75, 0.7), emit=0.55)
    garden = mat("ArcologyGarden", (0.34, 0.6, 0.38), 0.85)
    trim = mat("ArcologyTrim", (0.72, 0.62, 0.4), 0.45, metallic=0.15)
    crown = mat("ArcologyCrown", (0.55, 0.92, 0.84), 0.18, emission=(0.3, 0.85, 0.75), emit=0.8)
    # Round stepped habitat, so the Future tower reads apart from the square houses.
    tiers = ((1.85, 0.0, 2.15), (1.38, 2.28, 2.05), (0.92, 4.46, 1.9))
    for i, (radius, z, height) in enumerate(tiers):
        cyl(f"mass{i}", (0, 0, z + height * 0.5), radius, height, plaster, 16)
        cyl(f"ledge{i}", (0, 0, z + height + 0.05), radius + 0.22, 0.12, garden, 16)
        cyl(f"band{i}", (0, 0, z + height * 0.55), radius + 0.03, 0.16, glass, 16)
        for k in range(8):
            a = k * math.tau / 8 + i * 0.2
            pane = cube(f"pane{i}{k}", (math.cos(a) * (radius + 0.02), math.sin(a) * (radius + 0.02), z + height * 0.42), (0.08, 0.34, 0.55), glass)
            pane.rotation_euler[2] = a
    cube("door", (0, -1.86, 0.7), (0.42, 0.08, 1.25), trim)
    cyl("crown", (0, 0, 6.52), 0.62, 0.22, plaster, 12)
    gem("star", (0, 0, 6.95), 0.26, crown, 1.45)
    sit_on_ground(8.2)
    export("arcology")


def build_living_star():
    reset()
    stem = mat("StarStem", (0.28, 0.5, 0.34), 0.8)
    petal = mat("StarPetal", (1.0, 0.86, 0.45), 0.42, emission=(1.0, 0.78, 0.35), emit=0.35)
    core = mat("StarCore", (0.7, 0.95, 0.88), 0.28, emission=(0.45, 0.9, 0.8), emit=0.45)
    leaf = mat("StarLeaf", (0.32, 0.55, 0.34), 0.8)
    cyl("stem", (0, 0, 0.85), 0.07, 1.7, stem, 7)
    ico("core", (0, 0, 1.78), 0.22, core, 1)
    for i in range(7):
        a = i * math.tau / 7
        petal_obj = ico(f"petal{i}", (math.cos(a) * 0.42, math.sin(a) * 0.42, 1.8), 0.26, petal, 1)
        petal_obj.scale = (1.7, 0.72, 0.42)
        petal_obj.rotation_euler[2] = a
        bpy.context.view_layer.objects.active = petal_obj
        bpy.ops.object.transform_apply(scale=True, rotation=True)
    for i, a in enumerate((0.4, 2.4, 4.3)):
        blade = cube(f"leaf{i}", (math.cos(a) * 0.22, math.sin(a) * 0.22, 0.55), (0.1, 0.38, 0.05), leaf)
        blade.rotation_euler[2] = a
    sit_on_ground(3.1)
    export("living_star")


if __name__ == "__main__":
    for folder in (CASTLE, TOWN, FACTORY):
        if not os.path.isdir(folder):
            raise SystemExit("Missing CC0 kit folder: " + folder)
    build_wonder()
    build_castle()
    build_cathedral()
    build_observatory()
    build_smokestack()
    build_lift_crystal()
    build_lamp()
    build_arcology()
    build_living_star()
