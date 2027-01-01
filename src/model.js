// A 3D model as an animator sees it: named joints, a pose, and files in and out. Nothing here draws or needs a browser.
import { readGltf } from './glb.js';
import { controls, jointFrames } from './joints.js';
import { Y, add, cross, dist, fromAngles, len, mI, mcompose, mdecompose, mdir, minv, mmul, mpoint, mul, qI, qall, qangle, qaxes, qinv, qmul, qrot, qunit, sub, toAngles, unit, off } from './math.js';
import { NEEDED, label, mirrorName, nameBones } from './names.js';
import reference from './reference.js';
import { sample } from './clip.js';

const REF = Object.keys(reference).length ? jointFrames(reference) : {};
const ALIGNED = /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/;
const small = v => v.every(x => Math.abs(x) < .05);

/** @typedef {{rotate: Record<string, number[]>, move: Record<string, number[]>}} Pose angles per bone in degrees [bend, twist, side];
 *  moves in leg lengths [left, up, forward] */

export class Model {
  /**
   * @param {ArrayBuffer|Uint8Array} bytes a .glb (or a .gltf with its data inside)
   * @param {string} [name]
   * @param {Record<string, string>} [known] which bone is which, for names this can't guess: {pelvis: 'Bone_01', ...}
   */
  static read(bytes, name, known) { return new Model(readGltf(bytes), name, known); }

  constructor(gltf, name, known = {}) {
    this.gltf = gltf; this.known = known; const j = gltf.json;
    this.nodes = (j.nodes ?? []).map((n, index) => ({ index, name: n.name ?? `node_${index}`, parent: -1, children: n.children ?? [], ...(n.matrix ? mdecompose(n.matrix) : { t: n.translation ?? [0, 0, 0], r: n.rotation ?? qI, s: n.scale ?? [1, 1, 1] }) }));
    for (const n of this.nodes) for (const c of n.children) this.nodes[c].parent = n.index;
    this.order = []; const visit = i => { this.order.push(i); this.nodes[i].children.forEach(visit); };
    this.nodes.filter(n => n.parent < 0).forEach(n => visit(n.index));
    for (const i of this.order) { const n = this.nodes[i]; n.world = mmul(this.nodes[n.parent]?.world ?? mI, mcompose(n.t, n.r, n.s)); n.turn = mdecompose(n.world).r; }

    // a model without a skin moves by its parts
    const joints = new Set((j.skins ?? []).flatMap(s => s.joints)); this.skinned = joints.size > 0;
    const list = this.order.filter(i => this.skinned ? joints.has(i) : true).map(i => this.nodes[i]);
    const vrm = j.extensions?.VRMC_vrm?.humanoid?.humanBones ?? Object.fromEntries((j.extensions?.VRM?.humanoid?.humanBones ?? []).map(b => [b.bone, b]));
    const names = nameBones(list, { ...fromVrm(vrm, this.nodes), ...known }), taken = new Set(names.values());
    /** @type {Record<string, any>} */ this.bones = {}; this.byNode = new Map();
    list.forEach((n, i) => {
      let id = names.get(i) ?? n.name; if (!names.has(i)) for (let k = 2, base = id; taken.has(id) || this.bones[id]; k++) id = `${base} ${k}`;
      let p = n.parent; while (p >= 0 && !this.byNode.has(p)) p = this.nodes[p].parent;
      const b = { id, name: n.name, label: label(id), node: n.index, parent: p >= 0 ? this.byNode.get(p).id : null, children: [] };
      if (b.parent) this.bones[b.parent].children.push(id);
      this.bones[id] = b; this.byNode.set(n.index, b);
    });
    this.ids = Object.keys(this.bones);                        // parents before children
    this.human = NEEDED.every(n => this.bones[n]) && this.#upright();
    this.extras = this.nodes.map(n => j.nodes[n.index].extras).find(e => e?.bone_shifts) ?? {};
    this.name = name ?? this.extras.label ?? 'model';
    this.#measure();
  }

  #measure() {
    const at = id => this.nodes[this.bones[id].node].world.slice(12, 15);
    // which way it faces: left and right bones tell
    let left = [0, 0, 0];
    for (const id of this.ids) { const o = mirrorName(id); if (o !== id && this.bones[o] && /(^|[_. ])l(eft)?($|[_. ])|Left|left/.test(id) && !/(Right|right)/.test(id)) left = add(left, sub(at(id), at(o))); }
    left = off(left, Y); this.facing = len(left) > 1e-6 ? qinv(qaxes(unit(left), Y, cross(unit(left), Y))) : qI;
    const turned = id => qrot(this.facing, at(id)), box = this.#box();
    this.size = box ? len(sub(box[1], box[0])) : Math.max(1e-6, ...this.ids.map(a => dist(at(a), at(this.ids[0]))));
    if (this.human) this.unit = dist(at('thigh_l'), at('calf_l')) + dist(at('calf_l'), at('foot_l'));
    else this.unit = box ? box[1][1] - box[0][1] || this.size : this.size;
    const mid = this.human ? mul(add(turned('thigh_l'), turned('thigh_r')), .5) : [0, 0, 0];
    const back = this.human && reference.thigh_l ? reference.thigh_l[2] * this.unit / refLeg() : 0;
    this.origin = [mid[0], box ? box[0][1] : this.human ? turned('foot_l')[1] - .09 * this.unit : 0, mid[2] - back];
    this.height = box ? box[1][1] - box[0][1] : this.size;
    /** joint positions at rest: left +X, up +Y, forward +Z, the feet on 0 */
    this.head = Object.fromEntries(this.ids.map(id => [id, sub(turned(id), this.origin)]));
    const own = jointFrames(this.head);
    for (const id of this.ids) {
      const b = this.bones[id], up = this.bones[b.parent];
      b.lean = up?.lean ?? qI; b.axes = own[id] ?? qI;
      if (this.human && ALIGNED.test(id) && REF[id] && own[id]) {       // arms at rest can be level or hang: zero means the same place for all
        const lean = qmul(REF[id], qinv(own[id])), far = qangle(lean, qI) > (/^(upper|lower|hand)/.test(id) ? 20 : 40);
        b.lean = far ? lean : qI; if (far) b.axes = REF[id];
      } else if (own[id] && this.human) b.lean = qI;
    }
    this.bind = {};
    for (const id of this.ids) { const b = this.bones[id], v = toAngles(qall(qinv(b.axes), this.#up(b), qinv(b.lean), b.axes)); if (!small(v)) this.bind[id] = v; }
  }
  /** Four-legged animals have the same bones, but not where a person has them. */
  #upright() {
    const at = id => this.nodes[this.bones[id].node].world.slice(12, 15), spine = unit(sub(at('head'), at('pelvis')));
    return spine[1] > .7 && at('hand_l')[1] > at('foot_l')[1] + .25 * (at('pelvis')[1] - at('foot_l')[1]);
  }
  #up(b) { return this.bones[b.parent]?.lean ?? qI; }

  #box() {
    let lo = null, hi = null;
    this.eachPoint((x, y, z) => { const v = qrot(this.facing ?? qI, [x, y, z]); lo = lo ? lo.map((a, i) => Math.min(a, v[i])) : v; hi = hi ? hi.map((a, i) => Math.max(a, v[i])) : v; }, 7);
    return lo && [lo, hi];
  }
  /** Calls fn with the model's points as they stand at rest; step skips points. */
  eachPoint(fn, step = 1) {
    for (const part of this.parts()) {
      const p = part.positions;
      for (let i = 0; i < p.length / 3; i += step) { const v = part.place(i, [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]); fn(v[0], v[1], v[2]); }
    }
  }
  /** The drawn pieces of the model, each with its points and the bones that carry them. Worked out once. */
  parts() {
    if (this.partList) return this.partList;
    const g = this.gltf, j = g.json, out = [];
    for (const n of this.nodes) {
      const node = j.nodes[n.index]; if (node.mesh === undefined) continue;
      const skin = node.skin !== undefined ? j.skins[node.skin] : null, ibm = skin?.inverseBindMatrices !== undefined ? g.read(skin.inverseBindMatrices) : null;
      const bind = skin?.joints.map((b, i) => mmul(this.nodes[b].world, ibm ? Array.from(ibm.subarray(i * 16, i * 16 + 16)) : mI));
      j.meshes[node.mesh].primitives.forEach((prim, index) => {
        if (prim.attributes.POSITION === undefined || (prim.mode ?? 4) < 4) return;
        const a = prim.attributes, positions = g.read(a.POSITION), slots = [];
        if (skin) for (let k = 0; a['JOINTS_' + k] !== undefined; k++) slots.push([g.read(a['JOINTS_' + k]), g.read(a['WEIGHTS_' + k])]);
        const part = { node: n.index, mesh: node.mesh, index, prim, positions, slots, bind, skin, indices: prim.indices !== undefined ? g.read(prim.indices) : null };
        part.place = (i, v) => {
          if (!bind) return mpoint(n.world, v);
          let o = [0, 0, 0], total = 0;
          for (const [js, ws] of slots) for (let c = 0; c < 4; c++) { const w = ws[i * 4 + c]; if (w) { o = add(o, mul(mpoint(bind[js[i * 4 + c]], v), w)); total += w; } }
          return total ? mul(o, 1 / total) : v;
        };
        out.push(part);
      });
    }
    return this.partList = out;
  }

  /** The names of the model's own blend shapes. */
  shapes() {
    const names = new Set();
    for (const m of this.gltf.json.meshes ?? []) { const n = m.primitives[0]?.targets?.length ?? 0; for (let i = 0; i < n; i++) names.add(m.extras?.targetNames?.[i] ?? `shape ${i + 1}`); }
    return [...names];
  }

  controls(id) { return controls(id); }
  /** The angles a bone has in a pose; bones the pose leaves out stay as the model came. */
  angles(pose, id) { return pose?.rotate?.[id] ?? this.bind[id] ?? [0, 0, 0]; }

  /** A bone's turn from rest, in body axes, for the three angles. */
  turnOf(id, angles) { const b = this.bones[id]; return qall(qinv(this.#up(b)), b.axes, fromAngles(angles), qinv(b.axes), b.lean); }
  /** The other way round: the angles for a turn in body axes. */
  anglesOf(id, turn, hint) { const b = this.bones[id]; return toAngles(qall(qinv(b.axes), this.#up(b), turn, qinv(b.lean), b.axes), hint); }

  /** Where every joint is in a pose, and how far it is turned from rest, in body axes. */
  solve(pose) {
    const at = {}, turn = {};
    for (const id of this.ids) {
      const b = this.bones[id], own = this.turnOf(id, this.angles(pose, id)), moved = mul(pose?.move?.[id] ?? [0, 0, 0], this.unit);
      if (b.parent) { turn[id] = qmul(turn[b.parent], own); at[id] = add(at[b.parent], qrot(turn[b.parent], add(sub(this.head[id], this.head[b.parent]), moved))); }
      else { turn[id] = own; at[id] = add(this.head[id], moved); }
    }
    return { at, turn };
  }

  /** Rotation and position for each bone's node in the file, ready for an engine. */
  locals(pose) {
    const out = new Map();
    for (const id of this.ids) {
      const b = this.bones[id], n = this.nodes[b.node], up = this.nodes[n.parent], base = up?.turn ?? qI;
      const t = qall(qinv(this.facing), this.turnOf(id, this.angles(pose, id)), this.facing);
      const r = qunit(qall(qinv(base), t, n.turn)), m = pose?.move?.[id];
      out.set(b.node, { r, t: m ? add(n.t, mdir(minv(up?.world ?? mI), mul(qrot(qinv(this.facing), m), this.unit))) : n.t, moved: !!m });
    }
    return out;
  }
  /** A node rotation from a file as our angles. */
  fromLocal(id, r, hint) {
    const n = this.nodes[this.bones[id].node], base = this.nodes[n.parent]?.turn ?? qI;
    return this.anglesOf(id, qall(this.facing, base, r, qinv(n.turn), qinv(this.facing)), hint);
  }

  /** Every node's place in the world in a pose, for drawing. */
  worlds(pose) {
    const local = this.locals(pose), out = [];
    for (const i of this.order) { const n = this.nodes[i], l = local.get(i); out[i] = mmul(out[n.parent] ?? mI, mcompose(l?.t ?? n.t, l?.r ?? n.r, n.s)); }
    return out;
  }

  /** The animations stored in the file, as clips that can be edited. */
  clips() {
    const g = this.gltf, ease = { LINEAR: 'linear', STEP: 'hold', CUBICSPLINE: 'flow' };
    return (g.json.animations ?? []).map((a, k) => {
      const tracks = {}; let duration = 0;
      for (const c of a.channels) {
        const b = this.byNode.get(c.target.node), path = c.target.path; if (!b || !['rotation', 'translation'].includes(path)) continue;
        const s = a.samplers[c.sampler], times = g.read(s.input), values = g.read(s.output), n = path === 'rotation' ? 4 : 3, cubic = s.interpolation === 'CUBICSPLINE';
        const node = this.nodes[b.node], base = this.nodes[node.parent]?.world ?? mI, keys = []; let hint = this.bind[b.id] ?? [0, 0, 0];
        for (let i = 0; i < times.length; i++) {
          const at = (cubic ? i * 3 + 1 : i) * n, raw = Array.from(values.subarray(at, at + n));
          const v = n === 4 ? hint = this.fromLocal(b.id, qunit(raw), hint) : mul(qrot(this.facing, mdir(base, sub(raw, node.t))), 1 / this.unit);
          keys.push({ t: times[i], v: v.map(x => +x.toFixed(n === 4 ? 2 : 4)), ease: ease[s.interpolation ?? 'LINEAR'] });
        }
        duration = Math.max(duration, times.at(-1) ?? 0);
        const still = keys.every(x => x.v.every((q, i) => Math.abs(q - keys[0].v[i]) < (n === 4 ? .05 : .0005)));
        if (n === 3 && still && len(keys[0].v) < .002) continue;
        (tracks[b.id] ??= {})[n === 4 ? 'rotate' : 'move'] = still ? [{ ...keys[0], t: 0 }] : keys;
      }
      return { format: 'sourcicus-clip', version: 1, name: a.name ?? `Animation ${k + 1}`, duration: +duration.toFixed(4) || 1, loop: true, tracks };
    }).filter(c => Object.keys(c.tracks).length);
  }

  /** The model as a .glb with these clips as its animations. keep: also leave the file's own animations in. */
  toGlb(clips = [], { fps = 30, keep = false, mesh = true } = {}) {
    const g = this.gltf.copy(), j = g.json; if (!keep) j.animations = [];
    for (const clip of clips) {
      const count = Math.max(2, Math.round(clip.duration * fps) + 1), times = Float32Array.from({ length: count }, (_, i) => i / (count - 1) * clip.duration);
      const input = g.write(times, 'SCALAR', { bounds: true }), start = g.write(new Float32Array([0]), 'SCALAR', { bounds: true });
      const frames = Array.from(times, t => this.locals(sample(clip, t))), anim = { name: clip.name, channels: [], samplers: [] };
      for (const id of Object.keys(clip.tracks)) {
        const b = this.bones[id]; if (!b) continue;
        for (const [path, key, n] of [['rotation', 'r', 4], ['translation', 't', 3]]) {
          if (!clip.tracks[id][key === 'r' ? 'rotate' : 'move']?.length) continue;
          const rows = frames.map(f => f.get(b.node)[key]);
          if (n === 4) for (let i = 1; i < count; i++) if (rows[i].reduce((s, x, c) => s + x * rows[i - 1][c], 0) < 0) rows[i] = rows[i].map(x => -x);
          const still = rows.every(r => r.every((x, c) => Math.abs(x - rows[0][c]) < 1e-6));
          const output = g.write(Float32Array.from(still ? rows[0] : rows.flat()), n === 4 ? 'VEC4' : 'VEC3');
          anim.channels.push({ sampler: anim.samplers.push({ input: still ? start : input, output, interpolation: 'LINEAR' }) - 1, target: { node: b.node, path } });
        }
      }
      if (anim.channels.length) (j.animations ??= []).push(anim);
    }
    if (!mesh) {                                                // the skeleton and its animations alone, for engines that share them
      for (const n of j.nodes) { delete n.mesh; delete n.skin; delete n.extras; delete n.extensions; }
      for (const k of ['meshes', 'skins', 'materials', 'textures', 'images', 'samplers', 'extensions', 'extensionsUsed', 'extensionsRequired']) delete j[k];
    }
    j.asset = { ...j.asset, generator: 'Open Sourcicus' };
    return g.toGlb();
  }
}

const refLeg = () => dist(reference.thigh_l, reference.calf_l) + dist(reference.calf_l, reference.foot_l);
const VRM = { hips: 'pelvis', spine: 'spine_01', chest: 'spine_02', upperChest: 'spine_03', neck: 'neck_01', head: 'head', Shoulder: 'clavicle', UpperArm: 'upperarm', LowerArm: 'lowerarm', Hand: 'hand', UpperLeg: 'thigh', LowerLeg: 'calf', Foot: 'foot', Toes: 'ball', Eye: 'eye' };
function fromVrm(list, nodes) {
  const out = {};
  for (const [k, b] of Object.entries(list)) { const s = /^(left|right)(.+)$/.exec(k), ours = s ? VRM[s[2]] && `${VRM[s[2]]}_${s[1][0]}` : VRM[k]; if (ours && nodes[b.node]) out[ours] = nodes[b.node].name; }
  return out;
}
