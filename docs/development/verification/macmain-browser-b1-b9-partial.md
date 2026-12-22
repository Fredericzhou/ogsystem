# macmain Team Site browser acceptance record

- 时间：2026-12-22 至 2026-12-23（Asia/Shanghai）
- 分支：`teamsite-plan-macmain`
- 服务：`http://127.0.0.1:4203`（独立进程，`OGS_SITE_PROJECTS_DIR=C:\ogs\e2e\projects`）
- 正式 E2E 项目：`market-intel-codebuddy-e2e-5a151702`
- 正式 TeamVersion：`market-intel-e2e-bddbef54`（`trained`，CodeBuddy `hy4flash-free`）

## 结果

| 用例 | 结果 | 证据 |
| --- | --- | --- |
| B1 项目列表 | 通过：桌面打开 `/projects`，搜索后只显示目标项目，无横向溢出 | `macmain-b1-project-list.json`, `macmain-desktop-project-filter.png` |
| B2 项目工作台 | 通过：项目页默认显示 Tasks & Runs，可切换 Outputs、Materials、Team & Settings | `macmain-browser-b1-b6.json`, `macmain-desktop-workspace.png` |
| B3 创建 Task | 通过：新增任务抽屉可打开，输入、取消和加入清单可用 | `macmain-browser-b1-b6.json`, `macmain-desktop-new-task.png` |
| B4 暂停/继续 | 通过：Task `20261223-011521-60006066` 完成 `running → pause_requested → paused → resume → completed`，`sameRunId=true`，Run `20261223-011521-bb1fc02c` 保持不变；同时验证了 CodeBuddy schema 前导兼容修复和恢复锁释放 | `macmain-b4-pause-resume.json`；Task/Run API |
| B5 失败重试 | 通过 API 验证：Task `20261222-233344-065251c0` 产生两个失败 attempts，`/attempts` 返回完整两条记录，第二条为 current，旧 Run 保持只读 | `macmain-codebuddy-retry-attempts.json` |
| B6 Schedule | 通过：空时间显示校验；填写 `Asia/Shanghai` 的一次性时间后保存，API 返回 `kind=once` 和正确时区 | `macmain-schedule-acceptance.json`, `macmain-desktop-schedule-saved.png` |
| B5 attempt comparison | Passed: browser opened Task #2 attempts, showed both Runs and the two-column comparison section, `comparisonVisible=true`, with no pageerror or console error; request accounting reports `failedCount=0`, `httpFailureCount=0`, `criticalRequestFailureCount=0`, and `abortedRequestCount=103` for lifecycle cancellations | `macmain-b7-task2-attempts-comparison.json`, `macmain-b7-task2-attempts-comparison.png` |
| B7 Run deep link | Passed: opening `/projects/{projectId}/runs/{runId}` and refreshing kept the canonical URL and the same Project workspace with Task/Run context; no pageerror | `macmain-b7-deep-link.json` |
| B8 移动视口 | 通过：`390x844` 下切换主要区域，`scrollWidth=clientWidth=390`，无 pageerror | `macmain-mobile-acceptance.json`, `macmain-mobile-workspace.png` |
| B9 重启投影 | 通过：重启独立服务后 project/task/run/schedule 持久化并可读 | `macmain-restart-projection.json` |

## E2E-1

正式 CodeBuddy E2E-1 已通过，详见 `macmain-codebuddy-e2e-1-results.json`：真实 Run 为 `20261222-230046-08363387`，状态 `completed`，`evidenceAvailable=true`，能力快照包含 `websearch` 和 `webfetch`，事件中有 40 次 WebSearch 与 8 次 WebFetch，审计日志保存来源 URL 和摘要。

早期页面 smoke 使用的 `market-intel-office-e2e-d438822a` 与 draft TeamVersion 仅作为 UI 证据，不能作为 E2E-1 证据。

## 结论

The migrated macmain project list, workspace, Task creation, Schedule, attempts API, mobile layout, and restart projection are operational. B4 pause/resume, B5 retry plus browser attempt comparison, and B7 Run deep-link context retention have been verified. Real CodeBuddy `websearch` E2E-1 passed. Together with the desktop/mobile scan and evidence files, B1-B9 are currently accepted.





