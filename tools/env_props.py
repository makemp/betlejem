"""Blender: simplify one or more props and export GLB.  blender -b -P env_props.py -- OUTDIR name:tris ..."""
import bpy, sys, os, math, numpy as np
from mathutils import Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]; OUT = a[0]; S = os.environ['BETLEJEM_SRC']
AN = {'camel': ('44ef2e', 2.25, 0), 'donkey': ('7730e7', 1.25, 0), 'sheep': ('67abff', .82, 0), 'lamb': ('78fabf', .46, 0), 'ox': ('f79f2b', 1.5, 0)}
for spec in a[1:]:
    n, t = spec.split(':'); t = int(t); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=f'{S}/animals/{AN[n][0]}.glb' if n in AN else f'{S}/ph/mod/{n}/{n}.gltf')
    ms = [o for o in sc.objects if o.type == 'MESH']; tot = sum(len(p.vertices) - 2 for o in ms for p in o.data.polygons)
    for o in ms:
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        if o.data.users > 1: o.data = o.data.copy()
        M = o.matrix_world.copy(); o.parent = None; o.matrix_world = M
        r = t / tot
        if r < .95:
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=max(o.dimensions) * 1e-5); bpy.ops.object.mode_set(mode='OBJECT')
            if o.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
            m = o.modifiers.new('d', 'DECIMATE'); m.ratio = r; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d'); o.data.shade_smooth()
    for o in list(sc.objects):
        if o.type != 'MESH': bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if n in AN:   # joined, on the ground, real-world height, facing glTF +Z
        bpy.context.view_layer.objects.active = ms[0]; 
        if len(ms) > 1: bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active; c = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', c); c = c.reshape(-1, 3); e = np.ptp(c, 0)
        if e[0] > e[1]: c = np.c_[-c[:, 1], c[:, 0], c[:, 2]]
        c *= AN[n][1] / np.ptp(c[:, 2]); c -= [(c[:, 0].min() + c[:, 0].max()) / 2, (c[:, 1].min() + c[:, 1].max()) / 2, c[:, 2].min()]
        hi = c[c[:, 2] > np.percentile(c[:, 2], 97)]     # the head is the tall end
        if hi[:, 1].mean() > 0: c[:, :2] *= -1
        o.data.vertices.foreach_set('co', c.reshape(-1)); o.data.update(); o.name = n
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{n}.glb', export_format='GLB', export_yup=True, export_apply=True, export_animations=False, export_tangents=False)
    print('PROP', n, tot, '->', sum(len(p.vertices) - 2 for o in sc.objects if o.type == 'MESH' for p in o.data.polygons), os.path.getsize(f'{OUT}/{n}.glb') // 1024, 'KB')
