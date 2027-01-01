# Open Sourcicus

Shape, pose and animate rigged 3D models. In the browser with a timeline, or from code.

![One jump in ten moments](docs/leap.png)

- **Studio**: turn joints or pull hands and feet, set keys on a timeline, change a body's proportions. It runs in the browser and uploads nothing.
- **Your own models**: .glb, .gltf, .vrm and .fbx with a skeleton. Mixamo, Blender, Unreal, VRM and similar bone names are recognised.
- **Export**: .glb with animations for game engines, GIFs, sprite sheets, or the animation as data.
- **Command line and JavaScript package**: the same from a script or a coding agent, with pictures that need no graphics card.
- **Free bodies**: a man, a woman and a dog, and the recipes to make more.

**[Open the website](https://cocktail-ware.github.io/open-sourcicus/)** or run it yourself:

## Start

Needs Node 20 or newer.

```
npm install
npm run dev
```

Then open the address it prints. From the command line:

```
npx sourcicus moves
npx sourcicus render man --move walk -o walk.gif
npx sourcicus animate your-model.glb --move run -o running.glb
```

## Read on

| | |
|---|---|
| [The studio](docs/index.md) | Posing, keys, your own models, export |
| [Command line](docs/cli.md) | Every command |
| [JavaScript](docs/code.md) | The package, and playing clips in Three.js |
| [Writing moves](docs/goals.md) | Animate by saying where hands and feet go |
| [Clip files](docs/clips.md) | The format, and what the angles mean |
| [2D sprites](docs/sprites.md) | Turn an animation into painted sprites with an image tool: a sample and the workflow |
| [New models](docs/new-models.md) | Make a person or an animal from a recipe |
| [Weapons](docs/weapons.md) | Put a sword, a spear or anything else in a hand |
| [For agents](docs/agents.md) | How a coding agent makes and checks an animation |

## Limits

A model needs a skeleton, or separate moving parts; there is no automatic rigging. Blend shapes can be set but not animated. Scaling inside an animation is ignored. Compressed .glb files must be unpacked first.

## Licence

The code is [MIT](LICENSE). The models and everything you make with them are [CC0](models/LICENSE.md). The people are built on data from [MakeHuman / MPFB2](https://github.com/makehumancommunity/mpfb2), which is CC0; its GPL code is used only as a build tool and is not included.
