// File helpers for scripts in Node. Everything from the main module is here too.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Model } from './model.js';
import { gif } from './gif.js';
import { png, readPng } from './png.js';
import { drawClip, sheet } from './render.js';
export * from './index.js';
export { png };

const MODELS = fileURLToPath(new URL('../models/', import.meta.url));
/** The bodies that come with the package. */
export const builtIn = () => JSON.parse(fs.readFileSync(path.join(MODELS, 'index.json'), 'utf8'));
/** Opens a model file, or a built-in body by name ('man', 'woman', 'dog'). */
export function open(file) {
  const own = builtIn().find(m => m.name === file), at = own ? path.join(MODELS, own.file) : file;
  if (!fs.existsSync(at)) throw new Error(`There is no file "${file}", and no built-in model of that name (${builtIn().map(m => m.name).join(', ')}).`);
  const m = Model.read(fs.readFileSync(at), own?.label ?? path.basename(file).replace(/\.\w+$/, '')), pictures = m.pictures = new Map();
  (m.gltf.json.images ?? []).forEach((img, i) => { if (img.bufferView === undefined) return; try { const p = readPng(m.gltf.view(img.bufferView)); if (p) pictures.set(i, p); } catch { /* drawn in its plain colour */ } }); return m;
}
/** Draws a clip to a .gif, or to a .png with the frames side by side. */
export function renderClip(model, clip, file, { frames, fps = 15, columns, ...look } = {}) {
  const moving = /\.gif$/i.test(file); if (!moving && !/\.png$/i.test(file)) throw new Error('Pictures can be written as .gif or .png.');
  const n = frames ?? (moving ? Math.max(1, Math.round(clip.duration * fps)) : 8), list = drawClip(model, clip, { frames: n, ...look });
  fs.writeFileSync(file, moving ? gif(list, { fps: frames ? frames / clip.duration : fps, loop: clip.loop }) : png(sheet(list, columns ?? Math.min(n, 8)))); return file;
}
