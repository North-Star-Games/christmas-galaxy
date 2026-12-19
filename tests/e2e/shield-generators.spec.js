import { test, expect } from '@playwright/test';
import { openGame, game, startLevel1 } from './helpers.js';

// fire a few point-blank shots at a generator from outside its shield bubble, away from its shield generators
const shootAt = (page, gi) =>
  game(
    page,
    (gi) => {
      const b = window.__bauble,
        s = b.stations[0],
        gn = s.gens[gi];
      b.P.inv = 99;
      for (const e of b.enemies) e.hp = 0;
      // the direction around the generator farthest from its shield generators and from the bauble
      let best = 0,
        bestD = -1;
      for (let k = 0; k < 36; k++) {
        const a = (k / 36) * Math.PI * 2,
          x = gn.x + Math.cos(a) * 75,
          y = gn.y + Math.sin(a) * 75;
        const d = Math.min(
          ...gn.wards.filter((w) => w.hp > 0).map((w) => Math.hypot(w.x - x, w.y - y)),
          Math.hypot(s.x - x, s.y - y) - s.fieldR,
        );
        if (d > bestD) {
          bestD = d;
          best = a;
        }
      }
      b.P.x = gn.x + Math.cos(best) * 75;
      b.P.y = gn.y + Math.sin(best) * 75;
      b.P.aimA = best + Math.PI;
      for (let i = 0; i < 6; i++) b.shootPlayer();
    },
    gi,
  );

test('from the second tree row, shield generators protect a generator until they are destroyed', async ({ page }) => {
  test.setTimeout(30_000);
  const errors = await openGame(page);
  await startLevel1(page);
  const info = await game(page, () => {
    const b = window.__bauble;
    b.startLevel(9);
    const s = b.stations[0];
    return { guarded: s.gens.filter((g) => g.wards.length).map((g) => s.gens.indexOf(g)), wards: s.wards.length };
  });
  expect(info.guarded).toHaveLength(1);
  expect(info.wards).toBe(3);
  const gi = info.guarded[0];

  // shots bounce off the bubble while its shield generators stand
  await shootAt(page, gi);
  await page.waitForTimeout(400);
  expect(await game(page, (gi) => window.__bauble.stations[0].gens[gi].hp, gi)).toBe(
    await game(page, (gi) => window.__bauble.stations[0].gens[gi].max, gi),
  );

  // knock out the shield generators: the bubble drops, earning one shield point, then the same shots hurt it
  const shields = await game(page, () => {
    const b = window.__bauble,
      s = b.stations[0];
    b.P.shield = 2; // below the 3-point cap of the first two tree rows
    const seen = [];
    for (const w of s.wards) {
      b.killWard(s, w);
      seen.push(b.P.shield);
    }
    return seen;
  });
  expect(shields).toEqual([2, 2, 3]);
  await shootAt(page, gi);
  await expect
    .poll(() =>
      game(page, (gi) => window.__bauble.stations[0].gens[gi].max - window.__bauble.stations[0].gens[gi].hp, gi),
    )
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
