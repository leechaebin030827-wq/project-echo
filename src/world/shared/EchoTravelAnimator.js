import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ECHO_TRAVEL_RIG_URL } from '../../config.js';
import { tuneEchoMaterial } from './EchoMaterial.js';

const clamp = THREE.MathUtils.clamp;
const smooth = (value) => {
  const x = clamp(value, 0, 1);
  return x * x * (3 - 2 * x);
};
const FOLD_ANGLE = -0.42;

function preserveEchoColorInFlight(material) {
  if (!material) return;
  tuneEchoMaterial(material);
  if (!material.isMeshStandardMaterial) return;

  // The travel rig exposes its underside against a very bright sky. Applying
  // the albedo as a full emissive map washed the whole body into indistinct
  // cyan/pink bands. Keep the authored opal finish above, then softly grade
  // only downward-facing fragments to one deliberate deep-violet material.
  const previousCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    shader.vertexShader = `varying vec3 vEchoObjectNormal;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <defaultnormal_vertex>',
      `#include <defaultnormal_vertex>
      vEchoObjectNormal = normalize(objectNormal);`,
    );
    shader.fragmentShader = `varying vec3 vEchoObjectNormal;\n${shader.fragmentShader}`;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float echoUnderside = smoothstep(0.04, 0.72, -normalize(vEchoObjectNormal).y);
      float echoUnderLight = clamp(
        dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0
      );
      vec3 echoUnderbody = mix(
        vec3(0.13, 0.09, 0.30),
        vec3(0.38, 0.24, 0.56),
        smoothstep(0.08, 0.72, echoUnderLight)
      );
      vec3 echoUnderSpecular = max(outgoingLight * vec3(0.62, 0.48, 0.82), echoUnderbody);
      outgoingLight = mix(outgoingLight, echoUnderSpecular, echoUnderside * 0.86);
      #include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => `${previousCacheKey?.() ?? ''}-echo-flight-underbody-v2`;
  material.envMapIntensity = Math.max(material.envMapIntensity ?? 1, 1.12);
  material.needsUpdate = true;
}

export function getEchoLaunchPose(progress, height) {
  return {
    lift: height * smooth((progress - 0.08) / 0.92),
    crouch: 1 - smooth(progress / 0.25),
    tuck: smooth((progress - 0.28) / 0.72),
    groundContact: 1 - smooth((progress - 0.1) / 0.18),
  };
}

// The world GLBs contain static ECHO meshes. The intro asset is the matching
// skinned geometry with four articulated legs, used only during travel.
export class EchoTravelAnimator {
  constructor(scene, stage) {
    this.scene = scene;
    this.stage = stage;
    this.actor = null;
    this.source = null;
    this.phase = 'idle';
    this.elapsed = 0;
    this.duration = 1;
    this.lift = 0;
    this.tuck = 0;
    this.spin = 0;
    this.yaw = new THREE.Quaternion();
    this.knee = new THREE.Vector3();
    this.legDirection = new THREE.Vector3();
    this.groundFootPosition = new THREE.Vector3();
    this.deltaQ = new THREE.Quaternion();
    this.desiredQ = new THREE.Quaternion();
    this.parentQ = new THREE.Quaternion();
  }

  preload() {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(ECHO_TRAVEL_RIG_URL)
      .then(({ scene }) => {
        this.actor = scene;
        this.actor.name = 'ECHO_TravelRig';
        this.actor.visible = false;
        this.mesh = scene.getObjectByName('ECHO_Mesh');
        this.body = scene.getObjectByName('Body');
        if (!this.mesh?.isSkinnedMesh || !this.body?.isBone) {
          throw new Error('ECHO travel rig is missing its skinned mesh or Body bone.');
        }
        this.rigMaterial = this.mesh.material;
        for (const material of (Array.isArray(this.rigMaterial) ? this.rigMaterial : [this.rigMaterial])) {
          tuneEchoMaterial(material);
        }
        this.mesh.frustumCulled = false;
        this.bodyRest = this.body.position.clone();
        this.legs = Array.from({ length: 4 }, (_, index) => {
          const id = String(index + 1).padStart(2, '0');
          const upper = scene.getObjectByName(`Leg_${id}_Upper`);
          const lower = scene.getObjectByName(`Leg_${id}_Lower`);
          const foot = scene.getObjectByName(`Leg_${id}_Foot`);
          if (!upper?.isBone || !lower?.isBone || !foot?.isBone) {
            throw new Error(`ECHO travel rig is missing leg ${id}.`);
          }
          return {
            upper, lower, foot,
            upperRest: upper.quaternion.clone(),
            lowerRest: lower.quaternion.clone(),
            footRest: foot.quaternion.clone(),
            upperScale: upper.scale.clone(),
            lowerScale: lower.scale.clone(),
            footScale: foot.scale.clone(),
            lowerFoldedQ: new THREE.Quaternion(),
            targetQ: new THREE.Quaternion(),
          };
        });
        this.scene.add(this.actor);
        this.captureGroundPose();
        this.captureFoldedPose();
        return this;
      });
    return this.loadPromise;
  }

  attach(world) {
    if (!this.actor) throw new Error('ECHO travel rig is not ready.');
    this.detach();
    const source = world.echo;
    let sourceMesh = null;
    source.traverse((object) => {
      if (!sourceMesh && object.isMesh) sourceMesh = object;
    });
    if (!sourceMesh) throw new Error('World ECHO has no visible mesh to align the travel rig.');
    sourceMesh.updateWorldMatrix(true, false);
    sourceMesh.matrixWorld.decompose(this.actor.position, this.actor.quaternion, this.actor.scale);
    this.basePosition = this.actor.position.clone();
    this.baseQuaternion = this.actor.quaternion.clone();
    this.worldScale = Math.max(this.actor.scale.x, this.actor.scale.y, this.actor.scale.z);
    // Keep the in-flight appearance independent of either world's materials.
    // The backdrop transition temporarily fades the world materials.
    this.travelMaterial = Array.isArray(sourceMesh.material)
      ? sourceMesh.material.map((material) => material.clone())
      : sourceMesh.material.clone();
    const copiedTextures = new Map();
    for (const material of (Array.isArray(this.travelMaterial)
      ? this.travelMaterial : [this.travelMaterial])) {
      for (const [key, value] of Object.entries(material)) {
        if (!value?.isTexture) continue;
        if (!copiedTextures.has(value)) copiedTextures.set(value, value.clone());
        material[key] = copiedTextures.get(value);
      }
    }
    this.travelTextures = [...copiedTextures.values()];
    for (const material of (Array.isArray(this.travelMaterial)
      ? this.travelMaterial : [this.travelMaterial])) preserveEchoColorInFlight(material);
    this.mesh.material = this.travelMaterial;
    this.source = source;
    this.sourceWasVisible = source.visible;
    source.visible = false;
    this.actor.visible = true;
    this.setPose(0, 0, 0, 0);
    this.captureGroundPose();
  }

  captureGroundPose() {
    this.actor.updateMatrixWorld(true);
    for (const leg of this.legs) {
      const knee = leg.lower.getWorldPosition(new THREE.Vector3());
      const ankle = leg.foot.getWorldPosition(new THREE.Vector3());
      leg.groundFoot = ankle;
      leg.lowerLength = knee.distanceTo(ankle);
      leg.restLowerDirection = ankle.clone().sub(knee).normalize();
      leg.hingeOutward = leg.restLowerDirection.clone().setY(0).normalize();
      leg.restHingeAngle = Math.atan2(
        leg.restLowerDirection.dot(leg.hingeOutward), -leg.restLowerDirection.y,
      );
      leg.restLowerWorldQ = leg.lower.getWorldQuaternion(new THREE.Quaternion());
    }
  }

  captureFoldedPose() {
    // The knee is the only hinge. The upper strut stays attached to the body,
    // and the lower strut folds inward without sending all four feet through
    // the center of the body.
    this.actor.updateMatrixWorld(true);
    for (const leg of this.legs) {
      this.legDirection.copy(leg.hingeOutward).multiplyScalar(Math.sin(FOLD_ANGLE))
        .addScaledVector(THREE_Y, -Math.cos(FOLD_ANGLE));
      this.rotateKneeToDirection(leg, this.legDirection);
      leg.lowerFoldedQ.copy(leg.lower.quaternion);
      leg.lower.quaternion.copy(leg.lowerRest);
      this.actor.updateMatrixWorld(true);
    }
  }

  rotateKneeToDirection(leg, direction) {
    this.deltaQ.setFromUnitVectors(leg.restLowerDirection, direction);
    this.desiredQ.multiplyQuaternions(this.deltaQ, leg.restLowerWorldQ);
    leg.upper.getWorldQuaternion(this.parentQ).invert();
    leg.lower.quaternion.multiplyQuaternions(this.parentQ, this.desiredQ).normalize();
  }

  crouchBodyOffset(crouch) {
    const leg = this.legs[0];
    const angle = THREE.MathUtils.lerp(leg.restHingeAngle, FOLD_ANGLE, smooth(crouch));
    const vertical = -Math.cos(angle);
    return leg.lowerLength * (vertical - leg.restLowerDirection.y)
      / Math.max(0.001, this.actor.scale.y);
  }

  solveGroundedHinge(leg, crouch) {
    const angle = THREE.MathUtils.lerp(leg.restHingeAngle, FOLD_ANGLE, smooth(crouch));
    this.legDirection.copy(leg.hingeOutward).multiplyScalar(Math.sin(angle))
      .addScaledVector(THREE_Y, -Math.cos(angle));
    this.rotateKneeToDirection(leg, this.legDirection);
  }

  shiftWorld(offset) {
    if (!this.actor?.visible) return;
    this.basePosition.add(offset);
    this.actor.position.add(offset);
  }

  retarget(world) {
    if (!this.actor?.visible) return;
    let sourceMesh = null;
    world.echo.traverse((object) => {
      if (!sourceMesh && object.isMesh) sourceMesh = object;
    });
    if (!sourceMesh) throw new Error('Hamina ECHO has no mesh for travel alignment.');
    sourceMesh.updateWorldMatrix(true, false);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    sourceMesh.matrixWorld.decompose(position, quaternion, scale);
    if (this.source) this.source.visible = this.sourceWasVisible;
    this.source = world.echo;
    this.sourceWasVisible = world.echo.visible;
    world.echo.visible = false;
    this.arrivalFromPosition = this.basePosition.clone();
    this.arrivalFromQuaternion = this.baseQuaternion.clone();
    this.arrivalFromScale = this.actor.scale.clone();
    this.arrivalTarget = { position, quaternion, scale };
  }

  start(phase, duration, height = this.height) {
    this.spinStart = phase === 'spin' || phase === 'loading-spin' ? this.spin : 0;
    this.phase = phase;
    this.startedAt = performance.now();
    this.elapsed = 0;
    this.duration = Math.max(0.001, duration);
    this.height = height ?? 0;
    this.update(0);
  }

  poseLegs(tuck) {
    const lowerTuck = smooth(tuck);
    for (const leg of this.legs) {
      leg.upper.quaternion.copy(leg.upperRest);
      leg.lower.quaternion.copy(leg.lowerRest).slerp(leg.lowerFoldedQ, lowerTuck);
      leg.foot.quaternion.copy(leg.footRest);
      leg.upper.scale.copy(leg.upperScale);
      leg.lower.scale.copy(leg.lowerScale);
      leg.foot.scale.copy(leg.footScale);
    }
    return lowerTuck;
  }

  setPose(lift, crouch, tuck, spin, groundContact = 0) {
    if (!this.actor?.visible) return;
    this.lift = lift;
    this.tuck = tuck;
    this.spin = spin;
    for (const material of (Array.isArray(this.travelMaterial)
      ? this.travelMaterial : [this.travelMaterial])) {
      if (material) {
        material.transparent = false;
        material.opacity = 1;
        material.depthWrite = true;
      }
    }
    const lowerTuck = this.poseLegs(tuck);
    this.actor.position.copy(this.basePosition).add(new THREE.Vector3(0, lift, 0));
    this.yaw.setFromAxisAngle(THREE_Y, spin);
    this.actor.quaternion.copy(this.baseQuaternion).multiply(this.yaw);
    this.body.position.copy(this.bodyRest);
    this.body.position.y -= this.crouchBodyOffset(crouch);
    if (groundContact > 0) {
      for (const leg of this.legs) {
        leg.lower.quaternion.copy(leg.lowerRest);
      }
      this.actor.updateMatrixWorld(true);
      for (const leg of this.legs) this.solveGroundedHinge(leg, crouch);
      const airborne = 1 - groundContact;
      for (const leg of this.legs) {
        leg.targetQ.copy(leg.lowerRest).slerp(leg.lowerFoldedQ, lowerTuck);
        leg.lower.quaternion.slerp(leg.targetQ, airborne);
      }
    }
    if (import.meta.env.DEV) {
      let footDrift = null;
      if (this.phase === 'crouch' && this.legs[0].groundFoot) {
        this.actor.updateMatrixWorld(true);
        footDrift = Math.max(...this.legs.map((leg) => Math.abs(leg.foot
          .getWorldPosition(this.groundFootPosition).y - leg.groundFoot.y)));
      }
      this.stage.dataset.echoTravel = JSON.stringify({
        phase: this.phase,
        lift: Number(lift.toFixed(2)),
        crouch: Number(crouch.toFixed(2)),
        tuck: Number(tuck.toFixed(2)),
        spin: Number(spin.toFixed(2)),
        groundContact: Number(groundContact.toFixed(2)),
        footDrift: footDrift === null ? null : Number(footDrift.toFixed(3)),
      });
    }
  }

  update(delta = 0) {
    if (!this.actor?.visible || this.phase === 'idle') return;
    const progress = (performance.now() - this.startedAt) / (this.duration * 1000);
    const boundedProgress = clamp(progress, 0, 1);
    if (this.phase === 'crouch') {
      this.setPose(0, smooth(boundedProgress), 0, 0, 1);
    } else if (this.phase === 'launch') {
      const pose = getEchoLaunchPose(boundedProgress, this.height);
      this.setPose(pose.lift, pose.crouch, pose.tuck, 0, pose.groundContact);
    } else if (this.phase === 'spin' || this.phase === 'loading-spin') {
      // The world jump has one authored sky revolution. If the destination is
      // still preparing, hold the completed pose instead of adding more turns.
      const spinProgress = this.phase === 'loading-spin' ? boundedProgress : progress;
      this.setPose(this.height, 0, 1,
        this.spinStart + Math.PI * 2 * spinProgress);
    } else if (this.phase === 'arrival') {
      const alignment = smooth(boundedProgress);
      if (this.arrivalTarget) {
        this.basePosition.lerpVectors(this.arrivalFromPosition, this.arrivalTarget.position, alignment);
        this.baseQuaternion.slerpQuaternions(
          this.arrivalFromQuaternion, this.arrivalTarget.quaternion, alignment,
        );
        this.actor.scale.lerpVectors(this.arrivalFromScale, this.arrivalTarget.scale, alignment);
      }
      const descent = smooth(progress / 0.92);
      const bounce = progress > 0.92 ? Math.sin(Math.PI * (progress - 0.92) / 0.08) * this.worldScale * 0.035 : 0;
      const tuck = 1 - smooth((progress - 0.68) / 0.24);
      const impact = progress > 0.9 ? Math.sin(Math.PI * clamp((progress - 0.9) / 0.1, 0, 1)) * 0.65 : 0;
      this.setPose(this.height * (1 - descent) + bounce, impact * 0.45, tuck, 0);
    }
  }

  detach() {
    if (!this.actor) return;
    if (this.source) this.source.visible = this.sourceWasVisible;
    this.mesh.material = this.rigMaterial;
    for (const material of (Array.isArray(this.travelMaterial)
      ? this.travelMaterial : [this.travelMaterial])) material?.dispose();
    this.travelTextures?.forEach((texture) => texture.dispose());
    this.travelTextures = null;
    this.travelMaterial = null;
    this.actor.visible = false;
    this.source = null;
    this.arrivalTarget = null;
    this.phase = 'idle';
    if (import.meta.env.DEV) delete this.stage.dataset.echoTravel;
  }

  dispose() {
    this.detach();
    if (!this.actor) return;
    const textures = new Set();
    this.actor.traverse((object) => {
      object.geometry?.dispose();
      if (!object.isMesh) return;
      for (const material of (Array.isArray(object.material) ? object.material : [object.material])) {
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
        material.dispose();
      }
    });
    textures.forEach((texture) => texture.dispose());
    this.actor.removeFromParent();
  }
}

const THREE_Y = new THREE.Vector3(0, 1, 0);
