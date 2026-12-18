// Renders public/icons/icon.svg to the PNG sizes the web app manifest and iOS need.
// Run with `npm run icons` after changing the SVG; the PNGs are committed.
// Set PW_CHROMIUM_PATH to use a preinstalled Chromium.
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../public/icons/', import.meta.url));
const svg = await readFile(dir + 'icon.svg', 'utf8');
const targets = [
  { file: 'icon-192.png', size: 192, pad: 0 },
  { file: 'icon-512.png', size: 512, pad: 0 },
  // maskable: the platform may crop to a circle, so the art shrinks into the safe zone
  // while the sky background still fills the whole square
  { file: 'icon-maskable-512.png', size: 512, pad: 0.1 },
  { file: 'apple-touch-icon.png', size: 180, pad: 0 },
];

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
const page = await browser.newPage();
for (const { file, size, pad } of targets) {
  await page.setViewportSize({ width: size, height: size });
  const k = 1 - pad * 2;
  const art = pad
    ? svg.replace(
        /(<rect [^>]*\/>)([\s\S]*)(<\/svg>)/,
        `$1<g transform="translate(256 256) scale(${k}) translate(-256 -256)">$2</g>$3`,
      )
    : svg;
  await page.setContent(
    `<body style="margin:0"><img src="data:image/svg+xml;base64,${Buffer.from(art).toString('base64')}" width="${size}" height="${size}" style="display:block"></body>`,
  );
  await page.waitForFunction(() => document.images[0].complete);
  await writeFile(dir + file, await page.screenshot({ type: 'png', omitBackground: false }));
  console.log('wrote', file);
}
await browser.close();
