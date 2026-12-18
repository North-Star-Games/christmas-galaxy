import { test, expect } from '@playwright/test';
import { openGame } from './helpers.js';

// The game must be installable as a PWA (S plays it from the iPad home screen).
test.describe('installable web app', () => {
  test.skip(({ isMobile }) => isMobile, 'service worker checks run once, on desktop');

  test('links a valid manifest with installable icons', async ({ page, request }) => {
    await openGame(page);
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    const res = await request.get(new URL(href, page.url()).href);
    expect(res.ok()).toBe(true);
    const m = await res.json();
    expect(m).toMatchObject({ name: 'Bauble rescue', start_url: './', display: 'fullscreen' });
    const sizes = m.icons.map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true);
    for (const icon of m.icons) {
      const r = await request.get(new URL(icon.src, res.url()).href);
      expect(r.ok(), icon.src).toBe(true);
    }
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
    const apple = await request.get(new URL('icons/apple-touch-icon.png', page.url()).href);
    expect(apple.ok()).toBe(true);
  });

  test('registers a service worker and plays offline', async ({ page, context }) => {
    await openGame(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 10_000 }).toBe(true);
    const sw = await page.evaluate(() => fetch('./sw.js').then((r) => r.text()));
    expect(sw).not.toContain('__BUILD_ID__');
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#menu h1')).toHaveText('Bauble rescue');
    await page.locator('#playBtn').click();
    await expect.poll(() => page.evaluate(() => window.__bauble.G.state)).toBe('play');
    await context.setOffline(false);
  });
});
