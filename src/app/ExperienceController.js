import { FramePerformance } from '../qa/FramePerformance.js';
import { fitEntryWords } from '../typography/entryLayout.js';
import * as THREE from 'three';
import { nativeRenderQuality, worldPixelRatio } from './RenderResolution.js';
import { AdaptiveRenderScale, adaptiveRenderEnabled } from '../performance/AdaptiveRenderScale.js';
import { NevadaPhotoBooth } from '../photo/NevadaPhotoBooth.js';
import { KobePhotoGust } from '../world/kobe/KobePhotoGust.js';
import { KOBE_PHOTO_RETURN_TIME } from '../world/kobe/KobePhotoGustMotion.js';
import {
  WORLD_CONFIG,
  CAMERA_CONFIG,
  WORLD_JUMP_CONFIG,
  EXPERIENCE_STATES,
  INTERACTION_CONFIG,
  KOBE_CONFIG,
  FACE_RECONSTRUCTION_V3_CONFIG,
} from '../config.js';
import { NevadaWorld } from '../world/nevada/NevadaWorld.js';
import { InteractiveFocusLight } from '../world/shared/InteractiveFocusLight.js';
import { HaminaWorld } from '../world/hamina/HaminaWorld.js';
import { KobeWorld } from '../world/kobe/KobeWorld.js';
import { SouthAfricaWorld } from '../world/southafrica/SouthAfricaWorld.js';
import { createWorldRoute } from './WorldRoute.js';
import { WORLD_ENTRY_COPY, WORLD_PRESENTATION } from '../content/WorldPresentation.js';
import { WORLD_ACTIONS, WORLD_CAPTIONS, worldCaption } from '../content/WorldUiCopy.js';
import { HAMINA_INTERACTIONS } from '../content/HaminaInteractions.js';
import { SOUTH_AFRICA_INTERACTIONS } from '../content/SouthAfricaInteractions.js';
import {
  EchoCuePlayer, cueDurationMs, danceCueId, hoverCueId, objectCueIds, ritualCueId,
} from '../audio/EchoCuePlayer.js';
import {
  INTERACTIVE_QUESTIONS, DANCE_NARRATION, HAMINA_DANCE_NARRATION,
  CHARACTER_DIALOGUE, HAMINA_CHARACTER_DIALOGUE,
  SOUTH_AFRICA_CHARACTER_DIALOGUE, SOUTH_AFRICA_DANCE_NARRATION,
  KOBE_ENTRY_FOLLOWUP, KOBE_TUNNEL_NARRATION,
  KOBE_TUNNEL_ENTRY_CAPTION_CLEAR_MS, KOBE_TUNNEL_NARRATION_CLEAR_MS,
  PACIFIC_ARRIVAL_NARRATION, PACIFIC_ARRIVAL_CLEAR_MS, PACIFIC_NARRATION_START_MS,
  PACIFIC_CABLE_SECRET, PACIFIC_FISH_HOVER, PACIFIC_PARTICLE_HOVER,
  PACIFIC_PARTICLE_PHOTO,
} from '../content/WorldNarration.js';
import { LightCableWorld } from '../world/pacific/LightCableWorld.js';
import { WorldNavigation } from '../world/shared/WorldNavigation.js';
import { Atmosphere } from '../world/shared/Atmosphere.js';
import { WeatherParticles } from '../world/shared/WeatherParticles.js';
import { PostProcessing } from '../world/shared/PostProcessing.js';
import { Ps1VertexSnap } from '../world/shared/Ps1VertexSnap.js';
import { CharacterManager } from '../characters/CharacterManager.js';
import { CinematicCameraController } from '../camera/CinematicCameraController.js';
import { CharacterPicker } from '../interaction/CharacterPicker.js';
import { InteractiveObjectPicker } from '../interaction/InteractiveObjectPicker.js';
import { createHoverHighlightMaterial } from '../interaction/HoverHighlight.js';
import { PointerInteractionController } from '../interaction/PointerInteractionController.js';
import { WorldInteractionExperience } from '../interaction/WorldInteractionExperience.js';
import { SouthAfricaToposExperience } from '../interaction/SouthAfricaToposExperience.js';
import { EchoTravelAnimator } from '../world/shared/EchoTravelAnimator.js';
import { WorldBackdropBlend } from '../world/shared/WorldBackdropBlend.js';
import { FaceCaptureController } from '../face/FaceCaptureController.js';
import { archiveVisitorPhoto, loadVisitorPhotos, loadRecentVisitorPhotos, beginDeveloperPhotoSession } from '../face/VisitorPhotoArchive.js';
import { selectPreviousBillboardPhotos } from '../world/shared/BillboardFaceTexture.js';
import { resolveFaceQaTarget } from '../face/FaceQaTarget.js';
import {
  VisitorFaceReconstruction,
  inspectReconstructionGeometry,
} from '../face/VisitorFaceReconstruction.js';
import { CaptureUI } from '../ui/CaptureUI.js';
import { EchoProximityCaption } from '../ui/EchoProximityCaption.js';
import { InteractionCursor } from '../ui/InteractionCursor.js';
import { DataCenterArchive } from '../ui/DataCenterArchive.js';
import { EchoReturnSequence } from '../ui/EchoReturnSequence.js';
import { NEVADA_INTERACTIONS, captionDurationSeconds } from '../content/NevadaInteractions.js';

const LAND_WORLD_IDS = Object.freeze(['nevada', 'hamina', 'kobe', 'southafrica']);
const NPC_HIDDEN_WORLD_IDS = Object.freeze(['kobe']);

export class ExperienceController {
  constructor(stage) {
    this.stage = stage;
    this.photoBoothMode = new URLSearchParams(window.location.search).get('photoBooth') === '1';
    if (this.photoBoothMode) beginDeveloperPhotoSession();
    this.worldOrder = this.photoBoothMode
      ? ['nevada', 'lightcable', 'hamina', 'kobe', 'southafrica']
      : createWorldRoute(window.location.search, Math.random, import.meta.env.DEV || new URLSearchParams(window.location.search).get('typographyBackground') === '1');
    this.photoBooth = null;
    this.visitIndex = 0;
    this.firstLandWorld = this.worldOrder.find((id) => id !== 'lightcable');
    this.faceQaTarget = resolveFaceQaTarget(window.location.search, import.meta.env.DEV);
    this.faceQaFocusTimer = null;
    this.faceQaBadge = null;
    if (this.faceQaTarget) {
      this.faceQaBadge = document.createElement('div');
      this.faceQaBadge.className = 'face-qa-badge';
      this.faceQaBadge.textContent = this.faceQaTarget.label;
      this.faceQaBadge.hidden = true;
      this.stage.append(this.faceQaBadge);
    }
    this.canvas = stage.querySelector('#world-canvas');
    this.worldEntryOverlay = stage.querySelector('#world-entry-overlay');
    this.worldEntryDesign = this.worldEntryOverlay?.querySelector('.world-entry-design');
    this.haminaEntryOverlay = stage.querySelector('#hamina-entry-overlay');
    this.haminaEntryDesign = this.haminaEntryOverlay?.querySelector('.world-entry-design');
    this.haminaEntryOverlayHoldTimer = null;
    this.entryCaptionResumeTimer = null;
    this.worldJumpOverlay = stage.querySelector('#world-jump-overlay');
    this.worldJumpSnapshot = this.worldJumpOverlay?.querySelector('.world-jump-snapshot');
    this.kobeArrivalCurtain = document.createElement('div');
    this.kobeArrivalCurtain.className = 'kobe-arrival-curtain';
    this.kobeArrivalCurtain.setAttribute('aria-hidden', 'true');
    stage.append(this.kobeArrivalCurtain);
    this.pendingSplitCapture = null;
    this.pendingWorldJumpCapture = null;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(WORLD_CONFIG.background);
    this.camera = new THREE.PerspectiveCamera(52, 9 / 16, 0.08, 900);
    this.camera.layers.enable(1);
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: this.photoBoothMode,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.photoBoothMode,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.adaptiveRender = new AdaptiveRenderScale({
      enabled: adaptiveRenderEnabled(window.location.search, import.meta.env.PROD && window.__ECHO_OFFLINE_TOOLS__),
      onChange: () => this.resize(),
    });
    this.echoReturn = new EchoReturnSequence(stage, this.renderer);

    this.navigation = new WorldNavigation();
    this.world = this.firstLandWorld === 'hamina'
      ? new HaminaWorld(this.scene)
      : this.firstLandWorld === 'kobe'
        ? new KobeWorld(this.scene)
        : this.firstLandWorld === 'southafrica'
          ? new SouthAfricaWorld(this.scene) : new NevadaWorld(this.scene);
    this.characterManager = new CharacterManager(this.scene, this.camera, this.navigation);
    this.cameraController = new CinematicCameraController(this.camera, this.navigation);
    this.cameraController.onStateChange = (state) => {
      if (state === EXPERIENCE_STATES.HAMINA_ARRIVAL && this.currentWorld !== 'lightcable') {
        this.showHaminaEntryOverlay();
        this.playEntryAudioOnce(this.currentWorld);
        return;
      }
      if (state === EXPERIENCE_STATES.INTRO_FAR_ORBIT) return;
      if (state === EXPERIENCE_STATES.ECHO_ORBIT && this.visitIndex > 0) {
        this.echoTravel?.detach();
      }
      if (state === EXPERIENCE_STATES.ECHO_ORBIT && this.ritualReturnPending) {
        this.ritualReturnPending = false;
        this.ritualSpeakingMember?.stopSpeaking();
        this.ritualSpeakingMember = null;
        this.stage.classList.remove('ritual-cinematic');
        this.world.echo.visible = true;
        this.caption.clearOverride();
        this.characterManager.releaseEchoRitual();
        this.cuePlayer.stop();
      }
      this.hideWorldEntryOverlay();
      if (state !== EXPERIENCE_STATES.ECHO_ORBIT || !this.haminaEntryOverlayHoldTimer) {
        this.hideHaminaEntryOverlay();
      }
    };
    this.postProcessing = new PostProcessing(this.renderer, this.scene, this.camera);
    if (this.photoBoothMode) this.postProcessing.setPhotoQuality();
    this.vertexSnap = new Ps1VertexSnap({ enabled: !this.photoBoothMode });
    this.echoTravel = new EchoTravelAnimator(this.scene, this.stage);
    this.worldBlend = null;
    this.portraitFill = new THREE.PointLight('#fff4e8', 0, 2.8, 1.8);
    this.portraitFill.name = 'InteractiveFocusFill';
    this.portraitFill.castShadow = false;
    this.scene.add(this.portraitFill);
    this.interactiveFocusLight = new InteractiveFocusLight(this.scene);
    this.danceFills = Array.from({ length: 4 }, (_, index) => {
      // Keep dance portraits neutral. The previous warm, wide point lights
      // stacked over the foot sprites and turned denim purple and boots orange.
      const light = new THREE.PointLight('#f2f7ff', 0, 2.2, 2.35);
      light.name = `DancePortraitFill-${index + 1}`;
      light.castShadow = false;
      this.scene.add(light);
      return light;
    });
    this.portraitHead = new THREE.Vector3();
    this.portraitToCamera = new THREE.Vector3();
    this.portraitUp = new THREE.Vector3();
    this.portraitRight = new THREE.Vector3();
    this.ui = new CaptureUI(stage);
    this.face = new FaceCaptureController({ video: this.ui.video, status: this.ui.status });
    this.cuePlayer = new EchoCuePlayer(stage);
    this.echoReturn.cuePlayer = this.cuePlayer;
    this.kobeConveyorAudio = new Audio('/audio/kobe/conveyor-belt.mp3');
    this.kobeConveyorAudio.loop = true;
    this.kobeConveyorAudio.preload = 'auto';
    this.kobeConveyorAudio.volume = 0.045;
    this.pacificSplashAudio = new Audio('/audio/pacific/water-splash.mp3');
    this.pacificSplashAudio.preload = 'auto';
    this.pacificSplashAudio.volume = 0.38;
    this.kobeConveyorAudioWanted = false;
    this.resumeKobeConveyorAudio = () => {
      if (!this.kobeConveyorAudioWanted || !this.kobeConveyorAudio.paused) return;
      this.kobeConveyorAudio.play().catch(() => {});
    };
    this.caption = new EchoProximityCaption(
      stage.querySelector('#echo-caption'),
      this.camera,
      this.cameraController,
      { onDefaultShow: () => this.playDefaultEchoNarration() },
    );
    this.worldInteraction = new WorldInteractionExperience({
      stage,
      camera: this.camera,
      caption: this.caption,
      cuePlayer: this.cuePlayer,
      postProcessing: this.postProcessing,
      getOriginalPhoto: () => this.face.session?.frame ?? null,
      getVisitorSession: () => this.face.session ?? null,
      isFocusSettled: (region) => this.cameraController.interactiveFocus === region
        && this.cameraController.state === EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS
        && !this.cameraController.transition,
      onPhraseStart: (active, index) => {
        if ((active.region.name === 'Flag' || active.region.name === 'Finland') && index === 1) {
          const landmarks = active.region.name === 'Finland'
            ? ['Data Center', 'Ocean', 'Cooler']
            : ['Data Center', 'Cooler', 'Billboard'];
          const targets = [this.world.echoCenter, ...landmarks.map((name) =>
            this.world.interactiveRegions.find((region) => region.name === name)?.center)
            .filter(Boolean)];
          this.cameraController.startFlagWorldSweep(targets);
        }
      },
      onClose: () => this.returnFromInteractiveObject(),
      onUiHover: () => this.onWorldHover(),
      onUiClick: () => this.onWorldClick(),
    });
    this.southAfricaTopos = new SouthAfricaToposExperience(this);
    this.timer = new THREE.Timer();
    this.timer.connect(document);
    this.disposed = false;
    this.assetsReady = false;
    this.worldRenderingEnabled = false;
    this.developerCaptureActive = false;
    this.native4k = nativeRenderQuality(window.location.search);
    this.qaFrame = 0;
    this.qaMetricsEnabled = /(?:worldQa|orbitQa|focusQa|switchQa|npcWalkQa|lightingQa|layoutQa|nevadaNpcWalkQa|nevadaInteractionQa|interactiveQa|dataCenterQa|moneyQa|billboardQa)=/i.test(window.location.search);
    this.lastQaMetricsAt = -Infinity;
    this.framePerformance = new URLSearchParams(window.location.search).has('performanceQa')
      ? new FramePerformance(this.stage, this.renderer) : null;
    this.npcWalkQaEnabled = import.meta.env.DEV
      && new URLSearchParams(window.location.search).get('nevadaNpcWalkQa') === '1';
    if (this.npcWalkQaEnabled) {
      this.renderer.info.autoReset = false;
      this.npcWalkQaFrames = 0;
      this.npcWalkQaStarted = performance.now();
      this.npcWalkQaFps = 0;
      this.npcWalkQaUpdateMs = 0;
      this.npcWalkQaRenderMs = 0;
      this.npcWalkQaDrawCalls = 0;
      this.npcWalkQaOverlay = document.createElement('pre');
      this.npcWalkQaOverlay.setAttribute('aria-label', 'Nevada NPC walking QA');
      Object.assign(this.npcWalkQaOverlay.style, {
        position: 'absolute', top: '12px', left: '12px', zIndex: '40',
        margin: '0', padding: '10px 12px', maxWidth: 'min(380px, 90vw)',
        color: '#f5f7fb', background: 'rgba(10, 20, 27, 0.86)',
        font: '12px/1.5 monospace', pointerEvents: 'none', whiteSpace: 'pre-wrap',
      });
      this.stage.append(this.npcWalkQaOverlay);
    }
    this.currentWorld = this.worldOrder[0];
    this.worldTransitioning = false;
    this.haminaPromise = null;
    this.kobePromise = null;
    this.southAfricaPromise = null;
    this.lightCableWorld = null;
    this.lightCableNarrationTimers = [];
    this.kobeDefaultNarrationTimers = [];
    this.kobeDefaultNarrationActive = false;
    this.kobeEntryFollowupPlayed = false;
    this.kobeTunnelNarrationTimers = [];
    this.kobePhotoGust = new KobePhotoGust(this.stage);
    this.kobeTunnelNarrationActive = false;
    this.nevadaEntryAudioPlayed = false;
    this.haminaEntryAudioPlayed = false;
    this.kobeEntryAudioPlayed = false;
    this.southAfricaEntryAudioPlayed = false;
    this.dataCenterNarrationTimers = [];
    this.danceNarrationTimer = null;
    this.pendingDanceNarrationGroup = null;
    this.danceNarrationFinished = false;
    this.ritualReturnPending = false;
    this.ritualSpeakingMember = null;
    this.onReturnTypingStart = () => {};
    this.onReturnTypingEnd = () => {};
    this.characterDialogueTimer = null;
    this.dataCenterOpenTimer = null;
    this.pendingDataCenterArchiveRegion = null;
    this.currentArchiveId = null;
    this.onWorldHover = () => {};
    this.onWorldClick = () => {};
    this.worldHoverTarget = null;
    this.interactiveHoverMaterials = [];
    this.interactiveHoverCaptionActive = false;
    this.echoMenuPoint = new THREE.Vector3();
    this.echoMenuHideTimer = null;
    this.echoActionMenu = document.createElement('div');
    this.echoActionMenu.className = 'echo-action-menu';
    this.echoActionMenu.setAttribute('aria-hidden', 'true');
    this.echoActionMenu.innerHTML = `
      <button type="button" data-echo-action="next">${WORLD_ACTIONS.next}</button>
      <button type="button" data-echo-action="exit">${WORLD_ACTIONS.returnToStart}</button>`;
    this.echoNextButton = this.echoActionMenu.querySelector('[data-echo-action="next"]');
    this.echoExitButton = this.echoActionMenu.querySelector('[data-echo-action="exit"]');
    this.handleEchoNext = () => {
      this.onWorldClick();
      this.setWorldHoverTarget(null);
      this.startNextWorld();
    };
    this.handleEchoExit = () => {
      this.onWorldClick();
      this.setWorldHoverTarget(null);
      this.startEchoReturn();
    };
    this.handleEchoMenuHover = () => this.onWorldHover();
    this.echoNextButton.addEventListener('click', this.handleEchoNext);
    this.echoExitButton.addEventListener('click', this.handleEchoExit);
    this.echoNextButton.addEventListener('pointerenter', this.handleEchoMenuHover);
    this.echoExitButton.addEventListener('pointerenter', this.handleEchoMenuHover);
    this.echoActionMenu.addEventListener('pointerenter', () => this.cancelEchoMenuHide());
    this.echoActionMenu.addEventListener('pointerleave', () => this.scheduleEchoMenuHide());
    this.stage.append(this.echoActionMenu);
    this.pacificSecretShown = false;
    this.pacificHoveredParticle = null;
    this.pacificPhotoGeneration = 0;
    this.pacificPhotoUrl = null;
    this.lastPacificPhotoId = null;
    this.pacificPhotoViewer = document.createElement('section');
    this.pacificPhotoViewer.className = 'pacific-photo-viewer';
    this.pacificPhotoViewer.setAttribute('aria-hidden', 'true');
    this.pacificPhotoViewer.innerHTML = `
      <button class="pacific-photo-backdrop" type="button" aria-label="사진 닫기"></button>
      <div class="pacific-photo-frame">
        <img alt="이전 관람자가 촬영한 사진" hidden>
      </div>`;
    this.pacificPhotoViewer.querySelectorAll('button').forEach((button) => {
      button.addEventListener('pointerenter', () => this.onWorldHover());
      button.addEventListener('click', () => {
        this.onWorldClick();
        this.closePacificParticlePhoto();
      });
    });
    this.stage.append(this.pacificPhotoViewer);
    this.onPacificPhotoEscape = (event) => {
      if (event.key === 'Escape' && this.pacificPhotoViewer.classList.contains('visible')) {
        this.closePacificParticlePhoto();
      }
    };
    window.addEventListener('keydown', this.onPacificPhotoEscape);
    this.dataCenterArchive = new DataCenterArchive(
      this.stage,
      {
        scene: this.scene,
        camera: this.camera,
        canvas: this.canvas,
        navigation: this.navigation,
        onOpen: () => this.startDataCenterNarration(),
        onClose: () => this.stopDataCenterNarration(),
        onPhotoOpen: (card) => {
          this.analytics?.event('click', 'photo:ground');
          this.stopDataCenterNarration();
          this.caption.hideOverride();
          this.cameraController.focusArchivePhoto(card.mesh);
        },
        onPhotoClose: ({ instant }) => {
          this.cameraController.returnFromArchivePhoto({ instant });
          this.caption.clearOverride();
        },
        onRequestClose: () => {
          this.onWorldClick();
          this.returnFromInteractiveObject();
        },
        onFallComplete: () => {
          if (this.dataCenterArchive.visible && !this.dataCenterArchive.selected) {
            this.dataCenterOpenTimer = window.setTimeout(() => {
              this.dataCenterOpenTimer = null;
              if (this.dataCenterArchive.visible && !this.dataCenterArchive.selected) {
                this.returnFromInteractiveObject();
              }
            }, 500);
          }
        },
        onHover: () => this.onWorldHover(),
        getCurrentRecordId: () => this.currentArchiveId,
        getCurrentPhoto: () => this.face.session?.frame,
        getReturnViewPosition: () => this.cameraController.interactiveOrigin?.position ?? null,
      },
    );
    this.echoRaycaster = new THREE.Raycaster();
    this.echoPointer = new THREE.Vector2();
    this.echoHitBox = new THREE.Box3();
    this.echoHitSphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
    this.echoHitPoint = new THREE.Vector3();
    this.echoHitCenter = new THREE.Vector3();
    this.echoHitSize = new THREE.Vector3();
    this.echoHitOffset = new THREE.Vector3();
    this.echoHitWorld = null;
    this.compassPoint = new THREE.Vector3();
    this.splitCharacters = [];
    this.splitCameras = Array.from({ length: 4 }, () => {
      const camera = new THREE.PerspectiveCamera(44, 9 / 16, 0.05, 400);
      camera.layers.enableAll();
      return camera;
    });
    this.splitHead = new THREE.Vector3();
    this.splitForward = new THREE.Vector3();
    this.splitTarget = new THREE.Vector3();
    this.cursor = new InteractionCursor(
      stage,
      (clientX, clientY) => this.resolveWorldCursorMode(clientX, clientY),
    );

    this.handleCapture = this.handleCapture.bind(this);
    this.handleDeveloperCapture = this.handleDeveloperCapture.bind(this);
    this.handleRetake = this.handleRetake.bind(this);
    this.handleUsePhoto = this.handleUsePhoto.bind(this);
    this.animate = this.animate.bind(this);
    this.resize = this.resize.bind(this);
    this.handleWorldDoubleClick = this.handleWorldDoubleClick.bind(this);
    this.handleCanvasPointerLeave = () => {
      this.scheduleEchoMenuHide();
      this.lightCableWorld?.clearPointerLook();
      this.cameraController?.clearKobePointerLook();
      this.lightCableWorld?.dataParticles?.setHover();
    };
  }

  async initialize({ introMode = false } = {}) {
    this.ui.bind({
      onCapture: this.handleCapture,
      onRetake: this.handleRetake,
      onUse: this.handleUsePhoto,
    });
    this.ui.setReady(false);
    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(this.stage);
    this.typographyChanged = () => this.fitEntryWords();
    document.documentElement.addEventListener('echo:typography-change', this.typographyChanged);
    this.canvas.addEventListener('dblclick', this.handleWorldDoubleClick);
    this.canvas.addEventListener('pointerleave', this.handleCanvasPointerLeave);
    this.resize();
    this.renderer.setAnimationLoop(this.animate);

    this.readyPromise = this.preloadWorld();
    if (this.photoBoothMode) {
      await this.readyPromise;
      await this.dataCenterArchive.restorePromise;
      this.pointerController?.dispose();
      this.pointerController = null;
      this.canvas.removeEventListener('dblclick', this.handleWorldDoubleClick);
      this.stage.classList.add('world-visible');
      this.worldRenderingEnabled = true;
      this.setKobeConveyorAudioActive(this.currentWorld === 'kobe');
      this.ui.layer.hidden = true;
      this.photoBooth = new NevadaPhotoBooth(this);
      this.photoBooth.start();
      return;
    }
    const qaParams = new URLSearchParams(window.location.search);
    if ((import.meta.env.DEV || qaParams.get('typographyBackground') === '1') && (qaParams.has('worldQa') || qaParams.has('orbitQa')
      || qaParams.get('nevadaNpcWalkQa') === '1' || qaParams.get('nevadaInteractionQa') === '1'
      || qaParams.get('moneyQa') === '1' || qaParams.get('dataCenterQa') === '1'
      || qaParams.has('interactiveQa') || qaParams.has('lightCableQa'))) {
      await this.readyPromise;
      if (qaParams.has('switchQa')) {
        const first = this.characterManager.entities[3];
        const second = this.characterManager.entities[4];
        this.switchQaPair = [first, second];
        this.switchQaSide = new THREE.Vector3();
        this.switchQaUp = new THREE.Vector3(0, 1, 0);
      }
      if (import.meta.env.DEV && qaParams.has('lightingQa') && ['hamina', 'southafrica'].includes(this.currentWorld)) {
        const { createWorldLightingQa } = await import('../qa/WorldLightingQa.js');
        this.applyLayoutQa = createWorldLightingQa(this);
      }
      if (qaParams.has('layoutQa') && this.currentWorld === 'southafrica') {
        const { createSouthAfricaLayoutQa } = await import('../qa/SouthAfricaLayoutQa.js');
        this.applyLayoutQa = createSouthAfricaLayoutQa(this);
      }
      this.stage.classList.add('world-visible');
      this.worldRenderingEnabled = true;
      this.ui.layer.hidden = true;
      if (this.currentWorld === 'lightcable') {
        await this.startLightCableJourney({ first: true });
        this.playFirstEntryOnce();
      } else {
        if (qaParams.has('billboardQa') && this.currentWorld === 'nevada') {
          await this.previewArchivedBillboard();
        }
        this.showWorldEntryOverlay();
        this.cameraController.startIntro(this.world.echo);
        this.playFirstEntryOnce();
      }
      if (qaParams.has('orbitQa') || qaParams.get('nevadaNpcWalkQa') === '1'
        || qaParams.get('nevadaInteractionQa') === '1') {
        this.cameraController.angle = this.world.preferredArrivalAngle ?? -Math.PI * 0.15;
        this.cameraController.applyOrbitPose(
          this.cameraController.nearRadius,
          this.cameraController.nearHeight,
          this.cameraController.angle,
        );
        this.cameraController.startEchoOrbit();
      }
      if (qaParams.has('focusQa')) {
        window.setTimeout(() => {
          const requestedId = qaParams.get('focusQa');
          const target = this.characterManager.entities.find((entity) => entity.id === requestedId)
            ?? this.characterManager.entities[3];
          if (target) {
            this.cameraController.startEchoOrbit();
            this.handleCharacterPick(target);
          }
        }, 180);
      }
      if (qaParams.has('jumpQa')) {
        this.cameraController.startEchoOrbit();
        window.setTimeout(() => this.startNextWorld(), 500);
      }
      if (qaParams.has('lightCableQa')) {
        this.cameraController.startEchoOrbit();
        window.setTimeout(() => this.startLightCableJourney({ qa: true }), 300);
      }
      if (qaParams.get('moneyQa') === '1') {
        this.cameraController.startEchoOrbit();
        window.setTimeout(() => {
          const money = this.world.interactiveRegions.find((region) => region.name === 'Money');
          if (money) this.handleInteractiveObjectPick(money);
        }, 180);
      }
      if (qaParams.get('dataCenterQa') === '1') {
        this.cameraController.startEchoOrbit();
        window.setTimeout(() => {
          const dataCenter = this.world.interactiveRegions.find((region) => region.name === 'Data Center');
          if (dataCenter) this.handleInteractiveObjectPick(dataCenter);
        }, 180);
      }
      if (qaParams.has('interactiveQa')) {
        this.cameraController.startEchoOrbit();
        window.setTimeout(() => {
          const region = this.world.interactiveRegions.find(
            (item) => item.name === qaParams.get('interactiveQa'),
          );
          if (region) this.handleInteractiveObjectPick(region);
        }, 180);
      }
      return;
    }
    if (introMode) {
      this.ui.layer.hidden = true;
      return;
    }
    try {
      await this.face.start();
      this.ui.setReady(true);
    } catch (error) {
      console.warn('[Face] camera start deferred', error);
      this.face.status('카메라 권한을 허용한 뒤 촬영 버튼을 눌러 주세요');
      this.ui.setReady(true);
    }
  }

  async preloadWorld() {
    const [world] = await Promise.all([
      this.world.load(),
      this.characterManager.preload(this.firstLandWorld),
    ]);
    world.addLighting();
    this.vertexSnap.install(world.root);
    this.navigation.configure(world);
    this.cameraController.configure(world);
    this.dataCenterArchive.restore(world);
    this.atmosphere = new Atmosphere(this.scene, world, this.firstLandWorld);
    this.weather = WORLD_PRESENTATION[this.firstLandWorld].weather === 'none'
      ? null
      : new WeatherParticles(this.scene, world, WORLD_PRESENTATION[this.firstLandWorld].weather);
    this.stage.dataset.world = this.currentWorld;
    this.stage.dataset.weather = WORLD_PRESENTATION[this.firstLandWorld].weather;
    await this.characterManager.spawnNevadaNpcs(this.firstLandWorld);
    if (NPC_HIDDEN_WORLD_IDS.includes(this.firstLandWorld)) {
      for (const entity of this.characterManager.entities) entity.root.visible = false;
    }
    if (this.firstLandWorld === 'hamina') {
      for (const entity of this.characterManager.entities) entity.setWorldMode('hamina');
    }
    this.caption.setWorldMode(this.firstLandWorld);
    this.postProcessing.setWorldMode(this.firstLandWorld);
    if (this.npcWalkQaEnabled) this.characterManager.releaseEchoRitual();
    for (const entity of this.characterManager.entities) {
      this.vertexSnap.install(entity.root, { character: true });
    }
    const faceQaParams = new URLSearchParams(window.location.search);
    if (import.meta.env.DEV && faceQaParams.has('faceMorphQa')) {
      await this.applyFaceMorphQa(faceQaParams);
    }
    if (import.meta.env.DEV
      && faceQaParams.get('faceIdentity') === 'reconstructionV3'
      && faceQaParams.has('faceReconstructionQa')) {
      await this.applyFaceReconstructionQa();
    }
    this.picker = new CharacterPicker(this.canvas, this.camera, this.characterManager);
    this.picker.isVisible = (from, to) => !this.cameraController.visibility
      || this.cameraController.visibility.clear(from, to);
    this.interactivePicker = new InteractiveObjectPicker(
      this.canvas,
      this.camera,
      () => this.world.interactiveRegions ?? [],
    );
    this.pointerController = new PointerInteractionController({
      canvas: this.canvas,
      cameraController: this.cameraController,
      picker: this.picker,
      interactivePicker: this.interactivePicker,
      getEchoHitDistance: (x, y) => this.getEchoHitDistance(x, y),
      isEchoOnly: () => this.currentWorld === 'lightcable',
      pickPacificCreature: (x, y) => this.lightCableWorld?.pickCreature(
        x, y, this.canvas.getBoundingClientRect()) ?? null,
      pickPacificParticle: (x, y) => this.pickPacificParticle(x, y),
      onPacificCreature: (creature) => this.enterPacificCreatureView(creature),
      onPacificParticle: () => {
        this.onWorldClick();
        this.openPacificParticlePhoto();
      },
      onPacificBackground: () => {
        this.onWorldClick();
        this.leavePacificCreatureView();
      },
      onCharacter: (character) => this.handleCharacterPick(character),
      onEcho: () => this.handleEchoPick(),
      onInteractiveObject: (region) => this.handleInteractiveObjectPick(region),
      onInteractiveDrag: (region, dx) => this.southAfricaTopos.drag(region, dx),
      pickArchivePhoto: (x, y) => this.southAfricaTopos.active ? null : this.dataCenterArchive.pick(x, y),
      onArchivePhoto: (card) => {
        this.onWorldClick();
        this.dataCenterArchive.select(card);
      },
      onPointerPosition: (clientX, clientY) => {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const normalizedX = ((clientX - rect.left) / rect.width) * 2 - 1;
        const normalizedY = 1 - ((clientY - rect.top) / rect.height) * 2;
        if (this.currentWorld === 'lightcable' && this.lightCableWorld) {
          this.lightCableWorld.setPointerLook(normalizedX, normalizedY);
        } else if (this.currentWorld === 'kobe') {
          this.cameraController.setKobePointerLook(normalizedX, normalizedY);
        }
      },
      onInteractiveBackground: () => {
        if (this.southAfricaTopos.active) return;
        this.onWorldClick();
        if (this.cameraController.state === EXPERIENCE_STATES.GROUP_DANCE_FOCUS) {
          this.returnFromDanceGroup();
        } else if (this.cameraController.state === EXPERIENCE_STATES.CHARACTER_FOCUS) {
          this.handleCharacterPick(this.cameraController.focused);
        } else this.returnFromInteractiveObject();
      },
    });
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('longPressQa')) {
      window.setTimeout(() => this.runLongPressQa(), 120);
    }
    this.assetsReady = true;
    // Prepare the next actual land destination in this visitor's shuffled route.
    // This prevents GLB decoding and forest instancing from freezing the jump.
    if (!this.photoBoothMode) this.haminaPreloadTimer = window.setTimeout(() => {
      this.haminaPreloadTimer = null;
      const nextLandWorld = this.worldOrder.slice(1).find(id => id !== 'lightcable');
      Promise.allSettled([this.preloadLandWorld(nextLandWorld), this.echoTravel.preload()])
        .then((results) => {
          const failed = results.find((result) => result.status === 'rejected');
          if (failed) console.warn('[Travel] background preload deferred', failed.reason);
        });
    }, 80);
    return world;
  }

  async applyFaceMorphQa(params) {
    const canonical = await fetch('/face/canonical.json').then((response) => response.json());
    const preset = params.get('faceMorphQa') || 'wide';
    const debugMode = params.get('faceMorphDebug');
    const debugTarget = params.get('faceMorphQaCharacter') || 'A01';
    const legacyMode = params.get('faceIdentity') === 'geometryV1';
    const results = {};
    for (const character of this.characterManager.entities) {
      const morphOptions = {
        silhouetteMorphEnabled: !legacyMode,
        legacyMode,
        debugMode: character.id === debugTarget && ['wireframe', 'heatmap'].includes(debugMode)
          ? debugMode
          : null,
      };
      if (legacyMode) Object.assign(morphOptions, {
        geometryStrength: 0.72,
        maximumHorizontalDisplacement: 0.075,
        maximumVerticalDisplacement: 0.055,
      });
      const result = character.applyFaceShapeQa(canonical, preset, morphOptions);
      if (!results[character.baseId]) results[character.baseId] = result;
    }
    window.__ECHO_FACE_MORPH_QA__ = { preset, debugTarget, results };
    this.stage.dataset.faceMorphQa = JSON.stringify({
      preset,
      debugTarget,
      results: Object.fromEntries(Object.entries(results).map(([base, result]) => [base, {
        applied: result.applied,
        diagnostics: result.diagnostics,
      }])),
    });
    console.info('[FaceMorph QA]', window.__ECHO_FACE_MORPH_QA__);
  }

  async applyFaceReconstructionQa() {
    const target = this.characterManager.entities.find((character) => (
      character.id === FACE_RECONSTRUCTION_V3_CONFIG.targetCharacterId
      && character.baseId === 'A'
    ));
    const baseImage = target?.faceController?.baseImage;
    if (!target || !baseImage) return;
    const canonical = await fetch('/face/canonical.json').then((response) => response.json());
    const frame = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 });
    frame.getContext('2d').drawImage(baseImage, 0, 0, frame.width, frame.height);
    const points = canonical.landmarks.map(([x, y]) => ({ x, y, z: 0 }));
    const reconstruction = new VisitorFaceReconstruction(canonical);
    const params = new URLSearchParams(window.location.search);
    const compareEnabled = params.get('faceReconstructionCompare') === '1';
    const result = reconstruction.reconstruct(frame, points, baseImage, {
      seamlessIntegrationEnabled: compareEnabled
        || params.get('faceReconstructionPipeline') !== 'legacy',
      debugOutputsEnabled: params.get('faceReconstructionDebug') === '1' || compareEnabled,
    });
    const legacyComparison = compareEnabled ? reconstruction.reconstruct(frame, points, baseImage, {
      seamlessIntegrationEnabled: false,
      debugOutputsEnabled: true,
    }) : null;
    if (result.applied) target.setFaceTexture(result.texture);
    window.__ECHO_FACE_RECONSTRUCTION_V3__ = {
      qa: true,
      targetCharacterId: target.id,
      appliedCharacterCount: result.applied ? 1 : 0,
      reconstruction: result.diagnostics,
      geometry: inspectReconstructionGeometry(target),
      comparison: legacyComparison?.applied ? {
        legacy: legacyComparison.diagnostics,
        seamless: result.diagnostics,
      } : null,
    };
    this.stage.dataset.faceReconstructionV3 = JSON.stringify(
      window.__ECHO_FACE_RECONSTRUCTION_V3__,
    );
    if (result.debugOutputs) window.__ECHO_FACE_RECONSTRUCTION_V3_DEBUG__ = result.debugOutputs;
    if (legacyComparison?.applied) {
      window.__ECHO_FACE_RECONSTRUCTION_V3_COMPARE__ = {
        legacy: {
          diagnostics: legacyComparison.diagnostics,
          final: legacyComparison.debugOutputs?.final ?? null,
        },
        seamless: {
          diagnostics: result.diagnostics,
          final: result.debugOutputs?.final ?? null,
        },
      };
      legacyComparison.texture.dispose();
    }
    console.info('[Face V3 QA]', window.__ECHO_FACE_RECONSTRUCTION_V3__);
  }

  runLongPressQa() {
    const rect = this.canvas.getBoundingClientRect();
    const candidates = [
      [0.92, 0.9], [0.08, 0.9], [0.92, 0.12], [0.08, 0.12],
    ];
    const point = candidates
      .map(([x, y]) => ({ x: rect.left + rect.width * x, y: rect.top + rect.height * y }))
      .find(({ x, y }) => !this.picker.pick(x, y));
    if (!point) {
      console.warn('[QA] no empty point available for long press');
      return;
    }
    const pointerId = 9001;
    this.pointerController.handlePointerDown({
      button: 0, isPrimary: true, pointerId, clientX: point.x, clientY: point.y,
    });
    window.setTimeout(() => {
      console.info(`[QA] long press active state: ${this.cameraController.state}`);
      this.pointerController.handlePointerMove({
        pointerId, clientX: point.x - 42, clientY: point.y - 28,
      });
      this.pointerController.handlePointerUp({
        pointerId, clientX: point.x - 42, clientY: point.y - 28,
      });
    }, INTERACTION_CONFIG.longPressThreshold + 80);
  }

  async handleCapture() {
    if (!this.face.webcam.stream) {
      this.ui.setBusy(true);
      try {
        await this.face.start();
        this.ui.setReady(true);
      } catch (error) {
        this.face.status('카메라 권한이 필요합니다. 브라우저 설정을 확인해 주세요');
      } finally {
        this.ui.setBusy(false);
      }
      return;
    }

    this.ui.setBusy(true);
    try {
      const session = await this.face.capture();
      if (!session) return;
      this.cameraController.setState(EXPERIENCE_STATES.PHOTO_PREVIEW);
      this.ui.showPreview(session.frame);
    } catch (error) {
      this.face.status(error.message);
    } finally {
      this.ui.setBusy(false);
    }
  }

  async startDeveloperPhotoRoute(onWorldEntered) {
    if (this.developerCaptureActive || this.worldTransitioning) return;
    this.southAfricaTopos.cancel({ immediate: true });
    this.worldInteraction.cancel();
    this.worldRenderingEnabled = false;
    this.developerCaptureActive = true;
    beginDeveloperPhotoSession();
    this.onDeveloperWorldEntered = onWorldEntered;
    this.stage.dataset.devShortcut = 'camera';
    this.face.clearSession();
    this.ui.setCaptureHandler(this.handleDeveloperCapture);
    this.ui.layer.classList.remove('leaving');
    this.ui.layer.hidden = false;
    this.ui.showLoading(false);
    this.ui.showCamera();
    this.ui.setReady(false);
    this.cameraController.setState(EXPERIENCE_STATES.CAPTURE);
    try {
      await this.face.start();
      this.face.status('정면을 바라보고 촬영해 주세요. 촬영 후 바로 월드에 들어갑니다');
      this.ui.setReady(true);
    } catch (error) {
      console.error('[Dev Shortcut] camera initialization failed', error);
      this.face.status('카메라를 열 수 없습니다. 권한을 확인한 뒤 촬영 버튼을 눌러 다시 시도해 주세요');
      this.ui.setReady(true);
    }
  }

  async handleDeveloperCapture() {
    if (!this.developerCaptureActive || this.worldRenderingEnabled) return;
    this.ui.setBusy(true);
    try {
      if (!this.face.webcam.stream) {
        await this.face.start();
        return;
      }

      const session = await this.face.capture();
      if (!session) return;
      this.face.status('촬영한 사진으로 월드에 들어가는 중입니다');
      this.ui.showLoading(true);
      await this.readyPromise;
      await this.prepareVisitorIdentity();
      this.face.stop();
      this.stage.dataset.devShortcut = 'photo';
      this.ui.showLoading(false);
      this.ui.leave();
      await this.startWorldRendering({ showEntryOverlay: true });
      this.playFirstEntryOnce();
      this.developerCaptureActive = false;
      this.onDeveloperWorldEntered?.();
    } catch (error) {
      console.error('[Dev Shortcut] photo route failed', error);
      this.ui.showLoading(false);
      this.face.status(error.message || '사진을 처리할 수 없습니다. 다시 촬영해 주세요');
    } finally {
      if (this.developerCaptureActive) this.ui.setBusy(false);
    }
  }

  handleRetake() {
    this.face.clearSession();
    this.face.status('정면을 바라보고 다시 촬영해 주세요');
    this.ui.showCamera();
    this.cameraController.setState(EXPERIENCE_STATES.CAPTURE);
  }

  async handleUsePhoto() {
    if (!this.face.session) return;
    this.ui.setBusy(true);
    this.face.stop();
    if (!this.assetsReady) this.ui.showLoading(true);
    try {
      await this.readyPromise;
      await this.prepareVisitorIdentity();
      this.ui.showLoading(false);
      this.ui.leave();
      await this.startWorldRendering({ showEntryOverlay: true });
      this.playFirstEntryOnce();
    } catch (error) {
      console.error('[ECHO] world entry failed', error);
      this.ui.showLoading(false);
      this.face.status('월드에 연결할 수 없습니다. 페이지를 새로고침해 주세요');
    } finally {
      this.ui.setBusy(false);
    }
  }

  async processIntroCapture(frame) {
    const session = await this.face.processFrame(frame);
    if (!session) throw new Error('얼굴을 확인할 수 없습니다. 다시 촬영해 주세요.');
    return session;
  }

  clearIntroCapture() {
    this.face.clearSession();
  }

  async enterWorldFromIntro({ applyFace = true } = {}) {
    if (applyFace && !this.face.session) throw new Error('촬영된 얼굴 정보가 없습니다.');
    await this.readyPromise;
    if (applyFace) await this.prepareVisitorIdentity();
    await this.startWorldRendering();
    return this.world;
  }

  async prepareVisitorIdentity() {
    await this.face.applyToCharacters(this.characterManager.entities);
    this.currentArchiveId = await archiveVisitorPhoto(this.face.session.frame)
      .catch((error) => { throw new Error('관람객 사진 저장에 실패했습니다. 저장 공간을 확인한 뒤 다시 시도해 주세요.', { cause: error }); });
    await this.refreshNevadaBillboard();
  }

  async startWorldRendering({ showEntryOverlay = false } = {}) {
    this.worldRenderingEnabled = true;
    this.stage.classList.add('world-visible');
    this.setKobeConveyorAudioActive?.(this.currentWorld === 'kobe');
    if (this.currentWorld === 'lightcable') await this.startLightCableJourney({ first: true });
    else {
      if (showEntryOverlay) this.showWorldEntryOverlay();
      this.cameraController.startIntro(this.world.echo);
    }
    this.scheduleFaceQaTargetFocus();
  }

  async refreshNevadaBillboard(world = this.world) {
    if (typeof world?.applyVisitorFaceToBillboard !== 'function') return;
    const session = this.face.session;
    if (!session?.frame || !session?.points) return;
    let records = [];
    try {
      records = await loadRecentVisitorPhotos(3, this.currentArchiveId);
    } catch (error) {
      console.warn('[Billboard] previous visitor photos unavailable', error);
    }
    const previous = selectPreviousBillboardPhotos(records, this.currentArchiveId);
    const decoded = await Promise.allSettled(previous.map((record) => createImageBitmap(record.blob)));
    const faces = decoded.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
    try {
      return world.applyVisitorFaceToBillboard(session, faces);
    } catch (error) {
      console.warn('[Billboard] face composite unavailable', error);
      return false;
    } finally {
      faces.forEach((face) => face.close());
    }
  }

  async previewArchivedBillboard() {
    try {
      const records = await loadRecentVisitorPhotos(4);
      if (!records.length) return;
      const current = records.at(-1);
      const previous = selectPreviousBillboardPhotos(records, current.id);
      const decoded = await Promise.allSettled([current, ...previous]
        .map((record) => createImageBitmap(record.blob)));
      const faces = decoded.map((result) => result.status === 'fulfilled' ? result.value : null);
      try {
        if (faces[0]) this.world.applyVisitorFaceToBillboard?.({ frame: faces[0] }, faces.slice(1).filter(Boolean));
      } finally {
        faces.forEach((face) => face?.close());
      }
    } catch (error) {
      console.warn('[Billboard QA] archive preview unavailable', error);
    }
  }

  startDataCenterNarration() {
    this.interactiveHoverCaptionActive = false;
    this.stopDataCenterNarration();
    const cues = (this.currentWorld === 'hamina'
      ? HAMINA_INTERACTIONS : this.currentWorld === 'southafrica'
        ? SOUTH_AFRICA_INTERACTIONS : NEVADA_INTERACTIONS)['Data Center'].phrases;
    const ids = objectCueIds(this.currentWorld, 'Data Center');
    let at = 0;
    cues.forEach((text, index) => {
      const show = () => {
        this.caption.showOverride(...text);
        this.cuePlayer.play(ids[index]);
        if (index !== cues.length - 1) return;
        const center = this.dataCenterArchive.releaseCopies();
        if (center) this.cameraController.focusArchiveDrop(center);
      };
      if (index === 0) show();
      else this.dataCenterNarrationTimers.push(window.setTimeout(show, at));
      at += cueDurationMs(ids[index]) + 150;
    });
    this.dataCenterNarrationTimers.push(window.setTimeout(() => {
      this.caption.hideOverride();
    }, at));
    this.dataCenterNarrationTimers.push(window.setTimeout(() => {
      if (this.dataCenterArchive.visible && !this.dataCenterArchive.selected
        && !this.dataCenterArchive.hasReleasedCopies) {
        this.returnFromInteractiveObject();
      }
    }, at + 350));
  }

  stopDataCenterNarration() {
    for (const timer of this.dataCenterNarrationTimers) window.clearTimeout(timer);
    this.dataCenterNarrationTimers = [];
    if (objectCueIds(this.currentWorld, 'Data Center').includes(this.cuePlayer.currentId)) {
      this.cuePlayer.stop();
    }
    this.caption.clearOverride();
  }

  scheduleFaceQaTargetFocus() {
    if (!this.faceQaTarget || this.faceQaFocusTimer) return;
    this.faceQaFocusTimer = window.setTimeout(() => {
      this.faceQaFocusTimer = null;
      if (this.disposed || this.worldTransitioning || this.currentWorld !== 'nevada') return;
      const target = this.characterManager.byId.get(this.faceQaTarget.targetId);
      if (!target) {
        console.warn(`[Face QA] target unavailable: ${this.faceQaTarget.targetId}`);
        return;
      }
      this.cameraController.startEchoOrbit();
      this.characterManager.setFocused(target);
      this.cameraController.focusCharacter(target, { framing: 'face' });
      this.faceQaBadge.hidden = false;
      this.stage.dataset.faceQaTarget = target.id;
      this.stage.dataset.faceQaMode = this.faceQaTarget.identityMode;
      console.info(`[Face QA] focused ${this.faceQaTarget.label}`);
    }, 900);
  }

  setEntryLocation(overlay, mode) {
    const entryWords = WORLD_PRESENTATION[mode]?.entryWords;
    if (!overlay || !entryWords) return;
    const words = overlay.querySelectorAll('.world-entry-word');
    words.forEach((word, index) => {
      if (!entryWords[index]) return;
      word.className = `world-entry-word ${entryWords[index].className}`;
      word.querySelector('span').textContent = entryWords[index].text;
    });
    overlay.querySelectorAll('.world-entry-copy p').forEach((line, index) => {
      line.textContent = WORLD_ENTRY_COPY[index] ?? '';
    });
    window.requestAnimationFrame(() => this.fitEntryWords());
  }

  fitEntryWords() {
    fitEntryWords(this.stage);
  }

  showWorldEntryOverlay() {
    if (!this.worldEntryOverlay) return;
    this.suspendCaptionForEntry();
    this.setEntryLocation(this.worldEntryOverlay, this.currentWorld);
    this.worldEntryOverlay.classList.add('visible');
    this.worldEntryOverlay.setAttribute('aria-hidden', 'false');
  }

  playEntryAudioOnce(mode) {
    if (mode === 'nevada' && !this.nevadaEntryAudioPlayed) {
      this.nevadaEntryAudioPlayed = true;
      this.cuePlayer.playSequence(['K01', 'K02']);
    } else if (mode === 'hamina' && !this.haminaEntryAudioPlayed) {
      this.haminaEntryAudioPlayed = true;
      this.cuePlayer.playSequence(['K01', 'K02']);
    } else if (mode === 'kobe' && !this.kobeEntryAudioPlayed) {
      this.kobeEntryAudioPlayed = true;
      this.cuePlayer.playSequence(['K01', 'K02']);
    } else if (mode === 'southafrica' && !this.southAfricaEntryAudioPlayed) {
      this.southAfricaEntryAudioPlayed = true;
      this.cuePlayer.playSequence(['K01', 'K02']);
    }
  }

  cancelKobeDefaultNarration({ stopAudio = false } = {}) {
    for (const timer of this.kobeDefaultNarrationTimers) window.clearTimeout(timer);
    this.kobeDefaultNarrationTimers.length = 0;
    this.kobeDefaultNarrationActive = false;
    if (stopAudio && ['K03', ...KOBE_ENTRY_FOLLOWUP.map(({ cueId }) => cueId)]
      .includes(this.cuePlayer.currentId)) this.cuePlayer.stop();
  }

  playDefaultEchoNarration() {
    this.cancelKobeDefaultNarration();
    this.cuePlayer.play('K03');
    if (this.currentWorld !== 'kobe' || this.kobeEntryFollowupPlayed) return;
    this.kobeEntryFollowupPlayed = true;
    this.kobeDefaultNarrationActive = true;

    let delay = cueDurationMs('K03') + 160;
    for (const cue of KOBE_ENTRY_FOLLOWUP) {
      this.kobeDefaultNarrationTimers.push(window.setTimeout(() => {
        if (this.disposed || this.currentWorld !== 'kobe'
          || this.cameraController.state !== EXPERIENCE_STATES.ECHO_ORBIT) return;
        this.caption.showOverride(cue.korean, cue.local);
        this.cuePlayer.play(cue.cueId);
      }, delay));
      delay += cueDurationMs(cue.cueId) + 120;
    }
    this.kobeDefaultNarrationTimers.push(window.setTimeout(() => {
      if (!this.disposed && this.currentWorld === 'kobe') this.caption.clearOverride();
      this.kobeDefaultNarrationActive = false;
      this.kobeDefaultNarrationTimers.length = 0;
    }, delay));
  }

  cancelKobeTunnelNarration({ clearCaption = false } = {}) {
    for (const timer of this.kobeTunnelNarrationTimers) window.clearTimeout(timer);
    this.kobeTunnelNarrationTimers.length = 0;
    if (this.cuePlayer.currentId?.startsWith('JP-T')) this.cuePlayer.stop();
    if (clearCaption && this.kobeTunnelNarrationActive) this.caption.clearOverride();
    this.kobeTunnelNarrationActive = false;
  }

  playKobeTunnelNarration() {
    this.cancelKobeTunnelNarration({ clearCaption: true });
    this.kobeTunnelNarrationActive = true;
    for (const cue of KOBE_TUNNEL_NARRATION) {
      const showCue = () => {
        if (this.disposed || this.currentWorld !== 'kobe') return;
        this.caption.showOverride(cue.korean, cue.local);
        this.cuePlayer.play(cue.cueId);
      };
      if (cue.atMs === 0) showCue();
      else this.kobeTunnelNarrationTimers.push(window.setTimeout(showCue, cue.atMs));
    }
    this.kobeTunnelNarrationTimers.push(window.setTimeout(() => {
      if (!this.disposed && this.kobeTunnelNarrationActive) this.caption.hideOverride();
    }, KOBE_TUNNEL_ENTRY_CAPTION_CLEAR_MS));
    this.kobeTunnelNarrationTimers.push(window.setTimeout(() => {
      if (!this.disposed && this.currentWorld === 'kobe') this.caption.clearOverride();
      this.kobeTunnelNarrationActive = false;
      this.kobeTunnelNarrationTimers.length = 0;
    }, KOBE_TUNNEL_NARRATION_CLEAR_MS));
  }

  playFirstEntryOnce() {
    if (this.visitIndex !== 0) return;
    if (this.currentWorld === 'lightcable') this.playLightCableNarrationOnce();
    else this.playEntryAudioOnce(this.currentWorld);
  }

  hideWorldEntryOverlay() {
    if (!this.worldEntryOverlay) return;
    const wasVisible = this.worldEntryOverlay.classList.contains('visible');
    this.worldEntryOverlay.classList.remove('visible');
    this.worldEntryOverlay.setAttribute('aria-hidden', 'true');
    if (wasVisible) this.resumeCaptionAfterEntry();
  }

  showHaminaEntryOverlay(holdMs = CAMERA_CONFIG.introOrbitDuration * 1000) {
    if (!this.haminaEntryOverlay || this.currentWorld === 'lightcable') return;
    this.suspendCaptionForEntry();
    this.setEntryLocation(this.haminaEntryOverlay, this.currentWorld);
    this.haminaEntryOverlay.classList.add('visible');
    this.haminaEntryOverlay.setAttribute('aria-hidden', 'false');
    if (this.haminaEntryOverlayHoldTimer) window.clearTimeout(this.haminaEntryOverlayHoldTimer);
    this.haminaEntryOverlayHoldTimer = window.setTimeout(() => {
      this.haminaEntryOverlayHoldTimer = null;
      this.hideHaminaEntryOverlay();
    }, holdMs);
  }

  hideHaminaEntryOverlay() {
    if (!this.haminaEntryOverlay) return;
    if (this.haminaEntryOverlayHoldTimer) window.clearTimeout(this.haminaEntryOverlayHoldTimer);
    this.haminaEntryOverlayHoldTimer = null;
    const wasVisible = this.haminaEntryOverlay.classList.contains('visible');
    this.haminaEntryOverlay.classList.remove('visible');
    this.haminaEntryOverlay.setAttribute('aria-hidden', 'true');
    if (wasVisible) this.resumeCaptionAfterEntry();
  }

  suspendCaptionForEntry() {
    if (this.entryCaptionResumeTimer) window.clearTimeout(this.entryCaptionResumeTimer);
    this.entryCaptionResumeTimer = null;
    this.stage.classList.add('entry-overlay-active');
    this.caption.hideOverride();
  }

  resumeCaptionAfterEntry() {
    if (this.worldEntryOverlay?.classList.contains('visible')
      || this.haminaEntryOverlay?.classList.contains('visible')) return;
    if (this.entryCaptionResumeTimer) window.clearTimeout(this.entryCaptionResumeTimer);
    this.entryCaptionResumeTimer = window.setTimeout(() => {
      this.entryCaptionResumeTimer = null;
      this.stage.classList.remove('entry-overlay-active');
      if (!this.disposed && !this.worldTransitioning && this.currentWorld !== 'lightcable') {
        this.caption.clearOverride();
      }
    }, 400);
  }

  handleWorldDoubleClick(event) {
    if (!LAND_WORLD_IDS.includes(this.currentWorld) || this.worldTransitioning
      || this.characterManager.ritualActive
      || this.cameraController.state !== EXPERIENCE_STATES.ECHO_ORBIT) return;
    if (!Number.isFinite(this.getEchoHitDistance(event.clientX, event.clientY))) return;
    this.onWorldClick();
    this.startNextWorld();
  }

  getEchoHitDistance(clientX, clientY) {
    const pacific = this.currentWorld === 'lightcable';
    if (this.worldTransitioning || this.cameraController.state !== EXPERIENCE_STATES.ECHO_ORBIT
      || (pacific ? this.lightCableWorld?.phase !== 'cable'
        : !LAND_WORLD_IDS.includes(this.currentWorld) || !this.world.echo.visible)) return Infinity;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return Infinity;
    this.echoPointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.camera.updateMatrixWorld();
    this.echoRaycaster.setFromCamera(this.echoPointer, this.camera);
    if (pacific) {
      if (this.lightCableWorld?.creatureView) return Infinity;
      this.lightCableWorld.echoTraveler.getWorldPosition(this.echoHitSphere.center);
      this.echoHitSphere.radius = 2.6;
      const hit = this.echoRaycaster.ray.intersectSphere(this.echoHitSphere, this.echoHitPoint);
      return hit ? this.echoRaycaster.ray.origin.distanceTo(hit) : Infinity;
    }
    if (this.currentWorld === 'kobe') {
      this.world.echoBox.getCenter(this.echoHitCenter);
      this.world.echoBox.getSize(this.echoHitSize).multiplyScalar(0.7);
      this.echoHitOffset.subVectors(this.world.echo.position, this.world.echoAnchor);
      this.echoHitCenter.add(this.echoHitOffset);
      if (this.camera.position.distanceTo(this.echoHitCenter)
        > KOBE_CONFIG.echoHoverMaxCameraDistance) return Infinity;
      this.echoHitBox.setFromCenterAndSize(this.echoHitCenter, this.echoHitSize);
    } else if (this.echoHitWorld !== this.world) {
      const { min, max } = this.world.echoBox;
      const width = max.x - min.x;
      const height = max.y - min.y;
      const depth = max.z - min.z;
      this.echoHitBox.min.set(
        min.x - width * 0.04,
        min.y - height * 0.06,
        min.z - depth * 0.04,
      );
      this.echoHitBox.max.set(
        max.x + width * 0.04,
        max.y + height * 0.04,
        max.z + depth * 0.04,
      );
      this.echoHitWorld = this.world;
    }
    const hit = this.echoRaycaster.ray.intersectBox(this.echoHitBox, this.echoHitPoint);
    if (hit && this.cameraController.visibility
      && !this.cameraController.visibility.clear(this.echoRaycaster.ray.origin, hit)) return Infinity;
    return hit ? this.echoRaycaster.ray.origin.distanceTo(hit) : Infinity;
  }

  pointCompassAtNearestInteraction(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    let nearestDistance = Infinity;
    let nearestAngle = null;
    const consider = (worldPoint) => {
      this.compassPoint.copy(worldPoint).project(this.camera);
      if (this.compassPoint.z < -1 || this.compassPoint.z > 1) return;
      const dx = rect.left + (this.compassPoint.x * 0.5 + 0.5) * rect.width - clientX;
      const dy = rect.top + (-this.compassPoint.y * 0.5 + 0.5) * rect.height - clientY;
      const distance = dx * dx + dy * dy;
      if (distance >= nearestDistance) return;
      nearestDistance = distance;
      nearestAngle = Math.atan2(dy, dx) * 180 / Math.PI + 90;
    };
    for (const region of this.world.interactiveRegions) consider(region.center);
    for (const character of this.characterManager.entities) {
      character.getHeadWorldPosition(this.compassPoint);
      consider(this.compassPoint);
    }
    if (nearestAngle === null) return false;
    this.stage.style.setProperty('--compass-angle', `${nearestAngle}deg`);
    return true;
  }

  resolveWorldCursorMode(clientX, clientY) {
    if (this.southAfricaTopos.active && !this.worldTransitioning) {
      return 'blocked';
    }
    if (!this.worldRenderingEnabled || this.worldTransitioning || !this.picker
      || this.worldInteraction.active || this.southAfricaTopos.active) {
      this.setWorldHoverTarget(null);
      return 'blocked';
    }
    if (this.currentWorld === 'lightcable') {
      if (this.lightCableWorld?.creatureView) {
        this.lightCableWorld.setCreatureHover();
        this.lightCableWorld.dataParticles.setHover();
        this.pacificHoveredParticle = null;
        this.setWorldHoverTarget(null);
        return 'blocked';
      }
      const particle = this.lightCableWorld?.dataParticles?.pick(
        clientX, clientY, this.canvas.getBoundingClientRect(), this.camera);
      if (particle) {
        this.lightCableWorld.setCreatureHover();
        this.lightCableWorld.dataParticles.setHover(particle.index);
        this.pacificHoveredParticle = {
          ...particle, x: clientX, y: clientY, at: performance.now(),
        };
        this.setWorldHoverTarget('data-particle');
        return 'data-particle';
      }
      const held = this.pacificHoveredParticle;
      if (held && performance.now() - held.at < 60000
        && Math.hypot(clientX - held.x, clientY - held.y) < 36) {
        this.lightCableWorld.setCreatureHover();
        this.lightCableWorld.dataParticles.setHover(held.index);
        this.setWorldHoverTarget('data-particle');
        return 'data-particle';
      }
      this.lightCableWorld?.dataParticles?.setHover();
      const creature = this.lightCableWorld?.pickCreature(
        clientX, clientY, this.canvas.getBoundingClientRect());
      this.lightCableWorld?.setCreatureHover(creature);
      if (creature) {
        const label = creature.kind === 'fish' ? '뻐끔뻐끔' : '해저 식물 시점';
        this.setWorldHoverTarget(`creature:${creature.kind}`, label);
        return 'interactive-object';
      }
      const echoDistance = this.getEchoHitDistance(clientX, clientY);
      if (Number.isFinite(echoDistance)) this.setWorldHoverTarget('echo');
      else if (!this.keepEchoMenuWhileCrossing()) this.setWorldHoverTarget(null);
      return Number.isFinite(echoDistance) ? 'echo' : 'blocked';
    }
    const state = this.cameraController.state;
    if (this.dataCenterArchive.selected) return 'blocked';
    if (state === EXPERIENCE_STATES.CHARACTER_FOCUS
      || state === EXPERIENCE_STATES.CHARACTER_SWITCH) {
      // A portrait is an exclusive interaction. Do not let characters,
      // buildings or ECHO behind it acquire hover zoom, tint or captions.
      this.setWorldHoverTarget(null);
      return 'blocked';
    }
    if ([EXPERIENCE_STATES.ECHO_ORBIT, EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS].includes(state)
      && this.dataCenterArchive.pick(clientX, clientY)) {
      this.setWorldHoverTarget(null);
      this.stage.dataset.worldHoverLabel = 'PHOTO';
      return 'interactive-object';
    }
    const interactiveObjectsAreInteractive = LAND_WORLD_IDS.includes(this.currentWorld)
      && [
        EXPERIENCE_STATES.ECHO_ORBIT,
        EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS,
      ].includes(state);
    let interactiveObject = interactiveObjectsAreInteractive
      ? this.interactivePicker?.pick(clientX, clientY)
      : null;
    const charactersAreInteractive = state === EXPERIENCE_STATES.ECHO_ORBIT
      || state === EXPERIENCE_STATES.CHARACTER_FOCUS
      || state === EXPERIENCE_STATES.GROUP_DANCE_FOCUS;
    let character = charactersAreInteractive
      ? this.picker.pick(clientX, clientY, false)
      : null;
    const echoDistance = state === EXPERIENCE_STATES.ECHO_ORBIT
      ? this.getEchoHitDistance(clientX, clientY) : Infinity;
    const kobeObjectHasPriority = interactiveObject?.cameraMode?.startsWith('kobe-');
    if (!kobeObjectHasPriority && echoDistance < Math.min(
      character ? this.picker.lastHitDistance : Infinity,
      interactiveObject ? this.interactivePicker.lastHitDistance : Infinity,
    )) {
      character = null;
      interactiveObject = null;
    }
    if (interactiveObject && character) {
      if (kobeObjectHasPriority) character = null;
      else if (this.picker.lastHitDistance < this.interactivePicker.lastHitDistance) interactiveObject = null;
      else character = null;
    }
    if (interactiveObject) {
      this.setWorldHoverTarget(
        `interactive:${interactiveObject.name}`,
        interactiveObject.hoverLabel ?? interactiveObject.name,
        interactiveObject,
      );
      return 'interactive-object';
    }
    if (character) {
      if (this.characterManager.ritualActive) {
        this.setWorldHoverTarget('ritual-group');
        return 'dance-group';
      }
      const danceGroup = this.characterManager.getDanceGroup(character);
      this.setWorldHoverTarget(
        danceGroup ? `dance:${danceGroup.id}` : `character:${character.id}`,
        '', danceGroup ?? character,
      );
      if (state === EXPERIENCE_STATES.GROUP_DANCE_FOCUS) return 'character-back';
      if (danceGroup) return 'dance-group';
      if (state === EXPERIENCE_STATES.CHARACTER_FOCUS
        && this.cameraController.focused === character) {
        return 'character-back';
      }
      return 'character';
    }
    if ([EXPERIENCE_STATES.GROUP_DANCE_FOCUS, EXPERIENCE_STATES.CHARACTER_FOCUS].includes(state)) {
      this.setWorldHoverTarget(null);
      return 'character-back';
    }
    if (state !== EXPERIENCE_STATES.ECHO_ORBIT) {
      this.setWorldHoverTarget(null);
      return 'blocked';
    }
    if (Number.isFinite(echoDistance)) {
      this.setWorldHoverTarget('echo', '', this.world.echoCenter);
      return 'echo';
    }
    if (!this.keepEchoMenuWhileCrossing()) this.setWorldHoverTarget(null);
    return this.pointCompassAtNearestInteraction(clientX, clientY) ? 'compass' : 'blocked';
  }

  keepEchoMenuWhileCrossing() {
    if (this.worldHoverTarget !== 'echo'
      || !this.echoActionMenu.classList.contains('visible')) return false;
    this.scheduleEchoMenuHide();
    return true;
  }

  setWorldHoverTarget(target, label = '', cameraTarget = null) {
    if (target) this.cancelEchoMenuHide();
    if (target === this.worldHoverTarget && cameraTarget === this.worldHoverCameraTarget) return;
    const selected = (target?.startsWith('character:')
      && this.cameraController.focused?.id === target.slice(10))
      || (target?.startsWith('dance:')
        && this.cameraController.danceGroup?.id === Number(target.slice(6)))
      || (target?.startsWith('interactive:')
        && this.cameraController.interactiveFocus?.name === target.slice(12));
    this.cameraController.setHoverTarget(this.currentWorld === 'lightcable' || selected ? null : cameraTarget);
    this.stage.dataset.worldHoverLabel = label;
    this.clearInteractiveHoverMaterials();
    this.worldHoverTarget = target;
    this.worldHoverCameraTarget = cameraTarget;
    this.stage.dataset.worldHoverTarget = target ?? '';
    this.characterManager.setRitualHovered(target === 'ritual-group');
    this.setEchoActionMenuVisible(target === 'echo');
    const interactiveName = target?.startsWith('interactive:') ? target.slice(12) : null;
    const pacificQuestion = target === 'creature:fish'
      ? { korean: PACIFIC_FISH_HOVER, id: 'KH-P01' }
      : target === 'data-particle'
        ? { korean: PACIFIC_PARTICLE_HOVER, id: 'KH-P02' } : null;
    this.world?.setForestHovered?.(interactiveName === 'Forest' && !selected);
    const hoverMeshes = interactiveName === 'Forest' && this.world?.forestInstances?.length
      ? this.world.forestInstances
      : interactiveName ? cameraTarget?.meshes
      : target === 'echo' ? (this.currentWorld === 'lightcable'
        ? [this.lightCableWorld?.echoTraveler] : [this.world?.echo, this.echoTravel?.actor])
        : target === 'ritual-group' ? this.characterManager.entities.flatMap((member) => member.meshes)
        : target?.startsWith('dance:') ? cameraTarget?.members?.flatMap((member) => member.meshes)
          : target?.startsWith('character:') ? cameraTarget?.meshes : null;
    if (hoverMeshes && !selected) {
      const seen = new Set();
      const highlightedMaterials = new Map();
      const hoverTone = target === 'echo' ? 'echo'
        : target.startsWith('character:') ? 'character'
          : this.currentWorld === 'hamina' ? 'yellow' : 'blue';
      const highlight = (material) => {
        if (!highlightedMaterials.has(material)) {
          highlightedMaterials.set(material, createHoverHighlightMaterial(material, hoverTone));
        }
        return highlightedMaterials.get(material);
      };
      for (const root of hoverMeshes) {
        root?.traverse?.((mesh) => {
          if (!mesh.isMesh || seen.has(mesh)) return;
          seen.add(mesh);
          const original = mesh.material;
          mesh.material = Array.isArray(original) ? original.map(highlight) : highlight(original);
          this.interactiveHoverMaterials.push({ mesh, original });
        });
      }
    }
    const question = pacificQuestion ?? (interactiveName && !selected
      ? cameraTarget?.content?.hover
        ? { korean: cameraTarget.content.hover[0], local: cameraTarget.content.hover[1] }
        : INTERACTIVE_QUESTIONS[interactiveName]
      : target?.startsWith('dance:') && !selected
        ? { korean: worldCaption(this.currentWorld, 'danceHover')[0], local: worldCaption(this.currentWorld, 'danceHover')[1] }
        : null);
    if (question && !this.kobeDefaultNarrationActive && !this.kobeTunnelNarrationActive) {
      this.interactiveHoverCaptionActive = true;
      this.caption.showOverride(question.korean, question.local ?? question.english ?? '');
      const id = pacificQuestion?.id ?? (interactiveName
        ? hoverCueId(this.currentWorld, interactiveName) : 'KH-D01');
      if (id) this.cuePlayer.play(id);
    } else if (this.interactiveHoverCaptionActive) {
      this.interactiveHoverCaptionActive = false;
      this.caption.clearOverride();
      this.cuePlayer.stopHover();
    }
    if (target) this.onWorldHover(target);
  }

  clearInteractiveHoverMaterials() {
    const copies = new Set();
    for (const { mesh, original } of this.interactiveHoverMaterials) {
      for (const material of (Array.isArray(mesh.material) ? mesh.material : [mesh.material])) {
        copies.add(material);
      }
      mesh.material = original;
    }
    for (const material of copies) material.dispose();
    this.interactiveHoverMaterials.length = 0;
  }

  setEchoActionMenuVisible(visible) {
    const hasNextWorld = this.visitIndex < this.worldOrder.length - 1;
    this.echoNextButton.hidden = !hasNextWorld;
    if (this.echoActionMenu.classList.contains('visible') === visible) return;
    this.echoActionMenu.classList.toggle('visible', visible);
    this.echoActionMenu.setAttribute('aria-hidden', String(!visible));
  }

  cancelEchoMenuHide() {
    if (this.echoMenuHideTimer) window.clearTimeout(this.echoMenuHideTimer);
    this.echoMenuHideTimer = null;
  }

  scheduleEchoMenuHide() {
    this.cancelEchoMenuHide();
    this.echoMenuHideTimer = window.setTimeout(() => {
      this.echoMenuHideTimer = null;
      if (this.worldHoverTarget === 'echo') this.setWorldHoverTarget(null);
    }, 550);
  }

  handleEchoPick() {
    this.analytics?.event('click', 'echo');
    if (this.worldTransitioning || this.cameraController.state !== EXPERIENCE_STATES.ECHO_ORBIT) return;
    this.onWorldClick();
    this.cancelEchoMenuHide();
    this.setWorldHoverTarget('echo', '', this.currentWorld === 'lightcable'
      ? this.lightCableWorld?.echoTraveler : this.world.echoCenter);
    this.setEchoActionMenuVisible(true);
  }

  enterPacificCreatureView(creature) {
    this.analytics?.event('click', `creature:${creature?.kind ?? 'unknown'}`);
    if (this.currentWorld !== 'lightcable'
      || !this.lightCableWorld?.enterCreatureView(creature)) return;
    this.onWorldClick();
    this.setWorldHoverTarget(null);
    this.setEchoActionMenuVisible(false);
    this.lightCableWorld.dataParticles.setHover();
    this.pacificHoveredParticle = null;
    this.onPacificCreatureAudioChange?.(true);
  }

  pickPacificParticle(clientX, clientY) {
    if (this.currentWorld !== 'lightcable' || this.lightCableWorld?.creatureView) return null;
    const hovered = this.pacificHoveredParticle;
    if (hovered && (this.cursor?.currentMode === 'data-particle'
      || performance.now() - hovered.at < 60000)
      && Math.hypot(clientX - hovered.x, clientY - hovered.y) < 48) {
      return { index: hovered.index };
    }
    return this.lightCableWorld?.dataParticles?.pick(
      clientX, clientY, this.canvas.getBoundingClientRect(), this.camera) ?? null;
  }

  leavePacificCreatureView() {
    if (!this.lightCableWorld?.creatureView) return;
    this.lightCableWorld.leaveCreatureView();
    this.onPacificCreatureAudioChange?.(false);
    this.cursor?.refresh();
  }

  async openPacificParticlePhoto() {
    this.analytics?.event('click', 'photo:pacific_particle');
    if (this.currentWorld !== 'lightcable' || this.worldTransitioning) return;
    this.lightCableWorld?.dataParticles?.setHover();
    this.pacificHoveredParticle = null;
    this.setWorldHoverTarget(null);
    this.setEchoActionMenuVisible(false);
    const token = ++this.pacificPhotoGeneration;
    const image = this.pacificPhotoViewer.querySelector('img');
    image.hidden = true;
    this.pacificPhotoViewer.classList.add('visible');
    this.pacificPhotoViewer.setAttribute('aria-hidden', 'false');
    try {
      const records = (await loadVisitorPhotos()).filter((record) =>
        record.blob && record.id !== this.currentArchiveId);
      if (token !== this.pacificPhotoGeneration) return;
      if (!records.length) {
        this.closePacificParticlePhoto();
        return;
      }
      const alternatives = records.filter((record) => record.id !== this.lastPacificPhotoId);
      const choices = alternatives.length ? alternatives : records;
      const chosen = choices[Math.floor(Math.random() * choices.length)];
      this.lastPacificPhotoId = chosen.id;
      if (this.pacificPhotoUrl) URL.revokeObjectURL(this.pacificPhotoUrl);
      this.pacificPhotoUrl = URL.createObjectURL(chosen.blob);
      image.src = this.pacificPhotoUrl;
      image.hidden = false;
      this.caption.showOverride(PACIFIC_PARTICLE_PHOTO);
      this.cuePlayer.play('K16');
      this.lightCableNarrationTimers.push(window.setTimeout(() => {
        if (token === this.pacificPhotoGeneration) this.caption.clearOverride();
      }, cueDurationMs('K16') + 180));
    } catch (error) {
      if (token === this.pacificPhotoGeneration) {
        this.closePacificParticlePhoto();
        console.warn('[Pacific data particle] photo could not be loaded', error);
      }
    }
  }

  closePacificParticlePhoto() {
    this.pacificPhotoGeneration += 1;
    this.pacificPhotoViewer.classList.remove('visible');
    this.pacificPhotoViewer.setAttribute('aria-hidden', 'true');
    const image = this.pacificPhotoViewer.querySelector('img');
    image.hidden = true;
    image.removeAttribute('src');
    if (this.pacificPhotoUrl) URL.revokeObjectURL(this.pacificPhotoUrl);
    this.pacificPhotoUrl = null;
  }

  updateEchoActionMenuPosition() {
    if (!this.echoActionMenu.classList.contains('visible')) return;
    if (this.currentWorld === 'lightcable') {
      this.lightCableWorld?.echoTraveler.getWorldPosition(this.echoMenuPoint);
      this.echoMenuPoint.y -= 1.2;
    } else {
      this.echoMenuPoint.copy(this.world.echoCenter);
      this.echoMenuPoint.y = this.world.echoBox.min.y;
    }
    this.echoMenuPoint.project(this.camera);
    this.echoActionMenu.style.left = `${(this.echoMenuPoint.x * 0.5 + 0.5) * this.stage.clientWidth}px`;
    this.echoActionMenu.style.top = `${(-this.echoMenuPoint.y * 0.5 + 0.5) * this.stage.clientHeight}px`;
  }

  preloadLandWorld(mode) {
    if (mode === this.firstLandWorld && this.visitIndex === 0) return this.readyPromise;
    const promiseKey = mode === 'hamina' ? 'haminaPromise'
      : mode === 'kobe' ? 'kobePromise'
        : mode === 'southafrica' ? 'southAfricaPromise' : 'nevadaPromise';
    if (!this[promiseKey]) {
      const destination = mode === 'hamina'
        ? new HaminaWorld(this.scene)
        : mode === 'kobe' ? new KobeWorld(this.scene)
          : mode === 'southafrica' ? new SouthAfricaWorld(this.scene) : new NevadaWorld(this.scene);
      const startedAt = performance.now();
      this[promiseKey] = Promise.all([
        destination.load({ visible: false }),
        this.characterManager.preload(mode),
      ]).then(async ([world]) => {
        world.root.visible = false;
        this.vertexSnap.install(world.root);
        if (!world.lights) world.addLighting();
        if (typeof this.renderer.compileAsync === 'function') {
          const stagingScene = new THREE.Scene();
          stagingScene.environment = this.scene.environment;
          stagingScene.background = this.scene.background;
          stagingScene.add(world.root);
          for (const light of world.lights) stagingScene.add(light);
          world.root.visible = true;
          try {
            await this.renderer.compileAsync(stagingScene, this.camera);
          } finally {
            world.root.visible = false;
            this.scene.add(world.root);
            for (const light of world.lights) light.removeFromParent();
          }
        }
        console.info(`[${mode}] runtime ready in ${Math.round(performance.now() - startedAt)}ms`);
        return world;
      }).catch((error) => {
        this[promiseKey] = null;
        throw error;
      });
    }
    return this[promiseKey];
  }

  startNextWorld() {
    const destination = this.worldOrder[this.visitIndex + 1];
    if (this.worldTransitioning) return;
    this.analytics?.event('click', destination ? `next:${destination}` : 'finish');
    if (!destination) {
      if (this.currentWorld !== 'lightcable') this.startEchoReturn();
      return;
    }
    if (destination === 'lightcable') this.startLightCableJourney();
    else if (this.currentWorld === 'lightcable') this.leaveLightCableForLand(destination);
    else this.startWorldJump(destination);
  }

  wait(seconds) {
    return new Promise((resolve) => window.setTimeout(resolve, seconds * 1000));
  }

  chooseSplitCharacters() {
    const pool = [...this.characterManager.entities];
    for (let index = pool.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [pool[index], pool[swap]] = [pool[swap], pool[index]];
    }
    return pool.slice(0, 4);
  }

  async startEchoReturn() {
    if (this.worldTransitioning || ![...LAND_WORLD_IDS, 'lightcable'].includes(this.currentWorld)) return;
    this.worldTransitioning = true;
    this.setKobeConveyorAudioActive?.(false);
    this.cancelKobeDefaultNarration({ stopAudio: true });
    this.cancelKobeTunnelNarration({ clearCaption: true });
    this.echoActionMenu.classList.remove('visible');
    this.echoActionMenu.setAttribute('aria-hidden', 'true');
    this.cancelDanceNarration();
    this.cuePlayer.stop();
    this.worldInteraction.cancel();
    this.dataCenterArchive.close();
    this.characterManager.stopDances();
    this.characterManager.setFocused(null);
    this.echoReturn ??= new EchoReturnSequence(this.stage, this.renderer);
    this.echoReturn.cuePlayer = this.cuePlayer;
    try {
      await this.echoReturn.play({
        world: this.currentWorld,
        onTypingStart: this.onReturnTypingStart,
        onTypingEnd: this.onReturnTypingEnd,
        visitorFrame: this.face.session?.frame ?? null,
        facePoints: this.face.session?.points ?? null,
      });
      if (!this.disposed) {
        this.analytics?.end('completed');
        this.analytics?.beacon();
        window.location.reload();
      }
    } catch (error) {
      console.error('[Echo return] sequence failed', error);
      this.echoReturn.dispose();
      this.echoReturn = null;
      this.worldTransitioning = false;
      if (this.currentWorld !== 'lightcable') this.cameraController.returnToEcho();
    }
  }

  async startWorldJump(destination = this.worldOrder[this.visitIndex + 1]) {
    if (this.worldTransitioning || !LAND_WORLD_IDS.includes(this.currentWorld)
      || !LAND_WORLD_IDS.includes(destination) || destination === this.currentWorld) return;
    const sourceMode = this.currentWorld;
    const enteringKobeTunnel = sourceMode === 'hamina' && destination === 'kobe';
    this.cancelKobeDefaultNarration({ stopAudio: true });
    this.cancelKobeTunnelNarration({ clearCaption: true });
    this.cancelDanceNarration();
    this.worldInteraction.cancel();
    this.dataCenterArchive.close();
    this.worldTransitioning = true;
    this.characterManager.stopDances();
    this.characterManager.setFocused(null);
    if (this.haminaPreloadTimer) window.clearTimeout(this.haminaPreloadTimer);
    this.haminaPreloadTimer = null;
    const destinationLoading = this.preloadLandWorld(destination);
    const echoLoading = this.echoTravel.preload();
    this.caption.showOverride(...worldCaption(this.currentWorld, 'nextCoordinate'));
    this.cuePlayer.playSequence(['K04', 'K05']);
    const coordinateCaptionStartedAt = performance.now();

    try {
      if (sourceMode === 'kobe') {
        await this.startKobeTunnelWorldJump(destination, destinationLoading, echoLoading);
        return;
      }
      // Begin the motion immediately while the already-started background load
      // finishes. This removes the dead pause after choosing the next world.
      this.cameraController.startWorldJumpFocus(WORLD_JUMP_CONFIG.focusDuration);
      await this.wait(WORLD_JUMP_CONFIG.focusDuration);

      await echoLoading;
      this.echoTravel.attach(this.world);
      this.echoTravel.start('crouch', WORLD_JUMP_CONFIG.crouchDuration);
      await this.wait(WORLD_JUMP_CONFIG.crouchDuration);

      const lift = Math.max(
        80,
        this.world.bounds.max.y - this.world.echoCenter.y + 55,
      );
      if (!enteringKobeTunnel) this.caption.clearOverride();
      this.echoTravel.start('launch', WORLD_JUMP_CONFIG.launchDuration, lift);
      this.cameraController.startWorldJumpAscent(WORLD_JUMP_CONFIG.launchDuration, lift);
      this.atmosphere.transitionTo(destination, WORLD_JUMP_CONFIG.launchDuration + WORLD_JUMP_CONFIG.spinDuration);
      if (enteringKobeTunnel) this.kobeArrivalCurtain.classList.add('is-darkening');
      const coordinateCaptionRemaining = enteringKobeTunnel
        ? Math.max(0, (cueDurationMs('K04') + cueDurationMs('K05')) / 1000 + .65
          - (performance.now() - coordinateCaptionStartedAt) / 1000)
        : 0;
      await Promise.all([
        this.wait(WORLD_JUMP_CONFIG.launchDuration),
        enteringKobeTunnel
          ? this.wait(coordinateCaptionRemaining).then(() => this.caption.clearOverride())
          : Promise.resolve(),
      ]);

      if (enteringKobeTunnel) {
        const destinationWorld = await destinationLoading;
        if (this.disposed) return;
        await this.wait(0.4);
        for (const light of destinationWorld.lights ?? []) {
          if (!light.parent) this.scene.add(light);
          light.visible = true;
        }
        await this.activateLandWorld(destinationWorld, destination);
        this.worldTransitioning = true;
        destinationWorld.startArrivalFlicker?.();
        this.showHaminaEntryOverlay(10000);
        this.playEntryAudioOnce(destination);
        this.kobeArrivalCurtain.classList.remove('is-darkening');
        this.kobeArrivalCurtain.classList.add('is-flickering');
        await this.wait(2.4);
        this.kobeArrivalCurtain.classList.remove('is-flickering');
        this.worldTransitioning = false;
        return;
      }

      // Play exactly one authored sky revolution. The slower ascent gives the
      // destination ample time to finish; if it does not, ECHO holds the
      // completed turn rather than looping again.
      const spinPeriod = WORLD_JUMP_CONFIG.spinDuration;
      const spinStartedAt = performance.now();
      this.cameraController.holdWorldLoading();
      this.echoTravel.start('loading-spin', spinPeriod, lift);

      const destinationWorld = await destinationLoading;
      const loadingSpinElapsed = (performance.now() - spinStartedAt) / 1000;
      const minimumBlendDuration = 0.58;
      const transitionDurationRemaining = Math.max(
        minimumBlendDuration,
        spinPeriod - loadingSpinElapsed,
      );
      this.worldBlend = new WorldBackdropBlend(
        this.world,
        destinationWorld,
        this.characterManager.entities.map((entity) => entity.root),
        this.echoTravel,
        this.stage,
      );
      this.worldBlend.prepare(transitionDurationRemaining, { hideWorlds: true });
      if (import.meta.env.DEV) this.stage.dataset.worldSpinPlan = JSON.stringify({
        loadingSeconds: Number(loadingSpinElapsed.toFixed(2)),
        revolutions: 1,
        remainingSeconds: Number(transitionDurationRemaining.toFixed(2)),
      });
      await this.wait(transitionDurationRemaining);
      this.caption.clearOverride();
      await this.activateLandWorld(destinationWorld, destination);
    } catch (error) {
      console.error(`[World jump] ${destination} transition failed`, error);
      this.worldBlend?.cancel();
      this.worldBlend = null;
      this.kobeArrivalCurtain.classList.remove('is-darkening', 'is-flickering');
      this.echoTravel.detach();
      this.worldJumpOverlay.classList.remove(
        'visible', 'split-active', 'snapshot-active', 'dissolve-active', 'revealing',
      );
      this.worldJumpOverlay.setAttribute('aria-hidden', 'true');
      this.caption.clearOverride();
      this.characterManager.setLookingUp(false);
      this.atmosphere.finishTransition(sourceMode, this.world);
      this.world.cancelExitSuction?.();
      this.camera.fov = 52;
      this.camera.zoom = 1;
      this.camera.updateProjectionMatrix();
      this.cameraController.startEchoOrbit();
      this.worldTransitioning = false;
      if (import.meta.env.DEV) delete this.stage.dataset.worldSpinPlan;
    }
  }

  async startKobeTunnelWorldJump(destination, destinationLoading, echoLoading) {
    const departureDuration = this.world.startExitSuction();
    const narrationDuration = (cueDurationMs('K04') + cueDurationMs('K05')) / 1000 + .15;
    const [destinationWorld] = await Promise.all([
      destinationLoading,
      echoLoading,
      this.wait(Math.max(departureDuration, narrationDuration)),
    ]);
    if (this.disposed) return;
    await this.captureWorldJumpFrame();
    this.caption.clearOverride();
    this.cuePlayer.stop();

    const previousWorld = this.world;
    previousWorld.cancelExitSuction?.();
    previousWorld.detach();
    destinationWorld.root.visible = true;
    for (const light of destinationWorld.lights ?? []) {
      if (!light.parent) this.scene.add(light);
      light.visible = true;
    }
    this.world = destinationWorld;
    this.currentWorld = destination;
    this.resize();
    if (destination === 'nevada') void this.refreshNevadaBillboard(destinationWorld);
    this.visitIndex += 1;
    this.echoTravel.attach(destinationWorld);
    await this.configureLandPresentation(destinationWorld, destination);

    const center = destinationWorld.echoCenter;
    const height = 85;
    const angle = Number.isFinite(this.cameraController.haminaArrivalAngle)
      ? this.cameraController.haminaArrivalAngle
      : Number.isFinite(this.cameraController.nevadaIntroAngle)
        ? this.cameraController.nevadaIntroAngle : -Math.PI * .15;
    const entryRadius = this.cameraController.farRadius;
    this.camera.position.set(
      center.x + Math.cos(angle) * entryRadius,
      center.y + height * .83,
      center.z + Math.sin(angle) * entryRadius,
    );
    this.cameraController.target.copy(center).add(new THREE.Vector3(0, height * .96, 0));
    this.camera.lookAt(this.cameraController.target);
    this.camera.fov = 52;
    this.camera.zoom = 1;
    this.camera.updateProjectionMatrix();
    this.echoTravel.start('arrival', WORLD_JUMP_CONFIG.arrivalDuration, height);
    this.cameraController.startWorldArrival(WORLD_JUMP_CONFIG.arrivalDuration, height);
    this.worldTransitioning = false;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (this.disposed) return;
      this.worldJumpOverlay.classList.add('dissolve-active');
      window.setTimeout(() => {
        this.worldJumpOverlay.classList.remove('visible', 'snapshot-active', 'dissolve-active');
        this.worldJumpOverlay.setAttribute('aria-hidden', 'true');
      }, 1450);
    }));
    const disposePrevious = () => previousWorld.dispose();
    if ('requestIdleCallback' in window) window.requestIdleCallback(disposePrevious, { timeout: 3000 });
    else window.setTimeout(disposePrevious, 500);
  }

  async startLightCableJourney({ qa = false, first = false } = {}) {
    if (this.worldTransitioning || (!first && !qa && this.worldOrder[this.visitIndex + 1] !== 'lightcable')) return;
    this.worldTransitioning = true;
    this.setKobeConveyorAudioActive?.(false);
    this.cancelKobeDefaultNarration({ stopAudio: true });
    this.cancelKobeTunnelNarration({ clearCaption: true });
    this.cancelDanceNarration();
    this.cuePlayer.stop();
    this.worldInteraction.cancel();
    this.dataCenterArchive.close();
    this.setWorldHoverTarget(null);
    this.setEchoActionMenuVisible(false);
    this.caption.clearOverride();
    if (!first && !qa) {
      this.caption.showOverride(...worldCaption(this.currentWorld, 'nextCoordinate'));
      this.cuePlayer.playSequence(['K04', 'K05']);
      this.lightCableNarrationTimers.push(window.setTimeout(() => {
        if (!this.disposed) this.caption.clearOverride();
      }, cueDurationMs('K04') + cueDurationMs('K05') + 180));
    }
    const lightCable = new LightCableWorld(this.scene, this.camera);
    lightCable.onSurfaceImpact = () => {
      if (this.disposed || this.currentWorld !== 'lightcable') return;
      this.pacificSplashAudio.currentTime = 0;
      this.pacificSplashAudio.play().catch(() => {});
    };
    try {
      // Prepare the ocean while ECHO visibly takes off from the current world.
      // Capture a load error until the departure shot finishes so it cannot
      // reject in the background before this transition awaits it.
      const oceanLoading = lightCable.load(this.world.echo).then(() => null, (error) => error);
      if (!first && !qa) {
        if (this.currentWorld === 'kobe') {
          const departureDuration = this.world.startExitSuction();
          const narrationDuration = (cueDurationMs('K04') + cueDurationMs('K05')) / 1000 + .15;
          const [oceanError] = await Promise.all([
            oceanLoading,
            this.wait(Math.max(departureDuration, narrationDuration)),
          ]);
          if (oceanError) throw oceanError;
          await this.captureWorldJumpFrame();
          this.world.cancelExitSuction?.();
        } else {
          const flightReady = this.echoTravel.preload();
          this.cameraController.startWorldJumpFocus(WORLD_JUMP_CONFIG.focusDuration);
          await Promise.all([flightReady, this.wait(WORLD_JUMP_CONFIG.focusDuration)]);
          this.echoTravel.attach(this.world);
          this.echoTravel.start('crouch', WORLD_JUMP_CONFIG.crouchDuration);
          await this.wait(WORLD_JUMP_CONFIG.crouchDuration);
          const lift = Math.max(80, this.world.bounds.max.y - this.world.echoCenter.y + 55);
          this.echoTravel.start('launch', WORLD_JUMP_CONFIG.launchDuration, lift);
          this.cameraController.startWorldJumpAscent(WORLD_JUMP_CONFIG.launchDuration, lift);
          await this.wait(WORLD_JUMP_CONFIG.launchDuration);
          this.cameraController.holdWorldLoading();
          // Match the authored land-to-land transfer: ECHO keeps turning in the
          // sky while the destination finishes loading instead of freezing.
          const spinPeriod = WORLD_JUMP_CONFIG.spinDuration;
          const spinStartedAt = performance.now();
          this.echoTravel.start('loading-spin', spinPeriod, lift);
          const oceanError = await oceanLoading;
          if (oceanError) throw oceanError;
          await this.wait(Math.max(.35, spinPeriod - (performance.now() - spinStartedAt) / 1000));
          await this.captureWorldJumpFrame();
        }
      } else {
        const oceanError = await oceanLoading;
        if (oceanError) throw oceanError;
      }
      if (this.disposed) {
        lightCable.dispose();
        return;
      }
      this.lightCableWorld = lightCable;
      this.echoTravel.detach();
      this.world.cancelExitSuction?.();
      this.dataCenterArchive.setWorldVisible(false);
      this.world.root.visible = false;
      for (const light of this.world.lights ?? []) light.visible = false;
      for (const entity of this.characterManager.entities) entity.root.visible = false;
      this.atmosphere.skyDome.visible = false;
      this.atmosphere.lensflare.visible = false;
      this.weather?.dispose();
      this.weather = null;
      this.hideHaminaEntryOverlay();
      this.hideWorldEntryOverlay();
      this.currentWorld = 'lightcable';
      this.resize();
      if (!first && !qa) this.visitIndex += 1;
      this.stage.dataset.world = 'lightcable';
      this.stage.dataset.weather = WORLD_PRESENTATION.lightcable.weather;
      this.caption.setWorldMode('lightcable');
      this.caption.clearOverride();
      this.postProcessing.setWorldMode('lightcable');
      lightCable.activate();
      this.analytics?.enterWorld('lightcable');
      if (!first && !qa) {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (this.disposed) return;
          this.worldJumpOverlay.classList.add('dissolve-active');
          window.setTimeout(() => {
            this.worldJumpOverlay.classList.remove('visible', 'snapshot-active', 'dissolve-active');
            this.worldJumpOverlay.setAttribute('aria-hidden', 'true');
          }, 1450);
        }));
      }
      this.pacificSecretShown = false;
      this.cameraController.startEchoOrbit();
      this.echoActionMenu.classList.add('lightcable-menu');
      this.worldTransitioning = false;
      this.showWorldEntryOverlay();
      this.lightCableNarrationTimers.push(window.setTimeout(() => {
        if (this.currentWorld === 'lightcable') this.hideWorldEntryOverlay();
      }, 3600));
      if (!first) this.playLightCableNarrationOnce();
    } catch (error) {
      console.error('[LightCable] journey failed', error);
      this.worldJumpOverlay.classList.remove('visible', 'snapshot-active', 'dissolve-active');
      this.worldJumpOverlay.setAttribute('aria-hidden', 'true');
      this.echoTravel.detach();
      this.world.cancelExitSuction?.();
      this.camera.fov = 52;
      this.camera.zoom = 1;
      this.camera.updateProjectionMatrix();
      this.cameraController.startEchoOrbit();
      this.worldTransitioning = false;
      this.caption.showOverride(...worldCaption(this.currentWorld, 'nextCoordinateError'));
    }
  }

  playLightCableNarrationOnce() {
    if (this.lightCableNarrationPlayed || this.currentWorld !== 'lightcable') return;
    this.lightCableNarrationPlayed = true;
    const [firstCue, ...laterCues] = PACIFIC_ARRIVAL_NARRATION;
    // Let the location title fade completely before showing the first caption.
    const narrationStartMs = PACIFIC_NARRATION_START_MS;
    this.lightCableNarrationTimers.push(window.setTimeout(() => {
      if (this.disposed || this.currentWorld !== 'lightcable') return;
      this.caption.showOverride(firstCue.korean, firstCue.local);
      this.cuePlayer.play('K06');
    }, narrationStartMs));
    for (const [index, cue] of laterCues.entries()) {
      this.lightCableNarrationTimers.push(window.setTimeout(() => {
        if (this.disposed || this.currentWorld !== 'lightcable') return;
        this.caption.showOverride(cue.korean, cue.local);
        this.cuePlayer.play(`K0${index + 7}`);
      }, narrationStartMs + cue.atMs));
    }
    this.lightCableNarrationTimers.push(window.setTimeout(() => {
      if (this.disposed || this.currentWorld !== 'lightcable') return;
      this.caption.clearOverride();
    }, narrationStartMs + PACIFIC_ARRIVAL_CLEAR_MS));
  }

  async leaveLightCableForLand(mode) {
    if (this.worldTransitioning || this.currentWorld !== 'lightcable'
      || this.worldOrder[this.visitIndex + 1] !== mode) return;
    this.worldTransitioning = true;
    this.pacificSplashAudio.pause();
    this.leavePacificCreatureView();
    this.pacificHoveredParticle = null;
    this.closePacificParticlePhoto();
    this.setEchoActionMenuVisible(false);
    this.caption.clearOverride();
    this.cuePlayer.stop();
    this.caption.showOverride(...worldCaption(this.currentWorld, 'nextCoordinate'));
    this.cuePlayer.playSequence(['K04', 'K05']);
    try {
      const departureDuration = this.lightCableWorld.startExitSuction();
      const narrationDuration = (cueDurationMs('K04') + cueDurationMs('K05')) / 1000 + .15;
      const [destinationWorld] = await Promise.all([
        this.preloadLandWorld(mode),
        this.echoTravel.preload(),
        this.wait(Math.max(departureDuration, narrationDuration)),
      ]);
      if (this.disposed) return;
      this.caption.clearOverride();
      this.cuePlayer.stop();
      for (const timer of this.lightCableNarrationTimers) window.clearTimeout(timer);
      this.lightCableNarrationTimers = [];
      this.lightCableWorld?.dispose();
      this.lightCableWorld = null;
      const previousWorld = this.world;
      if (previousWorld !== destinationWorld) previousWorld.detach();
      destinationWorld.root.visible = true;
      for (const light of destinationWorld.lights ?? []) {
        if (!light.parent) this.scene.add(light);
        light.visible = true;
      }
      this.world = destinationWorld;
      this.currentWorld = mode;
      this.resize();
      if (mode === 'nevada') void this.refreshNevadaBillboard(destinationWorld);
      this.visitIndex += 1;
      this.echoActionMenu.classList.remove('lightcable-menu');
      this.echoTravel.attach(destinationWorld);
      this.atmosphere.skyDome.visible = true;
      this.atmosphere.lensflare.visible = true;
      await this.configureLandPresentation(destinationWorld, mode);
      for (const entity of this.characterManager.entities) {
        entity.root.visible = !NPC_HIDDEN_WORLD_IDS.includes(mode);
      }
      const center = destinationWorld.echoCenter;
      const height = 85;
      const angle = Number.isFinite(this.cameraController.haminaArrivalAngle)
        ? this.cameraController.haminaArrivalAngle
        : Number.isFinite(this.cameraController.nevadaIntroAngle)
          ? this.cameraController.nevadaIntroAngle : -Math.PI * .15;
      const entryRadius = this.cameraController.farRadius;
      this.camera.position.set(
        center.x + Math.cos(angle) * entryRadius,
        center.y + height * .83,
        center.z + Math.sin(angle) * entryRadius,
      );
      this.cameraController.target.copy(center).add(new THREE.Vector3(0, height * .96, 0));
      this.camera.lookAt(this.cameraController.target);
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      this.echoTravel.start('arrival', WORLD_JUMP_CONFIG.arrivalDuration, height);
      this.cameraController.startWorldArrival(WORLD_JUMP_CONFIG.arrivalDuration, height);
      this.worldTransitioning = false;
      if (previousWorld !== destinationWorld) {
        const disposePrevious = () => previousWorld.dispose();
        if ('requestIdleCallback' in window) window.requestIdleCallback(disposePrevious, { timeout: 3000 });
        else window.setTimeout(disposePrevious, 500);
      }
    } catch (error) {
      console.error(`[LightCable] ${mode} arrival failed`, error);
      this.lightCableWorld?.cancelExitSuction();
      if (this.currentWorld === 'lightcable') this.echoTravel.detach();
      this.worldTransitioning = false;
      this.setEchoActionMenuVisible(true);
      this.caption.showOverride(...worldCaption(this.currentWorld, 'nextCoordinateError'));
    }
  }

  setKobeConveyorAudioActive(active) {
    this.kobeConveyorAudioWanted = active;
    this.stage.removeEventListener('pointerdown', this.resumeKobeConveyorAudio);
    if (!active) {
      this.kobeConveyorAudio.pause();
      this.kobeConveyorAudio.currentTime = 0;
      return;
    }
    this.kobeConveyorAudio.volume = 0.045;
    this.kobeConveyorAudio.play().catch(() => {
      if (this.kobeConveyorAudioWanted) {
        this.stage.addEventListener('pointerdown', this.resumeKobeConveyorAudio, { once: true });
      }
    });
  }

  async configureLandPresentation(world, mode) {
    this.setKobeConveyorAudioActive?.(mode === 'kobe');
    this.caption.setWorldMode(mode);
    this.navigation.configure(world);
    this.dataCenterArchive.clearCards();
    this.dataCenterArchive.setWorldVisible(true);
    this.dataCenterArchive.restore(world);
    const rosterMode = mode === 'southafrica' ? 'southafrica' : 'nevada';
    if (this.characterManager.rosterMode !== rosterMode) {
      // Load before releasing the previous crowd so a failed download is recoverable.
      await this.characterManager.preload(mode);
      for (const entity of this.characterManager.entities) this.face.appliedCharacters.delete(entity);
      this.characterManager.removeNevadaNpcs();
      this.characterManager.navigation = this.navigation;
      await this.characterManager.spawnNevadaNpcs(mode);
      for (const entity of this.characterManager.entities) {
        this.vertexSnap.install(entity.root, { character: true });
      }
      if (this.face.session) await this.face.applyToCharacters(this.characterManager.entities);
    }
    this.characterManager.relocate(this.navigation, { preserveNevadaNpcs: true });
    this.characterManager.setWorldMode(mode);
    for (const entity of this.characterManager.entities) {
      entity.root.visible = !NPC_HIDDEN_WORLD_IDS.includes(mode);
    }
    this.cameraController.configure(world);
    this.atmosphere.finishTransition(mode, world);
    this.weather = WORLD_PRESENTATION[mode].weather === 'none'
      ? null : new WeatherParticles(this.scene, world, WORLD_PRESENTATION[mode].weather);
    this.postProcessing.setWorldMode(mode);
    this.stage.dataset.world = mode;
    this.stage.dataset.weather = WORLD_PRESENTATION[mode].weather;
    this.analytics?.enterWorld(mode);
  }

  async activateLandWorld(destinationWorld, mode) {
    this.worldInteraction.cancel();
    this.dataCenterArchive.setWorldVisible(false);
    this.worldBlend?.finish(this.cameraController);
    this.worldBlend = null;
    this.echoTravel.retarget(destinationWorld);
    const previousWorld = this.world;
    previousWorld.detach();
    this.weather?.dispose();

    destinationWorld.root.visible = true;
    this.world = destinationWorld;
    this.currentWorld = mode;
    this.resize();
    if (mode === 'nevada') void this.refreshNevadaBillboard(destinationWorld);
    this.visitIndex += 1;
    this.echoNextButton.hidden = false;
    const landingHeight = this.echoTravel.lift;
    await this.configureLandPresentation(destinationWorld, mode);
    // Start both clocks after world setup so a slow relocation cannot consume
    // the first seconds of the visible descent.
    this.echoTravel.start('arrival', WORLD_JUMP_CONFIG.arrivalDuration, landingHeight);
    this.cameraController.startWorldArrival(WORLD_JUMP_CONFIG.arrivalDuration, landingHeight);
    this.worldTransitioning = false;
    if (import.meta.env.DEV) delete this.stage.dataset.worldSpinPlan;

    const disposePrevious = () => previousWorld.dispose();
    if ('requestIdleCallback' in window) window.requestIdleCallback(disposePrevious, { timeout: 3000 });
    else window.setTimeout(disposePrevious, 500);
  }

  prepareSplitPortraits() {
    if (this.splitCharacters.length !== 4) return;
    const width = Math.max(2, this.stage.clientWidth);
    const height = Math.max(2, this.stage.clientHeight);
    const cellWidth = width / 2;
    const cellHeight = height / 2;
    for (let index = 0; index < 4; index += 1) {
      const entity = this.splitCharacters[index];
      const portraitCamera = this.splitCameras[index];
      this.updateSplitPortraitCamera(entity, portraitCamera);
      portraitCamera.aspect = cellWidth / cellHeight;
      portraitCamera.updateProjectionMatrix();
    }
  }

  updateSplitPortraitCamera(entity, portraitCamera) {
    entity.getHeadWorldPosition(this.splitHead);
    entity.getFaceSurfaceDirection(this.splitForward);
    this.splitForward.y = 0;
    if (this.splitForward.lengthSq() < 1e-6) this.splitForward.set(0, 0, 1);
    this.splitForward.normalize();
    const lookUpProgress = entity.getLookUpProgress();
    const distance = THREE.MathUtils.lerp(1.02, 0.86, lookUpProgress);
    portraitCamera.position.copy(this.splitHead)
      .addScaledVector(this.splitForward, entity.height * distance);
    portraitCamera.position.y -= entity.height * 0.04;
    this.splitTarget.copy(this.splitHead);
    this.splitTarget.y += entity.height * 0.06;
    portraitCamera.lookAt(this.splitTarget);
  }

  renderSplitPortraits() {
    if (this.splitCharacters.length !== 4) return;
    const width = Math.max(2, this.stage.clientWidth);
    const height = Math.max(2, this.stage.clientHeight);
    const cellWidth = width / 2;
    const cellHeight = height / 2;
    this.renderer.setScissorTest(true);
    for (let index = 0; index < 4; index += 1) {
      const entity = this.splitCharacters[index];
      const portraitCamera = this.splitCameras[index];
      this.updateSplitPortraitCamera(entity, portraitCamera);
      const x = (index % 2) * cellWidth;
      const y = index < 2 ? cellHeight : 0;
      this.renderer.setViewport(x, y, cellWidth, cellHeight);
      this.renderer.setScissor(x, y, cellWidth, cellHeight);
      this.renderer.render(this.scene, portraitCamera);
    }
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, width, height);
    if (this.pendingSplitCapture && this.worldJumpSnapshot) {
      this.worldJumpSnapshot.width = this.canvas.width;
      this.worldJumpSnapshot.height = this.canvas.height;
      const context = this.worldJumpSnapshot.getContext('2d');
      context.clearRect(0, 0, this.worldJumpSnapshot.width, this.worldJumpSnapshot.height);
      context.drawImage(
        this.canvas,
        0,
        0,
        this.worldJumpSnapshot.width,
        this.worldJumpSnapshot.height,
      );
      this.worldJumpOverlay.classList.add('snapshot-active');
      const resolve = this.pendingSplitCapture;
      this.pendingSplitCapture = null;
      resolve();
    }
  }

  captureSplitFrame() {
    return new Promise((resolve) => {
      this.pendingSplitCapture = resolve;
    });
  }

  captureWorldJumpFrame() {
    if (!this.worldJumpSnapshot) return Promise.resolve();
    return new Promise((resolve) => { this.pendingWorldJumpCapture = resolve; });
  }

  showDanceNarration() {
    this.cancelDanceNarration();
    const narration = this.currentWorld === 'hamina'
      ? HAMINA_DANCE_NARRATION : this.currentWorld === 'southafrica'
        ? SOUTH_AFRICA_DANCE_NARRATION : DANCE_NARRATION;
    const cues = [narration[0], narration[0], narration[1]];
    const cueIds = [danceCueId(this.currentWorld, 0), danceCueId(this.currentWorld, 0),
      danceCueId(this.currentWorld, 1)];
    const showCue = (index) => {
      this.danceNarrationTimer = null;
      if (this.disposed
        || this.cameraController.state !== EXPERIENCE_STATES.GROUP_DANCE_FOCUS) return;
      this.caption.showOverride(...cues[index]);
      this.cuePlayer.play(cueIds[index]);
      if (index < cues.length - 1) {
        this.danceNarrationTimer = window.setTimeout(
          () => {
            this.caption.hideOverride();
            this.danceNarrationTimer = window.setTimeout(() => showCue(index + 1), 620);
          }, (cueDurationMs(cueIds[index]) || captionDurationSeconds(cues[index][0]) * 1000) + 180,
        );
      } else {
        this.danceNarrationTimer = window.setTimeout(
          () => {
            this.danceNarrationTimer = null;
            this.caption.hideOverride();
            this.danceNarrationFinished = true;
          },
          (cueDurationMs(cueIds[index]) || captionDurationSeconds(cues[index][0]) * 1000) + 300,
        );
      }
    };
    showCue(0);
  }

  cancelDanceNarration() {
    if (this.danceNarrationTimer !== null) window.clearTimeout(this.danceNarrationTimer);
    this.danceNarrationTimer = null;
    this.pendingDanceNarrationGroup = null;
    if (this.cuePlayer.currentId?.includes('-D0')) this.cuePlayer.stop();
  }

  queueDanceNarration(group) {
    this.cancelDanceNarration();
    this.danceNarrationFinished = false;
    this.pendingDanceNarrationGroup = group;
    this.caption.hideOverride();
  }

  startEchoRitual() {
    if (!['nevada', 'hamina', 'southafrica'].includes(this.currentWorld) || this.worldTransitioning
      || !this.characterManager.ritualActive
      || this.cameraController.state !== EXPERIENCE_STATES.ECHO_ORBIT) return;
    if (!this.cameraController.startEchoRitualSpin(this.characterManager.entities)) return;
    this.ritualReturnPending = true;
    this.stage.classList.add('ritual-cinematic');
    this.onWorldClick();
    this.setWorldHoverTarget(null);
    const cues = this.currentWorld === 'hamina'
      ? WORLD_CAPTIONS.ritualRecognitionFinnish : this.currentWorld === 'southafrica'
        ? WORLD_CAPTIONS.ritualRecognitionAfrikaans : WORLD_CAPTIONS.ritualRecognition;
    this.caption.showOverride(...cues[0]);
    this.cuePlayer.stop();
    this.cuePlayer.play(ritualCueId(this.currentWorld, 0));
  }

  updateRitualSpeech() {
    const spin = this.cameraController.ritualSpin;
    if (!spin || this.cameraController.state !== EXPERIENCE_STATES.ECHO_RITUAL_SPIN) return;
    const index = Math.min(spin.shots.length - 1,
      Math.floor(this.cameraController.elapsed / spin.shotDuration));
    const speaker = spin.shots[index];
    if (speaker === this.ritualSpeakingMember) return;
    const cues = this.currentWorld === 'hamina'
      ? WORLD_CAPTIONS.ritualRecognitionFinnish : this.currentWorld === 'southafrica'
        ? WORLD_CAPTIONS.ritualRecognitionAfrikaans : WORLD_CAPTIONS.ritualRecognition;
    this.caption.showOverride(...cues[index]);
    const id = ritualCueId(this.currentWorld, index);
    if (this.cuePlayer.currentId !== id) this.cuePlayer.play(id);
    this.ritualSpeakingMember?.stopSpeaking();
    this.ritualSpeakingMember = speaker;
    speaker.speakFor(spin.shotDuration, { ritual: true });
  }

  showCharacterDialogue(character) {
    if (this.characterDialogueTimer !== null) window.clearTimeout(this.characterDialogueTimer);
    const role = character.id === 'N03' ? 0
      : character.id === 'N04' ? 1 : character.id === 'N05' ? 2
        : [...character.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 3;
    const cues = (this.currentWorld === 'hamina' ? HAMINA_CHARACTER_DIALOGUE
      : this.currentWorld === 'southafrica' ? SOUTH_AFRICA_CHARACTER_DIALOGUE : CHARACTER_DIALOGUE)[role];
    const showCue = (index) => {
      if (this.cameraController.focused !== character) return;
      if (index === cues.length) {
        this.characterDialogueTimer = null;
        this.finishCharacterDialogue(character);
        return;
      }
      this.caption.showOverride(...cues[index]);
      const cueDuration = captionDurationSeconds(cues[index][0]);
      character.speakFor(cueDuration);
      this.characterDialogueTimer = window.setTimeout(
        () => showCue(index + 1), (cueDuration + 0.12) * 1000,
      );
    };
    this.caption.showOverride(
      WORLD_CAPTIONS.characterQuestion.korean,
      this.currentWorld === 'hamina'
        ? WORLD_CAPTIONS.characterQuestion.finnish : this.currentWorld === 'southafrica'
          ? WORLD_CAPTIONS.characterQuestion.afrikaans : WORLD_CAPTIONS.characterQuestion.english,
    );
    this.characterDialogueTimer = window.setTimeout(
      () => showCue(0), (captionDurationSeconds(WORLD_CAPTIONS.characterQuestion.korean) + 0.12) * 1000,
    );
  }

  finishCharacterDialogue(character) {
    character.stopSpeaking();
    if (this.cameraController.focused !== character) return;
    if (this.cameraController.state !== EXPERIENCE_STATES.CHARACTER_FOCUS
      && this.cameraController.state !== EXPERIENCE_STATES.CHARACTER_SWITCH) return;
    this.setWorldHoverTarget(null);
    this.caption.clearOverride();
    this.characterManager.setFocused(null);
    this.cameraController.returnToEcho();
  }

  handleCharacterPick(character) {
    this.analytics?.event('click', `character:${character?.id ?? 'unknown'}`);
    if (this.worldTransitioning) return;
    if (this.characterManager.ritualActive) {
      this.startEchoRitual();
      return;
    }
    const state = this.cameraController.state;
    if (state !== EXPERIENCE_STATES.ECHO_ORBIT
      && state !== EXPERIENCE_STATES.CHARACTER_FOCUS
      && state !== EXPERIENCE_STATES.GROUP_DANCE_FOCUS) return;
    this.onWorldClick();
    this.setWorldHoverTarget(null);
    const danceGroup = this.characterManager.getDanceGroup(character);
    if (state === EXPERIENCE_STATES.ECHO_ORBIT) {
      if (danceGroup) {
        if (this.characterDialogueTimer !== null) window.clearTimeout(this.characterDialogueTimer);
        this.characterDialogueTimer = null;
        this.setWorldHoverTarget(null);
        this.characterManager.setFocused(null);
        this.characterManager.viewDanceGroup(danceGroup);
        this.cameraController.focusDanceGroup(danceGroup, character);
        this.queueDanceNarration(danceGroup);
        return;
      }
      console.info(`[Experience] focus character: ${character.id}`);
      this.setWorldHoverTarget(null);
      this.characterManager.setFocused(character);
      this.cameraController.focusCharacter(character);
      this.showCharacterDialogue(character);
      return;
    }
    if (state === EXPERIENCE_STATES.GROUP_DANCE_FOCUS) {
      const previousGroup = this.cameraController.danceGroup;
      if (previousGroup?.members.includes(character)) {
        this.returnFromDanceGroup();
      } else {
        this.characterManager.releaseDanceGroup(previousGroup);
        if (danceGroup) {
          this.characterManager.viewDanceGroup(danceGroup);
          this.cameraController.focusDanceGroup(danceGroup, character);
          this.queueDanceNarration(danceGroup);
        } else {
          this.cancelDanceNarration();
          this.caption.clearOverride();
          this.characterManager.setFocused(character);
          this.cameraController.focusCharacter(character);
          this.showCharacterDialogue(character);
        }
      }
      return;
    }
    if (state !== EXPERIENCE_STATES.CHARACTER_FOCUS) return;
    if (this.cameraController.focused === character) {
      console.info(`[Experience] return from character: ${character.id}`);
      if (this.characterDialogueTimer !== null) window.clearTimeout(this.characterDialogueTimer);
      this.characterDialogueTimer = null;
      this.caption.clearOverride();
      this.characterManager.setFocused(null);
      this.cameraController.returnToEcho();
    } else {
      console.info(`[Experience] switch character: ${this.cameraController.focused.id} -> ${character.id}`);
      this.characterManager.setFocused(character);
      this.cameraController.switchCharacter(character);
      this.showCharacterDialogue(character);
    }
  }

  returnFromDanceGroup() {
    this.characterManager.releaseDanceGroup(this.cameraController.danceGroup);
    this.setWorldHoverTarget(null);
    this.cancelDanceNarration();
    this.caption.clearOverride();
    this.cameraController.returnToEcho();
  }

  handleInteractiveObjectPick(region) {
    this.analytics?.event('click', `object:${region?.name ?? 'unknown'}`);
    if (this.southAfricaTopos.active) return;
    if (region.toposId) {
      if (![EXPERIENCE_STATES.ECHO_ORBIT, EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS].includes(this.cameraController.state)) return;
      this.onWorldClick();
      this.setWorldHoverTarget(null);
      this.worldInteraction.cancel();
      this.cuePlayer.stopHover();
      this.cuePlayer.stop();
      this.characterManager.setFocused(null);
      this.southAfricaTopos.open(region);
      return;
    }
    const dataCenterArchiveInteraction = region.name === 'Data Center';
    this.onWorldClick();
    this.setWorldHoverTarget(null);
    this.cancelKobeDefaultNarration({ stopAudio: true });
    if (this.currentWorld === 'kobe' && region.cameraMode === 'kobe-tunnel') {
      this.caption.clearOverride();
      if (this.world.startTunnelPanic?.()) {
        this.playKobeTunnelNarration();
        const sampleQa = import.meta.env.DEV
          && new URLSearchParams(window.location.search).get('kobePhotoGustQa') === '1';
        void this.kobePhotoGust.prepare(this.face.session?.frame, this.currentArchiveId, {
          samples: sampleQa ? [1, 2, 3].map((id) =>
            `/artifacts/debug/semantic/character_sa0${id}/front.png`) : [],
        });
      }
      return;
    }
    this.cancelKobeTunnelNarration({ clearCaption: true });
    this.world?.setForestFocused?.(region.name === 'Forest');
    if (region.name !== 'Data Center') {
      this.pendingDataCenterArchiveRegion = null;
      this.dataCenterArchive.close();
    }
    if (this.worldInteraction.active) {
      if (this.worldInteraction.active.region === region) this.worldInteraction.openResearch();
      return;
    }
    const state = this.cameraController.state;
    if (state === EXPERIENCE_STATES.ECHO_ORBIT) {
      this.characterManager.setFocused(null);
      this.caption.hideOverride();
      if (region.name === 'Money') {
        region.interestCenter = this.characterManager.startMoneyInterest(region.center);
      }
      this.cameraController.focusInteractiveObject(region);
      if (dataCenterArchiveInteraction) this.pendingDataCenterArchiveRegion = region;
      else this.worldInteraction.start(region);
      return;
    }
    if (state !== EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS) return;
    if (this.cameraController.interactiveFocus === region) {
      if (dataCenterArchiveInteraction) {
        if (!this.pendingDataCenterArchiveRegion) this.pendingDataCenterArchiveRegion = region;
        return;
      }
      if (region.cameraMode === 'kobe-poster') {
        this.returnFromInteractiveObject();
        return;
      }
      return;
    }
    this.characterManager.clearMoneyInterest();
    if (region.name === 'Money') {
      region.interestCenter = this.characterManager.startMoneyInterest(region.center);
    }
    this.cameraController.focusInteractiveObject(region);
    if (dataCenterArchiveInteraction) this.pendingDataCenterArchiveRegion = region;
    else this.worldInteraction.start(region);
  }

  returnFromInteractiveObject() {
    this.southAfricaTopos.cancel();
    this.characterManager.clearMoneyInterest();
    if (this.cameraController.interactiveFocus?.name === 'Money') {
      this.cameraController.interactiveFocus.interestCenter = null;
    }
    this.pendingDataCenterArchiveRegion = null;
    this.worldInteraction.cancel();
    this.caption.clearOverride();
    if (this.dataCenterOpenTimer) window.clearTimeout(this.dataCenterOpenTimer);
    this.dataCenterOpenTimer = null;
    this.dataCenterArchive.close();
    this.world?.setForestFocused?.(false);
    this.setWorldHoverTarget(null);
    this.cameraController.returnFromInteractiveObject();
  }

  resize() {
    const width = Math.max(1, this.stage.clientWidth);
    const height = Math.max(1, this.stage.clientHeight);
    const nativePixelRatio = worldPixelRatio({
      width,
      height,
      devicePixelRatio: window.devicePixelRatio || 1,
      maxPixelRatio: this.currentWorld === 'southafrica' ? 1.1 : WORLD_CONFIG.maxPixelRatio,
      maxRenderPixels: WORLD_CONFIG.maxRenderPixels,
      native4k: this.native4k,
    });
    this.adaptiveRender.setPixelBudget(width * height * nativePixelRatio ** 2);
    const pixelRatio = nativePixelRatio * this.adaptiveRender.scale;
    // The large campus contains millimetre-separated paving layers; a portrait
    // near plane designed for face capture wastes depth precision at 100–300 m.
    this.camera.near = this.currentWorld === 'southafrica' ? .5 : .08;
    this.camera.aspect = this.photoBoothMode ? width / height : 9 / 16;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.postProcessing.setSize(width, height, pixelRatio);
    this.vertexSnap.setSize(width, height, pixelRatio);
    if (this.worldEntryDesign) {
      this.worldEntryDesign.style.transform = `scale(${width / 2160})`;
    }
    if (this.haminaEntryDesign) {
      this.haminaEntryDesign.style.transform = `scale(${width / 2160})`;
    }
    this.fitEntryWords();
  }

  updateFocusLighting(delta) {
    const state = this.cameraController.state;
    const character = this.cameraController.focused;
    const region = this.cameraController.interactiveFocus;
    const danceGroup = this.cameraController.danceGroup;
    const characterActive = Boolean(character) && [
      EXPERIENCE_STATES.CHARACTER_FOCUS,
      EXPERIENCE_STATES.CHARACTER_SWITCH,
    ].includes(state);
    const objectActive = Boolean(region)
      && state === EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS;
    const groupActive = Boolean(danceGroup)
      && state === EXPERIENCE_STATES.GROUP_DANCE_FOCUS;
    const active = characterActive || objectActive || groupActive;
    const litObjectRegion = objectActive ? region : null;
    const focusLightElapsed = region?.cameraMode === 'kobe-poster'
      ? this.cameraController.ambientElapsed
      : this.cameraController.interactiveFilm?.elapsed ?? 0;
    this.interactiveFocusLight.update(
      this.camera, litObjectRegion, delta,
      this.cameraController.target, focusLightElapsed,
    );
    this.portraitFill.color.set(groupActive ? '#f3f7ff' : '#fff4e8');
    this.portraitFill.intensity = THREE.MathUtils.damp(
      this.portraitFill.intensity,
      characterActive || groupActive ? (groupActive ? 0.16 : 1.3) : 0,
      active ? 7 : 5,
      delta,
    );
    this.danceFills.forEach((light, index) => {
      const member = groupActive ? danceGroup.members[index] : null;
      const danceFillIntensity = this.currentWorld === 'hamina' ? 0.34 : 0.42;
      light.intensity = THREE.MathUtils.damp(
        light.intensity,
        member ? danceFillIntensity : 0,
        7,
        delta,
      );
      if (!member) return;
      // A stable root-relative light anchor avoids traversing an animated
      // skeleton once per dancer per frame and keeps the portrait fill still.
      this.portraitHead.copy(member.root.position);
      this.portraitHead.y += member.height * 0.83;
      this.portraitToCamera.subVectors(this.camera.position, this.portraitHead).normalize();
      light.position.copy(this.portraitHead)
        .addScaledVector(this.portraitToCamera, member.height * 0.34)
        .addScaledVector(this.portraitUp.set(0, 1, 0), member.height * 0.05);
      // The short falloff keeps this light on the face and torso instead of
      // painting a vertical gradient across the legs in a close camera shot.
      light.distance = Math.max(1.65, member.height * 0.9);
    });
    if (!active) return;

    if (characterActive) {
      character.getHeadWorldPosition(this.portraitHead);
    } else if (groupActive) {
      this.portraitHead.copy(danceGroup.center);
      this.portraitHead.y += danceGroup.height * 0.65;
    } else {
      this.portraitHead.copy(region.center);
      this.portraitHead.y += region.size.y * 0.06;
    }
    this.portraitToCamera.subVectors(this.camera.position, this.portraitHead).normalize();
    this.portraitUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.portraitRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    if (objectActive) {
      return;
    }
    if (groupActive) {
      this.portraitFill.position.copy(this.portraitHead)
        .addScaledVector(this.portraitToCamera, Math.max(2.2, danceGroup.radius * 0.6))
        .addScaledVector(this.portraitUp, danceGroup.height * 0.45);
      this.portraitFill.distance = Math.max(4.2, danceGroup.radius * 2.2);
      return;
    }
    this.portraitFill.position.copy(this.portraitHead)
      .addScaledVector(this.portraitToCamera, character.height * 0.48)
      .addScaledVector(this.portraitUp, character.height * 0.05)
      .addScaledVector(this.portraitRight, character.height * 0.035);
    this.portraitFill.distance = Math.max(2.2, character.height * 1.55);
  }

  animate() {
    if (this.disposed) return;
    if (document.hidden) {
      this.adaptiveRender.reset();
      if (this.framePerformance) this.framePerformance.lastStart = null;
      return;
    }
    if (this.worldRenderingEnabled && !this.worldTransitioning) this.adaptiveRender.sample(performance.now());
    else this.adaptiveRender.reset();
    if (!this.framePerformance || !this.worldRenderingEnabled) {
      if (this.framePerformance) this.framePerformance.lastStart = null;
      this.renderFrame();
      return;
    }
    this.framePerformance.begin();
    try { this.renderFrame(); }
    finally {
      this.framePerformance.memoryFrames = this.echoReturn?.candidates.length ?? 0;
      this.framePerformance.end(this.currentWorld);
    }
  }

  renderFrame() {
    if (this.disposed) return;
    const qaFrameStart = this.npcWalkQaEnabled ? performance.now() : 0;
    this.timer.update();
    const delta = Math.min(this.timer.getDelta(), 0.05);
    const elapsed = this.timer.getElapsed();
    this.southAfricaTopos.update(delta);
    if (this.kobePhotoGust.armed && (this.currentWorld !== 'kobe' || this.worldTransitioning)) this.kobePhotoGust.clear();
    if (!this.worldRenderingEnabled) return;
    if (!this.explorationGuideShown && !this.worldTransitioning && this.assetsReady
      && this.cameraController.state === EXPERIENCE_STATES.ECHO_ORBIT
      && !this.stage.classList.contains('entry-overlay-active')) {
      this.explorationGuideShown = true;
      this.explorationGuide = this.caption.element.cloneNode(true);
      this.explorationGuide.removeAttribute('id');
      this.explorationGuide.className = 'echo-caption world-exploration-guide';
      this.explorationGuide.setAttribute('aria-hidden', 'false');
      this.explorationGuide.querySelector('.echo-caption-korean').textContent =
        '마우스를 통해 공간 곳곳을 탐색해보세요';
      this.explorationGuide.querySelector('.echo-caption-english').textContent = '';
      this.explorationGuide.addEventListener('animationend', () => this.explorationGuide?.remove(), { once: true });
      this.stage.append(this.explorationGuide);
    }
    if (this.photoBooth) {
      this.photoBooth.update(delta);
      if (!this.photoBooth.posePaused) this.characterManager.update(delta);
      this.world.update?.(delta, this.camera);
      this.world.updateFixtureLights?.(this.camera);
      this.atmosphere.update(delta, this.camera);
      this.weather?.update(delta, elapsed);
      this.postProcessing.render(elapsed, null, delta);
      return;
    }
    if (this.currentWorld === 'lightcable' && this.lightCableWorld) {
      this.lightCableWorld.update(delta);
      if (!this.pacificSecretShown && this.lightCableWorld.cableIntroReady) {
        this.pacificSecretShown = true;
        this.caption.showOverride(PACIFIC_CABLE_SECRET);
        this.cuePlayer.play('K15');
      }
      this.postProcessing.setPacificSubmersion(this.lightCableWorld.submersion);
      this.postProcessing.setPacificMotionBlur(this.lightCableWorld.motionBlur);
      this.updateEchoActionMenuPosition();
      this.postProcessing.render(elapsed, EXPERIENCE_STATES.ECHO_ORBIT, delta);
      return;
    }
    if (this.assetsReady) {
      this.characterManager.update(delta);
      this.framePerformance?.mark("characters");
      this.worldInteraction.update(delta);
      this.echoTravel.update(delta);
      this.world.update?.(delta, this.camera);
      if (this.currentWorld === 'kobe' && !this.worldTransitioning) {
        if (this.world.tunnelPanicElapsed >= KOBE_PHOTO_RETURN_TIME
          && this.kobePhotoGust.armed && this.kobePhotoGust.elapsed === null) {
          const source = new THREE.Vector3(this.world.echoTunnelX,
            this.world.echoAnchor.y + 1.2, 0).project(this.camera);
          this.kobePhotoGust.trigger({
            x: THREE.MathUtils.clamp(source.x * .5 + .5, .12, .88),
            y: THREE.MathUtils.clamp(.5 - source.y * .5, .15, .75),
          });
        }
        this.kobePhotoGust.update(delta);
      } else if (this.kobePhotoGust.armed) this.kobePhotoGust.clear();
      this.worldBlend?.toWorld?.update?.(delta);
      this.worldBlend?.update();
      if (this.npcWalkQaEnabled) {
        this.npcWalkQaFrames += 1;
        const now = performance.now();
        if (now - this.npcWalkQaStarted >= 1200) {
          this.npcWalkQaFps = Math.round(this.npcWalkQaFrames * 1000 / (now - this.npcWalkQaStarted));
          this.npcWalkQaFrames = 0;
          this.npcWalkQaStarted = now;
          this.updateNpcWalkQa();
        }
      }
      if (import.meta.env.DEV && this.switchQaPair) {
        const [first, second] = this.switchQaPair;
        this.switchQaSide.subVectors(first.root.position, this.camera.position);
        this.switchQaSide.y = 0;
        const qaSpacing = this.cameraController.focused ? 0.3 : 1.2;
        this.switchQaSide.cross(this.switchQaUp).normalize().multiplyScalar(qaSpacing);
        second.root.position.copy(first.root.position).add(this.switchQaSide);
        second.root.rotation.copy(first.root.rotation);
        first.hitVolume.layers.set(this.cameraController.focused ? 1 : 0);
        second.hitVolume.layers.set(0);
      }
      this.framePerformance?.mark("world");
      this.cameraController.update(delta);
      this.updateRitualSpeech();
      if (this.pendingDataCenterArchiveRegion
        && this.cameraController.state === EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS
        && this.cameraController.interactiveFocus === this.pendingDataCenterArchiveRegion
        && !this.cameraController.transition) {
        this.pendingDataCenterArchiveRegion = null;
        this.dataCenterArchive.open(this.cameraController.interactiveFocus, this.world);
      }
      if (this.pendingDanceNarrationGroup === this.cameraController.danceGroup
        && this.cameraController.state === EXPERIENCE_STATES.GROUP_DANCE_FOCUS
        && !this.cameraController.transition) this.showDanceNarration();
      if (this.cameraController.state === EXPERIENCE_STATES.GROUP_DANCE_FOCUS
        && this.cameraController.danceSequenceComplete && this.danceNarrationFinished) {
        this.returnFromDanceGroup();
      }
      this.cameraController.applyInteractiveMotion(delta);
      this.cameraController.applyCameraClearance();
      this.dataCenterArchive.update(delta);
      this.cameraController.applyInteractiveFilm(delta, this.dataCenterArchive);
      this.worldInteraction.applyCoolerCameraMotion(this.cameraController.target);
      if (!this.worldBlend) this.world.updateFixtureLights?.(this.camera);
      if (import.meta.env.DEV) this.applyLayoutQa?.();
      this.updateEchoActionMenuPosition();
      this.updateFocusLighting(delta);
      this.atmosphere.update(delta, this.camera);
      this.weather?.update(delta, elapsed);
      this.caption.update({ suppressDefault: this.worldTransitioning });
      if (import.meta.env.DEV && this.qaMetricsEnabled && elapsed - this.lastQaMetricsAt >= 0.5) {
        this.lastQaMetricsAt = elapsed;
        this.updateQaMetrics();
      }
    }
    if (this.cameraController.state === EXPERIENCE_STATES.WORLD_JUMP_SPLIT) {
      this.renderSplitPortraits();
      return;
    }
    this.framePerformance?.mark("camera-ui");
    const qaRenderStart = this.npcWalkQaEnabled ? performance.now() : 0;
    this.southAfricaTopos.applyCamera(delta);
    this.world?.topos?.mirror?.render(this.renderer, this.camera);
    this.postProcessing.render(elapsed, this.cameraController.state, delta, this.worldBlend);
    this.framePerformance?.mark("render-submit");
    if (this.pendingWorldJumpCapture && this.worldJumpSnapshot) {
      this.worldJumpSnapshot.width = this.canvas.width;
      this.worldJumpSnapshot.height = this.canvas.height;
      this.worldJumpSnapshot.getContext('2d').drawImage(this.canvas, 0, 0);
      this.worldJumpOverlay.classList.add('visible', 'snapshot-active');
      this.worldJumpOverlay.classList.remove('dissolve-active');
      this.worldJumpOverlay.setAttribute('aria-hidden', 'false');
      const resolve = this.pendingWorldJumpCapture;
      this.pendingWorldJumpCapture = null;
      resolve();
    }
    if (this.npcWalkQaEnabled) {
      this.npcWalkQaDrawCalls = this.renderer.info.render.calls;
      this.renderer.info.reset();
      this.npcWalkQaUpdateMs += (qaRenderStart - qaFrameStart - this.npcWalkQaUpdateMs) * 0.05;
      this.npcWalkQaRenderMs += (performance.now() - qaRenderStart - this.npcWalkQaRenderMs) * 0.05;
    }
    if (!this.worldTransitioning && this.assetsReady) {
      this.echoReturn.recordFrame(this.camera, this.cameraController,
        this.characterManager.entities, this.currentWorld);
      const focusedObject = this.cameraController.interactiveFocus;
      if (this.cameraController.state === EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS
        && !this.cameraController.transition) {
        if (focusedObject?.name === 'Billboard'
          && this.cameraController.interactiveFilm?.elapsed > 0.55) {
          this.echoReturn.recordFeaturedScene(this.currentWorld, 'billboard');
        }
        if (focusedObject?.name === 'Data Center'
          && this.dataCenterArchive.dropActive
          && this.dataCenterArchive.dropElapsed > 4.7) {
          this.echoReturn.recordFeaturedScene(this.currentWorld, 'photo-fragments');
        }
      }
    }
    this.framePerformance?.mark('capture');
  }

  updateQaMetrics() {
    const rect = this.stage.getBoundingClientRect();
    const projected = this.characterManager.entities.map((entity) => {
      const point = entity.root.position.clone();
      point.y += entity.height * 0.55;
      point.project(this.camera);
      return {
        id: entity.id,
        x: Math.round(rect.left + (point.x * 0.5 + 0.5) * rect.width),
        y: Math.round(rect.top + (-point.y * 0.5 + 0.5) * rect.height),
        depth: Number(point.z.toFixed(3)),
        visible: point.z > -1 && point.z < 1 && Math.abs(point.x) < 0.96 && Math.abs(point.y) < 0.96,
      };
    });
    this.stage.dataset.qaState = this.cameraController.state;
    this.stage.dataset.qaCharacters = JSON.stringify(projected);
    this.stage.dataset.qaSpeech = JSON.stringify(this.characterManager.entities
      .filter((entity) => entity.speechRemaining > 0 || entity.speechOpen > 0.01)
      .map((entity) => ({ id: entity.id, open: Number(entity.speechOpen.toFixed(3)) })));
    const interactiveObjects = (this.world.interactiveRegions ?? [])
      .map((region) => {
        const point = region.center.clone().project(this.camera);
        return {
          name: region.name,
          meshCount: region.meshes?.length ?? 0,
          x: Math.round(rect.left + (point.x * 0.5 + 0.5) * rect.width),
          y: Math.round(rect.top + (-point.y * 0.5 + 0.5) * rect.height),
          depth: Number(point.z.toFixed(3)),
          visible: point.z > -1 && point.z < 1 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1,
        };
      });
    this.stage.dataset.qaInteractiveObjects = JSON.stringify(interactiveObjects);
    this.stage.dataset.qaDanceGroups = JSON.stringify(this.characterManager.danceDirector.groups.map((group) => ({
      id: group.id,
      members: group.members.map((member) => member.id),
      center: group.center.toArray().map((value) => Number(value.toFixed(2))),
      radius: Number(group.radius.toFixed(2)),
      focusRadius: Number(group.focusRadius.toFixed(2)),
      remaining: Number(group.remaining.toFixed(1)),
      blockedBy: group.blockedBy ?? null,
      viewed: group.viewed,
    })));
    this.stage.dataset.qaConversations = JSON.stringify(
      this.characterManager.conversationDirector.conversations.map((conversation) => ({
        id: conversation.id,
        members: conversation.members.map((member) => member.id),
        remaining: Number(conversation.remaining.toFixed(1)),
      })),
    );
    if (LAND_WORLD_IDS.includes(this.currentWorld)) {
      const echo = this.world.echoCenter;
      const characters = this.characterManager.entities;
      this.stage.dataset.qaActivityBounds = JSON.stringify({
        echo: echo.toArray(),
        echoRadius: this.world.echoSphere.radius,
        ritualRadius: this.characterManager.ritualRadius ?? null,
        echoMin: this.world.echoBox.min.toArray(),
        echoMax: this.world.echoBox.max.toArray(),
        garageMin: this.navigation.garageBox.min.toArray(),
        garageMax: this.navigation.garageBox.max.toArray(),
        characterPositions: characters.map((entity) => [entity.id, ...entity.root.position.toArray()]),
      });
      let minimumSeparation = Infinity;
      let closest = [];
      for (let a = 0; a < characters.length; a += 1) {
        for (let b = a + 1; b < characters.length; b += 1) {
          const first = characters[a].root.position;
          const second = characters[b].root.position;
          const separation = Math.hypot(first.x - second.x, first.z - second.z);
          if (separation < minimumSeparation) {
            minimumSeparation = separation;
            closest = [characters[a].id, characters[b].id];
          }
        }
      }
      this.stage.dataset.qaCrowd = JSON.stringify({
        nearEcho: characters.filter((entity) => Math.hypot(
          entity.root.position.x - echo.x, entity.root.position.z - echo.z,
        ) < 18).length,
        maximumEchoDistance: Number(Math.max(...characters.map((entity) => Math.hypot(
          entity.root.position.x - echo.x, entity.root.position.z - echo.z,
        ))).toFixed(2)),
        walking: characters.filter((entity) => entity.behavior.state === 'walk').length,
        observingEcho: characters.filter((entity) => (
          entity.behavior.state === 'idle' && entity.behavior.lookTarget
        )).length,
        heightRange: [
          Number(Math.min(...characters.map((entity) => entity.height)).toFixed(2)),
          Number(Math.max(...characters.map((entity) => entity.height)).toFixed(2)),
        ],
        total: characters.length,
        minimumSeparation: Number(minimumSeparation.toFixed(2)),
        closest,
      });
      if (this.currentWorld === 'hamina') {
        this.stage.dataset.qaLandInstances = JSON.stringify(this.world.landInstanceSummary ?? null);
      } else delete this.stage.dataset.qaLandInstances;
    }
    this.stage.dataset.qaCamera = JSON.stringify(this.camera.position.toArray().map((value) => Number(value.toFixed(3))));
    if (this.atmosphere?.lensflare) {
      const sunPoint = this.atmosphere.lensflare.position.clone().project(this.camera);
      this.stage.dataset.qaSun = JSON.stringify({
        x: Math.round(rect.left + (sunPoint.x * 0.5 + 0.5) * rect.width),
        y: Math.round(rect.top + (-sunPoint.y * 0.5 + 0.5) * rect.height),
        depth: Number(sunPoint.z.toFixed(3)),
        visible: sunPoint.z > -1 && sunPoint.z < 1
          && Math.abs(sunPoint.x) < 1 && Math.abs(sunPoint.y) < 1,
      });
      this.stage.dataset.qaSkyTime = JSON.stringify({
        world: this.currentWorld,
        ...this.atmosphere.worldTimes?.[this.currentWorld],
      });
    }
    if (this.weather) {
      this.stage.dataset.qaWeather = JSON.stringify({
        mode: this.weather.mode,
        count: this.weather.count,
        size: this.weather.material.size,
        opacity: this.weather.material.opacity,
      });
    }
    this.stage.dataset.qaHoverZoom = this.cameraController.hoverZoom.toFixed(3);
    this.stage.dataset.qaFocusBreath = this.cameraController.focusBreath.toFixed(3);
    this.stage.dataset.qaBreathAmplitude = this.cameraController.focusBreathAmplitude.toFixed(4);
    this.stage.dataset.qaCameraMotion = this.cameraController.hoverOffset.length().toFixed(4);
    this.stage.dataset.qaFocusLight = JSON.stringify({
      intensity: Number(this.portraitFill.intensity.toFixed(3)),
      distance: Number(this.portraitFill.distance.toFixed(3)),
      position: this.portraitFill.position.toArray().map((value) => Number(value.toFixed(3))),
      danceIntensities: this.danceFills.map((light) => Number(light.intensity.toFixed(3))),
      danceDistances: this.danceFills.map((light) => Number(light.distance.toFixed(3))),
      objectIntensity: Number(this.interactiveFocusLight.light.intensity.toFixed(3)),
      objectAngle: Number(this.interactiveFocusLight.light.angle.toFixed(3)),
      objectPosition: this.interactiveFocusLight.light.position.toArray().map((value) => Number(value.toFixed(3))),
    });
    this.stage.dataset.qaOrbit = JSON.stringify({
      angle: Number(this.cameraController.angle.toFixed(3)),
      farRadius: Number(this.cameraController.farRadius.toFixed(3)),
      nearRadius: Number(this.cameraController.nearRadius.toFixed(3)),
      nearHeight: Number(this.cameraController.nearHeight.toFixed(3)),
      relativeNearHeight: Number((this.cameraController.nearHeight
        - this.cameraController.echoCenter.y).toFixed(3)),
      echoCenter: this.cameraController.echoCenter.toArray().map((value) => Number(value.toFixed(3))),
    });
  }

  updateNpcWalkQa() {
    const npcsVisible = !NPC_HIDDEN_WORLD_IDS.includes(this.currentWorld);
    const npcs = npcsVisible
      ? this.characterManager.entities.filter((entity) => entity.nevadaNpc) : [];
    const warnings = [];
    if (this.currentWorld === 'nevada' && npcs.length !== 15) warnings.push(`Expected 15 Nevada NPCs; found ${npcs.length}`);
    if (this.currentWorld === 'hamina' && npcs.length !== 15) warnings.push(`Expected 15 Hamina visitors; found ${npcs.length}`);
    if (this.currentWorld === 'southafrica' && npcs.length !== 10) warnings.push(`Expected 10 South Africa visitors; found ${npcs.length}`);
    const rows = npcs.map((entity) => {
      const { x, y, z } = entity.root.position;
      if (!this.navigation.worldBounds.containsPoint(entity.root.position)) warnings.push(`${entity.id}: out of bounds`);
      const ground = this.navigation.sampleHeight(x, z);
      if (ground === null || Math.abs(y - ground) > 0.25) warnings.push(`${entity.id}: ground offset`);
      const state = entity.danceGroup ? 'dance' : entity.conversation ? 'talk' : entity.behavior.state;
      const clip = entity.animator.current?.getClip()?.name ?? 'none';
      return `${entity.id} ${state.padEnd(4)} ${clip}  (${x.toFixed(1)}, ${z.toFixed(1)})`;
    });
    this.npcWalkQaOverlay.textContent = [
      `WORLD PERFORMANCE QA · ${this.currentWorld}`,
      `Visible NPCs ${npcs.length} · Loaded ${this.characterManager.entities.length} · FPS ${this.npcWalkQaFps}`,
      `Render ${this.canvas.width} × ${this.canvas.height} · ${this.native4k ? 'native 4K' : 'balanced'}`,
      `Draw calls ${this.npcWalkQaDrawCalls} · Textures ${this.renderer.info.memory.textures}`,
      `CPU update ${this.npcWalkQaUpdateMs.toFixed(1)} ms · render submit ${this.npcWalkQaRenderMs.toFixed(1)} ms`,
      ...rows,
      `Warnings: ${warnings.length ? warnings.join('; ') : 'none'}`,
    ].join('\n');
    this.stage.dataset.nevadaNpcWalkQa = JSON.stringify({
      world: this.currentWorld,
      count: npcs.length,
      total: this.characterManager.entities.length,
      fps: this.npcWalkQaFps,
      drawCalls: this.npcWalkQaDrawCalls,
      textures: this.renderer.info.memory.textures,
      grassInstances: this.world.grass?.group?.children.reduce((sum, mesh) => sum + mesh.count, 0) ?? 0,
      npcs: npcs.map((entity) => ({
        id: entity.id,
        state: entity.danceGroup ? 'dance' : entity.conversation ? 'talk' : entity.behavior.state,
        animation: entity.animator.current?.getClip()?.name ?? null,
        position: entity.root.position.toArray(),
      })),
      warnings,
    });
  }

  dispose() {
    this.southAfricaTopos.dispose();
    if (this.disposed) return;
    this.disposed = true;
    this.photoBooth?.dispose();
    this.kobePhotoGust.dispose();
    if (this.faceQaFocusTimer) window.clearTimeout(this.faceQaFocusTimer);
    if (this.entryCaptionResumeTimer) window.clearTimeout(this.entryCaptionResumeTimer);
    if (this.haminaEntryOverlayHoldTimer) window.clearTimeout(this.haminaEntryOverlayHoldTimer);
    if (this.haminaPreloadTimer) window.clearTimeout(this.haminaPreloadTimer);
    this.cancelKobeDefaultNarration({ stopAudio: true });
    this.cancelKobeTunnelNarration({ clearCaption: true });
    this.cancelDanceNarration();
    this.setKobeConveyorAudioActive(false);
    this.kobeConveyorAudio.removeAttribute('src');
    this.kobeConveyorAudio.load();
    this.kobeArrivalCurtain.remove();
    this.pacificSplashAudio.pause();
    this.pacificSplashAudio.removeAttribute('src');
    this.pacificSplashAudio.load();
    this.cuePlayer.dispose();
    if (this.characterDialogueTimer !== null) window.clearTimeout(this.characterDialogueTimer);
    this.cancelEchoMenuHide();
    if (this.dataCenterOpenTimer) window.clearTimeout(this.dataCenterOpenTimer);
    this.dataCenterOpenTimer = null;
    this.clearInteractiveHoverMaterials();
    this.faceQaBadge?.remove();
    this.worldInteraction.dispose();
    this.echoReturn?.dispose();
    this.worldBlend?.cancel();
    this.echoTravel.dispose();
    this.lightCableNarrationTimers.forEach((timer) => window.clearTimeout(timer));
    this.lightCableWorld?.dispose();
    this.npcWalkQaOverlay?.remove();
    this.echoNextButton.removeEventListener('click', this.handleEchoNext);
    this.echoExitButton.removeEventListener('click', this.handleEchoExit);
    this.echoNextButton.removeEventListener('pointerenter', this.handleEchoMenuHover);
    this.echoExitButton.removeEventListener('pointerenter', this.handleEchoMenuHover);
    this.echoActionMenu.remove();
    this.closePacificParticlePhoto();
    this.pacificPhotoViewer.remove();
    window.removeEventListener('keydown', this.onPacificPhotoEscape);
    this.dataCenterArchive.dispose();
    this.renderer.setAnimationLoop(null);
    this.resizeObserver?.disconnect();
    document.documentElement.removeEventListener('echo:typography-change', this.typographyChanged);
    this.canvas.removeEventListener('dblclick', this.handleWorldDoubleClick);
    this.canvas.removeEventListener('pointerleave', this.handleCanvasPointerLeave);
    this.pointerController?.dispose();
    this.explorationGuide?.remove();
    this.cursor?.dispose();
    this.ui.dispose();
    this.face.dispose();
    this.characterManager.dispose();
    this.atmosphere?.dispose();
    this.weather?.dispose();
    this.world.dispose();
    this.portraitFill.removeFromParent();
    this.interactiveFocusLight.dispose();
    this.danceFills.forEach((light) => light.removeFromParent());
    this.postProcessing.dispose();
    this.renderer.dispose();
  }
}
