// Animated GIFs from RGBA frames, in Node and in the browser.
import * as gifenc from 'gifenc';
const { GIFEncoder, quantize, applyPalette } = gifenc.GIFEncoder ? gifenc : gifenc.default;

/** @param {{width: number, height: number, data: Uint8Array|Uint8ClampedArray}[]} frames @returns {Uint8Array} */
export function gif(frames, { fps = 15, loop = true, onFrame } = {}) {
  const g = GIFEncoder(), clear = frames.some(f => f.data.some((x, i) => i % 4 === 3 && x < 128)), ms = 1000 / fps; let owed = 0;
  for (const [i, f] of frames.entries()) {
    // GIFs have no half-transparent points: a point is there or not, and one colour stands for 'not'
    const solid = clear ? f.data.filter((_, k) => f.data[k | 3] >= 128) : f.data, data = new Uint8Array(f.data);
    const palette = solid.length ? quantize(new Uint8Array(solid), clear ? 255 : 256, { format: 'rgb565' }) : [[0, 0, 0]], index = applyPalette(data, palette, 'rgb565'), hole = clear ? palette.push([0, 0, 0]) - 1 : -1;
    if (clear) for (let k = 0; k < index.length; k++) if (data[k * 4 + 3] < 128) index[k] = hole;
    owed += ms; const delay = Math.max(20, Math.round(owed / 10) * 10); owed -= delay;      // GIFs count in hundredths of a second
    g.writeFrame(index, f.width, f.height, { palette, delay, repeat: loop ? 0 : -1, ...(hole >= 0 && { transparent: true, transparentIndex: hole, dispose: 2 }) }); onFrame?.((i + 1) / frames.length);
  }
  g.finish(); return g.bytes().slice();
}
