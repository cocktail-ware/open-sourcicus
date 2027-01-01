// Draws a model without a graphics card or a browser, so a script or an agent can look at what it made.
import { add, cross, mI, mmul, mpoint, mul, qrot, sub, unit } from './math.js';
import { sample } from './clip.js';

/** Colours that tell the limbs apart: left blue, right orange. */
const GUIDE = id => /_l$/.test(id) ? (/^(thigh|calf|foot|ball)/.test(id) ? [.20, .42, .85] : [.35, .68, .95]) : /_r$/.test(id) ? (/^(thigh|calf|foot|ball)/.test(id) ? [.85, .36, .12] : [.97, .62, .25]) : [.72, .72, .70];
const srgb = x => x <= 0 ? 0 : x >= 1 ? 255 : Math.round(255 * (x < .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055));

/** Points of every part in a pose, in body axes with the feet on 0. */
export function posed(model, pose) {
  const W = model.worlds(pose), g = model.gltf, body = v => sub(qrot(model.facing, v), model.origin);
  return model.parts().map(p => {
    p.ibm ??= p.skin && (p.skin.inverseBindMatrices !== undefined ? g.read(p.skin.inverseBindMatrices) : null);
    const mats = p.skin ? p.skin.joints.map((j, i) => mmul(W[j], p.ibm ? Array.from(p.ibm.subarray(i * 16, i * 16 + 16)) : mI)) : null, n = p.positions.length / 3, out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = [p.positions[i * 3], p.positions[i * 3 + 1], p.positions[i * 3 + 2]]; let o;
      if (!mats) o = mpoint(W[p.node], v);
      else { let x = 0, y = 0, z = 0, t = 0; for (const [js, ws] of p.slots) for (let c = 0; c < 4; c++) { const w = ws[i * 4 + c]; if (!w) continue; const q = mpoint(mats[js[i * 4 + c]], v); x += q[0] * w; y += q[1] * w; z += q[2] * w; t += w; } o = t ? [x / t, y / t, z / t] : v; }
      out.set(body(o), i * 3);
    }
    return { part: p, points: out };
  });
}

/** The box around a model over a set of poses: [least, most]. */
export function bounds(model, poses) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const pose of poses) for (const { points } of posed(model, pose)) for (let i = 0; i < points.length; i++) { const c = i % 3; if (points[i] < lo[c]) lo[c] = points[i]; if (points[i] > hi[c]) hi[c] = points[i]; }
  return [lo, hi];
}

/**
 * @param {object} o width, height, turn (degrees round the body: 0 front, 90 its left side), tilt (degrees from above), box (from bounds),
 *   guide (colour the limbs), background ([r, g, b] 0..255 or null for none)
 * @returns {{width: number, height: number, data: Uint8Array}} RGBA
 */
export function draw(model, pose, { width = 320, height = 320, turn = 30, tilt = 8, box, guide = false, background = [244, 242, 238] } = {}) {
  const S = 2, w = width * S, h = height * S, col = new Float32Array(w * h * 4), depth = new Float32Array(w * h).fill(-1e9);
  const b = box ?? bounds(model, [pose]), c = mul(add(b[0], b[1]), .5), a = turn * Math.PI / 180, e = tilt * Math.PI / 180;
  const back = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)], right = unit(cross([0, 1, 0], back)), up = cross(back, right);
  const span = d => Math.abs(d[0]) * (b[1][0] - b[0][0]) + Math.abs(d[1]) * (b[1][1] - b[0][1]) + Math.abs(d[2]) * (b[1][2] - b[0][2]), scale = .92 * Math.min(w / span(right), h / span(up));
  const key = unit(add(add(mul(back, .7), mul(up, .8)), mul(right, -.6))), rim = unit(add(mul(back, -.6), add(mul(up, .5), mul(right, .8))));
  const tri = (P, color, alpha, normals, tex, uv) => {
    const [ax, ay, , bx, by, , cx, cy] = [...P[0], ...P[1], ...P[2]], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(area) < 1e-9) return;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5, py = y + .5, u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area, t = 1 - u - v;
      if (u < 0 || v < 0 || t < 0) continue;
      const z = u * P[0][2] + v * P[1][2] + t * P[2][2], i = y * w + x; if (z <= depth[i]) continue; depth[i] = z;
      let l = 1; if (normals) { const n = unit([0, 1, 2].map(k => u * normals[0][k] + v * normals[1][k] + t * normals[2][k])); const d = n[0] * key[0] + n[1] * key[1] + n[2] * key[2], r = n[0] * rim[0] + n[1] * rim[1] + n[2] * rim[2]; l = .30 + .10 * n[1] + .72 * Math.max(0, d) + .22 * Math.max(0, r); }
      let texel = null; if (tex) { const wrap = (q, m) => Math.min(m - 1, Math.floor((q - Math.floor(q)) * m)), k = (wrap(u * uv[0][1] + v * uv[1][1] + t * uv[2][1], tex.height) * tex.width + wrap(u * uv[0][0] + v * uv[1][0] + t * uv[2][0], tex.width)) * 4; texel = [0, 1, 2].map(d => (tex.data[k + d] / 255) ** 2.2); if (guide) texel.fill(.3 + .7 * (texel[0] * .2 + texel[1] * .7 + texel[2] * .1)); }
      for (let k = 0; k < 3; k++) col[i * 4 + k] = (u * color[0][k] + v * color[1][k] + t * color[2][k]) * (texel ? texel[k] : 1) * l; col[i * 4 + 3] = alpha;
    }
  };
  const view = v => { const d = sub(v, c); return [w / 2 + scale * (d[0] * right[0] + d[1] * right[1] + d[2] * right[2]), h / 2 - scale * (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]), d[0] * back[0] + d[1] * back[1] + d[2] * back[2]]; };
  for (const { part, points } of posed(model, pose)) {
    const n = points.length / 3, V = Array.from({ length: n }, (_, i) => view(points.subarray(i * 3, i * 3 + 3))), idx = part.indices ?? Uint32Array.from({ length: n }, (_, i) => i), N = new Float32Array(n * 3);
    for (let i = 0; i + 2 < idx.length; i += 3) { const [p, q, r] = [idx[i], idx[i + 1], idx[i + 2]], P = k => points.subarray(k * 3, k * 3 + 3), f = cross(sub(P(q), P(p)), sub(P(r), P(p))); for (const k of [p, q, r]) for (let d = 0; d < 3; d++) N[k * 3 + d] += f[d]; }
    const m = model.gltf.json.materials?.[part.prim.material], base = (m?.pbrMetallicRoughness?.baseColorFactor ?? [.7, .7, .7, 1]).slice(0, 3);
    const tone = part.colors ??= part.prim.attributes.COLOR_0 !== undefined ? vertexColors(model, part, n, base) : null;
    const map = m?.pbrMetallicRoughness?.baseColorTexture, tex = map && model.pictures?.get(model.gltf.json.textures[map.index].source), uv = tex ? (part.uv ??= model.gltf.read(part.prim.attributes['TEXCOORD_' + (map.texCoord ?? 0)])) : null;
    const flesh = guide ? (part.guide ??= limbColors(model, part, n)) : null, color = i => flesh ? flesh[i] : tone ? tone[i] : base;
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const t = [idx[i], idx[i + 1], idx[i + 2]], normals = t.map(k => { const q = [N[k * 3], N[k * 3 + 1], N[k * 3 + 2]]; return q[0] * back[0] + q[1] * back[1] + q[2] * back[2] < 0 && m?.doubleSided ? mul(q, -1) : q; });
      tri(t.map(k => V[k]), t.map(color), 1, normals, tex, uv && t.map(k => [uv[k * 2], uv[k * 2 + 1]]));
    }
  }
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let r = 0, g = 0, bl = 0, al = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = ((y * S + j) * w + x * S + i) * 4, q = col[k + 3]; r += col[k] * q; g += col[k + 1] * q; bl += col[k + 2] * q; al += q; }
    const o = (y * width + x) * 4, cover = al / (S * S), rgb = al ? [r / al, g / al, bl / al].map(srgb) : [0, 0, 0];
    for (let k = 0; k < 3; k++) out[o + k] = background ? Math.round(rgb[k] * cover + background[k] * (1 - cover)) : rgb[k]; out[o + 3] = background ? 255 : Math.round(cover * 255);
  }
  return { width, height, data: out };
}
function vertexColors(model, part, n, base) { const a = model.gltf.json.accessors[part.prim.attributes.COLOR_0], k = a.type === 'VEC4' ? 4 : 3, c = model.gltf.read(part.prim.attributes.COLOR_0); return Array.from({ length: n }, (_, i) => base.map((x, d) => x * c[i * k + d])); }
function limbColors(model, part, n) {
  const of = node => { for (let i = node; i >= 0; i = model.nodes[i].parent) { const b = model.byNode.get(i); if (b) return GUIDE(b.id); } return GUIDE(''); };
  if (!part.skin) { const c = of(part.node); return Array(n).fill(c); }
  const tones = part.skin.joints.map(of);
  return Array.from({ length: n }, (_, i) => { const c = [0, 0, 0]; for (const [js, ws] of part.slots) for (let k = 0; k < 4; k++) for (let d = 0; d < 3; d++) c[d] += tones[js[i * 4 + k]][d] * ws[i * 4 + k]; return c; });
}

/** The times to take n frames at: a loop leaves out its end, which is its start again. */
export const frameTimes = (clip, n) => Array.from({ length: n }, (_, i) => clip.loop ? i / n * clip.duration : n > 1 ? i / (n - 1) * clip.duration : 0);
/** Every frame of a clip in one fixed frame, so the figure does not jump about. */
export function drawClip(model, clip, { frames = 8, ...o } = {}) {
  const poses = frameTimes(clip, frames).map(t => sample(clip, t)), box = o.box ?? bounds(model, poses); return poses.map(p => draw(model, p, { ...o, box }));
}
/** Frames side by side in one picture. */
export function sheet(frames, columns = Math.ceil(Math.sqrt(frames.length))) {
  const { width: w, height: h } = frames[0], rows = Math.ceil(frames.length / columns), out = { width: w * columns, height: h * rows, data: new Uint8Array(w * columns * h * rows * 4) };
  frames.forEach((f, i) => { for (let y = 0; y < h; y++) out.data.set(f.data.subarray(y * w * 4, (y + 1) * w * 4), ((Math.floor(i / columns) * h + y) * out.width + (i % columns) * w) * 4); });
  return out;
}
