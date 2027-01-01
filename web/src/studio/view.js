// The 3D view: draws the model with Three.js, the skeleton over it, and the handle for the selected joint.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { bounds } from '../../../src/render.js';
import { mul, qall, qinv, qmul } from '../../../src/math.js';

const TALL = 1.7;                                   // every model is shown about this high, whatever its own units
const LEFT = { leg: 0x3a6fe0, arm: 0x7ab4ff }, RIGHT = { leg: 0xd8601f, arm: 0xffa35e };
const isFinger = id => /^(thumb|index|middle|ring|pinky|weapon)_/.test(id);
const css = n => { const e = document.createElement('i'); e.style.color = `var(${n})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); const [r, g, b] = x.getImageData(0, 0, 1, 1).data; return `rgb(${r},${g},${b})`; };

export class View extends EventTarget {
  show = { bones: true, fingers: false, floor: true, wire: false, guide: false };
  tool = 'turn'; selected = null; hover = null; busy = false;

  constructor(canvas, over) {
    super(); this.canvas = canvas; this.over = over; this.pen = over.getContext('2d');
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true }); this.gl.setPixelRatio(Math.min(devicePixelRatio, 2)); this.gl.shadowMap.enabled = true; this.gl.toneMapping = THREE.AgXToneMapping; this.gl.toneMappingExposure = 1.25;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(30, 1, .02, 100);
    const pm = new THREE.PMREMGenerator(this.gl); this.scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; this.scene.environmentIntensity = .55; pm.dispose();
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-2, 4.5, 3); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 5; sun.shadow.normalBias = .02; Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2.5, bottom: -1.5, far: 12 }); this.scene.add(sun);
    this.stage = new THREE.Group(); this.scene.add(this.stage);
    this.floor = new THREE.Group(); this.scene.add(this.floor); const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: .22 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; this.grid = new THREE.GridHelper(8, 32); this.grid.position.y = -.001; this.floor.add(ground, this.grid);
    this.orbit = new OrbitControls(this.camera, canvas); Object.assign(this.orbit, { enableDamping: true, dampingFactor: .15, minDistance: .2, maxDistance: 30 }); this.orbit.addEventListener('change', () => this.ask());
    this.proxy = new THREE.Object3D(); this.scene.add(this.proxy); this.handle = new TransformControls(this.camera, canvas); this.handle.setSize(.72); this.scene.add(this.handle.getHelper()); this.handle.addEventListener('change', () => this.ask());
    this.handle.addEventListener('dragging-changed', e => { this.orbit.enabled = !e.value; this.busy = e.value; this.dispatchEvent(new CustomEvent(e.value ? 'grab' : 'drop')); if (!e.value) this.place(); });
    this.handle.addEventListener('objectChange', () => this.moved());
    let down = null; canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 4 && !this.handle.axis && !this.busy) this.dispatchEvent(new CustomEvent('pick', { detail: this.near(e) ?? this.touch(e) })); down = null; });
    canvas.addEventListener('pointermove', e => { const id = e.buttons || this.busy ? null : this.near(e); if (id !== this.hover) { this.hover = id; canvas.style.cursor = id ? 'pointer' : ''; this.dispatchEvent(new CustomEvent('hover', { detail: id })); this.ask(); } });
    canvas.addEventListener('pointerleave', () => { this.hover = null; this.dispatchEvent(new CustomEvent('hover', { detail: null })); });
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.colours()); this.colours(); this.resize();
  }
  colours() {
    this.scene.background = new THREE.Color(css('--bg')); this.ink = { line: css('--ink'), blue: css('--blue'), orange: css('--orange'), panel: css('--panel'), dim: css('--dim') };
    const c = new THREE.Color(css('--line')), a = this.grid.geometry.attributes.color; for (let i = 0; i < a.count; i++) a.setXYZ(i, c.r, c.g, c.b); a.needsUpdate = true; this.ask();
  }
  resize() { const r = this.canvas.parentElement.getBoundingClientRect(); if (!r.width || !r.height) return; this.gl.setSize(r.width, r.height, false); this.w = r.width; this.h = r.height; const d = Math.min(devicePixelRatio, 2); this.over.width = r.width * d; this.over.height = r.height * d; this.pen.setTransform(d, 0, 0, d, 0, 0); this.camera.aspect = r.width / r.height; this.camera.updateProjectionMatrix(); this.ask(); }
  ask() { this.stale = true; }

  /** Loads a model; its build and pose follow with setModel and setPose. */
  async load(model) {
    const gltf = await new GLTFLoader().parseAsync(model.toGlb([], { keep: true }).buffer, ''), at = gltf.parser.associations, objects = [], meshes = [];
    gltf.scene.traverse(o => { const a = at.get(o); if (a?.nodes !== undefined) objects[a.nodes] = o; if (o.isMesh && a?.meshes !== undefined) meshes.push({ o, mesh: a.meshes, prim: a.primitives ?? 0 }); });
    for (const { o } of meshes) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.userData.own = o.material; if (o.morphTargetInfluences) o.morphTargetInfluences.fill(0); }
    if (this.root) { this.stage.remove(this.root); for (const { o } of this.meshes) { o.geometry.dispose(); o.userData.tones?.dispose(); [o.userData.own].flat().forEach(m => m.dispose()); } }
    gltf.scene.updateMatrixWorld(true); this.root = gltf.scene; this.objects = objects; this.meshes = meshes; this.source = model; this.k = TALL / (model.height > 1e-6 ? model.height : model.size); this.stage.add(this.root); this.setModel(model); this.looks();
  }
  /** Takes over another build of the same model: its points, its joints and how they are bound. */
  setModel(model) {
    const fresh = model !== this.source || this.model !== model; this.model = model; const g = model.gltf, j = g.json;
    if (fresh) for (const m of this.meshes) {
      const a = j.meshes[m.mesh].primitives[m.prim].attributes, geo = m.o.geometry, n = geo.attributes.position.count;
      for (const [ours, theirs] of [['position', 'POSITION'], ['normal', 'NORMAL']]) if (a[theirs] !== undefined) { const d = g.read(a[theirs]); if (d.length === n * 3) geo.setAttribute(ours, new THREE.BufferAttribute(d, 3)); }
      geo.boundingSphere = null; geo.boundingBox = null; if (m.o.isSkinnedMesh) m.o.boundingSphere = m.o.boundingBox = null;
      if (m.o.isSkinnedMesh) { const node = j.nodes.find(x => x.mesh === m.mesh && x.skin !== undefined), ibm = j.skins[node.skin].inverseBindMatrices; if (ibm !== undefined) { const d = g.read(ibm); m.o.skeleton.boneInverses.forEach((b, i) => b.fromArray(d, i * 16)); } }
    }
    for (const n of model.nodes) { const o = this.objects[n.index]; if (o) { o.position.fromArray(n.t); o.quaternion.fromArray(n.r); o.scale.fromArray(n.s); } }
    this.stage.scale.setScalar(this.k); this.stage.quaternion.fromArray(model.facing); this.stage.position.fromArray(mul(model.origin, -this.k)); this.setPose(this.pose ?? { rotate: {}, move: {} });
  }
  setPose(pose) {
    this.pose = pose; if (!this.model) return;
    for (const [i, l] of this.model.locals(pose)) { const o = this.objects[i]; if (o) { o.quaternion.fromArray(l.r); o.position.fromArray(l.t); } }
    this.solved = this.model.solve(pose); if (!this.busy) this.place(); this.ask();
  }
  looks() {
    for (const { o } of this.meshes) {
      if (this.show.guide) o.material = o.userData.tones ??= this.#tones(o); else o.material = o.userData.own;
      for (const m of [o.material].flat()) m.wireframe = this.show.wire;
    }
    this.floor.visible = this.show.floor; this.ask();
  }
  #tones(o) {
    const of = id => { const k = /_l$/.test(id) ? LEFT : /_r$/.test(id) ? RIGHT : null; return new THREE.Color(k ? /^(thigh|calf|foot|ball)/.test(id) ? k.leg : k.arm : 0xb9bab4); };
    const id = ob => { for (let x = ob; x; x = x.parent) { const b = this.model.byNode.get(this.objects.indexOf(x)); if (b) return b.id; } return ''; }, g = o.geometry, n = g.attributes.position.count, out = new Float32Array(n * 3);
    if (o.isSkinnedMesh) { const t = o.skeleton.bones.map(b => of(id(b))), s = g.attributes.skinIndex, w = g.attributes.skinWeight; for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { const q = t[s.getComponent(i, c)], k = w.getComponent(i, c); if (q) { out[i * 3] += q.r * k; out[i * 3 + 1] += q.g * k; out[i * 3 + 2] += q.b * k; } } }
    else { const c = of(id(o)); for (let i = 0; i < n; i++) c.toArray(out, i * 3); }
    g.setAttribute('limb', new THREE.BufferAttribute(out, 3)); const own = [o.userData.own].flat()[0], m = new THREE.MeshStandardMaterial({ roughness: .7, side: THREE.DoubleSide, map: own.map ?? null });
    m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 limb; varying vec3 vLimb;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLimb = limb;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLimb;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vLimb * (.3 + .7 * dot(diffuseColor.rgb, vec3(.2, .7, .1)));'); };
    return m;
  }

  // --- choosing and moving joints
  select(id, tool = this.tool) { this.selected = id; this.tool = tool; this.place(); this.ask(); }
  /** Whether the Move handle does something for this bone. */
  canMove(id) { return !!id && (this.model.human ? /^(hand|foot)_|^pelvis$/.test(id) : this.model.bones[id].parent === null || id === 'pelvis'); }
  place() {
    const id = this.selected, on = id && this.solved?.at[id] && (this.tool === 'turn' || this.canMove(id)) && !this.playing;
    if (!on) { this.handle.detach(); return; }
    const b = this.model.bones[id]; this.proxy.position.fromArray(mul(this.solved.at[id], this.k)); this.proxy.quaternion.fromArray(qall(this.solved.turn[id], qinv(b.lean), b.axes)); this.proxy.updateMatrixWorld(true);
    this.handle.setMode(this.tool === 'turn' ? 'rotate' : 'translate'); this.handle.setSpace(this.tool === 'turn' ? 'local' : 'world'); if (this.handle.object !== this.proxy) this.handle.attach(this.proxy);
  }
  moved() {
    if (!this.busy) return; const id = this.selected, b = this.model.bones[id];
    if (this.tool === 'turn') { const turn = qall(this.proxy.quaternion.toArray(), qinv(b.axes), b.lean), up = this.solved.turn[b.parent] ?? [0, 0, 0, 1]; this.dispatchEvent(new CustomEvent('turn', { detail: { id, angles: this.model.anglesOf(id, qmul(qinv(up), turn), this.model.angles(this.pose, id)) } })); }
    else this.dispatchEvent(new CustomEvent('reach', { detail: { id, to: mul(this.proxy.position.toArray(), 1 / this.k) } }));
  }
  seen(id) { return id === this.selected || !(this.model.human && id === 'Root') && (this.show.fingers || !isFinger(id)); }
  flat(at) { const v = new THREE.Vector3(...mul(at, this.k)).project(this.camera); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h, v.z]; }
  near(e) {
    if (!this.show.bones || !this.solved) return null; const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, far = e.pointerType === 'touch' ? 24 : 12;
    for (const id of this.model.ids) { if (!this.seen(id)) continue; const p = this.flat(this.solved.at[id]), d = Math.hypot(p[0] - x, p[1] - y); if (d < far) { far = d; best = id; } } return best;
  }
  /** The bone that carries the skin under the pointer. */
  touch(e) {
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.camera);
    for (const { o } of this.meshes) if (o.isSkinnedMesh) o.boundingSphere = o.boundingBox = null; const hit = ray.intersectObjects(this.meshes.map(m => m.o), false)[0]; if (!hit) return null; let node = hit.object;
    if (node.isSkinnedMesh) { const g = node.geometry, sum = new Map(); for (const i of [hit.face.a, hit.face.b, hit.face.c]) for (let c = 0; c < 4; c++) { const b = node.skeleton.bones[g.attributes.skinIndex.getComponent(i, c)]; sum.set(b, (sum.get(b) ?? 0) + g.attributes.skinWeight.getComponent(i, c)); } node = [...sum].sort((a, b) => b[1] - a[1])[0][0]; }
    for (; node; node = node.parent) { const b = this.model.byNode.get(this.objects.indexOf(node)); if (b) return !this.show.fingers && isFinger(b.id) ? b.id.replace(/^.*_([lr])$/, 'hand_$1') : b.id; } return null;
  }

  // --- camera
  look(where) {
    const b = bounds(this.model, [this.pose]), c = mul(b[0].map((x, i) => x + b[1][i]), this.k / 2), size = mul(b[1].map((x, i) => x - b[0][i]), this.k), dir = this.camera.position.clone().sub(this.orbit.target);
    if (where === 'front') dir.set(0, .12, 1); if (where === 'side') dir.set(1, .12, 0); if (where === 'back') dir.set(0, .12, -1); if (where === 'start') dir.set(.62, .16, 1);
    const flat = Math.abs(dir.x) > Math.abs(dir.z) ? size[2] : size[0], far = Math.max(size[1] * 1.3, Math.hypot(flat, size[2] * .4) * 1.25 / this.camera.aspect) / 2 / Math.tan(this.camera.fov * Math.PI / 360) + Math.min(size[0], size[2]) / 2;
    this.orbit.target.fromArray(c); this.camera.position.copy(this.orbit.target).add(dir.normalize().multiplyScalar(far)); this.orbit.update(); this.ask();
  }

  draw() {
    this.orbit.update(); if (!this.stale || !this.model) return; this.stale = false; this.gl.render(this.scene, this.camera);
    const p = this.pen, on = this.show.bones && this.solved && !this.playing; this.over.style.visibility = on ? '' : 'hidden'; if (!on) return; p.clearRect(0, 0, this.w, this.h);
    const at = Object.fromEntries(this.model.ids.map(id => [id, this.flat(this.solved.at[id])])), side = id => /_l$/.test(id) ? this.ink.blue : /_r$/.test(id) ? this.ink.orange : this.ink.line; p.lineCap = 'round';
    for (const id of this.model.ids) { const b = this.model.bones[id]; if (!b.parent || !this.seen(id) || !this.seen(b.parent) || (b.parent === 'Root' && id === 'pelvis')) continue; const a = at[b.parent], c = at[id]; if (a[2] > 1 || c[2] > 1) continue; p.globalAlpha = .55; p.strokeStyle = side(id); p.lineWidth = isFinger(id) ? 1.5 : 2.5; p.beginPath(); p.moveTo(a[0], a[1]); p.lineTo(c[0], c[1]); p.stroke(); }
    p.globalAlpha = 1;
    for (const id of this.model.ids) { if (!this.seen(id) || at[id][2] > 1) continue; const on = id === this.selected, r = on ? 6.5 : id === this.hover ? 6 : isFinger(id) ? 2.5 : 4; p.beginPath(); p.arc(at[id][0], at[id][1], r, 0, 7); p.fillStyle = on ? side(id) : this.ink.panel; p.fill(); p.lineWidth = on ? 3 : 2; p.strokeStyle = on ? this.ink.panel : side(id); p.stroke(); }
  }

  /** A second, hidden picture of the model for exports: take(pose, turn) gives one frame's pixels. */
  camera2({ width, height, background, fit, turn = false }) {
    const canvas = document.createElement('canvas'), gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); gl.setPixelRatio(1); gl.setSize(width * 2, height * 2, false); gl.shadowMap.enabled = true; gl.toneMapping = this.gl.toneMapping; gl.toneMappingExposure = this.gl.toneMappingExposure;
    const pm = new THREE.PMREMGenerator(gl), old = { env: this.scene.environment, bg: this.scene.background, pose: this.pose, floor: this.floor.visible, grid: this.grid.visible }, env = pm.fromScene(new RoomEnvironment(), .04).texture, cam = this.camera.clone(); cam.aspect = width / height;
    const target = this.orbit.target.clone();
    if (fit) { const b = bounds(this.model, fit), lo = new THREE.Vector3(...mul(b[0], this.k)), hi = new THREE.Vector3(...mul(b[1], this.k)), dir = cam.position.clone().sub(target).normalize(); target.copy(lo).add(hi).multiplyScalar(.5); cam.position.copy(target).add(dir); cam.lookAt(target); cam.updateMatrixWorld(true);
      const inv = cam.quaternion.clone().invert(), t = Math.tan(cam.fov * Math.PI / 360) * .92; let far = 0; for (let i = 0; i < 8; i++) { const v = new THREE.Vector3(i & 1 ? hi.x : lo.x, i & 2 ? hi.y : lo.y, i & 4 ? hi.z : lo.z).sub(target); if (turn) { const r = Math.hypot(v.x, v.z); v.set(r, v.y, 0).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dir.x, dir.z))); } v.applyQuaternion(inv); far = Math.max(far, v.z + Math.max(Math.abs(v.x) / (t * cam.aspect), Math.abs(v.y) / t)); } cam.position.copy(target).add(dir.multiplyScalar(far)); }
    cam.updateProjectionMatrix(); const arm = cam.position.clone().sub(target), out = document.createElement('canvas'); out.width = width; out.height = height; const pen = out.getContext('2d', { willReadFrequently: true });
    const helper = this.handle.getHelper();
    return {
      take: (pose, round = 0) => {
        const shown = this.pose; for (const [i, l] of this.model.locals(pose)) { const o = this.objects[i]; if (o) { o.quaternion.fromArray(l.r); o.position.fromArray(l.t); } }
        cam.position.copy(arm).applyAxisAngle(new THREE.Vector3(0, 1, 0), round * Math.PI * 2).add(target); cam.lookAt(target);
        const vis = helper.visible; helper.visible = false; this.scene.environment = env; this.scene.background = null; this.grid.visible = false; this.floor.visible = !!background && old.floor; gl.render(this.scene, cam);
        helper.visible = vis; this.scene.environment = old.env; this.scene.background = old.bg; this.grid.visible = old.grid; this.floor.visible = old.floor; this.setPose(shown);
        pen.clearRect(0, 0, width, height); if (background) { pen.fillStyle = background; pen.fillRect(0, 0, width, height); } pen.imageSmoothingQuality = 'high'; pen.drawImage(canvas, 0, 0, width, height); return pen.getImageData(0, 0, width, height);
      },
      end: () => { env.dispose(); pm.dispose(); gl.dispose(); gl.forceContextLoss(); this.ask(); },
    };
  }
}
