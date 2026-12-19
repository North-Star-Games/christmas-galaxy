import { test, expect } from '@playwright/test';
import { openGame, game, startLevel1 } from './helpers.js';

test('a bomber fires its first spread as soon as it is in view with a clear line of fire', async ({ page }) => {
  test.setTimeout(30_000);
  const errors = await openGame(page);
  await startLevel1(page);
  const placed = await game(page, () => {
    const b = window.__bauble;
    b.startLevel(9);
    b.P.inv = 999;
    for (const e of b.enemies) Object.assign(e, { hp: 0, silent: true });
    // on the far side of the rocket from the bauble, so nothing stands between them
    const s = b.stations[0],
      dx = b.P.x - s.x,
      dy = b.P.y - s.y,
      d = Math.hypot(dx, dy),
      { W, H } = b.view(),
      // as far out as the view allows in that direction, 40 px inside its edge
      reach = Math.min(
        Math.abs(dx) > 1 ? (W / 2 - 40) / b.Z / (Math.abs(dx) / d) : Infinity,
        Math.abs(dy) > 1 ? (H / 2 - 40) / b.Z / (Math.abs(dy) / d) : Infinity,
      ),
      at = { x: b.cam.x + (dx / d) * reach, y: b.cam.y + (dy / d) * reach };
    b.spawnTest('bomber', at);
    const e = b.enemies[b.enemies.length - 1];
    return { ft: e.ft, fired: !!e.fired };
  });
  expect(placed.ft).toBe(0);
  expect(placed.fired).toBe(false);
  // on the next frames, not seconds later
  await expect
    .poll(() => game(page, () => window.__bauble.enemies.some((e) => e.type === 'bomber' && e.hp > 0 && e.fired)), {
      timeout: 500,
      intervals: [16],
    })
    .toBe(true);
  expect(errors).toEqual([]);
});
