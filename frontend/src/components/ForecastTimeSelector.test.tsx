import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForecastTimeSelector } from './ForecastTimeSelector';
import type { WeatherModelInfo } from '../types';

const NOW = new Date('2026-11-23T12:34:00Z');

const gfs: WeatherModelInfo = {
  id: 'gfs_seamless',
  name: 'NOAA GFS Seamless',
  update_hours: 6,
  update_cycles_utc: [0, 6, 12, 18],
  horizon_hours: 12,
  last_run_utc: '2026-11-23T12:00:00Z',
  next_run_utc: '2026-11-23T18:00:00Z',
};

function renderSelector(overrides: Partial<React.ComponentProps<typeof ForecastTimeSelector>> = {}) {
  const onChange = vi.fn();
  const utils = render(
    <ForecastTimeSelector
      model={gfs}
      forecastTime={null}
      onChange={onChange}
      timezone="UTC"
      now={NOW}
      {...overrides}
    />,
  );
  return { onChange, ...utils };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ForecastTimeSelector (SCRUM-127, SCRUM-408)', () => {
  it('shows the model, its cadence, horizon and run times', () => {
    renderSelector();
    expect(screen.getByTestId('forecast-model-info').textContent).toBe(
      'NOAA GFS Seamless · every 6 h · 0.5 days · run 12:00 UTC (next 18:00 UTC)',
    );
  });

  it('starts at now with a progress readout, not a slider', () => {
    renderSelector();
    expect(screen.getByTestId('forecast-time-label').textContent).toBe('Mon 23 Nov 12:00 UTC');
    expect(screen.queryByRole('slider')).toBeNull();

    const track = screen.getByRole('progressbar', { name: 'Forecast position' });
    expect(track.getAttribute('aria-valuetext')).toBe('Mon 23 Nov 12:00 UTC');
    expect(track.getAttribute('aria-valuemin')).toBe('0');
    expect(track.getAttribute('aria-valuemax')).toBe('12'); // 12 h horizon, hourly steps
    expect(track.getAttribute('aria-valuenow')).toBe('0');
    expect(track.getAttribute('tabindex')).toBeNull();
  });

  it('cannot be moved from the track: no pointer, click or key changes the hour', () => {
    const { onChange } = renderSelector();
    const track = screen.getByTestId('forecast-time-track');

    fireEvent.pointerDown(track, { clientX: 20 });
    fireEvent.pointerMove(track, { clientX: 120 });
    fireEvent.pointerUp(track, { clientX: 120 });
    fireEvent.click(track);
    fireEvent.keyDown(track, { key: 'ArrowRight' });
    fireEvent.keyDown(track, { key: 'End' });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('jumps with the presets, each one a fixed number of hours after now', () => {
    const { onChange } = renderSelector();

    fireEvent.click(screen.getByRole('button', { name: '+2h' }));
    expect(onChange).toHaveBeenLastCalledWith('2026-11-23T14:00:00.000Z');
    fireEvent.click(screen.getByRole('button', { name: '+6h' }));
    expect(onChange).toHaveBeenLastCalledWith('2026-11-23T18:00:00.000Z');
    fireEvent.click(screen.getByRole('button', { name: '+10h' }));
    expect(onChange).toHaveBeenLastCalledWith('2026-11-23T22:00:00.000Z');
  });

  it('marks the preset the selected hour matches and disables those past the horizon', () => {
    renderSelector({ forecastTime: '2026-11-23T18:00:00.000Z' });
    expect(screen.getByRole('button', { name: '+6h' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Now' }).getAttribute('aria-pressed')).toBe('false');

    // A 8 h horizon leaves +10h unreachable; +8h is still a jump to the last step.
    renderSelector({ model: { ...gfs, horizon_hours: 8 } });
    expect((screen.getAllByRole('button', { name: '+8h' }).at(-1) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getAllByRole('button', { name: '+10h' }).at(-1) as HTMLButtonElement).disabled).toBe(true);
  });

  it('returns to now from the Now chip, which never reaches past the first step', () => {
    const { onChange } = renderSelector({ forecastTime: '2026-11-23T18:00:00.000Z' });
    fireEvent.click(screen.getByRole('button', { name: 'Now' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('steps one hour with the arrows and the keyboard group', () => {
    const { onChange } = renderSelector();
    fireEvent.click(screen.getByLabelText('Next hour'));
    expect(onChange).toHaveBeenLastCalledWith('2026-11-23T13:00:00.000Z');

    const group = screen.getByRole('group', { name: 'Forecast time' });
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('2026-11-23T13:00:00.000Z');
    fireEvent.keyDown(group, { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith('2026-11-24T00:00:00.000Z');
    fireEvent.keyDown(group, { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('plays and pauses with Space on the group', () => {
    renderSelector();
    const group = screen.getByRole('group', { name: 'Forecast time' });
    fireEvent.keyDown(group, { key: ' ' });
    expect(screen.getByLabelText('Pause forecast')).toBeTruthy();
  });

  it('disables the ends and returns to now with the Now chip', () => {
    const { onChange } = renderSelector({ forecastTime: '2026-11-24T00:00:00.000Z' });
    expect((screen.getByLabelText('Next hour') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Previous hour') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Now' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('plays 3 hours per tick, waits while loading, and stops at the end', () => {
    const { onChange, rerender } = renderSelector({ forecastTime: '2026-11-23T12:00:00.000Z' });
    fireEvent.click(screen.getByLabelText('Play forecast'));

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onChange).toHaveBeenLastCalledWith('2026-11-23T15:00:00.000Z');

    // A loading step holds play back.
    rerender(
      <ForecastTimeSelector
        model={gfs}
        forecastTime="2026-11-23T15:00:00.000Z"
        onChange={onChange}
        timezone="UTC"
        now={NOW}
        loading
      />,
    );
    onChange.mockClear();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(onChange).not.toHaveBeenCalled();

    // Last step: play stops instead of running past the window.
    rerender(
      <ForecastTimeSelector
        model={gfs}
        forecastTime="2026-11-24T00:00:00.000Z"
        onChange={onChange}
        timezone="UTC"
        now={NOW}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('falls back to a loading label and a short window before the models arrive', () => {
    renderSelector({ model: null });
    expect(screen.getByTestId('forecast-model-info').textContent).toBe('Loading the forecast window…');
    expect(screen.getByRole('progressbar', { name: 'Forecast position' }).getAttribute('aria-valuemax')).toBe('48');
  });

  it('prefers the published run when the API reports one (SCRUM-256)', () => {
    renderSelector({
      availability: {
        model: 'gfs_seamless',
        run_utc: '2026-11-23T12:00:00Z',
        available_utc: '2026-11-23T18:17:00Z',
        next_available_utc: '2026-11-24T00:17:00Z',
      },
    });

    expect(screen.getByTestId('forecast-model-info').textContent).toBe(
      'NOAA GFS Seamless · every 6 h · 0.5 days · updated 18:17 UTC (next ~00:17 UTC)',
    );
  });

  it('keeps the cycle wording when the model has no publication time (SCRUM-256)', () => {
    renderSelector({
      availability: { model: 'best_match', run_utc: null, available_utc: null, next_available_utc: null },
    });

    expect(screen.getByTestId('forecast-model-info').textContent).toContain('run 12:00 UTC (next 18:00 UTC)');
  });
});
