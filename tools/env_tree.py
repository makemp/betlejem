"""Blender: olive tree = simplified trunk + big branches + leaf-cluster cards.  -- NAME SRC OUTDIR SEED"""
import bpy, sys, os, math, numpy as np, bmesh
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
name, src, OUT, seed = sys.argv[sys.argv.index('--') + 1:][:4]; rng = np.random.default_rng(int(seed)); S = os.environ['BETLEJEM_SRC'] + '/ph/mod/'
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; bpy.ops.import_scene.gltf(filepath=f'{S}{src}/{src}.gltf'); o = [x for x in sc.objects if x.type == 'MESH'][0]
bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT'); parts = {x.data.materials[0].name if len(x.data.materials) == 1 else x.data.materials[x.data.polygons[0].material_index].name: x for x in sc.objects if x.type == 'MESH'}
print('PARTS', {k: len(v.data.polygons) for k, v in parts.items()})
def co(x): c = np.empty(len(x.data.vertices) * 3); x.data.vertices.foreach_get('co', c); return c.reshape(-1, 3)
lk = next(k for k in parts if 'leaves' in k); bk = next(k for k in parts if 'branches' in k); tk = next(k for k in parts if k not in (lk, bk))
L = co(parts[lk])[::21]; L = L[rng.permutation(len(L))]
# clusters of leaves -> cards
K = 330; C = L[:K].copy()
for _ in range(9):
    d = np.stack([((L[:14000] - c) ** 2).sum(1) for c in C]); a = d.argmin(0)
    for k in range(K):
        m = a == k
        if m.any(): C[k] = L[:14000][m].mean(0)
cen = L.mean(0); ext = np.percentile(np.abs(L - cen), 95, axis=0); P, UV, T, N, COL = [], [], [], [], []
for k in range(K):
    m = a == k; sz = np.clip(np.linalg.norm(L[:14000][m] - C[k], axis=1).mean() * 3.3 if m.sum() > 3 else .45, .5, .95); rel = (C[k] - cen) / ext; depth = np.clip(np.linalg.norm(rel) / 1.15, 0, 1); ao = .38 + .62 * depth ** 1.5 * (.75 + .25 * np.clip(rel[2] + .6, 0, 1))
    nout = rel / (np.linalg.norm(rel) + 1e-6); ph = rng.random(); y0 = rng.uniform(0, math.pi)
    for q in range(3):
        yaw = y0 + q * math.pi / 3 * 1.05; tilt = rng.uniform(-.35, .35); u = np.array([math.cos(yaw), math.sin(yaw), 0]); v = np.array([-math.sin(yaw) * math.sin(tilt), math.cos(yaw) * math.sin(tilt), math.cos(tilt)]); t = int(rng.integers(3)); fl = rng.random() < .5; b = len(P); c = C[k] + rng.normal(0, .05, 3)
        for sx, sy in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)):
            p = c + (u * sx + v * sy) * sz; P.append(p); s = .5 + (-sx if fl else sx); UV.append(((t + .004 + s * .992) / 4, .5 + (sy + .5) * .498 + .001)); n = nout * .8 + (p - C[k]) / sz * .7 + [0, 0, .25]; N.append(n / np.linalg.norm(n)); COL.append((ao, ph, 1))
        T += [[b, b + 1, b + 2], [b, b + 2, b + 3]]
bpy.data.objects.remove(parts[lk])
# drop twigs, keep limbs
b_ = parts[bk]; bm = bmesh.new(); bm.from_mesh(b_.data); seen = set(); kill = []; sizes = []; isl_all = []
for v0 in bm.verts:
    if v0 in seen: continue
    st, isl = [v0], []; seen.add(v0)
    while st:
        v = st.pop(); isl.append(v)
        for e in v.link_edges:
            w = e.other_vert(v)
            if w not in seen: seen.add(w); st.append(w)
    q = np.array([v.co[:] for v in isl[::max(1, len(isl) // 40)]]); isl_all.append((np.ptp(q, 0).max(), isl))
isl_all.sort(key=lambda x: -x[0])
for s, isl in isl_all[90:]: kill += isl
bmesh.ops.delete(bm, geom=kill, context='VERTS'); bm.to_mesh(b_.data); bm.free()
for x, t in ((parts[tk], 2200), (b_, 2600)):
    bpy.ops.object.select_all(action='DESELECT'); x.select_set(True); bpy.context.view_layer.objects.active = x; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.object.mode_set(mode='OBJECT')
    if x.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
    n = sum(len(p.vertices) - 2 for p in x.data.polygons); m = x.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, t / n); bpy.ops.object.modifier_apply(modifier='d'); x.data.shade_smooth()
parts[tk].name = 'trunk'; b_.name = 'limbs'
me = bpy.data.meshes.new('leaves'); me.from_pydata([tuple(p) for p in P], [], T); uv = me.uv_layers.new(); li = np.array(T).reshape(-1); uv.data.foreach_set('uv', np.array(UV)[li].reshape(-1)); ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.c_[np.array(COL), np.ones(len(COL))].reshape(-1)); me.normals_split_custom_set_from_vertices([tuple(n) for n in N])
l = bpy.data.objects.new('leaves', me); sc.collection.objects.link(l); mt = bpy.data.materials.new('leaves'); me.materials.append(mt); me.color_attributes.active_color = ca
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=f'{OUT}/{name}.glb', export_format='GLB', export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_active_vertex_color_when_no_material=True); print('TREE', name, len(T), 'leaf tris', os.path.getsize(f'{OUT}/{name}.glb') // 1024, 'KB')
