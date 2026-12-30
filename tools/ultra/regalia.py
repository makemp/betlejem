"""What is worn on the head and round the waist, and cloth put right where the simulation leaves it rough."""
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
import human as H
from human import BI, BONES, nrm
from ultra.groom import unit, st

TAU = 2 * np.pi


# ---- cloth
def welded(P, T):
    _, i, k = np.unique(np.round(P, 6), axis=0, return_index=True, return_inverse=True); return i, k.reshape(-1)


def finer(e, times=1, smooth=2, keep=.0):
    """every triangle becomes four, and the corners are rounded off; seams in the picture stay closed"""
    for _ in range(times):
        P, T = e['P'], e['T']; E = np.sort(np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]], 1); u, k = np.unique(E, axis=0, return_inverse=True); k = k.reshape(-1); m, n = len(T), len(P); a, b, c = k[:m] + n, k[m:2 * m] + n, k[2 * m:] + n
        for q in ('P', 'uv', 'w', 'edge', 'chart'):
            if e.get(q) is not None: v = np.asarray(e[q], float); e[q] = np.concatenate([v, (v[u[:, 0]] + v[u[:, 1]]) / 2])
        e['T'] = np.concatenate([np.stack(x, 1) for x in ((T[:, 0], a, c), (a, T[:, 1], b), (c, b, T[:, 2]), (a, b, c))])
    return smoothed(e, smooth)


def smoothed(e, times, amount=None, k1=.5, k2=-.53):
    """rounds without shrinking; edges only along themselves"""
    first, w = welded(e['P'], e['T']); T = w[e['T']]; n = len(first); X = e['P'][first].copy(); E = np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]; s = np.sort(E, 1); u, c = np.unique(s, axis=0, return_counts=True); rim = u[c == 1]; on = np.zeros(n, bool); on[rim] = True; use = u[(~on[u[:, 0]] & ~on[u[:, 1]])]; mix = u[on[u[:, 0]] ^ on[u[:, 1]]]
    ri, rj = [use[:, 0], use[:, 1], rim[:, 0], rim[:, 1]], [use[:, 1], use[:, 0], rim[:, 1], rim[:, 0]]; m = on[mix[:, 0]]; ri.append(np.where(m, mix[:, 1], mix[:, 0])); rj.append(np.where(m, mix[:, 0], mix[:, 1])); i, j = np.concatenate(ri), np.concatenate(rj); A = sp.csr_matrix((np.ones(len(i)), (i, j)), (n, n)); d = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]; am = 1. if amount is None else amount[first][:, None]
    for _ in range(times):
        for k in (k1, k2): X = X + (A @ X / d - X) * k * am
    e['P'] = X[w]; return e


def grain(e, waist, mode):
    """the threads of a skirt spread over a lap: they run forward over the knees and then down"""
    c, ax = waist; P, T = e['P'], e['T']; ch = e.get('chart'); cen = P[T].mean(1); low = ((cen - c) @ ax < 0) & ((ch[T] == 0).all(1) if ch is not None else True)
    if low.sum() < 100: return e
    old = e['uv']; q = T[~low]; a, b = P[q[:, 1]] - P[q[:, 0]], P[q[:, 2]] - P[q[:, 0]]; scale = np.median(np.linalg.norm(old[q[:, 1]] - old[q[:, 0]], axis=1) / np.maximum(np.linalg.norm(a, axis=1), 1e-6)); t = T[low]; ids, k = np.unique(t, return_inverse=True); k = k.reshape(-1, 3); X = P[ids]
    x0, x1, x2 = X[k[:, 0]], X[k[:, 1]], X[k[:, 2]]; n = np.cross(x1 - x0, x2 - x0); ar = np.linalg.norm(n, axis=1); n = n / np.maximum(ar, 1e-12)[:, None]; g = [np.cross(n, e_) / np.maximum(ar, 1e-12)[:, None] for e_ in (x2 - x1, x0 - x2, x1 - x0)]
    D = np.array([0, -1., .45 if mode == 'sit' else .30]); D = unit(D - n * (n @ D)[:, None]); m, N = len(k), len(ids); w = np.sqrt(np.maximum(ar, 1e-12)); r = np.arange(m * 3); G = sp.csr_matrix((np.concatenate([(g_ * w[:, None]).ravel() for g_ in g]), (np.tile(r, 3), np.concatenate([np.repeat(k[:, i], 3) for i in range(3)]))), (m * 3, N)); L = G.T @ G + sp.eye(N) * 1e-7
    uv = np.stack([spsolve(L.tocsc(), G.T @ (f * scale * w[:, None]).ravel()) for f in (np.cross(n, D), -D)], 1); o = len(P)
    for q_ in ('P', 'w', 'edge', 'chart'):
        if e.get(q_) is not None: e[q_] = np.concatenate([e[q_], e[q_][ids]])
    e['uv'] = np.concatenate([old, uv]); T = T.copy(); T[low] = k + o; e['T'] = T; return e


def under(e, pts, r=.050, gap=.013):
    """cloth gives way under a hand that rests on it"""
    P = e['P']; t = cKDTree(pts[:, [0, 2]]); d, i = t.query(P[:, [0, 2]], k=12); near = d[:, 0] < r * 2; low = pts[:, 1][i]; w = np.exp(-(d / .012) ** 2) + 1e-9; y = np.min(np.where(d < .02, low, 9.), 1); y2 = (low * w).sum(1) / w.sum(1); goal = np.minimum(y, y2) - gap - .012 * 0; k = st(r * 2, .012, d[:, 0]); drop = np.where(near, np.clip(P[:, 1] - goal, 0, .11), 0) * k * (P[:, 1] - goal > 0); up = drop > 0
    e['P'] = P - np.c_[0 * drop, drop, 0 * drop]; am = st(r * 3.2, r * 1.2, d[:, 0]) * (np.abs(P[:, 1] - y2) < .14); return smoothed(e, 6, am, .5, -.2), int(up.sum())


def around(e, lo, hi, top, gap=.014):
    """a skirt hangs around the seat instead of letting its corners through. lo, hi: the seat's corners in x and z"""
    P = e['P']; first, w = welded(P, e['T']); X = P[first]; c = (np.array(lo) + hi) / 2; h = (np.array(hi) - lo) / 2 + gap; q = X[:, [0, 2]] - c; out = h - np.abs(q); inside = (out > 0).all(1) & (X[:, 1] < top + gap) & (X[:, 1] > top - .11)
    D = np.zeros_like(X); up = top + gap - X[:, 1]; side = out.min(1); ax = out.argmin(1); over = inside & (up < side); aside = inside & ~over; D[over, 1] = up[over]; i = np.flatnonzero(aside); D[i, ax[i] * 2] = np.sign(q[i, ax[i]]) * side[i]
    E = np.r_[w[e['T']][:, [0, 1]], w[e['T']][:, [1, 2]], w[e['T']][:, [2, 0]]]; n = len(first); A = sp.csr_matrix((np.ones(len(E) * 2), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (n, n)); A.data[:] = 1; d = np.maximum(np.asarray(A.sum(1)), 1); S = D.copy()
    for _ in range(30): S = A @ S / d; S[inside] = D[inside]
    for _ in range(3): S = S * .4 + (A @ S / d) * .6
    e['P'] = (X + S)[w]; return int(inside.sum())


# ---- rings
def radius(pts, c, ax, f, hh, n, pct, reach, wide=.16, soft=3):
    s = np.cross(ax, f); q = pts - c; q = q[np.abs(q @ ax) < hh]; an = np.arctan2(q @ s, q @ f); rr = np.hypot(q @ s, q @ f); m = rr < reach; an, rr = an[m], rr[m]; t = np.linspace(-np.pi, np.pi, n, endpoint=False); R = np.full(n, np.nan)
    for i, x in enumerate(t): d = np.abs((an - x + np.pi) % TAU - np.pi); w = d < wide; R[i] = np.percentile(rr[w], pct) if w.any() else np.nan
    R = np.where(np.isnan(R), np.nanmean(R), R); k = np.exp(-(np.fft.fftfreq(n, 1 / n) * soft / 28.) ** 2); return t, np.real(np.fft.ifft(np.fft.fft(R) * k))


def tube(C, nrm_, bi, prof, closed=True):
    """C: points along; prof (points, m, 2): outwards and along bi"""
    n, m = prof.shape[:2]; X = C[:, None] + nrm_[:, None] * prof[..., :1] + bi[:, None] * prof[..., 1:]; i, j = np.meshgrid(np.arange(n if closed else n - 1), np.arange(m), indexing='ij'); a, b, c, d = i * m + j, i * m + (j + 1) % m, (i + 1) % n * m + (j + 1) % m, (i + 1) % n * m + j; T = np.stack([np.stack([a, b, c], -1), np.stack([a, c, d], -1)], 2).reshape(-1, 3); X = X.reshape(-1, 3)
    p = X[T]; vol = np.einsum('ij,ij->i', p[:, 0] - X.mean(0), np.cross(p[:, 1], p[:, 2])).sum(); mid = np.repeat(C, m, 0); fn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); out = ((p.mean(1) - mid[T].mean(1)) * fn).sum(); return X, T if out > 0 else T[:, ::-1]


def part(name, items, w):
    P, T, U, o = [], [], [], 0
    for x, t, u in items: P.append(x); T.append(t + o); U.append(u); o += len(x)
    P, T, U = np.concatenate(P), np.concatenate(T), np.concatenate(U); _, k = welded(P, T); n = np.zeros((k.max() + 1, 3)); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for i in range(3): np.add.at(n, k[T[:, i]], fn)
    return dict(name=name, P=P, N=unit(n)[k], uv=U, T=T, w=np.tile(w, (len(P), 1)) if w.ndim == 1 else w)


def frame_on(Gh, at, y, tilt, roll=0.):
    c = at + Gh @ np.array([0, y, 0.]); ax = Gh @ (H.euler(tilt, 0, roll) @ np.array([0, 1., 0])); f = Gh @ np.array([0, 0, 1.]); return c, ax, nrm(f - ax * (f @ ax))


def rope(c, ax, f, t, R, r, w, twist, strands=2, m=12, off=0., rise=0., bump=.15):
    d = f * np.cos(t)[:, None] + np.cross(ax, f) * np.sin(t)[:, None]; a = np.linspace(0, TAU, m, endpoint=False); s = t * np.mean(R); k = 1 + bump * np.cos(strands * (a[None] - s[:, None] * twist)); C = c + d * (R + off + r)[:, None] + ax * np.broadcast_to(rise, t.shape)[:, None]; prof = np.stack([np.cos(a)[None] * r * k, np.sin(a)[None] * w * k], -1); X, T = tube(C, d, np.tile(ax, (len(t), 1)), prof); return X, T, np.stack([np.repeat(s, m), np.tile(a, len(t)) * r], 1)


def headcord(S, Gh, at, pts, w):
    B = S['band']; c, ax, f = frame_on(Gh, at, B.get('y', .125), B.get('tilt', -14)); q = pts[np.linalg.norm(pts - c, axis=1) < .2]; t, R = radius(q, c, ax, f, .02, 220, 88, .17); r = B.get('r', .008) * .74; return [part('band', [rope(c, ax, f, t, R, r, r, 95., rise=-.0060, off=-.001), rope(c, ax, f, t, R, r, r, 95., rise=.0066, off=-.0022)], w)]


def crown(S, Gh, at, pts, w):
    B = S['crown']; c, ax, f = frame_on(Gh, at, B.get('y', .135), B.get('tilt', -8)); q = pts[np.linalg.norm(pts - c, axis=1) < .2]; pk, hb, ht = B.get('peaks', 8), .034, B.get('h', .075); n = pk * 30; t, R = radius(q, c, ax, f, .02, n, 88, .17, soft=5); s = np.cross(ax, f); d = f * np.cos(t)[:, None] + s * np.sin(t)[:, None]; ph = (t / TAU * pk) % 1; z = 1 - np.abs(2 * ph - 1); R = R + .006
    if B.get('sharp'): top = hb + .004 + (ht - hb) * (z ** 2.1 + .20 * np.exp(-((z - .12) / .10) ** 2))
    else: top = hb + .004 + (ht - hb) * (st(.38, .72, z) * .52 + st(.70, 1., z) ** .8 * .48 + .10 * np.exp(-((z - .52) / .10) ** 2))      # like a lily
    m = 13; v = np.linspace(0, 1, m); out = lambda h: .10 * np.maximum(h - hb, 0) + .0010 * np.cos(np.clip(h / hb, 0, 1) * TAU * 2) * 0; items = []; th = .0021; hh = v[None] * top[:, None]; body = R[:, None] + out(hh); groove = -.0007 * (np.abs(hh - hb * .16) < .0011) - .0007 * (np.abs(hh - hb * .84) < .0011); rows = np.concatenate([np.stack([body + th + groove, hh], -1), np.stack([body, hh], -1)[:, ::-1]], 1)
    X = c + d[:, None] * rows[..., :1] + ax * rows[..., 1:]; k = rows.shape[1]; i, j = np.meshgrid(np.arange(n), np.arange(k), indexing='ij'); g = lambda a, b: (a % n) * k + b % k; T = np.stack([np.stack([g(i, j), g(i + 1, j), g(i + 1, j + 1)], -1), np.stack([g(i, j), g(i + 1, j + 1), g(i, j + 1)], -1)], 2).reshape(-1, 3); X = X.reshape(-1, 3); fn = np.cross(X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]]); outw = X[T].mean(1) - c; T = T if (np.abs(1) * (fn * np.repeat(d, k * 2, 0))[(j.ravel().repeat(2) < m - 1)].sum()) > 0 else T[:, ::-1]; items.append((X, T, np.stack([np.repeat(t * .1, k), rows[..., 1].ravel()], 1)))
    for y, r in ((.0015, .0026), (hb, .0024)): items.append(rope(c + ax * y, ax, f, t, R, r, r, 420., 2, 8, off=-.0012 + (.0 if y < .01 else .0)))
    gems = []; ball = lambda p, r, e1, e2, e3, sq=(1, 1, 1), na=16, nb=8, half=False: _ball(p, r, e1, e2, e3, sq, na, nb, half); peak = [i for i in range(n) if z[i] >= z[(i + 1) % n] and z[i] > z[i - 1]]; col = lambda x, h: (x[0], x[1], np.tile([h, 0.], (len(x[0]), 1)))
    for i in peak: p = c + d[i] * (R[i] + out(top[i]) + th * .5) + ax * (top[i] + .0022); items.append(ball(p, .0040, d[i], ax, np.cross(d[i], ax)))
    for a in range(pk * 2):
        x = (a / (pk * 2) * TAU + (TAU / pk / 2)) % TAU - np.pi; i = int(round((x + np.pi) / TAU * n)) % n; e2 = np.cross(ax, d[i]); big = a % 2 == 0; rr = .0082 if big else .0046; p = c + d[i] * (R[i] + th) + ax * hb * .5; a_ = np.linspace(0, TAU, 28, endpoint=False); C = p + (e2 * np.cos(a_)[:, None] * 1. + ax * np.sin(a_)[:, None] * (1.18 if big else 1)) * rr; rd = unit(C - p); b = np.linspace(0, TAU, 7, endpoint=False); items.append((*tube(C, rd, np.tile(d[i], (28, 1)), np.tile(np.stack([np.cos(b) * .0013, np.sin(b) * .0020], -1), (28, 1, 1))), np.zeros((28 * 7, 2)))); gems.append(col(ball(p, rr, e2, ax, d[i], (1, 1.18 if big else 1, .72), 20, 7, True), (.1, .5, .9)[(a // 2) % 3] if big else 1.5))
    return [part('crown', items, w), part('jewel', gems, w)]


def _ball(p, r, e1, e2, e3, sq, na, nb, half):
    a = np.linspace(0, TAU, na, endpoint=False); b = np.linspace(0 if not half else 0, np.pi if not half else np.pi / 2, nb + 1); X = np.concatenate([p + r * (np.sin(y) * (np.cos(a)[:, None] * e1 * sq[0] + np.sin(a)[:, None] * e2 * sq[1]) + np.cos(y) * e3 * sq[2]) for y in b]); T = []
    for i in range(nb):
        for j in range(na): q = [i * na + j, (i + 1) * na + j, (i + 1) * na + (j + 1) % na, i * na + (j + 1) % na]; T += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
    T = np.array(T); fn = np.cross(X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]]); T = T if (fn * (X[T].mean(1) - p)).sum() > 0 else T[:, ::-1]; return X, T, np.zeros((len(X), 2))


def turban(S, Gh, at, pts, w, rng):
    """long cloth wound round and round, crossing over the brow, with a brooch where it crosses"""
    items = []; q = pts[np.linalg.norm(pts - (at + Gh @ [0, .12, 0]), axis=1) < .2]; n, m = 150, 22; a = np.linspace(0, TAU, m, endpoint=False)
    # height, tilt back, tilt to the side, how far out, thickness, width
    for i, (y, tl, ro, off, r, wd) in enumerate([(.098, -13, 6, .000, .012, .021), (.110, -10, -9, .006, .014, .022), (.124, -14, 11, .009, .016, .023), (.139, -9, -13, .010, .016, .023), (.152, -14, 13, .005, .016, .023), (.165, -10, -11, -.004, .017, .022), (.178, -13, 8, -.018, .018, .021)]):
        c, ax, f = frame_on(Gh, at, y, tl, ro); t, R = radius(q, c, ax, f, .022, n, 88, .17, soft=7); R = np.maximum(R, R.mean() * .90); d = f * np.cos(t)[:, None] + np.cross(ax, f) * np.sin(t)[:, None]; p1, p2, p3 = rng.uniform(0, 6.28, 3)
        # pleats run along the roll and turn slowly with it
        fold = .0024 * np.cos(5 * a[None] + 1.7 * np.sin(t + p1)[:, None] + p2) + .0015 * np.cos(9 * a[None] - 2.2 * np.sin(2 * t + p3)[:, None] + p1) + .0010 * np.sin(t * 7 + p2)[:, None] * np.cos(3 * a[None] + p3); fold = np.maximum(fold, -.0026); W = wd * (1 + .10 * np.sin(2 * t + p3))[:, None]; prof = np.stack([np.cos(a)[None] * (r + fold), np.sin(a)[None] * (W + fold)], -1); C = c + d * (R + off + r * .4)[:, None] + ax * (.003 * np.sin(2 * t + p1))[:, None]
        X, T = tube(C, d, np.tile(ax, (n, 1)), prof); items.append((X, T, np.stack([np.repeat(t * R.mean(), m), np.tile(a * wd, n)], 1)))
    c, ax, f = frame_on(Gh, at, .150, -11); s = np.cross(ax, f); k, l = 72, 22; th = np.linspace(0, TAU, k, endpoint=False); rr = np.linspace(0, 1, l); r_ = .092 * rr[:, None]; hgt = .066 * np.sqrt(np.maximum(1 - rr[:, None] ** 2 * .93, 0)) + .0030 * np.cos(9 * th[None] + 5 * rr[:, None]) * st(.05, .4, rr)[:, None]; X = (c + (f * np.cos(th)[None, :, None] + s * np.sin(th)[None, :, None]) * r_[..., None] + ax * hgt[..., None]).reshape(-1, 3); T = np.array([v for i in range(l - 1) for j in range(k) for v in ((i * k + j, (i + 1) * k + j, (i + 1) * k + (j + 1) % k), (i * k + j, (i + 1) * k + (j + 1) % k, i * k + (j + 1) % k))]); fn = np.cross(X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]]); T = T if (fn @ ax).sum() > 0 else T[:, ::-1]; items.append((X, T, ((X - c) @ np.stack([s, f], 1))))
    # the brooch
    al = np.concatenate([x[0] for x in items]); fw = Gh @ np.array([0, 0, 1.]); up = Gh @ np.array([0, 1., 0]); side = np.cross(up, fw); b = at + up * .136; near = al[np.hypot((al - b) @ side, (al - b) @ up) < .012]; p = b + fw * (((near - b) @ fw).max() + .001); gold, gems = [], []; a_ = np.linspace(0, TAU, 48, endpoint=False)
    for rad, thick in ((.0165, .0021), (.0105, .0016)): C = p + (side * np.cos(a_)[:, None] + up * np.sin(a_)[:, None] * 1.2) * rad; rd = unit(C - p); bb = np.linspace(0, TAU, 8, endpoint=False); gold.append((*tube(C, rd, np.tile(fw, (48, 1)), np.tile(np.stack([np.cos(bb) * thick, np.sin(bb) * thick], -1), (48, 1, 1))), np.zeros((48 * 8, 2))))
    gold.append(_ball(p - fw * .001, .0165, side, up, fw, (1, 1.2, .12), 28, 5, True)); g = _ball(p, .0098, side, up, fw, (1, 1.2, .8), 24, 8, True); gems.append((g[0], g[1], np.tile([.1, 0.], (len(g[0]), 1))))
    for i in range(12): x = i / 12 * TAU; g = _ball(p + (side * np.cos(x) + up * np.sin(x) * 1.2) * .0136, .0023, side, up, fw, (1, 1, 1), 10, 5, False); gems.append((g[0], g[1], np.tile([1.5, 0.], (len(g[0]), 1))))
    return [part('turban', items, w), part('crown', gold, w), part('jewel', gems, w)]


# ---- round the waist
def belt(S, robe, waist, body, kind, wb):
    """`kind`: rope, sash (knotted, with hanging ends) or strap; the cloth is drawn in underneath"""
    from ultra.groom import Skin
    c, ax = waist; f = np.array([0, 0, 1.]); f = nrm(f - ax * (f @ ax)); P, N = robe['P'], H.tri_normals(robe['P'], robe['T']); ch = robe.get('chart'); own = ch == 0 if ch is not None else np.ones(len(P), bool); mode = S['robe'].get('mode', 'stand'); n = 160; s = np.cross(ax, f)
    tb, Rb = radius(body, c, ax, f, .03, n, 95, .32, .2, 4)
    if mode == 'stand': t, R = radius(P[own], c, ax, f, .014, n, 60, .34, .12, 4); R = np.minimum(R, Rb + .045)
    else: t, R = tb, Rb + .016
    q = P - c; h = q @ ax; an = np.arctan2(q @ s, q @ f); rr = np.hypot(q @ s, q @ f); lim = np.interp(an, np.r_[t, t[0] + TAU], np.r_[R, R[0]]); hw = S['robe'].get('belt_w', .022); m = own & (np.abs(h) < hw * 3) & (rr > lim - .003) & (rr < lim + .12); k = st(hw * 3, hw * .9, np.abs(h)) * st(.12, .05, rr - lim); new = rr + (lim - .004 - rr) * k; robe['P'] = P + np.where(m, new - rr, 0)[:, None] * unit(q - np.outer(h, ax)); P = robe['P']; d = f * np.cos(t)[:, None] + s * np.sin(t)[:, None]; items = []; m = 20; a = np.linspace(0, TAU, m, endpoint=False)
    if kind == 'rope':
        for rise, r in ((-.0066, .0068), (.0066, .0068)): items.append(rope(c, ax, f, t, R, r, r, 110., 3, 14, off=-.002, rise=rise + .002 * np.sin(t * 2)))
    else:
        th = .0032 if kind == 'strap' else .0055; prof = np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .45 * th, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .6 * hw], -1)[None].repeat(n, 0)
        if kind == 'sash': prof[..., 0] += (.0022 * np.cos(np.sin(a) * 9 + 1.3 * np.sin(t * 2)[:, None] + 1) + .0014 * np.cos(np.sin(a) * 17 + 2 * np.sin(t * 3 + 1)[:, None])) * (np.cos(a) > 0); prof[..., 1] *= 1 + .10 * np.sin(t * 3 + 1)[:, None]
        X, T = tube(c + d * (R + th * .7)[:, None] + ax * (.003 * np.sin(t + 1))[:, None], d, np.tile(ax, (n, 1)), prof); items.append((X, T, np.stack([np.repeat(t * R.mean(), m), np.tile(np.sin(a) * hw, n)], 1)))
    if kind != 'plate':     # a knot a little to the side, and the ends hanging from it over the folds
        x = .20; i = int((x + np.pi) / TAU * n); e2 = np.cross(ax, d[i]); kr = {'rope': .0135, 'sash': .021, 'strap': .013}[kind]; k0 = c + d[i] * (R[i] + kr * .75); lay = Skin(P, H.tri_normals(P, robe['T']), robe['T'], .006, np.random.default_rng(3)); aa = np.linspace(0, TAU, 40, endpoint=False)
        C = k0 + (e2 * np.cos(aa)[:, None] * .55 + ax * np.sin(aa)[:, None] * .8 + d[i] * np.sin(2 * aa)[:, None] * .3) * kr; rd = unit(C - k0); bn = unit(np.cross(np.roll(C, -1, 0) - np.roll(C, 1, 0), rd)); b = np.linspace(0, TAU, 12, endpoint=False); rad = kr * .62; items.append((*tube(C, rd, bn, np.stack([np.cos(b) * rad, np.sin(b) * rad], -1)[None].repeat(40, 0) * (1 + .08 * np.cos(5 * b)[None, :, None])), np.stack([np.repeat(aa * kr, 12), np.tile(b * rad, 40)], 1)))
        for sg, L in ((1, .34), (-1, .28)):
            if mode != 'stand': L *= .55
            L *= 1.25 if kind == 'rope' else 1.; ns = 46; p = k0 + e2 * sg * kr * .3; v = unit(e2 * sg * .35 - ax); C, NN = [p], [d[i]]
            for _ in range(ns - 1):
                v = unit(v * .6 + np.array([e2[0] * sg * .02, -1., e2[2] * sg * .02]) * .4); p = p + v * L / ns; sd, nn, dist = lay(p[None]); p = p + nn[0] * max(.0065 - sd[0], 0) * (dist[0] < .08); v = unit(p - C[-1]); C.append(p); NN.append(unit(NN[-1] * .6 + nn[0] * .4 if dist[0] < .06 else NN[-1]))
            C, NN = np.array(C), np.array(NN); al = unit(np.gradient(C, axis=0)); NN = unit(NN - al * (NN * al).sum(1, keepdims=True)); bi = np.cross(al, NN); h = np.linspace(0, 1, ns); b = np.linspace(0, TAU, 14, endpoint=False)
            if kind == 'rope': k = 1 + .2 * np.cos(3 * (b[None] - (h * L)[:, None] * 110)); g = np.where(h > .84, 1.2 + 1.3 * st(.84, .90, h) * st(1.02, .95, h) + .5 * st(.9, 1, h), 1.)[:, None] * .0062; pr = np.stack([np.cos(b)[None] * g * k, np.sin(b)[None] * g * k], -1)
            else: wd = (hw * (.62 if kind == 'sash' else .55) * (.55 + .45 * st(0, .25, h)) * (1 + .12 * h))[:, None]; tk = .0028 if kind == 'strap' else .0036; pr = np.stack([np.sign(np.cos(b))[None] * np.abs(np.cos(b))[None] ** .5 * tk + (.0045 if kind == 'sash' else 0) * np.cos(np.sin(b)[None] * 4 + sg) * (1 - h)[:, None], np.sign(np.sin(b))[None] * np.abs(np.sin(b))[None] ** .7 * wd], -1)
            X, T = tube(C, NN, bi, pr, closed=False); items.append((X, T, np.stack([np.repeat(h * L, 14), np.tile(np.sin(b) * hw, ns)], 1)))
    e = part('belt', items, np.zeros(1)); dd, ii = cKDTree(P[own]).query(e['P'], k=6); ww = (robe['w'][own][ii] * (1 / (dd + .004))[..., None]).sum(1); e['w'] = ww / ww.sum(1, keepdims=True); return e


def swaddle(e, rng):
    """long bands wound round and round, each turn lying half over the one before, with a second set crossing the first"""
    P = e['P']; y0, y1 = P[:, 1].min(), P[:, 1].max(); n, m = 96, 210; t = np.linspace(-np.pi, np.pi, n, endpoint=False); ys = np.linspace(0, 1, m); cy = np.linspace(y0, y1, 40); C = np.array([np.r_[P[np.abs(P[:, 1] - y) < .02][:, [0, 2]].mean(0)] for y in cy]); C = np.stack([np.interp(ys, np.linspace(0, 1, 40), np.convolve(np.pad(C[:, i], 3, 'edge'), np.ones(7) / 7, 'valid')) for i in range(2)], 1); Y = y0 + (y1 - y0) * ys
    q = P[:, [0, 2]] - np.stack([np.interp(P[:, 1], Y, C[:, i]) for i in range(2)], 1); an, rr = np.arctan2(q[:, 0], q[:, 1]), np.hypot(q[:, 0], q[:, 1]); tr = cKDTree(np.c_[np.cos(an) * .12, np.sin(an) * .12, P[:, 1]]); TT, YY = np.meshgrid(t, Y); d, i = tr.query(np.c_[np.cos(TT.ravel()) * .12, np.sin(TT.ravel()) * .12, YY.ravel()], k=24); R = ((rr[i] * (1 / (d + .008) ** 2)).sum(1) / (1 / (d + .008) ** 2).sum(1)).reshape(m, n)
    from scipy.ndimage import gaussian_filter
    R = gaussian_filter(R, (4, 3), mode=('nearest', 'wrap')); u = TT / TAU; L = y1 - y0; lift = np.zeros_like(R); shade = np.ones_like(R); uv = np.zeros((m, n, 2)); W = .050
    for sgn, pitch, amp, ph in ((1, .040, .0030, .1), (-1, .085, .0034, .55)):
        k = (YY - y0) / pitch + sgn * u + ph + .06 * np.sin(TT * 2 + ph * 9); f = k - np.floor(k); own = np.floor(k); w = (np.sin(own * 12.9898 + ph) * 43758.5453) % 1; over = f if sgn > 0 else f; edge = np.clip(over / .10, 0, 1); step = amp * (1 - over * .85) * edge * (1 if sgn > 0 else (f < W / pitch)); wr = .0009 * np.sin(over * 22 + 3 * np.sin(TT * 2 + w * 6) + w * 9) * np.sin(np.pi * np.clip(over, 0, 1)); m_ = step + wr * (1 if sgn > 0 else (f < W / pitch))
        if sgn > 0: lift += m_; shade *= .55 + .45 * np.clip(over / .16, 0, 1); uv[..., 0], uv[..., 1] = u * .5, own * .37 + f * pitch
        else: on = f < W / pitch; lift += np.where(on, m_, 0); near = np.minimum(f, np.abs(f - W / pitch)); shade *= np.where(on, 1, .62 + .38 * np.clip(np.minimum(np.abs(f - W / pitch), 1 - f) / .10, 0, 1)); uv[..., 1] = np.where(on, own * .61 + f * pitch, uv[..., 1])
    end = st(0, .06, ys) * st(1.0, .985, ys); r = (R + lift) * (.35 + .65 * end ** .5)[:, None]; X = np.stack([C[:, None, 0] + np.sin(TT) * r, YY, C[:, None, 1] + np.cos(TT) * r], -1).reshape(-1, 3); g = lambda a, b: a * n + b % n; a, b = np.meshgrid(np.arange(m - 1), np.arange(n), indexing='ij'); T = np.concatenate([np.stack([g(a, b), g(a, b + 1), g(a + 1, b + 1)], -1).reshape(-1, 3), np.stack([g(a, b), g(a + 1, b + 1), g(a + 1, b)], -1).reshape(-1, 3)]); fn = np.cross(X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]]); c3 = np.stack([np.interp(X[T[:, 0], 1], Y, C[:, 0]), X[T[:, 0], 1], np.interp(X[T[:, 0], 1], Y, C[:, 1])], 1); T = T if (fn * (X[T].mean(1) - c3)).sum() > 0 else T[:, ::-1]
    dd, ii = cKDTree(P).query(X, k=4); w = (e['w'][ii] * (1 / (dd + .004))[..., None]).sum(1); return dict(name='robe', P=X, N=H.tri_normals(X, T), uv=uv.reshape(-1, 2), T=T, w=w / w.sum(1, keepdims=True), dark=shade.ravel())
