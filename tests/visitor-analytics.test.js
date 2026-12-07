import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { validateEvents, summarizeEvents, createVisitorAnalyticsHandler } from '../tools/visitor-analytics.mjs';
const sid = '11111111-1111-4111-8111-111111111111';
function event(seq, type, target = '', world = '', elapsed = seq * 1000) {
  return { id: `${sid}:${seq}`, session: sid, seq, at: 1000000 + elapsed, elapsed, day: '2026-11-28', type, world, target };
}
test('retries deduplicate and out-of-order batches preserve progress and dwell', () => {
  const a = event(1,'session_start'), b = event(2,'stage','CAMERA'), c = event(3,'world_enter','','nevada'),
    d = event(4,'click','object:Data Center','nevada'), e = event(5,'world_enter','','kobe'), f = event(6,'session_end','completed','kobe');
  const result = summarizeEvents([e,f,c,d,a,b,c,d], 2000000);
  assert.equal(result.sessions,1); assert.equal(result.completed,1); assert.equal(result.dropoutRate,0);
  assert.equal(result.clicks['nevada / object:Data Center'],1);
  assert.deepEqual(result.reach,{nevada:1,kobe:1});
  assert.equal(result.rows[0].lastWorld,'kobe');
  assert.deepEqual(result.rows[0].worldTimeMs,{nevada:2000,kobe:1000});
});
test('active sessions and operator day changes do not count as visitor abandonment', () => {
  const active = event(1,'session_start');
  assert.equal(summarizeEvents([active],active.at+1000).dropoutRate,null);
  const idle = event(2,'session_end','idle_timeout','',80000);
  const report = summarizeEvents([active,idle],2000000);
  assert.equal(report.dropoutRate,1); assert.equal(report.rows[0].activeEstimateMs,10000);
  assert.equal(summarizeEvents([active,event(2,'session_end','operator_day_change')],2000000).dropoutRate,null);
});
test('logs reject malformed IDs and path traversal and strip unrelated fields', () => {
  assert.throws(() => validateEvents([{...event(1,'click'),day:'../../secret'}]));
  assert.throws(() => validateEvents([{...event(1,'click'),id:'wrong'}]));
  assert.throws(() => validateEvents([{...event(1,'click'),world:'unknown'}]));
  assert.equal(validateEvents([{...event(1,'click'),photo:'never write this'}])[0].photo,undefined);
});
test('local disk survives handler restart, handles Unicode chunks and filters rehearsal', async () => {
  const directory = await mkdtemp(join(tmpdir(),'echo-ux-unit-'));
  const request = async (handler, method, path, value, origin = 'http://localhost:5180') => {
    const bytes = Buffer.from(value ? JSON.stringify(value) : '');
    const req = Readable.from([...bytes].map(byte => Buffer.from([byte])));
    Object.assign(req,{method,url:path,headers:{host:'localhost:5180',origin,'content-type':'application/json'}});
    let status,body;
    const res = {writeHead(code){status=code;},end(value){body=value;}};
    await handler(req,res,path.split('?')[0]); return {status,body:JSON.parse(body)};
  };
  try {
    let handler = createVisitorAnalyticsHandler(directory);
    assert.equal((await request(handler,'POST','/__echo/analytics/events',[event(1,'session_start')],'http://evil')).status,403);
    const events = [event(1,'session_start'),event(2,'click','object:사진','nevada'),event(3,'session_end','completed','nevada')];
    assert.equal((await request(handler,'POST','/__echo/analytics/events',events)).status,200);
    await request(handler,'POST','/__echo/analytics/events',events);
    const rehearsal = {...event(1,'session_start'),day:'rehearsal',session:sid.replaceAll('1','2')}; rehearsal.id=`${rehearsal.session}:1`;
    await request(handler,'POST','/__echo/analytics/events',[rehearsal]);
    const ddp = [event(1,'session_start'), event(2,'session_end','idle_timeout','nevada')].map(row => {
      const session = sid.replaceAll('1','3'); return {...row, day:'ddp', session, id:`${session}:${row.seq}`};
    });
    assert.equal((await request(handler,'POST','/__echo/analytics/events',ddp)).status,200);
    handler = createVisitorAnalyticsHandler(directory);
    const ddpReport = await request(handler,'GET','/__echo/analytics/report?day=ddp&raw=1');
    assert.equal(ddpReport.body.sessions,1);
    assert.equal(ddpReport.body.dropoutRate,1);
    assert.ok(ddpReport.body.events.every(row => row.day === 'ddp'));
    assert.ok((await readFile(join(directory,'visitor-logs','ddp.jsonl'),'utf8')).includes('idle_timeout'));
    const result = await request(handler,'GET','/__echo/analytics/report?day=exhibition&raw=1');
    assert.equal(result.body.sessions,1); assert.equal(result.body.events.length,3);
    assert.equal(result.body.dropoutRate,0);
    assert.equal(result.body.clicks['nevada / object:사진'],1);
    assert.ok((await readFile(join(directory,'visitor-logs','2026-11-28.jsonl'),'utf8')).includes('사진'));
  } finally { await rm(directory,{recursive:true,force:true}); }
});
