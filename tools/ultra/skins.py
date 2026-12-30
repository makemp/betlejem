"""Draws the skins of Ultra.   python3 skins.py OUTDIR [name...]      BETLEJEM_SRC as for build_char.py, with the CC0 packs skins01 and skins02 beside it"""
import io, os, sys, zipfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import numpy as np, cv2
import human as H
from ultra import atlas, regions as R
from ultra.regions import st

W, HH = atlas.SIZE; SRC = os.environ['BETLEJEM_SRC']; PACKS = os.environ.get('BETLEJEM_SKINS', os.path.join(SRC, 'skinpacks'))
S = {'ym': 'young_caucasian_male/young_lightskinned_male_diffuse', 'ym2': 'young_caucasian_male2/young_lightskinned_male_diffuse2', 'mm': 'middleage_caucasian_male/middleage_lightskinned_male_diffuse', 'mm2': 'middleage_asian_male/middleage_lightskinned_male_diffuse2',
     'om': 'old_caucasian_male/old_lightskinned_male_diffuse', 'yf': 'young_caucasian_female/young_lightskinned_female_diffuse', 'mf': 'middleage_caucasian_female/middleage_lightskinned_female_diffuse', 'of': 'old_caucasian_female/old_lightskinned_female_diffuse',
     'bm': 'middleage_african_male/middleage_darkskinned_male_diffuse', 'bo': 'old_african_male/old_darkskinned_male_diffuse'}
P = {'oe': ('s2', 'onlytheghosts_old_eurasian_male/old_eurasian_male_diffuse.png'), 'ye': ('s1', 'onlytheghosts_young_eurasian_female/young_eurasian_female_diffuse.png'), 'me': ('s1', 'onlytheghosts_middle_aged_eurasian_female/middleage_eurasian_female_diffuse.png')}


def load(k):
    if k in S: a = cv2.imread(os.path.join(SRC, 'mhsys/skins', S[k] + '.png'), -1)
    else: a = cv2.imdecode(np.frombuffer(zipfile.ZipFile(os.path.join(PACKS, P[k][0], 'a.zip')).read('skins/' + P[k][1]), np.uint8), -1)
    a = a.astype(np.float32) / 255
    if a.shape[2] == 4: a = a[..., :3] * a[..., 3:] + np.array([.5, .63, .79], np.float32) * (1 - a[..., 3:])
    return a


# which skins are mixed, the age of the detail, colour (b, g, r), beard and hair painted under the real ones: (colour b g r, how much), kind of hairline
WHO = {
    'shepherd': dict(mix={'ym2': .5, 'mm': .5}, tan=(.80, .90, .98), beard=((.05, .08, .12), .62), hair=((.05, .07, .10), .85, 'man'), red=.9),
    'elder': dict(mix={'oe': .7, 'om': .3}, tan=(.80, .90, .98), beard=((.42, .47, .50), .45), hair=((.40, .44, .47), .35, 'high'), red=1.2, spots=26),
    'boy': dict(mix={'ym': .7, 'yf': .3}, tan=(.82, .91, .99), hair=((.05, .07, .10), .85, 'man'), red=.8, freckles=60),
    'mary': dict(mix={'yf': .75, 'ye': .25}, tan=(.84, .91, .97), hair=((.06, .10, .16), .8, 'woman'), red=.55, pale=.35),
    'joseph': dict(mix={'mm': .65, 'om': .35}, tan=(.78, .88, .97), beard=((.06, .09, .13), .62), hair=((.06, .09, .12), .85, 'man'), red=1.),
    'melchior': dict(mix={'om': .8, 'mm2': .2}, tan=(.88, .94, 1.), beard=((.50, .54, .56), .4), hair=((.48, .52, .54), .5, 'high'), red=1.1, spots=18),
    'caspar': dict(mix={'mm2': .6, 'mm': .4}, tan=(.76, .87, .97), beard=((.05, .08, .14), .62), hair=((.06, .10, .17), .85, 'man'), red=.8),
    'balthazar': dict(mix={'bm': .8, 'bo': .2}, tan=(1., 1., 1.), beard=((.02, .02, .025), .72), hair=((.02, .02, .025), .85, 'man'), red=.3, lift=1.55),
    'angel_open': dict(mix={'yf': .8, 'ye': .2}, tan=(.93, .96, 1.), hair=((.30, .44, .56), .55, 'woman'), red=.5, pale=.4),
    'angel_pray': dict(mix={'yf': .6, 'ye': .4}, tan=(.92, .95, 1.), hair=((.10, .20, .33), .7, 'woman'), red=.5, pale=.4),
    'watchman': dict(mix={'mm': .8, 'om': .2}, tan=(.74, .85, .95), beard=((.03, .05, .08), .68), hair=((.03, .05, .07), .85, 'high'), red=1.1, spots=8),
    'innkeeper': dict(mix={'mm2': .55, 'om': .45}, tan=(.83, .90, .99), beard=((.06, .10, .14), .6), hair=((.06, .09, .12), .8, 'high'), red=1.7, spots=8),
    'woman': dict(mix={'ye': .5, 'mf': .5}, tan=(.78, .88, .97), hair=((.04, .06, .09), .85, 'woman'), red=.7),
    'grandmother': dict(mix={'of': .8, 'me': .2}, tan=(.84, .92, .99), hair=((.45, .49, .52), .5, 'woman'), red=1., spots=22),
    'baby': dict(mix={'yf': .7, 'ye': .3}, tan=(.90, .94, 1.), hair=((.14, .22, .33), .40, 'woman'), red=1.0, pale=.7),
}


def noise(h, w, cell, rng, ax=(1, 1)): return cv2.resize(rng.normal(0, 1, (max(2, int(h / cell / ax[1]) + 2), max(2, int(w / cell / ax[0]) + 2))).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)


def lay(src, out, filt=cv2.INTER_LANCZOS4):
    h, w = out.shape[:2]; n = src.shape[0]
    for k in atlas.BOX:
        sl, u, t = atlas.back(k, w, h); out[sl] = cv2.remap(src, (u * n - .5).astype(np.float32), (t * n - .5).astype(np.float32), filt, borderMode=cv2.BORDER_REPLICATE).reshape(out[sl].shape)
    return out


def skin(name):
    o = WHO[name]; rng = np.random.default_rng(sum(map(ord, name))); w, h = 3072, 1536; a = sum(load(k) * v for k, v in o['mix'].items()) * o.get('lift', 1.); base = np.full((h, w, 3), a[1000:1040, 600:640].mean((0, 1)), np.float32); a = lay(a, base)
    if o.get('pale'): g = cv2.GaussianBlur(a, (0, 0), 5); a = a + (g - a) * o['pale'] * .6
    a *= np.array(o['tan'], np.float32); sl, u, t = atlas.back('head', w, h); y = np.abs(t - R.FY if hasattr(R, 'FY') else t - atlas.FY); f = a[sl]; hh, ww = f.shape[:2]; n = lambda c, **k: noise(hh, ww, c, rng, **k)
    # blood under the skin: cheeks, nose, ears, chin; a little grey where a beard would be; tired eyes
    blot = .75 + .25 * n(60) + .18 * n(22); warm = (.55 * np.exp(-((u - .875) / .022) ** 2 - ((y - .062) / .028) ** 2) + .55 * np.exp(-((u - .880) / .012) ** 2 - (y / .016) ** 2) + .35 * np.exp(-((u - .842) / .03) ** 2 - ((y - .148) / .014) ** 2) + .22 * np.exp(-((u - .945) / .014) ** 2 - (y / .02) ** 2)) * blot * o['red']
    f *= 1 - warm[..., None] * np.array([.20, .22, .035], np.float32); eye = np.exp(-((u - .847) / .009) ** 2 - ((y - .034) / .020) ** 2) * (.5 if o.get('pale') else 1); f *= 1 - eye[..., None] * np.array([.05, .13, .10], np.float32)
    f *= (1 + .014 * n(9) + .015 * n(3.2) + .016 * n(1.4))[..., None]
    for kind, num, dark, r0 in (('spots', o.get('spots', 3), .35, 2.4), ('freckles', o.get('freckles', 0), .16, 1.3)):
        for _ in range(num * 6):
            c, r = rng.integers(0, ww), rng.integers(0, hh); bare = .77 < u[r, c] < .90 and y[r, c] < (.1 if kind == 'spots' else .07) and R.lips(u[r, c], y[r, c]) > 1.6
            if not bare or rng.random() < .55: continue
            s = r0 * rng.uniform(.6, 1.7); q = np.zeros((hh, ww), np.float32); cv2.ellipse(q, (int(c), int(r)), (max(1, int(s * 1.5)), max(1, int(s))), rng.uniform(0, 180), 0, 360, 1., -1, cv2.LINE_AA); q = cv2.GaussianBlur(q, (0, 0), s * .5); f *= 1 - (q * dark * rng.uniform(.5, 1))[..., None] * np.array([.9, .7, .45], np.float32)
    # beard and hair begin in the skin, so nothing shines through between the locks
    fine = np.clip(.5 + .5 * n(1.6, ax=(2.6, 1)) + .2 * n(5), 0, 1)
    if 'beard' in o: c, k = o['beard']; m = R.beard(u, y, .012) * (.65 + .5 * fine) * k; f += (np.array(c, np.float32) - f) * np.clip(m, 0, .9)[..., None]
    if 'hair' in o: c, k, e = o['hair']; m = R.hair(u + .003 * n(10), y, e, .016) * (.70 + .45 * fine) * k; f += (np.array(c, np.float32) - f) * np.clip(m, 0, .94)[..., None]
    a[sl] = f; return np.clip(a, 0, 1)


def line(q, pts, width, depth, soft=True):
    """a fold: deepest in the middle of its length"""
    pts = np.asarray(pts, float); n = len(pts)
    for i in range(n - 1): k = np.sin(np.pi * (i + .5) / (n - 1)) ** .6; z = np.zeros(q.shape, np.float32) if False else None; cv2.line(q, tuple(int(v * 16) for v in pts[i]), tuple(int(v * 16) for v in pts[i + 1]), float(depth * k), max(1, int(round(width * (.5 + .5 * k)))), cv2.LINE_AA, 4)


def detail(age):
    """height (0.5 is level) and gloss for young, middle-aged and old skin"""
    rng = np.random.default_rng(3); k = {'young': 0, 'mid': 1, 'old': 2}[age]; old = (.15, .55, 1.)[k]; lum = lambda a: cv2.cvtColor(a, cv2.COLOR_BGR2GRAY); src = (load('ym2') + load('yf')) / 2 if k == 0 else load('mm') if k == 1 else (load('om') + load('oe')) / 2
    l = lum(src); hp = cv2.GaussianBlur(l, (0, 0), .7) - cv2.GaussianBlur(l, (0, 0), 7); hp = hp / (hp.std() + 1e-6); hgt = np.zeros((HH, W), np.float32); lay(np.clip(hp, -3, 3), hgt, cv2.INTER_CUBIC); hgt *= (.10, .16, .22)[k]; gl = np.full((HH, W), .46, np.float32); N = lambda c, ax=(1, 1), hh=HH, ww=W: noise(hh, ww, c, rng, ax)
    fine = sum(np.abs(N(3.4, ax)) for ax in ((3.2, .8), (.8, 3.2))) * .5; fine = fine - cv2.GaussianBlur(fine, (0, 0), 6); hgt += fine * (.055, .07, .085)[k]                # the fine net all skin has
    sl, u, t = atlas.back('head'); y = t - atlas.FY; ya = np.abs(y); hh, ww = u.shape; f = hgt[sl]; b, (x0, y0), s = atlas.BOX['head']; px = lambda U, Y: (x0 + (np.asarray(U) - b[0]) * s - sl[1].start, y0 + (atlas.warp(np.asarray(Y, float)) - atlas.warp(b[1] - atlas.FY)) * s - sl[0].start)
    lp = R.lips(u, ya); lip = st(1.25, .8, lp); nose = np.exp(-((u - .878) / .016) ** 2 - (ya / .020) ** 2); cheek = np.exp(-((u - .872) / .024) ** 2 - ((ya - .045) / .024) ** 2); brow = np.exp(-((u - .79) / .026) ** 2 - (ya / .06) ** 2); lid = np.exp(-((u - .838) / .012) ** 2 - ((ya - .036) / .022) ** 2); chin = np.exp(-((u - .945) / .016) ** 2 - (ya / .03) ** 2)
    # pores
    p = np.zeros((hh, ww), np.float32); step = 7.; gx, gy = np.meshgrid(np.arange(0, ww, step), np.arange(0, hh, step)); gx = gx + rng.uniform(-3, 3, gx.shape); gy = gy + rng.uniform(-3, 3, gy.shape)
    for a_, b_ in zip(gx.ravel(), gy.ravel()):
        i, j = int(b_), int(a_)
        if 0 <= i < hh and 0 <= j < ww: p[i, j] = rng.uniform(.4, 1.)
    p = cv2.GaussianBlur(p, (0, 0), 1.25); p /= p.max(); pore = np.clip(1.0 * nose + .8 * cheek + .45 * brow + .55 * chin + .16, 0, 1) * (1 - lip) * (1 - .85 * lid); f -= p * pore * (.34, .46, .52)[k]
    # folds of a face that has laughed and squinted
    q = np.zeros((hh, ww), np.float32)
    for m in (1, -1):
        for i in range(4): Y = np.linspace(-.004, .068 - .006 * i, 26) * m; U = .7685 + i * .0105 + .0022 * np.sin(Y * 90 * m + i * 1.7) + .0035 * (np.abs(Y) / .07) ** 2 + rng.normal(0, .00025, 26); line(q, np.stack(px(U, Y), 1), 2.6, .75 * (.45 + .55 * rng.random()))      # forehead
        line(q, np.stack(px(np.linspace(.806, .826, 14), m * (.0068 + .0014 * np.sin(np.linspace(0, 3, 14)))), 1), 3., .7)       # between the brows
        for i in range(6): a_ = np.radians(-42 + i * 17 + rng.uniform(-4, 4)); L = rng.uniform(.012, .024); r = np.linspace(.002, L, 12); line(q, np.stack(px(.8375 + np.sin(a_) * r + .0006 * np.sin(r * 700), m * (.0605 + np.cos(a_) * r)), 1), 1.9, .62 * rng.uniform(.6, 1))   # crow's feet
        for i in range(3): r = np.linspace(-1, 1, 20); line(q, np.stack(px(.8475 + i * .0042 - .0045 * r ** 2, m * (.037 + r * (.021 - i * .003))), 1), 2., .5 - i * .1)       # under the eye
        r = np.linspace(0, 1, 26); line(q, np.stack(px(.878 + r * .046, m * (.0215 + .026 * r ** .8 + .004 * np.sin(r * 3))), 1), 6., .55); line(q, np.stack(px(.915 + r * .022, m * (.036 + .006 * r)), 1), 3., .6)       # nose to mouth, and down from it
        for i in range(9): Y = m * rng.uniform(.004, .032); r = np.linspace(0, 1, 7); line(q, np.stack(px(.8955 - r * rng.uniform(.004, .009), Y * (1 + .08 * r)), 1), 1.4, .38)       # above the lip
    for i in range(3): Y = np.linspace(-.12, .12, 40); line(q, np.stack(px(.972 + i * .007 + .003 * np.cos(Y * 20 + i), Y), 1), 3.2, .7)       # neck
    q = cv2.GaussianBlur(q, (0, 0), 1.1) + .8 * cv2.GaussianBlur(q, (0, 0), 3.2); f -= q * old * .62
    # lips: little furrows from side to side of the edge, and no pores
    n = noise(hh, ww, 5.2, rng, (5., .75)); f += lip * (np.abs(n) * -.30 + .1 + .25 * np.clip(1 - lp, 0, 1)); hgt[sl] = f; g = gl[sl]
    g += .16 * nose + .10 * brow + .06 * chin + .10 * lid + .20 * lip - .10 * R.beard(u, ya) - p * pore * .2 + (.02, 0, -.05)[k]; g += .04 * noise(hh, ww, 30, rng); gl[sl] = g
    return np.clip(.5 + hgt * .30, 0, 1), np.clip(gl, 0, 1)


if __name__ == '__main__':
    out, names = sys.argv[1], sys.argv[2:] or [*WHO, 'young', 'mid', 'old']; os.makedirs(out, exist_ok=True)
    for n in names:
        if n in WHO: cv2.imwrite(f'{out}/{n}.png', (skin(n) * 255 + .5).astype(np.uint8))
        else: a, g = detail(n); cv2.imwrite(f'{out}/{n}.png', (np.dstack([a, a, a, g]) * 255 + .5).astype(np.uint8))
        print(n)
