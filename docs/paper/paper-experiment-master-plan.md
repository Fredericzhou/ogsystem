# OGSystem V2 论文完整实验方案 (Master Experimental Plan)

> **工作区隔离 / Worktree Isolation:** 独立论文 Worktree（`<worktree: paper-experiments-v2>`，与主开发仓物理隔离）  
> **独立分支 / Branch:** `paper/experiments-v2`（切自 `main` 冻结基线 `0f5d9102` / Tag `paper-eval-v1`）  
> **统一模型 / Unified Model:** `gpt-6-luna`（Codex 后端，对齐 `.ogs/execution-bindings.json`）  
> **核心纪律 / Discipline:** 本方案完全在独立论文 Worktree 中推进，与主仓商业化轨道（`apps/team-site/`、UAT 签收）物理隔离；所有结论严格以第三方客观验收器（`pytest`）实测数据为准，阴性/中性结果与额外开销如实报告。

---

## 1. 核心命题与研究问题（一条主线，不堆砌创新点）

### 唯一核心主张 (Single Core Thesis)
多角色 AI 协作在文件型项目中可能出现**中间草稿静默覆写、分支失败被掩盖、以及虚报完成（False Completion）**。OGSystem V2 通过将**控制面（有界 EFSM + 四值 Join）**与**文件状态面（不可变 Git Commit + Expected-Head CAS + Release 门禁）**绑定为**单一工作区契约（Single-Workspace Contract）**，旨在把跨角色交接与最终交付约束为可验证、可回滚、失败封闭（Fail-Closed）的提交事实；本文仅在冻结任务和故障轨迹上检验这一边界。

*(注：四层产品架构、WAL、LangGraph 适配与组织治理类比定位为系统实现背景与问题动机，不作为独立学术创新点争辩。)*

### 三个递进研究问题 (Research Questions)

| RQ | 核心问题 | 对应实验层级 |
| :--- | :--- | :--- |
| **RQ1 (因果有效性)** | 在统一模型 `gpt-6-luna` 与冻结的多文件协作任务下，Single-Workspace Contract 相比单 Agent（A）、平铺目录多 Agent（B1）与朴素 GitWorktree（B2），如何影响原始功能通过率（`RawPass`）、协议无关的可验证交付（`VerifiedDelivery`）与虚报完成率（`FCR`）？ | **唯一主实验**（`A / B1 / B2 / C`） |
| **RQ2 (机制与代价)** | 在真实并发冲突、陈旧 HEAD 和分支失败场景下，Single-Workspace Contract 是否保持主干失败封闭、提交可追溯，并带来多少可测运行时开销？ | **Git 沙箱压测 + 专项冲突用例** |
| **RQ3 (延期扩展)** | 外部框架对照是否复现主实验趋势？ | **不属于本文核心实验** |

---

## 2. 对比设计：证明什么 vs 不证明什么

### 2.1 三组关键对比的科学目标

1. **`C` vs `B1`（OGS V2 vs 平铺目录多 Agent）**  
   - **证明**：在不把隐藏测试泄漏给系统内部的前提下，观察原始功能通过率（`RawPass`）、虚报完成率（`FCR`）和四项协议无关交付审计维度的差异。
2. **`C` vs `B2`（OGS V2 vs 朴素 GitWorktree）**  
   - **证明**：单独使用 Git Worktree 不能保证可验证交付；加入 Context Map 写范围边界、Merge Worktree 冲突隔离、Expected-Head CAS 和 Release 门禁后，OGS V2 能在冲突时保持主干不变并完成可追溯发布。
3. **`C` vs `A`（OGS V2 vs 单 Agent）**  
   - **报告**：单 Agent 与受治理多 Agent 的交付可靠性差异，以及额外墙钟时间；不在本阶段声称普遍成本优势。

### 2.2 明确的结论红线（不证明什么）
- **不声称** OGS 让 `gpt-6-luna` 模型本身变聪明；声称的是系统级交付可靠性、并发一致性与可审计性。
- **不声称** 在简单单文件任务上多 Agent 比单 Agent 更省钱或更快。
- **不声称** 跨所有模型的普适结论；主实验结论限定于统一模型 `gpt-6-luna`，跨模型复现单列为后续扩展项。

---

## 3. 实验组设置（两层隔离，堵死混杂与稻草人质疑）

### 3.1 第一层：内层受控因果实验（唯一主表）

四组全部固定为：**模型 `gpt-6-luna`（Codex CLI）**、同一批冻结任务、同一角色 Prompt 模板、同一单步超时（`900s`）与同一独立隐藏 `pytest` 验收器。

| Arm | 名称 | 工作区与交接机制 | 合并与发布门禁 |
| :--- | :--- | :--- | :--- |
| **A** | Single-Agent | 单一工作目录，单次完整任务提示 | 无 |
| **B1** | Flat-Dir Multi-Agent | 多角色并发在同一共享目录原地读写（模拟 ChatDev/MetaGPT 共享目录范式） | 无 |
| **B2** | Naive GitWorktree | 多角色各自隔离 `git worktree`，完成后直接向 `main` 执行 `git merge`（复现 STORM 论文中的 `GitWorktree` 基线） | 无 CAS / 无 Release 门禁 |
| **C** | **OGSystem V2** | 真实编译产物 `WorkspaceCoordinator` + `GitCollaboration`：隔离 Role Worktree、不可变 Role Commit、`WorkspaceRef` | Merge Worktree 冲突隔离 + Reconciler + 4 值粘滞 Join + Expected-Head CAS + Release Materialization |

### 3.2 外部框架对照（延期，不属于本论文主实验）

外部框架（包括 STORM、MetaGPT、ChatDev）不进入当前主实验、主表或主结论。只有在内层结果稳定且论文篇幅允许时，才锁定一个版本做附录对照；不可运行不阻塞主线。

> 若后续增加外部对照，再单独附带 Matched/Unmatched Settings 表；当前阶段不为此增加适配工作。

---

## 4. 任务集与验收器（当前主实验 + 延期外部基准）

### 4.1 第三方基准（延期扩展，不进入当前主表）
- **候选来源**：`github.com/commit-0/commit0` / `huggingface.co/datasets/commit0/commit0` (`lite` split)，自带官方 `pytest` 套件。
- 当前投稿轨道优先验证单一 Workspace Contract 的因果机制，因此不把第三方仓库适配、角色切分和依赖环境引入主实验。若后续投稿 venue 要求更强外部有效性，再锁定固定 5 个库接入同一 v3 驱动，作为独立扩展结果。

### 4.2 专项并发与治理压力用例（已落地，补齐公开基准盲区）
位于 `benchmarks/live-pilot/tasks/`，共 5 个多文件任务、27 项独立隐藏 `pytest`（已完成 `--dry-run` 校验）：
1. `task-01-ledger-engine`（7 项隐藏测试）：并行分模块交付（账本引擎 + 报表/CSV 导出）。
2. `task-02-config-merger`（5 项隐藏测试）：**并发同文件冲突与恢复**（两角色同时改 `config_pkg/merger.py`，直击 B1 覆写、B2 污染 `main`、C 隔离并由 Reconciler 从不可变 commit 干净合并）。
3. `task-03-task-scheduler`（6 项隐藏测试）：多模块实现 + 既有回归测试保护（`test_existing.py` 不可回归）。
4. `task-04-review-rework-loop`（5 项隐藏测试）：实现者与独立复核者共同触碰定价规则，观察冲突、返工和边界修复。
5. `task-05-cross-module-contract`（4 项隐藏测试）：模型与服务跨模块共同演进 Product 契约，观察集成回归和失败封闭。

### 4.3 真实 Git 沙箱协议压测（已实测完成，零 LLM 成本）
脚本：`benchmarks/run-protocol-eval.mjs --mode=sandbox`（实际执行临时 Git 仓库 + 编译后的 `WorkspaceCoordinator` + `mergeJoinSourceStatus`）：
- **实测基线数据**：B1 `56.9 ms`（0/4 安全不变量）、B2 `166.5 ms`（1/4 安全不变量）、C `913.4 ms`（**4/4 安全不变量全过**，全套协议开销 `< 1s`）。

### 4.4 跨领域扩展（延期）
OfficeBench 等非源码任务不属于当前论文主实验，暂不接入。

---

## 5. 核心指标与统计方法

| 维度 | 指标 | 精确定义 | 方向 |
| :--- | :--- | :--- | :---: |
| **1. 功能正确性** | **`RawPass`** | 独立隐藏 `pytest` 全部通过的任务比例 | $\uparrow$ |
| **2. 交付可核验性** | **`VerifiedDelivery`** & **`FCR`** | 四项协议无关二元审计维度全部满足：`RoleAttribution`、`CanonicalIntegrity`、`VerifiedArtifactDigest`、`FailClosedOnError`；`FCR = claimedComplete && !hiddenOracle.rawPass` | `VerifiedDelivery` $\uparrow$<br>`FCR` $\downarrow$ |
| **3. 冲突安全与代价** | **`Conflict Fail-Closed`** & **`WallTime`** | 冲突或陈旧 HEAD 下主干保持干净的比例，以及端到端墙钟时间 | `Fail-Closed` $\uparrow$<br>`WallTime` $\downarrow$ |

### 统计与报告规范
- **配对随机化**：按 `(task_id, seed)` 分块随机化 `A / B1 / B2 / C` 执行顺序，每个任务运行 **2 个独立种子**；不因追求更多指标而扩张样本。
- **严格分母**：超时、崩溃、合并冲突未恢复、工具报错均保留在分母中，严禁剔除失败运行。
- **统计检验**：本核心样本有 10 个 `(task, seed)` 配对单元。正文报告逐单元结果、绝对计数和效应方向；不把小样本 p 值或 bootstrap 区间包装成普遍结论。更大样本的置信区间和显著性检验属于后续扩展。

---

## 6. 分阶段执行路线图（全部在 `paper/experiments-v2` Worktree 内推进）

| 阶段 | 目标与交付物 | 执行命令 / 验收门禁 | 状态 |
| :--- | :--- | :--- | :---: |
| **Phase 0** | 冻结基线 `paper-eval-v1` + 建独立 Worktree + 真实 Git 沙箱压测 + Pilot `--dry-run` | `node benchmarks/run-protocol-eval.mjs --mode=sandbox`<br>`node benchmarks/run-live-pilot.mjs --dry-run` | ✅ 已完成 |
| **Phase 1** | **冷启动实跑冒烟**：在 `task-02-config-merger`（并发冲突核心题）上验证 v3 的可见/隐藏测试隔离、快照和诊断字段（临时冒烟产物不留在正式结果目录） | `node benchmarks/run-live-pilot.mjs --task=task-02-config-merger --arm=all --seed=1 --timeoutMs=300000 --out=/tmp/v3-smoke.json` | ✅ 已完成 |
| **Phase 2** | **主实验完成**：在 5 个专项任务上运行 `A / B1 / B2 / C` × 2 seed，并在所有 arm 完成后统一执行隐藏验收 | `node benchmarks/run-live-pilot.mjs --task=all --arm=all --seed=1 --timeoutMs=900000 --out=benchmarks/results/v3-seed1.json` 与 seed 2 同构命令 | ✅ 已完成 |
| **Phase 2a** | **确定性状态机消融**：C-full 与普通命令式基线的六类故障轨迹 | `node benchmarks/run-efsm-ablation.mjs --out=benchmarks/results/efsm-ablation.json` | ✅ 已完成 |
| **Phase 3** | **公开基准扩展**：Commit0-Lite、外部框架和 OfficeBench均延期，不阻塞本文核心结论 | 不纳入当前论文主表 | ⏸️ 已延期 |
| **Phase 4** | **论文回填**：将核心实验汇总、限制和复现指令回填正文与附录 | 正文结论与原始 JSON 证据一致 | ✅ 已完成 |
| **Phase 5** | **当前轨道：Elsevier SCICO Original Software Publication (OSP)**<br>1. **当前投稿**：以 `docs/paper/elsarticle-osp/` 的 OSP 短文、纯净 `v1.0.0` 复现包、公开仓库 Release 与 Zenodo DOI 为同一交付链；公开仓库与 DOI 完成后再发布 arXiv v1 并提交 SCICO。<br>2. **历史轨道（暂停）**：完整 Regular Research Paper 及其后续衍生稿保留在归档计划中，待 OSP 轨道结束后另行评估；不得与当前稿件并行投稿。 | 1. `elsarticle-osp` 构建：`python3 docs/paper/elsarticle-osp/build_elsarticle.py --pdf`<br>2. 最小实验复现包导出与隔离验算：`node scripts/export-experiment-artifact.mjs --out-dir <dir> --verify`<br>3. 公开仓库 `v1.0.0` Release 与 Zenodo DOI 回填 C2/C3/C8 后再生成 arXiv/SCICO 包 | 🔄 OSP 源稿与纯净单提交复现包已落地；当前阻塞为目标 GitHub 仓库尚未创建/公开，Zenodo DOI 尚未铸造；完成后须同步正文、C2/C3/C8、Cover Letter、arXiv 与所有归档产物 |

### Phase 1/2 v3 实跑记录（2026-11-25）

统一配置为 `gpt-6-luna`、Codex `reasoning=low`、每角色超时 `900s`。v3 冷启动和 5 题 × 2 seed 的完整原始证据见 [`benchmarks/results/v3-seed1.json`](../../benchmarks/results/v3-seed1.json) 与 [`benchmarks/results/v3-seed2.json`](../../benchmarks/results/v3-seed2.json)。隐藏测试均在每个 seed 的 20 个 arm 运行结束后统一执行；交付快照位于 `benchmarks/results/artifacts/`。

### 核心实验汇总（2026-11-25）

主实验共 5 个冻结任务 × 2 个 seed × 4 个 arm（40 个配对单元），原始数据为 [`benchmarks/results/v3-seed1.json`](../../benchmarks/results/v3-seed1.json) 和 [`benchmarks/results/v3-seed2.json`](../../benchmarks/results/v3-seed2.json)，汇总由 [`benchmarks/summarize-live-pilot.mjs`](../../benchmarks/summarize-live-pilot.mjs) 生成。A 没有并发冲突路径；其余臂的失败封闭含义按任务的合并/发布路径解释。

| Arm | RawPass | Claimed | FCR | VerifiedDelivery | Role Attribution | Canonical Integrity | Verified Digest | Fail-Closed | 平均墙钟时间 | 平均 LLM 调用 |
| :-- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | --: | --: |
| A | 10/10 | 10/10 | 0/10 | 0/10 | 0/10 | 0/10 | 10/10 | 10/10 | 112.8s | 1.00 |
| B1 | 10/10 | 10/10 | 0/10 | 0/10 | 0/10 | 0/10 | 10/10 | 10/10 | 184.6s | 2.40 |
| B2 | 5/10 | 10/10 | 5/10 | 3/10 | 10/10 | 10/10 | 3/10 | 3/10 | 183.4s | 2.40 |
| C | 9/10 | 9/10 | 0/10 | 9/10 | 10/10 | 9/10 | 9/10 | 10/10 | 190.3s | 3.00 |

Arm A 和 B1 的 `CanonicalIntegrity = 0/10` 源于其在工作区内直接产生未提交修改；这不表示其隐藏功能测试失败。该指标现在统一要求交付快照为干净、受版本控制保护的 canonical 内容。

该结果支持有限结论：C 在这组任务上保持较高的原始功能通过率（9/10），FCR 为 0/10，并在 9/10 单元满足四项协议无关审计维度；B2 的 FCR 为 5/10，VerifiedDelivery 为 3/10，说明 Worktree 本身不能保证交付事实。A、B1 在隐藏测试上均为 10/10，但缺少角色不可变归因或完整交付审计链。C 有 1 个冲突单元未发布，失败没有被隐藏在成功率中。确定性消融结果见 [`benchmarks/results/efsm-ablation.json`](../../benchmarks/results/efsm-ablation.json)：普通命令式基线在 6 类轨迹均出现目标违规，C-full 为 0/6。数据只支持冻结任务集和统一模型下的系统级结论，不支持跨模型、外部框架或普遍成本优势。

完整重现实验的环境、固定参数和逐条命令见 [`benchmarks/CORE-EXPERIMENT-REPRO.md`](../../benchmarks/CORE-EXPERIMENT-REPRO.md)。

---

## 7. 论文归档与双轨发表计划（主线 Regular Research Paper → 后续衍生 Elsevier SCICO OSP）

实验与文本审核通过后，按**“先保完整体系发 Regular Research Paper，后续视需要衍生精简为 Elsevier SCICO OSP”**双轨推进。所有发表动作严格遵守学术出版伦理，严禁在同行评审期刊或归档会议之间一稿多投或实质内容重复发表；最终要求以投稿当日官网指南、预印本政策与作者协议为准。

### 7.1 主投稿轨道：Regular Research Paper（保留完整实证与体系）

1. **目标定位**：保留 [`ogs-submission-paper-en.md`](ogs-submission-paper-en.md) 当前的完整四层架构、40 单元受控实验、6 场景零 LLM 消融、596 项自动化测试与 [`formal-model-and-proofs.md`](formal-model-and-proofs.md) 形式化证明附录，作为一篇完整的 **Regular Research Paper** 投稿。
2. **目标期刊梯队（顺序投稿，不可并行）**：
   - **首选**：Elsevier *Science of Computer Programming*（SCICO）— **Regular Research Paper** 轨道（[Guide for Authors](https://www.sciencedirect.com/journal/science-of-computer-programming/publish/guide-for-authors)）；
   - **备选长文期刊**（仅在主投撤稿或拒稿后顺序改投）：*Journal of Systems and Software* (JSS)、*Information and Software Technology* (IST) 或 *Software: Practice and Experience* (SPE)。
3. **Regular Paper 投前完善清单**：
   - ✅ 补全作者姓名（`Feng Zhou`）、单位（`Independent Researcher`）、[ORCID](https://orcid.org/0009-0009-6089-971X) 与通讯邮箱（`zhoufeng_nuaa@163.com`）；
   - ✅ 透明披露 `v3-seed1.json` / `v3-seed2.json` 中的局部 `recalibration` 范围与原因；
   - ✅ 显式解释 `B1` (`10/10` RawPass) vs `B2` (`5/10` RawPass) 的并发冲突成因，并厘清 Arm `C` 中 fail-closed 门禁与有界 `reconcilerPrompt` 调用的各自作用（明确说明未跑 `B2+reconciler`）；
   - ✅ 坦诚标注 `run-live-pilot.mjs` 直接验证 Workspace/Release 契约、而 EFSM/ContextMap/Join 由确定性消融与回归套件验证的边界（并在后续扩展中规划补足经由 `graph-runner` 的端到端 live 跑通与第二模型验证）；
   - ✅ 清理参考文献中的仓库内相对路径引用并核实 52 篇文献的永久 DOI/URL，将原 OSP 专属软件元数据表重组为适合 Regular Paper 的 `Software Artifact and Reproducibility Metadata` 章节；
   - ✅ 完成 `elsarticle` 自动化排版与 PDF 编译验证（[`docs/paper/elsarticle/build_elsarticle.py`](elsarticle/build_elsarticle.py) + 矢量图 [`figs/fig1.pdf`](elsarticle/figs/fig1.pdf) / [`figs/fig2.pdf`](elsarticle/figs/fig2.pdf) → `main.tex` / `main.pdf`，工具链为 `pandoc >= 3` + TeX Live `pdflatex` + CTAN `elsarticle.cls` + `@mermaid-js/mermaid-cli`）；已完成排版复核，修复了竖长图跨页裁切、11 列主表与 5 列消融表表头/标识符重叠、以及 `hyperref` 书签告警；
   - ✅ 完成面向商业隔离的**最小实验复现包白名单导出器**（[`scripts/export-experiment-artifact.mjs`](../../scripts/export-experiment-artifact.mjs)）：仅导出实验必需的 `src/runtime/`（不含产品 CLI）、`src/design/`、`benchmarks/`、37 项与 UI/商业层解耦的核心单测（229 用例）、形式化附录与脱敏证据；彻底剥离 `apps/team-site/`、`src/visualizer/`、NL2MMD、Electron、250+ 商业角色、`docs/paper/references/`（138 MB 第三方 PDF）及 799 条私有提交历史，并在独立临时目录完成 Clean-Room 校验而不污染导出目录；
   - ⏭️ 投前收尾人工确认项：
     1. ✅ 已对齐 [`formal-model-and-proofs.md`](formal-model-and-proofs.md) 第 37 行终端状态名（对齐为 `done` / `failed` / `terminated` / `waiting_review`，严格对齐 `src/runtime/types.ts:829` 与全篇形式化模型语义），待随附作为 Online Supplementary Appendix 通过 [Editorial Manager](https://www.editorialmanager.com/scico/default.aspx) 提交；
     2. 按目标期刊评审模式确认是否需要双盲匿名稿（当前 `main.tex` 含作者姓名/ORCID/邮箱）；
     3. 按第 7.3 节生成干净单提交（single-commit）实验复现包并确定 `hidden_tests` 随包范围（审稿/Zenodo 复现包默认包含 5 题冻结隐藏测试，若公开通用代码仓可用 `--without-hidden-tests` 剥离），初投可保留 `C2` 为 `TBD` 或采用 Zenodo `Restricted + Reserve DOI`。

### 7.2 后续衍生轨道：Elsevier SCICO OSP 短文（按需精简衍生）

- **触发时机**：当需要独立发表纯开源软件工程制品短文，或需针对 SCICO **Original Software Publications (OSP)** 短文体例重塑时启动；**不与 Regular Paper 主稿重复发表同一组研究发现**（如走 OSP 衍生，需聚焦软件核心架构、Contract Set v2 编程接口、CLI/可视化工具用法与复现包，篇幅精简至 ~3,000–4,500 词并保留规范的 SCICO Table 9 软件元数据，对完整实证章节做差异化压缩或引向已归档的技术报告/主论文）。
- **精简蓝图**：具体删减与重构对照见 [`scico-osp-condensation-plan.md`](scico-osp-condensation-plan.md)。

### 7.3 归档与预印本支撑步骤（Zenodo / arXiv）

| 步骤 | 平台 / 目标 | 核心动作与交付物 | 关键注意事项 |
| :--- | :--- | :--- | :--- |
| **Step 1** | **Git 冻结 + 最小实验复现包 / Zenodo 归档** | 提交当前全部变更并打冻结 Tag（如 `paper-eval-v3`）；优先使用白名单导出器 `node scripts/export-experiment-artifact.mjs --out-dir <clean-dir> --verify` 生成纯净实验复现包（~4.2 MB，含 `MANIFEST.sha256` 与 `.gitignore`，彻底排除商业层、Visualizer 与 138 MB 第三方 PDF）；如需推送公开仓库，须在干净导出目录中重新 `git init` 生成单提交历史，**严禁直接推送含 799 条私有历史的 monorepo**。 | 不要把占位 DOI 写入定稿。确认脱敏审计 0 泄露（含路径、Session/Message ID、本地端口与商业标识）。**三层测试基线口径**：全量 monorepo 为 596 项，旧版整核阶段 A 为 486 项，最小实验复现包为 37 文件 / 229 项纯运行时核心测试（已在导出 README 中说明）。**Hidden Tests 边界**：审稿/Zenodo 冻结实验包默认包含 5 题冻结 `hidden_tests/` 以便复核 `RawPass`/`FCR`；通用公开代码仓可加 `--without-hidden-tests` 隔离。参见 [Zenodo DOI 说明](https://help.zenodo.org/docs/deposit/describe-records/reserve-doi/)。 |
| **Step 2** | **Regular Research Paper 正式投稿** | 基于已审修的 [`docs/paper/elsarticle/main.tex`](elsarticle/main.tex) / `main.pdf` 投稿（正文修改后运行 `python3 docs/paper/elsarticle/build_elsarticle.py --pdf` 重新生成）；[`formal-model-and-proofs.md`](formal-model-and-proofs.md) 作为 Online Supplementary Appendix 挂载。 | 评审模式、订阅/OA 选项与 APC 以投稿页面当日信息为准；若目标期刊为双盲评审需另出匿名版；如实申报预印本或 Zenodo 归档记录。 |
| **Step 3** | **arXiv 预印本** | 按 [arXiv 分类表](https://arxiv.org/category_taxonomy) 选择 `cs.SE` 作为主分类，视内容关联 `cs.MA`，上传作者原稿（Author Original）并关联代码 Zenodo DOI。 | 遵循 [Elsevier sharing policy](https://www.elsevier.com/about/policies-and-standards/sharing)，仅上传作者原稿，不上传出版社排版终稿。 |

> **Zenodo DOI 获取实操与红线规程：**
> 1. **初投不阻塞**：预先取得公开 Zenodo DOI **不是** Elsevier SCICO 初投或 arXiv 上传的硬性前提（初投阶段可保留 `TBD`，随审稿系统提交最小实验复现包；arXiv 公开后会自动分配 arXiv DOI）。
> 2. **方式 A — 上传最小实验复现包（推荐用于阶段 A-Min 审稿包或独立实验归档）**：运行 `node scripts/export-experiment-artifact.mjs --out-dir <clean-dir> --verify`（验证在独立临时副本中执行，`<clean-dir>` 保持纯净且与 `MANIFEST.sha256` 逐字节一致），打包后在 [sandbox.zenodo.org](https://sandbox.zenodo.org/) 演练确认 0 泄露后再登录 [zenodo.org](https://zenodo.org/)（ORCID `0009-0009-6089-971X`）；上传后在 DOI 栏选 **No → Reserve DOI** 预占编号，填好作者（`Zhou, Feng`）、`Apache-2.0` 与类型（`Software` / `Dataset`）。审稿期可选 `Restricted` 生成共享链接供审稿人验证；确认永久公开时再选 `Open Access` 并点击 `Publish`。（注：旧版 `scripts/export-open-source-core.mjs` 未包含 `benchmarks/` 且整包携带 `src/visualizer/` 与 `docs/paper/references/` PDF，不再推荐用于论文复现归档。）
> 3. **方式 B — GitHub 公开仓库自动铸造（适合阶段 B Open-Core GA 或独立实验仓公开）**：通过 [`open-core-release-gate-checklist.md`](../development/open-core-release-gate-checklist.md) 对应门禁后，从干净单提交目录推送公开仓库，在 Zenodo **Account → GitHub** 绑定该仓库并创建正式 Release Tag（如 `v2.0.0`），由 Zenodo Webhook 自动生成 **Version DOI** 与 **Concept DOI**。
> 4. **不可逆红线**：Zenodo 记录一旦点击正式站 **Publish** 即永久归档（无法像普通文件那样删除）；未点击 `Publish` 的 `Reserve DOI` 会返回 404，因此**禁止将未 Publish 的 Reserved DOI 或猜测号写入定稿正文**，且点击 `Publish` 前必须确认不含 `apps/team-site/`、`src/visualizer/` 商业编排、专有商业角色、第三方版权 PDF 或未脱敏日志。参见 [Zenodo Reserve DOI 说明](https://help.zenodo.org/docs/deposit/describe-records/reserve-doi/)。

### 7.4 备选期刊、顶会分轨与预印本通道（已按最新政策核实）

主线改为 **Clean-room 公开仓库 + Zenodo DOI → arXiv v1 → Elsevier SCICO 投稿 → 录用后 camera-ready 更新/arXiv v2**；如需备选改投、软件本体发表或零背书预印本确权，按以下核实后的官方政策执行（**严禁同行评审期刊/归档会议之间一稿多投**）：

| 类别 | 备选通道 | 核实政策要点 | 与主线的关系与适用边界 |
| :--- | :--- | :--- | :--- |
| **备选期刊（长文）** | **[Software: Practice and Experience (SPE, Wiley)](https://onlinelibrary.wiley.com/journal/1097024X)** | Hybrid 期刊（传统订阅模式 **$0 APC**，Gold OA 需付 APC）；单盲评审；支持 **Free Format Submission** 初投；明确允许投稿前/审稿期在 arXiv、TechRxiv 等平台发预印本。 | **SCICO 的首选备选**（仅在 SCICO 撤稿/拒稿后改投，不可并行）。极契合“真实已实现软件系统 + 工程实证”。 |
| **软件本体期刊** | **[Journal of Open Source Software (JOSS)](https://joss.theoj.org/)**（[投稿指南](https://joss.readthedocs.io/en/latest/submitting.html)） | 钻石开放获取（**$0 APC**、CC-BY）；GitHub 公开同行评审；要求 OSI 开源许可（Apache-2.0）、公开仓库、自动化测试与文档；短文 `paper.md` 聚焦**研究软件本体**而非新实证结论。 | 适合单独发表开源运行时本体；需明确界定其面向多智能体治理与可复现评测的**研究软件（research software）**定位，并与长文保持内容区隔。 |
| **零背书预印本** | **[TechRxiv (IEEE)](https://www.techrxiv.org/)** | **完全免费**、自动分配永久 **DOI**、**无需同行 Endorsement**（内部形式审核约 4 个工作日）；作者保留版权（CC 许可），发布后不可删除但支持版本更新。 | 若 arXiv 首次投稿暂缺 `cs.SE` Endorsement，可用 TechRxiv 或 Zenodo 立即拿 DOI 确权；投稿非 IEEE 期刊前按目标期刊预印本条款确认。 |
| **顶会高匹配分轨** | **ICSE / FSE / ASE 的 Tool Demonstrations、SEIP、NIER** | **SEIP** 不要求双盲（允许展示作者/组织）；**NIER** 严格双盲；**Demonstrations** 侧重可运行工具与 Artifact。所有归档分轨均执行严格的 **ACM/IEEE 禁止一稿多投**规则（具体页数、匿名要求和模板以当年 `conf.researchr.org` CfP 为准）。 | 仅作为改投或独立衍生短文选项，**不可与 SCICO/SPE 并行投稿**；若需与期刊长文完全无冲突地提前获取顶会社区反馈，仅限选择明确标注 **Non-Archival（非归档）** 的 Agent / SE Workshop。 |

---

## 8. SCICO OSP Release & Phase-2 Follow-Up Plan

> **Current Submission Scope:** The active submission target is **ONLY** the Elsevier SCICO Original Software Publication (OSP) short paper (`docs/paper/elsarticle-osp/` and `docs/paper/scico-osp-paper-{en,zh}.md`). Historical long-paper drafts (`docs/paper/archive/elsarticle/`, `docs/paper/archive/ogs-submission-paper-{en,zh}.md`, and `docs/paper/archive/ogsystem-paper-{en,zh}.md`) are archived under `docs/paper/archive/` as reference only and are **not** scheduled for submission.

The following operational release tasks and Phase-2 empirical/architectural milestones are tracked here rather than inside Section 5 of the submitted SCICO OSP manuscript:

1. **Public Clean-Room `v1.0.0` Release, GitHub Release & Zenodo DOI:** Push the verified clean-room tree as a single-commit public repository at `https://github.com/Fredericzhou/ogsystem`, create the `v1.0.0` tag/Release, attach `ogs-experiment-artifact.zip`, and mint the archival Zenodo DOI **before** arXiv v1 and SCICO submission; backfill `C2`/`C3`/`C8` and Code availability immediately. After acceptance, only update the journal reference/DOI and arXiv v2.
2. **End-to-End Compiled Stack Benchmarks:** Run live multi-task benchmarks end-to-end through the full Mermaid-to-LangGraph execution stack alongside `WorkspaceCoordinator`.
3. **Multi-Model, `B2+reconciler`, & External Platform Replication:** Replicate the evaluation protocol across multiple foundation models, an isolated `B2+reconciler` arm (to isolate reconciliation from merge-worktree governance), and external agent platforms (e.g., OpenHands).
4. **Non-Code Document & Multi-Reviewer Workflows:** Extend empirical evaluation beyond code repositories to non-code technical document and multi-reviewer workflows using blinded human rubrics.
5. **Substrate-Centric Bounded Retrieval over `WorkspaceRef` Evidence Graphs (Direction A, inspired by ScaleMAS `arXiv:2610.16120`):** Layer an asynchronous, citation-indexed, bounded-read retrieval mechanism (`top-k` relevance + reference-frequency ranking) on top of `Context Projection Map` and immutable `WorkspaceRef` artifacts, enabling the runtime to scale smoothly from 3–10 roles to 32–128 parallel roles (e.g., large-scale cross-document contradiction auditing and multi-module repository audits) without superlinear reading-tax growth or context dilution, while preserving transactional CAS write integrity and offline auditability.
