"""How much light finds its way into every corner of a costume, worked out once and kept in the points."""
import numpy as np
from numba import njit, prange


@njit(parallel=True, cache=True)
def walk(P, N, D, G, lo, vox, steps, floor):
    out = np.ones(len(P), np.float32); s = G.shape
    for i in prange(len(P)):
        got = 0.; all_ = 0.
        for d in range(len(D)):
            c = D[d, 0] * N[i, 0] + D[d, 1] * N[i, 1] + D[d, 2] * N[i, 2]
            if c <= .05: continue
            all_ += c; free = 1.
            for k in range(steps):
                t = vox * (2.1 + k); x = P[i, 0] + N[i, 0] * vox * 1.2 + D[d, 0] * t; y = P[i, 1] + N[i, 1] * vox * 1.2 + D[d, 1] * t; z = P[i, 2] + N[i, 2] * vox * 1.2 + D[d, 2] * t
                if y < floor: free = min(1., .3 + t * 2); break
                a, b, e = int((x - lo[0]) / vox), int((y - lo[1]) / vox), int((z - lo[2]) / vox)
                if 0 <= a < s[0] and 0 <= b < s[1] and 0 <= e < s[2] and G[a, b, e]: free = min(1., t / .32); break
            got += c * free
        out[i] = got / max(all_, 1e-6)
    return out


def occlusion(parts, body, bodyT, vox=.009, floor=0.):
    A = [body[bodyT].reshape(-1, 3, 3)] + [p['P'][p['T']] for p in parts if p['name'] != 'skin']; A = np.concatenate(A); lo = A.min((0, 1)) - .05; G = np.zeros(np.ceil((A.max((0, 1)) + .05 - lo) / vox).astype(int) + 1, bool)
    for a, b in ((1, 0), (0, 1), (0, 0), (.5, .5), (.5, 0), (0, .5), (1 / 3, 1 / 3)): q = A[:, 0] * (1 - a - b) + A[:, 1] * a + A[:, 2] * b; G[tuple(((q - lo) / vox).astype(int).T)] = True
    n = 64; k = np.arange(n) + .5; ph = np.arccos(1 - 2 * k / n); th = np.pi * (1 + 5 ** .5) * k; D = np.stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)], 1)
    for p in parts:
        a = walk(p['P'].astype(float), p['N'].astype(float), D, G, lo, vox, 34, float(floor))
        if p['name'] in ('robe', 'cape', 'veil'): a = np.maximum(a, walk(p['P'].astype(float), -p['N'].astype(float), D, G, lo, vox, 34, float(floor)) * .8)
        T = p['T']; E = np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]
        for _ in range(3): s = np.zeros(len(a)); c = np.zeros(len(a)); np.add.at(s, E[:, 0], a[E[:, 1]]); np.add.at(c, E[:, 0], 1); np.add.at(s, E[:, 1], a[E[:, 0]]); np.add.at(c, E[:, 1], 1); a = a * .5 + .5 * np.where(c > 0, s / np.maximum(c, 1), a)
        p['ao'] = np.clip(a * 1.25, 0, 1)
