import { test, expect } from '@playwright/test';
import { openGame, game, startLevel1 } from './helpers.js';

test.describe('Bauble rescue', () => {
  test('loads the menu without errors', async ({ page }) => {
    const errors = await openGame(page);
    await expect(page).toHaveTitle('Bauble rescue');
    await expect(page.locator('#menu h1')).toHaveText('Bauble rescue');
    await expect(page.locator('#playBtn')).toHaveText('Play level 1');
    const size = await game(page, () => [document.getElementById('c').width, innerWidth]);
    expect(size[0]).toBeGreaterThanOrEqual(size[1]);
    await page.waitForTimeout(500); // let a few frames render
    expect(errors).toEqual([]);
  });

  test('inlines its scripts and styles into the page', async ({ page }) => {
    await openGame(page);
    expect(await page.locator('script[src]').count()).toBe(0);
    expect(await page.locator('link[rel="stylesheet"]:not([href*="fonts.googleapis.com"])').count()).toBe(0);
  });

  test('starts level 1 with one bauble and a full shield', async ({ page }) => {
    const errors = await openGame(page);
    await startLevel1(page);
    await expect(page.locator('#hud')).toHaveClass(/\bon\b/);
    const s = await game(page, () => {
      const b = window.__bauble;
      return {
        level: b.G.level,
        baubles: b.stations.length,
        gens: b.stations[0].gens.length,
        shield: b.P.shield,
        novas: b.G.bombs,
        continues: b.G.continues,
      };
    });
    expect(s).toEqual({ level: 1, baubles: 1, gens: 3, shield: 3, novas: 1, continues: 3 });
    await page.waitForTimeout(1000);
    expect(errors).toEqual([]);
  });

  test('keeps one enemy attacking, spawned in view near the edge of the screen', async ({ page }) => {
    test.setTimeout(40_000);
    const errors = await openGame(page);
    await startLevel1(page);
    await game(page, () => (window.__bauble.P.inv = 999));
    const checkSpawn = async () => {
      await expect.poll(() => game(page, () => window.__bauble.enemies.length), { timeout: 12_000 }).toBe(1);
      const q = await game(page, () => window.__bauble.lastViewSpawn);
      expect(q).not.toBeNull();
      // inside the screen, on the inset edge, away from the rocket
      const edge = Math.min(q.sx, q.W - q.sx, q.sy, q.H - q.sy);
      expect(edge).toBeCloseTo(q.inset, 0);
      expect(q.d).toBeGreaterThan((Math.min(q.W, q.H) / 2 - q.inset) * 0.5);
    };
    await checkSpawn();
    // still only one enemy a few seconds later
    await page.waitForTimeout(4500);
    expect(await game(page, () => window.__bauble.enemies.length)).toBe(1);
    // destroy it: the next one arrives after a gap of a few seconds
    await game(page, () => {
      window.__bauble.enemies[0].hp = 0;
      window.__bauble.enemies[0].silent = true;
    });
    await expect.poll(() => game(page, () => window.__bauble.enemies.length)).toBe(0);
    await page.waitForTimeout(1500);
    expect(await game(page, () => window.__bauble.enemies.length)).toBe(0);
    await checkSpawn();
    expect(errors).toEqual([]);
  });

  test('replaces an enemy that stays out of view a gap after it leaves, without counting it as a kill', async ({
    page,
  }) => {
    test.setTimeout(45_000);
    const errors = await openGame(page);
    await startLevel1(page);
    await game(page, () => (window.__bauble.P.inv = 999));
    await expect.poll(() => game(page, () => window.__bauble.enemies.length), { timeout: 8_000 }).toBe(1);
    const kills = await game(page, () => {
      const b = window.__bauble,
        e = b.enemies[0],
        s = b.stations[0],
        { W, H } = b.view();
      // park it just past the screen corner farthest from the bauble, and keep it there
      const cx = b.cam.x + (Math.sign(b.cam.x - s.x) || 1) * (W / 2 / b.Z + 120),
        cy = b.cam.y + (Math.sign(b.cam.y - s.y) || 1) * (H / 2 / b.Z + 120);
      Object.assign(e, { x: cx, y: cy, spd: 0.01, tag: 'escaped' });
      return b.G.kills;
    });
    await expect
      .poll(() => game(page, () => window.__bauble.enemies.map((e) => e.tag || 'new').join()), { timeout: 25_000 })
      .toBe('new');
    expect(await game(page, () => window.__bauble.G.kills)).toBe(kills);
    expect(errors).toEqual([]);
  });

  test('otherwise sends enemies one at a time, waiting longer the more are alive, up to the tree row cap', async ({
    page,
  }) => {
    test.setTimeout(40_000);
    const errors = await openGame(page);
    await startLevel1(page);
    await game(page, () => {
      const b = window.__bauble;
      b.startLevel(9);
      b.P.inv = 999;
      window.__arrivals = [];
      let n = 0;
      setInterval(() => {
        const m = b.enemies.length;
        if (m > n) window.__arrivals.push({ t: performance.now(), m, from: n });
        n = m;
      }, 50);
    });
    // a dart can dash out of view and leave, so watch the most seen at once rather than the count right now
    await expect
      .poll(() => game(page, () => Math.max(0, ...window.__arrivals.map((q) => q.m))), { timeout: 15_000 })
      .toBe(2);
    await page.waitForTimeout(3000);
    const a = await game(page, () => window.__arrivals);
    expect(Math.max(...a.map((q) => q.m))).toBe(2); // the second tree row allows two
    expect(a.every((q) => q.m === q.from + 1)).toBe(true); // never two at once
    expect(a.every((q, i) => i === 0 || q.t - a[i - 1].t > 2000)).toBe(true);
    // the second enemy waits 1.5 intervals (at least 1.5 x 0.8 x 3.45 s on level 9) after the first
    const second = a.findIndex((q, i) => i > 0 && q.from === 1 && a[i - 1].from === 0);
    if (second > 0) expect(a[second].t - a[second - 1].t).toBeGreaterThan(4000);
    expect(errors).toEqual([]);
  });

  test('with homing missiles, tops enemies up to the tree row cap all at once', async ({ page }) => {
    test.setTimeout(60_000);
    const errors = await openGame(page);
    await startLevel1(page);
    await game(page, () => {
      const b = window.__bauble;
      b.startLevel(9);
      b.P.inv = 999;
      b.P.weapon = 'homing';
      window.__arrivals = [];
      let n = 0;
      setInterval(() => {
        const m = b.enemies.length;
        if (m > n) window.__arrivals.push({ t: performance.now(), m, from: n });
        n = m;
      }, 50);
    });
    // the second tree row allows two, and both arrive together
    await expect.poll(() => game(page, () => window.__bauble.enemies.length), { timeout: 15_000 }).toBe(2);
    let a = await game(page, () => window.__arrivals);
    expect(a[0]).toMatchObject({ from: 0, m: 2 });
    // destroy both: nothing for a moment, then both come back at once
    await game(page, () => {
      for (const e of window.__bauble.enemies) Object.assign(e, { hp: 0, silent: true });
      window.__arrivals = [];
    });
    await page.waitForTimeout(1500);
    expect(await game(page, () => window.__bauble.enemies.length)).toBe(0);
    await expect.poll(() => game(page, () => window.__bauble.enemies.length), { timeout: 12_000 }).toBe(2);
    a = await game(page, () => window.__arrivals);
    expect(a[0]).toMatchObject({ from: 0, m: 2 });
    expect(errors).toEqual([]);
  });

  test('pauses and resumes', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard test');
    await openGame(page);
    await startLevel1(page);
    await page.keyboard.press('p');
    await expect(page.locator('#pause')).toHaveClass(/\bon\b/);
    await page.locator('#resumeBtn').click();
    await expect.poll(() => game(page, () => window.__bauble.G.paused)).toBe(false);
  });

  test('flies with the keyboard', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard test');
    await openGame(page);
    await startLevel1(page);
    const x0 = await game(page, () => window.__bauble.P.x);
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(600);
    await page.keyboard.up('KeyD');
    const x1 = await game(page, () => window.__bauble.P.x);
    expect(x1 - x0).toBeGreaterThan(100);
  });

  test('flies with the touch stick', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch test');
    await openGame(page);
    await page.locator('#playBtn').tap();
    await expect.poll(() => game(page, () => window.__bauble.G.state)).toBe('play');
    const x0 = await game(page, () => window.__bauble.P.x);
    // drag the left (move) stick to the right with a synthetic touch pointer
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    await touch('touchStart', 200, 600);
    for (let i = 1; i <= 5; i++) {
      await touch('touchMove', 200 + i * 14, 600);
      await page.waitForTimeout(30);
    }
    await page.waitForTimeout(600);
    await touch('touchEnd');
    const x1 = await game(page, () => window.__bauble.P.x);
    expect(x1 - x0).toBeGreaterThan(80);
  });

  test('clearing level 1 shows the tree, saves the run and resumes at level 2', async ({ page }) => {
    test.setTimeout(60_000);
    const errors = await openGame(page);
    await startLevel1(page);
    await game(page, () => {
      const b = window.__bauble,
        s = b.stations[0];
      b.P.inv = 99; // keep the rocket safe while the generators go down
      for (const gn of s.gens) {
        gn.hp = 0;
        b.killGen(s, gn);
      }
    });
    await expect.poll(() => game(page, () => window.__bauble.G.state), { timeout: 20_000 }).toMatch(/tree|win/);
    await expect(page.locator('#win')).toHaveClass(/\bon\b/, { timeout: 30_000 });
    await expect(page.locator('#winTitle')).toHaveText('Level 1 cleared!');
    await expect(page.locator('#nextBtn')).toHaveText('Level 2');
    const run = await game(page, () => JSON.parse(localStorage.getItem('bauble-run')));
    expect(run).toMatchObject({ level: 2, continues: 3, bombs: 1, freed: 1 });
    await page.reload();
    await expect(page.locator('#playBtn')).toHaveText('Resume level 2');
    expect(errors).toEqual([]);
  });

  test('a hit while carrying a power-up costs only the power-up', async ({ page }) => {
    const errors = await openGame(page);
    await startLevel1(page);
    await game(page, () => {
      const b = window.__bauble;
      b.takeWeapon('spread');
      b.P.inv = 0;
      b.enemyShotTest(b.P.x - 60, b.P.y, 0, 400);
    });
    await expect.poll(() => game(page, () => window.__bauble.P.weapon)).toBeNull();
    expect(await game(page, () => window.__bauble.P.shield)).toBe(3);
    // without a power-up the next hit takes a shield point
    await game(page, () => {
      const b = window.__bauble;
      b.P.inv = 0;
      b.enemyShotTest(b.P.x - 60, b.P.y, 0, 400);
    });
    await expect.poll(() => game(page, () => window.__bauble.P.shield)).toBe(2);
    expect(errors).toEqual([]);
  });

  test('regular shots get a slight aim assist, power-up shots do not', async ({ page }) => {
    const errors = await openGame(page);
    await startLevel1(page);
    const r = await game(page, () => {
      const b = window.__bauble,
        { G, P } = b,
        s = b.stations[G.si],
        away = Math.atan2(P.y - s.y, P.x - s.x),
        phase = G.phase;
      // one still enemy just off the line of fire, away from the bauble; the generators are left out of the test
      b.enemies.length = 0;
      b.spawnTest('drone');
      const e = b.enemies.at(-1);
      P.vx = P.vy = 0;
      P.aimA = away;
      const at = (d, side) => ({
        x: P.x + Math.cos(away) * d - Math.sin(away) * side,
        y: P.y + Math.sin(away) * d + Math.cos(away) * side,
      });
      const shoot = (off, o) => {
        Object.assign(e, at(320, 22), { vx: 0, vy: 0 });
        b.shootPlayer(off, o);
        const q = b.pb.at(-1);
        return { a: Math.atan2(q.vy, q.vx), toEnemy: Math.atan2(e.y - q.y, e.x - q.x) };
      };
      G.phase = 'transit';
      const shot = shoot();
      const spread = shoot(0, { kind: 'spread', dmg: 0.4, life: 0.6 });
      Object.assign(e, at(320, 120));
      b.shootPlayer();
      const far = Math.atan2(b.pb.at(-1).vy, b.pb.at(-1).vx);
      G.phase = phase;
      const diff = (x, y) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y)));
      return {
        assisted: diff(shot.a, shot.toEnemy),
        moved: diff(shot.a, away),
        spread: diff(spread.a, away),
        far: diff(far, away),
      };
    });
    expect(r.assisted).toBeLessThan(0.002);
    expect(r.moved).toBeGreaterThan(0.03);
    expect(r.spread).toBeLessThan(1e-9);
    expect(r.far).toBeLessThan(1e-9);
    expect(errors).toEqual([]);
  });

  test('a destroyed rocket is game over with continues', async ({ page }) => {
    test.setTimeout(30_000);
    await openGame(page);
    await startLevel1(page);
    await game(page, () => {
      const b = window.__bauble;
      b.P.inv = 0;
      b.P.shield = 1;
      b.enemyShotTest(b.P.x - 60, b.P.y, 0, 400);
    });
    await expect(page.locator('#over')).toHaveClass(/\bon\b/, { timeout: 10_000 });
    await expect(page.locator('#overTitle')).toHaveText('Rocket destroyed');
    await expect(page.locator('#contBtn')).toHaveText('Continue (3 left)');
    await page.locator('#contBtn').click();
    await expect
      .poll(() => game(page, () => [window.__bauble.G.state, window.__bauble.G.continues, window.__bauble.P.shield]))
      .toEqual(['play', 2, 3]);
  });
});
