const CHANNEL = 'echo:archive-control:v1';
export function installArchiveControl(flush) {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const channel = new BroadcastChannel(CHANNEL), peer = crypto.randomUUID();
  channel.onmessage = async ({ data }) => {
    if (data?.type === 'discover') channel.postMessage({ type: 'present', request: data.request, peer });
    if (data?.type === 'flush' && data.peers.includes(peer)) {
      try { await flush(); channel.postMessage({ type: 'flushed', request: data.request, peer }); }
      catch (error) { channel.postMessage({ type: 'flushed', request: data.request, peer, error: error.message }); }
    }
  };
  return () => channel.close();
}

export async function flushExhibitionTabs() {
  if (typeof BroadcastChannel === 'undefined') throw new Error('전시 탭을 닫은 후 이 브라우저를 업데이트해 주세요.');
  const channel = new BroadcastChannel(CHANNEL), request = crypto.randomUUID(), peers = new Set();
  try {
    channel.onmessage = ({ data }) => { if (data?.request === request && data.type === 'present') peers.add(data.peer); };
    channel.postMessage({ type: 'discover', request });
    await new Promise(resolve => setTimeout(resolve, 400));
    if (!peers.size) return;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('전시 탭의 저장 확인이 늦어지고 있습니다. 전시 화면을 활성화한 후 다시 시도해 주세요.')), 8000);
      channel.onmessage = ({ data }) => {
        if (data?.request !== request || data.type !== 'flushed') return;
        if (data.error) { clearTimeout(timer); reject(new Error(data.error)); return; }
        peers.delete(data.peer);
        if (!peers.size) { clearTimeout(timer); resolve(); }
      };
      channel.postMessage({ type: 'flush', request, peers: [...peers] });
    });
  } finally { channel.close(); }
}
