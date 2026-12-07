// Wrap only actual text runs, leaving images, videos, SVG assets and panel
// backgrounds intact. Text inserted later (including typewriter captions) is
// treated the same way. Known text-only compositing groups blend just once.
export function installDifferenceText(root) {
  const excluded = 'script,style,textarea,input,select,option,canvas,svg,pre,.echo-difference-run';
  const wrap = node => {
    if (!node.isConnected) return;
    const document = root.ownerDocument;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const texts = [];
    if (node.nodeType === Node.TEXT_NODE) texts.push(node);
    else while (walker.nextNode()) texts.push(walker.currentNode);
    for (const text of texts) {
      const parent = text.parentElement;
      if (!text.textContent.trim() || !parent || parent.closest(excluded)) continue;
      const span = document.createElement('span'); span.className = 'echo-difference-run';
      text.replaceWith(span); span.append(text);
    }
  };
  wrap(root);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'characterData') wrap(record.target);
      else for (const node of record.addedNodes) wrap(node);
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  return () => observer.disconnect();
}
