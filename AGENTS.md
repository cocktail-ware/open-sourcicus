# Working in this repository

- To animate, render or build models with it, read `docs/agents.md`. Formats: `docs/goals.md`, `docs/clips.md`.
- `src/` is the package. It must run in Node and the browser: no DOM, no Three.js. Only `src/node.js`, `src/png.js` and `bin/` use Node's modules.
- `web/` is the website. `web/src/studio/` is the studio: `main.js` holds the state, `view.js` draws, `timeline.js` shows keys, `export.js` saves.
- `web/docs/` and `web/public/pictures/` are generated. Edit `docs/*.md` and `scripts/` instead.
- `src/reference.js` is generated from `models/man.glb` by `scripts/reference.js`. Angle 0 means that stance, so changing it changes every clip.
- Before you finish: `npm test`, then `npm run build && npm run test:web`. Look at the pictures in `.test-output/` after any change to the page or the renderer.
- Keep a change small, with a test that fails without it.
