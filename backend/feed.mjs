import {Agent, get} from 'node:https';
import ICAL from '../third_party/ical.mjs';
import {createHash} from 'node:crypto';

const sizeLimit = 12 * 1024 * 1024;
const reject = () => {throw new Error('calendar');};

// No general URL fetcher. Reject credentials, ports, redirects, public links and query strings.
export function privateFeed(value) {
  const link=String(value??'').trim();
  if (link.length>2048 || !/^https:\/\/calendar\.google\.com\/calendar\/ical\/[A-Za-z0-9_.@%+-]+\/private-[A-Za-z0-9_-]+\/basic\.ics$/.test(link)) reject();
  const id=decodeURIComponent(link.split('/')[5]);
  if (!id || id==='.' || id==='..' || /[\s/?#\\%]/.test(id) || new URL(link).href!==link) reject();
  return link;
}

function instant(t,zone) {
  if (!t || t.isDate) reject();
  if (t.zone?.tzid!=='floating') return t.toUnixTime()*1000;
  // Missing VTIMEZONE: interpret civil times in the supplied calendar zone, not Host time.
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',
    day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const civil=Date.UTC(t.year,t.month-1,t.day,t.hour,t.minute,t.second);
  let value=civil;
  for (let i=0;i<3;i++) {
    const parts=Object.fromEntries(fmt.formatToParts(value).map(x=>[x.type,Number(x.value)]));
    const delta=civil-Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second);
    if (!delta) return value;
    value+=delta;
  }
  reject();
}

export function parseFeed(body,now) {
  if (!/^BEGIN:VCALENDAR\s/i.test(body.trimStart()) || !/END:VCALENDAR\s*$/i.test(body)) reject();
  const calendar=new ICAL.Component(ICAL.parse(body.trim()));
  const zone=calendar.getFirstPropertyValue('x-wr-timezone') || 'UTC';
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const seen=new Map(),overrides=new Map();
  const components=calendar.getAllSubcomponents('vevent');
  const signature=(uid,time)=>createHash('sha256').update(JSON.stringify([uid,time])).digest('base64url');
  const isCancelled=c=>String(c.getFirstPropertyValue('status')).toUpperCase()==='CANCELLED';
  function add(c,start,end,id) {
    if (!start || !end || isCancelled(c)) return false;
    const title=String(c.getFirstPropertyValue('summary')||'').replace(/[\u0000-\u001f\u202a-\u202e]/g,' ').trim().slice(0,200);
    if (start.isDate) {
      const date=start.toString(),until=end.toString();
      if(until>today)seen.set(id,{id,title,date,until});
      return date>today;
    }
    const eventZone=c.getFirstProperty('dtstart')?.getParameter('tzid')||zone;
    const a=instant(start,eventZone),b=instant(end,eventZone);
    if (b>now && a<b)seen.set(id,{id,title,start:a,end:b});
    return a>now;
  }
  for (const c of components) {
    const recurrence=c.getFirstPropertyValue('recurrence-id');
    if (!recurrence)continue;
    const key=signature(c.getFirstPropertyValue('uid'),recurrence.toString());
    overrides.set(key,c);
    if (!isCancelled(c) && c.hasProperty('dtstart')) {
      const event=new ICAL.Event(c,{exceptions:[]});
      add(c,event.startDate,event.endDate,key);
    }
  }
  let remaining=120000;
  for (const c of components) {
    const uid=c.getFirstPropertyValue('uid');
    if (!uid || isCancelled(c) || c.hasProperty('recurrence-id') || !c.hasProperty('dtstart')) continue;
    const event=new ICAL.Event(c,{exceptions:[]});
    if(!event.isRecurring()) {
      add(c,event.startDate,event.endDate,signature(uid,null));
      continue;
    }
    const iterator=event.iterator();
    let upcoming=0;
    while(upcoming<12) {
      if (--remaining<0) reject();
      const time=iterator.next();
      if (!time)break;
      const key=signature(uid,time.toString());
      if (overrides.has(key)) continue;
      const details=event.getOccurrenceDetails(time);
      if(add(c,details.startDate,details.endDate,key))upcoming++;
    }
  }
  const rows=[...seen.values()];
  const days=rows.filter(x=>x.date && x.date<=today && x.until>today);
  const timed=rows.filter(x=>x.end).sort((a,b)=>a.start-b.start);
  return {zone,rows:[...days.slice(0,16),...timed.slice(0,48)],more:timed.length>48||days.length>16};
}

// Scope the optional CONNECT tunnel to this iCal request. Never change Host proxy settings.
function tunneledFeed(url,port,headers,signal) {
  if(!Number.isInteger(port) || port<1024 || port>65535) reject();
  const agent=new Agent({proxyEnv:{HTTPS_PROXY:'http://127.0.0.1:'+port},keepAlive:false});
  return new Promise((resolve,rejectRequest)=>{
    get(url,{agent,headers,signal},response=>{
      const status=response.statusCode;
      if(status!==200) response.destroy();
      resolve({status,ok:status===200,headers:new Headers(response.headers),body:response});
    }).on('error',rejectRequest);
  });
}

export async function readFeed(http,link,now,signal,etag,proxyPort) {
  const url=privateFeed(link);
  const headers=etag?{'If-None-Match':etag}:{};
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(15000)]);
  let r;
  try {
    r=proxyPort===undefined
      ? await http(url,{method:'GET',redirect:'error',credentials:'omit',headers,signal:timeout})
      : await tunneledFeed(url,proxyPort,headers,timeout);
  } catch (error) {
    const code=error.cause?.code||error.code;
    const reason=timeout.aborted?'timeout':({
      ECONNRESET:'reset',ECONNREFUSED:'refused',ENOTFOUND:'dns',ETIMEDOUT:'timeout',
      EAI_AGAIN:'dns',ERR_TLS_CERT_ALTNAME_INVALID:'tls',UND_ERR_CONNECT_TIMEOUT:'timeout'
    })[code]||'transport';
    throw Object.assign(new Error('network'),{reason});
  }
  if (r.status===304 && etag) return null;
  if(r.status===429 || r.status>=500) throw new Error('busy');
  if (!r.ok || !r.body) reject();
  if (Number(r.headers.get('content-length'))>sizeLimit) {
    if(proxyPort!==undefined) r.body.destroy();
    reject();
  }
  const chunks=[];
  let size=0;
  for await (const part of r.body) {
    size+=part.byteLength;
    if(size>sizeLimit) reject();
    chunks.push(part);
  }
  let result;
  try {result=parseFeed(Buffer.concat(chunks).toString('utf8'),now);}
  catch {throw new Error('format');}
  return {...result,etag:r.headers.get('etag')};
}
