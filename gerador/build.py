"""Gera os GLB dos mascotes Nexus: python build.py <saida_dir>"""
import json, struct, sys, os, time
import numpy as np
from scipy.spatial.transform import Rotation as R
import geom
from geom import JOINTS, JOINT_NAMES, JI
from anim import CLIPS

S = 0.001  # px -> metros
FPS = 30


def srgb2lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return list(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)) + [1.0]


PRESETS = {
    'mago': dict(corpo='#FFCC12', chapeu='#FFCC12', detalhe='#F28C00', olhos='#FFF8EC', cilios='#D9780A',
                 eyes=['dois_cilios'], hats=['mago']),
    'cowboy': dict(corpo='#E3101B', chapeu='#E3101B', detalhe='#9E0A12', olhos='#FFF8EC', cilios='#7A0710',
                   eyes=['ciclope'], hats=['cowboy']),
}


class GLB:
    def __init__(self):
        self.bin = bytearray()
        self.j = dict(asset=dict(version='2.0', generator='OpenNexus mascotes (procedural)'),
                      buffers=[], bufferViews=[], accessors=[], nodes=[], meshes=[], materials=[],
                      skins=[], animations=[], scenes=[dict(nodes=[])], scene=0,
                      extensionsUsed=['KHR_materials_clearcoat', 'KHR_materials_unlit'])

    def acc(self, arr, ctype, typ, target=None, minmax=False, normalized=False):
        arr = np.ascontiguousarray(arr)
        while len(self.bin) % 4:
            self.bin.append(0)
        off = len(self.bin)
        self.bin += arr.tobytes()
        bv = dict(buffer=0, byteOffset=off, byteLength=arr.nbytes)
        if target:
            bv['target'] = target
        self.j['bufferViews'].append(bv)
        a = dict(bufferView=len(self.j['bufferViews']) - 1, componentType=ctype,
                 count=int(arr.shape[0]), type=typ)
        if normalized:
            a['normalized'] = True
        if minmax:
            flat = arr.reshape(arr.shape[0], -1)
            a['min'] = [float(v) for v in flat.min(0)]
            a['max'] = [float(v) for v in flat.max(0)]
        self.j['accessors'].append(a)
        return len(self.j['accessors']) - 1

    def f3(self, a, mm=True):
        return self.acc(np.asarray(a, np.float32), 5126, 'VEC3', 34962, minmax=mm)

    def write(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j['buffers'] = [dict(byteLength=len(self.bin))]
        js = json.dumps(self.j, separators=(',', ':')).encode()
        while len(js) % 4:
            js += b' '
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, total))
            f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942)); f.write(self.bin)


def build_parts(eyes, hats):
    t0 = time.time()
    parts = {}
    parts['corpo'] = [geom.make_body()]
    V, F, N = geom.make_head()
    J, W = geom.rigid(len(V), 'cabeca')
    parts['cabeca'] = [dict(V=V, F=F, N=N, J=J, W=W, mat='corpo')]
    for e in eyes:
        wh, la = geom.make_eyes(e)
        prims = []
        for d, mat in ((wh, 'olhos'), (la, 'cilios')):
            if d is None:
                continue
            V, F, N, B, H = d.arrays()
            J, W = geom.rigid(len(V), 'cabeca')
            prims.append(dict(V=V, F=F, N=N, J=J, W=W, mat=mat, targets=[B, H]))
        parts['olhos_' + e] = prims
    for h in hats:
        parts['chapeu_' + h] = geom.make_hat(h)
    print('  geometria %.1fs' % (time.time() - t0), {k: sum(len(p['F']) for p in v) for k, v in parts.items()})
    return parts


def bump(ts, at, d):
    """Pulso suave de largura d centrado em at (0..1)."""
    x = np.abs(ts - at) / (d / 2)
    return np.where(x < 1, 1 - x * x, 0.0)


def eye_weights(mw, ts, T, clip, ciclope):
    """Regras de expressao por tipo de olho.
    - Um olho (ciclope): nunca fica fechado numa pose (sem 'feliz'); so pisca rapido.
    - Dois olhos: pode fechar em arco (feliz), mas abre por um instante de vez em quando
      e pisca nos momentos de olho aberto."""
    piscar, feliz = mw[:, 0].copy(), mw[:, 1].copy()
    # piscadas garantidas: 1 por volta em clipes curtos, 2 em clipes longos
    vezes = [0.62 * T] if T <= 2.4 else [0.3 * T, 0.8 * T]
    extra = np.zeros_like(ts)
    for v in vezes:
        extra = np.maximum(extra, bump(ts, v, 0.16))
    if ciclope:
        feliz[:] = 0
        if clip == 'triste':
            piscar = np.minimum(piscar, 0.25) + 0.75 * bump(ts, 0.5 * T, 0.18)
        elif piscar.max() < 0.5:
            piscar = np.maximum(piscar, extra)
        else:
            piscar = np.minimum(1.0, piscar)
    else:
        if feliz.max() > 0.5:
            # olhos fechados de alegria: abre rapidinho uma vez por volta
            abre = bump(ts, 0.55 * T if T >= 1.5 else 0.9 * T, 0.32 if T >= 1.5 else 0.2)
            feliz = feliz * (1 - abre)
        if piscar.max() < 0.5:
            piscar = np.maximum(piscar, extra * (feliz < 0.5))
    w = np.stack([np.clip(piscar, 0, 1), np.clip(feliz, 0, 1)], 1).astype(np.float32)
    w[-1] = w[0]  # loop perfeito
    return w


def export(path, parts, colors, visible_eye, visible_hat):
    g = GLB()
    jj = g.j
    # materiais
    mats = {}
    for name in ('corpo', 'chapeu', 'detalhe', 'olhos', 'cilios'):
        rough = {'corpo': 0.32, 'chapeu': 0.32, 'detalhe': 0.28, 'olhos': 0.38, 'cilios': 0.4}[name]
        jj['materials'].append(dict(name=name, doubleSided=name in ('olhos', 'cilios'), pbrMetallicRoughness=dict(
            baseColorFactor=srgb2lin(colors[name]), metallicFactor=0.0, roughnessFactor=rough),
            extensions=(dict(KHR_materials_unlit={}) if name in ('olhos', 'cilios') else
                        dict(KHR_materials_clearcoat=dict(clearcoatFactor=1.0, clearcoatRoughnessFactor=0.06)))))
        mats[name] = len(jj['materials']) - 1
    # juntas
    world = {n: np.array(p[1], float) for n, p in JOINTS.items()}
    local = {}
    nodes = jj['nodes']
    nodes.append(dict(name='Nexus', children=[]))  # 0: raiz da cena
    jidx = {}
    for n in JOINT_NAMES:
        parent = JOINTS[n][0]
        local[n] = world[n] - (world[parent] if parent else 0)
        nodes.append(dict(name=n, translation=[float(v * S) for v in local[n]]))
        jidx[n] = len(nodes) - 1
    for n in JOINT_NAMES:
        parent = JOINTS[n][0]
        if parent:
            nodes[jidx[parent]].setdefault('children', []).append(jidx[n])
    nodes[0]['children'].append(jidx['raiz'])
    ibm = np.zeros((len(JOINT_NAMES), 16), np.float32)
    for i, n in enumerate(JOINT_NAMES):
        m = np.eye(4)
        m[:3, 3] = -world[n] * S
        ibm[i] = m.T.reshape(-1)  # column-major
    jj['skins'].append(dict(name='esqueleto', joints=[jidx[n] for n in JOINT_NAMES], skeleton=jidx['raiz'],
                            inverseBindMatrices=g.acc(ibm, 5126, 'MAT4')))
    # malhas
    eye_nodes = []
    for pname, prims in parts.items():
        mesh = dict(name=pname, primitives=[])
        has_t = 'targets' in prims[0]
        for p in prims:
            attrs = dict(POSITION=g.f3(p['V'] * S), NORMAL=g.f3(p['N'], False),
                         JOINTS_0=g.acc(p['J'].astype(np.uint16), 5123, 'VEC4', 34962),
                         WEIGHTS_0=g.acc(p['W'].astype(np.float32), 5126, 'VEC4', 34962))
            F = p['F'].astype(np.uint32 if len(p['V']) > 65535 else np.uint16)
            prim = dict(attributes=attrs, indices=g.acc(F.reshape(-1), 5125 if F.dtype == np.uint32 else 5123, 'SCALAR', 34963),
                        material=mats[p['mat']])
            if has_t:
                prim['targets'] = [dict(POSITION=g.f3(t * S)) for t in p['targets']]
            mesh['primitives'].append(prim)
        if has_t:
            mesh['weights'] = [0.0, 0.0]
            mesh['extras'] = dict(targetNames=['piscar', 'feliz'])
        jj['meshes'].append(mesh)
        node = dict(name=pname, mesh=len(jj['meshes']) - 1, skin=0)
        vis = True
        if pname.startswith('olhos_'):
            vis = pname == 'olhos_' + visible_eye
        if pname.startswith('chapeu_'):
            vis = pname == 'chapeu_' + visible_hat
        node['extras'] = dict(visivel=vis)
        nodes.append(node)
        nodes[0]['children'].append(len(nodes) - 1)
        if has_t:
            eye_nodes.append((len(nodes) - 1, pname))
    jj['scenes'][0]['nodes'] = [0]
    # animacoes
    for cname, (fn, T) in CLIPS.items():
        n = int(round(T * FPS)) + 1
        ts = np.linspace(0, T, n).astype(np.float32)
        tacc = g.acc(ts, 5126, 'SCALAR', minmax=True)
        tr = {k: [] for k in JOINT_NAMES}; ro = {k: [] for k in JOINT_NAMES}; sc = {k: [] for k in JOINT_NAMES}
        mw = []
        for t in ts:
            pose, morph = fn(float(t) % T if t < T else 0.0, T) if False else fn(float(t), T)
            for k in JOINT_NAMES:
                p = pose.get(k, {})
                tr[k].append((local[k] + np.array(p.get('t', (0, 0, 0)))) * S)
                ro[k].append(R.from_euler('XYZ', p.get('r', (0, 0, 0)), degrees=True).as_quat())
                sc[k].append(p.get('s', (1, 1, 1)))
            mw.append([morph['piscar'], morph['feliz']])
        # garante loop perfeito: ultima chave = primeira
        anim = dict(name=cname, samplers=[], channels=[])
        for k in JOINT_NAMES:
            if k == 'raiz':
                continue
            q = np.array(ro[k])
            for i in range(1, len(q)):
                if np.dot(q[i], q[i - 1]) < 0:
                    q[i] = -q[i]
            for chpath, data, typ in (('translation', np.array(tr[k]), 'VEC3'), ('rotation', q, 'VEC4'), ('scale', np.array(sc[k]), 'VEC3')):
                data = np.asarray(data, np.float32)
                if chpath != 'rotation' and np.allclose(data, data[0], atol=1e-6) and np.allclose(data[0], (local[k] * S) if chpath == 'translation' else 1):
                    continue
                if chpath == 'rotation' and np.allclose(np.abs(data[:, 3]), 1, atol=1e-7):
                    continue
                anim['samplers'].append(dict(input=tacc, output=g.acc(data, 5126, typ), interpolation='LINEAR'))
                anim['channels'].append(dict(sampler=len(anim['samplers']) - 1, target=dict(node=jidx[k], path=chpath)))
        for en, ename in eye_nodes:
            w = eye_weights(np.asarray(mw, np.float32), ts, T, cname, ename == 'olhos_ciclope')
            mwa = g.acc(w.reshape(-1), 5126, 'SCALAR')
            anim['samplers'].append(dict(input=tacc, output=mwa, interpolation='LINEAR'))
            anim['channels'].append(dict(sampler=len(anim['samplers']) - 1, target=dict(node=en, path='weights')))
        jj['animations'].append(anim)
    jj['extras'] = dict(clipes=list(CLIPS.keys()), juntas=JOINT_NAMES,
                        olhos=[p[6:] for p in parts if p.startswith('olhos_')],
                        chapeus=[p[7:] for p in parts if p.startswith('chapeu_')])
    # nos invisiveis: remove da cena? mantemos e o app controla via extras.visivel
    g.write(path)
    print('  ->', path, '%.0f KB' % (os.path.getsize(path) / 1024))


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'out'
    os.makedirs(out, exist_ok=True)
    all_eyes = ['dois_cilios', 'dois_simples', 'ciclope']
    all_hats = list(geom.HATS.keys())
    parts = build_parts(all_eyes, all_hats)
    export(os.path.join(out, 'nexus-avatar.glb'), parts, PRESETS['mago'], 'dois_cilios', 'mago')
    for name, pr in PRESETS.items():
        sub = {k: v for k, v in parts.items() if k in ('corpo', 'cabeca') or k in ['olhos_' + e for e in pr['eyes']] or k in ['chapeu_' + h for h in pr['hats']]}
        export(os.path.join(out, name + '.glb'), sub, pr, pr['eyes'][0], pr['hats'][0])
