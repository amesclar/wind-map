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

describe('MapSettingsModal wind overlay toggle', () => {
  it('renders the wind overlay toggle', () => {
    render(<MapSettingsModal {...BASE_PROPS} />);
    expect(screen.getByTestId('wind-overlay-toggle')).toBeTruthy();
  });

  it('toggle is pressed when windOverlayVisible is true', () => {
    render(<MapSettingsModal {...BASE_PROPS} windOverlayVisible={true} />);
    expect(screen.getByTestId('wind-overlay-toggle').getAttribute('aria-pressed')).toBe('true');
  });

  it('toggle is not pressed when windOverlayVisible is false', () => {
    render(<MapSettingsModal {...BASE_PROPS} windOverlayVisible={false} />);
    expect(screen.getByTestId('wind-overlay-toggle').getAttribute('aria-pressed')).toBe('false');
  });

  it('calls onToggleWindOverlay with false when toggled off', () => {
    const onToggle = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} windOverlayVisible={true} onToggleWindOverlay={onToggle} />);
    fireEvent.click(screen.getByTestId('wind-overlay-toggle'));
    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it('calls onToggleWindOverlay with true when toggled on', () => {
    const onToggle = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} windOverlayVisible={false} onToggleWindOverlay={onToggle} />);
    fireEvent.click(screen.getByTestId('wind-overlay-toggle'));
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('does not render when isOpen is false', () => {
    const { container } = render(<MapSettingsModal {...BASE_PROPS} isOpen={false} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('MapSettingsModal wind color gradient toggle (SCRUM-124)', () => {
  it('reflects the current state', () => {
    const { rerender } = render(<MapSettingsModal {...BASE_PROPS} windColorOverlayVisible={false} />);
    expect(screen.getByTestId('wind-color-overlay-toggle').getAttribute('aria-pressed')).toBe('false');

    rerender(<MapSettingsModal {...BASE_PROPS} windColorOverlayVisible />);
    expect(screen.getByTestId('wind-color-overlay-toggle').getAttribute('aria-pressed')).toBe('true');
  });

  it('toggles the gradient independently of the barbs', () => {
    const onToggle = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} windOverlayVisible onToggleWindColorOverlay={onToggle} />);
    fireEvent.click(screen.getByTestId('wind-color-overlay-toggle'));
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(BASE_PROPS.onToggleWindOverlay).not.toHaveBeenCalled();
  });
});

describe('MapSettingsModal high contrast gradient (SCRUM-213)', () => {
  it('is off by default and reports the flipped value', () => {
    const onToggle = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} windColorHighContrast={false} onToggleWindColorHighContrast={onToggle} />);

    const toggle = screen.getByTestId('wind-color-high-contrast-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('says the chart already draws lighter, and reflects the saved choice', () => {
    render(<MapSettingsModal {...BASE_PROPS} windColorHighContrast />);

    expect(screen.getByTestId('wind-color-high-contrast-toggle').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('info-wind_high_contrast'));
    expect(
      within(screen.getByTestId('map-settings-body')).getByText(/always does this so its soundings stay readable/),
    ).toBeTruthy();
  });
});

describe('MapSettingsModal water currents note (SCRUM-238)', () => {
  it('explains the model resolution when the currents info is opened', () => {
    render(<MapSettingsModal {...BASE_PROPS} />);

    fireEvent.click(screen.getByTestId('info-currents'));
    const note = screen.getByTestId('currents-resolution-note');
    expect(note.textContent).toContain('6 to 9 km');
    expect(note.textContent).toContain('Port Susan');
  });

  it('stays available when the layer is on', () => {
    render(<MapSettingsModal {...BASE_PROPS} waterCurrentsVisible />);

    fireEvent.click(screen.getByTestId('info-currents'));
    expect(screen.getByTestId('currents-resolution-note')).toBeTruthy();
  });
});

describe('MapSettingsModal water currents toggle (SCRUM-100)', () => {
  it('is off by default and reflects the current state', () => {
    const { rerender } = render(<MapSettingsModal {...BASE_PROPS} />);
    expect(screen.getByTestId('water-currents-toggle').getAttribute('aria-pressed')).toBe('false');

    rerender(<MapSettingsModal {...BASE_PROPS} waterCurrentsVisible />);
    expect(screen.getByTestId('water-currents-toggle').getAttribute('aria-pressed')).toBe('true');
  });

  it('toggles independently of both wind layers', () => {
    const onToggle = vi.fn();
    render(
      <MapSettingsModal {...BASE_PROPS} windOverlayVisible windColorOverlayVisible onToggleWaterCurrents={onToggle} />,
    );

    fireEvent.click(screen.getByTestId('water-currents-toggle'));

    expect(onToggle).toHaveBeenCalledWith(true);
    expect(BASE_PROPS.onToggleWindOverlay).not.toHaveBeenCalled();
    expect(BASE_PROPS.onToggleWindColorOverlay).not.toHaveBeenCalled();
  });
});

describe('MapSettingsModal wave toggle (SCRUM-234)', () => {
  it('is off by default and calls the handler with the flipped value', () => {
    const onToggle = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} wavesVisible={false} onToggleWaves={onToggle} />);

    const toggle = screen.getByTestId('waves-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('shows the pressed state and says waves can be shown with currents', () => {
    render(<MapSettingsModal {...BASE_PROPS} wavesVisible />);

    expect(screen.getByTestId('waves-toggle').getAttribute('aria-pressed')).toBe('true');
    const body = screen.getByTestId('map-settings-body');
    expect(within(body).getByText(/Show wave height and direction/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('info-waves'));
    expect(within(body).getByText(/together with the currents/)).toBeTruthy();
  });
});

describe('MapSettingsModal seamark toggle (SCRUM-175)', () => {
  it('is off by default and calls the handler with the flipped value', () => {
    const onToggle = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} seamarksVisible={false} onToggleSeamarks={onToggle} />);
    const toggle = screen.getByTestId('seamarks-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('is disabled on the paper chart and explains that the chart draws its own aids (SCRUM-214)', () => {
    const onToggle = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} tileLayer="paper_chart" seamarksVisible onToggleSeamarks={onToggle} />);

    const toggle = screen.getByTestId('seamarks-toggle') as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('info-seamarks'));
    expect(
      within(screen.getByTestId('map-settings-body')).getByText(/already draw the hydrographic office's aids/),
    ).toBeTruthy();

    fireEvent.click(toggle);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('stays usable on the other bases', () => {
    render(<MapSettingsModal {...BASE_PROPS} tileLayer="carto_dark" seamarksVisible />);
    const toggle = screen.getByTestId('seamarks-toggle') as HTMLButtonElement;
    expect(toggle.disabled).toBe(false);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the pressed state and the licence credit with the navigation notice', () => {
    render(<MapSettingsModal {...BASE_PROPS} seamarksVisible />);
    expect(screen.getByTestId('seamarks-toggle').getAttribute('aria-pressed')).toBe('true');
    const body = screen.getByTestId('map-settings-body');
    expect(within(body).getByText(/OpenSeaMap/)).toBeTruthy();
    // The chart note carries the same notice (SCRUM-203), so both are expected here.
    expect(within(body).getAllByText(/Not for navigation/).length).toBeGreaterThanOrEqual(2);
  });
});

describe('MapSettingsModal satellite clouds toggle (SCRUM-499)', () => {
  it('is off by default and calls the handler with the flipped value', () => {
    const onToggle = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} cloudsVisible={false} onToggleClouds={onToggle} />);

    const toggle = screen.getByTestId('satellite-clouds-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(within(screen.getByTestId('map-settings-body')).getByText(/Satellite Clouds/)).toBeTruthy();
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('shows the pressed state, the NOAA credit and the circle-i explanation', () => {
    render(<MapSettingsModal {...BASE_PROPS} cloudsVisible />);
    const body = screen.getByTestId('map-settings-body');

    expect(screen.getByTestId('satellite-clouds-toggle').getAttribute('aria-pressed')).toBe('true');
    expect(within(body).getByText(/NOAA nowCOAST/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('info-clouds'));
    expect(within(body).getByText(/longwave infrared imagery/)).toBeTruthy();
    expect(within(body).getByText(/every five minutes/)).toBeTruthy();
  });
});

describe('MapSettingsModal B.C. depth toggle (SCRUM-205)', () => {
  it('is off by default and calls the handler with the flipped value', () => {
    const onToggle = vi.fn();
    render(<MapSettingsModal {...BASE_PROPS} bcDepthVisible={false} onToggleBcDepth={onToggle} />);
    const toggle = screen.getByTestId('bc-depth-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('names CHS, the navigation notice and the derivative notice', () => {
    render(<MapSettingsModal {...BASE_PROPS} bcDepthVisible />);
    const body = screen.getByTestId('map-settings-body');
    expect(within(body).getByText(/B\.C\. Depth \(CHS NONNA\)/)).toBeTruthy();
    expect(within(body).getByText(/Bathymetry © CHS NONNA/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('info-bc_depth'));
    expect(within(body).getByText(/Canadian Hydrographic Service/)).toBeTruthy();
    expect(screen.getByTestId('bc-depth-toggle').getAttribute('aria-pressed')).toBe('true');
  });
});
