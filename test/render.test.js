import test from 'node:test';
import assert from 'node:assert/strict';
import { draw, gif, png } from '../src/node.js';
import { dist } from '../src/math.js';
import { readPng } from '../src/png.js';
import { posed } from '../src/render.js';
import { dog, man } from './bodies.js';

test('a model at rest is drawn where its file puts it', () => {
  for (const m of [man, dog]) for (const { part, points } of posed(m, {})) for (let i = 0; i < points.length / 3; i += 97) {
    const v = part.place(i, Array.from(part.positions.subarray(i * 3, i * 3 + 3)));
    assert.ok(dist(v.map((x, k) => x - m.origin[k]), Array.from(points.subarray(i * 3, i * 3 + 3))) < 1e-3);
  }
});

test('pictures: PNG and GIF', () => {
  const f = draw(man, {}, { width: 64, height: 80, background: null }), back = readPng(png(f)); assert.deepEqual(back.data, f.data); assert.ok(f.data.some((x, i) => i % 4 === 3 && x === 255) && f.data.some((x, i) => i % 4 === 3 && x === 0));
  const g = gif([f, f], { fps: 10 }); assert.equal(Buffer.from(g.slice(0, 6)).toString(), 'GIF89a');
});
