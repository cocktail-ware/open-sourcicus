// Ready-made moves and poses. They are written as goals (where feet and hands go), so they fit every body.
import { fromAngles, qangle } from './math.js';
import { newClip, setKey } from './clip.js';
import { solveGoals } from './goals.js';

const ease = x => x * x * (3 - 2 * x), wave = (t, peak = 0) => Math.cos(2 * Math.PI * (t - peak)), rad = Math.PI / 180;

// --- walking: both legs run the same motion, half a cycle apart, so neither can limp or drag
const STRIDE = 1.3, STANCE = .6, REACH = .35;      // two steps in leg lengths; share of the cycle a foot is down; how far ahead of the hip the heel lands

/** Smooth through [time, value] pairs. */
function curve(t, keys) {
  let i = 0; while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
  const [a, b] = [keys[i], keys[i + 1]]; return a[1] + (b[1] - a[1]) * ease((t - a[0]) / (b[0] - a[0]));
}
/** One foot at its own time t: the heel lands at 0, the toes leave at the end of the stance, then it swings forward. */
function step(t) {
  t = ((t % 1) + 1) % 1;
  if (t <= STANCE) return { fwd: REACH - STRIDE * t, up: 0, pitch: curve(t, [[0, -20], [.1, 0], [.38, 0], [.5, 16], [STANCE, 46]]) };
  const k = (t - STANCE) / (1 - STANCE), a = REACH - STRIDE * STANCE, q = k ** .72, v = -.35 * STRIDE * (1 - STANCE);      // quick off the ground, already moving back a little as it lands
  return { fwd: a + (REACH - a) * (3 * q * q - 2 * q ** 3) + v * (q ** 3 - q * q), up: .12 * Math.sin(Math.PI * k ** .8) ** 1.3, pitch: curve(k, [[0, 46], [.4, 22], [.85, -20], [1, -20]]) };
}
const swinging = (swing, bend, out = .17) => { const a = swing * rad, b = (swing + bend) * rad; return [out, .52 * Math.sin(a) + .48 * Math.sin(b), -.52 * Math.cos(a) - .48 * Math.cos(b)]; };

function walk(t) {
  // the hips ride over the feet: tucked under, a little more at each push-off, when they also run ahead. Behind the feet or tipped forward, a walk looks like sitting down
  const push = wave(2 * t, .1);
  const p = { pelvis: [.035 * wave(t, .3), .012 * wave(2 * t, .25), -.014 + .012 * wave(2 * t, .6)], pelvis_turn: [-7 * wave(t), -6 - 2 * push, 3 * wave(t, .22)], spine: [15 * wave(t, .02), 9.5 + 2 * push, -3 * wave(t, .22)], head: [0, 3, 0] };
  for (const [s, at] of [['l', t], ['r', t + .5]]) {
    p['foot_' + s] = { out: .85, yaw: 7, ...step(at) };
    p['arm_' + s] = { hand: swinging(-4 - 29 * wave(at, .03), 30 - 13 * wave(at, .06)), elbow: [.35, -1, 0], grip: .45, twist: -20 };      // the arm goes with the other leg
  }
  return p;
}

// --- running: each foot is down for a third of the cycle, and both are in the air twice
const RUN = { stride: 2.5, stance: .32, reach: .23 };
function runStep(t) {
  t = ((t % 1) + 1) % 1; const { stride, stance, reach } = RUN;
  if (t <= stance) return { fwd: reach - stride * t, up: 0, pitch: curve(t, [[0, -6], [.05, 0], [.16, 4], [stance, 58]]) };
  const k = (t - stance) / (1 - stance), a = reach - stride * stance;
  return { fwd: curve(k, [[0, a], [.16, a - .10], [.72, reach + .20], [1, reach]]), up: curve(k, [[0, 0], [.34, .46], [.72, .20], [1, 0]]), pitch: curve(k, [[0, 58], [.34, 78], [.74, -8], [1, -6]]) };
}
function run(t) {
  const p = { pelvis: [.02 * wave(t, .2), 0, -.05 + .042 * wave(2 * t, .84)], pelvis_turn: [-10 * wave(t), 0, 2 * wave(t, .18)], spine: [22 * wave(t, .02), 14, -2 * wave(t, .18)], head: [0, 4, 0], knees_out: 2 };
  for (const [s, at] of [['l', t], ['r', t + .5]]) {
    p['foot_' + s] = { out: .7, yaw: 4, ...runStep(at) };
    p['arm_' + s] = { hand: swinging(-12 - 44 * wave(at, .02), 92 - 12 * wave(at, .1), .10), elbow: [.4, -1, 0], grip: .7, twist: -10 };
  }
  return p;
}

// --- standing
function idle(t) {
  const b = wave(t, .25), late = wave(t, .38), hang = { elbow: [.6, -1, 0], grip: .45, twist: -20 };      // the chest rises and the shoulders and hands follow a little later
  return { pelvis: [.02 * wave(t, .5), 0, -.018 + .006 * b], pelvis_turn: [-10, -5, 0], spine: [-6, 8 - 2.5 * b, 0], head: [4, 4 - 2 * late, 0], knees_out: 4,
    foot_l: { out: 1.05, fwd: .13, yaw: 8 }, foot_r: { out: 1.15, fwd: -.15, yaw: 26 },
    arm_l: { hand: [.24 + .02 * late, .16, -.93 + .025 * late], ...hang }, arm_r: { hand: [.24 + .02 * late, .12, -.93 + .025 * late], ...hang } };
}
function greet(t) {                                // the right hand goes up, waves three times and comes down
  const p = idle(t), up = curve(t, [[0, 0], [.2, 1], [.8, 1], [1, 0]]), sway = Math.sin((t - .2) / .6 * 6 * Math.PI) * (t > .2 && t < .8 ? 1 : 0), low = p.arm_r;
  const mixed = (a, b) => a.map((x, i) => x + (b[i] - x) * up), arc = Math.sin(Math.PI * up) * .3;
  p.arm_r = { hand: mixed(low.hand, [.50 + .13 * sway, .22, .50]).map((x, i) => x + (i < 2 ? arc * [1, .5][i] : 0)), elbow: mixed([.6, -1, 0], [.7, -.2, -1]), grip: .45 - .4 * up, twist: -20 - 50 * up, wrist: 0 };
  p.head = [4 - 10 * up, 2, 5 * up]; p.spine = [-6 - 4 * up, 2, 4 * up]; return p;
}

// --- jumping: sinks, pushes off, tucks, and lands softly
const both = (fwd, up, pitch, more = {}) => ({ foot_l: { out: 1, yaw: 8, fwd, up, pitch, ...more }, foot_r: { out: 1, yaw: 8, fwd: fwd - .04, up, pitch, ...more } });
const arms = (hand, elbow = [.5, -1, 0], grip = .5) => ({ arm_l: { hand, elbow, grip, twist: -20 }, arm_r: { hand, elbow, grip, twist: -20 } });
const JUMP = [
  [0, { pelvis: [0, 0, -.03], ...both(0, 0, 0), ...arms([.2, .1, -.93]) }],
  [.24, { pelvis: [0, -.13, -.34], pelvis_turn: [0, 32, 0], spine: [0, 14, 0], head: [0, 6, 0], ...both(0, 0, 6), ...arms([.25, -.62, -.60]) }],
  [.40, { pelvis: [0, .02, .10], pelvis_turn: [0, 4, 0], spine: [0, -6, 0], head: [0, -8, 0], ...both(-.02, .02, 62), ...arms([.28, .62, .62], [.8, .1, -.6], .3) }],
  [.56, { pelvis: [0, .02, .50], pelvis_turn: [0, 8, 0], spine: [0, 4, 0], head: [0, 0, 0], ...both(.04, .62, 34), ...arms([.40, .60, .40], [.8, -.1, -.6], .3) }],
  [.72, { pelvis: [0, .0, .16], pelvis_turn: [0, 8, 0], spine: [0, 4, 0], head: [0, 8, 0], ...both(.06, .14, 20), ...arms([.55, .40, -.10], [.7, -.5, -.3], .3) }],
  [.82, { pelvis: [0, -.04, -.12], pelvis_turn: [0, 16, 0], spine: [0, 8, 0], head: [0, 8, 0], ...both(.04, 0, 0), ...arms([.50, .40, -.45], [.7, -.7, -.1], .4) }],
  [.94, { pelvis: [0, -.11, -.30], pelvis_turn: [0, 28, 0], spine: [0, 14, 0], head: [0, 6, 0], ...both(.04, 0, 0), ...arms([.34, .30, -.78]) }],
  [1.25, { pelvis: [0, 0, -.03], pelvis_turn: [0, 0, 0], spine: [0, 0, 0], head: [0, 0, 0], ...both(0, 0, 0), ...arms([.2, .1, -.93]) }],
].map(([t, goals]) => ({ t, goals }));

// --- attacks: they wind up slowly, strike in one key and overshoot, which is what gives weight
const SET_BACK = .08;
/** Left foot in front. front/back: [forward, up, pitch, yaw]; arms: [hand, elbow, grip, blade, palm]. */
function fight(pelvis, turned, spine, front, back, right, left, head = [0, 4, 0]) {
  const foot = (f, out) => ({ fwd: f[0] - SET_BACK, up: f[1], pitch: f[2], yaw: f[3], out }), arm = ([hand, elbow, grip, blade, palm]) => ({ hand, elbow, grip, ...(blade && { blade, palm: palm ?? [-1, 0, 0] }), with_chest: false });
  return { pelvis: [pelvis[0], pelvis[1] - SET_BACK, pelvis[2]], pelvis_turn: turned, spine, head, knees_out: 6, foot_l: foot(front, 1), foot_r: foot(back, 1.25), arm_r: arm(right), arm_l: arm(left) };
}
const EDGE = [-.93, 0, .36];                       // how the palm faces when the blade cuts down and across
const SLASH = [ // the elbow does the work: it folds with the blade pointing back, then opens on the way down
    // guard
    fight([0, .0, -.10], [-16, 4, 0], [0, 6, 0], [.30, 0, 0, 5], [-.36, 0, 8, 30],
          [[.05, .52, -.48], [.5, -.6, -.8], 1, [0, .55, .85]], [[.05, .60, -.30], [.7, -.3, -.8], .5]),
    // the elbow comes up and folds
    fight([0, -.07, -.10], [-24, 1, 0], [-8, 0, 0], [.30, 0, -6, 5], [-.36, 0, 0, 38],
          [[.22, .24, .16], [.8, .4, -.5], 1, [.05, -.35, .94]], [[.0, .72, -.15], [.7, -.3, -.8], .5]),
    // fully folded: the hand by the ear, the blade behind at a right angle to the forearm
    fight([0, -.13, -.12], [-30, -2, 0], [-14, -6, 0], [.32, .03, -14, 5], [-.36, 0, 0, 44],
          [[.20, .02, .33], [.7, .75, -.05], 1, [.10, -.93, -.25]], [[-.05, .82, -.05], [.7, -.3, -.8], .5]),
    // steps in, the elbow leads and the arm is still bent
    fight([0, .08, -.13], [-8, 8, 0], [-6, 4, 0], [.52, 0, -10, 3], [-.36, 0, 26, 30],
          [[.32, .40, .36], [.8, .4, -.4], 1, [.10, -.60, .80]], [[.15, .45, -.30], [.6, -.8, -.4], .5]),
    // opens: the blade comes down on the collarbone
    fight([0, .20, -.17], [10, 14, 0], [8, 10, 0], [.54, 0, 0, 3], [-.36, 0, 40, 20],
          [[.12, .80, .12], [.7, -.1, -.7], 1, [-.12, .82, .55], EDGE], [[.35, .05, -.55], [.5, -1, .1], .6]),
    // straight, cutting across to the far ribs
    fight([0, .23, -.22], [16, 20, 0], [12, 18, 0], [.54, 0, 0, 3], [-.36, 0, 50, 15],
          [[-.10, .86, -.42], [.7, -.4, -.5], 1, [-.22, .90, -.36], EDGE], [[.42, -.25, -.50], [.5, -1, .3], .6]),
    // down past the far hip
    fight([0, .19, -.22], [20, 20, 0], [14, 22, 0], [.52, 0, 0, 3], [-.36, 0, 44, 18],
          [[-.28, .62, -.64], [.8, -.4, -.1], 1, [-.42, .66, -.62], EDGE], [[.40, -.20, -.50], [.5, -1, .2], .6]),
    // back to guard
    fight([0, .06, -.14], [-2, 9, 0], [8, 11, 0], [.36, .02, -4, 5], [-.36, 0, 18, 28],
          [[-.14, .52, -.52], [.7, -.4, -.5], 1, [-.25, .75, .60]], [[.16, .40, -.45], [.7, -.6, -.6], .5]),
]; 

const SWIPE = [ // crouched, hands ready
    fight([0, .0, -.17], [-20, 10, 0], [2, 16, 0], [.32, 0, 0, 5], [-.38, 0, 10, 35],
          [[.28, .50, -.38], [1, -.5, -.2], .45], [[.22, .66, -.22], [1, -.4, -.3], .45]),
    // sinks and coils
    fight([0, -.10, -.25], [-42, 8, 0], [-18, 14, 0], [.32, 0, 0, 5], [-.38, 0, 0, 48],
          [[.55, -.22, .05], [.6, -1, .3], .55], [[-.05, .72, -.12], [1, -.3, -.4], .45]),
    // fully coiled
    fight([0, -.16, -.27], [-52, 4, 0], [-32, 8, 0], [.32, .02, -10, 5], [-.38, 0, 0, 54],
          [[.62, -.20, .55], [.8, -1, .2], .60], [[-.10, .85, .0], [1, -.3, -.4], .45]),
    // bursts forward, elbow first
    fight([0, .16, -.17], [8, 16, 0], [-10, 8, 0], [.62, .03, -14, 3], [-.38, 0, 34, 28],
          [[.52, .22, .52], [1, .3, .5], .45], [[.35, .30, -.30], [.8, -.8, .0], .5]),
    // the claw lands
    fight([0, .33, -.23], [36, 22, 0], [26, 16, 0], [.66, 0, 0, 3], [-.38, 0, 52, 14],
          [[-.05, .97, .06], [1, .1, .1], .25], [[.55, -.45, -.25], [.6, -1, .4], .55], [0, 0, 0]),
    // tears down and across
    fight([0, .34, -.30], [48, 28, 0], [36, 26, 0], [.66, 0, 0, 3], [-.38, 0, 58, 10],
          [[-.66, .38, -.60], [.7, .7, .1], .60], [[.62, -.62, .08], [.6, -1, .4], .55], [6, 6, 0]),
    // drags itself back
    fight([0, .16, -.26], [18, 20, 0], [16, 22, 0], [.52, .03, -6, 4], [-.38, 0, 34, 22],
          [[-.20, .55, -.55], [1, .0, -.1], .50], [[.45, .0, -.45], [.7, -1, .1], .5]),
    // settles low
    fight([0, .04, -.19], [-10, 13, 0], [6, 18, 0], [.34, .02, -4, 5], [-.38, 0, 16, 32],
          [[.15, .52, -.45], [1, -.4, -.2], .45], [[.28, .50, -.32], [1, -.6, -.2], .45]),
]; 

const PUSH = [[-1, 0, .25], [0, 1, .1]], LOW = [[-.7, .3, .5], [-.3, .9, -.2]], FACING = [[0, .75, .6], [-1, 0, 0]];      // how an open hand is held: thumb side, palm
const spell = (pelvis, turned, spine, front, back, right, left, head = [0, 2, 0]) => { const arm = a => [...a.slice(0, 3), ...a[3]]; return fight(pelvis, turned, spine, front, back, arm(right), arm(left), head); };

const CAST = [ // upright: the hands gather, the body winds up, and the right palm throws it forward in the fifth frame
    // ready, hands open before the belly
    spell([0, .0, -.05], [-12, 3, 0], [0, 4, 0], [.24, 0, 0, 6], [-.26, 0, 0, 30],
          [[.02, .50, -.42], [.7, -.7, -.5], .3, FACING], [[.06, .56, -.34], [.7, -.6, -.5], .3, FACING]),
    // the hands gather before the chest, weight goes back
    spell([0, -.05, -.06], [-22, 0, 0], [-8, 0, 0], [.24, 0, -4, 6], [-.28, 0, 0, 34],
          [[.02, .42, -.12], [.8, -.6, -.3], .35, FACING], [[-.12, .56, -.14], [.8, -.4, -.4], .35, FACING]),
    // wound up: the right hand drawn back to the shoulder, the left before it
    spell([0, -.10, -.08], [-34, -3, 0], [-20, -5, 0], [.26, .02, -10, 6], [-.28, 0, 0, 40],
          [[.32, .06, .02], [.8, -.8, -.2], .4, PUSH], [[-.16, .66, -.08], [.8, -.3, -.5], .3, PUSH]),
    // steps in, the shoulder follows, the elbow still bent
    spell([0, .06, -.08], [-10, 5, 0], [-6, 4, 0], [.42, 0, -8, 5], [-.30, 0, 18, 30],
          [[.20, .44, .02], [.8, -.5, -.5], .25, PUSH], [[.10, .52, -.22], [.8, -.6, -.4], .35, PUSH]),
    // throws it: the arm straight, the palm out
    spell([0, .15, -.10], [12, 9, 0], [14, 7, 0], [.44, 0, 0, 4], [-.30, 0, 32, 22],
          [[.02, .97, .10], [.6, -.3, -.8], .08, PUSH], [[.30, .12, -.38], [.7, -1, .1], .4, LOW], [0, 0, 0]),
    // holds it, leaning after it
    spell([0, .18, -.12], [16, 11, 0], [18, 9, 0], [.44, 0, 0, 4], [-.30, 0, 38, 20],
          [[-.02, .96, .04], [.6, -.3, -.8], .02, PUSH], [[.42, -.10, -.55], [.6, -1, .1], .3, LOW], [0, 0, 0]),
    // the arm sinks
    spell([0, .11, -.09], [8, 8, 0], [10, 9, 0], [.40, 0, 0, 5], [-.30, 0, 24, 24],
          [[-.02, .78, -.24], [.7, -.6, -.6], .25, LOW], [[.30, .14, -.60], [.7, -1, 0], .35, LOW]),
    // and comes back
    spell([0, .03, -.06], [-6, 5, 0], [4, 6, 0], [.28, .02, -4, 6], [-.28, 0, 8, 28],
          [[.0, .58, -.44], [.7, -.7, -.5], .3, FACING], [[.14, .42, -.48], [.7, -.8, -.3], .35, FACING]),
]; 

// --- falling
function fall(pelvis, pelvis_turn, spine, head, foot_l, foot_r, left, right, { settle = true, twist = 0 } = {}) {
  const arm = ([hand, elbow, grip, blade, palm]) => ({ hand, elbow, grip, ...(blade && { blade, palm: palm ?? [-1, 0, 0] }), with_chest: false });
  return { pelvis, pelvis_turn, spine, head, head_twist: twist, ...(settle && { settle }), foot_l, foot_r, arm_l: arm(left), arm_r: arm(right) };
}
const foot = (fwd, out = 1, pitch = 0, yaw = 6, more = {}) => typeof yaw === 'object' ? { fwd, out, pitch, yaw: 6, ...yaw } : { fwd, out, pitch, yaw, ...more };

const DEFEAT = [ // struck: thrown back, arms flung open
    fall([0, -.16, -.10], [-14, -9, 0], [-8, -24, 0], [-6, -30, 0], foot(.20, 1.0, -8), foot(-.38, 1.2, 0, 30),
         [[.62, .42, -.05], [.7, -.8, -.4], .15], [[.62, .22, -.42], [.7, -1, 0], 1, [.35, .55, .60]], { settle: false }),
    // the knees give way, folds over the wound
    fall([0, -.16, -.27], [-8, 14, 0], [-4, 30, 0], [0, 34, 0], foot(.10, 1.1, 0), foot(-.34, 1.2, 30, 16),
         [[-.18, .40, -.42], [.9, -.5, -.3], .6], [[.34, .20, -.84], [.6, -1, 0], 1, [.10, .86, -.28]], { settle: false }),
    // drops to the knees
    fall([0, -.12, -.52], [-6, 2, 0], [-2, 22, 0], [0, 40, 0], foot(-.62, 1.0, 88), foot(-.68, 1.2, 88),
         [[-.10, .36, -.55], [.9, -.6, -.3], .5], [[.32, .22, -.80], [.6, -1, 0], 1, [.10, .95, -.06]]),
    // tips forward, a hand out too late
    fall([0, -.02, -.60], [-4, 40, 0], [0, 22, 0], [0, 58, 0], foot(-.74, 1.0, 100), foot(-.80, 1.2, 100),
         [[.22, .70, -.60], [.8, -.4, .2], .1], [[.45, .45, -.60], [.8, -.5, .2], 1, [.12, .98, .02]]),
    // hits the ground
    fall([0, -.12, -.90], [-4, 74, 4], [0, 6, 0], [0, 62, 0], foot(-1.30, 1.1, 128, { toes: 0, up: .08, knee: [.1, 0, -1] }), foot(-1.24, 1.4, 118, { toes: 0, up: .17, knee: [.2, 0, -1] }),
         [[.55, .72, -.20], [.9, -.2, .4], .1], [[.45, .56, -.20], [.9, -.2, .4], 1, [0, 1, .02], [0, 0, -1]]),
    // lies sprawled on his face, one knee drawn up
    fall([0, -.12, -1.0], [-4, 88, 5], [3, 0, 0], [0, 86, 0], foot(-1.36, 1.3, 135, { toes: 0, up: .08, knee: [.1, 0, -1] }), foot(-1.05, 2.3, 125, 25, { toes: 0, up: .08, knee: [1, .5, 0] }),
         [[.60, .62, -.30], [.9, -.3, .3], .25], [[.46, .44, -.30], [.9, -.3, .3], .7, [.02, 1, .07], [0, 0, -1]], { twist: -62 }),
];

/** label, seconds, whether it repeats, and either a pose for any time 0..1 with the number of keys to take, or a list of poses */
export const MOVES = {
  idle: { label: 'Idle', about: 'Breathing, weight on both feet', duration: 2.4, loop: true, pose: idle, keys: 8 },
  walk: { label: 'Walk', about: 'A steady walk in place', duration: 1, loop: true, pose: walk, keys: 16, stride: STRIDE, stance: STANCE },
  run: { label: 'Run', about: 'A run with both feet off the ground twice', duration: .68, loop: true, pose: run, keys: 16, stride: RUN.stride, stance: RUN.stance },
  jump: { label: 'Jump', about: 'Crouch, leap and a soft landing', duration: 1.25, loop: false, list: JUMP },
  wave: { label: 'Wave', about: 'Raises the right hand and waves', duration: 2.4, loop: false, pose: greet, keys: 24 },
  slash: { label: 'Slash', about: 'A one-handed sword cut', duration: .9, loop: false, list: even(SLASH, .8, .9) },
  swipe: { label: 'Swipe', about: 'A lunging swipe with an open hand', duration: .9, loop: false, list: even(SWIPE, .8, .9) },
  cast: { label: 'Cast', about: 'Gathers and throws a spell', duration: .9, loop: false, list: even(CAST, .8, .9) },
  defeat: { label: 'Defeat', about: 'Struck, falls to the knees, then flat', duration: 1.1, loop: false, list: even(DEFEAT, .9) },
};
/** Poses at equal steps over `time`; with an end, the first pose comes back there. */
function even(poses, time, end) { const list = poses.map((goals, i) => ({ t: +(i / (poses.length - 1) * time).toFixed(3), goals })); if (end) list.push({ t: end, goals: poses[0] }); return list; }

/** Single poses to start from. */
export const POSES = {
  relaxed: { label: 'Relaxed', goals: idle(0) },
  a: { label: 'A-pose', zero: true },
  t: { label: 'T-pose', goals: { ...both(0, 0, 0), ...armsFlat() } },
  crouch: { label: 'Crouch', goals: { pelvis: [0, -.22, -.50], pelvis_turn: [0, 30, 0], spine: [0, 14, 0], head: [0, 2, 0], knees_out: 14, ...both(0, 0, 0, { out: 1.2, yaw: 14 }), ...arms([.10, .52, -.58], [.8, -.5, -.2]) } },
  sit: { label: 'Sit', goals: { pelvis: [0, -.30, -.52], pelvis_turn: [0, -2, 0], spine: [0, 6, 0], ...both(.24, 0, 0, { out: 1.1 }), ...arms([.04, .58, -.62], [.7, -.8, -.2], .3) } },
  guard: { label: 'Guard', goals: SLASH[0] },
  reach: { label: 'Cheer', goals: { pelvis: [0, 0, -.03], spine: [0, -8, 0], head: [0, -16, 0], ...both(0, 0, 0, { out: 1.3, yaw: 14 }), ...arms([.42, .05, .86], [1, .1, -.2], .9) } },
};
function armsFlat() { const a = { hand: [.999, 0, 0], elbow: [0, -1, 0], blade: [0, 1, 0], palm: [0, 0, -1], grip: 0, with_chest: false }; return { arm_l: a, arm_r: a }; }

/** A ready-made pose for this body. */
export function pose(model, name) {
  const p = POSES[name]; if (!p) throw new Error(`There is no pose "${name}". There are: ${Object.keys(POSES).join(', ')}.`);
  const out = p.zero ? { rotate: {}, move: {} } : solveGoals(model, p.goals), all = { rotate: {}, move: { pelvis: out.move.pelvis ?? [0, 0, 0] } };
  for (const id of model.ids) all.rotate[id] = out.rotate[id] ?? [0, 0, 0]; return all;
}

const merge = (a, b) => { const out = { ...a }; for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...a[k], ...v } : v; return out; };

/**
 * Turns a move into a clip for one body. A move is a name from MOVES, or an object {name, duration, loop, keys: [{t, ease, goals, rotate}]}
 * whose keys only need to say what changes from the key before.
 */
export function bake(model, move) {
  let m = move;
  if (typeof move === 'string') {
    m = MOVES[move]; if (!m) throw new Error(`There is no move "${move}". There are: ${Object.keys(MOVES).join(', ')}.`);
    if (!model.human) throw new Error(`The ready-made moves need a person's skeleton, and "${model.name}" has other bones. Key its bones in a clip instead.`);
    const n = m.keys, list = m.list ?? Array.from({ length: m.loop ? n : n + 1 }, (_, i) => ({ t: i / n * m.duration, goals: m.pose(i / n) }));
    m = { name: m.label, duration: m.duration, loop: m.loop, keys: list, whole: true };
  }
  if (!(m.duration > 0) || !Array.isArray(m.keys) || !m.keys.length) throw new Error('A move needs "duration" in seconds and a list of "keys".');
  const clip = newClip(m.name ?? 'Move', m.duration, m.loop !== false); let goals = {}, turns = {};
  for (const k of [...m.keys].sort((a, b) => a.t - b.t)) {
    if (!(k.t >= 0 && k.t <= m.duration + 1e-9)) throw new Error(`The key at ${k.t} is outside the move, which lasts ${m.duration} s.`);
    goals = m.whole ? k.goals : merge(goals, k.goals ?? {}); turns = { ...turns, ...k.rotate };
    const p = m.keys.some(x => x.goals) ? solveGoals(model, goals) : { rotate: {}, move: {} };
    for (const [id, v] of Object.entries({ ...p.rotate, ...turns })) { if (!model.bones[id]) throw new Error(`"${model.name}" has no bone "${id}".`); setKey(clip, id, 'rotate', k.t, v, k.ease ?? 'flow'); }
    for (const [id, v] of Object.entries({ ...p.move, ...k.move })) setKey(clip, id, 'move', k.t, v, k.ease ?? 'flow');
  }
  // bones that never move need one key, or none when they stay as they came
  for (const [id, tr] of Object.entries(clip.tracks)) {
    const r = tr.rotate; if (!r) continue;
    for (let i = 1; i < r.length; i++) r[i].v = r[i].v.map((x, c) => +(x + 360 * Math.round((r[i - 1].v[c] - x) / 360)).toFixed(2));
    if (r.every(k => qangle(fromAngles(k.v), fromAngles(r[0].v)) < .1)) { if (qangle(fromAngles(r[0].v), fromAngles(model.bind[id] ?? [0, 0, 0])) < .1) delete tr.rotate; else tr.rotate = [{ ...r[0], t: 0 }]; }
    if (!tr.rotate && !tr.move) delete clip.tracks[id];
  }
  return clip;
}
