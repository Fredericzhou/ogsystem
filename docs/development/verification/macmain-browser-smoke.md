# macmain 浏览器环境 smoke（历史阶段性记录）

> 本文件记录迁移早期仅覆盖 Projects 路由的 smoke，不是最终 B1-B9 结论。完整验收以 [macmain-browser-b1-b9-partial.md](macmain-browser-b1-b9-partial.md) 及其证据为准。

- 工作区：`teamsite-plan-macmain`
- 基线：`origin/macmain` `2bcb7fe72a13fdbb3d302d17496e8fc0522aa30f`
- Team Site：`http://127.0.0.1:4198/projects`
- 浏览器：Playwright `@playwright/test` + Chromium 1260 (`C:\Users\zhouf\AppData\Local\ms-playwright\chromium-1260\chrome-win64\chrome.exe`)
- 临时数据根：`%TEMP%\ogs-macmain-browser-*`，已清理

## 结果

| 视口 | 页面 | 页面级横向滚动 | JS page error | 未处理 rejection | 截图 |
|---|---|---:|---:|---:|---|
| 1440x900 | `/projects` | 0 | 0 | 0 | `macmain-desktop-projects.png` |
| 390x844 | `/projects` | 0 | 0 | 0 | `macmain-mobile-projects.png` |

`healthz` 返回 `{"status":"ok"}`；服务正常启动和停止。

## 历史限制

这次 smoke 只覆盖服务健康、Projects 路由和响应式无溢出。B1-B9 的真实任务交互（创建 Task、暂停/继续、重试、attempt 对比、Schedule、重启投影）未在本次 smoke 中判定通过；需要预置一个已训练 TeamVersion/Collaboration Project 后再执行完整浏览器验收。归档 visual acceptance 测试依赖已归档的 fixture 文件，直接调用会因缺少 `tests/archive/v1/classic-team-fixtures.mjs` 而阻塞，不能把该错误当作产品失败。
