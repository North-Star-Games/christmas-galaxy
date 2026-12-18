import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Emits dist/sw.js from src/sw.js, stamped with a hash of the built page so every
// deploy gets its own offline cache.
function serviceWorker() {
  let outDir = 'dist';
  return {
    name: 'bauble-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async writeBundle() {
      const html = await readFile(resolve(outDir, 'index.html'));
      const id = createHash('sha256').update(html).digest('hex').slice(0, 12);
      const sw = await readFile(resolve(import.meta.dirname, 'src/sw.js'), 'utf8');
      await writeFile(resolve(outDir, 'sw.js'), sw.replaceAll('__BUILD_ID__', id));
    },
  };
}

// The game page is built as ONE self-contained HTML file (dist/index.html): its
// scripts and styles are inlined, so the same file also works opened from disk or
// shared directly. Next to it, public/ adds the PWA manifest, icons and headers,
// and the plugin above adds the service worker.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile({ removeViteModuleLoader: true }), serviceWorker()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    cssCodeSplit: false,
  },
  test: {
    include: ['tests/unit/**/*.test.js'],
    environment: 'node',
  },
});
