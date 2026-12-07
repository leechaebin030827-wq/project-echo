import * as THREE from 'three';
import { PhotoLens } from './PhotoLens.js';

export const PHOTO_WIDTH = 3402;
export const PHOTO_HEIGHT = 1193;

function finishPhoto(source) {
  const canvas = document.createElement('canvas');
  canvas.width = PHOTO_WIDTH;
  canvas.height = PHOTO_HEIGHT;
  const context = canvas.getContext('2d', { alpha: false });

  // Preserve display colour and glow, without CRT texture or scan lines.
  context.filter = 'contrast(1.035) saturate(1.166) brightness(1.015)';
  context.drawImage(source, 0, 0, PHOTO_WIDTH, PHOTO_HEIGHT);
  context.filter = 'none';
  context.globalCompositeOperation = 'soft-light';
  context.fillStyle = 'rgba(255, 255, 255, 0.12)';
  context.fillRect(0, 0, PHOTO_WIDTH, PHOTO_HEIGHT);
  context.globalCompositeOperation = 'multiply';
  context.fillStyle = 'rgba(224, 161, 255, 0.10)';
  context.fillRect(0, 0, PHOTO_WIDTH, PHOTO_HEIGHT);
  context.globalCompositeOperation = 'screen';
  const glow = context.createRadialGradient(
    PHOTO_WIDTH * 0.5, PHOTO_HEIGHT * 0.45, 0,
    PHOTO_WIDTH * 0.5, PHOTO_HEIGHT * 0.45, PHOTO_WIDTH * 0.55,
  );
  glow.addColorStop(0, 'rgba(166, 220, 255, 0.022)');
  glow.addColorStop(1, 'rgba(98, 173, 214, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, PHOTO_WIDTH, PHOTO_HEIGHT);
  context.globalCompositeOperation = 'source-over';
  const glass = context.createRadialGradient(
    PHOTO_WIDTH * 0.5, PHOTO_HEIGHT * 0.5, PHOTO_HEIGHT * 0.48,
    PHOTO_WIDTH * 0.5, PHOTO_HEIGHT * 0.5, PHOTO_WIDTH * 0.62,
  );
  glass.addColorStop(0, 'rgba(0, 0, 0, 0)');
  glass.addColorStop(1, 'rgba(0, 0, 0, 0.065)');
  context.fillStyle = glass;
  context.fillRect(0, 0, PHOTO_WIDTH, PHOTO_HEIGHT);
  return canvas;
}

export class NevadaPhotoBooth {
  constructor(experience) {
    this.experience = experience;
    this.camera = experience.camera;
    this.canvas = experience.canvas;
    this.keys = new Set();
    this.dragging = false;
    this.posePaused = false;
    this.capturing = false;
    this.lastPhotoUrl = null;
    this.yaw = 0;
    this.pitch = -0.25;
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.move = new THREE.Vector3();
    this.lens = new PhotoLens(experience.postProcessing, experience.scene, this.camera);
    this.scatterFloorPhotos();

    this.grid = document.createElement('div');
    this.grid.className = 'photo-booth-grid';
    this.grid.setAttribute('aria-hidden', 'true');
    this.grid.innerHTML = '<span></span><span></span><span></span><span></span>';
    experience.stage.append(this.grid);

    this.overlay = document.createElement('div');
    this.overlay.className = 'photo-booth-controls';
    this.overlay.innerHTML = `
      <div class="photo-booth-controls__heading">NEVADA PHOTO BOOTH <span>${PHOTO_WIDTH} × ${PHOTO_HEIGHT} PNG</span></div>
      <p>WASD 이동 · Q/E 높이 · 마우스 드래그 시선 · 휠 화각 · Shift 빠르게</p>
      <details class="photo-booth-controls__lens">
        <summary>카메라 렌즈 · 심도 조절</summary>
        <label>렌즈 초점거리 <output data-value="focalLength"></output><input data-lens="focalLength" type="range" min="8" max="90" step="1"></label>
        <label>초점 거리 <output data-value="focusDistance"></output><input data-lens="focusDistance" type="range" min="1" max="80" step="0.5"></label>
        <label>조리개 <output data-value="fStop"></output><input data-lens="fStop" type="range" min="1.4" max="16" step="0.1"></label>
        <label class="photo-booth-controls__toggle"><input data-lens="depthOfField" type="checkbox"> 심도 효과 켜기</label>
      </details>
      <div class="photo-booth-controls__actions">
        <button type="button" data-action="reset">시점 초기화</button>
        <button type="button" data-action="pose">포즈 정지</button>
        <button type="button" data-action="grid" aria-pressed="true">9분할 격자 켜짐</button>
        <button type="button" data-action="capture">PNG 저장 <span>P</span></button>
      </div>
      <p class="photo-booth-controls__status" role="status" aria-live="polite">사진에는 버튼과 자막이 포함되지 않습니다.</p>
      <details class="photo-booth-controls__preview" hidden>
        <summary>저장 이미지 확인</summary>
        <img alt="저장한 네바다 사진 미리보기">
        <a href="#" download>PNG 다시 다운로드</a>
      </details>`;
    document.body.append(this.overlay);
    this.status = this.overlay.querySelector('[role="status"]');
    if (new URLSearchParams(window.location.search).get('photoArchive') === 'all') {
      const count = experience.dataCenterArchive.cards.length;
      this.status.textContent = count
        ? `전시 1~4일차 + DDP · 바닥 사진 ${count}장 · UI 없이 저장됩니다.`
        : '전시 1~4일차 + DDP · 이 브라우저에 저장된 바닥 사진이 없습니다.';
    }
    this.poseButton = this.overlay.querySelector('[data-action="pose"]');
    this.preview = this.overlay.querySelector('.photo-booth-controls__preview');
    this.previewImage = this.preview.querySelector('img');
    this.retryLink = this.preview.querySelector('a');
    this.lensInputs = [...this.overlay.querySelectorAll('[data-lens]')];
    this.syncLensControls();

    this.onKeyDown = (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) return;
      const key = event.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', 'shift'].includes(key)) {
        this.keys.add(key);
        event.preventDefault();
      } else if (key === 'p' && !event.repeat) {
        event.preventDefault();
        void this.capture();
      }
    };
    this.onKeyUp = (event) => this.keys.delete(event.key.toLowerCase());
    this.onBlur = () => this.keys.clear();
    this.onPointerDown = (event) => {
      if (event.button !== 0) return;
      this.dragging = true;
      this.canvas.setPointerCapture(event.pointerId);
    };
    this.onPointerMove = (event) => {
      if (!this.dragging) return;
      this.yaw -= event.movementX * 0.003;
      this.pitch = THREE.MathUtils.clamp(this.pitch - event.movementY * 0.003, -1.45, 1.45);
      this.applyLook();
    };
    this.onPointerUp = () => { this.dragging = false; };
    this.onWheel = (event) => {
      event.preventDefault();
      this.lens.set({ focalLength: this.lens.settings.focalLength - Math.sign(event.deltaY) });
      this.syncLensControls();
    };
    this.onLensInput = (event) => {
      const input = event.target.closest('[data-lens]');
      if (!input) return;
      this.lens.set({ [input.dataset.lens]: input.type === 'checkbox' ? input.checked : Number(input.value) });
      this.syncLensControls();
    };
    this.onControlClick = (event) => {
      const action = event.target.closest('button')?.dataset.action;
      if (action === 'reset') this.resetView();
      if (action === 'grid') {
        this.grid.hidden = !this.grid.hidden;
        const button = this.overlay.querySelector('[data-action="grid"]');
        button.setAttribute('aria-pressed', String(!this.grid.hidden));
        button.textContent = this.grid.hidden ? '9분할 격자 꺼짐' : '9분할 격자 켜짐';
      }
      if (action === 'pose') {
        this.posePaused = !this.posePaused;
        this.poseButton.textContent = this.posePaused ? '포즈 재생' : '포즈 정지';
      }
      if (action === 'capture') void this.capture();
    };
  }

  scatterFloorPhotos() {
    const { world, navigation, dataCenterArchive: archive } = this.experience;
    const random = (seed) => {
      const value = Math.sin(seed * 127.1 + 41.7) * 43758.5453;
      return value - Math.floor(value);
    };
    // Sample a soft, uneven cloud in Cartesian space instead of fixed radii.
    // Only the photo-booth meshes move; the archived exhibition stays intact.
    archive.cards.forEach((card, index) => {
      for (let attempt = 0; attempt < 48; attempt++) {
        const seed = index * 313 + card.image.id * 97 + attempt * 19;
        const magnitude = Math.sqrt(-2 * Math.log(Math.max(0.0001, random(seed + 1))));
        const angle = random(seed + 2) * Math.PI * 2;
        const patch = random(seed + 3);
        const dx = magnitude * Math.cos(angle) * 4.3 + (patch < .55 ? -2.4 : 3.1);
        const dz = magnitude * Math.sin(angle) * 4.0 + (patch < .55 ? 2.2 : -2.7);
        if (dx * dx + dz * dz < 4 || Math.abs(dx) > 13 || Math.abs(dz) > 12) continue;
        const x = world.echoCenter.x + dx, z = world.echoCenter.z + dz;
        const y = navigation.sampleHeight(x, z);
        if (y === null || !navigation.isClear(x, y, z)) continue;
        card.mesh.position.set(x, y + .025 + random(seed + 4) * .018, z);
        card.landing.copy(card.mesh.position);
        card.mesh.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, random(seed + 5) * Math.PI * 2));
        break;
      }
    });
    archive.photoBatches.sync(archive.cards);
  }

  start() {
    this.camera.fov = 43;
    this.resetView();
    this.overlay.addEventListener('click', this.onControlClick);
    this.overlay.addEventListener('input', this.onLensInput);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  resetView() {
    const center = this.experience.world.echoCenter;
    const ground = this.experience.navigation.sampleHeight(center.x, center.z) ?? center.y;
    this.camera.position.set(center.x, ground + 4.5, center.z + 16);
    this.yaw = 0;
    this.pitch = Math.atan2(-3.4, 16);
    this.lens.apply();
    this.applyLook();
  }

  syncLensControls() {
    const values = this.lens.settings;
    for (const input of this.lensInputs) {
      const key = input.dataset.lens;
      if (input.type === 'checkbox') input.checked = values[key];
      else input.value = values[key];
      const output = this.overlay.querySelector(`[data-value="${key}"]`);
      if (output) output.textContent = key === 'focalLength' ? `${values[key].toFixed(0)} mm`
        : key === 'focusDistance' ? `${values[key].toFixed(1)} m` : `f/${values[key].toFixed(1)}`;
    }
  }

  applyLook() {
    const flat = Math.cos(this.pitch);
    this.forward.set(Math.sin(this.yaw) * flat, Math.sin(this.pitch), -Math.cos(this.yaw) * flat);
    this.camera.lookAt(this.camera.position.clone().add(this.forward));
  }

  update(delta) {
    this.move.set(0, 0, 0);
    this.forward.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.set(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    if (this.keys.has('w')) this.move.add(this.forward);
    if (this.keys.has('s')) this.move.sub(this.forward);
    if (this.keys.has('d')) this.move.add(this.right);
    if (this.keys.has('a')) this.move.sub(this.right);
    if (this.keys.has('e')) this.move.y += 1;
    if (this.keys.has('q')) this.move.y -= 1;
    if (this.move.lengthSq()) {
      this.camera.position.addScaledVector(this.move.normalize(), delta * (this.keys.has('shift') ? 18 : 7));
      this.applyLook();
    }
  }

  async capture() {
    if (this.capturing) return;
    this.capturing = true;
    this.status.textContent = '고화질 이미지를 렌더링하는 중…';
    const app = this.experience;
    const renderer = app.renderer;
    try {
      renderer.setAnimationLoop(null);
      renderer.setPixelRatio(1);
      renderer.setSize(PHOTO_WIDTH, PHOTO_HEIGHT, false);
      this.camera.aspect = PHOTO_WIDTH / PHOTO_HEIGHT;
      this.camera.updateProjectionMatrix();
      this.lens.updateAspect();
      app.postProcessing.setSize(PHOTO_WIDTH, PHOTO_HEIGHT, 1);
      app.vertexSnap.setSize(PHOTO_WIDTH, PHOTO_HEIGHT, 1);
      app.postProcessing.render(app.timer.getElapsed(), null, 0);
      const finished = finishPhoto(this.canvas);
      const blob = await new Promise((resolve, reject) => {
        finished.toBlob((result) => result ? resolve(result) : reject(new Error('PNG 인코딩 실패')), 'image/png');
      });
      const url = URL.createObjectURL(blob);
      if (this.lastPhotoUrl) URL.revokeObjectURL(this.lastPhotoUrl);
      this.lastPhotoUrl = url;
      const link = document.createElement('a');
      link.href = url;
      link.download = `project-echo-nevada-${PHOTO_WIDTH}x${PHOTO_HEIGHT}-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
      this.preview.hidden = false;
      this.previewImage.src = url;
      this.retryLink.href = url;
      this.retryLink.download = link.download;
      document.body.append(link);
      link.click();
      link.remove();
      this.status.textContent = `PNG 저장 완료 · ${PHOTO_WIDTH} × ${PHOTO_HEIGHT}`;
    } catch (error) {
      console.error('[Photo Booth] capture failed', error);
      this.status.textContent = `저장 실패: ${error.message}`;
    } finally {
      app.resize();
      this.lens.updateAspect();
      renderer.setAnimationLoop(app.animate);
      this.capturing = false;
    }
  }

  dispose() {
    this.grid.remove();
    this.overlay.removeEventListener('click', this.onControlClick);
    this.overlay.removeEventListener('input', this.onLensInput);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    if (this.lastPhotoUrl) URL.revokeObjectURL(this.lastPhotoUrl);
    this.lens.dispose();
    this.overlay.remove();
  }
}
