/**
 * The Leaflet map itself (SCRUM-369).
 *
 * Creating the map, registering it for the image export and following the zoom level are one
 * lifecycle: they all key off the same instance and none of them is about a layer. `MapView` keeps
 * the refs' consumers — the markers, the pop-ups and the layers — and composes them onto this.
 */

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM } from '../constants';
import { registerCaptureMap } from '../utils/captureReadiness';
import { useLatest } from './useLatest';

export interface MapInstanceOptions {
  /** Where the map opens. Read once, at creation: later selections fly instead of re-centring. */
  initialCenter: { latitude: number; longitude: number } | null;
  /** The live zoom, for the version copy and the feedback ticket (SCRUM-320). */
  onZoomLevelChange?: (zoom: number) => void;
}

export interface MapInstance {
  /** The node the map is created in; `MapView` also hands it to the export. */
  containerRef: React.RefObject<HTMLDivElement | null>;
  /** The live map, for effects that run before the state below has re-rendered. */
  mapRef: React.RefObject<L.Map | null>;
  /** The same map as state, so the layers re-render once it exists. */
  map: L.Map | null;
  /** SCRUM-319: the level the zoom control shows. */
  zoomLevel: number | null;
}

export function useMapInstance({ initialCenter, onZoomLevelChange }: MapInstanceOptions): MapInstance {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number | null>(null);

  // The owner reads the same zoom for the version copy and the feedback ticket (SCRUM-320).
  const onZoomLevelChangeRef = useLatest(onZoomLevelChange);
  // Read at creation time only: the map is built once and later selections fly to their target.
  const initialCenterRef = useLatest(initialCenter);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const target = initialCenterRef.current;
    const instance = L.map(container, {
      center: target ? [target.latitude, target.longitude] : DEFAULT_MAP_CENTER,
      zoom: DEFAULT_MAP_ZOOM,
      zoomControl: false,
    });

    mapRef.current = instance;
    setMap(instance);
    // The export waits on this map's tile layers, including the window before new tiles exist
    // (SCRUM-204): a capture right after a layer is enabled must not miss it.
    const unregisterCapture = registerCaptureMap(instance);

    // The shell follows the visual viewport (SCRUM-393), so this box can change size without the
    // window resizing. Leaflet only listens to the window and would keep painting at the old size.
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => instance.invalidateSize());
    observer?.observe(container);

    return () => {
      observer?.disconnect();
      unregisterCapture();
      instance.remove();
      mapRef.current = null;
      setMap(null);
    };
    // The map is created once; a later selection moves it with flyTo, not by rebuilding it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // SCRUM-319: the zoom control shows the level it is at. Leaflet's own control has no room for a
  // value, so the readable copy lives in the app's control and follows every zoom (wheel, buttons,
  // keyboard), not just its own buttons.
  useEffect(() => {
    if (!map) return;
    const update = () => {
      const level = map.getZoom();
      setZoomLevel(level);
      onZoomLevelChangeRef.current?.(level);
    };
    update();
    map.on('zoom', update);
    map.on('zoomend', update);
    return () => {
      map.off('zoom', update);
      map.off('zoomend', update);
    };
  }, [map, onZoomLevelChangeRef]);

  return { containerRef, mapRef, map, zoomLevel };
}
