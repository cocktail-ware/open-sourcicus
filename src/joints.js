// The axes each joint turns about. Angles are [bend, twist, side], and the same numbers mean the same thing on every body
// and on both sides of it: bend 90 at an elbow brings the hand forward, left or right, whatever the file's own axes are.
import { X, Y, Z, cross, mul, off, qaxes, qI, sub, unit } from './math.js';
import { FINGERS, SIDES } from './names.js';

/** @param {Record<string, number[]>} h joint positions: left +X, up +Y, forward +Z. Gives a rotation per bone with known axes. */
export function jointFrames(h) {
  const out = {}, dir = (a, b) => h[a] && h[b] ? unit(sub(h[b], h[a])) : null;
  // bends towards `to`; the signs of the other two are swapped on the right, so equal angles mirror each other
  const limb = (along, to, k) => { const x = unit(cross(along, to)), y = mul(along, k); return qaxes(x, y, cross(x, y)); };
  for (const n of ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'Root']) out[n] = qI;
  for (const s of SIDES) {
    const k = s === 'l' ? 1 : -1, hand = 'hand_' + s;
    out['clavicle_' + s] = limb([k, 0, 0], Z, k);
    const upper = dir('upperarm_' + s, 'lowerarm_' + s) ?? [k, 0, 0], fore = dir('lowerarm_' + s, hand) ?? upper;
    out['upperarm_' + s] = limb(upper, Z, k); out['lowerarm_' + s] = limb(fore, Z, k);
    const knuckle = dir(hand, 'middle_01_' + s) ?? dir(hand, 'index_01_' + s) ?? fore, across = dir('pinky_01_' + s, 'index_01_' + s) ?? dir('ring_01_' + s, 'index_01_' + s);
    const palm = across ? mul(unit(cross(knuckle, across)), k) : mul(unit(cross(fore, Z)), k);
    out[hand] = limb(knuckle, unit(off(palm, knuckle)), k);
    for (const f of FINGERS) for (const i of [1, 2, 3]) {
      const a = dir(`${f}_0${i}_${s}`, `${f}_0${i + 1}_${s}`) ?? dir(`${f}_0${i - 1}_${s}`, `${f}_0${i}_${s}`) ?? knuckle;
      out[`${f}_0${i}_${s}`] = limb(a, unit(off(palm, a)), k);
    }
    out['thigh_' + s] = qaxes(mul(X, -1), mul(Y, -k), mul(Z, k));
    for (const b of ['calf', 'foot', 'ball']) out[`${b}_${s}`] = qaxes(X, mul(Y, k), mul(Z, k));
  }
  return out;
}

/** The way a palm faces at rest, and the direction across it from the little finger to the index. */
export function palmOf(h, s) {
  const k = s === 'l' ? 1 : -1, hand = h['hand_' + s], fore = unit(sub(hand, h['lowerarm_' + s]));
  const tip = h['middle_01_' + s] ?? h['index_01_' + s], knuckle = tip ? sub(tip, hand) : mul(fore, .35 * Math.hypot(...sub(hand, h['lowerarm_' + s])));
  const pinky = h['pinky_01_' + s] ?? h['ring_01_' + s], along = unit(knuckle);
  const across = pinky && h['index_01_' + s] ? unit(sub(h['index_01_' + s], pinky)) : unit(off(Z, along));
  return { knuckle, across, palm: mul(cross(along, across), k) };
}

// What a person sees for each joint: [what it does, which angle, sign, least, most]
const limbs = {
  clavicle: [['Shrug', 2, 1, -20, 45], ['Forward', 0, 1, -30, 35]],
  upperarm: [['Raise', 2, 1, -60, 140], ['Forward', 0, 1, -70, 160], ['Twist', 1, 1, -100, 100]],
  lowerarm: [['Bend', 0, 1, -45, 115], ['Twist', 1, 1, -110, 110]],
  hand: [['Flex', 0, 1, -80, 85], ['Side', 2, 1, -40, 40], ['Twist', 1, 1, -60, 60]],
  thigh: [['Forward', 0, 1, -60, 130], ['Out', 2, 1, -35, 90], ['Turn out', 1, -1, -50, 60]],
  calf: [['Bend', 0, 1, -5, 155], ['Turn out', 1, 1, -30, 30]],
  foot: [['Point', 0, 1, -45, 70], ['Turn out', 1, 1, -40, 45], ['Tilt', 2, 1, -30, 30]],
  ball: [['Curl', 0, 1, -75, 40]],
};
const torso = reach => [['Lean forward', 0, 1, -reach, reach], ['Turn left', 1, 1, -reach, reach], ['Tilt left', 2, -1, -reach, reach]];
const middle = { pelvis: torso(180), spine_01: torso(45), spine_02: torso(45), spine_03: torso(45), neck_01: torso(50), head: torso(60) };
/** The sliders for a bone: {label, axis, sign, min, max}. */
export function controls(id) {
  const m = /^(thumb|index|middle|ring|pinky)_0(\d)_[lr]$/.exec(id);
  const list = m ? [['Curl', 0, 1, -30, 100], ['Spread', 2, 1, -30, 30], ['Twist', 1, 1, -30, 30]]
    : middle[id] ?? limbs[id.replace(/_[lr]$/, '')] ?? [['Around the side axis', 0, 1, -180, 180], ['Around the upright axis', 1, 1, -180, 180], ['Around the front axis', 2, 1, -180, 180]];
  return list.map(([label, axis, sign, min, max]) => ({ label, axis, sign, min, max }));
}
