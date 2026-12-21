# 此刻 · Daymark for CodexHost

**打开对话就知道现在要做什么、还剩多久、接下来做什么。** 一个社区开发的 CodexHost Host 扩展，不是聊天机器人，不需要给模型开放日历或会话权限。

> **示例，非真实日程**<br>
> **整理海岸观测记录 ↗**　剩 27 分钟<br>
> 下一项　15:00　灯塔设计评审<br>
> 下一步　标出三处观测点

[English quick start](#english-quick-start) · [隐私说明 / Privacy](PRIVACY.md) · [开发与投稿 / Publishing](CONTRIBUTING.md) · [MIT](LICENSE)

## 安装和预览

适配 CodexHost 0.52.0 的统一 Host 扩展（manifest v2）。需支持本地 Node 后端。请只在信任的 Host 安装。

1. 从仓库 Releases 下载 **daymark-calendar-1.0.0.zip**（不是 GitHub 自动生成的源码包）。从 CodexHost 插件中心选「导入插件」→ 本地 ZIP，检查并启用。市场审核通过后，也可从市场搜索 **Daymark** 安装。
2. 打开主界面，日程卡默认位于右上方。拖动 DAYMARK 字样移动，− 缩小，••• 查看更多安排与设置。在插件中心打开独立页面也可管理。
3. 点「看示例」即可体验，不需要 Google 账号。示例不会打开会话或保存数据。点「••• → 退出示例」返回。

## 快速连接：不用注册开发者账号

1. 在运行 CodexHost 的电脑上打开 [Google 日历设置](https://calendar.google.com/calendar/u/0/r/settings)。在左侧「我的日历的设置」中选择日历 →「整合日历」→ 复制「iCal 格式的私密网址」。不是公开网址，不要把日历设为公开。
2. 在日程卡点「连接日历」→「在本机浏览器继续」。**只粘贴到这个临时本机表单，不要发送到聊天、Issue 或截图中**。链接就是一把只读钥匙，持有者可看到该日历的完整内容。建议使用单独的工作日历。
3. 点击「只读连接」。Host 验证通过后日程卡自动更新。若地址泄露，在 Google 日历原处重置并重新连接。学校或企业管理员可能禁用了该地址，可使用下方 OAuth 方式。

[Google 官方说明](https://support.google.com/calendar/answer/37648?hl=zh-Hans)。每个 Host 同时连接一个日历，重新连接成功会清空旧日历的本地绑定和备注。

## 高级选项：Google Calendar OAuth

使用**自己的 Google OAuth 桌面应用客户端**，无需共享开发者密钥或第三方中转。每个 Host 同时使用一个日历。桌面浏览器必须在运行 Host 的电脑上；远程手机可以看日程，但不要在手机上打开授权用的 127.0.0.1 链接。

1. 在 [Google Cloud Console](https://console.cloud.google.com/) 建立或选择自己的项目，启用 [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com)。在 Google Auth Platform 填写应用信息、受众和联系信息。外部应用若处于 Testing，请把要授权的账号加入测试用户。
2. 在数据访问中仅配置 `https://www.googleapis.com/auth/calendar.events.readonly`。创建 **Desktop app / 桌面应用** OAuth 客户端，保存 Client ID 和 Client secret。不能用 API Key、服务账号或 Web 客户端替代。
3. 在日程卡点「连接日历」，在 **Host 电脑的系统浏览器** 打开一次性本机链接，5 分钟内展开「高级：使用 Google OAuth」，填写上述两项。Calendar ID 保留 `primary` 即自己的主日历，或填一个有权查看的日历 ID。不要在聊天中发送密钥、授权链接或验证码。
4. 在 Google 页面核对应用、账号和只读权限，确认后回到对话。日程卡可见时会自动刷新。若显示未授权，检查客户端类型、API、测试用户名单、组织策略。外部测试应用可能出现刷新令牌短期过期，届时请重新授权。重新连接成功会清除原账号的绑定与笔记，请先自行保留需要的内容。

## 绑定与跳转

- 单击「绑定会话」，粘贴本机的 `thread://sample-42?hostId=local` 格式链接或会话 ID。使用 Web 入口时也可在已打开的本机对话里点击「使用当前对话」再保存。此动作只取本次选择的会话标识，不读取消息。
- 「上次停在哪」「下一步」都可留空。每条日程可独立保存、编辑或清除，重复日程逐次绑定，不会把某一天的内容带到下次。改名或移动时间后如事件 ID 保持不变，绑定仍有效。
- 在对话旁点带 ↗ 的标题，或展开列表点 ↗，通过宿主导航到该会话。独立设置页用于配置，不承担导航。仅支持 Host 本地 Thread，不负责跨 Host、群聊或失效链接。
- 正在进行的定时事项按最早结束优先，其他重叠项在列表。空档显示下一项和等待时间；全天事项按日历时区单列，不占满工作时间。定时事项按设备时区显示，两种方式均过滤已取消记录；OAuth 另过滤明确标为本人拒绝和工作地点的记录。
- 在前台按秒更新时间边界，剩余时间向上取整到分钟。客户端每 20 秒检查一次，共用成功缓存（iCal 约 120 秒，OAuth 约 60 秒）；Google 订阅源本身可能延迟，不是实时推送。隐藏页面暂停轮询，恢复可见时检查。失败时会显示过期状态，逐步退避，最长 15 分钟。iCal 支持不超过 12 MiB 的 Google 私密订阅、重复安排和例外，最多显示今天 16 条全天和近期 48 条定时事项；OAuth 最多读取 5 页，每页 50 条，取得至少 8 个后续定时事项后停止继续翻页。无后台聊天消息、不推送通知。

## English quick start

Daymark is a community **CodexHost** extension targeting 0.52.0. Import the packaged ZIP in Plugins, enable it, then try Preview. A movable card appears on the main Desktop/Web surface. It shows current work, minutes remaining, next event, idle gaps and optional hand-off notes. Use the overflow menu to see overlapping or all-day events.

**No developer account needed.** Go to Google Calendar settings → select a calendar → Integrate calendar → Secret address in iCal format. Do not make your calendar public. In Daymark press Connect. Paste the private address only into the short-lived loopback form on the Host computer. Anyone with this address can read the whole calendar. Never post it in chat or issues. Refresh is approximately every two minutes, plus upstream caching.

**Optional OAuth:** Enable the Calendar API in your Google Cloud project. Set up the consent screen, add yourself as a test user if necessary and create a **Desktop app** OAuth client. Select Connect. Open the temporary loopback link on the computer running the Host, enter your own client ID and client secret there, and grant read-only event access. Use primary or one accessible calendar ID. This is not a hosted OAuth service.

Paste a local thread link, or use the Web surface's current-thread button, then save. Click the linked title on the floating card to jump back. Each occurrence has its own link. Opening the settings page does not read any chats. Reconnecting clears previous bindings. Disconnect before uninstalling. See [privacy](PRIVACY.md) for local storage and shared-client visibility.

## Licensing

Original Daymark code: MIT. The unmodified bundled ical.js 2.2.1 module is separately licensed under MPL-2.0. See [its license](third_party/ical-LICENSE.txt) and [upstream source](https://github.com/kewisch/ical.js/tree/v2.2.1). The distributed file is the unminified ES module from the npm package, not remote code.

## References

- [Host extension architecture](https://github.com/BytePioneer-AI/codex-host/blob/v0.52.0/docs/architecture/desktop-ui-extensions.md)
- [Google Desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app)
- [Calendar events.list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)
