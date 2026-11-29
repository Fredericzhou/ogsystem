# Elsevier SCICO (Regular Research Paper & OSP 衍生) 专属写作指南

- **目标刊物**：Elsevier *Science of Computer Programming* (SCICO) — 主线 **Regular Research Paper**（后续可按 [scico-osp-condensation-plan.md](../../docs/paper/scico-osp-condensation-plan.md) 衍生 OSP 短文）
- **适用领域**：多智能体协作、软件工程运行时治理、事务性工作区契约与形式化验证
- **生成依据**：基于 `ogs-scico-2026` 全文拆解及 4 篇 2024–2026 MAS 前沿基准（`executable-fsm`、`auditable-agents`、`storm`、`tracedev`）的四层分析与语料库量化特征提炼

---

## 1. 适用范围与基准样本

| 论文/基准 | 刊会/年份 | 赛道/类型 | 核心借鉴价值 |
|:---|:---|:---|:---|
| **OGS (本稿)** | SCICO 2026 (拟投) | Regular Research Paper（兼兼容软件元数据表） | 单工作区事务契约、40单元受控实验、零LLM消融、防守型归属矩阵 |
| **Executable-FSM** | arXiv 2026 | 控制流 FSM | 形式化状态机转移与错误恢复的理论描述 |
| **Auditable Agents** | arXiv 2026 | 审计与证据追踪 | 运行时执行日志不可变性与数字签名的审计规范 |
| **STORM** | arXiv 2026 | 工作区并发冲突 | 裸分支隔离在多智能体合并时的失败模式诊断 |
| **TraceDev** | arXiv 2026 | 执行轨迹重放 | 确定性状态重放与回放验证协议 |

---

## 2. 分章节写作执行指南

### 2.1 Title & Abstract（标题与摘要）
- **标题范式**：`[系统简写]: A [核心技术特征] [系统定位] for [应用目标/价值]`
  - *范例*：`OGS: A Transactional Single-Workspace Contract for Verifiable Multi-Role AI Delivery`
- **摘要四段式**：
  1. **痛点与分歧**（~75 词）：指出任务并非败于单步推理，而是败于并发冲突与自然语言虚假汇报（FCR）。
  2. **系统架构与核心机制**（~130 词）：概括四层责任体系、隔离工作区与发布四阶段状态机。
  3. **量化实验结论**（~130 词）：给出受控实验假阳性消除对比（FCR 5/10 $\rightarrow$ 0/10）及确定性消融结果（0/6 违例）。
  4. **关键词**（~20 词）：包含系统治理、FSM、Git 工作区与经验软件工程术语。

### 2.2 Section 1: Introduction（引言）
- **段落推进结构（建议 10~13 段）**：
  - `P1`：问题场景与多智能体协作的多重边界（职责、权限、物理工作区）。
  - `P2~P4`：**理论类比与根本分歧**：引入经典分布式计算（MapReduce/Spark）作类比，但指出计算节点存在本质分歧（确定性转换 vs 概率探索；闭合崩溃故障 vs 认知幻觉自强化），推导出“外部机器可验证物理事实是唯一信任锚点”。
  - `P5~P6`：**文献鸿沟与系统解法**：指出近期文献割裂为“控制流 FSM”与“工作区审计”两个断层，引出本文集成契约方案。
  - `P7~P8`：**范围限定与管理学透镜**：明确协议通用性 vs 本文软件工程评测范围，引入 NIST AI RMF 治理映射。
  - `P9~P11`：**三大有限系统贡献**（分层治理、Fail-Closed协议、因果实证基准）。
  - `P12`：**Table 1 RQ 矩阵**（以 2 列表格形式列出 RQ1 交付事实、RQ2 状态机消融、RQ3 开销边界）。
  - `P13`：归属与受控声明。

### 2.3 Section 2: Related Work & Attribution（相关工作与归属，建议占 20%~26% 篇幅）
- **核心原则：防守第一，主动切分**。
  - 设立专门小节（2.1）回顾工作流模式（van der Aalst）、Saga 事务与 Durable Functions，声明不争夺基础理论发明。
  - 设立横向对比小节（2.2）综述 AutoGen/MetaGPT/OpenHands 等，并深入探讨 MapReduce 拓扑调度的异同。
  - 设立 Table 3（同行差异化矩阵）与 Table 4（组件归属表），直观展示与 2024–2026 前沿的边界。

### 2.4 Section 4: Architecture & Protocol（架构与契约协议，建议 18%~20% 篇幅）
- **四层解耦（4.1）**：Business（责任席位）$\rightarrow$ Technical Binding（工具最小特权）$\rightarrow$ Execution（Git隔离）$\rightarrow$ Evidence（不可变证据与发布物化）。配合 Mermaid 流程图。
- **状态对象规约（4.3）**：以 Table 5 结构化列出各状态对象、字段与作用域（WorkspaceRef, RoleRef, RunRef）。
- **粘滞 Join 与发布物化（4.4）**：形式化定义四值粘滞状态（`pending`, `arrived`, `skipped`, `failed`），并用 Mermaid 状态机图展示 `prepared -> materialized -> ref_updated -> published` 的线性推进与 Fail-Closed 转向。

### 2.5 Section 6: Empirical Evaluation（实证评估，建议占 18%~24% 篇幅）
- **双轨实证结构**：
  1. **40 单元受控实验（6.1）**：设置 A（单Agent）、B1（无版本并发）、B2（裸Worktree）、C（OGS契约）四臂，通过隐藏 pytest oracle 测定 RawPass、FCR 与 VerifiedDelivery，重点剖析 B2 vs C 的因果机制。
  2. **零 LLM 确定性状态机消融（6.2）**：用 Table 7 列出 6 种并发与恢复故障（TOCTOU、重放、粘滞失败、非法引用、循环耗尽、摘要篡改），证明代码级状态机 0/6 违例。
  3. **工程健壮性（6.3）**：汇报 596 项自动化测试通过与适配器集成。

### 2.6 Section 7 & 8: Discussion & Threats to Validity（讨论与效度威胁）
- **Table 8 系统集成定位**：再次向审稿人清晰界定“已确立基础”与“OGS 系统集成贡献”。
- **五维效度反思**：逐段讨论构念效度、内部效度、外部效度、可靠性与对比效度，保持学术坦诚。

### 2.7 Software Artifact and Reproducibility Metadata（软件工件与可复现元数据表）
- **在 Regular Research Paper 中**：建议作为文末 `Software Artifact and Reproducibility Metadata` 汇总表，增强工件可评估性并保持与 Elsevier SCICO 软件元数据规范兼容；
- **如后续衍生为 SCICO OSP 短文**：必须以 `Required Software Metadata` 规范形式保留 C1–C9 全表（见 [scico-osp-condensation-plan.md](../../docs/paper/scico-osp-condensation-plan.md)）：
```markdown
| Nr. | Code metadata description | Value |
|:--- |:--- |:--- |
| C1 | Current code version | v2.0.0 |
| C2 | Permanent link to code/repository used of this code version | https://github.com/ogsystem/ogsystem (or Zenodo DOI) |
| C3 | Permanent link to Reproducible Capsule | N/A (local execution environment) |
| C4 | Legal Code License | Apache License 2.0 |
| C5 | Code versioning system used | Git (with Git LFS support) |
| C6 | Software code languages, tools, and services used | TypeScript, Node.js (v20+), pnpm, Git, Git LFS |
| C7 | Compilation requirements, operating environments & dependencies | Node.js >= 20.0, pnpm >= 9.0 (developed/tested with 10.33.2), Git >= 2.34; macOS / Linux / Windows |
| C8 | If available, link to developer documentation/manual | Developer contract spec & CORE-EXPERIMENT-REPRO.md in replication artifact |
| C9 | Support email for questions | [Corresponding author email] |
```

---

## 3. 语言与修辞风格要求（对齐语料库特征）

1. **客观系统主格主导**：减少 "we show", "our approach"，优先使用系统与协议名称作主语（如 "OGS decouples...", "Compilation enforces...", "Evidence records..."）。
2. **控制长短句变奏**：平均句长保持在 24~26 词，短句（<15 词）占比 ~20%，超长句（>40 词）占比 ~15%。
3. **平衡谦抑语（Hedges）与强调语（Boosters）**：
   - 避免无限定的绝对化动词（如 "eliminates", "proves", "guarantees"）；
   - 在实验结论中添加语境限定词（如 "in our evaluated benchmarks", "across our matched controlled tasks"）。
