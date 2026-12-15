import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { injectSwManifest, precacheUrls } from './src/swManifest';

/** List every file under dir (relative paths, forward slashes). */
function walk(dir: string, root = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name), root) : [relative(root, join(dir, e.name)).split('\\').join('/')],
  );
}

/**
 * After the bundle is written, stamp dist/sw.js with the exact hashed asset list and a build id
 * derived from the output's contents. A new deploy therefore changes sw.js bytes, which is what
 * makes the browser install the new worker (and precache the new assets) atomically.
 */
function swPrecacheManifest(): Plugin {
  let outDir = '';
  return {
    name: 'teamagi-sw-precache-manifest',
    apply: 'build',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    writeBundle() {
      const files = walk(outDir);
      const urls = precacheUrls(files);
      const h = createHash('sha256');
      for (const f of files.filter((f) => f !== 'sw.js').sort()) h.update(f).update('\0').update(readFileSync(join(outDir, f)));
      const buildId = h.digest('hex').slice(0, 16);
      const swPath = join(outDir, 'sw.js');
      writeFileSync(swPath, injectSwManifest(readFileSync(swPath, 'utf8'), buildId, urls));
      this.info(`sw.js: build ${buildId}, ${urls.length} precache URLs`);
    },
  };
}

export default defineConfig({
  plugins: [react(), swPrecacheManifest()],
  build: {
    outDir: '../server/internal/web/dist',
    emptyOutDir: true,
  },
  server: {
    proxy: { '/api': 'http://127.0.0.1:8080' },
  },
  test: { environment: 'jsdom', globals: true },
});
