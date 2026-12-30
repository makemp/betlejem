"""One person for Ultra: skin, eyes, teeth, brows, hair and beard grown here, clothes from build_char.py (HD=1).
python3 people.py CLOTHDIR OUTDIR NAME..."""
import os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import numpy as np
from scipy.spatial import cKDTree
import human as H, weights
from human import BI, BONES, nrm
from cast import CAST
from ultra import atlas, regions as R
from ultra.faces import people
from ultra.groom import Head, Skin, unit, st, CEN
from ultra.hair import dress_hair
from ultra.shade import occlusion
from ultra import regalia as gear

dom = H.W.argmax(1); bodyF = H.GROUPS['body']; NV = max(c[0] for f in bodyF for c in f) + 1
tri = lambda F: np.array([[f[0], f[k], f[k + 1]] for f in F for k in range(1, len(f) - 1)])
EX = 'expression/units/{}/'


def build(name, cloth, out):
    t0 = time.time(); S = people(name, CAST[name]); z = np.load(f'{cloth}/{name}.npz', allow_pickle=True); V, J, P, G, PV = z['V'], z['J'], z['P'], z['G'], z['PV']; rng = np.random.default_rng(sum(map(ord, name))); j = lambda n: P[BI[n]]; Gh = G[BI['head']]; parts = []
    bodyT = tri([[c[0] for c in f] for f in bodyF]); bodyN = H.tri_normals(PV, bodyT); headed = H.W[:, [BI['head'], BI['neck_01']]].sum(1)
    clothes = [{'name': str(n), **{k: z[f'{i}_{k}'] for k in ('P', 'T', 'uv', 'w', 'edge', 'chart') if f'{i}_{k}' in z}} for i, n in enumerate(z['names'])]; worn = lambda *n: [c for c in clothes if c['name'] in n]

    # ---- what the face can do
    ex = EX.format(S.get('eth_expr', 'caucasian'))
    def move(ts):
        d = np.zeros_like(V)
        for t, w in ts: i, x = H.target(t); d[i] += x * .1 * w
        return (d @ Gh.T) * headed[:, None]
    MD = {'open': move([(ex + 'mouth-open', .75)]), 'blink': move([(ex + 'eye-left-closure', 1), (ex + 'eye-right-closure', 1)]),
          'smile': move([(ex + 'mouth-corner-puller', .75), (ex + 'eye-left-slit', .35), (ex + 'eye-right-slit', .35), ('cheek/l-cheek-trans-up', .35), ('cheek/r-cheek-trans-up', .35)]),
          'brow': move([(ex + 'eyebrows-left-up', .7), (ex + 'eyebrows-right-up', .7), (ex + 'eye-left-opened-up', .35), (ex + 'eye-right-opened-up', .35)])}

    # ---- skin that can be seen
    vis = np.zeros(NV, bool); hemY = S['robe'].get('hem', .06) if 'robe' in S else 9.; sit = S.get('robe', {}).get('mode', 'stand') == 'sit'; bare = not S.get('hide_feet', False)
    for n in BONES:
        m = dom[:NV] == BI[n]; b = n.split('_')[0]
        if b in ('head', 'neck', 'hand', *H.FINGERS): vis |= m
        elif b in ('foot', 'ball'): vis |= m & bare
        elif b == 'lowerarm': el, wr = j(n), j('hand' + n[-2:]); vis |= m & (((PV[:NV] - el) @ (wr - el)) / ((wr - el) @ (wr - el)) > S.get('robe', {}).get('sleeve_len', 1.) - .55)
        elif b == 'calf': vis |= m & (hemY > .2 or sit) & bare
        elif b == 'thigh' and hemY > .4: vis |= m & (PV[:NV, 1] < hemY + .14)
    vis |= np.linalg.norm(PV[:NV] - j('neck_01'), axis=1) < S.get('chest_r', .17)
    if 'swaddle' in S: vis = np.isin(dom[:NV], [BI['head'], BI['neck_01']])
    foot = np.isin(dom[:NV], [BI[b + s] for b in ('foot', 'ball') for s in ('_l', '_r')]); shin = np.isin(dom[:NV], [BI['calf_l'], BI['calf_r']])
    key, src, uv, tris, wrap = {}, [], [], [], []
    for k, fs in atlas.PIECES.items():
        if k.startswith('socket') and name == 'x': continue
        vt = atlas.to(k, H.BASE_VT)
        for i in fs:
            f = bodyF[i]; ix = [c[0] for c in f]
            if not vis[ix].any(): continue
            if S.get('wraps') and (shin[ix] | foot[ix]).all() and not foot[ix].all(): wrap.append(f)
            q = []
            for c in f:
                if (k, *c) not in key: key[(k, *c)] = len(src); src.append(c[0]); uv.append(vt[c[1]])
                q.append(key[(k, *c)])
            tris += [(q[0], q[a], q[a + 1]) for a in range(1, len(q) - 1)]
    src = np.array(src); parts.append(dict(name='skin', P=PV[src], N=bodyN[src], uv=np.array(uv), T=np.array(tris), w=H.W[src], morphs={k: d[src] for k, d in MD.items()}))
    if wrap:
        k = {}; [k.setdefault(c, len(k)) for f in wrap for c in f]; ix = np.array([c[0] for c in k]); parts.append(dict(name='wraps', P=(PV + bodyN * .009)[ix], N=bodyN[ix], uv=H.BASE_VT[[c[1] for c in k]], T=tri([[k[c] for c in f] for f in wrap]), w=H.W[ix]))

    # ---- eyes: balls that turn, with the shade of the lids on them
    e_, vt, F, ix, bw = H.load_mhclo(H.SYS('eyes/low-poly/low-poly.mhclo'), V); hw = np.zeros(len(BONES)); hw[BI['head']] = 1; toW = lambda q: (q - J[BI['head']]) @ Gh.T + j('head')
    na, nr = 40, 20; A = np.linspace(0, 2 * np.pi, na, endpoint=False); B = np.r_[np.linspace(0, .52, 9), np.linspace(.52, 1.75, nr - 8)[1:]]; Q, N, U, C, T, W, X, Y = [], [], [], [], [], [], [], []
    front = PV[:NV][(dom[:NV] == BI['head'])]
    for s in (1, -1):
        e = e_[e_[:, 0] * s > 0]; x = np.linalg.lstsq(np.c_[2 * e, np.ones(len(e))], (e ** 2).sum(1), rcond=None)[0]; c = x[:3]; r = (x[3] + c @ c) ** .5 * .995; o = len(Q) and sum(map(len, Q))
        d = np.array([[np.sin(b) * np.cos(a), np.sin(b) * np.sin(a), np.cos(b)] for b in B for a in A]); bb = np.repeat(B, na); rr = r + .0007 * st(.52, .2, bb); p = c + d * rr[:, None]; bump = .55 * np.exp(-((bb - .36) / .16) ** 2) * st(0, .2, bb); n = unit(d + np.c_[d[:, :2], np.zeros(len(d))] * bump[:, None])   # the cornea stands out a little
        out_ = H.euler(0, 2.5 * s, 0); rot = lambda E, v: v @ (E @ out_).T
        p0, n0 = c + rot(np.eye(3), p - c), rot(np.eye(3), n); lookx = H.euler(0, 26, 0); looky = H.euler(20, 0, 0)
        w0 = toW(p0); t = cKDTree(front); near = front[np.linalg.norm(front - toW(c), axis=1) < r * 1.13]; dd = cKDTree(near).query(w0)[0] if len(near) else np.full(len(w0), 1.); lid = .30 + .70 * st(.0006, .0062, dd); up = ((w0 - toW(c)) @ (Gh @ [0, 1., 0])) / r; lid *= 1 - .35 * st(.1, .75, up)
        Q.append(w0); N.append(n0 @ Gh.T); U.append(np.c_[.5 + np.repeat(B, na) / 3.6 * np.cos(np.tile(A, len(B))), .5 + np.repeat(B, na) / 3.6 * np.sin(np.tile(A, len(B)))]); C.append(np.c_[lid, np.zeros(len(lid)), np.zeros(len(lid))]); W.append(np.tile(hw, (len(w0), 1)))
        X.append(((c + rot(lookx, p - c) - p0) @ Gh.T, (rot(lookx, n) - n0) @ Gh.T)); Y.append(((c + rot(looky, p - c) - p0) @ Gh.T, (rot(looky, n) - n0) @ Gh.T)); g = np.arange(len(B) * na).reshape(len(B), na) + o
        T += [(g[a, b], g[a + 1, b], g[a + 1, (b + 1) % na]) for a in range(len(B) - 1) for b in range(na)] + [(g[a, b], g[a + 1, (b + 1) % na], g[a, (b + 1) % na]) for a in range(1, len(B) - 1) for b in range(na)]
    j2 = lambda L: tuple(np.concatenate([a[k] for a in L]) for k in (0, 1)); parts.append(dict(name='eyes', P=np.concatenate(Q), N=np.concatenate(N), uv=np.concatenate(U), T=np.array(T), w=np.concatenate(W), c=np.concatenate(C), morphs={'lookx': j2(X), 'looky': j2(Y)}))

    # ---- things that fit on the head: teeth, tongue, lashes
    def fitted(n, path, md=True, dark=None):
        p, vt, F, ix, bw = H.load_mhclo(H.SYS(path), V); w = np.clip((H.W[ix] * bw[:, :, None]).sum(1), 0, None); w /= np.maximum(w.sum(1, keepdims=True), 1e-9); q = np.zeros_like(p)
        for i in range(len(BONES)):
            m = w[:, i] > 1e-5
            if m.any(): q[m] += w[m, i:i+1] * ((p[m] - J[i]) @ G[i].T + P[i])
        k = {}; [k.setdefault(c, len(k)) for f in F for c in f]; a = np.array([c[0] for c in k]); T = tri([[k[c] for c in f] for f in F]); e = dict(name=n, P=q[a], N=H.tri_normals(q, tri([[c[0] for c in f] for f in F]))[a], uv=vt[[c[1] for c in k]], T=T, w=w[a])
        if md: e['morphs'] = {m: (d[ix] * bw[:, :, None]).sum(1)[a] for m, d in MD.items()}
        if dark is not None: c = np.full(len(a), dark); e['c'] = np.stack([c * (.35 + .65 * st(.045, .095, ((q[a] - j('head')) @ Gh)[:, 2]))] * 3, 1)
        return e
    if name != 'baby':
        parts.append(fitted('teeth', 'teeth/teeth_base/teeth_base.mhclo', dark=.85)); tg = fitted('teeth', 'tongue/tongue01/tongue01.mhclo', dark=.6); te = parts[-1]; o = len(te['P']); tg['uv'] = tg['uv'] * [.0, .0] + [2.5, .5]
        for k in ('P', 'N', 'uv', 'w', 'c'): te[k] = np.concatenate([te[k], tg[k]])
        te['T'] = np.concatenate([te['T'], tg['T'] + o]); te['morphs'] = {k: np.concatenate([te['morphs'][k], tg['morphs'][k]]) for k in te['morphs']}
    parts.append(fitted('lashes', 'eyelashes/eyelashes01/eyelashes01.mhclo'))

    # ---- hair
    ht = bodyT[np.isin(dom[bodyT], [BI['head'], BI['neck_01']]).all(1)]; uv0 = np.zeros((NV, 2))
    for i in atlas.PIECES['head']:
        for c in bodyF[i]: uv0[c[0]] = H.BASE_VT[c[1]]
    ht = ht[(uv0[ht][:, :, 0] > .63).all(1)]; cover = worn('veil'); below = worn('robe', 'cape'); area = lambda c, gap: Skin(c['P'], H.tri_normals(c['P'], c['T']), c['T'], gap, rng)
    class Both:
        def __init__(s, L): s.L = L
        def __call__(s, x): r = [a(x) for a in s.L]; k = np.argmin([a[2] for a in r], 0); i = np.arange(len(x)); return tuple(np.stack([a[m] for a in r])[k, i] for m in range(3))
    head = Head(PV[:NV], bodyN[:NV], ht, Gh, j('head'), rng, uv=uv0, cloth=Both([area(c, .006) for c in below]) if below else None, over=area(cover[0], .004) if cover else None)
    parts += dress_hair(name, S, head, H.W[:NV], {k: d[:NV] for k, d in MD.items()}, dict(j=j, V=V, move=toW, H=H, rim=edge_of(cover[0]) if cover else None))

    # ---- clothes: thicker at their edges, and what lies in a fold is darker
    waist = z['waist'] if 'waist' in z else None; mode = S.get('robe', {}).get('mode', 'stand'); hw = np.zeros(len(BONES)); hw[BI['head']] = 1; swaddled = 'swaddle' in S
    hands = PV[:NV][np.isin(dom[:NV], [BI[b] for b in BONES if b.startswith(('hand', *H.FINGERS))])]
    for c in clothes:
        n = c['name']
        if n in ('band', 'crown', 'jewel', 'turban', 'belt'): continue
        if n == 'veil': gear.smoothed(c, 5); gear.finer(c, 1, 3)
        elif n == 'cape': gear.smoothed(c, 2)
        elif n == 'robe' and not swaddled:
            gear.smoothed(c, 2)
            if name.startswith('angel') or name in ('mary', 'woman'): modest(c, j)
            if mode != 'stand': _, k = gear.under(c, hands) if name == 'elder' else (0, 0); gear.grain(c, waist, mode)
            if name == 'boy': gear.around(c, (-.15, -.262), (.243, .311), .381)   # his stool
            if S['robe'].get('belt', True): look = S['look'].get('belt', {}); kind = 'rope' if name.startswith('angel') else 'plate' if look.get('metal') else 'sash' if look.get('fab') == 'linen' or name == 'mary' else 'strap'; parts.append(gear.belt(S, c, waist, PV[:NV][np.isin(dom[:NV], [BI[b] for b in ('pelvis', 'spine_01', 'spine_02', 'spine_03')])], kind, None))
        if n == 'robe' and swaddled: parts.append(gear.swaddle(c, rng)); continue
        p, T = c['P'], c['T']; e = dict(name=n, P=p, N=normals(p, T), uv=c['uv'], T=T, w=c['w']); ed = c.get('edge')
        if n in ('robe', 'cape', 'veil') and not swaddled: e['run'] = along(p, T); e, ed = hemmed(e, ed)
        if ed is not None: e['edge'] = ed
        parts.append(e)
    top = np.concatenate([PV[:NV]] + [c['P'] for c in worn('veil')]); at = j('head')
    if 'band' in S: parts += gear.headcord(S, Gh, at, top, hw)
    if 'crown' in S: parts += gear.crown(S, Gh, at, top, hw)
    if 'turban' in S: parts += gear.turban(S, Gh, at, top, hw, rng)
    parts += extras(name, S, parts, PV, bodyN, j, G, P, foot | shin)
    occlusion([p for p in parts if p['name'] not in ('hair', 'beard', 'brows', 'lashes', 'eyes', 'teeth')], PV[:NV], bodyT, floor=0. if not S.get('fly') else -9.)
    dst = []
    for e in parts:
        c = e.get('c', e.get('C')); n = len(e['P'])
        if c is None: c = np.c_[e.get('ao', np.ones(n)) * e.get('dark', 1.), np.clip(1 - np.asarray(e['edge']) / .12, 0, 1) if 'edge' in e else np.zeros(n), e.get('run', np.ones(n))]
        u = e['UV'] if 'UV' in e else np.c_[e['uv'][:, 0], 1 - e['uv'][:, 1]]; dst.append(dict(name=e['name'], P=e['P'], N=e['N'], UV=u, T=e['T'], C=c, W=e['w'] if 'w' in e else e['W'], morphs=e.get('morphs')))
    os.makedirs(out, exist_ok=True); H.write_glb(f'{out}/{name}.glb', dst, P, {'mats': {e['name']: e['mat'] for e in parts if e.get('mat')}, 'face': np.round(Gh, 5).reshape(-1).tolist()}); weights.fix(f'{out}/{name}.glb'); print(f'{name} {time.time() - t0:.0f}s', {e['name']: len(e['T']) for e in dst}, 'sum', sum(len(e['T']) for e in dst), flush=True)


def normals(P, T):
    """smooth across seams, where a point is there twice"""
    _, k = np.unique(np.round(P, 6), axis=0, return_inverse=True); k = k.reshape(-1); n = np.zeros((k.max() + 1, 3)); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for i in range(3): np.add.at(n, k[T[:, i]], f)
    return unit(n)[k]


def modest(c, j):
    """a robe falls straight from the shoulders in front"""
    P = c['P']; a = j('spine_03'); b = j('neck_01'); y = P[:, 1]; ch = c.get('chart'); m = st(a[1] - .22, a[1] - .06, y) * st(b[1] + .02, b[1] - .05, y) * st(a[2] - .02, a[2] + .05, P[:, 2]) * st(.27, .17, np.abs(P[:, 0] - a[0])) * (1 if ch is None else ch == 0); y0 = P.copy(); gear.smoothed(c, 60, m, .5, -.12); d = c['P'] - y0; c['P'] = c['P'] + np.c_[0 * y, 0 * y, m * .012]


def edge_of(c):
    """the points along the edge of a cloth"""
    T = c['T']; _, same = np.unique(np.round(c['P'], 6), axis=0, return_inverse=True); E = np.sort(same.reshape(-1)[np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])], 1); O = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); _, i, n = np.unique(E, axis=0, return_index=True, return_counts=True); return c['P'][np.unique(O[i[n == 1]])]


def along(P, T, near=.10, period=.12):
    """0..1 and back again along the nearest edge, once every `period`; the pattern of a border is drawn by it"""
    _, first, k = np.unique(np.round(P, 6), axis=0, return_index=True, return_inverse=True); k = k.reshape(-1); X = P[first]; E = np.sort(k[np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]], 1); u, c = np.unique(E, axis=0, return_counts=True); nb = {}
    for a, b in u[c == 1]: nb.setdefault(a, []).append(b); nb.setdefault(b, []).append(a)
    seen, pt, ph = set(), [], []
    for a in nb:
        if a in seen: continue
        run, at = [a], a; seen.add(a)
        while True:
            nx = [b for b in nb[at] if b not in seen]
            if not nx: break
            at = nx[0]; seen.add(at); run.append(at)
        q = X[run + [run[0]]]; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
        if s[-1] < .1: continue
        s = s / s[-1] * max(1, round(s[-1] / period))
        for i in range(len(run)): f = np.linspace(0, 1, 6, endpoint=False)[:, None]; pt.append(q[i] * (1 - f) + q[i + 1] * f); ph.append(s[i] * (1 - f[:, 0]) + s[i + 1] * f[:, 0])
    if not pt: return np.ones(len(P))
    d, i = cKDTree(np.concatenate(pt)).query(P); return np.abs(2 * (np.concatenate(ph)[i] % 1) - 1)


def hemmed(e, ed, thick=.0032, deep=.011):
    """cloth turned in at the edge, so that one sees how thick it is"""
    P, T, N = e['P'], e['T'], e['N']; E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); _, same = np.unique(np.round(P, 6), axis=0, return_inverse=True); same = same.reshape(-1); K = np.sort(same[E], 1); _, i, n = np.unique(K, axis=0, return_index=True, return_counts=True); b = E[i[n == 1]]
    if not len(b): return e, ed
    ids = np.unique(b); at = {v: k for k, v in enumerate(ids)}; into = np.zeros((len(P), 3)); num = np.zeros(len(P)); on = np.zeros(len(P), bool); on[ids] = True
    for a_, b_ in ((0, 1), (1, 0), (1, 2), (2, 1), (2, 0), (0, 2)): m = on[T[:, a_]] & ~on[T[:, b_]]; np.add.at(into, T[m, a_], P[T[m, b_]] - P[T[m, a_]]); np.add.at(num, T[m, a_], 1)
    d = unit(into[ids] - N[ids] * (into[ids] * N[ids]).sum(1, keepdims=True)); r1 = P[ids] - N[ids] * thick; r2 = r1 + d * deep - N[ids] * thick * .3; o = len(P); n = len(ids); f = []
    for a_, b_ in b: x, y = at[a_], at[b_]; f += [(a_, o + x, o + y), (a_, o + y, b_), (o + x, o + n + x, o + n + y), (o + x, o + n + y, o + y)]
    q = dict(e, P=np.r_[P, r1, r2], N=np.r_[N, unit(-d * .8 - N[ids] * .4), -N[ids]], uv=np.r_[e['uv'], e['uv'][ids] + .004, e['uv'][ids] + .012], T=np.r_[T, np.array(f)], w=np.r_[e['w'], e['w'][ids], e['w'][ids]]); q['run'] = np.r_[e['run'], e['run'][ids], e['run'][ids]]; return q, None if ed is None else np.r_[ed, ed[ids], ed[ids]]


def loop(pts, c, axis, hh, prof, nseg, reach, fwd):
    """a band round whatever stands in the plane through c"""
    ax = nrm(axis); f = np.array(fwd, float); f = nrm(f - ax * (f @ ax)); s = np.cross(ax, f); q = pts - c; h = q @ ax; q = q[np.abs(h) < hh]; an = np.arctan2(q @ s, q @ f); rr = np.hypot(q @ s, q @ f); m = rr < reach; an, rr = an[m], rr[m]; t = np.linspace(-np.pi, np.pi, nseg, endpoint=False); r = np.full(nseg, np.nan)
    for i, x in enumerate(t): d = np.abs((an - x + np.pi) % (2 * np.pi) - np.pi); w = d < .22; r[i] = np.percentile(rr[w], 90) if w.any() else np.nan
    r = np.where(np.isnan(r), np.nanmean(r), r)
    for _ in range(3): r = (np.roll(r, 1) + 2 * r + np.roll(r, -1)) / 4
    k = len(prof); X = np.array([[c + (f * np.cos(x) + s * np.sin(x)) * (r[i] + p[0]) + ax * p[1] for p in prof] for i, x in enumerate(t)]).reshape(-1, 3); T = np.array([v for i in range(nseg) for b in range(k) for v in ((i * k + b, (i + 1) % nseg * k + b, (i + 1) % nseg * k + (b + 1) % k), (i * k + b, (i + 1) % nseg * k + (b + 1) % k, i * k + (b + 1) % k))]); return X, T, np.array([[x * reach, p[1]] for x in t for p in prof])


def extras(name, S, parts, PV, bodyN, j, G, P, low):
    """shoes with a sole one can see"""
    if not S.get('sandals'): return []
    Q, T, U, W, o = [], [], [], [], 0; bv = PV[:NV]
    def put(p, t, u, w): nonlocal o; Q.append(p); T.append(t + o); U.append(u); W.append(w); o += len(p)
    for s in ('_l', '_r'):
        ft, bl = j('foot' + s), j('ball' + s); m = np.isin(dom[:NV], [BI['foot' + s], BI['ball' + s]]); ax = nrm((bl - ft) * [1, 0, 1]); sd = np.cross([0, 1., 0], ax); fp = bv[m]; lo = fp[fp[:, 1] < .045]; c = lo.mean(0) * [1, 0, 1]; q = lo - c; an = np.arctan2(q @ sd, q @ ax); rr = np.hypot(q @ sd, q @ ax); n = 64; t = np.linspace(-np.pi, np.pi, n, endpoint=False)
        r = np.array([rr[np.abs((an - x + np.pi) % (2 * np.pi) - np.pi) < .14].max(initial=.03) for x in t])
        for _ in range(4): r = (np.roll(r, 1) + 2 * r + np.roll(r, -1)) / 4
        y1 = S.get('sole', .014) + .002; rings = [(0, .0005), (.0055, .001), (.0065, .006), (.0055, y1 - .002), (.003, y1), (-.004, y1 - .001)]; X = np.array([c + (ax * np.cos(x) + sd * np.sin(x)) * (r[i] + a) + np.array([0, b - c[1], 0]) for (a, b) in rings for i, x in enumerate(t)]); k = len(rings); X = np.r_[X, [c * [1, 0, 1] + [0, .0005, 0], c * [1, 0, 1] + [0, y1 - .001, 0]]]; g = lambda a, b: a * n + b % n
        F = [v for a in range(k - 1) for b in range(n) for v in ((g(a, b), g(a, b + 1), g(a + 1, b + 1)), (g(a, b), g(a + 1, b + 1), g(a + 1, b)))] + [(k * n, g(0, b + 1), g(0, b)) for b in range(n)] + [(k * n + 1, g(k - 1, b), g(k - 1, b + 1)) for b in range(n)]; w = np.zeros(len(BONES)); w[BI['foot' + s]] = .55; w[BI['ball' + s]] = .45; f = ((X - ft) @ ax)[:, None]; wb = st(.06, .13, f); wt = np.zeros((len(X), len(BONES))); wt[:, BI['foot' + s]] = 1 - wb[:, 0]; wt[:, BI['ball' + s]] = wb[:, 0]
        put(X, np.array(F)[:, ::-1], np.c_[(X - c) @ sd, (X - c) @ ax], wt)
        flat = [(.0008, -.0075), (.0030, -.0070), (.0036, 0), (.0030, .0070), (.0008, .0075), (-.002, 0)]; pts = bv[low]
        for cc, a_ in ((ft + ax * .125 + [0, -.050, 0], nrm(ax + [0, -.22, 0])), (ft + ax * .10 + [0, -.045, 0], nrm(ax + [0, -.25, 0])), (ft + ax * .055 + [0, -.028, 0], nrm(ax + [0, -.55, 0])), (ft + [0, .034, 0], np.array([0, 1., 0])), (ft + [0, .046, 0], np.array([0, 1., .06]))):
            X, F, u = loop(pts, cc, a_, .010, flat, 44, .085, [1, 0, 0] if abs(a_[1]) < .8 else [0, 0, 1]); kd = cKDTree(bv); d, i = kd.query(X, k=4); ww = (H.W[:NV][i] * (1 / (d + .003))[..., None]).sum(1); put(X, F, u, ww / ww.sum(1, keepdims=True))
    p, t = np.concatenate(Q), np.concatenate(T); return [dict(name='sandals', P=p, N=H.tri_normals(p, t), uv=np.concatenate(U), T=t, w=np.concatenate(W))]


if __name__ == '__main__':
    for n in sys.argv[3:]: build(n, sys.argv[1], sys.argv[2])
