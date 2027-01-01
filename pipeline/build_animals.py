"""Builds animals, and anything else with bones, from recipes: animals/<name>.json -> out/<name>.glb and .blend.
Run it with pipeline/build.sh. docs/new-models.md explains the recipe.

The flesh of a recipe is melted into one surface (a distance field, then surface nets). Each point follows the bones
whose flesh it came from. Everything here is made from the recipe's numbers; no outside model is used.
"""
import json, os, sys
import bpy
import numpy as np

ROOT = '/work'
CHAINS = [  # bone, parent, joint it ends at
    ('Root', None, None), ('pelvis', 'Root', 'spine_01'), ('spine_01', 'pelvis', 'spine_02'), ('spine_02', 'spine_01', 'spine_03'),
    ('spine_03', 'spine_02', 'neck_01'), ('neck_01', 'spine_03', 'neck_02'), ('neck_02', 'neck_01', 'head'), ('head', 'neck_02', 'head_end'),
    ('jaw', 'head', 'jaw_end'), ('tail_01', 'pelvis', 'tail_02'), *[(f'tail_0{i}', f'tail_0{i-1}', f'tail_0{i+1}' if i < 6 else 'tail_end') for i in range(2, 7)],
    ('scapula_l', 'spine_03', 'upperarm_l'), ('upperarm_l', 'scapula_l', 'lowerarm_l'), ('lowerarm_l', 'upperarm_l', 'hand_l'),
    ('hand_l', 'lowerarm_l', 'paw_l'), ('paw_l', 'hand_l', 'paw_end_l'),
    ('thigh_l', 'pelvis', 'calf_l'), ('calf_l', 'thigh_l', 'foot_l'), ('foot_l', 'calf_l', 'toes_l'), ('toes_l', 'foot_l', 'toes_end_l')]

other = lambda n: n[:-2] + '_r' if n and n.endswith('_l') else n
place = lambda p: np.array([p[0], -p[1], p[2]], float)                # forward is -Y
mirror = lambda p: np.array([-p[0], p[1], p[2]])

def tubes(recipe, flesh):
    """Both sides of the recipe's flesh, as (bone, a, b, ra, rb, flat, blend)."""
    at = lambda p: place(recipe['joints'][p] if isinstance(p, str) else p)
    out = []
    for bone, a, b, *rest in flesh:
        if bone.startswith('tail') and isinstance(a, str):              # a smooth curve through the tail's joints
            i = int(bone[-1]); q = [at(n) for n in ['pelvis', *(f'tail_0{j}' for j in range(1, 7)), 'tail_end']]; q.append(2 * q[-1] - q[-2])
            p0, p1, p2, p3 = q[i - 1:i + 3]
            on = lambda t: .5 * (2*p1 + (p2 - p0) * t + (2*p0 - 5*p1 + 4*p2 - p3) * t*t + (3*p1 - p0 - 3*p2 + p3) * t**3)
            ra, rb, *more = rest
            out += [(bone, on(j / 5), on((j + 1) / 5), ra + (rb - ra) * j / 5, ra + (rb - ra) * (j + 1) / 5, *more) for j in range(5)]
            continue
        a, b = at(a), at(b); out.append((bone, a, b, *rest))
        if a[0] or b[0]: out.append((other(bone), mirror(a), mirror(b), *rest))
    return out

def distance(p, tube):
    """From points p to a tapered tube; negative inside."""
    _, a, b, ra, rb, flat, _ = tube; s = np.array([1 / flat, 1, 1], np.float32)
    q = p * s; a = (a * s).astype(np.float32); d = (b * s).astype(np.float32) - a
    t = np.clip((q - a) @ d / max(d @ d, 1e-9), 0, 1)
    return (np.linalg.norm(q - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)) * min(1, flat)

def melt(p, parts):
    f = None
    for t in parts:
        d = distance(p, t)
        if f is None: f = d; continue
        h = np.maximum(t[6] - np.abs(f - d), 0) / t[6]; f = np.minimum(f, d) - h * h * t[6] / 4
    return f

def surface(parts, step):
    """Surface nets: one point per grid cell the surface passes through, joined into quads."""
    r = max(max(t[3:5]) * max(1, t[5]) for t in parts) + 4 * step; pts = np.array([q for t in parts for q in t[1:3]])
    lo, hi = pts.min(0) - r, pts.max(0) + r
    n = np.ceil((hi - lo) / step).astype(int); n[0] += n[0] % 2                 # the same grid left and right of the middle
    if abs(lo[0] + hi[0]) < 1e-6: lo[0] = -n[0] * step / 2
    axes = [lo[i] + step * np.arange(n[i] + 1) for i in range(3)]
    f = np.stack([melt(np.stack(np.meshgrid([x], axes[1], axes[2], indexing='ij'), -1).astype(np.float32)[0], parts) for x in axes[0]])
    f[f == 0] = 1e-6; inside = f < 0; cells = tuple(n)
    total = np.zeros((*cells, 3)); count = np.zeros(cells)
    grid = np.stack(np.meshgrid(*[np.arange(k) for k in cells], indexing='ij'), -1).astype(float)
    corner = lambda a, o: a[tuple(slice(o[i], o[i] + cells[i]) for i in range(3))]
    for ax in range(3):
        for o1 in (0, 1):
            for o2 in (0, 1):
                o = np.insert([o1, o2], ax, 0); e = o.copy(); e[ax] = 1
                v0, v1 = corner(f, o), corner(f, e); hit = (v0 < 0) != (v1 < 0)
                w = np.where(hit, v0 / np.where(hit, v0 - v1, 1), 0); q = grid + o; q[..., ax] += w
                total += q * hit[..., None]; count += hit
    used = count > 0; ids = np.full(cells, -1); ids[used] = np.arange(used.sum())
    verts = lo + step * total[used] / count[used][:, None]; quads = []
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3; a = np.take(inside, range(n[ax]), ax); b = np.take(inside, range(1, n[ax] + 1), ax)
        at = np.argwhere(a != b); at = at[(at[:, u] > 0) & (at[:, v] > 0) & (at[:, u] < n[u]) & (at[:, v] < n[v])]
        def cell(du, dv): c = at.copy(); c[:, u] -= du; c[:, v] -= dv; return ids[tuple(c.T)]
        q = np.stack([cell(1, 1), cell(0, 1), cell(0, 0), cell(1, 0)], 1); out = a[tuple(at.T)]
        q[~out] = q[~out][:, ::-1]; quads.append(q)
    return verts, np.vstack(quads)

def even_out(verts, edges, values, steps, amount):
    near = np.maximum(np.bincount(edges.ravel(), minlength=len(verts)), 1)[:, None]; out = values.copy()
    for _ in range(steps):
        s = np.zeros_like(out); np.add.at(s, edges[:, 0], out[edges[:, 1]]); np.add.at(s, edges[:, 1], out[edges[:, 0]]); out += amount * (s / near - out)
    return out

def quad_edges(q): return np.unique(np.sort(np.vstack([q[:, [i, (i + 1) % 4]] for i in range(4)]), 1), axis=0)

def follow(verts, quads, parts, bones, soft):
    """How much each point follows each bone: by which flesh is nearest, evened out over the surface, four bones at most."""
    d = np.full((len(verts), len(bones)), 9.0, np.float32)
    for t in parts: i = bones.index(t[0]); d[:, i] = np.minimum(d[:, i], distance(verts.astype(np.float32), t))
    w = np.exp(-(d - d.min(1, keepdims=True)) / soft); w /= w.sum(1, keepdims=True)
    w = even_out(verts, quad_edges(quads), w, 14, .5)
    w[w < np.sort(w, 1)[:, [-4]]] = 0; w[w < .01] = 0
    return w / w.sum(1, keepdims=True)

def build(name):
    r = json.load(open(f'{ROOT}/pipeline/animals/{name}.json')); J = {k: place(v) for k, v in r['joints'].items()}
    J.update({other(k): mirror(v) for k, v in J.items() if k.endswith('_l')})
    bpy.ops.wm.read_factory_settings(use_empty=True)
    data = bpy.data.armatures.new(name); rig = bpy.data.objects.new(name, data); bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
    chain = [tuple(c) for c in r.get('chains') or [*CHAINS, *r.get('extra', [])]]; chain += [(other(b), other(p), other(e)) for b, p, e in chain if b.endswith('_l')]
    for b, p, e in chain:
        eb = data.edit_bones.new(b); eb.head = J[b] if e else (0, 0, 0); eb.tail = J[e] if e else (0, .05, 0)
        if p: eb.parent = data.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT'); bones = [b.name for b in data.bones]
    rig['label'] = r['label']
    step = r['voxel']; count = 0
    for part, flesh, fine in [('body', r['flesh'], 1), *[(k, v, .5 if k == 'jaw' else .3) for k, v in r.get('loose', {}).items()]]:
        t = tubes(r, flesh)
        if part in ('eyes', 'fangs'):                                            # small separate pieces, each on its own
            vs, qs, ws, at = [], [], [], 0
            for one in t:
                v, q = surface([one], min(one[3], .012) / 4); w = np.zeros((len(v), len(bones))); w[:, bones.index(one[0])] = 1
                vs.append(v); qs.append(q + at); ws.append(w); at += len(v)
            v, q, w = np.vstack(vs), np.vstack(qs), np.vstack(ws)
        else:
            v, q = surface(t, step * fine); v = even_out(v, quad_edges(q), v, 2, .5); w = follow(v, q, t, bones, step * 1.6)
            if part == 'body': v[:, 2] = np.maximum(v[:, 2], 0)
        me = bpy.data.meshes.new(part); me.from_pydata(v.tolist(), [], q.tolist()); me.validate(); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        ob = bpy.data.objects.new(part, me); bpy.context.scene.collection.objects.link(ob); ob.parent = rig
        for i, b in enumerate(bones):
            hit = np.nonzero(w[:, i])[0]
            if len(hit):
                g = ob.vertex_groups.new(name=b)
                for j in hit: g.add([int(j)], float(w[j, i]), 'REPLACE')
        ob.modifiers.new('Armature', 'ARMATURE').object = rig; count += len(v)
        m = bpy.data.materials.new(part); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = \
            {'eyes': (.02, .02, .02, 1), 'fangs': (.8, .77, .68, 1)}.get(part, (*r.get('colour', (.35, .33, .3)), 1)); me.materials.append(m)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=f'{ROOT}/pipeline/out/{name}.glb', export_animations=False, export_extras=True)
    bpy.ops.wm.save_as_mainfile(filepath=f'{ROOT}/pipeline/out/{name}.blend', compress=True)
    print(f'ANIMAL {name}: {count} vertices, {len(bones)} bones, {os.path.getsize(f"{ROOT}/pipeline/out/{name}.glb") / 1e6:.1f} MB')

for n in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []): build(n)
