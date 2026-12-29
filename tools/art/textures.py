"""Tileable PBR textures for Aether Isles. Run from tools/art/generate.py."""
from __future__ import annotations

import math
import os

import numpy as np
from PIL import Image

TAU = math.pi * 2


def _hash(ix: np.ndarray, iy: np.ndarray, seed: int) -> np.ndarray:
    n = np.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453
    return n - np.floor(n)


def value_noise(x: np.ndarray, y: np.ndarray, seed: int) -> np.ndarray:
    x0 = np.floor(x)
    y0 = np.floor(y)
    fx = x - x0
    fy = y - y0
    ux = fx * fx * (3 - 2 * fx)
    uy = fy * fy * (3 - 2 * fy)
    n00 = _hash(x0, y0, seed)
    n10 = _hash(x0 + 1, y0, seed)
    n01 = _hash(x0, y0 + 1, seed)
    n11 = _hash(x0 + 1, y0 + 1, seed)
    return n00 + (n10 - n00) * ux + (n01 - n00) * uy + (n00 - n10 - n01 + n11) * ux * uy


def fbm(x: np.ndarray, y: np.ndarray, seed: int, octaves: int = 5) -> np.ndarray:
    total = np.zeros_like(x)
    amp = 0.5
    freq = 1.0
    norm = 0.0
    for i in range(octaves):
        total += amp * value_noise(x * freq, y * freq, seed + i * 19)
        norm += amp
        amp *= 0.5
        freq *= 2.03
    return total / norm


def grid(size: int, scale: float) -> tuple[np.ndarray, np.ndarray]:
    ys, xs = np.mgrid[0:size, 0:size]
    return xs.astype(np.float32) / size * scale, ys.astype(np.float32) / size * scale


def to_u8(rgb: np.ndarray) -> np.ndarray:
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def save_webp(path: str, arr: np.ndarray, quality: int = 82) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if arr.ndim == 2:
        Image.fromarray(arr, mode="L").save(path, "WEBP", quality=quality, method=6)
    elif arr.shape[2] == 4:
        Image.fromarray(arr, mode="RGBA").save(path, "WEBP", quality=quality, method=6)
    else:
        Image.fromarray(arr, mode="RGB").save(path, "WEBP", quality=quality, method=6)


def height_to_normal(height: np.ndarray, strength: float = 4.0) -> np.ndarray:
    dx = np.roll(height, -1, 1) - np.roll(height, 1, 1)
    dy = np.roll(height, -1, 0) - np.roll(height, 1, 0)
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack((nx / length, ny / length, nz / length), axis=-1)
    return to_u8(n * 0.5 + 0.5)


def grass(size: int = 512) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    x, y = grid(size, 8.0)
    n = fbm(x, y, 11)
    n2 = fbm(x * 2.4, y * 2.4, 29)
    blades = fbm(x * 18.0, y * 3.2, 47, 3)
    moss = fbm(x * 0.7 + 3, y * 0.7, 5)
    r = 0.10 + n * 0.10 + n2 * 0.05
    g = 0.28 + n * 0.28 + blades * 0.12 + moss * 0.08
    b = 0.10 + n * 0.08 + (1 - moss) * 0.04
    albedo = to_u8(np.stack((r, g, b), axis=-1))
    height = n * 0.55 + blades * 0.45
    rough = to_u8(0.78 + n2 * 0.18)
    return albedo, height_to_normal(height, 6.5), rough


def dirt(size: int = 512) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    x, y = grid(size, 7.0)
    n = fbm(x, y, 71)
    peb = fbm(x * 9.0, y * 9.0, 83, 3)
    r = 0.32 + n * 0.16 + peb * 0.08
    g = 0.22 + n * 0.10 + peb * 0.05
    b = 0.12 + n * 0.06
    albedo = to_u8(np.stack((r, g, b), axis=-1))
    return albedo, height_to_normal(n * 0.6 + peb * 0.4, 5.0), to_u8(0.86 + n * 0.1)


def rock(size: int = 512) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    x, y = grid(size, 6.0)
    n = fbm(x, y, 101)
    crack = np.abs(fbm(x * 3.5, y * 3.5, 113) - 0.5)
    moss = np.clip(fbm(x * 1.4, y * 1.4, 127) - 0.45, 0, 1)
    base = 0.28 + n * 0.22
    r = base * 0.85 + moss * 0.05
    g = base * 0.95 + moss * 0.22
    b = base * 0.88 + moss * 0.08
    r = r * (0.75 + crack * 0.5)
    albedo = to_u8(np.stack((r, g, b), axis=-1))
    return albedo, height_to_normal(n * 0.7 + crack * 0.3, 8.0), to_u8(0.9 - moss * 0.12)


def bark(size: int = 512) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    x, y = grid(size, 4.0)
    ridges = 0.5 + 0.5 * np.sin(x * 28.0 + fbm(x, y, 3) * 6.0)
    n = fbm(x * 1.2, y * 6.0, 141)
    r = 0.22 + ridges * 0.16 + n * 0.08
    g = 0.16 + ridges * 0.10 + n * 0.05
    b = 0.10 + ridges * 0.06
    glow = (fbm(x * 8, y * 8, 151) > 0.78).astype(np.float32)
    r = r + glow * 0.08
    g = g + glow * 0.28
    b = b + glow * 0.18
    albedo = to_u8(np.stack((r, g, b), axis=-1))
    return albedo, height_to_normal(ridges * 0.7 + n * 0.3, 7.0), to_u8(0.88 + n * 0.08)


def leaf(size: int = 512) -> np.ndarray:
    ys, xs = np.mgrid[0:size, 0:size]
    u = (xs + 0.5) / size * 2 - 1
    v = (ys + 0.5) / size * 2 - 1
    # pointed oval leaf with a midrib
    width = 0.62 * (1 - v * v) * (0.55 + 0.45 * (1 - np.abs(v)))
    inside = (np.abs(u) < width) & (v > -0.92) & (v < 0.96)
    edge = np.clip((width - np.abs(u)) * 8.0, 0, 1)
    vein = np.clip(1.0 - np.abs(u) * 14.0, 0, 1) * inside
    n = fbm(xs / size * 6, ys / size * 6, 17)
    r = 0.10 + n * 0.08 + vein * 0.08
    g = 0.38 + n * 0.22 + vein * 0.12
    b = 0.14 + n * 0.08
    a = (inside.astype(np.float32) * edge)
    rgba = np.dstack((to_u8(np.stack((r, g, b), -1)), (a * 255).astype(np.uint8)))
    return rgba


def canopy(size: int = 512) -> tuple[np.ndarray, np.ndarray]:
    x, y = grid(size, 5.0)
    n = fbm(x, y, 201)
    clump = fbm(x * 3.2, y * 3.2, 211)
    r = 0.16 + n * 0.10
    g = 0.48 + n * 0.32 + clump * 0.12
    b = 0.18 + n * 0.10
    albedo = to_u8(np.stack((r, g, b), -1))
    return albedo, height_to_normal(n * 0.5 + clump * 0.5, 5.5)


def thatch(size: int = 512) -> tuple[np.ndarray, np.ndarray]:
    x, y = grid(size, 3.0)
    straw = 0.5 + 0.5 * np.sin(y * 70.0 + fbm(x * 4, y, 9) * 4)
    n = fbm(x * 2, y * 8, 221)
    r = 0.42 + straw * 0.18 + n * 0.06
    g = 0.30 + straw * 0.12 + n * 0.04
    b = 0.14 + straw * 0.05
    return to_u8(np.stack((r, g, b), -1)), height_to_normal(straw * 0.6 + n * 0.4, 6.0)


def wood(size: int = 512) -> tuple[np.ndarray, np.ndarray]:
    x, y = grid(size, 3.0)
    grain = 0.5 + 0.5 * np.sin(x * 18.0 + fbm(x, y * 3, 13) * 5)
    n = fbm(x, y * 4, 231)
    r = 0.34 + grain * 0.16 + n * 0.05
    g = 0.22 + grain * 0.10
    b = 0.12 + grain * 0.05
    return to_u8(np.stack((r, g, b), -1)), height_to_normal(grain, 4.5)


def brick(size: int = 512) -> tuple[np.ndarray, np.ndarray]:
    ys, xs = np.mgrid[0:size, 0:size]
    bw, bh = size // 8, size // 16
    row = ys // bh
    ox = np.where(row % 2 == 0, 0, bw // 2)
    lx = (xs + ox) % bw
    ly = ys % bh
    mortar = (lx < 3) | (ly < 3)
    n = fbm(xs / size * 8, ys / size * 8, 241)
    r = np.where(mortar, 0.42, 0.52 + n * 0.12)
    g = np.where(mortar, 0.38, 0.26 + n * 0.06)
    b = np.where(mortar, 0.32, 0.18 + n * 0.04)
    height = np.where(mortar, 0.15, 0.7 + n * 0.2)
    return to_u8(np.stack((r, g, b), -1)), height_to_normal(height.astype(np.float32), 7.0)


def plaster(size: int = 512) -> tuple[np.ndarray, np.ndarray]:
    x, y = grid(size, 4.0)
    n = fbm(x, y, 251)
    r = 0.78 + n * 0.08
    g = 0.72 + n * 0.07
    b = 0.60 + n * 0.06
    return to_u8(np.stack((r, g, b), -1)), height_to_normal(n, 2.5)


def cloth(size: int = 256) -> np.ndarray:
    x, y = grid(size, 10.0)
    n = fbm(x, y, 261)
    weave = 0.5 + 0.5 * np.sin(x * 40) * np.sin(y * 40)
    v = 0.82 + n * 0.1 + weave * 0.05
    return to_u8(np.stack((v, v * 0.98, v * 0.92), -1))


def water_normal(size: int = 512) -> np.ndarray:
    x, y = grid(size, 6.0)
    h = (
        np.sin(x * TAU * 1.2 + y * 0.4) * 0.35
        + np.sin(y * TAU * 1.7 - x * 0.6) * 0.28
        + fbm(x * 2.0, y * 2.0, 271) * 0.37
    )
    return height_to_normal(h.astype(np.float32), 3.2)


def path(size: int = 512) -> tuple[np.ndarray, np.ndarray]:
    x, y = grid(size, 6.0)
    n = fbm(x, y, 281)
    peb = fbm(x * 10, y * 10, 291, 3)
    r = 0.48 + n * 0.12 + peb * 0.06
    g = 0.36 + n * 0.08
    b = 0.22 + n * 0.05
    return to_u8(np.stack((r, g, b), -1)), height_to_normal(n * 0.5 + peb * 0.5, 4.0)


def write_all(out_dir: str) -> list[str]:
    written = []

    def put(name: str, arr: np.ndarray, q: int = 82) -> None:
        path = os.path.join(out_dir, name)
        save_webp(path, arr, q)
        written.append(path)

    g_a, g_n, g_r = grass()
    put("grass_albedo.webp", g_a)
    put("grass_normal.webp", g_n, 80)
    put("grass_rough.webp", g_r, 70)
    d_a, d_n, d_r = dirt()
    put("dirt_albedo.webp", d_a)
    put("dirt_normal.webp", d_n, 80)
    r_a, r_n, r_r = rock()
    put("rock_albedo.webp", r_a)
    put("rock_normal.webp", r_n, 80)
    b_a, b_n, b_r = bark()
    put("bark_albedo.webp", b_a)
    put("bark_normal.webp", b_n, 80)
    put("leaf_albedo.webp", leaf(), 84)
    c_a, c_n = canopy()
    put("canopy_albedo.webp", c_a)
    put("canopy_normal.webp", c_n, 80)
    t_a, t_n = thatch()
    put("thatch_albedo.webp", t_a)
    put("thatch_normal.webp", t_n, 80)
    w_a, w_n = wood()
    put("wood_albedo.webp", w_a)
    put("wood_normal.webp", w_n, 80)
    k_a, k_n = brick()
    put("brick_albedo.webp", k_a)
    put("brick_normal.webp", k_n, 80)
    p_a, p_n = plaster()
    put("plaster_albedo.webp", p_a)
    put("plaster_normal.webp", p_n, 80)
    put("cloth_albedo.webp", cloth())
    put("water_normal.webp", water_normal(), 80)
    pa, pn = path()
    put("path_albedo.webp", pa)
    put("path_normal.webp", pn, 80)
    return written
