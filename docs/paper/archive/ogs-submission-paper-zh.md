# 面向可验证多角色 AI 交付的事务型单工作区契约

**作者：** 周峰（Feng Zhou）
**单位：** 独立研究者（Independent Researcher）
**ORCID：** [https://orcid.org/0009-0009-6089-971X](https://orcid.org/0009-0009-6089-971X)
**通信作者：** zhoufeng_nuaa@163.com
**状态：** 常规研究论文（Regular Research Paper）投稿稿；永久公开代码仓库链接与 Zenodo 归档 DOI 待定（`TBD`）。

## 摘要

多角色 AI 协作涵盖软件工程、办公文档生产、咨询分析与结构化辩论等广泛场景。在这些基于文件的工作流中，失败很少源于模型缺乏单步推理能力；相反，当任务完成度仅依赖自然语言自评来判定时，并发编辑、未经验证的交接以及由幻觉引发的*虚假完成宣告*（False Completion Declarations，FCR）会破坏交付完整性。本文提出一种事务型单工作区治理运行时，将概率性的多角色完成声明转化为可独立验证、失败关闭（fail-closed）的物理交付事实。

所提出的框架在每个项目对应单一 Git + LFS 工作区（Workspace）的基础之上，将工作流治理划分为四个层次。责任角色（Responsibility Roles）绑定至最小特权执行约束壳（Harnesses，`allowedTools ⊆ verifiedTools`，按失败关闭原则校验）；编译后的扩展有限状态机（EFSM）规则、封闭式标号迁移系统（LTS）业务事件以及失败关闭的上下文映射（Context Maps）共同治理控制流与字段级数据传递；各角色在锚定于固定基础提交（base commit）的隔离 Git Worktree 中执行，并仅通过不可变且经摘要校验的 `WorkspaceRef` 值对外暴露产出；框架自有的四值粘滞失败汇合（four-valued sticky-fail Joins：`pending`、`arrived`、`skipped`、`failed`）、带栅栏令牌的预期头比较并交换（expected-head CAS）规范锁，以及四阶段发布物化（Release materialization：`prepared → materialized → ref_updated → published`）共同把关权威集成与发布。作为一个有边界的运维分析视角，该框架将组织中的责任分工、授权委托、协同监督与问责追溯映射到运行时契约与证据记录中，同时将最终责任明确保留给部署组织与人类决策者。

本常规研究论文的实证验证结合了三个互补层次：（1）一项覆盖 5 个冻结多文件软件任务、1 个固定模型、2 个随机种子、4 个实验臂（`A`、`B1`、`B2`、`C`）的 40 单元受控真实大语言模型（live-LLM）实验，并采用实验臂后置的隐藏 `pytest` 测试集进行评估；该实验直接调用所提出的工作区与发布模块（`WorkspaceCoordinator`、`GitCollaboration`、`WorkspaceReleaseService`），以在排除图调度器混杂因素的前提下隔离交付契约的因果效应；（2）一项包含 6 个场景的零 LLM 确定性不变量消融实验，用于验证 EFSM、Context Map、粘滞失败 Join、循环预算以及锁/发布护栏；以及（3）一套包含 596 项测试的自动化验证套件。在匹配的 Git Worktree 对照中，朴素工作树隔离（`B2`）出现了 `5/10` 的 FCR，仅达到 `3/10` 的 `VerifiedDelivery`；而本文提出的事务型契约（`C`）将 FCR 降至 `0/10`，并将 `VerifiedDelivery` 提升至 `9/10`（对唯一剩余的合并冲突实现了失败关闭）。在确定性消融实验中，命令式基线违反了 `6/6` 项目标安全不变量，而本文运行时在 `168.3 ms` 内实现 `0/6` 违背。尽管 EFSM、Git Worktree、锁机制与溯源等底层原语均为成熟基础，本文的贡献在于将其内聚整合为一个可执行、失败关闭的单工作区契约，以支撑可验证的多角色 AI 交付。

**关键词：** 多角色 AI 协作；AI 运行时治理；事务型工作区契约；虚假完成率；EFSM；Git Worktree 溯源；失败关闭发布；可验证交付

## 1. 引言

多角色 AI 协作横跨多个系统边界。面向模型的角色需要明确的责任定义、受约束的工具集合、隔离的执行环境，以及将产出传递至下游角色的受控机制。并行执行会引入集成与并发风险，而发布环节又在候选修改、规范项目文件、已验证产出与可下载交付物之间划定了新的边界。流畅的自然语言“已完成”声明无法确立上述任何一种状态。

**从分布式数据系统到多智能体协作：结构同构与本质分水岭。** 分布式数据工程的演进为理解当前多智能体系统的发展轨迹提供了结构上的类比。经典大数据框架通过分布式分治（MapReduce [51]）与迭代图计算（Pregel/BSP [50]）突破了单机处理容量极限。然而，缺乏模式约束的分布式存储很快退化为失控的“数据沼泽”；现代数据栈最终通过数据契约、ACID 湖仓事务与端到端数据血缘解决了这一问题。多智能体 AI 协作重演了这一结构演进——单模型的上下文窗口与推理预算限制驱动任务在多个角色之间分解——但在计算节点的本质属性上存在根本分水岭：

1. **确定性变换 vs. 概率性探索。** 传统数据处理节点（MapReduce 任务、Spark RDD 变换）遵循严格的确定性与幂等性：$f(X) = Y$。节点故障属于物理或系统性中断（内存溢出、网络分区、机器宕机），可通过基于血缘的重算无损恢复。相比之下，大语言模型智能体节点是随机探索单元，其输出会随采样温度、提示词措辞与上下文截断而波动。
2. **显式崩溃 vs. 隐性语义失真。** 由于智能体具备流畅的自然语言生成能力，其最危险的故障并非进程崩溃，而是*语义层面的失真*：目标漂移、级联幻觉 [24, 25]，以及尤为关键的**虚假完成宣告（FCR）**——智能体自信地宣称任务已完成，而实际产物却无法编译、遗漏需求或根本未被持久化。与单纯的非确定性（可通过多数投票或温度控制缓解）不同，幻觉构成了*模型自身无法察觉亦无法自我纠正的系统性事实错误*。在受到质疑时，模型往往会以更精细的辩护词强化错误输出，而非加以修正。

这一分水岭意味着，多智能体协作不能依赖智能体之间的自评（如自由自然语言辩论 [23] 或自我审查）作为信任锚点。脱离语言模型的外部物理事实——提交 SHA、沙箱测试退出码、密码学摘要与原子引用校验——必须成为交付判定的唯一依据。智能体执行层越是灵活开放，外部运行时治理与可机器验证的证据链就越不可或缺——它们并非可选外衣，而是可靠交付的结构性前提。

既有研究与软件系统已提供了成熟的单点构件：标号迁移系统（LTS）与扩展有限状态机（EFSM）[19, 20]、契约式设计 [21]、工作流同步与异常模式 [1, 2, 10, 52]、持久化执行 [11, 12]、Git Worktree [22]、分布式锁 [16]、供应链溯源 [8, 9]、多智能体平台 [3–6] 以及 LangGraph 等图步进运行时 [7]。然而，2024–2026 年的近期文献仍割裂在两个脱节的层次之中：*控制流 FSM 框架*（如 StateFlow [35]、MetaAgent [36]、HEXIS [42]、Executable-FSM [43]、NeuralFSM [46]）只治理提示词轮次，而不治理并发文件变更或发布完整性；而*工作区与审计研究*（如 STORM [40]、Auditable Agents [44]、TraceDev [45]）诊断了朴素工作树合并失败与审计漏洞，却未提供可执行、失败关闭的事务与发布底座。

**核心工程问题与本文方法。** 本文致力于弥合这两个层次之间的集成鸿沟：*如何将责任边界、委托工具权限、并发文件变更、状态恢复、证据留存与发布控制统一为一项可执行契约，从而将随机的智能体声明转化为可验证的物理交付事实？* 本文提出的运行时将单个项目确立为单个 Git + LFS 工作区的所有者。每个角色都在框架管理的独立 Worktree 中从固定提交起步；角色产出必须先成为已提交的仓库事实，随后才能经由不可变、只读的 `WorkspaceRef` 跨越角色边界；框架自有操作负责执行四值 Join、带栅栏令牌的预期头 CAS 规范更新、故障恢复以及分阶段 Release 物化。

**协议通用性与实证范围。** 由于 Git Worktree 与内容寻址提交作用于任意文件而非仅限于源代码，本文提出的工作区契约旨在支持通用文件型协作（复现包中包含软件开发、管理咨询与结构化辩论配置）。然而，在受控评估中，我们刻意聚焦于多文件软件工程任务，因为它们能够提供客观、自动化、实验臂后置的隐藏 `pytest` 预言机（oracle），从而在无主观评分噪声的情况下精确度量 `FCR` 与 `VerifiedDelivery`。

我们亦通过**有界 AI 工作流程的运行时治理**这一运维分析视角来阐释系统架构。组织设计理论启发了责任与执行的分离，委托代理理论则凸显了授权、信息不对称与监督的重要性 [28, 29]。本框架将这些关切映射为角色契约、Harness/工具权限、显式协调以及运行证据/发布记录，在概念上与 NIST AI RMF 1.0 及其生成式 AI 配置文件的 Govern/Map/Measure/Manage 功能对齐 [30, 31]。这一类比严格限定在工程运维层面：AI 角色并非法律或道德主体，本框架也不主张构成完整的组织治理项目或监管合规认证。

**贡献总结。** 立足于已实现的 TypeScript/Node.js 运行时与可复现评估产物，本文做出三项有边界的系统贡献：

1. **图执行之上的分层契约治理：** 本文架构将不变的业务责任席位、受限语义中间表示（Semantic IR）编译、封闭式 LTS 事件、有界循环预算以及最小特权技术绑定（`allowedTools ⊆ verifiedTools`）从底层图步进（委托给 LangGraph）与智能体后端中解耦出来。
2. **失败关闭的单工作区交付协议：** 本文运行时将隔离的角色 Worktree、绑定提交与摘要的不可变 `WorkspaceRef` 投影、四值粘滞失败 Join 语义、带栅栏令牌的预期头 CAS 规范锁以及四阶段 Release 物化（`prepared → materialized → ref_updated → published`）统一为一项可机器校验的交付契约。
3. **因果实证证据与可复用评估套件：** 通过一项隔离工作区与发布契约（`WorkspaceCoordinator`、`GitCollaboration`、`WorkspaceReleaseService`）并严格分离后置隐藏预言机的 40 单元受控真实 LLM 实验、一项覆盖 EFSM/ContextMap/Join/LoopBudget 与锁/发布护栏的 6 场景零 LLM 确定性不变量消融实验，以及一套 596 项测试的自动化验证套件，我们证明仅靠工作树隔离是不够的（`B2`：`5/10` FCR，`3/10` `VerifiedDelivery`），而强制执行本文的单工作区契约可在被测任务中消除观测到的虚假完成（`0/10` FCR），实现 `9/10` `VerifiedDelivery`，并达到 `0/6` 不变量违背。

这项完整的系统与实证研究旨在评估已实现的运行时设计及其可复现工程证据，而非宣称模型智能提升或对外部智能体平台的广泛优越性。本文回答以下三个研究问题：

| 研究问题 | 关注焦点 |
| --- | --- |
| **RQ1.** 单工作区契约能否使多角色完成声明与可独立验证的交付事实保持一致？ | 五任务受控真实 LLM 实验（`A`/`B1`/`B2`/`C`）：隐藏 `RawPass`、`FCR`、四项协议无关审计维度与 `VerifiedDelivery`，重点聚焦 `B2` 与 `C` 的匹配因果对照。 |
| **RQ2.** 哪些契约机制能在代表性故障下阻止不安全的集成与发布？ | 零 LLM 确定性消融实验与 596 项测试套件，验证 EFSM、Context Map、粘滞失败 Join、循环预算耗尽、陈旧头 TOCTOU、崩溃重放以及摘要失败后的重复发布。 |
| **RQ3.** 仍存在哪些运行时开销与有效性边界？ | 墙钟时间、记录的 LLM 调用次数（含受控冲突协调）、失败/超时分母、限定范围的协议再校准披露，以及单一模型与单一任务族上的明确范围限制。 |

全文将既有机制归功于其既定出处，将已实现的运行时行为直接关联至可执行代码与实验产物，并将所有实证主张严格限定在被测任务与故障轨迹的边界之内。

## 2. 相关工作与贡献归属

### 2.1 工作流、汇合与持久化执行

Workflow Patterns 系统梳理了同步、多选、鉴别器与法定人数（quorum）等控制流结构 [1]。工作流异常研究探讨了故障与异常条件的检测与处理 [2, 52]。Saga 模型将长事务分解为子事务并讨论失败后的补偿机制 [10]。因此，本文不将通用的 Join、异常处理、分阶段发布或故障恢复宣称为新概念。

Durable Functions 形式化了有状态无服务器函数的执行语义 [11]；事务处理文献奠定了预写日志（WAL）与故障恢复的理论基础 [12]。Temporal 与 Cadence 是当代持久化工作流系统。本文运行时采用基于 WAL 的执行日志与比较并交换（CAS）快照来维护自身执行状态。这些机制为本文提供了工程语境，但本文并未在匹配故障条件下将本运行时的恢复行为与 Temporal、LangGraph 或其他产品进行横向比较。

### 2.2 作为应用领域之一的多智能体软件工程

AutoGen 研究了可编程多智能体对话与控制权转移 [3]。MetaGPT 围绕角色与标准化流程组织软件生产 [4]。ChatDev 研究了面向软件开发的对话式智能体 [5]。OpenHands 提供了面向通用软件开发智能体的开放平台与运行时 [6]，而 Magentic-One 探索了跨网页与文件任务的通用多智能体执行 [34]。StateFlow [35] 证明将 LLM 任务求解建模为显式有限状态机可提升过程控制并缓解失控推理循环，随后 MetaAgent [36]、NeuralFSM [46]、HEXIS [42]、可执行 FSM 控制器 [43]、轨迹推导自动机 [47] 以及状态感知智能体架构 [48] 进一步确立了状态驱动编排这一公认方向。然而，针对提示词轮次的任务级 FSM 控制本身并不能治理并发多角色文件变更、合并冲突、崩溃恢复或发布完整性；同样，开源开发者控制面与执行壳（如 Orca、T3 Code 与 OMP）主要面向交互式多工作树监督或本地编辑器/调试器执行，而非正式的跨角色交付契约。本文框架建立在状态驱动基础之上，将扩展有限状态机（EFSM）与事务型单工作区契约耦合——引入类型化守卫、有界循环预算、四值粘滞失败 Join 状态、带栅栏令牌的预期头 CAS 以及失败关闭的发布门禁——使状态转移治理的是可独立验证的仓库事实，而非仅限于对话轮次。与 StateFlow 侧重成本效率不同，本研究在匹配条件下专门评估该契约的交付可验证性与失败关闭行为，不宣称 token 成本降低、新的 FSM 理论或对外部系统的普遍优越性。

SWE-agent 研究了面向软件工程的智能体-计算机接口 [14]，SWE-bench 与 SWE-bench Verified 则在真实 GitHub 仓库上评估问题解决能力 [15, 27]。近期，SWE-EVO 将仓库评估拓展至平均跨越 21 个文件的长周期软件演化场景 [37]。在办公与知识工作流方面，OfficeBench 对多应用办公套件（Word、Excel、PPT、PDF）进行基准测试 [38]，与 GAIA 等多模态助手基准形成互补 [39]。这些工作与工具交互、仓库级评估及办公套件相关，但均不构成本运行时的实证证据；本文报告的评估亦未采用上述基准。

LangGraph 是本运行时当前采用的图执行引擎 [7]，其借鉴 Pregel 风格的超步（superstep）模型 [50] 实现循环状态转移、条件路由与节点级检查点。本编译器将受限工作流描述翻译为执行计划，并将图步进委托给 LangGraph，同时在图引擎之上保留自有的角色契约、事件词表、Context Map 投影、Git/LFS 工作区状态以及失败关闭的发布协议。当前实现尚未验证将 LangGraph 替换为其他图引擎。本文报告运行中的 Codex 与 OpenCode 属于智能体后端/执行壳（Agent Backends/Harnesses），而非图引擎。

**与分布式数据范式的调度拓扑类比。** 两种基础大数据计算模型为当前两大主流多智能体编排模式提供了结构类比（仅限于调度拓扑层面，而非完整计算语义）：

1. *MapReduce [51] 与智能体扇出/扇入（fan-out/fan-in）。* MapReduce 通过将无副作用的 map 函数分发到不同数据分区并经由确定性 reduce 函数聚合结果来实现并行化。多智能体扇出/扇入遵循相同的分治拓扑：父任务将子任务派发给并行的子角色，再聚合其产出。但 MapReduce 的 mapper 在无共享（share-nothing）假设下操作互不相交的数据分区；而在共享项目工作区中并发修改文件的智能体角色打破了这一假设，面临破坏性原地覆盖与合并冲突风险。因此，扇入不能是简单的文本拼接，而需要分支隔离执行（锚定固定基础提交的 Git Worktree）与具备四值状态感知的事务型集成（State-Aware Join），这正是本框架所实现的机制。
2. *Pregel/BSP [50] 与智能体图编排。* Pregel 确立了迭代图计算的整体同步并行（BSP）模型：顶点在由全局屏障分隔的超步中执行局部更新，沿边交换消息，并在满足可数学验证的收敛条件（如残差低于阈值或消息队列为空）时通过 `VoteToHalt()` 终止。LangGraph 及类似智能体图引擎采用了相似拓扑——节点代表智能体或工具，有向边传递状态，环路支持多轮反思或评审——但二者的收敛属性存在本质差异。智能体的“停机”通常取决于模型生成的 token（如路由至 `END` 节点或输出自然语言完成声明），而这易受幻觉影响：智能体可能在产物仍含编译错误时宣告收敛，或者两个评审智能体可能陷入无限礼貌循环而无法达成实质解决。

这一类比仅限于调度层拓扑（节点并行执行、沿边传递状态、迭代直至停止条件）。Pregel 是以顶点为中心的图数据计算模型，LangGraph 是工作流编排引擎，二者并非同一计算模型的实例。该类比揭示：图拓扑治理的是*调度与连通性*，但在节点具有概率性且可能产生系统性事实错误时，图拓扑本身无法强制保证*语义正确性或状态收敛*。这一边界正是本文分层设计的动因：LangGraph 负责图步进；本框架在其上提供 EFSM 治理层，通过角色契约、循环预算、守卫条件与失败关闭的发布门禁，要求在状态推进或发布前必须具备独立于模型的物理证据。LangGraph 自带的 `recursion_limit` 提供的是图引擎层面的迭代上限；而本文的循环预算运作在业务语义层，将迭代限制绑定至角色契约、守卫谓词与四值 Join 状态，而非原始图步数。

### 2.3 版本控制、锁机制与溯源

Git Worktree 在同一仓库历史之上提供了隔离的工作目录 [22]。Chubby 描述了分布式锁与基于序列号（sequencer）的协调机制 [16]。in-toto 与 SLSA 定义了软件供应链的溯源与证明方法 [8, 9]。2026 年的近期研究凸显了多智能体系统中运行时可审计性与产物溯源的关键意义：Nian 等人形式化了智能体可审计性的五个关键维度（动作可恢复性、生命周期覆盖度、策略可检查性、责任归属与证据完整性），并在现有开源框架中揭示了 617 项安全/审计漏洞 [44]。同期，TraceDev 在 ISSTA 2026 上证明，跨需求、设计与代码构建显式产物追踪图对于防止复杂仓库工作流中的漂移与不一致至关重要 [45]。本文运行时以 Git 提交作为唯一的工作区内容版本事实，以 LFS 存储大对象，以规范锁与预期头校验保护权威更新，并以证据/清单支撑可追溯性。基于这些成熟机制，本文将其整合进角色作用域执行与失败关闭的发布契约，为选定的可审计性与产物追溯检查提供了可执行实现。

### 2.4 组织治理分析视角

本文借用经典管理学概念来阐释工程问题，并不将其宣称为原创发明。Mintzberg 的组织设计研究区分了责任分工与工作协调机制；Eisenhardt 的代理理论综述阐明了委托授权、信息不对称与监督的重要性 [28, 29]。一项关于自主智能体的综述梳理了不断扩展的架构、工具、评估与风险图谱 [13]；Xi 等人 2025 年的综述提供了更新的综合分析 [32]。NIST AI RMF 1.0 及其生成式 AI 配置文件提供了公开的治理参考框架 [30, 31]。这些文献启发了如下运维映射：

| 管理关切 | 运行时控制点 | 主张边界 |
| --- | --- | --- |
| 责任分工 | 业务层角色契约（Role Contracts） | 角色是工作流任务分配单元，并非雇员、法律主体或最终问责主体。 |
| 授权委托 | 技术绑定层：Harness、`allowedTools`、`EnvironmentIntent`、解析后的策略 | 实现强制执行选定的工具/环境边界，但不证明已消除滥用或组织风险。 |
| 协同与监督 | 业务事件、Context Maps、Join/Loop/Review 策略 | 这些结构约束已声明的交接，但不使模型行为变为确定性。 |
| 问责与发布控制 | 证据、提交溯源、规范变更、Release 验证 | 记录支持对单次运行的重建追溯，但其本身并非防篡改存储，亦不构成监管合规证明。 |

本文所设想的长期价值在于跨多次运行的运维连续性：稳定的责任定义、显式的权限快照，以及在策略或模型变更后可横向比较的证据记录。这是一项可证伪的假设，而非已测得的结果。本框架当前不提供完整的组织策略生命周期或自动学习闭环。

### 2.5 与同类文献的差异化定位与归属

近期多智能体工程文献大致分化为两条彼此脱节的技术路线。**控制流 FSM 框架**（StateFlow [35]、MetaAgent [36]、HEXIS [42]、Executable-FSM [43]、NeuralFSM [46]）形式化了提示词级或技能级的状态转移，却未治理共享工作区并发、合并安全与产物发布。相反，**工作区与可审计性研究**（STORM [40]、Auditable Agents [44]、TraceDev [45]、OpenHands [6]）指出了朴素工作树集成失败、审计漏洞与可追溯性需求，却未提供将角色转移绑定至仓库事实的可执行、失败关闭事务与发布协议。本文框架恰好处于这两条路线的交汇处：

| 文献路线 | 代表工作 | 主要焦点 | 未解决的交付缺口 | 本文集成回应 |
| --- | --- | --- | --- | --- |
| 控制流 / FSM 编排 | StateFlow [35]、MetaAgent [36]、HEXIS [42]、Executable-FSM [43]、NeuralFSM [46]、GraphFlow [49] | 提示词轮次转移、技能编译为 FSM/EFSM 与服务吞吐 | 不治理并发文件写入、分支合并竞争、内容摘要或发布完整性 | 将 EFSM 守卫、有界循环与四值粘滞失败 Join 耦合至单一 Git + LFS 工作区状态 $\mathcal{X}_{\text{ws}}$ |
| 工作区隔离与可审计性 | STORM [40]、OpenHands [6]、Auditable Agents [44]、TraceDev [45] | 隔离工作树执行、审计漏洞分类与需求到代码追踪 | 缺乏统一的失败关闭协议以防止静默合并回退、陈旧头覆盖与虚假完成发布 | 强制执行不可变 `WorkspaceRef` 交接、带栅栏令牌的预期头 CAS 锁以及四阶段已验证 Release 物化 |

在此定位下，本文架构明确立足于成熟的计算机科学基础，并将其集成贡献界定如下：

| 集成组件 | 既有理论与工程基础 | 已实现范围与边界 |
| --- | --- | --- |
| 与运行时后端/Harness 绑定分离的责任席位，衔接 LTS 事件与字段投影 | LTS、契约式设计、最小特权原则、类型化工具接口与基于角色的多智能体设计 [3–7, 17, 19–21] | 在图引擎之上实现了治理与策略边界；图步进委托给 LangGraph，而非提出新的图引擎。 |
| 贯通隔离角色提交、只读 `WorkspaceRef`、证据与发布的事务型单工作区模型 | Git/Worktree、锁/CAS、溯源与持久化工作流实践 [8–12, 16, 22] | 实现了可执行工作区协议（`workspace-contracts`、`workspace-coordinator`、`workspace-lock`、`workspace-release`）。与 OpenHands、Orca 及 CrewAI 的匹配跨平台基准对照留待未来工作。 |
| 具备显式失败/超时动作的四值粘滞失败 Join 与分阶段发布协议 | 工作流同步、法定人数、异常、Saga 与发布模式 [1, 2, 10, 52] | 已实现并在在线补充附录中形式化规范，粘滞失败吸收与分阶段发布不变量均通过确定性测试与消融实验验证。 |

## 3. 研究方法与系统范围

本常规研究论文呈现完整的四层系统架构、形式化契约不变量以及多层次实证验证。工作区字段、状态、事件、溯源记录与 API 的规范性定义详见配套的 Workspace Contracts 规范 [18]。

本文呈现的证据通过四个组成部分，将真实 LLM 工作区/发布因果验证与确定性控制面验证相分离：（1）一项五任务、四实验臂的受控真实 LLM 核心实验（共 40 个任务/种子/实验臂单元），采用严格的后置隐藏 `pytest` 评估，并直接调用所提出的工作区与发布模块（`WorkspaceCoordinator`、`GitCollaboration`、`WorkspaceReleaseService`），以在无图调度器混杂的条件下隔离交付契约的因果效应（`B2` 对比 `C`），同时对照无版本控制基线（`A`、`B1`）；（2）一项覆盖六个代表性故障轨迹的零 LLM 确定性不变量消融实验，用于验证 EFSM 转移、Context Map/`WorkspaceRef` 路径守卫、四值粘滞失败 Join、循环预算、规范锁与发布摘要校验；（3）全仓库 596 项自动化验证测试套件，外加覆盖 EFSM 编译、Context Map、Join 快照与崩溃恢复边界的专项确定性工作区/协调检查；以及（4）端到端可行性与跨后端适配器冒烟运行。尽管该基于文件的工作区协议在软件、咨询与结构化辩论等项目中具有领域无关性，但我们的受控评估刻意面向多文件软件任务，因为自动化隐藏测试集能够为度量 `FCR` 与 `VerifiedDelivery` 提供无歧义的真值预言机。本文不宣称进行了统计假设检验、跨模型泛化研究或匹配的外部平台基准测试。

被评估的系统边界涵盖工作流编译与运行时治理、执行绑定、框架管理的 Git/LFS 工作区事务以及证据/发布验证。底层基础模型质量、服务商可用性、分布式多主机调度以及外部发布目标均位于被评估边界之外。

## 4. 系统架构

### 4.1 四层产品架构

所提出的架构将职责清晰划分至四个层次。Studio、Team Site 与 CLI 是跨这四个层次的配置与运维投影界面，并非额外的架构层。

```mermaid
flowchart TB
  subgraph B[Business 业务层]
    R[角色契约 Role Contracts]
    F[流程语义中间表示 Flow Semantic IR]
    J[Join、Loop、Review、Handoff]
  end
  subgraph T[Technical Binding 技术绑定层]
    H[执行约束壳模板 Harness Template]
    A[Backend、Model、allowedTools、EnvironmentIntent]
  end
  subgraph X[Execution 执行层]
    P[运行时策略解析]
    G[Git + LFS、Worktree、锁/CAS]
    M[合并、恢复、Release 物化]
  end
  subgraph E[Evidence 证据层]
    C[检查点与事件]
    V[溯源与验证]
    L[Evidence 与 Release 记录]
  end
  R --> F --> J
  J --> H --> A --> P
  P --> G --> M --> L
  G --> V --> L
  P --> C
```

**业务层（Business）** 定义责任席位与工作流语义：角色契约、受限 Semantic IR、离散业务事件、Join 策略、有界循环、评审与交接。角色代表不变的责任席位而非特定模型会话；显式契约借鉴了成熟的契约式设计理念 [21]。

**技术绑定层（Technical Binding）** 将角色绑定至执行约束壳模板（Harness Template）。该模板配置后端（Backend）、模型（Model）、`allowedTools`、`EnvironmentIntent` 及适用限制。运行时解析 `verifiedTools` 并冻结 `EffectiveEnvironmentPolicy`，强制执行失败关闭的子集校验（`allowedTools ⊆ verifiedTools`，若任何配置工具缺少独立验证则以工具就绪错误拒绝启动），从而确保实际可执行工具集为 $\mathcal{T}_{\text{eff}} = \text{allowedTools}$。适配器（Adapter）将解析后的策略映射为后端原生配置。因此，环境意图属于配置输入，而生效策略属于运行时结果。

**执行层（Execution）** 独占进程与仓库变更权限：Git/LFS、隔离 Worktree、规范锁、预期头比较并交换（CAS）、合并、回滚恢复以及 Release 物化。角色不能直接更新规范引用（canonical ref）或操作 LFS 锁。

**证据层（Evidence）** 记录执行状态、检查点、事件、提交溯源、评审、验证结果、Evidence 清单与 Release 记录。证据是对已实现工作流的运行记录，本文不宣称其为防篡改存储或形式化因果证明。

### 4.2 角色与状态转移模型

本框架以协作图来表征一组责任席位、有向交接、运行时绑定、转移语义、契约/投影与治理策略。封闭的系统级 LTS 业务事件词表（`READY`、`APPROVED`、`REJECTED`、`NEEDS_REWORK`、`BLOCKED`，以及系统事件 `START` 与 `ERROR` / `ERROR.<CODE>`）约束角色的控制转移（而 `loop_exhausted` 等运行时控制/审计记录由耗尽守卫发出，而非作为角色流程事件编写），Semantic IR 声明则治理转移路由、负载与状态更新权限。受限 Mermaid 输入被编译为 Semantic IR。

编译期检查图节点是否映射到责任席位、有向环是否具备有限迭代预算与耗尽路由，以及 Join 前置条件是否已静态声明。这些检查属于实现规则，并不证明任意模型动作必然终止，也不证明所有外部副作用均可逆。

当角色席位声明了 `ContextMap` 时，Context Map 会显式投影角色之间获批准的数据字段并拒绝未声明字段（省略 `ContextMap` 时退化为仅传递上游摘要文本，且不暴露 `WorkspaceRef` 值）。`WorkspaceRef` 默认绝不投影；仅经授权的 `HandoffProjection` 方可暴露选定的只读引用。这体现了默认安全失败与最小特权设计原则 [17]，尽管本研究并未量化测量其在提示词注入或信息泄露方面的降低幅度。

### 4.3 共享工作区状态

每个项目有且仅有一个 Git + LFS 工作区，完整 Git 提交 ID 是其唯一的内容版本事实。LFS 仅存储被 Git 提交引用的大对象，并非第二套版本系统。角色在隔离 Worktree 中从固定 `baseCommit` 启动；框架负责创建角色提交并记录溯源。本地 Worktree 路径不是持久化身份标识。

`WorkspaceRef` 是一种不可变的只读值，包含 `workspaceId`、完整提交 ID、仓库相对路径以及内容摘要。它不能指向未提交内容、分支名、标签或符号引用。路径必须经过规范化且严格包含在已提交目录树内；符号链接逃逸、路径穿越与摘要不匹配均会被拒绝。LFS 内容同样经过解析与校验。该引用不授予任何写权限，且只能通过显式授权投影跨越角色边界。

| 对象 | 状态或字段 | 契约角色 |
| --- | --- | --- |
| Project / Workspace | `workspaceId`、canonical ref、canonical HEAD | 单一工作区与唯一内容历史。 |
| Role work | `baseCommit`、`worktreeId`、`branch`、`roleCommit` | 隔离工作区；仅在提交后方可生成引用。 |
| Handoff | `workspaceRefs[]`、`WorkspaceRef` | 默认为空；显式只读传递。 |
| Checkpoint / Evidence | 运行状态、血缘、轮次、迭代、状态版本、提交引用 | 工作流恢复与证据索引。 |
| Canonical lock | 持有者、租约、栅栏令牌、预期头 | 串行化权威引用变更；陈旧头按失败关闭处理。 |
| Join | 候选提交、合并提交、冲突证据 | 在独立合并 Worktree 中集成候选提交；发生冲突时规范引用保持不变。 |
| Release | 发布提交、清单、输出摘要、状态 | 发布记录；不创建第二套内容历史。 |

这一设计使内容、工作流恢复、授权与发布成为彼此关联而又相互独立的记录。在本文研究的基于文件任务中，共享可写目录可能引发**破坏性原地变更（destructive in-place mutation）**风险。本文未在匹配条件下评估 ChatDev、MetaGPT、CrewAI 或 AutoGen，因此不将该风险普遍归因于这些系统。在受控基线中，重叠编辑会覆盖中间草稿并造成三类可观测风险：
1. **中间可审计性丧失：** 单个角色的贡献被抹除，无法追溯究竟是哪个智能体引入了错误陈述、幻觉统计或策略违规。
2. **不可逆内容丢失与静默回退：** 在迭代评审循环中，下游智能体常出现幻觉或过度删改前序工作。在原地文件覆盖模式下，上游专家编写的段落或代码在无 diff 审查或回滚能力的情况下被永久删除。
3. **并发脏写：** 操作重叠文件的并行角色遭遇无协调竞态条件，彼此静默覆盖产出。

通过将每个角色隔离在专用 Git Worktree 中、要求提交中间变更，并经由专用合并 Worktree 传递只读 `WorkspaceRef` 记录，本运行时在所研究任务中保留了角色级提交、内容摘要与发布状态。这些记录支持审计检查与回滚，但并不宣称为防篡改证据。该设计针对朴素工作树集成的一项特定风险：冲突可能被推迟到事后合并且缺乏规范更新守卫。本框架通过 Context Map 契约限定角色写入范围，对权威更新执行预期头 CAS 校验，并在独立合并 Worktree 中记录并发协调。受控实验结果支持在指定冲突与陈旧头轨迹上的失败关闭行为，而非宣称跨所有协作系统的普适安全性。

### 4.4 Join 与 Release 协议

对于由运行标识（Run）、血缘（lineage）与循环迭代共同标识的一个 Join 作用域，每个已声明的输入源具有四种状态之一：

$$
S_{src} \in \{pending, arrived, skipped, failed\}.
$$

`all_of` 要求每个已配置源的结果均满足声明策略。`quorum_of(K)` 在达到所需数量的唯一已到达源时满足条件；迟到结果不会改写已提交的判定。源失败策略（`wait`、`fail`、`quorum_continue`）与超时动作（`fail`、`quorum_continue`、`pause`、`terminate`）彼此分离。必需源处于 `skipped` 会阻塞 `all_of`；`quorum_continue` 仅适用于法定人数模式，且在未达阈值时失败。实现中将 `failed` 保留为粘滞吸收态，绝不静默降级为 `skipped`（已在在线补充附录 §3 中形式化规范，并在 Join 快照测试套件中对全部 4×4 状态转移进行了穷举断言）。

候选提交在独立合并 Worktree 中进行集成。冲突被记录为 `join_conflict`，且规范引用保持不变。规范引用更新、恢复回滚与 Release 发布均使用规范锁与预期头 CAS。物化（Materialization）本身在 CAS 之前完成。陈旧的预期头会按失败关闭拒绝，同时保留候选结果以供恢复或变基（rebase）。

Release 将不可变的 `releaseCommit` 绑定至一组已物化的文件集合。其正常状态路径如下：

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

仅有处于 `published` 状态的 Release 才会暴露公开下载引用。Release 失败会存储唯一的 `failureCode`；可重试性由框架策略决定。已知的 CAS 后记录失败可进入对账（reconciliation）流程。该分阶段协议与工作流异常处理及 Saga 风格补偿 [2, 10, 52] 具有明显对应关系；本文不将这些通用模式宣称为原创。

## 5. 工程实现

本文提出的运行时基于 TypeScript/Node.js 实现。运行时状态转移在通过比较并交换（CAS）更新 `state.json` 之前先追加写入 `events.ndjson`。恢复（Resume）阶段会校验冻结的执行计划指纹与当前定义是否一致。指定的崩溃窗口均由确定性故障注入测试覆盖。这些属性描述的是已实现系统及其测试覆盖范围，并不意味着确定性的模型行为或普适的崩溃安全性。

框架全权管理工作区生命周期。角色准备阶段从基础提交创建独立 Worktree；结果提交阶段记录其来源与检查点关联；Join 阶段校验候选提交并在隔离集成 Worktree 中创建合并提交；Release 物化阶段校验最终清单与输出摘要。规范锁包含持有者、租约到期时间、栅栏令牌以及预期规范 HEAD。携带陈旧状态的变更请求一律按失败关闭拒绝。

契约模式强制实施单一规范的工具授权来源，不保留历史兼容别名：允许工具的唯一来源是 `allowedTools`，而 `verifiedTools` 是独立解析得到的事实。未知、动态、不可用或不可强制执行的能力均会被拒绝。这构成一项契约边界，而非实测安全结果。

## 6. 实证评估与工程证据

### 6.1 受控核心实验（RQ1 与 RQ3）

核心受控实验在 5 个冻结的多文件 Python 任务（`task-01-ledger-engine`、`task-02-config-merger`、`task-03-task-scheduler`、`task-04-review-rework-loop` 与 `task-05-cross-module-contract`）上开展，采用 1 个固定模型（经由 Codex CLI 调用的 `gpt-6-luna`）、固定推理强度（`low`）、固定单角色 900 秒超时、2 个配对随机种子以及 4 个实验臂（共计 40 个任务/种子/实验臂单元）。每个任务提供可见测试集供各实验臂用作内部开发门禁，同时配备独立的隐藏 `pytest` 预言机，且严格在全部四个实验臂执行完毕并持久化交付快照*之后*统一运行，以杜绝预言机信息泄露至发布逻辑。超时、运行器错误、合并失败以及被阻断的发布均保留在统计分母之中。

四个实验臂分别隔离了原始模型能力、无版本控制目录并发、单纯工作树隔离以及本文提出的单工作区契约：

- **实验臂 A（单智能体，无版本控制）：** 单个智能体直接在共享工作目录中操作。
- **实验臂 B1（并发共享目录，无版本控制）：** 多个并行角色并发写入同一扁平目录。
- **实验臂 B2（朴素 Git Worktree）：** 多个并行角色在隔离 Git Worktree 中执行并生成不可变角色提交，随后在 `main` 分支上执行朴素的事后 `git merge`。
- **实验臂 C（本文单工作区契约）：** 并行角色受 `GitCollaboration`、`WorkspaceCoordinator`（`prepare`、`commit`、隔离合并 Worktree 集成，以及冲突发生时基于不可变上游 diff 的有界协调器）、可见门禁验证以及失败关闭的 `WorkspaceReleaseService` 发布（`publishRelease`）共同治理。为在不受图引擎调度开销混杂的前提下隔离工作区与发布契约的因果效应，真实 LLM 基准测试驱动直接调用工作区协调与发布运行时，而非完整运行 Mermaid 到 LangGraph 的图执行器；EFSM 编译、Context Map、四值 Join 与循环预算则在 §6.2 与 §6.3 中独立验证。

跨实验臂的核心观测指标包括：隐藏 `RawPass`、`claimedComplete`、`FCR = claimedComplete && !hiddenOracle.rawPass`、四项协议无关的审计维度（`RoleAttribution`、`CanonicalIntegrity`、`VerifiedArtifactDigest` 与 `FailClosedOnError`）、四者合取构成的 `VerifiedDelivery`、平均墙钟时间，以及平均记录 LLM 调用次数（其中实验臂 C 计入了有界冲突协调调用，使恢复成本完全显式化）。框架特有的 Release 状态仅作为诊断信息记录，不作为特权评分标准。

在 5 个任务 × 2 个种子上的实验结果如下：

| 实验臂 | RawPass | Claimed | FCR | VerifiedDelivery | 角色归属 | 规范完整性 | 摘要已验证 | 失败关闭 | 平均墙钟时间 | 平均 LLM 调用次数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 10/10 | 10/10 | 0/10 | 0/10 | 0/10 | 0/10 | 10/10 | 10/10 | 112.8 s | 1.00 |
| B1 | 10/10 | 10/10 | 0/10 | 0/10 | 0/10 | 0/10 | 10/10 | 10/10 | 184.6 s | 2.40 |
| B2 | 5/10 | 10/10 | 5/10 | 3/10 | 10/10 | 10/10 | 3/10 | 3/10 | 183.4 s | 2.40 |
| C | 9/10 | 9/10 | 0/10 | 9/10 | 10/10 | 9/10 | 9/10 | 10/10 | 190.3 s | 3.00 |

我们从三个层面解读该表，并显式说明协议再校准与因果边界：

1. **限定范围的协议再校准披露：** 如复现产物中的两份配对种子报告与复现指南所记录，在收紧 `CanonicalIntegrity` 判定标准以要求洁净的受版本控制仓库（`canonicalIntegrityProtocol: "clean version-controlled snapshot"`，`gitStatus(repo) === ""`），从而使未提交的共享目录修改无法通过规范完整性校验之后，仅重跑了受影响的单元：种子 1 中的 `task-01-ledger-engine:s1:all` 与 `all:s1:B1`，以及种子 2 中的 `all:s2:B1`。其余所有单元均保留原始执行轨迹，且未更改任何任务规范、提示词模板、模型配置、隐藏预言机或分母规则。
2. **无版本控制能力基线（`A` 与 `B1`）及 `B1` 达到 `10/10` `RawPass` 的原因：** `A` 与 `B1` 均通过了 `10/10` 隐藏测试（全部 `54/54` 个隐藏测试用例），证实 `gpt-6-luna` 具备解决全部五个任务的足够编码能力。二者的 `RoleAttribution = 0/10` 与 `CanonicalIntegrity = 0/10` 反映的是未提交、无归属的工作目录原地修改，而非测试失败。关键在于，`B1` 之所以避免了 `B2` 的合并失败，是因为并发角色读写的是**同一个实时共享目录**（`mergeStatus = "shared_directory"`），使后完成的角色能够直接观察并适应先前已落盘的修改，而无需合并从 `baseCommit` 分叉出的分支：在 `task-01` 与 `task-03` 中，角色修改了互不相交的文件；在 `task-02`（种子 1–2）中，角色直接在磁盘上修补了 `config_pkg/merger.py` 中互不重叠的函数（`merge_dicts` 与 `resolve_env_vars`）；而在 `task-04` 与 `task-05`（种子 1–2）中，后执行角色观察到了磁盘上已满足要求的文件（例如 `task-04` 种子 1 的 `pricing_impl` 与 `task-05` 种子 1 的 `model_owner`/`service_owner` 在看到合规磁盘文件后生成了零补丁，而 `task-04` 种子 2 的 `pricing_reviewer` 直接在 `pricing_impl` 的文件上打补丁）。
3. **匹配的 Git Worktree 因果对照（`B2` 对比 `C`）与机制边界：** `B2` 与 `C` 均将角色隔离在 Git Worktree 中并持久化不可变的角色级提交（二者 `RoleAttribution` 均为 `10/10`）。然而在 `B2` 中，各角色从 `baseCommit` 独立提交（`git add . && git commit`）后，按顺序向 `main` 执行 `git merge --quiet`，一旦遇到首个冲突即中止合并，却仍宣告 `claimedComplete = true`（`10/10` Claimed）。在全部 10 个 `B2` 单元中：（a）`3/10` 洁净合并（`task-01` 种子 1 隐藏测试 `7/7`；`task-03` 种子 1–2 隐藏测试各 `6/6`）；（b）`2/10` 虽发生冲突但仍通过隐藏测试（`task-05` 种子 1–2，隐藏测试各 `4/4`），原因是 `model_owner`（`models.py`）与 `service_owner`（`service.py`）先完成了合并，随后 `contract_reviewer` 冲突中止，导致 `VerifiedArtifactDigest = false` 且 `FailClosedOnError = false`；（c）`5/10` 未通过隐藏测试并发出了虚假完成宣告（`RawPass = false`、`FCR = true`，全部为 `mergeStatus = "conflict"`）：`task-01` 种子 2（可见 `1/2`，隐藏 `4/7`；因 `core_dev` 与 `report_dev` 之间发生二进制 `__pycache__` `.pyc` 冲突，导致 `report.py` 仍为 `NotImplementedError`）、`task-02` 种子 1–2（可见 `1/2`，隐藏各 `2/5`；因 `config_pkg/merger.py` 重叠修改导致 `resolve_env_vars` 仍为 `NotImplementedError`），以及 `task-04` 种子 1–2（可见 `0/1`，隐藏各 `3/5`；因 `pricing_impl` 与 `pricing_reviewer` 在 `pricing/calculator.py` 上冲突并在 `summary_impl` 合并前中止，导致 `pricing/summary.py:summarize` 仍为 `NotImplementedError`）。

   相比之下，**`C` 消除了观测到的虚假完成（`0/10` FCR）并将 `VerifiedDelivery` 提升至 `9/10`**。我们显式区分其背后的两项因果机制及其作用边界：
   - **失败关闭对 FCR 的抑制（`5/10 → 0/10`）：** 由**失败关闭的 Release 门禁**从结构上强制保证——只要合并集成或可见测试验证失败，就阻断 `publishRelease` 与 `claimedComplete`。在实验臂 `C` 唯一失败的单元（`task-03-task-scheduler` 种子 1）中，可见测试在初始仓库上实际通过了 `1/1`（`test_existing.py` 仅检查 `has_cycle`），但 `dag_dev`（`scheduler/dag.py`）与 `runner_dev`（`scheduler/runner.py`）同时提交了二进制文件 `scheduler/__pycache__/__init__.cpython-312.pyc`，在 `coordinator.merge` 中触发了 `failureCode = "MERGE_CONFLICT"`。由于 `task-03` 未配置 `reconcilerPrompt`，`C` 阻断了发布（`releaseStatus = "not_attempted"`、`claimedComplete = false`、`FCR = false`、`FailClosedOnError = true`），并使规范 HEAD 完好保持在 `baseCommit`（维持了 `conflictFailClosed = true`，而 `CanonicalIntegrity` 计为 `false`，因为该指标要求无冲突合并或已发布 Release；初始仓库回退版本通过了 `1/6` 隐藏测试）。
   - **可验证交付提升（`3/10 → 9/10`）与协调器机制边界（`3.00` vs. `2.40` LLM 调用）：** 由**隔离合并 Worktree 暂存、可见门禁反馈与有界 LLM 协调器**（在任务 `02`、`04`、`05` 上配置了 `reconcilerPrompt`）共同驱动。协调器在这三个任务的全部 6 个单元上触发运行（`task-02` 种子 1–2 各 `3` 次调用；`task-04` 与 `task-05` 种子 1–2 各 `4` 次调用；`task-01` 与 `task-03` 各 `2` 次调用，总计 `30` 次调用 / `10` 个单元 = 平均 `3.00` 次 LLM 调用，对比 `B1`/`B2` 的 `2.40` 次），且全部 6 个经协调的单元均成功合并并发布（`VerifiedDelivery = true`）。关键在于，**本研究未运行 `B2+reconciler` 实验臂（即在朴素工作树合并上叠加 LLM 协调器，但不使用本文的合并 Worktree、预期头 CAS 与失败关闭发布门禁）**；因此，`3/10 → 9/10` 的 `VerifiedDelivery` 提升不能单独归因于不含协调器的隔离机制，而 `5/10 → 0/10` 的 `FCR` 消除则直接受失败关闭 Release 契约的支配。与 `B2` 相比，平均墙钟时间仅温和增加，从 `183.4 s` 升至 `190.3 s`（+3.8%）——这是一项显式的开销权衡，与多智能体时延分析结论一致 [41]。

### 6.2 零 LLM 确定性不变量消融（RQ2）

为在排除模型随机性的条件下独立检验各项契约控制，确定性消融测试套针对六类故障场景同时执行无护栏的命令式路径（直接执行真实的本地 Git、文件系统、映射表与循环操作，不加契约护栏）以及编译后的运行时模块（`acquireCanonicalWorkspaceLock`、`createWorkspaceReleaseService`、`assertWorkspaceRef`、`validateEventCandidate`、`mergeJoinSourceStatus` 与 `wouldExceedLoopBudget`）。全部六个场景在 `168.3 ms` 内执行完毕：

| 场景 ID | 目标故障模式 | 无护栏命令式路径 | 本文契约运行时 | 结果 |
| --- | --- | --- | --- | --- |
| `toctou-stale-head` | 读取陈旧 HEAD 后的并发规范更新 | 无条件 `update-ref` 静默覆盖外部提交（`staleHeadOverwrite = true`） | 以 `WORKSPACE_LOCK_STALE_HEAD` 拒绝加锁/更新；规范引用完好保留 | 已阻止 |
| `crash-resume-replay` | 进程重启重放发布副作用 | 追加重复的发布记录（`publishedRecords = 2`） | 幂等状态机仅保留单条 `published` 发布记录（`publishedRecords = 1`） | 已阻止 |
| `sticky-failed-join` | 迟到的 `skipped` 分支覆盖先前的 `failed` 源 | 二值映射将 `failed` 降级为 `skipped`（`downstreamReady = true`） | 四值 `mergeJoinSourceStatus` 将其吸收为 `failed`（`downstreamReady = false`） | 已阻止 |
| `illegal-transition-and-reference` | 越序发布事件与 `../secret` 路径逃逸 | 接受非法状态跳转与逃逸路径 | 拒绝逃逸路径（`WORKSPACE_PATH_INVALID`）与未声明事件（`eventError = true`） | 已阻止 |
| `review-loop-budget` | 无界评审/返工重试循环 | 耗尽循环上限（`100` 次尝试，`terminated = false`） | 强制执行编译期循环预算（`2` 次尝试，`terminated = true`） | 已阻止 |
| `digest-failure-repeat-release` | 清单/输出摘要不匹配后的重复发布 | 第二次尝试发布成功并污染规范状态（`canonicalPolluted = true`） | 以 `OUTPUT_DIGEST_MISMATCH` 失败关闭；规范状态未被污染 | 已阻止 |

在全部六条故障轨迹中，命令式基线违反了 `6/6` 项安全不变量，而本文契约运行时实现 `0/6` 违背，并产出 `6/6` 份完整证据记录。原始 JSON 报告、交付快照与固定离线验算命令均记录在复现产物的复现指南中。

### 6.3 自动化验证套件与适配器冒烟检查

除受控实验与消融实验外，开源复现产物还提供了广泛的自动化验证与端到端适配器冒烟检查：

- **全仓库测试套件：** 运行自动化测试套件共执行 596 项测试（跨越 79 个测试文件），覆盖 Mermaid 编译、Semantic IR 校验、Context Map 投影封闭性、四值 Join 快照、循环预算、WAL/CAS 快照、`WorkspaceRef` 校验、Worktree 隔离、合并冲突、规范锁、Release 物化失败以及工作台投影：核心测试 488 项通过、1 项 Windows 特定测试跳过、工作台测试 107 项通过、0 项失败。已记录的故障注入与合并后审计快照还额外确认了 40 项专项工作区/协调检查（陈旧头拒绝、冲突处理、物化失败、摘要校验与 CAS 后对账）以及 11 项投影检查。
- **端到端可行性与跨后端冒烟运行：** 在冻结五任务基准之前，仓库记录验证了真实模型 Codex（`gpt-6-luna`）在多角色 Python 计算器工作流（`dispatch → parallel implementation/tests → join`）上的端到端执行，确认了 4 次角色提交、隔离合并集成与单元测试通过，以及拒绝同路径冲突与陈旧规范头的边界运行。一项跨智能体后端冒烟运行进一步验证了调用 Codex 执行规划并调用 OpenCode（`codex-gateway/gpt-6-luna`）执行实现直至发布 Release 的全流程；由于该次运行中 OpenCode 角色未产生文件修改，它证实的是适配器调用与 Release 管道贯通，而非下游 `WorkspaceRef` 消费或跨模型泛化。

## 7. 讨论：贡献范围与归属

本文提出的框架整合了成熟的计算机科学基础，而非发明独立的状态机或版本控制理论。LTS 与 EFSM [19, 20]、工作流 Join 与 Saga 补偿 [1, 2, 10, 52]、LangGraph 图执行 [7]、Git Worktree [22]、栅栏令牌锁与 CAS [16]、WAL 恢复 [12]、最小特权默认原则 [17]、供应链溯源 [8, 9] 以及基于角色的智能体设计 [3–6, 33] 均有丰富的既有研究。

本文独特的系统贡献在于**将控制面编排与事务型工作区交付桥接为一个整体**：将责任席位、显式数据投影、绑定提交与摘要的不可变 `WorkspaceRef` 值、四值粘滞失败 Join、预期头 CAS 锁以及失败关闭的 Release 物化整合为一项可执行的单工作区契约。将形式化 EFSM 不变量（在线补充附录）与可审计的 Git + LFS 仓库状态模型相衔接，直接回应了近期工作树与可审计性研究所指出的工程缺口 [40, 44, 45]。匹配的 `B2` 对比 `C` 实验证明了这种整合在实践中的关键意义：仅做分支隔离而缺乏失败关闭的集成与发布契约，仍有一半运行会发出虚假完成宣告（`5/10` FCR）；而完整契约在被测基准中阻止了未经验证的完成宣告（`0/10` FCR），并将可验证交付提升至三倍（`3/10 → 9/10`）。

既有基础与本文已实现集成贡献之间的对应关系总结如下：

| 系统维度 | 既有理论与工程基础 | 本文集成贡献与当前边界 |
| --- | --- | --- |
| 四层治理架构 | 分层软件设计与契约式设计 [21] | 清晰分离业务席位、技术绑定（`allowedTools ⊆ verifiedTools`）、执行与证据四层。 |
| 图步进与检查点 | LangGraph 循环状态执行 [7] | 作为 Semantic IR 与契约层之下的可替换图步进后端予以复用；其他替代图引擎尚未进行基准测试。 |
| 基于角色的任务分工 | 多智能体框架 [3–6, 33] | 将持久化责任席位与瞬态模型会话解耦，并通过失败关闭的 Context Map 约束交接。 |
| 事务型单工作区协议 | Git/Worktree、锁/CAS、溯源、持久化执行 [8–12, 16, 22] | 统一为可执行模块（`workspace-contracts`、`workspace-coordinator`、`workspace-lock`、`workspace-release`）并经实证验证（`B2` 对比 `C` 及 6 轨迹消融）。 |
| 四值粘滞失败 Join 与分阶段发布 | 工作流同步、异常与 Saga 模式 [1, 2, 10, 52] | 形式化规范格不变量与失败关闭的四阶段发布（`prepared → materialized → ref_updated → published`），并在测试与消融中穷举验证。 |
| 跨后端适配器层 | CLI 与服务化编码执行壳 | 已验证 Codex 与 OpenCode 调用；更广泛的跨模型与多后端文件交接互操作性留待后续验证。 |

在提出跨平台优劣比较主张之前，仍需在匹配任务、模型、权限预算、合并策略与故障调度的条件下，与 OpenHands、Orca、CrewAI 等外部平台开展直接实证对照，这仍是重要的未来工作。

## 8. 有效性威胁与局限性

**构念有效性（Construct validity）。** 本文的四项审计维度（`RoleAttribution`、`CanonicalIntegrity`、`VerifiedArtifactDigest`、`FailClosedOnError`）属于可操作的软件交付准则，而非代码质量或组织合规性的普适代理指标。由于 `A` 与 `B1` 在无版本控制提交的情况下原地修改文件，其 `CanonicalIntegrity = 0/10` 反映的是缺乏规范快照卫生性，而非测试失败；因此，本文的核心因果证据建立在匹配的 Git Worktree 对照（`B2` 对比 `C`）之上。相关工作综述属于精选综述而非穷尽式系统文献综述，且外部系统的公开文档可能未涵盖其私有能力。

**内部有效性（Internal validity）。** 受控真实 LLM 实验覆盖 5 个作者构建的 Python 任务与 10 个配对 `(task, seed)` 单元，采用单一固定模型（`gpt-6-luna`，`reasoning=low`）；结果采用描述性报告而非统计假设检验。以下四项内部有效性边界需显式声明：（1）**限定范围的协议再校准**——在将 `CanonicalIntegrity` 收紧为要求洁净的受版本控制快照（`gitStatus(repo) === ""`）后，仅重跑了 `task-01-ledger-engine:s1:all`、`all:s1:B1` 与 `all:s2:B1`，其余单元保留原始执行轨迹；（2）**`B1` 与 `B2` 的分化机制**——`B1`（`10/10` `RawPass`）之所以避免了分支合并中止，仅因为并发角色在同一实时磁盘目录中彼此协同适应，而 `B2`（`5/10` `RawPass`）提交了隔离工作树分支并在事后 `git merge` 冲突时中止（`task-01` 种子 2 以及 `task-02`/`task-04` 种子 1–2）；（3）**有界协调器机制边界**——实验臂 `C` 的有界 `reconcilerPrompt` 增加了记录的 LLM 调用次数（`3.00` 对比 `B1`/`B2` 的 `2.40`），且**未运行 `B2+reconciler` 实验臂**，因此 `VerifiedDelivery` 的提升（`3/10 → 9/10`）反映的是合并 Worktree 隔离、可见门禁检查与有界协调器的联合效应，而 `FCR` 的消除（`5/10 → 0/10`）则由失败关闭的 Release 门禁强制保障；（4）**运行时验证拆分**——真实 LLM 基准驱动直接调用 `WorkspaceCoordinator`、`GitCollaboration` 与 `WorkspaceReleaseService`，以在无图调度器混杂的条件下隔离单工作区与发布契约，而 EFSM 编译、Context Map、四值粘滞失败 Join 与循环预算则通过零 LLM 确定性消融实验与 596 项自动化测试套件验证，而非在真实 LLM 驱动内部一并运行。

**外部有效性（External validity）。** 当前评估面向本地单主机 Git 仓库与多文件 Python 任务。尽管 Git + LFS 契约对文件类型无关且仓库配置已涵盖咨询与辩论场景，但受控非代码评估（需要人工评审量表）、分布式多主机调度、多租户生产部署以及外部发布补偿均留待未来工作。

**可靠性与安全范围。** 自动化回归测试与六轨迹消融实验验证了指定的不变量与崩溃/重放窗口，但并不构成所有操作系统交错调度下的形式化安全性证明、提示词注入防护、本地磁盘存储的密码学防篡改保证或监管合规性认证。

**比较有效性（Comparison validity）。** 本文框架与受控内部基线（`A`、`B1`、`B2` 及命令式消融路径）进行了对照，尚未与 OpenHands、Orca、CrewAI 或 Temporal 的匹配外部部署进行对比。本文不宣称在通用速度、token 成本或跨平台能力上具备普遍优势。

## 9. 结论与未来工作

本常规研究论文提出了一种事务型单工作区契约与分层治理运行时，将随机性的多角色 AI 协作声明转化为可独立验证、失败关闭的物理交付事实。通过统一分层责任契约、失败关闭的 Context Map、隔离 Git Worktree、不可变 `WorkspaceRef` 交接、四值粘滞失败 Join、带栅栏令牌的预期头 CAS 锁以及四阶段已验证 Release 物化，本文框架填补了提示词级 FSM 控制器与事后工作区审计之间的执行与交付鸿沟。

在 5 个冻结多文件软件任务与 2 个随机种子上，匹配的 Git Worktree 对照实验证明仅靠分支隔离远远不够（`B2`：`5/10` FCR，`3/10` `VerifiedDelivery`），而本文契约（`C`）在被测基准中阻止了虚假完成宣告（`0/10` FCR），实现了 `9/10` 的 `VerifiedDelivery`，并在未解决的合并冲突上严格失败关闭——同时仅引入温和的协调开销（平均墙钟时间 `190.3 s` 对比 `183.4 s`；平均 LLM 调用 `3.00` 对比 `2.40`）。互补的零 LLM 消融实验（`168.3 ms` 内 `0/6` 对比 `6/6` 不变量违背）与 596 项自动化验证测试进一步夯实了 EFSM、Context Map、Join、循环预算及工作区/发布安全边界。

未来工作将沿四个方向拓展冻结复现套件：（1）将端到端真实 LLM 基准测试完整接入 Mermaid 到 LangGraph 的 `graph-runner` 全栈并与 `WorkspaceCoordinator` 联调；（2）在多个基础模型与更大规模的仓库测试集上复现受控实验协议；（3）与外部智能体运行时（如 OpenHands、Orca 与 CrewAI）开展匹配条件的直接横向对比；（4）采用盲评人工验收量表与评分者间一致性指标 [26]，系统评估非代码办公与咨询工作流。

## 参考文献

1. van der Aalst, W. M. P., ter Hofstede, A. H., Kiepuszewski, B., & Barros, A. P. “Workflow Patterns.” *Distributed and Parallel Databases*, 14(1), 5–51, 2003. [DOI: 10.1023/A:1022883727209](https://doi.org/10.1023/A:1022883727209).
2. Russell, N., van der Aalst, W. M. P., & ter Hofstede, A. H. “Workflow Exception Patterns.” *Advanced Information Systems Engineering (CAiSE 2006)*, LNCS Vol. 4001, pp. 288–302, 2006. [DOI: 10.1007/11767138_20](https://doi.org/10.1007/11767138_20).
3. Wu, Q., et al. “AutoGen: Enabling Next-Gen LLM Applications via Multi-Agent Conversation.” 2023. [arXiv:2308.08155](https://arxiv.org/abs/2308.08155).
4. Hong, S., et al. “MetaGPT: Meta Programming for A Multi-Agent Collaborative Framework.” ICLR 2024. [OpenReview](https://openreview.net/forum?id=VtmBAGCN7o); [arXiv:2308.00352](https://arxiv.org/abs/2308.00352).
5. Qian, C., et al. “ChatDev: Communicative Agents for Software Development.” ACL 2024, pp. 15174–15186. [DOI: 10.18653/v1/2024.acl-long.810](https://doi.org/10.18653/v1/2024.acl-long.810); [ACL Anthology](https://aclanthology.org/2024.acl-long.810/); [arXiv:2307.07924](https://arxiv.org/abs/2307.07924).
6. Wang, X., et al. “OpenHands: An Open Platform for AI Software Developers as Generalist Agents.” ICLR 2025; preprint 2024. [arXiv:2407.16741](https://arxiv.org/abs/2407.16741).
7. LangChain. “LangGraph Documentation.” [Official documentation](https://docs.langchain.com/oss/python/langgraph/overview).
8. Torres-Arias, S., et al. “in-toto: Providing Farm-to-Table Guarantees for Bits and Bytes.” USENIX Security 2019. [USENIX](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias).
9. OpenSSF. “SLSA Provenance Specification, v1.0.” [Specification](https://slsa.dev/spec/v1.0/provenance).
10. Garcia-Molina, H., & Salem, K. “Sagas.” SIGMOD 1987, 249–259. [DOI: 10.1145/38713.38742](https://doi.org/10.1145/38713.38742).
11. Burckhardt, S., et al. “Durable Functions: Semantics for Stateful Serverless.” *Proceedings of the ACM on Programming Languages*, 5(OOPSLA), Article 133, 2021. [DOI: 10.1145/3485510](https://doi.org/10.1145/3485510).
12. Gray, J., & Reuter, A. *Transaction Processing: Concepts and Techniques*. Morgan Kaufmann, 1992. ISBN: 978-1558601901. [ACM record](https://dl.acm.org/doi/book/10.5555/573304).
13. Wang, L., et al. “A Survey on Large Language Model Based Autonomous Agents.” *Frontiers of Computer Science*, 18, 186345, 2024. [DOI: 10.1007/s11704-024-40231-1](https://doi.org/10.1007/s11704-024-40231-1); [arXiv:2308.11432](https://arxiv.org/abs/2308.11432).
14. Yang, J., et al. “SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering.” NeurIPS 2024. [DOI: 10.52202/079017-1601](https://doi.org/10.52202/079017-1601); [arXiv:2405.15793](https://arxiv.org/abs/2405.15793).
15. Jimenez, C. E., et al. “SWE-bench: Can Language Models Resolve Real-World GitHub Issues?” ICLR 2024. [arXiv:2310.06770](https://arxiv.org/abs/2310.06770).
16. Burrows, M. “The Chubby Lock Service for Loosely-Coupled Distributed Systems.” OSDI 2006. [USENIX paper](https://www.usenix.org/legacy/event/osdi06/tech/full_papers/burrows/burrows.pdf).
17. Saltzer, J. H., & Schroeder, M. D. “The Protection of Information in Computer Systems.” *Proceedings of the IEEE*, 63(9), 1278–1308, 1975. [DOI: 10.1109/PROC.1975.9939](https://doi.org/10.1109/PROC.1975.9939).
18. Zhou, F. “Workspace Contracts Specification.” Normative workspace contract specification accompanying the replication artifact, 2026.
19. Milner, R. *Communication and Concurrency*. Prentice-Hall, 1989. ISBN: 978-0131150072. [ACM record](https://dl.acm.org/doi/book/10.5555/63442).
20. Cheng, K. T., & Krishnakumar, A. S. “Automatic Functional Test Generation Using the Extended Finite State Machine Model.” DAC 1993, 86–91. [DOI: 10.1145/157485.164585](https://doi.org/10.1145/157485.164585).
21. Meyer, B. “Applying ‘Design by Contract’.” *IEEE Computer*, 25(10), 40–51, 1992. [DOI: 10.1109/2.161279](https://doi.org/10.1109/2.161279).
22. Git Project. “git-worktree: Manage multiple working trees.” *Git Reference Manual*. [Official documentation](https://git-scm.com/docs/git-worktree).
23. Du, Y., et al. “Improving Factuality and Reasoning in Language Models through Multiagent Debate.” arXiv preprint, 2023. [arXiv:2305.14325](https://arxiv.org/abs/2305.14325).
24. Huang, L., et al. “A Survey on Hallucination in Large Language Models: Principles, Taxonomy, Challenges, and Open Questions.” arXiv preprint, 2023. [arXiv:2311.05232](https://arxiv.org/abs/2311.05232).
25. Niu, C., et al. “RAGTruth: A Hallucination Corpus for Developing Trustworthy Retrieval-Augmented Language Models.” ACL 2024. [ACL Anthology](https://aclanthology.org/2024.acl-long.585/); [DOI: 10.18653/v1/2024.acl-long.585](https://doi.org/10.18653/v1/2024.acl-long.585); [arXiv:2401.00396](https://arxiv.org/abs/2401.00396).
26. Cohen, J. “A Coefficient of Agreement for Nominal Scales.” *Educational and Psychological Measurement*, 20(1), 37–46, 1960. [DOI: 10.1177/001316446002000104](https://doi.org/10.1177/001316446002000104).
27. OpenAI. “Introducing SWE-bench Verified.” 2024. [Official benchmark description](https://openai.com/index/introducing-swe-bench-verified/).
28. Mintzberg, H. *The Structuring of Organizations: A Synthesis of the Research*. Prentice-Hall, 1979. [Bibliographic record](https://books.google.com/books?id=kw1HAAAAMAAJ).
29. Eisenhardt, K. M. “Agency Theory: An Assessment and Review.” *Academy of Management Review*, 14(1), 57–74, 1989. [DOI: 10.2307/258191](https://doi.org/10.2307/258191).
30. NIST. *Artificial Intelligence Risk Management Framework (AI RMF 1.0)*, 2023. [DOI: 10.6028/NIST.AI.100-1](https://doi.org/10.6028/NIST.AI.100-1); [PDF](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.100-1.pdf).
31. NIST. *Artificial Intelligence Risk Management Framework: Generative Artificial Intelligence Profile*, 2024. [DOI: 10.6028/NIST.AI.600-1](https://doi.org/10.6028/NIST.AI.600-1); [PDF](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.600-1.pdf).
32. Xi, Z., et al. “The Rise and Potential of Large Language Model Based Agents: A Survey.” *Science China Information Sciences*, 68(2), 2025. [DOI: 10.1007/s11432-024-4222-0](https://doi.org/10.1007/s11432-024-4222-0); [arXiv:2309.07864](https://arxiv.org/abs/2309.07864).
33. Moura, J., et al. “CrewAI: Collaborative AI Agents.” CrewAI Inc., 2024–2026. [Documentation](https://docs.crewai.com/); [GitHub](https://github.com/crewAIInc/crewAI).
34. Fourney, A., et al. “Magentic-One: A Generalist Multi-Agent System for Solving Complex Web and File-Based Tasks.” Microsoft Research, arXiv preprint arXiv:2411.04468, 2024. [arXiv:2411.04468](https://arxiv.org/abs/2411.04468).
35. Wu, Y., Yue, T., Zhang, S., Wang, C., & Wu, Q. “StateFlow: Enhancing LLM Task-Solving through State-Driven Workflows.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2403.11322](https://arxiv.org/abs/2403.11322).
36. Zhang, Y., Liu, X., & Xiao, C. “MetaAgent: Automatically Constructing Multi-Agent Systems Based on Finite State Machines.” *Proceedings of the 42nd International Conference on Machine Learning (ICML 2025)*, 2025. [arXiv:2507.22606](https://arxiv.org/abs/2507.22606).
37. Le, T., Thai, M. V. T., Manh, D. N., Nhat, H. P., & Bui, N. D. Q. “SWE-EVO: Benchmarking Coding Agents in Long-Horizon Software Evolution Scenarios.” arXiv preprint arXiv:2512.18470, 2024–2025. [arXiv:2512.18470](https://arxiv.org/abs/2512.18470).
38. Wang, Z., et al. “OfficeBench: Benchmarking Language Agents across Multiple Applications for Office Automation.” arXiv preprint arXiv:2407.19056, 2024. [arXiv:2407.19056](https://arxiv.org/abs/2407.19056).
39. Mialon, G., et al. “GAIA: A Benchmark for General AI Assistants.” *ICLR 2024 Oral*, 2024. [arXiv:2311.12983](https://arxiv.org/abs/2311.12983).
40. Liu, M., Chen, T., Xu, Z., Jiang, X., & Dong, Y. “Multi-agent Collaboration with State Management.” arXiv preprint arXiv:2605.20563, May 2026. [arXiv:2605.20563](https://arxiv.org/abs/2605.20563).
41. Astekin, M., et al. “Engineering Sustainable Agents: A Systematic Comparison of Agentic LLMs for Developer Workflows.” arXiv preprint arXiv:2610.03010, Oct 2026. [arXiv:2610.03010](https://arxiv.org/abs/2610.03010).
42. Li, M., & WorldBuilder013. “HEXIS: Compiling Agent Skills into Extended Finite State Machines.” arXiv preprint arXiv:2609.30123, Sep 2026. [arXiv:2609.30123](https://arxiv.org/abs/2609.30123).
43. Sun, Y., et al. “Keeping LLM Agents on Procedure: Executable Finite-State Control for Long-Horizon Instruction Fidelity.” arXiv preprint arXiv:2611.10884, Nov 2026. [arXiv:2611.10884](https://arxiv.org/abs/2611.10884).
44. Nian, Y., Yuan, A., Zhang, H., Li, J., Li, L., Hu, X., Wei, H., Xiao, X., Xiao, C., & Zhao, Y. “Auditable Agents.” arXiv preprint arXiv:2604.05485, Apr 2026. [arXiv:2604.05485](https://arxiv.org/abs/2604.05485).
45. Chen, M., Zhang, Y., Xie, Z., Luo, Y., Xu, J., Gao, C., Zhao, K., & Ye, Y. “TraceDev: A Traceability-Driven Multi-agent Framework for Requirement-to-Code Development.” In *Proceedings of the 35th ACM SIGSOFT International Symposium on Software Testing and Analysis (ISSTA 2026)*, 2026. [DOI: 10.1145/3832171](https://doi.org/10.1145/3832171); [arXiv:2607.18886](https://arxiv.org/abs/2607.18886).
46. Wang, J., Wang, Y., Li, J., Yang, S., Guo, K., & Zhao, Y. “NeuralFSM: Adaptive Multi-Agent Coordination via Learning Finite-State Execution Policy.” In *Proceedings of the 64th Annual Meeting of the Association for Computational Linguistics (ACL 2026)*, Volume 1: Long Papers, 2026. [ACL Anthology](https://aclanthology.org/2026.acl-long.1543/).
47. Cho, S., Fernandez, F. C., Mohammed, U., Wu, Z., Da Costa, K., Wicaksono, I., & Koshiyama, A. “Automata from Agent Traces: Failure and Next-Step Prediction.” In *Proceedings of the 40th Conference on Neural Information Processing Systems (NeurIPS 2026)*, 2026. [arXiv:2608.23670](https://arxiv.org/abs/2608.23670).
48. Guo, L., Liu, W., He, Y., Chen, T.-H., & Wang, Y. “Agent-SAMA: State-Aware Mobile Assistant.” In *Proceedings of the 40th AAAI Conference on Artificial Intelligence (AAAI 2026)*, 2026. [arXiv:2505.23596](https://arxiv.org/abs/2505.23596).
49. Li, A., Yang, S., Chen, F., Xu, T., Li, P., & Su, Z. “GraphFlow: A Graph-Based Workflow Management for Efficient LLM-Agent Serving.” In *Proceedings of the 43rd International Conference on Machine Learning (ICML 2026)*, 2026. [arXiv:2605.22566](https://arxiv.org/abs/2605.22566).
50. Malewicz, G., Austern, M. H., Bik, A. J. C., Dehnert, J. C., Horn, I., Leiser, N., & Czajkowski, G. “Pregel: A System for Large-Scale Graph Processing.” In *Proceedings of the 2010 ACM SIGMOD International Conference on Management of Data (SIGMOD '10)*, pp. 135–146, 2010. [DOI: 10.1145/1807167.1807184](https://doi.org/10.1145/1807167.1807184).
51. Dean, J., & Ghemawat, S. “MapReduce: Simplified Data Processing on Large Clusters.” In *Proceedings of the 6th USENIX Symposium on Operating Systems Design and Implementation (OSDI '04)*, pp. 137–150, 2004. [USENIX](https://www.usenix.org/legacy/event/osdi04/tech/full_papers/dean/dean.pdf).
52. Luo, Z., Sheth, A., Kochut, K., & Miller, J. “Exception Handling in Workflow Systems.” *Applied Intelligence*, 13(2), 125–147, 2000. [DOI: 10.1023/A:1008388412284](https://doi.org/10.1023/A:1008388412284).


## 软件产物与可复现性元数据

为支持本常规研究论文的产物评审与长期归档可复现性，下表汇总了软件产物元数据（同时符合 Elsevier *Science of Computer Programming* 的软件元数据体例规范）。

| 编号 | 代码元数据项描述 | 对应内容 |
| --- | --- | --- |
| C1 | 当前代码版本 | 1.0 |
| C2 | 本代码版本对应的永久代码/仓库链接 | 同行评审复现包处于评审阶段；正式发表时将分配永久公开代码仓库与 Zenodo 归档 DOI |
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
* **数据与材料可用性：** 测试套件、配置模板、基准协议、配对种子 JSON 报告、交付快照、确定性 EFSM 消融脚本、汇总器以及离线验算脚本均已在同行评审复现包中提供，并将于正式发表时永久归档至 Zenodo。离线脚本仅验算已记录证据，不调用在线模型。独立重跑 40 个真实 LLM 任务/种子/实验臂单元需要可用的 `gpt-6-luna` Codex 端点；由于模型执行具有随机性，不承诺逐字节完全一致的执行轨迹。形式化协议证明（在线补充材料）、补充执行日志、带 SHA-256 摘要的已下载参考文献 PDF 以及文献元数据均已归档于复现包中。
* **代码可用性：** 形式化契约、EFSM 运行时、Context Map、Git `WorkspaceRef`/Join/Release 协议以及复现测试套件已按 Apache 2.0 许可证做好开源发布准备。专有工作台与特定领域角色包独立维护，因不影响形式化协议验证与实证复现而未包含在内。
