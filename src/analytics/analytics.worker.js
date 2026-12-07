// All IndexedDB, JSON serialization and network work stays off the render thread.
let buffer = [], busy = false;
const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('echo-ux-log', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('batches', { keyPath: 'id' });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
// Keep rejection handled even when storage is denied before the first event.
database.catch(() => {});
async function transaction(mode, operation) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('batches', mode), result = operation(tx.objectStore('batches'));
    tx.oncomplete = () => resolve(result?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
async function flush() {
  if (busy) return;
  busy = true;
  let batch;
  try {
    if (buffer.length) {
      batch = { id: crypto.randomUUID(), events: buffer.splice(0, 128) };
      await transaction('readwrite', store => store.put(batch));
      batch = null;
    }
    // One small request per tick; a backlog never monopolizes the connection.
    const oldest = await transaction('readonly', store => store.openCursor());
    const saved = oldest?.value;
    if (saved) {
      const response = await fetch('/__echo/analytics/events', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(saved.events),
        signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error('Analytics save failed');
      await transaction('readwrite', store => store.delete(saved.id));
      postMessage({ ack: saved.events.map(event => event.id) });
    }
  } catch {
    if (batch) buffer.unshift(...batch.events);
    // Storage/network failures never propagate into the exhibition.
  } finally { busy = false; }
}
onmessage = ({ data }) => {
  if (buffer.length < 2048) buffer.push(data);
  if (data.type === 'session_end' || buffer.length >= 32) void flush();
};
setInterval(() => void flush(), 5000);
void flush();
