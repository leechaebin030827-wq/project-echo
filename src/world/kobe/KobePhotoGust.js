import { loadVisitorPhotos } from '../../face/VisitorPhotoArchive.js';
import { createPhotoFlight, samplePhotoFlight } from './KobePhotoGustMotion.js';

export class KobePhotoGust {
  constructor(stage) {
    this.stage = stage;
    this.root = document.createElement('div');
    this.root.className = 'kobe-photo-gust';
    this.root.setAttribute('aria-hidden', 'true');
    this.stage.append(this.root);
    this.token = 0;
    this.cards = [];
    this.urls = [];
    this.elapsed = null;
    this.armed = false;
  }

  async prepare(frame, currentArchiveId, { samples = [] } = {}) {
    this.clear();
    this.armed = true;
    const token = this.token;
    const sources = [];
    // Snapshot now: a later reset of the capture canvas cannot blank the gust.
    if (frame?.width && frame?.height) {
      const canvas = document.createElement('canvas');
      const ratio = Math.min(1, 900 / Math.max(frame.width, frame.height));
      canvas.width = Math.round(frame.width * ratio);
      canvas.height = Math.round(frame.height * ratio);
      canvas.getContext('2d').drawImage(frame, 0, 0, canvas.width, canvas.height);
      sources.push({ url: canvas.toDataURL('image/jpeg', .9), current: true });
    }
    let records = [];
    try { if (!samples.length) records = await loadVisitorPhotos(); }
    catch (error) { console.warn('[Kobe photo gust] archive unavailable', error); }
    if (token !== this.token) return;
    const previous = records.filter((record) => record.blob && record.id !== currentArchiveId).slice(-18);
    // Shuffle a recent selection, without copying anything into the archive.
    for (let i = previous.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [previous[i], previous[j]] = [previous[j], previous[i]];
    }
    for (const record of previous.slice(0, 9)) {
      const url = URL.createObjectURL(record.blob);
      this.urls.push(url);
      sources.push({ url, current: false });
    }
    for (const url of samples) sources.push({ url, current: sources.length === 0 });
    const loaded = await Promise.all(sources.map(async (source) => {
      const image = new Image();
      image.src = source.url;
      try { await image.decode(); return { ...source, image }; }
      catch { return null; }
    }));
    if (token !== this.token) return;
    const valid = loaded.filter(Boolean);
    if (!valid.length) { this.clear(); return; }
    const count = Math.min(12, Math.max(5, valid.length + 3));
    for (let index = 0; index < count; index += 1) {
      const source = valid[index % valid.length];
      const element = document.createElement('figure');
      element.className = 'kobe-photo-gust__paper';
      element.hidden = true;
      const image = source.image.cloneNode();
      image.alt = '';
      image.draggable = false;
      element.append(image);
      element.style.aspectRatio = String(source.image.naturalWidth / source.image.naturalHeight);
      this.root.append(element);
      this.cards.push({ element, flight: createPhotoFlight(index), current: source.current });
    }
  }

  trigger(origin) {
    if (!this.armed || this.elapsed !== null) return;
    this.origin = origin;
    this.elapsed = 0;
  }

  update(delta) {
    if (this.elapsed === null) return;
    this.elapsed += Math.min(delta, .05);
    const width = this.stage.clientWidth;
    const height = this.stage.clientHeight;
    let visible = 0;
    let attached = 0;
    for (const { element, flight } of this.cards) {
      const pose = samplePhotoFlight(flight, this.elapsed, this.origin);
      element.hidden = !pose.visible;
      if (!pose.visible) continue;
      visible += 1;
      if (pose.phase === 'attached') attached += 1;
      element.style.width = `${width * flight.width}px`;
      element.style.left = `${pose.x * width}px`;
      element.style.top = `${pose.y * height}px`;
      element.style.opacity = pose.opacity;
      element.style.transform = `translate(-50%, -50%) perspective(${width * 1.8}px) translateZ(${pose.z * width / 700}px) rotateZ(${pose.rz}deg) rotateY(${pose.ry}deg) rotateX(${pose.rx}deg) scale(${pose.scale})`;
      element.style.setProperty('--paper-bend', `${pose.bend}deg`);
    }
    this.root.dataset.visible = String(visible);
    this.root.dataset.attached = String(attached);
    if (this.elapsed > 8) this.clear();
  }

  clear() {
    this.token += 1;
    this.armed = false;
    this.elapsed = null;
    this.cards = [];
    this.root.replaceChildren();
    this.urls.forEach((url) => URL.revokeObjectURL(url));
    this.urls = [];
    delete this.root.dataset.visible;
    delete this.root.dataset.attached;
  }

  dispose() { this.clear(); this.root.remove(); }
}
