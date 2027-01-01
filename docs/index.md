# The studio

The studio runs in your browser. It shows a model in the middle, a library on the left, the settings of what you have selected on the right, and the timeline below. Files you open stay on your computer.

## Pose a model

1. Click a joint, or the part of the body you want to change. Its sliders appear under **Pose**.
2. Drag a slider, or drag the coloured rings around the joint.
3. To place a hand or a foot, select it, choose **Move** and pull it. The arm or leg follows. **Move** works on the hips as well, and the feet stay where they are unless you turn that off.

Double-click a slider to reset it. The poses on the left set the whole body at once.

## Animate it

A clip is one animation. Its keys are the diamonds on the timeline; the model moves from each key to the next.

1. Choose **New clip** from the menu next to the clip's name, or start from one of the moves on the left.
2. Set the length in seconds.
3. Click the timeline where the pose belongs, then pose the model. With **Auto key** on, each joint you change gets a key there. **Key pose** keys the whole body.
4. Press Space to play.

Open a row to see its single bones. Drag keys to change their time, draw a box around several to select them, and double-click an empty spot in a row to add a key.

With keys selected, **Ease** sets how the model moves on from them:

| Ease | What it does |
|---|---|
| Flow | Passes through the keys without stopping. Good for walks and anything fluid |
| Smooth | Starts and stops gently |
| Steady | The same speed all the way |
| Speed up, Slow down | For falling, or coming to rest |
| Snap | Goes past the key and settles back |
| Hold | Stays, then jumps |

In a clip that loops, the model finds its own way from the last key back to the first. You don't need to repeat the first pose at the end.

## Change the body

Under **Build**, the proportions work on any model with a person's or an animal's bones. **Selected bone** changes the length and thickness of one bone, and moves its joint without moving the skin, for a model whose elbow or knee sits in the wrong place. Our own people have shape sliders too, such as weight and muscle.

## Open your own model

Drop a file on the page or choose **Open a file**.

| File | What to know |
|---|---|
| .glb, .gltf | A .gltf must have its data inside. Compressed files (Draco, Meshopt) must be unpacked first; the message says how |
| .vrm | Opens as it is. Its cloth and hair physics are not simulated |
| .fbx | Converted when it opens. Simple colours and textures are kept |
| .json | A clip, a move or a project saved here |

The model needs a skeleton, or moving parts. If it has none, give it one in Blender or with Mixamo's auto-rigger first.

If the studio recognises a person's skeleton, the moves and poses appear. If it is a person but the bones have unusual names, choose them under **Build**, **Which bone is which**. The animations in the file become clips. Recorded motion has a key on every frame; **Reduce keys** in the clip menu thins them out so you can edit it.

## Take it with you

| Export | What you get |
|---|---|
| 3D model | A .glb with the body as you shaped it and the clips as its animations, or the skeleton and animations alone |
| GIF | One clip from the camera's view, also with a transparent background |
| Sprite sheet | Evenly spaced frames in a .png, and a .json with the place and time of each |
| Animation data | One .json per clip, described in [Clip files](clips.md) |
| Project | Everything, to open here again |

Work on the built-in models is kept in your browser. Save a project to keep work on your own models.

## Keys

| Key | |
|---|---|
| Space | Play or pause |
| K | Key the whole pose |
| Left, Right | One frame back or on |
| Up, Down | Previous or next key |
| R, G | Turn or move |
| F | Show the whole model |
| Delete | Delete the selected keys |
| Ctrl+A, Ctrl+C, Ctrl+V | Select all keys, copy, paste at the playhead |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo |
| Alt while dragging a key | Ignore the snap |
| Ctrl+wheel on the timeline | Zoom |
