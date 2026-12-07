import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const chrome = process.env.ECHO_TEST_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const fixture = `<!doctype html><meta charset="utf-8"><body><script type="module">
import { WebcamBeautyRenderer } from '/src/face/WebcamBeauty.js';
try {
 const check=(value,message)=>{if(!value)throw Error(message);};
 const source=document.createElement('canvas');source.width=source.height=200;
 const ctx=source.getContext('2d'), data=ctx.createImageData(200,200);
 for(let y=0;y<200;y++)for(let x=0;x<200;x++){const i=(y*200+x)*4;data.data.set([x,y,80,255],i);}ctx.putImageData(data,0,0);
 const points=Array.from({length:468},()=>({x:.5,y:.5}));
 for(const [i,x,y] of [[33,.3,.35],[133,.4,.35],[362,.6,.35],[263,.7,.35],[172,.25,.65],[397,.75,.65],[234,.2,.5],[454,.8,.5]])points[i]={x,y};
 const renderer=new WebcamBeautyRenderer(), output=document.createElement('canvas');output.width=output.height=200;
 const read=(settings,x,y)=>{output.getContext('2d').drawImage(renderer.render(source,points,settings),0,0);return [...output.getContext('2d').getImageData(x,y,1,1).data];};
 const neutral={faceSlim:0,eyeSize:0};
 const corner=read(neutral,10,20);check(Math.abs(corner[0]-10)<2 && Math.abs(corner[1]-20)<2,'rotation and mirroring preserved');
 const rawEye=read(neutral,78,70)[0], bigEye=read({faceSlim:0,eyeSize:100},78,70)[0], smallEye=read({faceSlim:0,eyeSize:-50},78,70)[0];
 check(bigEye<rawEye && smallEye>rawEye,'eye control expands and contracts around eye centers: '+JSON.stringify({rawEye,bigEye,smallEye}));
 const rawCheek=read(neutral,50,130)[0], slimCheek=read({faceSlim:100,eyeSize:0},50,130)[0];
 check(slimCheek<rawCheek-5,'jaw pixels shift inward');
 check(JSON.stringify(read({faceSlim:100,eyeSize:100},10,20))===JSON.stringify(corner),'background outside face stays unchanged');
 renderer.dispose();
 const frame=document.createElement('iframe');frame.src='/webcam-tool.html';document.body.append(frame);
 for(let i=0;i<80 && !frame.contentDocument?.querySelector('[aria-label="얼굴 갸름하게"]');i++)await new Promise(r=>setTimeout(r,50));
 const doc=frame.contentDocument, slim=doc.querySelector('[aria-label="얼굴 갸름하게"]'), eye=doc.querySelector('[aria-label="눈 크기"]');
 check(slim && eye,'offline webcam studio contains both controls: '+JSON.stringify([...doc.querySelectorAll('input[type=range]')].map(e=>e.getAttribute('aria-label'))));
 slim.value='55';slim.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));
 eye.value='30';eye.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));
 check(doc.querySelector('#summary').textContent.includes('갸름 55% · 눈 30%'),'slider preview updates');
 await fetch('/result',{method:'POST',body:JSON.stringify({passed:true,rawEye,bigEye,smallEye,rawCheek,slimCheek})});
} catch(error) {await fetch('/result',{method:'POST',body:JSON.stringify({error:error.stack})});}
</script>`;
test('real WebGL deforms face regions and offline studio exposes both controls', {skip:!existsSync(chrome),timeout:30000}, async () => {
 const directory=await mkdtemp(join(tmpdir(),'echo-ux-browser-')), profile=join(directory,'profile');
 const root=fileURLToPath(new URL('../',import.meta.url));
 let complete, child;
 const result=new Promise(resolve=>{complete=resolve;});
 const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/result') {let body='';for await(const chunk of req)body+=chunk;res.end('ok');complete(body);return;}
  if(pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end(fixture);return;}
  if(pathname==='/exhibition-settings.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end('');return;}
  const path=resolve(root,pathname.startsWith('/src/')?'.'+pathname:'dist'+pathname);
  if(!path.startsWith(root.endsWith(sep)?root:root+sep)){res.writeHead(403);res.end();return;}
  try{res.writeHead(200,{'Content-Type':path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript'});res.end(await readFile(path));}catch{res.end();}
 });
 try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const output=await new Promise((resolve,reject)=>{
   child=spawn(chrome,['--headless=new','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true});
   let errors='';child.stderr.on('data',chunk=>{errors+=chunk;});
   const timer=setTimeout(()=>reject(new Error('Browser timeout: '+errors.slice(-800))),20000);
   child.on('error',error=>{clearTimeout(timer);reject(error);});
   result.then(value=>{clearTimeout(timer);resolve(value);});
  });
  const metrics=JSON.parse(output);assert.equal(metrics.passed,true,metrics.error);

  console.log('Beauty browser metrics',metrics);
  await writeFile(new URL('../artifacts/qa/webcam-beauty-results.json',import.meta.url),JSON.stringify(metrics,null,2));
 } finally {child?.kill();await new Promise(resolve=>server.close(resolve));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:200});}
});
