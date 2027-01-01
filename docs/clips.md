# Clip files

A clip is one animation as plain data. The studio saves it with **Export**, **Animation data**, and `sourcicus bake` and `extract` write it too.

```json
{
  "format": "sourcicus-clip",
  "version": 1,
  "name": "Nod",
  "duration": 1,
  "loop": true,
  "tracks": {
    "head": { "rotate": [
      { "t": 0, "v": [0, 0, 0], "ease": "smooth" },
      { "t": 0.4, "v": [18, 0, 0], "ease": "smooth" }
    ] },
    "pelvis": { "move": [{ "t": 0, "v": [0, -0.02, 0] }] }
  }
}
```

- `t` is seconds. `ease` says how to go on from that key: `flow`, `smooth`, `linear`, `in`, `out`, `snap` or `hold`. Left out, it is `flow`.
- `rotate` holds `[bend, twist, side]` in degrees.
- `move` holds `[left, up, forward]` in leg lengths, or in heights of the model if it isn't a person.
- A bone without a track stays as the model came.

## What the angles mean

The same numbers mean the same thing on every person, and on both sides: 40 at an elbow bends it forward, left or right. 0 is the rest pose of the built-in man, with the arms about 45 degrees out from the body and the elbows slightly bent, also on a model that rests in a T-pose.

| Bone | Bend | Twist | Side |
|---|---|---|---|
| `upperarm_l`, `_r` | Forward | About its length | Raise |
| `lowerarm` | Bend the elbow | Turn the hand | |
| `hand` | Towards the palm | | Towards the thumb side or away |
| `thigh` | Forward | Turn in | Out to the side |
| `calf` | Bend the knee | | |
| `foot` | Toes down | Toes out | Tilt |
| `pelvis`, `spine_01` to `03`, `neck_01`, `head` | Lean forward | Turn left | Tilt right |
| Any other bone | About the axis to the left | About the upright axis | About the axis to the front |

`npx sourcicus inspect model.glb --json` lists this for each bone of a model, with the usual range.

## Bone names

People's bones have the names of Unreal's mannequin: `pelvis`, `spine_01`, `clavicle_l`, `upperarm_l`, `lowerarm_l`, `hand_l`, `index_01_l`, `thigh_l`, `calf_l`, `foot_l`, `ball_l`, `neck_01`, `head`. Mixamo, Blender, VRM, 3ds Max Biped and similar names are translated when a model is opened and keep their own names when it is saved.
