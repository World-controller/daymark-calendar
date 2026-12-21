import { setupPage, resultPage } from './setup.mjs';
import { privateFeed, readFeed } from './feed.mjs';
import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

const scope = 'https://www.googleapis.com/auth/calendar.events.readonly';
const tokenURL = 'https://oauth2.googleapis.com/token';
const rand = () => randomBytes(32).toString('base64url');
const minute = 60000;
const fail = code => { throw new Error(code); };
const faults = new Set(['reauthorize', 'permission', 'calendar', 'busy', 'network', 'format']);
export function parseThread(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const clean = text.match(/^thread:\/\/([a-zA-Z0-9_-]{1,256})(?:\?hostId=local)?$/)?.[1] ?? text;
  return /^[a-zA-Z0-9_-]{1,256}$/.test(clean) ? clean : fail('invalid_thread');
}

export function eventRow(item, now) {
  if (!item.id || item.status === 'cancelled' || item.eventType === 'workingLocation' ||
      item.attendees?.some(a => a.self && a.responseStatus === 'declined')) return;
  const title = String(item.summary ?? '').replace(/[\u0000-\u001f\u202a-\u202e]/g, ' ').trim().slice(0,200);
  if (item.start?.date && item.end?.date)
    return {id:item.id, title, date:item.start.date, until:item.end.date};
  const start = Date.parse(item.start?.dateTime), end = Date.parse(item.end?.dateTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= now || start >= end) return;
  return {id:item.id, title, start, end};
}

async function request(http, url, options, signal) {
  const r = await http(url, {...options, redirect:'error',
    signal:AbortSignal.any([signal, AbortSignal.timeout(12000)])});
  if (!r.ok) {
    if (r.status === 401 || r.status === 400) fail('reauthorize');
    if (r.status === 403) fail('permission');
    if (r.status === 404) fail('calendar');
    if (r.status === 429 || r.status >= 500) fail('busy');
    fail('network');
  }
  return r.json();
}

async function token(http, fields, signal) {
  const response = await request(http, tokenURL, {method:'POST',body:new URLSearchParams(fields)},signal);
  if (!response.access_token || (response.scope && !response.scope.split(' ').includes(scope))) fail('permission');
  return response;
}

// Google expands recurrences. Keep only the minimum UI projection and never write event bodies to disk.
export async function listEvents(http, auth, access, now, signal) {
  const calendar = encodeURIComponent(auth.calendar);
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/'+calendar+'/events');
  url.search = new URLSearchParams({singleEvents:'true', orderBy:'startTime', showDeleted:'false',
    timeMin:new Date(now).toISOString(), maxResults:'50',
    fields:'timeZone,nextPageToken,items(id,status,eventType,summary,start(date,dateTime),end(date,dateTime),attendees(self,responseStatus))'});
  const rows = new Map();
  let zone = 'UTC', more = false;
  for (let page=0;page<5;page++) {
    const result = await request(http, url.href, {headers:{Authorization:'Bearer '+access}},signal);
    zone = result.timeZone || zone;
    for (const item of result.items || []) {
      const row = eventRow(item, now);
      if (row) rows.set(row.id,row);
    }
    more = Boolean(result.nextPageToken);
    if (!more || [...rows.values()].filter(r => r.start > now).length >= 8) break;
    url.searchParams.set('pageToken', result.nextPageToken);
  }
  return {rows:[...rows.values()], zone, more};
}

function authWindow(http, onGrant, clock) {
  const nonce = rand(), state = rand(), verifier = rand();
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  let origin, client, used = false, english = false;
  const expires=clock()+5*minute;
  const expired=()=>clock()>=expires;
  const life = new AbortController();
  const server = createServer(async (req,res) => {
    let isCallback=false;
    const reply = (status, content) => {
      res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
        // no-referrer makes browsers send Origin: null on form POST. Keep strict origin checks.
        'Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; base-uri 'none'"});
      res.end(content);
    };
    try {
      if ('http://'+req.headers.host !== origin || used) return reply(403,'Expired');
      const url = new URL(req.url,origin);
      if (url.origin !== origin) return reply(403,'Invalid request');
      if (expired()) return reply(410,resultPage(english,'expired'));
      if (req.method==='GET' && url.pathname==='/setup/'+nonce && !client) {
        const lang=url.searchParams.get('lang');
        english=lang ? lang==='en' : /^en/i.test(req.headers['accept-language'] || '');
        return reply(200,setupPage(nonce,english));
      }
      if (req.method==='POST' && url.pathname==='/start/'+nonce && req.headers.origin!==origin)
        return reply(403,resultPage(english,'origin'));
      if (req.method==='POST' && url.pathname==='/start/'+nonce && req.headers.origin===origin &&
          req.headers['content-type']?.startsWith('application/x-www-form-urlencoded') && !client) {
        let body='';
        for await (const chunk of req) {
          body+=chunk;
          if (body.length>4096) return reply(413,'Too large');
        }
        const data=new URLSearchParams(body);
        if (expired()) return reply(410,resultPage(english,'expired'));
        if (used || client) return reply(409,'Already in use');
        english=data.get('lang')==='en';
        if (data.has('feed')) {
          const address=data.get('feed').trim();
          let feed;
          try { feed=privateFeed(address); }
          catch {
            const reason=address.startsWith('https://calendar.google.com/calendar/embed') ? 'embed'
              : address.includes('/public/basic.ics') ? 'public' : 'invalid';
            return reply(400,resultPage(english,reason,nonce));
          }
          const port=data.get('proxyPort')?.trim();
          if (port && (!/^\d{4,5}$/.test(port) || +port<1024 || +port>65535))
            return reply(400,resultPage(english,'port',nonce));
          const auth=port?{feed,proxyPort:+port}:{feed};
          used=true;isCallback=true;
          try {
            const initial=await readFeed(http,feed,clock(),life.signal,undefined,auth.proxyPort);
            await onGrant(auth,null,initial);
            return reply(200,resultPage(english,'success'));
          } catch (error) {
            const reason=['network','format','busy'].includes(error.message)?error.message:'feed';
            return reply(400,resultPage(english,reason));
          }
        }
        const client_id=data.get('id')?.trim(), client_secret=data.get('secret')?.trim();
        const calendar=data.get('calendar')?.trim() || 'primary';
        if (!/^[\w-]{1,220}\.apps\.googleusercontent\.com$/.test(client_id || '') ||
            !client_secret || client_secret.length>512 || !/^[^/\s?#]{1,320}$/.test(calendar) ||
            calendar==='.' || calendar==='..' || client) return reply(400,resultPage(english,'oauth',nonce));
        client={client_id,client_secret,calendar};
        const params=new URLSearchParams({client_id, redirect_uri:origin+'/callback', response_type:'code',
          scope,state,code_challenge:challenge,code_challenge_method:'S256',access_type:'offline',prompt:'consent'});
        res.writeHead(303,{Location:'https://accounts.google.com/o/oauth2/v2/auth?'+params,
          'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}); res.end(); return;
      }
      if (req.method!=='GET' || url.pathname!=='/callback' || !client ||
          url.searchParams.get('state')!==state) return reply(403,'Invalid request');
      used=true;isCallback=true;
      const code=url.searchParams.get('code');
      if (!code) fail('denied');
      const {calendar,...credentials}=client;
      const result=await token(http,{...credentials,grant_type:'authorization_code',
        code,redirect_uri:origin+'/callback',code_verifier:verifier},life.signal);
      if (!result.refresh_token) fail('denied');
      await onGrant({...client, refresh_token:result.refresh_token},result);
      reply(200,resultPage(english,'success'));
    } catch {
      if (!res.headersSent) reply(400,resultPage(english,'oauth'));
    } finally {
      if (isCallback) stop();
    }
  });
  const stop = () => { clearTimeout(timer);life.abort();server.close();server.closeIdleConnections(); };
  // After the 5-minute deadline only serve an expiry notice, never accept new grants.
  const timer=setTimeout(stop,10*minute);
  timer.unref();
  return new Promise((resolve,reject)=>{
    server.once('error',()=>{stop();reject(new Error('loopback'));});
    server.listen(0,'127.0.0.1',()=>{
      origin='http://127.0.0.1:'+server.address().port;
      resolve({link:origin+'/setup/'+nonce,stop,active:()=>!life.signal.aborted && !expired()});
    });
  });
}

// Test seams are ordinary module parameters, never RPC arguments.
export async function createBackend(ctx, http = fetch, clock = Date.now) {
  const path=join(ctx.dataDir,'state.json');
  await mkdir(ctx.dataDir,{recursive:true,mode:0o700});
  let disk={links:[]};
  try { disk=JSON.parse(await readFile(path,'utf8')); }
  catch(e) { if (e.code!=='ENOENT') throw new Error('Cannot read Daymark state'); }
  if (!Array.isArray(disk.links)) fail('invalid_state');
  let queue=Promise.resolve(),closed=false;
  function serial(fn) {
    const work=queue.then(()=>{if(closed) fail('closed'); return fn();});
    queue=work.catch(()=>{});
    return work;
  }
  async function store(next) {
    const tmp=path+'.'+rand()+'.tmp';
    try {
      await writeFile(tmp, JSON.stringify(next),{mode:0o600,flag:'wx'});
      await rename(tmp,path);
      disk=next;
    } finally {await rm(tmp,{force:true});}
  }

  let wizard, access, cache, inflight, fault, retries=0, nextTry=0, previousSync=0;
  let lastFailure;
  let life=new AbortController();
  function reset() {
    life.abort();life=new AbortController();
    access=cache=inflight=fault=lastFailure=undefined;
    nextTry=retries=previousSync=0;
  }
  function remember(result) {
    access={bearer:result.access_token,until:clock()+Math.max(0,Number(result.expires_in || 3600)-90)*1000};
  }

  async function refresh(auth, signal) {
    const now=clock();
    const {client_id,client_secret,refresh_token}=auth;
    try {
      if (auth.feed) {
        const etag=cache && now-cache.fetched<30*minute && cache.rows.some(row=>row.start>now) ? cache.etag : null;
        const result=await readFeed(http,auth.feed,now,signal,etag,auth.proxyPort);
        if (signal.aborted) return;
        previousSync=fault?0:cache?.at || 0;
        cache=result?{...result,fetched:now,at:clock()}:{...cache,at:clock()};
        retries=0;nextTry=clock()+2*minute;fault=undefined;
        return;
      }
      for (let attempt=0;attempt<2;attempt++) {
        if (!access || access.until<=now) {
          const result=await token(http,{client_id,client_secret,refresh_token,grant_type:'refresh_token'},signal);
          if (signal.aborted) return;
          remember(result);
        }
        try {
          const result=await listEvents(http,auth,access.bearer,now,signal);
          if (signal.aborted) return;
          previousSync=fault?0:cache?.at || 0;
          cache={...result,at:clock()};
          retries=0;nextTry=clock()+minute;fault=undefined;
          return;
        } catch(e) {
          if (signal.aborted) return;
          if (attempt || e.message!=='reauthorize') throw e;
          access=undefined;
        }
      }
    } catch(e) {
      if (signal.aborted) return;
      fault=faults.has(e.message) ? e.message : 'network';
      previousSync=0;
      const network=fault==='network';
      const reason=['timeout','reset','refused','dns','tls','transport'].includes(e.reason)?e.reason:fault;
      lastFailure={at:clock(),reason};
      // Keep the last good data and time; retry transport failures within two minutes.
      nextTry=lastFailure.at+Math.min(network?2*minute:15*minute,(network?20000:minute)*2**Math.min(retries++,6));
    }
  }
  function key(id) {
    if (typeof id!=='string' || !cache?.rows.some(x=>x.id===id)) fail('event_expired');
    return id;
  }
  function text(value) {
    if (typeof value!=='string' || value.length>500) fail('invalid_note');
    return value.trim();
  }

  ctx.handle('setup',()=>serial(async()=>{
    if (wizard?.active()) return {link:wizard.link};
    wizard?.stop();
    const session=await authWindow(http,(auth,tokens,initial)=>serial(async()=>{
      if (wizard!==session || !session.active()) fail('cancelled');
      // A fresh connection never inherits another calendar's shortcuts.
      await store({auth,links:[]});
      reset();
      if (initial) {
        cache={...initial,fetched:clock(),at:clock()};
        nextTry=clock()+2*minute;
      } else remember(tokens);
    }),clock);
    wizard=session;
    return {link:session.link};
  }));
  ctx.handle('snapshot',async()=>{
    if (!disk.auth) return {connected:false};
    if (clock()>=nextTry && !inflight) {
      const signal=life.signal;
      inflight=refresh(disk.auth,signal).finally(()=>{if (!signal.aborted) inflight=undefined;});
    }
    // Host 0.52 kills the entire backend after a 10 s invoke. Share the refresh
    // but don't hold the RPC open while Google, the proxy or pagination is slow.
    if (inflight) {
      let timer;
      try {
        await Promise.race([inflight,new Promise(resolve=>{timer=setTimeout(resolve,250);})]);
      } finally {clearTimeout(timer);}
    }
    if (!disk.auth) return {connected:false};
    const rows=(cache?.rows || []).map(r=>{
      const link=disk.links.find(l=>l.id===r.id);
      return {...r,bound:Boolean(link?.thread),stopped:link?.stopped || '',next:link?.next || ''};
    });
    return {connected:true,rows,at:cache?.at || 0,previousSync,syncing:!!inflight,zone:cache?.zone || 'UTC',
      more:Boolean(cache?.more),fault:fault || '',lastFailure:lastFailure||null,failures:retries,retryAt:fault?nextTry:0};
  });
  ctx.handle('readLink',({id})=>{
    key(id);
    const entry=disk.links.find(l=>l.id===id);
    return {thread:entry?.thread || ''};
  });
  ctx.handle('save',params=>serial(async()=>{
    const id=key(params.id), thread=parseThread(params.thread);
    const stopped=text(params.stopped), next=text(params.next);
    const links=disk.links.filter(l=>l.id!==id);
    if (thread || stopped || next) links.push({id,thread,stopped,next});
    await store({...disk,links});
    return {saved:true};
  }));
  ctx.handle('disconnect',()=>serial(async()=>{
    wizard?.stop();wizard=undefined;
    await rm(path,{force:true});
    disk={links:[]};reset();
    return {connected:false};
  }));
  return async ()=>{
    closed=true;life.abort();wizard?.stop();
    await queue;
  };
}

export function activate(ctx) { return createBackend(ctx); }
