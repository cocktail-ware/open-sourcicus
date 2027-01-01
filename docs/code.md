# JavaScript

The package has no browser or graphics dependency. `open-sourcicus` runs anywhere; `open-sourcicus/node` adds reading and writing files. It isn't on npm yet: in a copy of the repository, import from `src/`.

```js
import fs from 'node:fs';
import { bake, open, renderClip, shape } from 'open-sourcicus/node';

const hero = shape(open('hero.glb'), { proportions: { legs: 1.1 } });
const walk = bake(hero, 'walk');
renderClip(hero, walk, 'walk.gif');
fs.writeFileSync('hero-walk.glb', hero.toGlb([walk]));
```

`examples/salute.js` builds a new animation from nothing.

## Models

| | |
|---|---|
| `Model.read(bytes, name, known)` | Reads a .glb. `known` says which bone is which when the names can't be guessed: `{ pelvis: 'Bone_01' }` |
| `model.human` | Whether it has a person's skeleton, which goals and ready-made moves need |
| `model.bones`, `model.ids` | The bones by name, parents first |
| `model.clips()` | The file's animations as clips |
| `model.solve(pose)` | Where every joint is: `{ at, turn }`, with left +X, up +Y, forward +Z and the feet on 0 |
| `model.locals(pose)` | Rotation and position for each node of the file, to set on an engine's own objects |
| `model.toGlb(clips, options)` | The model with these animations. Options: `fps`, `keep` (the file's own animations too), `mesh: false` (skeleton only) |
| `shape(model, build)` | A new model with `{ shapes, proportions, bones, joints }` changed |

## Clips and poses

A pose is `{ rotate: { bone: [bend, twist, side] }, move: { bone: [left, up, forward] } }`, in degrees and leg lengths.

| | |
|---|---|
| `bake(model, move)` | A ready-made move, or your own [move](goals.md), as a clip for this body |
| `pose(model, name)` | A ready-made pose |
| `solveGoals(model, goals)` | A pose from where the hands and feet go |
| `reach(model, pose, 'hand_l', point)` | The pose with one hand or foot at a point |
| `sample(clip, seconds)` | The pose at a time |
| `setKey`, `setPose`, `stretch`, `simplify`, `mirrorClip` | Edit a clip |
| `readClip(data)` | Checks a clip from a file and says what is wrong with it |

## Play a clip in Three.js

```js
import { Model, readClip, sample } from 'open-sourcicus';

const bytes = await (await fetch('hero.glb')).arrayBuffer();
const model = Model.read(bytes);
const clip = readClip(await (await fetch('wave.json')).json());
const gltf = await new GLTFLoader().parseAsync(bytes, '');

const nodes = [];
gltf.scene.traverse(o => { const n = gltf.parser.associations.get(o)?.nodes; if (n !== undefined) nodes[n] = o; });

function update(seconds) {
  for (const [i, { r, t }] of model.locals(sample(clip, seconds))) {
    nodes[i].quaternion.fromArray(r);
    nodes[i].position.fromArray(t);
  }
}
```

If you don't need to change clips while the game runs, export a .glb instead and use the engine's own animation player.

## Pictures

`draw(model, pose, options)` gives RGBA pixels, `drawClip` a list of them, `gif(frames, { fps })` the bytes of a GIF, and `png(picture)` (from `open-sourcicus/node`) those of a PNG.
