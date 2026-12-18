# Contributing

## Workflow

1. Branch from `main`.
2. Make the change, with tests: rules and helpers get unit tests in `tests/unit/`, player-visible behaviour gets an
   end-to-end test in `tests/e2e/` where practical.
3. Run `npm run check` (lint, unit tests, build, end-to-end tests) and `npm run format`.
4. Open a pull request. CI runs the same checks and uploads a preview version of the worker.
5. Merging to `main` deploys to production.

## Conventions

- Plain JavaScript ES modules, no framework, no runtime dependencies. Formatting is Prettier (`.prettierrc.json`),
  linting is ESLint (`eslint.config.js`).
- Game rules and numbers go in `src/game/rules.js` as pure functions of the level, with tests; `src/main.js` calls
  them. Keep `docs/GAME_DESIGN.md` in step when a rule changes.
- No asset files for art or sound: sprites, textures and sounds are generated in code. Icons are the exception: edit
  `public/icons/icon.svg` and run `npm run icons`.
- The game must keep working on touch (iPad), gamepad and mouse plus keyboard, in portrait and landscape.
- Keep the existing `localStorage` keys (`src/game/storage.js`) so saved games survive updates.
- The built page must stay self-contained (`dist/index.html` inlines its scripts and styles); a test checks this.
