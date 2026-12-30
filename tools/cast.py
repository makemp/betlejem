"""Everyone in the story: bodies, poses and wardrobe."""
MED = {'caucasian': .55, 'asian': .2, 'african': .25}; AFR = {'african': .9, 'caucasian': .1}
LEGS = {'thigh_l': {'dir': (.06, -1, .02)}, 'thigh_r': {'dir': (-.06, -1, .02)}, 'calf_l': {'dir': (.03, -1, -.05)}, 'calf_r': {'dir': (-.03, -1, -.05)}, 'foot_l': {'dir': (.22, -.45, 1)}, 'foot_r': {'dir': (-.22, -.45, 1)}}
KNEEL = {'thigh_l': {'dir': (.16, -.62, 1)}, 'thigh_r': {'dir': (-.16, -.62, 1)}, 'calf_l': {'dir': (.02, -.32, -1)}, 'calf_r': {'dir': (-.02, -.32, -1)}, 'foot_l': {'dir': (0, -.35, -1)}, 'foot_r': {'dir': (0, -.35, -1)}}
TALLKNEEL = {'thigh_l': {'dir': (.1, -1, .12)}, 'thigh_r': {'dir': (-.1, -1, .12)}, 'calf_l': {'dir': (.02, -.12, -1)}, 'calf_r': {'dir': (-.02, -.12, -1)}, 'foot_l': {'dir': (0, -.6, -1)}, 'foot_r': {'dir': (0, -.6, -1)}}
ONEKNEE = {'thigh_l': {'dir': (.18, -.12, 1)}, 'calf_l': {'dir': (.02, -1, .02)}, 'foot_l': {'dir': (.1, -.45, 1)}, 'thigh_r': {'dir': (-.1, -1, .05)}, 'calf_r': {'dir': (-.02, -.1, -1)}, 'foot_r': {'dir': (0, -.6, -1)}}
SIT = {'thigh_l': {'dir': (.2, -.02, 1)}, 'thigh_r': {'dir': (-.2, -.02, 1)}, 'calf_l': {'dir': (.04, -1, .12)}, 'calf_r': {'dir': (-.04, -1, -.05)}, 'foot_l': {'dir': (.2, -.45, 1)}, 'foot_r': {'dir': (-.2, -.45, 1)}}
FLY = {'thigh_l': {'dir': (.06, -1, .12)}, 'thigh_r': {'dir': (-.06, -1, -.1)}, 'calf_l': {'dir': (.02, -1, -.5)}, 'calf_r': {'dir': (-.02, -1, -.45)}, 'foot_l': {'dir': (.0, -1, .1)}, 'foot_r': {'dir': (0, -1, .1)}}
bend = lambda a, n=0, h=0, y=0, z=0: {'spine_01': {'rot': (a * .4, 0, 0)}, 'spine_02': {'rot': (a * .3, 0, 0)}, 'spine_03': {'rot': (a * .3, 0, 0)}, 'neck_01': {'rot': (n, 0, 0)}, 'head': {'rot': (h, y, z)}}
def side(s, pos=None, pole=None, up=None, low=None, hand=None, palm=None, curl=25):
    m = 1 if s == 'l' else -1; f = lambda v: (v[0] * m, v[1], v[2]); r = {'curl_' + s: curl}
    if pos: r['ik_' + s] = {'pos': f(pos), 'pole': f(pole or (.6, -1, -.3))}
    if up: r['upperarm_' + s] = {'dir': f(up)}
    if low: r['lowerarm_' + s] = {'dir': f(low)}
    if hand: r['hand_' + s] = {'dir': f(hand), **({'palm': f(palm)} if palm else {})}
    return r
both = lambda **k: {**side('l', **k), **side('r', **k)}
RELAX = both(up=(.44, -1, .02), low=(.3, -1, .24), hand=(.16, -1, .22), palm=(-1, 0, -.1))
# palms together, fingers closed and straight; `gap` keeps the two hands touching instead of passing through each other
FLAT = dict(index=1.5, middle=0, ring=-1.5, pinky=-4, thumb=(26, 16, 10), thumb_in=2, tip=8)
pray = lambda gap, y=.05, z=.27, d=(0, .88, .47): {k: v for k, v in {**both(pos=(gap, y, z), pole=(.8, -1, .1), hand=d, palm=(-1, 0, 0)), 'flat_l': FLAT, 'flat_r': FLAT}.items() if not k.startswith('curl')}
PRAY = pray(.0205, .06, .30)
MS = ('middleage_caucasian_male', 'middleage_lightskinned_male_diffuse.png'); OS = ('old_caucasian_male', 'old_lightskinned_male_diffuse.png'); YM = ('young_caucasian_male', 'young_lightskinned_male_diffuse.png')
YF = ('young_caucasian_female', 'young_lightskinned_female_diffuse.png'); MF = ('middleage_caucasian_female', 'middleage_lightskinned_female_diffuse.png'); OF = ('old_caucasian_female', 'old_lightskinned_female_diffuse.png'); BM = ('middleage_african_male', 'middleage_darkskinned_male_diffuse.png')
man = lambda y, mus={'average': .7, 'max': .3}, w='average', eth=MED, **d: dict(gender='male', age={'young': y, 'old': 1 - y}, eth=eth, muscle=mus, weight=w, detail={k.replace('__', '/').replace('_', '-'): v for k, v in d.items()})
woman = lambda y, w='average', extra=None: dict(gender='female', age={'young': y, 'old': 1 - y}, eth=MED, weight=w, detail=extra or {})
LIDS = lambda a: {'expression/units/caucasian/eye-left-closure': a, 'expression/units/caucasian/eye-right-closure': a}
TAN, OLIVE = '#e0bc9a', '#ecc9aa'
c = lambda color, **k: dict(color=color, **k)
MH_ = dict(n=500, len=.05, line=.745)
SHEP = dict(fringe=MH_, body=man(.8, {'average': .5, 'max': .5}, nose__nose_hump_incr=.35), skin=YM, sandals=True, wraps=True, sole=.014, band=dict(r=.008, w=.010), beard=dict(len=.04, n=1500),
    look=dict(robe=c('#94805c', fab='linen'), cape=c('#c9b48c', fab='fleece'), veil=c('#a4563a', fab='linen'), skin=c(TAN), wraps=c('#7d6c52', fab='hessian')))
CAST = {
 'shepherd': dict(SHEP, pose={**LEGS, **RELAX}, robe=dict(hem=.5, flare=.1, sleeve_r=.075, sleeve_len=.82, droop=.0, pleats=13, belt_w=.03), capes=[dict(len=.56, open=80, slope=52, shrink=-.02, bend=2.)], veil=dict(w=.52, l=.58)),
 'mary': dict(body=woman(1., extra={'expression/units/caucasian/mouth-corner-puller': .3, 'head/head-oval': .5, 'expression/units/caucasian/eyebrows-left-inner-up': .45, 'expression/units/caucasian/eyebrows-right-inner-up': .45, 'eyes/l-eye-scale-incr': .4, 'eyes/r-eye-scale-incr': .4, **LIDS(.36)}), skin=YF, hide_feet=True, pose={**KNEEL, **bend(12, 12, 14, -4, 3), **PRAY},
    robe=dict(mode='kneel', hem=0, sleeve_r=.09, droop=.05, sleeve_len=.95, belt_w=.016, flare=.16), capes=[dict(len=1.25, open=110, slope=44, bend=.4)], veil=dict(w=.62, l=.66, hairline=54, sweep=.25, bend=4, frames=70, smooth=14), parted=dict(line=21),
    look=dict(robe=c('#a8483e', fab='linen'), cape=c('#2f5590', fab='wool', trim='#c79a3e'), veil=c('#ece4d2', fab='linen'), skin=c('#f2d2b6'), fringe=c('#6b4329'), belt=c('#c9a258'))),
 'joseph': dict(body=man(.45, 'average', nose__nose_hump_incr=.3), skin=MS, sandals=True, sole=.014, pose={**LEGS, **bend(10, 8, 12, 6), **side('l', pos=(.03, .05, .17), hand=(-.9, .5, .3), palm=(0, 0, -1), curl=18), **side('r', pos=(.24, -.02, .30), hand=(-.1, .2, 1), palm=(-1, 0, 0), curl=66)},
    robe=dict(hem=.07, flare=.14, sleeve_r=.1, droop=.06, sleeve_len=.92, pleats=12), capes=[dict(len=1.18, open=100, slope=50, bend=.8)], beard=dict(len=.075, n=1700), hair='short02',
    look=dict(robe=c('#6f7a4e', fab='linen'), cape=c('#8a5a2c', fab='wool'), skin=c(TAN), beard=c('#4a3a2c'), hair=c('#8a7a6a'))),
 'melchior': dict(body=man(.05, 'average', nose__nose_hump_incr=.3), skin=OS, hide_feet=True, pose={**ONEKNEE, **bend(16, 4, 4), **both(pos=(.13, -.05, .40), pole=(.7, -1, 0), hand=(-.15, .1, 1), palm=(-.5, .8, 0), curl=22)},
    robe=dict(mode='kneel', hem=0, sleeve_r=.12, droop=.1, sleeve_len=.9, belt_w=.035), capes=[dict(len=1.45, open=110, slope=46, bend=.7)], beard=dict(len=.16, n=2300), hair='short04', crown=dict(peaks=8, h=.08, y=.12),
    look=dict(robe=c('#c9b27a', fab='jacquard', trim='#e0b04a'), cape=c('#7a1420', fab='velvet', trim='#e0b04a'), skin=c(OLIVE), beard=c('#d8d2c6'), hair=c('#d8d2c6'), belt=c('#d9a441', metal=1))),
 'caspar': dict(body=man(.6, {'average': .5, 'max': .5}), skin=MS, sandals=True, sole=.014, pose={**LEGS, **bend(6, 8, 10, -6), **both(pos=(.085, -.10, .32), pole=(.8, -1, -.1), hand=(-.5, .2, .8), palm=(-.7, .6, -.3), curl=30)},
    robe=dict(hem=.05, flare=.16, sleeve_r=.12, droop=.1, sleeve_len=.92, pleats=12, belt_w=.035), capes=[dict(len=1.3, open=100, slope=50, bend=.8)], beard=dict(len=.07, n=1900), hair='long01', crown=dict(peaks=6, h=.095, sharp=2.4, y=.12),
    look=dict(robe=c('#2f6b5a', fab='jacquard', trim='#e0b04a'), cape=c('#c8812e', fab='velvet', trim='#f0d080'), skin=c(TAN), beard=c('#5a2f18'), hair=c('#8a5a38'), belt=c('#d9a441', metal=1))),
 'balthazar': dict(body=man(.7, {'average': .4, 'max': .6}, eth=AFR), skin=BM, eth_expr='african', sandals=True, sole=.014, pose={**LEGS, **bend(9, 8, 10, 8), **side('l', pos=(.07, -.08, .32), hand=(-.5, .2, .8), palm=(-.4, .9, -.2), curl=26), **side('r', pos=(.03, .04, .17), hand=(.9, .4, .2), palm=(0, 0, -1), curl=14)},
    robe=dict(hem=.05, flare=.16, sleeve_r=.13, droop=.12, sleeve_len=.9, pleats=12, belt_w=.04), capes=[dict(len=1.3, open=105, slope=50, bend=.8)], beard=dict(len=.03, n=1600), turban=dict(rolls=[(.105, .020, .026, .004, -14), (.125, .024, .026, .008, -8), (.150, .024, .024, .000, -18), (.172, .030, .022, -.024, -10)]),
    look=dict(robe=c('#e6d8b8', fab='jacquard', trim='#d9a441'), cape=c('#4a2a78', fab='velvet', trim='#e0b04a'), turban=c('#f0e6cf', fab='linen'), skin=c('#f0dccb'), beard=c('#120c09'), belt=c('#d9a441', metal=1))),
 'angel_open': dict(body=dict(woman(1., extra={'mouth/mouth-angles-up': .3}), height=.3), skin=YF, fly=.45, pose={**FLY, **bend(4, 4, 6), **both(up=(.8, -.35, .25), low=(.65, .1, .75), hand=(.45, .35, .8), palm=(-.2, .9, .3), curl=10)},
    robe=dict(hem=.16, flare=.2, sleeve_r=.17, droop=.16, sleeve_len=.9, pleats=14, pleat_amp=.13, belt_w=.014, frames=46), hair='long01', look=dict(robe=c('#f4ecd8', fab='linen', trim='#e8c060'), skin=c('#fbe0c8'), hair=c('#e8b868'), belt=c('#e0b04a', metal=1))),
 'angel_pray': dict(body=dict(woman(1., extra={'mouth/mouth-angles-up': .3, **LIDS(.4)}), height=.2), skin=YF, fly=.45, pose={**FLY, **bend(8, 10, 12), **pray(.0218, .06, .30)},
    robe=dict(hem=.16, flare=.2, sleeve_r=.14, droop=.13, sleeve_len=.92, pleats=14, pleat_amp=.13, belt_w=.014, frames=46), hair='long01', look=dict(robe=c('#e8e4f0', fab='linen', trim='#e8c060'), skin=c('#fbe0c8'), hair=c('#a87848'), belt=c('#e0b04a', metal=1))),
 'elder': dict(fringe=MH_, body=man(.05), skin=OS, sandals=True, sole=.014, pose={**SIT, **bend(18, -4, -4, 10), **both(pos=(.10, -.12, .33), pole=(1, -.6, 0), hand=(-.4, -.2, .9), palm=(-.6, -.6, 0), curl=30)},
    robe=dict(mode='sit', hem=.16, drop=.3, sleeve_r=.09, droop=.05, sleeve_len=.92), capes=[dict(len=.95, open=110, slope=44, shrink=-.02, bend=1.5)], veil=dict(w=.58, l=.62), band=dict(r=.008, w=.01), beard=dict(len=.14, n=2000),
    look=dict(robe=c('#6e5f4a', fab='hessian'), cape=c('#a08a6a', fab='fleece'), veil=c('#d8ccb0', fab='linen'), skin=c(TAN), beard=c('#c9c2b4'), fringe=c('#b8b0a2'))),
 'boy': dict(body=dict(gender='male', age={'young': .45, 'child': .55}, eth=MED), skin=YM, sandals=True, sole=.014, pose={**SIT, **bend(8, 2, 4, -12), **side('l', pos=(.07, .03, .26), hand=(-.6, .5, .6), palm=(-.3, 0, -1), curl=36), **side('r', pos=(.0, -.05, .28), hand=(.6, .4, .7), palm=(.3, .2, -1), curl=36)},
    robe=dict(mode='sit', hem=.24, drop=.2, sleeve_r=.07, droop=.0, sleeve_len=.75), hair='short04', look=dict(robe=c('#a8683c', fab='linen'), skin=c(TAN), hair=c('#6a4a30'))),
 'watchman': dict(fringe=MH_, body=man(.6, {'max': 1.}), skin=MS, sandals=True, wraps=True, sole=.014, pose={**LEGS, **bend(0, 0, 2), **side('l', up=(.44, -1, .02), low=(.3, -1, .24), hand=(.16, -1, .22), palm=(-1, 0, -.1)), **side('r', pos=(.30, .0, .28), hand=(-.1, .2, 1), palm=(-1, 0, 0), curl=68)},
    robe=dict(hem=.42, flare=.09, sleeve_r=.075, sleeve_len=.7, droop=.0, pleats=12, belt_w=.045), capes=[dict(len=1.05, open=115, slope=52, bend=.8)], veil=dict(w=.54, l=.55), band=dict(r=.007, w=.014), beard=dict(len=.03, n=1500),
    look=dict(robe=c('#7a2f26', fab='wool'), cape=c('#3b3a38', fab='wool'), veil=c('#4a4038', fab='wool'), skin=c(TAN), wraps=c('#4a3a2a', fab='leather'), beard=c('#1c130d'), belt=c('#3a2214', fab='leather'))),
 'innkeeper': dict(fringe=MH_, body=man(.4, 'average', 'max'), skin=MS, sandals=True, sole=.014, pose={**LEGS, **bend(2, 0, 2), **both(pos=(.24, -.23, .13), pole=(1, -.2, -.5), hand=(-.8, -.5, .1), palm=(-.4, .2, -1), curl=30)},
    robe=dict(hem=.1, flare=.12, sleeve_r=.09, droop=.03, sleeve_len=.72, pleats=12, belt_w=.04), veil=dict(w=.5, l=.45), beard=dict(len=.05, n=1700),
    look=dict(robe=c('#8c7a9a', fab='linen'), veil=c('#e6dcc4', fab='linen'), skin=c(TAN), beard=c('#33231a'), belt=c('#8a3a24', fab='linen'))),
 'woman': dict(body=woman(.75), skin=YF, sandals=True, sole=.014, pose={**LEGS, **bend(2, 2, 2), **both(pos=(.10, -.16, .27), pole=(.8, -1, -.2), hand=(-.6, .1, .7), palm=(-.6, .6, -.3), curl=28)},
    robe=dict(hem=.06, flare=.15, sleeve_r=.1, droop=.06, sleeve_len=.9, pleats=13, belt_w=.03), veil=dict(w=.8, l=.8, hairline=56), fringe=dict(n=600, len=.13),
    look=dict(robe=c('#b07a3a', fab='linen'), veil=c('#5a7a78', fab='linen'), skin=c(OLIVE), fringe=c('#1c120c'), belt=c('#7a2b20', fab='linen'))),
 'grandmother': dict(body=woman(.0), skin=OF, sandals=True, sole=.014, pose={**SIT, **bend(20, 0, 0, 0), **both(pos=(.06, -.16, .30), pole=(1, -.5, 0), hand=(-.6, -.2, .7), palm=(-.4, -.7, 0), curl=30)},
    robe=dict(mode='sit', hem=.06, drop=.5, sleeve_r=.1, droop=.06, sleeve_len=.92), veil=dict(w=.8, l=.8, hairline=52), fringe=dict(n=500, len=.12),
    look=dict(robe=c('#4e4a56', fab='wool'), veil=c('#7a4a44', fab='wool'), skin=c(OLIVE), fringe=c('#b8b2a8'))),
 'baby': dict(body=dict(gender='male', age={'baby': 1.}, eth=MED, weight={'average': .4, 'max': .6}, detail={'expression/units/caucasian/mouth-corner-puller': .18, **LIDS(.92)}), skin=YF, sole=0, chest_r=.13, hide_feet=True, swaddle=True,
    pose={'thigh_l': {'dir': (-.05, -1, .05)}, 'thigh_r': {'dir': (.05, -1, .05)}, 'calf_l': {'dir': (0, -1, 0)}, 'calf_r': {'dir': (0, -1, 0)}, 'head': {'rot': (4, 14, 4)}, **both(up=(.12, -1, .1), low=(-.1, -1, .35), hand=(-.1, -1, .2))},
    look=dict(robe=c('#efe6d2', fab='linen'), skin=c('#ffe2d0'))),
}
