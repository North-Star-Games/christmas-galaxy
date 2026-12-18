# Notes for Claude

Read `README.md`, `CONTRIBUTING.md` and `docs/` first. In short:

- `npm run check` must pass before a pull request (lint, unit tests, build, end-to-end tests). Run `npm run format`.
- In the Claude Code cloud environment, run Playwright with the preinstalled Chromium:
  `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e -- --trace off`.
- Gameplay numbers live in `src/game/rules.js` (pure, unit tested); the design decisions are in
  `docs/GAME_DESIGN.md`. Do not change a documented rule unless asked to, and update the doc when you do.
- Deploys happen only from `main` via GitHub Actions to the `christmas-galaxy` Cloudflare Worker (static assets only).
