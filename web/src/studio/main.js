import { EASES, MOVES, Model, NEEDED, POSES, PROPORTIONS, allKeys, bake, bounds, controls, groups, label, mirrorClip, mirrorName, mirrorPose, newClip, pose as readyPose, reach, readClip, sample, setKey, setPose, shape, simplify, stretch, tidy } from '../../../src/index.js';
import { mul } from '../../../src/math.js';
import { openExport } from './export.js';
import { Timeline } from './timeline.js';
import { View } from './view.js';
import manUrl from '../../../models/man.glb?url';
import womanUrl from '../../../models/woman.glb?url';
import dogUrl from '../../../models/dog.glb?url';
import wag from '../../../examples/wag.clip.json';
import list from '../../../models/index.json';

const $ = id => document.getElementById(id), URLS = { man: manUrl, woman: womanUrl, dog: dogUrl }, STORE = 'sourcicus-studio', plainBuild = () => ({ shapes: {}, proportions: {}, bones: {}, joints: {} });
const view = new View($('view'), $('bones')), line = new Timeline($('tracks'));
const S = { name: '', builtIn: 'man', source: null, model: null, known: {}, build: plainBuild(), clips: [], clip: null, t: 0, joint: null, draft: null, playing: false, speed: 1, lastKind: 'glb' };
let past = [], future = [], copied = null, copiedPose = null, noteTimer;

const say = text => { $('note').textContent = text; $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 5000); };
const attempt = async fn => { try { return await fn(); } catch (e) { console.error(e); say(e.message); } finally { $('loading').hidden = true; } };
const button = (parent, text, onclick, data = {}) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick }); Object.assign(b.dataset, data); parent.append(b); return b; };

// --- history: a picture of everything that can be changed, taken after each finished change
const snap = () => JSON.stringify({ build: S.build, clips: S.clips, at: S.clips.indexOf(S.clip) });
function commit() { tidy(S.clip); const now = snap(); if (now === past.at(-1)) return; past.push(now); if (past.length > 120) past.shift(); future = []; marks(); keep(); }
function restore(text) { const d = JSON.parse(text), rebuilt = JSON.stringify(d.build) !== JSON.stringify(S.build); S.build = d.build; S.clips = d.clips; S.clip = S.clips[d.at] ?? S.clips[0]; S.draft = null; S.t = Math.min(S.t, S.clip.duration); if (rebuilt) rebuild(); refresh(); marks(); keep(); }
function undo() { if (past.length < 2) return; future.push(past.pop()); restore(past.at(-1)); }
function redo() { if (!future.length) return; past.push(future.pop()); restore(past.at(-1)); }
function marks() { $('undo').disabled = past.length < 2; $('redo').disabled = !future.length; }
function keep() { if (S.builtIn) try { localStorage.setItem(STORE, JSON.stringify({ model: S.builtIn, ...JSON.parse(snap()) })); } catch { /* full or blocked: the project can still be saved as a file */ } }

// --- the pose now
const posed = () => { const p = sample(S.clip, S.t); return S.draft ? { rotate: { ...p.rotate, ...S.draft.rotate }, move: { ...p.move, ...S.draft.move } } : p; };
function edit(change) {
  if (S.playing) stop();
  if ($('auto').checked) { setPose(S.clip, S.t, change); line.draw(); } else S.draft = { rotate: { ...S.draft?.rotate, ...change.rotate }, move: { ...S.draft?.move, ...change.move } };
  show();
}
function show() { view.setPose(posed()); if (!S.playing) { angles(); $('time').value = +S.t.toFixed(3); } }
function seek(t) { S.draft = null; S.t = Math.min(S.clip.duration, Math.max(0, t)); line.at(S.t); show(); }
const whole = p => ({ rotate: Object.fromEntries(S.model.ids.map(id => [id, S.model.angles(p, id)])), move: { ...p.move } });
/** Keeps the feet where they were after the hips have changed. */
function planted(before, after) {
  if (!S.model.human || !$('plant').checked) return after; const was = S.model.solve(before); let p = { rotate: { ...before.rotate, ...after.rotate }, move: { ...before.move, ...after.move } }; const out = { rotate: { ...after.rotate }, move: { ...after.move } };
  for (const s of 'lr') { p = reach(S.model, p, 'foot_' + s, was.at['foot_' + s], { face: was.turn['foot_' + s] }); for (const b of ['thigh_', 'calf_', 'foot_']) out.rotate[b + s] = p.rotate[b + s]; } return out;
}
function setAngles(id, v) { const before = posed(), after = { rotate: { [id]: v }, move: {} }; edit(id === 'pelvis' ? planted(before, after) : after); }

// --- models
async function useModel(model, { builtIn = null, clips, build, known = {} } = {}) {
  stop(); S.source = model; S.builtIn = builtIn; S.name = model.name; S.known = known; S.build = { ...plainBuild(), ...build }; S.draft = null; S.t = 0; S.joint = null;
  const own = clips ?? model.clips(); S.clips = own.length ? own : [newClip()]; S.clip = S.clips[0]; await view.load(model); S.model = shape(model, S.build); view.setModel(S.model);
  S.joint = ['upperarm_r', 'head'].find(id => S.model.bones[id]) ?? S.model.ids[Math.min(1, S.model.ids.length - 1)] ?? null; refresh(); panels(); view.look('start'); past = [snap()]; future = []; marks(); keep(); rest(false); $('loading').hidden = true;
}
async function builtIn(name, more = {}) { $('loading').hidden = false; const r = await fetch(URLS[name]); if (!r.ok) throw new Error('The model could not be downloaded. Check the connection and try again.'); const model = Model.read(await r.arrayBuffer(), list.find(m => m.name === name).label); await useModel(model, { builtIn: name, clips: more.clips ?? (model.human ? ['walk', 'idle'].map(m => bake(shape(model, more.build), m)) : name === 'dog' ? [readClip(wag)] : undefined), build: more.build }); }
async function readFile(file) {
  const kind = file.name.split('.').pop().toLowerCase(), name = file.name.replace(/\.\w+$/, '');
  if (kind === 'json') {
    let d; try { d = JSON.parse(await file.text()); } catch { throw new Error(`${file.name} is not a readable .json file.`); }
    if (d.format === 'sourcicus-project') { const clips = d.clips.map(readClip); if (typeof d.model === 'string') return builtIn(d.model, { clips, build: d.build }); const bytes = Uint8Array.from(atob(d.model.data), c => c.charCodeAt(0)); return useModel(Model.read(bytes, d.model.name, d.known), { clips, build: d.build, known: d.known }); }
    const clip = d.format === 'sourcicus-clip' ? readClip(d) : Array.isArray(d.keys) ? bake(S.model, d) : null; if (!clip) throw new Error(`${file.name} is not a clip, a move or a project.`); const lost = Object.keys(clip.tracks).filter(id => !S.model.bones[id]); lost.forEach(id => delete clip.tracks[id]); if (!Object.keys(clip.tracks).length) throw new Error(`${file.name} moves bones this model doesn't have.`); addClip(clip); if (lost.length) say(`Left out ${lost.length} bones this model doesn't have.`); return;
  }
  if (!['glb', 'gltf', 'vrm', 'fbx'].includes(kind)) throw new Error(`Files of the kind .${kind} can't be opened. Use .glb, .gltf, .vrm or .fbx.`);
  $('loading').hidden = false; await new Promise(r => setTimeout(r, 30)); let bytes = await file.arrayBuffer(); if (kind === 'fbx') bytes = await (await import('./convert.js')).fbxToGlb(bytes);
  const model = Model.read(bytes, name); if (!model.parts().length) throw new Error(`${file.name} has nothing to draw in it.`); if (model.ids.length < 2) throw new Error(`${file.name} has no skeleton and no moving parts. Give it a skeleton first, for example in Blender or with Mixamo's auto-rigger.`);
  await useModel(model); const n = S.clips.filter(c => Object.keys(c.tracks).length).length;
  say(`${model.ids.length} bones${n ? `, ${n} animation${n > 1 ? 's' : ''}` : ''}. ${model.human ? 'It has a person\'s skeleton, so the moves and poses fit it.' : 'Turn its joints to animate it. If it is a person, name its bones under Build to use the moves.'}`);
}
/** The same clips for the same model with other bone names. */
function rename(known) {
  const old = S.source, next = new Model(old.gltf, old.name, known), to = id => next.byNode.get(old.bones[id].node).id;
  const clips = S.clips.map(c => { const o = { ...c, tracks: {} }; for (const [id, tr] of Object.entries(c.tracks)) { const n = to(id), b = old.bones[id].node, t = o.tracks[n] = {}; let hint; if (tr.rotate) t.rotate = tr.rotate.map(k => ({ ...k, v: hint = next.fromLocal(n, old.locals({ rotate: { [id]: k.v }, move: {} }).get(b).r, hint) })); if (tr.move) t.move = tr.move.map(k => ({ ...k, v: mul(k.v, old.unit / next.unit) })); } return o; });
  return useModel(next, { clips, known });
}
let waiting = false;
function rebuild() { S.model = shape(S.source, S.build); view.setModel(S.model); if (view.show.bones) view.place(); }
function soonRebuild() { if (waiting) return; waiting = true; requestAnimationFrame(() => { waiting = false; attempt(() => rebuild()); }); }

// --- clips
function addClip(clip) { const names = new Set(S.clips.map(c => c.name)), base = clip.name; for (let i = 2; names.has(clip.name); i++) clip.name = `${base} ${i}`; if (!Object.keys(S.clip.tracks).length && S.clips.length === 1) S.clips = [clip]; else S.clips.push(clip); S.clip = clip; S.t = 0; S.draft = null; refresh(); commit(); }
function useClip(c) { S.clip = c; S.t = 0; S.draft = null; refresh(); }
function play() { if (S.playing) return stop(); S.draft = null; if (!S.clip.loop && S.t >= S.clip.duration - .01) S.t = 0; S.playing = view.playing = true; view.place(); icon(); }
function stop() { if (!S.playing) return; S.playing = view.playing = false; icon(); S.t = line.snapped(S.t); line.at(S.t); show(); view.place(); }
const icon = () => { $('play').innerHTML = `<svg><use href="#i-${S.playing ? 'pause' : 'play'}"/></svg>`; $('play').setAttribute('aria-label', S.playing ? 'Pause' : 'Play'); };

// --- controls
function slider(box, { label: text, min, max, step = 1, get, set, done = commit, zero }) {
  const row = document.createElement('div'); row.className = 'slider'; const id = `s${box.id}${box.children.length}`, name = Object.assign(document.createElement('label'), { textContent: text, htmlFor: id }), range = Object.assign(document.createElement('input'), { type: 'range', id, min, max, step }), num = Object.assign(document.createElement('input'), { type: 'number', step }); num.setAttribute('aria-label', `${text}, number`);
  const write = v => { range.value = v; num.value = +(+v).toFixed(step < .1 ? 2 : step < 1 ? 1 : 0); }; range.oninput = () => { set(+range.value); write(range.value); }; num.onchange = () => { if (num.value === '' || !Number.isFinite(+num.value)) return write(get()); set(+num.value); write(num.value); done(); }; range.onchange = done; range.ondblclick = () => { set(zero ?? 0); write(zero ?? 0); done(); }; range.title = 'Double-click to reset';
  row.append(name, range, num); box.append(row); row.refresh = () => { if (document.activeElement !== num) write(get()); }; row.refresh(); return row;
}
const refreshAll = box => { for (const r of box.children) r.refresh?.(); };
const angles = () => { refreshAll($('angles')); refreshAll($('grips')); };
const CURLS = { index: [55, 75, 45], middle: [55, 75, 45], ring: [55, 75, 45], pinky: [55, 75, 45], thumb: [20, 25, 35] };

function jointPanel() {
  const id = S.joint; $('joint').value = id ?? ''; $('angles').replaceChildren(); $('one').replaceChildren(); if (!id) return;
  for (const c of controls(id)) slider($('angles'), { label: c.label, min: c.min, max: c.max, get: () => S.model.angles(posed(), id)[c.axis] * c.sign, set: v => { const a = [...S.model.angles(posed(), id)]; a[c.axis] = v * c.sign; setAngles(id, a); }, zero: (S.model.bind[id]?.[c.axis] ?? 0) * c.sign });
  if (view.canMove(id) && !/^(hand|foot)_/.test(id)) ['To the left', 'Up', 'Forward'].forEach((text, i) => slider($('angles'), { label: text, min: -150, max: 150, get: () => (posed().move[id]?.[i] ?? 0) * 100, set: v => { const before = posed(), m = [...(before.move[id] ?? [0, 0, 0])]; m[i] = v / 100; edit(planted(before, { rotate: {}, move: { [id]: m } })); } }));
  $('one-title').textContent = label(id); const other = mirrorName(id), pair = other !== id && S.model.bones[other]; $('both').parentElement.hidden = !pair;
  const ids = () => pair && $('both').checked ? [id, other] : [id], h = S.source.height;
  for (const [k, text] of [['length', 'Length'], ['width', 'Thickness']]) slider($('one'), { label: text, min: .4, max: 2.5, step: .01, zero: 1, get: () => S.build.bones[id]?.[k] ?? 1, set: v => { for (const i of ids()) (S.build.bones[i] ??= {})[k] = Math.max(.05, v); soonRebuild(); } });
  ['Joint to the left', 'Joint up', 'Joint forward'].forEach((text, i) => slider($('one'), { label: text, min: -10, max: 10, step: .1, get: () => (S.build.joints[id]?.[i] ?? 0) / h * 100, set: v => { for (const x of ids()) { const j = S.build.joints[x] ??= [0, 0, 0]; j[i] = v / 100 * h * (x !== id && i === 0 ? -1 : 1); } soonRebuild(); } }));
}
const NICE = { belly: 'Belly', weight: 'Weight', muscle: 'Muscle size', definition: 'Muscle definition', ears: 'Pointed ears' };
function panels() {
  const m = S.model, src = S.source; $('moves-box').hidden = $('poses-box').hidden = !m.human;
  const options = groups(m.ids, m.human).map(g => { const o = document.createElement('optgroup'); o.label = g.label; o.append(...g.ids.map(id => new Option(label(id), id))); return o; }); $('joint').replaceChildren(...options);
  $('hands-box').hidden = !m.bones.index_01_l && !m.bones.index_01_r; $('grips').replaceChildren();
  for (const [s, text] of [['l', 'Left hand closed'], ['r', 'Right hand closed']]) if (m.bones['index_01_' + s]) slider($('grips'), { label: text, min: 0, max: 100, get: () => m.angles(posed(), 'index_01_' + s)[0] / .55, set: v => { const rotate = {}; for (const [f, d] of Object.entries(CURLS)) d.forEach((x, i) => { const id = `${f}_0${i + 1}_${s}`; if (S.model.bones[id]) rotate[id] = [x * v / 100, 0, 0]; }); edit({ rotate, move: {} }); } });
  const limits = src.extras.limits ? JSON.parse(src.extras.limits) : null, shapes = src.shapes().filter(n => !limits || NICE[n]); $('shapes').replaceChildren(); $('shapes-box').hidden = !shapes.length;
  for (const n of shapes.slice(0, 80)) slider($('shapes'), { label: NICE[n] ?? n, min: limits?.[n]?.[0] ?? 0, max: limits?.[n]?.[1] ?? 1, step: .01, get: () => S.build.shapes[n] ?? 0, set: v => { S.build.shapes[n] = v; soonRebuild(); } });
  $('proportions').replaceChildren(); const words = m.human ? {} : { legs: 'Hind leg length', arms: 'Front leg length', legWidth: 'Hind leg thickness', armWidth: 'Front leg thickness', hands: 'Front foot size', feet: 'Hind foot size' };
  for (const [n, p] of Object.entries(PROPORTIONS)) if (p.bones.some(b => m.bones[b])) slider($('proportions'), { label: words[n] ?? p.label, min: p.min, max: p.max, step: .01, zero: 1, get: () => S.build.proportions[n] ?? 1, set: v => { S.build.proportions[n] = Math.max(.05, v); soonRebuild(); } });
  $('proportions').parentElement.hidden = !$('proportions').children.length;
  $('names-box').hidden = m.human && !Object.keys(S.known).length || !!S.builtIn; $('names').replaceChildren(); $('names-hint').textContent = m.human ? 'You named these bones. The moves and poses fit this model.' : 'If this is a person, choose its bones here. With all of them named, the moves and poses fit it.';
  if (!$('names-box').hidden) for (const n of NEEDED) { const l = document.createElement('label'), s = document.createElement('select'), b = m.bones[n]; s.append(new Option('Not set', ''), ...m.ids.map(id => new Option(m.bones[id].name, m.bones[id].name))); s.value = b?.name ?? ''; s.onchange = () => { const known = { ...S.known }; if (s.value) known[n] = s.value; else delete known[n]; attempt(() => rename(known)); }; l.append(label(n), s); $('names').append(l); }
  jointPanel();
}
function refresh() {
  $('model-name').textContent = S.name; for (const b of $('models').children) b.setAttribute('aria-pressed', b.dataset.name === S.builtIn);
  $('clip').replaceChildren(...S.clips.map((c, i) => new Option(c.name, i))); $('clip').value = S.clips.indexOf(S.clip); $('duration').value = +S.clip.duration.toFixed(3); $('loop').setAttribute('aria-pressed', S.clip.loop);
  for (const box of ['shapes', 'proportions', 'one']) refreshAll($(box)); view.selected = S.joint; line.selected = S.joint; line.set(S.model, S.clip); line.at(S.t); show(); picked();
}
function select(id) { S.joint = id; if (id && view.tool === 'move' && !view.canMove(id)) view.tool = 'turn'; view.select(id); line.select(id); jointPanel(); tools(); }
function tools() { for (const b of document.querySelectorAll('[data-tool]')) { b.setAttribute('aria-pressed', b.dataset.tool === view.tool); if (b.dataset.tool === 'move') b.disabled = !view.canMove(S.joint); } }
function tool(name) { if (name === 'move' && !view.canMove(S.joint)) return say('Move works on hands, feet and hips. Select one of those first.'); view.select(S.joint, name); tools(); }
function picked() { const keys = [...line.picked], e = new Set(keys.map(k => k.ease ?? 'flow')); $('ease').disabled = $('key-delete').disabled = !keys.length; $('ease').value = e.size === 1 ? [...e][0] : ''; }
function drop() { if (!line.picked.size) return; for (const tr of Object.values(S.clip.tracks)) for (const k of ['rotate', 'move']) if (tr[k]) tr[k] = tr[k].filter(x => !line.picked.has(x)); line.picked.clear(); tidy(S.clip); refresh(); commit(); }
function keyPose() { const p = whole(posed()); if (S.model.bones.pelvis) p.move.pelvis ??= [0, 0, 0]; S.draft = null; setPose(S.clip, S.t, p); refresh(); commit(); }
const around = d => { const ts = [...new Set(allKeys(S.clip).map(k => k.key.t))].sort((a, b) => a - b), t = d < 0 ? ts.findLast(x => x < S.t - 1e-3) : ts.find(x => x > S.t + 1e-3); if (t !== undefined) { stop(); seek(t); } };
const tab = name => { for (const n of ['pose', 'build']) { $('tab-' + n).setAttribute('aria-selected', n === name); $('pane-' + n).hidden = n !== name; } };

// --- wiring
for (const m of list) { const b = button($('models'), '', () => attempt(() => builtIn(m.name)), { name: m.name }); b.append(Object.assign(new Image(), { src: `../pictures/${m.name}.png`, alt: '' }), m.label); b.title = m.about; }
for (const [n, m] of Object.entries(MOVES)) { const b = button($('moves'), m.label, () => attempt(() => { stop(); addClip(bake(S.model, n)); play(); }), {}); b.title = m.about; b.append(Object.assign(document.createElement('span'), { textContent: `${m.duration} s` })); }
for (const [n, p] of Object.entries(POSES)) button($('poses'), p.label, () => attempt(() => { edit(readyPose(S.model, n)); commit(); }));
for (const [k, text] of Object.entries(EASES)) { const [name, ...why] = text.split(': '), o = new Option(name, k); o.title = why.join(': '); $('ease').append(o); }
$('ease').onchange = () => { for (const k of line.picked) k.ease = $('ease').value; show(); commit(); };
$('own').onclick = $('open').onclick = () => $('file').click(); $('file').onchange = async () => { for (const f of $('file').files) await attempt(() => readFile(f)); $('file').value = ''; };
let inside = 0; addEventListener('dragenter', e => { if ([...e.dataTransfer.types].includes('Files')) { inside++; $('dropping').hidden = false; } }); addEventListener('dragleave', () => { if (--inside <= 0) { inside = 0; $('dropping').hidden = true; } }); addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', async e => { e.preventDefault(); inside = 0; $('dropping').hidden = true; for (const f of e.dataTransfer.files) await attempt(() => readFile(f)); });
$('undo').onclick = undo; $('redo').onclick = redo; $('tab-pose').onclick = () => tab('pose'); $('tab-build').onclick = () => tab('build');
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => tool(b.dataset.tool); for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => view.look(b.dataset.view);
for (const k of ['bones', 'fingers', 'floor', 'wire', 'guide']) $('show-' + k).onchange = e => { view.show[k] = e.target.checked; view.looks(); };
document.addEventListener('click', e => { if (e.detail) e.target.closest('button')?.blur(); for (const d of document.querySelectorAll('details.menu[open]')) if (!d.contains(e.target) || e.target.closest('.menu button')) d.open = false; });
$('joint').onchange = () => select($('joint').value); $('joint-reset').onclick = () => { if (S.joint) { setAngles(S.joint, [...(S.model.bind[S.joint] ?? [0, 0, 0])]); commit(); } };
$('joint-mirror').onclick = () => { const o = mirrorName(S.joint ?? ''); if (!S.joint || o === S.joint || !S.model.bones[o]) return say('This joint has no other side.'); edit({ rotate: { [o]: mirrorPose({ rotate: { [S.joint]: S.model.angles(posed(), S.joint) } }).rotate[o] }, move: {} }); commit(); };
$('pose-copy').onclick = () => { copiedPose = whole(posed()); say('Pose copied. Go to another moment or clip and paste it.'); }; $('pose-paste').onclick = () => { if (!copiedPose) return say('Copy a pose first.'); const keepIds = o => Object.fromEntries(Object.entries(o).filter(([id]) => S.model.bones[id])); edit({ rotate: keepIds(copiedPose.rotate), move: keepIds(copiedPose.move) }); commit(); };
$('pose-flip').onclick = () => { const p = mirrorPose(whole(posed())); for (const id of Object.keys(p.rotate)) if (!S.model.bones[id]) delete p.rotate[id]; edit(p); commit(); };
$('pose-rest').onclick = () => { const p = whole({ rotate: {}, move: {} }); for (const id of Object.keys(posed().move)) p.move[id] = [0, 0, 0]; edit(p); commit(); };
$('pose-floor').onclick = () => { const p = posed(), low = bounds(S.model, [p])[0][1], id = S.model.bones.pelvis ? 'pelvis' : S.model.ids[0], m = [...(p.move[id] ?? [0, 0, 0])]; m[1] -= low / S.model.unit; edit({ rotate: {}, move: { [id]: m } }); commit(); };
$('build-reset').onclick = () => { S.build = plainBuild(); rebuild(); refresh(); commit(); };
$('clip').onchange = () => { stop(); useClip(S.clips[+$('clip').value]); }; $('clip-new').onclick = () => { stop(); addClip(newClip()); };
$('clip-copy').onclick = () => addClip({ ...structuredClone(S.clip), name: `${S.clip.name} copy` }); $('clip-mirror').onclick = () => { const c = mirrorClip(S.clip); for (const id of Object.keys(c.tracks)) if (!S.model.bones[id]) delete c.tracks[id]; S.clip.tracks = c.tracks; refresh(); commit(); };
$('clip-rename').onclick = () => { const n = prompt('Name of the clip', S.clip.name)?.trim(); if (n) { S.clip.name = n; refresh(); commit(); } }; $('clip-delete').onclick = () => { S.clips = S.clips.filter(c => c !== S.clip); if (!S.clips.length) S.clips = [newClip()]; useClip(S.clips[0]); commit(); };
$('clip-simplify').onclick = () => { const a = allKeys(S.clip).length; S.clip.tracks = simplify(S.clip, 1).tracks; refresh(); commit(); say(`${a} keys are now ${allKeys(S.clip).length}. The motion stays within about one degree.`); };
$('first').onclick = () => { stop(); seek(0); }; $('prev').onclick = () => around(-1); $('next').onclick = () => around(1); $('play').onclick = play; $('loop').onclick = () => { S.clip.loop = !S.clip.loop; refresh(); commit(); };
$('time').onchange = () => { stop(); seek(+$('time').value || 0); }; $('speed').onchange = () => { S.speed = +$('speed').value; }; $('snap').onchange = () => { line.fps = +$('snap').value; }; line.fps = 30;
$('duration').onchange = () => { const d = Math.min(600, Math.max(.1, +$('duration').value || S.clip.duration)); stretch(S.clip, d); S.t = Math.min(S.t, d); refresh(); commit(); };
$('key-add').onclick = () => { stop(); keyPose(); }; $('key-delete').onclick = drop; $('auto').onchange = () => { if ($('auto').checked && S.draft) { const d = S.draft; S.draft = null; edit(d); commit(); } };
$('export').onclick = () => { stop(); openExport($('export-box'), { ...S, project: () => { let model = S.builtIn; if (!model) { const b = S.source.toGlb([], { keep: false }); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768)); model = { name: S.name, data: btoa(t) }; } return { format: 'sourcicus-project', version: 1, model, known: S.known, build: S.build, clips: S.clips }; } }, view); };

view.addEventListener('pick', e => { stop(); select(e.detail); }); view.addEventListener('hover', e => { const id = e.detail, tip = $('tip'); tip.hidden = !id; if (id) { const p = view.flat(view.solved.at[id]); tip.textContent = label(id); tip.style.left = `${p[0]}px`; tip.style.top = `${p[1]}px`; } });
view.addEventListener('grab', () => { if (S.playing) stop(); }); view.addEventListener('drop', commit); view.addEventListener('turn', e => setAngles(e.detail.id, e.detail.angles));
view.addEventListener('reach', e => { const { id, to } = e.detail, p = posed(), m = /^(hand|foot)_([lr])$/.exec(id); if (m) { const q = reach(S.model, p, id, to), ids = (m[1] === 'hand' ? ['upperarm_', 'lowerarm_', 'hand_'] : ['thigh_', 'calf_', 'foot_']).map(b => b + m[2]); edit({ rotate: Object.fromEntries(ids.map(i => [i, q.rotate[i]])), move: {} }); } else { const now = view.solved.at[id], v = (p.move[id] ?? [0, 0, 0]).map((x, i) => x + (to[i] - now[i]) / S.model.unit); edit(planted(p, { rotate: {}, move: { [id]: v } })); } });
line.addEventListener('seek', e => { stop(); seek(e.detail); }); line.addEventListener('pick', e => select(e.detail)); line.addEventListener('picked', picked); line.addEventListener('change', show); line.addEventListener('end', () => { commit(); refresh(); });
line.addEventListener('addkey', e => { stop(); S.t = e.detail.t; const p = whole(sample(S.clip, S.t)); for (const id of e.detail.ids) setKey(S.clip, id, 'rotate', S.t, p.rotate[id]); refresh(); commit(); });

addEventListener('keydown', e => {
  if (!S.model) return;
  const typing = e.target.matches('input:not([type=range]):not([type=checkbox]), select, textarea'); if (typing || $('export-box').open) return; const cmd = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), f = 1 / (line.fps || 30);
  const does = cmd ? { z: () => e.shiftKey ? redo() : undo(), y: redo, a: () => { line.picked = new Set(allKeys(S.clip).map(x => x.key)); line.draw(); picked(); },
    c: () => { const on = allKeys(S.clip).filter(x => line.picked.has(x.key)); if (!on.length) return; const t0 = Math.min(...on.map(x => x.key.t)); copied = on.map(x => ({ id: x.id, kind: x.kind, t: x.key.t - t0, v: [...x.key.v], ease: x.key.ease })); say(`${copied.length} keys copied.`); },
    v: () => { if (!copied) return; line.picked.clear(); for (const c of copied) if (S.model.bones[c.id] && S.t + c.t <= S.clip.duration + 1e-6) line.picked.add(setKey(S.clip, c.id, c.kind, S.t + c.t, c.v, c.ease)); refresh(); commit(); } }[k]
    : { ' ': () => { if (!e.repeat) play(); }, k: () => $('key-add').click(), delete: drop, backspace: drop, r: () => tool('turn'), g: () => tool('move'), f: () => view.look('fit'), home: () => { stop(); seek(0); }, end: () => { stop(); seek(S.clip.duration); }, escape: () => select(null),
      ...(e.target.type === 'range' ? {} : { arrowleft: () => { stop(); seek(S.t - f); }, arrowright: () => { stop(); seek(S.t + f); }, arrowup: () => around(-1), arrowdown: () => around(1) }) }[k];
  if (does && !(k === ' ' && e.target.matches('button, summary, input') && e.target.id !== 'play')) { e.preventDefault(); does(); }
});

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000); last = now;
  if (S.playing && S.clip) { S.t += dt * S.speed; if (S.t > S.clip.duration) { if (S.clip.loop) S.t %= S.clip.duration; else { S.t = S.clip.duration; stop(); } } line.at(S.t); view.setPose(sample(S.clip, S.t)); $('time').value = S.t.toFixed(2); }
  view.draw();
}
/** Everything that works on a model rests until there is one. Opening a file and the built-in models stay usable, also if the download fails. */
function rest(on) { for (const e of [$('moves-box'), $('poses-box'), $('export'), document.querySelector('.panel.right'), document.querySelector('.timeline')]) e.inert = on; }
rest(true); tab('pose'); tools(); icon(); marks();
let saved = null; try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { /* start fresh */ }
await attempt(async () => { const asked = new URLSearchParams(location.search).get('model'); if (URLS[asked]) return builtIn(asked); if (saved && URLS[saved.model]) try { return await builtIn(saved.model, { build: saved.build, clips: saved.clips.map(readClip) }); } catch (e) { console.warn(e); } return builtIn('man'); });
tools(); requestAnimationFrame(frame);
window.studio = { S, view, line, readFile, commit, select };
