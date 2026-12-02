# 面向可审计多角色 AI 协作的状态机治理型事务运行时

**作者：** 周峰（Feng Zhou）  
**单位：** 独立研究者（Independent Researcher）  
**ORCID：** [https://orcid.org/0009-0009-6089-971X](https://orcid.org/0009-0009-6089-971X)  
**通信作者：** zhoufeng_nuaa@163.com  
**状态：** 原创软件发表论文（Original Software Publication，OSP）投稿稿；公开代码仓库：[https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs)（`v1.0.0`）；录用后分配 Zenodo 归档 DOI。

## 摘要

在高可靠工程与企业级基于文件的多角色 AI 工作流中，缺乏约束的对话式或自由形态多智能体协作容易导致并发覆盖、未经验证的产物交接以及虚假完成报告，从而阻碍其在可审计生产环境中的落地。立足基于角色的多智能体范式，本文提出一种状态机治理型事务运行时，在每个项目对应单一版本控制工作区的前提下，以可独立验证、失败关闭（fail-closed）的仓库事实取代模型自评。该架构将职责清晰解耦为业务层、技术绑定层、执行层与证据层，借助编译后的扩展有限状态机（EFSM）契约、封闭式事件校验、显式上下文投影与最小特权工具就绪检查来约束开放式智能体循环。并行扇出、四值粘滞失败与法定人数汇合以及有界返工循环等扩展工作流语义，进一步拓宽了其在代码研发、技术文档与多评审员协作场景中的适用性。更为关键的是，该运行时将控制面预写日志与隔离工作区提交、不可变且经摘要校验的跨角色交接、预期头比较并交换（CAS）锁以及分阶段失败关闭发布物化紧密耦合，构建起完整且支持离线审计的溯源证据链。在 40 单元受控真实大语言模型评估中，该运行时将虚假完成率（FCR）由 5/10 降至 0/10，将可验证交付由 3/10 提升至 9/10，在零 LLM 确定性消融实验中阻止了 6/6 项目标控制面与数据面不变量违背，并随附完整的离线可复现验证套件。

**关键词：** 多角色 AI 协作；状态机治理；事务运行时；可审计溯源；虚假完成率；失败关闭发布

## 1. 研究动机与意义

多角色 AI 系统越来越多地用于软件工程、技术分析与结构化评审中的共享项目文件协作。在金融软件交付、合规报告与高可靠工程等受监管企业环境中，组织往往不敢将对话驱动的多角色 AI 引入生产变更流程，根本原因在于黑盒式对话循环缺乏可执行的角色级职责分离、防篡改的工件溯源链路以及失败关闭（fail-closed）的发布控制。在这类工作流中，每个角色（Role）都需要明确的职责边界、受限的工具集合、不会覆盖并行对等修改的隔离文件访问，以及可验证的下游产物传递机制。与通过显式崩溃暴露故障的传统分布式计算节点不同，基于大语言模型的角色可能产生隐蔽的语义错误。常见的一类失效是*虚假完成报告*：角色报告任务已完成，但底层仓库未能通过测试、丢失了并行角色的修改，或根本没有有效提交；本文通过**虚假完成率（FCR）**量化其发生比例，定义为验证未通过却宣称完成的运行占比。

近期的大规模实证研究印证了上述结构性失效风险。一项覆盖七个多智能体框架、超过 1,600 条标注执行轨迹的分析（MAST）[1] 发现，失效主要源于规范漂移、智能体间目标失配以及过早终止任务验证，而非孤立的模型认知错误；类似地，一项覆盖 260 组配置与五种典型智能体拓扑的系统性扩展研究 [2] 报告，在无协调的多智能体架构中轨迹级错误放大（trace-level error amplification）高达 17.2 倍（集中式协调下约为 4.4 倍），且性能随任务类型存在显著差异。因此，依赖智能体之间的自然语言互评并不可靠，因为模型可能附和错误判断，而不会检查仓库实际状态。单纯的分支隔离同样不够。当并行角色在各自独立的 Git Worktree 中编辑文件并通过无护栏的 `git merge` 合并时，合并冲突会中止集成，但缺乏约束的运行器仍可能报告任务完成，或将半成品合并目录暴露给下游。因此，可靠的多角色交付需要依赖脱离模型的外部仓库事实（不可变提交哈希、密码学内容摘要、原子引用更新与自动化验证检查），并将其直接绑定至控制平面。

既有框架与近期研究分别在三个互补层面上解决了部分问题：

- **基于角色与对话式/SOP 驱动的多智能体框架：** ChatDev [3]、MetaGPT [4] 与 AutoGen [5] 等虚拟软件公司及对话式框架借助多轮对话链、结构化标准作业程序（SOP）或可编程多智能体对话，将复杂任务拆解至不同专业角色，以抑制级联幻觉。尽管这类系统能有效组织角色通信与中间设计产物，但仍依赖自然语言共识与共享目录写入，缺乏隔离 Git Worktree、密码学交接摘要、CAS 并发控制或失败关闭的发布门禁。
- **控制流与 FSM 编排框架：** LangGraph [6] 等图步进引擎支持循环转移与节点级检查点，StateFlow [7] 与 MetaAgent [8] 等状态驱动架构将提示词轮次或角色转移建模为有限状态机。这类系统为开放式对话循环增加了流程约束，但控制提示词轮次并不能治理并发文件修改、分支合并竞争、陈旧头覆盖或发布完整性。图级别的递归步数上限统计的也是原始执行步数，而非业务层角色契约或四值扇入状态。
- **工作区隔离、软件工程智能体基准与可审计性平台：** SWE-bench [9] 等仓库级评测基准、SWE-agent [10] 等智能体-计算机接口框架、OpenHands [11] 等开发者智能体平台以及多工作树控制面，为自动化软件工程任务提供了沙箱环境与测试驱动。2026 年的近期研究，包括 STORM 风格的多智能体状态管理分析 [12]、Auditable Agents [13] 与 TraceDev [14]，记录了工作树集成失败，梳理了开源框架的审计缺口，并提出了需求到代码的可追溯图谱。但这些工具与研究并未提供一套将角色转移与版本控制仓库事实耦合在一起的可执行、失败关闭的事务与发布层。

本文提出的运行时在角色级协作之下衔接上述层面。在工作流同步模式 [15]、分阶段 Saga 发布 [16]、栅栏令牌锁 [17]、Git Worktree 与密码学溯源 [18] 的基础上，该运行时将基于角色的职责契约、带有封闭式事件校验与最小特权工具绑定的编译式 EFSM 治理、扩展工作流语义（并行扇出、四值粘滞失败与法定人数汇合以及有界返工循环）以及支持离线审计的双重证据链整合为一套可执行的**状态机治理型事务运行时（state-machine-governed transactional runtime）**。每个项目拥有单一 Git + LFS 工作区；每个角色都在锚定于固定 `baseCommit` 的隔离 Worktree 中运行，跨角色交接仅传递不可变且经 SHA-256 校验的 `WorkspaceRef` 对象，权威仓库更新则由四值粘滞失败 Join、预期头 CAS 锁以及四阶段 Release 物化共同把关。

由于 Git 提交与内容寻址摘要适用于任意文件类型而非仅限于源代码，该工作区契约可同样应用于软件代码库、技术报告与结构化多角色评审。本软件以模块化 TypeScript/Node.js 运行时形态发布并附带离线确定性测试床，使开发者与研究者能够在现有 LLM 后端之上叠加失败关闭的交付检查，并在不依赖模型自评的前提下复现冲突、陈旧头与溯源不变量。

## 2. 软件描述

### 2.1 四层软件架构

本运行时将职责清晰划分至四个严格分离的层次（图 1）。命令行界面（CLI）、只读轨迹审计工具与外部工作台严格作为跨层运维投影界面，而非第五层架构。

```mermaid
flowchart TB
  subgraph B[Business 业务层]
    R[角色契约：持久化角色规范]
    F[编译后语义中间表示 Compiled Semantic IR]
    J[Join、Loop、Review、上下文投影]
  end
  subgraph T[Technical Binding 技术绑定层]
    H[执行绑定模板 Execution Binding Template]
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

1. **业务层（工作流与角色规范层）：** 声明角色契约（与临时模型会话解耦的持久化角色规范）、由受限 Mermaid 子集编译得到的语义中间表示（Semantic IR）工作流、封闭式 LTS 业务事件词表（`READY`、`APPROVED`、`REJECTED`、`NEEDS_REWORK`、`BLOCKED`，外加系统事件 `START` 与 `ERROR`）、Join 策略、有界循环预算以及用于跨角色交接的显式上下文投影映射（Context Projection Map）。静态编译校验所有节点均绑定至合法角色契约、有向环均声明有限迭代上限与耗尽路由，以及 Join 前置条件已显式给出，从而在运行前阻止无界返工循环、非法状态转移与未声明的跨角色数据泄漏。
2. **技术绑定层（Technical Binding Layer）：** 将每个角色契约映射至一个执行绑定模板（Execution Binding Template），用于声明执行后端（Backend）、模型（Model）、`allowedTools` 与 `EnvironmentIntent`。在任何角色启动前，运行时会独立解析 `verifiedTools` 并冻结 `EffectiveEnvironmentPolicy`，经由 `assertAllowedTools` 强制执行失败关闭的子集校验（`allowedTools ⊆ verifiedTools`）。任何未经验证、动态生成或不可强制执行的工具能力均会以工具就绪错误拒绝启动，在任何角色运行前消除未验证或动态工具的权限提升风险。
3. **执行层（Execution Layer）：** 独占全部仓库与文件系统变更权限。各角色在框架管理的、从固定 `baseCommit` 创建的独立 Git Worktree 中执行，不能直接更新规范引用（canonical ref）、获取规范锁或发布 Release；将这些权威原语置于角色可达范围之外，强制实施了角色级职责分离并防止并发覆盖竞争。图步进在契约边界之下委托给 LangGraph [6]，而运行时自身则在通过比较并交换（CAS）更新 `state.json` 之前先持久化预写日志（WAL，`events.ndjson`）。
4. **证据层（Evidence Layer）：** 捕获检查点、经校验的事件摘要、提交溯源、`EvidenceManifest` 记录与 `ReleaseRecord` 状态，构建支持离线审计的双重证据链。审计人员或只读轨迹检查器无需重新运行或信任任何大语言模型，即可在事后将控制面预写日志 `events.ndjson`（`payloadDigest`）与数据面不可变 Git 提交（`WorkspaceRef` SHA-256 摘要）、`EvidenceManifest` 及 `ReleaseRecord`（`outputDigest` 与 `failureCode`）互相关联以完成独立核验。

### 2.2 核心数据契约与运行时 API 接口面

所有跨边界对象在跨越角色边界或发布边界之前，均须在运行时通过模式校验：

- **`WorkspaceRef`：** 一种不可变的只读指针，包含 `schemaVersion`、`workspaceId`、完整 40 位或 64 位十六进制 Git `commit` SHA、规范化的仓库相对路径 `path` 以及密码学内容摘要 `digest`（`sha256:<64-hex>`）。符号引用、分支名、未提交文件、符号链接逃逸、路径穿越（`..`）以及摘要不匹配均会被 `assertWorkspaceRef` 与 `readWorkspaceRef` 按失败关闭原则拒绝。默认情况下，`HandoffProjection` 不暴露任何 `WorkspaceRef` 值（`workspaceRefs: []`）；仅当上下文投影映射（Context Projection Map）显式授权时，只读引用方可跨越角色边界。
- **`CanonicalWorkspaceLock`：** 通过原子独占创建（`wx`）锁文件串行化权威规范引用变更，记录 `workspaceId`、`owner`、ISO 格式租约到期时间 `leaseUntil`、单调递增的栅栏令牌 `fencingToken`（$\ge 1$）以及 `expectedCanonicalHead`。任何并发提交一旦推进了 HEAD，预期头即失效并按失败关闭抛出 `WORKSPACE_LOCK_STALE_HEAD`。
- **`ReleaseRecord`：** 将不可变的 `releaseCommit` 与 `expectedCanonicalHead` 绑定至经校验的 `materializationManifestDigest`、`outputDigest`、`status`、可选的 `downloadReference` 以及 `failureCode`。校验函数 `assertRelease` 强制保证处于 `prepared` 或 `failed` 状态的记录绝不暴露 `downloadReference`，而 `materialized`、`ref_updated` 与 `published` 记录必须携带经校验的清单与输出摘要。

表 1 总结了核心运行时组件、`src/runtime/` 中对应的 TypeScript 模块及其保障的失败关闭（fail-closed）不变式。

| 运行时组件 | 核心模块 (`src/runtime/`) | 保障的不变式与 Fail-Closed 约束 |
| :--- | :--- | :--- |
| 工作区与发布契约（Workspace & Release Contracts） | `workspace-contracts.ts` | 强制执行不可变提交/路径/SHA-256 的 `WorkspaceRef`、`EvidenceManifest` 与 `ReleaseRecord` 模式约束；阻断过早暴露 `downloadReference`。 |
| 规范 CAS 锁（Canonical CAS Locking） | `workspace-lock.ts` | 基于原子独占创建（`wx`）锁、单调递增栅栏令牌与预期头 CAS 校验，拒绝陈旧规范头与并发锁竞争。 |
| 工作树协调（Worktree Coordination） | `workspace-coordinator.ts` | 管理隔离角色 Worktree 与合并 Worktree 的生命周期、经摘要校验的内容读取、规范引用更新以及证据清单生成。 |
| 分阶段发布物化（Staged Release Materialization） | `workspace-release.ts` | 执行四阶段发布状态机；拒绝符号链接、大小写冲突路径与摘要不匹配，同时支持 CAS 后发布对账。 |
| 四值汇合策略（Four-Valued Join Policy） | `join-policy.ts`, `graph-mode-registry.ts` | 在四值源状态上评估 `all_of` 与 `quorum_of` 同步策略，强制粘滞失败单调性并将超时与失败策略解耦。 |
| 有界循环控制（Bounded Loop Control） | `loop-budget.ts`, `graph-runtime-state.ts` | 强制执行编译期按角色与血缘作用域配置的迭代上限（`loop.max`），确定性终止无界返工循环。 |
| 封闭式事件门禁（Closed-World Event Gate） | `event-contract.ts` | 强制执行封闭式 LTS 事件词表归属校验、JSON Schema 负载校验、可写字段白名单与 SHA-256 `payloadDigest` 记录。 |
| 工具与交接策略（Tool & Handoff Policy） | `policy-contracts.ts` | 在执行前冻结执行绑定模板（Execution Binding Template）、最小特权工具子集（`allowedTools ⊆ verifiedTools`）以及显式上下文投影映射（Context Projection Map）。 |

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

`resolveJoinPolicy` 支持 `all_of`（要求所有已配置输入源均满足声明策略；任一必需源处于 `skipped` 将阻塞激活）与 `quorum_of(K)`（一旦达到 $K$ 个唯一已到达源即激活，且迟到结果不会改写已提交状态）。源失败策略（`wait`、`fail`、`quorum_continue`）与超时动作（`fail`、`quorum_continue`、`pause`、`terminate`）彼此分离。为保持失败状态可见，`mergeJoinSourceStatus` 强制执行粘滞失败单调性：一旦某输入源进入 `failed`，后续的 `skipped` 或 `pending` 更新不能将其降级。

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

### 2.4 模块化解耦与离线可验证设计

本软件围绕两项架构设计原则组织实现，将治理保证与运行时适配器及模型提供方清晰分离（版本、许可证与运行环境元数据汇总于表 3）：

- **严格的内核解耦：** 核心 TypeScript 治理内核——包含 `src/runtime/`（EFSM/LTS 编译器与引擎、封闭式事件校验、上下文投影映射过滤、Git + LFS 工作区/Worktree 管理、四值 Join、预期头 CAS 锁、WAL 与分阶段 Release 物化）、`src/design/`、`src/business-events.ts`、`src/context-selector.ts`、JSON 模式（`schemas/`）以及设计级安全证明（`docs/paper/formal-model-and-proofs.md`）——将全部事务不变量隔离在显式契约端口之后，且仅依赖六个精简依赖包（`@langchain/core`、`@langchain/langgraph`、`@opencode-ai/sdk`、`ajv`、`tslib` 与 `yaml`）。由于图步进器、LLM 执行后端与只读运维视图均位于上述端口之外，各组件均可独立替换或升级，而不会削弱工作区、交接或发布不变量。
- **原生离线可验证性：** 配套验证套件——三个按业务场景命名的工作流示例、确定性脚本化模拟流水线、冻结的五任务基准测试驱动、零 LLM 的 EFSM 消融与真实 Git 协议沙箱评估器，以及 `37` 个运行时单元测试文件（`229` 项用例）——以零 LLM 调用直接运行编译后的精确运行时模块，支持跨平台、可复现的离线安全性审计。

## 3. 示例说明

为演示开发者如何定义、编译并验证有界多角色工作流，下文以 `examples/architecture-debate/system.mmd` 中的自包含并行辩论示例为例进行说明（配套全局治理策略文件（`laws.json`），其中设定 `maxTransitions: 12`）：

```mermaid
flowchart TD
%% system.id=architecture.debate
%% system.version=1.0.0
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

编译器将上述 `%%` 治理指令解析为 `ResolvedExecutionPlan`。其中 `debate-moderator` 通过 `parallel_split` 扇出至两个隔离角色 Worktree（`debate-minimalist` 与 `debate-alignmentist`），`debate-judge` 在 `all_of` Join 处等待两条上游分支全部到达，任何回跳至 `debate-moderator` 的 `NEEDS_REWORK` 循环均受 `wouldExceedLoopBudget` 限制，最多迭代两轮。每条边发出的业务事件（`START`、`READY`、`NEEDS_REWORK`）均由 `validateEventCandidate` 按封闭式 LTS 词表校验；跨角色 `HandoffProjection` 默认省略全部 `WorkspaceRef` 条目，除非获得显式授权。另外两个配套示例覆盖了更多契约特性：`examples/work-handoff-review/system.mmd` 将角色契约包与经由 `context.map` 指令声明的显式上下文投影映射（字段级输入投影映射，区别于领域驱动设计 DDD 中的限界上下文映射）相结合，例如 `%% context.map.reviewer.implementation=direct.content` 与只读 `%% context.map.reviewer.artifact=direct.workspaceRefs`，对未声明字段实施失败关闭拒绝；`examples/quorum-review-board/system.mmd` 将 `parallel_split` 与 `quorum_of` Join（`join.min.chief-decision=2`，在三位独立评审员 `reviewer-alpha`、`reviewer-beta` 与 `reviewer-gamma` 之间实施 2/3 法定人数汇聚）结合，阈值 2 对应简单多数规则，可容忍一位评审员缺席或延迟而不阻塞主审决策。

当隔离角色提交产物且合并 Worktree 洁净集成两条分支后，运行时会生成经模式校验的 `WorkspaceRef`（绑定不可变提交 SHA、仓库相对路径与 SHA-256 内容摘要）供跨角色只读检视，并在预期头 CAS 成功后生成处于 `published` 状态的 `ReleaseRecord`（绑定经校验的 `outputDigest` 与 `downloadReference`）。若两条并行分支编辑了重叠代码行并在合并 Worktree 中触发冲突，`WorkspaceCoordinator.merge` 会记录 `join_conflict` 并保持规范 HEAD 不变；`publishRelease` 被阻断，从而避免发出虚假完成报告。若外部提交在物化之后推进了规范 HEAD，`acquireCanonicalWorkspaceLock` 将抛出 `WORKSPACE_LOCK_STALE_HEAD`，使 `ReleaseRecord` 转入 `status: "failed"`、写入 `failureCode: "STALE_CANONICAL_HEAD"` 且不暴露 `downloadReference`。

上述全部三个示例工作流，连同基于真实 Git 的确定性脚本化模拟流水线（覆盖审批通过后发布、评审驳回时扣留发布以及陈旧头 CAS 拒绝）、单元测试套件、EFSM 消融实验与协议沙箱，均可在 Windows、macOS 与 Linux 上以零 LLM 调用方式离线执行。示例工作流与脚本化模拟流水线可直接通过 `pnpm run test:examples` 与 `pnpm run demo:mock` 调用；完整安装与复现命令详见复现产物的 `README.md`。

## 4. 验证与实证影响总结

本文从三个层次评估该运行时：（1）覆盖 5 个冻结多文件 Python 任务（`task-01-ledger-engine` 至 `task-05-cross-module-contract`）、2 个配对随机种子、1 个固定模型（`gpt-6-luna`，`reasoning=low`，单角色 900 秒超时）与 4 个实验臂（`A`、`B1`、`B2`、`C`）的 40 单元受控真实 LLM 研究，由实验臂后置的隐藏 `pytest` 预言机统一评分；（2）包含 6 个故障轨迹的零 LLM 确定性不变量消融实验，将无护栏命令式基线与编译后的运行时模块对照；（3）纯净环境 Apache-2.0 复现包验证套件（覆盖 `37` 个文件的 `229` 项单元测试、`3/3` 项示例静态校验与 `5/5` 项真实 Git 沙箱协议校验）。表 2 汇总了全部三个验证层次的结果。

| 评估层次 / 实验条件 | RawPass | FCR | VerifiedDelivery | 失败关闭 | 不变量违背 / 测试状态 | 平均墙钟时间 | 平均 LLM 调用次数 |
| :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| **真实 LLM 实验臂 `A`**（单智能体，无版本控制） | `10/10` | `0/10` | `0/10` | `10/10` | 缺乏规范提交与角色归属卫生性（`0/10`） | `112.8 s` | `1.00` |
| **真实 LLM 实验臂 `B1`**（共享目录，无版本控制） | `10/10` | `0/10` | `0/10` | `10/10` | 缺乏规范卫生性（`0/10`）；磁盘原地协同适应 | `184.6 s` | `2.40` |
| **真实 LLM 实验臂 `B2`**（朴素 Git Worktree） | `5/10` | `5/10` | `3/10` | `3/10` | `5/10` 次静默合并冲突引发虚假完成报告 | `183.4 s` | `2.40` |
| **真实 LLM 实验臂 `C`**（本文契约） | `9/10` | `0/10` | `9/10` | `10/10` | `1/10` 次 `.pyc` 冲突严格失败关闭（`0/10` FCR） | `190.3 s` | `3.00` |
| **零 LLM 消融实验**（6 条故障轨迹） | — | — | — | `6/6` | 无护栏路径：`6/6` 违背；本运行时：`0/6` 违背 | `168.3 ms` | `0` |
| **Apache-2.0 复现包验证套件**（纯净环境） | — | — | — | `5/5` | `229/229` 单元测试（`37` 文件，`0` 失败）；`3/3` 示例；模拟流水线；`5/5` 沙箱 | — | `0` |

实验臂 `A` 与 `B1` 表明 `gpt-6-luna` 能够解决全部五个任务（隐藏 `RawPass` 均为 `10/10`）。实验臂 `B1` 避免合并中止仅是因为并行角色在单一无版本控制目录内原地编辑（`CanonicalIntegrity` 与 `RoleAttribution` 均为 `0/10`）。在匹配的 Git Worktree 对照（`B2` 对比 `C`）中，两臂均记录了角色级提交（`RoleAttribution` 均为 `10/10`），但 `B2` 的朴素事后合并出现了 `5/10` 的 FCR，且 `VerifiedDelivery` 仅为 `3/10`。实验臂 `C` 将观测到的虚假完成降至 `0/10` FCR，并将 `VerifiedDelivery` 提升至 `9/10`，墙钟时间仅温和增加（`190.3 s` 对比 `183.4 s`，+3.8%），平均 LLM 调用次数由 `2.40` 增至 `3.00`。相较于单智能体基线（`A`：`112.8 s`、`1.00` 次 LLM 调用、`0/10` FCR），实验臂 `C` 付出了更高的时延（`190.3 s`）与调用开销（`3.00` 次），以换取角色归属（`10/10` 对比 `0/10`）、规范完整性（`9/10` 对比 `0/10`）以及可审计多角色交付（`9/10` 对比 `0/10`）；本文既不主张普遍降低推理成本，也不主张提升单模型解题能力。在唯一剩余的冲突单元（`task-03-task-scheduler`，种子 1，两名角色提交了冲突的二进制 `__pycache__/*.pyc` 文件且未配置协调器提示词）中，实验臂 `C` 扣留了发布（`claimedComplete = false`、`FCR = false`、`FailClosedOnError = true`），并保持规范 HEAD 未受影响（在汇总表中该未发布单元记录为 `CanonicalIntegrity = false`，整体计为 `9/10`）。

以下五项范围与因果边界限定了上述结果：

1. **机制归因：** `5/10` 降至 `0/10` 的 FCR 抑制由失败关闭的 Release 门禁直接强制保证。相比之下，`3/10` 升至 `9/10` 的 `VerifiedDelivery` 提升反映的是合并 Worktree 隔离、可见门禁反馈与实验臂 `C` 有界冲突协调器（平均 LLM 调用 `3.00` 对比 `2.40`）的联合效应。由于未运行 `B2+reconciler` 实验臂，该交付提升不单独归因于隔离机制，补充 `B2+reconciler` 对照留待后续研究。
2. **验证拆分：** 真实 LLM 基准测试驱动直接调用 `WorkspaceCoordinator`、`GitCollaboration` 与 `WorkspaceReleaseService`，以在排除图调度器混杂的条件下隔离交付契约行为。EFSM 转移、上下文投影映射/`WorkspaceRef` 路径守卫、粘滞失败 Join、循环预算、陈旧头 TOCTOU（`WORKSPACE_LOCK_STALE_HEAD`）、崩溃重启重放与摘要不匹配阻断（`OUTPUT_DIGEST_MISMATCH`）则由六轨迹消融实验（`0/6` 对比 `6/6` 违背；墙钟耗时受宿主机环境影响，参考 POSIX 主机上为 `168.3 ms`，Windows 上因进程与文件系统开销约为 1.1–1.3 s）、`229` 项 Apache-2.0 运行时单元测试、`3/3` 项示例静态校验与 `5/5` 项真实 Git 沙箱检查共同确定性验证。特别是，该 `229` 项纯净环境单元测试套件还进一步验证了事后审计链不变量（等长 `OUTPUT_DIGEST_MISMATCH` 篡改检测、`EvidenceManifest`/`WorkspaceRef` 摘要校验、`payloadDigest` 事件信封、离线 `events.ndjson` 至时间线投影重建，以及 CAS 后发布对账）以及扩展工作流语义（失败关闭的上下文投影映射、封闭式事件边界与 `quorum_of` 快照隔离）。
3. **泛化范围：** 真实 LLM 结果覆盖单一模型（`gpt-6-luna`）、五个冻结 Python 任务及本地单主机 Git 仓库，并在收紧 `CanonicalIntegrity` 判定标准（`gitStatus(repo) === ""`）后仅对受影响单元进行了限定范围重跑。
4. **保证范围：** 失败关闭的发布仅相对于门禁实际评估的检查（可见测试、隐藏预言机、摘要校验与规范完整性检查）成立。这些检查之外的缺陷不会被拦截，且 `docs/paper/formal-model-and-proofs.md` 中的安全性论证属于由测试支撑的设计级证明，而非机器检查的形式化证明。
5. **证据来源：** 六条故障轨迹为作者设计的注入，而非现场采集的真实事故，且本文未报告第三方采用情况或用户研究。

## 5. 结论

本文介绍了一种开源状态机治理型事务运行时，其设计建立在四大架构支柱之上：基于角色的职责契约、带有封闭式事件校验与最小特权工具绑定的编译式 EFSM 治理、扩展工作流语义（并行扇出、四值粘滞失败与法定人数汇合以及有界返工循环），以及将控制面预写日志（WAL）记录与 Git + LFS 工作树提交、经摘要校验的产物交接、预期头 CAS 锁和分阶段 Release 物化耦合在一起的离线可审计双重证据链。受控真实 LLM 实验与离线确定性验证均表明，缺乏失败关闭集成与发布门禁的分支隔离仍会使半数被测多角色运行报告虚假完成，而强制执行工作区契约可将观测到的 FCR 降至 `0/10`，并阻止 `6/6` 项目标控制面与数据面不变量违背。

后续研究将在完整的编译式状态机执行栈上端到端评估真实多任务基准，在多个基础模型、独立的 `B2+reconciler` 实验臂以及 OpenHands [11] 等外部智能体平台上复现评估协议，并将实证评估从代码扩展至非代码文档与多评审员工作流。

## 参考文献

1. Cemri, M., et al. “Why Do Multi-Agent LLM Systems Fail?” *NeurIPS 2025 Datasets and Benchmarks Track (Spotlight)*, 2025. [arXiv:2503.13657](https://arxiv.org/abs/2503.13657).
2. Kim, Y., et al. “Towards a Science of Scaling Agent Systems.” arXiv preprint arXiv:2512.08296, Dec 2025 (rev. v3, Apr 2026). [arXiv:2512.08296](https://arxiv.org/abs/2512.08296).
3. Qian, C., et al. “ChatDev: Communicative Agents for Software Development.” *Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (ACL 2024)*, 2024. [arXiv:2307.07924](https://arxiv.org/abs/2307.07924).
4. Hong, S., et al. “MetaGPT: Meta Programming for a Multi-Agent Collaborative Framework.” *ICLR 2024*, 2024. [arXiv:2308.00352](https://arxiv.org/abs/2308.00352).
5. Wu, Q., et al. “AutoGen: Enabling Next-Gen LLM Applications via Multi-Agent Conversations.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2308.08155](https://arxiv.org/abs/2308.08155).
6. LangChain. “LangGraph Documentation.” [Official documentation](https://docs.langchain.com/oss/python/langgraph/overview).
7. Wu, Y., Yue, T., Zhang, S., Wang, C., & Wu, Q. “StateFlow: Enhancing LLM Task-Solving through State-Driven Workflows.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2403.11322](https://arxiv.org/abs/2403.11322).
8. Zhang, Y., Liu, X., & Xiao, C. “MetaAgent: Automatically Constructing Multi-Agent Systems Based on Finite State Machines.” *Proceedings of the 42nd International Conference on Machine Learning (ICML 2025)*, 2025. [arXiv:2507.22606](https://arxiv.org/abs/2507.22606).
9. Jimenez, C. E., Yang, J., Wettig, A., Yao, S., Pei, K., Press, O., & Narasimhan, K. “SWE-bench: Can Language Models Resolve Real-World GitHub Issues?” *ICLR 2024*. [arXiv:2310.06770](https://arxiv.org/abs/2310.06770).
10. Yang, J., Jimenez, C. E., Wettig, A., Lieret, K., Yao, S., Narasimhan, K., & Press, O. “SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering.” *NeurIPS 2024*. [arXiv:2405.15793](https://arxiv.org/abs/2405.15793).
11. Wang, X., et al. “OpenHands: An Open Platform for AI Software Developers as Generalist Agents.” *ICLR 2025*; preprint 2024. [arXiv:2407.16741](https://arxiv.org/abs/2407.16741).
12. Liu, M., Chen, T., Xu, Z., Jiang, X., & Dong, Y. “Multi-agent Collaboration with State Management.” arXiv preprint arXiv:2605.20563, May 2026. [arXiv:2605.20563](https://arxiv.org/abs/2605.20563).
13. Nian, Y., Yuan, A., Zhang, H., Li, J., Li, L., Hu, X., Wei, H., Xiao, X., Xiao, C., & Zhao, Y. “Auditable Agents.” In *Proceedings of the ACM AI Leadership Summit (2026)*; [arXiv:2604.05485](https://arxiv.org/abs/2604.05485), Apr 2026.
14. Chen, M., Zhang, Y., Xie, Z., Luo, Y., Xu, J., Gao, C., Zhao, K., & Ye, Y. “TraceDev: A Traceability-Driven Multi-agent Framework for Requirement-to-Code Development.” In *Proceedings of the 35th ACM SIGSOFT International Symposium on Software Testing and Analysis (ISSTA 2026)*, 2026. [DOI: 10.1145/3832171](https://doi.org/10.1145/3832171); [arXiv:2607.18886](https://arxiv.org/abs/2607.18886).
15. van der Aalst, W. M. P., ter Hofstede, A. H., Kiepuszewski, B., & Barros, A. P. “Workflow Patterns.” *Distributed and Parallel Databases*, 14(1), 5–51, 2003. [DOI: 10.1023/A:1022883727209](https://doi.org/10.1023/A:1022883727209).
16. Garcia-Molina, H., & Salem, K. “Sagas.” *SIGMOD 1987*, pp. 249–259, 1987. [DOI: 10.1145/38713.38742](https://doi.org/10.1145/38713.38742).
17. Burrows, M. “The Chubby Lock Service for Loosely-Coupled Distributed Systems.” *OSDI 2006*. [USENIX paper](https://www.usenix.org/legacy/event/osdi06/tech/full_papers/burrows/burrows.pdf).
18. Torres-Arias, S., et al. “in-toto: Providing Farm-to-Table Guarantees for Bits and Bytes.” *USENIX Security 2019*. [USENIX](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias).

## 必需软件元数据

| 编号 | 代码元数据项描述 | 软件元数据 |
| --- | --- | --- |
| C1 | 当前代码版本 | 1.0.0 |
| C2 | 本代码版本对应的永久代码/仓库链接 | [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs)（`v1.0.0`；录用后分配 Zenodo 归档 DOI） |
| C3 | 可复现计算胶囊永久链接 | 不适用（本地执行环境） |
| C4 | 法律代码许可证 | Apache License 2.0 |
| C5 | 使用的代码版本控制系统 | Git（支持 Git LFS） |
| C6 | 使用的软件代码语言、工具与服务 | TypeScript、Node.js (>= 20)、pnpm、Git、Git LFS |
| C7 | 编译要求、运行环境与依赖 | Node.js >= 20.0、pnpm >= 9.0、Git >= 2.34；macOS / Linux / Windows |
| C8 | 开发者文档/手册链接（如适用） | [https://github.com/maplezhou13/ogs/tree/v1.0.0/docs](https://github.com/maplezhou13/ogs/tree/v1.0.0/docs) 与复现包 `README.md` |
| C9 | 问题咨询支持邮箱 | zhoufeng_nuaa@163.com |

## 声明

* **CRediT 作者贡献声明：** 周峰（Feng Zhou）：概念提出（Conceptualization）、方法论（Methodology）、软件开发（Software）、验证（Validation）、形式化分析（Formal analysis）、初稿撰写（Writing – original draft）、审阅与编辑（Writing – review & editing）。
* **竞争性利益声明：** 作者声明不存在任何已知可能影响本文所报告工作的竞争性经济利益或个人关系。
* **资助声明：** 本研究未获得公共部门、商业机构或非营利组织任何资助机构的专项资金支持。
* **数据可用性：** 五个冻结任务的基准定义、配对种子 JSON 报告、交付快照、确定性 EFSM 消融测试套、汇总器、形式化证明与离线验算脚本均已在同行评审复现包中提供，并将于正式发表时永久归档至 Zenodo。离线验算无需任何 LLM 调用；独立重跑 40 个真实 LLM 单元需要外部 `gpt-6-luna` Codex 端点，且受模型随机性影响。
* **代码可用性：** 核心运行时、工作区/发布契约、EFSM、Join 与上下文投影模块、可运行示例与复现测试套已按 Apache License 2.0 开源发布于 [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs)（`v1.0.0`）。
