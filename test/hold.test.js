import test from 'node:test';
import assert from 'node:assert/strict';
import { Model, bake, solveGoals } from '../src/node.js';
import { dist } from '../src/math.js';
import { ITEMS, hold } from '../examples/hold.js';
import { close, dog, man } from './bodies.js';

test('a held thing lies in the palm, follows the hand and is saved with the model', () => {
  const spear = Model.read(ITEMS.spear().toGlb()), pole = spear.parts().reduce((n, p) => n + p.positions.length, 0);
  for (const s of ['l', 'r']) {
    const m = Model.read(hold(man, ITEMS.sword(), 'weapon_' + s).toGlb([bake(man, 'slash')])), node = m.nodes.find(n => n.name === 'held').index, goals = { ['arm_' + s]: { hand: [.2, .6, -.2], grip: 1, blade: [0, 0, 1], palm: [-1, 0, 0] } }, p = solveGoals(m, goals);
    const w = m.worlds(p)[node], grip = m.solve(p).at['weapon_' + s]; assert.ok(w[5] > .99, 'the blade points up as the move says');
    assert.ok(dist([w[12], w[13], w[14]], [grip[0] + m.origin[0], grip[1] + m.origin[1], grip[2] + m.origin[2]]) < .01, 'it is in the fist'); assert.ok(m.human); assert.equal(m.clips()[0].name, 'Slash'); close(m.height, man.height, 1e-6, 'the body is measured without it');
  }
  const twice = hold(hold(man, ITEMS.sword()), ITEMS.spear(), 'spine_03'); assert.equal(twice.parts().reduce((n, p) => n + p.positions.length, 0) - hold(man, ITEMS.sword()).parts().reduce((n, p) => n + p.positions.length, 0), pole);
  assert.throws(() => hold(dog, ITEMS.sword(), 'hand_r'), /--bone|no bone/); assert.throws(() => hold(man, ITEMS.sword(), 'tentacle'), /no bone/);
});
