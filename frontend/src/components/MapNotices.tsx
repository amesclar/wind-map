/**
 * The notices that sit over the map (SCRUM-369).
 *
 * Empty wind, a failed grid, the chart's coverage and tile notices, and the base map's failure
 * with its retry and settings buttons. They were JSX inside `MapView`, where they pushed the
 * layers off the screen; the copy, the test ids and the dismissal rule are unchanged.
 */

import { useEffect, useState } from 'react';
import type { MapTileLayer } from '../types';
import {
  baseTileFailureNotice,
  CHART_EDGE_NOTICE,
  CHART_TILE_FAILURE_NOTICE,
  chartCoverageNotice,
} from './mapTiles';

export interface MapNoticesProps {
  /** The view's wind layer has points and none of them carries wind (SCRUM-225). */
  gridHasNoData: boolean;
  /** Name of the selected model, for the empty-wind notice. */
  modelName: string;
  /** A wind layer is on, so a failed grid is worth explaining (SCRUM-196). */
  windLayerOn: boolean;
  gridFailed: boolean;
  tileLayerType: MapTileLayer;
  chartBase: boolean;
  chartOutsideCoverage: boolean;
  chartStraddlesEdge: boolean;
  chartTilesFailed: boolean;
  retryChart: () => void;
  baseTilesFailed: boolean;
  retryBase: () => void;
  onOpenMapSettings?: () => void;
}

export const MapNotices: React.FC<MapNoticesProps> = ({
  gridHasNoData,
  modelName,
  windLayerOn,
  gridFailed,
  tileLayerType,
  chartBase,
  chartOutsideCoverage,
  chartStraddlesEdge,
  chartTilesFailed,
  retryChart,
  baseTilesFailed,
  retryBase,
  onOpenMapSettings,
}) => {
  // SCRUM-302: a dismissal covers this failure only. A new base, or the notice clearing and
  // tripping again, brings it back.
  const [baseNoticeDismissed, setBaseNoticeDismissed] = useState(false);
  useEffect(() => {
    setBaseNoticeDismissed(false);
  }, [tileLayerType, baseTilesFailed]);

  return (
    <>
      {gridHasNoData && (
        <div
          data-testid="no-wind-data-notice"
          role="note"
          className="absolute left-1/2 top-20 z-[750] -translate-x-1/2 rounded-lg border border-dark-600 bg-dark-800/95 px-3 py-2 text-[11px] leading-snug text-gray-300 shadow-lg pointer-events-none"
        >
          No data from {modelName} for this area
        </div>
      )}
      {gridFailed && windLayerOn && (
        <div
          data-testid="wind-grid-error-notice"
          role="status"
          className="absolute left-1/2 top-20 z-[750] -translate-x-1/2 rounded-lg border border-dark-600 bg-dark-800/95 px-3 py-2 text-[11px] leading-snug text-gray-300 shadow-lg pointer-events-none"
        >
          Wind data could not load. Pan or zoom to try again.
        </div>
      )}
      {chartBase && (chartOutsideCoverage || chartTilesFailed || chartStraddlesEdge) && (
        <div className="absolute right-3 top-24 z-[750] flex max-w-[260px] flex-col items-end gap-2">
          {chartTilesFailed && (
            <div
              data-testid="chart-tile-error-notice"
              role="status"
              className="rounded-lg border border-dark-600 bg-dark-800/95 px-3 py-2 text-[11px] leading-snug text-gray-300 shadow-lg"
            >
              <div>{CHART_TILE_FAILURE_NOTICE}</div>
              <button
                type="button"
                data-testid="chart-retry"
                onClick={retryChart}
                className="mt-1.5 rounded-md border border-sky-500/60 bg-sky-600 px-2 py-0.5 text-[11px] font-medium text-white transition hover:bg-sky-500"
              >
                Retry chart tiles
              </button>
            </div>
          )}
          {chartStraddlesEdge && !chartOutsideCoverage && (
            <div
              data-testid="chart-edge-notice"
              role="note"
              className="rounded-lg border border-dark-600 bg-dark-800/95 px-3 py-2 text-[11px] leading-snug text-gray-300 shadow-lg pointer-events-none"
            >
              {CHART_EDGE_NOTICE}
            </div>
          )}
          {chartOutsideCoverage && (
            <div
              data-testid="chart-coverage-notice"
              role="note"
              className="rounded-lg border border-dark-600 bg-dark-800/95 px-3 py-2 text-[11px] leading-snug text-gray-300 shadow-lg pointer-events-none"
            >
              {chartCoverageNotice(tileLayerType)}
            </div>
          )}
        </div>
      )}
      {/* A provider refusing or breaking used to look like a rendering bug - a handful of tiles and
          an empty background. The chart keeps its own notice (SCRUM-217). */}
      {!chartBase && baseTilesFailed && !baseNoticeDismissed && (
        <div className="absolute right-3 top-24 z-[750] flex max-w-[260px] flex-col items-end gap-2">
          <div
            data-testid="base-tile-error-notice"
            role="status"
            className="rounded-lg border border-dark-600 bg-dark-800/95 px-3 py-2 text-[11px] leading-snug text-gray-300 shadow-lg"
          >
            <div>{baseTileFailureNotice(tileLayerType)}</div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="base-retry"
                onClick={retryBase}
                className="rounded-md border border-sky-500/60 bg-sky-600 px-2 py-0.5 text-[11px] font-medium text-white transition hover:bg-sky-500"
              >
                Retry
              </button>
              {onOpenMapSettings && (
                <button
                  type="button"
                  data-testid="base-open-settings"
                  onClick={onOpenMapSettings}
                  className="rounded-md border border-dark-500 px-2 py-0.5 text-[11px] font-medium text-gray-200 transition hover:border-sky-500/60 hover:text-white"
                >
                  Map settings
                </button>
              )}
              <button
                type="button"
                data-testid="base-dismiss"
                onClick={() => setBaseNoticeDismissed(true)}
                className="px-1 py-0.5 text-[11px] text-gray-400 transition hover:text-gray-200"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
