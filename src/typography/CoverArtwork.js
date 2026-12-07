export function createCoverArtwork() {
  const coverAssets = [
    ['project-p.svg', 83, 97.52],
    ['project-r.svg', 218.6, 97.52],
    ['project-o.svg', 351.48, 95],
    ['project-j.svg', 492.51, 97.52],
    ['project-e.svg', 601.66, 97.52],
    ['project-c.svg', 736, 95],
    ['project-t.svg', 881, 97.52],
    ['echo-e.svg', 83, 315],
    ['echo-c.svg', 326.9, 312],
    ['echo-h.svg', 592, 315],
    ['echo-o.svg', 852, 312],
    ['dot-small.svg', 252, 387],
    ['dot-wide.svg', 516, 387],
    ['dot-small.svg', 777, 387],
    ['korean-scattered.svg', 625, 579],
    ['korean-ours.svg', 496, 774],
    ['korean-manifestation.svg', 84, 1331],
    ['hanja-manifestation.svg', 403, 1617],
    ['rule-long.svg', 84, 1718.5],
    ['rule-short.svg', 914, 1718.5],
  ];
  const artwork = document.createElement('span');
  artwork.className = 'start-title__camera-array';
  artwork.setAttribute('aria-hidden', 'true');
  coverAssets.forEach(([filename, x, y]) => {
    const image = document.createElement('img');
    image.className = 'start-title__camera-array-asset';
    image.src = `/intro/assets/cover-figma/${filename}`;
    image.alt = '';
    image.style.left = `${x}px`;
    image.style.top = `${y}px`;
    image.style.setProperty('--coverOffset', (x - 540) / 150);
    artwork.append(image);
  });
  artwork.insertAdjacentHTML('beforeend', `
    <p class="start-title__quote">When it comes to online data,<br>there is no equivalent sense of<br>a place where something resides…</p>
    <p class="start-title__citation">— William Odom et al., Lost in Translation: Understanding the Possession of Digital Things in the Cloud, CHI 2012, p. 785.</p>
    <p class="start-title__question">내 삶의 일부라 여겨온 기록들이 내가 한 번도 가본 적 없는 장소에서, 타인이 운영하는 시스템에 의존해 존재한다면,<br><br>디지털 시대에 무언가를 ‘소유한다’는 것은 과연 무엇을 의미하는가?</p>`);
  return artwork;
}
