// Puts a thing in a person's hand, or on any other bone, and saves it as part of the model. It then follows every move.
//   node examples/hold.js man sword out/man-sword.glb
//   node examples/hold.js hero.glb axe.glb out/hero-axe.glb --bone hand_l
// The thing is sword, spear, or your own .glb: in metres, the grip at 0, pointing up (+Y), its edge or front towards +X.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Gltf, readGltf } from '../src/glb.js';
import { palmOf } from '../src/joints.js';
import { add, cross, len, mdecompose, mul, off, qall, qaxes, qinv, qrot, unit } from '../src/math.js';
import { Model } from '../src/model.js';
import { open } from '../src/node.js';

/** Solid shapes from rings of points [x, z] at heights y: enough for a simple weapon. Each is [colour, metal, [y, width, depth], ...]. */
function build(name, pieces) {
  const g = new Gltf({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }], meshes: [{ name, primitives: [] }], materials: [] }, []), j = g.json;
  for (const [colour, metal, ...rings] of pieces) {
    const at = [], out = [], corner = (r, i) => { const a = i / 8 * 2 * Math.PI; return [Math.cos(a) * r[1] / 2, r[0], Math.sin(a) * r[2] / 2]; };
    const face = (...p) => { const n = cross(add(p[1], mul(p[0], -1)), add(p[2], mul(p[0], -1))); if (len(n) > 1e-12) for (const v of p) { at.push(...v); out.push(...unit(n)); } };
    for (let i = 0; i < 8; i++) {
      for (let r = 0; r < rings.length - 1; r++) { const [a, b, c, d] = [corner(rings[r], i), corner(rings[r], i + 1), corner(rings[r + 1], i), corner(rings[r + 1], i + 1)]; face(a, c, b); face(b, c, d); }
      const low = rings[0], top = rings.at(-1); face([0, low[0], 0], corner(low, i), corner(low, i + 1)); face([0, top[0], 0], corner(top, i + 1), corner(top, i));
    }
    const material = j.materials.push({ pbrMetallicRoughness: { baseColorFactor: [...colour, 1], metallicFactor: metal, roughnessFactor: .45 } }) - 1;
    j.meshes[0].primitives.push({ attributes: { POSITION: g.write(Float32Array.from(at), 'VEC3', { bounds: true }), NORMAL: g.write(Float32Array.from(out), 'VEC3') }, material });
  }
  return g;
}
const STEEL = [.62, .65, .7], LEATHER = [.16, .09, .05], BRASS = [.6, .42, .15], WOOD = [.3, .18, .09];
export const ITEMS = {
  sword: () => build('sword', [[LEATHER, 0, [-.09, .028, .024], [.09, .028, .024]], [BRASS, .6, [-.13, .03, .03], [-.11, .05, .04], [-.09, .03, .03]], [BRASS, .6, [.09, .2, .03], [.115, .2, .03]], [STEEL, .7, [.115, .05, .012], [.75, .038, .009], [.86, .002, .002]]]),
  spear: () => build('spear', [[WOOD, 0, [-.85, .026, .026], [1, .026, .026]], [STEEL, .7, [.98, .034, .034], [1.05, .03, .02], [1.1, .07, .014], [1.28, .002, .002]]]),
};

/** A copy of the model with the thing on a bone. On a hand it lies in the palm; on another bone it stands upright at the joint. */
export function hold(model, item, bone = 'weapon_r') {
  const s = bone.at(-1), onHand = /^(weapon|hand)_[lr]$/.test(bone), id = model.bones[bone] ? bone : bone.replace('weapon_', 'hand_');
  if (!model.bones[id]) throw new Error(`There is no bone "${bone}". There are: ${model.ids.join(', ')}.`);
  if (onHand && !model.human) throw new Error('This finds the palm on a person only. Name another bone with --bone.');
  let spot = model.head[id], turn = [0, 0, 0, 1];                        // where it goes, in body axes
  if (onHand) {
    const { knuckle, across, palm } = palmOf(model.head, s), edge = unit(off(knuckle, across));
    turn = qaxes(edge, across, cross(edge, across));                     // out of the thumb side, the edge away from the wrist
    if (id.startsWith('hand_')) spot = add(spot, add(mul(knuckle, .85), mul(palm, .32 * len(knuckle))));
  }
  // the same in the bone's own axes and scale
  const node = model.nodes[model.bones[id].node], w = mdecompose(node.world), into = v => qrot(qinv(w.r), v).map((x, i) => x / w.s[i]), home = qinv(model.facing);
  const place = { name: 'held', translation: into(add(qrot(home, add(spot, model.origin)), mul(w.t, -1))), rotation: qall(qinv(w.r), home, turn), scale: w.s.map(x => 1 / x), children: [] };

  // both files in one: the thing's lists go behind the model's, and its numbers move up by as much
  const g = model.gltf.copy(), j = g.json, o = structuredClone(item.json), from = {};
  for (const k of ['nodes', 'meshes', 'materials', 'textures', 'images', 'samplers', 'accessors', 'bufferViews']) from[k] = (j[k] ?? []).length;
  const up = (x, key, list) => { if (x[key] !== undefined) x[key] += from[list]; }, textures = x => { for (const [k, v] of Object.entries(x ?? {})) if (v && typeof v === 'object') { if (/texture$/i.test(k)) up(v, 'index', 'textures'); textures(v); } };
  const roots = o.scenes?.[o.scene ?? 0]?.nodes ?? o.nodes.map((_, i) => i).filter(i => !o.nodes.some(n => n.children?.includes(i)));
  for (const n of o.nodes) { up(n, 'mesh', 'meshes'); if (n.children) n.children = n.children.map(c => c + from.nodes); delete n.skin; delete n.camera; }
  for (const m of o.meshes) for (const p of m.primitives) { up(p, 'material', 'materials'); up(p, 'indices', 'accessors'); for (const a of [p.attributes, ...p.targets ?? []]) for (const k in a) up(a, k, 'accessors'); }
  textures(o.materials); for (const t of o.textures ?? []) { up(t, 'source', 'images'); up(t, 'sampler', 'samplers'); }
  for (const i of o.images ?? []) up(i, 'bufferView', 'bufferViews');
  for (const a of o.accessors) { up(a, 'bufferView', 'bufferViews'); if (a.sparse) { up(a.sparse.indices, 'bufferView', 'bufferViews'); up(a.sparse.values, 'bufferView', 'bufferViews'); } }
  for (const v of o.bufferViews) v.buffer += g.buffers.length;
  for (const k of Object.keys(from)) if (o[k]) j[k] = [...j[k] ?? [], ...o[k]];
  j.buffers = [...j.buffers ?? [], ...o.buffers]; g.buffers.push(...item.buffers);
  for (const k of ['extensionsUsed', 'extensionsRequired']) if (o[k]) j[k] = [...new Set([...j[k] ?? [], ...o[k]])];
  place.children = roots.map(i => i + from.nodes); (j.nodes[node.index].children ??= []).push(j.nodes.push(place) - 1);
  return new Model(g, model.name, model.known);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), b = args.indexOf('--bone'), bone = b < 0 ? undefined : args.splice(b, 2)[1], [body, thing, to] = args;
  if (!to) { console.error('node examples/hold.js <model> <sword, spear or a .glb> <new file.glb> [--bone weapon_l]'); process.exit(1); }
  const held = hold(open(body), ITEMS[thing]?.() ?? readGltf(fs.readFileSync(thing)), bone);
  fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, held.toGlb([], { keep: true })); console.log(to);
}
