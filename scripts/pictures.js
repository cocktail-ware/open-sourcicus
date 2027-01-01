// Draws the pictures the website shows, with the package's own renderer.
import fs from 'node:fs';
import { bake, bounds, builtIn, draw, gif, drawClip, open, png, pose, sample } from '../src/node.js';
const out = 'web/public/pictures'; fs.mkdirSync(out, { recursive: true }); const save = (n, p) => fs.writeFileSync(`${out}/${n}`, p);
for (const { name } of builtIn()) { const m = open(name); save(`${name}.png`, png(draw(m, m.human ? pose(m, 'relaxed') : {}, { width: 240, height: 300, turn: m.human ? 28 : 55, background: null }))); }

// one leap, moment by moment, across the page
const man = open('man'), jump = bake(man, 'jump'), W = 2400, H = 820, data = new Uint8Array(W * H * 4), times = [0, .15, .26, .36, .44, .56, .68, .78, .92, 1.15], poses = times.map(t => sample(jump, t)), box = bounds(man, poses), pad = .05;
const reachX = .75, frameBox = [[-reachX, box[0][1] - pad, -reachX], [reachX, box[1][1] + pad, reachX]], w = Math.round(H * 2 * reachX / (frameBox[1][1] - frameBox[0][1]) / .92);
poses.forEach((p, i) => { const f = draw(man, p, { width: w, height: H, turn: 62, tilt: 4, box: frameBox, guide: true, background: null }), x0 = Math.round(W * (.055 + .89 * (1 - i / (poses.length - 1))) - w / 2);
  for (let y = 0; y < H; y++) for (let x = Math.max(0, -x0); x < w && x + x0 < W; x++) { const a = (y * w + x) * 4, b = (y * W + x + x0) * 4, k = f.data[a + 3] / 255; if (!k) continue; const q = data[b + 3] / 255, o = k + q * (1 - k); for (let c = 0; c < 3; c++) data[b + c] = (f.data[a + c] * k + data[b + c] * q * (1 - k)) / o; data[b + 3] = o * 255; } });
const row = y => data.subarray(y * W * 4, (y + 1) * W * 4).some((v, k) => k % 4 === 3 && v > 40); let top = 0, end = H - 1; while (!row(top)) top++; while (!row(end)) end--;
const high = end - top + 1; save('leap.png', png({ width: W, height: high, data: data.subarray(top * W * 4, (end + 1) * W * 4) })); console.log(`leap.png ${W} x ${high}`);
const woman = open('woman'); for (const [n, m, move, turn] of [['wave', woman, 'wave', 20], ['walk', man, 'walk', 60], ['slash', woman, 'slash', 50], ['run', man, 'run', 65]]) { const c = bake(m, move); save(`${n}.gif`, gif(drawClip(m, c, { frames: Math.round(c.duration * 20), width: 240, height: 280, turn, background: null }), { fps: 20 })); }
