// Clips: animations as plain data. A track belongs to one bone and holds keys {t, v, ease}; `ease` says how to get to the next key.
import { fromAngles, mix, qslerp, qunit, toAngles } from './math.js';
import { mirrorName } from './names.js';

export const EASES = {
  flow: 'Flow: passes through the keys without stopping',
  smooth: 'Smooth: starts and stops gently',
  linear: 'Steady: the same speed all the way',
  in: 'Speed up',
  out: 'Slow down',
  snap: 'Snap: goes past the key and settles back',
  hold: 'Hold: stays, then jumps',
};
const CURVES = { linear: k => k, smooth: k => k * k * (3 - 2 * k), in: k => k * k, out: k => k * (2 - k), snap: k => { const c = 1.9, x = k - 1; return 1 + (c + 1) * x ** 3 + c * x * x; }, hold: () => 0 };

export const newClip = (name = 'New clip', duration = 1, loop = true) => ({ format: 'sourcicus-clip', version: 1, name, duration, loop, tracks: {} });

/** A track's value at time t. kind: 'rotate' or 'move'. */
export function at(keys, t, kind, duration, loop) {
  const n = keys.length; if (!n) return undefined; if (n === 1) return keys[0].v;
  let i = -1; while (i + 1 < n && keys[i + 1].t <= t + 1e-9) i++;
  const wraps = loop && keys[n - 1].t < duration - 1e-6;             // a loop finds its own way back to its first key
  if (!wraps && i < 0) return keys[0].v; if (!wraps && i === n - 1) return keys[n - 1].v;
  const get = k => { const r = Math.floor(k / n), q = keys[k - r * n]; return { v: q.v, t: q.t + r * duration }; };
  const a = get(i), b = get(i + 1), span = b.t - a.t || 1e-9, k = Math.min(1, Math.max(0, (t - a.t) / span)), ease = keys[(i + n) % n].ease ?? 'flow';
  const ends = [wraps || i > 0 || (loop && closed(keys)), wraps || i + 2 < n || (loop && closed(keys))];
  const beyond = (s, e) => { const q = s + e; if (wraps) return get(q); if (q >= 0 && q < n) return get(q); return q < 0 ? { v: keys[n - 2].v, t: keys[n - 2].t - duration } : { v: keys[1].v, t: keys[1].t + duration }; };
  // turns of more than half a circle can only be told apart as angles
  const far = kind === 'rotate' && a.v.some((x, c) => Math.abs(x - b.v[c]) > 175);
  if (ease !== 'flow') {
    const e = CURVES[ease]?.(k) ?? k;
    return kind === 'move' || far ? mix(a.v, b.v, e) : toAngles(qslerp(fromAngles(a.v), fromAngles(b.v), e), mix(a.v, b.v, k));
  }
  const conv = kind === 'move' || far ? v => v : fromAngles, A = conv(a.v), same = (p, q) => p.reduce((s, x, c) => s + x * q[c], 0) < 0 && p.length === 4 ? q.map(x => -x) : q;
  const B = same(A, conv(b.v)), pa = ends[0] ? beyond(i, -1) : null, pb = ends[1] ? beyond(i + 1, 1) : null;
  const P = pa && same(A, conv(pa.v)), N = pb && same(B, conv(pb.v));
  const tangent = (p, tp, c, tc, nx, tn) => c.map((x, d) => { const l = (x - p[d]) / (tc - tp || 1), r = (nx[d] - x) / (tn - tc || 1); return l * r <= 0 ? 0 : 2 * l * r / (l + r) * .5 + Math.sign(l) * Math.min(Math.abs((nx[d] - p[d]) / (tn - tp)), 2 * Math.min(Math.abs(l), Math.abs(r))) * .5; });
  const zero = A.map(() => 0), ma = P ? tangent(P, pa.t, A, a.t, B, b.t) : zero, mb = N ? tangent(A, a.t, B, b.t, N, pb.t) : zero;
  const k2 = k * k, k3 = k2 * k, out = A.map((x, d) => (2 * k3 - 3 * k2 + 1) * x + (k3 - 2 * k2 + k) * span * ma[d] + (3 * k2 - 2 * k3) * B[d] + (k3 - k2) * span * mb[d]);
  return out.length === 4 ? toAngles(qunit(out), mix(a.v, b.v, k)) : out;
}
const closed = keys => keys[0].v.every((x, c) => Math.abs(x - keys.at(-1).v[c]) < .5);

/** The pose of a clip at time t. */
export function sample(clip, t) {
  const pose = { rotate: {}, move: {} };
  if (clip.loop && (t < 0 || t > clip.duration)) t = ((t % clip.duration) + clip.duration) % clip.duration;
  for (const [id, track] of Object.entries(clip.tracks)) for (const kind of ['rotate', 'move']) if (track[kind]?.length) pose[kind][id] = at(track[kind], t, kind, clip.duration, clip.loop);
  return pose;
}

const r4 = x => Math.round(x * 1e4) / 1e4, r2 = x => Math.round(x * 100) / 100;
/** Sets one key, replacing one at the same time. */
export function setKey(clip, id, kind, t, v, ease) {
  const keys = ((clip.tracks[id] ??= {})[kind] ??= []), old = keys.find(k => Math.abs(k.t - t) < 1e-3);
  v = v.map(kind === 'move' ? r4 : r2);
  if (old) { old.v = v; if (ease) old.ease = ease; return old; }
  const before = keys.findLast(k => k.t < t), key = { t: r4(t), v, ease: ease ?? before?.ease ?? 'flow' };
  keys.push(key); keys.sort((a, b) => a.t - b.t); return key;
}
/** Sets keys for a whole pose. */
export function setPose(clip, t, pose, ease) { for (const kind of ['rotate', 'move']) for (const [id, v] of Object.entries(pose[kind] ?? {})) setKey(clip, id, kind, t, v, ease); return clip; }

/** Every key as {id, kind, key}. */
export const allKeys = clip => Object.entries(clip.tracks).flatMap(([id, tr]) => ['rotate', 'move'].flatMap(kind => (tr[kind] ?? []).map(key => ({ id, kind, key }))));
/** Drops tracks without keys. */
export function tidy(clip) { for (const [id, tr] of Object.entries(clip.tracks)) { for (const k of ['rotate', 'move']) if (!tr[k]?.length) delete tr[k]; else tr[k].sort((a, b) => a.t - b.t); if (!tr.rotate && !tr.move) delete clip.tracks[id]; } return clip; }
/** Makes a clip longer or shorter, its keys with it. */
export function stretch(clip, duration) { const k = duration / clip.duration; for (const { key } of allKeys(clip)) key.t = r4(key.t * k); clip.duration = duration; return clip; }

/** Left and right exchanged. Works where both sides have the same names. */
export function mirrorPose(pose) {
  const out = { rotate: {}, move: {} };
  for (const [id, v] of Object.entries(pose.rotate ?? {})) { const o = mirrorName(id); out.rotate[o] = o === id ? [v[0], -v[1], -v[2]] : [...v]; }
  for (const [id, v] of Object.entries(pose.move ?? {})) out.move[mirrorName(id)] = [-v[0], v[1], v[2]];
  return out;
}
export function mirrorClip(clip) {
  const out = { ...clip, name: clip.name, tracks: {} };
  for (const { id, kind, key } of allKeys(clip)) { const p = mirrorPose({ [kind]: { [id]: key.v } }), [o, v] = Object.entries(p[kind])[0]; ((out.tracks[o] ??= {})[kind] ??= []).push({ ...key, v }); }
  return out;
}

/** Leaves out keys that the others already imply, to within `limit` degrees. Recorded motion has one key per frame; this makes it editable. */
export function simplify(clip, limit = 1) {
  const out = structuredClone(clip);
  for (const tr of Object.values(out.tracks)) for (const kind of ['rotate', 'move']) {
    const keys = tr[kind]; if (!keys || keys.length < 3) continue;
    const max = kind === 'rotate' ? limit : limit * .002, keep = new Set([0, keys.length - 1]), todo = [[0, keys.length - 1]];
    while (todo.length) {
      const [a, b] = todo.pop(); let worst = max, where = -1;
      for (let i = a + 1; i < b; i++) { const v = at([{ ...keys[a], ease: 'linear' }, keys[b]], keys[i].t, kind, clip.duration, false), e = Math.hypot(...v.map((x, c) => x - keys[i].v[c])); if (e > worst) { worst = e; where = i; } }
      if (where > 0) { keep.add(where); todo.push([a, where], [where, b]); }
    }
    tr[kind] = keys.filter((_, i) => keep.has(i)).map(k => ({ ...k, ease: k.ease === 'linear' ? 'flow' : k.ease }));
  }
  return out;
}

/** Checks a clip that came from outside and fills in what may be left out. Throws with the reason if it can't be used. */
export function readClip(data) {
  const fail = why => { throw new Error(`This clip can't be used: ${why}`); };
  if (!data || typeof data !== 'object' || data.format !== 'sourcicus-clip') fail('it does not say "format": "sourcicus-clip".');
  if (!(data.duration > 0) || data.duration > 600) fail('"duration" must be seconds, above 0 and at most 600.');
  const clip = { ...newClip(String(data.name ?? 'Clip'), data.duration, data.loop !== false), tracks: {} };
  for (const [id, tr] of Object.entries(data.tracks ?? {})) for (const kind of ['rotate', 'move']) for (const k of tr[kind] ?? []) {
    if (!(k.t >= 0) || !Array.isArray(k.v) || k.v.length !== 3 || !k.v.every(Number.isFinite)) fail(`a ${kind} key of "${id}" needs a time "t" and three numbers "v".`);
    if (k.ease && !EASES[k.ease]) fail(`"${k.ease}" is not an ease. Use ${Object.keys(EASES).join(', ')}.`);
    ((clip.tracks[id] ??= {})[kind] ??= []).push({ t: Math.min(k.t, data.duration), v: [...k.v], ease: k.ease ?? 'flow' });
  }
  return tidy(clip);
}
