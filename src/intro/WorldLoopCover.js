import * as THREE from 'three';
import { NevadaWorld } from '../world/nevada/NevadaWorld.js';
import { HaminaWorld } from '../world/hamina/HaminaWorld.js';
import { LightCableWorld } from '../world/pacific/LightCableWorld.js';
import { KobeWorld } from '../world/kobe/KobeWorld.js';
import { SouthAfricaWorld } from '../world/southafrica/SouthAfricaWorld.js';
import { Atmosphere } from '../world/shared/Atmosphere.js';
import { PostProcessing } from '../world/shared/PostProcessing.js';
import { nativeRenderQuality, worldPixelRatio } from '../app/RenderResolution.js';
import { AdaptiveRenderScale, adaptiveRenderEnabled } from '../performance/AdaptiveRenderScale.js';
import { INTRO_WORLDS } from './WorldLoopShots.js';

const SHOT_SECONDS = 2.5;
const WORLD_TYPES = { nevada: NevadaWorld, hamina: HaminaWorld, lightcable: LightCableWorld,
  kobe: KobeWorld, southafrica: SouthAfricaWorld };

export function createWorldLoopCover(callbacks) {
  const cover = document.createElement('section');
  cover.className = 'start-title world-loop-cover';
  cover.setAttribute('role', 'button');
  cover.setAttribute('aria-label', 'Project ECHO — 시작하기');
  cover.tabIndex = 0;
  const viewport = document.createElement('div');
  viewport.className = 'world-loop-viewport';
  const heading = document.createElement('h1');
  heading.className = 'world-loop-heading';
  heading.setAttribute('aria-label', 'PROJECT ECHO — 분산된 우리들의 현현(顯現)');
  // Preserve the original Figma vector artwork, including its per-letter difference fills.
  // The source frame is authored sideways at 1920 × 1080; rotate it as in Figma.
  const artwork = document.createElement('img');
  artwork.className = 'world-loop-artwork';
  artwork.src = '/intro/assets/cover-figma/cover-473-190.svg';
  artwork.alt = '';
  artwork.setAttribute('aria-hidden', 'true');
  heading.append(artwork);
  cover.append(viewport, heading);
  cover.addEventListener('pointerenter', callbacks.onHover);
  cover.addEventListener('pointerleave', callbacks.onLeave);
  cover.addEventListener('click', callbacks.onClick);
  cover.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    callbacks.onClick();
  });

  // All shots share one renderer and post chain. Switching the scene is a hard cut.
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  viewport.append(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(48, 2160 / 3840, .1, 3500);
  const post = new PostProcessing(renderer, new THREE.Scene(), camera);
  const shots = [];
  let active = null;
  let shotTime = 0;
  let elapsed = 0;
  let lastTime = null;
  let stopped = false;
  let destroyed = false;
  const target = new THREE.Vector3();
  const adaptive = new AdaptiveRenderScale({
    enabled: adaptiveRenderEnabled(location.search, import.meta.env.PROD && window.__ECHO_OFFLINE_TOOLS__),
    onChange: () => resize(),
  });

  function selectShot(shot) {
    active = shot;
    shotTime = 0;
    post.scene = post.renderPass.scene = shot.scene;
    post.setWorldMode(shot.id);
    cover.dataset.world = shot.id;
    cover.dataset.phase = 'playing';
    if (shot.id === 'lightcable') {
      shot.world.activate();
      // Enter the existing underwater cable journey directly, without its arrival sequence.
      shot.world.elapsed = 80;
    }
  }

  async function loadShots() {
    for (const id of INTRO_WORLDS) {
      if (destroyed) return;
      const scene = new THREE.Scene();
      const world = new WORLD_TYPES[id](scene, camera);
      let atmosphere;
      try {
        if (id === 'lightcable') {
          await world.load(shots.find(shot => shot.id === 'nevada')?.world.echo);
        } else {
          await world.load();
          world.addLighting();
          atmosphere = new Atmosphere(scene, world, id);
        }
        if (destroyed) { atmosphere?.dispose(); world.dispose(); return; }
        const focus = (world.overviewTarget ?? world.echoCenter ?? world.center ?? new THREE.Vector3()).clone();
        const radius = id === 'southafrica' ? 90 : id === 'hamina' ? 36 : 32;
        const shot = { id, scene, world, atmosphere, focus, radius };
        shots.push(shot);
        if (!active) selectShot(shot);
        cover.dataset.ready = String(shots.length === INTRO_WORLDS.length);
      } catch (error) {
        console.error(`[Cover] ${id} could not load`, error);
        atmosphere?.dispose();
        world.dispose();
        cover.dataset.loadError = id;
      }
    }
  }

  const resize = () => {
    const rect = cover.getBoundingClientRect();
    const width = Math.max(1, rect.width), height = Math.max(1, rect.height);
    const nativeRatio = worldPixelRatio({ width, height, devicePixelRatio: window.devicePixelRatio,
      native4k: nativeRenderQuality(location.search) });
    adaptive.setPixelBudget(width * height * nativeRatio ** 2);
    const ratio = nativeRatio * adaptive.scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    post.setSize(width, height, ratio);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

  };
  const observer = new ResizeObserver(resize);
  observer.observe(cover);

  renderer.setAnimationLoop(time => {
    if (stopped) return;
    if (document.hidden) { lastTime = null; adaptive.reset(); return; }
    if (active && shots.length === INTRO_WORLDS.length) adaptive.sample(time);
    else adaptive.reset();
    const wallDelta = lastTime === null ? 0 : Math.max(0, (time - lastTime) / 1000);
    const delta = Math.min(wallDelta, .1);
    lastTime = time;
    elapsed += delta;
    if (!active) return;
    shotTime += wallDelta;
    if (shotTime >= SHOT_SECONDS && shots.length > 1) {
      selectShot(shots[(shots.indexOf(active) + 1) % shots.length]);
    }
    const { world, id, focus, radius, atmosphere } = active;
    if (id === 'lightcable') {
      world.update(delta);
    } else {
      const orbit = .7 + shotTime * .065;
      camera.fov = 48;
      camera.updateProjectionMatrix();
      if (id === 'kobe') {
        camera.position.copy(world.cameraPosition).add(target.set(0, .3 + Math.sin(shotTime * .2) * .15, shotTime * .14));
        camera.lookAt(world.cameraTarget);
      } else {
        camera.position.set(focus.x + Math.cos(orbit) * radius,
          focus.y + radius * (.36 + Math.sin(shotTime * .2) * .025),
          focus.z + Math.sin(orbit) * radius);
        camera.lookAt(focus);
      }
      world.update?.(delta, camera);
      world.updateFixtureLights?.(camera);
      atmosphere.update(delta, camera);
    }
    post.render(elapsed, null, delta);
  });
  void loadShots();

  cover.coverScene = {
    stop() { stopped = true; renderer.setAnimationLoop(null); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      this.stop();
      observer.disconnect();
      for (const shot of shots) { shot.atmosphere?.dispose(); shot.world.dispose(); }
      shots.length = 0;
      post.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
  return cover;
}
