"""Retarget the mixamo walk / run / idle clips (three.js example models) onto our identity-bind rig -> JSON."""
import json, struct, sys, os, base64
import numpy as np
import human as H
from cast import CAST
from human import BI, BONES, PARENT, NEXT
CLIPS = {'idle': ('Xbot', 'idle'), 'walk': ('Xbot', 'walk'), 'run': ('Xbot', 'run')}; FPS = 30
MAP = {'pelvis': 'Hips', 'spine_01': 'Spine', 'spine_02': 'Spine1', 'spine_03': 'Spine2', 'neck_01': 'Neck', 'head': 'Head'}
for s, S in (('_l', 'Left'), ('_r', 'Right')): MAP.update({'clavicle' + s: S + 'Shoulder', 'upperarm' + s: S + 'Arm', 'lowerarm' + s: S + 'ForeArm', 'hand' + s: S + 'Hand', 'thigh' + s: S + 'UpLeg', 'calf' + s: S + 'Leg', 'foot' + s: S + 'Foot', 'ball' + s: S + 'ToeBase'})
def qmat(q):
    x, y, z, w = q / np.linalg.norm(q); return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def matq(m):
    w = np.sqrt(max(0, 1 + m[0,0] + m[1,1] + m[2,2])) / 2; x = np.copysign(np.sqrt(max(0, 1 + m[0,0] - m[1,1] - m[2,2])) / 2, m[2,1] - m[1,2]); y = np.copysign(np.sqrt(max(0, 1 - m[0,0] + m[1,1] - m[2,2])) / 2, m[0,2] - m[2,0]); z = np.copysign(np.sqrt(max(0, 1 - m[0,0] - m[1,1] + m[2,2])) / 2, m[1,0] - m[0,1]); return np.array([x, y, z, w])
def load(f):
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20+n]); B = b[28+n:]
    def acc(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; k = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]; return np.frombuffer(B, 'f4', a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)
    return g, acc
def run(char='shepherd'):
    S = CAST[char]; V = H.morph(**S['body']); J = H.joints(V); G, P = H.pose(J, S['pose']); out = {}
    for name, (f, an) in CLIPS.items():
        g, acc = load(f"{os.environ['BETLEJEM_SRC']}/anim/{f}.glb"); N = g['nodes']; nm = {n.get('name', '').replace('mixamorig:', ''): i for i, n in enumerate(N)}; par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
        def glob(over):
            memo = {}
            def rec(i):
                if i in memo: return memo[i]
                n = N[i]; t, r = over.get(i, (None, None)); t = np.array(n.get('translation', [0, 0, 0]), float) if t is None else t; R = qmat(np.array(n.get('rotation', [0, 0, 0, 1]), float) if r is None else r) * np.array(n.get('scale', [1, 1, 1]), float)
                if i in par: Rp, tp = rec(par[i]); memo[i] = (Rp @ R, Rp @ t + tp)
                else: memo[i] = (R, t)
                return memo[i]
            return {k: rec(i) for k, i in nm.items()}
        # bind pose from the inverse bind matrices
        sk = g['skins'][0]; ibm = acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1); bind = {}
        for j, m in zip(sk['joints'], ibm): bind[N[j]['name'].replace('mixamorig:', '')] = np.linalg.inv(m)
        ortho = lambda M: (lambda u, s, vt: u @ vt)(*np.linalg.svd(M[:3, :3]))
        ch = {}; A = next(a for a in g['animations'] if a['name'] == an)
        for c in A['channels']: s = A['samplers'][c['sampler']]; ch.setdefault(c['target']['node'], {})[c['target']['path']] = (acc(s['input'])[:, 0], acc(s['output']))
        T = max(v[0][-1] for c in ch.values() for v in c.values()); nf = max(2, int(round(T * FPS))); Q = np.zeros((nf, len(BONES), 4)); Y = np.zeros((nf, 3)); legS = np.linalg.norm(bind['LeftUpLeg'][:3, 3] - bind['LeftFoot'][:3, 3]); legM = np.linalg.norm(J[BI['thigh_l']] - J[BI['foot_l']])
        def bdir(b): return P[BI[NEXT[b]]] - P[BI[b]]
        C = {}
        for b, m in MAP.items():   # aligns our bind limb direction with the source bind direction
            if b in NEXT and NEXT[b] in MAP and b.split('_')[0] not in ('pelvis', 'spine', 'neck', 'clavicle', 'foot'): C[b] = H.min_rot(bdir(b), bind[MAP[NEXT[b]]][:3, 3] - bind[m][:3, 3])
            else: C[b] = np.eye(3)
        for k in range(nf):
            t = k * T / nf; ov = {}
            for i, c in ch.items():
                r = tr = None
                if 'rotation' in c: tt, v = c['rotation']; x = np.clip(np.searchsorted(tt, t) , 1, len(tt) - 1) if len(tt) > 1 else 0; a = (t - tt[x-1]) / (tt[x] - tt[x-1]) if len(tt) > 1 else 0; q0, q1 = (v[x-1], v[x]) if len(tt) > 1 else (v[0], v[0]); q1 = q1 if q0 @ q1 > 0 else -q1; r = q0 * (1 - a) + q1 * a
                if 'translation' in c: tt, v = c['translation']; tr = np.array([np.interp(t, tt, v[:, d]) for d in range(3)])
                ov[i] = (tr, r)
            W = glob(ov); GG = [None] * len(BONES)
            for i, b in enumerate(BONES):
                pg = GG[PARENT[i]] if PARENT[i] >= 0 else np.eye(3); GG[i] = ortho(W[MAP[b]][0]) @ ortho(bind[MAP[b]]).T @ C[b] if b in MAP else pg; Q[k, i] = matq(pg.T @ GG[i])
            Y[k] = W['Hips'][1]
        Y *= legM / legS * (1 if np.abs(bind['Hips'][1, 3]) < 5 else 1); drift = (Y[-1] - Y[0]) / (nf - 1); Y0 = Y.mean(0); Y = np.c_[np.zeros(nf), Y[:, 1] - Y0[1], np.zeros(nf)]
        out[name] = {'frames': nf, 'duration': float(T), 'q': base64.b64encode(Q.astype('<f4').tobytes()).decode(), 'y': Y[:, 1].round(4).tolist()}; print('CLIP', name, nf, 'frames', round(float(T), 2), 's bob', np.ptp(Y[:, 1]).round(3), 'thigh swing', np.degrees(np.ptp(2 * np.arcsin(Q[:, BI['thigh_l'], 0]))).round(1))
    return {'bones': BONES, 'clips': out}
json.dump(run(), open(sys.argv[1], 'w'))
