/**
 * The map layer settings as data (SCRUM-368).
 *
 * Each row of the Map Settings dialog's layer column — wind barbs, the colour gradient and its high
 * contrast variant, currents, waves, seamarks and the B.C. depth shading — is one entry here: its
 * key, heading, label, explanation, default and control. The section component renders the table, so
 * a new layer is an entry plus its state in `useSettings`, not another block of JSX.
 */

import React from 'react';
import { Anchor, Cloud, Layers, MoveRight, Palette, Waves, Wind, type LucideIcon } from 'lucide-react';
import {
  NONNA_ATTRIBUTION_TEXT,
  NONNA_DERIVATIVE_NOTICE,
  NONNA_NOTICE,
  SEAMARK_ATTRIBUTION_TEXT,
  SEAMARK_HIDDEN_ON_CHART,
  SEAMARK_NOTICE,
} from './mapTiles';

/** One row: a boolean the user can flip, with the copy that explains it. */
export interface ToggleSetting {
  /** Stable key, also the id of the circle-i control and its panel. */
  key: string;
  /** Text after "About " on the circle-i control. */
  infoLabel: string;
  /** The row's title. */
  title: string;
  /** Long explanation, revealed by the circle-i. */
  info: React.ReactNode;
  /** Attribution or availability line under the title. */
  note?: React.ReactNode;
  /** The switch's test id. */
  testId: string;
  /** Which control draws it; only `toggle` exists today. */
  control: 'toggle';
  /** The stored value. */
  value: boolean;
  onChange: (next: boolean) => void;
  /** Drawn in the section's inset panel rather than as its own row. */
  nested?: boolean;
  /** Kept switchable but visibly unavailable (seamarks on the chart, SCRUM-214). */
  disabled?: boolean;
}

/** A titled group of rows; the heading carries the icon and the uppercase label. */
export interface SettingSection {
  key: string;
  heading: string;
  icon: LucideIcon;
  /** True for every section after the first, which draws the separator above it. */
  separated: boolean;
  settings: ToggleSetting[];
}

/** Everything the user has chosen that the layer rows read. */
export interface LayerSettings {
  windOverlayVisible: boolean;
  onToggleWindOverlay: (visible: boolean) => void;
  windColorOverlayVisible: boolean;
  onToggleWindColorOverlay: (visible: boolean) => void;
  windColorHighContrast: boolean;
  onToggleWindColorHighContrast: (enabled: boolean) => void;
  waterCurrentsVisible: boolean;
  onToggleWaterCurrents: (visible: boolean) => void;
  wavesVisible: boolean;
  onToggleWaves: (visible: boolean) => void;
  seamarksVisible: boolean;
  onToggleSeamarks: (visible: boolean) => void;
  bcDepthVisible: boolean;
  onToggleBcDepth: (visible: boolean) => void;
  /** Satellite clouds (SCRUM-499); off unless turned on. */
  cloudsVisible: boolean;
  onToggleClouds: (visible: boolean) => void;
  /** The chart carries its own aids, so the seamark overlay is suppressed there (SCRUM-214). */
  chartBase: boolean;
}

export function layerSections(settings: LayerSettings): SettingSection[] {
  const { chartBase } = settings;
  return [
    {
      key: 'wind',
      heading: 'Wind Grid Overlay',
      icon: Wind,
      separated: false,
      settings: [
        {
          key: 'wind',
          infoLabel: 'wind barbs',
          title: 'Show wind barbs across map',
          info: 'Displays a continuous grid of wind direction and speed indicators over the visible viewport.',
          testId: 'wind-overlay-toggle',
          control: 'toggle',
          value: settings.windOverlayVisible,
          onChange: settings.onToggleWindOverlay,
        },
      ],
    },
    {
      key: 'color',
      heading: 'Wind Color Gradient',
      icon: Palette,
      separated: true,
      settings: [
        {
          key: 'wind_color',
          infoLabel: 'the wind colour gradient',
          title: 'Color the map by wind speed',
          info: "Smooth gradient with a legend, drawn from the same grid as the barbs. Barbs keep a crisp outline so they stay readable. On the NOAA base the gradient draws lighter; turning it off keeps the chart's own symbols crisp.",
          testId: 'wind-color-overlay-toggle',
          control: 'toggle',
          value: settings.windColorOverlayVisible,
          onChange: settings.onToggleWindColorOverlay,
        },
        {
          key: 'wind_high_contrast',
          infoLabel: 'the high contrast gradient',
          title: 'High contrast gradient',
          info: "Draws the gradient at the chart's lighter strength on every base. The NOAA chart always does this so its soundings stay readable; turn this on for the same on the other bases.",
          testId: 'wind-color-high-contrast-toggle',
          control: 'toggle',
          value: settings.windColorHighContrast,
          onChange: settings.onToggleWindColorHighContrast,
          nested: true,
        },
      ],
    },
    {
      key: 'currents',
      heading: 'Water Currents',
      icon: MoveRight,
      separated: true,
      settings: [
        {
          key: 'currents',
          infoLabel: 'ocean currents',
          title: 'Show ocean currents',
          info: (
            <>
              <div>Chevrons point where the water flows, coloured by speed, and follow the selected forecast hour.</div>
              <div data-testid="currents-resolution-note" className="mt-1">
                Currents come from a model with cells of about 6 to 9 km, so narrow waters such as Port Susan may show
                no current.
              </div>
            </>
          ),
          testId: 'water-currents-toggle',
          control: 'toggle',
          value: settings.waterCurrentsVisible,
          onChange: settings.onToggleWaterCurrents,
        },
      ],
    },
    {
      key: 'waves',
      heading: 'Ocean Waves',
      icon: Waves,
      separated: true,
      settings: [
        {
          key: 'waves',
          infoLabel: 'ocean waves',
          title: 'Show wave height and direction',
          info: 'Arrows point where the waves travel, sized and coloured by height, and follow the selected forecast hour. They can be shown together with the currents.',
          testId: 'waves-toggle',
          control: 'toggle',
          value: settings.wavesVisible,
          onChange: settings.onToggleWaves,
        },
      ],
    },
    {
      key: 'clouds',
      heading: 'Satellite Clouds',
      icon: Cloud,
      separated: true,
      settings: [
        {
          key: 'clouds',
          infoLabel: 'satellite clouds',
          title: 'Show satellite clouds (GOES infrared)',
          info: (
            <>
              <div>
                NOAA's GOES-East and GOES-West longwave infrared imagery, drawn over whichever base map is
                showing and under the wind layers. Cloud tops read lighter than clear sky, day and night, and
                the composite is refreshed every five minutes.
              </div>
              <div className="mt-1">
                It is a regional infrared view of about 2 km, with no key and no backend, so the base map shows
                through at reduced strength and the map stays usable.
              </div>
            </>
          ),
          note: 'Imagery: NOAA nowCOAST · GOES-East & West',
          testId: 'satellite-clouds-toggle',
          control: 'toggle',
          value: settings.cloudsVisible,
          onChange: settings.onToggleClouds,
        },
      ],
    },
    {
      key: 'seamarks',
      heading: 'Nautical Seamarks',
      icon: Anchor,
      separated: true,
      settings: [
        {
          key: 'seamarks',
          infoLabel: 'nautical seamarks',
          title: 'Show buoys, beacons and lights',
          info: chartBase ? SEAMARK_HIDDEN_ON_CHART             : 'OpenSeaMap overlay drawn under the wind layers.',
          note: `${SEAMARK_ATTRIBUTION_TEXT} · ${SEAMARK_NOTICE}`,
          testId: 'seamarks-toggle',
          control: 'toggle',
          // Inert on the chart, so it reads as off there without changing the stored toggle.
          value: settings.seamarksVisible && !chartBase,
          onChange: settings.onToggleSeamarks,
          disabled: chartBase,
        },
      ],
    },
    {
      key: 'bc_depth',
      heading: 'B.C. Depth (CHS NONNA)',
      icon: Layers,
      separated: true,
      settings: [
        {
          key: 'bc_depth',
          infoLabel: 'B.C. depth',
          title: 'Show bathymetry contours',
          info: (
            <>
              <div>
                Shaded depth and contours for B.C. waters, where the paper chart has no coverage. Drawn under the
                seamarks and the wind layers.
              </div>
              <div className="mt-1">{NONNA_DERIVATIVE_NOTICE}</div>
            </>
          ),
          note: `${NONNA_ATTRIBUTION_TEXT} · ${NONNA_NOTICE}`,
          testId: 'bc-depth-toggle',
          control: 'toggle',
          value: settings.bcDepthVisible,
          onChange: settings.onToggleBcDepth,
        },
      ],
    },
  ];
}
