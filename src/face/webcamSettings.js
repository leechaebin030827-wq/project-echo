import defaults from '../content/webcam-defaults.json' with { type: 'json' };
import { readToolSettings } from '../exhibitionSettings.js';

export const WEBCAM_DEFAULTS = Object.freeze(defaults);
export const WEBCAM_STORAGE_KEY = 'echo:webcam-framing:v1';
export const WEBCAM_CHANNEL = 'echo:webcam-framing';
export const WEBCAM_FIELDS = [
  ['zoom', '확대 배율', 1, 3, .01],
  ['offsetX', '좌우 위치', -50, 50, 1],
  ['offsetY', '상하 위치', -50, 50, 1],
  ['faceSlim', '얼굴 갸름하게', 0, 100, 1],
  ['eyeSize', '눈 크기', -50, 100, 1],
];
export function normalizeWebcamSettings(value = {}) {
  return Object.fromEntries(WEBCAM_FIELDS.map(([key, , min, max]) => [key,
    typeof value?.[key] === 'number' && Number.isFinite(value[key])
      ? Math.min(max, Math.max(min, value[key])) : WEBCAM_DEFAULTS[key]]));
}
export function readWebcamSettings() {
  return readToolSettings('webcam', WEBCAM_STORAGE_KEY, WEBCAM_DEFAULTS, normalizeWebcamSettings);
}
export function subscribeWebcamSettings(callback) {
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(WEBCAM_CHANNEL);
  if (channel) channel.onmessage = event => {
    if (event.data?.type === 'webcam') callback(normalizeWebcamSettings(event.data.settings));
  };
  const listener = event => { if (event.key === WEBCAM_STORAGE_KEY || event.key === null) callback(readWebcamSettings()); };
  window.addEventListener('storage', listener);
  return () => { channel?.close(); window.removeEventListener('storage', listener); };
}

// Offsets are percentages of the visible frame in the mirrored preview's
// directions. Clamp at the source edges, so moving never reveals a blank strip.
export function webcamFraming(sourceWidth, sourceHeight, width, height, values = {}) {
  const settings = normalizeWebcamSettings(values);
  const scale = Math.max(width / sourceWidth, height / sourceHeight) * settings.zoom;
  const drawnWidth = sourceWidth * scale, drawnHeight = sourceHeight * scale;
  const clamp = (value, extent) => Math.max(-extent, Math.min(extent, value));
  return { scale, width: drawnWidth, height: drawnHeight,
    x: clamp(width * settings.offsetX / 100, Math.max(0, (drawnWidth - width) / 2)),
    y: clamp(height * settings.offsetY / 100, Math.max(0, (drawnHeight - height) / 2)) };
}
