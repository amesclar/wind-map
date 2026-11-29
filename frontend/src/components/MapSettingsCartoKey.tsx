/**
 * The CARTO API key form in Map Settings (SCRUM-368).
 *
 * Paste a key, see whether one is active, save or clear it. The saved state and its two-second
 * confirmation are local to the form; the key itself lives in settings.
 */

import React, { useState } from 'react';
import { AlertCircle, Check, ExternalLink, Key } from 'lucide-react';
import type { ModalTheme } from './mapSettingsTheme';

export interface MapSettingsCartoKeyProps {
  cartoApiKey: string;
  onSaveCartoApiKey: (key: string) => void;
  theme: ModalTheme;
}

export const MapSettingsCartoKey: React.FC<MapSettingsCartoKeyProps> = ({ cartoApiKey, onSaveCartoApiKey, theme }) => {
  const [inputKey, setInputKey] = useState(cartoApiKey);
  const [isSaved, setIsSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCartoApiKey(inputKey.trim());
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2000);
  };

  return (
    <div className={`pt-2 border-t ${theme.headerBorder}`}>
      <div className="flex items-center justify-between mb-2">
        <label className={`text-xs font-semibold ${theme.label} uppercase tracking-wider flex items-center gap-1.5`}>
          <Key className={`w-3.5 h-3.5 ${theme.icon}`} />
          CARTO API Key
        </label>
        <a
          href="https://carto.com/basemaps/apikey"
          target="_blank"
          rel="noopener noreferrer"
          className={`text-xs ${theme.link} flex items-center gap-1 hover:underline`}
        >
          <span>Get free key</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      <p className={`text-xs ${theme.description} mb-1`}>
        Get an instant free key from CARTO (up to 5 million requests/month) and paste it below to unlock watermark-free
        CARTO tiles.
      </p>
      <p className={`text-xs ${theme.note} mb-2.5`}>The key applies to CARTO only.</p>

      <form onSubmit={handleSave} className="space-y-2.5">
        <input
          type="text"
          value={inputKey}
          onChange={(e) => setInputKey(e.target.value)}
          placeholder="Paste CARTO API Key here..."
          aria-label="CARTO API Key"
          className={`w-full px-3 py-1.5 border rounded-lg text-xs font-mono focus:outline-hidden focus:border-sky-500 ${theme.input}`}
        />

        <div className="flex items-center justify-between">
          <div className="text-xs">
            {cartoApiKey ? (
              <span className={`${theme.positive} flex items-center gap-1`}>
                <Check className="w-3 h-3" />
                Key active
              </span>
            ) : (
              <span className={`${theme.note} flex items-center gap-1`}>
                <AlertCircle className="w-3 h-3" />
                No key set
              </span>
            )}
          </div>

          <div className="flex gap-2">
            {cartoApiKey && (
              <button
                type="button"
                onClick={() => {
                  setInputKey('');
                  onSaveCartoApiKey('');
                }}
                className={`px-2.5 py-1 text-xs rounded transition ${theme.danger}`}
              >
                Clear
              </button>
            )}
            <button
              type="submit"
              className="px-3.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium transition flex items-center gap-1"
            >
              {isSaved ? <Check className="w-3.5 h-3.5" /> : null}
              <span>{isSaved ? 'Saved!' : 'Save Key'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
