# Contributing

Open an issue before a large change, so we can agree on it first. Small fixes can go straight to a pull request.

1. Branch from `main`. One subject per branch.
2. Keep commits small, each with its test.
3. Run `npm test`, and `npm run build && npm run test:web` if you touched `web/` or `src/`. The second needs `npx playwright install chromium` once.
4. In the pull request, say what changed and how you checked it. For anything visible, add a picture.

`AGENTS.md` says where things are. New models are welcome as recipes (see `docs/new-models.md`) and must be free to release under CC0.
