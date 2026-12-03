import { describe, expect, it } from 'vitest';
import { tileLayerConfig, withoutRetina } from './mapTiles';

describe('withoutRetina (SCRUM-520)', () => {
  it('drops the retina placeholder from the keyless CARTO base', () => {
    const retina = tileLayerConfig('carto_dark', '');
    const standard = withoutRetina(retina);

    expect(retina.kind === 'xyz' && retina.url).toContain('{r}');
    expect(standard.kind === 'xyz' && standard.url).toBe(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
    );
    // Only the URL changes: the attribution and the tile options stay as they are.
    expect(standard.kind === 'xyz' && standard.options).toEqual(retina.kind === 'xyz' && retina.options);
  });

  it('leaves a layer with no placeholder untouched', () => {
    const keyed = tileLayerConfig('carto_dark', 'a b');
    const chart = tileLayerConfig('paper_chart');

    expect(withoutRetina(keyed)).toBe(keyed); // the key-authenticated URL has no `{r}`
    expect(withoutRetina(chart)).toBe(chart); // a WMS layer has no tiles to thin
  });
});
