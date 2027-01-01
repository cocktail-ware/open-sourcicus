# 2D sprites

Using this to generate 2D animation sprites: a sample and the workflow.

Image tools paint a good character, but they can't animate one. Asked for a walk, they repeat a leg, or the figure limps and changes size. So the animation comes from a 3D body here, and the image tool only paints over it.

| 1. The character | 2. The poses | 3. Painted | 4. Cut and checked |
|---|---|---|---|
| ![A militia swordsman with a kettle helmet](sprites/character.png) | ![Eight grey figures swinging a sword](sprites/poses.png) | ![The swordsman in the same eight poses](sprites/painted.png) | ![The finished animation](sprites/attack.gif) |

This one took two paintings: in the first, the figure was too large and the sword left its cell. In the second, all eight frames kept to their pose. The grey body was made with an earlier version of these tools, which also dressed it.

You need an image tool that accepts reference images and gives a transparent background, and one picture of your character.

## 1. Make the body

Use a body with the character's build, and give it what the character holds:

```
npx sourcicus shape man --shape weight=0.3 --scale shoulders=1.1 -o out/body.glb
node examples/hold.js out/body.glb sword out/swordsman.glb
```

The closer the outline, the better the image tool keeps its place. Make the body as wide as the character is with clothes on. Settle this before you paint: all animations must come from the same body.

## 2. Make the pose grids

```
node examples/sprites.js grid out/swordsman.glb --move idle --move walk --move slash -o out/grids
```

Name all moves at once, so they get the same scale. Your own [moves](goals.md) and [clips](clips.md) work too. Each move gets a folder:

| File | What it is |
|---|---|
| `poses.png` | The bare body in each frame, on white |
| `limbs.png` | The same with the left limbs blue and the right ones orange |
| `shape.png`, `grid.json` | What the cutting needs |

The view is from the front right, a little from above. `--turn 90` shows the left side, `--turn -135` the character from behind.

Look at the grid first. A wrong pose is quick to fix now and costs a painting later.

## 3. Paint

Give the image tool three pictures in this order: `poses.png`, your character, `limbs.png`. Ask for one picture of the whole grid, with a transparent background, at the size in `grid.json`. If the tool can edit a picture, let it edit `poses.png`.

The prompt has three parts. The first is always the same. Put your number of frames in place of eight:

> Image 1 is the POSE GRID: eight grey mannequins in equal cells. Image 2 is the CHARACTER. Image 3 is the same pose grid with coloured limbs, only to show which limb is which.
>
> Repaint image 1: turn every grey mannequin into the character of image 2. Keep each mannequin's exact pose, position in its cell, size, direction and camera. Every foot, knee, hip, hand, elbow and head stays exactly where it is in image 1. The poses are measured animation frames: do not correct, exaggerate, mirror, reorder or repeat them. Take the pose only from image 1 and never from image 2.
>
> Same number of columns and rows as image 1, one whole figure per cell, nothing crossing into another cell, nothing cut off. The same single character in all eight cells: same face, proportions, colours, materials and equipment as image 2. Orthographic view, 12 degrees from above. Neutral studio light from the upper front, the same in every cell.
>
> TRUE TRANSPARENT BACKGROUND, also in the gaps between the limbs. No white background, floor, shadows, grid lines, labels, text, glow, motion trails or effects. No grey mannequin surface and no limb colours from image 3 left visible.

Then the character, in the same words for every animation. Say what each hand holds, and where loose clothes hang so they don't hide the knees:

> SWORDSMAN: one bearded adult male militia swordsman with short dark hair, battered grey kettle helmet, grey layered shoulder armour over an off-white quilted tunic with brown trim, forearm guards, dark belt, dark brown trousers, brown boots. Fully clothed. His right hand holds one straight steel sword exactly where the mannequin's sword is; his left hand is empty. The tunic's skirt hangs to mid-thigh and moves with the legs without hiding the knees.

Then the movement, cell by cell. This is where most mistakes are avoided:

> SWORD ATTACK, seen from his right front side, facing right. Fierce face, mouth open only in 4, 5 and 6. Cells in order, left to right, then the next row: 1 guard. 2 the elbow rises and the arm starts to fold. 3 the arm is fully folded, hand by the ear, sword pointing backwards. 4 he steps in with the elbow leading, the arm still bent. 5 the arm opens, the sword comes down. 6 arm nearly straight, low in front of him. 7 the sword continues down. 8 back to guard. The sword keeps the same length and shape in every cell. No opponent and no blood.

> WALK, seen from the character's right front side, facing right. Mouth closed. Cells in order, left to right, then the next row: 1 left foot ahead, heel landing, right foot behind on its toes. 2 left foot flat, right toes about to leave the ground. 3 right leg bent, passing the standing left leg. 4 right foot reaching forward. 5 right foot ahead, heel landing, left foot behind on its toes. 6 right foot flat, left toes about to leave. 7 left leg bent, passing the standing right leg. 8 left foot reaching forward.

Style is up to you: add a sentence such as "detailed sculpted fantasy finish" or "flat colours with a dark outline".

## 4. Cut and check

Keep the painted picture as it is, and cut it:

```
node examples/sprites.js cut painted.png out/grids/slash -o out/swordsman --as attack
```

Try it with the sample:

```
node examples/sprites.js cut docs/sprites/painted.png docs/sprites -o out/sample --as attack
```

You get the single frames, `attack.png` with all of them in a row, `attack.json` with their places and the point on the ground between the feet, `attack.gif`, and `attack-review.png`, which shows the outline of each pose in pink over the paint.

Image tools often place a figure a few pixels off, which would look like a limp. The cutter moves each whole frame back onto its pose. It never bends or repaints anything. Then it measures:

| Column | What it says | Good |
|---|---|---|
| moved | How far the frame was moved, right and down | The smaller and the more alike, the better |
| fills | How much of the body is covered by paint | Above 0.88 |
| outside | How much paint is far from the body | Below 0.12. Long hair or a cape can go over |
| most like | The pose it resembles most | Its own number. In an idle, a neighbour is fine |

Numbers don't replace looking. Go through the review picture frame by frame, then watch the GIF:

- Arms, legs and weapon follow the pose in the same cell. Feet, knees and hands don't leave the outline.
- The right leg is the right leg in every frame.
- Face, clothes, colours and size are the same in every cell and in all animations.
- A loop has no jump from the last frame to the first.

If a frame is wrong, paint again with one more sentence that names it, such as "In cell 3 the right leg must be the bent one". For the sample that sentence was:

> The previous attempt enlarged the fighter and drifted left during frames 5 to 8, and the sword in frame 6 extended beyond its cell; trace the exact mannequin silhouette and its hand, guard and tip in each cell.

If three paintings fail, the body doesn't fit the character. Change the body rather than the prompt.

## Tips

- Paint the walk first, and compare every other animation with it.
- From behind, four frames are often enough: `--take 1,3,5,7`.
- Leave glow, fire and motion trails to the game. They hide the limbs and confuse the cutting.
- An image tool may refuse a prompt that sounds violent. Describe an exercise: "practising the draw alone in an empty studio".
- Cells of different moves can differ in size. In the game, put the `anchor` from the .json on the ground, and all animations line up.
