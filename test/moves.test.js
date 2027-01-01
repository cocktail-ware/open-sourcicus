import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, Model, POSES, allKeys, bake, mirrorClip, mirrorPose, pose, reach, readClip, sample, simplify, soles, solveGoals } from '../src/node.js';
import { dist, fromAngles, qangle, qbetween, sub } from '../src/math.js';
import { close, dog, man, people } from './bodies.js';

test('planted feet reach their place and do not slide or sink', () => {
  for (const m of people) for (const n of ['walk', 'run']) {
    const { pose: at, stride, stance } = MOVES[n]; let worst = 0;
    for (let i = 0; i < 24; i++) { const p = solveGoals(m, at(i / 24)); worst = Math.max(worst, p.miss / m.unit); for (const s of Object.values(soles(m, p))) assert.ok(Math.min(s.heel[1], s.ball[1]) > -.03 * m.unit, `${m.name} ${n} ${i}: a foot goes into the ground`); }
    assert.ok(worst < .09, `${n}: a foot misses its place by ${worst.toFixed(3)} leg lengths`);
    const heel = t => soles(m, solveGoals(m, at(t))).l.heel[2], [a, b] = [.25 * stance, .55 * stance]; close((heel(a) - heel(b)) / m.unit, stride * (b - a), .05, `${n} keeps its speed on the ground`);
  }
});

test('left and right legs of a walk mirror each other half a cycle apart', () => {
  const a = solveGoals(man, MOVES.walk.pose(.2)).rotate, b = solveGoals(man, MOVES.walk.pose(.7)).rotate;
  for (const n of ['thigh', 'calf', 'foot']) a[n + '_l'].forEach((x, i) => close(x, b[n + '_r'][i], .2, n));
});

test('a walk carries the hips over the feet and does not sit', () => {
  for (const m of people) {
    const at = t => m.solve(solveGoals(m, MOVES.walk.pose(t))).at, bend = (p, s) => qangle([0, 0, 0, 1], qbetween(sub(p['calf_' + s], p['thigh_' + s]), sub(p['foot_' + s], p['calf_' + s])));
    const land = at(0), hips = (land.thigh_l[2] + land.thigh_r[2]) / 2, ahead = land.foot_l[2] - hips, behind = hips - land.foot_r[2];
    assert.ok(behind > ahead * .7, `the back foot trails as the front one lands: ${behind.toFixed(2)} behind, ${ahead.toFixed(2)} ahead`);
    assert.ok(bend(land, 'r') < 42, `the back leg is still long: ${bend(land, 'r').toFixed(0)} degrees`); assert.ok(bend(at(.3), 'l') < 25, `the standing leg is nearly straight: ${bend(at(.3), 'l').toFixed(0)} degrees`);
  }
});

test('every move and pose fits every body and closes its loop', () => {
  assert.throws(() => bake(dog, 'walk'), /person's skeleton/);
  for (const m of people) {
    for (const n of Object.keys(POSES)) for (const v of Object.values(pose(m, n).rotate)) assert.ok(v.every(Number.isFinite), n);
    for (const n of Object.keys(MOVES)) {
      const c = bake(m, n); assert.ok(allKeys(c).every(k => k.key.v.every(Number.isFinite)), n); readClip(JSON.parse(JSON.stringify(c)));
      if (c.loop) { const a = sample(c, 0), b = sample(c, c.duration - 1e-4); for (const id in a.rotate) assert.ok(qangle(fromAngles(a.rotate[id]), fromAngles(b.rotate[id])) < 1, `${n} ${id}`); }
    }
  }
});

test('a clip goes into a .glb and comes back the same', () => {
  const clip = bake(man, 'slash'), back = Model.read(man.toGlb([clip])).clips()[0]; assert.equal(back.name, 'Slash'); close(back.duration, clip.duration, 1e-3, 'duration');
  for (const t of [0, .31, .5, .9]) { const a = man.solve(sample(clip, t)).at, b = man.solve(sample(back, t)).at; for (const id of ['hand_r', 'foot_l', 'head']) assert.ok(dist(a[id], b[id]) < .012, `${id} at ${t}: ${dist(a[id], b[id])}`); }
});

test('simplify keeps the motion with fewer keys', () => {
  const dense = Model.read(man.toGlb([bake(man, 'walk')])).clips()[0], light = simplify(dense, 1.5); assert.ok(allKeys(light).length < allKeys(dense).length * .6);
  for (const t of [.1, .45, .8]) assert.ok(dist(man.solve(sample(dense, t)).at.foot_l, man.solve(sample(light, t)).at.foot_l) < .03);
});

test('hands and feet reach a point, and stop at their length', () => {
  const p = pose(man, 'relaxed'), goal = [.3, 1.2, .35], q = reach(man, p, 'hand_l', goal), at = man.solve(q).at; assert.ok(dist(at.hand_l, goal) < 1e-3); assert.ok(dist(at.hand_r, man.solve(p).at.hand_r) < 1e-6);
  const f = man.solve(p), g = [f.at.foot_r[0] - .1, .4, .2]; const r = reach(man, p, 'foot_r', g); assert.ok(dist(man.solve(r).at.foot_r, g) < 1e-3); assert.ok(qangle(man.solve(r).turn.foot_r, f.turn.foot_r) < .1);
  assert.ok(man.solve(reach(man, p, 'hand_l', [5, 5, 5])).at.hand_l.every(Number.isFinite));
});

test('mirroring twice changes nothing', () => {
  const p = pose(man, 'guard'), b = mirrorPose(mirrorPose(p)); for (const id in p.rotate) assert.deepEqual(b.rotate[id].map(x => x + 0), p.rotate[id].map(x => x + 0));
  const a = man.solve(p).at.hand_r, m = man.solve(mirrorPose(p)).at.hand_l; close(a[0], -m[0], .005, 'x'); close(a[1], m[1], .005, 'y'); assert.ok(mirrorClip(bake(man, 'wave')).tracks.upperarm_l.rotate.length > 2);
});
