// The export window. Every file is made here in the browser; nothing is uploaded.
import { frameTimes, sample } from '../../../src/index.js';

export const save = (data, name, type) => { const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); Object.assign(document.createElement('a'), { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 20000); };
const safe = s => s.trim().replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'model';
const rest = () => new Promise(r => setTimeout(r));

const check = (name, text, on = false) => `<label class="check"><input type="checkbox" name="${name}"${on ? ' checked' : ''}> ${text}</label>`;
const pick = (name, text, list, on) => `<label class="field"><span>${text}</span><select name="${name}">${list.map(([v, t]) => `<option value="${v}"${String(v) === String(on) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
const KINDS = {
  glb: ['3D model', 'For a game engine'], gif: ['GIF', 'To show it anywhere'], sheet: ['Sprite sheet', 'For a 2D game'], data: ['Animation data', 'To edit or play from code'], project: ['Project', 'To carry on later'],
};
const SIZES = [[128, '128 px'], [256, '256 px'], [320, '320 px'], [480, '480 px'], [640, '640 px'], [800, '800 px']];

/** state: {name, model, clips, clip, build, project()}; view: the 3D view, whose camera the pictures use. */
export function openExport(box, state, view) {
  let kind = state.lastKind ?? 'glb', stop = false; const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), name = safe(state.name), full = state.clips.filter(c => Object.keys(c.tracks).length);
  const clipPick = () => pick('clip', 'Clip', state.clips.map((c, i) => [i, esc(c.name)]), state.clips.indexOf(state.clip));
  const chosen = `<div class="field"><span>Clips</span><div class="ticks">${full.map(c => check(`c${state.clips.indexOf(c)}`, esc(c.name), true)).join('') || '<p>No clip has keys yet. The model is saved without animations.</p>'}</div></div>`;
  const look = `<div class="pair">${pick('shape', 'Shape', [['1', 'Square'], ['0.75', 'Portrait 3:4'], ['1.7778', 'Wide 16:9']], 1)}${pick('back', 'Background', [['', 'Transparent'], ['#ffffff', 'White'], ['#e4e5e1', 'Light grey'], ['#1c1d1b', 'Dark grey']], '')}</div>`;
  const forms = {
    glb: `<p>A .glb opens in Unity, Unreal, Godot, Blender and Three.js. The build is baked in.</p>${chosen}<div class="pair">${pick('what', 'Contains', [['all', 'Model and animations'], ['skeleton', 'Skeleton and animations only']], 'all')}${pick('fps', 'Frames per second', [[24, '24'], [30, '30'], [60, '60']], 30)}</div>`,
    gif: `<p>Drawn from where the camera is now.</p><div class="pair">${clipPick()}${pick('size', 'Height', SIZES, 320)}</div>${look}<div class="pair">${pick('fps', 'Frames per second', [[10, '10'], [15, '15'], [20, '20'], [25, '25']], 20)}${pick('fit', 'Framing', [['1', 'Fit the whole motion'], ['', 'As on screen']], 1)}</div>${check('turn', 'Turn the model round once')}`,
    sheet: `<p>Evenly spaced frames in one .png, with a .json that gives their places and times.</p><div class="pair">${clipPick()}${pick('size', 'Frame height', SIZES, 256)}</div><div class="pair"><label class="field"><span>Frames</span><input type="number" name="frames" min="1" max="120" value="8"></label><label class="field"><span>Columns</span><input type="number" name="columns" min="1" max="60" value="4"></label></div>${look}`,
    data: `<p>One .json per clip: its keys by bone, in degrees. The <code>open-sourcicus</code> package plays it on any body, and it can be opened here again.</p>${chosen}`,
    project: '<p>The model with its build and all clips, in one file. Open it here to carry on.</p>',
  };
  const draw = () => { box.innerHTML = `<div class="ex"><nav><h1 id="export-title">Export</h1>${Object.entries(KINDS).map(([k, [a, b]]) => `<button type="button" data-kind="${k}" aria-current="${k === kind}">${a}<span>${b}</span></button>`).join('')}</nav><form method="dialog">${forms[kind]}<footer><progress hidden max="1" value="0"></progress><button type="button" class="button" data-close>Cancel</button><button class="button main">Save</button></footer></form></div>`; };
  box.onclick = e => { const k = e.target.closest('[data-kind]')?.dataset.kind; if (k) { state.lastKind = kind = k; draw(); } if (e.target.closest('[data-close]') || e.target === box) { stop = true; box.close(); } };
  box.oncancel = () => { stop = true; };
  box.onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target), bar = box.querySelector('progress'), go = box.querySelector('.main'), clips = full.filter(c => f.has(`c${state.clips.indexOf(c)}`)); go.disabled = true; stop = false;
    try {
      if (kind === 'glb') save(state.model.toGlb(clips, { fps: +f.get('fps'), mesh: f.get('what') === 'all' }), `${name}.glb`, 'model/gltf-binary');
      if (kind === 'project') save(JSON.stringify(state.project()), `${name}.project.json`, 'application/json');
      if (kind === 'data') { if (!clips.length) throw new Error('Choose at least one clip with keys.'); for (const c of clips) { save(JSON.stringify(c, null, 1), `${name}_${safe(c.name)}.json`, 'application/json'); await new Promise(r => setTimeout(r, 250)); } }
      if (kind === 'gif' || kind === 'sheet') {
        const clip = state.clips[+f.get('clip')], h = +f.get('size'), w = Math.round(h * +f.get('shape')), fps = +f.get('fps') || 0, n = kind === 'gif' ? Math.min(600, Math.max(1, Math.round(clip.duration * fps))) : Math.min(120, Math.max(1, +f.get('frames') || 8)), times = frameTimes(clip, n), turn = f.has('turn');
        const cols = Math.min(n, Math.max(1, +f.get('columns') || n)), rows = Math.ceil(n / cols); if (kind === 'sheet' && (cols * w > 8192 || rows * h > 8192)) throw new Error('That sheet would be larger than 8192 px, which many engines refuse. Use smaller frames or fewer of them.');
        const fitting = kind === 'sheet' || f.get('fit') ? frameTimes(clip, Math.min(12, n)).map(t => sample(clip, t)) : null, cam = view.camera2({ width: w, height: h, background: f.get('back'), fit: fitting, turn }), frames = []; bar.hidden = false;
        try { for (let i = 0; i < n; i++) { if (stop) return; frames.push(cam.take(sample(clip, times[i]), turn ? i / n : 0)); bar.value = (i + 1) / n * (kind === 'gif' ? .5 : 1); if (i % 2) await rest(); } } finally { cam.end(); }
        if (kind === 'gif') { const bytes = await pack(frames, { fps: n / clip.duration, loop: clip.loop }, p => { bar.value = .5 + p / 2; }); if (stop) return; save(bytes, `${name}_${safe(clip.name)}.gif`, 'image/gif'); }
        else {
          const c = document.createElement('canvas'); c.width = w * cols; c.height = h * rows; const pen = c.getContext('2d'); frames.forEach((p, i) => pen.putImageData(p, i % cols * w, Math.floor(i / cols) * h)); const file = `${name}_${safe(clip.name)}`;
          save(await new Promise(r => c.toBlob(r)), `${file}.png`); await new Promise(r => setTimeout(r, 250)); save(JSON.stringify({ image: `${file}.png`, clip: clip.name, loop: clip.loop, duration: clip.duration, frameWidth: w, frameHeight: h, frames: times.map((t, i) => ({ x: i % cols * w, y: Math.floor(i / cols) * h, t: +t.toFixed(4) })) }, null, 1), `${file}.json`, 'application/json');
        }
      }
      box.close();
    } catch (err) { box.querySelector('.fail')?.remove(); const p = Object.assign(document.createElement('p'), { className: 'fail', textContent: err.message }); p.setAttribute('role', 'alert'); p.style.color = 'var(--orange)'; box.querySelector('footer').before(p); bar.hidden = true; go.disabled = false; }
  };
  draw(); box.showModal();
}
function pack(frames, options, onProgress) {
  return new Promise((done, fail) => { const w = new Worker(new URL('./gif-worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => { if (e.data.progress) onProgress(e.data.progress); else { w.terminate(); done(e.data.bytes); } }; w.onerror = e => { w.terminate(); fail(new Error(e.message || 'The GIF could not be made.')); }; w.postMessage({ frames: frames.map(f => ({ width: f.width, height: f.height, data: f.data })), options }, frames.map(f => f.data.buffer)); });
}
