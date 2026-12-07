import defaults from '../content/filter-defaults.json' with { type: 'json' };
import { readToolSettings } from '../exhibitionSettings.js';
import { FILTER_FIELDS } from './schema.js';
export { FILTER_FIELDS } from './schema.js';
export const FILTER_DEFAULTS = Object.freeze(defaults);
export const FILTER_STORAGE_KEY = 'echo:project-filters:v1';
export const FILTER_CHANNEL = 'echo:project-filters';

export function normalizeFilters(value = {}) {
  const result = { ...FILTER_DEFAULTS };
  for (const [key, , min, max] of FILTER_FIELDS) {
    if (typeof value?.[key] === 'number' && Number.isFinite(value[key])) {
      result[key] = Math.min(max, Math.max(min, value[key]));
    }
  }
  result.enabled = result.enabled >= .5 ? 1 : 0;
  return result;
}
export function effectiveFilters(value) {
  const result = normalizeFilters(value);
  if (!result.enabled) {
    for (const key of Object.keys(result)) {
      if (['brightness', 'contrast', 'saturation'].includes(key)) result[key] = 1;
      else if (!['enabled', 'tintR', 'tintG', 'tintB', 'crtRollSeconds'].includes(key)) result[key] = 0;
    }
  }
  return result;
}
export function applyFilters(value, root = document.documentElement) {
  const settings = normalizeFilters(value);
  for (const [key, number] of Object.entries(effectiveFilters(settings))) root.style.setProperty(`--fx-${key}`, number);
  return settings;
}
export function readSavedFilters() {
  return readToolSettings('filters', FILTER_STORAGE_KEY, FILTER_DEFAULTS, normalizeFilters);
}
export function installProjectFilters() {
  applyFilters(readSavedFilters());
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(FILTER_CHANNEL);
  if (channel) channel.onmessage = event => { if (event.data?.type === 'filters') applyFilters(event.data.settings); };
  const listener = event => { if (event.key === FILTER_STORAGE_KEY) applyFilters(readSavedFilters()); };
  window.addEventListener('storage', listener);
  return () => { channel?.close(); window.removeEventListener('storage', listener); };
}
export function mountProjectFilters(stage) {
  const resize = () => stage.style.setProperty('--filter-stage-width', `${stage.clientWidth}px`);
  const observer = new ResizeObserver(resize); observer.observe(stage); resize();
  const layers = ['light', 'tint', 'vignette'].map(name => {
    const layer = document.createElement('div');
    layer.className = `project-filter-layer project-filter-${name}`;
    layer.setAttribute('aria-hidden', 'true'); stage.append(layer); return layer;
  });
  return () => { observer.disconnect(); layers.forEach(layer => layer.remove()); };
}
