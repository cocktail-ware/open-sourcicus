"""Builds the rigged bodies: people/<name>.json -> out/<name>.glb and out/<name>.blend.

Each body is the same MakeHuman mesh (same vertices, faces and UVs) in another shape, with the skeleton fitted to it.
Every slider in sliders.json is exported as a blend shape on all parts. How far it moves each bone is stored on
the armature as the custom property "bone_shifts" (glTF axes, metres at slider value 1).
Run it with pipeline/build.sh.
"""
import glob, importlib, json, math, os, shutil, sys
import addon_utils, bmesh, bpy
import numpy as np
from mathutils import Vector

ROOT = '/work'
SHOULDER_REACH = 0.65        # of the upper arm's length

def enable_mpfb():
    dst = os.path.join(bpy.utils.user_resource('EXTENSIONS', path='user_default', create=True), 'mpfb')
    shutil.copytree(f'{ROOT}/pipeline/vendor/mpfb2/src/mpfb', dst)
    addon_utils.modules_refresh()
    addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
    get = lambda mod, cls: getattr(importlib.import_module('bl_ext.user_default.mpfb.services.' + mod), cls)
    return dst + '/data', get('humanservice', 'HumanService'), get('targetservice', 'TargetService')

DATA, Human, Target = enable_mpfb()

def coords(mesh):
    a = np.empty(len(mesh.vertices) * 3); mesh.vertices.foreach_get('co', a); return a.reshape(-1, 3)

def set_coords(mesh, a):
    mesh.vertices.foreach_set('co', np.asarray(a).ravel()); mesh.update()

def make_human(macro, targets):
    """A MakeHuman mesh, helpers included, with the shape baked in and the feet on the ground."""
    d = Target.get_default_macro_info_dict(); d.update(macro)
    obj = Human.create_human(macro_detail_dict=d)
    for rel, weight in targets.items():
        for side in 'lr' if '{s}' in rel else ' ':
            path = f'{DATA}/targets/{rel.replace("{s}", side)}.target.gz'
            key = Target.load_target(obj, path)
            key.slider_min, key.slider_max = -3, 3
            key.value = weight
    Target.bake_targets(obj)
    c = coords(obj.data)
    c[:, 2] -= c[group_verts(obj, 'body'), 2].min()
    set_coords(obj.data, c)
    return obj

def group_verts(obj, name):
    gi = obj.vertex_groups[name].index
    return np.array([v.index for v in obj.data.vertices if any(g.group == gi and g.weight > 0 for g in v.groups)])

def remove(*objs):
    for o in objs:
        data = o.data; kind = o.type
        bpy.data.objects.remove(o)
        (bpy.data.meshes if kind == 'MESH' else bpy.data.armatures).remove(data)

def merged(a, b):
    out = dict(a)
    for k, v in b.items(): out[k] = out.get(k, 0) + v
    return out

def shape(recipe, macro=None, targets=None):
    m = dict(recipe.get('macro', {}))
    for k, step in (macro or {}).items():
        base = m.get(k, 0.5); m[k] = min(1, max(0, base + step))
    obj = make_human(m, merged(recipe.get('targets', {}), targets or {}))
    c = coords(obj.data); remove(obj)
    return c

def slider_shift(recipe, base, s, edges):
    """How far each vertex moves at slider value 1."""
    if 'relief' in s:
        # MakeHuman's least to most muscular, keeping the fine relief and leaving out the broad change of shape
        ends = [shape({**recipe, 'macro': {**recipe['macro'], 'muscle': m}}) for m in (0, 1)]
        whole = (ends[1] - ends[0]) / 2
        return whole - smooth(edges, whole, 40)
    if 'macro' in s:
        minus = {k: -v for k, v in s['macro'].items()}
        return (shape(recipe, macro=s['macro'], targets=s.get('more')) - shape(recipe, macro=minus, targets=s.get('less'))) / 2
    more = shape(recipe, targets=s['more'])
    return (more - shape(recipe, targets=s['less'])) / 2 if 'less' in s else more - base

def add_skeleton(obj, eyes, weights):
    """The Unreal-named rig fitted to the mesh as it is now, plus eye bones and a grip point in each palm."""
    rig = Human.add_builtin_rig(obj, 'game_engine', import_weights=weights)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = rig; rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = rig.data.edit_bones; c = coords(obj.data)
    for s in 'lr':
        mid = Vector((c[eyes[s]].min(0) + c[eyes[s]].max(0)) / 2)
        b = eb.new('eye_' + s); b.head = mid; b.tail = mid + Vector((0, -.03, 0)); b.parent = eb['head']
        hand, knuckle = eb['hand_' + s], eb['middle_01_' + s].head
        side = (eb['index_01_' + s].head - eb['pinky_01_' + s].head).normalized()
        palm = (knuckle - hand.head).normalized().cross(side) * (-1 if s == 'r' else 1)
        size = (knuckle - hand.head).length
        b = eb.new('weapon_' + s); b.head = hand.head.lerp(knuckle, .85) + palm * size * .32
        b.tail = b.head + side * .08; b.parent = hand
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig

def smooth(edges, values, steps, amount=1.0):
    """Evens out per-vertex values between neighbours; amount (0..1, per vertex) says where."""
    out = values.copy(); near = np.maximum(np.bincount(edges.ravel(), minlength=len(values)), 1)[:, None]
    for _ in range(steps):
        total = np.zeros_like(out)
        np.add.at(total, edges[:, 0], out[edges[:, 1]]); np.add.at(total, edges[:, 1], out[edges[:, 0]])
        out += .5 * amount * (total / near - out)
    return out

def edge_list(mesh):
    e = np.empty(len(mesh.edges) * 2, dtype=np.int32); mesh.edges.foreach_get('vertices', e); return e.reshape(-1, 2)

def soften_shoulders(obj, rig):
    """MakeHuman's weights change too abruptly around the shoulder, which creases when the arm goes up."""
    c = coords(obj.data); amount = np.zeros(len(c))
    for s in 'lr':
        joint = np.array(rig.data.bones['upperarm_' + s].head_local); elbow = np.array(rig.data.bones['lowerarm_' + s].head_local)
        reach = np.linalg.norm(elbow - joint) * SHOULDER_REACH
        amount = np.maximum(amount, np.clip(1.6 - np.linalg.norm(c - joint, axis=1) / reach, 0, 1))
    groups = [obj.vertex_groups[b.name] for b in rig.data.bones if b.name in obj.vertex_groups]
    col = {g.index: i for i, g in enumerate(groups)}
    w = np.zeros((len(c), len(groups)))
    for v in obj.data.vertices:
        for g in v.groups:
            if g.group in col: w[v.index, col[g.group]] = g.weight
    new = smooth(edge_list(obj.data), w, 20, amount[:, None])
    for v, i in zip(*np.where(np.abs(new - w) > 1e-5)):
        if new[v, i] > 1e-4: groups[i].add([int(v)], float(new[v, i]), 'REPLACE')
        else: groups[i].remove([int(v)])

def bone_heads(rig):
    return {b.name: np.array(rig.matrix_world @ b.head_local) for b in rig.data.bones}

def material(name, colour, rough=.6, metal=0.0, image=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*colour, 1)
    p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    if image:
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = image
        m.node_tree.links.new(t.outputs['Color'], p.inputs['Base Color'])
    return m

def eye_image(n=256):
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1; r = np.hypot(x, y)
    px = np.ones((n, n, 4)); px[..., :3] = (.93, .92, .9)
    px[r < .5, :3] = (.2, .32, .4); px[(r > .44) & (r < .5), :3] = (.08, .13, .17); px[r < .2, :3] = .01
    img = bpy.data.images.new('eye', n, n); img.pixels.foreach_set(px.astype(np.float32).ravel()); img.pack()
    return img

def part(src, name, keep, points, shifts, mat, bone=None):
    """One exported object: the kept vertices of the full mesh, its blend shapes and at most 4 bones per vertex."""
    o = src.copy(); o.data = src.data.copy(); o.name = o.data.name = name
    bpy.context.scene.collection.objects.link(o)
    set_coords(o.data, points)
    kept = set(int(i) for i in keep)
    bm = bmesh.new(); bm.from_mesh(o.data)
    idx = bm.verts.layers.int.new('src')
    for v in bm.verts: v[idx] = v.index
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in kept], context='VERTS')
    bm.to_mesh(o.data); bm.free()
    ids = np.empty(len(o.data.vertices), dtype=np.int32); o.data.attributes['src'].data.foreach_get('value', ids)
    o.data.attributes.remove(o.data.attributes['src'])
    rig = src.parent; names = {b.name for b in rig.data.bones}
    if bone:
        o.vertex_groups.clear(); o.vertex_groups.new(name=bone).add(range(len(ids)), 1, 'REPLACE')
    for g in [g for g in o.vertex_groups if g.name not in names]: o.vertex_groups.remove(g)
    for v in o.data.vertices:
        w = sorted(((g.weight, g.group) for g in v.groups), reverse=True); total = sum(x for x, _ in w[:4])
        for _, i in w[4:]: o.vertex_groups[i].remove([v.index])
        for x, i in w[:4]: o.vertex_groups[i].add([v.index], x / total, 'REPLACE')
    o.modifiers.clear(); o.modifiers.new('Armature', 'ARMATURE').object = rig
    o.data.materials.clear(); o.data.materials.append(mat)
    o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons))
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
    o.shape_key_add(name='Basis')
    for s, d in shifts.items():
        k = o.shape_key_add(name=s); k.slider_min = -1
        k.data.foreach_set('co', (points + d)[ids].ravel())
    return o

def flipped(mesh, points, moved):
    """Body faces turned over by a slider: the sign that it tears the mesh."""
    set_coords(mesh, points); n = np.array([p.normal[:] for p in mesh.polygons])
    set_coords(mesh, moved); m = np.array([p.normal[:] for p in mesh.polygons])
    return (n * m).sum(1) < 0

def build(name, sliders):
    recipe = json.load(open(f'{ROOT}/pipeline/people/{name}.json'))
    if recipe['macro'].get('age', .5) < .5: raise ValueError(f'{name}: the bare bodies are adults only (age >= 0.5)')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
    full = make_human(recipe['macro'], recipe.get('targets', {}))
    base = coords(full.data); edges = edge_list(full.data)
    body = group_verts(full, 'body'); eyes = {s: group_verts(full, f'helper-{s}-eye') for s in 'lr'}
    shifts = {s: slider_shift(recipe, base, d, edges) for s, d in sliders.items()}
    limits = {s: recipe.get('limits', {}).get(s, [d.get('min', -1), d.get('max', 1)]) for s, d in sliders.items()}

    in_body = np.zeros(len(base), bool); in_body[body] = True
    body_face = np.array([in_body[p.vertices[0]] for p in full.data.polygons])
    for s, d in shifts.items():
        for v in limits[s]:
            n = int((flipped(full.data, base, base + d * v) & body_face).sum())
            if n > 40: print(f'WARN {name}: {s} at {v} turns {n} faces over')

    heads = {}
    for s, d in shifts.items():
        set_coords(full.data, base + d)
        rig = add_skeleton(full, eyes, False); heads[s] = bone_heads(rig); full.parent = None; remove(rig)
        full.location = (0, 0, 0)
    set_coords(full.data, base)
    rig = add_skeleton(full, eyes, True); rig.name = rig.data.name = name
    soften_shoulders(full, rig)
    rest = bone_heads(rig)
    rig['bone_shifts'] = json.dumps({s: {b: [round(float(x), 5) for x in (v[0], v[2], -v[1])]
        for b, h in hs.items() if np.abs(v := h - rest[b]).max() > 1e-5} for s, hs in heads.items()})
    rig['limits'] = json.dumps(limits); rig['label'] = recipe['label']

    skin = material('skin', recipe.get('skin', [.6, .42, .32]))
    eye = material('eye', (1, 1, 1), .15, image=eye_image())
    parts = [part(full, 'body', body, base, shifts, skin)]
    for s in 'lr':
        o = part(full, 'eye_' + s, eyes[s], base, shifts, eye, 'eye_' + s); parts.append(o)
        c = coords(o.data); d = c - (c.min(0) + c.max(0)) / 2; d /= np.linalg.norm(d, axis=1)[:, None]
        back = d[:, 1] > 0; flat = d[:, [0, 2]]; flat[back] /= np.maximum(np.linalg.norm(flat[back], axis=1), 1e-6)[:, None]
        uv = o.data.uv_layers.active.data
        for l in o.data.loops: uv[l.index].uv = flat[l.vertex_index] * .5 + .5
    remove(full)

    bpy.ops.object.select_all(action='SELECT')
    glb = f'{ROOT}/pipeline/out/{name}.glb'
    bpy.ops.export_scene.gltf(filepath=glb, export_extras=True, export_animations=False, export_morph_normal=True)
    bpy.ops.wm.save_as_mainfile(filepath=f'{ROOT}/pipeline/out/{name}.blend', compress=True)
    b = parts[0].data
    print(f'BODY {name}: {base[body, 2].max():.2f} m, {len(b.vertices)} vertices, {len(rig.data.bones)} bones, '
          f'{len(sliders)} sliders, {os.path.getsize(glb) / 1e6:.1f} MB')

sliders = json.load(open(f'{ROOT}/pipeline/sliders.json'))
only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for body_name in only or sorted(os.path.basename(p)[:-5] for p in glob.glob(f'{ROOT}/pipeline/people/*.json')):
    build(body_name, sliders)
