// Last step for a body from Blender: a neutral mannequin colour with a fitted base layer painted on. Other models pass through.
//   node pipeline/finish.js pipeline/out/man.glb models/man.glb
import fs from 'node:fs';
import { Model } from '../src/model.js';
import { png } from '../src/png.js';
const [from, to] = process.argv.slice(2), m = Model.read(fs.readFileSync(from)), g = m.gltf, j = g.json, h = m.head, step = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
if (m.human && m.extras.bone_shifts) {
  const body = m.parts().find(p => p.positions.length > 30000), P = Float32Array.from(body.positions), n = P.length / 3, idx = body.indices, uv = g.read(body.prim.attributes.TEXCOORD_0), id = body.skin.joints.map((_, i) => m.ids.find(b => m.bones[b].node === body.skin.joints[i]) ?? '');
  const hem = h.calf_l[1] + .66 * (h.thigh_l[1] - h.calf_l[1]), collar = h.clavicle_l[1], wide = h.upperarm_l[0];
  const worn = [], spot = [];
  for (let i = 0; i < n; i++) {
    spot.push(body.place(i, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])); let arm = 0;
    for (const [js, ws] of body.slots) for (let k = 0; k < 4; k++) if (/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky|weapon)/.test(id[js[i * 4 + k]])) arm += ws[i * 4 + k]; worn.push(arm);
  }
  // how far inside the base layer a point of the skin is, metres: below the collar, above the hem, and not on the arms
  const inside = ([x, y, z], arm) => { const a = Math.abs(x), strap = collar + .03 + .35 * Math.max(0, a - .05) - .62 * Math.max(0, .075 - Math.hypot(a * .9, 0)) * (z > .02 ? 1.3 : .7); return Math.min(y - hem, strap - y, (wide * .93 - a) + Math.max(0, h.spine_03[1] + .06 - y) * .8, (.62 - arm) * .12); };
  // points that share a place are one point, split where the texture is
  const key = new Map(), same = spot.map(p => { const k = p.map(x => x.toFixed(5)).join(); if (!key.has(k)) key.set(k, key.size); return key.get(k); }), near = Array.from({ length: key.size }, () => new Set());
  for (let i = 0; i < idx.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { near[same[idx[i + a]]].add(same[idx[i + b]]); near[same[idx[i + b]]].add(same[idx[i + a]]); }
  let Q = Array(key.size), cloth = Array(key.size).fill(0); for (let i = 0; i < n; i++) { Q[same[i]] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; cloth[same[i]] = step(.0, .04, inside(spot[i], worn[i])); }
  // cloth lies over the body and doesn't show every detail. Smoothing alone would shrink the hips and thighs, so each step in is followed by one out (Taubin)
  for (let r = 0; r < 80; r++) { const by = r % 2 ? -.58 : .55; Q = Q.map((q, i) => cloth[i] ? q.map((x, d) => { let t = 0; for (const o of near[i]) t += Q[o][d]; return x + by * cloth[i] * (t / near[i].size - x); }) : q); }
  const N0 = g.read(body.prim.attributes.NORMAL), N = Float32Array.from(N0), sum = Q.map(() => [0, 0, 0]);
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => same[idx[i + k]]), u = Q[b].map((x, d) => x - Q[a][d]), v = Q[c].map((x, d) => x - Q[a][d]), f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const k of [a, b, c]) f.forEach((x, d) => { sum[k][d] += x; }); }
  for (let i = 0; i < n; i++) { const q = same[i]; P.set(Q[q], i * 3); if (cloth[q]) { const l = Math.hypot(...sum[q]) || 1, k = Math.min(1, cloth[q] * 2), v = sum[q].map((x, d) => x / l * k + N0[i * 3 + d] * (1 - k)), w = Math.hypot(...v) || 1; N.set(v.map(x => x / w), i * 3); } }
  body.prim.attributes.POSITION = g.write(P, 'VEC3', { target: 34962, bounds: true }); body.prim.attributes.NORMAL = g.write(N, 'VEC3', { target: 34962 });
  // the layer itself is a picture, so its edges are clean
  const size = 1024, px = new Uint8Array(size * size * 4), skinTone = [224, 219, 211], suit = [88, 106, 128], edge = [58, 71, 88]; for (let i = 0; i < px.length; i += 4) px.set([...skinTone, 255], i);
  const fill = new Uint8Array(size * size);
  for (let t = 0; t < idx.length; t += 3) {
    const T = [idx[t], idx[t + 1], idx[t + 2]], [A, B, C] = T.map(i => [uv[i * 2] * size, uv[i * 2 + 1] * size]), area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (!area) continue;
    const xs = [A[0], B[0], C[0]], ys = [A[1], B[1], C[1]];
    for (let y = Math.max(0, Math.floor(Math.min(...ys)) - 2); y <= Math.min(size - 1, Math.max(...ys) + 2); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs)) - 2); x <= Math.min(size - 1, Math.max(...xs) + 2); x++) {
      const X = x + .5, Y = y + .5, u = ((B[0] - X) * (C[1] - Y) - (B[1] - Y) * (C[0] - X)) / area, v = ((C[0] - X) * (A[1] - Y) - (C[1] - Y) * (A[0] - X)) / area, w = 1 - u - v, out = Math.min(u, v, w), at = y * size + x;
      if (out < 0 && (fill[at] || out < -3 / Math.sqrt(Math.abs(area)))) continue; if (out >= 0) fill[at] = 1;      // and a little past the seams
      const d = inside([0, 1, 2].map(k => u * spot[T[0]][k] + v * spot[T[1]][k] + w * spot[T[2]][k]), u * worn[T[0]] + v * worn[T[1]] + w * worn[T[2]]), on = step(-.0008, .0008, d), hemline = 1 - step(.006, .008, d);
      px.set(skinTone.map((s, k) => Math.round(s + (suit[k] + (edge[k] - suit[k]) * hemline - s) * on)), at * 4);
    }
  }
  const bytes = new Uint8Array(png({ width: size, height: size, data: px })); g.json.bufferViews.push({ buffer: g.buffers.length, byteLength: bytes.length }); g.buffers.push(bytes); j.buffers.push({ byteLength: bytes.length });
  const image = (j.images ??= []).push({ name: 'base_layer', mimeType: 'image/png', bufferView: j.bufferViews.length - 1 }) - 1, texture = (j.textures ??= []).push({ source: image }) - 1, skin = j.materials.find(x => x.name === 'skin');
  skin.pbrMetallicRoughness = { baseColorTexture: { index: texture }, metallicFactor: 0, roughnessFactor: .75 };
}
fs.writeFileSync(to, m.toGlb([], { keep: true })); console.log(to, (fs.statSync(to).size / 1e6).toFixed(2), 'MB');
