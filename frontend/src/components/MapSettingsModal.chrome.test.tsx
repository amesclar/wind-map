import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MapSettingsModal } from './MapSettingsModal';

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

describe('MapSettingsModal info glyphs (SCRUM-323)', () => {
  const INFO_IDS = [
    'carto_dark',
    'paper_chart',
    'chs_chart',
    'seamap',
    'google_satellite',
    'wind',
    'wind_color',
    'wind_high_contrast',
    'currents',
    'waves',
    'seamarks',
    'bc_depth',
  ];

  it('starts with every detail collapsed', () => {
    render(<MapSettingsModal {...BASE_PROPS} />);

    for (const id of INFO_IDS) {
      expect(screen.getByTestId(`info-${id}`).getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByTestId(`info-${id}-panel`)).toBeNull();
    }
  });

  it('opens one detail at a time and closes it on a second click', () => {
    render(<MapSettingsModal {...BASE_PROPS} />);

    fireEvent.click(screen.getByTestId('info-carto_dark'));
    expect(screen.getByTestId('info-panel-carto_dark').textContent).toContain('CARTO requires an API key');
    expect(screen.getByTestId('info-carto_dark').getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(screen.getByTestId('info-paper_chart'));
    expect(screen.queryByTestId('info-panel-carto_dark')).toBeNull();
    expect(screen.getByTestId('info-panel-paper_chart')).toBeTruthy();

    fireEvent.click(screen.getByTestId('info-paper_chart'));
    expect(screen.queryByTestId('info-panel-paper_chart')).toBeNull();
  });

  it('does not select a base map or flip a layer when the glyph is clicked', () => {
    const onChange = vi.fn();
    const onWind = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} onChangeTileLayer={onChange} onToggleWindOverlay={onWind} />);

    fireEvent.click(screen.getByTestId('info-carto_dark'));
    fireEvent.click(screen.getByTestId('info-wind'));

    expect(onChange).not.toHaveBeenCalled();
    expect(onWind).not.toHaveBeenCalled();
  });

  it('keeps Not for navigation visible without opening any detail', () => {
    render(<MapSettingsModal {...BASE_PROPS} tileLayer="paper_chart" />);

    expect(
      within(screen.getByTestId('map-settings-body')).getAllByText(/Not for navigation/).length,
    ).toBeGreaterThanOrEqual(3);
  });
});

describe('MapSettingsModal layout (SCRUM-183)', () => {
  it('puts the map options and key in one column and the layers in the other', () => {
    render(<MapSettingsModal {...BASE_PROPS} />);

    const options = within(screen.getByTestId('map-settings-column-options'));
    const layers = within(screen.getByTestId('map-settings-column-layers'));

    expect(options.getByRole('radio', { name: /CARTO/ })).toBeTruthy();
    expect(options.getByRole('button', { name: 'Save Key' })).toBeTruthy();
    expect(layers.getByTestId('wind-overlay-toggle')).toBeTruthy();
    expect(layers.getByTestId('wind-color-overlay-toggle')).toBeTruthy();
    expect(layers.getByTestId('water-currents-toggle')).toBeTruthy();
  });

  it('keeps Done in the footer, outside the scrolling body', () => {
    render(<MapSettingsModal {...BASE_PROPS} />);

    const body = screen.getByTestId('map-settings-body');
    const footer = screen.getByTestId('map-settings-footer');

    expect(body.className).toContain('overflow-y-auto');
    expect(footer.contains(screen.getByRole('button', { name: 'Done' }))).toBe(true);
    expect(body.contains(footer)).toBe(false);
  });
});

// SCRUM-333: the Foundation's tiles return as an opt-in, with the export limit stated here.
