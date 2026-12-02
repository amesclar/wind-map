/**
 * The base map selector in Map Settings (SCRUM-368).
 *
 * One radio per base: CARTO (key), the two OpenStreetMap opt-ins (SCRUM-333), the NOAA paper chart,
 * the CHS chart (SCRUM-342), Seamap, Esri World Imagery (SCRUM-497, no key) and Google Satellite
 * when the server has a key (SCRUM-311). Each row is a `BaseLayerOption`, so the choices are entries
 * and not blocks of markup.
 */

import React from 'react';
import type { MapTileLayer } from '../types';
import {
  CHS_ATTRIBUTION_TEXT,
  CHS_COVERAGE_NOTICE,
  CHS_NOTICE,
  NOAA_ATTRIBUTION_TEXT,
  NOAA_COVERAGE_NOTICE,
  NOAA_NOTICE,
  OSM_RANGE_EXPORT_NOTE,
  SEAMAP_ATTRIBUTION_TEXT,
  SEAMAP_NOTICE,
  TILE_LAYER_NAMES,
} from './mapTiles';
import { BaseLayerOption } from './mapSettingsControls';
import type { ModalTheme } from './mapSettingsTheme';

export interface MapSettingsBaseMapProps {
  tileLayer: MapTileLayer;
  onChangeTileLayer: (layer: MapTileLayer) => void;
  /** The server holds a Google Maps key, so the hybrid layer can load (SCRUM-311). */
  googleSatelliteEnabled: boolean;
  theme: ModalTheme;
  /** The explanation open under one option; one at a time keeps the dialog short (SCRUM-323). */
  openInfo: string | null;
  onToggleInfo: (id: string) => void;
}

const FREE_BADGE = { text: 'Free • No Key Needed', kind: 'free' as const };

export const MapSettingsBaseMap: React.FC<MapSettingsBaseMapProps> = ({
  tileLayer,
  onChangeTileLayer,
  googleSatelliteEnabled,
  theme,
  openInfo,
  onToggleInfo,
}) => {
  const badge = (kind: 'free' | 'key', text: string) => ({
    text,
    className: kind === 'free' ? theme.badgeFree : theme.badgeKey,
  });
  const info = (id: string, label: string, children: React.ReactNode) => ({
    id,
    label,
    open: openInfo === id,
    onToggle: () => onToggleInfo(id),
    children,
  });

  return (
    <div>
      <label className={`block text-xs font-semibold ${theme.label} uppercase tracking-wider mb-2`}>
        Base Map Style
      </label>
      <div className="space-y-2">
        <BaseLayerOption
          layer="carto_dark"
          testId="tile-layer-carto-dark"
          title={TILE_LAYER_NAMES.carto_dark}
          badge={badge('key', 'API Key Required')}
          checked={tileLayer === 'carto_dark'}
          theme={theme}
          onChange={onChangeTileLayer}
          info={info(
            'carto_dark',
            'CARTO',
            'CARTO requires an API key to remove the "API KEY REQUIRED" watermark. The free key applies to CARTO only.',
          )}
        />

        {/* SCRUM-333: the Foundation's own tiles, opt-in only. The note states the export limit
            where the base is chosen, not only in the export dialog. */}
        {(['osm_dark', 'osm_standard'] as const).map((osmLayer) => (
          <BaseLayerOption
            key={osmLayer}
            layer={osmLayer}
            testId={`tile-layer-${osmLayer.replace('_', '-')}`}
            title={TILE_LAYER_NAMES[osmLayer]}
            badge={badge(FREE_BADGE.kind, FREE_BADGE.text)}
            note={<>{OSM_RANGE_EXPORT_NOTE} · © OpenStreetMap contributors</>}
            checked={tileLayer === osmLayer}
            theme={theme}
            onChange={onChangeTileLayer}
          />
        ))}

        <BaseLayerOption
          layer="paper_chart"
          testId="tile-layer-paper-chart"
          title={TILE_LAYER_NAMES.paper_chart}
          badge={badge(FREE_BADGE.kind, FREE_BADGE.text)}
          note={
            <>
              {NOAA_ATTRIBUTION_TEXT} · {NOAA_NOTICE}
            </>
          }
          checked={tileLayer === 'paper_chart'}
          theme={theme}
          onChange={onChangeTileLayer}
          info={info(
            'paper_chart',
            'NOAA',
            <>
              NOAA's official chart as the map itself: soundings, aids to navigation and channels, at about 0.5 s per
              tile because nothing is cached. {NOAA_COVERAGE_NOTICE}
            </>,
          )}
        />

        {/* SCRUM-342: the Canadian counterpart, for the waters the NOAA chart has none of. */}
        <BaseLayerOption
          layer="chs_chart"
          testId="tile-layer-chs-chart"
          title={TILE_LAYER_NAMES.chs_chart}
          badge={badge(FREE_BADGE.kind, FREE_BADGE.text)}
          note={
            <>
              {CHS_ATTRIBUTION_TEXT} · {CHS_NOTICE}
            </>
          }
          checked={tileLayer === 'chs_chart'}
          theme={theme}
          onChange={onChangeTileLayer}
          info={info(
            'chs_chart',
            'CHS',
            <>
              The Canadian Hydrographic Service chart for B.C. waters, where the NOAA chart has none: soundings, aids to
              navigation and channels, updated weekly. {CHS_COVERAGE_NOTICE}
            </>,
          )}
        />

        <BaseLayerOption
          layer="seamap"
          testId="tile-layer-seamap"
          title={TILE_LAYER_NAMES.seamap}
          badge={badge(FREE_BADGE.kind, FREE_BADGE.text)}
          note={
            <>
              {SEAMAP_ATTRIBUTION_TEXT} · {SEAMAP_NOTICE}
            </>
          }
          checked={tileLayer === 'seamap'}
          theme={theme}
          onChange={onChangeTileLayer}
          info={info(
            'seamap',
            'OpenWater',
            'Vector nautical detail: navigation aids and depth shading, not soundings. Its tiles stop at zoom 14 and overzoom beyond that. The wind gradient is drawn lighter here so the aids stay crisp; turning it off helps further.',
          )}
        />

        {/* SCRUM-497: the imagery base that can be exported, so it needs no key and no server flag. */}
        <BaseLayerOption
          layer="esri_satellite"
          testId="tile-layer-esri-satellite"
          title={TILE_LAYER_NAMES.esri_satellite}
          badge={badge(FREE_BADGE.kind, FREE_BADGE.text)}
          note=<>Tiles © Esri</>
          checked={tileLayer === 'esri_satellite'}
          theme={theme}
          onChange={onChangeTileLayer}
          info={info(
            'esri_satellite',
            'Esri Satellite',
            'Satellite imagery that exports to PNG, JPEG and PDF, unlike the Google base. No key needed.',
          )}
        />

        {googleSatelliteEnabled && (
          <BaseLayerOption
            layer="google_satellite"
            testId="tile-layer-google-satellite"
            title={TILE_LAYER_NAMES.google_satellite}
            badge={badge('free', 'Satellite')}
            note="Export unavailable on Google Maps due to licensing restrictions."
            checked={tileLayer === 'google_satellite'}
            theme={theme}
            onChange={onChangeTileLayer}
            info={info(
              'google_satellite',
              'Google Satellite',
              'High-resolution satellite imagery with coastal roads and place names.',
            )}
          />
        )}
      </div>
    </div>
  );
};
