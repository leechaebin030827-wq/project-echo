import defaults from '../content/typography-defaults.json' with { type: 'json' };
import { readToolSettings } from '../exhibitionSettings.js';

export const TYPOGRAPHY_DEFAULTS = Object.freeze(defaults);
export const STORAGE_KEY = 'echo:typography:v1';
export const CHANNEL_NAME = 'echo:typography';
import { FIELDS } from './schema.js';
export { FIELDS } from './schema.js';

export function normalizeSettings(value = {}) {
  const result = { ...TYPOGRAPHY_DEFAULTS };
  for (const [key, , min, max] of FIELDS) {
    const number = value?.[key];
    if (typeof number === 'number' && Number.isFinite(number)) {
      result[key] = Math.min(max, Math.max(min, number));
    }
  }
  return result;
}

export function applySettings(settings, root = document.documentElement) {
  const values = normalizeSettings(settings);
  for (const [key, value] of Object.entries(values)) root.style.setProperty(`--${key}`, value);
  root.dispatchEvent(new CustomEvent('echo:typography-change', { detail: values }));
  return values;
}

export function readSavedSettings() {
  return readToolSettings('typography', STORAGE_KEY, TYPOGRAPHY_DEFAULTS, normalizeSettings);
}

export function installTypography() {
  applySettings(readSavedSettings());
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME);
  const storage = (event) => {
    if (event.key === STORAGE_KEY) applySettings(readSavedSettings());
  };
  if (channel) channel.onmessage = (event) => {
    if (event.data?.type === 'settings') applySettings(event.data.settings);
  };
  window.addEventListener('storage', storage);
  return () => { channel?.close(); window.removeEventListener('storage', storage); };
}
