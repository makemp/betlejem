"""Hair, beards and brows for Ultra. Locks take root on the skin, run along a direction that depends on where they are, lie on
whatever is underneath, and end up as narrow strips that carry the picture made by locks.py."""
import numpy as np
from scipy.spatial import cKDTree

unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x) - a) / (b - a), 0, 1))
CEN = np.array([0, .085, .012])          # the middle of the skull, seen from the joint of the head


def sample(P, N, T, gap, rng):
    """points all over a surface, about `gap` apart, with their normals and where they are"""
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; ar = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2; n = np.maximum(1, rng.poisson(ar / gap ** 2 * 1.4)); i = np.repeat(np.arange(len(T)), n)
    w = rng.dirichlet([1, 1, 1], len(i)); return (P[T[i]] * w[..., None]).sum(1), unit((N[T[i]] * w[..., None]).sum(1)), i, w


class Skin:
    """how far something is from a surface, and which way is out"""
    def __init__(s, P, N, T, gap, rng): s.p, s.n, _, _ = sample(P, N, T, gap, rng); s.t = cKDTree(s.p)
    def __call__(s, x): d, i = s.t.query(x, workers=4); return ((x - s.p[i]) * s.n[i]).sum(1), s.n[i], d


class Head:
    def __init__(s, P, N, T, frame, at, rng, uv=None, weights=None, cloth=None, over=None):
        s.P, s.N, s.T, s.R, s.at, s.rng, s.uv, s.w = P, N, T, frame, at, rng, uv, weights
        s.skin = Skin(P, N, T, .0022, rng); s.cloth, s.over = cloth, over; s.parts = []; s.flat = set()
    loc = lambda s, x: (x - s.at) @ s.R
    wld = lambda s, q: q @ s.R.T + s.at
    vec = lambda s, v: np.asarray(v, float) @ s.R.T
    def polar(s, x): q = s.loc(x) - CEN; r = np.linalg.norm(q, axis=1); return np.degrees(np.arctan2(np.abs(q[:, 0]), q[:, 2])), np.degrees(np.arcsin(np.clip(q[:, 1] / r, -1, 1))), np.sign(q[:, 0]) + (q[:, 0] == 0)

    def roots(s, n, density, spread=.6):
        """n points where density(local, uv) allows, none too close to another"""
        x, nn, i, w = sample(s.P, s.N, s.T, .0011, s.rng); u = (s.uv[s.T[i]] * w[..., None]).sum(1); d = np.clip(density(x, u), 0, 1); k = s.rng.random(len(x)) < d; x, nn, i, w, d = x[k], nn[k], i[k], w[k], d[k]
        if not len(x): return x, nn, i, w, d
        o = s.rng.permutation(len(x)); area = len(x) * .0011 ** 2 / 1.4; r = spread * (area / max(n, 1)) ** .5; t = cKDTree(x); free = np.ones(len(x), bool); out = []
        for a in o:
            if not free[a]: continue
            out.append(a); free[t.query_ball_point(x[a], r)] = False
            if len(out) >= n: break
        out = np.array(out); return x[out], nn[out], i[out], w[out], d[out]

    def run(s, x, n, L, field, segs, lift, grav=.3, follow=.5, stiff=None, cling=.9, body=None):
        """one path per root: X (paths, points, 3) and the direction out of the head there"""
        ds = (L / segs)[:, None]; D = unit(field(x, n, 0.) + n * .5); X, NN = [x], [n]; q = x + n * .0006
        for k in range(1, segs + 1):
            h = k / segs; sd, sn, dist = s.skin(q); F = field(q, sn, h); near = st(.05, .012, sd)[:, None]; F = F - sn * (F * sn).sum(1, keepdims=True) * near; D = unit(D * (1 - follow) + unit(F) * follow + np.array([0, -1., 0]) * grav * (.35 + h)); q2 = q + D * ds
            sd, sn, dist = s.skin(q2); want = lift * st(0, .22, h) * (1 if np.isscalar(lift) else 1); push = np.maximum(want - sd, 0) * (dist < .06); pull = np.maximum(sd - want, 0) * (dist < .035) * cling * st(1.1, .3, h); q2 = q2 + sn * (push - np.minimum(pull, ds[:, 0] * .6))[:, None]
            if s.cloth is not None:
                sd, cn, dist = s.cloth(q2); q2 = q2 + cn * (np.maximum(.006 + lift * .5 - sd, 0) * (dist < .05) * (sd > -.05))[:, None]
            if s.over is not None:   # stays under a scarf
                sd, cn, dist = s.over(q2); q2 = q2 - cn * (np.maximum(sd + .004, 0) * (dist < .03))[:, None]
            v = q2 - q; q2 = q + unit(v) * ds; D = unit(D * .4 + unit(v) * .6); q = q2; X.append(q); _, sn, _ = s.skin(q); r = unit((s.loc(q) - CEN) * [1, .2, 1]) @ s.R.T; k_ = st(.03, .09, np.linalg.norm(q - x, axis=1))[:, None]; NN.append(unit(sn * (1 - k_ * .7) + r * k_ * .7) if body is None else unit(sn * (1 - st(.0, .022, np.linalg.norm(q - x, axis=1))[:, None]) + body(q) * (st(.0, .022, np.linalg.norm(q - x, axis=1))[:, None] + .15)))
        return np.stack(X, 1), np.stack(NN, 1)

    def strips(s, name, X, NN, width, kind, shade, tone, roll=.3, taper=.3, src=None, keep=None):
        """paths become strips; `shade` darkens a whole lock, `tone` is its own hue"""
        n, m = X.shape[:2]; h = np.linspace(0, 1, m); al = unit(np.gradient(X, axis=1)); side = unit(np.cross(al, NN)); a = s.rng.normal(0, roll, (n, 1, 1)); side = unit(side * np.cos(a) + NN * np.sin(a)); w = (np.asarray(width) * np.ones(n))[:, None] * (1 - taper * h ** 2)
        P = np.stack([X - side * w[..., None] / 2, X + side * w[..., None] / 2], 2); N = np.stack([unit(NN - side * .45), unit(NN + side * .45)], 2); col = np.asarray(kind); flip = s.rng.random(n) < .5
        u0, u1 = (col + .03) / 8, (col + .97) / 8; u0, u1 = np.where(flip, u1, u0), np.where(flip, u0, u1); UV = np.zeros((n, m, 2, 2)); UV[:, :, 0, 0] = u0[:, None]; UV[:, :, 1, 0] = u1[:, None]; UV[..., 1] = (.004 + h * .99)[None, :, None]
        C = np.zeros((n, m, 2, 3)); C[..., 0] = np.clip(np.asarray(shade)[:, None] * (.5 + .5 * st(0, .28, h))[None], 0, 1)[..., None]; C[..., 1] = np.asarray(tone)[:, None, None]; C[..., 2] = h[None, :, None]
        b = np.arange(n * m * 2).reshape(n, m, 2); q = np.stack([b[:, :-1, 0], b[:, :-1, 1], b[:, 1:, 1], b[:, 1:, 0]], -1).reshape(n, -1, 4); T = np.stack([q[..., [0, 1, 2]], q[..., [0, 2, 3]]], 2).reshape(n, -1, 3)
        s.parts.append(dict(name=name, P=P, N=N, UV=UV, C=C, T=T, src=src, n=n, m=m)); return s.parts[-1]

    def locks(s, name, n, density, length, field, segs=12, lift=(.002, .012), per=5, spread=.006, width=.009, kinds=(1, 1, 2, 3, 3, 4), curl=(0., 3.), grav=.3, follow=.5, close=.55, shade=(.6, 1.), cling=.9, roll=.3, taper=.3, thin=None, body=None):
        """n locks of `per` strips each; the strips of one lock run together towards its tip and share its curl"""
        R = s.rng; x, nn, i, w, d = s.roots(n, density); n = len(x); L = (length(x) if callable(length) else np.full(n, length)) * R.uniform(.78, 1.12, n) * (.45 + .55 * d); lv = R.random(n); X, NN = s.run(x, nn, L, field, segs, lift[0] + (lift[1] - lift[0]) * lv, grav, follow, cling=cling, body=body)
        h = np.linspace(0, 1, segs + 1)[None, :, None]; al = unit(np.gradient(X, axis=1)); side = unit(np.cross(al, NN)); arc = (h * L[:, None, None]); ph = R.uniform(0, 6.28, (n, 1, 1)); f = curl[1] * R.uniform(.75, 1.3, (n, 1, 1)); A = curl[0] * R.uniform(.6, 1.3, (n, 1, 1)) * st(0, .35, h)
        X = X + A * (side * np.sin(6.283 * f * arc / .1 + ph) + NN * .6 * (1 + np.cos(6.283 * f * arc / .1 + ph)))
        lock_ = R.normal(0, 1, n)
        for k in range(per):
            a, r = R.uniform(0, 6.28, (n, 1, 1)), spread * R.uniform(.2, 1, (n, 1, 1)) ** .5; oS, oN = np.cos(a) * r, np.abs(np.sin(a)) * r * .5; go = 1 - close * h * R.uniform(.7, 1.2, (n, 1, 1)); Y = X + side * oS * go + NN * oN * go + (side * R.normal(0, .5, (n, 1, 1)) + NN * R.normal(.2, .4, (n, 1, 1))) * .0035 * h ** 2
            ln = R.uniform(.72, 1., n)[:, None]; hh = np.linspace(0, 1, segs + 1)[None] * ln * segs; i0 = np.minimum(hh.astype(int), segs - 1); fr = (hh - i0)[..., None]; ix = np.arange(n)[:, None]; Y = Y[ix, i0] * (1 - fr) + Y[ix, i0 + 1] * fr; M = unit(NN[ix, i0] * (1 - fr) + NN[ix, i0 + 1] * fr)
            kd = R.choice(kinds, n); near = st(.25, .95, d); kd = np.where((near < .5) & np.isin(kd, (1, 2, 3)), 4, kd); s.strips(name, Y, M, width * R.uniform(.75, 1.25, n) * (.45 + .55 * near), kd, np.clip((shade[0] + (shade[1] - shade[0]) * lv) * R.normal(1, .06, n) * (1 - .08 * (k == 0)), .1, 1), np.clip(.5 + .075 * lock_ + .05 * R.normal(0, 1, n), 0, 1), roll, taper, src=(i, w))

    def mat(s, name, n, density, length, field, segs=5, width=.013, lift=.0014, shade=.5, grav=.1, kind=0):
        """what lies flat on the skin and closes every gap"""
        x, nn, i, w, d = s.roots(n, density, .5); n = len(x); L = (length(x) if callable(length) else np.full(n, length)) * s.rng.uniform(.8, 1.15, n) * (.5 + .5 * d); X, NN = s.run(x, nn, L, field, segs, lift, grav, .8, cling=1.)
        s.flat.add(name); s.strips(name, X, NN, width * (.6 + .4 * d), np.full(n, kind), np.full(n, shade) * s.rng.normal(1, .08, n), np.clip(s.rng.normal(.5, .12, n), 0, 1), .08, .35, src=(i, w))

    def mesh(s, name, W, morphs=None, bones=None):
        """everything of that name in one piece, shuffled so that any first part of it is an even, thinner head of hair"""
        ps = [p for p in s.parts if p['name'] == name]
        if not ps: return None
        P, N, UV, C, T, WW, M, o = [], [], [], [], [], [], {k: [] for k in morphs or {}}, 0; strips_ = []
        for p in ps:
            k = p['n'] * p['m'] * 2; P.append(p['P'].reshape(-1, 3)); N.append(p['N'].reshape(-1, 3)); UV.append(p['UV'].reshape(-1, 2)); C.append(p['C'].reshape(-1, 3)); i, w = p['src']; root = np.repeat(np.arange(p['n']), p['m'] * 2)
            if bones is None: WW.append((W[s.T[i]] * w[..., None]).sum(1)[root])
            else: WW.append(bones(P[-1]))
            for g in M: M[g].append(((morphs[g][s.T[i]] * w[..., None]).sum(1))[root])
            strips_ += [t + o for t in p['T']]; o += k
        first = len(ps[0]['T']) if name in s.flat else 0; order = np.r_[np.arange(first), first + s.rng.permutation(len(strips_) - first)]   # the mat always comes first
        e = dict(name=name, P=np.concatenate(P), N=np.concatenate(N), UV=np.concatenate(UV), C=np.concatenate(C), T=np.concatenate([strips_[a] for a in order]), W=np.concatenate(WW)); e['mat'] = int(sum(len(strips_[a]) for a in order[:first]))
        if M: e['morphs'] = {g: np.concatenate(v) for g, v in M.items()}
        return e
