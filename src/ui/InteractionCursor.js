import { CURSOR_LABELS } from '../content/WorldUiCopy.js';
import { INTRO_TEXT, IntroState } from '../intro/config.js';

export class InteractionCursor {
  constructor(stage, resolveWorldMode = () => 'blocked') {
    this.stage = stage;
    this.resolveWorldMode = resolveWorldMode;
    this.element = document.createElement('div');
    this.element.className = 'interaction-cursor';
    this.element.dataset.mode = 'blocked';
    this.element.setAttribute('aria-hidden', 'true');
    this.glyph = document.createElement('span');
    this.glyph.className = 'interaction-cursor__glyph';
    this.glyph.textContent = '×';
    this.element.append(this.glyph);
    // Keep the cursor above the exhibition's color filters so white stays white.
    this.layer = document.createElement('div');
    this.layer.className = 'interaction-cursor-layer';
    this.layer.setAttribute('aria-hidden', 'true');
    this.layer.append(this.element);
    document.body.append(this.layer);
    this.syncLayer = () => {
      const rect = this.stage.getBoundingClientRect();
      Object.assign(this.layer.style, {
        left: `${rect.left}px`, top: `${rect.top}px`,
        width: `${rect.width}px`, height: `${rect.height}px`,
      });
    };
    this.layerObserver = new ResizeObserver(this.syncLayer);
    this.layerObserver.observe(stage);
    window.addEventListener('resize', this.syncLayer);
    this.syncLayer();
    this.finePointer = window.matchMedia('(any-pointer: fine)');
    this.pendingPointer = null;
    this.pointerFrame = 0;
    this.lastCanvasPickAt = -Infinity;
    this.lastTargetWasCanvas = false;
    this.currentMode = 'blocked';
    this.identificationTimer = null;
    this.identificationStep = 0;

    this.onPointerMove = this.handlePointerMove.bind(this);
    this.flushPointerMove = this.flushPointerMove.bind(this);
    this.onPointerDown = () => this.element.classList.add('is-pressed');
    this.onPointerUp = () => this.element.classList.remove('is-pressed');
    this.onPointerLeave = () => {
      this.lastTargetWasCanvas = false;
      this.element.classList.remove('is-pressed');
      if (this.currentMode === 'data-particle') this.setMode('blocked');
    };
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerdown', this.onPointerDown, { passive: true });
    window.addEventListener('pointerup', this.onPointerUp, { passive: true });
    window.addEventListener('pointercancel', this.onPointerUp, { passive: true });
    window.addEventListener('blur', this.onPointerLeave);
  }

  handlePointerMove(event) {
    this.pendingPointer = {
      clientX: event.clientX, clientY: event.clientY,
      pointerType: event.pointerType, target: event.target,
    };
    if (!this.pointerFrame) this.pointerFrame = window.requestAnimationFrame(this.flushPointerMove);
  }

  refresh() {
    if (!this.pendingPointer) return;
    const { clientX, clientY } = this.pendingPointer;
    this.pendingPointer = {
      ...this.pendingPointer,
      // A click can hide the return button without producing another pointer
      // move. Re-hit-test the same screen position so the canvas immediately
      // regains hover instead of staying in the previous UI mode.
      target: document.elementFromPoint(clientX, clientY),
    };
    this.lastTargetWasCanvas = false;
    if (!this.pointerFrame) this.pointerFrame = window.requestAnimationFrame(this.flushPointerMove);
  }

  flushPointerMove() {
    this.pointerFrame = 0;
    const event = this.pendingPointer;
    if (!event) return;
    if (event.pointerType === 'touch' || !this.finePointer.matches) {
      this.onPointerLeave();
      return;
    }
    const rect = this.stage.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right
      && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) {
      this.onPointerLeave();
      return;
    }
    this.element.style.setProperty('--cursor-x', `${event.clientX - rect.left}px`);
    this.element.style.setProperty('--cursor-y', `${event.clientY - rect.top}px`);
    this.element.classList.add('is-visible');
    const onCanvas = event.target instanceof Element && Boolean(event.target.closest('#world-canvas'));
    const now = performance.now();
    const reuseCanvasMode = onCanvas && this.lastTargetWasCanvas
      && this.currentMode !== 'data-particle' && now - this.lastCanvasPickAt < 32;
    let mode = reuseCanvasMode ? this.currentMode : this.getMode(event);
    if (onCanvas && !reuseCanvasMode) this.lastCanvasPickAt = now;
    this.lastTargetWasCanvas = onCanvas;
    if (mode === 'blocked' || mode === 'compass' || mode === 'guide') {
      const target = event.target instanceof Element ? event.target : null;
      const guideTarget = target?.closest('button:disabled, [aria-disabled="true"]')
        ? null : this.findGuideTarget(event.clientX, event.clientY);
      if (guideTarget) {
        mode = 'guide';
        this.pointAtGuideTarget(event, guideTarget);
      } else if (mode === 'guide') {
        mode = onCanvas ? this.resolveWorldMode(event.clientX, event.clientY) : 'blocked';
      }
    }
    this.setMode(mode);
  }

  getMode(event) {
    const target = event.target instanceof Element ? event.target : null;
    const introRoot = target?.closest('#intro-root');
    if (introRoot && !introRoot.classList.contains('is-handing-off')) {
      const state = introRoot.dataset.introState ?? IntroState.OPENING_IMAGE;
      if (state === IntroState.START_TITLE_IDLE
        || (state === IntroState.OPENING_IMAGE
          && !introRoot.querySelector('.audio-start-prompt:not(.is-dismissed)'))) {
        return 'intro-start';
      }
      if (target?.closest('.start-title')) return 'blocked';
    }
    const button = target?.closest('button');
    if (button) return button.disabled ? 'blocked' : 'clickable';
    const link = target?.closest('a[href], [role="button"], [data-cursor="clickable"]');
    if (link) return link.getAttribute('aria-disabled') === 'true' ? 'blocked' : 'clickable';

    if (target?.closest('#world-canvas')) {
      return this.resolveWorldMode(event.clientX, event.clientY);
    }
    return 'blocked';
  }

  findGuideTarget(clientX, clientY) {
    let nearest = null;
    let nearestDistance = Infinity;
    for (const button of this.stage.querySelectorAll('button:not(:disabled)')) {
      if (button.hidden || button.closest('[aria-hidden="true"]')) continue;
      if (button.matches('.developer-shortcut-toggle')
        || button.closest('.developer-shortcut-panel, .n01-qa, .batch-qa')) continue;
      const rect = button.getBoundingClientRect();
      // A full-screen backdrop is a close target, not a useful direction cue.
      if (!rect.width || !rect.height
        || rect.width > this.stage.clientWidth / 2
        || rect.height > this.stage.clientHeight / 2) continue;
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      if (!button.contains(document.elementFromPoint(x, y))) continue;
      const distance = Math.hypot(x - clientX, y - clientY);
      if (distance < nearestDistance) {
        nearest = button;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  setMode(mode) {
    const label = mode === 'interactive-object' ? this.stage.dataset.worldHoverLabel || 'OBJECT' : '';
    if (mode === this.currentMode && label === this.currentLabel) return;
    if (mode !== 'data-particle' && this.identificationTimer) {
      window.clearInterval(this.identificationTimer);
      this.identificationTimer = null;
    }
    this.currentMode = mode;
    this.currentLabel = label;
    this.element.dataset.mode = mode;
    this.glyph.textContent = mode === 'data-particle' ? this.nextIdentification()
      : mode === 'intro-start' ? INTRO_TEXT.clickScreen
      : mode === 'guide' ? '↗'
      : mode === 'echo' ? CURSOR_LABELS.echo
        : mode === 'character' ? CURSOR_LABELS.character
          : mode === 'dance-group' ? CURSOR_LABELS.danceGroup
          : mode === 'character-back' ? CURSOR_LABELS.characterBack
            : mode === 'interactive-object' ? label
            : mode === 'compass' ? '↑'
        : mode === 'blocked' ? '×' : '';
    if (mode === 'data-particle' && !this.identificationTimer) {
      this.identificationTimer = window.setInterval(() => {
        this.glyph.textContent = this.nextIdentification();
      }, 55);
    }
  }

  nextIdentification() {
    this.identificationStep = (this.identificationStep + 1) % 16;
    const hex = () => Math.floor(Math.random() * 256).toString(16).toUpperCase().padStart(2, '0');
    return `${'◴◷◶◵'[this.identificationStep % 4]} ${hex()}:${hex()}/${hex()}`;
  }

  pointAtGuideTarget(event, button) {
    const rect = button.getBoundingClientRect();
    const targetX = rect.left + rect.width / 2;
    const targetY = rect.top + rect.height / 2;
    const angle = Math.atan2(targetY - event.clientY, targetX - event.clientX) * 180 / Math.PI;
    this.element.style.setProperty('--guide-rotation', `${angle + 45}deg`);
  }

  dispose() {
    if (this.identificationTimer) window.clearInterval(this.identificationTimer);
    if (this.pointerFrame) window.cancelAnimationFrame(this.pointerFrame);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('blur', this.onPointerLeave);
    this.layerObserver.disconnect();
    window.removeEventListener('resize', this.syncLayer);
    this.layer.remove();
  }
}
