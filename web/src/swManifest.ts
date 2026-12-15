// Build-time helpers for the service worker precache manifest (used by vite.config.ts).
// Pure string functions so they can be unit-tested without a build.

export const SW_BUILD_ID_TOKEN = "'__TEAMAGI_BUILD_ID__'";
export const SW_PRECACHE_TOKEN = '/*__TEAMAGI_PRECACHE__*/[]';

const PRECACHE_EXT = /\.(?:js|css|html|svg|png|webmanifest|json|woff2?)$/;

/**
 * Turn output-dir-relative file names (e.g. "assets/index-abc.js") into the URL list the
 * service worker precaches. Excludes the worker itself, source maps and dotfiles.
 */
export function precacheUrls(files: readonly string[]): string[] {
  const urls = new Set<string>(['/']);
  for (const raw of files) {
    const f = raw.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!f || f === 'sw.js' || f.endsWith('.map')) continue;
    if (f.split('/').some((seg) => seg.startsWith('.'))) continue;
    if (!PRECACHE_EXT.test(f)) continue;
    urls.add('/' + f);
  }
  return [...urls].sort();
}

/**
 * Inject the build id and precache list into the sw.js template. Throws if a token is missing,
 * so a template edit can never silently ship a worker that caches nothing.
 */
export function injectSwManifest(template: string, buildId: string, urls: readonly string[]): string {
  if (!template.includes(SW_BUILD_ID_TOKEN)) throw new Error(`sw.js: missing ${SW_BUILD_ID_TOKEN}`);
  if (!template.includes(SW_PRECACHE_TOKEN)) throw new Error(`sw.js: missing ${SW_PRECACHE_TOKEN}`);
  if (!/^[A-Za-z0-9_-]+$/.test(buildId)) throw new Error(`sw.js: bad build id ${buildId}`);
  return template
    .split(SW_BUILD_ID_TOKEN)
    .join(JSON.stringify(buildId))
    .split(SW_PRECACHE_TOKEN)
    .join(JSON.stringify(urls));
}
