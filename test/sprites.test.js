import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bake } from '../src/node.js';
import { readPng } from '../src/png.js';
import { cut, grids } from '../examples/sprites.js';
import { man } from './bodies.js';

const all = (r, k) => r.map(x => x[k]);
test('a painted grid is cut, and each frame goes back onto its pose', () => {
  const [walk, slash] = grids(man, [bake(man, 'walk'), bake(man, 'slash')]), { shape, info } = slash, [w] = info.cell; assert.equal(walk.info.pixelsPerMetre, info.pixelsPerMetre, 'one scale for all moves');
  const shifted = { ...shape, data: new Uint8Array(shape.data.length) }; for (let i = 0; i < shape.data.length / 4; i++) { const x = i % shape.width; if (x >= 5 && i >= 3 * shape.width) shifted.data.set(shape.data.subarray((i - 5 - 3 * shape.width) * 4, (i - 5 - 3 * shape.width) * 4 + 4), i * 4); }
  const { report } = cut(shifted, shape, info); assert.ok(report.every(r => r.ok)); for (const r of report) assert.deepEqual(r.moved, [-5, -3]); assert.deepEqual(all(report, 'mostLike'), [1, 2, 3, 4, 5, 6, 7, 8]);
  const swapped = { ...shape, data: new Uint8Array(shape.data) }; for (let y = 0; y < info.cell[1]; y++) { const a = y * shape.width * 4, b = a + w * 4; swapped.data.set(shape.data.subarray(b, b + w * 4), a); }
  assert.equal(cut(swapped, shape, info).report[0].ok, false, 'a frame with the pose of another is noticed');
  assert.throws(() => cut(slash.poses, shape, info), /transparent/); assert.throws(() => cut({ width: 10, height: 10, data: new Uint8Array(400) }, shape, info), /must have the shape/);
});
test('the painted sample keeps to its poses', () => {
  const at = f => new URL(`../docs/sprites/${f}`, import.meta.url), { report } = cut(readPng(fs.readFileSync(at('painted.png'))), readPng(fs.readFileSync(at('shape.png'))), JSON.parse(fs.readFileSync(at('grid.json'), 'utf8')));
  assert.ok(report.every(r => r.ok && !r.atEdge), JSON.stringify(report));
});
