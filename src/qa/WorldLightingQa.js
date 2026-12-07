// Fixed exhibition views for comparing material response and light spill.
export function createWorldLightingQa(experience) {
  const hamina = experience.currentWorld === 'hamina';
  const views = hamina ? {
    facility: [[14, 24, 68], [-40, 8, -3]],
    facade: [[5, 14, 15], [-30, 8, -4]],
    orbit: [[22, 17, 47], [-6, 4, 0]],
  } : {
    facility: [[120, 55, 130], [0, 6, -48]],
    street: [[37, 13, 68], [0, 4, -24]],
    district: [[135, 16, 130], [102, 3, 30]],
    ground: [[-32, 2.2, 65], [-28, .1, 42]],
    pavement: [[34, 2.4, 40], [12, .1, 0]],
    asphalt: [[17, 2, 43], [11, .1, 18]],
    concrete: [[-42, 2, -17], [-20, .1, -17]],
    parking: [[-38, 6.5, 16], [-48.8, 1, 28.8]],
  };
  const params = new URLSearchParams(location.search);
  const selected = Object.hasOwn(views, params.get('lightingView')) ? params.get('lightingView') : 'facility';
  document.body.classList.add('lighting-qa');
  const style = document.createElement('style');
  style.textContent = '.lighting-qa #stage :is(.echo-caption,.world-entry-overlay,.developer-shortcut-toggle,.developer-shortcut-panel,.interaction-cursor){display:none!important}.lighting-qa-controls{position:fixed;top:12px;left:12px;z-index:2147483647;font:12px/1.5 monospace;color:white;background:#111c;padding:10px}.lighting-qa-controls select{margin-left:8px;padding:4px}';
  document.head.append(style);
  const controls = document.createElement('label'); controls.className = 'lighting-qa-controls';
  controls.textContent = `${experience.currentWorld} · lighting inspection`;
  const select = document.createElement('select'); select.setAttribute('aria-label','Lighting inspection view');
  for (const name of Object.keys(views)) { const option=document.createElement('option');option.value=name;option.textContent=name;select.append(option); }
  select.value=selected;controls.append(select);document.body.append(controls);
  return () => {
    const [position,target]=views[select.value];const camera=experience.camera;
    camera.position.fromArray(position);camera.lookAt(...target);
    camera.fov=52;camera.aspect=experience.stage.clientWidth/experience.stage.clientHeight;camera.updateProjectionMatrix();
    experience.world.updateFixtureLights?.(camera);
    document.querySelector('#stage').dataset.lightingQa=JSON.stringify({
      world:experience.currentWorld,view:select.value,
      lights:experience.world.lights.filter(light=>light.isLight).map(light=>({type:light.type,name:light.name,intensity:light.intensity,position:light.position.toArray()})),
    });
  };
}
