"""Where hair grows. u runs from the crown (.64) over the forehead (.77), eyes (.838) and mouth (.911) to the throat (.99); y is the way out from the middle of the face."""
import numpy as np
st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x) - a) / (b - a), 0, 1))
EDGE = {   # how far forward the hair reaches
    'man': ([0, .03, .05, .066, .078, .092, .105, .114, .124, .130, .168, .176, .19, .22, .28, .36], [.761, .759, .751, .749, .758, .784, .806, .832, .842, .806, .806, .846, .868, .878, .880, .872]),
    'high': ([0, .03, .05, .066, .078, .092, .105, .114, .124, .130, .168, .176, .19, .22, .28, .36], [.738, .735, .722, .722, .742, .778, .804, .832, .842, .806, .806, .846, .868, .878, .880, .872]),
    'woman': ([0, .03, .05, .066, .080, .092, .105, .114, .122, .130, .168, .176, .19, .22, .28, .36], [.770, .770, .769, .771, .780, .794, .804, .818, .822, .800, .802, .842, .862, .872, .874, .866])}


def hair(u, y, kind='man', soft=.012): e = EDGE[kind]; return st(-soft * .4, soft * .8, np.interp(y, *e) - u)


POLY = np.array([(.8875, 0), (.8875, .016), (.892, .030), (.900, .044), (.903, .060), (.890, .080), (.872, .096), (.852, .108), (.838, .114), (.838, .128), (.862, .133), (.900, .128), (.935, .112), (.958, .085), (.972, .05), (.976, 0)])


def lips(u, y): return ((u - .9112) / .0145) ** 2 + (y / .0245) ** 2


def beard(u, y, soft=.007):
    """1 well inside the beard, falling to 0 at its edge"""
    u, y = np.asarray(u, float), np.abs(np.asarray(y, float)); P = np.r_[POLY, POLY[::-1] * [1, -1]]; ins = np.zeros(u.shape, bool); d = np.full(u.shape, 9.)
    for i in range(len(P)):
        (x1, y1), (x2, y2) = P[i - 1], P[i]; ins ^= ((y1 > y) != (y2 > y)) & (u < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-12) + x1); t = np.clip(((u - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2 + 1e-12), 0, 1); d = np.minimum(d, np.hypot(u - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1)))
    bare = st(.9, 1.35, lips(u, y)); under = 1 - .35 * st(.012, .003, np.abs(u - .932)) * st(.030, .016, y) * st(.010, .017, y); return np.where(ins, st(0, soft, d), 0) * bare * under


mustache = lambda u, y: (u < .905) & (y < .05)
