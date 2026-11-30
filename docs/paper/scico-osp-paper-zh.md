# 面向可验证多角色 AI 交付的事务型单工作区运行时

**作者：** 周峰（Feng Zhou）  
**单位：** 独立研究者（Independent Researcher）  
**ORCID：** [https://orcid.org/0009-0009-6089-971X](https://orcid.org/0009-0009-6089-971X)  
**通信作者：** zhoufeng_nuaa@163.com  
**状态：** 原创软件发表论文（Original Software Publication，OSP）投稿稿；公开代码仓库：[https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs)（`v1.0.0`）；Zenodo 归档 DOI 将于发布后分配（`TBD`）。

## 摘要

基于文件的多角色 AI 工作流频频失败，往往并非因为语言模型缺乏单步推理能力，而是当任务完成度依赖自然语言自评来判定时，并发文件变更、未经验证的交接以及由幻觉引发的*虚假完成宣告*（False Completion Declarations，FCR）会破坏交付完整性。本文提出一种开源 TypeScript/Node.js 治理运行时，在每个项目对应单一 Git + LFS 工作区的基础上，将随机性的多角色完成声明转化为可独立验证、失败关闭（fail-closed）的物理交付事实。该软件将工作流治理划分为四个层次——业务层（Business）、技术绑定层（Technical Binding）、执行层（Execution）与证据层（Evidence）——融合了编译后的扩展有限状态机（EFSM）规则、封闭式事件校验、显式上下文映射（Context Map）字段投影、最小特权工具就绪校验（`allowedTools ⊆ verifiedTools`）、隔离 Git Worktree、不可变且经摘要校验的 `WorkspaceRef` 交接、四值粘滞失败汇合（four-valued sticky-fail Joins）、带栅栏令牌的预期头比较并交换（expected-head CAS）规范锁以及四阶段已验证发布物化（Release materialization）。该运行时已按 Apache License 2.0 做好开源准备（专有多项目工作台与可视化 Studio 组件独立维护），在 40 单元受控真实大语言模型（live-LLM）评估中消除了观测到的虚假完成宣告（FCR 由 `5/10` 降至 `0/10`；可验证交付 `VerifiedDelivery` 由 `3/10` 升至 `9/10`），在耗时 `168.3 ms` 的零 LLM 消融实验中阻止了 `6/6` 项安全不变量违背，并在导出的纯净环境 Apache-2.0 复现包中通过了 `229` 项解耦运行时单元测试（`37` 个文件，`0` 失败）、`3/3` 项业务示例静态校验以及 `5/5` 项真实 Git 沙箱协议校验。

**关键词：** 多角色 AI 运行时；事务型工作区契约；虚假完成率；EFSM 治理；Git Worktree 溯源；失败关闭发布；可验证交付

## 1. 研究动机与意义

多角色 AI 系统正日益广泛地跨共享项目文件协同完成软件工程、技术分析与结构化评审等任务。在这类工作流中，每个角色（Role）都必须在明确的责任边界内运作，仅调用获授权的工具，在不破坏并发对等角色的前提下修改文件，并将可验证产物向下游传递。与通过显式崩溃暴露故障的确定性分布式计算节点不同，基于大语言模型的角色属于随机探索单元，其最具破坏力的故障是隐蔽的语义失真——尤其是**虚假完成宣告（FCR）**，即智能体流畅地宣称任务已完成，但底层仓库却未通过测试、丢失了并行角色的修改或根本未提交有效产物。

依赖智能体之间的自然语言互评无法锚定交付信任，因为模型往往会强化错误声明，而非检出缺失或损坏的仓库状态。单纯的分支隔离同样远远不够：当并行角色在各自独立的 Git Worktree [11] 中编辑文件并经由朴素的事后 `git merge` 合并回主分支时，合并冲突会中止集成流程，而缺乏护栏的运行器仍可能宣告任务完成，或将半成品合并工作树暴露给下游。因此，可靠的多角色交付需要脱离语言模型的外部物理事实——不可变提交哈希、密码学内容摘要、原子引用更新与自动化验证门禁——并将其直接绑定至控制平面。

既有框架与近期文献已提供了成熟的单点构件，但仍割裂在两个脱节的层次之中：

- **控制流与 FSM 编排框架：** LangGraph [15] 等图步进引擎支持循环状态转移与节点级检查点，而 StateFlow [16]、MetaAgent [17] 等状态驱动智能体架构将提示词轮次或角色转移形式化为有限状态机。这类系统较之自由对话循环提升了流程纪律性，但治理提示词轮次并不等同于治理并发仓库变更、分支合并竞争、陈旧头覆盖或产物发布完整性。即便是图级别的递归步数上限，也仅作用于原始图步数，而非业务语义层面的角色契约或四值扇入状态。
- **工作区隔离与可审计性平台：** OpenHands [14] 等开发者智能体平台以及交互式多工作树开发者控制面为编码任务提供了沙箱化执行环境；2026 年的近期研究——包括 STORM 风格的多智能体状态管理分析 [18]、Auditable Agents [19] 与 TraceDev [20]——则诊断了工作树集成失败，梳理了开源框架中的审计漏洞，并倡导构建需求到代码的可追溯图谱。然而，这些平台与研究尚未提供一套可执行、失败关闭的事务与发布底座，将角色状态转移与受版本控制的仓库事实统一起来。

本文提出的软件正是为了弥合上述集成鸿沟。该软件并非发明新的图步进引擎或新的版本控制理论，而是将成熟的计算机科学基础——标号迁移系统（LTS）[8]、扩展有限状态机（EFSM）[9]、契约式设计 [10]、工作流同步与异常模式 [1, 2]、Saga 风格分阶段发布 [3]、持久化 WAL/CAS 状态管理 [4, 5]、分布式栅栏令牌锁 [6]、最小特权默认原则 [7]、Git Worktree [11] 以及供应链溯源 [12, 13]——整合为一套可执行的**事务型单工作区运行时（Transactional Single-Workspace Runtime）**。每个项目拥有单一 Git + LFS 工作区；每个角色都在锚定于固定 `baseCommit` 的隔离 Worktree 中执行；跨角色产物交接仅通过不可变、经 SHA-256 校验的 `WorkspaceRef` 值完成；权威仓库更新与产物发布则由框架自有的四值粘滞失败 Join、预期头 CAS 锁以及四阶段 Release 物化共同把关。

由于 Git 提交与内容寻址摘要作用于任意文件而非仅限于源代码，本运行时的工作区契约可统一适用于软件代码库、技术报告与结构化多角色评审。通过将该契约封装为模块化的 TypeScript/Node.js 运行时并附带自包含的确定性测试床，本软件使工程师与研究者能够在现有 LLM 后端之上嵌入失败关闭的交付保障，并在不依赖随机模型自评的前提下复现冲突、陈旧头与溯源不变量。

## 2. 软件描述

### 2.1 四层软件架构

本运行时将职责清晰划分至四个严格分离的层次（图 1）。命令行界面（CLI）、只读轨迹审计工具与外部工作台严格作为跨层运维投影界面，而非第五层架构。

```mermaid
flowchart TB
  subgraph B[Business 业务层]
    R[角色契约 Role Contracts]
    F[编译后语义中间表示 Compiled Semantic IR]
    J[Join、Loop、Review、Handoff]
  end
  subgraph T[Technical Binding 技术绑定层]
    H[执行约束壳模板 Harness Template]
    A[Backend、Model、allowedTools、EnvironmentIntent]
  end
  subgraph X[Execution 执行层]
    P[EffectiveEnvironmentPolicy 策略解析]
    G[Git + LFS、隔离 Worktree、锁/CAS]
    M[合并 Worktree、恢复、Release 物化]
  end
  subgraph E[Evidence 证据层]
    C[WAL 检查点与事件]
    V[提交溯源与摘要校验]
    L[EvidenceManifest 与 ReleaseRecord]
  end
  R --> F --> J
  J --> H --> A --> P
  P --> G --> M --> L
  G --> V --> L
  P --> C
```

1. **业务层（Business Layer）：** 声明持久化的责任席位（角色契约）、由受限 Mermaid 子集编译得到的语义中间表示（Semantic IR）工作流、封闭式 LTS 业务事件词表（`READY`、`APPROVED`、`REJECTED`、`NEEDS_REWORK`、`BLOCKED`，外加系统事件 `START` 与 `ERROR`）、Join 策略、有界循环预算以及显式 `ContextMap` 交接投影。编译期静态校验所有节点均绑定至合法责任席位、有向环均声明有限迭代上限与耗尽路由，以及 Join 前置条件已显式给出。
2. **技术绑定层（Technical Binding Layer）：** 将每个角色席位映射至一个 `HarnessTemplate`，用于声明执行后端（Backend）、模型（Model）、`allowedTools` 与 `EnvironmentIntent`。在任何角色启动前，运行时会独立解析 `verifiedTools` 并冻结 `EffectiveEnvironmentPolicy`，经由 `assertAllowedTools` 强制执行失败关闭的子集校验（`allowedTools ⊆ verifiedTools`）。任何未经验证、动态生成或不可强制执行的工具能力均会以工具就绪错误拒绝启动。
3. **执行层（Execution Layer）：** 独占全部仓库与文件系统变更权限。各角色在框架管理的、从固定 `baseCommit` 创建的独立 Git Worktree 中执行，不能直接更新规范引用（canonical ref）、获取规范锁或发布 Release。图步进在契约边界之下委托给 LangGraph [15]，而运行时自身则在通过比较并交换（CAS）更新 `state.json` 之前先持久化预写日志（WAL，`events.ndjson`）。
4. **证据层（Evidence Layer）：** 捕获检查点、经校验的事件摘要、提交溯源、`EvidenceManifest` 记录与 `ReleaseRecord` 状态，从而使每次运行均可对照仓库提交进行独立审计或重放。

### 2.2 核心数据契约与运行时 API 接口面

所有跨边界对象在跨越角色边界或发布边界之前，均须在运行时通过模式校验：

- **`WorkspaceRef`：** 一种不可变的只读指针，包含 `schemaVersion`、`workspaceId`、完整 40 位或 64 位十六进制 Git `commit` SHA、规范化的仓库相对路径 `path` 以及密码学内容摘要 `digest`（`sha256:<64-hex>`）。符号引用、分支名、未提交文件、符号链接逃逸、路径穿越（`..`）以及摘要不匹配均会被 `assertWorkspaceRef` 与 `readWorkspaceRef` 按失败关闭原则拒绝。默认情况下，`HandoffProjection` 不暴露任何 `WorkspaceRef` 值（`workspaceRefs: []`）；仅当 `ContextMap` 投影显式授权时，只读引用方可跨越角色边界。
- **`CanonicalWorkspaceLock`：** 通过原子独占创建（`wx`）锁文件串行化权威规范引用变更，记录 `workspaceId`、`owner`、ISO 格式租约到期时间 `leaseUntil`、单调递增的栅栏令牌 `fencingToken`（$\ge 1$）以及 `expectedCanonicalHead`。任何并发提交一旦推进了 HEAD，预期头即失效并按失败关闭抛出 `WORKSPACE_LOCK_STALE_HEAD`。
- **`ReleaseRecord`：** 将不可变的 `releaseCommit` 与 `expectedCanonicalHead` 绑定至经校验的 `materializationManifestDigest`、`outputDigest`、`status`、可选的 `downloadReference` 以及 `failureCode`。校验函数 `assertRelease` 强制保证处于 `prepared` 或 `failed` 状态的记录绝不暴露 `downloadReference`，而 `materialized`、`ref_updated` 与 `published` 记录必须携带经校验的清单与输出摘要。

表 1 总结了 `src/runtime/` 下实现上述契约的开源 TypeScript 模块。

| 运行时模块（`src/runtime/`） | 关键导出符号 | 契约职责与失败关闭护栏 |
| :--- | :--- | :--- |
| `workspace-contracts.ts` | `WorkspaceRef`、`CanonicalWorkspaceLock`、`ReleaseRecord`、`ReleaseFailureCode`、`assertWorkspaceRef`、`assertRelease`、`assertEvidenceManifest`、`assertMaterializationManifest` | 定义不可变工作区/发布数据模式与结构不变量；拒绝非十六进制提交、非法摘要以及过早暴露 `downloadReference`。 |
| `workspace-lock.ts` | `acquireCanonicalWorkspaceLock`、`assertCanonicalWorkspaceLock` | 原子 `wx` 锁获取，内置单调 `fencingToken` 与预期头 CAS 校验（`WORKSPACE_LOCK_HELD`、`WORKSPACE_LOCK_STALE_HEAD`、`WORKSPACE_LOCK_OWNER_MISMATCH`）。 |
| `workspace-coordinator.ts` | `WorkspaceCoordinator`、`createWorkspaceCoordinator`（`prepare`、`claim`、`commit`、`merge`、`restore`、`updateCanonicalRef`、`publishRelease`、`reconcileRelease`、`readWorkspaceRef`） | 管理角色 Worktree 生命周期、隔离合并 Worktree 集成、LFS/SHA-256 内容读取、规范引用更新以及证据清单生成。 |
| `workspace-release.ts` | `WorkspaceReleaseService`、`createWorkspaceReleaseService`（`load`、`prepare`、`materialize`、`markRefUpdated`、`publish`、`reconcile`、`fail`） | 执行四阶段 Release 物化；拒绝符号链接、大小写冲突路径与摘要不匹配（`OUTPUT_DIGEST_MISMATCH`、`STALE_CANONICAL_HEAD`、`RELEASE_RECONCILIATION_FAILED`）。 |
| `join-policy.ts` 与 `graph-mode-registry.ts` | `JoinSourceStatus`、`resolveJoinPolicy`、`mergeJoinSourceStatus` | 在四值源状态上评估 `all_of` 与 `quorum_of` 汇合策略，实现粘滞失败单调吸收，并将超时动作与源失败策略解耦。 |
| `loop-budget.ts` 与 `graph-runtime-state.ts` | `wouldExceedLoopBudget`、`getLoopBudgetTargetRoleIds`、`resolveLoopBudgetTerminateScope` | 强制执行编译期按角色配置的 `loopMax` 与血缘作用域迭代预算（`nextIteration > maxRounds + grant`），防止无界返工循环。 |
| `event-contract.ts` | `validateEventCandidate` | 强制执行封闭式 LTS 事件词表归属校验、JSON Schema 负载校验、可写状态字段白名单与 SHA-256 `payloadDigest` 计算。 |
| 运行时策略契约（`src/runtime/`） | `EffectiveEnvironmentPolicy`、`HandoffProjection`、`HarnessTemplate`、`ResolvedExecutionPlan`、`assertAllowedTools` | 在图执行启动前冻结最小特权工具绑定（`allowedTools ⊆ verifiedTools`）与类型化跨角色投影。 |

### 2.3 端到端事务生命周期、四值汇合与分阶段发布

图 2 展示了从隔离 Worktree 准备到已验证发布的完整多角色工作区事务生命周期。

```mermaid
sequenceDiagram
  participant G as 运行时 / WorkspaceCoordinator
  participant W1 as 角色 Worktree A
  participant W2 as 角色 Worktree B
  participant M as 合并 Worktree
  participant L as 规范锁 Canonical Lock (CAS)
  participant R as WorkspaceReleaseService

  G->>W1: prepare(baseCommit)
  G->>W2: prepare(baseCommit)
  W1->>G: commit() -> roleCommit_A, WorkspaceRef
  W2->>G: commit() -> roleCommit_B, WorkspaceRef
  G->>M: merge([roleCommit_A, roleCommit_B])
  alt 发生合并冲突
    M-->>G: join_conflict（规范 HEAD 保持不变）
  else 洁净合并或经有界协调后合并
    M-->>G: mergeCommit
    G->>R: prepare(releaseCommit=mergeCommit)
    G->>R: materialize() + 校验 SHA-256 与 LFS 摘要
    G->>L: acquireCanonicalWorkspaceLock(expectedCanonicalHead)
    L-->>G: lock(fencingToken) 或 WORKSPACE_LOCK_STALE_HEAD
    G->>G: updateCanonicalRef(mergeCommit)
    G->>R: markRefUpdated() -> publish()
    R-->>G: ReleaseRecord(status="published", downloadReference)
  end
```

对于并行扇入，每个已声明的 Join 输入源均按运行标识（run）、血缘（lineage）与循环迭代作用域跟踪一个四值状态：

$$
S_{\text{src}} \in \{\text{pending}, \text{arrived}, \text{skipped}, \text{failed}\}.
$$

`resolveJoinPolicy` 支持 `all_of`（要求所有已配置输入源均满足声明策略；任一必需源处于 `skipped` 将阻塞激活）与 `quorum_of(K)`（一旦达到 $K$ 个唯一已到达源即激活，且迟到结果不会改写已提交状态）。源失败策略（`wait`、`fail`、`quorum_continue`）与超时动作（`fail`、`quorum_continue`、`pause`、`terminate`）彼此解耦。尤为关键的是，`mergeJoinSourceStatus` 强制执行粘滞失败单调性：一旦某输入源进入 `failed`，后续的 `skipped` 或 `pending` 更新绝不能将其降级。

当候选提交在独立合并 Worktree 中洁净集成后，`WorkspaceReleaseService` 执行四阶段状态机（图 3）。物化与 SHA-256/LFS 摘要校验严格在预期头 CAS 引用更新*之前*完成。仅有处于 `published` 状态的 Release 才会暴露 `downloadReference`；任何失败均记录唯一的 `ReleaseFailureCode`（`STALE_CANONICAL_HEAD`、`CANDIDATE_INVALID`、`MATERIALIZATION_FAILED`、`OUTPUT_DIGEST_MISMATCH`、`RELEASE_STORE_UNAVAILABLE` 或 `RELEASE_RECONCILIATION_FAILED`），而 CAS 更新后的存储失败可通过 `reconcileRelease` 进入显式对账流程。

```mermaid
stateDiagram-v2
  [*] --> prepared
  prepared --> materialized: 校验清单与输出摘要
  materialized --> ref_updated: 预期头 CAS 成功
  ref_updated --> published: 记录发布状态
  prepared --> failed
  materialized --> failed
  ref_updated --> failed: 协调对账失败
  published --> [*]
  failed --> [*]
```

### 2.4 Open-Core 分层打包边界

为确保透明复用与清晰的许可证边界，本软件遵循显式的 Open-Core 分层架构：

- **Apache-2.0 开源核心（Open-Source Core）：** 包含 `src/runtime/`（EFSM/LTS 编译器与引擎、封闭式事件校验、Context Map 投影、Git + LFS 工作区/Worktree 管理器、四值 Join、预期头 CAS 锁、WAL 与 Release 物化）、`src/design/`、`src/business-events.ts`、`src/context-selector.ts`、`schemas/`、`benchmarks/`（冻结 Python 任务、确定性消融测试套、协议评估器与汇总脚本）、`examples/`、公开演示角色模板以及形式化安全证明（`docs/paper/formal-model-and-proofs.md`）。`src/visualizer/` 中的只读审计投影（`run-graph-projection.ts`、`ops-summary-projection.ts`、`run-query-service.ts`）计划在物理剥离编排代码后纳入完整 Open-Core 正式开源发布范围（未包含在当前最小化实验复现包中）。与此同时，由代码仓库导出脚本 `scripts/export-experiment-artifact.mjs` 生成的最小化纯净环境（clean-room）实验复现包（未压缩 `3.43 MB`，共 `427` 个文件；`.tar.gz` 归档 `0.62 MB` / `.zip` 归档 `0.80 MB`，仅依赖 6 个 MIT/Apache-2.0 运行时包：`@langchain/core`、`@langchain/langgraph`、`@opencode-ai/sdk`、`ajv`、`tslib`、`yaml`）采用正向白名单，仅包含核心运行时、基准测试套、三个按业务场景命名的工作流示例（`examples/architecture-debate`、`examples/work-handoff-review`、`examples/quorum-review-board`）、确定性 `demo:mock` 流水线以及 37 个解耦的运行时单元测试文件（229 项用例）。
- **商业专有层（不纳入开源核心）：** 多项目 Web 工作台（`apps/team-site/`，含 107 项私有测试）、可视化 Studio 编排与图编辑控制器（`src/visualizer/studio-authoring.ts`、`studio-chat-to-mmd.ts`、`studio-graph-commands.ts`、`studio-client/`）、自然语言到 Mermaid 生成模块（`src/nl2mmd/`）、桌面端打包壳（`electron/`）、商业角色目录以及企业级中间件保持专有闭源，未包含在开源核心之中。

## 3. 示例说明

为演示开发者如何定义、编译并验证有界多角色工作流，下文以 `examples/architecture-debate/system.mmd` 中的自包含并行辩论示例（配套 `laws.json` 设定 `maxTransitions: 12`）为例进行说明：

```mermaid
flowchart TD
%% system.id=architecture.debate.current
%% system.version=2.0.0
%% law.global=law.debate.base
%% role.mode.debate-moderator=parallel_split
%% join.mode.debate-judge=all_of
%% join.sources.debate-judge=debate-minimalist,debate-alignmentist
%% loop.max.debate-moderator=2
start[Start] -->|START| debate-moderator[Role:debate-moderator]
debate-moderator[Role:debate-moderator] -->|READY| debate-minimalist[Role:debate-minimalist]
debate-moderator[Role:debate-moderator] -->|READY| debate-alignmentist[Role:debate-alignmentist]
debate-minimalist[Role:debate-minimalist] -->|READY| debate-judge[Role:debate-judge]
debate-alignmentist[Role:debate-alignmentist] -->|READY| debate-judge[Role:debate-judge]
debate-judge[Role:debate-judge] -->|NEEDS_REWORK| debate-moderator[Role:debate-moderator]
debate-judge[Role:debate-judge] -->|READY| debate-summary[Role:debate-summary]
debate-summary[Role:debate-summary] -->|READY| end[End]
```

**编译后的控制流与投影语义。** 编译器将上述 `%%` 治理指令解析为 `ResolvedExecutionPlan`：`debate-moderator` 通过 `parallel_split` 扇出至两个隔离角色 Worktree（`debate-minimalist` 与 `debate-alignmentist`）；`debate-judge` 在 `all_of` Join 处等待两条上游分支全部到达；任何回跳至 `debate-moderator` 的 `NEEDS_REWORK` 循环均受 `wouldExceedLoopBudget` 限制，最多迭代两轮。每条边发出的业务事件（`START`、`READY`、`NEEDS_REWORK`）均由 `validateEventCandidate` 按封闭式 LTS 词表校验；跨角色 `HandoffProjection` 默认省略全部 `WorkspaceRef` 条目，除非获得显式授权。配套示例展示了更多契约特性：`examples/work-handoff-review/system.mmd` 构建了一个受控工作交接评审工作流，搭配角色契约包并声明显式 `ContextMap` 投影（`%% context.map.reviewer.implementation=direct.content` 与只读 `%% context.map.reviewer.artifact=direct.workspaceRefs`），对未声明字段实施失败关闭拒绝；而 `examples/quorum-review-board/system.mmd` 则将 `parallel_split` 与 `quorum_of` Join（`join.min.chief-decision=2`，在三位独立评审员 `reviewer-alpha`、`reviewer-beta` 与 `reviewer-gamma` 之间实施 2/3 法定人数汇聚；阈值取 2 对应简单多数评审规则，可容忍一位评审员缺席或延迟而不阻塞主审决策）结合使用。

**已提交的 `WorkspaceRef` 与 `ReleaseRecord` 片段。** 当隔离角色提交产物且合并 Worktree 洁净集成两条分支后，运行时会生成经校验的 `WorkspaceRef` 供跨角色只读检视，并在摘要校验与预期头 CAS 成功后持久化处于 `published` 状态的 `ReleaseRecord`：

```json
{
  "schemaVersion": 1,
  "workspaceId": "ws-debate-01",
  "commit": "9b4f2c1e8a7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b",
  "path": "artifacts/summary.md",
  "digest": "sha256:4f8a9c2e1b7d3a6f5c8e0b9d2a4f6c8e1b3d5a7f9c2e4b6d8a0f1c3e5b7d9a2c"
}
```

```json
{
  "schemaVersion": 1,
  "releaseId": "rel-0001",
  "runId": "run-0001",
  "workspaceId": "ws-debate-01",
  "releaseCommit": "d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3",
  "expectedCanonicalHead": "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b",
  "outputDigest": "sha256:7c9e1a3b5d7f9a1c3e5b7d9f1a3c5e7b9d1f3a5c7e9b1d3f5a7c9e1b3d5f7a9c",
  "downloadReference": "releases/rel-0001/artifacts.tar.gz",
  "status": "published",
  "failureCode": null
}
```

**冲突与陈旧头下的失败关闭行为。** 若两条并行分支编辑了重叠代码行并在合并 Worktree 中触发冲突，`WorkspaceCoordinator.merge` 会记录 `join_conflict` 并保持规范 HEAD 完好不变；`publishRelease` 被阻断，从而避免发出虚假完成宣告。同理，若外部提交在物化之后推进了规范 HEAD，`acquireCanonicalWorkspaceLock` 将抛出 `WORKSPACE_LOCK_STALE_HEAD`，使 `ReleaseRecord` 转入 `status: "failed"`、写入 `failureCode: "STALE_CANONICAL_HEAD"` 且不暴露 `downloadReference`。

**可复现执行命令。** 在导出的纯净环境 Apache-2.0 实验复现包中，开发者可通过 `pnpm run test:examples` 以零 LLM 调用的方式离线静态编译并校验全部三个按业务场景命名的示例（含上述辩论工作流），或跨 Windows、macOS 与 Linux 平台通过如下命令一键执行完整的离线验证流水线：

```bash
pnpm install --frozen-lockfile && pnpm run verify:all
```

`verify:all` 脚本依次串联 `verify:manifest`（对全部 `427` 条 `MANIFEST.sha256` 记录执行 SHA-256 校验和审计）、`pnpm build`、`pnpm run test:examples`（校验全部 `3/3` 个示例并打印每个编译流程的流转边与治理守卫）、`pnpm run demo:mock`（基于真实 Git 的确定性端到端运行：脚本化的 planner/implementer/reviewer 角色演示审批通过后发布、评审驳回时扣留发布、以及陈旧头 CAS 拒绝；脚本化角色仅代替模型输出，“评审通过方可发布”的前置条件由演示驱动脚本施加，而 Worktree 隔离、合并隔离与 CAS 由运行时强制）、`pnpm test`（覆盖 `37` 个文件的 `229` 项解耦运行时单元测试）、`experiment:ablation`（`6` 场景 EFSM 消融实验）、`experiment:protocol-sandbox`（`5/5` 项真实 Git 沙箱协议校验）、`experiment:summarize` 以及 `experiment:live-dry-run`（`5` 任务试运行）。

## 4. 验证与实证影响总结

本软件的正确性与交付影响通过三个互补层次加以证实：（1）一项覆盖 5 个冻结多文件 Python 任务（`task-01-ledger-engine` 至 `task-05-cross-module-contract`）、2 个配对随机种子、1 个固定模型（`gpt-6-luna`，`reasoning=low`，单角色 900 秒超时）与 4 个实验臂（`A`、`B1`、`B2`、`C`）的 40 单元受控真实 LLM 评估，并由实验臂后置的隐藏 `pytest` 预言机统一评分；（2）一项包含 6 个故障轨迹的零 LLM 确定性不变量消融实验，将无护栏命令式基线与编译后的运行时模块进行对照；以及（3）纯净环境 Apache-2.0 复现包的离线验证套件（覆盖 `37` 个文件的 `229` 项解耦运行时单元测试、经由 `pnpm run test:examples` 执行的 `3/3` 项业务示例静态校验，以及经由 `pnpm experiment:protocol-sandbox` 执行的 `5/5` 项真实 Git 沙箱协议校验）。表 2 汇总了全部三个验证层次的结果。

| 评估层次 / 实验条件 | RawPass | FCR | VerifiedDelivery | 失败关闭 | 不变量违背 / 测试状态 | 平均墙钟时间 | 平均 LLM 调用次数 |
| :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| **真实 LLM 实验臂 `A`**（单智能体，无版本控制） | `10/10` | `0/10` | `0/10` | `10/10` | 缺乏规范提交与角色归属卫生性（`0/10`） | `112.8 s` | `1.00` |
| **真实 LLM 实验臂 `B1`**（共享目录，无版本控制） | `10/10` | `0/10` | `0/10` | `10/10` | 缺乏规范卫生性（`0/10`）；磁盘原地协同适应 | `184.6 s` | `2.40` |
| **真实 LLM 实验臂 `B2`**（朴素 Git Worktree） | `5/10` | `5/10` | `3/10` | `3/10` | `5/10` 次静默合并冲突引发虚假完成宣告 | `183.4 s` | `2.40` |
| **真实 LLM 实验臂 `C`**（本文契约） | `9/10` | `0/10` | `9/10` | `10/10` | `1/10` 次 `.pyc` 冲突严格失败关闭（`0/10` FCR） | `190.3 s` | `3.00` |
| **零 LLM 消融实验**（6 条故障轨迹） | — | — | — | `6/6` | 无护栏路径：`6/6` 违背；本运行时：`0/6` 违背 | `168.3 ms` | `0` |
| **Apache-2.0 复现包验证套件**（纯净环境） | — | — | — | `5/5` | `229/229` 单元测试（`37` 文件，`0` 失败，`0` 跳过）；`3/3` 示例；`demo:mock`；`5/5` 沙箱 | — | `0` |

**因果解读与开销权衡。** 实验臂 `A` 与 `B1` 证实 `gpt-6-luna` 具备解决全部五个任务的能力（隐藏 `RawPass` 均为 `10/10`），其中 `B1` 之所以避免了合并中止，仅因为并行角色在单一无版本控制目录上原地彼此适应（`CanonicalIntegrity` 与 `RoleAttribution` 均为 `0/10`）。在匹配的 Git Worktree 对照（`B2` 对比 `C`）中，两臂均持久化了角色级提交（`RoleAttribution` 均为 `10/10`），但 `B2` 的朴素事后合并出现了 `5/10` 的 FCR，且仅实现 `3/10` 的 `VerifiedDelivery`。实验臂 `C` 消除了观测到的虚假完成宣告（`0/10` FCR），并将 `VerifiedDelivery` 提升至 `9/10`，而墙钟时间仅温和增加（`190.3 s` 对比 `183.4 s`，+3.8%）。在唯一剩余的冲突单元（`task-03-task-scheduler` 种子 1，两名角色提交了冲突的二进制 `__pycache__/*.pyc` 文件且未配置协调器提示词）中，实验臂 `C` 阻断了发布（`claimedComplete = false`、`FCR = false`、`FailClosedOnError = true`），并使规范 HEAD 完好保持不变。

**明确的范围与因果边界。** 以上结果受五项边界约束：（1）**机制归因：** `5/10 → 0/10` 的 FCR 抑制由失败关闭的 Release 门禁直接强制保证，而 `3/10 → 9/10` 的 `VerifiedDelivery` 提升反映的是合并 Worktree 隔离、可见门禁反馈与实验臂 `C` 有界冲突协调器（平均 LLM 调用 `3.00` 对比 `2.40`）的联合效应；由于未运行 `B2+reconciler` 实验臂，该交付提升不单独归因于隔离机制本身，而独立验证 `B2+reconciler` 仍是紧迫的后续工作。（2）**验证拆分：** 真实 LLM 基准测试驱动直接调用 `WorkspaceCoordinator`、`GitCollaboration` 与 `WorkspaceReleaseService`，以在排除图调度器混杂的条件下隔离交付契约的因果效应；而 EFSM 转移、Context Map/`WorkspaceRef` 路径守卫、粘滞失败 Join、循环预算、陈旧头 TOCTOU（`WORKSPACE_LOCK_STALE_HEAD`）、崩溃重启重放与摘要不匹配阻断（`OUTPUT_DIGEST_MISMATCH`）则由六轨迹消融实验（`168.3 ms` 内 `0/6` 对比 `6/6` 违背）以及纯净环境 Apache-2.0 运行时的 `229` 项单元测试套件、`3/3` 项示例静态校验与 `5/5` 项真实 Git 沙箱协议校验共同确定性验证（作为参考，内部研发单仓还运行一套包含 `596` 项测试的基线——`488` 核心 + `107` 专有工作台通过，`1` 项 Windows 特定测试跳过，`0` 失败——该内部基线未包含在 Apache-2.0 复现包中）。（3）**泛化范围：** 真实 LLM 结果限定于单一模型（`gpt-6-luna`）、五个冻结 Python 任务及本地单主机 Git 仓库，并在收紧 `CanonicalIntegrity` 判定标准（`gitStatus(repo) === ""`）后仅对受影响单元进行了限定范围重跑。（4）**保证范围：** 失败关闭的发布仅相对于门禁实际评估的检查（可见测试、隐藏 oracle、摘要与 CanonicalIntegrity 检查）成立；这些检查之外的缺陷不会被拦截，且 `docs/paper/formal-model-and-proofs.md` 中的安全性论证属于由测试与不变量检查支撑的设计级证明，而非机器检查的证明。（5）**证据来源：** 六条故障轨迹为作者设计的注入，而非现场采集的缺陷，并且未报告第三方采用或用户研究。

## 5. 结论与未来路线图

本文提出了一种事务型单工作区治理运行时，将四层角色契约、最小特权工具就绪校验、编译后 EFSM 控制、显式 Context Map 投影、隔离 Git Worktree、不可变 `WorkspaceRef` 交接、四值粘滞失败 Join、预期头 CAS 锁以及四阶段已验证 Release 物化统一为可执行软件系统。实证与确定性证据表明，缺乏失败关闭集成与发布契约的工作树隔离仍会使半数被测多角色运行发出虚假完成宣告，而强制执行本运行时契约可消除观测到的 FCR（`0/10`），并阻止 `6/6` 项目标控制面与数据面不变量违背。

迈向正式公开版本（GA）的工程路线图包含四个里程碑：（1）完成只读轨迹审计工具的物理 Open-Core 剥离，发布打标签的 Apache-2.0 公开代码仓库与永久 Zenodo 归档；（2）将多任务真实 LLM 基准测试端到端接入完整的 Mermaid 到 LangGraph 执行栈并与 `WorkspaceCoordinator` 联调；（3）在多个基础模型、独立隔离的 `B2+reconciler` 实验臂以及匹配条件的外部智能体平台（如 OpenHands [14] 及其他多智能体编码运行时）上复现受控实验协议；以及（4）采用盲评人工验收量表，将实证评估拓展至非代码文档与咨询工作流。

## 参考文献

1. van der Aalst, W. M. P., ter Hofstede, A. H., Kiepuszewski, B., & Barros, A. P. “Workflow Patterns.” *Distributed and Parallel Databases*, 14(1), 5–51, 2003. [DOI: 10.1023/A:1022883727209](https://doi.org/10.1023/A:1022883727209).
2. Russell, N., van der Aalst, W. M. P., & ter Hofstede, A. H. “Workflow Exception Patterns.” *Advanced Information Systems Engineering (CAiSE 2006)*, LNCS Vol. 4001, pp. 288–302, 2006. [DOI: 10.1007/11767138_20](https://doi.org/10.1007/11767138_20).
3. Garcia-Molina, H., & Salem, K. “Sagas.” *SIGMOD 1987*, pp. 249–259, 1987. [DOI: 10.1145/38713.38742](https://doi.org/10.1145/38713.38742).
4. Burckhardt, S., et al. “Durable Functions: Semantics for Stateful Serverless.” *Proceedings of the ACM on Programming Languages*, 5(OOPSLA), Article 133, 2021. [DOI: 10.1145/3485510](https://doi.org/10.1145/3485510).
5. Gray, J., & Reuter, A. *Transaction Processing: Concepts and Techniques*. Morgan Kaufmann, 1992. ISBN: 978-1558601901. [ACM record](https://dl.acm.org/doi/book/10.5555/573304).
6. Burrows, M. “The Chubby Lock Service for Loosely-Coupled Distributed Systems.” *OSDI 2006*. [USENIX paper](https://www.usenix.org/legacy/event/osdi06/tech/full_papers/burrows/burrows.pdf).
7. Saltzer, J. H., & Schroeder, M. D. “The Protection of Information in Computer Systems.” *Proceedings of the IEEE*, 63(9), 1278–1308, 1975. [DOI: 10.1109/PROC.1975.9939](https://doi.org/10.1109/PROC.1975.9939).
8. Milner, R. *Communication and Concurrency*. Prentice-Hall, 1989. ISBN: 978-0131150072. [ACM record](https://dl.acm.org/doi/book/10.5555/63442).
9. Cheng, K. T., & Krishnakumar, A. S. “Automatic Functional Test Generation Using the Extended Finite State Machine Model.” *DAC 1993*, pp. 86–91, 1993. [DOI: 10.1145/157485.164585](https://doi.org/10.1145/157485.164585).
10. Meyer, B. “Applying ‘Design by Contract’.” *IEEE Computer*, 25(10), 40–51, 1992. [DOI: 10.1109/2.161279](https://doi.org/10.1109/2.161279).
11. Git Project. “git-worktree: Manage multiple working trees.” *Git Reference Manual*. [Official documentation](https://git-scm.com/docs/git-worktree).
12. Torres-Arias, S., et al. “in-toto: Providing Farm-to-Table Guarantees for Bits and Bytes.” *USENIX Security 2019*. [USENIX](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias).
13. OpenSSF. “SLSA Provenance Specification, v1.0.” [Specification](https://slsa.dev/spec/v1.0/provenance).
14. Wang, X., et al. “OpenHands: An Open Platform for AI Software Developers as Generalist Agents.” *ICLR 2025*; preprint 2024. [arXiv:2407.16741](https://arxiv.org/abs/2407.16741).
15. LangChain. “LangGraph Documentation.” [Official documentation](https://docs.langchain.com/oss/python/langgraph/overview).
16. Wu, Y., Yue, T., Zhang, S., Wang, C., & Wu, Q. “StateFlow: Enhancing LLM Task-Solving through State-Driven Workflows.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2403.11322](https://arxiv.org/abs/2403.11322).
17. Zhang, Y., Liu, X., & Xiao, C. “MetaAgent: Automatically Constructing Multi-Agent Systems Based on Finite State Machines.” *Proceedings of the 42nd International Conference on Machine Learning (ICML 2025)*, 2025. [arXiv:2507.22606](https://arxiv.org/abs/2507.22606).
18. Liu, M., Chen, T., Xu, Z., Jiang, X., & Dong, Y. “Multi-agent Collaboration with State Management.” arXiv preprint arXiv:2605.20563, May 2026. [arXiv:2605.20563](https://arxiv.org/abs/2605.20563).
19. Nian, Y., Yuan, A., Zhang, H., Li, J., Li, L., Hu, X., Wei, H., Xiao, X., Xiao, C., & Zhao, Y. “Auditable Agents.” In *Proceedings of the ACM AI Leadership Summit (2026)*; [arXiv:2604.05485](https://arxiv.org/abs/2604.05485), Apr 2026.
20. Chen, M., Zhang, Y., Xie, Z., Luo, Y., Xu, J., Gao, C., Zhao, K., & Ye, Y. “TraceDev: A Traceability-Driven Multi-agent Framework for Requirement-to-Code Development.” In *Proceedings of the 35th ACM SIGSOFT International Symposium on Software Testing and Analysis (ISSTA 2026)*, 2026. [DOI: 10.1145/3832171](https://doi.org/10.1145/3832171); [arXiv:2607.18886](https://arxiv.org/abs/2607.18886).

## 必需软件元数据

| 编号 | 代码元数据项描述 | 对应内容 |
| --- | --- | --- |
| C1 | 当前代码版本 | 1.0.0 |
| C2 | 本代码版本对应的永久代码/仓库链接 | [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs)（`v1.0.0`；Zenodo 归档 DOI `TBD`） |
| C3 | 可复现计算胶囊永久链接 | 不适用（本地执行环境） |
| C4 | 法律代码许可证 | Apache License 2.0 |
| C5 | 使用的代码版本控制系统 | Git（支持 Git LFS） |
| C6 | 使用的软件代码语言、工具与服务 | TypeScript、Node.js (>= 20)、pnpm、Git、Git LFS |
| C7 | 编译要求、运行环境与依赖 | Node.js >= 20.0、pnpm >= 9.0、Git >= 2.34；macOS / Linux / Windows |
| C8 | 开发者文档/手册链接（如适用） | 配套复现产物中的开发者契约规范与复现指南 |
| C9 | 问题咨询支持邮箱 | zhoufeng_nuaa@163.com |

## 声明

* **资助声明：** 本研究未获得公共部门、商业机构或非营利组织任何资助机构的专项资金支持。
* **利益冲突 / 竞争利益声明：** 作者声明不存在任何已知可能影响本文所报告工作的竞争性经济利益或个人关系。
* **数据与材料可用性：** 五个冻结任务的基准定义、配对种子 JSON 报告、交付快照、确定性 EFSM 消融测试套、汇总器、形式化证明与离线验算脚本均已在同行评审复现包中提供，并将于正式发表时永久归档至 Zenodo。离线验算无需任何 LLM 调用；独立重跑 40 个真实 LLM 单元需要外部 `gpt-6-luna` Codex 端点，且受模型随机性影响。
* **代码可用性：** 核心运行时、工作区/发布契约、EFSM/Join/ContextMap 模块、可运行示例与复现测试套已按 Apache License 2.0 做好开源发布准备。专有多项目工作台、可视化 Studio 编排与商业角色目录独立维护，且复现本文任何架构或实证主张均不依赖上述专有组件。
