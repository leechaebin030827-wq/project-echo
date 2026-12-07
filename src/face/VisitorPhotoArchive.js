import { archiveDayAt, SESSION_ARCHIVE_DAY, scatteredArchiveKey, exhibitionDisplayDays, EXHIBITION_SESSIONS } from './ExhibitionArchiveDay.js';
import { ArchiveWriteMonitor } from './ArchiveWriteMonitor.js';

const DATABASE_NAME = 'echo-visitor-photo-archive';
const DATABASE_VERSION = 3;
const STORE_NAME = 'captures';
const SCATTER_STORE_NAME = 'scatteredPhotos';
const CLEAR_CHANNEL_NAME = 'echo-visitor-photo-archive-events';
const CLEAR_STORAGE_KEY = 'echo-visitor-photo-archive-cleared-at';
let clearing = false;
let developerPhotoSession = false;
const writeMonitor = new ArchiveWriteMonitor(() => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('echo:archive-status'));
});
export const getArchiveWriteState = () => ({ ...writeMonitor.read(), developerPhotoSession, clearing });
export const waitForArchiveWrites = () => writeMonitor.flush();

// One-way for this page lifetime: a dev capture must never reach exhibition storage,
// including copies embedded in scattered-world snapshots. Reload ends the session.
export function beginDeveloperPhotoSession() {
  developerPhotoSession = true;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('echo:archive-status'));
}
const clearChannel = typeof window === 'undefined' || typeof BroadcastChannel === 'undefined'
  ? null : new BroadcastChannel(CLEAR_CHANNEL_NAME);

const notifyCleared = () => window.dispatchEvent(new Event('echo:visitor-photos-cleared'));
clearChannel?.addEventListener('message', ({ data }) => {
  if (data?.type === 'clear-start') clearing = true;
  if (data?.type === 'clear-abort') clearing = false;
  if (data?.type === 'clear-complete') notifyCleared();
});
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === CLEAR_STORAGE_KEY && event.newValue) notifyCleared();
  });
}

const openDatabase = () => new Promise((resolve, reject) => {
  if (!('indexedDB' in window)) {
    reject(new Error('IndexedDB is unavailable.'));
    return;
  }
  const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
  request.onupgradeneeded = () => {
    const database = request.result;
    if (!database.objectStoreNames.contains(STORE_NAME)) {
      database.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
    }
    if (!database.objectStoreNames.contains(SCATTER_STORE_NAME)) {
      database.createObjectStore(SCATTER_STORE_NAME, { keyPath: 'world' });
    }
    for (const name of [STORE_NAME, SCATTER_STORE_NAME]) {
      const store = request.transaction.objectStore(name);
      if (!store.indexNames.contains('archiveDay')) store.createIndex('archiveDay', 'archiveDay');
      // Upgrade in place without deleting any old photos. Old world layouts
      // have no capture date, so keep them in an explicit legacy collection.
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        if (!row.value.archiveDay) row.update({ ...row.value,
          archiveDay: name === STORE_NAME && row.value.capturedAt != null
            ? archiveDayAt(row.value.capturedAt) : 'legacy' });
        row.continue();
      };
    }
  };
  request.onsuccess = () => {
    const database = request.result;
    // Let another tab clear the archive without an idle connection blocking it.
    database.onversionchange = () => database.close();
    resolve(database);
  };
  request.onerror = () => reject(request.error ?? new Error('Photo archive could not be opened.'));
});

const canvasToBlob = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error('Captured photo could not be encoded.'));
  }, 'image/png');
});

export async function getVisitorPhotoArchiveSummary() {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction([STORE_NAME, SCATTER_STORE_NAME], 'readonly');
    const captures = transaction.objectStore(STORE_NAME).count();
    const scatteredWorlds = transaction.objectStore(SCATTER_STORE_NAME).count();
    transaction.oncomplete = () => {
      database.close();
      resolve({ captures: captures.result, scatteredWorlds: scatteredWorlds.result });
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error('Photo archive could not be counted.'));
    };
    transaction.onabort = transaction.onerror;
  });
}

export async function clearVisitorPhotoRecords({ includeExhibition = false } = {}) {
  if (!includeExhibition) throw new Error('전체 전시 기록 삭제는 관리 화면에서만 실행할 수 있습니다.');
  clearing = true;
  clearChannel?.postMessage({ type: 'clear-start' });
  try {
    const database = await openDatabase();
    await new Promise((resolve, reject) => {
      const transaction = database.transaction([STORE_NAME, SCATTER_STORE_NAME], 'readwrite');
      transaction.objectStore(STORE_NAME).clear();
      transaction.objectStore(SCATTER_STORE_NAME).clear();
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error ?? new Error('Photo archive could not be cleared.'));
      };
      transaction.onabort = transaction.onerror;
    });
    try { localStorage.setItem(CLEAR_STORAGE_KEY, String(Date.now())); } catch { /* Storage may be unavailable. */ }
    clearChannel?.postMessage({ type: 'clear-complete' });
  } catch (error) {
    clearChannel?.postMessage({ type: 'clear-abort' });
    throw error;
  } finally {
    clearing = false;
  }
}

export async function archiveVisitorPhoto(canvas) {
  if (developerPhotoSession || !canvas?.width || !canvas?.height) return null;
  return writeMonitor.run('capture', () => storeVisitorPhoto(canvas), () => !developerPhotoSession);
}

async function storeVisitorPhoto(canvas) {
  if (developerPhotoSession) return null;
  if (!canvas?.width || !canvas?.height) return null;
  if (clearing) throw new Error('Photo archive is being cleared.');
  const blob = await canvasToBlob(canvas);
  if (developerPhotoSession) return null;
  if (clearing) throw new Error('Photo archive is being cleared.');
  const database = await openDatabase();
  if (developerPhotoSession) { database.close(); return null; }
  if (clearing) { database.close(); throw new Error('Photo archive is being cleared.'); }
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    let id;
    const request = transaction.objectStore(STORE_NAME).add({
      blob,
      capturedAt: Date.now(),
      archiveDay: SESSION_ARCHIVE_DAY,
      width: canvas.width,
      height: canvas.height,
    });
    request.onsuccess = () => { id = request.result; };
    transaction.oncomplete = () => { database.close(); resolve(id); };
    transaction.onerror = transaction.onabort = () => {
      database.close(); reject(transaction.error ?? new Error('Captured photo could not be archived.'));
    };
  });
}

export async function loadVisitorPhotos(day = SESSION_ARCHIVE_DAY) {
  const days = exhibitionDisplayDays(day);
  if (days.length > 1) {
    const records = await Promise.all(days.map(loadVisitorPhotosForDay));
    return records.flat().sort((a, b) => a.capturedAt - b.capturedAt);
  }
  return loadVisitorPhotosForDay(day);
}

async function loadVisitorPhotosForDay(day) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).index('archiveDay').getAll(day);
    request.onsuccess = () => {
      const captures = request.result.sort((a, b) => a.capturedAt - b.capturedAt);
      resolve(captures);
    };
    request.onerror = () => reject(request.error ?? new Error('Archived photos could not be loaded.'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => database.close();
  });
}

// A billboard needs at most three previous visitors, not every original blob
// accumulated all day. The auto-increment primary key preserves capture order.
export async function loadRecentVisitorPhotos(limit = 4, excludeId = null, day = SESSION_ARCHIVE_DAY) {
  if (!Number.isInteger(limit) || limit < 1) return [];
  const days = exhibitionDisplayDays(day);
  const records = [];
  for (const sourceDay of days.toReversed()) {
    records.unshift(...await loadRecentVisitorPhotosForDay(limit - records.length, excludeId, sourceDay));
    if (records.length >= limit) break;
  }
  return records;
}

async function loadRecentVisitorPhotosForDay(limit, excludeId, day) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).index('archiveDay').openCursor(day, 'prev');
    const records = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || records.length >= limit) return;
      if (cursor.value.blob && cursor.value.id !== excludeId) records.push(cursor.value);
      if (records.length < limit) cursor.continue();
    };
    transaction.oncomplete = () => { database.close(); resolve(records.reverse()); };
    transaction.onerror = transaction.onabort = () => { database.close(); reject(transaction.error ?? new Error('Recent photos could not be loaded.')); };
  });
}

export async function loadVisitorPhoto(id, day = SESSION_ARCHIVE_DAY) {
  if (!Number.isInteger(id) || id < 1) return null;
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).get(id);
    let record = null;
    request.onsuccess = () => { if (exhibitionDisplayDays(day).includes(request.result?.archiveDay)) record = request.result; };
    transaction.oncomplete = () => { database.close(); resolve(record); };
    transaction.onerror = transaction.onabort = () => { database.close(); reject(transaction.error ?? new Error('Photo could not be loaded.')); };
  });
}

export async function loadScatteredPhotos(world, day = SESSION_ARCHIVE_DAY) {
  const params = new URLSearchParams(globalThis.window?.location?.search ?? '');
  if (params.get('photoBooth') === '1' && params.get('photoArchive') === 'all') {
    const snapshots = await Promise.all(EXHIBITION_SESSIONS.map(sourceDay => loadScatteredPhotosForDay(world, sourceDay)));
    if (world === 'NevadaWorld') {
      const response = await fetch('/artifacts/photo-booth-archive/nevada.json', { cache: 'no-store' });
      if (response.ok) {
        const exported = await response.json();
        for (const snapshot of exported.snapshots) {
          for (const image of snapshot.images ?? []) {
            image.blob = await (await fetch(image.dataUrl)).blob();
            delete image.dataUrl;
          }
          snapshots.push(snapshot);
        }
      }
    }
    return mergePhotoBoothSnapshots(world, snapshots);
  }
  // Resume today's layout if present; otherwise inherit the latest untouched
  // snapshot. Subsequent saves use SESSION_ARCHIVE_DAY, preserving earlier days.
  let emptySnapshot = null;
  for (const sourceDay of exhibitionDisplayDays(day).toReversed()) {
    const snapshot = await loadScatteredPhotosForDay(world, sourceDay);
    if (snapshot?.cards?.length) return snapshot;
    emptySnapshot ??= snapshot;
  }
  return emptySnapshot;
}

export function mergePhotoBoothSnapshots(world, snapshots) {
  const images = new Map(), cards = new Map();
  const photoSizeScale = 0.6;
  for (const snapshot of snapshots) {
    if (!snapshot) continue;
    const scale = photoSizeScale / (snapshot.photoSizeScale ?? 1);
    for (const image of snapshot.images ?? []) images.set(image.id, {
      ...image, width: image.width * scale, height: image.height * scale,
    });
    // Later days may contain inherited cards. Keep each authored placement once.
    for (const card of snapshot.cards ?? []) {
      cards.set(JSON.stringify([card.id, card.position, card.quaternion]), card);
    }
  }
  return { world, photoSizeScale, images: [...images.values()], cards: [...cards.values()] };
}

async function loadScatteredPhotosForDay(world, day) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(SCATTER_STORE_NAME, 'readonly');
    const request = transaction.objectStore(SCATTER_STORE_NAME).get(scatteredArchiveKey(world, day));
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error ?? new Error('Scattered photos could not be loaded.'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => database.close();
  });
}

export async function saveScatteredPhotos(snapshot) {
  if (developerPhotoSession) return;
  return writeMonitor.run('layout', () => storeScatteredPhotos(snapshot), () => !developerPhotoSession);
}

async function storeScatteredPhotos(snapshot) {
  if (developerPhotoSession) return;
  if (clearing) throw new Error('Photo archive is being cleared.');
  const database = await openDatabase();
  if (developerPhotoSession) { database.close(); return; }
  if (clearing) { database.close(); throw new Error('Photo archive is being cleared.'); }
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(SCATTER_STORE_NAME, 'readwrite');
    transaction.objectStore(SCATTER_STORE_NAME).put({ ...snapshot,
      archiveDay: SESSION_ARCHIVE_DAY, worldName: snapshot.world,
      world: scatteredArchiveKey(snapshot.world, SESSION_ARCHIVE_DAY), savedAt: Date.now() });
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error('Scattered photos could not be saved.'));
    };
    transaction.onabort = transaction.onerror;
  });
}

export async function getArchiveDayStatus(day = SESSION_ARCHIVE_DAY) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = database.transaction([STORE_NAME, SCATTER_STORE_NAME], 'readonly');
    const captureIndex = tx.objectStore(STORE_NAME).index('archiveDay');
    const worldIndex = tx.objectStore(SCATTER_STORE_NAME).index('archiveDay');
    const captures = captureIndex.count(day), worlds = worldIndex.count(day);
    const newestCapture = captureIndex.openCursor(day, 'prev');
    const layouts = worldIndex.openCursor(day);
    let lastSavedAt = null;
    newestCapture.onsuccess = () => { lastSavedAt = Math.max(lastSavedAt ?? 0, newestCapture.result?.value.capturedAt ?? 0) || null; };
    layouts.onsuccess = () => {
      const row = layouts.result;
      if (!row) return;
      lastSavedAt = Math.max(lastSavedAt ?? 0, row.value.savedAt ?? 0) || null;
      row.continue();
    };
    tx.oncomplete = () => { database.close(); resolve({ day, captures: captures.result, worlds: worlds.result, lastSavedAt }); };
    tx.onerror = tx.onabort = () => { database.close(); reject(tx.error ?? new Error('저장 상태를 읽을 수 없습니다.')); };
  });
}

// A single readonly transaction gives the backup a consistent view of both
// stores while the exhibition keeps running in another tab.
export async function readArchiveDay(day) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = database.transaction([STORE_NAME, SCATTER_STORE_NAME], 'readonly');
    const captures = tx.objectStore(STORE_NAME).index('archiveDay').getAll(day);
    const worlds = tx.objectStore(SCATTER_STORE_NAME).index('archiveDay').getAll(day);
    tx.oncomplete = () => { database.close(); resolve({ day, captures: captures.result, worlds: worlds.result }); };
    tx.onerror = tx.onabort = () => { database.close(); reject(tx.error ?? new Error('일차 기록을 읽을 수 없습니다.')); };
  });
}

export async function listArchiveDays() {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = database.transaction([STORE_NAME, SCATTER_STORE_NAME], 'readonly');
    const days = new Map();
    for (const [name, field] of [[STORE_NAME, 'captures'], [SCATTER_STORE_NAME, 'worlds']]) {
      const cursor = tx.objectStore(name).index('archiveDay').openKeyCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        if (!days.has(row.key)) days.set(row.key, { day: row.key, captures: 0, worlds: 0 });
        days.get(row.key)[field]++;
        row.continue();
      };
    }
    tx.oncomplete = () => { database.close(); resolve([...days.values()].sort((a, b) => a.day.localeCompare(b.day))); };
    tx.onerror = tx.onabort = () => { database.close(); reject(tx.error ?? new Error('일차 목록을 읽을 수 없습니다.')); };
  });
}
