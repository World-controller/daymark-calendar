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
const faults = new Set(['reauthorize', 'permission', 'calendar', 'busy', 'network']);
const html = (title, content) => '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Daymark</title><style>body{background:#f2f5f4;color:#163832;font:16px/1.6 system-ui;margin:7vh auto;padding:20px;max-width:520px}main{background:white;padding:28px;border:1px solid #d3e1db;border-radius:20px}label,input{display:block}label{margin:14px 0}input,button{font:inherit;padding:8px;border:1px solid #91b4aa;border-radius:9px;box-sizing:border-box;width:100%}button{background:#146d5b;color:white}</style><main><b>DAYMARK / Google Calendar</b><h2>'+title+'</h2>'+content+'</main></html>';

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
  let origin, client, used = false;
  const life = new AbortController();
  const server = createServer(async (req,res) => {
    let isCallback=false;
    const reply = (status, content) => {
      res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
        'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; base-uri 'none'"});
      res.end(content);
    };
    try {
      if ('http://'+req.headers.host !== origin || used) return reply(403,'Expired');
      const url = new URL(req.url,origin);
      if (url.origin !== origin) return reply(403,'Invalid request');
      if (req.method==='GET' && url.pathname==='/setup/'+nonce && !client) {
        return reply(200,html('连接只读日历 · Read only',
          '<p>无需开发者账号 · No developer account needed</p>'+
          '<p>打开 Google 日历网页版 → 设置 → 选择日历 → 整合日历 → 复制「iCal 格式的私密网址」。</p>'+
          '<p>Google Calendar → Settings → your calendar → Integrate calendar → Secret address in iCal format.</p>'+
          '<p><b>仅在本机粘贴，勿分享或发到聊天。持有链接者可读取整个日历。<br>Keep it private: anyone with the link can read the full calendar.</b></p>'+
          '<form action="/start/'+nonce+'" method="post" autocomplete="off">'+
          '<label>iCal 私密网址 · Secret address<input type="password" required name="feed" maxlength="2048" autocomplete="off" spellcheck="false"></label>'+
          '<button>只读连接 · Connect read-only</button></form>'+
          '<hr><details><summary>高级：使用 Google OAuth · Advanced</summary>'+
          '<p>适用于没有私密网址的用户。需要桌面 OAuth 客户端。 Requires a Desktop OAuth client.</p>'+
          '<form action="/start/'+nonce+'" method="post" autocomplete="off">'+
          '<label>Client ID<input required name="id" maxlength="255"></label>'+
          '<label>Client secret<input required type="password" name="secret" maxlength="512"></label>'+
          '<label>Calendar ID · 日历 ID<input name="calendar" value="primary" maxlength="320"></label>'+
          '<button>在 Google 授权 · Continue</button></form></details>'));
      }
      if (req.method==='POST' && url.pathname==='/start/'+nonce && req.headers.origin===origin &&
          req.headers['content-type']?.startsWith('application/x-www-form-urlencoded') && !client) {
        let body='';
        for await (const chunk of req) {
          body+=chunk;
          if (body.length>4096) return reply(413,'Too large');
        }
        const data=new URLSearchParams(body);
        if (used || client) return reply(409,'Already in use');
        if (data.has('feed')) {
          used=true;isCallback=true;
          try {
            const feed=privateFeed(data.get('feed'));
            const initial=await readFeed(http,feed,clock(),life.signal);
            await onGrant({feed},null,initial);
            return reply(200,html('已连接 · Connected','返回 CodexHost 即可。 Return to CodexHost.'));
          } catch {
            return reply(400,html('连接失败 · Not connected','请检查私密网址、网络或使用 OAuth。 Check the address or use OAuth. Reopen setup in Daymark.'));
          }
        }
        const client_id=data.get('id')?.trim(), client_secret=data.get('secret')?.trim();
        const calendar=data.get('calendar')?.trim() || 'primary';
        if (!/^[\w-]{1,220}\.apps\.googleusercontent\.com$/.test(client_id || '') ||
            !client_secret || client_secret.length>512 || !/^[^/\s?#]{1,320}$/.test(calendar) ||
            calendar==='.' || calendar==='..' || client) return reply(400,'Invalid settings');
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
      reply(200,html('已连接 · Connected','可关闭此窗口并返回 CodexHost。 You can close this window.'));
    } catch {
      if (!res.headersSent) reply(400,html('未完成授权 · Not connected','请检查客户端配置并重新连接。 Check your Desktop client and try again.'));
    } finally {
      if (isCallback) stop();
    }
  });
  const stop = () => { clearTimeout(timer);life.abort();server.close();server.closeIdleConnections(); };
  const timer=setTimeout(stop,5*minute);
  timer.unref();
  return new Promise((resolve,reject)=>{
    server.once('error',()=>{stop();reject(new Error('loopback'));});
    server.listen(0,'127.0.0.1',()=>{
      origin='http://127.0.0.1:'+server.address().port;
      resolve({link:origin+'/setup/'+nonce,stop,active:()=>!life.signal.aborted});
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

  let wizard, access, cache, inflight, fault, retries=0, nextTry=0;
  let life=new AbortController();
  function reset() {
    life.abort();life=new AbortController();
    access=cache=inflight=fault=undefined;
    nextTry=retries=0;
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
        const result=await readFeed(http,auth.feed,now,signal,etag);
        if (signal.aborted) return;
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
      nextTry=clock()+Math.min(15*minute,minute*2**Math.min(retries++,4));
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
    await inflight;
    if (!disk.auth) return {connected:false};
    const rows=(cache?.rows || []).map(r=>{
      const link=disk.links.find(l=>l.id===r.id);
      return {...r,bound:Boolean(link?.thread),stopped:link?.stopped || '',next:link?.next || ''};
    });
    return {connected:true,rows,at:cache?.at || 0,zone:cache?.zone || 'UTC',
      more:Boolean(cache?.more),fault:fault || ''};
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
