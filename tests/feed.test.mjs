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
