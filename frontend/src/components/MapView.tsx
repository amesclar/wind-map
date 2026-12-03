import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SavedLocation,
  WeatherForecastResponse,
  MapTileLayer,
  UnitSystem,
  WindDirDisplay,
  WindSpeedUnit,
} from '../types';
import { hasWindData, WindOverlay } from './WindOverlay';
import { windColorOpacity, WindColorOverlay } from './WindColorOverlay';
import { WindColorLegend } from './WindColorLegend';
import { CurrentOverlay } from './CurrentOverlay';
import { WaveOverlay } from './WaveOverlay';
import { MapLegend } from './MapLegend';
import { MapNotices } from './MapNotices';
import type { GridWindPoint, SelectedGridPoint } from '../types';
import { BARB_SPACING_PX, SLOW_BARB_SPACING_PX, useWindGrid } from '../hooks/useWindGrid';
import { useSlowLink } from '../hooks/useSlowLink';
import { useCurrentGrid } from '../hooks/useCurrentGrid';
import { useWaveGrid } from '../hooks/useWaveGrid';
import { isLightBase, seamarksShownFor } from './mapTiles';
import { useBaseLayers } from '../hooks/useBaseLayers';
import { useMapInstance } from '../hooks/useMapInstance';
import { useSavedLocationMarkers } from '../hooks/useSavedLocationMarkers';
import googleMapsLogo from '../assets/google-maps-logo.png';

interface MapViewProps {
  locations: SavedLocation[];
  selectedLocation: SavedLocation | null;
  /** Where to look at startup without selecting it (SCRUM-248); flies, opens no pop-up. */
  focusLocation?: { latitude: number; longitude: number } | null;
  /** The live zoom, for the version copy and the feedback ticket (SCRUM-320). */
  onZoomLevelChange?: (zoom: number) => void;
  onSelectLocation: (loc: SavedLocation) => void;
  weatherMap: Record<number, WeatherForecastResponse>;
  tileLayerType: MapTileLayer;
  cartoApiKey: string;
  selectedModel: string;
  /** Display name of the selected model, for notices (SCRUM-225). */
  modelName?: string;
  windOverlayVisible: boolean;
  /** Color gradient layer and its legend (SCRUM-124); off unless turned on. */
  windColorOverlayVisible: boolean;
  /** Draws the gradient at the chart's lighter strength on every base (SCRUM-213). */
  windColorHighContrast?: boolean;
  /** Nautical seamark overlay (SCRUM-175); off unless turned on. */
  seamarksVisible?: boolean;
  /** CHS NONNA bathymetry for B.C. waters (SCRUM-205); off unless turned on. */
  bcDepthVisible?: boolean;
  /** NOAA GOES infrared clouds over any base map (SCRUM-499); off unless turned on. */
  cloudsVisible?: boolean;
  /** Ocean-current chevrons (SCRUM-99); off unless turned on. */
  waterCurrentsVisible?: boolean;
  /** Ocean-wave arrows (SCRUM-234); off unless turned on. */
  wavesVisible?: boolean;
  selectedGridPoint: SelectedGridPoint | null;
  onGridPointSelect: (pt: GridWindPoint) => void;
  /** Popup units follow the user's settings (SCRUM-92); default imperial / knots. */
  unitSystem?: UnitSystem;
  speedUnit?: WindSpeedUnit;
  /** How the barb pop-up shows direction (SCRUM-126); default barb. */
  dirDisplay?: WindDirDisplay;
  /** Selected forecast hour, ISO 8601 (SCRUM-115); null or absent means current conditions. */
  validTime?: string | null;
  /** Human-readable selected hour for the pop-ups (SCRUM-127), e.g. "Mon 23 Nov 12:00 PST". */
  validTimeLabel?: string | null;
  /** The map container, so the image export can capture it (SCRUM-116). */
  containerRef?: React.RefObject<HTMLDivElement | null>;
  /** The hour and points of each accepted grid response, for the range export (SCRUM-155). */
  onGridLoaded?: (frame: { validTime: string | null; points: GridWindPoint[] }) => void;
  /** Open-Meteo's request limit stopped the grid; carries its reset instant (SCRUM-170). */
  onGridQuotaExhausted?: (resetAt: string | null) => void;
  /** This app's own per-client limit stopped the grid; carries the wait it asked for (SCRUM-351). */
  onGridRateLimited?: (retryAfterSeconds: number | null) => void;
  /** Whether the current view's grid is in flight, so an export can wait for its barbs (SCRUM-242). */
  onGridLoadingChange?: (loading: boolean) => void;
  /** One-shot refresh trigger for the visible grid (SCRUM-113). */
  refreshSeq?: number;
  /** Opens Map Settings, so the base-map failure notice can offer a switch (SCRUM-302). */
  onOpenMapSettings?: () => void;
}

export const MapView: React.FC<MapViewProps> = ({
  locations,
  selectedLocation,
  focusLocation = null,
  onZoomLevelChange,
  onSelectLocation,
  weatherMap,
  tileLayerType,
  cartoApiKey,
  selectedModel,
  modelName,
  windOverlayVisible,
  windColorOverlayVisible,
  windColorHighContrast = false,
  waterCurrentsVisible = false,
  wavesVisible = false,
  seamarksVisible = false,
  bcDepthVisible = false,
  cloudsVisible = false,
  selectedGridPoint,
  onGridPointSelect,
  unitSystem = 'imperial',
  speedUnit = 'knots',
  dirDisplay = 'barb',
  validTime = null,
  validTimeLabel = null,
  containerRef,
  onGridLoaded,
  onGridQuotaExhausted,
  onGridRateLimited,
  refreshSeq,
  onGridLoadingChange,
  onOpenMapSettings,
}) => {
  // SCRUM-369: the map, its zoom and the export registration live in their own hook; so do the
  // markers, the fly-to and the pop-up tide. What stays here is the prop surface, the layers'
  // fetch hooks, the notices and the JSX that composes them.
  const {
    containerRef: mapContainerRef,
    mapRef: mapInstanceRef,
    map: mapInstance,
    zoomLevel,
  } = useMapInstance({ initialCenter: selectedLocation, onZoomLevelChange });

  // SCRUM-206: Seamap is a light sheet too, so barbs, currents and the gradient get the same
  // light-base treatment as the paper chart; only the chart's own coverage rules are chart-only.
  const lightBase = isLightBase(tileLayerType);
  // SCRUM-214: the chart carries its own aids, so the seamark overlay is suppressed on it without
  // changing the stored toggle; it returns as soon as another base is chosen.
  const seamarksShown = seamarksShownFor(tileLayerType, seamarksVisible);

  // SCRUM-275: the base map, the paper chart and its edge rule, the Seamap style, the seamarks and
  // the depth shading live in their own hook.
  const { chartBase, chartOutsideCoverage, chartStraddlesEdge, chartTilesFailed, retryChart, baseTilesFailed, retryBase } =
    useBaseLayers(mapInstance, { tileLayerType, cartoApiKey, seamarksShown, bcDepthVisible, cloudsVisible });

  // SCRUM-211: a saved location draws its own labelled barb, so the grid steps aside for it. Kept
  // memoised because the overlay rebuilds its icons whenever this identity changes.
  const chartKeepOut = useMemo(
    () => locations.map(({ latitude, longitude }) => ({ latitude, longitude })),
    [locations],
  );

  // SCRUM-196: a grid request that fails twice clears the barbs, so say why the layer is empty
  // instead of leaving what looks like a frozen map.
  const [gridFailed, setGridFailed] = useState(false);
  const handleGridError = useCallback(() => setGridFailed(true), []);

  // One grid fetch per view change, shared by every layer that draws it (SCRUM-122);
  // either layer keeps it alive (SCRUM-124).
  // A metered or slow link asks for fewer barbs (SCRUM-520): the same field, not a new one.
  const slowLink = useSlowLink();
  const gridPoints = useWindGrid(
    mapInstance,
    selectedModel,
    windOverlayVisible || windColorOverlayVisible,
    validTime,
    onGridLoaded,
    onGridQuotaExhausted,
    onGridLoadingChange,
    refreshSeq,
    handleGridError,
    onGridRateLimited,
    slowLink ? SLOW_BARB_SPACING_PX : BARB_SPACING_PX,
  );
  // A response replaces the empty layer, so the failure notice goes with it.
  useEffect(() => {
    if (gridPoints.length > 0) setGridFailed(false);
  }, [gridPoints]);
  // Currents have their own fetch and horizon: the layer follows the same selected hour
  // (SCRUM-99) but not the weather model or the wind layers.
  const currentPoints = useCurrentGrid(mapInstance, waterCurrentsVisible, validTime);
  // Waves mirror the currents: their own field, horizon and fetch, following the same hour.
  const wavePoints = useWaveGrid(mapInstance, wavesVisible, validTime);

  useSavedLocationMarkers(mapInstanceRef, {
    locations,
    selectedLocation,
    focusLocation,
    weatherMap,
    unitSystem,
    speedUnit,
    validTimeLabel,
    chartBase,
    onSelectLocation,
    validTime,
  });

  // Hand the node to both the internal ref (used to create the map) and the export's ref.
  // Memoised (SCRUM-283): a fresh function on every render makes React treat it as a different
  // ref, detaching and reattaching the node — and MapView re-renders on every grid update, so
  // the export hook's containerRef kept going null.
  const setContainer = useCallback(
    (node: HTMLDivElement | null) => {
      mapContainerRef.current = node;
      if (containerRef) containerRef.current = node;
    },
    [mapContainerRef, containerRef],
  );

  // Nothing drawable in the whole view (SCRUM-225): say so instead of showing an empty
  // "calm" map. Only when a wind layer is on, because otherwise absence is expected.
  const gridHasNoData =
    (windOverlayVisible || windColorOverlayVisible) &&
    gridPoints.length > 0 &&
    gridPoints.every((pt) => !hasWindData(pt));

  return (
    <div className={`w-full h-full relative isolate${chartBase ? ' chart-base' : ''}`}>
      <div
        ref={setContainer}
        data-testid="map-canvas"
        className="w-full h-full"
      />
      {/* SCRUM-319: +/- with the live level between them, where Leaflet put its own buttons. */}
      <div
        role="group"
        aria-label="Map zoom"
        data-testid="zoom-control"
        className="zoom-control absolute right-3 top-3 z-[800] flex w-7 flex-col items-stretch overflow-hidden rounded-lg border border-dark-600 bg-dark-800 shadow-lg"
      >
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => mapInstance?.zoomIn()}
          className="h-7 text-base leading-none text-gray-300 transition hover:bg-dark-700 hover:text-sky-400"
        >
          +
        </button>
        <span
          data-testid="zoom-level"
          aria-live="polite"
          className="flex h-6 items-center justify-center border-y border-dark-600 text-[11px] tabular-nums text-gray-300"
        >
          {zoomLevel ?? '–'}
        </span>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => mapInstance?.zoomOut()}
          className="h-7 text-base leading-none text-gray-300 transition hover:bg-dark-700 hover:text-sky-400"
        >
          −
        </button>
      </div>
      <MapNotices
        gridHasNoData={gridHasNoData}
        modelName={modelName ?? selectedModel}
        windLayerOn={windOverlayVisible || windColorOverlayVisible}
        gridFailed={gridFailed}
        tileLayerType={tileLayerType}
        chartBase={chartBase}
        chartOutsideCoverage={chartOutsideCoverage}
        chartStraddlesEdge={chartStraddlesEdge}
        chartTilesFailed={chartTilesFailed}
        retryChart={retryChart}
        baseTilesFailed={baseTilesFailed}
        retryBase={retryBase}
        onOpenMapSettings={onOpenMapSettings}
      />
      {/* The grid is shared with the gradient, so the barbs must hide on their own toggle
          (SCRUM-185): only the gradient keeping the fetch alive does not mean barbs are on. */}
      {windOverlayVisible && (
        <WindOverlay
          map={mapInstance}
          points={gridPoints}
          selectedPoint={selectedGridPoint}
          onGridPointSelect={onGridPointSelect}
          lightBase={lightBase}
          declutter={chartBase}
          keepOut={chartBase ? chartKeepOut : undefined}
          unitSystem={unitSystem}
          speedUnit={speedUnit}
          dirDisplay={dirDisplay}
          timeLabel={validTimeLabel}
        />
      )}
      <CurrentOverlay
        map={mapInstance}
        points={currentPoints}
        speedUnit={speedUnit}
        timeLabel={validTimeLabel}
      />
      <WaveOverlay
        map={mapInstance}
        points={wavePoints}
        unitSystem={unitSystem}
        timeLabel={validTimeLabel}
        currentsVisible={waterCurrentsVisible}
      />
      {/* Google branding requirement (SCRUM-311): the official Google logo badge, bottom-left */}
      {tileLayerType === 'google_satellite' && (
        <div
          data-testid="google-maps-badge"
          className="absolute bottom-2 left-2 z-[400] pointer-events-none px-1.5 py-1 rounded bg-black/60 shadow"
        >
          <img src={googleMapsLogo} alt="Google" className="h-3.5 w-auto select-none" />
        </div>
      )}
      {/* One key for every layer (SCRUM-263): wind always, currents and waves only while shown. */}
      <MapLegend
        speedUnit={speedUnit}
        unitSystem={unitSystem}
        currents={waterCurrentsVisible}
        waves={wavesVisible}
      />
      {windColorOverlayVisible && (
        <>
          <WindColorOverlay
            map={mapInstance}
            points={gridPoints}
            visible
            opacity={windColorOpacity({ onChart: lightBase, highContrast: windColorHighContrast })}
          />
          <WindColorLegend speedUnit={speedUnit} />
        </>
      )}
    </div>
  );
};
