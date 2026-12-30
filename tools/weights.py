"""Lets people move their arms. Cloth takes its bones from the nearest skin, so a skirt next to a resting hand would follow that hand.
Here only sleeves keep the arm; skirts, belts, cloaks and scarves are handed back to the body.  python3 weights.py FILE.glb …
It reads models as build_char.py writes them, before they are packed; build_char.py calls it by itself."""
import json, struct, sys
import numpy as np

FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')
TYPE = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
SIZE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def fix(path):
    raw = open(path, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; g = json.loads(raw[20:20 + n]); start = 28 + n; buf = bytearray(raw[start:])
    def view(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; k = SIZE[a['type']]
        return np.frombuffer(memoryview(buf), TYPE[a['componentType']], a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)
    names = [g['nodes'][i]['name'] for i in g['skins'][0]['joints']]; ibm = view(g['skins'][0]['inverseBindMatrices']).reshape(-1, 4, 4); at = {b: -ibm[i][3, :3] for i, b in enumerate(names)}
    kind = lambda b: 'lower' if b[:-2] in ('lowerarm', 'hand') or b.split('_')[0] in FINGERS else 'upper' if b[:-2] == 'upperarm' else 'body'
    low, upp = np.array([kind(b) == 'lower' for b in names]), np.array([kind(b) == 'upper' for b in names]); body = ~(low | upp); told = []
    for m in g['meshes']:
        part = m['name'].rsplit('_', 1)[0] if m['name'].rsplit('_', 1)[-1].isdigit() else m['name']
        if part not in ('robe', 'belt', 'cape', 'veil') or 'baby' in path: continue
        for pr in m['primitives']:
            P = view(pr['attributes']['POSITION']); JI = view(pr['attributes']['JOINTS_0']); JW = view(pr['attributes']['WEIGHTS_0']); T = view(pr['indices']).reshape(-1, 3).astype(int)
            _, first, same = np.unique(np.round(P, 5), axis=0, return_index=True, return_inverse=True); same = same.reshape(-1); N = len(first); p = P[first].astype(float); w = np.zeros((N, len(names)))
            np.add.at(w, (np.repeat(np.arange(N), 4), JI[first].reshape(-1)), JW[first].reshape(-1)); before = w.copy()
            t = same[T]; e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); e = np.unique(np.sort(e[e[:, 0] != e[:, 1]], 1), axis=0); ii, jj = np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]]
            keep = np.ones(N)          # how much of the forearm's share a point keeps
            keepU = np.ones(N)         # and of the upper arm's
            if part == 'robe':
                arm = w[:, low | upp].sum(1); near = arm > .5; lab = np.where(near, np.arange(N), -1)
                k = near[ii] & near[jj]; a, b = ii[k], jj[k]
                while True:            # islands of cloth that belong to an arm
                    q = lab.copy(); np.minimum.at(q, a, lab[b])
                    if (q == lab).all(): break
                    lab = q
                sleeve = np.zeros(N, bool)
                for s in ('_l', '_r'):  # the real sleeve is the island that has the upper arm in it
                    u = w[:, names.index('upperarm' + s)] > .8
                    if u.any(): L, c = np.unique(lab[u & near], return_counts=True); sleeve |= lab == L[c.argmax()]
                d = np.where(sleeve, 0., 9.); ln = np.linalg.norm(p[ii] - p[jj], axis=1)
                for _ in range(60): q = d.copy(); np.minimum.at(q, ii, d[jj] + ln); d = np.minimum(d, q)
                keepU = np.clip(1 - d / .16, 0, 1); keep = np.where(sleeve, 1., np.clip(1 - d / .05, 0, 1))
            elif part == 'belt': keep[:] = 0; keepU[:] = 0
            else:                      # a cloak lies on the shoulder and hangs from there
                sh = (at['upperarm_l'][1] + at['upperarm_r'][1]) / 2; r = .72 if part == 'cape' else .42; h = np.clip((p[:, 1] - (sh - r)) / (r - .02), 0, 1); keepU = h * h * (3 - 2 * h) * (.95 if part == 'cape' else .35); w[:, upp] += np.c_[w[:, [i for i, b in enumerate(names) if kind(b) == 'lower' and b.endswith('_l')]].sum(1), w[:, [i for i, b in enumerate(names) if kind(b) == 'lower' and b.endswith('_r')]].sum(1)][:, [0 if names[i].endswith('_l') else 1 for i in np.where(upp)[0]]]; keep[:] = 0
            w[:, low] *= keep[:, None]; w[:, upp] *= keepU[:, None]; left = w[:, body].sum(1); armed = w[:, ~body].sum(1)
            # what the body gets back: its own share where there is enough of it, otherwise what the cloth around has
            B = w[:, body] / np.maximum(left, 1e-9)[:, None]; lost = (left < .35) & (armed < .97); B[lost] = 0; deg = np.zeros(N); np.add.at(deg, ii, 1.)
            if lost.any() and not lost.all():
                src = ~lost & (left > .05); known = src.astype(float); B[~src] = 0; ok = src.copy()
                for _ in range(400):
                    s_ = np.zeros_like(B); c_ = np.zeros(N); np.add.at(s_, ii, B[jj]); np.add.at(c_, ii, known[jj]); fill = ~src & (c_ > 0); B[fill] = s_[fill] / c_[fill][:, None]; known[fill] = 1.
            B /= np.maximum(B.sum(1, keepdims=True), 1e-9); w[:, body] = B * (1 - np.minimum(armed, 1))[:, None]
            for _ in range(3):          # no hard edges between arm and body
                s_ = np.zeros_like(w); np.add.at(s_, ii, w[jj]); w = np.where((np.abs(w - before).sum(1) > .02)[:, None], w * .5 + s_ / np.maximum(deg, 1)[:, None] * .5, w)
            ji = np.argsort(-w, 1)[:, :4]; jw = np.take_along_axis(w, ji, 1); jw /= np.maximum(jw.sum(1, keepdims=True), 1e-9); ji = np.where(jw > 0, ji, 0)
            ch = np.abs(w - before).sum(1) > .02
            if part == 'robe' and not ch.any(): continue
            JI[:] = ji[same].astype(JI.dtype); JW[:] = jw[same].astype(JW.dtype); told.append(f'{part} {int(ch.sum())}/{N}')
    out = bytearray(raw[:start]) + buf
    open(path, 'wb').write(out); print(path.split('/')[-1], ', '.join(told) or 'nothing to do')


if __name__ == '__main__':
    for f in sys.argv[1:]: fix(f)
