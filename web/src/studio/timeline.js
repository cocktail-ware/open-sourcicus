// The timeline: a row per group of bones, opening to a row per bone, with the keys as diamonds that can be dragged.
import { allKeys, groups, label } from '../../../src/index.js';

const el = (tag, cls, more = {}) => Object.assign(document.createElement(tag), { className: cls }, more);
const same = (a, b) => Math.abs(a - b) < 1e-3;

export class Timeline extends EventTarget {
  open = new Set(); picked = new Set(); zoom = 1;
  constructor(box) {
    super(); this.box = box; this.lanes = el('div', 'lanes'); box.append(this.lanes);
    box.addEventListener('pointerdown', e => this.#down(e)); box.addEventListener('dblclick', e => { const r = this.#row(e); if (r && !e.target.closest('.name,.k,.ruler')) this.#say('addkey', { ids: r.ids, t: this.#time(e) }); });
    box.addEventListener('wheel', e => { if (!e.ctrlKey && !e.altKey) return; e.preventDefault(); const t = this.#time(e, false), r = box.getBoundingClientRect(); this.zoom = Math.min(20, Math.max(1, this.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); this.draw(); box.scrollLeft = this.names + this.#x(t) - (e.clientX - r.left); }, { passive: false });
    new ResizeObserver(() => this.draw()).observe(box);
  }
  #say(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  set(model, clip) { if (this.clip !== clip) this.picked.clear(); if (this.model !== model) { this.model = model; this.groups = groups(model.ids, model.human); this.home = new Map(this.groups.flatMap(g => g.ids.map(id => [id, g.key]))); } this.clip = clip; const live = new Set(allKeys(clip).map(k => k.key)); for (const k of this.picked) if (!live.has(k)) this.picked.delete(k); this.draw(); }
  get names() { return parseInt(getComputedStyle(this.box).getPropertyValue('--names')); }
  #x(t) { return 14 + t / this.clip.duration * (this.wide - 28); }
  #time(e, snap = true) { const r = this.lanes.getBoundingClientRect(), t = (e.clientX - r.left - this.names - 14) / (this.wide - 28) * this.clip.duration, c = Math.min(this.clip.duration, Math.max(0, t)); return snap ? this.snapped(c, e.altKey) : c; }
  snapped(t, free) { return this.fps && !free ? Math.min(this.clip.duration, Math.round(t * this.fps) / this.fps) : t; }
  #row(e) { const r = e.target.closest('.row'); return r?.data; }

  draw() {
    if (!this.clip || !this.box.clientWidth) return; const { clip } = this, names = this.names; this.wide = (this.box.clientWidth - names) * this.zoom; this.lanes.style.width = `${names + this.wide}px`;
    const rows = [this.#ruler()], keysOf = ids => ids.flatMap(id => ['rotate', 'move'].flatMap(kind => clip.tracks[id]?.[kind] ?? []));
    const row = (text, ids, sub, g) => {
      const keys = keysOf(ids), r = el('div', `row${sub ? ' sub' : ''}${ids.includes(this.selected) && (sub || !this.open.has(g?.key)) ? ' on' : ''}`), name = el('button', 'name', { type: 'button', title: text }), lane = el('div', 'lane'); r.data = { ids, g, sub };
      if (!sub) { name.innerHTML = '<svg><use href="#i-open"/></svg><i></i>'; name.querySelector('i').className = /_l$/.test(g.key) ? 'l' : /_r$/.test(g.key) ? 'r' : ''; name.setAttribute('aria-expanded', this.open.has(g.key)); } name.append(text); r.append(name, lane);
      const times = new Map(); for (const k of keys) { const at = k.t.toFixed(3); if (!times.has(at)) times.set(at, []); times.get(at).push(k); }
      for (const [t, list] of times) { const d = el('div', `k${list.every(k => this.picked.has(k)) ? ' on' : ''}`, { title: `${text}, ${(+t).toFixed(2)} s` }); d.style.left = `${this.#x(+t)}px`; d.keys = list; lane.append(d); } rows.push(r);
    };
    for (const g of this.groups) { const used = g.ids.some(id => clip.tracks[id]); if (!used && !g.ids.includes(this.selected) && !this.open.has(g.key)) continue; row(g.label, g.ids, false, g); if (this.open.has(g.key)) for (const id of g.ids) row(label(id), [id], true, g); }
    this.head = el('div', 'head'); const empty = Object.keys(clip.tracks).length ? [] : [el('p', 'empty', { textContent: 'No keys yet. Turn a joint, or pick a move or a pose on the left.' })]; this.lanes.replaceChildren(...rows, this.head, ...empty); this.at(this.t ?? 0);
  }
  #ruler() {
    const r = el('div', 'row ruler'), lane = el('div', 'lane'), { duration } = this.clip, room = this.wide / duration, step = [.01, .02, .05, .1, .2, .5, 1, 2, 5, 10, 30, 60].find(s => s * room > 11) ?? 120, every = [2, 5, 10, 20, 50].find(n => n * step * room > 64) ?? 100;
    for (let i = 0; i * step <= duration + 1e-6; i++) { const t = el('div', `tick${i % every ? '' : ' big'}`); t.style.left = `${this.#x(i * step)}px`; if (i % every === 0) t.append(el('span', '', { textContent: `${+(i * step).toFixed(2)}` })); lane.append(t); }
    this.top = el('div', 'headtop'); lane.append(this.top); r.append(el('div', 'name', { textContent: 'Seconds' }), lane); return r;
  }
  at(t) { this.t = t; if (!this.head) return; const x = this.#x(t); this.head.style.transform = `translateX(${this.names + x - 1}px)`; this.top.style.transform = `translateX(${x - 1}px)`; }

  #down(e) {
    if (e.button) return; const key = e.target.closest('.k'), name = e.target.closest('button.name'), box = this.box;
    if (name) { const { ids, g, sub } = name.parentElement.data; if (sub) this.#say('pick', ids[0]); else { this.open.has(g.key) ? this.open.delete(g.key) : this.open.add(g.key); this.draw(); } return; }
    if (e.offsetX > box.clientWidth && e.target === box) return;
    const follow = (move, up) => { const ac = new AbortController(), o = { signal: ac.signal }; addEventListener('pointermove', move, o); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, x => { ac.abort(); up?.(x); }, o); };
    if (e.target.closest('.ruler')) { const go = x => this.#say('seek', this.#time(x)); go(e); follow(go); return; }
    if (key) {
      const many = e.shiftKey || e.ctrlKey || e.metaKey, on = key.keys.every(k => this.picked.has(k)); if (many && on) key.keys.forEach(k => this.picked.delete(k)); else { if (!on && !many) this.picked.clear(); key.keys.forEach(k => this.picked.add(k)); }
      const from = e.clientX, start = new Map([...this.picked].map(k => [k, k.t])), base = key.keys[0].t, lo = Math.min(...start.values()), hi = Math.max(...start.values()); let moved = false; this.draw(); this.#say('picked'); if (!this.picked.size) return;
      follow(x => { const raw = (x.clientX - from) / (this.wide - 28) * this.clip.duration; if (!moved && Math.abs(x.clientX - from) < 4) return; if (!moved) { moved = true; this.#say('begin'); } let d = this.snapped(Math.max(0, base + raw), x.altKey) - base; d = Math.max(-lo, Math.min(this.clip.duration - hi, d)); for (const [k, t] of start) k.t = +(t + d).toFixed(4); this.draw(); this.#say('change'); },
        () => { if (!moved) { this.#say('seek', base); return; }
          for (const tr of Object.values(this.clip.tracks)) for (const kind of ['rotate', 'move']) if (tr[kind]) { tr[kind] = tr[kind].filter(k => start.has(k) || !tr[kind].some(o => start.has(o) && same(o.t, k.t))); tr[kind].sort((a, b) => a.t - b.t); } this.draw(); this.#say('end'); });
      return;
    }
    if (!e.target.closest('.lane')) { if (this.picked.size) { this.picked.clear(); this.draw(); this.#say('picked'); } if (!e.target.closest('.tracks')) return; }
    const r = this.lanes.getBoundingClientRect(), x0 = e.clientX - r.left, y0 = e.clientY - r.top, rect = el('div', 'box'), keep = e.shiftKey ? new Set(this.picked) : new Set(); let big = false;
    follow(x => { const q = this.lanes.getBoundingClientRect(), x1 = x.clientX - q.left, y1 = x.clientY - q.top; if (!big && Math.hypot(x1 - x0, y1 - y0) < 5) return; big = true; if (!rect.isConnected) this.lanes.append(rect); const [a, b, c, d] = [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)]; Object.assign(rect.style, { left: `${a}px`, top: `${b}px`, width: `${c}px`, height: `${d}px` });
      this.picked = new Set(keep); const s = rect.getBoundingClientRect(); for (const k of this.lanes.querySelectorAll('.k')) { const m = k.getBoundingClientRect(), cx = m.left + m.width / 2, cy = m.top + m.height / 2; if (cx >= s.left && cx <= s.right && cy >= s.top && cy <= s.bottom) k.keys.forEach(y => this.picked.add(y)); } for (const k of this.lanes.querySelectorAll('.k')) k.classList.toggle('on', k.keys.every(y => this.picked.has(y))); },
      x => { rect.remove(); if (!big) { this.picked.clear(); this.draw(); this.#say('seek', this.#time(x)); } this.#say('picked'); });
  }
  select(id) { this.selected = id; this.draw(); }
}
