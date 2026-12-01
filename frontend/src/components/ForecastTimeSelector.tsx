import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type { ModelAvailability, WeatherModelInfo } from '../types';
import {
  PLAY_STEP_HOURS,
  buildSteps,
  dayMarks,
  floorToHour,
  formatHorizon,
  formatRunTime,
  formatStepLabel,
  stepIndex,
} from '../utils/forecastWindow';

interface ForecastTimeSelectorProps {
  /** Cadence, horizon and run times from /api/weather/models (SCRUM-115). */
  model: WeatherModelInfo | null;
  /** Publication times from /api/weather/models/{model}/availability (SCRUM-256), when known. */
  availability?: ModelAvailability | null;
  /** Selected hour, ISO 8601; null means now. */
  forecastTime: string | null;
  onChange: (iso: string | null) => void;
  /** The user's display timezone, used for every label. */
  timezone: string;
  /** True while the hour's data is still loading; play waits for it. */
  loading?: boolean;
  /** Fixed clock for tests; defaults to the real time. */
  now?: Date;
  playIntervalMs?: number;
}

/** Used until /api/weather/models answers; the backend horizon replaces it. */
const FALLBACK_HORIZON_HOURS = 48;
const TRACK_EDGE_PADDING_PCT = 0; // handle centres may sit on the ends

/**
 * The deliberate jumps the bar offers, in hours after now (SCRUM-408). They answer the questions
 * people actually ask ("what is it like in 6 hours?") in one tap and one fetch, which the rate
 * limits can afford; the track itself is an indicator, so nothing promises smooth scrubbing.
 */
export const PRESET_HOURS = [2, 4, 6, 8, 10];

const BUTTON =
  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-dark-600 text-gray-300 ' +
  'hover:bg-dark-700 hover:text-gray-100 disabled:opacity-40 disabled:hover:bg-transparent transition';
const CHIP = 'shrink-0 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition';
const CHIP_IDLE =
  'border-dark-600 text-gray-300 hover:bg-dark-700 hover:text-gray-100 disabled:opacity-40 ' +
  'disabled:hover:bg-transparent';
const CHIP_ACTIVE = 'border-sky-400 bg-sky-400/10 text-sky-200';

export const ForecastTimeSelector: React.FC<ForecastTimeSelectorProps> = ({
  model,
  availability = null,
  forecastTime,
  onChange,
  timezone,
  loading = false,
  now,
  playIntervalMs = 1000,
}) => {
  const startIso = useMemo(() => floorToHour(now ?? new Date()).toISOString(), [now]);
  const steps = useMemo(
    () => buildSteps(startIso, model?.horizon_hours ?? FALLBACK_HORIZON_HOURS),
    [startIso, model?.horizon_hours],
  );
  const selected = stepIndex(steps, forecastTime);
  const [playing, setPlaying] = useState(false);

  const index = Math.min(steps.length - 1, Math.max(0, selected));
  const label = formatStepLabel(steps[index] ?? startIso, timezone);
  const marks = useMemo(
    () => dayMarks(startIso, model?.horizon_hours ?? FALLBACK_HORIZON_HOURS, timezone),
    [startIso, model?.horizon_hours, timezone],
  );
  const percent = (fraction: number) => `calc(${TRACK_EDGE_PADDING_PCT}% + ${fraction * (100 - 2 * TRACK_EDGE_PADDING_PCT)}%)`;

  const commit = useCallback(
    (next: number) => {
      const clamped = Math.min(steps.length - 1, Math.max(0, next));
      onChange(clamped === 0 ? null : steps[clamped]);
    },
    [steps, onChange],
  );

  /** A preset or the Now chip: one deliberate jump, which also stops playback. */
  const jump = useCallback(
    (hours: number) => {
      setPlaying(false);
      commit(hours);
    },
    [commit],
  );

  // Play one step per tick, but only once the current step's data has arrived, and stop at the end.
  useEffect(() => {
    if (!playing || loading) return;
    const timer = setTimeout(() => {
      if (selected >= steps.length - 1) {
        setPlaying(false);
        return;
      }
      commit(selected + PLAY_STEP_HOURS);
    }, playIntervalMs);
    return () => clearTimeout(timer);
  }, [playing, loading, selected, steps.length, playIntervalMs, commit]);

  // The keys live on the group, never on the track (SCRUM-408): the track is a readout, so keys
  // pressed on it must do nothing. Presses inside the buttons keep their own meaning.
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setPlaying(false);
      commit(selected - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setPlaying(false);
      commit(selected + 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setPlaying(false);
      commit(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setPlaying(false);
      commit(steps.length - 1);
    } else if (event.key === ' ') {
      event.preventDefault();
      setPlaying((value) => !value);
    }
  };

  // Run times are shown only when the API supplied them, so a partial model never crashes the bar.
  const runTime = (iso: string | undefined) =>
    iso && !Number.isNaN(Date.parse(iso)) ? formatRunTime(iso, timezone) : null;
  const lastRun = runTime(model?.last_run_utc);
  const nextRun = runTime(model?.next_run_utc);
  // A published run (SCRUM-256) is what the user is actually looking at; the derived cycle is the
  // fallback for composites with no single run, and the wording differs so the two never blur.
  const updated = runTime(availability?.available_utc ?? undefined);
  const nextUpdated = runTime(availability?.next_available_utc ?? undefined);
  const runLine = updated
    ? ` · updated ${updated}` + (nextUpdated ? ` (next ~${nextUpdated})` : '')
    : (lastRun ? ` · run ${lastRun}` : '') + (nextRun ? ` (next ${nextRun})` : '');
  const modelLine = model
    ? `${model.name} · every ${model.update_hours} h · ${formatHorizon(model.horizon_hours)}` + runLine
    : 'Loading the forecast window…';

  return (
    <div
      data-testid="forecast-time-selector"
      className="shrink-0 border-t border-dark-600 bg-dark-900/95 px-3 py-2"
    >
      <div
        role="group"
        aria-label="Forecast time"
        tabIndex={0}
        onKeyDown={onKeyDown}
        className="flex items-center gap-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400"
      >
        <button
          type="button"
          aria-label={playing ? 'Pause forecast' : 'Play forecast'}
          aria-pressed={playing}
          onClick={() => setPlaying((value) => !value)}
          className={`${BUTTON} bg-dark-800`}
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span data-testid="forecast-time-label" className="truncate text-xs font-semibold text-gray-100">
              {label}
            </span>
            <span data-testid="forecast-model-info" className="truncate text-xs text-gray-400">
              {modelLine}
            </span>
          </div>

          <div
            data-testid="forecast-presets"
            className="mt-1.5 flex items-center gap-1 overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => jump(0)}
              aria-pressed={selected === 0}
              className={`${CHIP} ${selected === 0 ? CHIP_ACTIVE : CHIP_IDLE}`}
            >
              Now
            </button>
            {PRESET_HOURS.map((hours) => (
              <button
                key={hours}
                type="button"
                onClick={() => jump(hours)}
                aria-pressed={selected === hours}
                disabled={hours > steps.length - 1}
                className={`${CHIP} ${selected === hours ? CHIP_ACTIVE : CHIP_IDLE}`}
              >
                +{hours}h
              </button>
            ))}
          </div>

          <div
            data-testid="forecast-time-track"
            role="progressbar"
            aria-label="Forecast position"
            aria-valuemin={0}
            aria-valuemax={steps.length - 1}
            aria-valuenow={index}
            aria-valuetext={label}
            className="relative mt-2 h-5 select-none"
          >
            <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded bg-dark-600" />
            <div
              className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded bg-sky-400"
              style={{ left: percent(0), width: `calc(${(index / Math.max(1, steps.length - 1)) * 100}% )` }}
            />
            {marks.map((mark) => (
              <span
                key={mark.key}
                aria-hidden="true"
                className="absolute top-full -translate-x-1/2 text-[9px] font-semibold text-gray-500"
                style={{ left: percent(mark.fraction) }}
              >
                {mark.label}
              </span>
            ))}
            <span
              aria-hidden="true"
              className="absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-500"
              style={{ left: percent(0) }}
            />
            <span
              aria-hidden="true"
              className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sky-400 bg-dark-900"
              style={{ left: percent(index / Math.max(1, steps.length - 1)) }}
            />
          </div>
        </div>

        <button
          type="button"
          aria-label="Previous hour"
          onClick={() => jump(selected - 1)}
          disabled={selected === 0}
          className={BUTTON}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Next hour"
          onClick={() => jump(selected + 1)}
          disabled={selected === steps.length - 1}
          className={BUTTON}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
