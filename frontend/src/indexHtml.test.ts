import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The shell must not point at another origin (SCRUM-293): `style-src 'self'` and `script-src 'self'`
 * refuse a CDN stylesheet or bundle, and a blocked stylesheet leaves Leaflet with no layout rules at
 * all - the map piles its tiles in one corner and the barbs never draw.
 *
 * The file is read from the working directory (the `frontend` package) rather than from
 * `import.meta.url`: under the jsdom environment that URL is an `http://localhost/` one, not a file.
 */
function readShell(): string {
  const candidates = [resolve(process.cwd(), 'index.html'), resolve(process.cwd(), '..', 'index.html')];
  const path = candidates.find((candidate) => existsSync(candidate));
  if (!path) throw new Error(`index.html not found from ${process.cwd()}`);
  return readFileSync(path, 'utf8');
}

const html = readShell();

describe('index.html', () => {
  it('loads every stylesheet and script from the app itself', () => {
    // Only stylesheets and scripts: the preconnect and dns-prefetch hints name other origins on
    // purpose, and a regex over every href would read them as a blocked dependency (SCRUM-525).
    const external = [
      ...html.matchAll(/<link[^>]+rel="stylesheet"[^>]*href="(https?:\/\/[^"]+)"/g),
      ...html.matchAll(/<script[^>]+src="(https?:\/\/[^"]+)"/g),
    ].map((match) => match[1]);

    expect(external).toEqual([]);
  });

  it('opens the tile connection before the map asks for a tile (SCRUM-525)', () => {
    // CARTO is the default base and the substrate under every chart, so it gets a real connection;
    // the two fallbacks only need their name resolved.
    expect(html).toContain('<link rel="preconnect" href="https://basemaps.cartocdn.com" crossorigin />');
    expect(html).toContain('<link rel="dns-prefetch" href="https://server.arcgisonline.com" />');
    expect(html).toContain('<link rel="dns-prefetch" href="https://tile.openstreetmap.org" />');
  });

  it('opts into the safe-area inset the shell pads for (SCRUM-532)', () => {
    // `env(safe-area-inset-top)` is 0 unless the viewport opts into `cover`, so the padding the
    // shell applies (SCRUM-521) never applied in Safari: on an iPad the header was drawn under the
    // top bar, and the feedback dialog under it too.
    expect(html).toMatch(/<meta name="viewport" content="[^"]*viewport-fit=cover/);
  });

  it('keeps Leaflet out of the shell, since main.tsx imports its CSS', () => {
    expect(html).not.toContain('leaflet.css');
  });

  it('declares the web app manifest and the dark browser chrome (SCRUM-523)', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<meta name="theme-color" content="#0d1117" />');
  });

  it('ships a manifest that adds the map to a home screen (SCRUM-523)', () => {
    const manifest = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public', 'manifest.webmanifest'), 'utf8'),
    );

    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.theme_color).toBe('#0d1117');
    // The icon is the favicon's own glyph, so the installed app is recognisable.
    expect(existsSync(resolve(process.cwd(), 'public', 'icon.svg'))).toBe(true);
    expect(manifest.icons[0].sizes).toBe('any');
  });
});
