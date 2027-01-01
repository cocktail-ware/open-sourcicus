// Reads and writes glTF files as they are: everything not touched here (materials, textures, extras) is kept byte for byte.

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const FULL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const PACKED = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression'];

function dataUri(uri) {
  const [, kind, body] = /^data:([^,]*),(.*)$/s.exec(uri) ?? [];
  if (body === undefined) throw new Error(`This .gltf needs the separate file "${uri}". Save the model as a single .glb instead.`);
  const text = kind.endsWith('base64') ? atob(body) : decodeURIComponent(body);
  return Uint8Array.from(text, c => c.charCodeAt(0));
}

/** @param {ArrayBuffer|Uint8Array} bytes a .glb, or a .gltf with its data inside */
export function readGltf(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let json, bin = new Uint8Array(0);
  if (u8.length > 20 && view.getUint32(0, true) === 0x46546c67) {
    if (view.getUint32(4, true) !== 2) throw new Error('Only glTF 2.0 files can be read.');
    for (let at = 12; at + 8 <= u8.length;) {
      const size = view.getUint32(at, true), kind = view.getUint32(at + 4, true), chunk = u8.subarray(at + 8, at + 8 + size);
      if (kind === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
      else if (kind === 0x004e4942) bin = chunk;
      at += 8 + size;
    }
  } else {
    try { json = JSON.parse(new TextDecoder().decode(u8)); } catch { /* reported below */ }
    if (!json?.asset) throw new Error('This is not a glTF file (.glb or .gltf).');
  }
  const packed = (json.extensionsRequired ?? []).find(e => PACKED.includes(e));
  if (packed) throw new Error(`This model is compressed (${packed}). Unpack it first: npx @gltf-transform/cli copy model.glb unpacked.glb`);
  const buffers = (json.buffers ?? []).map((b, i) => b.uri ? dataUri(b.uri) : i === 0 ? bin : new Uint8Array(0));
  return new Gltf(json, buffers);
}

export class Gltf {
  constructor(json, buffers) { this.json = json; this.buffers = buffers; }

  copy() { return new Gltf(structuredClone(this.json), [...this.buffers]); }

  /** The bytes of a buffer view. */
  view(i) { const v = this.json.bufferViews[i], at = v.byteOffset ?? 0; return this.buffers[v.buffer].subarray(at, at + v.byteLength); }

  /** An accessor's numbers, tightly packed; normalised integers become floats. */
  read(i) {
    const a = this.json.accessors[i], n = SIZES[a.type], T = TYPES[a.componentType], out = new T(a.count * n);
    const fill = (viewIndex, offset, kind, width, count, put) => {
      const v = this.json.bufferViews[viewIndex], b = this.view(viewIndex), d = new DataView(b.buffer, b.byteOffset, b.byteLength), size = TYPES[kind].BYTES_PER_ELEMENT;
      const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[kind], stride = v.byteStride ?? size * width;
      for (let k = 0; k < count; k++) for (let c = 0; c < width; c++) put(k, c, d[get](offset + k * stride + c * size, true));
    };
    if (a.bufferView !== undefined) fill(a.bufferView, a.byteOffset ?? 0, a.componentType, n, a.count, (k, c, x) => { out[k * n + c] = x; });
    if (a.sparse) {
      const { count, indices, values } = a.sparse, at = new Uint32Array(count);
      fill(indices.bufferView, indices.byteOffset ?? 0, indices.componentType, 1, count, (k, c, x) => { at[k] = x; });
      fill(values.bufferView, values.byteOffset ?? 0, a.componentType, n, count, (k, c, x) => { out[at[k] * n + c] = x; });
    }
    return a.normalized ? Float32Array.from(out, x => Math.max(x / FULL[a.componentType], -1)) : out;
  }

  /** Adds numbers as a new accessor and gives its index. */
  write(array, type, { target, bounds } = {}) {
    const j = this.json, n = SIZES[type];
    (j.bufferViews ??= []).push({ buffer: this.buffers.length, byteLength: array.byteLength, ...(target && { target }) });
    this.buffers.push(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    (j.buffers ??= []).push({ byteLength: array.byteLength });
    const a = { bufferView: j.bufferViews.length - 1, componentType: +Object.keys(TYPES).find(k => TYPES[k] === array.constructor), count: array.length / n, type };
    if (bounds) {
      a.min = Array(n).fill(Infinity); a.max = Array(n).fill(-Infinity);
      for (let i = 0; i < array.length; i++) { a.min[i % n] = Math.min(a.min[i % n], array[i]); a.max[i % n] = Math.max(a.max[i % n], array[i]); }
    }
    return (j.accessors ??= []).push(a) - 1;
  }

  /** The file as one .glb, without the data nothing uses any more. */
  toGlb() {
    const j = structuredClone(this.json), accessors = [], views = [], chunks = []; let size = 0;
    const seenA = new Map(), seenV = new Map();
    const view = i => {
      if (!seenV.has(i)) {
        const bytes = this.view(i); size = Math.ceil(size / 4) * 4;
        seenV.set(i, views.push({ ...j.bufferViews[i], buffer: 0, byteOffset: size }) - 1); chunks.push([size, bytes]); size += bytes.length;
      }
      return seenV.get(i);
    };
    const accessor = i => {
      if (!seenA.has(i)) {
        const a = { ...j.accessors[i] }; if (a.bufferView !== undefined) a.bufferView = view(a.bufferView);
        if (a.sparse) for (const p of ['indices', 'values']) a.sparse[p].bufferView = view(a.sparse[p].bufferView);
        seenA.set(i, accessors.push(a) - 1);
      }
      return seenA.get(i);
    };
    const each = o => { for (const k in o) o[k] = accessor(o[k]); };
    for (const m of j.meshes ?? []) for (const p of m.primitives) { each(p.attributes); p.targets?.forEach(each); if (p.indices !== undefined) p.indices = accessor(p.indices); }
    for (const s of j.skins ?? []) if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = accessor(s.inverseBindMatrices);
    for (const a of j.animations ?? []) for (const s of a.samplers) { s.input = accessor(s.input); s.output = accessor(s.output); }
    if (!j.animations?.length) delete j.animations;
    for (const n of j.nodes ?? []) { const g = n.extensions?.EXT_mesh_gpu_instancing; if (g) each(g.attributes); }
    for (const i of j.images ?? []) if (i.bufferView !== undefined) i.bufferView = view(i.bufferView);
    for (const k of ['accessors', 'bufferViews', 'buffers']) delete j[k];
    if (accessors.length) j.accessors = accessors;
    if (views.length) { j.bufferViews = views; j.buffers = [{ byteLength: size }]; }

    const text = new TextEncoder().encode(JSON.stringify(j)), jl = Math.ceil(text.length / 4) * 4, bl = Math.ceil(size / 4) * 4;
    const out = new Uint8Array(12 + 8 + jl + (bl ? 8 + bl : 0)), d = new DataView(out.buffer);
    d.setUint32(0, 0x46546c67, true); d.setUint32(4, 2, true); d.setUint32(8, out.length, true);
    d.setUint32(12, jl, true); d.setUint32(16, 0x4e4f534a, true); out.fill(32, 20, 20 + jl); out.set(text, 20);
    if (bl) { d.setUint32(20 + jl, bl, true); d.setUint32(24 + jl, 0x004e4942, true); for (const [at, bytes] of chunks) out.set(bytes, 28 + jl + at); }
    return out;
  }
}
