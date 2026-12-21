# Privacy / 隐私

- 可选本机代理：仅在手动指定端口时保存该端口，iCal 通过 127.0.0.1 上的 HTTP CONNECT 隧道访问 Google，保持 HTTPS 证书校验。
- Optional local proxy: a configured port is saved for this feed only. HTTPS to Google uses HTTP CONNECT via 127.0.0.1 with certificate verification enabled.

- 简易连接：本机后端向 calendar.google.com 只读获取用户提供的 iCal 私密订阅。**完整订阅可能含敏感详情和历史事项**，仅在 Host 内存中解析，页面只接收日程显示所需的字段。私密链接是凭据，同样存在下述本机私有文件。不会上传给维护者，不接受任意外部地址或跨站跳转。泄露请立刻到 Google 日历设置重置私密地址。
- OAuth 方式：只用 Google Calendar 事件只读范围。数据请求仅为所选日历的 events.list；授权及续期使用 Google OAuth。查询标题、开始和结束、时区、事件 ID、状态、类型以及与拒绝判断有关的标志。不请求正文、与会者邮箱、地点或会议链接。无写日历、私聊读取、发消息、广告、分析或第三方同步。
- 授权时仅在运行 Host 的电脑监听 127.0.0.1 随机端口，使用一次性链接、state 与 PKCE S256。仅向 Google 日历订阅、OAuth 与 Calendar API 的对应端点请求，不向项目维护者发送。访问令牌和事件列表仅留在后端内存。浏览器历史可能保留过期回调地址，请勿分享。
- `<Host data>/host-extension-data/daymark-calendar/state.json` 包含私密订阅地址或应用凭据、刷新令牌、日历标识、绑定的事件和会话 ID、手填笔记。以私有文件写入（POSIX 0600），**不是加密保险库**。保护自己的系统账号、磁盘和备份。插件不经共享设置保存凭据。仅在编辑绑定时使用宿主提供的本机会话标题、ID、更新时间和选中状态，标题搜索在本地完成，不读取消息正文。只有点击绑定后才保存所选 ID。
- 本地指运行 CodexHost 的 Host。客户端界面按需接收显示用的标题、时间、笔记、事件标识，以及操作所需的会话标识。连接同一 Host 的已授权客户端共用数据与操作权限；请勿在不信任的共享 Host 中连接私人日历。本项目不向外部服务器同步或公开个人映射。
- 在「••• → 断开并清除」删除本机状态，或卸载时勾选删除数据；另可在 [Google 账号连接](https://myaccount.google.com/connections) 撤销授权。断开不会修改或删除日历事项，也不会让 Google 原订阅地址失效。仅卸载而保留数据不等于注销。
- The easy connection downloads the full private iCal feed from calendar.google.com into Host memory, including possible sensitive historical details. The secret URL is stored in the local state file. Anyone holding the URL can read that calendar. Reset the address at Google if disclosed; disconnecting only erases the local copy.
- For OAuth, the only Calendar permission is read-only event access. The extension uses Google OAuth and Calendar directly, not an intermediary. Tokens and bindings are not sent to the publisher. Access tokens and events are memory-only. The local state file above contains the refresh token, desktop client credentials, selected calendar ID, links and notes. File permissions are not encryption.
- Authorized clients of the same Host can see and manage this information through the UI, except the OAuth credentials, which are not exposed by extension RPC. During link editing, the picker uses local thread titles, IDs, selection and update times. It stores only the selected ID and optional notes when you save. The extension does not read transcripts. Disconnect erases the local state; remove Google access separately using the link above. No analytics, tracking or calendar writes.
