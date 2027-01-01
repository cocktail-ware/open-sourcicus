import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Model, bake, readClip } from '../src/node.js';
import { dog, man } from './bodies.js';

test('the examples work', () => {
  const read = f => JSON.parse(fs.readFileSync(new URL(`../examples/${f}`, import.meta.url), 'utf8'));
  assert.ok(bake(man, read('bow.move.json')).tracks.spine_01); for (const id of Object.keys(readClip(read('wag.clip.json')).tracks)) assert.ok(dog.bones[id], id);
});

test('the command line animates, bakes, renders and explains mistakes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sourcicus-')), run = (...a) => execFileSync(process.execPath, [fileURLToPath(new URL('../bin/sourcicus.js', import.meta.url)), ...a], { encoding: 'utf8', stdio: 'pipe' });
  try {
    run('animate', 'man', '--move', 'walk', '--move', 'idle', '-o', `${dir}/m.glb`); assert.deepEqual(Model.read(fs.readFileSync(`${dir}/m.glb`)).clips().map(c => c.name), ['Walk', 'Idle']);
    run('bake', 'man', '--move', 'wave', '-o', `${dir}/w.json`); assert.equal(readClip(JSON.parse(fs.readFileSync(`${dir}/w.json`, 'utf8'))).name, 'Wave');
    run('render', 'dog', '--turn', '-65', '--size', '40x40', '-o', `${dir}/d.png`); assert.ok(fs.statSync(`${dir}/d.png`).size > 100); assert.match(run('moves'), /walk/);
    assert.throws(() => run('animate', 'nobody', '--move', 'walk', '-o', `${dir}/x.glb`), e => /no file "nobody"/.test(e.stderr));
  } finally { fs.rmSync(dir, { recursive: true }); }
});
