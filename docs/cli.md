# Command line

`sourcicus` does what the studio does, without a browser. It needs Node 20 or newer. In a copy of the repository, run `npm install` once and then `npx sourcicus`.

```
npx sourcicus inspect hero.glb
npx sourcicus animate hero.glb --move walk --move idle -o hero-animated.glb
npx sourcicus render hero.glb --move walk -o walk.gif
```

The model is a .glb file, or `man`, `woman` or `dog`.

## Commands

| Command | What it does |
|---|---|
| `inspect` | Lists the bones, blend shapes and animations. With `--json`, also where each joint is and what its angles do |
| `render` | Draws a pose as .png, a clip as .gif, or a clip's frames side by side as .png |
| `animate` | Writes the model with animations added. Its own are kept unless you say `--replace` |
| `bake` | Writes a move as a [clip](clips.md), to edit or to play from code |
| `extract` | Writes the animations inside a model as clips |
| `shape` | Writes the model with another build |
| `moves` | Lists the ready-made moves and poses |

## What to play

`--move` takes a ready-made move or a [move file](goals.md), `--clip` a clip file, and `--animation` the name of an animation in the model. `animate` takes as many as you like.

```
npx sourcicus bake man --move examples/bow.move.json -o bow.json
npx sourcicus extract dancer.glb --simplify 1 -o clips
npx sourcicus animate man --clip clips/Dance.json -o man-dance.glb
```

A clip made on one person's skeleton plays on any other, even when their arms rest differently.

## The build

```
npx sourcicus shape man --scale legs=0.7 --scale head=1.5 --shape belly=0.6 -o dwarf.glb
```

`--scale` takes `legs`, `arms`, `torso`, `neck`, `shoulders`, `legWidth`, `armWidth`, `head`, `hands` and `feet`. `--bone tail_01.length=1.3` changes one bone. `--shape` sets a blend shape. These work with every command.

## Looking at the result

```
npx sourcicus render hero.glb --move slash --frames 8 --turn 50 --guide --size 200x260 -o look.png
```

`--turn` is where the camera stands: 0 in front, 90 at the body's left side, 180 behind. `--guide` colours the left limbs blue and the right ones orange, which shows at once whether the legs cross properly. `--time 0.4` draws one moment. `--background none` leaves it transparent.

The pictures use plain colours and .png textures. Other textures are left out, so a model can look simpler here than in an engine.
