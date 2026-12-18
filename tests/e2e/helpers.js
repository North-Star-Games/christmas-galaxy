import { expect } from '@playwright/test';

/** Opens the game with a clean save and fails the test on any page error or console error. */
export async function openGame(page, { clearStorage = true } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // the web font is optional: the game falls back to system fonts when offline
    const where = `${m.text()} ${m.location()?.url ?? ''}`;
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)\.com/.test(where)) errors.push(`console: ${where}`);
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  if (clearStorage)
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('kept')) {
        localStorage.clear();
        sessionStorage.setItem('kept', '1');
      }
    });
  await page.goto('/');
  await expect(page.locator('#menu')).toHaveClass(/\bon\b/);
  await page.waitForFunction(() => !!window.__bauble);
  return errors;
}

/** Reads a value from the game's debug hook. */
export const game = (page, fn, arg) => page.evaluate(fn, arg);

export async function startLevel1(page) {
  await page.locator('#playBtn').click();
  await expect.poll(() => game(page, () => window.__bauble.G.state)).toBe('play');
}
