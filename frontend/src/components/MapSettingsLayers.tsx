/**
 * The layer column of Map Settings (SCRUM-368).
 *
 * The rows come from `mapSettingsSchema.tsx`, so this file only knows how one section and one row
 * look: the icon and heading, then the title, the circle-i explanation, the note and the switch.
 * Adding a layer means adding a schema entry and its state, not another copy of this markup.
 */

import React from 'react';
import { InfoPanel, InfoToggle, SettingToggle } from './mapSettingsControls';
import { layerSections, type LayerSettings, type ToggleSetting } from './mapSettingsSchema';
import type { ModalTheme } from './mapSettingsTheme';

export interface MapSettingsLayersProps {
  settings: LayerSettings;
  theme: ModalTheme;
  /** The explanation open under one row; one at a time keeps the dialog short (SCRUM-323). */
  openInfo: string | null;
  onToggleInfo: (id: string) => void;
}

const SettingRow: React.FC<{
  setting: ToggleSetting;
  theme: ModalTheme;
  open: boolean;
  onToggleInfo: (id: string) => void;
}> = ({ setting, theme, open, onToggleInfo }) => (
  <div
    className={`flex items-center justify-between p-2.5 rounded-lg border transition ${theme.option} ${
      setting.nested ? theme.subPanel : ''
    }`}
  >
    <div className="min-w-0">
      <div className={`text-sm font-medium ${theme.optionTitle} flex items-center gap-1.5`}>
        {setting.title}
        <InfoToggle
          id={setting.key}
          label={setting.infoLabel}
          theme={theme}
          open={open}
          onToggle={() => onToggleInfo(setting.key)}
        />
      </div>
      {setting.note !== undefined && <div className={`text-xs ${theme.note} mt-0.5`}>{setting.note}</div>}
      {open && (
        <InfoPanel id={setting.key} theme={theme}>
          {setting.info}
        </InfoPanel>
      )}
    </div>
    <SettingToggle
      testId={setting.testId}
      label={setting.title}
      value={setting.value}
      theme={theme}
      onChange={setting.onChange}
      disabled={setting.disabled}
    />
  </div>
);

export const MapSettingsLayers: React.FC<MapSettingsLayersProps> = ({ settings, theme, openInfo, onToggleInfo }) => (
  <>
    {layerSections(settings).map((section) => {
      const Icon = section.icon;
      return (
        <div key={section.key} className={section.separated ? `pt-2 border-t ${theme.headerBorder}` : ''}>
          <label
            className={`block text-xs font-semibold ${theme.label} uppercase tracking-wider mb-2 flex items-center gap-1.5`}
          >
            <Icon className={`w-3.5 h-3.5 ${theme.icon}`} />
            {section.heading}
          </label>
          <div className="space-y-2">
            {section.settings.map((setting) => (
              <SettingRow
                key={setting.key}
                setting={setting}
                theme={theme}
                open={openInfo === setting.key}
                onToggleInfo={onToggleInfo}
              />
            ))}
          </div>
        </div>
      );
    })}
  </>
);
