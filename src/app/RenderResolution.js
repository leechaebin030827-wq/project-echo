export const NATIVE_4K_PIXELS = 3840 * 2160;

export function worldPixelRatio({
  width,
  height,
  devicePixelRatio = 1,
  maxPixelRatio = 1.75,
  maxRenderPixels = 3200000,
  native4k = true,
}) {
  const pixels = Math.max(1, width) * Math.max(1, height);
  const displayRatio = Math.max(0.1, devicePixelRatio);
  const ratioLimit = native4k ? Math.min(displayRatio, 3) : maxPixelRatio;
  const pixelBudget = native4k ? Math.max(maxRenderPixels, NATIVE_4K_PIXELS) : maxRenderPixels;
  const budgetRatio = Math.sqrt(pixelBudget / pixels);
  return Math.min(displayRatio, ratioLimit, native4k ? budgetRatio : Math.max(0.6, budgetRatio));
}

// Exhibition quality is native by default; balanced is an explicit fallback.
export function nativeRenderQuality(search = '') {
  return new URLSearchParams(search).get('renderQuality') !== 'balanced';
}
