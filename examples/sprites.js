// 2D sprites from a 3D animation, painted by an image tool. docs/sprites.md has the whole workflow, with a sample.
//   node examples/sprites.js grid out/man-sword.glb --move slash --move walk -o out/sprites
//       the poses of each move on one picture, to give the image tool: out/sprites/slash/poses.png and limbs.png
//   node examples/sprites.js cut painted.png out/sprites/slash -o out/hero --as attack
//       cuts the painted picture into frames, moves each whole frame onto its pose and says how well it keeps to it
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bake, draw, frameTimes, gif, open, png, readClip, sample, sheet } from '../src/node.js';
import { readPng } from '../src/png.js';
import { posed } from '../src/render.js';

const CANVASES = [[1536, 1024], [1024, 1536], [1024, 1024]], ROOM = .13;      // sizes image tools paint in; free space round the poses for hair and clothes
const NEAR = .035, MOST = .08;      // shares of the figure's height: paint this close to the body is fine, and a frame may be moved this far

const over = (im, [r, g, b]) => { const data = new Uint8Array(im.data); for (let i = 0; i < data.length; i += 4) { const a = data[i + 3] / 255; [r, g, b].forEach((c, k) => { data[i + k] = Math.round(data[i + k] * a + c * (1 - a)); }); data[i + 3] = 255; } return { ...im, data }; };
const cellOf = (im, [w, h], i, columns) => { const data = new Uint8Array(w * h * 4), x = i % columns * w, y = Math.floor(i / columns) * h; for (let r = 0; r < h; r++) data.set(im.data.subarray(((y + r) * im.width + x) * 4, ((y + r) * im.width + x + w) * 4), r * w * 4); return { width: w, height: h, data }; };
const onCanvas = (im, [W, H]) => { const data = new Uint8Array(W * H * 4); for (let y = 0; y < im.height; y++) data.set(im.data.subarray(y * im.width * 4, (y + 1) * im.width * 4), y * W * 4); return { width: W, height: H, data }; };

/** One grid per move, all at the same scale, so that the painted animations fit together. */
export function grids(model, clips, { frames = 8, turn = -65, tilt = 12 } = {}) {
  const a = turn * Math.PI / 180, e = tilt * Math.PI / 180, right = [Math.cos(a), 0, -Math.sin(a)], up = [-Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e)], on = (v, d) => v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
  const plans = clips.map(clip => {
    const poses = frameTimes(clip, frames).map(t => sample(clip, t)), lo = [1e9, 1e9], hi = [-1e9, -1e9];
    for (const p of poses) for (const { points } of posed(model, p)) for (let i = 0; i < points.length; i += 3) { const v = points.subarray(i, i + 3); [on(v, right), on(v, up)].forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); }); }
    const size = lo.map((x, k) => (hi[k] - x) * (1 + 2 * ROOM)); let best = null;
    for (const [W, H] of CANVASES) for (let columns = 1; columns <= frames; columns++) {
      const rows = Math.ceil(frames / columns), cell = [Math.floor(W / columns), Math.floor(H / rows)], scale = Math.min(cell[0] / size[0], cell[1] / size[1]);
      if (columns * rows - frames < columns && (!best || scale > best.scale * 1.001)) best = { scale, canvas: [W, H], columns, rows, cell };
    }
    return { clip, poses, middle: lo.map((x, k) => (x + hi[k]) / 2), ...best };
  });
  const scale = Math.min(...plans.map(p => p.scale)), sum = d => Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]);
  return plans.map(({ clip, poses, middle: [x, y], canvas, columns, rows, cell: [w, h] }) => {
    const c = right.map((r, k) => r * x + up[k] * y), half = .92 / scale * Math.min(w / (2 * sum(right)), h / (2 * sum(up))), box = [c.map(v => v - half), c.map(v => v + half)];
    const grid = o => onCanvas(sheet(poses.map(p => draw(model, p, { width: w, height: h, turn, tilt, box, background: null, ...o })), columns), canvas), shape = grid({});
    return { shape, poses: over(shape, [255, 255, 255]), limbs: over(grid({ guide: true }), [255, 255, 255]),
      info: { move: clip.name, loop: clip.loop, frames, columns, rows, canvas, cell: [w, h], ms: Math.round(clip.duration * 1000 / (clip.loop ? frames : frames - 1)), anchor: [Math.round(w / 2 - scale * x), Math.round(h / 2 + scale * y)], pixelsPerMetre: +scale.toFixed(2) } };
  });
}

/** A picture at another size; each new point is the average of what it covers, or lies between its neighbours. */
function resize(im, W, H) {
  if (im.width === W && im.height === H) return im; const out = new Uint8Array(W * H * 4), sx = im.width / W, sy = im.height / H;
  const span = (i, s, n) => { const a = s > 1 ? i * s : (i + .5) * s - .5, b = s > 1 ? a + s : a + 1, list = []; for (let k = Math.floor(a); k < b; k++) { const share = Math.min(b, k + 1) - Math.max(a, k); if (share > 1e-6) list.push([Math.min(n - 1, Math.max(0, k)), share]); } return list; };
  const xs = Array.from({ length: W }, (_, i) => span(i, sx, im.width));
  for (let y = 0; y < H; y++) { const ys = span(y, sy, im.height); for (let x = 0; x < W; x++) {
    const c = [0, 0, 0]; let a = 0, t = 0; for (const [r, p] of ys) for (const [q, s] of xs[x]) { const i = (r * im.width + q) * 4, w = p * s, al = im.data[i + 3] * w; for (let k = 0; k < 3; k++) c[k] += im.data[i + k] * al; a += al; t += w; }
    const o = (y * W + x) * 4; if (a) for (let k = 0; k < 3; k++) out[o + k] = Math.round(c[k] / a); out[o + 3] = Math.round(a / t);
  } }
  return { width: W, height: H, data: out };
}
const solid = im => Uint8Array.from({ length: im.width * im.height }, (_, i) => im.data[i * 4 + 3] > 128 ? 1 : 0);
const count = m => m.reduce((n, x) => n + x, 0);
function edges(m, w) {      // the box of a figure, not counting single stray points at the bottom
  let top = -1, low = 0, x0 = w, x1 = -1; for (let y = 0; y < m.length / w; y++) { let n = 0; for (let x = 0; x < w; x++) if (m[y * w + x]) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); } if (n && top < 0) top = y; if (n >= 3) low = y; }
  return { top, low, x0, x1 };
}
function grown(m, w, r) {
  const h = m.length / w, side = new Uint8Array(m.length), out = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) side.fill(1, y * w + Math.max(0, x - r), y * w + Math.min(w, x + r + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (side[y * w + x]) for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) out[k * w + x] = 1;
  return out;
}
/** The move of a whole frame that puts paint on a pose: feet at the same height, then the best overlap sideways. */
function fit(paint, pose, w, most) {
  const P = edges(paint, w), B = edges(pose, w), down = B.low - P.low, total = count(paint) + count(pose), h = paint.length / w; let best = { right: 0, down, alike: -1 };
  for (let right = -most; right <= most; right++) {
    let both = 0; for (let y = Math.max(0, P.top, -down); y <= P.low && y + down < h; y++) for (let x = Math.max(P.x0, -right); x <= Math.min(P.x1, w - 1 - right); x++) both += paint[y * w + x] & pose[(y + down) * w + x + right];
    const alike = both / (total - both); if (alike > best.alike) best = { right, down, alike };
  }
  return best;
}
const moved = (im, right, down) => { const { width: w, height: h } = im, data = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x - right, Y = y - down; if (X >= 0 && X < w && Y >= 0 && Y < h) data.set(im.data.subarray((Y * w + X) * 4, (Y * w + X) * 4 + 4), (y * w + x) * 4); } return { ...im, data }; };

/** Cuts a painted grid. shape is the picture of the bare poses on nothing. */
export function cut(painted, shape, info, { most = MOST } = {}) {
  const [W, H] = info.canvas, { cell, columns, frames: n } = info, [w, h] = cell;
  if (!painted.data.some((x, i) => i % 4 === 3 && x < 10)) throw new Error('The painted picture has no transparent background. Ask the image tool for one, or remove it first.');
  if (Math.abs(painted.width / painted.height - W / H) > .04 * W / H) throw new Error(`The painted picture is ${painted.width} x ${painted.height}; it must have the shape of ${W} x ${H}.`);
  const whole = resize(painted, W, H), cells = Array.from({ length: n }, (_, i) => cellOf(whole, cell, i, columns)), poses = Array.from({ length: n }, (_, i) => solid(cellOf(shape, cell, i, columns)));
  const tall = poses.map(p => { const e = edges(p, w); return e.low - e.top; }).sort((a, b) => a - b)[n >> 1], far = Math.round(most * tall), near = Math.round(NEAR * tall);
  const frames = [], report = cells.map((c, i) => {
    const paint = solid(c); if (!count(paint)) throw new Error(`Cell ${i + 1} of the painted picture is empty.`);
    const fits = poses.map(p => fit(paint, p, w, far * 2)), { right, down } = fits[i], like = fits.reduce((b, f, k) => f.alike > fits[b].alike + 1e-9 ? k : b, i), close = Math.max(Math.abs(right), Math.abs(down)) <= far;
    const frame = close ? moved(c, right, down) : c, p = solid(frame), pose = poses[i], room = grown(pose, w, near), e = edges(p, w); frames.push(frame);
    const fills = count(p.map((x, k) => x & pose[k])) / count(pose), outside = count(p.map((x, k) => x & (room[k] ^ 1))) / count(p);
    return { frame: i + 1, moved: [right, down], fills: +fills.toFixed(3), outside: +outside.toFixed(3), mostLike: like + 1, atEdge: e.x0 === 0 || e.x1 === w - 1 || e.top === 0 || e.low === h - 1, ok: close && fills > .88 && outside < .12 && fits[i].alike > fits[like].alike - .02 };
  });
  // the outline of each pose over the paint, to see at once what strayed
  const review = sheet(frames.map((f, i) => { const o = over(f, [43, 47, 53]), line = grown(poses[i], w, 1); for (let k = 0; k < line.length; k++) if (line[k] && !poses[i][k]) o.data.set([255, 60, 220], k * 4); return o; }), columns);
  return { frames, report, review };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) try {
  const { values: o, positionals: [what, from, where] } = parseArgs({ args: process.argv.slice(2).join('\0').replace(/(--\w+)\0(-[\d.])/g, '$1=$2').split('\0').filter(Boolean), allowPositionals: true, options: { move: { type: 'string', multiple: true }, clip: { type: 'string', multiple: true }, out: { type: 'string', short: 'o' }, as: { type: 'string' }, frames: { type: 'string', default: '8' }, turn: { type: 'string', default: '-65' }, tilt: { type: 'string', default: '12' }, take: { type: 'string' } } });
  const json = f => JSON.parse(fs.readFileSync(f, 'utf8')), save = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
  if (what === 'grid' && from && o.out && (o.move || o.clip)) {
    const model = open(from), clips = [...(o.move ?? []).map(m => bake(model, m.endsWith('.json') ? json(m) : m)), ...(o.clip ?? []).map(f => readClip(json(f)))];
    for (const g of grids(model, clips, { frames: +o.frames, turn: +o.turn, tilt: +o.tilt })) {
      const dir = path.join(o.out, g.info.move.toLowerCase().replace(/[^a-z0-9]+/g, '-')); for (const k of ['poses', 'limbs', 'shape']) save(`${dir}/${k}.png`, png(g[k])); save(`${dir}/grid.json`, JSON.stringify(g.info, null, 1)); console.log(`${dir}  ${g.info.columns} x ${g.info.rows} poses on ${g.info.canvas.join(' x ')}`);
    }
  } else if (what === 'cut' && from && where && o.out) {
    const info = json(`${where}/grid.json`), name = o.as ?? path.basename(where), picture = f => { const p = readPng(fs.readFileSync(f)); if (!p) throw new Error(`${f} is not a PNG this can read.`); return p; };
    const { frames, report, review } = cut(picture(from), picture(`${where}/shape.png`), info), take = o.take ? o.take.split(',').map(x => +x - 1) : frames.map((_, i) => i), kept = take.map(i => frames[i]), [w, h] = info.cell;
    console.log('frame  moved      fills  outside  most like'); for (const r of report) console.log(`${String(r.frame).padStart(4)}   ${r.moved.join(', ').padEnd(9)}  ${r.fills.toFixed(3)}  ${r.outside.toFixed(3)}    ${r.mostLike}        ${r.ok ? 'ok' : 'LOOK'}${r.atEdge ? ', paint at the edge of its cell' : ''}`);
    kept.forEach((f, i) => save(`${o.out}/${name}/${name}-${String(i + 1).padStart(2, '0')}.png`, png(f))); save(`${o.out}/${name}.png`, png(sheet(kept, kept.length))); save(`${o.out}/${name}-review.png`, png(review));
    save(`${o.out}/${name}.gif`, gif(kept, { fps: 1000 / info.ms, loop: true })); save(`${o.out}/${name}.json`, JSON.stringify({ image: `${name}.png`, clip: info.move, loop: info.loop, duration: kept.length * info.ms / 1000, frameWidth: w, frameHeight: h, anchor: info.anchor, frames: kept.map((_, i) => ({ x: i * w, y: 0, t: +(i * info.ms / 1000).toFixed(4) })) }, null, 1));
    console.log(`${report.filter(r => r.ok).length} of ${report.length} frames keep to their pose. Look at ${o.out}/${name}-review.png and ${name}.gif`);
  } else { console.error('node examples/sprites.js grid <model> --move slash [--move walk] -o <folder>   [--frames 8 --turn -65 --tilt 12]\nnode examples/sprites.js cut <painted.png> <folder of the grid> -o <folder>   [--as attack --take 1,3,5,7]'); process.exit(1); }
} catch (e) { console.error(e.message); process.exit(1); }
