import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createBackend} from '../backend/index.mjs';
import {privateFeed,parseFeed,readFeed} from '../backend/feed.mjs';

const sample='https://calendar.google.com/calendar/ical/sample%40example.invalid/private-fictional/basic.ics';
const now=Date.parse('2032-02-02T10:30:00Z');
const calendar=(events)=>['BEGIN:VCALENDAR','VERSION:2.0','X-WR-TIMEZONE:UTC',...events.map(e=>'BEGIN:VEVENT\n'+e+'\nEND:VEVENT'),'END:VCALENDAR'].join('\n').replaceAll('\n','\r\n');
const review='UID:lighthouse\nDTSTART:20320202T100000Z\nDTEND:20320202T110000Z\nSUMMARY:Light\n house\nDESCRIPTION:Never display this';
test('only a strict Google private feed, no query or redirects', async()=>{
  assert.equal(privateFeed(sample),sample);
  for(const value of [sample.replace('private-fictional','public'),sample+'?key=example',sample.replace('https:','http:'),
      sample.replace('google.com','google.com.example.org'),sample.replace('sample%40example.invalid','%2e%2e'),sample.replace('calendar.google.com','localhost')])
    assert.throws(()=>privateFeed(value));
  await assert.rejects(readFeed(async()=>new Response('',{status:302}),sample,now,new AbortController().signal));
  assert.throws(()=>parseFeed('<html>not a calendar</html>',now));
});
test('recurrences, exclusions, edits, cancellation and all-day',()=>{
  const {rows}=parseFeed(calendar([
    review+'\nRRULE:FREQ=DAILY;COUNT=4\nEXDATE:20320203T100000Z',
    'UID:lighthouse\nRECURRENCE-ID:20320204T100000Z\nDTSTART:20320204T140000Z\nDTEND:20320204T150000Z\nSUMMARY:Moved',
    'UID:lighthouse\nRECURRENCE-ID:20320205T100000Z\nSTATUS:CANCELLED',
    'UID:day\nDTSTART;VALUE=DATE:20320202\nDTEND;VALUE=DATE:20320203\nSUMMARY:Field day'
  ]),now);
  assert.deepEqual(rows.map(r=>r.title),['Field day','Lighthouse','Moved']);
  assert.equal(rows[2].start,Date.parse('2032-02-04T14:00:00Z'));
  assert.equal(new Set(rows.map(r=>r.id)).size,3);
  assert.doesNotMatch(JSON.stringify(rows),/Never display|UID:/);
});
test('a timezone with no embedded definition still follows seasonal offsets',()=>{
  const {rows}=parseFeed(calendar(['UID:west\nDTSTART;TZID=America/New_York:20320314T100000\nDTEND;TZID=America/New_York:20320314T110000\nSUMMARY:Clock']),now);
  assert.equal(rows[0].start,Date.parse('2032-03-14T14:00:00Z'));
});
test('local setup needs only a private link, shared cache updates and maps changes',async t=>{
  const dataDir=await mkdtemp(join(tmpdir(),'dm-feed-test-'));
  const h={};let stamp=now,requests=0;
  const stop=await createBackend({dataDir,handle:(name,fn)=>{h[name]=fn;}},async(url,opt)=>{
    assert.equal(url,sample);assert.equal(opt.method,'GET');assert.equal(opt.redirect,'error');assert.equal(opt.credentials,'omit');
    requests++;
    return new Response(calendar([review.replace('Light\n house','Island '+requests)]));
  },()=>stamp);
  t.after(async()=>{await stop();await rm(dataDir,{recursive:true,force:true});});
  const {link}=await h.setup();
  const res=await fetch(link.replace('/setup/','/start/'),{method:'POST',headers:{origin:new URL(link).origin},body:new URLSearchParams({feed:sample})});
  assert.equal(res.status,200);
  const snap=await h.snapshot();
  assert.equal(snap.rows[0].title,'Island 1');
  assert.doesNotMatch(JSON.stringify(snap),/private-fictional|example.invalid/);
  await h.save({id:snap.rows[0].id,thread:'sample-42',next:'Next',stopped:''});
  stamp+=121000;
  const updated=await h.snapshot();
  assert.equal(updated.rows[0].title,'Island 2');assert.equal(updated.rows[0].bound,true);
  assert.doesNotMatch(await readFile(join(dataDir,'state.json'),'utf8'),/Island 2|DESCRIPTION/);
  assert.equal(requests,2);
  await h.disconnect();
});

test('local proxy sees CONNECT to Google only, never a plaintext calendar link',async t=>{
  const {createServer}=await import('node:http');
  const server=createServer();
  let target='';
  server.on('connect',(req,socket)=>{
    target=req.url;
    socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const offline=async()=>assert.fail('no fallback');
  await assert.rejects(readFeed(offline,sample,now,AbortSignal.timeout(3000),undefined,server.address().port),/network/);
  assert.equal(target,'calendar.google.com:443');
  await assert.rejects(readFeed(offline,sample,now,AbortSignal.timeout(3000),undefined,70000),/network/);
});

test('slow refresh returns cached rows before Host deadline, coalesces and recovers without reconnecting',async t=>{
  const dataDir=await mkdtemp(join(tmpdir(),'dm-stall-test-'));
  const h={};let stamp=now,requests=0,drop;
  const stop=await createBackend({dataDir,handle:(name,fn)=>{h[name]=fn;}},async()=>{
    if(++requests===2) return new Promise((_,reject)=>{drop=reject;});
    return new Response(calendar([review]));
  },()=>stamp);
  t.after(async()=>{await stop();await rm(dataDir,{recursive:true,force:true});});
  const {link}=await h.setup();
  const r=await fetch(link.replace('/setup/','/start/'),{method:'POST',headers:{origin:new URL(link).origin},body:new URLSearchParams({feed:sample})});
  assert.equal(r.status,200);
  const initial=await h.snapshot();
  await h.save({id:initial.rows[0].id,thread:'sample-nav',stopped:'',next:''});
  stamp+=121000;
  const before=Date.now();
  const [a,b]=await Promise.all([h.snapshot(),h.snapshot()]);
  assert.ok(Date.now()-before<2000);
  assert.equal(requests,2);
  assert.equal(a.syncing,true);assert.equal(b.at,initial.at);
  assert.equal(a.rows[0].bound,true);
  drop(new Error('offline'));
  await new Promise(resolve=>setImmediate(resolve));
  const offline=await h.snapshot();
  assert.equal(offline.fault,'network');assert.equal(offline.at,initial.at);
  assert.equal(offline.syncing,false);assert.equal(requests,2);
  stamp+=20001;
  const recovered=await h.snapshot();
  assert.equal(recovered.fault,'');assert.equal(recovered.previousSync,0);
  assert.equal(recovered.rows[0].bound,true);
  stamp+=121000;
  const refreshed=await h.snapshot();
  assert.equal(refreshed.previousSync,recovered.at);assert.ok(refreshed.at>recovered.at);
  assert.equal(requests,4);
});

test('repeated proxy resets keep the prior success time, report failures and retry within two minutes',async t=>{
  const dataDir=await mkdtemp(join(tmpdir(),'dm-network-test-'));
  const h={};let stamp=now,fail=false;
  const stop=await createBackend({dataDir,handle:(name,fn)=>{h[name]=fn;}},async()=>{
    if(fail)throw Object.assign(new Error('must-not-return-this'),{code:'ECONNRESET'});
    return new Response(calendar([review]));
  },()=>stamp);
  t.after(async()=>{await stop();await rm(dataDir,{recursive:true,force:true});});
  const {link}=await h.setup();
  const res=await fetch(link.replace('/setup/','/start/'),{method:'POST',headers:{origin:new URL(link).origin},body:new URLSearchParams({feed:sample})});
  assert.equal(res.status,200);
  const first=await h.snapshot();
  stamp+=121000;fail=true;
  for(let i=1;i<=6;i++){
    const m=await h.snapshot();
    assert.equal(m.at,first.at);assert.deepEqual(m.rows,first.rows);
    assert.equal(m.failures,i);assert.equal(m.fault,'network');
    assert.equal(m.lastFailure.reason,'reset');
    assert.doesNotMatch(JSON.stringify(m),/must-not-return|private-fictional/);
    assert.equal(m.retryAt-stamp,Math.min(120000,20000*2**(i-1)));stamp=m.retryAt;
  }
  fail=false;
  const recovered=await h.snapshot();
  assert.equal(recovered.at,stamp);assert.equal(recovered.retryAt,0);
  assert.equal(recovered.fault,'');assert.equal(recovered.failures,0);
  assert.equal(recovered.lastFailure.reason,'reset');
});
