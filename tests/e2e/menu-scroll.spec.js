import { test, expect } from '@playwright/test';
import { openGame } from './helpers.js';

// A Pixel-class phone (about 412 x 923 CSS px), in portrait with the browser bars showing and in landscape.
// The menu card is taller than these screens, so it must start at the top and scroll down to its last line.
const PHONES = [
  { name: 'portrait', width: 412, height: 780 },
  { name: 'landscape', width: 923, height: 412 },
];

for (const vp of PHONES) {
  test.describe(`menu on a phone in ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: true });

    test('shows the title at the top and scrolls to the last line', async ({ page }) => {
      await openGame(page);
      const menu = page.locator('#menu');
      const fits = await menu.evaluate((o) => {
        o.scrollTop = 0;
        const top = o.querySelector('h1').getBoundingClientRect().top;
        return { top, overflows: o.scrollHeight > o.clientHeight };
      });
      expect(fits.overflows).toBe(true);
      expect(fits.top).toBeGreaterThanOrEqual(0);

      const bottom = await menu.evaluate((o) => {
        o.scrollTop = o.scrollHeight;
        return o.querySelector('.card').getBoundingClientRect().bottom - o.getBoundingClientRect().bottom;
      });
      expect(bottom).toBeLessThanOrEqual(0);
    });
  });
}
