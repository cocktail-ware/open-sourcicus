// Turns an .fbx into a .glb, so that the rest of the studio only knows one kind of file. Loaded only when needed.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export async function fbxToGlb(buffer) {
  const wait = new THREE.LoadingManager(), ready = new Promise(r => { wait.onLoad = r; setTimeout(r, 4000); }); let asked = false; wait.onStart = () => { asked = true; }; wait.onError = () => {};
  const group = new FBXLoader(wait).parse(buffer, ''); if (asked) await ready;
  group.traverse(o => { if (!o.isMesh) return; const list = [o.material].flat().map(m => { const s = new THREE.MeshStandardMaterial({ name: m.name, color: m.color, map: m.map?.image?.width ? m.map : null, roughness: .8, side: m.side, transparent: m.transparent, opacity: m.opacity, vertexColors: m.vertexColors }); return s; }); o.material = Array.isArray(o.material) ? list : list[0]; });
  group.scale.multiplyScalar(.01); group.updateMatrixWorld(true);      // FBX counts in centimetres
  return new GLTFExporter().parseAsync(group, { binary: true, onlyVisible: false, animations: group.animations.filter(a => a.duration > 0) });
}
