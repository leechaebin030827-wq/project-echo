import { VisitorAnalytics } from './analytics/VisitorAnalytics.js';
import './style.css';
import './intro/intro.css';
import './interaction/nevada-interactions.css';
import './typography/typography.css';
import './visual/filters.css';
import './world/kobe/kobe-photo-gust.css';
import { installProjectFilters, mountProjectFilters } from './visual/filters.js';
import { installDifferenceText } from './visual/differenceText.js';
import { installTypography } from './typography/settings.js';

installTypography();
installProjectFilters();
import { ExperienceController } from './app/ExperienceController.js';
import { IntroExperience } from './intro/IntroExperience.js';
import { AudioController } from './intro/AudioController.js';
import { CAPTIONS, IntroState } from './intro/config.js';
import { VintageFilmOverlay } from './ui/VintageFilmOverlay.js';
import { CrtTextureOverlay } from './ui/CrtTextureOverlay.js';
import { WorldUiAudio } from './audio/WorldUiAudio.js';
import { readExhibitionSession, SESSION_ARCHIVE_DAY, startExhibitionDayAfterSaving } from './face/ExhibitionArchiveDay.js';
import { DeveloperTools } from './ui/DeveloperTools.js';
import { waitForArchiveWrites } from './face/VisitorPhotoArchive.js';
import { installArchiveControl, flushExhibitionTabs } from './face/ArchiveControl.js';
import { IdleCoverReturn } from './app/IdleCoverReturn.js';

const params = new URLSearchParams(window.location.search);
if (params.get('typographyBackground') === '1') {
  document.body.classList.add('typography-background');
}
// A clear in the manager tab reloads the exhibition so no decoded image,
// face texture, or scattered-photo mesh remains visible in memory.
let photoClearReloading = false;
window.addEventListener('echo:visitor-photos-cleared', () => {
  if (photoClearReloading) return;
  photoClearReloading = true;
  window.location.reload();
});
const photoBoothMode = params.get('photoBooth') === '1';
if (photoBoothMode) document.body.classList.add('photo-booth-mode');
const stage = document.querySelector('#stage');
mountProjectFilters(stage);
installDifferenceText(stage);
const vintageFilmOverlay = new VintageFilmOverlay(stage);
const crtTextureOverlay = new CrtTextureOverlay(stage);
if (import.meta.env.DEV && params.get('npcFaceQa') === 'N01') {
  import('./qa/N01FaceQa.js').then(({ startN01FaceQa }) => startN01FaceQa()).catch((error) => {
    console.error('[N01 Face QA] initialization failed', error);
    document.body.textContent = `N01 QA를 시작할 수 없습니다: ${error.message}`;
  });
} else if (import.meta.env.DEV && ['nevada', 'southafrica'].includes(params.get('npcBatchQa'))) {
  import('./qa/NevadaBatchFaceQa.js').then(({ startNevadaBatchFaceQa }) => startNevadaBatchFaceQa(params.get('npcBatchQa'))).catch((error) => {
    console.error('[Nevada Batch Face QA] initialization failed', error);
    document.body.textContent = `Nevada Batch QA를 시작할 수 없습니다: ${error.message}`;
  });
} else {
const experience = new ExperienceController(document.querySelector('#stage'));
const analytics = new VisitorAnalytics({ day: SESSION_ARCHIVE_DAY,
  enabled: !photoBoothMode && ![...params.keys()].some(key => /qa|preview|typographyBackground|worldOrder|devWorld/i.test(key)),
});
experience.analytics = analytics;
document.addEventListener('click', event => {
  const button = event.target.closest?.('button');
  if (button?.closest('#stage, #intro-root') && !button.closest('.developer-shortcut-panel, .developer-tools')) {
    analytics.event('click', `ui:${button.id || button.classList[0] || 'button'}`);
  }
}, { passive: true });

const flushCurrentArchive = async () => {
  await experience.dataCenterArchive?.restorePromise;
  experience.dataCenterArchive?.close();
  await experience.dataCenterArchive?.restorePromise;
  await experience.dataCenterArchive?.saveSettledCards();
  await experience.dataCenterArchive?.saveQueue;
  if (experience.dataCenterArchive?.saveError) throw experience.dataCenterArchive.saveError;
  await waitForArchiveWrites();
};
const removeArchiveControl = installArchiveControl(flushCurrentArchive);
// Operator starts a day from the offline desk. Flush the old page's saves
// before reloading; midnight alone never switches the archive.
let dayReloading = false;
let dayReloadError = null;
const checkArchiveDay = async () => {
  if (readExhibitionSession().activeDay === SESSION_ARCHIVE_DAY || dayReloading) return;
  dayReloading = true;
  try {
    await flushCurrentArchive();
    analytics.end('operator_day_change');
    analytics.beacon();
    dayReloadError = null;
    window.location.assign(window.location.pathname);
  } catch (error) {
    dayReloadError = error; dayReloading = false;
  }
};
const archiveDayTimer = window.setInterval(() => void checkArchiveDay(), 1000);
window.addEventListener('focus', checkArchiveDay);
document.addEventListener('visibilitychange', checkArchiveDay);
window.addEventListener('pagehide', () => {
  removeArchiveControl();
  clearInterval(archiveDayTimer);
  window.removeEventListener('focus', checkArchiveDay);
  document.removeEventListener('visibilitychange', checkArchiveDay);
}, { once: true });
if (params.get('typographyBackground') === '1') {
  let previewPaused = false;
  let previewMotionFrame = 0;
  window.addEventListener('message', async event => {
    if (event.origin !== window.location.origin || event.source !== window.parent || event.data?.type !== 'echo:preview-motion') return;
    previewPaused = Boolean(event.data.paused);
    cancelAnimationFrame(previewMotionFrame);
    await experience.readyPromise;
    if (!previewPaused) { experience.renderer.setAnimationLoop(experience.animate); return; }
    const desiredWorld = params.has('lightCableQa') ? 'lightcable' : experience.worldOrder[0];
    const freezeWhenReady = () => {
      if (!previewPaused || experience.disposed) return;
      if (stage.dataset.world !== desiredWorld || !stage.classList.contains('world-visible')) {
        previewMotionFrame = requestAnimationFrame(freezeWhenReady); return;
      }
      experience.animate(); experience.renderer.setAnimationLoop(null);
    };
    freezeWhenReady();
  });
  window.addEventListener('pagehide', () => cancelAnimationFrame(previewMotionFrame), { once: true });
}
const worldQa = photoBoothMode || params.get('typographyBackground') === '1' || (import.meta.env.DEV && (params.has('worldQa') || params.has('orbitQa')
  || params.get('nevadaNpcWalkQa') === '1' || params.get('nevadaInteractionQa') === '1'
  || params.get('moneyQa') === '1' || params.get('dataCenterQa') === '1'
  || params.has('lightCableQa')));
const introHandoffQa = import.meta.env.DEV && params.has('introHandoffQa');
const narration2Qa = import.meta.env.DEV && params.has('narration2Qa');
const introRoot = document.querySelector('#intro-root');

experience.initialize({ introMode: !worldQa }).catch((error) => {
  console.error('[ECHO] initialization failed', error);
  const status = document.querySelector('#face-status');
  if (status) status.textContent = '경험을 시작할 수 없습니다. 페이지를 새로고침해 주세요.';
  if (worldQa) {
    const output = document.createElement('pre');
    output.className = 'developer-error-output';
    output.textContent = `WORLD QA ERROR\n${error.stack ?? error.message}`;
    document.querySelector('#stage')?.append(output);
  }
});

let intro = null;
let worldAudio = null;
const worldUiAudio = new WorldUiAudio();
experience.onWorldHover = () => worldUiAudio.playHover();
experience.onWorldClick = () => worldUiAudio.playClick();
experience.onPacificCreatureAudioChange = (active) => worldAudio?.setUnderwaterMusic(active);
let developerShortcutRunning = false;
let developerTools = null;
const isEditableShortcutTarget = (target) => target instanceof HTMLInputElement
  || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target?.isContentEditable;
const showDeveloperShortcutPanel = visible => developerTools?.setOpen(visible);

const leaveIntroForOperator = () => {
  if (!intro) return;
  intro.controller.audio.handoffToWorld();
  intro.destroy({ preserveMusic: true }); intro = null;
};
const openDeveloperPreset = async preset => {
  if (experience.worldTransitioning) throw new Error('월드 이동이 끝난 뒤 다시 선택해 주세요.');
  await experience.readyPromise;
  leaveIntroForOperator();
  if (!experience.worldRenderingEnabled) {
    await experience.enterWorldFromIntro({ applyFace: !!experience.face.session });
    experience.ui.layer.hidden = true;
  }
  const destination = preset.world === 'pacific' ? 'lightcable' : preset.world;
  if (destination !== experience.currentWorld) {
    experience.worldOrder[experience.visitIndex + 1] = destination;
    if (destination === 'lightcable') await experience.startLightCableJourney({ qa: true });
    else if (experience.currentWorld === 'lightcable') await experience.leaveLightCableForLand(destination);
    else await experience.startWorldJump(destination);
  }
  if (destination !== 'lightcable') {
    experience.returnFromInteractiveObject();
    experience.cameraController.startEchoOrbit();
    const objectName = preset.params?.dataCenterQa ? 'Data Center' : preset.params?.moneyQa ? 'Money' : null;
    if (objectName) {
      const region = experience.world.interactiveRegions.find(item => item.name === objectName);
      if (region) experience.handleInteractiveObjectPick(region);
    }
    if (preset.params?.focusQa) {
      const character = experience.characterManager.entities.find(item => item.id === preset.params.focusQa)
        ?? experience.characterManager.entities[0];
      if (character) experience.handleCharacterPick(character);
    }
  }
};
const captureDeveloperPhoto = async () => {
  if (developerShortcutRunning || experience.developerCaptureActive) return;
  developerShortcutRunning = true;
  try {
    leaveIntroForOperator();
    await experience.startDeveloperPhotoRoute(() => {});
    showDeveloperShortcutPanel(false);
  } finally { developerShortcutRunning = false; }
};
const restartExhibition = async day => {
  if (experience.face.busy || experience.worldTransitioning) throw new Error('현재 촬영 또는 월드 이동이 끝난 뒤 다시 시도해 주세요.');
  const flush = async () => { await flushExhibitionTabs(); await flushCurrentArchive(); };
  if (day) await startExhibitionDayAfterSaving(day, flush);
  else await flush();
  dayReloading = true;
  // Remove all QA flags, and pin the new page's asynchronous writes to this day.
  window.location.assign(window.location.pathname);
};
const runDeveloperAction = async (action, objectName) => {
  if (action === 'capture') return captureDeveloperPhoto();
  if (action === 'restart') return restartExhibition();
  if (action === 'sound') { restoreWorldMusicOnGesture(); return; }
  if (experience.worldTransitioning) throw new Error('월드 이동이 끝난 뒤 다시 시도해 주세요.');
  if (action === 'orbit') return openDeveloperPreset({ world: experience.currentWorld === 'lightcable' ? 'nevada' : experience.currentWorld });
  if (!experience.worldRenderingEnabled) throw new Error('먼저 월드를 선택해 주세요.');
  if (action === 'next') return experience.startNextWorld();
  if (action === 'object' || action === 'focus') {
    const region = experience.world.interactiveRegions?.find(item => item.name === objectName);
    if (action === 'object' && !region) throw new Error('현재 월드의 오브제를 선택해 주세요.');
    if (experience.currentWorld === 'lightcable') throw new Error('육지 월드에서 사용할 수 있습니다.');
    experience.returnFromInteractiveObject();
    experience.cameraController.startEchoOrbit();
    if (action === 'object') experience.handleInteractiveObjectPick(region);
    else {
      experience.characterManager.releaseEchoRitual();
      const character = experience.characterManager.entities.find(item => item.id === 'A01')
        ?? experience.characterManager.entities[0];
      if (character) experience.handleCharacterPick(character);
    }
  }
};
let developerAudioButton = null;
const restoreWorldMusicOnGesture = () => {
  if (!experience.worldRenderingEnabled || (intro && !intro.destroyed)) return;
  worldAudio?.underwaterAudio?.context.resume().catch(() => {});
  experience.cuePlayer.resumeBlocked();
  experience.resumeKobeConveyorAudio();
  if (worldAudio?.audio.defaultBgm.paused) {
    worldAudio.handoffToWorld().then(started => {
      stage.dataset.worldAudio = started ? 'playing' : 'blocked';
      if (developerAudioButton) developerAudioButton.hidden = started;
    });
  }
};
window.addEventListener('pointerdown', restoreWorldMusicOnGesture, { passive: true });
window.addEventListener('keydown', restoreWorldMusicOnGesture);
if (worldQa) {
  introRoot.hidden = true;
  // Direct DEV routes skip IntroExperience, but must keep the same audio owner.
  if (params.get('typographyBackground') !== '1' && !photoBoothMode) {
    worldAudio = new AudioController();
    developerAudioButton = document.createElement('button');
    developerAudioButton.type = 'button';
    developerAudioButton.className = 'developer-audio-start';
    developerAudioButton.textContent = '소리 켜기';
    developerAudioButton.hidden = true;
    developerAudioButton.addEventListener('click', () => {
      restoreWorldMusicOnGesture();
      worldUiAudio.playClick();
    });
    stage.append(developerAudioButton);
    experience.readyPromise.then(() => {
      if (experience.disposed) return;
      worldAudio.handoffToWorld().then(started => {
        stage.dataset.worldAudio = started ? 'playing' : 'blocked';
        developerAudioButton.hidden = started;
      });
    });
  }
} else {
  intro = new IntroExperience(introRoot, {
    onStageChange: state => {
      if (state === IntroState.INTRO_START) analytics.start();
      analytics.event('stage', state);
    },
    onCapture: (frame) => experience.processIntroCapture(frame),
    onReject: () => experience.clearIntroCapture(),
    onLoading: async (controller) => {
      await experience.enterWorldFromIntro({ applyFace: !introHandoffQa });
      await new Promise((resolve) => window.setTimeout(resolve, 650));
      controller.complete();
    },
    onComplete: () => {
      analytics.enterWorld(experience.currentWorld);
      experience.showWorldEntryOverlay();
      experience.playFirstEntryOnce();
    },
  });
  worldAudio = intro.controller.audio;

  if (introHandoffQa) {
    window.setTimeout(() => intro?.controller.transition(IntroState.LOADING), 120);
  }
  if (narration2Qa) {
    window.setTimeout(() => {
      if (!intro) return;
      introRoot.querySelector('.audio-start-prompt')?.remove();
      intro.controller.view.opening.classList.add('is-hidden');
      intro.controller.transition(IntroState.NARRATION_2);
      intro.controller.view.visualLayer.startNarration2(intro.controller.audio.narration2);
      intro.controller.captions.start(intro.controller.audio.narration2, CAPTIONS.narration2);
    }, 120);
  }
}

experience.onReturnTypingStart = () => worldAudio?.playTyping();
experience.onReturnTypingEnd = () => worldAudio?.stopTyping();

const idleCoverReturn = !worldQa && !introHandoffQa && !narration2Qa ? new IdleCoverReturn({
  isAtCover: () => !!intro && !intro.destroyed && intro.controller.state === IntroState.OPENING_IMAGE,
  canReturn: () => !dayReloading && !photoClearReloading && !experience.face.busy
    && !experience.worldTransitioning && !developerShortcutRunning && intro?.controller.state !== IntroState.LOADING,
  onIdle: async stillIdle => {
    await flushCurrentArchive();
    if (!stillIdle()) return;
    analytics.end('idle_timeout');
    analytics.beacon();
    dayReloading = true;
    // Reload only the visitor experience. The selected exhibition day and all
    // committed captures/layouts remain intact; the initial view is the cover.
    window.location.assign(window.location.pathname);
  },
  onError: error => { dayReloadError = error; console.warn('[Idle return] archive save failed', error); },
}) : null;

const handleDeveloperWorldShortcut = async (event) => {
  if (event.repeat
    || event.metaKey
    || event.ctrlKey
    || event.altKey
    || isEditableShortcutTarget(event.target)) return;

  if (event.code === 'Backquote') {
    event.preventDefault();
    showDeveloperShortcutPanel(!developerTools?.opened);
    return;
  }
  if (event.code === 'Escape' && developerTools?.opened) {
    showDeveloperShortcutPanel(false);
    return;
  }

  if (!import.meta.env.DEV) return;

  const preset = {
    Digit1: { world: 'nevada', params: { orbitQa: '1' } },
    Digit2: { world: 'hamina', params: { orbitQa: '1' } },
    Digit3: { world: 'pacific', params: { lightCableQa: '1' } },
    Digit4: { world: 'kobe', params: { orbitQa: '1' } },
    Digit5: { world: 'southafrica', params: { orbitQa: '1' } },
    KeyO: {
      world: ['nevada', 'hamina', 'kobe', 'southafrica'].includes(experience.currentWorld)
        ? experience.currentWorld : 'nevada',
      params: { orbitQa: '1' },
    },
    KeyD: { world: experience.currentWorld === 'hamina' ? 'hamina' : 'nevada', params: { dataCenterQa: '1' } },
    KeyM: { world: 'nevada', params: { moneyQa: '1' } },
    KeyF: { world: 'nevada', params: { orbitQa: '1', focusQa: 'A01' } },
  }[event.code];
  if (preset) {
    event.preventDefault();
    await developerTools.run(() => openDeveloperPreset(preset), '장면을 준비하고 있습니다…');
    return;
  }

  if (event.code === 'KeyJ' && experience.worldRenderingEnabled) {
    event.preventDefault();
    if (!experience.worldTransitioning) void experience.startNextWorld();
    return;
  }

  if (event.code !== 'Quote'
    || event.shiftKey
    || developerShortcutRunning
    || experience.developerCaptureActive) return;

  event.preventDefault();
  await developerTools.run(captureDeveloperPhoto, '테스트 촬영을 준비하고 있습니다…');
};

if (!photoBoothMode) {
  const worldNames = { nevada: '네바다', hamina: '하미나', lightcable: '태평양', kobe: '고베', southafrica: '남아프리카' };
  const objectNames = { 'Data Center': '데이터센터', Cooler: '냉각기', Money: '돈뭉치', Billboard: '광고판', Flag: '국기',
    Forest: '숲', Ocean: '바다', Timer: '시계', Finland: '핀란드 국기', '35 KM': '거울 · 35km', 'DAY ZERO': '물 · 데이 제로',
    'CAPE DOCTOR': '바람 · 케이프 닥터', 'SOUTH AFRICA': '남아프리카 국기' };
  developerTools = new DeveloperTools({
    getRuntime: () => ({ world: experience.worldRenderingEnabled ? experience.currentWorld : null, worldLabel: experience.worldRenderingEnabled ? worldNames[experience.currentWorld] : '시작 화면',
      hasFace: !!experience.face.session, transitioning: experience.worldTransitioning || experience.face.busy,
      captureActive: experience.developerCaptureActive,
      saveError: dayReloadError ?? experience.dataCenterArchive?.saveError,
      objects: experience.worldRenderingEnabled ? [...new Map((experience.world?.interactiveRegions ?? [])
        .map(region => [region.name, { name: region.name, label: objectNames[region.name] ?? region.name }])).values()] : [],
    }),
    onStartDay: restartExhibition, onWorld: world => openDeveloperPreset({ world }),
    onAction: runDeveloperAction,
    onFlush: async () => { await flushExhibitionTabs(); await flushCurrentArchive(); },
  });
  window.addEventListener('keydown', handleDeveloperWorldShortcut);
}

window.addEventListener('pagehide', () => {
  window.removeEventListener('keydown', handleDeveloperWorldShortcut);
  idleCoverReturn?.dispose();
  developerTools?.dispose();
  window.removeEventListener('pointerdown', restoreWorldMusicOnGesture);
  window.removeEventListener('keydown', restoreWorldMusicOnGesture);
  if (worldQa) worldAudio?.destroy();
  intro?.destroy();
  experience.dispose();
  crtTextureOverlay.dispose();
  vintageFilmOverlay.dispose();
}, { once: true });
}
