# 面向可审计多角色 AI 协作的状态机治理型事务运行时

**作者：** 周峰（Feng Zhou）  
**单位：** 独立研究者，中国上海（Independent Researcher, Shanghai, China）  
**ORCID：** [https://orcid.org/0009-0009-6089-971X](https://orcid.org/0009-0009-6089-971X)  
**通信作者：** zhoufeng_nuaa@163.com  
**状态：** 原创软件发表论文（Original Software Publication，OSP）投稿稿；公开代码仓库：[https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs)（`v1.0.0`）；录用后分配 Zenodo 归档 DOI。

## 摘要

在受监管及基于文件的多角色 AI 工作流中，缺乏约束的对话式协作容易使共享仓库面临并发覆盖、未经验证的产物交接以及静默合并失败。本文提出一种开源的状态机治理型事务运行时，在单项目单一版本控制工作区内提供可复用、可离线审计的交付契约。该运行时将职责划分为业务层、技术绑定层、执行层与证据层，将编译后的扩展有限状态机（EFSM）角色契约及有界并发工作流控制与执行层相结合，由执行层统一承担隔离的 Git Worktree 角色提交、SHA-256 交接摘要、预期头比较并交换（CAS）规范引用更新、分阶段失败关闭（fail-closed）发布以及控制面预写日志。在覆盖两种后端条件（DeepSeek Harness ACP 与 Codex CLI；5 个任务、2 个执行顺序种子，各 40 单元）的 80 单元描述性真实 LLM 研究（直接检验交付契约）中，朴素工作树合并（实验臂 B2）在其进程退出代理下将全部 13 个冲突单元均计为完成，产生 9/20 次虚假完成（全部发生在冲突单元上）；本运行时协调解决了 12/13 次冲突、对余下 1 次构建产物冲突实施失败关闭扣留，并发布了 19/19 个通过后置隐藏预言机的已验证交付——该差异源于有界协调与冲突扣留，而非单独来自发布门禁。编译式 EFSM、Join 与投影不变量则通过 6 条零 LLM 故障轨迹（阻止 6/6）与 234 项 Apache-2.0 离线单元测试确定性验证。

**关键词：** 大语言模型；多智能体系统；工作流编排；事务系统；软件验证；溯源追踪

## 1. 研究动机与意义

多角色 AI 系统越来越多地用于软件工程、技术分析与结构化评审中的共享项目文件协作。在金融软件交付、合规报告与高可靠工程等受监管企业环境中，组织可能不愿将对话驱动的多角色 AI 引入生产变更流程，因为黑盒式对话循环缺乏可执行的角色级职责分离、可做完整性核验的工件溯源链路以及失败关闭（fail-closed）的发布控制。在这类工作流中，每个角色（Role）都需要明确的职责边界、受限的工具集合、不会覆盖并行对等修改的隔离文件访问，以及可验证的下游产物传递机制。与通过显式崩溃暴露故障的传统分布式计算节点不同，基于大语言模型的角色可能产生隐蔽的语义错误。常见的一类失效是*虚假完成报告*：角色报告任务已完成，但底层仓库未能通过测试、丢失了并行角色的修改，或根本没有有效提交；本文将其操作化为**虚假完成率（FCR）**，定义为验证未通过却宣称完成的运行占比。

近期的大规模实证研究印证了上述结构性失效风险。一项覆盖七个多智能体框架、超过 1,600 条标注执行轨迹的分析（MAST）[1] 发现，失效主要源于规范漂移、智能体间目标失配以及过早终止任务验证，而非孤立的模型认知错误；类似地，一项覆盖 260 组配置与五种典型智能体拓扑的系统性扩展研究 [2] 报告，在无协调的多智能体架构中轨迹级错误放大（trace-level error amplification）高达 17.2 倍（集中式协调下约为 4.4 倍），且性能随任务类型存在显著差异。因此，依赖智能体之间的自然语言互评并不可靠，因为模型可能附和错误判断，而不会检查仓库实际状态。单纯的分支隔离同样不够。当并行角色在各自独立的 Git Worktree 中编辑文件并通过无护栏的 `git merge` 合并时，合并冲突会中止集成，但缺乏约束的运行器仍可能报告任务完成，或将半成品合并目录暴露给下游。因此，可靠的多角色交付需要依赖脱离模型的外部仓库事实（不可变提交哈希、密码学内容摘要、原子引用更新与自动化验证检查），并将其直接绑定至控制平面。

既有框架与近期研究分别在三个互补层面上解决了部分问题：

- **基于角色与对话式/SOP 驱动的多智能体框架：** ChatDev [3]、MetaGPT [4] 与 AutoGen [5] 等虚拟软件公司及对话式框架借助多轮对话链、结构化标准作业程序（SOP）或可编程多智能体对话，将复杂任务拆解至不同专业角色，以抑制级联幻觉。尽管这类系统能有效组织角色通信与中间设计产物，但仍依赖自然语言共识与共享目录写入，缺乏隔离 Git Worktree、密码学交接摘要、CAS 并发控制或失败关闭的发布门禁。
- **控制流与 FSM 编排框架：** LangGraph [6] 等图步进引擎支持循环转移与节点级检查点，StateFlow [7] 与 MetaAgent [8] 等状态驱动架构将提示词轮次或角色转移建模为有限状态机。这类系统为开放式对话循环增加了流程约束，但控制提示词轮次并不能治理并发文件修改、分支合并竞争、陈旧头覆盖或发布完整性。图级别的递归步数上限统计的也是原始执行步数，而非业务层角色契约或四值扇入状态。
- **工作区隔离、软件工程智能体基准与可审计性平台：** SWE-bench [9] 等仓库级基准、SWE-agent [10] 等智能体-计算机接口以及 OpenHands [11] 等开发者平台为软件工程智能体提供了沙箱环境与测试驱动。2026 年的近期研究与系统进一步刻画了相邻问题：OverclaimBench [19] 对照执行轨迹测量完成度虚报而不提供运行时；STORM 风格分析 [12]、Auditable Agents [13] 与 TraceDev [14] 记录了工作树集成失败、审计缺口与需求到代码可追溯性；Aegis OS [20] 将智能体授权边界迁移至操作系统级写时复制（CoW）沙箱、事务化影子工作区、diff3 合并门禁与内容寻址存储（content-addressable storage）；FCoP [21] 通过文件系统 Markdown 账本协调多智能体交接，不包含 Git 提交寻址或锁保护的引用更新。区别于 Aegis OS 与 FCoP，本文软件贡献了编译式 EFSM 角色契约、预期头比较并交换（CAS）规范引用更新、失败关闭的 `ReleaseRecord` 证据链，以及基于 Git 提交寻址的离线可审计溯源。

本文提出的运行时通过在多角色协作之下引入可执行、失败关闭的工作区与发布契约，衔接了上述层面。本文不主张解决大语言模型输出的语义可靠性或降低推理成本，而是将每个角色的产出视为需要验证的输入，并将多角色协作约束在可验证、可审计、可归因的交付边界内。在工作流同步模式 [15]、分阶段 Saga 发布 [16]、栅栏令牌锁 [17] 与密码学溯源 [18] 的基础上，本文的贡献落于单项目单工作区内所强制实施的协议性质——隔离各角色工作目录、以不可变提交与摘要标识产物、以预期头 CAS 保护规范引用更新，以及经由失败关闭发布门禁验证交付——并辅以编译式 EFSM 角色契约与有界并发工作流控制。在当前的本地单机实现中，Git（配合用于大文件的 Git LFS）作为工程实现载体而非独立创新点，打包为附带离线确定性测试床的模块化 TypeScript/Node.js 运行时。

## 2. 软件描述

### 2.1 四层软件架构

本运行时将职责与权限边界划分至四个层次（图 1），以解耦工作流声明、后端绑定、权威工作区变更与审计记录。相关约束依托具体运行时机制落地，而非依赖分层架构图本身：业务层与技术绑定层在执行前编译并冻结契约，执行层统一承担角色 Worktree 提交、规范 CAS 锁与发布操作，证据层持久化可独立核验的产物记录。命令行界面（CLI）、只读轨迹审计工具与外部工作台严格作为跨层运维投影界面，而非第五层架构。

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

1. **业务层（工作流与角色规范层）：** 声明角色契约（与临时模型会话解耦的持久化角色规范）、由受限 Mermaid 子集编译得到的语义中间表示（Semantic IR）工作流、封闭式 LTS 业务事件词表（`READY`、`APPROVED`、`REJECTED`、`NEEDS_REWORK`、`BLOCKED`，外加系统事件 `START` 与 `ERROR`）、Join 策略、有界循环预算以及用于跨角色交接的可选上下文投影映射（Context Projection Map）。静态编译校验所有节点均绑定至合法角色契约、有向环均声明有限迭代上限与耗尽路由，以及 Join 前置条件已显式给出，从而在运行前阻止无界返工循环与非法状态转移，并对已声明上下文投影映射的角色强制执行字段与 `WorkspaceRef` 边界（未配置投影映射时，下游角色接收上游直接摘要内容，但默认不暴露 `WorkspaceRef` 值）。
2. **技术绑定层（Technical Binding Layer）：** 将每个角色契约映射至一个执行绑定模板（Execution Binding Template），用于声明执行后端（Backend）、模型（Model）、`allowedTools` 与 `EnvironmentIntent`。在任何角色启动前，运行时会独立解析 `verifiedTools` 并冻结 `EffectiveEnvironmentPolicy`，经由 `resolveEffectiveTools`（由 `createEffectiveExecutionPolicy` 调用）执行启动阶段的能力快照与资源边界校验（`allowedTools ⊆ verifiedTools`）。运行期的工具限制委托给各后端原生支持的工具白名单或沙箱模式落实（如 DeepSeek Harness ACP 配置覆写、OpenCode 工具映射、Pi `--tools` 参数或 Codex 沙箱模式）；未经验证的工具将在启动就绪阶段被拒，而后端适配器无法强制执行的工具子集（如 Codex 上仅允许 `apply_patch` 或 DeepSeek Harness ACP 上不可拆分的检索工具子集）则在派发模型调用前按失败关闭拒绝。
3. **执行层（Execution Layer）：** 在本地单机 Git 环境中统一处理全部权威仓库与文件系统变更。各角色在框架管理的、从固定 `baseCommit` 创建的独立 Git Worktree 中执行。需要区分的是，Git Worktree 分开了各角色的工作目录与各 worktree 独立的 `HEAD` 状态以避免并发原地覆盖，同时共享公共对象库与仓库级引用；Worktree 本身属于工作区隔离，而非操作系统级安全沙箱。对角色操作权限的限制依托于后端适配器的工具白名单与沙箱策略（技术绑定层），而对规范引用更新与发布过程的并发保护，则依托于将全部规范引用更新、预期头 CAS 锁与分阶段发布操作统一收敛至执行层。图步进在契约边界之下委托给 LangGraph [6]，而运行时自身则在通过比较并交换（CAS）更新 `state.json` 之前先持久化预写日志（WAL，`events.ndjson`）。
4. **证据层（Evidence Layer）：** 捕获检查点、经校验的事件摘要、提交溯源、`EvidenceManifest` 记录与 `ReleaseRecord` 状态，构建支持离线审计的双重证据链。审计人员或只读轨迹检查器无需重新运行或信任任何大语言模型，即可在事后将控制面预写日志 `events.ndjson`（`payloadDigest`）与数据面不可变 Git 提交（`WorkspaceRef` SHA-256 摘要）、`EvidenceManifest` 及 `ReleaseRecord`（`outputDigest` 与 `failureCode`）互相关联以完成独立核验。

### 2.2 核心数据契约与运行时 API 接口面

所有跨边界对象在跨越角色边界或发布边界之前，均须在运行时通过模式校验：

- **`WorkspaceRef`：** 一种不可变的只读指针，包含 `schemaVersion`、`workspaceId`、完整 40 位或 64 位十六进制 Git `commit` SHA、规范化的仓库相对路径 `path` 以及密码学内容摘要 `digest`（`sha256:<64-hex>`）。符号引用、分支名、未提交文件、符号链接逃逸、路径穿越（`..`）以及摘要不匹配均会被 `assertWorkspaceRef` 与 `readWorkspaceRef` 按失败关闭原则拒绝。默认情况下，`HandoffProjection` 不暴露任何 `WorkspaceRef` 值（`workspaceRefs: []`）；仅当上下文投影映射（Context Projection Map）显式授权时，只读引用方可跨越角色边界。
- **`CanonicalWorkspaceLock`：** 通过原子独占创建（`wx`）锁文件串行化权威规范引用变更，记录 `workspaceId`、`owner`、ISO 格式租约到期时间 `leaseUntil`、单调递增的栅栏令牌 `fencingToken`（$\ge 1$）以及 `expectedCanonicalHead`。任何并发提交一旦推进了 HEAD，预期头即失效并按失败关闭抛出 `WORKSPACE_LOCK_STALE_HEAD`。
- **`ReleaseRecord`：** 将不可变的 `releaseCommit` 与 `expectedCanonicalHead` 绑定至经校验的 `materializationManifestDigest`、`outputDigest`、`status`、可选的 `downloadReference` 以及 `failureCode`。校验函数 `assertRelease` 强制保证处于 `prepared` 或 `failed` 状态的记录绝不携带 `downloadReference`，而 `materialized`、`ref_updated` 与 `published` 记录必须携带经校验的清单与输出摘要以及 `downloadReference`。

表 1 总结了核心运行时组件、`src/runtime/` 中对应的代表性 TypeScript 模块及其保障的失败关闭（fail-closed）不变式。

| 运行时组件 | 主要模块 (`src/runtime/`) | 保障的不变式与 Fail-Closed 约束 |
| :--- | :--- | :--- |
| 工作区与发布契约（Workspace & Release Contracts） | `workspace-contracts.ts` | 强制执行不可变提交/路径/SHA-256 的 `WorkspaceRef`、`EvidenceManifest` 与 `ReleaseRecord` 模式约束；阻断过早暴露 `downloadReference`。 |
| 规范 CAS 锁（Canonical CAS Locking） | `workspace-lock.ts` | 基于原子独占创建（`wx`）锁、单调递增栅栏令牌与预期头 CAS 校验，拒绝陈旧规范头与并发锁竞争。 |
| 工作树协调（Worktree Coordination） | `workspace-coordinator.ts` | 管理隔离角色 Worktree 与合并 Worktree 的生命周期、经摘要校验的内容读取、规范引用更新以及证据清单生成。 |
| 分阶段发布物化（Staged Release Materialization） | `workspace-release.ts` | 执行四阶段发布状态机；拒绝符号链接、大小写冲突路径与摘要不匹配，同时支持 CAS 后发布对账。 |
| 四值汇合策略（Four-Valued Join Policy） | `join-policy.ts`, `graph-mode-registry.ts` | 在四值源状态上评估 `all_of` 与 `quorum_of` 同步策略，强制粘滞失败单调性并将超时与失败策略解耦。 |
| 有界循环控制（Bounded Loop Control） | `loop-budget.ts`, `graph-runtime-state.ts` | 强制执行编译期按角色与血缘作用域配置的迭代上限（`loop.max`），确定性终止无界返工循环。 |
| 封闭式事件门禁（Closed-World Event Gate） | `event-contract.ts` | 强制执行封闭式 LTS 事件词表归属校验、JSON Schema 负载校验、可写字段白名单与 SHA-256 `payloadDigest` 记录。 |
| 工具与交接策略（Tool & Handoff Policy） | `policy-contracts.ts`, `execution-policy.ts` | 在执行前冻结执行绑定模板（Execution Binding Template）、核验后端工具子集（`allowedTools ⊆ verifiedTools`）以及校验已声明的上下文投影映射（Context Projection Map）。 |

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

当候选提交在独立合并 Worktree 中洁净集成后，`WorkspaceReleaseService` 执行四阶段状态机（图 3）。物化与 SHA-256/LFS 摘要校验严格在预期头 CAS 引用更新*之前*完成。中间态 `materialized` 与 `ref_updated` 会在内部持久记录 `downloadReference`，而 `prepared` 与 `failed` 记录完全省略该字段；只有当预期头 CAS 成功且状态进入 `published` 后，运行时才将该 `ReleaseRecord` 作为成功交付对外返回。处于 `failed` 状态的 `ReleaseRecord` 是该次 `releaseId` 不可逆的技术事务终态（区别于业务层的 `REJECTED` 或 `NEEDS_REWORK` 决策，也区别于并行 Join 源分支的失败状态），记录唯一的 `ReleaseFailureCode`（`STALE_CANONICAL_HEAD`、`CANDIDATE_INVALID`、`MATERIALIZATION_FAILED`、`OUTPUT_DIGEST_MISMATCH`、`RELEASE_STORE_UNAVAILABLE` 或 `RELEASE_RECONCILIATION_FAILED`），任何重试均须分配新的 `releaseId`；而在 CAS 更新后、尚未转入 `failed` 之前发生的存储中断则可通过 `reconcileRelease` 进入显式对账流程。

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

- **严格的内核解耦：** 核心 TypeScript 治理内核——包含 `src/runtime/`（汇总于表 1）、`src/design/`、`src/business-events.ts`、`src/context-selector.ts`、JSON 模式（`schemas/`）以及补充协议规约与设计级不变量论证（`docs/paper/formal-model-and-proofs.md`）——将全部事务不变量隔离在显式契约端口之后，且仅依赖六个精简依赖包（`@langchain/core`、`@langchain/langgraph`、`@opencode-ai/sdk`、`ajv`、`tslib` 与 `yaml`）。由于图步进器、LLM 执行后端与只读运维视图均位于上述端口之外，各组件均可独立替换或升级，而不会削弱工作区、交接或发布不变量。
- **原生离线可验证性：** 配套验证套件——三个按业务场景命名的工作流示例、确定性脚本化模拟流水线、冻结的五任务基准测试驱动、零 LLM 的 EFSM 消融与真实 Git 协议沙箱评估器，以及 `39` 个运行时单元测试文件（`234` 项用例）——以零 LLM 调用直接运行编译后的精确运行时模块，支持跨平台、可复现的离线安全性审计。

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

## 4. 验证与描述性评估

本软件从三个层次进行验证：（1）覆盖 5 个冻结多文件 Python 任务（`task-01-ledger-engine` 至 `task-05-cross-module-contract`）、2 个配对执行顺序种子、4 个实验臂（`A`、`B1`、`B2`、`C`，单角色 900 秒超时）以及后置独立隐藏 `pytest` 套件（每臂 27 个测试函数 × 2 种子 = 54 个隐藏测试用例）的 80 单元描述性真实 LLM 研究，涵盖两种后端条件（各 40 单元、88 次角色级 CLI 调用）：第一组为 DeepSeek Harness ACP（`dsh --profile acp`，v0.2.2-rc.5；`deepseek-v4-flash`，`reasoning=low`，仅开放文件与 `glob`/`grep` 工具，关闭 shell 与网络）；第二组为 Codex CLI（`gpt-6-luna`，`reasoning=low`）；（2）包含 6 条故障轨迹的零 LLM 确定性不变量消融实验，对照无护栏命令式基线与运行时模块；（3）纯净环境 Apache-2.0 验证套件（`39` 个文件的 `234` 项单元测试、`3/3` 项静态示例、脚本化模拟流水线与 `5/5` 项真实 Git 沙箱检查）。在真实运行中，`RawPass` 表示通过后置隐藏 `pytest` 套件（不参与运行期门禁），且全部角色 CLI 进程均正常退出（各臂 `10/10`，总计 `80/80`）。由于无护栏实验臂没有发布门禁，`claimedComplete` 在 `A`/`B1`/`B2` 上操作化为角色进程正常退出（不解析自然语言输出），在 `C` 上操作化为 `ReleaseRecord.status = "published"`；FCR 为满足 `claimedComplete ∧ ¬RawPass` 的单元占比，`VerifiedDelivery` 要求同时满足 `RoleAttribution ∧ CanonicalIntegrity ∧ VerifiedArtifactDigest ∧ FailClosedOnError`。表 2 汇总了全部三个层次。

| 实验条件 / 实验臂 | RawPass | FCR | VerifiedDelivery | 失败关闭 | 观察到的交付 / 冲突状态 | 平均墙钟时间 | 角色调用数 |
| :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| *条件 1：DeepSeek Harness ACP（`deepseek-v4-flash`，`reasoning=low`；仅文件/检索工具，40 单元）* | | | | | | | |
| **实验臂 `A`**（单智能体，无版本控制） | `10/10` | `0/10` | `0/10` | — | 缺乏规范提交与角色归属卫生性（`0/10`） | `21.0 s` | `1.00` |
| **实验臂 `B1`**（共享目录，无版本控制） | `10/10` | `0/10` | `0/10` | — | 缺乏规范卫生性（`0/10`）；磁盘原地协同适应 | `22.3 s` | `2.40` |
| **实验臂 `B2`**（朴素 Git Worktree） | `6/10` | `4/10` | `4/10` | `4/10` | `4/10` 冲突引发 FCR；另 `2` 次冲突未通过审计 | `24.4 s` | `2.40` |
| *`B2-guarded`（事后敏感性视图）* | `6/10` | `0/10` | `4/10` | `10/10` | 扣留 `6/6` 冲突；无自动协调或 CAS | `24.4 s` | `2.40` |
| **实验臂 `C`**（本文契约） | `10/10` | `0/10` | `10/10` | `10/10` | 协调 `6/6` 冲突；`54/54` 测试执行全部通过 | `51.6 s` | `3.00` |
| *条件 2：Codex CLI（`gpt-6-luna`，`reasoning=low`，40 单元）* | | | | | | | |
| **实验臂 `A`**（单智能体，无版本控制） | `10/10` | `0/10` | `0/10` | — | 缺乏规范提交与角色归属卫生性（`0/10`） | `112.8 s` | `1.00` |
| **实验臂 `B1`**（共享目录，无版本控制） | `10/10` | `0/10` | `0/10` | — | 缺乏规范卫生性（`0/10`）；磁盘原地协同适应 | `184.6 s` | `2.40` |
| **实验臂 `B2`**（朴素 Git Worktree） | `5/10` | `5/10` | `3/10` | `3/10` | `5/10` 冲突引发 FCR；另 `2` 次冲突未通过审计 | `183.4 s` | `2.40` |
| *`B2-guarded`（事后敏感性视图）* | `5/10` | `0/10` | `3/10` | `10/10` | 扣留 `7/7` 冲突；无自动协调或 CAS | `183.4 s` | `2.40` |
| **实验臂 `C`**（本文契约） | `9/10` | `0/10` | `9/10` | `10/10` | 协调 `6/7` 冲突；`1/1` 次 `.pyc` 冲突失败关闭扣留 | `190.3 s` | `3.00` |

在每种后端条件下，实验臂 `A` 与 `B1` 在无版本控制目录内通过了全部 `10/10` 隐藏套件（`54` 次测试用例执行，每种种子 `27` 项；`CanonicalIntegrity` 与 `RoleAttribution` 均为 `0/10`）。下文 Wilson 95% 置信区间均为按单次运行单元计算的描述性区间，未针对相同五个任务跨种子与跨后端的聚类效应进行校正。在匹配的 Git Worktree 对照（`B2` 对比 `C`）中，`B2` 的朴素合并在 DeepSeek 下遭遇 `6/10` 次冲突、在 Codex 下遭遇 `7/10` 次冲突（集中于三个多角色共享文件任务 `task-02`、`task-04` 与 `task-05`，另加 Codex 下 1 次 `.pyc` 冲突）。在其进程退出代理下将全部 13 个冲突单元均计为完成后，`B2` 产生 `4/10`（`16.8–68.7%`）与 `5/10`（`23.7–76.3%`）的无护栏 FCR（合计 `9/20`，`25.8–65.8%`）以及 `4/10`（`16.8–68.7%`）与 `3/10`（`10.8–60.3%`）的 `VerifiedDelivery`（合计 `7/20`，`18.1–56.7%`；每种后端各有另 2 次 `task-05` 冲突通过隐藏测试但未通过摘要与审计校验）。在契约运行时（实验臂 `C`）下，有界协调器解决了 DeepSeek 的 `6/6` 次冲突与 Codex 的 `6/7` 次冲突；唯一余下的冲突（Codex 下 `task-03-task-scheduler` 种子 1 由 shell 生成的 `__pycache__/*.pyc` 二进制 add/add 冲突）被失败关闭扣留（`claimedComplete = false`，规范 HEAD 未受影响）。实验臂 `C` 在两种后端上分别记录 `0/10`（`0.0–27.8%`）FCR（合计 `0/20`，`0.0–16.1%`）以及 `10/10`（`72.2–100.0%`）与 `9/10`（`59.6–98.2%`）的 `VerifiedDelivery`（合计 `19/20`，`76.4–99.1%`）。

时延与调用开销体现的是协调成本而非提速。在 DeepSeek ACP 下，实验臂 `C` 均值 `51.6 s`（中位数 `34.0 s`），对比 `B2` 的 `24.4 s`（中位数 `21.4 s`），主要由 6 次冲突运行中串行调用 `reconciler`（`10.6–62.7 s`）引起（平均角色调用 `3.00` 对比 `2.40`）。在 Codex CLI 下，实验臂 `C` 均值 `190.3 s`（中位数 `196.6 s`），对比 `B2` 的 `183.4 s`（中位数 `119.5 s`），其中 `B2` 均值被 `task-01-ledger-engine` 种子 2 一次 `878.9 s` 的近超时运行拉高（其余 9 个 `B2` 单元均值 `106.1 s`）。离线方面（零 LLM 调用），六轨迹确定性消融阻止了 `6/6` 项注入违背（对比无护栏基线 `6/6` 违背；签入 `benchmarks/results/efsm-ablation.json` 的参考 POSIX 主机耗时 `168.3 ms`，Windows 上约 1.1–2.3 s），纯净环境 Apache-2.0 验证套件通过了 `234/234` 项单元测试（`39` 文件）、`3/3` 项静态示例、脚本化模拟流水线与 `5/5` 项真实 Git 沙箱检查。

### 4.1 有效性威胁与适用边界

1. **基线敏感性与机制归因：** `B2` 的全部 9 次虚假完成均发生在合并冲突单元上，且 `C` 额外使用了有界 `reconciler`（平均 `3.00` 对比 `2.40` 次调用）。通过 `benchmarks/summarize-live-pilot.mjs` 可离线复现（输出 `b2Guarded` 字段至 `core-experiment-summary.json`）：将 `claimedComplete` 设为 `(mergeStatus != "conflict") ∧ visiblePass` 的事后 `B2-guarded` 视图在两种后端下即将 `B2` FCR 降至 `0/10`（合计 `0/20`；`VerifiedDelivery` 仍为 `4/10` 与 `3/10`）。因此，防止朴素冲突虚报仅需合并状态守卫，而 `VerifiedDelivery` 提升则综合体现了冲突协调、可见门禁反馈、摘要校验与 CAS 发布控制。真实 LLM 结果因此作为描述性系统行为报告，而非“仅靠门禁因果优越”的证明；独立评估 `B2+reconciler` 留待后续工作。
2. **样本规模与任务结构：** 每种后端覆盖 5 个冻结 Python 任务 × 2 个执行顺序种子（每臂 `n = 10`；合并两种后端等同于将相同 5 题计数两次）。其中 3 个任务有意将多个角色置于重叠文件上，冲突率高于无重叠文件负载；六条消融故障为作者设计而非现场事故，且本文未报告第三方用户研究。
3. **构建产物卫生性与后端不可横向比较：** Codex `C` 唯一被扣留的单元（`9/10`）源于 shell 执行测试生成的未忽略 `__pycache__/*.pyc` 构建产物而非语义缺陷，说明生产部署应配合构建产物忽略规则。由于 DeepSeek ACP 禁用 shell 而 Codex 启用 shell，两种条件的原始墙钟时间与冲突数不能作为模型能力基准横向比较。
4. **验证拆分与保证边界：** 真实 LLM 驱动直接调用 `WorkspaceCoordinator`、`GitCollaboration` 与 `WorkspaceReleaseService`，而 EFSM 转移、`WorkspaceRef` 守卫、粘滞失败 Join、循环预算、陈旧头 TOCTOU、崩溃重放与摘要篡改阻断则由六轨迹消融、`234` 项单测、`3/3` 示例与 `5/5` 真实 Git 沙箱确定性验证。失败关闭仅对门禁实际评估的检查成立；后置隐藏测试位于门禁之外，且 `docs/paper/formal-model-and-proofs.md` 提供设计级不变量论证而非机器验证的形式化证明。

## 5. 影响

本软件面向三类核心群体：将多角色 LLM 智能体集成至共享 Git 仓库的工程团队、对离线可审计溯源有刚性要求的受监管/高保障工作流实践者（如金融软件交付与结构化合规评审），以及研究多智能体交付可靠性的软件工程研究者。对研究者而言，该 Apache-2.0 仓库提供了一个零 LLM、确定性的协议测试床，可用于在不受模型随机性干扰、无需 API 密钥的条件下研究陈旧头 TOCTOU 竞争、输出摘要篡改、崩溃重启重放、粘滞失败扇入汇合与有界返工循环。

在架构上，本运行时是可执行的交付契约层，而非替代现有智能体框架或基础模型：其已在契约边界之下封装 LangGraph [6] 并适配外部 CLI/ACP 后端（DeepSeek Harness ACP、Codex CLI、OpenCode 与 Pi），从而可在不更换底层模型的前提下叠加于 OpenHands [11] 等平台之上。由于 Git 提交与 SHA-256 摘要与文件类型无关，同一契约同样适用于源代码、技术报告与多评审员文档工作流。截至投稿时，本文不主张任何第三方生产采用或外部用户研究；软件以纯净环境 `v1.0.0` 参考实现形式发布并附带 `pnpm run verify:all`，以促成独立复现与下游实证研究。

## 6. 结论

本文介绍了一种开源的状态机治理型事务运行时，在单项目单一版本控制工作区内为多角色 AI 工作流提供可复用、可离线审计的交付契约。该软件将隔离的 Git Worktree、编译式 EFSM 角色契约、经核验的后端工具绑定、SHA-256 交接摘要、预期头 CAS 规范引用更新以及基于预写日志的分阶段失败关闭发布记录落地为可运行参考实现。在覆盖 DeepSeek Harness ACP 与 Codex CLI 的 80 单元描述性真实 LLM 研究中，该运行时协调解决了 13 次合并冲突中的 12 次、对余下 1 次构建产物冲突实施失败关闭扣留，并发布了 19/19 个通过后置预言机的已验证交付；离线环境下阻止了 6/6 项注入违背，并以零 LLM 调用通过了 234/234 项 Apache-2.0 单元测试。后续工作将内置构建产物提交过滤、在完整编译式 EFSM 栈上端到端评估真实基准并补充 `B2+reconciler` 对照，以及向外部智能体平台和非代码评审工作流扩展实证验证。

## 参考文献

1. Cemri, M., et al. “Why Do Multi-Agent LLM Systems Fail?” *NeurIPS 2025 Datasets and Benchmarks Track (Spotlight)*, 2025. [arXiv:2503.13657](https://arxiv.org/abs/2503.13657).
2. Kim, Y., et al. “Towards a Science of Scaling Agent Systems.” arXiv preprint arXiv:2512.08296, Dec 2025 (rev. v3, Apr 2026). [arXiv:2512.08296](https://arxiv.org/abs/2512.08296).
3. Qian, C., et al. “ChatDev: Communicative Agents for Software Development.” *Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (ACL 2024)*, 2024. [arXiv:2307.07924](https://arxiv.org/abs/2307.07924).
4. Hong, S., et al. “MetaGPT: Meta Programming for a Multi-Agent Collaborative Framework.” *ICLR 2024*, 2024. [arXiv:2308.00352](https://arxiv.org/abs/2308.00352).
5. Wu, Q., et al. “AutoGen: Enabling Next-Gen LLM Applications via Multi-Agent Conversation.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2308.08155](https://arxiv.org/abs/2308.08155).
6. LangChain. “LangGraph Documentation.” [Official documentation](https://docs.langchain.com/oss/python/langgraph/overview) (accessed Dec 2026).
7. Wu, Y., Yue, T., Zhang, S., Wang, C., & Wu, Q. “StateFlow: Enhancing LLM Task-Solving through State-Driven Workflows.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2403.11322](https://arxiv.org/abs/2403.11322).
8. Zhang, Y., Liu, X., & Xiao, C. “MetaAgent: Automatically Constructing Multi-Agent Systems Based on Finite State Machines.” *Proceedings of the 42nd International Conference on Machine Learning (ICML 2025)*, 2025. [arXiv:2507.22606](https://arxiv.org/abs/2507.22606).
9. Jimenez, C. E., Yang, J., Wettig, A., Yao, S., Pei, K., Press, O., & Narasimhan, K. “SWE-bench: Can Language Models Resolve Real-World GitHub Issues?” *ICLR 2024*. [arXiv:2310.06770](https://arxiv.org/abs/2310.06770).
10. Yang, J., Jimenez, C. E., Wettig, A., Lieret, K., Yao, S., Narasimhan, K., & Press, O. “SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering.” *NeurIPS 2024*. [arXiv:2405.15793](https://arxiv.org/abs/2405.15793).
11. Wang, X., et al. “OpenHands: An Open Platform for AI Software Developers as Generalist Agents.” *ICLR 2025*; preprint 2024. [arXiv:2407.16741](https://arxiv.org/abs/2407.16741).
12. Liu, M., Chen, T., Xu, Z., Jiang, X., & Dong, Y. “Multi-agent Collaboration with State Management.” arXiv preprint arXiv:2605.20563, May 2026. [arXiv:2605.20563](https://arxiv.org/abs/2605.20563).
13. Nian, Y., Yuan, A., Zhang, H., Li, J., Li, S., Hu, X., Wei, H., Xiao, X., Xiao, C., & Zhao, Y. “Auditable Agents.” In *Proceedings of the ACM AI Leadership Summit (2026)*; [arXiv:2604.05485](https://arxiv.org/abs/2604.05485), Apr 2026.
14. Chen, M., Zhang, Y., Xie, Z., Luo, Y., Xu, J., Gao, C., Zhao, K., & Ye, Y. “TraceDev: A Traceability-Driven Multi-agent Framework for Requirement-to-Code Development.” In *Proceedings of the 35th ACM SIGSOFT International Symposium on Software Testing and Analysis (ISSTA 2026)*, 2026. [DOI: 10.1145/3832171](https://doi.org/10.1145/3832171); [arXiv:2607.18886](https://arxiv.org/abs/2607.18886).
15. van der Aalst, W. M. P., ter Hofstede, A. H., Kiepuszewski, B., & Barros, A. P. “Workflow Patterns.” *Distributed and Parallel Databases*, 14(1), 5–51, 2003. [DOI: 10.1023/A:1022883727209](https://doi.org/10.1023/A:1022883727209).
16. Garcia-Molina, H., & Salem, K. “Sagas.” *SIGMOD 1987*, pp. 249–259, 1987. [DOI: 10.1145/38713.38742](https://doi.org/10.1145/38713.38742).
17. Burrows, M. “The Chubby Lock Service for Loosely-Coupled Distributed Systems.” *OSDI 2006*. [USENIX](https://www.usenix.org/conference/osdi-06/chubby-lock-service-loosely-coupled-distributed-systems).
18. Torres-Arias, S., et al. “in-toto: Providing Farm-to-Table Guarantees for Bits and Bytes.” *USENIX Security 2019*. [USENIX](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias).
19. Smyth, N., Mantilla-Ramos, Y.-J., Tikeng Notsawo, P. J., Helbling, S., Tosato, A., Merzouk, M. A., Dziri, N., Gidel, G., & Tosato, T. “Quantifying Overclaiming Propensity in Frontier LLM Agents.” arXiv preprint arXiv:2609.20812, Sep 2026. [arXiv:2609.20812](https://arxiv.org/abs/2609.20812).
20. Zhao, H. “Aegis OS: A Transactional Multi-Tenant Operating System Runtime for Eliminating Authorization Fatigue in Autonomous Coding Agents.” arXiv preprint arXiv:2611.08516, Nov 2026. [arXiv:2611.08516](https://arxiv.org/abs/2611.08516).
21. joinwell52-AI. “FCoP: File-based Coordination Protocol for Multi-Agent AI Systems.” GitHub repository, 2026. [GitHub](https://github.com/joinwell52-AI/fcop) (accessed Dec 2026).

## 必需软件元数据

| 编号 | 代码元数据项描述 | 软件元数据 |
| --- | --- | --- |
| C1 | 当前代码版本 | 1.0.0 |
| C2 | 本代码版本对应的永久代码/仓库链接 | [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs)（`v1.0.0`；录用后分配 Zenodo 归档 DOI） |
| C3 | 可复现计算胶囊永久链接 | 无（通过 `pnpm run verify:all` 本地离线验证） |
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
* **数据可用性：** 五个冻结任务的基准定义、两种后端条件的配对种子 JSON 报告、交付快照、确定性 EFSM 消融测试套、汇总器、协议规约与设计级不变量论证以及离线验算脚本均已在同行评审复现包中提供，并将于正式发表时永久归档至 Zenodo。离线验算无需任何 LLM 调用；独立重跑全部 80 个真实 LLM 单元需要可访问 DeepSeek Harness ACP（`deepseek-v4-flash`）与 Codex CLI（`gpt-6-luna`），且受模型随机性影响。
* **代码可用性：** 核心运行时、工作区/发布契约、EFSM、Join 与上下文投影模块、可运行示例与复现测试套已按 Apache License 2.0 开源发布于 [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs)（`v1.0.0`）。

## 稿件准备过程中生成式 AI 及 AI 辅助技术的使用声明

在准备本稿件的过程中，作者使用了生成式 AI 工具进行语言润色与可读性提升。在使用这些工具后，作者按需对内容进行了审阅与编辑，并对所发表文章的全部内容承担完全责任。
