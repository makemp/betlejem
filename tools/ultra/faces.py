"""Ultra: a face of their own for everyone, on the bodies and in the poses of cast.py. The skeleton is not touched, so all movement fits."""
import copy
import numpy as np
import human as H

both = lambda n, w: {n.replace('*', 'l'): w, n.replace('*', 'r'): w * .92}      # nobody is quite the same on both sides
EX = 'expression/units/caucasian/'
FACE = {
    'shepherd': {'head/head-rectangular': .35, 'nose/nose-greek-incr': .25, 'nose/nose-scale-vert-incr': .2, 'chin/chin-width-incr': .2, **both('cheek/*-cheek-bones-incr', .45), **both('cheek/*-cheek-volume-decr', .25),
                 'eyebrows/eyebrows-trans-down': .2, 'nose/nose-width3-incr': .2, 'mouth/mouth-lowerlip-volume-incr': .2, 'neck/neck-scale-horiz-incr': .25, **both('eyes/*-eye-corner2-up', .2)},
    'elder': {'head/head-oval': .3, 'nose/nose-scale-vert-incr': .45, 'nose/nose-hump-incr': .55, 'nose/nose-volume-incr': .35, **both('eyes/*-eye-bag-incr', .55), **both('cheek/*-cheek-inner-decr', .5), **both('cheek/*-cheek-bones-incr', .4),
              **both('ears/*-ear-scale-vert-incr', .5), **both('ears/*-ear-lobe-incr', .5), 'head/head-fat-decr': .4, 'eyebrows/eyebrows-trans-down': .35, 'nose/nose-point-down': .3, 'neck/neck-scale-horiz-decr': .2, 'forehead/forehead-temple-decr': .3, **both('eyes/*-eye-height2-decr', .35)},
    'boy': {'head/head-round': .35, 'nose/nose-point-up': .3, 'nose/nose-scale-horiz-decr': .2, **both('eyes/*-eye-scale-incr', .35), **both('ears/*-ear-wing-incr', .45), **both('cheek/*-cheek-volume-incr', .25), 'chin/chin-width-decr': .2, 'eyebrows/eyebrows-angle-up': .2},
    'mary': {'nose/nose-scale-horiz-decr': .25, 'nose/nose-hump-incr': .08, **both('cheek/*-cheek-bones-incr', .2), 'mouth/mouth-lowerlip-volume-incr': .15, 'chin/chin-width-decr': .15},
    'joseph': {'head/head-rectangular': .5, 'nose/nose-curve-convex': .45, 'nose/nose-scale-vert-incr': .25, **both('cheek/*-cheek-bones-incr', .5), **both('cheek/*-cheek-inner-decr', .35), 'chin/chin-height-incr': .3, 'eyebrows/eyebrows-angle-up': .3,
               **both('eyes/*-eye-corner2-down', .35), **both('eyes/*-eye-bag-incr', .3), 'mouth/mouth-scale-horiz-incr': .2, 'neck/neck-scale-horiz-incr': .15},
    'melchior': {'head/head-oval': .5, 'nose/nose-scale-depth-incr': .45, 'nose/nose-point-down': .4, 'nose/nose-width1-decr': .3, **both('cheek/*-cheek-inner-decr', .4), **both('eyes/*-eye-bag-incr', .4), **both('cheek/*-cheek-bones-incr', .35), 'forehead/forehead-scale-vert-incr': .35,
                 **both('ears/*-ear-lobe-incr', .5), 'eyebrows/eyebrows-angle-up': .35, 'head/head-fat-decr': .3},
    'caspar': {'head/head-diamond': .5, 'nose/nose-greek-incr': .35, 'nose/nose-hump-incr': .35, 'nose/nose-width2-decr': .25, 'eyebrows/eyebrows-trans-down': .25, **both('eyes/*-eye-corner2-up', .35), **both('eyes/*-eye-scale-incr', .25), 'mouth/mouth-scale-horiz-decr': .15, 'chin/chin-prominent-incr': .35,
               **both('cheek/*-cheek-bones-incr', .4)},
    'balthazar': {'head/head-oval': .35, **both('cheek/*-cheek-bones-incr', .55), 'chin/chin-width-incr': .25, 'mouth/mouth-lowerlip-volume-incr': .3, 'mouth/mouth-upperlip-volume-incr': .2, 'nose/nose-width2-incr': .2, 'eyebrows/eyebrows-angle-up': .25, 'head/head-scale-vert-incr': .2},
    'angel_open': {'head/head-oval': .4, **both('eyes/*-eye-scale-incr', .35), 'nose/nose-scale-horiz-decr': .3, 'nose/nose-point-up': .15, **both('cheek/*-cheek-bones-incr', .35), 'mouth/mouth-upperlip-volume-incr': .25, 'mouth/mouth-lowerlip-volume-incr': .25, 'chin/chin-width-decr': .25, 'eyebrows/eyebrows-angle-up': .2},
    'angel_pray': {'head/head-invertedtriangular': .35, 'nose/nose-scale-horiz-decr': .2, 'nose/nose-greek-incr': .25, **both('eyes/*-eye-scale-incr', .3), 'mouth/mouth-lowerlip-volume-incr': .3, 'mouth/mouth-scale-horiz-decr': .15, **both('cheek/*-cheek-volume-incr', .2)},
    'watchman': {'head/head-square': .65, 'neck/neck-scale-horiz-incr': .5, 'nose/nose-width1-incr': .4, 'nose/nose-compression-compress': .35, 'nose/nose-scale-horiz-incr': .35, 'nose/nose-trans-out': .12, 'chin/chin-width-incr': .5, 'chin/chin-cleft-incr': .5, 'eyebrows/eyebrows-trans-down': .5, 'eyebrows/eyebrows-angle-down': .4,
                 **both('eyes/*-eye-scale-decr', .3), **both('cheek/*-cheek-bones-incr', .3), 'forehead/forehead-nubian-incr': .3},
    'innkeeper': {'head/head-round': .55, 'head/head-fat-incr': .75, 'neck/neck-double-incr': .7, 'nose/nose-volume-incr': .65, 'nose/nose-point-width-incr': .5, **both('cheek/*-cheek-volume-incr', .55), **both('eyes/*-eye-bag-incr', .5), **both('eyes/*-eye-height2-decr', .3), 'mouth/mouth-lowerlip-volume-incr': .4,
                  **both('ears/*-ear-lobe-incr', .4)},
    'woman': {'head/head-oval': .3, 'nose/nose-hump-incr': .3, 'nose/nose-scale-vert-incr': .15, **both('eyes/*-eye-scale-incr', .25), 'mouth/mouth-lowerlip-volume-incr': .35, 'mouth/mouth-scale-horiz-incr': .15, **both('cheek/*-cheek-bones-incr', .4), 'eyebrows/eyebrows-trans-down': .15},
    'grandmother': {'head/head-round': .25, 'nose/nose-point-down': .35, 'nose/nose-volume-incr': .3, **both('eyes/*-eye-bag-incr', .55), **both('cheek/*-cheek-inner-decr', .45), **both('ears/*-ear-lobe-incr', .5), 'mouth/mouth-scale-vert-decr': .3, 'chin/chin-prominent-incr': .3, 'mouth/mouth-laugh-lines-in': .4},
    'baby': {**both('cheek/*-cheek-volume-incr', .2)},
}


def reshape(name, V):
    V = V.copy()
    for t, w in FACE.get(name, {}).items():
        i, d = H.target(t); V[i] += d * .1 * w
    return V


# finer cloth, laid with more to spare; what is not named here stays as in cast.py
CLOTH = {'mary': {'robe': dict(vox=.0145, frames=48)}}


def people(name, S):
    S = copy.deepcopy(S); C = CLOTH.get(name, {})
    if 'robe' in S:
        R = S['robe']; R.update(dict(vox=.0125, frames=64, bend=.08, stiff=9, shrink=R.get('shrink', -.07) - .02, wsmooth=14)); R['hem'] = R.get('hem', .06) + (.05 if R.get('mode', 'stand') == 'stand' and R.get('hem', .06) < .12 else 0); R.update(C.get('robe', {}))
    for i, c in enumerate(S.get('capes', [])):
        c.update(dict(nt=132, step=.011, frames=64, bend=c.get('bend', .5) * .5)); c.update(C.get('cape', {}))
    if 'veil' in S: S['veil'].update(dict(res=.0105, frames=56, bend=S['veil'].get('bend', 1.2) * .4)); S['veil'].update(C.get('veil', {}))
    return S
