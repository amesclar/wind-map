/**
 * The controls every settings section draws with (SCRUM-368).
 *
 * The circle-i explanation (SCRUM-323), its panel, the on/off switch and one base-map radio were
 * copied into each block of `MapSettingsModal`; here each exists once, so the sections read as
 * content. Test ids and aria wiring are the ones the dialog already used.
 */

import React from 'react';
import { Info } from 'lucide-react';
import type { MapTileLayer } from '../types';
import type { ModalTheme } from './mapSettingsTheme';

/** The circle-i control that reveals one row's long explanation (SCRUM-323). */
export const InfoToggle: React.FC<{
  id: string;
  label: string;
  theme: ModalTheme;
  open: boolean;
  onToggle: () => void;
  className?: string;
}> = ({ id, label, theme, open, onToggle, className = '' }) => (
  <button
    type="button"
    data-testid={`info-${id}`}
    aria-label={`About ${label}`}
    aria-expanded={open}
    aria-controls={`info-panel-${id}`}
    title={`About ${label}`}
    onClick={onToggle}
    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${theme.info} ${className}`}
  >
    <Info className="w-3 h-3" />
  </button>
);

export const InfoPanel: React.FC<{
  id: string;
  theme: ModalTheme;
  children: React.ReactNode;
}> = ({ id, theme, children }) => (
  <div
    id={`info-panel-${id}`}
    data-testid={`info-panel-${id}`}
    className={`mt-1.5 border-t pt-1.5 text-xs ${theme.infoPanel}`}
  >
    {children}
  </div>
);

/** One on/off switch; disabled rows keep the stored value but cannot be flipped. */
export const SettingToggle: React.FC<{
  testId: string;
  label: string;
  value: boolean;
  theme: ModalTheme;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
}> = ({ testId, label, value, theme, onChange, disabled = false, className = 'ml-3' }) => (
  <button
    data-testid={testId}
    type="button"
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!value)}
    className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-hidden disabled:opacity-40 disabled:cursor-not-allowed ${className} ${
      value ? 'bg-sky-500' : theme.toggleOff
    }`}
    aria-pressed={value}
  >
    <span
      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${
        value ? 'translate-x-4' : 'translate-x-0'
      }`}
    />
  </button>
);

export interface BaseLayerOptionProps {
  /** The selected radio, e.g. `carto_dark`; also the suffix of its test ids and info panel. */
  layer: MapTileLayer;
  testId: string;
  title: string;
  badge: { text: string; className: string };
  note?: React.ReactNode;
  checked: boolean;
  theme: ModalTheme;
  onChange: (layer: MapTileLayer) => void;
  info?: {
    id: string;
    label: string;
    open: boolean;
    onToggle: () => void;
    children: React.ReactNode;
  };
}

/** One base-map choice: the radio, its name, badge and note, plus the optional circle-i. */
export const BaseLayerOption: React.FC<BaseLayerOptionProps> = ({
  layer,
  testId,
  title,
  badge,
  note,
  checked,
  theme,
  onChange,
  info,
}) => (
  <div className="relative">
    <label
      data-testid={testId}
      className={`flex items-start gap-3 p-2.5 rounded-lg border cursor-pointer transition ${theme.option} ${
        info ? 'pr-9' : ''
      }`}
    >
      <input
        type="radio"
        name="tileLayer"
        checked={checked}
        onChange={() => onChange(layer)}
        className="mt-0.5 text-sky-500 focus:ring-sky-500"
      />
      <div>
        <div className={`text-sm font-medium ${theme.optionTitle} flex items-center gap-2`}>
          {title}
          <span className={`text-[10px] px-1.5 py-0.2 rounded border ${badge.className}`}>{badge.text}</span>
        </div>
        {note !== undefined && <div className={`text-xs ${theme.note} mt-0.5`}>{note}</div>}
        {info?.open && (
          <InfoPanel id={info.id} theme={theme}>
            {info.children}
          </InfoPanel>
        )}
      </div>
    </label>
    {info && (
      <InfoToggle
        id={info.id}
        label={info.label}
        theme={theme}
        open={info.open}
        onToggle={info.onToggle}
        className="absolute right-2 top-2"
      />
    )}
  </div>
);
