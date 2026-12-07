import * as THREE from 'three';
import { EXPERIENCE_STATES } from '../config.js';
import { ToposState } from '../world/southafrica/ToposState.js';
import { toposCueAt, toposPhraseAt, toposPhaseDuration } from '../content/SouthAfricaTopos.js';
import { MirrorVisitorJourney } from './MirrorVisitorJourney.js';

export class SouthAfricaToposExperience {
  constructor(app) {
    this.app = app; this.state = new ToposState(); this.active = null;
    this.mirrorJourney = new MirrorVisitorJourney();
    this.onKey = event => {
      if (event.key === 'Escape' && this.active) app.returnFromInteractiveObject();
    };
    window.addEventListener('keydown', this.onKey);
  }

  open(region) {
    if (this.active) return;
    this.cancel();
    const world = this.app.world;
    this.active = { region, world }; this.state.open(region.toposId);
    world.topos.setVisitor(this.app.face.session); world.topos.state = this.state;
    this.app.caption.hideOverride(); this.app.stage.classList.add('interaction-caption-active');
    this.focus();
    if (region.toposId === 'mirror') this.beginMirrorWalk();
    this.sync();
    if (this.app.qaMetricsEnabled) this.app.stage.dataset.toposLayout = JSON.stringify(world.topos.regions.map(r => ({ id: r.toposId, center: r.center.toArray(), min: r.bounds.min.toArray(), max: r.bounds.max.toArray() })));
  }

  drag(region, dx) {
    // The opening click starts the entire sequence; dragging adds no extra step.
  }

  focus() {
    this.app.cameraController.focusInteractiveObject(this.active.region);
  }

  beginMirrorWalk() {
    if (!this.active || this.state.id !== 'mirror' || this.state.phase !== 'ready') return false;
    const world = this.active.world;
    if (!this.mirrorJourney.start(this.app.characterManager.entities, this.app.navigation,
      world.topos.items.mirror.group)) return false;
    this.state.setPhase('approach'); this.sync(); return true;
  }

  act() {
    // Playback advances automatically and cannot be skipped by another click.
  }

  // Quiet, bounded local sounds; never require downloaded audio or keep humming.
  sound(kind) {
    this.stopSound();
    const AudioContext = window.AudioContext || window.webkitAudioContext; if (!AudioContext) return;
    this.audio ??= new AudioContext();
    void this.audio.resume().catch(() => {});
    const ctx = this.audio, duration = kind === 'valve' ? .8 : 3;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (kind === 'valve' ? Math.exp(-i / ctx.sampleRate * 5) : 1);
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = buffer; filter.type = 'bandpass'; filter.frequency.value = kind === 'wind' ? 650 : kind === 'valve' ? 1800 : 180;
    filter.Q.value = kind === 'valve' ? 8 : .7;
    const now = ctx.currentTime; gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(.055, now + .12); gain.gain.linearRampToValueAtTime(0, now + duration);
    source.connect(filter).connect(gain).connect(ctx.destination); source.start(); source.stop(now + duration);
    this.soundNodes = [source, filter, gain];
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }
  stopSound() {
    if (!this.soundNodes) return;
    try { this.soundNodes[0].stop(); } catch { /* Already ended. */ }
    this.soundNodes.forEach(node => node.disconnect()); this.soundNodes = null;
  }

  stopNarration() {
    if (this.narrationCueId && this.app.cuePlayer?.currentId === this.narrationCueId) this.app.cuePlayer.stop();
    this.narrationCueId = null;
  }

  sync() {
    if (!this.active) return;
    const { id, phase, angle } = this.state;
    this.app.stage.dataset.topos = JSON.stringify({ id, phase, angle, face: this.active.world.topos.hasFace });
  }

  update(delta) {
    const app = this.app;
    if (this.active && (app.world !== this.active.world || app.worldTransitioning || app.currentWorld !== 'southafrica'
      || !app.worldRenderingEnabled || app.cameraController.state !== EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS)) {
      this.cancel({ immediate: app.world !== this.active.world || app.worldTransitioning || app.currentWorld !== 'southafrica' });
    }
    if (!this.active) {
      if (app.currentWorld !== 'southafrica' || app.worldTransitioning) this.mirrorJourney.release();
      else this.mirrorJourney.update(delta);
      return;
    }
    const transition = !!app.cameraController.transition;
    if (transition !== this.wasTransition) { this.wasTransition = transition; this.sync(); }
    if (this.state.id === 'mirror') {
      if (this.state.phase === 'ready') this.beginMirrorWalk();
      if (this.mirrorJourney.update(delta) && this.state.phase === 'approach') {
        this.active.world.topos.mirror.showCharacter(this.mirrorJourney.entity);
        this.portraitShot = { elapsed: 0, fromPosition: null };
        this.state.setPhase('portrait'); this.stopNarration(); this.sync();
      }
    } else this.mirrorJourney.update(delta);
    if (app.qaMetricsEnabled && this.state.id === 'mirror') app.stage.dataset.qaMirror = JSON.stringify({
      actor: this.mirrorJourney.entity?.id ?? null, status: this.mirrorJourney.status,
      position: this.mirrorJourney.entity?.root.position.toArray(),
      remoteVisible: this.active.world.topos.mirror.active,
      arrivalSeconds: this.mirrorJourney.estimatedDuration,
      landscapeLoaded: !!this.active.world.topos.mirror.landscapeLoaded,
      landscapeObjects: this.active.world.topos.mirror.scene.children.map(object => object.name).filter(Boolean),
      eye: this.active.world.topos.mirror.camera.position.toArray(),
    });
    if (transition) return;
    // Do not advance captions during buffering/autoplay blocking, or cut a line
    // short when playback starts later than the render-loop clock.
    const player = app.cuePlayer;
    if (player?.currentId === this.narrationCueId && this.narrationCueId && player.audio && !player.audio.ended) {
      const { id, phase, elapsed } = this.state;
      const nextElapsed = elapsed + Math.max(0, Math.min(delta, .1));
      if (player.blocked || player.audio.paused || player.audio.readyState < 2
        || toposCueAt(id, phase, nextElapsed) !== this.narrationCueId
        || nextElapsed >= toposPhaseDuration(id, phase)) return;
    }
    if (this.state.update(delta)) {
      this.sync(); this.stopSound(); this.stopNarration();
      if (this.state.phase === 'gust') this.sound('wind');
      if (this.state.phase === 'dry') this.sound('valve');
      if (this.state.phase === 'loop') this.sound('fan');
      if (this.state.phase === 'completed') { app.returnFromInteractiveObject(); return; }
    }
    const { id, phase, elapsed } = this.state;
    const phrase = toposPhraseAt(id, phase, elapsed);
    const cue = toposCueAt(id, phase, elapsed);
    const key = `${id}|${phase}|${cue ?? ''}|${phrase?.join('|') ?? ''}`;
    if (key !== this.captionKey) {
      this.captionKey = key;
      this.narrationCueId = cue;
      if (cue) app.cuePlayer?.play(cue);
      if (phrase) app.caption.showOverride(...phrase); else app.caption.hideOverride();
    }
  }

  cancel({ immediate = false } = {}) {
    this.portraitShot = null;
    this.stopNarration();
    if (immediate) this.mirrorJourney.release(); else this.mirrorJourney.returnHome();
    if (this.active) {
      this.active.world.topos.reset(); this.app.caption.clearOverride(); this.app.stage.classList.remove('interaction-caption-active');
    }
    this.stopSound(); this.active = null; this.state.cancel(); this.captionKey = null; this.wasTransition = null;
    delete this.app.stage.dataset.topos;
    delete this.app.stage.dataset.qaMirror;
    delete this.app.stage.dataset.qaMirrorShot;
  }

  applyCamera(delta) {
    if (!this.portraitShot || this.active?.region.toposId !== 'mirror'
      || this.app.cameraController.transition || this.app.worldTransitioning) return;
    const shot = this.portraitShot, camera = this.app.camera, controller = this.app.cameraController;
    if (!shot.fromPosition) {
      const pose = this.active.world.topos.mirror.getPortraitPose(camera);
      if (!pose) return;
      shot.fromPosition = camera.position.clone(); shot.fromTarget = controller.target.clone(); shot.fromZoom = camera.zoom;
      shot.pose = pose;
      const group = this.active.world.topos.items.mirror.group;
      group.updateWorldMatrix(true, false);
      shot.group = group;
      shot.fromLocal = group.worldToLocal(shot.fromPosition.clone());
      shot.closeLocal = group.worldToLocal(pose.position.clone());
      shot.initialAngle = Math.atan2(shot.fromLocal.x, shot.fromLocal.z);
      shot.radius = Math.hypot(shot.fromLocal.x, shot.fromLocal.z);
      controller.interactiveFilm = null;
    }
    shot.elapsed += Math.min(Math.max(0, delta), .1);
    // One continuous dolly in and out; the lateral rail keeps moving through
    // the closest point, the narration and the wide ending (including buffering).
    const t = shot.elapsed;
    const progress = t < 12 ? Math.sin(Math.PI * t / 12) ** 2 : 0;
    const angle = shot.initialAngle * Math.exp(-t / 3) + .32 * Math.sin(t * .26);
    const wide = new THREE.Vector3(Math.sin(angle) * shot.radius,
      shot.fromLocal.y + .22 * Math.sin(t * .31), Math.cos(angle) * shot.radius);
    const close = shot.closeLocal.clone();
    close.x += 1.1 * Math.sin(t * .26);
    close.y += .12 * Math.sin(t * .37);
    camera.position.copy(shot.group.localToWorld(wide.lerp(close, progress)));
    controller.target.lerpVectors(shot.fromTarget, shot.pose.target, progress);
    const right = new THREE.Vector3(1, 0, 0).transformDirection(shot.group.matrixWorld);
    controller.target.addScaledVector(right, .12 * Math.sin(t * .23));
    // Interpolate the visible field of view rather than the zoom multiplier.
    camera.zoom = 1 / THREE.MathUtils.lerp(1 / shot.fromZoom, 1 / Math.min(2.2, shot.pose.zoom), progress);
    camera.up.set(0, 1, 0); camera.lookAt(controller.target);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    if (this.app.qaMetricsEnabled) this.app.stage.dataset.qaMirrorShot = JSON.stringify({
      progress, zoom: camera.zoom, capturedFace: !!this.app.face.session?.frame,
    });
  }
  dispose() { this.cancel({ immediate: true }); window.removeEventListener('keydown', this.onKey); void this.audio?.close(); }
}
