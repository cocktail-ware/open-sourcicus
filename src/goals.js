// Poses a person by saying where the feet and hands are, instead of turning each joint. One description then fits every body.
//
// Lengths are shares of the body's own leg (hip to ankle) or arm (shoulder to wrist). Directions are [out, forward, up];
// out points away from the middle of the body on that side. Angles are degrees: yaw + turns left, pitch + leans forward
// (a foot: toes down), roll + leans left. See docs/goals.md for every setting.
import { X, Y, Z, add, clamp, cross, dist, dot, len, mul, off, qI, qangle, qbetween, qcarry, qall, qinv, qmul, qrot, qturn, qtwist, sub, unit } from './math.js';
import { palmOf } from './joints.js';
import { FINGERS, SIDES } from './names.js';

const LONGEST = .995;       // a leg or arm never opens further than this share of its length
const WRIST = 32;           // degrees a hand holding something bends; past that it tilts in the grip
const euler = (yaw = 0, pitch = 0, roll = 0) => qall(qturn(Y, yaw), qturn(X, pitch), qturn(Z, -roll));
const way = (v, k) => [k * v[0], v[2], v[1]];

/** The middle joint of a two-bone limb, bent towards pole, and the end it really reaches. */
export function twoBones(root, goal, l1, l2, pole) {
  const d = sub(goal, root), a = unit(d), far = clamp(len(d), Math.abs(l1 - l2) * 1.02 + 1e-6, (l1 + l2) * LONGEST);
  const x = (l1 * l1 - l2 * l2 + far * far) / (2 * far), side = unit(off(pole, a));
  return [add(add(root, mul(a, x)), mul(side, Math.sqrt(Math.max(l1 * l1 - x * x, 0)))), add(root, mul(a, far))];
}

const STAND = {
  pelvis: [0, 0, -.02], pelvis_turn: [0, 0, 0], spine: [0, 0, 0], head: [0, 0, 0],
  foot_l: { out: 1, fwd: 0, yaw: 6 }, foot_r: { out: 1, fwd: 0, yaw: 6 },
  arm_l: { hand: [.2, .06, -.94], elbow: [.5, -1, 0], twist: -20 }, arm_r: { hand: [.2, .06, -.94], elbow: [.5, -1, 0], twist: -20 },
};

/**
 * @param {import('./model.js').Model} model a model with a person's bones
 * @param {object} goals anything left out is as in a relaxed stand
 * @returns {import('./model.js').Pose & {miss: number}} miss: how far a planted foot or hand is from its goal, in model units
 */
export function solveGoals(model, goals = {}) {
  if (!model.human) throw new Error(`Goals need a body with a person's bones; "${model.name}" does not have them. Key its bones directly instead.`);
  const p = { ...STAND, ...goals }; for (const k of ['foot_l', 'foot_r', 'arm_l', 'arm_r']) p[k] = { ...STAND[k], ...goals[k] };
  // work on the body standing in the reference stance, so level arms or hanging ones come out the same
  const zero = { rotate: Object.fromEntries(model.ids.map(id => [id, [0, 0, 0]])) }, h = model.solve(zero).at, B = model.bones;
  const leg = model.unit, arm = dist(h.upperarm_l, h.lowerarm_l) + dist(h.lowerarm_l, h.hand_l), ankle = h.foot_l[1], hip = Math.abs(h.thigh_l[0]);
  const foreward = h.ball_l ? sub(h.ball_l, h.foot_l) : [0, 0, .17 * leg], heel = [0, -ankle, -.3 * Math.hypot(foreward[0], foreward[2])];
  const T = {}, P = {}, D = {}; let miss = 0;
  const place = n => {
    if (!B[n]) return; const q = B[n].parent; T[n] ??= qI;
    if (q) { P[n] = add(P[q], qrot(D[q], sub(h[n], h[q]))); D[n] = qmul(D[q], T[n]); } else { P[n] = [...h[n]]; D[n] = T[n]; }
  };
  const above = []; for (let q = B.pelvis.parent; q; q = B[q].parent) above.unshift(q);
  above.forEach(place);
  const setWorld = (n, r) => { if (!B[n]) return; T[n] = qmul(qinv(D[B[n].parent] ?? qI), r); place(n); };
  const between = (a, b) => { const list = []; for (let q = B[b].parent; q && q !== a; q = B[q].parent) list.unshift(q); return list; };

  T.pelvis = euler(...p.pelvis_turn); place('pelvis');
  P.pelvis = add(h.pelvis, mul([p.pelvis[0], p.pelvis[2], p.pelvis[1]], leg));
  // feet first: the hips come down until both legs reach
  const feet = {};
  for (const s of SIDES) {
    const k = s === 'l' ? 1 : -1, f = p['foot_' + s], yaw = qturn(Y, k * (f.yaw ?? 0)), pitch = f.pitch ?? 0, r = qmul(yaw, qturn(X, pitch));
    const spot = [k * f.out * hip, ankle + (f.up ?? 0) * leg, f.fwd * leg], ball = h['ball_' + s] ? sub(h['ball_' + s], h['foot_' + s]) : foreward, pivot = pitch > 0 ? [ball[0], -ankle, ball[2]] : heel;
    feet[s] = { goal: sub(add(spot, qrot(yaw, pivot)), qrot(r, pivot)), r, yaw };
  }
  for (let i = 0; i < 12 && !p.settle; i++) {
    let drop = 0;
    for (const s of SIDES) {
      const d = sub(feet[s].goal, add(P.pelvis, qrot(D.pelvis, sub(h['thigh_' + s], h.pelvis))));
      drop = Math.max(drop, -d[1] - Math.sqrt(Math.max((leg * LONGEST) ** 2 - d[0] ** 2 - d[2] ** 2, 0)));
    }
    if (drop < 1e-6) break; P.pelvis[1] -= drop;
  }
  for (const s of SIDES) {
    const k = s === 'l' ? 1 : -1, [thigh, calf, foot, ball] = ['thigh_', 'calf_', 'foot_', 'ball_'].map(n => n + s), f = p[foot], { goal, r, yaw } = feet[s];
    between('pelvis', thigh).forEach(place); place(thigh);
    const kneeWay = f.knee ? way(f.knee, k) : qrot(yaw, qrot(qturn(Y, k * (p.knees_out ?? 0)), Z));
    const [knee, end] = twoBones(P[thigh], goal, dist(h[calf], h[thigh]), dist(h[foot], h[calf]), kneeWay); miss = Math.max(miss, dist(end, goal));
    const hinge = cross(f.knee ? sub(P[thigh], end) : Y, kneeWay);
    setWorld(thigh, qcarry(sub(knee, P[thigh]), hinge, sub(h[calf], h[thigh]), X)); between(thigh, calf).forEach(place); place(calf);
    setWorld(calf, qcarry(sub(end, knee), hinge, sub(h[foot], h[calf]), X)); between(calf, foot).forEach(place); place(foot); setWorld(foot, r);
    if (B[ball]) { T[ball] = qturn(X, f.toes ?? -Math.max(0, f.pitch ?? 0) * .9); place(ball); }
  }

  const back = ['spine_01', 'spine_02', 'spine_03'].filter(n => B[n]), chest = back.at(-1) ?? 'pelvis';
  for (const n of back) { between(B[n].parent && n === back[0] ? 'pelvis' : back[back.indexOf(n) - 1], n).forEach(place); T[n] = euler(...p.spine.map(x => x / back.length)); place(n); }
  // the head is given in the world: it keeps looking where the body goes
  const look = qmul(euler(...p.head), qturn(Y, p.head_twist ?? 0)), rel = qmul(qinv(D[chest]), look), ang = qangle(rel, qI), sign = rel[3] < 0 ? -1 : 1;
  const neck = between(chest, 'head'); if (neck.length) T[neck[0]] = ang > .01 ? qturn(mul(rel, sign), ang / 2) : qI;
  neck.forEach(place); setWorld('head', look);

  const shoulders = SIDES.map(s => { between(chest, 'upperarm_' + s).forEach(place); place('upperarm_' + s); return P['upperarm_' + s]; }), middle = mul(add(...shoulders), .5);
  SIDES.forEach((s, n) => {
    const k = s === 'l' ? 1 : -1, a = p['arm_' + s], [clav, upper, lower, hand] = ['clavicle_', 'upperarm_', 'lowerarm_', 'hand_'].map(b => b + s);
    const base = a.world ? qI : a.with_chest !== false ? D[chest] : qturn(Y, p.pelvis_turn[0]), front = qrot(D[chest], Z), { knuckle, across, palm } = palmOf(h, s);
    let reach = qrot(base, way(a.hand, k)); void n;
    const lowest = y => { reach[1] = Math.max(reach[1], (y - P[upper][1]) / arm); };
    if ('hands_up' in p) lowest(p.hands_up * leg); if (p.settle) lowest(.0625 * leg);
    const held = a.plant || a.aim, lift = (r) => { if (B[clav]) { T[clav] = r; between(chest, upper).forEach(place); place(upper); } };
    let spot;
    if (held) {                                                  // a fist with its place on the ground, like a foot, or a hand with its place before the chest (arm lengths)
      spot = a.plant ? [k * a.plant[0] * hip, 1.2 * len(knuckle) + a.plant[2] * leg, a.plant[1] * leg] : add(middle, mul([a.aim[0], a.aim[2], a.aim[1]], arm));
      for (let i = 0; i < 6; i++) { reach = mul(sub(spot, P[upper]), 1 / arm); lift(qturn(Y, -k * dot(reach, front) * 16)); }
      reach = mul(sub(spot, P[upper]), 1 / arm);
    } else lift(qmul(qturn(Y, -k * dot(reach, front) * 16), qturn(Z, k * Math.max(0, reach[1] + .15) * 22)));
    const [elbow, end] = twoBones(P[upper], add(P[upper], mul(reach, arm)), dist(h[lower], h[upper]), dist(h[hand], h[lower]), qrot(base, way(a.elbow, k)));
    if (a.plant) miss = Math.max(miss, dist(end, spot));
    const u0 = sub(h[lower], h[upper]), f0 = sub(h[hand], h[lower]), hinge = qrot(B[lower].axes, X), own = cross(unit(u0), unit(f0)), n0 = len(own) > .1 ? own : hinge;
    const bent = cross(unit(sub(elbow, P[upper])), unit(sub(end, elbow))), nn = len(bent) > 1e-3 ? bent : cross(sub(elbow, P[upper]), Z);
    setWorld(upper, qcarry(sub(elbow, P[upper]), nn, u0, n0)); between(upper, lower).forEach(place); place(lower);
    let low = qcarry(sub(end, elbow), nn, f0, n0), r, grip = null;
    if (a.plant) { const tip = (a.tip ?? 0) * Math.PI / 180; r = qcarry([0, -Math.cos(tip), -Math.sin(tip)], way([-.5, -1, 0], k), knuckle, palm); }
    else if (a.blade) {                                          // the palm faces inwards, so the hand can't roll as the blade swings
      r = qcarry(qrot(base, way(a.blade, k)), qrot(base, way(a.palm ?? [-1, 0, 0], k)), across, palm); grip = r;
      const kw = qrot(r, unit(knuckle)), fw = unit(sub(end, elbow)), over = Math.acos(clamp(dot(kw, fw), -1, 1)) * 180 / Math.PI - WRIST;
      if (over > 0) r = qmul(qturn(cross(kw, fw), over), r);
    } else r = qall(low, qturn(f0, k * (a.twist ?? 0)), qturn(n0, a.wrist ?? 0));
    low = qmul(low, qturn(f0, qtwist(qmul(qinv(low), r), unit(f0)) / 2));      // the forearm takes half of the hand's twist, as the two bones in it do
    setWorld(lower, low); between(lower, hand).forEach(place); place(hand); setWorld(hand, r);
    const fist = a.fist, g = fist ? 1.05 : a.grip ?? .3, j = (f, i) => h[`${f}_0${i}_${s}`];
    const onto = (u, v) => qbetween(u, v), along = j('middle', 3) && j('middle', 1) ? sub(j('middle', 3), j('middle', 1)) : knuckle, inward = mul(across, -1);
    for (const f of FINGERS.slice(1)) {
      const close = fist && j(f, 3) ? onto(sub(j(f, 3), j(f, 1)), along) : qI;
      [55, 75, 45].forEach((d, i) => { const b = `${f}_0${i + 1}_${s}`; if (!B[b]) return; T[b] = qmul(fist ? qturn(cross(along, add(palm, mul(inward, f === 'index' ? .5 : .1))), d * g) : qturn(across, -k * d * g), i ? qI : close); });
    }
    if (j('thumb', 3)) {
      const thumb = sub(j('thumb', 3), j('thumb', 1)), fold = cross(thumb, palm);
      [20, 25, 35].forEach((d, i) => { T[`thumb_0${i + 1}_${s}`] = fist ? i ? qturn(cross(along, inward), 35) : onto(thumb, add(add(mul(unit(along), .9), mul(inward, .25)), mul(palm, .75))) : qturn(fold, d * g); });
    }
    const weapon = 'weapon_' + s; if (B[weapon]) { place(weapon); if (grip) setWorld(weapon, grip); }
  });

  // T is worked out from the reference stance; the model's own axes turn it into angles
  const pose = { rotate: {}, move: { pelvis: mul(qrot(qinv(D[B.pelvis.parent] ?? qI), sub(P.pelvis, h.pelvis)), 1 / leg) }, miss };
  for (const id of Object.keys(T)) { const b = B[id]; pose.rotate[id] = model.anglesOf(id, qall(qinv(B[b.parent]?.lean ?? qI), T[id], b.lean)); }
  return pose;
}

/** The lowest points of a foot in a solved pose: heel and ball. */
export function soles(model, pose) {
  const { at, turn } = model.solve(pose), h = model.head;
  return Object.fromEntries(SIDES.map(s => {
    const a = h['foot_' + s], ball = h['ball_' + s] ?? add(a, [0, 0, .17 * model.unit]), f = sub(ball, a), from = v => add(at['foot_' + s], qrot(turn['foot_' + s], v));
    return [s, { heel: from([0, -a[1], -.3 * Math.hypot(f[0], f[2])]), ball: from([f[0], -a[1], f[2]]) }];
  }));
}

/** Moves one hand or foot to a point (body axes, model units) by bending its limb; the end keeps the way it faces, or takes `face`. */
export function reach(model, pose, id, goal, { pole, face } = {}) {
  const m = /^(hand|foot)_([lr])$/.exec(id); if (!m) throw new Error('Only hands and feet can reach.');
  const [a, b] = m[1] === 'hand' ? ['upperarm_' + m[2], 'lowerarm_' + m[2]] : ['thigh_' + m[2], 'calf_' + m[2]], { at, turn } = model.solve(pose), h = model.head;
  const line = unit(sub(at[id], at[a])), now = off(sub(at[b], at[a]), line), bent = len(now) > .02 * dist(at[a], at[b]);
  const way = pole ?? (bent ? now : m[1] === 'foot' ? qrot(turn[a], Z) : qrot(turn[a], [0, 0, -1]));
  const [mid, end] = twoBones(at[a], goal, dist(h[a], h[b]), dist(h[b], h[id]), way), out = { rotate: { ...pose.rotate }, move: { ...pose.move } };
  const turnA = qmul(qbetween(sub(at[b], at[a]), sub(mid, at[a])), turn[a]), D = { ...turn, [a]: turnA };
  const set = (n, r) => { const up = model.bones[n].parent; out.rotate[n] = model.anglesOf(n, qmul(qinv(D[up] ?? qI), r), model.angles(pose, n)); D[n] = r; };
  const carry = (from, to) => { for (let q = model.bones[to].parent, list = []; q; q = model.bones[q].parent) { if (q === from) { list.reverse().forEach(x => { D[x] = qmul(D[model.bones[x].parent], qmul(qinv(turn[model.bones[x].parent]), turn[x])); }); break; } list.push(q); } };
  set(a, turnA); carry(a, b);
  const fore = qrot(qmul(turnA, qmul(qinv(turn[a]), turn[b])), sub(h[id], h[b])); set(b, qmul(qbetween(fore, sub(end, mid)), qmul(turnA, qmul(qinv(turn[a]), turn[b])))); carry(b, id);
  set(id, face ?? turn[id]); return out;
}
