import test from 'node:test';
import assert from 'node:assert/strict';
import { Model, newClip, open, readClip, sample, setKey, stretch } from '../src/node.js';
import { fromAngles, qangle, toAngles } from '../src/math.js';
import { nameBones } from '../src/names.js';
import { close } from './bodies.js';

test('angles survive the way to a rotation and back', () => {
  for (const v of [[10, 20, 30], [-120, 5, 60], [90, 0, 0], [30, -170, -80], [0, 40, 90], [200, 0, 0]]) assert.ok(qangle(fromAngles(v), fromAngles(toAngles(fromAngles(v), v))) < .01, String(v));
  assert.deepEqual(toAngles(fromAngles([200, 0, 0]), [190, 0, 0]).map(Math.round), [200, 0, 0]);
});

test('bones are recognised under other names', () => {
  const find = names => new Set(nameBones(names.map(name => ({ name }))).values());
  const mixamo = find(['mixamorig:Hips', 'mixamorig:Spine', 'mixamorig:Spine1', 'mixamorig:Spine2', 'mixamorig:Neck', 'mixamorig:Head', 'mixamorig:LeftShoulder', 'mixamorig:LeftArm', 'mixamorig:LeftForeArm', 'mixamorig:LeftHand', 'mixamorig:LeftHandIndex1', 'mixamorig:LeftUpLeg', 'mixamorig:LeftLeg', 'mixamorig:LeftFoot', 'mixamorig:LeftToeBase']);
  for (const n of ['pelvis', 'spine_03', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'index_01_l', 'thigh_l', 'calf_l', 'foot_l', 'ball_l']) assert.ok(mixamo.has(n), n);
  const blender = find(['hips', 'spine', 'chest', 'neck', 'head', 'shoulder.R', 'upper_arm.R', 'forearm.R', 'hand.R', 'thigh.R', 'shin.R', 'foot.R', 'toe.R', 'f_index.01.R']); for (const n of ['clavicle_r', 'upperarm_r', 'lowerarm_r', 'thigh_r', 'calf_r', 'ball_r', 'index_01_r']) assert.ok(blender.has(n), n);
  const biped = find(['Bip01 Pelvis', 'Bip01 L Thigh', 'Bip01 L Calf', 'Bip01 L UpperArm', 'Bip01 L Forearm', 'Bip01 Head']); for (const n of ['pelvis', 'thigh_l', 'calf_l', 'upperarm_l', 'lowerarm_l']) assert.ok(biped.has(n), n);
});

test('keys: eases, loops, whole turns and stretching', () => {
  const c = newClip('t', 2, false); setKey(c, 'head', 'rotate', 0, [0, 0, 0], 'linear'); setKey(c, 'head', 'rotate', 1, [40, 0, 0], 'hold'); setKey(c, 'head', 'rotate', 2, [0, 0, 0]);
  close(sample(c, .5).rotate.head[0], 20, .01, 'linear'); close(sample(c, 1.9).rotate.head[0], 40, .01, 'hold'); assert.equal(setKey(c, 'head', 'rotate', 1, [30, 0, 0]).ease, 'hold'); assert.equal(c.tracks.head.rotate.length, 3);
  const spin = newClip('s', 1, false); setKey(spin, 'pelvis', 'rotate', 0, [0, 0, 0], 'linear'); setKey(spin, 'pelvis', 'rotate', 1, [0, 360, 0]); close(sample(spin, .5).rotate.pelvis[1], 180, .01, 'spin');
  const l = newClip('l', 1, true); setKey(l, 'head', 'rotate', .2, [0, 0, 0], 'linear'); setKey(l, 'head', 'rotate', .7, [30, 0, 0], 'linear'); close(sample(l, .95).rotate.head[0], 15, .1, 'wraps'); close(sample(l, .1).rotate.head[0], 6, .1, 'wraps before the first key');
  const still = newClip('f', 3, false); for (const [t, v] of [[0, 0], [1, 30], [2, 30], [3, 0]]) setKey(still, 'head', 'rotate', t, [v, 0, 0], 'flow'); close(sample(still, 1.5).rotate.head[0], 30, .05, 'flow rests between equal keys'); close(stretch(c, 4).tracks.head.rotate[1].t, 2, 1e-6, 'stretch');
});

test('files that cannot be used say why', () => {
  assert.throws(() => Model.read(new Uint8Array([1, 2, 3])), /not a glTF/); assert.throws(() => readClip({}), /format/); assert.throws(() => open('nobody'), /no file/);
  assert.throws(() => readClip({ format: 'sourcicus-clip', duration: 1, tracks: { head: { rotate: [{ t: 0, v: [1, 2] }] } } }), /three numbers/);
});

test('the thighs do not narrow above the hem of the base layer', () => {
  for (const name of ['man', 'woman']) {
    const m = open(name), h = m.head, body = m.parts().find(p => p.positions.length > 30000), P = body.positions;
    const depth = k => { const y = h.calf_l[1] + k * (h.thigh_l[1] - h.calf_l[1]); let lo = 9, hi = -9; for (let i = 0; i < P.length / 3; i++) { const p = body.place(i, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); if (Math.abs(p[1] - y) < .012 && p[0] > 0 && p[0] < .25) { lo = Math.min(lo, p[2]); hi = Math.max(hi, p[2]); } } return hi - lo; };
    const below = depth(.6); for (const k of [.7, .8, .9]) assert.ok(depth(k) > below * .98, `${name}: ${depth(k).toFixed(3)} m deep at ${k} of the thigh, ${below.toFixed(3)} at the hem`);
  }
});
