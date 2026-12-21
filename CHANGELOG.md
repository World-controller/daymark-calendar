# Daymark · 更新记录 / Changelog

## 1.0.5 · 2026-12-21

- **日历同步**：网络请求在后台完成，慢请求不再阻塞卡片。失败时继续显示本次运行中上次成功同步的日程和时间，同时标明失败原因、连续失败次数与下次重试时间。网络重试间隔最长 2 分钟。
- **会话绑定**：确认会话名后，一键绑定当前本机会话。宿主支持时可按标题搜索近期会话；手填链接和进度备注默认折叠。不会自动绑定，不读取消息正文。
- **更新**：直接更新插件即可保留本机连接、绑定和备注，无需重新授权。

**English:** Slow calendar requests run in the background. Failed refreshes keep the last in-memory data visible and show the error and retry time. Link the active local thread explicitly or search recent titles where supported. Manual links and progress notes are optional. Update in place to keep existing connections and notes.

## 1.0.3 · 2026-12-21

- 增加中英文连接引导、网址类型检查和可选本机代理端口，修复浏览器表单提交错误。
- Guided setup, address validation, browser form fixes and an optional local proxy port.

## 1.0.0 · 2026-12-21

- 首次发布只读 Google 日历卡片、会话跳转与续接备注。
- Initial release with a read-only Google Calendar card, local thread links and notes.
