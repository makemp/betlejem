"""Blender headless: build one draped, rigged character.  blender -b -P build_char.py -- NAME OUTDIR [PREVIEWDIR]
With HD=1 in the environment only the clothes are made, of finer cloth, and saved to OUTDIR/NAME.npz for ultra/people.py"""
import sys, os, time, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy, bmesh, openvdb
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import human as H
from human import nrm, BI, BONES
from cast import CAST

a = sys.argv[sys.argv.index('--') + 1:]
NAME, OUT = a[0], a[1]; PREV = a[2] if len(a) > 2 else None
HD = bool(os.environ.get('HD')); S = CAST[NAME]; T0 = time.time(); rng = np.random.default_rng(abs(hash(NAME)) % 9999 if False else sum(map(ord, NAME)))
def log(*x): print(f'[{NAME} {time.time()-T0:5.1f}s]', *x, flush=True)

toB = lambda p: np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)
toG = lambda p: np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)
sc = bpy.context.scene
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene

# ------------------------------------------------------------------ body
V = H.morph(**S['body']); J = H.joints(V)
if HD: from ultra.faces import people, reshape; S = people(NAME, S); V = reshape(NAME, V)
G, P = H.pose(J, S.get('pose', {})); PV = H.skin(V, J, G, P)
if S.get('scale'): pass
bodyF = H.GROUPS['body']; used = np.array(sorted({c[0] for f in bodyF for c in f}))
lift = -PV[used][:, 1].min() + S.get('sole', .012) + S.get('fly', 0); PV[:, 1] += lift; P[:, 1] += lift
j = lambda n: P[BI[n]]
tri = lambda F: np.array([[f[0], f[k], f[k + 1]] for f in F for k in range(1, len(f) - 1)])
bodyT = tri([[c[0] for c in f] for f in bodyF]); bodyN = H.tri_normals(PV, bodyT)
dom = H.W.argmax(1)
ARMK = ('upperarm', 'lowerarm', 'hand', 'ik', 'curl', 'flat'); G3 = G[BI['spine_03']]
midspec = {k: v for k, v in S.get('pose', {}).items() if not k.startswith(ARMK)}
for s_, m_ in (('_l', 1), ('_r', -1)):
    midspec['upperarm' + s_] = {'dir': G3 @ np.array([.75 * m_, -.7, .02])}; midspec['lowerarm' + s_] = {'dir': G3 @ np.array([.66 * m_, -.7, .2])}
Gm, Pm = H.pose(J, midspec); PVm = H.skin(V, J, Gm, Pm); PVm[:, 1] += lift; Pm[:, 1] += lift; FIN = (G, P, PV); MID = (Gm, Pm, PVm)
log('posed, height', round(PV[used][:, 1].max(), 2))


def mesh_obj(name, p, faces):
    me = bpy.data.meshes.new(name); me.from_pydata(toB(np.asarray(p)).tolist(), [], [list(map(int, f)) for f in faces]); me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o


def co(o, ev=False):
    if ev: o = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = o.data; b = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', b); return toG(b.reshape(-1, 3))


def collider(o, thick=.006):
    m = o.modifiers.new('col', 'COLLISION'); o.collision.thickness_outer = thick; o.collision.thickness_inner = .03; o.collision.cloth_friction = 12; o.collision.damping = .6


bodyO = mesh_obj('body', PV[:used.max() + 1], [[c[0] for c in f] for f in bodyF]); collider(bodyO)
if S.get('fly'): sc.gravity = Vector(toB(np.array(S.get('wind', (0, -8.5, -3.5)), float)))
floor = mesh_obj('floor', [[-3, 0, -3], [-3, 0, 3], [3, 0, 3], [3, 0, -3]], [[0, 1, 2, 3]]); collider(floor, .004)
blocks = list(S.get('blocks', []))
if S.get('robe', {}).get('mode') == 'sit': h_ = j('pelvis')[1] - .11; blocks.append(((0, h_ / 2 - .01, j('pelvis')[2] - .04), (.2, h_ / 2, .17)))
for bx in blocks:   # seat etc: centre, half-size
    c, h = np.array(bx[0]), np.array(bx[1]); q = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]) * h + c
    collider(mesh_obj('blk', q, [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]))


def simulate(o, frames=42, pin=None, shrink=(-.06, .0), shrink_w=None, stiff=12, bend=.6, mass=.35, dist=.006, quality=6, selfc=False):
    m = o.modifiers.new('cloth', 'CLOTH'); s = m.settings
    s.quality = quality; s.mass = mass; s.tension_stiffness = s.compression_stiffness = stiff; s.shear_stiffness = stiff * .5; s.bending_stiffness = bend; s.air_damping = 2.5
    s.tension_damping = s.compression_damping = 12; s.bending_damping = 1
    if pin is not None:
        vg = o.vertex_groups.new(name='pin')
        for i, w in enumerate(pin):
            if w > 0: vg.add([i], float(w), 'REPLACE')
        s.vertex_group_mass = 'pin'; s.pin_stiffness = 1.
    s.shrink_min, s.shrink_max = shrink
    if shrink_w is not None:
        vg = o.vertex_groups.new(name='shr')
        for i, w in enumerate(shrink_w):
            if w > 0: vg.add([i], float(min(w, 1)), 'REPLACE')
        s.vertex_group_shrink = 'shr'
    c = m.collision_settings; c.use_collision = True; c.collision_quality = 3; c.distance_min = dist; c.impulse_clamp = 0
    c.use_self_collision = selfc; c.self_distance_min = .006
    m.point_cache.frame_start = 1; m.point_cache.frame_end = frames
    sc.frame_start = 1; sc.frame_end = frames
    for f in range(1, frames + 1): sc.frame_set(f)
    r = co(o, True); o.modifiers.clear(); sc.frame_set(1)
    o.data.vertices.foreach_set('co', toB(r).reshape(-1)); o.data.update(); return r


def bvh_of(p, faces): return BVHTree.FromPolygons([tuple(x) for x in p], [list(map(int, f)) for f in faces])
bodyBVH = bvh_of(PV[:used.max() + 1], [[c[0] for c in f] for f in bodyF])


def push_out(p, bvh, gap=.008, reach=.12):
    q = p.copy()
    for i, x in enumerate(p):
        c, n, _, d = bvh.find_nearest(Vector(x), reach)
        if c is not None:
            s = (Vector(x) - c).dot(n)
            if s < gap: q[i] = c + n * gap
    return q


def edges_of(o):
    e = np.empty(len(o.data.edges) * 2, int); o.data.edges.foreach_get('vertices', e); return e.reshape(-1, 2)


def smooth(o, p, it=1, k=.5, fix=None):
    """Laplacian smoothing where open borders only slide along themselves"""
    e = edges_of(o); cnt = {}
    for f in o.data.polygons:
        for a_, b_ in f.edge_keys: cnt[(a_, b_)] = cnt.get((a_, b_), 0) + 1
    single = np.array([cnt.get((min(x), max(x)), 0) == 1 for x in e.tolist()]); bd_ = np.zeros(len(p), bool); bd_[e[single].reshape(-1)] = True
    ei = e[~single]; keep_ = np.zeros(len(p), bool) if fix is None else fix
    for _ in range(it): q = lap(p, e, 1, k, bd_ | keep_); r = lap(p, e[single], 1, k, ~bd_ | keep_); p = np.where(bd_[:, None], r, q)
    return p


def lap(p, e, it=1, k=.5, fix=None):
    n = np.zeros(len(p)); np.add.at(n, e[:, 0], 1); np.add.at(n, e[:, 1], 1); n = np.maximum(n, 1)[:, None]
    for _ in range(it):
        s = np.zeros_like(p); np.add.at(s, e[:, 0], p[e[:, 1]]); np.add.at(s, e[:, 1], p[e[:, 0]]); q = p + (s / n - p) * k
        if fix is not None: q[fix] = p[fix]
        p = q
    return p


# ------------------------------------------------------------------ garments
smin = lambda x, y, k: np.minimum(x, y) - np.maximum(k - np.abs(x - y), 0) ** 2 / (4 * k)


def cone(p, a, b, ra, rb, drop=0., flare=0.):
    """tapered capsule, optionally extruded straight down by `drop` (scalar or (at a, at b)) like hanging cloth"""
    ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1); q = a + t[:, None] * ab; d = p - q; r = ra + (rb - ra) * t
    if np.any(drop):
        dr = drop if np.isscalar(drop) else drop[0] + (drop[1] - drop[0]) * t
        h = np.clip(-d[:, 1], 0, dr); d = d.copy(); d[:, 1] += h; r = r + flare * h
    return np.linalg.norm(d, axis=1) - r


def bone_radius(n, ax=None):
    v = PV[:used.max() + 1][dom[:used.max() + 1] == BI[n]]; a = j(n); b = j(H.NEXT[n]); ab = b - a; t = ((v - a) @ ab) / (ab @ ab)
    return np.percentile(np.linalg.norm(v - a - t[:, None] * ab, axis=1), 80)


def build_robe(R):
    global G, P, PV
    G, P, PV = MID
    try: o, uv, ch, pin, cin, n = robe_shape(R)
    finally: pm = P; gm = G; pvm = PV; G, P, PV = FIN
    p = co(o); PV = pvm; w = near_weights(p, 3, edges_of(o)); PV = FIN[2]; q = np.zeros_like(p)
    for i in range(len(BONES)):
        m = w[:, i] > 1e-5
        if m.any(): q[m] += w[m, i:i+1] * ((p[m] - pm[i]) @ (G[i] @ gm[i].T).T + P[i])
    q = smooth(o, q, 2, .4); q = push_out(q, bodyBVH, .008); o.data.vertices.foreach_set('co', toB(q).reshape(-1)); o.data.update()
    wy = P[BI['spine_01']] + G[BI['spine_01']] @ np.array([0, R.get('waist', .03), 0]); wn = G[BI['spine_01']] @ np.array([0, 1., 0]); log('robe verts', len(p))
    r = simulate(o, R.get('frames', 40), pin, (R.get('shrink', -.07), R.get('cinch', .28)), cin, stiff=R.get('stiff', 12), bend=R.get('bend', .35))
    r = push_out(r, bodyBVH, .004, .05); r = smooth(o, r, 1, .3, pin > 0)
    o.data.vertices.foreach_set('co', toB(r).reshape(-1)); o.data.update()
    log('robe draped'); return o, uv, ch, (wy, wn)


def robe_shape(R):
    bodyBVH = bvh_of(PV[:used.max() + 1], [[c[0] for c in f] for f in bodyF])
    e = R.get('ease', .025); hem = R.get('hem', .06); vox = R.get('vox', .019)
    rest = lambda n: V[:used.max() + 1][dom[:used.max() + 1] == BI[n]]
    lo = P.min(0) - .45; hi = P.max(0) + .3; lo[1] = -.06; n = np.ceil((hi - lo) / vox).astype(int)
    g = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing='ij'), -1).reshape(-1, 3) * vox + lo
    d = np.full(len(g), 9.)
    # torso: two offset lines give the oval section
    prev = None
    for b in ('pelvis', 'spine_01', 'spine_02', 'spine_03'):
        r = rest(b); c = J[BI[b]]; hx = np.percentile(np.abs(r[:, 0]), 93); zz = np.percentile(r[:, 2], [4, 96]); hz = (zz[1] - zz[0]) / 2
        if b == 'spine_03': hx = min(hx, .8 * abs(J[BI['upperarm_l']][0]) + .02)
        cen = (np.array([0, r[:, 1].mean(), zz.mean()]) - c) @ G[BI[b]].T + j(b); sx = G[BI[b]] @ np.array([max(hx - hz, .01), 0, 0]); cur = (cen, sx, hz + e)
        if prev:
            for s in (-1, 1): d = smin(d, cone(g, prev[0] + s * prev[1], cur[0] + s * cur[1], prev[2], cur[2]), .05)
            d = smin(d, cone(g, prev[0], cur[0], prev[2], cur[2]), .05)
        prev = cur
    d = smin(d, cone(g, prev[0], j('neck_01'), prev[2] * .8, .075), .06)
    trunk = d; limb = np.full(len(g), 9.)
    for s in '_l', '_r':
        ua, el, wr = j('upperarm' + s), j('lowerarm' + s), j('hand' + s); ru = bone_radius('upperarm' + s) + e
        d = smin(d, cone(g, prev[0] + (ua - prev[0]) * .3, ua, .1, ru), .07); end = R.get('sleeve_r', .085); wr2 = el + (wr - el) * R.get('sleeve_len', 1.02)
        drp = R.get('droop', .05)
        arm = smin(cone(g, ua, el, ru, ru * .96 + .01), cone(g, el, wr2 + (wr2 - el) * .12, ru * .96 + .01, end, (0, drp)), .03); d = smin(d, arm, .035); limb = np.minimum(limb, arm)
    pe = j('pelvis'); th = [j('thigh_l'), j('thigh_r')]; kn = [j('calf_l'), j('calf_r')]; an = [j('foot_l'), j('foot_r')]
    if R.get('mode', 'stand') == 'stand':
        r = rest('pelvis'); rx0 = np.percentile(np.abs(r[:, 0]), 96) + e + .01; rz0 = (np.percentile(r[:, 2], 96) - np.percentile(r[:, 2], 4)) / 2 + e + .01
        top = pe[1] + .02; t = np.clip((top - g[:, 1]) / (top - hem), 0, 1.1); fl = R.get('flare', .12)
        mid = (an[0] + an[1]) / 2; cx = pe[0] + (mid[0] - pe[0]) * t; cz = pe[2] - .0 + (mid[2] + .03 - pe[2]) * t
        x, z = g[:, 0] - cx, g[:, 2] - cz; th0 = np.arctan2(x, z); ph = R.get('pleats', 12)
        w = 1 + R.get('pleat_amp', .1) * t ** .8 * (np.sin(ph * th0 + 1.7 * np.sin(2 * th0 + .6)) + .4 * np.sin((ph * 2 + 1) * th0 + 2))
        spread = abs(an[0][0] - an[1][0]) / 2
        rx, rz = (rx0 + (fl + max(spread - .1, 0)) * t) * w, (rz0 + (fl + .02) * t) * w
        s = (np.sqrt((x / rx) ** 2 + (z / rz) ** 2) - 1) * np.minimum(rx, rz); s = np.maximum(s, g[:, 1] - top - .05); d = smin(d, s, .05); trunk = np.minimum(trunk, s)
    else:
        drop = R.get('drop', 1.)
        for k in np.linspace(0, 1, 5):
            a, b, c = th[0] + (th[1] - th[0]) * k, kn[0] + (kn[1] - kn[0]) * k, an[0] + (an[1] - an[0]) * k
            sag = .03 * math.sin(math.pi * k)
            a = a - [0, sag, 0]; b = b - [0, sag, 0]
            d = smin(d, cone(g, a, b, .13 + e, .085 + e, drop, R.get('flare', .12)), .06)
            if HD: trunk = np.minimum(trunk, cone(g, a, b, .13 + e, .085 + e, drop, R.get('flare', .12)))
            if R['mode'] == 'kneel': d = smin(d, cone(g, b, c, .075 + e, .085 + e, drop, .1), .07)
            elif R['mode'] == 'sit': d = smin(d, cone(g, b, b + (c - b) * R.get('shin', .75), .08 + e, .09 + e), .07)
    grid = openvdb.FloatGrid(9.); grid.copyFromArray(d.reshape(n).astype(np.float32)); pts, quads = grid.convertToQuads(isovalue=0.)
    pts = pts * vox + lo; bm = bmesh.new(); vs = [bm.verts.new(p) for p in toB(pts)]
    for q in quads:
        try: bm.faces.new([vs[i] for i in q])
        except ValueError: pass
    def cut(c, nn, keep=None):
        fs = [f for f in bm.faces if keep is None or keep(toG(np.array(f.calc_center_median())))]
        ge = list({v for f in fs for v in f.verts}) + list({e for f in fs for e in f.edges}) + fs
        r = bmesh.ops.bisect_plane(bm, geom=ge, dist=.004, plane_co=Vector(toB(np.array(c, float))), plane_no=Vector(toB(np.array(nn, float))))
        kill = [f for f in bm.faces if (toG(np.array(f.calc_center_median())) - c) @ np.array(nn) > 0 and (keep is None or keep(toG(np.array(f.calc_center_median()))))]
        bmesh.ops.delete(bm, geom=kill, context='FACES')
    nk, hd = j('neck_01'), j('head'); up = G[BI['spine_03']] @ np.array([0, 1., 0]); fw = G[BI['spine_03']] @ np.array([0, 0, 1.])
    cut(nk + up * R.get('neck', -.005) , nrm(up - fw * R.get('neck_tilt', .3)), lambda p: np.linalg.norm(p - nk) < .23 and (p - j('spine_03')) @ up > .12)
    def sleeve(p):   # is this part of a sleeve, not of the robe behind it? The old models are cut without asking
        if not HD: return True
        k = tuple(np.clip(np.round((p - lo) / vox).astype(int), 0, n - 1)); return limb.reshape(n)[k] < trunk.reshape(n)[k]
    past = min(.6, R.get('sleeve_len', 1.02) - .15) if HD else .6
    for s in '_l', '_r':
        el, wr = j('lowerarm' + s), j('hand' + s); dd = nrm(wr - el); L = np.linalg.norm(wr - el); c = el + dd * L * R.get('sleeve_len', 1.02)
        cut(c, dd, lambda p, c=c, dd=dd, el=el, L=L: (p - el) @ dd > past * L and np.linalg.norm((p - c) - dd * ((p - c) @ dd)) < R.get('sleeve_r', .085) + R.get('droop', .05) + .035 and abs((p - c) @ dd) < .2 and sleeve(p))
    cut(np.array([0, hem if R.get('mode', 'stand') == 'stand' else max(hem, .012), 0]), np.array([0, -1., 0]))
    # keep the biggest island
    bm.verts.ensure_lookup_table(); seen = set(); best = []
    for v0 in bm.verts:
        if v0 in seen: continue
        st, isl = [v0], []; seen.add(v0)
        while st:
            v = st.pop(); isl.append(v)
            for ed in v.link_edges:
                w = ed.other_vert(v)
                if w not in seen: seen.add(w); st.append(w)
        if len(isl) > len(best): best = isl
    bs = set(best); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in bs], context='VERTS')
    if HD:   # a robe has four openings: neck, sleeves and hem. Any other is where a sleeve touched it, and is closed
        rim = {e for e in bm.edges if e.is_boundary}; loops = []
        while rim:
            st, l = [rim.pop()], []
            while st:
                x = st.pop(); l.append(x)
                for v in x.verts:
                    for y in v.link_edges:
                        if y in rim: rim.discard(y); st.append(y)
            loops.append(l)
        loops.sort(key=lambda l: -sum(x.calc_length() for x in l)); log('openings', [round(sum(x.calc_length() for x in l), 2) for l in loops])
        for l in loops[4:]: r = bmesh.ops.holes_fill(bm, edges=l, sides=0); bmesh.ops.triangulate(bm, faces=r['faces'])
    bmesh.ops.dissolve_degenerate(bm, dist=.002, edges=bm.edges); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('robe'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('robe', me); sc.collection.objects.link(o)
    p = push_out(co(o), bodyBVH); o.data.vertices.foreach_set('co', toB(p).reshape(-1))
    # charts for UVs, cinch at the waist
    ch = np.zeros(len(p), int); uv = np.zeros((len(p), 2)); pc = P[BI['spine_01']]; loc = (p - pc) @ G[BI['spine_01']]
    uv[:, 0] = np.abs(np.arctan2(loc[:, 0], loc[:, 2])) * .2; uv[:, 1] = p[:, 1] if R.get('mode', 'stand') == 'stand' else loc[:, 1]
    for k, s in enumerate(('_l', '_r')):
        ua, el, wr = j('upperarm' + s), j('lowerarm' + s), j('hand' + s)
        d1, d2 = cone(p, ua, el, .0, .0), cone(p, el, wr + (wr - el) * .3, 0., 0.); near = np.minimum(d1, d2)
        dt = cone(p, j('spine_01'), j('spine_03'), 0., 0.); m = (near < .15) & (near < dt * .72); ch[m] = k + 1
        ax = nrm(wr - ua); q = p[m] - ua; al = q @ ax; rr = q - al[:, None] * ax; f = nrm(np.cross(ax, [0, 0, 1.])); f2 = np.cross(ax, f)
        uv[m] = np.stack([np.abs(np.arctan2(rr @ f, rr @ f2)) * .09, al], 1)
    wy = P[BI['spine_01']] + G[BI['spine_01']] @ np.array([0, R.get('waist', .03), 0]); wn = G[BI['spine_01']] @ np.array([0, 1., 0])
    h = (p - wy) @ wn; cin = np.exp(-(h / .035) ** 2) * (ch == 0) if R.get('belt', True) else np.zeros(len(p))
    pin = np.zeros(len(p)); nd = np.linalg.norm(p - nk, axis=1); pin[(nd < .13) & (p[:, 1] > nk[1] - .1)] = 1.
    return o, uv, ch, pin, cin, n


def grid_sheet(name, P2, UV, flip=False):
    n, m = P2.shape[:2]; F = [[i*m+k, i*m+k+1, (i+1)*m+k+1, (i+1)*m+k][::-1 if flip else 1] for i in range(n-1) for k in range(m-1)]
    return mesh_obj(name, P2.reshape(-1, 3), F), UV.reshape(-1, 2)


def march(x, pref, n, ds, coll, gap=.013, spread=None):
    """walk n steps along direction pref(k, x); when the collider is in the way slide along its surface"""
    out = [x]
    for k in range(1, n):
        d = nrm(pref(k, x)); q = x + d * ds
        for _ in range(3):
            c, nn, _, dist = coll.find_nearest(Vector(q), .1)
            if c is None: break
            nn = np.array(nn); c = np.array(c); s = (q - c) @ nn
            if s >= gap or dist > .06 and s < 0: break
            q = c + nn * gap; v = q - x; L = np.linalg.norm(v); q = x + (v / L if L > 1e-5 else d) * ds
        if q[1] < .013:
            h = d * [1, 0, 1]; h = nrm(h) if np.linalg.norm(h) > .05 else nrm(spread) if spread is not None else np.array([0, 0, -1.])
            q = x + h * ds; q[1] = .013 + .003 * (k % 3)
        out.append(q); x = q
    return np.array(out)


def build_cape(C, coll):
    """open-front mantle hanging from the shoulders"""
    nk = j('neck_01') + G[BI['spine_03']] @ np.array([0, C.get('up', .0), C.get('back', -.012)]); L = C.get('len', 1.1); op = math.radians(C.get('open', 70)); al = math.radians(C.get('slope', 42))
    nt = C.get('nt', 64); ns = int(L / C.get('step', .022)); Gs = G[BI['spine_03']]; axU = nrm(Gs @ np.array([0, 1., 0]) * .5 + np.array([0, .5, 0]))
    X = nrm(np.cross([0, 1., 0], Gs @ np.array([0, 0, 1.]))); Z = np.cross(X, axU); th = np.linspace(-math.pi + op / 2, math.pi - op / 2, nt) ; s = np.linspace(0, L, ns)
    r0 = C.get('r0', .082); A = np.zeros((nt, ns, 3)); U = np.zeros((nt, ns, 2)); ds = L / (ns - 1)
    for i, t in enumerate(th):    # t=0 is the back
        dirv = nrm((X * math.sin(t) - Z * math.cos(t)) * [1, 0, 1]); a1 = al * (1 + .12 * math.sin(9 * t + 1.))
        def pref(k, x): a_ = a1 * (1 if k * ds < .2 else .55); return dirv * math.sin(a_) + np.array([0, -math.cos(a_), 0])
        x0 = nk + (X * math.sin(t) - Z * math.cos(t)) * r0; c_, n_, _, d_ = coll.find_nearest(Vector(x0), .12)
        if c_ is not None and (x0 - np.array(c_)) @ np.array(n_) < .01: x0 = np.array(c_) + np.array(n_) * .01
        A[i] = march(x0, pref, ns, ds, coll, spread=dirv); U[i] = np.c_[np.full(ns, t * .55), s]
    B_ = A.copy()
    for _ in range(12 if HD else 4): B_[1:-1, 1:-1] = (A[1:-1, 1:-1] * 2 + A[2:, 1:-1] + A[:-2, 1:-1] + A[1:-1, 2:] + A[1:-1, :-2]) / 6; A = B_.copy()
    o, uv = grid_sheet(C.get('name', 'cape'), A, U, True); p = push_out(co(o), coll, .010, .1); o.data.vertices.foreach_set('co', toB(p).reshape(-1)); o.data.update()
    pin = np.zeros((nt, ns)); pin[:, 0] = 1; pin[:, 1] = .6
    if C.get('clasp', True): pin[[0, -1], :3] = 1
    r = simulate(o, C.get('frames', 46), pin.reshape(-1), (C.get('shrink', -.04), 0), stiff=C.get('stiff', 12), bend=C.get('bend', .5), dist=.008)
    r = push_out(r, coll, .006, .06); r = smooth(o, r, 2, .35); r = push_out(r, coll, .005, .04)
    o.data.vertices.foreach_set('co', toB(r).reshape(-1)); o.data.update()
    edge = np.zeros((nt, ns)); w = np.arange(nt); edge[:] = np.minimum(np.minimum(w, nt - 1 - w)[:, None] * (.02 * L), (L - s)[None, :])
    log(C.get('name', 'cape'), 'draped', len(r)); return o, uv, edge.reshape(-1)


def build_veil(C, coll):
    """a rectangular cloth laid over the skull from the hairline back, sides falling freely, then simulated"""
    hb = BI['head']; Gh = G[hb]; loc2w = lambda q: Gh @ np.asarray(q, float) + j('head'); cen = np.array([0, .085, .012]); gap = C.get('gap', .012)
    def hit(d):
        o_ = loc2w(cen + np.asarray(d) * .4); r = bodyBVH.ray_cast(Vector(o_), Vector(Gh @ -np.asarray(d, float)), .5); return .4 - r[3] if r[0] is not None else .1
    wd, ln = C.get('w', .95), C.get('l', .95); st = C.get('res', .019); ny, nx = int(ln / st), int(wd / st) | 1; a0 = math.radians(C.get('hairline', 52)); prof = []
    for a_ in np.linspace(a0, math.radians(178), 60): d = np.array([0, math.sin(a_), math.cos(a_)]); prof.append(cen + d * (hit(d) + gap))
    prof = np.array(prof); prof[:, 1:] = np.apply_along_axis(lambda v: np.convolve(np.pad(v, 3, 'edge'), np.ones(7) / 7, 'valid'), 0, prof[:, 1:]); sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]
    hw = max(hit((1, .35, 0)), hit((1, .1, .1))) + gap + .004; dn = Gh.T @ np.array([0, -1., 0]); A = np.zeros((ny, nx, 3)); U = np.zeros((ny, nx, 2))
    for a_ in range(ny):
        sy = a_ * st
        if sy < sl[-1]: c = np.array([np.interp(sy, sl, prof[:, k]) for k in range(3)]); e_ = .01; c2 = np.array([np.interp(sy + e_, sl, prof[:, k]) for k in range(3)]); tg = nrm(c2 - c + 1e-9)
        else: c = prof[-1] + dn * (sy - sl[-1]) + np.array([0, 0, -.12 * (sy - sl[-1])]); tg = dn
        N_ = nrm(np.cross([1., 0, 0], tg)); N_ = -N_ if N_[1] < -.2 or (N_[2] > 0 and sy > .15) else N_
        bk_ = min(max(sy - .16, 0) / .15, 1); w_ = hw * (1 + .25 * bk_)
        for b_ in range(nx):
            sx = (b_ - nx // 2) * st; q = abs(sx) / w_; sg = math.copysign(1, sx); drop_ = w_ * .8
            if q < 1.35: t = q / 1.35 * math.pi / 2; x = w_ * math.sin(t); y = drop_ * (1 - math.cos(t)); p_ = c - N_ * y * (1 - bk_ * .5) + np.array([sg * x, 0, 0])
            else: p_ = None
            A[a_, b_] = loc2w(p_) if p_ is not None else np.nan; U[a_, b_] = (sx, sy)
    bh = P[BI['neck_01']]; ok = ~np.isnan(A[:, :, 0]); ytop = j('head')[1] - .02
    for a_ in range(ny):
        for sg in (-1, 1):    # hang what is left over the shoulders
            ii = [b_ for b_ in (range(nx // 2, nx) if sg > 0 else range(nx // 2, -1, -1)) if not ok[a_, b_]]
            if not ii: continue
            x0 = A[a_, ii[0] - sg]; out_ = nrm((x0 - bh) * [1, 0, 1] + 1e-6); fw_ = -C.get('sweep', .3) if a_ * st < .2 else -.1
            A[a_, ii] = march(x0, lambda k, x: out_ * (.06 if x[1] > ytop else .3) + np.array([0, -1., 0]) + Gh @ np.array([0, 0, fw_ if x[1] > ytop else 0.]), len(ii) + 1, st, coll, spread=out_)[1:]
    # rows that already fell down the back follow the surface too
    kb = int(np.searchsorted(np.arange(ny) * st, sl[-1]))
    for b_ in range(nx):
        if kb < ny and ok[kb - 1, b_]:
            x0 = A[kb - 1, b_]; A[kb - 1:, b_] = march(x0, lambda k, x: np.array([0, -1., 0]) + Gh @ np.array([0, 0, -.25]), ny - kb + 1, st, coll)
    B_ = A.copy()
    for _ in range(9 if HD else 3): B_[1:-1, 1:-1] = (A[1:-1, 1:-1] * 2 + A[2:, 1:-1] + A[:-2, 1:-1] + A[1:-1, 2:] + A[1:-1, :-2]) / 6; A = B_.copy()
    W3 = A.reshape(-1, 3); W3 = push_out(W3, coll, .010, .08); W3[:, 1] = np.maximum(W3[:, 1], .02)
    o, uv = grid_sheet(C.get('name', 'veil'), W3.reshape(ny, nx, 3), U, C.get('flip', False)); sx = np.abs(np.arange(nx) - nx // 2) * st; pin = np.zeros((ny, nx)); pin[0, sx < C.get('pin', .1)] = 1; pin[1:9, sx < .035] = 1
    q = simulate(o, C.get('frames', 40), pin.reshape(-1), (C.get('shrink', -.01), 0), stiff=C.get('stiff', 12), bend=C.get('bend', 1.2), dist=.007, mass=.25)
    q = push_out(q, coll, .006, .06); q = smooth(o, q, 2, .35); q = smooth(o, q, C.get('smooth', 0), .35, ok.reshape(-1)); q = push_out(q, coll, .005, .04)   # the part that hangs free may be ironed; the part lying on the head keeps its shape
    o.data.vertices.foreach_set('co', toB(q).reshape(-1)); o.data.update(); wx = np.arange(nx); wy = np.arange(ny)
    edge = np.minimum(np.minimum(wx, nx - 1 - wx)[None, :], np.minimum(wy, ny - 1 - wy)[:, None]) * st
    log(C.get('name', 'veil'), 'draped', len(q)); return o, uv, edge.reshape(-1).astype(float)


def ring(pts, c, axis, hh, off, prof, nseg=56, seg_r=None, wob=0., fwd=None):
    """band around the cross-section of pts: prof = list of (radial, height)"""
    ax = nrm(axis); f = np.array(fwd if fwd is not None else [0, 0, 1.]); f = nrm(f - ax * (f @ ax)); s = np.cross(ax, f); q = pts - c; h = q @ ax; m = np.abs(h) < hh; q = q[m]
    an = np.arctan2(q @ s, q @ f); rr = np.hypot(q @ s, q @ f); m = rr < (seg_r or .34); an, rr = an[m], rr[m]; R = np.zeros(nseg); t = np.linspace(-math.pi, math.pi, nseg, endpoint=False)
    for i, x in enumerate(t):
        dd = np.abs((an - x + math.pi) % (2 * math.pi) - math.pi); w = dd < .16; R[i] = np.percentile(rr[w], 88) if w.any() else np.nan
    R = np.where(np.isnan(R), np.nanmean(R), R)
    for _ in range(3): R = (np.roll(R, 1) + 2 * R + np.roll(R, -1)) / 4
    k = len(prof); PP = np.array([[c + (f * math.cos(x) + s * math.sin(x)) * (R[i] + off + pr[0]) + ax * (pr[1] + wob * math.sin(2 * x + 1)) for pr in prof] for i, x in enumerate(t)])
    F = [[((i+1) % nseg)*k+b, ((i+1) % nseg)*k+(b+1) % k, i*k+(b+1) % k, i*k+b] for i in range(nseg) for b in range(k)]
    uv = np.array([[x * .15, b / k * .1] for x in t for b in range(k)]); return PP.reshape(-1, 3), F, uv, t, R


meshes = []   # (name, P, faces, uv, weights, extra colour channels)
tube = lambda r, w, n=8: [(r * math.cos(2 * math.pi * i / n), w * math.sin(2 * math.pi * i / n)) for i in range(n)]
vis_pts = [PV[:used.max() + 1]]; coll_faces = [[c[0] for c in f] for f in bodyF]; coll_p = PV[:used.max() + 1]


def near_weights(p, it=0, e=None):
    """copy skin weights from the closest body/helper vertices"""
    src = np.r_[used, np.array(sorted({c[0] for g in ('helper-tights', 'helper-skirt') for f in H.GROUPS[g] for c in f}))]; from mathutils.kdtree import KDTree
    kd = KDTree(len(src)); [kd.insert(PV[i], k) for k, i in enumerate(src)]; kd.balance(); w = np.zeros((len(p), len(BONES)))
    for i, x in enumerate(p):
        for (_, k, d) in kd.find_n(x, 5): w[i] += H.W[src[k]] / (d + .01) ** 2
    w /= w.sum(1, keepdims=True)
    if it: w = lap(w, e, it, .6)
    return w


robe = None
if 'robe' in S:
    robe, uvR, chR, waist = build_robe(S['robe']); pR = co(robe); FR = [list(f.vertices) for f in robe.data.polygons]; wR = near_weights(pR, S['robe'].get('wsmooth', 6), edges_of(robe))
    collider(robe, .006); coll_faces = coll_faces + [[i + len(coll_p) for i in f] for f in FR]; coll_p = np.r_[coll_p, pR]
    hemd = np.full(len(pR), 9.); bm = bmesh.new(); bm.from_mesh(robe.data); bnd = np.array([v.co[:] for v in bm.verts if v.is_boundary]); bm.free()
    if len(bnd):
        bg = toG(bnd); hemd = np.array([np.sqrt(((bg - x) ** 2).sum(1).min()) for x in pR])
    meshes.append(('robe', pR, FR, uvR, wR, hemd, chR))
    if S['robe'].get('belt', True):
        c, nn = waist; b = S['robe'].get('belt_w', .028); q, F, uv, *_ = ring(pR[chR == 0], c, nn, .02, .003, tube(.008, b), fwd=G[BI['spine_01']] @ np.array([0, 0, 1.]))
        meshes.append(('belt', q, F, uv, near_weights(q), None, None))
if 'swaddle' in S:   # the infant: wrapped from the chest down in crossing linen bands
    ch_, pe, ft = j('spine_03') * .35 + j('neck_01') * .65, j('pelvis'), (j('foot_l') + j('foot_r')) / 2; r_ = np.percentile(np.abs(V[used][dom[used] == BI['spine_02']][:, 0]), 90) * 1.08
    lo = P.min(0) - .15; hi = P.max(0) + .1; vox = .0065; n = np.ceil((hi - lo) / vox).astype(int); g = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing='ij'), -1).reshape(-1, 3) * vox + lo
    sh_ = (j('upperarm_l') + j('upperarm_r')) / 2; d = smin(smin(cone(g, j('upperarm_l') * .8 + sh_ * .2, j('upperarm_r') * .8 + sh_ * .2, r_ * .52, r_ * .52), cone(g, j('lowerarm_l') * .9 + pe * .1, j('lowerarm_r') * .9 + pe * .1, r_ * .5, r_ * .5), .05), cone(g, ch_, pe, r_ * 1.02, r_ * 1.12), .05); d = smin(d, cone(g, pe, ft, r_ * 1.12, r_ * .62), .06); x_ = g - pe; th_ = np.arctan2(x_[:, 0], x_[:, 2]); hh = x_[:, 1]
    f1 = np.modf((hh * 15 + np.sin(th_) * .55 + 100))[0]; f2 = np.modf((hh * 15 - np.sin(th_) * .55 + 100.5))[0]; lay = np.where(np.sin(hh * 47) * np.cos(th_) > 0, f1, f2); d = d - .009 * lay ** .7
    grid = openvdb.FloatGrid(9.); grid.copyFromArray(d.reshape(n).astype(np.float32)); pts, quads = grid.convertToQuads(isovalue=0.); pts = pts * vox + lo; top_ = ch_[1] - .012
    kf = quads.tolist(); us = np.unique(kf); mp = np.full(len(pts), -1); mp[us] = np.arange(len(us)); p = pts[us]; F = mp[np.array(kf)].tolist()
    nm = H.tri_normals(p, tri(F)); 
    if (nm * (p - pe)).sum(1).mean() < 0: F = [f[::-1] for f in F]
    meshes.append(('robe', p, F, np.c_[th_[:1].repeat(len(p)) * 0 + np.abs(np.arctan2(p[:, 0] - pe[0], p[:, 2] - pe[2])) * r_, p[:, 1]], near_weights(p), None, None))
def hull(p, vox=.02, r=5):
    """the outline of all points with narrow gaps filled in, so that a cloak hangs over an arm and does not get caught behind it"""
    e = np.concatenate([p] + [(p[a_] + p[b_]) / 2 for a_, b_ in (np.array([(f[k - 1], f[k]) for f in coll_faces for k in range(len(f))]).T,)]); lo = e.min(0) - vox * (r + 5); n = np.ceil((e.max(0) - lo) / vox).astype(int) + r + 5
    g = np.zeros(n, bool); g[tuple(np.round((e - lo) / vox).astype(int).T)] = True
    ball = [(x, y, z) for x in range(-r, r + 1) for y in range(-r, r + 1) for z in range(-r, r + 1) if x * x + y * y + z * z <= r * r]
    def grow(q): o_ = np.zeros_like(q); [np.logical_or(o_, np.roll(q, b, (0, 1, 2)), out=o_) for b in ball]; return o_
    d = (~grow(~grow(g))).astype(np.float32)
    for _ in range(2):
        for ax in range(3): d = (np.roll(d, 1, ax) + 2 * d + np.roll(d, -1, ax)) / 4
    gr = openvdb.FloatGrid(0.); gr.copyFromArray(d); q, f = gr.convertToQuads(isovalue=.38); q = q * vox + lo; f = f.tolist(); t = tri(f); N = H.tri_normals(q, t)
    if (N * (q - q.mean(0))).sum() < 0: f = [x[::-1] for x in f]
    return q, f


for C in S.get('capes', []):
    if HD:   # hung over the outline first; the folds of what is underneath press through afterwards
        hp, hf = hull(coll_p); [setattr(m, 'show_viewport', False) for o in sc.objects for m in o.modifiers if m.type == 'COLLISION' and o.name != 'floor']; [setattr(o.collision, 'use', False) for o in sc.objects if o.collision and o.name != 'floor']
        ho = mesh_obj('hull', hp, hf); collider(ho, .004); ho.collision.cloth_friction = 3; cb = bvh_of(hp, hf)
    else: cb = bvh_of(coll_p, coll_faces)
    o, uv, ed = build_cape(C, cb); p = co(o); F = [list(f.vertices) for f in o.data.polygons]; collider(o, .006)
    meshes.append((C.get('name', 'cape'), p, F, uv, near_weights(p, C.get('wsmooth', 14), edges_of(o)), ed, None)); coll_faces = coll_faces + [[i + len(coll_p) for i in f] for f in F]; coll_p = np.r_[coll_p, p]
if 'veil' in S:
    C = S['veil']; cb = bvh_of(coll_p, coll_faces); o, uv, ed = build_veil(C, cb); p = co(o); F = [list(f.vertices) for f in o.data.polygons]
    meshes.append(('veil', p, F, uv, near_weights(p, 10, edges_of(o)), ed, None)); vis_pts.append(p)
headW = np.zeros(len(BONES)); headW[BI['head']] = 1
def on_head(item, name, off, prof, y, tilt=0, hh=.02, wob=0.):
    Gh = G[BI['head']]; c = j('head') + Gh @ np.array([0, y, .0]); ax = Gh @ (H.euler(tilt) @ np.array([0, 1., 0])); allp = np.concatenate(vis_pts); allp = allp[np.linalg.norm(allp - c, axis=1) < .2]
    q, F, uv, t, R = ring(allp, c, ax, hh, off, prof, seg_r=.17, wob=wob, fwd=Gh @ np.array([0, 0, 1.])); meshes.append((name, q, F, uv, np.tile(headW, (len(q), 1)), None, None)); return c, ax, t, R
if 'band' in S: B = S['band']; on_head(B, 'band', .001, tube(B.get('r', .008), B.get('w', .012)), B.get('y', .125), B.get('tilt', -14), wob=.002)
if 'crown' in S:
    B = S['crown']; Gh = G[BI['head']]; allp = np.concatenate(vis_pts); c = j('head') + Gh @ np.array([0, B.get('y', .135), 0.]); ax = Gh @ (H.euler(B.get('tilt', -8)) @ np.array([0, 1., 0])); allp = allp[np.linalg.norm(allp - c, axis=1) < .2]
    ns = 96; _, _, _, t, R = ring(allp, c, ax, .02, 0, tube(.01, .01), nseg=ns, seg_r=.17, fwd=Gh @ np.array([0, 0, 1.])); f = nrm(Gh @ np.array([0, 0, 1.]) - ax * ((Gh @ np.array([0, 0, 1.])) @ ax)); s = np.cross(ax, f)
    pk = B.get('peaks', 8); hb, ht = B.get('base', .035), B.get('h', .075); q, F, uv = [], [], []
    for i, x in enumerate(t):
        ph = (x / (2 * math.pi) * pk) % 1; tri_ = 1 - abs(2 * ph - 1); top = hb + (ht - hb) * tri_ ** B.get('sharp', 1.6); d = f * math.cos(x) + s * math.sin(x); r = R[i] + .006
        rows = [(0, 0), (.004, .0), (.004, .006), (.0015, .009), (.0015, hb - .008), (.004, hb - .005), (.004, hb), (.0015, hb + .002), (.004 + .1 * max(top - hb, 0), max(top, hb + .003)), (.0 + .1 * max(top - hb, 0), max(top, hb + .003)), (-.001, hb)]
        for b, (dr, y) in enumerate(rows): q.append(c + d * (r + dr) + ax * y); uv.append((x * .15, y))
    k = len(rows); F = [[((i+1) % ns)*k+b, ((i+1) % ns)*k+(b+1) % k, i*k+(b+1) % k, i*k+b] for i in range(ns) for b in range(k)]
    meshes.append(('crown', np.array(q), F, np.array(uv), np.tile(headW, (len(q), 1)), None, None))
    # jewels: small domes on the band
    q, F, uv = [], [], []
    for i in range(pk):
        x = (i + .5) / pk * 2 * math.pi - math.pi; ii = int(round((x + math.pi) / (2 * math.pi) * ns)) % ns; d = f * math.cos(x) + s * math.sin(x); e2 = np.cross(ax, d); cc = c + d * (R[ii] + .009) + ax * hb * .5; b0 = len(q); m = 8
        for a_ in range(3):
            r_ = (.009, .0065, .0)[a_]; h_ = (0, .004, .006)[a_]
            for b in range(m): q.append(cc + (e2 * math.cos(b/m*6.2832) + ax * math.sin(b/m*6.2832)) * r_ + d * h_); uv.append((0, 0))
        F += [[b0+a_*m+b, b0+a_*m+(b+1) % m, b0+(a_+1)*m+(b+1) % m, b0+(a_+1)*m+b] for a_ in range(2) for b in range(m)]
    meshes.append(('jewel', np.array(q), F, np.array(uv), np.tile(headW, (len(q), 1)), None, None))
if 'turban' in S:
    B = S['turban']
    for i, (y, r, w, off, tl) in enumerate(B['rolls']): on_head(B, 'turban', off, tube(r, w, 10), y, tl, wob=.004 * (-1) ** i)

if HD:   # the rest is done by ultra/people.py, which is quick, so hair and faces can be changed without draping again
    np.savez_compressed(f'{OUT}/{NAME}.npz', names=np.array([m[0] for m in meshes]), P=P, G=G, PV=PV, V=V, J=J, waist=np.array(waist if robe is not None else np.zeros((2, 3))),
        **{f'{i}_{k}': np.asarray(v) for i, m in enumerate(meshes) for k, v in (('P', m[1]), ('T', tri(m[2])), ('uv', m[3]), ('w', m[4]), *((('edge', m[5]),) if m[5] is not None else ()), *((('chart', m[6]),) if m[6] is not None else ()))})
    log('clothes saved', {m[0]: len(m[2]) for m in meshes}); sys.exit()

# ------------------------------------------------------------------ visible skin, eyes, brows, hair, beard
bv = used.max() + 1; vis = np.zeros(bv, bool); hemY = S['robe'].get('hem', .06) if 'robe' in S else 9.; mode = S.get('robe', {}).get('mode', 'stand')
for n in BONES:
    m = dom[:bv] == BI[n]; b = n.split('_')[0]
    if b in ('head', 'neck', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky'): vis |= m
    elif b in ('foot', 'ball'): vis |= m & (not S.get('hide_feet', False))
    elif b == 'lowerarm':
        s = n[-2:]; el, wr = j(n), j('hand' + s); t = ((PV[:bv] - el) @ (wr - el)) / ((wr - el) @ (wr - el)); vis |= m & (t > S.get('robe', {}).get('sleeve_len', 1.) - .55)
    elif b == 'calf': vis |= m & (hemY > .2 or mode == 'sit') & (not S.get('hide_feet', False))
    elif b == 'thigh' and hemY > .4: vis |= m & (PV[:bv, 1] < hemY + .12)
vis |= (np.linalg.norm(PV[:bv] - j('neck_01'), axis=1) < S.get('chest_r', .17))
if 'swaddle' in S: vis = np.isin(dom[:bv], [BI['head'], BI['neck_01']])
if S.get('nude'): vis[:] = True
moF = {}; ev = S.get('eth_expr', 'caucasian')
def morph_d(ts):
    d = np.zeros_like(V)
    for t, w in ts:
        i, x = H.target(t); d[i] += x * .1 * w
    q = np.zeros_like(V); hb = H.W[:, [BI['head'], BI['neck_01']]].sum(1)[:, None]; return (d @ G[BI['head']].T) * hb
eu = f'expression/units/{ev}/'; MD = {'open': morph_d([(eu + 'mouth-open', .75)]), 'blink': morph_d([(eu + 'eye-left-closure', 1), (eu + 'eye-right-closure', 1)])}
def add_uvmesh(name, p, vt, F, w, wear=None, off=None, md=None):
    """split vertices where UVs differ"""
    key, vid, q = {}, [], []
    for f in F:
        for c in f:
            if c not in key: key[c] = len(vid); vid.append(c)
    T = tri([[key[c] for c in f] for f in F]); ix = np.array([c[0] for c in vid]); uv = vt[[c[1] for c in vid]]
    e = {'src': ix, 'T': T, 'uv': uv, 'P': p[ix], 'w': w[ix], 'name': name}
    if md: e['morphs'] = {k: d[ix] for k, d in md.items()}
    return e
feet = np.zeros(bv, bool)
for s in '_l', '_r': feet |= np.isin(dom[:bv], [BI['foot' + s], BI['ball' + s]])
shins = np.isin(dom[:bv], [BI['calf_l'], BI['calf_r']])
PB = PV.copy()
wear = S.get('footwear')
bodyVN = bodyN
skinF, bootF, wrapF = [], [], []
for f in bodyF:
    ix = [c[0] for c in f]
    if not vis[ix].any(): continue
    if wear and feet[ix].all(): bootF.append(f)
    elif wear and S.get('wraps') and (shins[ix] | feet[ix]).all(): wrapF.append(f)
    else: skinF.append(f)
split = [add_uvmesh('skin', PV, H.BASE_VT, skinF, H.W, md=MD if S.get('face', True) else None)]
if bootF:
    q = PV + bodyN * .006; q[:, 1] = np.where(PV[:, 1] < .035, PV[:, 1] - .008, q[:, 1]); split.append(add_uvmesh('boots', q, H.BASE_VT, bootF, H.W))
if wrapF: split.append(add_uvmesh('wraps', PV + bodyN * .009, H.BASE_VT, wrapF, H.W))
if S.get('sandals'):
    Q, F, UV, WW = [], [], [], []
    for s in '_l', '_r':
        ft, bl = j('foot' + s), j('ball' + s); m = np.where(np.isin(dom[:bv], [BI['foot' + s], BI['ball' + s]]))[0]; fp_ = PV[m]; ax = nrm((bl - ft) * [1, 0, 1]); fp2 = fp_[fp_[:, 1] < .05]
        q2 = fp2[:, [0, 2]]; from mathutils.geometry import convex_hull_2d; hl = q2[convex_hull_2d([tuple(x) for x in q2])]; c = hl.mean(0); hl = c + (hl - c) * 1.05; n = len(hl); b0 = sum(len(x) for x in Q)
        Q.append(np.r_[np.c_[hl[:, 0], np.full(n, .0), hl[:, 1]], np.c_[hl[:, 0], np.full(n, S.get('sole', .014) + .002), hl[:, 1]]]); F += [[b0 + i, b0 + (i + 1) % n, b0 + n + (i + 1) % n, b0 + n + i] for i in range(n)] + [[b0 + n + i for i in range(n)], [b0 + i for i in range(n)][::-1]]; UV.append(np.zeros((2 * n, 2))); w = np.zeros(len(BONES)); w[BI['foot' + s]] = 1; WW.append(np.tile(w, (2 * n, 1)))
        for c, a_ in ((ft + ax * .10 + [0, -.045, 0], nrm(ax + [0, -.25, 0])), (ft + ax * .06 + [0, -.03, 0], nrm(ax + [0, -.5, 0])), (ft + [0, .035, 0], np.array([0, 1., 0]))):
            q, f, uv, *_ = ring(PV[:bv][shins | feet], c, a_, .012, .001, tube(.0025, .009, 6), nseg=28, seg_r=.085, fwd=[1, 0, 0]); b0 = sum(len(x) for x in Q); Q.append(q); F += [[i + b0 for i in g] for g in f]; UV.append(uv); WW.append(near_weights(q))
    meshes.append(('sandals', np.concatenate(Q), F, np.concatenate(UV), np.concatenate(WW), None, None))
def proxy(name, path, md=False, push=0.):
    p, vt, F, ix, bw = H.load_mhclo(path, V); w = (H.W[ix] * bw[:, :, None]).sum(1); w = np.clip(w, 0, None); w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    q = H.skin(p, J, G, P - [0, 0, 0], w) if False else None
    out = np.zeros_like(p)
    for i in range(len(BONES)):
        m = w[:, i] > 1e-5
        if m.any(): out[m] += w[m, i:i+1] * ((p[m] - J[i]) @ G[i].T + P[i])
    M = {k: (d[ix] * bw[:, :, None]).sum(1) for k, d in MD.items()} if md else None
    return add_uvmesh(name, out, vt, F, w, md=M)
if S.get('face', True):
    split.append(proxy('eyes', H.SYS('eyes/low-poly/low-poly.mhclo'))); split.append(proxy('brows', H.SYS(f'eyebrows/{S.get("brow","eyebrow001")}/{S.get("brow","eyebrow001")}.mhclo'), True)); split.append(proxy('lashes', H.SYS('eyelashes/eyelashes01/eyelashes01.mhclo'), True))
if 'hair' in S: split.append(proxy('hair', H.SYS(f'hair/{S["hair"]}/{S["hair"]}.mhclo')))

uv1 = np.zeros((bv, 2))
for f in bodyF:
    for c in f: uv1[c[0]] = H.BASE_VT[c[1]]
POLY = np.array([(.889, 0), (.889, .03), (.9, .042), (.904, .062), (.888, .088), (.866, .108), (.858, .122), (.885, .13), (.925, .118), (.96, .09), (.98, .05), (.985, 0)])
def in_beard(u, vv):
    x, y = u, np.abs(1 - vv - .517); r = np.zeros(len(u), bool); n = len(POLY)
    for i in range(n):
        (x1, y1), (x2, y2) = POLY[i], POLY[(i + 1) % n]; c = ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-12) + x1); r ^= c
    lips = ((x - .911) / .0165) ** 2 + (y / .03) ** 2 < 1; return r & ~lips
def cards(name, n, sel, length, width, dirf, segs=5, curl=.3, comb=None):
    T = bodyT[(np.isin(dom[bodyT], [BI['head'], BI['neck_01']])).all(1)]; ar = np.linalg.norm(np.cross(PV[T[:, 1]] - PV[T[:, 0]], PV[T[:, 2]] - PV[T[:, 0]]), axis=1)
    k = rng.choice(len(T), n * 30, p=ar / ar.sum()); b = rng.dirichlet([1, 1, 1], len(k)); t = T[k]; u = (uv1[t] * b[:, :, None]).sum(1); p = (PV[t] * b[:, :, None]).sum(1); nn = (bodyN[t] * b[:, :, None]).sum(1)
    m = sel(u); p, nn, u, t, b = p[m][:n], nn[m][:n], u[m][:n], t[m][:n], b[m][:n]; Gh = G[BI['head']]; Q, UV, C, F, NN, WW, src = [], [], [], [], [], [], []
    for i in range(len(p)):
        d, L = dirf(u[i], nn[i]); L *= rng.uniform(.7, 1.1); d = nrm(d + rng.normal(0, .13, 3)); side = nrm(np.cross(d, nn[i]) + rng.normal(0, .25, 3)); x = p[i] + nn[i] * .0005; col = int(rng.integers(4)); b0 = len(Q); sh = rng.uniform(.75, 1.15); tw = rng.normal(0, curl)
        nq = len(Q); bad = False
        for s in range(segs + 1):
            if comb is not None:
                lc = Gh.T @ (x - j('head')); bad |= lc[1] < .072 and lc[2] > .035
            h = s / segs; w = width * (1 - .55 * h * h); Q += [x - side * w / 2, x + side * w / 2]; UV += [(col / 4 + .01, h), (col / 4 + .24, h)]; c = sh * (.45 + .55 * min(h * 2.2, 1)); C += [c, c]; nb = nrm(nn[i] + d * .15); NN += [nb, nb]
            x = x + d * L / segs
            if comb is not None:
                c_, n_, _, _ = bodyBVH.find_nearest(Vector(x), .1)
                if c_ is not None: x = np.array(c_) + np.array(n_) * comb * (.4 + .6 * min(h * 3, 1)) * rng.uniform(.8, 1.2); d = nrm(d - np.array(n_) * (d @ np.array(n_)))
                d = nrm(d + np.array([0, -.12, 0])); continue
            d = nrm(d + np.array([0, -.22, 0]) + side * tw * .3 + nn[i] * (.05 if h < .3 else -.05))
        if bad: del Q[nq:], UV[nq:], C[nq:], NN[nq:]; continue
        F += [[b0 + 2 * s, b0 + 2 * s + 1, b0 + 2 * s + 3, b0 + 2 * s + 2] for s in range(segs)]; w_ = (H.W[t[i]] * b[i][:, None]).sum(0); WW += [w_] * (2 * segs + 2); src += [(t[i], b[i])] * (2 * segs + 2)
    e = {'name': name, 'P': np.array(Q), 'T': tri(F), 'uv': np.array(UV), 'w': np.array(WW), 'N': np.array(NN), 'c': np.array(C)}
    e['morphs'] = {k: np.array([(d[a_] * b_[:, None]).sum(0) for a_, b_ in src]) for k, d in MD.items()}; return e
if 'beard' in S:
    B = S['beard']; L = B.get('len', .06); Gh = G[BI['head']]
    def bd(u, n):
        l = Gh.T @ n; y = abs(1 - u[1] - .517); chin = np.clip((u[0] - .915) / .04, 0, 1) * np.clip(1 - y / .09, 0, 1); mus = u[0] < .905 and y < .05
        if mus: return Gh @ np.array([l[0] * 3. + np.sign(l[0]) * .5, -.75, .25]), min(L, .05) * .5
        return Gh @ np.array([l[0] * .2, -1., .25]) * .9 + n * .55 + np.array([0, -.25, 0]), L * (.42 + .75 * chin)
    split.append(cards('beard', B.get('n', 1300), lambda u: in_beard(u[:, 0], u[:, 1]), L, B.get('w', .0065), bd))
if S.get('fringe'):   # combed hair visible between the forehead and a veil or scarf
    B = S['fringe']; Gh = G[BI['head']]
    def fs(u): x, y = u[:, 0], np.abs(1 - u[:, 1] - .517); return (x > .66) & (x < B.get('line', .755) + 2.2 * np.clip(y - .075, 0, .04)) & (y < B.get('side', .112))
    def fd(u, n): l = Gh.T @ n; return Gh @ np.array([(1 if l[0] > 0 else -1) * 1.2, -.35, -.35]), B.get('len', .12)
    split.append(cards('fringe', B.get('n', 900), fs, .1, .009, fd, segs=6, curl=0, comb=.007))
def parted(C):
    """long hair parted in the middle: even locks laid side by side from the hairline back, combed over the temples and tucked under the veil, so that no scalp shows"""
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9); Gh = G[BI['head']]; w2l = lambda x: (np.asarray(x) - j('head')) @ Gh; cen = np.array([0, .085, .012]); nv, nt, line = 36, 29, C.get('line', 36)
    hf = [[c[0] for c in f] for f in bodyF if np.isin(dom[[c[0] for c in f]], [BI['head'], BI['neck_01']]).all()]; skull = BVHTree.FromPolygons([tuple(x) for x in w2l(PV[:bv])], hf)
    vm = next((m for m in meshes if m[0] == 'veil'), None); cloth = bvh_of(w2l(vm[1]), vm[2]) if vm else None
    ang = lambda q: np.stack([np.sin(np.radians(q[..., 0])) * np.cos(np.radians(q[..., 1])), np.sin(np.radians(q[..., 1])), np.cos(np.radians(q[..., 0])) * np.cos(np.radians(q[..., 1]))], -1)
    # (degrees round from the nose, degrees up) of the lock along the hairline, and of the last one hidden under the veil
    LO = np.array([(0, line), (17, line - 4), (37, line - 20), (56, line - 43), (76, line - 64), (98, line - 80), (124, line - 92)], float); HI = np.array([(0, 82), (62, 76), (84, 63), (94, 46), (104, 26), (117, 2), (134, -28)], float)
    def row(v):
        K = ang(LO) * (1 - v) + ang(HI) * v; K = np.r_[[2 * K[0] - K[1]], K, [2 * K[-1] - K[-2]]]; x = np.linspace(0, len(LO) - 1 - 1e-6, nt); i = x.astype(int); u = (x - i)[:, None]; p0, p1, p2, p3 = K[i], K[i + 1], K[i + 2], K[i + 3]
        return unit(.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3))
    blur = lambda R, n: R if n == 0 else blur((lambda q: (4 * q[1:-1, 1:-1] + 2 * (q[2:, 1:-1] + q[:-2, 1:-1] + q[1:-1, 2:] + q[1:-1, :-2]) + q[2:, 2:] + q[:-2, :-2] + q[2:, :-2] + q[:-2, 2:]) / 16)(np.pad(R, 1, 'edge')), n - 1)
    D0 = np.stack([row(v) for v in np.linspace(0, 1, nv)]); vv, tt = np.meshgrid(np.linspace(0, 1, nv), np.linspace(0, 1, nt), indexing='ij'); st = lambda x: (lambda q: q * q * (3 - 2 * q))(np.clip(x, 0, 1)); sides = {}
    for sg in (1, -1):
        D = D0 * [sg, 1, 1]; R = np.full((nv, nt), np.nan); M = np.full((nv, nt), 9.)
        for q in np.ndindex(nv, nt):
            r = skull.ray_cast(Vector(cen + D[q] * .3), Vector(-D[q]), .3)
            if r[0] is not None: R[q] = .3 - r[3]
            r = cloth.ray_cast(Vector(cen + D[q] * .05), Vector(D[q]), .2) if cloth else (None,)
            if r[0] is not None: M[q] = .05 + r[3]
        R = np.where(np.isnan(R), np.nanmedian(R), R); base = blur(np.maximum(blur(R, 6), R), 2)   # over the ear in one soft curve
        Z = base + .0015 + C.get('vol', .0065) * st(tt / .22) * (.3 + .7 * st(vv / .3)) + C.get('wave', .0018) * np.sin(6.283 * (tt * 3.1 + vv * .9)) * st(tt / .25)
        under = blur((M < 1).astype(float), 1); L_ = np.where(M < 1, M - .0045, 9.); L_ = np.minimum.reduce([np.pad(L_, 3, 'edge')[3 + a_:nv + 3 + a_, 3 + b_:nt + 3 + b_] for a_ in range(-3, 4) for b_ in (-1, 0, 1)]); Z = np.where(L_ < Z, np.maximum(L_, R + .0008), Z); Z = blur(Z, 1)
        sides[sg] = (cen + D * Z[..., None], D, under)
    Q, UV, C_, F, NN = [], [], [], [], []; n = C.get('n', 240); nf = n // 12 * 2
    def at(A, v, t): v = np.clip(v, 0, 1) * (nv - 1); t = np.clip(t, 0, 1) * (nt - 1); i = np.minimum(v.astype(int), nv - 2); k = np.minimum(t.astype(int), nt - 2); a_, b_ = v - i, t - k; e_ = (lambda x: x[:, None]) if A.ndim == 3 else (lambda x: x); return A[i, k] * e_((1 - a_) * (1 - b_)) + A[i + 1, k] * e_(a_ * (1 - b_)) + A[i, k + 1] * e_((1 - a_) * b_) + A[i + 1, k + 1] * e_(a_ * b_)
    for i in range(n):
        sg = 1 if i % 2 else -1; X, D, und = sides[sg]; fine = i < nf; f = ((i if fine else i - nf) // 2 + rng.uniform()) / ((nf if fine else n - nf) // 2); v0 = f * .05 if fine else .012 + f * .988; segs = C.get('segs', 16); h = np.linspace(0, 1, segs + 1); t = h * (rng.uniform(.8, 1.) if not fine else rng.uniform(.6, 1.))
        ph = rng.uniform(-.3, .3); v = v0 + rng.normal(0, .03) * h + .016 * np.sin(6.283 * (t * 2.9 + v0 + ph * .3)) * st(t / .3); x = at(X, v, t); d = unit(at(D, v, t)); x = x + d * (rng.uniform(0, .0022) * (1 - at(und, v, t)))[:, None]; along = unit(np.gradient(x, axis=0)); side = unit(np.cross(along, d)) * sg
        x = x - along[:1] * .0016 * (1 - h[:, None]) ** 6; side = unit(side + d * rng.normal(0, .16)); w = (.0055 if fine else C.get('w', .0115)) * (1 - .35 * h ** 2) * rng.uniform(.85, 1.15); b0 = len(Q); col = int(rng.integers(4)); sh = rng.uniform(.55, 1.15)
        for k in range(segs + 1):
            c = sh * (.42 + .58 * min(t[k] / .1, 1)) * (1 - .55 * at(und, v[k:k+1], t[k:k+1])[0]); Q += [x[k] - side[k] * w[k] / 2, x[k] + side[k] * w[k] / 2]; UV += [(col / 4 + .012, h[k] * .93), (col / 4 + .238, h[k] * .93)]; C_ += [c, c]; NN += [unit(d[k] - side[k] * .35), unit(d[k] + side[k] * .35)]
        F += [[b0 + 2 * k, b0 + 2 * k + 1, b0 + 2 * k + 3, b0 + 2 * k + 2] for k in range(segs)]
    W_ = np.zeros((len(Q), len(BONES))); W_[:, BI['head']] = 1; l2w = lambda x: np.asarray(x) @ Gh.T
    def shade(p):   # how much of the skin at p lies under the hair
        q = unit(w2l(p) - cen); az = np.degrees(np.abs(np.arctan2(q[:, 0], q[:, 2]))); el = np.degrees(np.arcsin(q[:, 1])); return st((el - np.interp(az, LO[:, 0], LO[:, 1]) - 1.5) / 6)
    return {'name': 'fringe', 'P': l2w(Q) + j('head'), 'T': tri(F), 'uv': np.array(UV), 'w': W_, 'N': l2w(NN), 'c': np.array(C_)}, shade
shade = None
if 'parted' in S: h_, shade = parted(S['parted']); split.append(h_)
log('skin parts ready')

# ------------------------------------------------------------------ AO bake (Cycles, to vertex colours)
fin = []
for name, p, F, uv, w, ed, ch in meshes:
    p = np.asarray(p); T = tri(F)
    if ch is not None:   # split at chart borders so UVs do not smear
        fc = np.array([np.bincount(ch[t], minlength=3).argmax() for t in T]); key = {}; vid = []
        def g_(v, c):
            if ch[v] == c or True:
                kx = (v, c if ch[v] != c else -1)
                if kx not in key: key[kx] = len(vid); vid.append(v)
                return key[kx]
        T = np.array([[g_(v, c) for v in t] for t, c in zip(T, fc)]); vid = np.array(vid); N0 = H.tri_normals(p, tri(F))[vid]; p, uv, w = p[vid], uv[vid], w[vid]; ed = ed[vid]
    else: N0 = H.tri_normals(p, T)
    fin.append({'name': name, 'P': p, 'T': T, 'uv': np.asarray(uv), 'w': w, 'N': N0, 'edge': ed})
for e in split:
    if 'N' not in e: e['N'] = bodyN[e['src']] if e['name'] in ('skin', 'boots', 'wraps') else H.tri_normals(e['P'], e['T'])
    fin.append(e)
for o in list(sc.objects): bpy.data.objects.remove(o)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 20; sc.render.threads_mode = 'FIXED'; sc.render.threads = 3; sc.cycles.device = 'CPU'; w_ = bpy.data.worlds.new('w'); sc.world = w_; w_.light_settings.distance = .35
bk = [e for e in fin if e['name'] not in ('beard', 'fringe', 'hair', 'brows', 'lashes', 'eyes')]; allP = np.concatenate([e['P'] for e in bk]); off = np.cumsum([0] + [len(e['P']) for e in bk]); allT = np.concatenate([e['T'] + o for e, o in zip(bk, off)])
fp = np.array([[-2, 0, -2], [-2, 0, 2], [2, 0, 2], [2, 0, -2.]]) - ([0, .002, 0]); o = mesh_obj('bake', np.r_[allP, fp], np.r_[allT, np.array([[0, 1, 2], [0, 2, 3]]) + len(allP)]); mt = bpy.data.materials.new('m'); mt.use_nodes = True; o.data.materials.append(mt)
o.data.uv_layers.new(); o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); bpy.context.view_layer.objects.active = o; o.select_set(True); o.data.shade_smooth()
bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); c = np.empty(len(o.data.vertices) * 4); o.data.color_attributes['ao'].data.foreach_get('color', c); ao = c.reshape(-1, 4)[:len(allP), 0].copy()
o.data.flip_normals(); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); o.data.color_attributes['ao'].data.foreach_get('color', c); ab = c.reshape(-1, 4)[:len(allP), 0]
for e, a0, a1 in zip(bk, off[:-1], off[1:]):
    if e['name'] in ('robe', 'cape', 'veil'): ao[a0:a1] = np.maximum(ao[a0:a1], ab[a0:a1] * .85)
log('AO baked', round(ao.mean(), 3))
for e, a0, a1 in zip(bk, off[:-1], off[1:]):
    x = ao[a0:a1]; ee = np.concatenate([e['T'][:, [0, 1]], e['T'][:, [1, 2]]]); e['c'] = lap(x[:, None], ee, 2, .5)[:, 0]
if shade: e = next(e for e in fin if e['name'] == 'skin'); e['c'] = e['c'] * (1 - shade(e['P']) * (e['w'][:, BI['head']] > .5))   # dark roots, should a gap open between two locks
out = []
for e in fin:
    c = e.get('c', np.ones(len(e['P']))); ed = e.get('edge'); trim = np.clip(1 - np.asarray(ed) / .12, 0, 1) if ed is not None else np.zeros(len(c))
    # colour = (AO, distance-to-hem ramp over 12 cm, random per strand)
    out.append({'name': e['name'], 'P': e['P'], 'N': e['N'], 'UV': np.c_[e['uv'][:, 0], 1 - e['uv'][:, 1]], 'T': e['T'], 'C': np.c_[c, trim, np.ones(len(c))], 'W': e['w'], 'morphs': e.get('morphs')})
os.makedirs(OUT, exist_ok=True); pts = {k: P[BI[k]].round(4).tolist() for k in ('hand_l', 'hand_r', 'head', 'neck_01', 'pelvis')}
H.write_glb(f'{OUT}/{NAME}.glb', out, P, {'look': S.get('look', {}), 'points': pts})
import weights; weights.fix(f'{OUT}/{NAME}.glb')
log('wrote', os.path.getsize(f'{OUT}/{NAME}.glb') // 1024, 'KB', 'tris', sum(len(e['T']) for e in fin), {e['name']: len(e['T']) for e in fin})

# ------------------------------------------------------------------ preview
if PREV:
    for o in list(sc.objects): bpy.data.objects.remove(o)
    look = S.get('look', {}); defc = dict(skin='#b98a68', eyes='#ffffff', brows='#20150e', lashes='#100a08', beard='#2a1c12', fringe='#2a1c12', hair='#5a3d22', belt='#3a2416', sandals='#4a2f1c', sash='#7a2b20', boots='#4a2f1c', wraps='#8a7a60', robe='#8a7355', cape='#5c4630', veil='#cfc4ae', band='#241a14', crown='#d9a441', jewel='#a01020', turban='#e8dcc0')
    for e in out:
        o = mesh_obj(e['name'], e['P'], e['T']); m = bpy.data.materials.new(e['name']); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; h = look.get(e['name'], {}).get('color', defc.get(e['name'], '#888888')); rgb = [((int(h[i:i+2], 16) / 255) ** 2.2) for i in (1, 3, 5)]
        nt = m.node_tree; b.inputs['Roughness'].default_value = .8; img = None; uvl = o.data.uv_layers.new(); li = e['T'].reshape(-1); uvl.data.foreach_set('uv', np.c_[e['UV'][li, 0], 1 - e['UV'][li, 1]].reshape(-1))
        ip = {'skin': H.SYS('skins', S['skin'][0], S['skin'][1]) if 'skin' in S else None, 'eyes': H.SYS('eyes/materials/brown_eye.png'), 'brows': H.SYS(f'eyebrows/{S.get("brow","eyebrow001")}/{S.get("brow","eyebrow001")}.png'), 'lashes': H.SYS('eyelashes/eyelashes01/eyelashes01.png'), 'hair': H.SYS(f'hair/{S.get("hair")}/{S.get("hair")}_diffuse.png')}.get(e['name'])
        if ip and os.path.exists(ip):
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(ip); mx = nt.nodes.new('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; tint = look.get(e['name'], {}).get('color', '#ffffff'); mx.inputs[2].default_value = [((int(tint[i:i+2], 16) / 255) ** 2.2) for i in (1, 3, 5)] + [1]
            nt.links.new(t.outputs[0], mx.inputs[1]); nt.links.new(mx.outputs[0], b.inputs['Base Color'])
            if e['name'] in ('brows', 'lashes', 'hair'): nt.links.new(t.outputs[1], b.inputs['Alpha'])
        else:
            va = o.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); va.data.foreach_set('color', np.c_[np.array(rgb) * e['C'][:, :1], np.ones(len(e['C']))].reshape(-1)); n = nt.nodes.new('ShaderNodeVertexColor'); n.layer_name = 'c'; nt.links.new(n.outputs[0], b.inputs['Base Color'])
        o.data.materials.append(m); o.data.shade_smooth()
    fl = mesh_obj('f', [[-3, 0, -3], [-3, 0, 3], [3, 0, 3], [3, 0, -3]], [[0, 1, 2, 3]])
    w_.use_nodes = True; w_.node_tree.nodes['Background'].inputs[0].default_value = (.45, .52, .65, 1); w_.node_tree.nodes['Background'].inputs[1].default_value = .7
    s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 3.2; s.data.color = (1, .9, .75); s.data.angle = .1; s.rotation_euler = (.75, .15, .5); sc.collection.objects.link(s)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; sc.render.engine = 'BLENDER_EEVEE_NEXT'; sc.eevee.taa_render_samples = 12; sc.view_settings.view_transform = 'AgX'
    ap = np.concatenate([e['P'] for e in out]); cy = (ap[:, 1].max()) / 2; sz = max(ap[:, 1].max(), np.ptp(ap[:, 0]), np.ptp(ap[:, 2])) * 1.12; hd = P[BI['head']] + G[BI['head']] @ np.array([0, .07, .03])
    fx = G[BI['head']] @ np.array([0, 0, 1.]); fa = math.degrees(math.atan2(fx[0], fx[2]))
    for i, (az, el, c, s_) in enumerate([(25, 8, (0, cy, ap[:, 2].mean()), sz), (155, 12, (0, cy, ap[:, 2].mean()), sz), (fa + 22, 2, hd, .42)]):
        d = np.array([math.sin(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el)), math.cos(math.radians(az)) * math.cos(math.radians(el))]); cam.data.type = 'ORTHO'; cam.data.ortho_scale = s_; cam.location = Vector(toB(np.array(c) + d * 4)); cam.rotation_euler = (-Vector(toB(d))).to_track_quat('-Z', 'Y').to_euler(); sc.render.resolution_x = 520; sc.render.resolution_y = 640 if s_ > 1 else 640
        sc.render.filepath = f'{PREV}/{NAME}_{i}.png'; bpy.ops.render.render(write_still=True)
    log('preview done')
