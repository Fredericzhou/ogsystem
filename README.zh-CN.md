# 🧩 ogs — 面向多角色 AI 交付的事务性单工作区治理运行时

**以契约为基础、可审计的多角色 AI 工作流交付层。**

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md)

![License](https://img.shields.io/badge/license-Apache--2.0-blue)
![Version](https://img.shields.io/badge/version-1.0.0-green)
![Node](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![Tests](https://img.shields.io/badge/tests-240%2F240-success)
![Offline](https://img.shields.io/badge/LLM%20calls-0-informational)

- **仓库：** https://github.com/Fredericzhou/ogsystem
- **许可证：** Apache-2.0
- **版本：** 1.0.0

> ogs 把“智能体说完成了”变成“仓库能证明它完成了”。

## 🎯 为什么需要 ogs？

| 多角色 AI 工作流中的问题 | ogs 的处理方式 |
| :--- | :--- |
| 角色报告完成，但测试失败 | 只有声明的检查全部通过才发布 |
| 交接指向未经验证的版本 | 交接绑定 commit 与 SHA-256 摘要 |
| 并行修改冲突或丢失 | 每个角色使用独立 Git Worktree，显式 Join |
| 证据散落在智能体日志中 | 记录 commit、事件、检查与发布决策 |
| 被单一平台锁定 | 每个角色可绑定不同 harness，但共用同一交付契约 |

## ⚡ 快速开始（零 LLM 调用）

```bash
pnpm install --frozen-lockfile
pnpm run verify:all
```

不需要 API key。首次 `pnpm install` 可能需要访问包仓库；依赖安装完成后，`pnpm run verify:all` 可离线运行且不调用任何模型。
在本次记录环境中，完整验证约需 4 分钟（约 230 秒）。

## 🎬 看它运行

```bash
pnpm run demo:mock
```

脚本化的 planner、implementer、reviewer 会在真实 Git Worktree 上完成一次端到端流程，
并打印 approve、reject 与 stale-head 三种场景。

## 🧱 前置条件

Node.js >= 20、pnpm 10、Git（含 Git LFS）。Python 3 + `pytest` 仅用于冻结任务的
live-pilot oracle 检查与 mixed-harness 单元重跑；缺少 pytest 时 dry-run 会提前失败，而不是静默记录 0/0。
重跑真实模型 smoke 还需要你自己的 DeepSeek Harness ACP（`dsh --profile acp`）与
CodeBuddy/WorkBuddy ACP（`codebuddy --acp`）凭据；离线验证与 replay 不需要这些凭据。

## 🧱 架构一览

ogs 将关注点分为四层：工作流规则、角色执行设置、仓库操作与证据记录。无论角色由哪个 harness 执行，
交付契约保持一致。

![Four-layer OGSystem architecture](docs/assets/architecture.png)

## 🔁 工作流语义：Join 与有界返工

all-of Join 等待全部必需角色；quorum Join 在 K 个不同角色到达后继续。必需角色 skipped 会阻塞 all-of；
failed 状态不可被后续事件覆盖；返工循环受声明的预算限制。

```mermaid
flowchart LR
  C["Coordinator"] -->|split| A["Reviewer A"]
  C -->|split| B["Reviewer B"]
  A -->|arrived| J{"all_of / quorum(K)"}
  B -->|arrived| J
  J -->|ready| N["Next role"]
```

```mermaid
flowchart LR
  C["Coordinator"] -->|roles| J["Judge"]
  J -->|READY| P["Published"]
  J -->|NEEDS_REWORK| C
  J -->|FAILED / max| W["Withheld"]
```

## 🚦 发布门禁

发布是受控状态转移，不是进程退出的副作用。项目引用更新前失败，旧 head 保持不变；更新后失败进入显式
reconciliation，而不是静默发布。

```mermaid
stateDiagram-v2
  [*] --> CandidateReady
  CandidateReady --> FilesChecked: prepare files + check digests
  FilesChecked --> ProjectUpdated: expected commit still current
  ProjectUpdated --> Published: record publication
  CandidateReady --> Withheld: invalid candidate / digest fail
  FilesChecked --> Withheld: stale commit (CAS fail)
  ProjectUpdated --> Withheld: reconciliation fails
  Withheld --> [*]
  Published --> [*]
```

## ✅ 验证摘要

- **最近一次全量测试为 240/240 通过**；此后新增的 6 项 OpenCode JSON、Windows 原子写入和上下文投影回归测试均已在对应测试集中通过，全量复跑待执行；
- **3/3** 业务场景示例通过静态编译与契约校验；
- **6/6** 确定性 EFSM 消融轨迹通过；
- **5/5** 真实 Git 沙箱协议检查通过；
- **7/7** 确定性门禁故障矩阵通过（digest、stale head、merge conflict、failed role、rework budget、crash/resume、illegal transition/path）；
- **10/10** C-only functional smoke test 通过：5 个任务 × DeepSeek-V4-Flash 与 Hy4 flash 两个 ACP endpoint，全部发布并通过快照测试，审计字段与角色归属完整。该结果只支持功能 smoke，不用于估计失败率或比较模型。

## 📦 仓库结构

| 路径 | 用途 |
| :-- | :-- |
| `src/runtime`, `src/design` | Workspace / Release / EFSM / Join / Context Projection Map 运行时 |
| `benchmarks/` | live ACP smoke、确定性 EFSM/沙箱验证、可选 mixed-harness replay、历史实验记录 |
| `examples/` | 3 个纯文本业务场景 |
| `tests/` | 运行时单元测试（246 项） |
| `docs/` | 协议规约、设计级不变量与工作区契约 |

## 🔐 边界与不声称

> [!WARNING]
> Git Worktree 隔离的是工作目录，不是操作系统安全沙箱。发布门禁只检查声明的仓库/制品条件，
> 不判断 AI 修改的语义正确性。10/10 只是固定任务集上的 C-only functional smoke，
> 不用于估计失败率，也不是模型或 harness 优劣比较。

## 🛠 常用命令

```bash
pnpm run verify:all                  # 完整离线验证，零 LLM 调用
pnpm run demo:mock                   # 脚本化三角色 Git 事务演示
pnpm run experiment:mixed:dry-run     # 可选 mixed-harness 配置校验（历史 pilot 不作为主证据）
pnpm run experiment:mixed:replay -- benchmarks/results/mixed-harness
node benchmarks/summarize-c-smoke.mjs        # 重算 10-unit C smoke
node benchmarks/summarize-gate-fault-matrix.mjs  # 重算 7-case fault matrix
```

## 📚 论文与引用

当前 harness 工具、资源权限和验证状态以 [`docs/development/harness-tool-permission-matrix.md`](docs/development/harness-tool-permission-matrix.md) 为准；历史快照归档在 `docs/archive/`，不代表实时可用性。

运行时 JSON 结果、Windows 原子写入及上下文映射诊断修复见 [`docs/development/runtime-path-hardening.md`](docs/development/runtime-path-hardening.md)。

本仓库是 OGSystem 可复现实验与运行时实现。论文与引用信息见根目录 `README.md` 顶部的
repository 链接，以及 `docs/` 下的协议规约与设计级不变量文档。

## 📄 许可证

Apache License 2.0。
