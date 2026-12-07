import { readWebcamSettings, subscribeWebcamSettings, webcamFraming } from './webcamSettings.js';
import { beautyEnabled, WebcamBeautyRenderer } from './WebcamBeauty.js';

const previewSettings = new WeakMap();
const frameSettings = new WeakMap();
export const capturedWebcamSettings = frame => frameSettings.get(frame) ?? readWebcamSettings();

// The installed webcam's upright image is 90 degrees counterclockwise.
export function captureOrientedWebcam(video, previewWidth = null) {
  const canvas = document.createElement('canvas');
  const sourceScale = previewWidth ? Math.min(1, previewWidth * 2 / video.videoHeight) : 1;
  canvas.width = Math.round(video.videoHeight * sourceScale);
  canvas.height = Math.round(video.videoWidth * sourceScale);
  const context = canvas.getContext('2d');
  // Bake the visitor's mirrored preview into the shared source frame, before
  // detection/cropping/archive/texturing. Every consumer uses this direction.
  context.translate(canvas.width, canvas.height);
  context.scale(-1, 1);
  context.rotate(-Math.PI / 2);
  if (sourceScale !== 1) context.scale(sourceScale, sourceScale);
  context.drawImage(video, 0, 0);
  const values = previewSettings.get(video) ?? readWebcamSettings();
  const parent = video.parentElement;
  const aspect = parent?.clientWidth && parent?.clientHeight ? parent.clientWidth / parent.clientHeight : canvas.width / canvas.height;
  const width = previewWidth ?? Math.round(Math.min(canvas.width, canvas.height * aspect));
  const height = Math.round(width / aspect);
  frameSettings.set(canvas, { ...values });
  if (values.zoom === 1 && !values.offsetX && !values.offsetY && width === canvas.width && height === canvas.height) return canvas;
  const output = document.createElement('canvas'); output.width = width; output.height = height;
  frameSettings.set(output, { ...values });
  const crop = webcamFraming(canvas.width, canvas.height, width, height, values);
  // The source is already mirrored, so screen-space pan keeps the same sign.
  output.getContext('2d').drawImage(canvas, (width - crop.width) / 2 + crop.x,
    (height - crop.height) / 2 + crop.y, crop.width, crop.height);
  canvas.width = canvas.height = 0;
  return output;
}

export function refreshWebcamPreview(video, values = readWebcamSettings()) {
  previewSettings.set(video, values);
  const parent = video.parentElement;
  const crop = webcamFraming(video.videoHeight || 1080, video.videoWidth || 1920, parent.clientWidth, parent.clientHeight, values);
  video.style.width = `${(video.videoWidth || 1920) * crop.scale}px`;
  video.style.height = `${(video.videoHeight || 1080) * crop.scale}px`;
  video.style.transform = `translate(-50%, -50%) translate(${crop.x}px, ${crop.y}px) scaleX(-1) rotate(-90deg)`;
}

export function observeWebcamPreview(video, getSettings = null) {
  let settings = readWebcamSettings();
  let renderer, detector, loading, stopped = false, animation = 0, lastFrame = 0, lastDetection = 0, points = null;
  const current = () => getSettings ? getSettings() : settings;
  const showRaw = () => { video.style.opacity = ''; if (renderer) renderer.canvas.hidden = true; };
  const tick = now => {
    if (stopped) return;
    animation = requestAnimationFrame(tick);
    if (!beautyEnabled(current()) || video.hidden || video.readyState < 2 || !video.parentElement.clientWidth) { showRaw(); points = null; return; }
    prepare();
    if (!detector || !renderer || now-lastFrame < 40) return;
    lastFrame = now;
    const frame = captureOrientedWebcam(video, 360);
    try {
      if (now-lastDetection > 160) {
        lastDetection = now;
        const result = detector.detect(frame);
        points = result.state === 'FACE_DETECTION_VALID' ? result.points : null;
      }
      renderer.render(frame,points,current());
      renderer.canvas.hidden = false; video.style.opacity = '0';
    } catch { showRaw(); points = null; }
    finally { frame.width = frame.height = 0; }
  };
  const prepare = () => {
    if (loading || !beautyEnabled(current())) return;
    loading = (async () => {
      const { FaceDetector } = await import('./FaceDetector.js');
      const next = new FaceDetector();
      try { await next.initialize(); } catch (error) { next.dispose(); throw error; }
      if (stopped) { next.dispose(); return; }
      detector = next; renderer = new WebcamBeautyRenderer();
      Object.assign(renderer.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
      renderer.canvas.className = 'webcam-beauty-preview';
      renderer.canvas.setAttribute('aria-label', '얼굴 보정 미리보기');
      video.after(renderer.canvas);
    })().catch(() => { showRaw(); });
  };
  const update = () => {
    refreshWebcamPreview(video, current());
    prepare();
  };
  const observer = new ResizeObserver(update);
  observer.observe(video.parentElement);
  const unsubscribe = subscribeWebcamSettings(values => { settings = values; update(); });
  video.addEventListener('loadedmetadata', update);
  update();
  animation = requestAnimationFrame(tick);
  return () => { stopped = true; cancelAnimationFrame(animation); showRaw(); renderer?.dispose(); detector?.dispose(); observer.disconnect(); unsubscribe(); video.removeEventListener('loadedmetadata', update); previewSettings.delete(video); };
}
