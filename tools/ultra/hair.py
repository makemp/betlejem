"""Whose hair goes where. Directions are in degrees round the skull (0 the nose, 180 the back) and up from its middle."""
import numpy as np
from scipy.spatial import cKDTree
from ultra import atlas, regions as R
from ultra.groom import unit, st, CEN

# cut: which way it is combed; len in metres; n locks; beard: how long at the chin, how many, how curly
STYLE = {
    'shepherd': dict(cut='back', len=.07, n=420, curl=(.0032, 2.4), edge='man', beard=dict(len=.045, n=430, curl=(.0022, 3.2))),
    'elder': dict(cut='back', len=.11, n=330, curl=(.003, 1.4), edge='high', beard=dict(len=.150, n=520, curl=(.0042, 1.5), wide=1.25)),
    'boy': dict(cut='short', len=.062, n=760, curl=(.0034, 2.6), edge='man', lift=(.003, .020)),
    'mary': dict(cut='parted', len=.15, n=620, curl=(.0012, .8), edge='woman', lift=(.0015, .0075)),
    'joseph': dict(cut='parted', len=.17, n=760, curl=(.0046, 1.6), edge='man', lift=(.002, .015), beard=dict(len=.085, n=540, curl=(.0034, 2.2), wide=1.1)),
    'melchior': dict(cut='back', len=.24, n=640, curl=(.0040, 1.0), edge='high', lift=(.002, .013), beard=dict(len=.185, n=620, curl=(.0046, 1.2), wide=1.3)),
    'caspar': dict(cut='back', len=.25, n=760, curl=(.0066, 1.5), edge='man', lift=(.002, .016), beard=dict(len=.070, n=520, curl=(.0030, 2.4))),
    'balthazar': dict(cut='crop', len=.016, n=900, curl=(.0022, 8.), edge='man', lift=(.001, .006), beard=dict(len=.026, n=560, curl=(.0020, 7.5))),
    'angel_open': dict(cut='parted', len=.36, n=800, curl=(.0082, 1.25), edge='woman', lift=(.002, .018)),
    'angel_pray': dict(cut='parted', len=.34, n=800, curl=(.0074, 1.35), edge='woman', lift=(.002, .017)),
    'watchman': dict(cut='back', len=.07, n=420, curl=(.0022, 2.), edge='high', beard=dict(len=.030, n=520, curl=(.0016, 3.4))),
    'innkeeper': dict(cut='back', len=.07, n=420, curl=(.0024, 2.), edge='high', beard=dict(len=.050, n=480, curl=(.0026, 2.8), wide=1.15)),
    'woman': dict(cut='parted', len=.16, n=560, curl=(.0024, 1.), edge='woman', lift=(.0015, .009)),
    'grandmother': dict(cut='parted', len=.15, n=520, curl=(.0024, 1.2), edge='woman', lift=(.0015, .008)),
    'baby': dict(cut='down', len=.017, n=900, curl=(.0010, 3.), edge='woman', lift=(.0004, .003)),
}
BROW = {'mary': (95, .8), 'woman': (105, .85), 'angel_open': (90, .8), 'angel_pray': (90, .8), 'grandmother': (80, .9), 'boy': (95, .8), 'baby': (45, .55), 'elder': (120, 1.35), 'melchior': (125, 1.4), 'joseph': (140, 1.15), 'watchman': (165, 1.15), 'innkeeper': (135, 1.2), 'shepherd': (135, 1.05), 'caspar': (125, 1.), 'balthazar': (130, .95)}


def dress_hair(name, S, head, W, MD, ctx):
    o = STYLE[name]; rng = head.rng; H = ctx['H']; out = []; wld, loc = head.vec, head.loc; ux = lambda u: (u[:, 0], np.abs(1 - u[:, 1] - atlas.FY))
    # what a scarf covers has no need of hair, but it goes on a little way under the edge
    veil = head.over; rim = None
    if veil is not None: p = veil.p; rim = cKDTree(ctx['rim']) if ctx.get('rim') is not None else None
    def seen(x):
        if veil is None: return np.ones(len(x))
        sd, n, d = veil(x); hid = (d < .035) & (sd < .002); e = rim.query(x)[0] if rim is not None else np.zeros(len(x)); return np.where(hid & (e > .045), 0., 1.)
    crown = H.nrm(np.array([.012, .080, -.052])) if hasattr(H, 'nrm') else unit(np.array([.012, .080, -.052])); down = np.array([0, -1., 0])

    L = o['len']; long = L > .165

    def comb(x, n, h):
        q = loc(x) - CEN; r = unit(q); az, el, sg = head.polar(x); c = o['cut']
        if c in ('short', 'crop', 'down'):      # round a whorl at the back, forward at the front
            t = r - crown * (r @ crown)[:, None]; t = unit(t); sw = np.cross(crown, t); d = t + sw * .35 + np.array([0, -.35, 0]) + np.stack([sg * .25 * st(0, 40, az), 0 * az, -.55 * st(60, 100, az)], 1) * (1 if c == 'short' else 0)
            return wld(d)
        if c == 'parted':                       # from the middle to both sides, then behind the ears
            s = np.where(np.abs(q[:, 0]) < .002, np.where(rng.random(len(q)) < .5, 1, -1), np.sign(q[:, 0])); top = st(25, 75, el); front = st(80, 25, az)
            tuck = o.get('tuck', .95); d = np.stack([s * (.45 + .75 * top), -.55 - .35 * (1 - top), -(.35 + tuck * front * (1 - .55 * top) + .35 * top)], 1)
            low = st(-.055, -.10, loc(x)[:, 1] - .06); d = d * (1 - low[:, None]) + np.stack([s * .06, -1. + 0 * s, -(.10 if long else 1.) + 0 * s], 1) * low[:, None]; return wld(d)
        d = np.stack([np.sign(q[:, 0]) * .30 * st(.0, .05, np.abs(q[:, 0])), -.25 - .9 * st(55, -5, el), -1.05 * st(170, 95, az)], 1); low = st(-.055, -.10, loc(x)[:, 1] - .06); return wld(d * (1 - low[:, None]) + np.array([0, -1., -.06]) * low[:, None])

    dens = lambda x, u: R.hair(*ux(u), o['edge'], .012) * seen(x) * (st(.20, .6, 1.) if False else 1)
    def length(x):
        az, el, sg = head.polar(x); k = np.ones(len(x))
        if o['cut'] == 'short': k = .55 + .45 * st(-10, 40, el)                 # shorter at the neck and over the ears
        if long: k = .80 + .30 * st(-30, 60, el)
        return L * k
    lift = o.get('lift', (.002, .012)); curl = o['curl']; crop = o['cut'] in ('crop', 'down')
    if name != 'baby': head.mat('hair', int(o['n'] * (.9 if not crop else .7)), dens, (lambda x: np.full(len(x), .05 if not crop else .016)), comb, segs=5 if not crop else 3, width=.013 if not crop else .010, lift=.0012, shade=.46)
    if crop: head.locks('hair', o['n'], dens, length, comb, segs=4, lift=lift, per=4 if name != 'baby' else 2, spread=.004, width=.0058 if name != 'baby' else .0044, kinds=(1, 3, 3, 4) if name != 'baby' else (5,), curl=curl, grav=.1, follow=.6, close=.3, roll=.7)
    else: head.locks('hair', o['n'], dens, length, comb, segs=10 if long else 6, lift=lift, per=5, spread=.0085 if long else .006, width=.0098 if long else .0085, kinds=(1, 1, 2, 2, 3, 3, 4), curl=curl, grav=.22 if not long else .30, follow=.55, close=.45, cling=1. if name in ('mary', 'woman', 'grandmother') else .85)
    # loose hairs, and fine ones along the hairline
    line = lambda x, u: np.clip(4 * (lambda d: d * (1 - d))(R.hair(*ux(u), o['edge'], .020)), 0, 1) * seen(x)
    if name != 'baby':
        head.locks('hair', (170 if not crop else 120) * (3 if name.startswith('angel') else 1), line, .020 if not long else .038, comb, segs=4, lift=(.0006, .003), per=2, spread=.003, width=.0070, kinds=(4, 4, 5), curl=(.0008, 2.), grav=.1, follow=.6, close=.1, shade=(.8, 1.))
        if not crop: head.locks('hair', 70 if veil is None and not name.startswith('angel') else 24, dens, (lambda x: length(x) * .8), comb, segs=7 if not long else 10, lift=(lift[1] * .9, lift[1] * 1.5), per=1, spread=.004, width=.016, kinds=(5,), curl=(curl[0] * 1.6 + .002, curl[1]), grav=.25, follow=.4, close=0, shade=(.95, 1.1), cling=.4)
    below = ctx['j']('neck_01')
    def bones(P):       # long hair stays on the shoulders when the head turns
        b = H.BI; q = loc(P); t = st(-.02, -.115, q[:, 1] - .03 + .25 * np.maximum(-q[:, 2] - .05, 0)); w = np.zeros((len(P), len(H.BONES))); u = st(0, .5, t); v = st(.45, 1, t); w[:, b['head']] = 1 - u; w[:, b['neck_01']] = u * (1 - v); w[:, b['spine_03']] = u * v; return w
    out.append(head.mesh('hair', W, {k: MD[k] for k in ('brow',)}, bones=bones if long else None))

    # ---- beard
    b = o.get('beard')
    if b:
        den = lambda x, u: R.beard(*ux(u)); B = b['len']; wide = b.get('wide', 1.); um = lambda x: None
        tree = cKDTree(head.P[np.unique(head.T)]); uvs = head.uv[np.unique(head.T)]; uy = lambda x: ux(uvs[tree.query(x)[1]])
        def blen(x):    # long at the chin, short on the cheeks, and never into the mouth
            u, y = uy(x); chin = st(.075, .015, y) * st(.918, .938, u); jaw = st(.900, .935, u); m = R.mustache(u, y); k = .28 + .30 * jaw + .75 * chin; r = np.clip(B * k, .010, None); return np.where(m, np.minimum(.013 + .35 * y + .10 * B * st(.01, .04, y), .034), r)
        def bdir(x, n, h):
            q = loc(x); s = np.sign(q[:, 0]) + (q[:, 0] == 0); a = np.abs(q[:, 0]); lip = st(-.030, -.024, q[:, 1]) if False else 0
            z = np.stack([s * .22 * wide * st(.0, .05, a), -1. + 0 * a, .10 + .16 * st(.06, .0, a)], 1); return wld(z)
        def mdir(x, n, h):
            q = loc(x); s = np.where(np.abs(q[:, 0]) < .0015, np.where(rng.random(len(q)) < .5, 1, -1), np.sign(q[:, 0])); a = np.abs(q[:, 0]); return wld(np.stack([s * (.95 - .55 * st(.018, .034, a)), -.42 - .9 * st(.016, .034, a), .04 + 0 * a], 1))
        # a beard is lit as one round thing
        whole = lambda x: wld(unit((lambda q: np.stack([q[:, 0] * 1.25, 0 * q[:, 0] + .006, q[:, 2] - .035], 1))(loc(x))))
        md = lambda x, u: den(x, u) * R.mustache(*ux(u)); bd = lambda x, u: den(x, u) * ~R.mustache(*ux(u)); kinds = (6, 6, 2, 3, 4); short = B < .04
        head.mat('beard', 520, bd, (lambda x: np.minimum(blen(x) * .5, .016)), bdir, segs=3, width=.0085, lift=.0010, shade=.5, kind=1)
        head.locks('beard', b['n'], bd, blen, bdir, segs=4 if short else 6 if B < .1 else 9, lift=(.0015, .0045 + .06 * B), per=3, spread=.0048 if short else .0070, width=.0062 if short else .0088, kinds=kinds, curl=b['curl'], grav=.12, follow=.5, close=.45 if not short else .2, cling=.35, roll=.55, shade=(.62, 1.), body=whole)
        head.locks('beard', 120, md, blen, mdir, segs=4, lift=(.0012, .0040), per=3, spread=.0030, width=.0052, kinds=(6, 2, 3, 4), curl=(.0008, 2.), grav=.05, follow=.6, close=.4, cling=.8, roll=.4, shade=(.62, 1.))
        rim_ = lambda x, u: np.clip(4 * (lambda d: d * (1 - d))(R.beard(*ux(u), .012)), 0, 1); head.locks('beard', 170, rim_, .009, bdir, segs=3, lift=(.0004, .0016), per=1, spread=.002, width=.0062, kinds=(4, 5, 5), curl=(.0004, 3.), grav=.05, follow=.6, close=0, shade=(.8, 1.))
        out.append(head.mesh('beard', W, MD))

    # ---- brows: single hairs, up at the nose, outwards further on
    num, size = BROW[name]; bp, vt, F, ix, bw = H.load_mhclo(H.SYS('eyebrows/eyebrow001/eyebrow001.mhclo'), ctx['V']); q = ctx['move'](bp); ql = loc(q); xs = np.abs(ql[:, 0]); g = np.linspace(xs.min(), xs.max(), 14); lo = np.array([ql[np.abs(xs - a) < .005, 1].min() for a in g]); hi = np.array([ql[np.abs(xs - a) < .005, 1].max() for a in g])
    def bden(x, u):
        q = loc(x); a = np.abs(q[:, 0]); t = (a - g[0]) / (g[-1] - g[0]); m = np.interp(a, g, (lo + hi) / 2); half = np.interp(a, g, (hi - lo) / 2) * .62 * size * (1 - .55 * st(.55, 1., t)); return np.clip(st(-.02, .10, t) * st(1.02, .85, t) * st(1.15, .55, np.abs(q[:, 1] - m) / np.maximum(half, 1e-4)), 0, 1) * (q[:, 2] > .04)
    def wdir(x, n, h): q = loc(x); a = np.abs(q[:, 0]); t = (a - g[0]) / (g[-1] - g[0]); m = np.interp(a, g, (lo + hi) / 2); return wld(np.stack([np.sign(q[:, 0]) * (.25 + .95 * st(.0, .35, t)), 1.1 * st(.35, .0, t) - 60 * (q[:, 1] - m) * st(.1, .4, t) - .25 * st(.5, 1, t), 0 * a], 1))
    head.locks('brows', num * 2, bden, .0085 * size ** .5, wdir, segs=3, lift=(.0004, .0013), per=1, spread=.0008, width=.0046, kinds=(7,), curl=(0., 1.), grav=0., follow=.6, close=0, shade=(.8, 1.05), roll=.25)
    out.append(head.mesh('brows', W, MD)); return [e for e in out if e]
