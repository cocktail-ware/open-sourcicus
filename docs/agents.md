# For agents

How a coding agent can make and check animations with this repository. `AGENTS.md` points here.

## The loop

1. `npx sourcicus inspect model.glb` to learn whether it has a person's skeleton and what its bones are called.
2. Write the animation:
   - a person: a [move file](goals.md) with goals for feet and hands
   - anything else: a [clip](clips.md) with angles per bone, or a move with only `rotate`
3. Render a sheet and look at it. Don't trust the numbers.

   ```
   npx sourcicus render model.glb --move my.json --frames 8 --guide --turn 90 --size 220x280 -o side.png
   npx sourcicus render model.glb --move my.json --frames 8 --guide --turn 0 --size 220x280 -o front.png
   ```
4. Correct it and render again. Two or three rounds are normal.
5. `npx sourcicus animate model.glb --move my.json -o animated.glb`

## What to look for in a sheet

- **Left and right.** Blue is left, orange is right. In a walk, the left arm goes forward with the right leg.
- **Feet.** A foot on the ground stays there. If the whole body floats or sinks, `pelvis` is wrong; if the legs are straight and the hips are low, a foot is too far away.
- **Hips.** From the side, the hips pass over the standing foot with that leg nearly straight, and the backside does not stick out.
- **Elbows and knees.** An elbow that flips between two frames has an `elbow` direction almost in line with the arm. Point it more to the side.
- **Hands.** With `blade`, check that the palm faces the way a person could hold it.
- **The loop.** The last frame must lead into the first. A loop needs no closing key.
- **Weight.** If a strike looks weak, give the wind-up more time and the strike less, and turn the hips more.

## An animation for every bone of an animal

List the bones, then key the large ones first: hips and spine, then legs, then neck, tail and ears with a small delay each. `examples/wag.clip.json` shows the delay along a tail. In a walk of a four-legged animal the order is left hind, left front, right hind, right front, a quarter of the cycle apart; in a trot the diagonal pairs move together.

## Weapons

To put a sword, a spear or a file of your own in a hand, run `examples/hold.js`, then animate the result like any model. See [Weapons](weapons.md).

## New bodies

See [New models](new-models.md). Work from joints to masses to details, and look after every build.

## Painted sprites

The renders are good poses for an image model to paint over. Give it one sheet per clip at the size it works best with, plain and with `--guide`, and ask it to keep every figure's place, size and pose. Then cut the painted sheet with the same grid.
