import { test, expect } from '@playwright/test';
import { openGame, game, startLevel1 } from './helpers.js';

test('each bauble counts down 10 s (level 1) to 5 s (level 30) per generator; at 0 a bomber arrives and enemies come twice as often', async ({
  page,
}) => {
  test.setTimeout(30_000);
  const errors = await openGame(page);
  // the menu shows level 1 behind it, where nothing counts down
  await page.waitForTimeout(600);
  expect(await game(page, () => window.__bauble.stations[0].clock)).toBe(30);
  await startLevel1(page);

  // level 9: 4 generators and 3 shield generators on each of its two baubles, at 10 - 8 x 5/29 s each: about 60.3 s
  const start = await game(page, () => {
    const b = window.__bauble;
    b.startLevel(9);
    b.P.inv = 999;
    return b.stations.map((s) => s.clock);
  });
  const full = 7 * (10 - (8 * 5) / 29);
  expect(start).toHaveLength(2);
  for (const clock of start) expect(clock).toBeCloseTo(full, 6);
  await expect.poll(() => game(page, () => window.__bauble.stations[0].clock)).toBeLessThan(full - 0.1);
  // only the bauble being fought at counts down
  expect(await game(page, () => window.__bauble.stations[1].clock)).toBeCloseTo(full, 6);

  // with the tree row's cap of two already full and a bomber about, time runs out
  await game(page, () => {
    const b = window.__bauble;
    for (const e of b.enemies) Object.assign(e, { hp: 0, silent: true });
    b.spawnTest('bomber');
    b.spawnTest('drone');
    b.stations[0].clock = 0.05;
  });
  await expect.poll(() => game(page, () => window.__bauble.stations[0].timeUp)).toBe(true);
  // one bomber warps in at once, at the fringe of the view, cap and bomber limit notwithstanding
  const after = await game(page, () => {
    const b = window.__bauble,
      live = b.enemies.filter((e) => e.hp > 0);
    return {
      bombers: live.filter((e) => e.type === 'bomber').length,
      live: live.length,
      spawn: b.lastViewSpawn,
      banner: b.G.banner?.title,
    };
  });
  expect(after.bombers).toBe(2);
  expect(after.live).toBe(3);
  expect(after.banner).toBe("Time's up!");
  const { sx, sy, W, H, inset } = after.spawn;
  expect(Math.min(sx, W - sx, sy, H - sy)).toBeCloseTo(inset, 0);

  // and only once
  await page.waitForTimeout(500);
  expect(await game(page, () => window.__bauble.enemies.filter((e) => e.hp > 0 && e.type === 'bomber').length)).toBe(2);

  // the wait for the next enemy is now half of what it was: base interval 3.45 s x random roll / 2, x the alive count
  await game(page, () => {
    for (const e of window.__bauble.enemies) Object.assign(e, { hp: 0, silent: true });
  });
  await expect
    .poll(() =>
      game(page, () => {
        const s = window.__bauble.stations[0],
          live = window.__bauble.enemies.filter((e) => e.hp > 0).length;
        return s.spawnGap / (s.gapRoll * (1 + 0.5 * live));
      }),
    )
    .toBeCloseTo((4 - (8 * 2) / 29) / 2, 2);
  expect(errors).toEqual([]);
});
