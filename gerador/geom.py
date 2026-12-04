"""Geometria dos mascotes Nexus: corpo, cabeca, olhos (decalques) e chapeus.
Coordenadas em px da referencia (1 px = 1 mm). Y para cima, personagem olha para +Z.
Esquerda do personagem (E) = +X."""
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification as fs
from sdf import *

# ---------------------------------------------------------------- proporcoes
HEAD_C = np.array([0.0, 767.0, 0.0])
HEAD_R = np.array([250.0, 238.0, 236.0])

LEG_X, LEG_R = 80.0, 62.0
SHOULDER = np.array([128.0, 447.0, 0.0])
HAND = np.array([200.0, 290.0, 6.0])

JOINTS = {  # nome: (pai, posicao mundial em repouso)
    'raiz': (None, (0, 0, 0)),
    'quadril': ('raiz', (0, 220, 0)),
    'tronco': ('quadril', (0, 350, 0)),
    'cabeca': ('tronco', tuple(HEAD_C)),
    'chapeu': ('cabeca', (0, HEAD_C[1] + 200, 0)),
    'chapeu_ponta': ('chapeu', (0, HEAD_C[1] + 350, 0)),
    'braco_E': ('tronco', tuple(SHOULDER)),
    'mao_E': ('braco_E', (165, 368, 3)),
    'braco_D': ('tronco', (-SHOULDER[0], SHOULDER[1], 0)),
    'mao_D': ('braco_D', (-165, 368, 3)),
    'perna_E': ('quadril', (LEG_X, 250, 0)),
    'perna_D': ('quadril', (-LEG_X, 250, 0)),
}
JOINT_NAMES = list(JOINTS.keys())
JI = {n: i for i, n in enumerate(JOINT_NAMES)}


def body_parts(P):
    x, y, z = P
    # tronco levemente mais largo embaixo, ombros bem arredondados
    taper = 1.0 + 0.00016 * (y - 350)
    Pt = (x * taper, y, z)
    torso = round_box(Pt, (0, 352, 2), (142, 165, 102), 92)
    # barriguinha discreta
    torso = smin(torso, ellipsoid(P, (0, 305, 18), (120, 112, 95)), 30)
    legs = []
    for s in (1, -1):
        legs.append(round_cone(P, (s * LEG_X, LEG_R, 4), (s * LEG_X, 265, 0), LEG_R, LEG_R + 4))
    arms = []
    for s in (1, -1):
        arms.append(round_cone(P, (s * SHOULDER[0], SHOULDER[1], 0), (s * HAND[0], HAND[1], HAND[2]), 52, 49))
    return torso, legs, arms


def body_sdf(P):
    torso, legs, arms = body_parts(P)
    d = smin(torso, legs[0], 22)
    d = smin(d, legs[1], 22)
    return d


def grad(fn, V, e=0.75):
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    gx = fn((x + e, y, z)) - fn((x - e, y, z))
    gy = fn((x, y + e, z)) - fn((x, y - e, z))
    gz = fn((x, y, z + e)) - fn((x, y, z - e))
    g = np.stack([gx, gy, gz], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def mesh_sdf(fn, lo, hi, step, target_tris=None, relax=True):
    lo, hi = np.array(lo, float), np.array(hi, float)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    xs = [lo[i] + np.arange(n[i]) * step for i in range(3)]
    X, Y, Z = np.meshgrid(*xs, indexing='ij')
    vol = fn((X, Y, Z)).astype(np.float32)
    V, F, _, _ = marching_cubes(vol, 0.0, spacing=(step, step, step))
    V = V + lo
    if target_tris and len(F) > target_tris:
        V, F = fs.simplify(V.astype(np.float32), F.astype(np.int32), target_reduction=1 - target_tris / len(F))
        V = V.astype(np.float64)
    # projeta vertices de volta para a superficie (refina)
    for _ in range(3):
        d = fn((V[:, 0], V[:, 1], V[:, 2]))
        V = V - grad(fn, V) * d[:, None]
    N = grad(fn, V)
    # orienta faces para fora
    fn_ = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    c = (V[F[:, 0]] + V[F[:, 1]] + V[F[:, 2]]) / 3
    if np.sum(np.einsum('ij,ij->i', fn_, grad(fn, c))) < 0:
        F = F[:, ::-1].copy()
    return V, F.astype(np.uint32), N


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def body_weights(V):
    P = (V[:, 0], V[:, 1], V[:, 2])
    torso, legs, arms = body_parts(P)
    comp = np.stack([torso, legs[0], legs[1], arms[0] + 1e4, arms[1] + 1e4], 1)
    comp = comp - comp.min(1, keepdims=True)
    sig = np.array([14.0, 14.0, 14.0, 4.0, 4.0])
    w = np.exp(-comp / sig)
    w /= w.sum(1, keepdims=True)
    W = np.zeros((len(V), len(JOINT_NAMES)))
    y = V[:, 1]
    up = smoothstep(250, 380, y)
    W[:, JI['quadril']] += w[:, 0] * (1 - up)
    W[:, JI['tronco']] += w[:, 0] * up
    for k, s in ((1, 'E'), (2, 'D')):
        lw = smoothstep(185, 240, y)  # perto da virilha divide com quadril
        W[:, JI['perna_' + s]] += w[:, k] * (1 - lw * 0.6)
        W[:, JI['quadril']] += w[:, k] * lw * 0.6
    for k, s, sg in ((3, 'E', 1), (4, 'D', -1)):
        t = capsule_t(P, (sg * SHOULDER[0], SHOULDER[1], 0), (sg * HAND[0], HAND[1], HAND[2]))
        hand = smoothstep(0.3, 0.72, t)
        W[:, JI['mao_' + s]] += w[:, k] * hand
        W[:, JI['braco_' + s]] += w[:, k] * (1 - hand)
    return W


def top4(W):
    idx = np.argsort(-W, 1)[:, :4]
    ww = np.take_along_axis(W, idx, 1)
    ww[ww < 0.01] = 0
    ww /= ww.sum(1, keepdims=True)
    return idx.astype(np.uint16), ww.astype(np.float32)


def rigid(nv, joint):
    J = np.zeros((nv, 4), np.uint16)
    J[:, 0] = JI[joint]
    Wt = np.zeros((nv, 4), np.float32)
    Wt[:, 0] = 1
    return J, Wt


# ---------------------------------------------------------------- cabeca
def head_point(u, v):
    """u,v (graus) -> ponto e normal no elipsoide."""
    pass


def make_head(seg_u=72, seg_v=48):
    a, b, c = HEAD_R
    th = np.linspace(0, np.pi, seg_v + 1)  # polar a partir do topo
    ph = np.linspace(0, 2 * np.pi, seg_u + 1)
    T, Ph = np.meshgrid(th, ph, indexing='ij')
    nx, ny, nz = np.sin(T) * np.sin(Ph), np.cos(T), np.sin(T) * np.cos(Ph)
    V = np.stack([a * nx, b * ny, c * nz], -1).reshape(-1, 3)
    N = np.stack([nx / a, ny / b, nz / c], -1).reshape(-1, 3)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    F = []
    W = seg_u + 1
    for i in range(seg_v):
        for j in range(seg_u):
            p, q = i * W + j, i * W + j + 1
            r, s = (i + 1) * W + j, (i + 1) * W + j + 1
            if i > 0:
                F.append((p, r, q))
            if i < seg_v - 1:
                F.append((q, r, s))
    F = np.array(F, np.uint32)
    return V + HEAD_C, F, N


# ---------------------------------------------------------------- decalques dos olhos
def project_front(U, Vv, eps=1.6):
    """Projecao ortografica frontal sobre o elipsoide da cabeca (coords locais da cabeca)."""
    a, b, c = HEAD_R
    s = 1 - (U / a) ** 2 - (Vv / b) ** 2
    s = np.clip(s, 0.02, 1)
    z = c * np.sqrt(s)
    P = np.stack([U, Vv, z], -1)
    N = np.stack([U / a**2, Vv / b**2, z / c**2], -1)
    N /= np.linalg.norm(N, axis=-1, keepdims=True)
    return P + N * eps, N


def almond(W, H, n):
    """Contorno de amendoa (vesica): pontos ccw, t em [0,1)."""
    R = ((W / 2) ** 2 + (H / 2) ** 2) / H
    a0 = np.arcsin((W / 2) / R)
    t = np.linspace(0, 1, n, endpoint=False)
    pts = []
    for tt in t:
        if tt < 0.5:  # arco superior, da direita para a esquerda
            ang = a0 - (tt / 0.5) * 2 * a0
            pts.append((R * np.sin(ang), (H / 2 - R) + R * np.cos(ang)))
        else:
            ang = -a0 + ((tt - 0.5) / 0.5) * 2 * a0
            pts.append((R * np.sin(ang), -(H / 2 - R) - R * np.cos(ang)))
    return np.array(pts)


def ring_strip(outer, inner):
    n = len(outer)
    P = np.concatenate([outer, inner])
    F = []
    for i in range(n):
        j = (i + 1) % n
        F.append((i, j, n + i))
        F.append((j, n + j, n + i))
    return P, np.array(F)


def circle(r, n=64, c=(0, 0)):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return np.stack([c[0] + r * np.cos(t), c[1] + r * np.sin(t)], 1)


def stroke2d(p0, p1, w, n=10):
    """Traco com pontas arredondadas (convexo) -> leque."""
    p0, p1 = np.array(p0, float), np.array(p1, float)
    d = p1 - p0
    d /= np.linalg.norm(d)
    nrm = np.array([-d[1], d[0]])
    pts = []
    base = np.arctan2(nrm[1], nrm[0])
    for k in range(n + 1):
        a = base + np.pi * k / n
        pts.append(p1 + (w / 2) * np.array([np.cos(a), np.sin(a)]) * np.array([1, 1]))
    # meia volta em p1 de +nrm para -nrm passando por +d
    pts = [p1 + (w / 2) * np.array([np.cos(base - np.pi * k / n), np.sin(base - np.pi * k / n)]) for k in range(n + 1)]
    pts += [p0 + (w / 2) * np.array([np.cos(base + np.pi - np.pi * k / n), np.sin(base + np.pi - np.pi * k / n)]) for k in range(n + 1)]
    pts = np.array(pts)
    c = len(pts)
    P = np.vstack([pts.mean(0), pts])
    F = [(0, 1 + i, 1 + (i + 1) % c) for i in range(c)]
    return P, np.array(F)


class Decal:
    def __init__(self):
        self.P, self.F, self.blink, self.happy = [], [], [], []
        self.n = 0

    def add(self, P2, F, cx, cy, W, H, kind='eye', vi=0.73):
        """P2 relativo ao centro do olho (cx, cy)."""
        U = P2[:, 0]
        Vv = P2[:, 1]
        a = P2[F[:, 1]] - P2[F[:, 0]]; b = P2[F[:, 2]] - P2[F[:, 0]]
        cw = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0] < 0
        F = F.copy(); F[cw] = F[cw][:, ::-1]
        hw = W / 2
        f = np.clip(1 - (U / hw) ** 2, 0, 1)
        if kind == 'eye':
            band = 0.11 * H
            vn = np.clip(np.abs(Vv) / (H / 2), 0, 1)
            rr = np.clip((vn - vi) / (1 - vi) * 2 - 1, -1, 1)
            vb = rr * band * 0.8 - 0.10 * H * f          # olho fechado: linha curva p/ baixo
            vh = rr * band + 0.34 * H * f - 0.12 * H      # feliz: arco ^
        else:  # cilios acompanham a palpebra
            vb = Vv - 0.50 * H
            vh = Vv - 0.12 * H
        base, _ = project_front(U + cx, Vv + cy)
        pb, _ = project_front(U + cx, vb + cy)
        ph, _ = project_front(U + cx, vh + cy)
        self.P.append(base)
        self.blink.append(pb - base)
        self.happy.append(ph - base)
        self.F.append(F + self.n)
        self.n += len(P2)

    def arrays(self):
        P = np.vstack(self.P)
        F = np.vstack(self.F).astype(np.uint32)
        _, N = project_front(P[:, 0], P[:, 1])
        return P + HEAD_C, F, N, np.vstack(self.blink), np.vstack(self.happy)


def eye_shapes(W, H, stroke, ring_o, ring_w, n=96):
    out = almond(W, H, n)
    inn = almond(W - 2.2 * stroke, H - 2 * stroke, n)
    P1, F1 = ring_strip(out, inn)
    P2, F2 = ring_strip(circle(ring_o, 64), circle(ring_o - ring_w, 64))
    return [(P1, F1), (P2, F2)]


def make_eyes(style):
    whites, lashes = Decal(), Decal()
    if style in ('dois_cilios', 'dois_simples'):
        W, H = 192.0, 124.0
        for s in (1, -1):
            cx, cy = s * 113.0, -42.0
            for P2, F in eye_shapes(W, H, 17, 47, 18):
                whites.add(P2, F, cx, cy, W, H, vi=(H - 34) / H)
            if style == 'dois_cilios':
                # tres cilios no canto superior externo
                for k, (ang, ln) in enumerate(((74, 30), (54, 34), (34, 31))):
                    t0 = 0.075 + 0.06 * k  # posicao ao longo do arco superior (a partir do canto externo)
                    pts = almond(W + 2, H + 8, 400)
                    if s == 1:
                        p = pts[int(t0 * 400)]
                    else:
                        p = pts[int((0.5 - t0) * 400)]
                    a = np.radians(ang if s == 1 else 180 - ang)
                    p1 = p + ln * np.array([np.cos(a), np.sin(a)])
                    P2, F = stroke2d(p, p1, 13)
                    lashes.add(P2, F, cx, cy, W, H, kind='lash')
    elif style == 'ciclope':
        W, H = 372.0, 196.0
        cx, cy = 0.0, -18.0
        for P2, F in eye_shapes(W, H, 31, 70, 34, n=128):
            whites.add(P2, F, cx, cy, W, H, vi=(H - 62) / H)
    return whites, (lashes if lashes.n else None)


# ---------------------------------------------------------------- chapeus (coords locais da cabeca)
def hat_wizard(P):
    x, y, z = P
    r = length(x, z)
    R = 362.0
    yb = 158 - 62 * (r / R) ** 2.2
    brim = rounded_slab(r - R, y - yb, 21, 19)
    # cone com laterais levemente concavas
    t = np.clip((y - 140) / (505 - 140), 0, 1)
    rad = 16 + (192 - 16) * (1 - t) ** 1.05
    cone = (r - rad) * 0.92
    cone = smax(cone, y - 505, 14)
    cone = smin(cone, sphere(P, (0, 498, 0), 17), 10)
    cone = smax(cone, 120 - y, 4)
    return smin(brim, cone, 60)


def hat_cowboy(P):
    x, y, z = P
    taper = 1 + 0.0016 * (y - 210)
    Pc = (x * taper, y, z * (1 + 0.0008 * (y - 210)))
    crown = round_box(Pc, (0, 315, 0), (196, 125, 152), 112)
    crease = ellipsoid(P, (0, 462, -10), (60, 70, 170))
    crown = smax(crown, -crease, 40)
    for s in (1, -1):
        crown = smax(crown, -sphere(P, (s * 120, 420, 168), 58), 34)
    e = length(x / 372, z / 318)
    ax = np.abs(x) / 372
    yb = 200 + 110 * np.clip(ax, 0, 1.2) ** 2.4 - 22 * (np.abs(z) / 318) ** 2
    brim = rounded_slab((e - 1) * 330, y - yb, 18, 16)
    return smin(crown, brim, 34)


def hat_cap(P):
    x, y, z = P
    dome = ellipsoid(P, (0, 80, -10), (266, 205, 262))
    dome = smax(dome, 76 - y, 8)
    e = length(x / 200, (z - 210) / 190)
    yv = 96 - 0.18 * np.maximum(z - 210, 0)
    visor = rounded_slab((e - 1) * 190, y - yv, 11, 9)
    visor = smax(visor, 130 - z, 10)
    btn = sphere(P, (0, 283, -10), 22)
    return smin(smin(dome, visor, 18), btn, 10), btn


def hat_tophat(P):
    x, y, z = P
    r = length(x, z * 1.08)
    flare = 1 + 0.0007 * (y - 200)
    body = round_box((x / flare, y, z * 1.08 / flare), (0, 340, 0), (150, 190, 150), 24)
    body = smax(body, length(x, z * 1.08) * 0 + (np.sqrt(x**2 + (z * 1.08) ** 2) / flare - 152), 18)
    e = length(x / 262, z / 236)
    yb = 182 + 38 * (np.abs(x) / 262) ** 2.5
    brim = rounded_slab((e - 1) * 240, y - yb, 11, 9)
    band = smax(np.sqrt(x**2 + (z * 1.08) ** 2) / flare - 156, np.abs(y - 226) - 32, 4)
    hat = smin(body, brim, 20)
    return hat, band


def hat_beanie(P):
    x, y, z = P
    dome = ellipsoid(P, (0, 70, 0), (266, 215, 262))
    rib = 3.5 * np.cos(np.arctan2(x, z) * 28) * smoothstep(150, 60, y)
    dome = smax(dome + rib * 0, 52 - y, 8)
    cuff = rounded_slab(length(x / 274, z / 270) * 272 - 272, y - 96, 44, 22)
    pom = sphere(P, (0, 330, -10), 72)
    return smin(dome, cuff, 10), pom


def hat_crown(P):
    x, y, z = P
    r = length(x, z)
    ring = smax(np.abs(r - 186) - 16, np.abs(y - 165) - 48, 10)
    ang = np.arctan2(x, z)
    spikes = None
    jewels = None
    for k in range(5):
        a = 2 * np.pi * k / 5
        tip = (180 * np.sin(a), 300, 180 * np.cos(a))
        sp = round_cone(P, (tip[0] * 1.03, 175, tip[2] * 1.03), tip, 48, 12)
        jw = sphere(P, (tip[0], 318, tip[2]), 24)
        spikes = sp if spikes is None else np.minimum(spikes, sp)
        jewels = jw if jewels is None else np.minimum(jewels, jw)
    front = sphere(P, (0, 168, 204), 26)
    jewels = np.minimum(jewels, front)
    crown = smin(ring, spikes, 18)
    crown = smax(crown, -(r - 168), 6)  # oco por dentro
    return crown, jewels


def hat_antenna(P):
    x, y, z = P
    base = ellipsoid(P, (0, 218, 0), (95, 45, 95))
    stalk = round_cone(P, (0, 230, 0), (0, 400, 0), 20, 13)
    ball = sphere(P, (0, 425, 0), 44)
    arcs = None
    for R in (78, 118):
        t = torus_z(P, (0, 425, 0), R, 10)
        t = smax(t, np.abs(np.arctan2(y - 425, np.abs(x)) ) * 0 + (np.abs(x) - R * 0.97) * -1, 4)  # so os lados
        # mantem so um arco de ~70 graus em cada lado
        ang = np.arctan2(y - 425, np.abs(x))
        t = smax(t, (np.abs(ang) - 0.62) * R, 4)
        arcs = t if arcs is None else np.minimum(arcs, t)
    main = smin(base, stalk, 20)
    detail = np.minimum(ball, arcs)
    return main, detail


HATS = {
    'mago': dict(fn=hat_wizard, lo=(-385, 90, -385), hi=(385, 525, 385), step=3.2, tris=9000, tip=(330, 470)),
    'cowboy': dict(fn=hat_cowboy, lo=(-395, 150, -350), hi=(395, 460, 350), step=3.0, tris=9000),
    'bone': dict(fn=hat_cap, lo=(-280, 30, -280), hi=(280, 310, 420), step=3.2, tris=7000),
    'cartola': dict(fn=hat_tophat, lo=(-280, 150, -260), hi=(280, 540, 260), step=3.0, tris=7000),
    'gorro': dict(fn=hat_beanie, lo=(-300, 40, -300), hi=(300, 410, 300), step=3.4, tris=7000, tip=(260, 300)),
    'coroa': dict(fn=hat_crown, lo=(-245, 100, -245), hi=(245, 360, 245), step=2.6, tris=7000),
    'antena': dict(fn=hat_antenna, lo=(-150, 165, -110), hi=(150, 485, 110), step=2.2, tris=6000, tip=(300, 380)),
}


def make_hat(name):
    spec = HATS[name]
    fn = spec['fn']

    def split(i):
        def f(P):
            r = fn(P)
            return r[i] if isinstance(r, tuple) else (r if i == 0 else None)
        return f

    parts = []
    probe = fn((np.zeros(1), np.zeros(1) + 200, np.zeros(1)))
    nparts = 2 if isinstance(probe, tuple) else 1
    for i in range(nparts):
        f = split(i)
        V, F, N = mesh_sdf(f, spec['lo'], spec['hi'], spec['step'], spec['tris'] // (1 if i == 0 else 3))
        if nparts == 2 and i == 0:
            # remove do principal a parte que fica dentro do detalhe (evita z-fight)
            pass
        J = np.zeros((len(V), 4), np.uint16)
        Wt = np.zeros((len(V), 4), np.float32)
        J[:, 0], J[:, 1] = JI['chapeu'], JI['chapeu_ponta']
        if 'tip' in spec:
            a, b = spec['tip']
            k = smoothstep(a, b, V[:, 1])
            if name == 'antena':
                k = np.maximum(k, (i == 1) * 1.0)
            Wt[:, 0], Wt[:, 1] = 1 - k, k
        else:
            Wt[:, 0] = 1
        parts.append(dict(V=V + HEAD_C, F=F, N=N, J=J, W=Wt, mat='chapeu' if i == 0 else 'detalhe'))
    return parts


def arm_sdf(sg):
    def f(P):
        return round_cone(P, (sg * SHOULDER[0], SHOULDER[1], 0), (sg * HAND[0], HAND[1], HAND[2]), 52, 49)
    return f


def make_body():
    """Tronco + pernas numa malha fundida; bracos como pecas separadas que giram
    em torno do ombro (como em um boneco de vinil), sem 'massa' esticando."""
    V, F, N = mesh_sdf(body_sdf, (-200, -8, -135), (200, 535, 140), 3.2, 11000)
    J, Wt = top4(body_weights(V))
    Vs, Fs, Ns, Js, Ws = [V], [F], [N], [J], [Wt]
    off = len(V)
    for sg, s in ((1, 'E'), (-1, 'D')):
        lo = (min(sg * 70, sg * 265), 225, -70)
        hi = (max(sg * 70, sg * 265), 515, 80)
        Va, Fa, Na = mesh_sdf(arm_sdf(sg), lo, hi, 2.6, 2400)
        t = capsule_t((Va[:, 0], Va[:, 1], Va[:, 2]), (sg * SHOULDER[0], SHOULDER[1], 0), (sg * HAND[0], HAND[1], HAND[2]))
        hand = smoothstep(0.3, 0.72, t)
        W = np.zeros((len(Va), len(JOINT_NAMES)))
        W[:, JI['braco_' + s]] = 1 - hand
        W[:, JI['mao_' + s]] = hand
        Ja, Wa = top4(W)
        Vs.append(Va); Fs.append(Fa + off); Ns.append(Na); Js.append(Ja); Ws.append(Wa)
        off += len(Va)
    return dict(V=np.vstack(Vs), F=np.vstack(Fs).astype(np.uint32), N=np.vstack(Ns), J=np.vstack(Js), W=np.vstack(Ws), mat='corpo')
