# Architecture

Bauble rescue is a single-page canvas game written in plain JavaScript (ES modules), built with Vite. There is no
framework and no runtime dependency.

## Modules

| Module                 | Responsibility                                                               | DOM?  | Tested by  |
| ---------------------- | ---------------------------------------------------------------------------- | ----- | ---------- |
| `src/lib/math.js`      | math helpers, seeded PRNG (`mulberry`), ray, segment and intercept geometry  | no    | unit       |
| `src/lib/noise.js`     | seeded Perlin noise and fBm for procedural textures                          | no    | unit       |
| `src/lib/sky.js`       | the sky gradient and glows, in floating point with one pass of random grain  | no    | unit       |
| `src/game/rules.js`    | every rule and difficulty curve as a pure function of the level              | no    | unit       |
| `src/game/layout.js`   | where generators and shield generators sit around a bauble, without overlaps | no    | unit       |
| `src/game/palettes.js` | sky palettes, bauble looks, generator crystal colours                        | no    | unit       |
| `src/game/storage.js`  | the saved game in `localStorage`, safe when storage is blocked               | no    | unit       |
| `src/audio.js`         | Web Audio synthesis: sound effects (`SFX`), music, engine hum, mute          | audio | end-to-end |
| `src/pwa.js`, `sw.js`  | service worker registration and the offline cache                            | yes   | end-to-end |
| `src/main.js`          | the engine: game state, input, entities, AI, camera, rendering, menus        | yes   | end-to-end |

The rule of thumb: anything that is a number or a decision about the game (how many baubles, enemies, generators, how
fast, when a nova is earned) belongs in `rules.js` with a unit test, and `main.js` calls it. Anything that draws,
listens to input or keeps per-frame state stays in `main.js`.

**Audio and screen locks.** iPadOS cuts the Web Audio context off when the screen locks or the app goes to the
background: it comes back `interrupted`, or `running` but silent, and `resume()` does not reliably fix it. So
`audio.js` marks the context stale whenever the page is hidden (or the context leaves `running` by itself), and the
next tap, click or key press closes it and builds a fresh one (`watchAudioLifecycle`). The game pauses when hidden, so
that tap is usually the Resume button.

## The engine (`src/main.js`)

`main.js` is organised in sections marked `// ---------- name ----------`:

1. **screen**: canvas sizing (`W`, `H`, device pixel ratio, world-to-screen scale `BASE`).
2. **sprites**: cached offscreen canvases: glows, baubles, the force field hex pattern, planets, nebulae, black holes.
3. **state**: the global game state `G`, the player rocket `P`, and the entity lists (`stations` are the baubles with
   their generators and shield generators (`wards`), `enemies`, `eb` enemy bullets, `pb` player bullets, `parts` particles, `pickups`).
4. **input**: pointer (touch twin-stick and mouse), keyboard; the gamepad is polled each frame.
5. **UI**: the menu, pause, game over and level cleared overlays (HTML in `index.html`).
6. **spawning / update**: enemies, weapons and power-ups, bullets, collisions, cover and line of sight, generators,
   freeing a bauble, the camera, the starwind transit between baubles.
7. **draw**: background parallax layers, baubles, generators, rocket, enemies, bullets, particles, HUD, touch sticks.
8. **Christmas tree galaxy**: the zoom-out tree shown after each level.
9. **star nova** and **gamepad**, then the main loop.

### A frame

`requestAnimationFrame` calls `frame()`, which polls the gamepad, runs `update(dt)` (split in two steps when the frame
was long, and capped at 50 ms so a background tab can't make the game jump), schedules music, then calls `draw()`.

`G.state` is one of `menu`, `play`, `over`, `tree`, `win`. During `play`, `G.phase` moves through `fight` (destroy the
generators) → `freeing` (the bauble pops free) → `transit` (the starwind scrolls to the next bauble) → `fight` …, and
after the last bauble → `done` → the tree screen.

### Levels

Levels are procedural but deterministic: `buildLevel(L)` seeds `mulberry(L * 977 + 13)`, so a level always has the
same baubles, sizes and generator layout. The camera keeps a constant zoom and the flight area is fitted to the screen
(`fitStation`, which calls `layoutGenerators` in `src/game/layout.js`), so generator positions depend on the screen size
as well.

### Debug hook

`window.__bauble` exposes the game state and a few helpers (`startLevel`, `killGen`, `spawnTest`, `enemyShotTest`,
`takeWeapon`, `spawnPowerup`, …). The end-to-end tests drive the game through it. It is harmless in production.

## Build

`vite build` with `vite-plugin-singlefile` inlines the JavaScript and CSS into `dist/index.html`. A small plugin in
`vite.config.js` writes `dist/sw.js` from `src/sw.js`, replacing `__BUILD_ID__` with a hash of the built page, so each
deploy gets a fresh offline cache. Everything in `public/` is copied to `dist/` as is.

### Service worker

- The page: network first (a new deploy shows up on the next load), cached copy when offline.
- Manifest and icons: cache first.
- Google Fonts: served from cache and refreshed in the background, so the Fredoka font also works offline.

## Saved data

`localStorage` keys (kept from the original single-file build so old saves still load):

| Key                 | Content                                                                     |
| ------------------- | --------------------------------------------------------------------------- |
| `bauble-run`        | the run in progress (level, continues, score, shield, novas, baubles freed) |
| `bauble-checkpoint` | first level of the first unfinished tree row                                |
| `bauble-best`       | best score and level, and whether the galaxy was saved                      |
| `bauble-sticks`     | where the touch sticks rest                                                 |
| `bauble-muted`      | sound on or off                                                             |
