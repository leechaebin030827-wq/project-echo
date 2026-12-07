import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveVisitorPhoto, beginDeveloperPhotoSession, saveScatteredPhotos } from '../src/face/VisitorPhotoArchive.js';

test('developer photos and scattered copies never open persistent storage or encode a photo', async () => {
  beginDeveloperPhotoSession();
  const canvas = { width: 480, height: 640, toBlob() { assert.fail('must not encode for storage'); } };
  // No window/IndexedDB exists in this test: touching persistent storage fails.
  assert.equal(await archiveVisitorPhoto(canvas), null);
  await saveScatteredPhotos({ world: 'nevada', images: [{ blob: new Blob(['private']) }] });
  await saveScatteredPhotos({ world: 'hamina', images: [{ blob: new Blob(['copy']) }] });
});
