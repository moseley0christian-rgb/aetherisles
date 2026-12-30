"""Minimal glTF 2.0 binary writer for generated Aether Isles meshes."""
from __future__ import annotations

import json
import struct
from typing import Any


def _align(n: int, a: int = 4) -> int:
    return (n + a - 1) & ~(a - 1)


class Mesh:
    def __init__(self) -> None:
        self.positions: list[float] = []
        self.normals: list[float] = []
        self.uvs: list[float] = []
        self.joints: list[int] = []
        self.weights: list[float] = []
        self.indices: list[int] = []
        self.material = 0

    def add_vertex(self, p, n, uv, joints=None, weights=None) -> int:
        i = len(self.positions) // 3
        self.positions.extend(p)
        self.normals.extend(n)
        self.uvs.extend(uv)
        if joints is not None:
            self.joints.extend(joints)
            self.weights.extend(weights)
        return i

    def tri(self, a: int, b: int, c: int) -> None:
        self.indices.extend((a, b, c))


def compute_normals(mesh: Mesh) -> None:
    nvert = len(mesh.positions) // 3
    acc = [[0.0, 0.0, 0.0] for _ in range(nvert)]
    idx = mesh.indices
    pos = mesh.positions
    for t in range(0, len(idx), 3):
        i0, i1, i2 = idx[t], idx[t + 1], idx[t + 2]
        ax, ay, az = pos[i0 * 3 : i0 * 3 + 3]
        bx, by, bz = pos[i1 * 3 : i1 * 3 + 3]
        cx, cy, cz = pos[i2 * 3 : i2 * 3 + 3]
        ux, uy, uz = bx - ax, by - ay, bz - az
        vx, vy, vz = cx - ax, cy - ay, cz - az
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        for i in (i0, i1, i2):
            acc[i][0] += nx
            acc[i][1] += ny
            acc[i][2] += nz
    mesh.normals = []
    for x, y, z in acc:
        l = (x * x + y * y + z * z) ** 0.5 or 1.0
        mesh.normals.extend((x / l, y / l, z / l))


def write_glb(path: str, meshes: list[Mesh], materials: list[dict], extras: dict | None = None) -> None:
    blob = bytearray()
    views: list[dict] = []
    accessors: list[dict] = []

    def add_view(data: bytes, target: int | None = None) -> int:
        nonlocal blob
        pad = _align(len(blob)) - len(blob)
        blob.extend(b"\x00" * pad)
        offset = len(blob)
        blob.extend(data)
        view = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target:
            view["target"] = target
        views.append(view)
        return len(views) - 1

    def add_accessor(view: int, ctype: int, count: int, typ: str, mn=None, mx=None) -> int:
        acc: dict[str, Any] = {
            "bufferView": view,
            "componentType": ctype,
            "count": count,
            "type": typ,
        }
        if mn is not None:
            acc["min"] = mn
            acc["max"] = mx
        accessors.append(acc)
        return len(accessors) - 1

    gl_meshes = []
    nodes = []
    for mi, mesh in enumerate(meshes):
        if not mesh.normals or len(mesh.normals) != len(mesh.positions):
            compute_normals(mesh)
        pos = mesh.positions
        xs, ys, zs = pos[0::3], pos[1::3], pos[2::3]
        pview = add_view(struct.pack("<" + "f" * len(pos), *pos), 34962)
        nview = add_view(struct.pack("<" + "f" * len(mesh.normals), *mesh.normals), 34962)
        uview = add_view(struct.pack("<" + "f" * len(mesh.uvs), *mesh.uvs), 34962)
        indexed = mesh.indices
        if max(indexed) > 65535:
            iview = add_view(struct.pack("<" + "I" * len(indexed), *indexed), 34963)
            iacc = add_accessor(iview, 5125, len(indexed), "SCALAR")
        else:
            iview = add_view(struct.pack("<" + "H" * len(indexed), *indexed), 34963)
            iacc = add_accessor(iview, 5123, len(indexed), "SCALAR")
        attrs = {
            "POSITION": add_accessor(
                pview, 5126, len(pos) // 3, "VEC3",
                [min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)],
            ),
            "NORMAL": add_accessor(nview, 5126, len(mesh.normals) // 3, "VEC3"),
            "TEXCOORD_0": add_accessor(uview, 5126, len(mesh.uvs) // 2, "VEC2"),
        }
        if mesh.joints:
            jview = add_view(bytes(mesh.joints), 34962)
            wview = add_view(struct.pack("<" + "f" * len(mesh.weights), *mesh.weights), 34962)
            attrs["JOINTS_0"] = add_accessor(jview, 5121, len(mesh.joints) // 4, "VEC4")
            attrs["WEIGHTS_0"] = add_accessor(wview, 5126, len(mesh.weights) // 4, "VEC4")
        gl_meshes.append({
            "primitives": [{
                "attributes": attrs,
                "indices": iacc,
                "material": mesh.material,
            }]
        })
        nodes.append({"mesh": mi, "name": f"mesh_{mi}"})

    gltf: dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "aetherisles-tools-art"},
        "buffers": [{"byteLength": 0}],
        "bufferViews": views,
        "accessors": accessors,
        "materials": materials,
        "meshes": gl_meshes,
        "nodes": nodes,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "scene": 0,
    }
    if extras:
        gltf.update(extras)

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_pad = _align(len(json_bytes)) - len(json_bytes)
    json_bytes += b" " * json_pad
    bin_pad = _align(len(blob)) - len(blob)
    blob.extend(b"\x00" * bin_pad)
    gltf["buffers"][0]["byteLength"] = len(blob)
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_pad = _align(len(json_bytes)) - len(json_bytes)
    json_bytes += b" " * json_pad

    total = 12 + 8 + len(json_bytes) + 8 + len(blob)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(blob), 0x004E4942))
        f.write(blob)


def pbr(name: str, color=(1, 1, 1, 1), metallic=0.0, roughness=0.85, tex=None, emissive=None, alpha=None) -> dict:
    mat: dict[str, Any] = {
        "name": name,
        "pbrMetallicRoughness": {
            "baseColorFactor": list(color),
            "metallicFactor": metallic,
            "roughnessFactor": roughness,
        },
    }
    if tex is not None:
        mat["pbrMetallicRoughness"]["baseColorTexture"] = {"index": tex}
    if emissive:
        mat["emissiveFactor"] = list(emissive)
    if alpha:
        mat["alphaMode"] = alpha
        mat["alphaCutoff"] = 0.35
        mat["doubleSided"] = True
    return mat
