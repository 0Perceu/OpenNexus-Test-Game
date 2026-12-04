"""Clipes de animacao procedurais (amostrados a 30 fps).
Cada clipe: f(t) -> (pose, morph) onde pose[junta] = dict(t=deslocamento px, r=euler graus XYZ, s=escala)."""
import numpy as np

TAU = 2 * np.pi


def ease(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def keys(t, ks):
    """Interpola chaves (tempo, valor) com easing suave."""
    if t <= ks[0][0]:
        return np.array(ks[0][1], float)
    for (t0, v0), (t1, v1) in zip(ks, ks[1:]):
        if t <= t1:
            u = ease((t - t0) / (t1 - t0))
            return np.array(v0, float) * (1 - u) + np.array(v1, float) * u
    return np.array(ks[-1][1], float)


def blink(t, at, d=0.16):
    x = abs(t - at) / (d / 2)
    return max(0.0, 1 - x * x) if x < 1 else 0.0


def P(**kw):
    return kw


def head_float(t, T, amp=7, n=1, ph=0.0):
    return 6 + amp * np.sin(TAU * n * t / T + ph)


# ------------------------------------------------------------------ clipes
def parado(t, T=4.0):
    f = TAU * t / T
    pose = {
        'quadril': P(t=(0, 2.5 * np.sin(2 * f), 0)),
        'tronco': P(s=(1 + 0.012 * np.sin(2 * f), 1 + 0.018 * np.sin(2 * f + 0.3), 1 + 0.012 * np.sin(2 * f)), r=(0, 0, 1.2 * np.sin(f))),
        'cabeca': P(t=(0, head_float(t, T, 9, 2, -0.9), 0), r=(2 * np.sin(2 * f + 1), 9 * np.sin(f + 0.4) * ease((np.sin(f) + 1) / 2 * 1.5), 3 * np.sin(f - 0.6))),
        'braco_E': P(r=(2 * np.sin(2 * f), 0, 3 + 2.5 * np.sin(2 * f + 0.5))),
        'braco_D': P(r=(2 * np.sin(2 * f + 0.4), 0, -3 - 2.5 * np.sin(2 * f + 0.5))),
        'mao_E': P(r=(0, 0, 3 * np.sin(2 * f - 0.5))),
        'mao_D': P(r=(0, 0, -3 * np.sin(2 * f - 0.5))),
        'chapeu_ponta': P(r=(2 * np.sin(2 * f - 1.5), 0, -4 * np.sin(f - 1.2))),
    }
    return pose, dict(piscar=max(blink(t, 1.3), blink(t, 3.25), blink(t, 3.5)), feliz=0)


def andar(t, T=1.0):
    f = TAU * t / T
    s, c2 = np.sin(f), np.cos(2 * f)
    pose = {
        'quadril': P(t=(3 * s, 9 * c2 + 2, 0), r=(0, 7 * s, 0)),
        'tronco': P(r=(5 + 1.5 * c2, -9 * s, 3 * np.sin(f + 0.3))),
        'cabeca': P(t=(0, 8 + 7 * np.cos(2 * f - 1.0), 0), r=(2.5 * np.cos(2 * f - 1.0) - 4, 4 * s, -3 * np.sin(f - 0.5))),
        'perna_E': P(r=(32 * s, 0, 0)),
        'perna_D': P(r=(-32 * s, 0, 0)),
        'braco_E': P(r=(-30 * s, 0, 7)),
        'braco_D': P(r=(30 * s, 0, -7)),
        'mao_E': P(r=(-14 * np.sin(f - 0.7), 0, 0)),
        'mao_D': P(r=(14 * np.sin(f - 0.7), 0, 0)),
        'chapeu_ponta': P(r=(6 * np.cos(2 * f - 1.6) - 3, 0, 9 * np.sin(f - 1.3))),
    }
    return pose, dict(piscar=blink(t, 0.62), feliz=0)


def correr(t, T=0.6):
    f = TAU * t / T
    s, c2 = np.sin(f), np.cos(2 * f)
    pose = {
        'quadril': P(t=(0, 22 * c2 + 12, 0), r=(0, 10 * s, 0)),
        'tronco': P(r=(14 + 3 * c2, -12 * s, 3 * s)),
        'cabeca': P(t=(0, 12 + 12 * np.cos(2 * f - 1.1), -6), r=(4 * np.cos(2 * f - 1.1) - 10, 5 * s, -4 * np.sin(f - 0.5))),
        'perna_E': P(r=(52 * s, 0, 0)),
        'perna_D': P(r=(-52 * s, 0, 0)),
        'braco_E': P(r=(-55 * s - 10, 0, 14)),
        'braco_D': P(r=(55 * s - 10, 0, -14)),
        'mao_E': P(r=(-55, 0, 0)),
        'mao_D': P(r=(-55, 0, 0)),
        'chapeu_ponta': P(r=(14 + 8 * np.cos(2 * f - 1.6), 0, 12 * np.sin(f - 1.3))),
    }
    return pose, dict(piscar=0, feliz=0.35)


def acenar(t, T=2.0):
    f = TAU * t / T
    w = np.sin(2 * f)
    pose = {
        'quadril': P(t=(0, 3 * np.sin(2 * f), 0)),
        'tronco': P(r=(0, -6, 4 + 1.5 * np.sin(2 * f))),
        'cabeca': P(t=(0, head_float(t, T, 8, 2, -1), 0), r=(-4, -8, -10 + 3 * np.sin(2 * f - 0.8))),
        'braco_D': P(r=(-14, 0, -108 + 6 * np.sin(2 * f + 0.5))),
        'mao_D': P(r=(0, 0, -22 + 30 * w)),
        'braco_E': P(r=(0, 0, 4)),
        'chapeu_ponta': P(r=(0, 0, 7 * np.sin(2 * f - 1.3))),
    }
    return pose, dict(piscar=0, feliz=0.95)


def comemorar(t, T=1.2):
    y = keys(t, [(0, 0), (0.18, -34), (0.32, 40), (0.5, 175), (0.66, 40), (0.76, -30), (0.95, 4), (1.2, 0)])
    sq = keys(t, [(0, 0), (0.18, 1), (0.3, -0.6), (0.5, -0.25), (0.7, -0.4), (0.78, 1), (0.98, 0), (1.2, 0)])
    arm = keys(t, [(0, 112), (0.18, 80), (0.36, 135), (0.6, 128), (0.8, 98), (1.0, 115), (1.2, 112)])
    leg = keys(t, [(0, 0), (0.25, 0), (0.45, -22), (0.62, -18), (0.75, 0), (1.2, 0)])
    hy = keys(t, [(0, 6), (0.2, -2), (0.38, -6), (0.55, 18), (0.72, 34), (0.86, -2), (1.05, 10), (1.2, 6)])
    f = TAU * t / T
    pose = {
        'quadril': P(t=(0, y, 0), s=(1 + 0.08 * sq, 1 - 0.1 * sq, 1 + 0.08 * sq)),
        'tronco': P(r=(-6 * max(0, -sq) + 4 * max(sq, 0), 0, 0)),
        'cabeca': P(t=(0, hy, 0), r=(-8, 0, 5 * np.sin(f * 2))),
        'braco_E': P(r=(-18, 0, arm)),
        'braco_D': P(r=(-18, 0, -arm)),
        'mao_E': P(r=(0, 0, 25 * np.sin(4 * f))),
        'mao_D': P(r=(0, 0, -25 * np.sin(4 * f))),
        'perna_E': P(r=(leg, 0, 10 * abs(leg) / 22)),
        'perna_D': P(r=(leg * 0.6, 0, -10 * abs(leg) / 22)),
        'chapeu_ponta': P(r=(-0.25 * (hy - 6), 0, 0)),
    }
    return pose, dict(piscar=0, feliz=1)


def pensar(t, T=4.0):
    f = TAU * t / T
    pose = {
        'quadril': P(t=(0, 2 * np.sin(2 * f), 0)),
        'tronco': P(r=(2, 8, -2)),
        'cabeca': P(t=(0, head_float(t, T, 6, 1, 0), 0), r=(-8 + 2 * np.sin(f), 8, 10 + 3 * np.sin(f + 0.5))),
        'braco_E': P(r=(-62, 0, 34)),
        'mao_E': P(r=(-52 + 6 * np.sin(4 * f), 0, -10)),
        'braco_D': P(r=(0, 0, -6)),
        'mao_D': P(r=(0, 0, 0)),
        'chapeu_ponta': P(r=(0, 0, -6 + 3 * np.sin(f - 1.0))),
    }
    return pose, dict(piscar=max(blink(t, 1.6), blink(t, 3.4)), feliz=0)


def apontar(t, T=2.0):
    f = TAU * t / T
    pulse = keys(t, [(0, 0), (0.15, 1), (0.5, 0.25), (2.0, 0)])
    pose = {
        'quadril': P(t=(0, 2 * np.sin(f), 0), r=(0, -8, 0)),
        'tronco': P(r=(4 + 3 * pulse, -12, 0)),
        'cabeca': P(t=(0, head_float(t, T, 6, 1, 0) + 6 * pulse, 0), r=(-2, -16, 4)),
        'braco_D': P(r=(-28, 0, -84 - 5 * pulse)),
        'mao_D': P(r=(0, 0, -6)),
        'braco_E': P(r=(14, 0, 34)),
        'mao_E': P(r=(16, 0, -82)),
        'chapeu_ponta': P(r=(-6 * pulse, 0, 3 * np.sin(f))),
    }
    return pose, dict(piscar=blink(t, 1.4), feliz=0)


def orgulho(t, T=3.0):
    f = TAU * t / T
    pose = {
        'quadril': P(t=(0, 4 * np.sin(2 * f), 0)),
        'tronco': P(r=(-7, 0, 2 * np.sin(f)), s=(1.03, 1.03, 1.05)),
        'cabeca': P(t=(0, head_float(t, T, 6, 2, -1), -4), r=(-12, 0, 4 * np.sin(f))),
        'braco_E': P(r=(14, 0, 34)),
        'mao_E': P(r=(16, 0, -82)),
        'braco_D': P(r=(14, 0, -34)),
        'mao_D': P(r=(16, 0, 82)),
        'chapeu_ponta': P(r=(4, 0, 4 * np.sin(f - 1))),
    }
    return pose, dict(piscar=0, feliz=0.75)


def dancar(t, T=1.6):
    f = TAU * t / T
    s, c = np.sin(f), np.cos(f)
    up = (np.sin(f) + 1) / 2
    pose = {
        'quadril': P(t=(22 * s, 8 * np.cos(2 * f), 0), r=(0, 12 * s, -7 * s)),
        'tronco': P(r=(0, -6 * s, 10 * s)),
        'cabeca': P(t=(10 * np.sin(f - 0.8), 10 + 8 * np.cos(2 * f - 1), 0), r=(-4, 10 * s, 10 * np.sin(f - 0.7))),
        'braco_E': P(r=(-20, 0, 40 + 105 * up)),
        'braco_D': P(r=(-20, 0, -40 - 105 * (1 - up))),
        'mao_E': P(r=(0, 0, 30 * np.sin(2 * f))),
        'mao_D': P(r=(0, 0, -30 * np.sin(2 * f))),
        'perna_E': P(r=(-14 * max(s, 0), 0, 6 * max(s, 0))),
        'perna_D': P(r=(-14 * max(-s, 0), 0, -6 * max(-s, 0))),
        'chapeu_ponta': P(r=(0, 0, -16 * np.sin(f - 1.2))),
    }
    return pose, dict(piscar=0, feliz=1)


def triste(t, T=4.0):
    f = TAU * t / T
    pose = {
        'quadril': P(t=(0, -6 + 2 * np.sin(f), 0)),
        'tronco': P(r=(12, 0, 0), s=(1, 0.97, 1)),
        'cabeca': P(t=(0, -2 + 3 * np.sin(f), 8), r=(16, 0, 4 * np.sin(f))),
        'braco_E': P(r=(6, 0, -3)),
        'braco_D': P(r=(6, 0, 3)),
        'chapeu_ponta': P(r=(18, 0, 0)),
    }
    return pose, dict(piscar=0.45 + 0.4 * max(blink(t, 2.0, 0.5), 0), feliz=0)


CLIPS = {
    'parado': (parado, 4.0), 'andar': (andar, 1.0), 'correr': (correr, 0.6),
    'acenar': (acenar, 2.0), 'comemorar': (comemorar, 1.2), 'pensar': (pensar, 4.0),
    'apontar': (apontar, 2.0), 'orgulho': (orgulho, 3.0), 'dancar': (dancar, 1.6),
    'triste': (triste, 4.0),
}
