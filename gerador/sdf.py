"""Primitivas SDF em numpy (unidades: px da referencia, 1 px = 1 mm)."""
import numpy as np


def length(*c):
    return np.sqrt(sum(x * x for x in c))


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def sphere(P, c, r):
    x, y, z = P
    return length(x - c[0], y - c[1], z - c[2]) - r


def ellipsoid(P, c, r):
    x, y, z = P
    px, py, pz = (x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]
    k0 = length(px, py, pz)
    k1 = length(px / r[0], py / r[1], pz / r[2])
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def round_box(P, c, h, r):
    x, y, z = P
    qx = np.abs(x - c[0]) - (h[0] - r)
    qy = np.abs(y - c[1]) - (h[1] - r)
    qz = np.abs(z - c[2]) - (h[2] - r)
    out = length(np.maximum(qx, 0), np.maximum(qy, 0), np.maximum(qz, 0))
    inside = np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0)
    return out + inside - r


def capsule_t(P, a, b):
    """Parametro t (0..1) da projecao de P no segmento ab."""
    x, y, z = P
    ba = np.array(b, float) - np.array(a, float)
    t = ((x - a[0]) * ba[0] + (y - a[1]) * ba[1] + (z - a[2]) * ba[2]) / ba.dot(ba)
    return np.clip(t, 0, 1)


def round_cone(P, a, b, ra, rb):
    """Capsula conica (raio varia linearmente), aproximacao suave."""
    x, y, z = P
    t = capsule_t(P, a, b)
    cx = a[0] + (b[0] - a[0]) * t
    cy = a[1] + (b[1] - a[1]) * t
    cz = a[2] + (b[2] - a[2]) * t
    return length(x - cx, y - cy, z - cz) - (ra + (rb - ra) * t)


def capsule(P, a, b, r):
    return round_cone(P, a, b, r, r)


def rounded_slab(dr, dy, h, rr):
    """Disco/aba arredondado: dr = distancia radial ate a borda (neg dentro),
    dy = distancia vertical ate o plano medio. h = meia espessura."""
    qx = dr + rr
    qy = np.abs(dy) - (h - rr)
    return np.minimum(np.maximum(qx, qy), 0) + length(np.maximum(qx, 0), np.maximum(qy, 0)) - rr


def torus_y(P, c, R, r):
    x, y, z = P
    q = length(x - c[0], z - c[2]) - R
    return length(q, y - c[1]) - r


def torus_z(P, c, R, r):
    x, y, z = P
    q = length(x - c[0], y - c[1]) - R
    return length(q, z - c[2]) - r
