import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { CharacterAnimator } from '../characters/CharacterAnimator.js';

// An interaction-owned arrival, borrowing the existing visitor-bearing model.
// The original crowd member stays on their route; photo maps are never copied out.
export function createMirrorWalker(template) {
  const root = new THREE.Group(); root.name = `${template.id}-mirror-arrival`;
  root.scale.copy(template.root.scale); root.userData.ignoreNavigation = true;
  const model = clone(template.model); root.add(model);
  const materials = new Set();
  model.traverse(object => {
    if (!object.isMesh) return;
    const copies = (Array.isArray(object.material) ? object.material : [object.material]).map(source => {
      const material = source.clone();
      material.userData.mirrorBaseOpacity = material.opacity;
      material.userData.mirrorBaseTransparent = material.transparent;
      material.userData.mirrorBaseDepthWrite = material.depthWrite;
      materials.add(material); return material;
    });
    object.material = Array.isArray(object.material) ? copies : copies[0];
    object.frustumCulled = false;
  });
  const clips = Object.values(template.animator.actions).map(action => action.getClip());
  const animator = new CharacterAnimator(root, clips, () => 0);
  const walker = {
    id: root.name, root, model, animator, height: template.height ?? 2.2,
    headBone: template.headBone ? model.getObjectByName(template.headBone.name) : null,
    headOffset: template.headOffset?.clone() ?? new THREE.Vector3(),
    setOpacity(amount) {
      for (const material of materials) {
        const fading = amount < .999;
        material.opacity = material.userData.mirrorBaseOpacity * amount;
        const transparent = fading || material.userData.mirrorBaseTransparent;
        if (material.transparent !== transparent) { material.transparent = transparent; material.needsUpdate = true; }
        material.depthWrite = fading ? false : material.userData.mirrorBaseDepthWrite;
      }
    },
    dispose() {
      root.removeFromParent(); animator.dispose(); materials.forEach(material => material.dispose());
      const skeletons = new Set(); model.traverse(object => { if (object.isSkinnedMesh) skeletons.add(object.skeleton); });
      skeletons.forEach(skeleton => skeleton.dispose());
    },
  };
  walker.setOpacity(0);
  return walker;
}
