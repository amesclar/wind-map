/**
 * Saved-location markers and the map's reaction to a selection (SCRUM-369).
 *
 * Markers are updated in place by location id (SCRUM-92), the map flies to the selection or the
 * startup focus (SCRUM-248, SCRUM-319), and each pop-up's tide slot is filled when it opens
 * (SCRUM-195, SCRUM-252). All three key off the same map and the same selection, so they live
 * together instead of in the component's effect list.
 */

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { SavedLocation, UnitSystem, WeatherForecastResponse, WindSpeedUnit } from '../types';
import { CHART_MIN_ZOOM } from '../components/mapTiles';
import { POPUP_OPTIONS, placePopupInView } from '../utils/popupPlacement';
import { buildTideBlockHtml, buildTideUnavailableHtml, loadPointTide } from '../utils/tideBlock';
import { buildLocationIcon, buildLocationPopup } from '../components/locationMarker';
import { useLatest } from './useLatest';

interface LocationMarker {
  location: SavedLocation;
  marker: L.Marker;
}

export interface SavedLocationMarkersOptions {
  locations: SavedLocation[];
  selectedLocation: SavedLocation | null;
  /** Where to look at startup without selecting it (SCRUM-248); flies, opens no pop-up. */
  focusLocation: { latitude: number; longitude: number } | null;
  weatherMap: Record<number, WeatherForecastResponse>;
  unitSystem: UnitSystem;
  speedUnit: WindSpeedUnit;
  validTimeLabel: string | null;
  /** The paper chart does not draw below its floor, so a flight on it is raised to that floor. */
  chartBase: boolean;
  onSelectLocation: (location: SavedLocation) => void;
  /** The selected forecast hour, ISO 8601 (SCRUM-115); null means current conditions. */
  validTime: string | null;
}

export function useSavedLocationMarkers(
  mapRef: React.RefObject<L.Map | null>,
  {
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
  }: SavedLocationMarkersOptions,
): void {
  const markersRef = useRef(new Map<number, LocationMarker>());
  // Latest click handler, so marker click listeners never go stale (SCRUM-92).
  const onSelectLocationRef = useLatest(onSelectLocation);
  // Read at fly time without re-flying when the base map changes.
  const chartBaseRef = useLatest(chartBase);

  // Saved-location markers, updated in place by location id (SCRUM-92): only added or
  // removed locations create or remove markers; the rest get a new icon and popup.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const ids = new Set(locations.map((loc) => loc.id));

    markers.forEach((entry, id) => {
      if (!ids.has(id)) {
        entry.marker.remove();
        markers.delete(id);
      }
    });

    locations.forEach((loc) => {
      const weather = weatherMap[loc.id];
      const icon = buildLocationIcon(weather, selectedLocation?.id === loc.id);
      const popup = buildLocationPopup(loc, weather, unitSystem, speedUnit, validTimeLabel);
      const existing = markers.get(loc.id);
      if (existing) {
        existing.location = loc;
        existing.marker.setLatLng([loc.latitude, loc.longitude]);
        existing.marker.setIcon(icon);
        existing.marker.setPopupContent(popup);
        return;
      }
      const entry: LocationMarker = {
        location: loc,
        marker: L.marker([loc.latitude, loc.longitude], { icon }).addTo(map),
      };
      entry.marker.bindPopup(popup, POPUP_OPTIONS);
      // Reads the entry and handler at click time, so neither goes stale.
      entry.marker.on('click', () => onSelectLocationRef.current(entry.location));
      markers.set(loc.id, entry);
    });
  }, [
    locations,
    weatherMap,
    selectedLocation,
    unitSystem,
    speedUnit,
    validTimeLabel,
    onSelectLocationRef,
    chartBase,
    mapRef,
  ]);

  // Remove all saved-location markers when the map goes away
  useEffect(() => {
    const markers = markersRef.current;
    return () => {
      markers.forEach((entry) => entry.marker.remove());
      markers.clear();
    };
  }, []);

  // Fly to the selection, or to the startup focus (SCRUM-248): the focus only moves the map, so
  // the app opens on the current location with no marker highlighted and no details pop-up.
  useEffect(() => {
    const map = mapRef.current;
    const target = selectedLocation ?? focusLocation;
    if (!map || !target) return;

    // SCRUM-319: a selection moves the map, it does not reset the zoom. The flight keeps the level
    // the user set; on the chart, which does not draw below its floor (SCRUM-203), it is raised to
    // that floor and never lowered further.
    const current = map.getZoom();
    const zoom = chartBaseRef.current ? Math.max(current, CHART_MIN_ZOOM) : current;
    map.flyTo([target.latitude, target.longitude], zoom, {
      duration: 1.2,
      easeLinearity: 0.25,
    });

    if (selectedLocation) markersRef.current.get(selectedLocation.id)?.marker.openPopup();
  }, [selectedLocation, focusLocation, chartBaseRef, mapRef]);

  // Fill a pop-up's tide slot when it opens (SCRUM-195). The slot carries only the point; the
  // hour is this render's `validTime`, so the tide matches the rest of the pop-up.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let cancelled = false;
    const onPopupOpen = (event: L.PopupEvent) => {
      const element = event.popup.getElement();
      // Keep the whole card inside the panel even when the marker sits at an edge (SCRUM-252).
      placePopupInView(map, element);
      // Leaflet animates its own auto-pan after this event; settle the card once it stops.
      map.once('moveend', () => placePopupInView(map, element));
      const slot = element?.querySelector<HTMLElement>('[data-tide-slot]');
      if (!slot) return;
      const lat = Number(slot.dataset.tideLat);
      const lon = Number(slot.dataset.tideLon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      loadPointTide(lat, lon, validTime)
        .then((tide) => {
          if (!cancelled) {
            slot.innerHTML = buildTideBlockHtml(tide, unitSystem, validTime === null, validTimeLabel);
            // The tide block can make the card taller than the space the pan left it.
            placePopupInView(map, element);
          }
        })
        .catch(() => {
          // A failed load says so (SCRUM-316); only a point with no water stays silent.
          if (!cancelled) {
            slot.innerHTML = buildTideUnavailableHtml();
            placePopupInView(map, element);
          }
        });
    };
    map.on('popupopen', onPopupOpen);
    return () => {
      cancelled = true;
      map.off('popupopen', onPopupOpen);
    };
  }, [mapRef, unitSystem, validTime, validTimeLabel]);
}
