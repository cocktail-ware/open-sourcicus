# Weapons and other things to hold

A sword is a model of its own. It hangs on a bone and follows every animation, so the moves don't need to know about it. There are two ways to do it.

## In your game

This is the usual way, because the player can then change weapons. Export the animated body from here and attach the weapon in the engine.

Our people have a bone for it in each palm, `weapon_r` and `weapon_l`. Its Y axis points out of the thumb side of the fist, where a blade goes. A weapon that is modelled pointing up (+Y), with the grip at 0, fits without turning it in engines that keep the file's axes. Unreal and Unity change axes on import, so turn it there once.

In Three.js, after loading both files:

```js
body.scene.getObjectByName('weapon_r').add(sword.scene);
```

In Godot use a `BoneAttachment3D`, in Unity make the weapon a child of the bone, and in Unreal add a socket to it.

## In the model

If the weapon always stays, or you want it in GIFs and sprite sheets, put it into the .glb. `examples/hold.js` does that:

```
node examples/hold.js man sword out/man-sword.glb
node examples/hold.js woman spear out/woman-spear.glb
node examples/hold.js hero.glb axe.glb out/hero-axe.glb
npx sourcicus render out/man-sword.glb --move slash -o slash.gif
```

The result is an ordinary model. Every command takes it, and it opens in the studio with **Open a file**, where you can animate it and export it as usual.

- **Your own weapon** is a .glb in metres, with the grip at 0, pointing up (+Y) and its edge towards +X. Its colours and textures are kept; its own animations are not.
- **A new simple one** is a few lines in `ITEMS` in that file: rings of a width and a depth at certain heights, in a colour.
- **Another bone** works too: `--bone head` for a hat, `--bone spine_03` for something on the back. There it stands upright at the joint, so build it around that point.
- **A model without a grip bone**, such as one from Mixamo, gets the weapon in the palm of its hand. It can't tilt in the grip there, so a strike can look a little stiffer.

## Moves that use it

In a [move](goals.md), `grip: 1` closes the hand, `blade` says which way the weapon points, and `palm` which way the palm faces. `slash` is made for a weapon in the right hand.

In the other moves that arm swings as if it were empty. Replace its goals to carry something:

```js
import { MOVES, bake, open, renderClip } from 'open-sourcicus/node';

const guard = open('out/woman-spear.glb');
const arm = { hand: [0.3, 0.45, -0.55], elbow: [0.6, -1, 0], grip: 1, blade: [0, 0.1, 1], palm: [-1, 0, 0], with_chest: false };
const march = bake(guard, {
  name: 'March', duration: 1,
  keys: Array.from({ length: 16 }, (_, i) => ({ t: i / 16, goals: { ...MOVES.walk.pose(i / 16), arm_r: arm } })),
});
renderClip(guard, march, 'out/march.gif');
```

For two hands on one weapon, give both arms a place with `aim`, a little apart along the line of the `blade`. Nothing ties the second hand to the shaft, so look at the result from two sides.
