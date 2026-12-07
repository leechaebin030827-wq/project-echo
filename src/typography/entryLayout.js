export function fitEntryWords(root) {
  const style = getComputedStyle(document.documentElement);
  const scaleX = Number(style.getPropertyValue('--entryScaleX').trim()) || 1;
  const scaleY = Number(style.getPropertyValue('--entryScaleY').trim()) || 1;
  for (const word of root.querySelectorAll('.world-entry-word')) {
    const text = word.querySelector('span');
    if (!text?.offsetWidth || !text.offsetHeight) continue;
    text.style.transform = 'none';
    text.style.transform = `scale(${word.clientWidth / text.offsetWidth * scaleX}, ${word.clientHeight / (text.offsetHeight * .73) * scaleY})`;
  }
}
