import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {JSDOM} from 'jsdom';
import {activate} from '../ui/web.mjs';
import {mount} from '../ui/page.mjs';

const settle=()=>new Promise(r=>setImmediate(r));
function host(t,linked=true) {
  const {window}=new JSDOM('<!doctype html><body></body>',{pretendToBeVisual:true});
  const {document}=window;
  const times=new Map(),controller=new AbortController();
  window.setInterval=(cb,ms)=>{times.set(ms,cb);return ms;};
  window.clearInterval=ms=>times.delete(ms);
  const now=Date.now();
  const model={connected:true,at:now,rows:[
    {id:'now',title:'Ocean <img src=x>',start:now-900000,end:now+1800000,bound:linked},
    {id:'future',title:'Lighthouse',start:now+2000000,end:now+2600000}
  ]};
  const actions=[];
  let activeReads=0;
  const api={locale:'en',signal:controller.signal,dom:{
    mount(target,parent){
      if(target==='app'){
        const el=document.createElement('div');document.body.append(el);
        return {container:el,dispose(){el.remove();}};
      }
      parent.append(target);
    }
  },session:{getActive(){activeReads++;return {id:'sample-42',title:'Lighthouse review'};}},
    navigate:{async openThread(id){actions.push(id);}},
    backend:{async invoke(method,params){
      if(method==='snapshot')return model;
      if(method==='readLink')return {thread:model.rows[0].thread||(model.rows[0].bound?'sample-42':'')};
      if(method==='save'){actions.push(params);Object.assign(model.rows[0],params,{bound:true});return {saved:true};}
      throw new Error('unexpected RPC');
    }}};
  t.after(()=>{controller.abort();window.close();});
  return {document,api,model,actions,times,reads:()=>activeReads,controller};
}
test('Web: bind only on user action, notes and openThread; no HTML injection',async t=>{
  const h=host(t,false);
  const clean=activate(h.api);await settle();
  const {document:d}=h;
  const click=async label=>{
    const b=[...d.querySelectorAll('button')].find(el=>el.textContent===label);
    assert.ok(b,label);b.click();await settle();
  };
  assert.match(d.body.textContent,/Ocean <img/);assert.equal(d.querySelector('img'),null);
  assert.match(d.body.textContent,/Lighthouse/);assert.equal(h.reads(),0);
  await click('Link thread');
  assert.equal(h.actions.length,0);
  assert.match(d.querySelector('.dm-current').textContent,/Lighthouse review/);
  assert.equal(d.querySelector('textarea').closest('details').open,false);
  assert.equal(d.querySelector('[placeholder^="thread:"]').closest('details').open,false);
  await click('Bind current thread');
  assert.equal(h.actions[0].thread,'sample-42');
  assert.equal(h.actions[0].next,'');
  d.querySelector('.dm-jump').click();await settle();
  assert.equal(h.actions[1],'sample-42');
  h.model.rows.shift();h.times.get(20000)();await settle();
  assert.match(d.body.textContent,/Free/);assert.match(d.body.textContent,/Lighthouse/);
  h.controller.abort();clean();assert.equal(h.times.size,0);assert.equal(d.body.children.length,0);
});
test('Desktop classic definition uses own mounted container and explicit navigation',async t=>{
  const h=host(t);
  let extension;
  const script=await readFile(new URL('../ui/desktop.js',import.meta.url),'utf8');
  runInNewContext(script,{document:h.document,define:def=>{extension=def;}});
  const dispose=extension.activate(h.api);await settle();
  h.document.querySelector('.dm-jump').click();await settle();
  assert.deepEqual(h.actions,['sample-42']);assert.equal(h.reads(),0);
  dispose();assert.equal(h.times.size,0);
});
test('Page: unconfigured state never fabricates real events; opt-in preview',async t=>{
  const h=host(t);h.model.connected=false;h.model.rows=[];
  const dispose=mount(h.document.body,h.api);await settle();
  const d=h.document;
  assert.match(d.body.textContent,/Connect/);assert.doesNotMatch(d.body.textContent,/shoreline/);
  [...d.querySelectorAll('button')].find(b=>b.textContent==='Preview').click();
  assert.match(d.body.textContent,/shoreline/);assert.deepEqual(h.actions,[]);
  dispose();assert.equal(h.times.size,0);
});

test('page: setup link and copy fallback follow the Host language',async t=>{
  for(const locale of ['zh-CN','en']){
    const h=host(t);
    h.model.connected=false;
    h.api.locale=locale;
    const link='http://127.0.0.1:31234/setup/fictional';
    h.api.backend.invoke=async method=>method==='snapshot'?h.model:{link};
    const clean=mount(h.document.body,h.api);await settle();
    const btn=[...h.document.querySelectorAll('button')].find(b=>/^(连接日历|Connect)$/.test(b.textContent));
    btn.click();await settle();
    const url=link+'?lang='+locale.slice(0,2);
    assert.equal(h.document.querySelector('a').href,url);
    assert.equal(h.document.querySelector('input[readonly]').value,url);
    clean();
  }
});

test('calendar stays visible during slow requests and recovers on the next successful poll',async t=>{
  const h=host(t), d=h.document;
  Object.assign(h.model,{at:Date.now()-160000,syncing:true});
  const clean=activate(h.api);await settle();
  assert.match(d.body.textContent,/Ocean/);
  assert.doesNotMatch(d.body.textContent,/Offline/);
  Object.assign(h.model,{fault:'network',syncing:false,retryAt:Date.now()+20000,failures:3});
  h.times.get(20000)();await settle();
  assert.match(d.body.textContent,/Network fetch failed \(3 attempts\).*Automatic retry/);
  assert.match(d.body.textContent,/Ocean/);
  Object.assign(h.model,{at:Date.now(),fault:''});
  h.times.get(20000)();await settle();
  assert.doesNotMatch(d.body.textContent,/Offline|retrying/);
  assert.match(d.body.textContent,/Ocean/);
  clean();
});

test('Desktop: ARIA-selected local sidebar row + tree title → explicit one-click bind and jump',async t=>{
  const h=host(t,false),d=h.document;
  delete h.api.session;
  let ext,disposed=0;
  const selected=d.createElement('div');
  selected.setAttribute('aria-selected','true');
  h.api.sidebar={observeRows(fn){
    fn([{isLocal:true,element:selected,threadId:'local-A',isConnected:()=>true}]);
    return ()=>disposed++;
  }};
  h.api.threads={watchTree(fn){
    fn({nodes:{'local-A':{title:'Harbor planning',updatedAtMs:3},'local-B':{title:'Map review',updatedAtMs:5}}});
    return ()=>disposed++;
  }};
  runInNewContext(await readFile(new URL('../ui/desktop.js',import.meta.url),'utf8'),{document:d,define:def=>ext=def});
  const clean=ext.activate(h.api);await settle();
  d.querySelector('.dm-core > .dm-link').click();await settle();
  assert.match(d.querySelector('.dm-current').textContent,/Harbor planning/);
  assert.equal(h.actions.length,0);
  d.querySelector('.dm-current button').click();await settle();
  assert.equal(disposed,2);
  assert.deepEqual([h.actions[0].thread,h.actions[0].stopped,h.actions[0].next],['local-A','','']);
  d.querySelector('.dm-jump').click();await settle();
  assert.equal(h.actions[1],'local-A');
  clean();
});

test('search only local titles; no guessing on remote or blank session; preserve optional notes',async t=>{
  const h=host(t,false),d=h.document;
  h.model.rows[0].stopped='Previous note';
  h.api.session.getActive=()=>({id:'remote',isRemote:true,title:'Wrong'});
  h.api.threads={watchTree(fn){
    fn({nodes:{old:{title:'Hidden',archived:true},remote:{title:'Remote',isRemote:true},
      a:{title:'Amber',updatedAtMs:3},b:{title:'Harbor <img>',updatedAtMs:8}}});return ()=>{};
  }};
  const clean=activate(h.api);await settle();
  d.querySelector('.dm-core > .dm-link').click();await settle();
  assert.equal(d.querySelector('.dm-current button'),null);
  const query=d.querySelector('[type=search]');
  query.value='';query.dispatchEvent(new d.defaultView.Event('input'));
  assert.equal(d.querySelectorAll('.dm-choice').length,2);
  assert.match(d.querySelector('.dm-choice').textContent,/Harbor/);
  assert.equal(d.querySelector('img'),null);
  query.value='amb';query.dispatchEvent(new d.defaultView.Event('input'));
  assert.equal(d.querySelectorAll('.dm-choice').length,1);
  assert.equal(h.actions.length,0);
  d.querySelector('.dm-choice').click();await settle();
  assert.equal(h.actions[0].thread,'a');assert.equal(h.actions[0].stopped,'Previous note');
  d.querySelector('.dm-jump').click();await settle();assert.equal(h.actions[1],'a');
  clean();
});

test('changed current thread cannot silently replace the displayed selection',async t=>{
  const h=host(t,false),d=h.document;
  const clean=activate(h.api);await settle();
  d.querySelector('.dm-core > .dm-link').click();await settle();
  h.api.session.getActive=()=>({id:'new',title:'Replacement'});
  d.querySelector('.dm-current button').click();await settle();
  assert.deepEqual(h.actions,[]);assert.match(d.querySelector('.dm-current').textContent,/Replacement/);
  d.querySelector('.dm-current button').click();await settle();assert.equal(h.actions[0].thread,'new');
  clean();
});
