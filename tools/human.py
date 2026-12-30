"""MakeHuman (CC0) base mesh: morphing, rigging and posing in plain numpy.
Coordinates: metres, Y up, the character faces +Z, its left side is +X."""
import json, os, struct
import numpy as np

SRC = os.environ.get('BETLEJEM_SRC', '')
MH = lambda *p: os.path.join(SRC, 'mhrepo/makehuman/data', *p)
SYS = lambda *p: os.path.join(SRC, 'mhsys', *p)


def load_obj(path):
    v, vt, groups, g = [], [], {}, 'default'
    for l in open(path):
        if l.startswith('v '): v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt '): vt.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('g '): g = l[2:].strip()
        elif l.startswith('f '):
            groups.setdefault(g, []).append([tuple(int(i or 0) - 1 for i in (c.split('/') + ['0'])[:2]) for c in l.split()[1:]])
    return np.array(v), np.array(vt), groups


BASE_V, BASE_VT, GROUPS = load_obj(MH('3dobjs/base.obj'))
_tc = {}


def target(name):
    if name not in _tc:
        ix, d = [], []
        for l in open(MH('targets', name + '.target')):
            p = l.split()
            if len(p) == 4 and p[0] != '#': ix.append(int(p[0])); d.append([float(x) for x in p[1:]])
        _tc[name] = (np.array(ix, int), np.array(d).reshape(-1, 3))
    return _tc[name]


def morph(gender, age, eth, muscle='average', weight='average', prop=.6, height=0., detail=None):
    """age / eth: {name: weight} mixes. muscle / weight: name or mix."""
    V = BASE_V.copy()
    mix = lambda m: m if isinstance(m, dict) else {m: 1.}
    def add(n, w):
        if abs(w) > 1e-4:
            i, d = target(n); V[i] += d * w
    for a, wa in age.items():
        for e, we in eth.items(): add(f'macrodetails/{e}-{gender}-{a}', wa * we)
        for m, wm in mix(muscle).items():
            for k, wk in mix(weight).items():
                w = wa * wm * wk; s = f'{gender}-{a}-{m}muscle-{k}weight'
                add('macrodetails/universal-' + s, w)
                try: add(f'macrodetails/proportions/{s}-{"ideal" if prop > 0 else "uncommon"}proportions', w * abs(prop))
                except FileNotFoundError: pass
                try: add(f'macrodetails/height/{s}-{"max" if height > 0 else "min"}height', w * abs(height))
                except FileNotFoundError: pass
    for n, w in (detail or {}).items(): add(n, w)
    return V * .1


RIG = json.load(open(os.path.join(SRC, 'mpfb/rig.game_engine.json')))
BONES = ['pelvis']
while len(BONES) < len(RIG) - 1:
    for n, b in RIG.items():
        if n not in BONES and b['parent'] in BONES: BONES.append(n)
BI = {n: i for i, n in enumerate(BONES)}
PARENT = [BI.get(RIG[n]['parent'], -1) for n in BONES]
_w = json.load(open(os.path.join(SRC, 'mpfb/weights.game_engine.json')))['weights']
W = np.zeros((len(BASE_V), len(BONES)))
for n, l in _w.items():
    if n in BI and l:
        a = np.array(l); W[a[:, 0].astype(int), BI[n]] = a[:, 1]
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
CUBES = {g: sorted({c[0] for f in fs for c in f}) for g, fs in GROUPS.items() if g.startswith('joint-')}


FINGERS = ('index', 'middle', 'ring', 'pinky', 'thumb')
TIPS = {n: RIG[n]['tail']['cube_name'] for n in BONES if n.split('_')[0] in FINGERS}
_tip = {}


def TAIL(J, n): return J[BI[NEXT[n]]] if n in NEXT else _tip[n]


def joints(V):
    _tip.update({n: V[CUBES[c]].mean(0) for n, c in TIPS.items()})   # fingertips are not joints, but a straight finger has to know where they are
    return np.array([V[CUBES[RIG[n]['head']['cube_name']]].mean(0) for n in BONES])


NEXT = {'spine_01': 'spine_02', 'spine_02': 'spine_03', 'spine_03': 'neck_01', 'neck_01': 'head', 'pelvis': 'spine_01'}
for s in '_l', '_r':
    NEXT.update({'clavicle' + s: 'upperarm' + s, 'upperarm' + s: 'lowerarm' + s, 'lowerarm' + s: 'hand' + s, 'hand' + s: 'middle_01' + s,
                 'thigh' + s: 'calf' + s, 'calf' + s: 'foot' + s, 'foot' + s: 'ball' + s})
    for f in 'thumb', 'index', 'middle', 'ring', 'pinky':
        NEXT[f + '_01' + s] = f + '_02' + s; NEXT[f + '_02' + s] = f + '_03' + s

nrm = lambda v: np.asarray(v, float) / max(np.linalg.norm(v), 1e-9)


def axis_rot(ax, a):
    x, y, z = nrm(ax); c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x*x*C, x*y*C - z*s, x*z*C + y*s], [y*x*C + z*s, c + y*y*C, y*z*C - x*s], [z*x*C - y*s, z*y*C + x*s, c + z*z*C]])


def min_rot(a, b):
    a, b = nrm(a), nrm(b); v = np.cross(a, b); s = np.linalg.norm(v); c = a @ b
    if s < 1e-7: return np.eye(3) if c > 0 else axis_rot(np.cross(a, [1, .3, .2]), np.pi)
    return axis_rot(v, np.arctan2(s, c))


def euler(x=0, y=0, z=0):
    x, y, z = np.radians([x, y, z])
    return axis_rot([0, 1, 0], y) @ axis_rot([1, 0, 0], x) @ axis_rot([0, 0, 1], z)


def pose(J, spec):
    """spec: bone -> {'rot':(x,y,z)} | {'dir':v,'roll':deg} | {'dir':v,'palm':v}; plus 'curl_l'/'curl_r', 'root'."""
    G = [np.eye(3)] * len(BONES); P = np.zeros_like(J)
    for i, n in enumerate(BONES):
        p = PARENT[i]; Gp = G[p] if p >= 0 else np.eye(3)
        P[i] = P[p] + Gp @ (J[i] - J[p]) if p >= 0 else J[i] + np.array(spec.get('root', (0, 0, 0)))
        s = spec.get(n); R = Gp
        if n[:-2] in ('upperarm', 'lowerarm') and 'ik' + n[-2:] in spec:   # hand target + elbow hint in chest space
            sd = n[-2:]; k = spec['ik' + sd]; c = BI['spine_03']; e_, h_ = BI['lowerarm' + sd], BI['hand' + sd]; u = BI['upperarm' + sd]
            tg = P[c] + G[c] @ np.array(k['pos'], float); a_, b_ = np.linalg.norm(J[e_] - J[u]), np.linalg.norm(J[h_] - J[e_])
            v = tg - P[u]; L = min(np.linalg.norm(v), (a_ + b_) * .995); v = nrm(v); x_ = (a_ * a_ - b_ * b_ + L * L) / (2 * L); q = G[c] @ np.array(k.get('pole', (.5 if sd == '_l' else -.5, -1, -.3)), float)
            q = nrm(q - v * (q @ v)); el = P[u] + v * x_ + q * np.sqrt(max(a_ * a_ - x_ * x_, 0)); s = {**(s or {}), 'dir': el - P[u] if n[:-2] == 'upperarm' else P[u] + v * L - P[i]}
        rest = J[BI[NEXT[n]]] - J[i] if n in NEXT else np.array([0, 1., 0])
        if s:
            if 'rot' in s: R = euler(*s['rot']) @ R
            if 'dir' in s:
                R = min_rot(R @ rest, s['dir']) @ R
                if 'roll' in s: R = axis_rot(s['dir'], np.radians(s['roll'])) @ R
                if 'palm' in s:
                    side = n[-2:]; d = nrm(s['dir'])
                    pn = np.cross(J[BI['pinky_01' + side]] - J[BI['index_01' + side]], rest) * (1 if side == '_l' else -1)
                    cur = R @ nrm(pn); cur = nrm(cur - d * (cur @ d)); t = np.array(s['palm'], float); t = nrm(t - d * (t @ d))
                    R = axis_rot(d, np.arctan2(np.cross(cur, t) @ d, cur @ t)) @ R
        for side in '_l', '_r':
            f = spec.get('flat' + side)
            if f and n.endswith(side) and n.split('_')[0] in FINGERS:   # fingers closed and straight, as in prayer
                hb = BI['hand' + side]; hd = nrm(J[BI['middle_01' + side]] - J[hb]); k = n.split('_')
                pn = nrm(np.cross(J[BI['pinky_01' + side]] - J[BI['index_01' + side]], hd)) * (1 if side == '_l' else -1)   # out of the palm
                th = nrm(J[BI['index_01' + side]] - J[BI['pinky_01' + side]]); th = nrm(th - hd * (th @ hd)); fan, tip = f[k[0]], f.get('tip', 0)
                fan = fan[int(k[1]) - 1] if isinstance(fan, (list, tuple)) else fan
                want = nrm(hd + th * np.tan(np.radians(fan)) + pn * np.tan(np.radians(tip * (0 if k[0] == 'thumb' else 1) + (f.get('thumb_in', 0) if k[0] == 'thumb' else 0))))
                R = G[hb] @ min_rot(TAIL(J, n) - J[i], want)
        for side in '_l', '_r':
            c = spec.get('curl' + side)
            if c is not None and n.endswith(side) and n.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb'):
                hb = BI['hand' + side]; k = n.split('_')
                pn = nrm(np.cross(J[BI['pinky_01' + side]] - J[BI['index_01' + side]], J[BI['middle_01' + side]] - J[hb])) * (1 if side == '_l' else -1)
                hd = nrm(J[BI['middle_01' + side]] - J[hb]); ax = np.cross(hd, pn)
                amt = c * (.45 if k[0] == 'thumb' else 1.) * {'01': .8, '02': 1.1, '03': .8}[k[1]]
                R = axis_rot(R @ ax, np.radians(amt)) @ R
        G[i] = R
    return np.array(G), P


def skin(V, J, G, P, w=None):
    w = W if w is None else w; out = np.zeros_like(V)
    for i in range(len(BONES)):
        m = w[:, i] > 1e-5
        if m.any(): out[m] += w[m, i:i+1] * ((V[m] - J[i]) @ G[i].T + P[i])
    return out


def load_mhclo(path, V):
    """Fit a MakeHuman proxy (eyes, hair, brows) to the morphed body. Returns verts, uvs, faces, ref-verts, ref-weights."""
    d = os.path.dirname(path); sc = np.ones(3); rows = []; on = False; objf = None
    for l in open(path, encoding='utf8'):
        p = l.split()
        if not p or p[0].startswith('#'): continue
        if p[0] == 'obj_file': objf = p[1]
        elif p[0] in ('x_scale', 'y_scale', 'z_scale'):
            k = 'xyz'.index(p[0][0]); sc[k] = abs(V[int(p[1]), k] - V[int(p[2]), k]) / float(p[3])
        elif p[0] == 'verts': on = True
        elif on:
            if len(p) == 9: rows.append([float(x) for x in p])
            elif len(p) == 1 and p[0].isdigit(): rows.append([int(p[0])] * 3 + [1, 0, 0, 0, 0, 0])
    r = np.array(rows); ix = r[:, :3].astype(int); bw = r[:, 3:6]
    pts = (V[ix] * bw[:, :, None]).sum(1) + r[:, 6:9] * sc
    _, vt, g = load_obj(os.path.join(d, objf))
    return pts, vt, [f for fs in g.values() for f in fs], ix, bw


def tri_normals(V, T):
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, T[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


def write_glb(path, meshes, JP, extras=None):
    """meshes: dicts(name, P, N, UV, T, [C], [JI, JW], [morphs {name: dP}]). Every bone's bind orientation is identity."""
    buf = bytearray(); views, acc = [], []
    def put(a, tgt=None, mm=False):
        a = np.ascontiguousarray(a)
        while len(buf) % 4: buf.append(0)
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': a.nbytes, **({'target': tgt} if tgt else {})}); buf.extend(a.tobytes())
        ct = {'float32': 5126, 'uint32': 5125, 'uint16': 5123, 'uint8': 5121}[a.dtype.name]
        ty = 'SCALAR' if a.ndim == 1 else {2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}[a.shape[1]]
        e = {'bufferView': len(views) - 1, 'componentType': ct, 'count': len(a), 'type': ty}
        if ct == 5121 and tgt: e['normalized'] = True
        if mm: e['min'] = a.min(0).tolist(); e['max'] = a.max(0).tolist()
        acc.append(e); return len(acc) - 1
    f = lambda a: np.asarray(a, np.float32)
    nodes = [{'name': n, 'translation': (JP[i] - (JP[PARENT[i]] if PARENT[i] >= 0 else 0)).tolist()} for i, n in enumerate(BONES)]
    for i, p in enumerate(PARENT):
        if p >= 0: nodes[p].setdefault('children', []).append(i)
    ibm = np.tile(np.eye(4), (len(BONES), 1, 1)); ibm[:, 3, :3] = -JP
    skinr = {'joints': list(range(len(BONES))), 'inverseBindMatrices': put(f(ibm.reshape(-1, 16))), 'skeleton': 0}
    ms, mats, top = [], [], [0]
    for m in meshes:
        at = {'POSITION': put(f(m['P']), 34962, True), 'NORMAL': put(f(m['N']), 34962)}
        if m.get('UV') is not None: at['TEXCOORD_0'] = put(f(m['UV']), 34962)
        if m.get('C') is not None:
            c = np.clip(np.asarray(m['C']) * 255, 0, 255).astype(np.uint8); at['COLOR_0'] = put(np.c_[c, np.full(len(c), 255, np.uint8)] if c.shape[1] == 3 else c, 34962)
        w = m['W']; ji = np.argsort(-w, 1)[:, :4]; jw = np.take_along_axis(w, ji, 1); jw /= np.maximum(jw.sum(1, keepdims=True), 1e-9)
        at['JOINTS_0'] = put(ji.astype(np.uint16), 34962); at['WEIGHTS_0'] = put(f(jw), 34962)
        pr = {'attributes': at, 'indices': put(m['T'].astype(np.uint32).reshape(-1), 34963), 'material': len(mats)}
        e = {'name': m['name'], 'primitives': [pr]}
        if m.get('morphs'):
            # a target is a change of place, or of place and direction
            pr['targets'] = [{'POSITION': put(f(d[0]), 34962, True), 'NORMAL': put(f(d[1]), 34962)} if isinstance(d, tuple) else {'POSITION': put(f(d), 34962, True)} for d in m['morphs'].values()]
            e['extras'] = {'targetNames': list(m['morphs'])}; e['weights'] = [0.] * len(m['morphs'])
        mats.append({'name': m['name'], 'doubleSided': True, 'pbrMetallicRoughness': {'metallicFactor': 0}})
        ms.append(e); top.append(len(nodes)); nodes.append({'name': m['name'], 'mesh': len(ms) - 1, 'skin': 0})
    g = {'asset': {'version': '2.0', 'generator': 'betlejem tools'}, 'scene': 0, 'scenes': [{'nodes': top, 'extras': extras or {}}], 'nodes': nodes,
         'meshes': ms, 'materials': mats, 'skins': [skinr], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
    js = json.dumps(g).encode(); js += b' ' * (-len(js) % 4); buf.extend(b'\0' * (-len(buf) % 4))
    with open(path, 'wb') as o:
        o.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(buf))); o.write(struct.pack('<II', len(js), 0x4E4F534A) + js); o.write(struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))
