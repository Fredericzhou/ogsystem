# OGSystem 论文投稿专区 (SCICO OSP Publications Hub)

> **当前唯一投稿主线 / Active Submission Target:**
> 本目录仅保留 **Elsevier *Science of Computer Programming* Original Software Publication (SCICO OSP)** 开源软件短文的现行投稿资产、配套形式化证明附录与发布路线图。
> 所有历史长文草稿、早期工程实践稿、调研报告与第三方文献 PDF 均已归档至 [`archive/`](archive/README.md)（**仅作内部参考，严禁直接投稿**）。

---

## 现行投稿文件索引 (Active SCICO OSP Files)

| 文件 / 目录 | 类型与定位 | 用途说明 |
| :--- | :--- | :--- |
| **[`elsarticle-osp/`](elsarticle-osp/README.md)** | **SCICO OSP LaTeX 正式投稿包** | 面向 Elsevier *Science of Computer Programming* 的独立 `elsarticle` 工程（模块化原生矢量 TikZ 图 `figures/`、三线表 `tables/`、`main.tex`、`main.pdf`、`highlights.txt` 与 8 文件纯净投稿包 `scico-osp-submission.zip`）。 |
| **[`scico-osp-paper-en.md`](scico-osp-paper-en.md)** | **SCICO OSP 英文主稿 (Markdown)** | 与 `elsarticle-osp/main.tex` 对齐的英文开源软件短文主稿（四层架构、运行时模块与失败关闭保证、可运行工作流示例、三层验证汇总、18 篇核心文献与 C1–C9 软件元数据）。 |
| **[`scico-osp-paper-zh.md`](scico-osp-paper-zh.md)** | **SCICO OSP 中文对照稿 (Markdown)** | 与 `scico-osp-paper-en.md` 严格 1:1 对应的中文完整译稿（同步四层架构、表格、Mermaid 图、示例、文献与 C1–C9 元数据）。 |
| **[`formal-model-and-proofs.md`](formal-model-and-proofs.md)** | **协议规约与设计级不变量论证** | 论文直接引用并随纯净实验复现包（`scripts/export-experiment-artifact.mjs`）导出的协议规约与设计级不变量论证（EFSM 代数、Context Projection Map 封闭性、四值 Join 粘滞失败单调性、Expected-Head CAS 无覆盖一致性与有界循环终止性）。 |
| **[`paper-experiment-master-plan.md`](paper-experiment-master-plan.md)** | **实验复现、发布门禁与 Phase 2 路线图** | 记录双后端 80 单元受控对照实验（DeepSeek Harness ACP 与 Codex CLI 各 40 单元）、6 项确定性消融、纯净复现包验收、SCICO OSP 投稿与后续 Zenodo DOI / 公开仓发布操作规程。 |

### 历史与非投稿归档 (Historical Archive — Do Not Submit)

| 目录 | 说明 |
| :--- | :--- |
| **[`archive/`](archive/README.md)** | 已归档的历史常规研究长文稿（`ogs-submission-paper-{en,zh}.md`、`ogsystem-paper-{en,zh}.md`、旧 `elsarticle/` 构建工程）、已完成精简蓝图（`scico-osp-condensation-plan.md`）、延期/早期实验设计、多智能体范式调研、文献追踪表及第三方 PDF 缓存（`references/`）。仅作溯源参考，不参与当前投稿，且被纯净复现包完全排除。 |

### 关联实验与复现入口 (Benchmarks & Clean-Room Artifact)

| 路径 | 说明 |
| :--- | :--- |
| **[`../../benchmarks/results/deepseek-dsh-acp/README.md`](../../benchmarks/results/deepseek-dsh-acp/README.md)** | DeepSeek Harness ACP 40 单元受控实验复现说明与结果汇总。 |
| **[`../../benchmarks/CORE-EXPERIMENT-REPRO.md`](../../benchmarks/CORE-EXPERIMENT-REPRO.md)** | Codex CLI 40 单元受控实验复现说明（固定模型、任务、执行顺序 seed、命令、原始 JSON 与汇总脚本）。 |
| **[`../../benchmarks/run-efsm-ablation.mjs`](../../benchmarks/run-efsm-ablation.mjs)** | 零 LLM 成本确定性状态机消融脚本（TOCTOU、崩溃重放、粘滞 Join、非法引用、LoopBudget 与摘要校验失败轨迹）。 |
| **[`../../scripts/export-experiment-artifact.mjs`](../../scripts/export-experiment-artifact.mjs)** | 面向审稿与开源发布的白名单最小实验复现包导出与隔离验算脚本（`dist/experiment-artifact` + `MANIFEST.sha256`）。 |

---

## 常用构建与复现命令 (Build & Verification Commands)

### 1. 编译 SCICO OSP LaTeX PDF (`elsarticle-osp/`)
通过根目录 npm script 或在 `docs/paper/elsarticle-osp/` 下执行三遍 `pdflatex`：
```bash
pnpm run paper:build-pdf
```
（详见 [`elsarticle-osp/README.md`](elsarticle-osp/README.md)，含零 Type 3 字体与零警告校验说明。）

### 2. 导出并隔离验算纯净实验复现包（推荐用于审稿与开源发布）
彻底剥离商业/前端层与历史归档，仅保留核心运行时、示例、基准套件、234 项独立运行时单测（39 个测试文件）与 `docs/paper/formal-model-and-proofs.md`：
```bash
node scripts/export-experiment-artifact.mjs --out-dir dist/experiment-artifact --verify
# 若对外公开通用代码仓需剥离 5 题冻结 hidden_tests，追加 --without-hidden-tests
```
或在纯净导出包内直接执行一键离线全量核验（零 LLM 调用）：
```bash
pnpm run verify:all
```

### 3. 仓库内离线复核已记录证据（< 5 秒，零 LLM 调用）
```bash
pnpm run reproduce:paper-evidence
```

---

## 分层开源边界与投稿操作要点 (Open-Core Boundary & Submission Checklist)

为兼顾学术可复现性与商业工程隔离，本项目采用 **Open-Core 分层边界**（全部发布门禁见 [`docs/development/open-core-release-gate-checklist.md`](../development/open-core-release-gate-checklist.md)）：

- **公开开源核心（Apache-2.0，`dist/experiment-artifact` 白名单范围）**：核心状态机与工作区事务运行时（`src/runtime/`、`src/design/`、`schemas/`）、协议规约与设计级不变量论证（`docs/paper/formal-model-and-proofs.md`）、3 个业务场景静态校验示例（`examples/`）、零 LLM 模拟流水线与基准/消融套件（`benchmarks/`）以及 `39` 个独立运行时测试文件（`234` 项用例）。
- **私有商业与内部资产（不进入公开复现包）**：Team Site 协同工作台（`apps/team-site/`）、Studio/Visualizer 图形界面（`src/visualizer/`）、商业导入角色包（`og-roles/roles/imported.*`）、Electron 宿主以及 `docs/paper/archive/` 下的历史文档与第三方 PDF。
- **独立研究者投稿信息**：作者 `Feng Zhou (Independent Researcher)`，ORCID `0009-0009-6089-971X`；提交 Elsevier Editorial Manager 时使用 `elsarticle-osp/scico-osp-submission.zip` 与 `elsarticle-osp/highlights.txt`；**先公开 clean-room `v1.0.0` 仓库并铸造 Zenodo DOI、回填 C2/C3，再发布 arXiv、投 SCICO**（详见 [`paper-experiment-master-plan.md`](paper-experiment-master-plan.md)）。

---

## 关联研发与语义规范文档
* [OGSystem v2 宪法与硬规则](../development/ogsystem-constitution-v2.md)
* [V2 Workspace 合同](../development/v2-workspace-contracts.md)
* [V2 Workspace 共享协作设计与验收](../development/v2-workspace-collaboration-design-and-acceptance.md)
* [Open-Core 发布门禁清单](../development/open-core-release-gate-checklist.md)
* [扩展状态机与社会化协作形式化模型](../development/extended-state-machine-and-dag-bilingual.md)
* [主流多智能体框架对比分析](../development/framework-comparison.md)
