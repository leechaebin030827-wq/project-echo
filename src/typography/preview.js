import { createCoverArtwork } from './CoverArtwork.js';
import { WORLD_PRESENTATION, WORLD_ENTRY_COPY } from '../content/WorldPresentation.js';
import { INTRO_TEXT } from '../intro/config.js';

import { fitEntryWords } from './entryLayout.js';
export function renderTemplate(stage, { mode, world, ko, local }) {
  const layer = stage.querySelector('.template-layer');
  layer.replaceChildren();
  if (mode === 'caption') {
    const caption = document.createElement('section');
    caption.className = 'echo-caption visible';
    caption.innerHTML = '<p class="echo-caption-korean"></p><p class="echo-caption-english"></p>';
    caption.children[0].textContent = ko;
    caption.children[1].textContent = local;
    layer.append(caption);
    return;
  }
  const board = document.createElement('div');
  board.className = 'preview-board';
  const scale = stage.clientWidth / 2160;
  board.style.transform = `scale(${scale})`;
  if (mode === 'entry') {
    board.innerHTML = '<div class="world-entry-overlay visible"><div class="world-entry-design"><div class="world-entry-copy"></div></div></div>';
    const copy = board.querySelector('.world-entry-copy');
    WORLD_ENTRY_COPY.forEach(line => { const p = document.createElement('p'); p.textContent = line; copy.append(p); });
    for (const { text, className } of WORLD_PRESENTATION[world].entryWords) {
      const word = document.createElement('div'); word.className = `world-entry-word ${className}`;
      const span = document.createElement('span'); span.textContent = text; word.append(span);
      board.querySelector('.world-entry-design').append(word);
    }
  } else if (mode === 'intro') {
    board.innerHTML = '<section class="caption-layer is-visible"><p class="caption-korean"></p><p class="caption-english"></p></section>';
    board.querySelector('.caption-korean').textContent = ko;
    board.querySelector('.caption-english').textContent = local;
  } else if (mode === 'quote') {
    board.innerHTML = '<section class="typing-quote is-korean-visible"><p class="quote-korean"></p><p class="quote-english"></p><p class="quote-source"></p></section>';
    board.querySelector('.quote-korean').textContent = INTRO_TEXT.quote.korean;
    board.querySelector('.quote-english').textContent = INTRO_TEXT.quote.english;
    board.querySelector('.quote-source').textContent = INTRO_TEXT.quote.source;
  } else if (mode === 'cover') {
    board.append(createCoverArtwork());
  }
  layer.append(board);
  if (mode === 'entry') fitEntryWords(board);
}
