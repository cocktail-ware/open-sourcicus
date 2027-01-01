# New models

The built-in models come from short recipes, not from sculpting. A recipe is a text file, so a coding agent can write one, build it, look at it and correct it. Building needs podman or docker, git and Node. The first run downloads Blender into a container and MakeHuman's data.

```
pipeline/build.sh man
npx sourcicus render models/man.glb --turn 30 -o look.png
```

The finished model goes to `models/`, and a .blend to finish it by hand to `pipeline/out/`.

## Another person

Add `pipeline/people/<name>.json`:

```json
{ "label": "Smith", "macro": { "gender": 1, "muscle": 0.8, "weight": 0.65, "age": 0.6, "height": 0.45 },
  "targets": { "arms/{s}-upperarm-muscle-incr": 0.6 } }
```

`macro` sets the whole body, each from 0 to 1. For `gender` 0 is a woman and 1 a man; for `age` 0.5 is a young adult. The bodies are adults only, so lower ages are refused. `targets` adds details, named after the files in `pipeline/vendor/mpfb2/src/mpfb/data/targets/`, where `{s}` means both sides. Keep them near 1 or below: far beyond that the skin tears. A `WARN` line in the output names a slider that turns faces over; narrow it with `"limits": { "weight": [-1, 1] }`.

Every person is the same mesh with the same 57 bones, so textures, clothes and clips can be shared between them.

If you only need other proportions, you don't need a recipe: `sourcicus shape` or the studio is quicker.

## An animal, or anything else

Add `pipeline/animals/<name>.json`. `fish.json` is the smallest example and `dog.json` a full one.

| Part | What it holds |
|---|---|
| `joints` | Points as `[left, forward, up]` in metres, standing on the ground. Names ending in `_l` are mirrored to the right |
| `chains` | The bones: `[name, parent, joint it ends at]`. Left out, it is the four-legged skeleton of the dog |
| `flesh` | Tapered tubes: `[bone, from, to, radius, radius, flat, blend]`. A point can be the name of a joint. `flat` makes it narrower sideways (0.6) or wider (1.3). `blend` is how far it melts into its neighbours, in metres |
| `loose` | Parts with a surface of their own: `eyes`, `fangs`, `jaw` |
| `voxel` | The fineness, in metres. About a hundredth of the height is good |
| `colour` | Red, green and blue from 0 to 1 |

The tubes are melted into one surface, and each point of it follows the bones whose flesh is nearest.

### The order that works

1. Write down the real animal's proportions: shoulder height, length, where elbow, wrist, knee and heel are. On most animals the "backwards knee" is the heel.
2. Place the joints only, with one thin tube per bone. Build, and look from the side and the front.
3. Add the big masses: ribcage, belly, thighs, neck. Then the head, then the feet. Build and look after each.
4. Add what makes it that animal: the ears, the muzzle, the curve of the back.
5. Render it with `--guide` to check that the left and right limbs carry their own flesh.
6. Bend it: make a clip that turns every joint 30 degrees and look for creases. A crease usually needs a second tube across the joint, or a larger `blend`.

```
npx sourcicus render models/fish.glb --turn 60 --guide -o look.png
```

To show a new model in the studio and the command line, add it to `models/index.json`, and import its file in `web/src/studio/main.js`.

## A model you already have

A .glb with a skeleton needs no recipe. Open it in the studio, or pass it to any command. Without a skeleton, rig it first: Mixamo's auto-rigger for people, Rigify in Blender for most other things.

## Licence of what you build

What you build from the recipes is yours. MakeHuman's data is CC0. Its Blender add-on is GPL and is only used as a tool: none of it is in this repository or in the models.
