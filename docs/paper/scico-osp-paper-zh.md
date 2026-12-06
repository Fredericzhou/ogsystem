> **历史扩展稿。** 当前 OSP 投稿版本为 docs/paper/elsarticle-osp/main.tex（10-unit C-only functional smoke test + deterministic fault matrix）。本文件保留早期 80-unit/C0/mixed 分析作为历史记录，不属于投稿包。

# OGSystem：面向多角色 AI 工作流可审计交付的契约式运行时

**作者：** 周峰（Feng Zhou）  
**单位：** 独立研究者，中国上海（Independent Researcher, Shanghai, China）  
**ORCID：** [https://orcid.org/0009-0009-6089-971X](https://orcid.org/0009-0009-6089-971X)  
**通信作者：** zhoufeng_nuaa@163.com  
**状态：** 扩展版常规论文镜像；当前 SCICO Original Software Publication 投稿源文件为 `docs/paper/elsarticle-osp/main.tex`。纯净版 `v1.0.0` 源码与复现制品已公开于 https://github.com/Fredericzhou/ogsystem，Zenodo DOI 将在归档后补充。

## 摘要

多角色 AI 工作流让多个专业化智能体在同一软件项目上并行工作，且往往来自不同的智能体平台，但仅有协调并不能保证变更可以安全交付。工作可能丢失，交接可能指向未核验的版本，冲突可能悬而未决，任务也可能在结果尚未检查时被报告为完成。OGSystem 针对这一“交付缺口”：将角色协调与发布分离，让每个角色在各自平台上运行但共享同一套交付契约，记录每个角色产出和交接的内容，并且只有在工作流声明的检查全部通过后才发布结果。检查失败会阻止发布并保持当前项目状态不变；并行工作可以等待所有必要贡献，返工也可以设定上限。由此形成的记录让团队能够检查一次交付是如何产生的，而不是依赖智能体的自述。OGSystem 因而为多角色项目提供一个可复用、可审计、且不依赖单一智能体框架的交付层，适用于工程与受监管流程。

**关键词：** 大语言模型；多智能体系统；工作流管理；软件工程

## 1. 研究动机与意义

多角色 AI 工作流由承担不同任务的大语言模型（LLM）智能体共同修改一个项目，但这些修改在交付前必须正确整合。角色可能报告完成，而测试失败、并行修改丢失或合并冲突仍未解决。本文将“虚假完成”定义为运行被报告为完成但未通过本研究的独立测试；虚假完成率（FCR）是已报告完成但未通过该测试套件的运行所占比例。OGSystem 处理仓库交接与发布决策：它把角色产出作为待核验输入，记录交接的提交与文件，并仅在声明的检查通过后发布结果。这些检查核验仓库与文件条件，不判断 AI 生成修改的语义正确性。

一项分析七个多智能体框架中 1,600 多条标注轨迹的研究（MAST）[1] 报告了规范漂移、角色目标失配和过早结束验证等失效。这说明仅依赖角色自述并不足够。隔离工作目录可以减少并发原地覆盖，但不能独立判断冲突能否整合、候选修改是否可以发布。OGSystem 将工作流控制与提交标识、文件摘要和受保护的项目引用更新等仓库事实连接起来。

既有软件已经覆盖多智能体开发的多个环节。ChatDev [2]、MetaGPT [3] 与 AutoGen [4] 组织专业角色之间的通信；LangGraph [5]、StateFlow [6] 与 MetaAgent [7] 提供显式工作流或状态控制。SWE-bench [8] 用于评测问题解决能力，SWE-agent [9] 与 OpenHands [10] 提供智能体接口和开发环境。Auditable Agents [11] 与 TraceDev [12] 等研究关注智能体行为如何关联需求或留下记录。OGSystem 聚焦更具体的软件任务：协调共享 Git 仓库中的变更，并依据明确检查和记录证据判断候选修改能否发布。它补充现有工作流引擎与智能体框架，而非替代它们。

OGSystem 的主要贡献是面向仓库变更的契约式发布流程：并行工作彼此隔离，交接指向已提交内容，发布取决于运行时执行的检查。审计记录使这些决定可供事后核查。扩展有限状态机（EFSM）是已有的状态与数据驱动转移模型 [17]，在本软件中用于表达条件角色转移、并行汇合和有界返工；本文应用该方法，不提出新的状态机理论。Git Worktree 是本地工程实现方式。图 1 展示工作流规则、后端配置、仓库操作和证据记录四类职责。

## 2. 软件描述

### 2.1 工作流与架构概览

图 1 展示了 OGSystem 的四类职责：定义工作流、配置模型与工具、整合仓库变更、保存审计记录。角色在独立 Git Worktree 中修改文件；运行时核对提交和文件摘要，再决定是否发布。只有执行层可以更新项目的正式版本引用。图中的分层用于说明职责划分，实际约束由运行时检查执行。

```mermaid
flowchart TB
  subgraph B[工作流规则]
    R[角色与任务规则]
    F[执行前检查]
    J[并行汇合、返工与交接]
  end
  subgraph T[模型与工具设置]
    H[角色运行设置]
    A[模型、工具与环境]
  end
  subgraph X[仓库操作]
    P[检查可用工具]
    G[隔离工作目录与并发保护]
    M[整合、核验与发布]
  end
  subgraph E[审计记录]
    C[运行事件]
    V[提交与文件摘要]
    L[核验结果与发布记录]
  end
  R --> F --> J
  J --> H --> A --> P
  P --> G --> M --> L
  G --> V --> L
  P --> C
```

1. **工作流规则**规定角色、允许的状态转移、并行汇合、交接内容和返工上限。运行前，编译器检查这些规则是否完整。
2. **模型与工具设置**为每个角色指定模型、工具和运行环境。运行时会在启动角色前检查工具是否可用；如果后端不能执行所要求的限制，就停止运行。
3. **仓库操作**让每个角色在基于已知提交创建的独立 Git Worktree 中工作。Worktree 隔离工作目录，但共享 Git 仓库；它不是操作系统安全沙箱。只有运行时执行层可以更新正式项目引用或发布结果。
4. **审计记录**关联角色提交、文件摘要、工作流事件和发布决定。运行结束后，读者可以检查这些记录，而不必依赖模型对过程的解释。

### 2.2 交付契约

交付契约以文件交接、项目版本更新检查和发布记录为核心；并行协调与审计记录支持这些环节。交接引用标明文件所在提交、仓库内路径及 SHA-256 内容摘要，接收方可据此核对文件版本。默认情况下，交接内容不包含文件引用；只有工作流明确授权时，引用才会跨越角色边界。项目版本更新检查会在其他变更推进了预期提交时拒绝此次更新，避免覆盖新状态。发布记录保存候选提交、摘要检查、发布状态和失败原因；只有进入 `published` 状态的结果才作为交付返回。表 1 总结了这些部分及其支持的决定。

| 部分 | 记录或检查的内容 | 支持的决定 |
| :--- | :--- | :--- |
| 文件交接 | 提交、文件路径和 SHA-256 内容摘要 | 接收方可核对收到的是哪个文件版本。 |
| 并行协调 | 必需角色是否已到达、跳过或失败；可选法定人数 | 工作流按规则等待所有必需工作，或在达到人数门槛后继续。 |
| 项目引用检查 | 当前项目提交的预期值 | 若其他变更先推进版本，拒绝此次更新以免覆盖新状态。 |
| 发布记录 | 候选提交、摘要检查、发布状态和失败原因 | 仅在声明的检查通过后返回已发布结果。 |
| 审计记录 | 提交、工作流事件和发布决定 | 运行结束后可检查过程，不依赖模型解释。 |

### 2.3 变更如何发布

图 2 展示了从隔离 Worktree 准备到已验证发布的完整多角色工作区事务生命周期。

```mermaid
sequenceDiagram
  participant G as 运行时
  participant W1 as 角色 Worktree A
  participant W2 as 角色 Worktree B
  participant M as 合并 Worktree
  participant L as 正式版本更新检查
  participant R as 发布流程

  G->>W1: 在已知版本上开始工作
  G->>W2: 在已知版本上开始工作
  W1->>G: 提交修改及文件引用
  W2->>G: 提交修改及文件引用
  G->>M: 整合角色提交
  alt 发生合并冲突
    M-->>G: 冲突；正式版本保持不变
  else 洁净合并或经有界协调后合并
    M-->>G: 已整合的候选版本
    G->>R: 准备发布并核对文件摘要
    G->>L: 检查正式版本是否仍为预期提交
    L-->>G: 允许更新，或因版本已变化而拒绝
    G->>G: 更新正式项目版本
    G->>R: 记录发布
    R-->>G: 发布结果与核验记录
  end
```

并行工作可以采用两种常见汇合规则：全员到齐后继续，或达到设定人数后继续。必需角色被跳过时，全员汇合会等待；一旦角色被记录为失败，后续状态更新不会把失败改写为等待或跳过。这样可以表达并行评审，同时避免把缺失结果误当作成功。

候选修改整合后，发布分为四个阶段（图 3）：准备候选版本、生成待发布文件并核对摘要、确认正式版本仍符合预期后更新它，最后记录发布结果。任何检查失败都会记录原因并扣留交付。若正式版本更新后发生存储中断，运行时会执行对账，以核实发布记录与实际状态是否一致。

```mermaid
stateDiagram-v2
  state "候选已准备" as prepared
  state "文件已核验" as materialized
  state "项目已更新" as ref_updated
  state "已发布" as published
  state "已扣留" as failed
  [*] --> prepared
  prepared --> materialized: 准备文件并检查摘要
  materialized --> ref_updated: 预期提交仍为当前版本
  ref_updated --> published: 记录发布状态
  prepared --> failed
  materialized --> failed
  ref_updated --> failed: 协调对账失败
  published --> [*]
  failed --> [*]
```

### 2.4 实现与验证资源

TypeScript 实现将工作流检查和仓库操作与模型适配器分开。版本、许可证、平台和依赖信息见表 3。归档中包含可运行示例、离线模拟运行、EFSM 检查、Git 协议沙箱和单元测试，便于读者在不连接模型的情况下检查软件。补充材料给出协议规约与设计级不变量论证，不是机器验证的形式化证明。

## 3. 快速开始与示例

冻结的 `v1.0.0` 归档无需模型凭据即可构建并运行：

```bash
pnpm install --frozen-lockfile
pnpm run demo:mock
```

第一条命令安装锁定的依赖；第二条命令以真实 Git Worktree 运行脚本化的计划、实现和审查角色。冻结归档中的运行展示三种结果：审查通过后发布、审查拒绝后扣留，以及预期版本已变化时拒绝发布。角色输出由脚本提供，因此该示例不调用 LLM。

归档运行的控制台输出摘录如下：

```text
Scenario A — approved delivery
  Release published
Scenario B — reviewer rejects (missing test): Release is withheld
  canonical HEAD untouched (fail-closed)
Scenario C — approved candidate but stale expected head: Release is rejected by CAS
  stale expected head rejected
Mock pipeline: all expectations hold (0 LLM calls, 0 network)
```

下面使用 `examples/architecture-debate/system.mmd` 的并行辩论示例说明工作流如何表达并行评审和有界返工。主持角色启动两名评审者，评审者完成后由裁决角色汇总；若需返工，流程最多返回主持角色两轮：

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

编译器会检查角色和状态转移是否已声明、循环是否设定上限，以及并行汇合规则是否明确。在这个示例中，裁决角色要等两位评审者都提交结果；主持角色最多发起两轮返工。另两个归档示例展示如何选择交接信息，以及如何在三位评审者中有两位到达后继续。

如果整合、摘要检查或预期版本检查失败，运行时会扣留发布，并在发布记录中说明未通过的检查。被拒绝的发布尝试不会推进正式项目版本。

三个示例工作流、模拟流水线、单元测试、EFSM 检查和 Git 协议沙箱均可离线运行，不需要 LLM 调用。具体命令和平台要求见归档中的 `README.md`。

## 4. 验证与描述性评估

验证包括三部分：80 个单元的主实验、另行运行的 20 个单元 C0 消融，以及离线确定性检查。主实验覆盖 5 个冻结的 Python 任务、2 个执行顺序种子和 4 个实验臂（`A`、`B1`、`B2`、`C`），每种后端 40 个单元。C0 在相同任务和种子上为每种后端增加 10 个单元。它保留 C 的 Worktree 隔离、提交、合并和冲突协调流程，但跳过运行时发布门禁；C0 仍运行可见任务测试用于记录结果，但这些结果不控制其进程退出完成代理，也不触发发布；由于 C0 是单独运行的实验臂，任务、种子和后端条件相同，模型输出并非同一次运行。后端为 DeepSeek Harness ACP（`deepseek-v4-flash`，低推理强度，仅文件和检索工具）与 Codex CLI（`gpt-6-luna`，低推理强度）。真实模型实验检查仓库整合、发布结果和交付记录，没有运行完整的编译后 EFSM 工作流。交付快照保存后才运行独立隐藏 `pytest` 测试；该测试不属于运行时发布门禁。

`RawPass` 表示独立后置测试通过。对 `A`、`B1`、`B2` 和 `C0`，角色进程成功退出即按实验定义记为完成；对 `C`，只有运行时发布结果才算完成。FCR 是已报告完成但未通过独立测试的单元比例。本文将 verified delivery 定义为角色归属可核验、规范仓库版本完整、交付摘要通过核验且错误处理失败关闭。这些指标依据运行记录和后置测试计算；后置测试本身不属于发布门禁。表 2 汇总真实模型运行结果。`B2 conflict-only re-score` 是对原有 B2 记录的事后重评分，不是新增运行。

| 实验条件 / 实验臂 | RawPass | FCR | Verified delivery | 观察到的交付 / 冲突状态 | 角色调用均值 |
| :--- | :---: | :---: | :---: | :--- | :---: |
| *条件 1：DeepSeek Harness ACP（主实验 40 个单元 + C0 10 个单元）* | | | | | |
| **实验臂 `A`**（单智能体，无版本控制） | `10/10` | `0/10` | `0/10` | 缺乏规范提交与角色归属记录（`0/10`） | `1.00` |
| **实验臂 `B1`**（共享目录，无版本控制） | `10/10` | `0/10` | `0/10` | 缺乏规范版本；在共享磁盘状态上协同修改 | `2.40` |
| **实验臂 `B2`**（朴素 Git Worktree 合并） | `6/10` | `4/10` | `4/10` | `4/10` 冲突造成 FCR；另有 2 次冲突未通过审计检查 | `2.40` |
| *`B2 conflict-only re-score`（事后重评分）* | `6/10` | `0/4` | `4/10` | 仅按冲突扣留，扣留 `6/6`；无冲突协调或 CAS | `2.40` |
| **实验臂 `C`**（契约运行时） | `10/10` | `0/10` | `10/10` | 协调解决 `6/6` 次冲突；发布结果均通过后置测试 | `3.00` |
| **实验臂 `C0`**（相同协调流程，跳过运行时发布门禁） | `10/10` | `0/8` | `0/10` | 无合并冲突；进程退出代理将 `8/10` 记为完成 | `2.90` |
| *条件 2：Codex CLI（主实验 40 个单元 + C0 10 个单元）* | | | | | |
| **实验臂 `A`**（单智能体，无版本控制） | `10/10` | `0/10` | `0/10` | 缺乏规范提交与角色归属记录（`0/10`） | `1.00` |
| **实验臂 `B1`**（共享目录，无版本控制） | `10/10` | `0/10` | `0/10` | 缺乏规范版本；在共享磁盘状态上协同修改 | `2.40` |
| **实验臂 `B2`**（朴素 Git Worktree 合并） | `5/10` | `5/10` | `3/10` | `5/10` 冲突造成 FCR；另有 2 次冲突未通过审计检查 | `2.40` |
| *`B2 conflict-only re-score`（事后重评分）* | `5/10` | `0/3` | `3/10` | 仅按冲突扣留，扣留 `7/7`；无冲突协调或 CAS | `2.40` |
| **实验臂 `C`**（契约运行时） | `9/10` | `0/9` | `9/10` | 协调解决 `6/7` 次冲突；1 次 `.pyc` 冲突被失败关闭扣留 | `3.00` |
| **实验臂 `C0`**（相同协调流程，跳过运行时发布门禁） | `9/10` | `1/10` | `0/10` | 无合并冲突；进程退出代理将 `10/10` 记为完成 | `2.70` |

在每种后端条件下，实验臂 `A` 与 `B1` 在无版本控制目录内通过了全部 `10/10` 隐藏套件（`54` 次测试用例执行，每种种子 `27` 项；`CanonicalIntegrity` 与 `RoleAttribution` 均为 `0/10`）。下文 Wilson 95% 置信区间均为按单次运行单元计算的描述性区间，未针对相同五个任务跨种子与跨后端的聚类效应进行校正。在匹配的 Git Worktree 对照（`B2` 对比 `C`）中，`B2` 的朴素合并在 DeepSeek 下遭遇 `6/10` 次冲突、在 Codex 下遭遇 `7/10` 次冲突（集中于三个多角色共享文件任务 `task-02`、`task-04` 与 `task-05`，另加 Codex 下 1 次 `.pyc` 冲突）。在其进程退出代理下将全部 13 个冲突单元均计为完成后，`B2` 产生 `4/10`（`16.8–68.7%`）与 `5/10`（`23.7–76.3%`）的无护栏 FCR（合计 `9/20`，`25.8–65.8%`）以及 `4/10`（`16.8–68.7%`）与 `3/10`（`10.8–60.3%`）的 `verified delivery`（合计 `7/20`，`18.1–56.7%`；每种后端各有另 2 次 `task-05` 冲突通过隐藏测试但未通过摘要与审计校验）。在契约运行时（实验臂 `C`）下，有界协调器解决了 DeepSeek 的 `6/6` 次冲突与 Codex 的 `6/7` 次冲突；唯一余下的冲突（Codex 下 `task-03-task-scheduler` 种子 1 由 shell 生成的 `__pycache__/*.pyc` 二进制 add/add 冲突）被失败关闭扣留（`claimedComplete = false`，规范 HEAD 未受影响）。实验臂 `C` 在 DeepSeek 与 Codex 上分别记录 `0/10`（`0.0–27.8%`）与 `0/9`（`0.0–29.9%`）FCR（合计 `0/19`，`0.0–16.8%`）以及 `10/10`（`72.2–100.0%`）与 `9/10`（`59.6–98.2%`）的 `verified delivery`（合计 `19/20`，`76.4–99.1%`）。

在 B2 中，朴素合并在 DeepSeek 的 10 个单元中遇到 6 次冲突，在 Codex 的 10 个单元中遇到 7 次冲突。按进程退出代理，B2 将全部 13 个冲突单元记为完成，其中 9 个未通过后置测试，因此合计 FCR 为 `9/20`，研究定义的 verified delivery 为 `7/20`。C 的协调器解决了 DeepSeek 下全部 `6/6` 次冲突和 Codex 下 `6/7` 次冲突。Codex 剩余冲突来自 shell 生成的 Python 字节码文件；运行时扣留了该发布，规范项目引用未改变。C 发布 `19/20` 个单元，这 19 个均通过独立后置测试，verified delivery 也是 `19/20`。C0 未发生合并冲突；20 个单元中 19 个通过后置测试，18 个被进程退出代理记为完成，FCR 为 `1/18`，verified delivery 为 `0/20`。由于 C0 未启用发布门禁，这个 0/20 是指标定义所致，并不表示测试失败。DeepSeek C0 的 FCR 为 `0/8`（`8/10` 被记为完成）；Codex C0 的 FCR 为 `1/10`（`10/10` 被记为完成）。这些结果与“运行时发布门禁改善交付判定并留下可核验记录”的解释一致，但各实验臂是独立模型运行，并未重放相同模型输出，因此不能视为完整的因果分离。主实验 B2 与 C 的 Wilson 95% 区间按单次运行单元计算，未校正跨种子和后端重复任务造成的聚类。

另一个 30 单元跨 harness pilot（3 条件 × 5 任务 × 2 seeds）分别将全部角色绑定到 ACP、全部角色绑定到 Codex app-server，以及 ACP planner 配合 app-server workers。30 个单元均发布 release 并通过后置测试；每个条件均为 10/10 verified delivery，且 86 个 role runs 全部具备完整的 backend/protocol 归属。由于没有失败样本，该 pilot 支持协议兼容性，不用于估计失败率。

离线确定性检查包含 6 条定向故障轨迹。运行时阻止了全部 6 项目标不变量违规；无护栏基线中 6 项违规均出现。Apache-2.0 纯净验证套件通过 40 个文件中的 238 项单元测试、3 个可运行示例、脚本化模拟流水线和 5 项真实 Git 沙箱检查。

### 4.1 有效性威胁与适用边界

1. **基线与门禁归因：** B2 conflict-only re-score 是对同一批 20 条 B2 记录的事后重评分。仅按冲突扣留会使 FCR 降至 `0/7` claimed units，但 verified delivery 仍为 `7/20`。C0 是在相同任务、种子和后端条件下另行运行的运行时发布门禁消融；可见任务测试结果只作记录，不控制 C0 完成判定，并保留 C 的协调与冲突处理流程。由于模型输出随运行变化，两项比较都无法完全区分各机制的因果贡献；单独运行的 B2+reconciler 仍是后续工作。
2. **样本规模与任务结构：** 每种后端覆盖 5 个冻结 Python 任务 × 2 个执行顺序种子（每臂 `n = 10`；合并两种后端等同于将相同 5 题计数两次）。其中 3 个任务有意将多个角色置于重叠文件上，冲突率高于无重叠文件负载；六条消融故障为作者设计而非现场事故，且本文未报告第三方用户研究。
3. **构建产物与后端条件：** Codex `C` 唯一被扣留的单元（`9/10`）源于 shell 执行测试生成且未忽略的 `__pycache__/*.pyc` 文件冲突；没有证据表明该单元是语义缺陷。冻结基准保留这一条件以便复现。两种后端采用不同工具策略，结果不应解释为模型间对比。
4. **验证拆分与保证边界：** 真实 LLM 实验直接评估仓库整合与发布处理；确定性检查则分别覆盖关键 EFSM 转移、并行汇合、循环上限、过期项目版本拒绝、恢复和摘要不匹配。六条故障轨迹、单元测试、示例与 Git 沙箱提供这部分离线证据。发布门禁只执行其声明的检查；独立后置测试不属于门禁。补充材料提供设计级不变量论证，而非机器验证的证明。

## 5. 影响

本软件面向三类核心群体：将多角色 LLM 智能体集成至共享 Git 仓库的工程团队、需要检查文件与发布来源的受监管工作流实践者，以及研究多智能体交付可靠性的软件工程研究者。对研究者而言，随稿的 Apache-2.0 软件制品提供了一个无需模型调用或 API 密钥的确定性测试环境，可用于研究并发项目更新、文件摘要变化、中断后的恢复、并行工作的失败处理和有界返工。

在架构上，本运行时是可执行的交付契约层，而非替代现有智能体框架或基础模型：其已在契约边界之下封装 LangGraph [5] 并适配外部 CLI/ACP 后端（DeepSeek Harness ACP、Codex CLI、OpenCode 与 Pi），从而可在不更换底层模型的前提下叠加于 OpenHands [10] 等平台之上。由于 Git 提交与 SHA-256 摘要与文件类型无关，同一契约同样适用于源代码、技术报告与多评审员文档工作流。截至投稿时，本文不主张任何第三方生产采用或外部用户研究；纯净版 `v1.0.0` 参考实现和复现材料按期刊投稿要求随稿提供。

## 6. 结论

OGSystem 为多角色协作提供一套契约式流程，用于整合共享仓库中的修改，并检查候选修改是否满足声明的发布条件。它记录角色提交、文件摘要、工作流事件和发布结果，支持运行后的核查。在 80 个主实验单元中，运行时解决了 13 次冲突中的 12 次，并发布了 20 个契约运行时单元中的 19 个；这 19 个结果均通过门禁之外的独立后置测试。另一个未启用运行时发布门禁的 20 单元 C0 消融中，1 个单元被误报完成，研究定义的 verified-delivery 指标为 0/20，这是因为 C0 不生成经发布门禁核验的交付摘要，并不表示独立测试失败。离线验证还覆盖了 6 条定向故障轨迹和 238 项单元测试。后续工作将评估完整 EFSM 工作流下的真实任务，并运行单独的冲突协调基线。

## 参考文献

1. Cemri, M., et al. “Why Do Multi-Agent LLM Systems Fail?” *NeurIPS 2025 Datasets and Benchmarks Track (Spotlight)*, 2025. [arXiv:2503.13657](https://arxiv.org/abs/2503.13657).
2. Qian, C., et al. “ChatDev: Communicative Agents for Software Development.” *Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (ACL 2024)*, 2024. [arXiv:2307.07924](https://arxiv.org/abs/2307.07924).
3. Hong, S., et al. “MetaGPT: Meta Programming for a Multi-Agent Collaborative Framework.” *ICLR 2024*, 2024. [arXiv:2308.00352](https://arxiv.org/abs/2308.00352).
4. Wu, Q., et al. “AutoGen: Enabling Next-Gen LLM Applications via Multi-Agent Conversation.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2308.08155](https://arxiv.org/abs/2308.08155).
5. LangChain. “LangGraph Documentation.” [Official documentation](https://docs.langchain.com/oss/python/langgraph/overview) (accessed Dec 2026).
6. Wu, Y., Yue, T., Zhang, S., Wang, C., & Wu, Q. “StateFlow: Enhancing LLM Task-Solving through State-Driven Workflows.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2403.11322](https://arxiv.org/abs/2403.11322).
7. Zhang, Y., Liu, X., & Xiao, C. “MetaAgent: Automatically Constructing Multi-Agent Systems Based on Finite State Machines.” *Proceedings of the 42nd International Conference on Machine Learning (ICML 2025)*, 2025. [arXiv:2507.22606](https://arxiv.org/abs/2507.22606).
8. Jimenez, C. E., Yang, J., Wettig, A., Yao, S., Pei, K., Press, O., & Narasimhan, K. “SWE-bench: Can Language Models Resolve Real-World GitHub Issues?” *ICLR 2024*. [arXiv:2310.06770](https://arxiv.org/abs/2310.06770).
9. Yang, J., Jimenez, C. E., Wettig, A., Lieret, K., Yao, S., Narasimhan, K., & Press, O. “SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering.” *NeurIPS 2024*. [arXiv:2405.15793](https://arxiv.org/abs/2405.15793).
10. Wang, X., et al. “OpenHands: An Open Platform for AI Software Developers as Generalist Agents.” *ICLR 2025*. [arXiv:2407.16741](https://arxiv.org/abs/2407.16741).
11. Nian, Y., Yuan, A., Zhang, H., Li, J., Li, S., Hu, X., Wei, H., Xiao, X., Xiao, C., & Zhao, Y. “Auditable Agents.” In *Proceedings of the ACM AI Leadership Summit (2026)*; [arXiv:2604.05485](https://arxiv.org/abs/2604.05485), Apr 2026.
12. Chen, M., Zhang, Y., Xie, Z., Luo, Y., Xu, J., Gao, C., Zhao, K., & Ye, Y. “TraceDev: A Traceability-Driven Multi-agent Framework for Requirement-to-Code Development.” In *Proceedings of the 35th ACM SIGSOFT International Symposium on Software Testing and Analysis (ISSTA 2026)*, 2026. [DOI: 10.1145/3832171](https://doi.org/10.1145/3832171); [arXiv:2607.18886](https://arxiv.org/abs/2607.18886).
13. van der Aalst, W. M. P., ter Hofstede, A. H., Kiepuszewski, B., & Barros, A. P. “Workflow Patterns.” *Distributed and Parallel Databases*, 14(1), 5–51, 2003. [DOI: 10.1023/A:1022883727209](https://doi.org/10.1023/A:1022883727209).
14. Garcia-Molina, H., & Salem, K. “Sagas.” *SIGMOD 1987*, pp. 249–259, 1987. [DOI: 10.1145/38713.38742](https://doi.org/10.1145/38713.38742).
15. Burrows, M. “The Chubby Lock Service for Loosely-Coupled Distributed Systems.” *OSDI 2006*. [USENIX](https://www.usenix.org/conference/osdi-06/chubby-lock-service-loosely-coupled-distributed-systems).
16. Torres-Arias, S., et al. “in-toto: Providing Farm-to-Table Guarantees for Bits and Bytes.” *USENIX Security 2019*. [USENIX](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias).
17. Utting, M. “How to Design Extended Finite State Machine Test Models in Java.” In *Model-Based Testing for Embedded Systems*, CRC Press, 2011. [DOI: 10.1201/b11321-7](https://doi.org/10.1201/b11321-7).

## 必需软件元数据

| 编号 | 代码元数据项描述 | 软件元数据 |
| --- | --- | --- |
| C1 | 当前代码版本 | 1.0.0 |
| C2 | 本代码版本对应的永久代码/仓库链接 | 公开仓库 https://github.com/Fredericzhou/ogsystem（`v1.0.0`）；发布归档 https://github.com/Fredericzhou/ogsystem/tree/v1.0.0 |
| C3 | 可复现计算胶囊永久链接 | 公开 `v1.0.0` 发布（https://github.com/Fredericzhou/ogsystem/tree/v1.0.0）及 `MANIFEST.sha256` 即作为可复现计算胶囊 |
| C4 | 法律代码许可证 | Apache License 2.0 |
| C5 | 使用的代码版本控制系统 | Git（支持 Git LFS） |
| C6 | 使用的软件代码语言、工具与服务 | TypeScript、Node.js (>= 20)、pnpm、Git、Git LFS |
| C7 | 编译要求、运行环境与依赖 | Node.js >= 20.0、pnpm >= 9.0、Git >= 2.34；macOS / Linux / Windows |
| C8 | 开发者文档/手册链接（如适用） | 随稿归档内 `docs/` 与 `README.md`（录用后公开 `tree/v1.0.0/docs`） |
| C9 | 问题咨询支持邮箱 | zhoufeng_nuaa@163.com |

## 声明

* **CRediT 作者贡献声明：** 周峰（Feng Zhou）：概念提出（Conceptualization）、方法论（Methodology）、软件开发（Software）、验证（Validation）、形式化分析（Formal analysis）、初稿撰写（Writing – original draft）、审阅与编辑（Writing – review & editing）。
* **竞争性利益声明：** 作者声明不存在任何已知可能影响本文所报告工作的竞争性经济利益或个人关系。
* **资助声明：** 本研究未获得公共部门、商业机构或非营利组织任何资助机构的专项资金支持。
* **数据可用性：** 五个冻结任务的基准定义、80 个主实验单元、20 个 C0 消融单元和 30 个 mixed-pilot 单元的两种后端配对种子 JSON 报告、交付快照、确定性 EFSM 消融测试套、汇总器、协议规约与设计级不变量论证以及离线验算脚本已随公开 `v1.0.0` 发布（https://github.com/Fredericzhou/ogsystem/tree/v1.0.0）及 `ogs-experiment-artifact.zip` 归档提供；Zenodo DOI 将在归档后补充。离线验算无需任何 LLM 调用；重跑真实模型实验需要 DeepSeek Harness ACP（`deepseek-v4-flash`）与 Codex CLI（`gpt-6-luna`）访问，mixed pilot 还需要 Codex app-server，并受模型随机性影响。
* **代码可用性：** 纯净版 `v1.0.0` 核心运行时、工作区/发布契约、EFSM、Join 与上下文投影模块、可运行示例与复现测试套（Apache License 2.0）已公开于 https://github.com/Fredericzhou/ogsystem（`v1.0.0`）；发布归档包含 `ogs-experiment-artifact.zip` 与 `MANIFEST.sha256`。

## 稿件准备过程中生成式 AI 及 AI 辅助技术的使用声明

在准备本稿件的过程中，作者使用了 Google Gemini 与 OpenAI Codex 进行语言润色与可读性提升。在使用这些工具后，作者按需对内容进行了审阅与编辑，并对所发表文章的全部内容承担完全责任。
