// File helpers for scripts in Node. Everything from the main module is here too.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Model } from './model.js';
import { png, readPng } from './png.js';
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
