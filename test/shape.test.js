import test from 'node:test';
import assert from 'node:assert/strict';
import { Model, bounds, open, shape } from '../src/node.js';
import { dist } from '../src/math.js';
import { posed } from '../src/render.js';
import { close, dog, man } from './bodies.js';

test('a build changes what it says and keeps skin and skeleton together', () => {
  const tall = shape(man, { proportions: { legs: 1.25 } }); close(tall.unit / man.unit, 1.25, .01, 'legs'); close(bounds(tall, [{}])[0][1], 0, .01, 'on the floor');
  const again = Model.read(tall.toGlb()); for (const id of man.ids) assert.ok(dist(tall.head[id], again.head[id]) < 1e-3, id);
  close(bounds(again, [{}])[1][1], bounds(tall, [{}])[1][1], 1e-3, 'height'); assert.equal(shape(man, {}), man); assert.equal(man.height, open('man').height);
  const moved = shape(man, { joints: { lowerarm_l: [0, .05, 0] } }); close(moved.head.lowerarm_l[1] - man.head.lowerarm_l[1], .05, 1e-3, 'joint'); close(moved.head.hand_l[1], man.head.hand_l[1], 1e-3, 'the joint below stays');
  const A = posed(man, {})[0].points, B = posed(moved, {})[0].points; for (let i = 0; i < A.length; i += 301) close(A[i], B[i], 1e-3, 'the skin stays');
  assert.throws(() => shape(man, { proportions: { nose: 2 } }), /no proportion "nose"/); close(shape(dog, { proportions: { head: 1.5 } }).unit, dog.unit, .3, 'animals too');
});
