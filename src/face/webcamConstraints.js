// Request a native landscape mode from USB webcams. A portrait request can
// make the browser crop and rescale every frame before the preview.
export const WEBCAM_VIDEO_CONSTRAINTS = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
  aspectRatio: { ideal: 16 / 9 },
  frameRate: { ideal: 24, max: 30 },
  facingMode: 'user',
};
