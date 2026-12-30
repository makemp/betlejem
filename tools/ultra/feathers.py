"""Eight feathers side by side, base at the top. Red: light and dark, green: height, alpha: feather or not.   python3 feathers.py OUT.png"""
import sys
import numpy as np, cv2
W, HH, SS = 128, 1024, 3
st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def feather(rng, long, down):
    w, h = W * SS, HH; y, x = np.mgrid[0:h, 0:w].astype(np.float32); y /= h; x = x / w * 2 - 1; bend = .10 * np.sin(y * 2.4 + rng.uniform(0, 1)) - .05; sh = .30 * long * st(0, 1, y) * .4 + bend; u = x - sh      # the shaft lies nearer to the leading side in long feathers
    lead, trail = .86 - .34 * long, .86; half = np.where(u < 0, lead, trail) * np.minimum(st(-.02, .16, y) * .8 + .2 * st(.1, .5, y), np.sqrt(np.clip(1 - ((y - .72) / .272) ** 2, 0, 1)) * (y > .72) + (y <= .72)); d = np.abs(u) / np.maximum(half, 1e-3)
    # barbs run from the shaft out and towards the tip, and part here and there
    k = y - np.abs(u) * (.115 + .05 * y); n = 150; f = np.interp(k * n, np.arange(-60, n + 60), cv2.GaussianBlur(rng.normal(0, 1, (1, n + 120)).astype(np.float32), (0, 0), 1.1)[0]) ; barb = .5 + .5 * np.sin(k * n * 6.283); a = (d < 1 + .02 * f).astype(np.float32)
    for _ in range(rng.integers(4, 8)):
        s, c, wd, dep = rng.choice([-1, 1]), rng.uniform(.16, .95), rng.uniform(.004, .012), rng.uniform(.25, .75); a *= 1 - ((np.sign(u) == s) & (np.abs(k - c + .10 * 0) < wd * np.clip((d - (1 - dep)) / dep, 0, 1))).astype(np.float32)
    loose = st(.24, .04, y) * down; a *= 1 - loose * (barb < .55) * (d > .25); a *= (y > .004); quill = np.exp(-(u / (.050 - .034 * y)) ** 2); a = np.maximum(a, (np.abs(u) < .040 - .026 * y) * (y < .985)); lum = .86 + .05 * f - .10 * (1 - barb) * (1 - quill) - .16 * st(.75, 1., d) * 0 + .06 * quill - .10 * st(.55, 1., y) * long; hgt = .46 + .13 * barb * (1 - quill) + .5 * quill + .16 * (1 - d) - .1 * np.clip(-f, 0, 2) * .4
    q = np.dstack([lum * a, hgt * a, a]); q = cv2.resize(q, (W, HH), interpolation=cv2.INTER_AREA); al = np.maximum(q[..., 2:], 1e-3); out = np.dstack([q[..., :1] / al, q[..., 1:2] / al, np.zeros((HH, W, 1)), q[..., 2:]]); m = q[..., 2] < .02; out[m, 0] = .8; out[m, 1] = .45; return out


if __name__ == '__main__':
    rng = np.random.default_rng(11); t = np.concatenate([feather(rng, l, d) for l, d in ((1, .4), (1, .5), (.6, .6), (.5, .7), (.2, .9), (.1, .9), (0, 1), (0, 1))], 1); cv2.imwrite(sys.argv[1], (np.clip(t[..., [2, 1, 0, 3]], 0, 1) * 255).astype(np.uint8))
