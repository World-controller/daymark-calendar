import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,stat,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createBackend,parseThread,listEvents,eventRow} from '../backend/index.mjs';
import {timeline} from '../src/view.mjs';

const now=Date.parse('2032-02-02T10:30:00Z');
const event={id:'sample-event',summary:'Lighthouse design review',start:{dateTime:'2032-02-02T10:00:00Z'},end:{dateTime:'2032-02-02T11:00:00Z'}};
const scope='https://www.googleapis.com/auth/calendar.events.readonly';

test('overlap, exact end, idle time, calendar-local all-day, next day',()=>{
  const a=eventRow(event,now), b={id:'b',start:now,end:now+1},c={id:'c',start:a.end+10,end:a.end+20};
  const all={date:'2032-02-03',until:'2032-02-04'};
  const rows=[c,a,b,all];
  assert.deepEqual(timeline(rows,now).active,[b,a]);
  assert.deepEqual(timeline(rows,now+1).active,[a]);
  assert.equal(timeline(rows,a.end).active.length,0);
  assert.deepEqual(timeline(rows,a.end).future,[c]);
  assert.deepEqual(timeline(rows,now,'Pacific/Kiritimati').all,[all]);
  assert.deepEqual(timeline(rows,now,'UTC').all,[]);
  assert.deepEqual(timeline(rows,c.end).future,[]);
});
test('filters canceled, declined, working-location and invalid dates',()=>{
  for(const attrs of [{status:'cancelled'},{attendees:[{self:true,responseStatus:'declined'}]},{eventType:'workingLocation'},{end:{}},{id:''}])
    assert.equal(eventRow({...event,...attrs},now),undefined);
  assert.equal(eventRow(event,Date.parse(event.end.dateTime)),undefined);
  assert.equal(eventRow({...event,description:'not needed',location:'not needed'},now).description,undefined);
});
test('only local thread IDs, not arbitrary destinations',()=>{
  assert.equal(parseThread('thread://fictional-id?hostId=local'),'fictional-id');
  assert.equal(parseThread('Case_X1'),'Case_X1');
  for (const s of ['https://example.org','javascript:xx','../../config','thread://a?hostId=remote','a b'])
    assert.throws(()=>parseThread(s));
});
test('read-only pagination, recurrence expansion, minimal fields and no duplicates',async()=>{
  const urls=[];
  const result=await listEvents(async(url,opts)=>{
    urls.push(new URL(url));
    assert.equal(opts.method??'GET','GET');
    assert.equal(opts.redirect,'error');
    return Response.json({items:[event],nextPageToken:urls.length===1?'example-page':undefined});
  },{calendar:'primary'},'example',now,new AbortController().signal);
  assert.equal(urls.length,2);
  assert.equal(urls[1].searchParams.get('pageToken'),'example-page');
  assert.equal(urls[0].searchParams.get('singleEvents'),'true');
  assert.doesNotMatch(urls[0].searchParams.get('fields'),/description|location|email/i);
  assert.equal(result.rows.length,1);
});

async function fixture(t){
  const dataDir=await mkdtemp(join(tmpdir(),'daymark-test-'));
  let calls=0, grants=0, offline=false, time=now, stop;
  const handlers={}, path=join(dataDir,'state.json');
  const fake=async(url,opts)=>{
    if(url==='https://oauth2.googleapis.com/token'){
      grants++;
      const fields=opts.body;
      if(fields.get('grant_type')==='authorization_code'){
        assert.equal(createHash('sha256').update(fields.get('code_verifier')).digest('base64url'),challenge);
      }else assert.equal(fields.get('refresh_token'),'fixture-refresh');
      return Response.json({scope,access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600});
    }
    assert.equal(new URL(url).host,'www.googleapis.com');
    calls++;
    if(offline)return new Response('',{status:503});
    return Response.json({items:[{...event,summary:'Fictional '+calls}],timeZone:'UTC'});
  };
  const start=async()=>{stop=await createBackend({dataDir,handle:(name,fn)=>{handlers[name]=fn;}},fake,()=>time);};
  await start();
  t.after(async()=>{await stop();await rm(dataDir,{recursive:true,force:true});});
  let challenge;
  const connect=async()=>{
    const {link}=await handlers.setup();
    assert.equal(new URL(link).hostname,'127.0.0.1');
    const origin=new URL(link).origin;
    assert.equal((await fetch(link)).status,200);
    const start=link.replace('/setup/','/start/');
    const send=origin=>fetch(start,{method:'POST',redirect:'manual',headers:{origin},
      body:new URLSearchParams({id:'fixture.apps.googleusercontent.com',secret:'fictional-only',calendar:'primary'})});
    assert.equal((await send('https://example.org')).status,403);
    const location=new URL((await send(origin)).headers.get('location'));
    assert.equal(location.origin,'https://accounts.google.com');
    assert.equal(location.searchParams.get('scope'),scope);
    assert.equal(location.searchParams.get('code_challenge_method'),'S256');
    assert.equal(location.searchParams.has('client_secret'),false);
    challenge=location.searchParams.get('code_challenge');
    const cb=location.searchParams.get('redirect_uri');
    assert.equal((await fetch(cb+'?code=fake&state=wrong')).status,403);
    const reply=await fetch(cb+'?code=fake&state='+location.searchParams.get('state'));
    assert.equal(reply.status,200);await reply.text();
  };
  return {handlers,path,connect,counts:()=>[calls,grants],advance:()=>{time+=61000;},
    restart:async()=>{await stop();await start();},offline:()=>{offline=true;}};
}

test('real loopback, simulated consent/token, no Google traffic before consent; coalesced refresh',async t=>{
  const f=await fixture(t),h=f.handlers;
  assert.deepEqual(await h.snapshot(),{connected:false});
  assert.deepEqual(f.counts(),[0,0]);
  await f.connect();
  const [data]=await Promise.all([h.snapshot(),h.snapshot(),h.snapshot()]);
  assert.deepEqual(f.counts(),[1,1]);
  assert.doesNotMatch(JSON.stringify(data),/fixture|fictional-only/i);
  assert.equal(data.rows[0].title,'Fictional 1');
  f.advance();
  assert.equal((await h.snapshot()).rows[0].title,'Fictional 2');
  f.offline();f.advance();
  assert.equal((await h.snapshot()).fault,'busy');
  assert.equal((await h.snapshot()).rows[0].title,'Fictional 2');
  assert.deepEqual(f.counts(),[3,1]);
});

test('binding and notes survive restart, token refresh, unlink and erase',async t=>{
  const f=await fixture(t), h=f.handlers,id=event.id;
  await f.connect();await h.snapshot();
  const input={id,thread:'thread://sample-42?hostId=local',stopped:'Panel A',next:'Panel B'};
  await assert.rejects(h.save({...input,id:'unknown'}));
  await assert.rejects(h.save({...input,next:'x'.repeat(501)}));
  await h.save(input);
  if(process.platform!=='win32')assert.equal((await stat(f.path)).mode & 0o777,0o600);
  assert.doesNotMatch(await readFile(f.path,'utf8'),/Fictional 1|fixture-access/);
  await f.restart();
  const data=await h.snapshot();
  assert.deepEqual(f.counts(),[2,2]);
  assert.equal(data.rows[0].stopped,'Panel A');
  assert.equal(data.rows[0].next,'Panel B');
  assert.equal((await h.readLink({id})).thread,'sample-42');
  await h.save({id,thread:'',next:'',stopped:''});
  assert.equal((await h.snapshot()).rows[0].bound,false);
  await h.disconnect();
  await assert.rejects(stat(f.path),{code:'ENOENT'});
  assert.deepEqual(await h.snapshot(),{connected:false});
});
