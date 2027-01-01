// Changes a model's build: its blend shapes, the length and width of its limbs, and where its joints sit. Works on any skinned
// model, because everything is worked out from the bones and the weights. The result is a new model at rest, skin and skeleton together.
import { X, Y, Z, add, dot, mI, mcompose, mdir, minv, mmul, mpoint, mul, qinv, qrot, sub, unit } from './math.js';
import { FINGERS, SIDES } from './names.js';
import { Model } from './model.js';

const sided = (...names) => SIDES.flatMap(s => names.map(n => `${n}_${s}`)), fingers = s => FINGERS.flatMap(f => [1, 2, 3].map(i => `${f}_0${i}_${s}`));
/** Sliders that change several bones at once: what each multiplies. */
export const PROPORTIONS = {
  legs: { label: 'Leg length', bones: sided('thigh', 'calf'), keys: ['length'], min: .6, max: 1.5 },
  arms: { label: 'Arm length', bones: sided('upperarm', 'lowerarm'), keys: ['length'], min: .6, max: 1.5 },
  torso: { label: 'Torso length', bones: ['spine_01', 'spine_02', 'spine_03'], keys: ['length'], min: .7, max: 1.4 },
  neck: { label: 'Neck length', bones: ['neck_01'], keys: ['length'], min: .5, max: 1.8 },
  shoulders: { label: 'Shoulder width', bones: sided('clavicle'), keys: ['length'], min: .7, max: 1.4 },
  legWidth: { label: 'Leg thickness', bones: sided('thigh', 'calf'), keys: ['width'], min: .6, max: 1.6 },
  armWidth: { label: 'Arm thickness', bones: sided('upperarm', 'lowerarm'), keys: ['width'], min: .6, max: 1.6 },
  head: { label: 'Head size', bones: ['head', 'eye_l', 'eye_r'], below: 'head', keys: ['length', 'width'], min: .6, max: 2 },
  hands: { label: 'Hand size', bones: SIDES.flatMap(s => ['hand_' + s, 'weapon_' + s, ...fingers(s)]), keys: ['length', 'width'], min: .6, max: 2 },
  feet: { label: 'Foot size', bones: sided('foot', 'ball'), keys: ['length', 'width'], min: .6, max: 1.8 },
};

/** @typedef {{shapes?: Record<string, number>, proportions?: Record<string, number>, bones?: Record<string, {length?: number, width?: number}>,
 *  joints?: Record<string, number[]>, mirror?: boolean}} Build
 *  shapes: blend shape -> amount; proportions: name from PROPORTIONS -> factor; bones: bone -> factors; joints: bone -> [left, up, forward] in model units */

export const isPlain = b => !b || [b.shapes, b.joints].every(o => Object.values(o ?? {}).every(v => Array.isArray(v) ? v.every(x => !x) : !v)) && Object.values(b.proportions ?? {}).every(v => v === 1) && Object.values(b.bones ?? {}).every(v => (v.length ?? 1) === 1 && (v.width ?? 1) === 1);

/** The model with a build applied. The one passed in is not changed. */
export function shape(model, build = {}) {
  if (isPlain(build)) return model;
  const { shapes = {}, proportions = {}, bones = {}, joints = {} } = build, B = model.bones, nodes = model.nodes, world = id => nodes[B[id].node].world;
  for (const k of Object.keys(shapes)) if (!model.shapes().includes(k)) throw new Error(`"${model.name}" has no blend shape "${k}". It has: ${model.shapes().join(', ') || 'none'}.`);
  for (const k of Object.keys(proportions)) if (!PROPORTIONS[k]) throw new Error(`There is no proportion "${k}". There are: ${Object.keys(PROPORTIONS).join(', ')}.`);
  for (const k of [...Object.keys(bones), ...Object.keys(joints)]) if (!B[k]) throw new Error(`"${model.name}" has no bone "${k}".`);

  const factor = Object.fromEntries(model.ids.map(id => [id, { length: 1, width: 1 }]));
  for (const [k, v] of Object.entries(proportions)) {
    const p = PROPORTIONS[k], list = new Set(p.bones);
    if (p.below) { const down = id => { list.add(id); B[id]?.children.forEach(down); }; if (B[p.below]) down(p.below); }
    for (const id of list) if (factor[id]) for (const key of p.keys) factor[id][key] *= v;
  }
  for (const [id, v] of Object.entries(bones)) for (const key of ['length', 'width']) factor[id][key] *= v[key] ?? 1;

  // where each joint goes: blend shapes first (our own bodies say how those move the bones), then the limbs above it
  const shifts = model.extras.bone_shifts ? JSON.parse(model.extras.bone_shifts) : {}, head = {}, from = {}, S = {};
  for (const id of model.ids) { let h = world(id).slice(12, 15); for (const [s, w] of Object.entries(shapes)) { const d = shifts[s]?.[id] ?? shifts[s]?.[B[id].name]; if (d) h = add(h, mul(d, w)); } from[id] = h; }
  const next = { thigh: 'calf', calf: 'foot', upperarm: 'lowerarm', lowerarm: 'hand', hand: 'middle_01', foot: 'ball', clavicle: 'upperarm' };
  for (const id of model.ids) {
    const b = B[id], f = factor[id], m = /^(.+)_([lr])$/.exec(id), kid = m && B[`${next[m[1]]}_${m[2]}`] ? `${next[m[1]]}_${m[2]}` : b.children.find(c => /^(spine|neck|head)/.test(c)) ?? b.children[0];
    const d = kid ? sub(from[kid], from[id]) : b.parent ? sub(from[id], from[b.parent]) : Y, a = Math.hypot(...d) > 1e-9 ? unit(d) : Y;
    head[id] = b.parent ? S[b.parent](from[id]) : from[id];
    const o = from[id], to = head[id], grow = v => add(mul(v, f.width), mul(a, dot(v, a) * (f.length - f.width)));
    S[id] = v => add(to, grow(sub(v, o))); S[id].linear = grow;
  }
  const asMatrix = fn => { const o = fn([0, 0, 0]), c = [X, Y, Z].map(e => sub(fn(e), o)); return [...c[0], 0, ...c[1], 0, ...c[2], 0, ...o, 1]; };
  const M = Object.fromEntries(model.ids.map(id => [id, asMatrix(S[id])]));

  const g = model.gltf.copy(), j = g.json, names = m => j.meshes[m].extras?.targetNames ?? [], ours = !!model.extras.bone_shifts, done = []; let low = Infinity, was = Infinity;
  for (const part of model.parts()) {
    const { prim, positions: P, slots, skin } = part, n = P.length / 3, p = j.meshes[part.mesh].primitives[part.index], N = prim.attributes.NORMAL !== undefined ? model.gltf.read(prim.attributes.NORMAL) : null;
    const key = `${part.mesh}/${part.index}`; if (done.some(d => d.key === key)) throw new Error('Two parts of this model share one mesh, which the shape tools cannot tell apart. Export it with separate meshes.');
    const points = Float32Array.from(P), normals = N && Float32Array.from(N), weights = (prim.targets ?? []).map((_, i) => shapes[names(part.mesh)[i] ?? `shape ${i + 1}`] ?? 0);
    weights.forEach((w, i) => { if (!w) return; for (const [attr, out] of [['POSITION', points], ['NORMAL', normals]]) if (out && prim.targets[i][attr] !== undefined) { const d = model.gltf.read(prim.targets[i][attr]); for (let k = 0; k < d.length; k++) out[k] += d[k] * w; } });
    let mats, place;
    if (skin) mats = skin.joints.map((node, i) => mmul(M[model.byNode.get(node).id], part.bind[i]));
    else {                                                   // a solid part goes with the bone that carries it and keeps its own axes
      let q = part.node; while (q >= 0 && !model.byNode.has(q)) q = nodes[q].parent; const id = model.byNode.get(q)?.id;
      mats = [id ? mmul(M[id], nodes[part.node].world) : nodes[part.node].world]; place = id;
    }
    const mix = (i, out) => { if (!skin) { out.set(mats[0]); return; } out.fill(0); let t = 0; for (const [js, ws] of slots) for (let c = 0; c < 4; c++) { const w = ws[i * 4 + c]; if (!w) continue; t += w; const m = mats[js[i * 4 + c]]; for (let k = 0; k < 16; k++) out[k] += m[k] * w; } if (t) for (let k = 0; k < 16; k++) out[k] /= t; else out.set(mI); };
    const A = new Float64Array(16), moved = new Float32Array(n * 3), turned = N && new Float32Array(n * 3), deltas = ours ? [] : (prim.targets ?? []).map((t, i) => t.POSITION !== undefined && { i, d: model.gltf.read(t.POSITION), out: new Float32Array(n * 3) }).filter(Boolean);
    for (let i = 0; i < n; i++) {
      mix(i, A); const v = mpoint(A, [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]]); moved.set(v, i * 3); if (v[1] < low) low = v[1]; was = Math.min(was, part.place(i, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])[1]);
      if (N) { const [a, b, c, , d, e, f, , g1, h, k] = A, q = [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]]; turned.set(unit([(e * k - f * h) * q[0] + (f * g1 - d * k) * q[1] + (d * h - e * g1) * q[2], (c * h - b * k) * q[0] + (a * k - c * g1) * q[1] + (b * g1 - a * h) * q[2], (b * f - c * e) * q[0] + (c * d - a * f) * q[1] + (a * e - b * d) * q[2]]), i * 3); }
      for (const t of deltas) t.out.set(mdir(A, [t.d[i * 3], t.d[i * 3 + 1], t.d[i * 3 + 2]]), i * 3);
    }
    done.push({ key, part, p, moved, turned, deltas, weights, place });
  }
  // longer legs must not go through the floor
  const rise = Number.isFinite(low) ? was - low : 0, lift = [0, rise, 0], final = {}, face = v => qrot(qinv(model.facing), v);
  for (const id of model.ids) { final[id] = add(head[id], lift); const d = joints[id]; if (d) final[id] = add(final[id], face(d)); }

  const W = []; for (const i of model.order) {
    const n = nodes[i], up = W[n.parent] ?? mI, b = model.byNode.get(i); let t = n.t;
    if (b) t = mpoint(minv(up), final[b.id]);
    W[i] = mmul(up, mcompose(t, n.r, n.s));
    if (b) { const node = j.nodes[i]; delete node.matrix; node.translation = t; node.rotation = n.r; if (n.s.some(x => Math.abs(x - 1) > 1e-7)) node.scale = n.s; else delete node.scale; }
  }
  const skins = new Map();
  for (const d of done) {
    const { part, p, moved, turned } = d, n = moved.length / 3, own = part.skin ? null : minv(W[part.node]);
    for (let i = 0; i < n; i++) { let v = [moved[i * 3], moved[i * 3 + 1] + rise, moved[i * 3 + 2]]; if (own) v = mpoint(own, v); moved.set(v, i * 3); if (own && turned) turned.set(unit(mdir(own, [turned[i * 3], turned[i * 3 + 1], turned[i * 3 + 2]])), i * 3); }
    p.attributes = { ...p.attributes, POSITION: g.write(moved, 'VEC3', { target: 34962, bounds: true }) }; if (turned) p.attributes.NORMAL = g.write(turned, 'VEC3', { target: 34962 });
    if (ours) { delete p.targets; delete j.meshes[part.mesh].weights; if (j.meshes[part.mesh].extras) delete j.meshes[part.mesh].extras.targetNames; }
    else if (p.targets) { p.targets = p.targets.map((t, i) => { const o = d.deltas.find(x => x.i === i); return o ? { POSITION: g.write(o.out, 'VEC3', { bounds: true }) } : t; }); }
    if (part.skin) skins.set(j.nodes[part.node].skin, true);
  }
  // the points now stand where they are at rest, so every bone is bound right there
  for (const i of skins.keys()) { const s = j.skins[i]; s.inverseBindMatrices = g.write(Float32Array.from(s.joints.flatMap(q => minv(W[q]))), 'MAT4'); }
  if (ours) for (const n of j.nodes) if (n.extras?.bone_shifts) { n.extras = { ...n.extras }; delete n.extras.bone_shifts; delete n.extras.limits; }
  const out = new Model(g, model.name, model.known); out.pictures = model.pictures; return out;
}
