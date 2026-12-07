import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Real browser IndexedDB, on a throwaway origin/profile; no visitor data touched.
const chrome = process.env.ECHO_TEST_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const fixture = `<!doctype html><html><body>Running<script type="module">
const check = (condition, message) => { if (!condition) throw new Error(message); };
const stage = new URLSearchParams(location.search).get('stage');
const key = 'echo:exhibition-day:v1';
try {
  if (stage) {
    const archive = await import('/src/face/VisitorPhotoArchive.js');
    const day = JSON.parse(localStorage.getItem(key)).activeDay;
    const inherited = day === '2026-11-30' ? 2 : day === '2026-11-29' ? 1 : 0;
    const resuming = stage.startsWith('resume');
    const before = await archive.loadVisitorPhotos();
    check(before.length === inherited + (resuming ? 1 : 0), 'later days inherit day two onward; reload retains all captures');
    if (day === 'ddp') {
      const old = await archive.readArchiveDay('2026-11-30');
      check(old.captures.length === 1, 'day four remains archived');
      check(await archive.loadVisitorPhoto(old.captures[0].id) === null, 'DDP cannot load old photos by ID');
      check((await archive.loadRecentVisitorPhotos(5)).every(record => record.archiveDay === 'ddp'), 'DDP recent photos exclude previous exhibitions');
      if (!resuming) check(await archive.loadScatteredPhotos('NevadaWorld') === null, 'DDP starts without an inherited layout');
    }
    const initialStatus = await archive.getArchiveDayStatus(day);
    check(initialStatus.captures === (resuming ? 1 : 0), 'status counts only captures written on the selected day');
    if (inherited) {
      const previous = await archive.readArchiveDay('2026-11-28');
      const previousId = previous.captures[0].id;
      check(!!await archive.loadVisitorPhoto(previousId), 'day two original remains available in day three');
      check((await archive.loadRecentVisitorPhotos(4)).some(record => record.id === previousId), 'recent photos include day two');
      const layout = await archive.loadScatteredPhotos('NevadaWorld');
      check(layout.cards[0].position[0] === (day === '2026-11-30' ? (resuming ? 4 : 3) : resuming ? 3 : 1), 'latest layout carries forward and survives reload');
      check(previous.worlds[0].cards[0].position[0] === 1, 'day two placement is never overwritten');
    }
    if (!resuming) {
      await archive.archiveVisitorPhoto({width:2,height:3,toBlob:callback=>callback(null)}).catch(() => {});
      check(!!archive.getArchiveWriteState().lastError, 'failed photo encoding is shown as a save error');
      const canvas = document.createElement('canvas'); canvas.width = 2; canvas.height = 3;
      const saving = archive.archiveVisitorPhoto(canvas);
      check(archive.getArchiveWriteState().pending === 1, 'pending encoding is shown before a transaction commits');
      const id = await saving;
      check(id > 0, 'capture transaction committed');
      await archive.saveScatteredPhotos({ world: 'NevadaWorld', images: [], cards: [{ id, position: [day === '2026-11-30' ? 4 : inherited ? 3 : 1,0,2] }] });
      await archive.waitForArchiveWrites();
      check(!archive.getArchiveWriteState().lastError, 'successful retry clears the capture error');
    }
    check((await archive.loadVisitorPhotos()).length === 1 + inherited, 'current and inherited captures visible');
    if (inherited) {
      const today = await archive.readArchiveDay(day);
      check((await archive.loadRecentVisitorPhotos(1))[0].id === today.captures[0].id, 'recent limit prioritizes day three');
      check((await archive.loadRecentVisitorPhotos(1, today.captures[0].id))[0].archiveDay === (day === '2026-11-30' ? '2026-11-29' : '2026-11-28'), 'excluding current visitor falls back to the preceding day');
    }
    check((await archive.loadScatteredPhotos('NevadaWorld')).cards.length === 1, 'current day layout visible');
    const savedStatus = await archive.getArchiveDayStatus(day);
    check(savedStatus.captures === 1 && savedStatus.worlds === 1 && savedStatus.lastSavedAt > 0, 'status verifies real daily records after saving and after reload');
    parent.postMessage({stage, ok:true}, location.origin);
  } else {
    await new Promise((resolve,reject) => {
      const request = indexedDB.open('echo-visitor-photo-archive', 2);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('captures', {keyPath:'id',autoIncrement:true});
        request.result.createObjectStore('scatteredPhotos', {keyPath:'world'});
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db=request.result, tx=db.transaction(['captures','scatteredPhotos'],'readwrite');
        tx.objectStore('captures').add({blob:new Blob(['legacy']),capturedAt:Date.parse('2026-11-25T00:00:00Z'),width:2,height:3});
        tx.objectStore('scatteredPhotos').put({world:'NevadaWorld',images:[],cards:[{id:1}]});
        tx.oncomplete=()=>{db.close();resolve();}; tx.onerror=()=>reject(tx.error);
      };
    });
    const archive = await import('/src/face/VisitorPhotoArchive.js');
    check((await archive.readArchiveDay('2026-11-25')).captures.length === 1, 'v2 originals preserved');
    check((await archive.readArchiveDay('legacy')).worlds.length === 1, 'undated v2 layouts preserved');
    for (const [day,phase] of [['2026-11-27','one'],['2026-11-27','resume'],['2026-11-28','two'],['2026-11-29','three'],['2026-11-29','resume-three'],['2026-11-30','four'],['2026-11-30','resume-four'],['ddp','ddp'],['ddp','resume-ddp']]) {
      if (phase === 'four') {
        // An empty newer snapshot must not hide the preserved previous layout.
        await new Promise((resolve,reject) => {
          const request=indexedDB.open('echo-visitor-photo-archive',3);
          request.onerror=()=>reject(request.error);
          request.onsuccess=()=>{
            const db=request.result,tx=db.transaction('scatteredPhotos','readwrite');
            tx.objectStore('scatteredPhotos').put({world:'2026-11-30::NevadaWorld',worldName:'NevadaWorld',archiveDay:day,images:[],cards:[]});
            tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);
          };
        });
      }
      localStorage.setItem(key,JSON.stringify({activeDay:day,lastStartedDay:day}));
      await new Promise((resolve,reject)=>{
        const frame=document.createElement('iframe');
        const listener=event=>{if(event.source!==frame.contentWindow)return;window.removeEventListener('message',listener);frame.remove();event.data.ok?resolve():reject(new Error(event.data.error));};
        window.addEventListener('message',listener);frame.src='/?stage='+phase;document.body.append(frame);
      });
    }
    for (const day of ['2026-11-27','2026-11-28','2026-11-29','2026-11-30','ddp']) {
      const records=await archive.readArchiveDay(day);
      check(records.captures.length===1 && records.worlds.length===1, 'four independent daily archives retained');
      check(records.captures[0].archiveDay===day, 'capture tagged with manually selected day');
    }
    check((await archive.listArchiveDays()).length === 7, 'four exhibition days, DDP and both legacy groups');
    const newest = await new Promise((resolve,reject) => {
      const req=indexedDB.open('echo-visitor-photo-archive',3);
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result, tx=db.transaction('captures','readwrite'); let last;
        for(let i=0;i<120;i++) {
          const add=tx.objectStore('captures').add({blob:new Blob(['photo-'+i]),archiveDay:'2026-11-25',capturedAt:i,width:2,height:3});
          add.onsuccess=()=>{last=add.result;};
        }
        tx.oncomplete=()=>{db.close();resolve(last);};tx.onerror=()=>reject(tx.error);
      };
    });
    const recent=await archive.loadRecentVisitorPhotos(3,newest,'2026-11-25');
    check(JSON.stringify(recent.map(x=>x.id))===JSON.stringify([newest-3,newest-2,newest-1]), 'recent-photo cursor stops after three matching originals and excludes current visitor');
    check((await archive.loadVisitorPhoto(newest,'2026-11-25')).id===newest, 'single-photo lookup restores current visitor');
    check(await archive.loadVisitorPhoto(newest,'2026-11-27')===null, 'single-photo lookup cannot leak a different exhibition day');
    await fetch('/result',{method:'POST',body:'passed'});
  }
} catch(error) {
  if(stage) parent.postMessage({stage,ok:false,error:error.stack},location.origin);
  else {await fetch('/result',{method:'POST',body:error.stack});}
}
</script></body></html>`;

test('real IndexedDB upgrades existing records and retains four isolated days across reloads', { skip: !existsSync(chrome), timeout: 60000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), 'echo-idb-test-'));
  const root = fileURLToPath(new URL('../', import.meta.url));
  let complete;
  const result = new Promise(resolve => { complete = resolve; });
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/result') {
      let body = ''; for await (const chunk of req) body += chunk;
      res.end('ok'); complete(body); return;
    }
    if (pathname === '/') { res.writeHead(200, {'Content-Type':'text/html'}); res.end(fixture); return; }
    const path = resolve(root, `.${pathname}`);
    if (!path.startsWith(root.endsWith(sep) ? root : root + sep)) { res.writeHead(403); res.end(); return; }
    try { const content = await readFile(path); res.writeHead(200, {'Content-Type':'text/javascript'}); res.end(content); }
    catch { res.writeHead(404); res.end(); }
  });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const output = await new Promise((resolve, reject) => {
      const child = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
        `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`], { windowsHide: true });
      let errors='', finished = false; child.stderr.on('data',data=>{errors+=data;});
      const timer=setTimeout(()=>{child.kill();reject(new Error('Browser test timed out: '+errors.slice(-1500)));},45000);
      child.on('error',error=>{clearTimeout(timer);reject(error);});
      child.on('close',()=>{if (!finished) { clearTimeout(timer); reject(new Error(errors)); }});
      result.then(output => { finished = true; clearTimeout(timer); child.kill(); resolve(output); });
    });
    assert.equal(output, 'passed');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(profile, {recursive:true,force:true,maxRetries:10,retryDelay:200});
  }
});
