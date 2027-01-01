// Finds out which bone is which. Skeletons name their bones in many ways; here they all get the names Unreal's mannequin uses.

export const SIDES = ['l', 'r'];
export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
const LIMBS = ['clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball', 'eye', 'weapon'];
export const SPINE = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head'];
/** The bones a skeleton must have for the ready-made moves and the reach handles. */
export const NEEDED = ['pelvis', 'head', ...SIDES.flatMap(s => ['upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot'].map(b => `${b}_${s}`))];

const WORDS = [                           // tried in order on the name without its side
  ['lowerarm', /^(fore ?arm|lower ?arm|arm ?lower|elbow|cubit)$/], ['clavicle', /^(clavicle|collar(bone)?|shoulder)$/],
  ['upperarm', /^(upper ?arm|arm ?upper|arm|humerus)$/], ['hand', /^(hand|wrist)$/],
  ['thigh', /^(thigh|up(per)? ?leg|leg ?upper|hip|femur)$/], ['calf', /^(calf|shin|lower ?leg|leg ?lower|leg|knee)$/],
  ['ball', /^(ball|toe ?base|toes?|foot ?toe|toe ?0?0?)$/], ['foot', /^(foot|ankle)$/], ['eye', /^(eye|eye ?ball|face ?eye)$/], ['weapon', /^(weapon|prop|grip|hand ?slot)$/],
];
const MIDDLE = [['pelvis', /^(pelvis|hips?|cog)$/], ['neck', /^(neck ?\d*)$/], ['head', /^head$/], ['spine', /^(spine|chest|upper ?chest|torso|abdomen|waist|stomach)( ?\d+)?$/]];
const FINGER = /^(?:hand ?)?(?:f )?(thumb|index|middle|mid|ring|pinky|pinkie|little)(?: ?finger)?(?: ?(proximal|intermediate|distal|metacarpal|tip|end))?(?: ?0*(\d+))?$/;
const PHALANX = { proximal: 1, intermediate: 2, distal: 3 };

/** A name split into its side ('l', 'r' or '') and plain words. */
export function plain(name) {
  let n = name.replace(/^.*[:|]/, '').replace(/^(mixamorig\d*|bip0*\d+|bip|j_bip|j_sec|j_adj|def|org|armature|valvebiped|cc_base|b|bn|bone|jnt|sk)[ _.-]+(?=\w)/i, '').replace(/^mixamorig\d*(?=[A-Z])/, '');
  n = n.replace(/^(mixamorig\d*|bip0*\d+|valvebiped)[ _.-]+/i, '').replace(/^C_(?=\w)/, '');
  n = n.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2').replace(/[_.\-\s]+/g, ' ').trim().toLowerCase();
  let side = '';
  n = n.replace(/(^| )(left|right|l|r)(?= |$)/, (m, gap, s) => { side = s[0]; return ' '; });
  if (!side) n = n.replace(/^(left|right)(?=[a-z])/, s => { side = s[0]; return ''; }).replace(/(left|right)$/, s => { side ||= s[0]; return ''; });
  return { side, words: n.replace(/\s+/g, ' ').trim() };
}

/**
 * @param {{name: string, parent: number}[]} bones parents before children
 * @param {Record<string, string>} [known] names already sure, e.g. from a VRM file: our name -> bone name
 * @returns {Map<number, string>} place in the list -> our name
 */
export function nameBones(bones, known = {}) {
  const out = new Map(), used = new Set(), put = (i, n) => { if (!used.has(n) && !out.has(i)) { used.add(n); out.set(i, n); return true; } return false; };
  const sure = new Map(Object.entries(known).map(([ours, theirs]) => [theirs, ours]));
  bones.forEach((b, i) => { if (sure.has(b.name)) put(i, sure.get(b.name)); });
  const exact = new Set([...SPINE, 'Root', ...LIMBS.flatMap(b => SIDES.map(s => `${b}_${s}`)), ...FINGERS.flatMap(f => [1, 2, 3].flatMap(k => SIDES.map(s => `${f}_0${k}_${s}`)))]);
  bones.forEach((b, i) => { if (exact.has(b.name)) put(i, b.name); });
  const spine = [], neck = [], fingers = {};
  bones.forEach((b, i) => {
    if (out.has(i)) return;
    const { side, words } = plain(b.name);
    if (/\b(twist|roll|ik|pole|target|end|nub|helper|socket|ctrl|control|mch|corrective)\b/.test(words)) return;
    if (side) {
      const f = FINGER.exec(words);
      if (f) { const name = { mid: 'middle', pinkie: 'pinky', little: 'pinky' }[f[1]] ?? f[1]; if (!['metacarpal', 'tip', 'end'].includes(f[2])) (fingers[`${name}_${side}`] ??= []).push([PHALANX[f[2]] ?? +(f[3] ?? 0), i]); return; }
      const w = WORDS.find(([, re]) => re.test(words)); if (w) put(i, `${w[0]}_${side}`);
    } else {
      const m = MIDDLE.find(([, re]) => re.test(words)); if (!m) return;
      if (m[0] === 'spine') spine.push(i); else if (m[0] === 'neck') neck.push(i); else put(i, m[0]);
    }
  });
  if (!used.has('spine_01')) {                                        // however many there are, the highest carries the shoulders
    const pick = spine.length > 3 ? [spine[0], spine[Math.floor((spine.length - 1) / 2)], spine.at(-1)] : spine;
    pick.forEach((i, k) => put(i, `spine_0${k + 1}`));
  }
  if (neck.length) put(neck[0], 'neck_01');
  for (const [f, list] of Object.entries(fingers)) list.sort((a, b) => a[0] - b[0]).slice(0, 3).forEach(([, i], k) => { const [n, s] = f.split('_'); put(i, `${n}_0${k + 1}_${s}`); });
  return out;
}

const PART = { clavicle: 'shoulder', upperarm: 'upper arm', lowerarm: 'forearm', hand: 'hand', thigh: 'thigh', calf: 'shin', foot: 'foot', ball: 'toes', eye: 'eye', weapon: 'grip' };
const WHOLE = { pelvis: 'Hips', spine_01: 'Lower back', spine_02: 'Middle back', spine_03: 'Chest', neck_01: 'Neck', head: 'Head', Root: 'Root' };
/** A bone's name for people: 'upperarm_l' -> 'Left upper arm'. Names we don't know stay as they are. */
export function label(id) {
  if (WHOLE[id]) return WHOLE[id];
  const m = /^([a-z]+)(?:_0(\d))?_([lr])$/.exec(id), side = m && (m[3] === 'l' ? 'Left ' : 'Right ');
  if (m && m[2] && FINGERS.includes(m[1])) return `${side}${m[1]}${m[1] === 'thumb' ? '' : ' finger'} ${m[2]}`;
  return m && PART[m[1]] ? side + PART[m[1]] : id;
}
/** The same bone on the other side, or itself. */
export function mirrorName(id) {
  const swap = (re, a, b) => { const m = re.exec(id); return m && id.slice(0, m.index) + m[0].replace(m[1], m[1] === a ? b : a) + id.slice(m.index + m[0].length); };
  return swap(/[_. ]([lr])(?=$|[_. ])/, 'l', 'r') ?? swap(/[_. ]([LR])(?=$|[_. ])/, 'L', 'R') ?? swap(/(Left|Right)/, 'Left', 'Right') ?? swap(/(left|right)/, 'left', 'right') ?? id;
}

const GROUPS = [['hips', 'Hips', /^(pelvis|Root)$/], ['torso', 'Back and head', /^(spine|neck|head|eye|jaw)/]];
/** Bones sorted into rows a person would expect: [{key, label, ids}]. */
export function groups(ids, human) {
  const out = new Map(), put = (key, name, id) => { if (!out.has(key)) out.set(key, { key, label: name, ids: [] }); out.get(key).ids.push(id); };
  for (const id of ids) {
    const g = GROUPS.find(([, , re]) => re.test(id)); if (g) { put(g[0], g[1], id); continue; }
    const s = /_([lr])$/.exec(id)?.[1], side = s === 'l' ? 'Left ' : 'Right ', front = human ? 'arm' : 'front leg', back = human ? 'leg' : 'hind leg';
    if (s && /^(clavicle|scapula|upperarm|lowerarm|hand|paw)_/.test(id)) put('arm_' + s, side + front, id);
    else if (s && /^(thigh|calf|foot|ball)_/.test(id)) put('leg_' + s, side + back, id);
    else if (s && /^(thumb|index|middle|ring|pinky|weapon)_/.test(id)) put('fingers_' + s, side + 'fingers', id);
    else { const stem = plain(id).words.replace(/[\d ]+$/, '') || id; put('x_' + stem, stem[0].toUpperCase() + stem.slice(1), id); }
  }
  const list = [...out.values()]; if (list.length <= 16) return list;
  return [...list.slice(0, 15), { key: 'x_other', label: 'Other bones', ids: list.slice(15).flatMap(g => g.ids) }];
}
