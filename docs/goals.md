# Writing moves

A move says where the feet and hands are at a few moments. The joints are worked out from that, so the same move fits a giant and a child's toy. It needs a model with a person's skeleton.

```json
{
  "name": "Bow",
  "duration": 2,
  "loop": false,
  "keys": [
    { "t": 0, "ease": "smooth", "goals": {} },
    { "t": 0.7, "ease": "hold", "goals": { "spine": [0, 38, 0], "head": [0, 60, 0], "arm_r": { "hand": [-0.15, 0.55, -0.45] } } },
    { "t": 1.2, "ease": "smooth" },
    { "t": 2, "goals": { "spine": [0, 0, 0], "head": [0, 0, 0], "arm_r": { "hand": [0.2, 0.06, -0.94] } } }
  ]
}
```

```
npx sourcicus render man --move bow.json --frames 8 --guide -o look.png
```

The first key starts from a relaxed stand. Every later key only says what changes from the key before.

## Measures

Distances are shares of the body's own leg (hip to ankle) or arm (shoulder to wrist). Directions are `[out, forward, up]`, where out points away from the middle of the body, on both sides. Angles are degrees, as `[turn left, lean forward, lean left]`.

## The body

| Goal | What it is |
|---|---|
| `pelvis` | How far the hips are from standing: `[left, forward, up]` in leg lengths. `[0, 0, -0.3]` bends the knees |
| `pelvis_turn`, `spine` | How the hips are turned, and the back from the hips |
| `head` | Which way the head looks, in the world. It stays level while the body leans |
| `head_twist` | Turns the head about its own length, for lying down |
| `knees_out` | Degrees the knees point outwards |
| `settle` | `true` for a falling or lying body: the hips go exactly where you say |

## The feet: `foot_l`, `foot_r`

| Goal | What it is |
|---|---|
| `out` | Distance from the middle, in hip widths. 1 is right below the hip |
| `fwd`, `up` | Forward and above the ground, in leg lengths |
| `pitch` | Toes down. With it, the ball of the foot stays on the ground; below 0, the heel does |
| `yaw` | Toes turned outwards |
| `knee` | Which way the knee points, `[out, forward, up]`, when lying or falling |
| `toes` | The bend of the toes, if not as the foot needs it |

If the legs can't reach, the hips come down until they can.

## The arms: `arm_l`, `arm_r`

| Goal | What it is |
|---|---|
| `hand` | Where the wrist is from the shoulder, `[out, forward, up]` in arm lengths. `[0, 1, 0]` is straight ahead, `[0.2, 0.06, -0.94]` hangs |
| `elbow` | Which way the elbow points |
| `aim` | Where the wrist is from the middle between the shoulders, `[left, forward, up]`. For two hands on one thing |
| `plant` | A fist on the ground, like a foot: `[out, forward, up]` |
| `with_chest` | `false`: directions follow the hips and not the chest. `world: true` ignores both |
| `grip` | 0 open, 1 closed. `fist: true` closes it on nothing |
| `blade`, `palm` | Which way a held thing points, out of the thumb side of the hand, and which way the palm faces |
| `twist`, `wrist` | Without `blade`: how far the hand is turned and bent |

## Single bones

A key can also set angles directly, for example `"rotate": { "jaw": [20, 0, 0] }`, on any model. A move with only `rotate` works on animals too.

## Making it look right

- Look at it with `--guide` from the front and from the side (`--turn 0`, `--turn 90`), at 8 frames or more.
- Wind up slowly, strike in one key, go a little past it, then settle. This is what gives a hit its weight.
- Turn the hips first and let the spine and arms follow.
- Keep the hips over the feet. If a walk looks like sitting down, the hips are behind the feet, too low or tipped forward: when the front heel lands, the back foot should be about as far behind the hips as the front one is ahead. Tuck the hips with a small negative lean in `pelvis_turn`, and give `spine` the same amount the other way.
- In a walk both legs do the same, half a cycle apart. A foot on the ground must move back at a steady speed, or it slides. `src/moves.js` has the walk and the run to start from.
- Use `hold` for a pause and `smooth` into and out of it. `flow` suits keys that follow each other closely.
