"""The picture all hair in Ultra is cut from: eight locks side by side, from a dense mat to a few stray hairs. Roots at the top.
Red: how light each hair is. Green: how far to the front it lies. Alpha: hair or no hair.   python3 locks.py OUT.png"""
import sys
import numpy as np, cv2

W, HH, SS = 128, 1024, 4   # one lock, and how much larger it is drawn first
# hairs, thickness in pixels, how far they lean together at the tip, waves, how long the shortest are, how ragged
KINDS = [dict(n=300, w=1.4, pull=.0, wave=.012, least=.55, edge=.0),    # 0 mat, lies on the skin
         dict(n=170, w=1.5, pull=.35, wave=.016, least=.72, edge=.05),  # 1 full lock
         dict(n=120, w=1.4, pull=.55, wave=.022, least=.62, edge=.08),  # 2 lock that comes to a point
         dict(n=90, w=1.4, pull=.40, wave=.040, least=.55, edge=.10),   # 3 the same, wavy
         dict(n=48, w=1.3, pull=.25, wave=.035, least=.45, edge=.12),   # 4 loose
         dict(n=14, w=1.2, pull=.05, wave=.060, least=.40, edge=.12),   # 5 stray hairs
         dict(n=80, w=2.0, pull=.62, wave=.050, least=.40, edge=.12),   # 6 beard
         dict(n=9, w=3.2, pull=.10, wave=.020, least=.55, edge=.14)]    # 7 brows: few and thick, each to a point


def lock(k, rng):
    w, h = W * SS, HH; img = np.zeros((h, w, 4), np.float32); y = np.linspace(0, 1, 40)
    order = np.linspace(0, 1, k['n'])
    for i, z in enumerate(order):
        x0 = .04 + k['edge'] + (.92 - 2 * k['edge']) * (rng.beta(1.9, 1.9) if k['n'] > 10 else rng.random()); L = rng.uniform(k['least'], 1.); c = .5 + (x0 - .5) * (1 - k['pull']); ph = rng.uniform(0, 6.28); f = rng.uniform(.6, 1.6); clump = .5 + .16 * np.sin(6.28 * (x0 * 2 + ph * .02))
        x = x0 + (c - x0) * (y ** 1.4) + k['wave'] * np.sin(6.28 * f * y + ph) * y + (clump - x0) * .12 * k['pull'] * y + k['wave'] * .35 * np.sin(6.28 * f * 3.1 * y + ph * 2) * y
        x = np.clip(x, .03, .97); lum = np.clip(rng.normal(.72, .13) * (.70 + .42 * z), .2, 1.); r0 = rng.uniform(0, .075) if k['n'] > 10 else rng.uniform(0, .10); p = np.stack([x * w, (r0 + y * (L - r0)) * (h - 1)], 1)
        for s in range(39):   # thinner towards the tip
            t = (y[s] if k['n'] < 60 else max(y[s] - .5, 0) * 1.6); th = max(k['w'] * SS * (1 - .8 * min(t, 1)), 1.2)
            cv2.line(img, tuple(int(v * 16) for v in p[s]), tuple(int(v * 16) for v in p[s + 1]), (float(lum * (.94 + .06 * np.sin(s * .9 + ph))), float(z), 0., 1.), max(1, int(round(th))), cv2.LINE_AA, 4)
    a = img[..., 3:4]; q = cv2.resize(np.concatenate([img[..., :3] * a, a], 2), (W, HH), interpolation=cv2.INTER_AREA); q[..., :3] /= np.maximum(q[..., 3:4], 1e-3)
    # colour runs on under what is cut away, so that no dark rim appears from afar
    for _ in range(12): b = cv2.blur(np.concatenate([q[..., :3] * (q[..., 3:4] > .05), (q[..., 3:4] > .05).astype(np.float32)], 2), (9, 9)); m = q[..., 3] <= .05; q[m, :3] = (b[..., :3] / np.maximum(b[..., 3:4], 1e-3))[m]
    miss = q[..., 0] < .02; q[miss, 0] = .6; q[miss, 1] = .5; return q


if __name__ == '__main__':
    rng = np.random.default_rng(5); t = np.concatenate([lock(k, rng) for k in KINDS], 1); t[..., 2] = 0
    cv2.imwrite(sys.argv[1], (np.clip(t[..., [2, 1, 0, 3]], 0, 1) * 255).astype(np.uint8)); print([round(float((t[:, i * W:(i + 1) * W, 3] > .4).mean()), 2) for i in range(8)])
