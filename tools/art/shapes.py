"""Mesh construction helpers for Aether Isles art generation."""
from __future__ import annotations

import math
from glb import Mesh

TAU = math.pi * 2


def _norm(x, y, z):
    l = math.sqrt(x * x + y * y + z * z) or 1.0
    return x / l, y / l, z / l


def add_box(mesh: Mesh, cx, cy, cz, sx, sy, sz, yaw=0.0) -> None:
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    c, s = math.cos(yaw), math.sin(yaw)
    corners = []
    for ix in (-1, 1):
        for iy in (-1, 1):
            for iz in (-1, 1):
                x, z = ix * hx, iz * hz
                corners.append((cx + x * c - z * s, cy + iy * hy, cz + x * s + z * c))
    faces = (
        (0, 1, 3, 2, (0, 0, -1), ((0, 0), (1, 0), (1, 1), (0, 1))),
        (4, 6, 7, 5, (0, 0, 1), ((0, 0), (1, 0), (1, 1), (0, 1))),
        (0, 4, 5, 1, (-1, 0, 0), ((0, 0), (1, 0), (1, 1), (0, 1))),
        (2, 3, 7, 6, (1, 0, 0), ((0, 0), (1, 0), (1, 1), (0, 1))),
        (1, 5, 7, 3, (0, 1, 0), ((0, 0), (1, 0), (1, 1), (0, 1))),
        (0, 2, 6, 4, (0, -1, 0), ((0, 0), (1, 0), (1, 1), (0, 1))),
    )
    # rebuild with stable corner indexing
    pts = [
        (cx - hx, cy - hy, cz - hz),
        (cx - hx, cy + hy, cz - hz),
        (cx + hx, cy - hy, cz - hz),
        (cx + hx, cy + hy, cz - hz),
        (cx - hx, cy - hy, cz + hz),
        (cx - hx, cy + hy, cz + hz),
        (cx + hx, cy - hy, cz + hz),
        (cx + hx, cy + hy, cz + hz),
    ]
    rot = []
    for x, y, z in pts:
        dx, dz = x - cx, z - cz
        rot.append((cx + dx * c - dz * s, y, cz + dx * s + dz * c))
    faces = (
        (0, 1, 3, 2, _norm(-s, 0, -c)),
        (4, 6, 7, 5, _norm(s, 0, c)),
        (0, 4, 5, 1, _norm(-c, 0, -s)),
        (2, 3, 7, 6, _norm(c, 0, s)),
        (1, 5, 7, 3, (0, 1, 0)),
        (0, 2, 6, 4, (0, -1, 0)),
    )
    uvs = ((0, 0), (0, 1), (1, 1), (1, 0))
    for a, b, cidx, d, n in faces:
        ids = []
        for k, pi in enumerate((a, b, cidx, d)):
            ids.append(mesh.add_vertex(rot[pi], n, uvs[k]))
        mesh.tri(ids[0], ids[1], ids[2])
        mesh.tri(ids[0], ids[2], ids[3])


def add_cylinder(mesh: Mesh, cx, cy, cz, r0, r1, h, segs=12, y0=None) -> None:
    yb = cy if y0 is None else y0
    yt = yb + h
    rings = []
    for y, r, v in ((yb, r0, 0.0), (yt, r1, 1.0)):
        ring = []
        for i in range(segs):
            a = i / segs * TAU
            x = cx + math.cos(a) * r
            z = cz + math.sin(a) * r
            n = _norm(math.cos(a), (r0 - r1) / max(h, 1e-4), math.sin(a))
            ring.append(mesh.add_vertex((x, y, z), n, (i / segs, v)))
        rings.append(ring)
    for i in range(segs):
        j = (i + 1) % segs
        mesh.tri(rings[0][i], rings[1][i], rings[1][j])
        mesh.tri(rings[0][i], rings[1][j], rings[0][j])
    # caps
    top = mesh.add_vertex((cx, yt, cz), (0, 1, 0), (0.5, 0.5))
    bot = mesh.add_vertex((cx, yb, cz), (0, -1, 0), (0.5, 0.5))
    for i in range(segs):
        j = (i + 1) % segs
        mesh.tri(top, rings[1][i], rings[1][j])
        mesh.tri(bot, rings[0][j], rings[0][i])


def add_cone(mesh: Mesh, cx, cy, cz, r, h, segs=12) -> None:
    add_cylinder(mesh, cx, cy, cz, r, 0.02, h, segs)


def add_sphere(mesh: Mesh, cx, cy, cz, rx, ry, rz, su=12, sv=8) -> None:
    grid = []
    for v in range(sv + 1):
        row = []
        pv = v / sv
        phi = pv * math.pi
        for u in range(su):
            pu = u / su
            th = pu * TAU
            x = math.sin(phi) * math.cos(th)
            y = math.cos(phi)
            z = math.sin(phi) * math.sin(th)
            n = _norm(x / max(rx, 1e-4), y / max(ry, 1e-4), z / max(rz, 1e-4))
            row.append(mesh.add_vertex((cx + x * rx, cy + y * ry, cz + z * rz), n, (pu, pv)))
        grid.append(row)
    for v in range(sv):
        for u in range(su):
            u2 = (u + 1) % su
            a, b = grid[v][u], grid[v][u2]
            c, d = grid[v + 1][u2], grid[v + 1][u]
            mesh.tri(a, d, c)
            mesh.tri(a, c, b)


def add_ico(mesh: Mesh, cx, cy, cz, r, subdiv=1, jag=0.0, seed=1) -> None:
    t = (1.0 + math.sqrt(5.0)) / 2.0
    verts = [
        (-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0),
        (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
        (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1),
    ]
    faces = [
        (0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11),
        (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
        (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9),
        (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1),
    ]
    pts = [_norm(*v) for v in verts]

    def mid(a, b, cache):
        key = (min(a, b), max(a, b))
        if key in cache:
            return cache[key]
        pa, pb = pts[a], pts[b]
        p = _norm(pa[0] + pb[0], pa[1] + pb[1], pa[2] + pb[2])
        pts.append(p)
        cache[key] = len(pts) - 1
        return cache[key]

    for _ in range(subdiv):
        cache = {}
        nxt = []
        for a, b, c in faces:
            ab, bc, ca = mid(a, b, cache), mid(b, c, cache), mid(c, a, cache)
            nxt.extend(((a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)))
        faces = nxt

    ids = []
    for i, p in enumerate(pts):
        nse = 1.0 + jag * math.sin(i * 12.9898 + seed) * math.cos(i * 4.1414 + seed)
        rr = r * nse
        ids.append(mesh.add_vertex((cx + p[0] * rr, cy + p[1] * rr, cz + p[2] * rr), p, (p[0] * 0.5 + 0.5, p[1] * 0.5 + 0.5)))
    for a, b, c in faces:
        mesh.tri(ids[a], ids[b], ids[c])


def add_leaf_card(mesh: Mesh, cx, cy, cz, w, h, yaw, pitch=0.4) -> None:
    cyaw, syaw = math.cos(yaw), math.sin(yaw)
    cp, sp = math.cos(pitch), math.sin(pitch)
    corners = [(-w * 0.5, 0, 0), (w * 0.5, 0, 0), (w * 0.5, h, 0), (-w * 0.5, h, 0)]
    ids = []
    n = _norm(syaw, 0.15, cyaw)
    uvs = ((0, 1), (1, 1), (1, 0), (0, 0))
    for i, (x, y, z) in enumerate(corners):
        y2 = y * cp - z * sp
        z2 = y * sp + z * cp
        xr = x * cyaw - z2 * syaw
        zr = x * syaw + z2 * cyaw
        ids.append(mesh.add_vertex((cx + xr, cy + y2, cz + zr), n, uvs[i]))
    mesh.tri(ids[0], ids[1], ids[2])
    mesh.tri(ids[0], ids[2], ids[3])


def add_frond(mesh: Mesh, cx, cy, cz, length, yaw, droop=0.55) -> None:
    segs = 6
    left = []
    right = []
    for i in range(segs + 1):
        t = i / segs
        x = math.sin(yaw) * length * t
        z = math.cos(yaw) * length * t
        y = length * (0.15 * t - droop * t * t)
        w = 0.18 * length * math.sin(t * math.pi) * (0.35 + 0.65 * (1 - t))
        nx, nz = math.cos(yaw), -math.sin(yaw)
        left.append(mesh.add_vertex((cx + x - nx * w, cy + y, cz + z - nz * w), (0, 1, 0), (0, t)))
        right.append(mesh.add_vertex((cx + x + nx * w, cy + y, cz + z + nz * w), (0, 1, 0), (1, t)))
    for i in range(segs):
        mesh.tri(left[i], right[i], right[i + 1])
        mesh.tri(left[i], right[i + 1], left[i + 1])
