"""The skin picture of Ultra: the same skin as MakeHuman's, laid out again so that faces and hands get most of the room."""
import numpy as np
import human as H

SIZE = (4096, 2048)
dom = H.W.argmax(1); name = lambda f: H.BONES[np.bincount(dom[[c[0] for c in f]]).argmax()]
FY, FH = .517, .152     # the middle of the face in the old picture, and how far it goes to either side with the ears


def pieces():
    """faces of the body by the piece of the new picture they are on"""
    F = H.GROUPS['body']; par = list(range(len(H.BASE_VT))); out = {}
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for f in F:
        for c in f[1:]: par[find(c[1])] = find(f[0][1])
    isl = {}
    for i, f in enumerate(F): isl.setdefault(find(f[0][1]), []).append(i)
    names = dict(zip(sorted(isl, key=lambda k: -len(isl[k])), ('body', 'head', 'hand_r', 'hand_l', 'foot_r', 'foot_l', 'mouth', 'socketL', 'socketR')))
    for r, fs in isl.items():
        for i in fs:
            k = names[r]
            if k == 'body': n = name(F[i]); s = n[-2:]; k = 'arm' + s if n.startswith(('lowerarm', 'hand')) else 'shin' + s if n.startswith(('calf', 'foot')) else 'thigh' + s if n.startswith('thigh') else 'chest'
            out.setdefault(k, []).append(i)
    return out


def warp(y):      # across the head: the face large, the back of the head small
    a = np.abs(y); k = .30; return np.sign(y) * np.where(a < FH, a, FH + (a - FH) * k)
def unwarp(y): a = np.abs(y); k = .30; return np.sign(y) * np.where(a < FH, a, FH + (a - FH) / k)


PIECES = pieces(); BOX = {}
def _boxes():
    F = H.GROUPS['body']; src = {}
    for k, fs in PIECES.items(): t = H.BASE_VT[[c[1] for i in fs for c in F[i]]]; src[k] = (t[:, 0].min(), 1 - t[:, 1].max(), t[:, 0].max(), 1 - t[:, 1].min())
    x0, y0, x1, y1 = src['head']; h = warp(y1 - FY) - warp(y0 - FY); s = min(2020 / (x1 - x0), 2020 / h); BOX['head'] = (src['head'], (14, 14), s)
    want = dict(hand_l=5000, hand_r=5000, foot_l=2900, foot_r=2900, arm_l=2400, arm_r=2400, shin_l=2200, shin_r=2200, chest=950, mouth=2000, socketL=3500, socketR=3500, thigh_l=500, thigh_r=500); x, y, row = 2060, 10, 0
    for k in sorted(want, key=lambda k: -(src[k][3] - src[k][1]) * want[k]):
        b = src[k]; w, h = (b[2] - b[0]) * want[k], (b[3] - b[1]) * want[k]
        if x + w > 4088: x, y, row = 2060, y + row + 10, 0
        assert y + h <= 2044, (k, x, y, w, h); BOX[k] = (b, (x, y), want[k]); x += w + 10; row = max(row, h)
_boxes()


def to(k, vt):
    """old place in the picture -> new place, both 0..1 with v upwards"""
    b, (x, y), s = BOX[k]; u, t = vt[:, 0], 1 - vt[:, 1]
    q = (y + (warp(t - FY) - warp(b[1] - FY)) * s) if k == 'head' else y + (t - b[1]) * s
    return np.stack([(x + (u - b[0]) * s) / SIZE[0], 1 - q / SIZE[1]], 1)


def back(k, w=SIZE[0], h=SIZE[1], pad=6):
    """for the pixels of one piece in a picture of w x h: which rows and columns they are, and where they come from (u, t downwards)"""
    b, (x, y), s = BOX[k]; f = w / SIZE[0]; hh = ((warp(b[3] - FY) - warp(b[1] - FY)) if k == 'head' else (b[3] - b[1])) * s; c0, c1, r0, r1 = int((x - pad) * f), int((x + (b[2] - b[0]) * s + pad) * f), int((y - pad) * f), int((y + hh + pad) * f)
    c0, r0, c1, r1 = max(c0, 0), max(r0, 0), min(c1, w), min(r1, h); X, Y = np.meshgrid((np.arange(c0, c1) + .5) / f, (np.arange(r0, r1) + .5) / f); u = b[0] + (X - x) / s; t = (Y - y) / s
    return (slice(r0, r1), slice(c0, c1)), u, (FY + unwarp(t + warp(b[1] - FY)) if k == 'head' else b[1] + t)


if __name__ == '__main__':
    for k, (b, at, s) in BOX.items(): print(k, len(PIECES[k]), 'at', [round(a) for a in at], 'size', round((b[2] - b[0]) * s), 'x', round((b[3] - b[1]) * s) if k != 'head' else round((warp(b[3] - FY) - warp(b[1] - FY)) * s), 'scale', round(s / 2048, 2))
