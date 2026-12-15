import { describe, expect, it } from 'vitest';
import template from '../public/sw.js?raw';
import { SW_BUILD_ID_TOKEN, SW_PRECACHE_TOKEN, injectSwManifest, precacheUrls } from './swManifest';

describe('service worker precache manifest', () => {
  it('lists hashed assets, shell and lazy chunks; skips sw.js, maps and dotfiles', () => {
    const urls = precacheUrls([
      'index.html',
      'assets/index-BpedPeS8.js',
      'assets/LessonPlayer-BwKtiSGD.js',
      'assets/index-ISkwKTCH.css',
      'assets/index-BpedPeS8.js.map',
      'manifest.webmanifest',
      'icon.svg',
      'sw.js',
      '.gitkeep',
    ]);
    expect(urls).toEqual([
      '/',
      '/assets/LessonPlayer-BwKtiSGD.js',
      '/assets/index-BpedPeS8.js',
      '/assets/index-ISkwKTCH.css',
      '/icon.svg',
      '/index.html',
      '/manifest.webmanifest',
    ]);
  });

  it('the real public/sw.js template carries both tokens and stamps into valid JS', () => {
    expect(template).toContain(SW_BUILD_ID_TOKEN);
    expect(template).toContain(SW_PRECACHE_TOKEN);
    const out = injectSwManifest(template, 'abc123', ['/', '/assets/a-1.js']);
    expect(out).not.toContain('__TEAMAGI_');
    expect(out).toContain(`const BUILD_ID = "abc123";`);
    expect(out).toContain(`const PRECACHE = ["/","/assets/a-1.js"];`);
    // Parses as a script (syntax only; nothing is executed).
    expect(() => new Function(out)).not.toThrow();
  });

  it('a different build id changes the worker bytes (so browsers pick up the update)', () => {
    const a = injectSwManifest(template, 'aaaa', ['/']);
    const b = injectSwManifest(template, 'bbbb', ['/']);
    expect(a).not.toEqual(b);
  });

  it('fails loudly if the template lost a token or the id is unsafe', () => {
    expect(() => injectSwManifest('const x = 1;', 'abc', [])).toThrow(/missing/);
    expect(() => injectSwManifest(template, "x'; evil()", [])).toThrow(/bad build id/);
  });
});
