// Development-only fixed views, using the exhibition's real scene and render pipeline.
export function createSouthAfricaLayoutQa(experience) {
  const views = {
    overview: [[150, 150, 180], [0, 0, -40]],
    entrance: [[68, 22, 108], [0, 0, -9]],
    street: [[88, 10, 160], [102, 3, 30]],
    parking: [[-76, 35, 60], [-30, 0, 12]],
  };
  const style = document.createElement('style');
  style.textContent = `#stage { width:100vw!important; height:100vh!important; max-width:none!important; max-height:none!important; aspect-ratio:auto!important; }
    #stage > :not(canvas) { visibility:hidden!important; }
    .layout-qa-controls { position:fixed; left:16px; top:16px; z-index:2147483647; padding:10px; background:#111d; color:white; font:13px sans-serif; }
    .layout-qa-controls select { margin-left:10px; padding:6px; }`;
  document.head.append(style);
  const label = document.createElement('label'); label.className = 'layout-qa-controls';
  label.textContent = 'South Africa · Layout QA';
  const select = document.createElement('select'); select.setAttribute('aria-label', 'Layout inspection view');
  for (const name of Object.keys(views)) { const option = document.createElement('option'); option.value = name; option.textContent = name; select.append(option); }
  label.append(select); document.body.append(label);
  experience.resize();
  return () => {
    if (experience.currentWorld !== 'southafrica') return;
    const [position, target] = views[select.value];
    const camera = experience.camera;
    camera.position.fromArray(position); camera.lookAt(...target);
    camera.fov = 52; camera.aspect = experience.stage.clientWidth / experience.stage.clientHeight;
    camera.updateProjectionMatrix();
  };
}
