// Limit simultaneous GLB decode/texture preparation bursts while preserving
// roster order. Yield between completions so input/rendering can run.
export async function loadAssetsIncrementally(items, load, concurrency = 2, yieldFrame = async () => {
  if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
  else await new Promise(resolve => setTimeout(resolve, 0));
}) {
  const result = new Array(items.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const index = cursor++;
      result[index] = await load(items[index], index);
      if (cursor < items.length) await yieldFrame();
    }
  };
  await Promise.all(Array.from({length:Math.min(items.length,Math.max(1,concurrency))},worker));
  return result;
}
