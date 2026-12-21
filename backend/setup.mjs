// Self-contained loopback page. No scripts, third-party assets or calendar data.
const icons = {
  calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5',
  external:'M14 4h6v6M20 4 10 14M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  copy:'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM15 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1',
  lock:'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM7 10V8a5 5 0 0 1 10 0v2M12 14v3',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  chevron:'m6 9 6 6 6-6'
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
const link = (url,label,cls='') => `<a href="${url}" class="${cls}" rel="noopener noreferrer" target="_blank">${label} ${icon('external')}</a>`;

const css = `
*{box-sizing:border-box}
:root{--green:#066753;--ink:#132f2a;--muted:#506862;--line:#d6e3de}
body{margin:0;min-height:100vh;color:var(--ink);background:radial-gradient(ellipse at 12% 0,#e2f2ea,transparent 60%),#f5f7f4;font:15px/1.6 system-ui,sans-serif}
main{max-width:1120px;margin:auto;padding:0 40px 52px}
header,.brand,.switch,a,button,.tag,summary,.between,.note,h2,.field,.demo-title{display:flex;align-items:center;gap:10px}
header,.between,.demo-title{justify-content:space-between}
header{height:86px;border-bottom:1px solid var(--line)}
.brand{font-size:21px;font-weight:730;letter-spacing:-.7px}
.brand svg{width:35px;height:35px;padding:6px;background:var(--green);color:white;border-radius:11px}
a{display:inline-flex;gap:5px;color:var(--green);font-weight:600;text-underline-offset:3px}
a svg{width:15px;height:15px}
a:hover{color:#003d30}
.switch{gap:2px;border:1px solid var(--line);background:#eaf1ed;padding:3px;border-radius:10px;font-size:13px}
.switch>*{text-decoration:none;padding:4px 12px;border-radius:7px;color:var(--muted)}
.switch [aria-current]{color:var(--green);background:#fff;box-shadow:0 1px 3px #16382b1a}
.intro{margin:clamp(32px,6vh,74px) 0 34px}
h1,h2,p,figure{margin:0}
h1{font-size:clamp(29px,3.6vw,42px);letter-spacing:-.035em;line-height:1.24}
.intro p{font-size:16px;color:var(--muted);margin-top:12px}
.grid{display:grid;grid-template-columns:1.12fr 1fr;gap:clamp(30px,5vw,70px);align-items:start}
.guide{padding:10px 0}
h2{font-size:18px;line-height:1.4;letter-spacing:-.02em}
.num{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--green);color:white;font-size:14px;font-weight:650;flex:none}
.cta,button{justify-content:center;border:1px solid var(--green);border-radius:11px;font:inherit;font-weight:650;text-decoration:none;cursor:pointer}
.cta{background:#ffffffb0;padding:10px 17px;margin:15px 0 29px 38px;gap:10px}
.cta:hover{background:#e2f2ea}
.guide p{margin:9px 0 16px 38px;color:var(--muted)}
figure{overflow:hidden;margin-left:38px;background:white;border-radius:14px;border:1px solid #cddcd6;box-shadow:0 4px 14px #22463806;font-size:13px}
.demo-title{padding:9px 16px;border-bottom:1px solid #e3ebe7;font-weight:650}
.demo-title small{font-size:12px;color:var(--muted);font-weight:400}
.demo{display:grid;grid-template-columns:39% 1fr}
.nav{background:#f6f8fa;padding:16px 10px;color:#475765}
.nav b,.nav span,.nav strong{display:block;padding:5px 8px}
.nav b{font-size:12px}
.nav span:before{content:'';display:inline-block;width:9px;height:9px;border-radius:3px;background:#5083d8;margin-right:7px}
.nav strong{margin-top:4px;background:#dceaff;border-radius:8px;color:#164a97}
.panel{padding:19px 16px;min-width:0}
.public{display:block;margin-bottom:11px;color:#72807f;text-decoration:line-through}
.field{justify-content:space-between;background:#edf8f1;border:1px solid #54a28c;border-radius:8px;padding:9px;margin-top:8px;gap:4px;color:var(--green);font-weight:600}
.field svg{flex:none;width:28px;height:28px;border-radius:6px;padding:5px;background:var(--green);color:white}
.card{background:white;padding:clamp(24px,3vw,36px);border:1px solid var(--line);border-radius:22px;box-shadow:0 16px 42px #1747330b,0 3px 8px #17473305}
.card h2{font-size:21px}
.tag{gap:5px;color:var(--green);font-weight:600;background:#eaf6f0;font-size:13px;padding:4px 10px;border-radius:20px;white-space:nowrap}
.tag svg{width:15px}
label{display:block;margin:24px 0 0;font-weight:630;font-size:14px}
input{display:block;border:1px solid #9dafaa;border-radius:10px;width:100%;padding:12px 14px;font:400 16px/1.5 system-ui;margin:7px 0}
input::placeholder{color:#637973;font-size:14px}
:focus-visible{outline:3px solid #3285da;outline-offset:3px}
.note{align-items:flex-start;color:var(--muted);font-size:13px;margin:12px 0 22px;gap:7px}
.note svg{width:16px;flex:none;margin-top:1px}
button{background:var(--green);color:white;width:100%;padding:12px 14px;font-size:16px}
button:hover{background:#004e3f}
details{border-top:1px solid var(--line);margin-top:26px;padding-top:20px;font-size:14px}
summary{cursor:pointer;list-style:none;font-weight:620;justify-content:space-between}
summary::-webkit-details-marker{display:none}
details[open] summary svg{transform:rotate(180deg)}
details p,li{margin:12px 0;color:var(--muted)}
ol{padding-left:21px}
code{overflow-wrap:anywhere}
.network{margin:0 0 18px;padding:0;border:0;color:var(--muted)}
details label{margin-top:15px}
details button{margin-top:18px}
.foot{font-size:13px;color:var(--muted);margin:17px 8px;text-align:center}
.result{max-width:560px;margin:14vh auto 0}
.result p{margin-top:14px}
@media(max-width:920px){
main{padding:0 24px 32px}.grid{gap:24px;grid-template-columns:1fr 1fr}figure{margin-left:0}.panel{padding:16px 10px}.nav{padding:12px 5px}
}
@media(max-width:800px){
main{max-width:570px;padding:0 16px 32px}header{height:70px}.grid{grid-template-columns:1fr;gap:18px}.intro{margin:30px 0 14px}.card{padding:22px}.demo{font-size:12px}.switch>*{padding:4px 9px}
}
`;

function page(en,title,content,canSwitch=false) {
  return `<!doctype html><html lang="${en?'en':'zh-CN'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Daymark</title>
<style>${css}</style></head><body><main>
<header><div class="brand">${icon('calendar')}Daymark</div>
${canSwitch?`<nav class="switch" aria-label="${en?'Language':'语言'}">
<a lang="zh-CN" href="?lang=zh"${en?'':' aria-current="page"'}>中文</a>
<a lang="en" href="?lang=en"${en?' aria-current="page"':''}>English</a></nav>`:''}</header>
${content}</main></body></html>`;
}

export function setupPage(nonce,en) {
  const t=(zh,eng)=>en?eng:zh;
  const title=t('连接 Google 日历','Connect Google Calendar');
  const form=`<form method="post" action="/start/${nonce}" autocomplete="off">
    <input type="hidden" name="lang" value="${en?'en':'zh'}">`;
  const cloud='https://console.cloud.google.com/';
  const secret=t('以 iCal 格式显示的非公开网址','Secret address in iCal format');
  const integrate=t('集成日历','Integrate calendar');
  return page(en,title,`
  <div class="intro"><h1>${title}</h1>
    <p>${t('复制一次非公开网址，Daymark 就能显示你的日程。无需开发者账号。','Copy one private link to see your schedule in Daymark. No developer account needed.')}</p>
  </div>
  <div class="grid"><section class="guide">
    <h2><span class="num">1</span>${t('选择要连接的日历','Choose your calendar')}</h2>
    ${link('https://calendar.google.com/calendar/u/0/r/settings',t('打开 Google 日历设置','Open Google Calendar settings'),'cta')}
    <h2><span class="num">2</span>${t('复制非公开网址','Copy the secret address')}</h2>
    <p>${t('在左侧「我的日历设置」下点选日历，再点「集成日历」。向下滚过两行公开网址，找到带圆点遮挡的「以 iCal 格式显示的非公开网址」，点最右边的复制图标。','Under “Settings for my calendars”, select your calendar, then “Integrate calendar”. Skip both public links. Click the copy icon beside the masked secret iCal address.')}</p>
    <figure><figcaption class="demo-title">${t('日历设置','Calendar settings')}<small>${t('示意图','Example')}</small></figcaption>
      <div class="demo"><div class="nav"><b>${t('我的日历设置','Settings for my calendars')}</b>
        <span>${t('示例日历','Sample calendar')}</span><strong>${integrate}</strong></div>
        <div class="panel"><span class="public">${t('此日历的公开网址','Public link')}<br>${t('以 iCal 格式显示的公开网址','Public address in iCal format')}</span><b>${secret}</b>
          <div class="field">••••••••.ics ${icon('copy')}</div>
        </div></div>
    </figure>
  </section>
  <section><div class="card">
    <div class="between"><h2><span class="num">3</span>${t('粘贴并连接','Paste and connect')}</h2>
      <span class="tag">${icon('lock')}${t('只读','Read only')}</span></div>
    ${form}
      <label>${t('iCal 非公开网址','Secret iCal address')}
        <input type="password" required name="feed" maxlength="2048" autocomplete="off" spellcheck="false"
          placeholder="${t('在这里粘贴复制的链接','Paste the link here')}" aria-describedby="privacy"></label>
      <p class="note" id="privacy">${icon('lock')}${t('持有链接的人可以查看整个日历。请只粘贴在本机表单，不要发到聊天中。','Anyone with this link can read the full calendar. Paste it only here on this computer, never in chat.')}</p>
      <details class="network"><summary>${t('网络设置（可选）','Network settings (optional)')}${icon('chevron')}</summary>
        <label>${t('本机 HTTP 代理端口','Local HTTP proxy port')}
          <input type="number" name="proxyPort" min="1024" max="65535" placeholder="${t('留空使用默认网络','Leave empty for default network')}"></label>
        <p>${t('仅在无法直连时填写已信任的本机代理端口，仅用于此日历的 HTTPS 请求。','Use only a trusted proxy on 127.0.0.1 if needed. Applies only to HTTPS requests for this calendar.')}</p>
      </details>
      <button>${t('只读连接日历','Connect read-only')}${icon('arrow')}</button>
    </form>
    <details><summary>${t('没有非公开网址？使用 Google OAuth','No secret address? Use Google OAuth')}${icon('chevron')}</summary>
      <p>${t('学校或公司账号可能不显示该网址。','Work or school accounts may hide this address.')}
      ${link('https://support.google.com/calendar/answer/37648?hl='+t('zh-Hans','en'),t('查看 Google 帮助','Google help'))}</p>
      <ol>
        <li>${link(cloud+'projectcreate',t('创建项目','Create a project'))}${t('或选择已有项目，然后启用',' or choose an existing one. Enable ')}${link(cloud+'apis/library/calendar-json.googleapis.com','Google Calendar API')}</li>
        <li>${link(cloud+'auth/branding',t('配置同意屏幕','Set up consent'))}${t('，填写应用和联系信息。外部测试模式下，在',' with app and contact details. For external testing, add yourself under ')}${link(cloud+'auth/audience',t('受众','Audience'))}${t('中添加自己的测试账号。','.')}</li>
        <li>${link(cloud+'auth/scopes',t('数据访问','Data access'))}${t('仅添加日程只读权限：',' — add only the read-only scope: ')}<code>https://www.googleapis.com/auth/calendar.events.readonly</code></li>
        <li>${link(cloud+'auth/clients/create',t('创建 OAuth 客户端','Create OAuth client'))}${t('，选择「桌面应用」。将生成的两项凭据填入下方。主日历保留 primary。',' → Desktop app. Enter the two credentials below. Keep primary for your main calendar.')}</li>
      </ol>
      ${form}
        <label>Client ID<input required name="id" maxlength="255" spellcheck="false" placeholder="…apps.googleusercontent.com"></label>
        <label>Client secret<input required type="password" name="secret" maxlength="512" autocomplete="off"></label>
        <label>${t('日历 ID','Calendar ID')}<input name="calendar" value="primary" maxlength="320" spellcheck="false"></label>
        <button>${t('前往 Google 授权','Continue to Google')}${icon('arrow')}</button>
      </form>
    </details>
  </div>
  <p class="foot">${t('本机链接有效期 5 分钟。过期后请在 Daymark 重新打开连接页。','This local link lasts 5 minutes. Reopen setup in Daymark if it expires.')}</p>
  </section></div>`,true);
}

export function resultPage(en,status,nonce) {
  const copy=en?'In Integrate calendar, copy the masked “Secret address in iCal format” below the public links.':'在「集成日历」向下找到用圆点遮挡的「以 iCal 格式显示的非公开网址」，点击它右侧的复制图标。';
  const [title,message]=({
    embed:[en?'This is a web embed link':'这是网页嵌入地址，不能用来同步',copy],
    public:[en?'This is the public iCal link':'这是公开 iCal 网址，请勿公开日历',copy],
    invalid:[en?'A secret iCal address is required':'请使用 Google 日历的非公开 iCal 网址',copy],
    expired:en?['This link expired','Click Connect in Daymark to open a fresh 5-minute link.']:['连接页已过期','请回到 Daymark，点「连接日历」重新打开。新链接 5 分钟内有效。'],
    origin:en?['Unable to verify this page','Open setup directly in a local browser via Daymark and try again.']:['无法验证提交来源','请从 Daymark 重新打开本机连接页，直接在本机浏览器中提交。'],
    success:en?['Calendar connected','Close this tab and return to CodexHost.']:['日历已连接','可以关闭此页，返回 CodexHost 查看日程。'],
    port:en?['Invalid proxy port','Use a local port between 1024 and 65535, or leave it empty.']:['代理端口无效','请填写 1024 到 65535 之间的本机端口，或留空。'],
    network:en?['Cannot reach Google Calendar','Reopen setup. Check your network or set a trusted local proxy under Network settings.']:['无法访问 Google 日历','请重新打开连接页。检查网络，或在「网络设置」填写本机已信任的 HTTP 代理端口。'],
    format:en?['Unable to parse this calendar','The feed was received but could not be read.']:['日历解析失败','已收到订阅内容，但未能解析日历。'],
    busy:en?['Google Calendar is busy','Please try again later.']:['Google 日历暂时繁忙','请稍后重新连接。'],
    feed:en?['Unable to connect','Check the network and copy the secret iCal address, not the public one. Reopen setup in Daymark to try again.']:['未能连接日历','请检查网络，确认复制的是 iCal 非公开网址而非公开网址，再从 Daymark 重新打开连接页。'],
    oauth:en?['Authorization incomplete','Check your Desktop app credentials and reopen setup in Daymark.']:['未完成授权','请检查桌面应用的客户端凭据，再从 Daymark 重新打开连接页。']
  })[status];
  return page(en,title,`<section class="card result"><h1>${title}</h1><p>${message}</p>${nonce ? `<a href="/setup/${nonce}?lang=${en?'en':'zh'}">${en?'Try again':'重新填写'}</a>` : ''}</section>`);
}
