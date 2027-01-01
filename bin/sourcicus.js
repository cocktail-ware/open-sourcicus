#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { MOVES, POSES, PROPORTIONS, bake, builtIn, controls, draw, newClip, open, png, pose, readClip, renderClip, sample, setPose, shape, simplify } from '../src/node.js';

const HELP = `Shape, pose and animate rigged 3D models.

  sourcicus <command> <model> [options]

The model is a .glb file, or one of the built-in bodies: man, woman, dog.

Commands
  inspect <model>              its bones, size, blend shapes and animations (--json for programs)
  render  <model> -o pic.png   a picture of a pose, or a clip as .gif, or its frames side by side as .png
  animate <model> -o out.glb   the model with animations added
  bake    <model> -o clip.json a move as a clip: one list of keys per bone, to edit or to play from code
  extract <model> -o folder    the animations inside a model, each as a clip
  shape   <model> -o out.glb   the model with another build
  moves                        the ready-made moves and poses

What to play (animate, render, bake; --move and --clip can be repeated)
  --move <name|file.json>      a ready-made move, or a move file (see docs/goals.md)
  --clip <file.json>           a clip, from the studio or from bake
  --animation <name>           an animation already in the model (render, bake)
  --pose <name|file.json>      a still pose (render)

Build (every command): each can be repeated
  --shape belly=0.5            a blend shape of the model
  --scale legs=1.2             ${Object.keys(PROPORTIONS).join(', ')}
  --bone tail_01.length=1.3    one bone's length or width
  --build file.json            a build saved by the studio

Pictures
  --size 320x320   --turn 30 (0 front, 90 its left side)   --tilt 8   --frames 8   --columns 8
  --fps 15   --time 0.4 (one moment of a clip)   --guide (left limbs blue, right orange)
  --background none|#rrggbb

Files
  --fps 30   --replace (drop the model's own animations)   --skeleton (leave out the mesh)   --simplify 1 (degrees)
`;
const options = { output: { type: 'string', short: 'o' }, move: { type: 'string', multiple: true }, clip: { type: 'string', multiple: true }, animation: { type: 'string', multiple: true }, pose: { type: 'string' }, shape: { type: 'string', multiple: true }, scale: { type: 'string', multiple: true }, bone: { type: 'string', multiple: true }, build: { type: 'string' },
  size: { type: 'string' }, turn: { type: 'string' }, tilt: { type: 'string' }, frames: { type: 'string' }, columns: { type: 'string' }, fps: { type: 'string' }, time: { type: 'string' }, guide: { type: 'boolean' }, background: { type: 'string' }, replace: { type: 'boolean' }, skeleton: { type: 'boolean' }, simplify: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } };

const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${f}: ${e.code === 'ENOENT' ? 'there is no such file' : e.message}`); } };
const number = (v, name) => { if (v === undefined) return undefined; const n = Number(v); if (!Number.isFinite(n)) throw new Error(`--${name} needs a number, not "${v}".`); return n; };
const pairs = (list = [], name) => list.map(x => { const i = x.indexOf('='); if (i < 1) throw new Error(`--${name} is written as name=number, not "${x}".`); return [x.slice(0, i), number(x.slice(i + 1), name)]; });

function buildOf(o) {
  const b = { shapes: {}, proportions: {}, bones: {}, joints: {}, ...(o.build && json(o.build)) };
  Object.assign(b.shapes, Object.fromEntries(pairs(o.shape, 'shape'))); Object.assign(b.proportions, Object.fromEntries(pairs(o.scale, 'scale')));
  for (const [k, v] of pairs(o.bone, 'bone')) { const m = /^(.+)\.(length|width)$/.exec(k); if (!m) throw new Error('--bone is written as name.length=1.2 or name.width=1.2.'); (b.bones[m[1]] ??= {})[m[2]] = v; }
  return b;
}
function clipsOf(model, o) {
  const own = o.animation?.length ? model.clips() : [], out = [];
  for (const m of o.move ?? []) out.push(bake(model, /\.json$/i.test(m) ? json(m) : m));
  for (const c of o.clip ?? []) { const clip = readClip(json(c)), lost = Object.keys(clip.tracks).filter(id => !model.bones[id]); if (lost.length) console.error(`Note: "${model.name}" has no ${lost.join(', ')}; those tracks are left out.`); out.push(clip); }
  for (const a of o.animation ?? []) { const c = own.find(x => x.name === a); if (!c) throw new Error(`"${model.name}" has no animation "${a}". It has: ${own.map(x => x.name).join(', ') || 'none'}.`); out.push(c); }
  return o.simplify !== undefined ? out.map(c => simplify(c, number(o.simplify, 'simplify'))) : out;
}
const look = o => {
  const s = /^(\d+)(?:x(\d+))?$/.exec(o.size ?? '320x320'); if (!s) throw new Error('--size is written as 320x320.');
  const width = +s[1], height = +(s[2] ?? s[1]); if (!width || !height || width * height > 4e6) throw new Error('--size must be above 0 and at most 4 million pixels.');
  const c = /^#([\da-f]{6})$/i.exec(o.background ?? ''); if (o.background && o.background !== 'none' && !c) throw new Error('--background is none or a colour like #f4f2ee.');
  return { width, height, turn: number(o.turn, 'turn'), tilt: number(o.tilt, 'tilt'), guide: o.guide, ...(o.background && { background: c ? [0, 2, 4].map(i => parseInt(c[1].slice(i, i + 2), 16)) : null }) };
};
const save = (o, data, what) => { if (!o.output) throw new Error('Say where to write it with -o.'); fs.mkdirSync(path.dirname(path.resolve(o.output)), { recursive: true }); fs.writeFileSync(o.output, data); console.log(`${o.output}  ${what}`); };
const need = (o, re, kinds) => { if (!o.output) throw new Error('Say where to write it with -o.'); if (!re.test(o.output)) throw new Error(`This command writes ${kinds}.`); };

const commands = {
  moves() {
    console.log('Moves'); for (const [n, m] of Object.entries(MOVES)) console.log(`  ${n.padEnd(9)} ${String(m.duration).padEnd(5)}s ${m.loop ? 'loops' : 'once '}  ${m.about}`);
    console.log(`\nPoses\n  ${Object.keys(POSES).join(', ')}\n\nBuilt-in models`); for (const m of builtIn()) console.log(`  ${m.name.padEnd(9)} ${m.about}`);
  },
  inspect(model, o) {
    const clips = model.clips(), j = model.gltf.json;
    if (o.json) return console.log(JSON.stringify({ name: model.name, human: model.human, height: +model.height.toFixed(4), unit: +model.unit.toFixed(4), shapes: model.shapes(), animations: clips.map(c => ({ name: c.name, duration: c.duration })),
      bones: model.ids.map(id => { const b = model.bones[id]; return { id, name: b.name, label: b.label, parent: b.parent, at: model.head[id].map(x => +x.toFixed(4)), rest: model.bind[id]?.map(x => +x.toFixed(1)) ?? [0, 0, 0], angles: controls(id).map(c => ({ does: c.label, index: c.axis, from: c.min * c.sign, to: c.max * c.sign })) }; }) }, null, 1));
    const points = model.parts().reduce((s, p) => s + p.positions.length / 3, 0);
    console.log(`${model.name}: ${model.height.toFixed(2)} units tall, ${points} points, ${model.ids.length} bones, ${(j.materials ?? []).length} materials`);
    console.log(model.human ? 'It has a person\'s skeleton: every move, pose and goal works on it.' : 'It does not have a person\'s skeleton: key its bones in a clip. The ready-made moves are for people.');
    console.log(`Blend shapes: ${model.shapes().join(', ') || 'none'}\nAnimations: ${clips.map(c => `${c.name} (${c.duration} s)`).join(', ') || 'none'}\n`);
    const line = (id, d) => { const b = model.bones[id]; console.log(`${'  '.repeat(d)}${id}${b.name !== id ? `  <- ${b.name}` : ''}`); b.children.forEach(c => line(c, d + 1)); };
    model.ids.filter(id => !model.bones[id].parent).forEach(id => line(id, 0));
  },
  render(model, o) {
    need(o, /\.(png|gif)$/i, '.png or .gif'); const clips = clipsOf(model, o), l = look(o); if (clips.length > 1) throw new Error('Render one clip at a time.');
    if (clips.length && o.time === undefined) { renderClip(model, clips[0], o.output, { ...l, frames: number(o.frames, 'frames'), columns: number(o.columns, 'columns'), fps: number(o.fps, 'fps') }); return console.log(`${o.output}  ${clips[0].name}, ${clips[0].duration} s`); }
    if (!/\.png$/i.test(o.output)) throw new Error('A still picture is a .png. For a .gif, name a move or a clip.');
    const p = clips.length ? sample(clips[0], number(o.time, 'time')) : o.pose ? /\.json$/i.test(o.pose) ? { rotate: {}, move: {}, ...json(o.pose) } : pose(model, o.pose) : {}; save(o, png(draw(model, p, l)), 'one picture');
  },
  animate(model, o) {
    need(o, /\.glb$/i, '.glb'); const clips = clipsOf(model, o); if (!clips.length) throw new Error('Name at least one --move or --clip.');
    save(o, model.toGlb(clips, { fps: number(o.fps, 'fps') ?? 30, keep: !o.replace, mesh: !o.skeleton }), `${model.name} with ${clips.map(c => c.name).join(', ')}`);
  },
  bake(model, o) {
    need(o, /\.json$/i, '.json'); const clips = clipsOf(model, o); if (o.pose) clips.push(setPose(newClip(o.pose, 1, true), 0, pose(model, o.pose))); if (clips.length !== 1) throw new Error('Name one --move, --clip, --animation or --pose.');
    save(o, JSON.stringify(clips[0], null, 1), `${clips[0].name}, ${Object.keys(clips[0].tracks).length} bones`);
  },
  extract(model, o) {
    if (!o.output) throw new Error('Say which folder to write to with -o.'); const clips = o.simplify !== undefined ? model.clips().map(c => simplify(c, number(o.simplify, 'simplify'))) : model.clips(); if (!clips.length) throw new Error(`"${model.name}" has no animations.`);
    fs.mkdirSync(o.output, { recursive: true }); const used = new Set(); for (const c of clips) { const base = c.name.replace(/[^\w-]+/g, '_') || 'clip'; let n = base; for (let i = 2; used.has(n.toLowerCase()); i++) n = `${base}_${i}`; used.add(n.toLowerCase()); const f = path.join(o.output, `${n}.json`); fs.writeFileSync(f, JSON.stringify(c, null, 1)); console.log(f); }
  },
  shape(model, o) { need(o, /\.glb$/i, '.glb'); save(o, model.toGlb(o.replace ? [] : model.clips(), { mesh: !o.skeleton }), `${model.name}, ${model.height.toFixed(2)} units tall`); },
};

try {
  const { values: o, positionals: [name, file, ...more] } = parseArgs({ args: process.argv.slice(2).join('\0').replace(/(--\w+)\0(-[\d.])/g, '$1=$2').split('\0').filter(Boolean), options, allowPositionals: true })      /* --turn -65 is an angle, not another option */;
  if (o.help || !name) console.log(HELP);
  else {
    const run = commands[name]; if (!run) throw new Error(`There is no command "${name}". Try: ${Object.keys(commands).join(', ')}.`);
    if (more.length) throw new Error(`One model at a time; "${more[0]}" is one too many.`);
    if (name === 'moves') run(); else {
      if (!file) throw new Error(`Name a model: sourcicus ${name} man`);
      const model = open(file), b = buildOf(o), shaped = shape(model, b);
      if (shaped !== model && name === 'animate' && !o.replace && model.clips().length) { o.replace = true; console.error('Note: with another build the model\'s own animations are left out. Use extract first to keep them.'); }
      run(shaped, o);
    }
  }
} catch (e) { console.error(process.env.DEBUG ? e : e.message); process.exit(1); }
