// Small vector, quaternion and matrix helpers. Vectors are [x, y, z], quaternions [x, y, z, w],
// matrices 16 numbers in column order, as in glTF. Angles are degrees.

export const RAD = Math.PI / 180;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const unit = a => mul(a, 1 / Math.max(len(a), 1e-12));
export const dist = (a, b) => len(sub(a, b));
/** The part of v at right angles to the unit vector a. */
export const off = (v, a) => sub(v, mul(a, dot(v, a)));

export const qI = [0, 0, 0, 1];
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qall = (...q) => q.reduce(qmul);
export const qinv = q => [-q[0], -q[1], -q[2], q[3]];
export const qunit = q => { const l = Math.hypot(...q) || 1; return q.map(x => x / l); };
export const qrot = (q, v) => {
  const u = [q[0], q[1], q[2]], t = mul(cross(u, v), 2);
  return add(add(v, mul(t, q[3])), cross(u, t));
};
export const qturn = (axis, deg) => { const a = unit(axis), h = deg * RAD / 2, s = Math.sin(h); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(h)]; };
/** Degrees between two rotations. */
export const qangle = (a, b) => 2 * Math.acos(clamp(Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]), 0, 1)) / RAD;
/** How far q turns about the unit vector axis, degrees. */
export const qtwist = (q, axis) => { const d = 2 * Math.atan2(dot(q, axis), q[3]) / RAD; return d > 180 ? d - 360 : d < -180 ? d + 360 : d; };
/** The shortest rotation that takes direction a to b. */
export const qbetween = (a, b) => {
  a = unit(a); b = unit(b);
  const d = dot(a, b);
  if (d < -.999999) return qturn(Math.abs(a[0]) < .9 ? cross(a, X) : cross(a, Y), 180);
  const c = cross(a, b); return qunit([...c, 1 + d]);
};
export const qslerp = (a, b, k) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map(x => -x); d = -d; }
  if (d > .9995) return qunit(mix(a, b, k));
  const w = Math.acos(d), s = Math.sin(w);
  return a.map((x, i) => (x * Math.sin((1 - k) * w) + b[i] * Math.sin(k * w)) / s);
};
/** The rotation whose axes are the unit vectors x, y, z. */
export const qaxes = (x, y, z) => {
  const t = x[0] + y[1] + z[2];
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
};
/** Axes with the first along `main` and the second as near to `second` as it can be. */
export const qframe = (main, second) => { const a = unit(main), b = unit(off(second, a)); return qaxes(a, b, cross(a, b)); };
/** The rotation that takes the directions (main0, second0) to (main, second). */
export const qcarry = (main, second, main0, second0) => qmul(qframe(main, second), qinv(qframe(main0, second0)));

// A joint's three angles are [bend, twist, side]: it twists about its own length first, then leans sideways, then bends.
export const fromAngles = ([x, y, z]) => qall(qturn(X, x), qturn(Z, z), qturn(Y, y));
const near = (a, to) => a + 360 * Math.round((to - a) / 360);
/** The angles of q, picking the version closest to `hint`. */
export function toAngles(q, hint = [0, 0, 0]) {
  const [a, b, c, w] = q;
  const m00 = 1 - 2 * (b * b + c * c), m01 = 2 * (a * b - c * w), m02 = 2 * (a * c + b * w), m11 = 1 - 2 * (a * a + c * c), m21 = 2 * (b * c + a * w);
  const z = Math.asin(clamp(-m01, -1, 1)) / RAD;
  let x, y;
  if (Math.abs(m01) > .99999) {                         // straight up or down: bend and twist are the same, so keep the twist
    y = hint[1]; x = qtwist(qmul(q, qinv(qmul(qturn(Z, z), qturn(Y, y)))), X);
  } else { y = Math.atan2(m02, m00) / RAD; x = Math.atan2(m21, m11) / RAD; }
  const both = [[x, y, z], [x + 180, y + 180, 180 - z]].map(v => v.map((n, i) => near(n, hint[i])));
  const far = v => v.reduce((s, n, i) => s + Math.abs(n - hint[i]), 0);
  return far(both[0]) <= far(both[1]) + 1e-6 ? both[0] : both[1];
}

export const mI = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const mmul = (a, b) => {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
export const mcompose = (t, q, s) => {
  const [x, y, z, w] = q;
  return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
};
export const mdecompose = m => {
  const cols = [m.slice(0, 3), m.slice(4, 7), m.slice(8, 11)], s = cols.map(len);
  if (dot(cross(cols[0], cols[1]), cols[2]) < 0) s[0] = -s[0];
  const u = cols.map((c, i) => mul(c, 1 / (s[i] || 1)));
  return { t: m.slice(12, 15), r: qunit(qaxes(...u)), s };
};
export const minv = m => {
  const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C, k = det ? 1 / det : 0;
  const o = [A * k, (c * h - b * i) * k, (b * f - c * e) * k, 0, B * k, (a * i - c * g) * k, (c * d - a * f) * k, 0, C * k, (b * g - a * h) * k, (a * e - b * d) * k, 0, 0, 0, 0, 1];
  for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * x + o[4 + r] * y + o[8 + r] * z);
  return o;
};
export const mpoint = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
export const mdir = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]];
