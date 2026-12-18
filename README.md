# Christmas galaxy: Bauble rescue

A colourful 2D space shooter for the browser. Gloomy machines have trapped the Christmas tree baubles inside force
fields: fly your little rocket in, blast every force field generator, set the baubles free and restore all 30 of them
on the Christmas tree galaxy.

- Plays on iPad and phones (twin-stick touch), with a gamepad, or with mouse and keyboard.
- Installable as an app (PWA) and playable offline once loaded.
- No art or sound files: every sprite, texture and sound is generated in code.

## Play

The `main` branch is deployed automatically to the `christmas-galaxy` Cloudflare Worker. Open the worker's URL (shown on
the latest **CI/CD** run and on the repository's _production_ environment).

To install it:

- **iPad / iPhone (Safari):** Share → **Add to Home Screen**.
- **Chrome / Edge (desktop or Android):** the install icon in the address bar, or menu → **Install app**.

### Controls

| Input            | Move                                | Aim and shoot                          | Star nova        | Pause    |
| ---------------- | ----------------------------------- | -------------------------------------- | ---------------- | -------- |
| Touch            | left thumb stick (further = faster) | right thumb stick (touching it shoots) | gold star button | ⏸ button |
| Gamepad          | left stick                          | right stick (RT or RB also shoot)      | B                | Start    |
| Mouse + keyboard | W A S D or arrow keys               | mouse aims, left button shoots         | Space            | P        |

## Develop

Requires Node.js 22.19 or newer (see `.nvmrc`).

```sh
npm install
npm run dev          # local dev server with hot reload, http://localhost:5173
npm run build        # production build into dist/
npm run preview      # serve dist/ at http://localhost:4173
```

### Checks

```sh
npm run lint          # ESLint
npm run format        # Prettier (format:check only checks)
npm test              # unit tests (Vitest)
npm run test:e2e      # end-to-end tests in Chromium (Playwright), against the build
npm run check         # all of the above, in CI order
```

The first end-to-end run needs a browser: `npx playwright install chromium` (or set `PW_CHROMIUM_PATH` to an existing
Chromium binary).

## Project layout

```
index.html              page markup (menus, HUD); loads src/main.js
src/
  main.js               game engine: state, input, simulation, rendering, UI
  audio.js              synthesised sound effects and music (Web Audio)
  pwa.js                service worker registration
  sw.js                 service worker (offline cache), stamped with a build id
  styles.css            menus and HUD
  game/rules.js         game rules and difficulty curves (pure, unit tested)
  game/layout.js        where the generators and shield generators sit, without overlaps
  game/palettes.js      sky, bauble and crystal colours per level
  game/storage.js       saved run, checkpoint, best score, settings (localStorage)
  lib/math.js           math and geometry helpers
  lib/noise.js          Perlin noise for the nebula and black hole textures
  lib/sky.js            the coloured sky behind everything, painted and dithered once
public/                 copied as is: PWA manifest, icons, Cloudflare _headers
scripts/make-icons.mjs  renders public/icons/icon.svg to the PNG icons
tests/unit/             Vitest unit tests
tests/e2e/              Playwright end-to-end tests
docs/                   architecture, game design and deployment notes
```

The build (`vite build`) inlines all scripts and styles into one self-contained `dist/index.html`, which also works when
opened straight from disk. The manifest, icons and service worker sit next to it.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): how the code is organised and how a frame runs.
- [Game design](docs/GAME_DESIGN.md): the rules and the decisions behind them.
- [Deployment](docs/DEPLOYMENT.md): CI/CD, Cloudflare setup and releasing.
- [Contributing](CONTRIBUTING.md): workflow and conventions.
