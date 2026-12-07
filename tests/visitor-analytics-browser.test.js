import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createVisitorAnalyticsHandler } from '../tools/visitor-analytics.mjs';
const chrome = process.env.ECHO_TEST_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const fixture = `<!doctype html><script type="module">
import { VisitorAnalytics } from '/src/analytics/VisitorAnalytics.js';
try {
 const logger = new VisitorAnalytics({day:'2026-11-28'});
 logger.start(); logger.enterWorld('nevada'); logger.enterWorld('nevada');
 const costs=[];
 for(let i=0;i<100;i++) { const before=performance.now(); logger.event('click','object:Timer'); costs.push(performance.now()-before); }
 logger.end('completed'); logger.beacon();
 let report;
 for(let i=0;i<160;i++) {
   report=await fetch('/__echo/analytics/report').then(r=>r.json());
   if(report.rows[0]?.clicks===100 && report.completed===1 && logger.pending.size===0) break;
   await new Promise(resolve=>setTimeout(resolve,100));
 }
 if(report.sessions!==1 || report.completed!==1 || report.rows[0].clicks!==100 || report.reach.nevada!==1) throw new Error(JSON.stringify(report));
 if(logger.pending.size) throw new Error('Worker failed to acknowledge disk save');
 const frame=document.createElement('iframe');frame.src='/visitor-analytics.html';document.body.append(frame);
 let rendered=false;
 for(let i=0;i<50;i++) {
   if(frame.contentDocument?.querySelector('#stats strong')?.textContent==='1') {rendered=true;break;}
   await new Promise(resolve=>setTimeout(resolve,100));
 }
 if(!rendered) throw new Error('Report dashboard did not display the saved session');
 costs.sort((a,b)=>a-b);
 await fetch('/result',{method:'POST',body:JSON.stringify({passed:true,p95Ms:costs[95],maxMs:costs[99],events:report.rows[0].clicks})});
} catch(error) { await fetch('/result',{method:'POST',body:JSON.stringify({error:error.stack})}); }
</script>`;
test('real browser worker batches, deduplicates beacon retries and keeps event overhead small', {skip:!existsSync(chrome),timeout:30000}, async () => {
 const directory=await mkdtemp(join(tmpdir(),'echo-ux-browser-')), profile=join(directory,'profile');
 const root=fileURLToPath(new URL('../',import.meta.url)), handler=createVisitorAnalyticsHandler(directory);
 let complete, child, rejectedOnce = false;
 const result=new Promise(resolve=>{complete=resolve;});
 const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname === '/__echo/analytics/events' && !rejectedOnce) {
    rejectedOnce=true; for await(const chunk of req) {} res.writeHead(503);res.end('temporary outage');return;
  }
  if(await handler(req,res,pathname)) return;
  if(pathname==='/result') {let body='';for await(const chunk of req)body+=chunk;res.end('ok');complete(body);return;}
  if(pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end(fixture);return;}
  const path=resolve(root,'.'+pathname);
  if(!path.startsWith(root.endsWith(sep)?root:root+sep)){res.writeHead(403);res.end();return;}
  try{res.writeHead(200,{'Content-Type':path.endsWith('.html')?'text/html':'text/javascript'});res.end(await readFile(path));}catch{res.end();}
 });
 try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const output=await new Promise((resolve,reject)=>{
   child=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true});
   let errors='';child.stderr.on('data',chunk=>{errors+=chunk;});
   const timer=setTimeout(()=>reject(new Error('Browser timeout: '+errors.slice(-800))),20000);
   child.on('error',error=>{clearTimeout(timer);reject(error);});
   result.then(value=>{clearTimeout(timer);resolve(value);});
  });
  const metrics=JSON.parse(output);assert.equal(metrics.passed,true,metrics.error);
  assert.ok(metrics.p95Ms<3,JSON.stringify(metrics));
  console.log('Analytics worker browser metrics',metrics);
  await writeFile(new URL('../artifacts/qa/visitor-analytics-performance.json',import.meta.url),JSON.stringify(metrics,null,2));
 } finally {child?.kill();await new Promise(resolve=>server.close(resolve));await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:200});}
});
