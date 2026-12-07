// Disk settings are shared by development and offline playback. Browser storage
// is a fallback for static hosting, never an override of a saved PC setting.
if (globalThis.window?.addEventListener) window.addEventListener('storage', event => {
  const kind = { 'echo:webcam-framing:v1': 'webcam', 'echo:typography:v1': 'typography', 'echo:project-filters:v1': 'filters' }[event.key];
  if (kind && event.newValue && window.__ECHO_OFFLINE_SETTINGS__) {
    try { window.__ECHO_OFFLINE_SETTINGS__[kind] = JSON.parse(event.newValue); } catch { /* Ignore corrupt notifications. */ }
  }
});
export function readToolSettings(kind, key, defaults, normalize) {
  const disk = globalThis.window?.__ECHO_OFFLINE_SETTINGS__?.[kind];
  if (disk) return normalize(disk);
  try { return normalize(JSON.parse(localStorage.getItem(key)) ?? defaults); }
  catch { return normalize(defaults); }
}

export async function saveToolSettings(kind, key, settings) {
  const snapshot = { ...settings };
  if (globalThis.window?.__ECHO_OFFLINE_TOOLS__) {
    const response = await fetch(`/__echo/${kind}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snapshot),
    });
    if (!response.ok) throw new Error(`PC 저장 실패 (HTTP ${response.status})`);
    window.__ECHO_OFFLINE_SETTINGS__ ??= {};
    window.__ECHO_OFFLINE_SETTINGS__[kind] = snapshot;
    try { localStorage.setItem(key, JSON.stringify(snapshot)); } catch { /* Disk save succeeded. */ }
  } else {
    localStorage.setItem(key, JSON.stringify(snapshot));
  }
  return snapshot;
}
