/**
 * The five dialogs App can open (SCRUM-370): map settings, feedback, the quota and rate warning,
 * preferences and the export dialog. They sit outside the map, so App only decides which is open and
 * passes the state each one edits; the wiring lives here instead of at the end of a 450-line App.
 */

import React from 'react';
import type { useMapExport } from '../hooks/useMapExport';
import type { useMapSettings, useUnitPreferences } from '../hooks/useSettings';
import { GOOGLE_MAP_EXPORT_DISABLED_REASON, osmRangeExportBlockedReason } from './mapTiles';
import { MapExportDialog } from './MapExportDialog';
import { MapSettingsModal } from './MapSettingsModal';
import { PreferencesModal } from './PreferencesModal';
import { FeedbackModal } from './FeedbackModal';
import { QuotaWarningDialog } from './QuotaWarningDialog';

interface AppDialogsProps {
  mapSettings: ReturnType<typeof useMapSettings>;
  units: ReturnType<typeof useUnitPreferences>;
  mapExport: ReturnType<typeof useMapExport>;
  /** The server holds a Google Maps key, so the satellite layer can load (SCRUM-311). */
  googleSatelliteEnabled: boolean;
  /** The live map zoom, filed with a feedback ticket (SCRUM-320). */
  mapZoom: number | null;
  timezone: string;
  onSelectTimezone: (timezone: string) => void;
  isMapSettingsOpen: boolean;
  onCloseMapSettings: () => void;
  isPreferencesOpen: boolean;
  onClosePreferences: () => void;
  isFeedbackOpen: boolean;
  onCloseFeedback: () => void;
  /** Set when Open-Meteo's quota stops the grid (SCRUM-170); the rate warning replaces it. */
  quotaWarning: { resetAt: string | null } | null;
  /** Set when this app's own 429 stops a request (SCRUM-351). */
  rateWarning: { retryAfterSeconds: number | null } | null;
  onCloseWarnings: () => void;
}

export const AppDialogs: React.FC<AppDialogsProps> = ({
  mapSettings,
  units,
  mapExport,
  googleSatelliteEnabled,
  mapZoom,
  timezone,
  onSelectTimezone,
  isMapSettingsOpen,
  onCloseMapSettings,
  isPreferencesOpen,
  onClosePreferences,
  isFeedbackOpen,
  onCloseFeedback,
  quotaWarning,
  rateWarning,
  onCloseWarnings,
}) => {
  // Google's terms forbid saving its imagery (SCRUM-311), and the OSM bases refuse range exports.
  const exportsDisabled = mapSettings.tileLayer === 'google_satellite';

  return (
    <>
      <MapSettingsModal
        isOpen={isMapSettingsOpen}
        onClose={onCloseMapSettings}
        tileLayer={mapSettings.tileLayer}
        onChangeTileLayer={mapSettings.setTileLayer}
        cartoApiKey={mapSettings.cartoApiKey}
        onSaveCartoApiKey={mapSettings.saveCartoApiKey}
        googleSatelliteEnabled={googleSatelliteEnabled}
        windOverlayVisible={mapSettings.windOverlayVisible}
        onToggleWindOverlay={mapSettings.setWindOverlayVisible}
        windColorOverlayVisible={mapSettings.windColorOverlayVisible}
        onToggleWindColorOverlay={mapSettings.setWindColorOverlayVisible}
        windColorHighContrast={mapSettings.windColorHighContrast}
        onToggleWindColorHighContrast={mapSettings.setWindColorHighContrast}
        waterCurrentsVisible={mapSettings.waterCurrentsVisible}
        onToggleWaterCurrents={mapSettings.setWaterCurrentsVisible}
        wavesVisible={mapSettings.wavesVisible}
        onToggleWaves={mapSettings.setWavesVisible}
        seamarksVisible={mapSettings.seamarksVisible}
        onToggleSeamarks={mapSettings.setSeamarksVisible}
        bcDepthVisible={mapSettings.bcDepthVisible}
        onToggleBcDepth={mapSettings.setBcDepthVisible}
        cloudsVisible={mapSettings.cloudsVisible}
        onToggleClouds={mapSettings.setCloudsVisible}
      />

      <FeedbackModal isOpen={isFeedbackOpen} onClose={onCloseFeedback} mapZoom={mapZoom} />
      <QuotaWarningDialog
        isOpen={quotaWarning !== null || rateWarning !== null}
        resetAt={quotaWarning?.resetAt ?? null}
        timezone={timezone}
        rateLimited={rateWarning}
        onClose={onCloseWarnings}
      />

      <PreferencesModal
        isOpen={isPreferencesOpen}
        onClose={onClosePreferences}
        timezone={timezone}
        onSelectTimezone={onSelectTimezone}
        unitSystem={units.unitSystem}
        onSelectUnitSystem={units.setUnitSystem}
        speedUnit={units.speedUnit}
        onSelectSpeedUnit={units.setSpeedUnit}
        dirDisplay={units.dirDisplay}
        onSelectDirDisplay={units.setDirDisplay}
      />

      <MapExportDialog
        isOpen={mapExport.isDialogOpen}
        onClose={mapExport.closeDialog}
        onExport={mapExport.handleExport}
        fileBaseName={mapExport.fileBaseName}
        busy={mapExport.savingMap}
        timezone={timezone}
        rangeHours={mapExport.rangeHours}
        viewportTiles={mapExport.viewportTiles}
        progress={mapExport.rangeProgress}
        error={mapExport.exportError}
        onCancelRange={mapExport.handleCancelRange}
        onSaveCaptured={mapExport.handleSaveCaptured}
        disabled={exportsDisabled}
        disabledReason={GOOGLE_MAP_EXPORT_DISABLED_REASON}
        rangeDisabledReason={osmRangeExportBlockedReason(mapSettings.tileLayer)}
      />
    </>
  );
};
