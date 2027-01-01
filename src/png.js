// Reads and writes PNG pictures in Node.
import zlib from 'node:zlib';
export function png({ width, height, data }) {
  const rows = Buffer.alloc((width * 4 + 1) * height); for (let y = 0; y < height; y++) rows.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const chunk = (type, body) => { const b = Buffer.concat([Buffer.from(type), body]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(body.length); b.copy(o, 4); o.writeUInt32BE(zlib.crc32(b), b.length + 4); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 6], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** RGBA pixels of a PNG with 8 bits a channel, or null for other kinds. */
export function readPng(bytes) {
  const b = Buffer.from(bytes); if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) return null;
  const width = b.readUInt32BE(16), height = b.readUInt32BE(20), depth = b[24], kind = b[25], n = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind], data = []; let pal, clear;
  if (depth !== 8 || b[28] || !n || width * height > 7e7) return null;
  for (let at = 8; at < b.length;) { const size = b.readUInt32BE(at), type = b.toString('latin1', at + 4, at + 8), body = b.subarray(at + 8, at + 8 + size); if (type === 'IDAT') data.push(body); if (type === 'PLTE') pal = body; if (type === 'tRNS') clear = body; at += size + 12; }
  const raw = zlib.inflateSync(Buffer.concat(data)), row = width * n, px = new Uint8Array(row * height), out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) { const f = raw[y * (row + 1)]; for (let x = 0; x < row; x++) {
    const a = x >= n ? px[y * row + x - n] : 0, u = y ? px[(y - 1) * row + x] : 0, c = x >= n && y ? px[(y - 1) * row + x - n] : 0; let p = 0;
    if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = (a + u) >> 1; else if (f === 4) { const q = a + u - c, A = Math.abs(q - a), U = Math.abs(q - u), C = Math.abs(q - c); p = A <= U && A <= C ? a : U <= C ? u : c; }
    px[y * row + x] = raw[y * (row + 1) + 1 + x] + p;
  } }
  for (let i = 0; i < width * height; i++) { const v = px.subarray(i * n, i * n + n); out.set(kind === 3 ? [...pal.subarray(v[0] * 3, v[0] * 3 + 3), clear?.[v[0]] ?? 255] : n < 3 ? [v[0], v[0], v[0], v[1] ?? 255] : [v[0], v[1], v[2], v[3] ?? 255], i * 4); }
  return { width, height, data: out };
}
