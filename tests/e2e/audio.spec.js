import { test, expect } from '@playwright/test';
import { openGame, game, startLevel1 } from './helpers.js';

const audio = (page) => game(page, () => window.__bauble.audioInfo());

/** Pretends the page went to the background (screen lock, app switch) or came back. */
const setHidden = (page, hidden) =>
  game(
    page,
    (h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    },
    hidden,
  );

test.describe('Sound', () => {
  test('starts on the first play and comes back after a screen lock', async ({ page, isMobile }) => {
    const errors = await openGame(page);
    expect(await audio(page)).toMatchObject({ state: 'none', generation: 0 });
    await startLevel1(page);
    await expect.poll(() => audio(page)).toEqual({ state: 'running', stale: false, generation: 1 });

    // lock the screen: the game pauses and the audio context is no longer trusted
    await setHidden(page, true);
    await expect(page.locator('#pause')).toHaveClass(/\bon\b/);
    expect((await audio(page)).stale).toBe(true);

    // unlock and resume: the tap brings up a fresh, running audio context
    await setHidden(page, false);
    if (isMobile) await page.locator('#resumeBtn').tap();
    else await page.locator('#resumeBtn').click();
    await expect.poll(() => game(page, () => window.__bauble.G.paused)).toBe(false);
    await expect.poll(() => audio(page)).toEqual({ state: 'running', stale: false, generation: 2 });

    // later taps leave a healthy context alone
    await page.locator('#pauseBtn').click();
    await page.locator('#resumeBtn').click();
    expect((await audio(page)).generation).toBe(2);
    await page.waitForTimeout(500); // music keeps scheduling on the new context without errors
    expect(errors).toEqual([]);
  });
});
