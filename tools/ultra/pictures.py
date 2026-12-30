"""The pictures skins.py, locks.py and feathers.py drew -> webp for the game.   python3 pictures.py IN OUT [name...]"""
import os, sys
import numpy as np
from PIL import Image

src, out = sys.argv[1:3]; only = sys.argv[3:]; Image.MAX_IMAGE_PIXELS = None; os.makedirs(out, exist_ok=True)
BIG = {'mary', 'joseph', 'shepherd', 'elder', 'melchior', 'caspar', 'balthazar', 'angel_open'}   # the camera comes close to these
for f in sorted(os.listdir(src)):
    n = f[:-4]
    if not f.endswith('.png') or (only and n not in only): continue
    a = Image.open(f'{src}/{f}'); o = dict(quality=84)
    if n in ('young', 'mid', 'old'): b = np.array(a.convert('RGBA')); a = Image.fromarray(np.dstack([b[..., 0], b[..., 0], b[..., 3]]))
    elif n in ('locks', 'feathers'): o = dict(quality=88, alpha_quality=95, exact=True)
    elif n == 'teeth': a = a.convert('RGB').resize((512, 512), Image.LANCZOS)
    elif n == 'lash': a = a.resize((512, 512), Image.LANCZOS); o = dict(quality=88)
    else:
        a = a.convert('RGB')
        if n not in BIG: a = a.resize((2048, 1024), Image.LANCZOS)
    a.save(f'{out}/{n}.webp', method=4, **o); print(n, os.path.getsize(f'{out}/{n}.webp') // 1024, 'KB')
