/**
 * Map Settings (SCRUM-368).
 *
 * The dialog is a shell: header, the two columns and the footer. The base map selector, the CARTO
 * key form and the layer rows are their own components, and the layer rows are drawn from a typed
 * schema, so this file holds the props, the theme choice and the open explanation — nothing else.
 */

import React, { useState } from 'react';
import { Map, X } from 'lucide-react';
import { MapTileLayer } from '../types';
import { isChartBase, isLightTileLayer } from './mapTiles';
import { MapSettingsBaseMap } from './MapSettingsBaseMap';
import { MapSettingsCartoKey } from './MapSettingsCartoKey';
import { MapSettingsLayers } from './MapSettingsLayers';
import { DARK_THEME, LIGHT_THEME } from './mapSettingsTheme';

interface MapSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  tileLayer: MapTileLayer;
  onChangeTileLayer: (layer: MapTileLayer) => void;
  cartoApiKey: string;
  onSaveCartoApiKey: (key: string) => void;
  /** The server holds a Google Maps key, so the hybrid layer can load (SCRUM-311). */
  googleSatelliteEnabled?: boolean;
  windOverlayVisible: boolean;
  onToggleWindOverlay: (visible: boolean) => void;
  windColorOverlayVisible: boolean;
  onToggleWindColorOverlay: (visible: boolean) => void;
  /** Forces the chart's reduced gradient opacity on every base (SCRUM-213). */
  windColorHighContrast: boolean;
  onToggleWindColorHighContrast: (enabled: boolean) => void;
  /** Ocean-current chevrons (SCRUM-100), independent of the wind layers. */
  waterCurrentsVisible: boolean;
  onToggleWaterCurrents: (visible: boolean) => void;
  /** Ocean-wave arrows (SCRUM-234), independent of the currents and the wind layers. */
  wavesVisible?: boolean;
  onToggleWaves?: (visible: boolean) => void;
  /** Nautical seamark overlay (SCRUM-175), off by default. */
  seamarksVisible: boolean;
  onToggleSeamarks: (visible: boolean) => void;
  /** CHS NONNA bathymetry for B.C. waters (SCRUM-205), off by default. */
  bcDepthVisible: boolean;
  onToggleBcDepth: (visible: boolean) => void;
  /** NOAA GOES infrared clouds over any base (SCRUM-499), off by default. */
  cloudsVisible?: boolean;
  onToggleClouds?: (visible: boolean) => void;
}

export const MapSettingsModal: React.FC<MapSettingsModalProps> = ({
  isOpen,
  onClose,
  tileLayer,
  onChangeTileLayer,
  cartoApiKey,
  onSaveCartoApiKey,
  googleSatelliteEnabled = true,
  windOverlayVisible,
  onToggleWindOverlay,
  windColorOverlayVisible,
  onToggleWindColorOverlay,
  windColorHighContrast,
  onToggleWindColorHighContrast,
  waterCurrentsVisible,
  onToggleWaterCurrents,
  wavesVisible = false,
  onToggleWaves = () => {},
  seamarksVisible,
  onToggleSeamarks,
  bcDepthVisible,
  onToggleBcDepth,
  cloudsVisible = false,
  onToggleClouds = () => {},
}) => {
  const light = isLightTileLayer(tileLayer);
  const theme = light ? LIGHT_THEME : DARK_THEME;
  // The chart carries NOAA's own aids, so the seamark overlay is suppressed there (SCRUM-214).
  const chartBase = isChartBase(tileLayer);
  // One explanation open at a time keeps the modal short even while it is being read.
  const [openInfo, setOpenInfo] = useState<string | null>(null);
  const toggleInfo = (id: string) => setOpenInfo((current) => (current === id ? null : id));

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div
        data-testid="map-settings-panel"
        data-theme={light ? 'light' : 'dark'}
        className={`w-full max-w-2xl ${theme.panel} border rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-full`}
      >
        {/* Header */}
        <div className={`flex items-center justify-between px-5 py-4 border-b ${theme.headerBorder} shrink-0`}>
          <div className="flex items-center gap-2">
            <Map className={`w-5 h-5 ${theme.icon}`} />
            <h2 className={`text-base font-semibold ${theme.title}`}>Map Settings & API Key</h2>
          </div>
          <button
            onClick={onClose}
            className={`p-1 rounded-lg transition ${theme.close}`}
            aria-label="Close map settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content: the body scrolls, so the footer below can never be pushed off screen */}
        <div className="p-5 overflow-y-auto flex-1 min-h-0" data-testid="map-settings-body">
          <div className="grid gap-5 md:grid-cols-2" data-testid="map-settings-columns">
            {/* Column 1: map options and the CARTO key */}
            <div className="space-y-5" data-testid="map-settings-column-options">
              <MapSettingsBaseMap
                tileLayer={tileLayer}
                onChangeTileLayer={onChangeTileLayer}
                googleSatelliteEnabled={googleSatelliteEnabled}
                theme={theme}
                openInfo={openInfo}
                onToggleInfo={toggleInfo}
              />
              <MapSettingsCartoKey cartoApiKey={cartoApiKey} onSaveCartoApiKey={onSaveCartoApiKey} theme={theme} />
            </div>

            {/* Column 2: map layers */}
            <div
              className={`space-y-5 border-t ${theme.headerBorder} pt-5 md:border-t-0 md:pt-0`}
              data-testid="map-settings-column-layers"
            >
              <MapSettingsLayers
                settings={{
                  windOverlayVisible,
                  onToggleWindOverlay,
                  windColorOverlayVisible,
                  onToggleWindColorOverlay,
                  windColorHighContrast,
                  onToggleWindColorHighContrast,
                  waterCurrentsVisible,
                  onToggleWaterCurrents,
                  wavesVisible,
                  onToggleWaves,
                  seamarksVisible,
                  onToggleSeamarks,
                  bcDepthVisible,
                  onToggleBcDepth,
                  cloudsVisible,
                  onToggleClouds,
                  chartBase,
                }}
                theme={theme}
                openInfo={openInfo}
                onToggleInfo={toggleInfo}
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className={`px-5 py-3 ${theme.footer} border-t flex justify-end shrink-0`}
          data-testid="map-settings-footer"
        >
          <button
            onClick={onClose}
            className={`px-4 py-1.5 text-xs font-medium rounded-lg transition ${theme.footerButton}`}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
