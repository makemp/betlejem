"""Blender: bake one foliage card (TILE) to PNG with self-shadowing.  blender -b -P env_cards.py -- TILE OUT"""
import bpy, sys, os, math, numpy as np
from mathutils import Vector
tile, out = sys.argv[sys.argv.index('--') + 1:][:2]; SRC = os.environ['BETLEJEM_SRC'] + '/ph/mod/'
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
SPEC = {'olive_a': ('island_tree_01', 'cluster', 0), 'olive_b': ('island_tree_02', 'cluster', 1), 'olive_c': ('island_tree_01', 'cluster', 2),
        'grass_a': ('grass_medium_01', 'all', 0), 'grass_b': ('grass_medium_02', 'all', 0), 'grass_c': ('grass_medium_02', 'node', 1), 'shrub_a': ('shrub_03', 'all', 0), 'shrub_b': ('shrub_04', 'all', 0),
        'bush': ('wild_rooibos_bush', 'node', 4), 'flower_a': ('flower_heliophila', 'node', 0), 'flower_b': ('flower_ursinia', 'node', 0), 'palm': (None, 'palm', 0)}
src, mode, k = SPEC[tile]; rng = np.random.default_rng(5 + k)
def principled(o):
    for m in o.data.materials:
        if m and m.use_nodes:
            b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            al = [f for f in os.listdir(f'{SRC}{src}/textures') if '_alpha_' in f] if src else []
            if len(al) > 1: al = [f for f in al if m.name.split('.')[0] in f]
            if al and 'twig' not in m.name:
                t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{SRC}{src}/textures/{al[0]}'); t.image.colorspace_settings.name = 'Non-Color'; m.node_tree.links.new(t.outputs[0], b.inputs['Alpha'])
            if b: b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0
if mode == 'palm':     # a date-palm frond built leaflet by leaflet
    V, F = [], []
    def rach(t): return np.array([(t - .5) * 1., 0, .20 * math.sin(t * 2.6) - .34 * t * t])
    for i in range(46):
        t = .1 + .9 * i / 45
        for s in (-1, 1):
            L = .30 * math.sin(math.pi * min(t * .8 + .16, 1)) + .04; b = rach(t); d = np.array([.75, 0, s * .8 - .35]) * rng.uniform(.85, 1.1); d /= np.linalg.norm(d); w = .011; n0 = len(V)
            for q, ww in ((0, .5), (.4, 1), (1, .05)): c = b + d * L * q + np.array([0, 0, -.10 * q * q * L * 3]); p = np.array([-d[2], 0, d[0]]) * w * ww; V += [c - p, c + p]
            F += [[n0, n0 + 1, n0 + 3, n0 + 2], [n0 + 2, n0 + 3, n0 + 5, n0 + 4]]
    n0 = len(V)
    for i in range(31): c = rach(i / 30); w = .012 * (1 - i / 36); V += [c + [0, .002, -w], c + [0, .002, w]]
    F += [[n0 + 2*i, n0 + 2*i+1, n0 + 2*i+3, n0 + 2*i+2] for i in range(30)]
    me = bpy.data.meshes.new('p'); me.from_pydata([tuple(v) for v in V], [], F); o = bpy.data.objects.new('p', me); sc.collection.objects.link(o); m = bpy.data.materials.new('p'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.115, .15, .04, 1); me.materials.append(m)
else:
    bpy.ops.import_scene.gltf(filepath=f'{SRC}{src}/{src}.gltf')
obs = [o for o in sc.objects if o.type == 'MESH']
if mode == 'node':
    obs.sort(key=lambda o: o.name)
    for i, o in enumerate(obs):
        if i != k % len(obs): bpy.data.objects.remove(o)
    obs = [o for o in sc.objects if o.type == 'MESH']
if mode == 'all' and len(obs) > 1:   # put variants side by side, squeezed into one clump
    for i, o in enumerate(obs): a = i * 2.4; o.location = Vector((math.cos(a) * .10 * (i % 4) * .8, math.sin(a) * .05, 0)); o.rotation_mode = 'XYZ'; o.rotation_euler[2] = a
bpy.context.view_layer.update()
for o in obs: principled(o)
def wco(o): c = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', c); M = np.array(o.matrix_world); return c.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
P = np.concatenate([wco(o) for o in obs])
if mode == 'cluster':
    o = obs[0]; P = wco(o); names = [m.name for m in o.data.materials]; mi = np.empty(len(o.data.polygons), int); o.data.polygons.foreach_get('material_index', mi); li = [i for i, n in enumerate(names) if 'leaves' in n][0]
    vs = np.empty(len(o.data.polygons) * 1, int); o.data.polygons.foreach_get('loop_start', vs); lv = np.empty(len(o.data.loops), int); o.data.loops.foreach_get('vertex_index', lv); leaf = P[lv[vs[mi == li]]]
    c0 = leaf.mean(0); R = .42; best = None
    for _ in range(60):
        q = leaf[rng.integers(len(leaf))]; n = (np.linalg.norm(leaf - q, axis=1) < R).sum()
        if q[2] > c0[2] - .4 and (best is None or n > best[0]) and rng.random() < .8: best = (n, q)
    c = best[1]; keep = np.linalg.norm((P - c) * [1, 1, 1.1], axis=1) < R * (1 + .18 * np.sin(np.arctan2(P[:, 2] - c[2], P[:, 0] - c[0]) * 5))
    import bmesh; bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); ti = [i for i, n in enumerate(names) if 'leaves' not in n and 'branches' not in n]; tv = np.array(sorted({v.index for f in bm.faces if f.material_index in ti for v in f.verts})); keep[tv] = False; bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(~keep)[0]], context='VERTS'); bm.to_mesh(o.data); bm.free(); P = wco(o); d = (c - c0) * [1, 1, 0]; d /= np.linalg.norm(d)
else: d = np.array([.25, -1, 0]) if mode != 'palm' else np.array([0, -1., 0]); d /= np.linalg.norm(d)
sx = np.array([-d[1], d[0], 0]); h = P @ sx; lo, hi = np.percentile(h, [.2, 99.8]); zl, zh = P[:, 2].min(), np.percentile(P[:, 2], 99.95); size = max(hi - lo, zh - zl) * 1.03; ce = sx * (lo + hi) / 2 + d * (P @ d).mean(); ce[2] = zl + size / 2 if mode not in ('cluster', 'palm') else (zl + zh) / 2
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = size; cam.location = Vector(ce + d * 5); cam.rotation_euler = Vector(-d).to_track_quat('-Z', 'Y').to_euler()
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 1.3; s.data.angle = .6; s.rotation_euler = (.6, .2, math.atan2(d[1], d[0]) + math.pi / 2); sc.collection.objects.link(s)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = False; sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = 512; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
sc.render.filepath = out; bpy.ops.render.render(write_still=True); print('CARD', tile, 'size', round(size, 3))
