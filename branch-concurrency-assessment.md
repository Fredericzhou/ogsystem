# 分支并发生产级评估

## 已实现

当前 Runtime 使用 `execution.maxInFlight` 控制单个 Run 的分支派发，默认值为 `1`，允许范围为 `1..64`。配置校验、JSON Schema 和 Graph Runner 使用同一硬上限；运行结束的 `branch_dispatch_summary` 记录配置值、模型调用峰值和物理并发判定。

执行路径由队列式 worker pool 消费 ready branch。worker 数量不超过 `maxInFlight`，任务结果按输入位置保存为 fulfilled/rejected，单个失败不会丢弃已经启动或后续已结算的任务。调度器使用轮转游标，避免固定排在前面的 active role 长期占用机会。

模型调用同时受三层限制：单 Run 的 `maxInFlight`，进程级 64 个模型执行槽，以及每个 Backend 16 个执行槽。每个槽位在 `finally` 中释放。停止请求会使 scheduler 停止派发新的 role；已经启动的调用仍使用 LangGraph cancellation signal 完成取消和清理。

状态提交、Join 激活、事件落盘、审计回调和 Git 结果证据经过单写入锁。提交前刷新 durable state，提交后在每个 stream chunk 和终态投影前再次读取 durable state，并从权威状态重建 runtime indexes。每个成功提交分配单调 `nextCommitSequence`，写入 `branch_commit_linearized` 事件；Join source snapshot 也保存该序号，便于判断先到、迟到和恢复顺序。

基础设施异常会写入 `branch_execution_infrastructure_failed`，包含 `runId`、`roleId`、`branchId`、错误类别和恢复状态，然后由上层统一失败。这样可以区分模型业务失败、已提交分支、未提交分支和批次级聚合失败。

## 已验证

```text
pnpm build
node --test tests/branch-concurrency.test.mjs tests/branch-concurrency-production.test.mjs tests/runtime-config-v2.test.mjs
pnpm run test:runtime-regression
node scripts/run-node-tests.mjs
git diff --check
```

覆盖内容：

- `maxInFlight = 1` 保持串行，`maxInFlight = 2` 产生真实重叠且峰值不超过配置值。
- 128 个 ready task 使用 16 worker，峰值不超过 16；8 个合成失败仍全部结算，后续 task 不丢失。\n- 真实 Graph Runner 在 `maxInFlight = 2/4/8` 下验证模型调用、checkpoint、Join 前沿和终态投影。\n- 取消中的 semaphore waiter 会立即移除；取消事件与基础设施失败事件分开记录。\n- 基础设施事件记录 `executionPhase` 和 `recoveryState`，区分未提交、执行完成未提交和已提交待投影。
- worker pool 保持输入顺序，失败结果和成功结果均可逐项恢复。
- `maxInFlight` 小于 1、非整数和超过 64 会被拒绝。
- Runtime 回归 23/23 通过，完整 Node 测试 517/517 通过。

## 仍需在部署环境验证

进程内限制已经具备，但 provider 级限流参数目前是固定的 16，项目级和跨进程全局配额仍应由部署层或共享协调器提供。真实 Backend 崩溃、跨进程多 Run、文件描述符上限、provider 429、Git worktree 大规模清理和长时间取消应在目标部署环境继续做压力与故障注入测试。

