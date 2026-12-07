import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const chrome = process.env.ECHO_TEST_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const fixture = `<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>
<script type="module">
import * as THREE from 'three';
import { PhotoCardBatches } from '/src/ui/PhotoCardBatches.js';
try {
  const renderer=new THREE.WebGLRenderer({antialias:false,preserveDrawingBuffer:true}); renderer.setSize(256,256);
  const scene=new THREE.Scene(),group=new THREE.Group();scene.add(group);
  const camera=new THREE.OrthographicCamera(-10,10,10,-10,.1,100);camera.position.z=10;
  const cards=[];
  for(let photo=0;photo<20;photo++) {
    const image={geometry:new THREE.PlaneGeometry(.65,.65),material:new THREE.MeshBasicMaterial({color:new THREE.Color().setHSL(photo/20,.7,.5),transparent:true})};
    for(let i=0;i<16;i++) {
      const mesh=new THREE.Mesh(image.geometry,image.material),index=photo*16+i;
      mesh.position.set((index%20)-9.5,Math.floor(index/20)-7.5,0);group.add(mesh);cards.push({mesh,image,origin:null});
    }
  }
  const gl=renderer.getContext(),before=new Uint8Array(256*256*4),after=new Uint8Array(before.length);
  renderer.render(scene,camera);const originalCalls=renderer.info.render.calls;
  gl.readPixels(0,0,256,256,gl.RGBA,gl.UNSIGNED_BYTE,before);
  const batches=new PhotoCardBatches(group);batches.sync(cards);
  renderer.render(scene,camera);const batchedCalls=renderer.info.render.calls;
  gl.readPixels(0,0,256,256,gl.RGBA,gl.UNSIGNED_BYTE,after);
  let different=0;for(let i=0;i<before.length;i++)if(Math.abs(before[i]-after[i])>1)different++;
  if(originalCalls!==320||batchedCalls!==20||different!==0)throw new Error(JSON.stringify({originalCalls,batchedCalls,different}));
  const target=cards[95],ray=new THREE.Raycaster(new THREE.Vector3(target.mesh.position.x,target.mesh.position.y,10),new THREE.Vector3(0,0,-1));
  const hit=ray.intersectObjects(batches.pickables,false)[0];
  if(batches.cardForHit(hit,cards)!==target)throw new Error('Batched photo selection changed');
  await fetch('/result',{method:'POST',body:JSON.stringify({originalCalls,batchedCalls,different})});
} catch(error) {await fetch('/result',{method:'POST',body:error.stack});}
</script>`;

test('real WebGL renders the same photo pixels with 320 to 20 draw calls and preserves picking', { skip: !existsSync(chrome), timeout: 60000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), 'echo-render-test-'));
  const root = fileURLToPath(new URL('../', import.meta.url));
  let complete;
  const result = new Promise(resolve => { complete = resolve; });
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/result') { let body = ''; for await (const part of req) body += part; res.end('ok'); complete(body); return; }
    if (pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(fixture); return; }
    const path = resolve(root, `.${pathname}`);
    if (!path.startsWith(root.endsWith(sep) ? root : root + sep)) { res.writeHead(403); res.end(); return; }
    try { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(await readFile(path)); }
    catch { res.end(); }
  });
  let child;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const output = await new Promise((resolve, reject) => {
      child = spawn(chrome, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run', '--no-default-browser-check',
        `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`], { windowsHide: true });
      let errors = ''; child.stderr.on('data', part => { errors += part; });
      const timer = setTimeout(() => reject(new Error('Render test timed out: ' + errors.slice(-1000))), 45000);
      child.on('error', error => { clearTimeout(timer); reject(error); });
      result.then(value => { clearTimeout(timer); resolve(value); });
    });
    assert.deepEqual(JSON.parse(output), { originalCalls: 320, batchedCalls: 20, different: 0 });
  } finally {
    child?.kill(); await new Promise(resolve => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
