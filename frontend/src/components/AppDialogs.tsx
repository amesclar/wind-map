/**
 * The five dialogs App can open (SCRUM-370): map settings, feedback, the quota and rate warning,
 * preferences and the export dialog. They sit outside the map, so App only decides which is open and
 * passes the state each one edits; the wiring lives here instead of at the end of a 450-line App.
 *
 * Each dialog is loaded on first open (SCRUM-526). The startup bundle carried all five - map
 * settings, its sections, the export form and the feedback form - although a first paint needs none
 * of them; Vite now emits them as their own chunks, and a view that never opens a dialog never
 * downloads it.
 */

import React, { Suspense } from 'react';
import type { useMapExport } from '../hooks/useMapExport';
import type { useMapSettings, useUnitPreferences } from '../hooks/useSettings';
import { GOOGLE_MAP_EXPORT_DISABLED_REASON, osmRangeExportBlockedReason } from './mapTiles';

const MapSettingsModal = React.lazy(() =>
  import('./MapSettingsModal').then((module) => ({ default: module.MapSettingsModal })),
);
const PreferencesModal = React.lazy(() =>
  import('./PreferencesModal').then((module) => ({ default: module.PreferencesModal })),
);
const FeedbackModal = React.lazy(() =>
  import('./FeedbackModal').then((module) => ({ default: module.FeedbackModal })),
);
const QuotaWarningDialog = React.lazy(() =>
  import('./QuotaWarningDialog').then((module) => ({ default: module.QuotaWarningDialog })),
);
const MapExportDialog = React.lazy(() =>
  import('./MapExportDialog').then((module) => ({ default: module.MapExportDialog })),
);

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
  // The fallback is nothing: a dialog is mounted only once it is open, and it can only be opened by
  // a click, so the chunk arrives within the same interaction and no placeholder is ever seen.
  const loading = null;

  return (
    <>
      {isMapSettingsOpen && (
        <Suspense fallback={loading}>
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
        </Suspense>
      )}

      {isFeedbackOpen && (
        <Suspense fallback={loading}>
          <FeedbackModal isOpen={isFeedbackOpen} onClose={onCloseFeedback} mapZoom={mapZoom} />
        </Suspense>
      )}

      {(quotaWarning !== null || rateWarning !== null) && (
        <Suspense fallback={loading}>
          <QuotaWarningDialog
            isOpen={quotaWarning !== null || rateWarning !== null}
            resetAt={quotaWarning?.resetAt ?? null}
            timezone={timezone}
            rateLimited={rateWarning}
            onClose={onCloseWarnings}
          />
        </Suspense>
      )}

      {isPreferencesOpen && (
        <Suspense fallback={loading}>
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
        </Suspense>
      )}

      {mapExport.isDialogOpen && (
        <Suspense fallback={loading}>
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
        </Suspense>
      )}
    </>
  );
};
