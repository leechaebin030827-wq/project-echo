import * as THREE from 'three';
import { nativeRenderQuality, worldPixelRatio } from '../app/RenderResolution.js';
import { AdaptiveRenderScale, adaptiveRenderEnabled } from '../performance/AdaptiveRenderScale.js';
import { ASSETS, TIMING } from './config.js';
import { createIntroPostProcessing } from './VisualPostProcessing.js';

const NARRATION_1_PRE_BLOOM_GAIN = 1.18;
const NARRATION_1_DURATION = 16.064;

function fitTexture(texture, sourceWidth, sourceHeight, targetWidth, targetHeight) {
  const sourceAspect = sourceWidth / sourceHeight;
  const targetAspect = targetWidth / targetHeight;
  const visibleWidth = sourceAspect > targetAspect ? targetAspect / sourceAspect : 1;
  const visibleHeight = sourceAspect < targetAspect ? sourceAspect / targetAspect : 1;
  texture.repeat.set(visibleWidth, visibleHeight);
  texture.offset.set(
    (1 - visibleWidth) / 2,
    (1 - visibleHeight) / 2,
  );
}

function fitTextureToSquare(texture, width, height) {
  const aspect = width / height;
  const visibleWidth = aspect > 1 ? 1 / aspect : 1;
  const visibleHeight = aspect < 1 ? aspect : 1;
  texture.repeat.set(visibleWidth, visibleHeight);
  texture.offset.set((1 - visibleWidth) / 2, (1 - visibleHeight) / 2);
  texture.needsUpdate = true;
}

export function createIntroVisualLayer(root) {
  const element = document.createElement('div');
  element.className = 'intro-visual-layer';
  element.setAttribute('aria-hidden', 'true');

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.domElement.className = 'intro-visual-canvas';
  element.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#000000');
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
  camera.position.z = 1000;

  const planeGeometry = new THREE.PlaneGeometry(1, 1);
  const backdropMaterial = new THREE.MeshBasicMaterial({ color: '#000000' });
  const backdrop = new THREE.Mesh(planeGeometry, backdropMaterial);
  scene.add(backdrop);

  const mediaMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const mediaPlane = new THREE.Mesh(planeGeometry, mediaMaterial);
  mediaPlane.position.z = 0.1;
  mediaPlane.visible = false;
  scene.add(mediaPlane);

  const cubeGeometry = new THREE.BoxGeometry(1, 1, 1);
  const cubeMaterials = Array.from({ length: 6 }, () => new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.72, metalness: 0,
  }));
  const captureCube = new THREE.Mesh(cubeGeometry, cubeMaterials);
  captureCube.position.z = 50;
  captureCube.visible = false;
  scene.add(captureCube);
  scene.add(new THREE.HemisphereLight('#ffffff', '#39445b', 1.25));
  const keyLight = new THREE.DirectionalLight('#ffffff', 2.1);
  keyLight.position.set(2.5, 3.5, 5);
  scene.add(keyLight);

  const postFX = createIntroPostProcessing(renderer, scene, camera);

  let openingEcho = null;
  const narrationVideo = document.createElement('video');
  narrationVideo.src = ASSETS.narration1Video;
  narrationVideo.preload = 'auto';
  narrationVideo.muted = true;
  narrationVideo.playsInline = true;
  const narrationTexture = new THREE.VideoTexture(narrationVideo);
  narrationTexture.colorSpace = THREE.SRGBColorSpace;
  const narration2Video = document.createElement('video');
  narration2Video.src = ASSETS.narration2Video;
  narration2Video.preload = 'auto';
  narration2Video.muted = true;
  narration2Video.playsInline = true;
  const narration2Texture = new THREE.VideoTexture(narration2Video);
  narration2Texture.colorSpace = THREE.SRGBColorSpace;

  let mode = 'opening';
  let previewVideo = null;
  let previewDestroyed = false;
  let width = 1;
  let height = 1;
  let cubeBaseSize = 1;
  let captureTexture;
  let cubeTexture;
  let narrationTrack;
  let narration2Track;
  let captureToken = 0;

  const setMedia = (texture, gain = 1) => {
    mediaMaterial.map = texture;
    mediaMaterial.color.setRGB(gain, gain, gain);
    mediaMaterial.opacity = 1;
    mediaMaterial.needsUpdate = true;
    mediaPlane.visible = Boolean(texture);
  };

  const showBackdrop = (map = null, color = '#000000') => {
    backdropMaterial.map = map;
    backdropMaterial.color.set(color);
    backdropMaterial.needsUpdate = true;
  };

  const setCubeTexture = (texture) => {
    cubeTexture?.dispose();
    cubeTexture = texture.clone();
    cubeTexture.image = texture.image;
    cubeTexture.colorSpace = THREE.SRGBColorSpace;
    fitTextureToSquare(cubeTexture, texture.image.width, texture.image.height);
    cubeMaterials.forEach((material) => {
      material.map = cubeTexture;
      material.needsUpdate = true;
    });
    captureCube.visible = mode === 'narration2';
  };

  const adaptive = new AdaptiveRenderScale({
    enabled: adaptiveRenderEnabled(window.location.search, import.meta.env.PROD && window.__ECHO_OFFLINE_TOOLS__),
    onChange: () => resize(),
  });
  const resize = () => {
    const rect = root.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    const nativeRatio = worldPixelRatio({
      width, height,
      devicePixelRatio: window.devicePixelRatio || 1,
      maxPixelRatio: 1.25,
      maxRenderPixels: 2000000,
      native4k: nativeRenderQuality(window.location.search),
    });
    adaptive.setPixelBudget(width * height * nativeRatio ** 2);
    const pixelRatio = nativeRatio * adaptive.scale;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    postFX.resize(width, height, pixelRatio);
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.updateProjectionMatrix();
    backdrop.scale.set(width, height, 1);
    mediaPlane.scale.set(width, height, 1);
    cubeBaseSize = Math.min(width, height) * 0.5;
    fitTexture(narrationTexture, 2160, 3840, width, height);
    fitTexture(narration2Texture, 1080, 1920, width, height);
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(root);
  resize();

  const render = () => {
    if (document.hidden) { adaptive.reset(); return; }
    adaptive.sample(performance.now());
    if (previewVideo) {
      if (previewVideo.readyState >= 2) (previewVideo === narration2Video ? narration2Texture : narrationTexture).needsUpdate = true;
      postFX.render(performance.now() / 1000); return;
    }
    if (mode === 'narration1' && Number.isFinite(narrationVideo.duration)) {
      const duration = Number.isFinite(narrationTrack?.duration) && narrationTrack.duration > 0
        ? narrationTrack.duration : NARRATION_1_DURATION;
      narrationVideo.playbackRate = narrationVideo.duration / duration;
      if (narrationTrack && !narrationTrack.paused && narrationTrack.readyState >= 2) {
        const target = Math.min(
          narrationVideo.duration - 0.04,
          narrationTrack.currentTime * narrationVideo.duration / duration,
        );
        if (narrationVideo.readyState >= 2 && Math.abs(narrationVideo.currentTime - target) > 0.36) {
          narrationVideo.currentTime = target;
        }
      }
    }
    if (mode === 'narration2') {
      const elapsed = narration2Track?.currentTime ?? 0;
      if (import.meta.env.DEV) {
        element.dataset.narration2VideoState = JSON.stringify({
          readyState: narration2Video.readyState,
          currentTime: Number(narration2Video.currentTime.toFixed(3)),
          paused: narration2Video.paused,
          seeking: narration2Video.seeking,
          width: narration2Video.videoWidth,
          height: narration2Video.videoHeight,
          mediaVisible: mediaPlane.visible,
        });
      }
      if (Number.isFinite(narration2Video.duration)) {
        const duration = Number.isFinite(narration2Track?.duration) && narration2Track.duration > 0
          ? narration2Track.duration : narration2Video.duration;
        narration2Video.playbackRate = narration2Video.duration / duration;
        if (narration2Track && !narration2Track.paused && narration2Track.readyState >= 2) {
          const target = Math.min(
            narration2Video.duration - 0.04,
            narration2Track.currentTime * narration2Video.duration / duration,
          );
          if (narration2Video.readyState >= 2
            && !narration2Video.seeking
            && Math.abs(narration2Video.currentTime - target) > 0.75) {
            narration2Video.currentTime = target;
          }
        }
      }
      if (elapsed <= TIMING.NARRATION_2_CAPTURE_CUBE_END) {
        captureCube.visible = Boolean(cubeTexture);
        const progress = THREE.MathUtils.clamp(
          (elapsed - TIMING.NARRATION_2_CUBE_RECEDE_START)
            / (TIMING.NARRATION_2_CAPTURE_CUBE_END - TIMING.NARRATION_2_CUBE_RECEDE_START),
          0,
          1,
        );
        const scale = THREE.MathUtils.lerp(1, 0.08, progress * progress);
        captureCube.scale.setScalar(cubeBaseSize * scale);
        captureCube.rotation.set(-0.24 + elapsed * 0.42, 0.55 + elapsed * 0.78, elapsed * 0.08);
      } else {
        captureCube.visible = false;
      }
    }
    postFX.render(performance.now() / 1000);
  };
  // The live world cover owns rendering until the visitor starts.
  for (const target of [narrationVideo, narration2Video]) {
    target.addEventListener('seeked', () => { if (!previewDestroyed && previewVideo === target) render(); });
    target.addEventListener('loadeddata', () => { if (!previewDestroyed && previewVideo === target) render(); });
  }

  return {
    element,
    async previewNarration(which, fraction = .35) {
      openingEcho?.dispose(); openingEcho = null;
      narrationVideo.pause(); narration2Video.pause();
      previewVideo = which === 2 ? narration2Video : narrationVideo;
      mode = which === 2 ? 'narration2' : 'narration1';
      renderer.domElement.style.visibility = 'visible';
      showBackdrop(); captureCube.visible = false;
      setMedia(which === 2 ? narration2Texture : narrationTexture, which === 2 ? 1 : NARRATION_1_PRE_BLOOM_GAIN);
      renderer.setAnimationLoop(render);
      if (previewVideo.readyState < 1) {
        const target = previewVideo;
        await new Promise((resolve, reject) => {
          const done = error => {
            clearTimeout(timeout);
            target.removeEventListener('loadedmetadata', ready);
            target.removeEventListener('error', fail);
            error ? reject(error) : resolve();
          };
          const ready = () => done();
          const fail = () => done(new Error('인트로 영상을 불러올 수 없습니다.'));
          const timeout = setTimeout(() => done(new Error('영상 로딩 시간이 초과되었습니다.')), 15000);
          target.addEventListener('loadedmetadata', ready, { once: true });
          target.addEventListener('error', fail, { once: true });
        });
      }
      this.seekPreview(fraction);
      return previewVideo.duration;
    },
    seekPreview(fraction) {
      if (!previewVideo || !Number.isFinite(previewVideo.duration)) return;
      previewVideo.pause();
      previewVideo.currentTime = THREE.MathUtils.clamp(fraction, 0, .999) * previewVideo.duration;
    },
    freezePreview(paused) { renderer.setAnimationLoop(paused ? null : render); if (paused) render(); },
    fadeOpening() { openingEcho?.fadeOut(); },
    showBlank() {
      mode = 'blank';
      renderer.domElement.style.visibility = 'visible';
      renderer.setAnimationLoop(render);
      openingEcho?.dispose();
      openingEcho = null;
      narration2Video.pause();
      showBackdrop();
      mediaPlane.visible = false;
      captureCube.visible = false;
    },
    startNarration1(track) {
      mode = 'narration1';
      renderer.domElement.style.visibility = 'visible';
      renderer.setAnimationLoop(render);
      narrationTrack = track;
      showBackdrop();
      captureCube.visible = false;
      fitTexture(narrationTexture, 2160, 3840, width, height);
      setMedia(narrationTexture, NARRATION_1_PRE_BLOOM_GAIN);
      narrationVideo.currentTime = 0;
      narrationVideo.play().catch(() => {});
    },
    stopNarration1() {
      narrationVideo.pause();
      narrationTrack = null;
      this.showBlank();
    },
    showCamera() {
      mode = 'camera';
      // The preview is the mirrored HTML video in the camera stage. Avoid
      // uploading every webcam frame and running full-screen bloom on it.
      renderer.setAnimationLoop(null);
      renderer.domElement.style.visibility = 'hidden';
    },
    showCapture(canvas) {
      mode = 'capture';
      renderer.domElement.style.visibility = 'visible';
      renderer.setAnimationLoop(render);
      showBackdrop();
      captureCube.visible = false;
      const token = ++captureToken;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      if (token !== captureToken) {
        texture.dispose();
        return;
      }
      // Webcam capture already contains the exact mirrored visitor view.
      fitTexture(texture, canvas.width, canvas.height, width, height);
      captureTexture?.dispose();
      captureTexture = texture;
      setMedia(texture);
    },
    startNarration2(track) {
      mode = 'narration2';
      renderer.domElement.style.visibility = 'visible';
      renderer.setAnimationLoop(render);
      narration2Track = track;
      openingEcho?.dispose();
      openingEcho = null;
      showBackdrop();
      fitTexture(narration2Texture, 1080, 1920, width, height);
      // Do not leave the previous still capture on the full-screen media plane
      // while the first video frame is being decoded. Reveal the video texture
      // only after playback has actually started.
      mediaPlane.visible = false;
      narration2Video.pause();
      narration2Video.currentTime = 0;
      narration2Video.load();
      const revealNarration2Video = () => {
        if (mode !== 'narration2') return;
        narration2Texture.needsUpdate = true;
        setMedia(narration2Texture);
      };
      if (narration2Video.readyState >= 2) revealNarration2Video();
      else narration2Video.addEventListener('loadeddata', revealNarration2Video, { once: true });
      narration2Video.play()
        .then(revealNarration2Video)
        .catch((error) => console.error('[Intro] Narration 2 video playback failed', error));
      captureCube.scale.setScalar(cubeBaseSize);
      captureCube.rotation.set(-0.24, 0.55, 0);
      if (captureTexture?.image) setCubeTexture(captureTexture);
    },
    destroy() {
      previewDestroyed = true;
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      narrationVideo.pause();
      narrationVideo.removeAttribute('src');
      narrationVideo.load();
      narration2Video.pause();
      narration2Video.removeAttribute('src');
      narration2Video.load();
      openingEcho?.dispose();
      narrationTexture.dispose();
      narration2Texture.dispose();
      captureTexture?.dispose();
      cubeTexture?.dispose();
      backdropMaterial.dispose();
      mediaMaterial.dispose();
      cubeMaterials.forEach((material) => material.dispose());
      cubeGeometry.dispose();
      planeGeometry.dispose();
      postFX.destroy();
      renderer.dispose();
      renderer.forceContextLoss();
      element.remove();
    },
  };
}
