// Builds an animation in code, looks at it, and saves the animated model.   node examples/salute.js
import fs from 'node:fs';
import { bake, open, renderClip, shape } from '../src/node.js';          // in your own project: from 'open-sourcicus/node'

const body = shape(open('woman'), { proportions: { legs: 1.1 }, shapes: { muscle: 0.6 } });
const salute = bake(body, {
  name: 'Salute', duration: 1.6, loop: false,
  keys: [
    { t: 0, ease: 'smooth', goals: {} },
    { t: 0.35, ease: 'hold', goals: { spine: [0, -4, 0], arm_r: { hand: [0.02, 0.42, 0.42], elbow: [1, 0.2, -0.3], blade: [-0.3, 0.9, 0.2], palm: [-0.2, -0.3, -0.9], grip: 0, with_chest: false } } },
    { t: 1.2, ease: 'smooth' },
    { t: 1.6, goals: { spine: [0, 0, 0], arm_r: { hand: [0.2, 0.06, -0.94], elbow: [0.5, -1, 0], blade: null, grip: 0.3, with_chest: true } } },
  ],
});
fs.mkdirSync('out', { recursive: true });
renderClip(body, salute, 'out/salute.gif', { turn: 25 });
renderClip(body, salute, 'out/salute.png', { turn: 25, frames: 6 });
fs.writeFileSync('out/salute.glb', body.toGlb([salute]));
