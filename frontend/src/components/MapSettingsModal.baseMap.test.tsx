import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MapSettingsModal } from './MapSettingsModal';
import { isLightTileLayer } from './mapTiles';
import type { MapTileLayer } from '../types';

const BASE_PROPS = {
  isOpen: true,
  onClose: vi.fn(),
  tileLayer: 'carto_dark' as const,
  onChangeTileLayer: vi.fn(),
  cartoApiKey: '',
  onSaveCartoApiKey: vi.fn(),
  windOverlayVisible: true,
  onToggleWindOverlay: vi.fn(),
  windColorOverlayVisible: false,
  onToggleWindColorOverlay: vi.fn(),
  windColorHighContrast: false,
  onToggleWindColorHighContrast: vi.fn(),
  waterCurrentsVisible: false,
  onToggleWaterCurrents: vi.fn(),
  wavesVisible: false,
  onToggleWaves: vi.fn(),
  seamarksVisible: false,
  onToggleSeamarks: vi.fn(),
  bcDepthVisible: false,
  onToggleBcDepth: vi.fn(),
};

describe('MapSettingsModal paper chart radio (SCRUM-203)', () => {
  it('offers a non-default radio that reports its choice', () => {
    const onChange = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} onChangeTileLayer={onChange} />);

    const options = within(screen.getByTestId('map-settings-column-options'));
    // SCRUM-301 retired the OpenStreetMap radios and SCRUM-333 restored them: CARTO, OSM Dark,
    // OSM Light, NOAA, CHS, OpenWater, Esri Satellite and Google Satellite (SCRUM-497).
    expect(options.getAllByRole('radio')).toHaveLength(8);

    const radio = screen.getByTestId('tile-layer-paper-chart').querySelector('input')!;
    expect((radio as HTMLInputElement).checked).toBe(false);
    fireEvent.click(radio);
    expect(onChange).toHaveBeenCalledWith('paper_chart');
  });

  it('states the NOAA credit, the navigation notice and the coverage limit', () => {
    render(<MapSettingsModal {...BASE_PROPS} tileLayer="paper_chart" />);

    const body = screen.getByTestId('map-settings-body');
    expect(within(body).getByText(/© NOAA Office of Coast Survey/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('info-paper_chart'));
    expect(within(body).getByText(/Canadian border/)).toBeTruthy();
    expect((screen.getByTestId('tile-layer-paper-chart').querySelector('input') as HTMLInputElement).checked).toBe(
      true,
    );
  });
});

describe('MapSettingsModal Seamap radio (SCRUM-206)', () => {
  it('offers a fifth, non-default radio with the licence split and the navigation notice', () => {
    const onChange = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} onChangeTileLayer={onChange} />);

    const radio = screen.getByTestId('tile-layer-seamap').querySelector('input')!;
    expect((radio as HTMLInputElement).checked).toBe(false);
    fireEvent.click(radio);
    expect(onChange).toHaveBeenCalledWith('seamap');

    const body = screen.getByTestId('map-settings-body');
    expect(within(body).getByText(/© Open Waters: Seamap · © OpenStreetMap contributors/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('info-seamap'));
    expect(within(body).getByText(/not soundings/)).toBeTruthy();
    expect(within(body).getByText(/overzoom beyond that/)).toBeTruthy();
  });

  it('reflects the stored choice', () => {
    render(<MapSettingsModal {...BASE_PROPS} tileLayer="seamap" />);

    expect((screen.getByTestId('tile-layer-seamap').querySelector('input') as HTMLInputElement).checked).toBe(true);
  });

  it('selects Google Satellite and displays the export restriction note (SCRUM-311, SCRUM-502)', () => {
    const onChange = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} onChangeTileLayer={onChange} />);

    const option = screen.getByTestId('tile-layer-google-satellite');
    expect(within(option).getByText('Google Satellite', { selector: '.text-sm' })).toBeTruthy();
    // The badge names the imagery style, so it does not repeat the base's title (SCRUM-503).
    expect(within(option).getByText('Hybrid')).toBeTruthy();
    expect(within(option).queryByText('Satellite', { exact: true })).toBeNull();
    expect(within(option).getByText(/Export unavailable on Google Maps/)).toBeTruthy();

    const radio = option.querySelector('input') as HTMLInputElement;
    fireEvent.click(radio);
    expect(onChange).toHaveBeenCalledWith('google_satellite');
  });

  it('hides Google Satellite when the server has no Google key (SCRUM-311)', () => {
    render(<MapSettingsModal {...BASE_PROPS} googleSatelliteEnabled={false} />);

    expect(screen.queryByTestId('tile-layer-google-satellite')).toBeNull();
  });

  it('reflects Google Satellite stored choice', () => {
    render(<MapSettingsModal {...BASE_PROPS} tileLayer="google_satellite" />);

    expect((screen.getByTestId('tile-layer-google-satellite').querySelector('input') as HTMLInputElement).checked).toBe(
      true,
    );
  });
});

describe('MapSettingsModal base-map theme (SCRUM-221)', () => {
  it.each([
    ['carto_dark', 'dark'],
    ['seamap', 'dark'],
    ['google_satellite', 'dark'],
    ['esri_satellite', 'dark'],
    ['paper_chart', 'light'],
  ] as const)('themes %s as %s', (layer, expected) => {
    render(<MapSettingsModal {...BASE_PROPS} tileLayer={layer} />);
    expect(screen.getByTestId('map-settings-panel').getAttribute('data-theme')).toBe(expected);
  });

  it('restyles while open when the base changes', () => {
    const { rerender } = render(<MapSettingsModal {...BASE_PROPS} tileLayer="carto_dark" />);
    expect(screen.getByTestId('map-settings-panel').getAttribute('data-theme')).toBe('dark');

    rerender(<MapSettingsModal {...BASE_PROPS} tileLayer="paper_chart" />);
    expect(screen.getByTestId('map-settings-panel').getAttribute('data-theme')).toBe('light');

    rerender(<MapSettingsModal {...BASE_PROPS} tileLayer="seamap" />);
    expect(screen.getByTestId('map-settings-panel').getAttribute('data-theme')).toBe('dark');
  });

  it('uses light surfaces and readable text on a light base', () => {
    render(<MapSettingsModal {...BASE_PROPS} tileLayer="paper_chart" />);

    const panel = screen.getByTestId('map-settings-panel');
    expect(panel.className).toContain('bg-slate-50');
    expect(panel.className).not.toContain('bg-dark-800');
    fireEvent.click(screen.getByTestId('info-paper_chart'));
    const description = within(screen.getByTestId('map-settings-body')).getByText(/Canadian border/);
    expect(description.className).toContain('text-slate-600');
  });

  it('keeps the dark surfaces on a dark base', () => {
    render(<MapSettingsModal {...BASE_PROPS} tileLayer="carto_dark" />);

    const panel = screen.getByTestId('map-settings-panel');
    expect(panel.className).toContain('bg-dark-800');
    expect(panel.className).not.toContain('bg-slate-50');
  });

  it('draws every description at 12 px and no 11 px text anywhere in the body', () => {
    render(<MapSettingsModal {...BASE_PROPS} />);

    const body = screen.getByTestId('map-settings-body');
    expect(body.innerHTML).not.toContain('text-[11px]');
    fireEvent.click(screen.getByTestId('info-carto_dark'));
    expect(within(body).getByText(/CARTO requires an API key/).className).toContain('text-xs');
    fireEvent.click(screen.getByTestId('info-currents'));
    expect(screen.getByTestId('info-panel-currents').textContent).toContain('6 to 9 km');
    expect(screen.getByTestId('info-panel-currents').className).toContain('text-xs');
    fireEvent.click(screen.getByTestId('info-paper_chart'));
    expect(within(body).getByText(/Canadian border/).className).toContain('text-xs');
  });

  it('keeps each option name visibly above its description', () => {
    render(<MapSettingsModal {...BASE_PROPS} />);

    const body = screen.getByTestId('map-settings-body');
    expect(within(body).getByText('Show wind barbs across map').className).toContain('text-sm');
    expect(within(body).getByText('High contrast gradient').className).toContain('text-sm');
  });
});

describe('isLightTileLayer (SCRUM-221)', () => {
  it.each([
    ['carto_dark', false],
    ['seamap', false],
    ['google_satellite', false],
    ['esri_satellite', false],
    ['paper_chart', true],
    ['chs_chart', true],
  ] as const)('returns %s for %s', (layer, expected) => {
    expect(isLightTileLayer(layer as MapTileLayer)).toBe(expected);
  });
});

describe('MapSettingsModal base map names (SCRUM-322)', () => {
  it.each([
    ['carto_dark', 'CARTO'],
    ['paper_chart', 'NOAA'],
    ['chs_chart', 'CHS'],
    ['seamap', 'OpenWater'],
    ['google_satellite', 'Google Satellite'],
    ['esri_satellite', 'Esri Satellite'],
  ])('labels %s as %s', (layer, name) => {
    render(<MapSettingsModal {...BASE_PROPS} tileLayer={layer as MapTileLayer} />);

    const option = screen.getByTestId(`tile-layer-${layer.replaceAll('_', '-')}`);
    expect(within(option).getByText(name, { exact: true, selector: '.text-sm' })).toBeTruthy();
  });

  it('offers the CHS chart with its licence and navigation notice (SCRUM-342)', () => {
    const onChange = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} onChangeTileLayer={onChange} />);

    const option = screen.getByTestId('tile-layer-chs-chart');
    expect(within(option).getByText(/Open Government Licence – Canada/)).toBeTruthy();
    expect(within(option).getByText(/Not for navigation/)).toBeTruthy();

    fireEvent.click(within(option).getByRole('radio'));
    expect(onChange).toHaveBeenCalledWith('chs_chart');

    fireEvent.click(screen.getByTestId('info-chs_chart'));
    expect(screen.getByTestId('info-panel-chs_chart').textContent).toContain('Canadian Hydrographic Service');
  });

  it('drops the long names from the visible titles', () => {
    render(<MapSettingsModal {...BASE_PROPS} />);

    const options = screen.getByTestId('map-settings-column-options');
    for (const old of [
      'CARTO Dark Matter',
      'Nautical Paper Chart',
      'Open Waters Seamap',
      'Google Satellite (Hybrid)',
    ]) {
      expect(within(options).queryByText(old, { exact: true })).toBeNull();
    }
  });
});

describe('MapSettingsModal Esri Satellite row (SCRUM-497)', () => {
  it('offers the keyless imagery base even when the server has no Google key', () => {
    const onChange = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} googleSatelliteEnabled={false} onChangeTileLayer={onChange} />);

    const row = screen.getByTestId('tile-layer-esri-satellite');
    expect(within(row).getByText('Esri Satellite', { selector: '.text-sm' })).toBeTruthy();
    expect(row.textContent).toContain('Tiles © Esri');
    // Unlike Google, its imagery may be exported, so the row carries no restriction note.
    expect(row.textContent).not.toContain('Export unavailable');

    fireEvent.click(within(row).getByRole('radio'));
    expect(onChange).toHaveBeenCalledWith('esri_satellite');
  });

  it('reflects the stored Esri choice and explains that it exports', () => {
    render(<MapSettingsModal {...BASE_PROPS} tileLayer="esri_satellite" />);

    expect((screen.getByTestId('tile-layer-esri-satellite').querySelector('input') as HTMLInputElement).checked).toBe(
      true,
    );
    expect(screen.getByTestId('map-settings-panel').getAttribute('data-theme')).toBe('dark');

    fireEvent.click(screen.getByTestId('info-esri_satellite'));
    expect(screen.getByTestId('info-panel-esri_satellite').textContent).toContain('exports to PNG');
  });
});

describe('MapSettingsModal OpenStreetMap rows (SCRUM-333)', () => {
  it.each(['osm-dark', 'osm-standard'])('shows the %s row with its credit and the time-lapse note', (id) => {
    render(<MapSettingsModal {...BASE_PROPS} />);
    const row = screen.getByTestId(`tile-layer-${id}`);
    expect(row.textContent).toContain(id === 'osm-dark' ? 'OSM Dark' : 'OSM Light');
    expect(row.textContent).toContain('Time-lapsed exports not supported');
    expect(row.textContent).toContain('OpenStreetMap contributors');
  });

  it('selects a stored OpenStreetMap base and reports a change', () => {
    const onChangeTileLayer = vi.fn();
    render(
      <MapSettingsModal {...BASE_PROPS} tileLayer={'osm_dark' as MapTileLayer} onChangeTileLayer={onChangeTileLayer} />,
    );

    const checked = screen.getByTestId('tile-layer-osm-dark').querySelector('input')!;
    expect((checked as HTMLInputElement).checked).toBe(true);

    const light = screen.getByTestId('tile-layer-osm-standard').querySelector('input')!;
    fireEvent.click(light);
    expect(onChangeTileLayer).toHaveBeenCalledWith('osm_standard');
  });
});
