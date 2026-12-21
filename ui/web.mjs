// Generated from src/view.mjs by tools/build.mjs.
// Built as both a classic Desktop extension and an ESM Web native extension.
// Only local session metadata while the user edits a link. No message observers.
function timeline(rows,now,zone='UTC') {
  const dayParts = new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
  const today=dayParts.format(new Date(now));
  const all=rows.filter(x=>x.date<=today && x.until>today);
  const active=rows.filter(x=>x.start<=now && now<x.end).sort((a,b)=>a.end-b.end || b.start-a.start);
  const future=rows.filter(x=>x.start>now).sort((a,b)=>a.start-b.start || a.end-b.end);
  return {all,active,future};
}

function renderDaymark(root,api,kind) {
  const doc=root.ownerDocument, win=doc.defaultView;
  const floating=kind!=='page';
  const zh=/^zh/i.test(api.locale || win.navigator.language);
  const t=(cn,en)=>zh?cn:en;
  const call=(name,p)=>api.backend.invoke(name,p);
  const exact=value=>new Date(value).toLocaleTimeString('en-GB',{hour12:false});
  const stamp=(value)=>new Date(value).toLocaleTimeString(zh?'zh-CN':'en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const when=(value,now)=>new Date(now).toDateString()===new Date(value).toDateString()?stamp(value):
    new Date(value).toLocaleDateString(zh?'zh-CN':'en-GB',{month:'short',day:'numeric'})+' '+stamp(value);
  const duration=(ms)=>{
    const n=Math.ceil(ms/60000);
    if(n>1440) return Math.floor(n/1440)+t(' 天','d')+' '+Math.floor(n%1440/60)+t(' 小时','h');
    return n<60?n+t(' 分钟',' min'):Math.floor(n/60)+t(' 小时 ','h ')+(n%60?n%60+t(' 分钟','m'):'');
  };
  const title=x=>x.title || t('未命名日程','Untitled event');
  const make=(tag,cls,value)=>{
    const n=doc.createElement(tag);
    if(cls) n.className=cls;
    if(value!=null)n.textContent=value;
    return n;
  };
  const button=(label,action,cls='dm-btn')=>{
    const b=make('button',cls,label); b.type='button';
    b.addEventListener('click',async()=>{
      b.disabled=true;
      try {await action(b);}
      catch {notice(t('操作未完成，请检查输入与本地连接。','Action failed. Check the input and local connection.'));}
      finally{b.disabled=false;}
    });
    return b;
  };
  const card=make('section','dm-card '+(floating?'dm-floating':'dm-page'));
  card.setAttribute('aria-label',t('此刻 · 日程','Daymark · Agenda'));
  const header=make('div','dm-header');
  const grip=make('span','dm-grip','◫  DAYMARK');
  const status=make('span','dm-status');
  const body=make('div','dm-body'),detail=make('div','dm-detail'),message=make('div','dm-notice');
  message.setAttribute('role','status');
  const notice=msg=>{message.textContent=msg;};
  let state, demo, followup, closed=false, polling=false, expanded=!floating, compact=false, edit=false, signature='';
  const invokeNav=async id=>{
    if(demo)return notice(t('演示不会打开真实会话。','Preview does not navigate.'));
    try {
      const {thread}=await call('readLink',{id});
      if(!thread || !api.navigate?.openThread) throw new Error();
      await api.navigate.openThread(thread);
    } catch {notice(t('无法打开本机会话，请检查绑定。','Cannot open this local thread. Check the binding.'));}
  };

  const collapse=button('−',()=>{compact=!compact;draw(true);},'dm-icon');
  const more=button('•••',()=>{compact=false;expanded=!expanded;closeEditor();notice('');draw(true);},'dm-icon');
  more.setAttribute('aria-label',t('日程与设置','Agenda and settings'));
  header.append(grip,status);
  if(floating)header.append(more,collapse);
  card.append(header,body,detail,message);
  root.append(card);
  const events=()=>demo||state;
  const formRow=(label,input)=>{
    const l=make('label','dm-label',label);l.append(input);return l;
  };
  let editorVersion=0;
  const subscriptions=[];
  function closeEditor(){
    editorVersion++;
    edit=false;
    for(const off of subscriptions.splice(0))off();
    detail.replaceChildren();
  }
  async function editor(row) {
    if(demo)return notice(t('这是示例，请连接日历后绑定。','Connect a calendar to bind real events.'));
    closeEditor();
    const version=editorVersion;
    const entry=await call('readLink',{id:row.id});
    if(closed || version!==editorVersion)return;
    edit=true;expanded=true;compact=false;notice('');
    const section=(name,cls='')=>{
      const el=make('details','dm-section '+cls);
      el.append(make('summary','',name));return el;
    };
    const manual=section(t('备用：手填会话链接或 ID','Alternative: enter a thread link or ID'));
    const thread=make('input','dm-input');
    thread.value=entry.thread||'';thread.maxLength=300;thread.autocomplete='off';thread.placeholder='thread://…?hostId=local';
    thread.setAttribute('aria-label',t('本机会话链接或 ID','Local thread link or ID'));
    const notes=section(t('进度备注（选填）','Progress notes (optional)'));
    const stopped=make('textarea','dm-input'),next=make('textarea','dm-input');
    for(const n of [stopped,next]){n.rows=2;n.maxLength=500;}
    stopped.value=row.stopped||'';next.value=row.next||'';
    let saving=false;
    const save=async(target,clear=false)=>{
      if(saving||closed||version!==editorVersion)return;
      saving=true;
      try {
        const result=await call('save',{id:row.id,thread:target,stopped:clear?'':stopped.value,next:clear?'':next.value});
        if(!result.saved)throw new Error();
        if(closed||version!==editorVersion)return;
        closeEditor();await sync();draw(true);
        notice(clear?t('已清除此项','Cleared'):t('已保存到本机','Saved on the Host'));
      } finally {saving=false;}
    };
    manual.append(thread,button(t('绑定此链接','Bind this link'),()=>{
      if(!thread.value.trim())return notice(t('请填写本机会话链接或 ID。','Enter a local thread link or ID.'));
      return save(thread.value.trim());
    }));
    notes.append(formRow(t('上次停在哪','Where I stopped'),stopped),formRow(t('下一步','Next action'),next),
      button(t('仅保存备注','Save notes only'),()=>save(entry.thread)));
    const currentBox=make('div','dm-current'),bound=make('div','dm-small');
    const recent=section(t('按标题选择近期会话','Choose a recent thread by title'),'dm-recent');
    const query=make('input','dm-input');query.type='search';query.placeholder=t('搜索会话标题','Search thread titles');
    query.setAttribute('aria-label',query.placeholder);query.autocomplete='off';
    const list=make('div','dm-choices');recent.append(query,list);
    const actions=make('div','dm-actions');
    actions.append(button(t('取消','Cancel'),()=>{closeEditor();draw(true);}));
    if(entry.thread||row.stopped||row.next)actions.append(button(t('清除此项','Clear'),()=>save('',true)));
    detail.hidden=false;
    detail.replaceChildren(make('strong','dm-text',title(row)),bound,currentBox,recent,manual,notes,actions);
    detail.scrollTop=0;draw(true);

    // Use only the Host's local title metadata and explicit selection signals.
    let choices=new Map(),sidebar=[],unavailable=false;
    const valid=id=>typeof id==='string' && /^[A-Za-z0-9_-]{1,256}$/.test(id);
    const local=x=>valid(x?.id)&&!x.isBlank&&!x.isRemote&&!x.archived&&(!x.hostId||x.hostId==='local');
    const current=()=>{
      if(api.session?.getActive){
        const x=api.session.getActive();
        return local(x)?x:null;
      }
      const selected=sidebar.filter(r=>r.isLocal && !r.draftId && valid(r.threadId) &&
        r.isConnected?.()!==false && r.element?.matches?.('[aria-current="page"],[aria-current="true"],[aria-selected="true"]'));
      return selected.length===1?{id:selected[0].threadId}:null;
    };
    const renderList=()=>{
      const filter=query.value.trim().toLowerCase();
      const matches=[...choices.values()].filter(x=>x.title.toLowerCase().includes(filter)).slice(0,10);
      list.replaceChildren();
      if(!matches.length)list.append(make('p','dm-small',t('没有匹配的本机会话','No matching local threads')));
      for(const item of matches){
        const b=button('',()=>save(item.id),'dm-choice');
        const label=make('div','dm-itemtext',item.title);
        if(item.at)label.append(make('small','dm-small',when(item.at,Date.now())));
        b.append(label);
        b.title=item.title;
        b.append(make('span','dm-small',t('绑定','Bind')));
        list.append(b);
      }
    };
    const update=()=>{
      if(closed||version!==editorVersion)return;
      const active=current();
      const name=active?.title?.trim()||choices.get(active?.id)?.title;
      const oldName=choices.get(entry.thread)?.title || (entry.thread===active?.id?name:'');
      bound.textContent=entry.thread?t('已绑定：','Linked: ')+(oldName||t('本机会话','Local thread')):'';
      currentBox.replaceChildren();
      if(active){
        currentBox.append(make('span','dm-small',t('当前会话','Current thread')),
          make('strong','dm-text',name||t('未命名会话','Untitled thread')),
          button(entry.thread===active.id?t('已绑定当前会话 · 保存','Save current link'):t('绑定当前会话','Bind current thread'),()=>{
            if(current()?.id!==active.id){update();return notice(t('当前会话已切换，请重新确认。','The active thread changed. Check the selection.'));}
            return save(active.id);
          },'dm-primary'));
      }else{
        currentBox.append(make('span','dm-small',t('未识别到当前本机会话，请从下方选择。','No active local thread. Choose one below.')));
      }
      recent.hidden=!api.threads?.watchTree||unavailable;
      if(!active&&!recent.hidden)recent.open=true;
      if(recent.open)renderList();
    };
    query.oninput=renderList;recent.ontoggle=()=>{if(recent.open)renderList();};
    const subscribe=fn=>{
      const off=fn();if(typeof off==='function')subscriptions.push(off);
    };
    if(api.session?.onChange)subscribe(()=>api.session.onChange(update));
    if(!api.session?.getActive&&api.sidebar?.observeRows){
      const observer=new win.MutationObserver(update);
      subscriptions.push(()=>observer.disconnect());
      subscribe(()=>api.sidebar.observeRows(rows=>{
        observer.disconnect();sidebar=rows;
        for(const r of rows)if(r.isLocal&&r.element)observer.observe(r.element,{attributes:true,attributeFilter:['aria-selected','aria-current']});
        update();
      }));
    }
    if(api.threads?.watchTree){
      try {
        subscribe(()=>api.threads.watchTree(tree=>{
          if(closed||version!==editorVersion)return;
          const items=Object.entries(tree?.nodes||{}).filter(([id,x])=>valid(id)&&x&&!x.archived&&!x.isRemote&&
            (!x.hostId||x.hostId==='local')&&typeof x.title==='string'&&x.title.trim())
            .map(([id,x])=>({id,title:x.title.trim(),at:x.updatedAtMs||0})).sort((a,b)=>b.at-a.at);
          choices=new Map(items.map(x=>[x.id,x]));update();
        }));
      }catch{unavailable=true;}
    }
    update();
  }
  function rowItem(row,now) {
    const item=make('div','dm-item'),copy=make('div','dm-itemtext');
    copy.append(make('span','dm-small',row.date?t('全天','All day'):when(row.start,now)+' – '+stamp(row.end)),make('span','dm-text',title(row)));
    item.append(copy);
    if(row.bound && floating)item.append(button('↗',()=>invokeNav(row.id)));
    item.append(button(row.bound?t('编辑','Edit'):t('绑定','Bind'),()=>editor(row)));
    return item;
  }
  async function setup() {
    const {link}=await call('setup');
    if(!/^http:\/\/127\.0\.0\.1:\d+\/setup\/[A-Za-z0-9_-]+$/.test(link))throw new Error();
    const local=link+'?lang='+(zh?'zh':'en');
    const a=make('a','dm-primary',t('在本机浏览器继续 ↗','Continue in local browser ↗'));
    a.href=local;a.target='_blank';a.rel='noopener noreferrer';
    const url=make('input','dm-input');url.value=local;url.readOnly=true;url.onclick=()=>url.select();
    notice(t('仅在 Host 电脑打开，5 分钟有效。若无法点击，请复制到系统浏览器。','Host computer only. Expires in 5 minutes. Copy into your browser if needed.'));
    message.append(a,url);
  }
  const preview=()=>{
    const now=Date.now(),m=60000;
    demo={connected:true,at:now,rows:[
      {id:'sample-a',title:t('整理海岸观测记录','Organize shoreline notes'),start:now-18*m,end:now+27*m,bound:true,
       stopped:t('已核对前两张潮汐图','Checked the first two tide charts'),next:t('标出三处观测点','Mark the three observation points')},
      {id:'sample-b',title:t('灯塔设计评审','Lighthouse design review'),start:now+42*m,end:now+72*m}
    ]};
    expanded=!floating;compact=false;notice('');draw(true);
  };
  function draw(force=false){
    if(closed)return;
    const data=events(),now=Date.now();
    const syncing=!!data?.syncing;
    const offline=data?.fault || (data?.at && !demo && !syncing && now-data.at>145000);
    const {active,future,all}=timeline(data?.rows||[],now,data?.zone);
    const first=active[0],later=future[0];
    const left=first?duration(first.end-now):later?duration(later.start-now):'';
    const key=JSON.stringify([data?.connected,first?.id,later?.id,left,offline,syncing,compact,expanded,!!demo,all.map(x=>x.id),active.length]);
    if(!force && signature===key)return;
    signature=key;
    card.classList.toggle('dm-mini',compact);
    collapse.textContent=compact?'+':'−';
    collapse.setAttribute('aria-label',compact?t('展开','Expand'):t('缩小','Minimize'));
    status.textContent=demo?t('示例','Preview'):offline?t('未同步','Offline'):syncing&&!data?.at?t('同步中','Syncing'):first?t('进行中','Now'):data?.connected?t('空档','Free'):t('日历','Calendar');
    if(!data){body.textContent=t('正在连接…','Connecting…');return;}
    const content=make('div','dm-core');
    if(!data.connected){
      content.append(make('strong','dm-title',t('此刻，该做什么？','What’s on now?')));
      if(!compact) {
        content.append(make('p','dm-small',t('在 Host 电脑打开连接页，按图复制 Google 日历的非公开网址即可。','Open setup on this Host for an illustrated guide to your secret iCal address.')));
        content.append(button(t('连接日历','Connect'),setup,'dm-primary'),button(t('看示例','Preview'),preview));
      }
    }else if(syncing && !data.at && !offline){
      content.append(make('strong','dm-title',t('正在同步日历…','Syncing calendar…')));
    }else if(offline && !data.at){
      content.append(make('strong','dm-title',t('日历暂不可用','Calendar unavailable')));
    }else{
      const top=make('div','dm-top');
      const primary=first||later;
      const label=first?title(first):later?t('空档','Free'):t('暂无定时安排','No scheduled work');
      if(primary?.bound && floating){
        const jump=button(label+' ↗',()=>invokeNav(primary.id),'dm-title dm-jump');
        jump.title=t('打开绑定的会话','Open linked thread');top.append(jump);
      }else top.append(make('strong','dm-title',label));
      if(left)top.append(make('span','dm-left',first?t('剩 ','')+left+t('',' left'):left+t('后',' to go')));
      content.append(top);
      if(!compact){
        if(first){
          const progress=make('progress','dm-progress');
          progress.max=first.end-first.start;progress.value=now-first.start;
          progress.setAttribute('aria-label',t('日程进度','Event progress'));content.append(progress);
        }
        const nextLine=make('div','dm-next');
        nextLine.append(make('span','dm-small',t('下一项','Next')));
        if(later){
          const caption=when(later.start,now)+'  '+title(later);
          nextLine.append(later.bound && floating?button(caption+' ↗',()=>invokeNav(later.id),'dm-link'):make('span','dm-text',caption));
        }else nextLine.append(make('span','dm-small',data.more?t('已加载范围内无后续','None in loaded window'):t('暂无','None')));
        content.append(nextLine);
        if(active.length>1)content.append(make('span','dm-small',t('同时进行 ','Overlapping: ')+active.length));
        if(!first && all.length)content.append(make('div','dm-small',t('全天 · ','All day · ')+title(all[0])));
        if(primary?.next)content.append(make('div','dm-note',t('下一步 · ','Next action · ')+primary.next));
        if(!expanded && primary && !demo)content.append(button(primary.bound?t('编辑绑定','Edit link'):t('绑定会话','Link thread'),()=>editor(primary),'dm-link'));
      }
    }
    if(offline && !compact) {
      const transport=({reset:t('网络连接被重置','Connection reset'),timeout:t('网络请求超时','Request timed out'),refused:t('网络连接被拒绝','Connection refused'),dns:t('域名解析失败','DNS lookup failed'),tls:t('安全连接失败','TLS failed')})[data.lastFailure?.reason];
      const why=({backend:t('插件后端未响应','Backend unavailable'),format:t('日历解析失败','Could not parse calendar'),permission:t('检查 API 和授权范围','Check API access'),reauthorize:t('授权失效，请重新连接','Reconnect required'),calendar:t('日历不可访问','Calendar inaccessible'),busy:t('服务暂忙','Service busy'),network:transport||t('网络拉取失败','Network fetch failed')})[data.fault]||t('连接中断','Offline');
      const count=data.failures>1?t('（连续 '+data.failures+' 次）',' ('+data.failures+' attempts)'):'';
      const retry=data.retryAt?(syncing?t('正在重试','Retrying'):t('自动重试 ','Automatic retry ')+exact(data.retryAt)):'';
      const last=data.at?t('上次同步 ','Last sync ')+exact(data.at):'';
      content.append(make('div','dm-warn',[why+count,last,retry].filter(Boolean).join(' · ')));
    }
    body.replaceChildren(content);
    detail.hidden=compact || !expanded;
    if(edit || detail.hidden)return;
    const parts=[];
    if(data.connected){
      if(first?.stopped)parts.push(make('p','dm-note',t('上次 · ','Stopped at · ')+first.stopped));
      for(const row of [...active,...future.slice(0,8),...all])parts.push(rowItem(row,now));
      if(data.at)parts.push(make('p','dm-small',t('同步于 ','Synced ')+exact(data.at)+t(' · 按设备时区显示',' · Device time')));
      if(!demo){
        parts.push(button(t('重新授权','Reconnect'),async()=>{
          if(win.confirm(t('重新授权成功后，旧绑定和笔记会被清除。继续？','Reconnecting clears previous links and notes. Continue?')))await setup();
        }));
        parts.push(button(t('断开并清除','Disconnect & erase'),async()=>{
          if(!win.confirm(t('清除此 Host 上的凭据、绑定和笔记？','Erase credentials, links and notes on this Host?')))return;
          await call('disconnect');state={connected:false};notice('');draw(true);
        }));
      }
    }
    if(!floating)parts.push(make('p','dm-small',t(
      '连接页提供 Google 日历设置直达入口和图示。仅在本机连接页填写，切勿在聊天中发送。也支持桌面 OAuth。绑定仅针对单次日程；可粘贴 CodexHost 本机会话链接。在主界面点标题即可返回会话。共享此 Host 的已授权客户端可见标题、时间和备注。',
      'Setup includes a Google Calendar settings shortcut and illustrated steps. Enter this only on the local setup page, never in chat. Desktop OAuth is also available. Links apply to one occurrence. Paste a local thread link. Click its event title on the main card to return. Authorized clients of this Host can see titles, times and notes.')));
    detail.replaceChildren(...parts);
    if(demo)detail.append(button(t('退出示例','Exit preview'),()=>{demo=null;notice('');draw(true);}));
  }
  async function sync(){
    if(closed || polling)return;
    polling=true;win.clearTimeout(followup);
    try{
      const latest=await call('snapshot');
      if(closed)return;
      if(latest.connected && !state?.connected){demo=null;notice('');}
      if(state?.connected && !latest.connected)closeEditor();
      state=latest;draw(true);
      if(latest.syncing)followup=win.setTimeout(resume,3000);
    }catch{
      state=state?{...state,syncing:false,retryAt:0,failures:0,fault:'backend'}:{connected:true,rows:[],fault:'backend'};
      draw(true);
    }finally{polling=false;}
  }
  const resume=()=>{if(!doc.hidden)sync();};
  const timer=win.setInterval(()=>{if(!doc.hidden)draw();},1000);
  const poll=win.setInterval(resume,20000);
  doc.addEventListener('visibilitychange',resume);
  if(floating) {
    let point;
    grip.onpointerdown=e=>{
      const rect=card.getBoundingClientRect();point=[e.clientX-rect.left,e.clientY-rect.top];
      grip.setPointerCapture(e.pointerId);
    };
    grip.onpointermove=e=>{
      if(!point)return;
      card.style.left=Math.max(4,Math.min(win.innerWidth-card.offsetWidth-4,e.clientX-point[0]))+'px';
      card.style.top=Math.max(4,Math.min(win.innerHeight-card.offsetHeight-4,e.clientY-point[1]))+'px';
      card.style.right='auto';
    };
    grip.onlostpointercapture=()=>{point=null;};
  }
  const resetPosition=()=>{card.style.left=card.style.top=card.style.right='';};
  win.addEventListener('resize',resetPosition);
  const cleanup=()=>{
    if(closed)return;
    closed=true;closeEditor();win.clearTimeout(followup);win.clearInterval(timer);win.clearInterval(poll);
    doc.removeEventListener('visibilitychange',resume);win.removeEventListener('resize',resetPosition);
    card.remove();
  };
  api.signal?.addEventListener('abort',cleanup,{once:true});
  draw();sync();
  return cleanup;
}

export function activate(api) {
  const mount=api.dom.mount('app');
  if(!mount) return;
  const dispose=renderDaymark(mount.container,api,'web');
  return ()=>{dispose();mount.dispose();};
}
