import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';

const STORAGE_KEY = 'project-echo-nevada-photo-lens-v1';
const DEFAULTS = Object.freeze({ focalLength: 22, focusDistance: 16, fStop: 4, depthOfField: false });

function bounded(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(maximum, Math.max(minimum, number)) : fallback;
}

export function normalizeLensSettings(value = {}) {
  return {
    focalLength: bounded(value.focalLength, 8, 90, DEFAULTS.focalLength),
    focusDistance: bounded(value.focusDistance, 1, 80, DEFAULTS.focusDistance),
    fStop: bounded(value.fStop, 1.4, 16, DEFAULTS.fStop),
    depthOfField: value.depthOfField === true,
  };
}

export class PhotoLens {
  constructor(postProcessing, scene, camera) {
    this.camera = camera;
    this.postProcessing = postProcessing;
    try {
      this.settings = normalizeLensSettings(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'));
    } catch {
      this.settings = normalizeLensSettings();
    }
    this.pass = new BokehPass(scene, camera, { focus: 16, aperture: 0, maxblur: 0.012 });
    this.pass.enabled = false;
    // Blur the bloom with the scene, then keep grain, CRT and colour grading sharp.
    postProcessing.composer.insertPass(this.pass, 2);
    this.apply();
  }

  set(changes) {
    this.settings = normalizeLensSettings({ ...this.settings, ...changes });
    this.apply();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings)); } catch { /* Storage may be unavailable. */ }
  }

  apply() {
    const { focalLength, focusDistance, fStop, depthOfField } = this.settings;
    this.camera.setFocalLength(focalLength);
    this.pass.enabled = depthOfField;
    this.pass.uniforms.focus.value = focusDistance;
    this.pass.uniforms.aperture.value = 0.0007 * (1.4 / fStop);
    this.pass.uniforms.maxblur.value = 0.012;
    this.pass.uniforms.aspect.value = this.camera.aspect;
  }

  syncFromCamera() {
    this.settings.focalLength = bounded(this.camera.getFocalLength(), 8, 90, DEFAULTS.focalLength);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings)); } catch { /* Storage may be unavailable. */ }
  }

  updateAspect() {
    this.pass.uniforms.aspect.value = this.camera.aspect;
  }

  dispose() {
    const passes = this.postProcessing.composer.passes;
    const index = passes.indexOf(this.pass);
    if (index !== -1) passes.splice(index, 1);
    this.pass.dispose();
  }
}
