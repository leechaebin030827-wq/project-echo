import { EXHIBITION_TIME_ZONE } from './ExhibitionArchiveDay.js';

const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i >>> 0;
});
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Store PNGs without recompressing them. Blob parts avoid base64 inflation and
// the ZIP opens with the operating system's normal archive tools, offline.
export async function zipFiles(files) {
  if (files.length > 65535) throw new Error('백업 파일 수가 ZIP 한도를 초과했습니다.');
  const parts = [], directory = [];
  let offset = 0, directorySize = 0;
  for (const { name, blob } of files) {
    const filename = encoder.encode(name), bytes = new Uint8Array(await blob.arrayBuffer());
    if (offset + bytes.length + 30 + filename.length >= 0xffffffff) throw new Error('하루 백업이 4GB를 초과했습니다.');
    const crc = crc32(bytes), header = new Uint8Array(30), view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true);
    view.setUint16(6, 0x800, true); view.setUint16(12, 33, true);
    view.setUint32(14, crc, true); view.setUint32(18, bytes.length, true); view.setUint32(22, bytes.length, true);
    view.setUint16(26, filename.length, true);
    const central = new Uint8Array(46), cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x800, true); cv.setUint16(14, 33, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, bytes.length, true); cv.setUint32(24, bytes.length, true);
    cv.setUint16(28, filename.length, true); cv.setUint32(42, offset, true);
    parts.push(header, filename, blob); directory.push(central, filename);
    directorySize += central.length + filename.length;
    offset += header.length + filename.length + bytes.length;
  }
  if (offset + directorySize >= 0xffffffff) throw new Error('백업이 ZIP 크기 한도를 초과했습니다.');
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, directorySize, true); ev.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
}

export async function createArchiveBackup({ day, captures, worlds }) {
  const files = [];
  const manifest = { format: 'project-echo-daily-archive', version: 1,
    day, timeZone: EXHIBITION_TIME_ZONE, exportedAt: new Date().toISOString(), captures: [], worlds: [] };
  for (const { blob, ...metadata } of captures) {
    const file = `captures/${metadata.id}.png`;
    files.push({ name: file, blob }); manifest.captures.push({ ...metadata, file });
  }
  for (const world of worlds) {
    const { images = [], ...metadata } = world;
    const name = (world.worldName ?? world.world).replace(/[^a-zA-Z0-9_-]/g, '_');
    const savedImages = images.map(({ blob, ...image }) => {
      const file = `worlds/${name}/${image.id}.png`;
      files.push({ name: file, blob }); return { ...image, file };
    });
    manifest.worlds.push({ ...metadata, images: savedImages });
  }
  files.push({ name: 'manifest.json', blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }) });
  return zipFiles(files);
}
