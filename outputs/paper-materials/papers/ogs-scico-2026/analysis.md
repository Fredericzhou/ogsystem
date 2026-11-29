# OGS (SCICO Regular Research Paper 2026) 论文深度拆解与写作分析报告

- **论文标题**：OGS: A Transactional Single-Workspace Contract for Verifiable Multi-Role AI Delivery
- **目标期刊**：Elsevier *Science of Computer Programming* (SCICO) — **Regular Research Paper** 主稿（兼保留后续按 [scico-osp-condensation-plan.md](../../../../docs/paper/scico-osp-condensation-plan.md) 衍生 OSP 短文之规划）
- **分析工具**：`paper-deconstruction` 技能体系（含 `library.py` 严格度量与 `linguistics.py` 语料库计量）
- **入库编号**：`ogs-scico-2026`
- **解析状态**：完整四层拆解完成 (`source.coverage: complete`, 0 Errors, 0 Warnings)

---

## 1. 结构层（Structure）：章节骨架、篇幅配比与图文配置

### 1.1 篇幅与段落统计总览

依据 `library.py measure` 执行的标准计量口径（正文排除摘要、参考文献列表与软件元数据/声明表格）：

- **正文总词数**：7,622 词（word_units）
- **正文总段落数**：83 段
- **全文总词数**（`wc -w`）：9,835 词（`word_units` 合计 10,090）
- **独立部分**：Abstract（408 词 / 4 段）、References（1,621 词 / 52 篇引文）、Software Artifact and Reproducibility Metadata 表（178 词）、Declarations（229 词）

| 章节编号 | 章节名称 | 段落数 | 正文词数 | 正文篇幅比例 | 图表与核心资产配置 | 边界与计量说明 |
|:---|:---|---:|---:|---:|:---|:---|
| `sec-1` | 1. Introduction | 13 | 1,219 | 16.0% | Table 1 (RQ 矩阵) | 已核对；含理论类比、RQ与贡献声明 |
| `sec-2` | 2. Related Work and Attribution | 16 | 1,760 | 23.1% | Table 2 (治理映射), Table 3 (同行差异), Table 4 (组件归属) | 已核对；父节下设 5 个子节 (2.1~2.5) |
| `sec-3` | 3. Study Method and System Scope | 3 | 254 | 3.3% | 核心工件与实证分层边界 | 已核对；方法学与系统边界限定 |
| `sec-4` | 4. Architecture | 21 | 1,328 | 17.4% | Figure 1 (四层架构), Table 5 (状态对象), Figure 2 (四阶段发布状态机) | 已核对；父节下设 4 个子节 (4.1~4.4) |
| `sec-5` | 5. Engineering Implementation | 3 | 169 | 2.2% | TypeScript/Node.js 实现与 WAL 日志 | 已核对；工程实现细节与 v2 契约排他性 |
| `sec-6` | 6. Empirical Evaluation and Engineering Evidence | 14 | 1,761 | 23.1% | Table 6 (40单元受控实验), Table 7 (零LLM确定性消融) | 已核对；含 `recalibration` 披露与 `B1`/`B2`/`C` 因果拆解 |
| `sec-7` | 7. Discussion: Scope of Contribution and Attribution | 5 | 409 | 5.4% | Table 8 (系统集成贡献与基础对照) | 已核对；创新边界与外部平台对比声明 |
| `sec-8` | 8. Threats to Validity and Limitations | 5 | 476 | 6.2% | 构念/内部（四项边界）/外部/可靠性/对比效度 | 已核对；五维效度威胁与机制边界坦诚反思 |
| `sec-9` | 9. Conclusion and Future Work | 3 | 246 | 3.2% | 四项未来扩展方向路线图 | 已核对；成果收敛与后续演进 |
| **合计** | **正文核心九章** | **83** | **7,622** | **100.0%** | **9 张表格 + 2 幅 Mermaid 架构/状态机图** | **完整通过 schema 校验** |

### 1.2 篇幅分配的结构特征与启发

1. **“实证与消融（23.1%）+ 防御性背景切分（23.1%）”与“架构协议（17.4%）”形成稳健三角**：
   - 相比一般的原型系统短文，本文在 **Related Work and Attribution（23.1%）** 与 **Empirical Evaluation（23.1%）** 上分配了同等级别的主体篇幅：一方面通过 2.1–2.5 节（含 Table 3 同行差异化矩阵与 Table 4 组件归属表）将 LTS、Git Worktree、LangGraph 清晰归属于成熟基石，化解“重复造轮子”质疑；另一方面在 6.1–6.3 节完整呈现了 `recalibration` 披露、`B1`/`B2`/`C` 因果拆解、6 场景零 LLM 确定性消融及 596 项测试基线，完全符合 **Regular Research Paper** 的深度实证体量。
2. **“架构与协议（Sec 4: 17.4%）”聚焦核心不变量**：
   - 架构节不仅给出四层解耦，更细化至形式化转移模型、四值粘滞 Join 与 Expected-Head CAS 锁，并与外部在线附录 `formal-model-and-proofs.md` 形成论证闭环。
3. **精炼克制的方法学与实现节（Sec 3: 3.3%, Sec 5: 2.2%）**：
   - 未在代码细节上冗长展开，只保留核心工程边界（TypeScript、Node.js、WAL 日志、`run-live-pilot.mjs` vs `run-efsm-ablation.mjs` 分工与 v2 契约排他性），将审稿人注意力集中于契约协议与因果实证。

---

## 2. 逻辑层（Logic）：论证推进、功能拓扑与删除损失

### 2.1 全文核心论证线与 RQ 闭环

全文遵循严格的**“物理事实锚定”**因果论证链条：

```mermaid
graph TD
  A["【现实痛点】<br>多智能体协作中，LLM 自评审无法自洽，<br>流利的自然语言汇报隐藏大量伪完成假阳性 (FCR)"] --> B["【本质分歧】<br>传统数据算子是确定性崩溃恢复，<br>而 LLM 节点具有认知性幻觉倾向，外部机器物理事实是唯一可信锚点"]
  B --> C["【文献鸿沟】<br>控制流 FSM 仅约束轮次而脱离工作区文件突变；<br>工作区审计研究仅诊断失败而缺乏可执行约束"]
  C --> D["【系统解法：OGS 四层契约】<br>单一工作区 + 角色物理隔离 + 4值粘滞Join + CAS Expected-Head锁 + 四阶段物化"]
  D --> E["【实证闭环 RQ1 & RQ3】<br>40单元受控实验：裸 Worktree (B2) 出现 5/10 FCR，<br>OGS (C) 彻底消除 FCR (0/10) 并达到 9/10 交付成功率"]
  D --> F["【机理消融 RQ2】<br>零 LLM 确定性消融：无保护路径 6/6 违例，<br>OGS 契约保护 0/6 违例，168.3ms 完成验证"]
  E & F --> G["【结论与归属】<br>不争夺底层分布式原语发明，<br>明确贡献为：将控制面编排与事务性工作区状态合流的可执行契约"]
```

### 2.2 核心段落功能与删除损失典型分析

- **`sec-1-p02` & `sec-1-p03`（引言核心理论分歧段）**：
  - **主功能**：提出分布式计算系统与多智能体协作的本质分歧（确定性转换 vs 概率探索；闭合崩溃故障 vs 认知幻觉自强化）。
  - **删除损失**：若删除此段，论文将退化为普通的“工具包装”描述，失去将多智能体协作纳入严肃计算机系统与数据契约演进脉络的理论深度，无法在学理层面反驳“为什么只靠 Agent 之间自然语言辩论不行”。
- **`sec-2-5-p02`（同行差异化矩阵段 / Table 3）**：
  - **主功能**：将 2024–2026 最新前沿划分为“控制流 FSM 框架”与“工作区审计研究”，指出两者之间的脱节断层。
  - **删除损失**：若删除该段及 Table 3，审稿人会立即提出针对 StateFlow、STORM、TraceDev 等工作的相关性质疑，作者将失去最重要的差异化辩护武器。
- **`sec-6-1-p08`（受控实验因果解读段）**：
  - **主功能**：深度解读 `B2`（裸 Worktree）与 `C`（OGS 契约 Worktree）的因果对比：揭示物理目录隔离无法阻止跨工作区脏读与虚假交付（FCR 5/10），唯有结合事务契约才能将 FCR 降为 0/10。
  - **删除损失**：失去回答 RQ1 的直接因果证据，使实验数据沦为简单数字对比，无法提炼出“物理隔离不等于契约隔离”的系统洞见。

---

## 3. 语言层（Language）：语料库语言学量化画像与功能句式

### 3.1 语料库计量定量画像（对比 4 篇 2024–2026 前沿 MAS 论文）

利用 `scripts/linguistics.py` 对当前 Regular Research Paper 定稿（fallback 口径：6,551 词，241 句）与 4 篇同领域前沿基线（`executable-fsm`、`auditable-agents`、`storm`、`tracedev`，合计 28,138 词）进行对比：

| 计量指标 | 本文实测值 | 基线均值 (Mean) | 基线 IQR [P25..P75] | 偏离度 (Z-Score) | 语料库语言学特征诊断 |
|:---|---:|---:|:---:|---:|:---|
| **平均句长 (sent_len_mean)** | 27.14 词 | 25.10 词 | [20.77 .. 26.15] | **+0.28** | **健康稳健**；因补入了精细机制边界说明略增，仍在常规顶会区间 |
| **句长变异系数 (sent_len_cv)** | 0.838 | 0.767 | [0.723 .. 0.784] | **+1.09** | 长短句节奏变化丰富，兼具紧凑定义与复杂因果拆解 |
| **极长句占比 (long40_sent_pct)** | 17.01% | 14.18% | [5.88 .. 15.91] | **+0.23** | 超 40 词长句比例与基准线接近 |
| **段首词形碰撞 (para_open_collisions)** | 0 次 | 0 次 | [0.00 .. 0.00] | **0.00** | 相邻段落开头句式无机械重复，行文流畅 |
| **Hyland 强调语 (boosters_per_1k)** | 3.66 /k | 2.86 /k | [2.41 .. 3.29] | **+0.97** | 强调性词汇处于合理区间（较此前 3.85/k 略有收敛） |
| **Hyland 谦抑语 (hedges_per_1k)** | 1.07 /k | 4.82 /k | [4.02 .. 5.56] | **-2.23 (!)** | 典型谦抑词密度仍**显著低于同行**（虽已加语境限定从句，但词典级 hedges 仍少） |
| **谦抑/强调比 (hedge_booster_ratio)** | 0.29 | 1.80 | [1.50 .. 2.06] | **-2.07 (!)** | 同行约 1.80 倍谦抑词，本文主靠边界条款而非模态词表达克制 |
| **第一人称指称 (self_mentions_per_1k)** | 1.68 /k | 6.70 /k | [5.63 .. 7.77] | **-4.39 (!)** | 极少使用 "we", "our"；大量采用客观系统主格 |
| **显式转折标记 (transitions_per_1k)** | 2.75 /k | 3.74 /k | [3.32 .. 4.06] | **-1.97 (!)** | 较少依赖传统路标连接词，偏重结构编号推进 |

> [!TIP] **语言学润色建议**
> 1. **适当使用模态谦抑词（Hedges）**：虽然当前文稿已通过“within our evaluated benchmarks / rather than claiming...”等长从句限定了结论边界，但 Hyland 词典层面的谦抑词（如 *may, suggest, indicate, appear*）密度仍明显低于常规期刊同行；可在讨论外推与机制解释时适度使用，进一步软化语气。
> 2. **保持客观系统视角（Low Self-mentions）**：1.68/k 的第一人称出现率体现出严谨的计算机系统写作风格（以系统组件、契约机制、状态转移为行为主语），非常契合 **Regular Research Paper**（如 Elsevier SCICO / JSS / IST）的工程实证评审偏好。

### 3.2 四类高阶学术功能句式库

#### 1. 理论对比与本质分歧引入（Introduction & Framing）
- **原文依据**（`sec-1-p02`）：
  > *"The evolution of distributed data engineering offers a structural analogy to the current trajectory of multi-agent systems... but exhibits a fundamental divergence in the nature of its compute nodes."*
- **抽象模板**：
  > `The evolution of [established engineering field] offers a structural analogy to the current trajectory of [emerging AI paradigm]... but exhibits a fundamental divergence in the nature of [underlying operational property].`
- **使用条件**：必须同时具备经典成熟技术参考物与新型 AI 系统独有的计算/认知特征差异。

#### 2. 因果实验与消融发现陈述（Findings & Evidence）
- **原文依据**（`sec-6-1-p08`）：
  > *"In the matched Git Worktree comparison, naive worktree isolation (B2) suffered 5/10 FCR and achieved only 3/10 VerifiedDelivery, whereas OGS (C) reduced FCR to 0/10 and raised VerifiedDelivery to 9/10 (failing closed on the single remaining merge conflict)."*
- **抽象模板**：
  > `In the matched [baseline comparison dimension], naive [isolation mechanism] suffered [high failure rate] and achieved only [low success rate], whereas [system name] reduced [core failure metric] to [zero/low value] and raised [success metric] to [target rate] (failing closed on [single safe abort mode]).`
- **使用条件**：有严格对齐的受控实验组，且评价标准由隐藏机器判定（如 pytest oracle）而非人工打分支持。

#### 3. 文献断层与学术防守让步（Concession & Attribution Boundary）
- **原文依据**（`sec-7-p01`）：
  > *"OGS composes established computer-science foundations rather than inventing standalone distributed-systems primitives... OGS's distinct systems contribution lies in bridging control-plane orchestration with transactional workspace state."*
- **抽象模板**：
  > `[System name] composes established [theoretical foundations] rather than inventing standalone [low-level primitives]... [System name]'s distinct systems contribution lies in bridging [layer A] with [layer B] into an executable, [safety-property] contract.`
- **使用条件**：用于系统集成类文章在 Discussion、Related Work 或 Conclusion 中明确归属，化解审稿人对“创新性只是拼装工具”的尖锐质疑。

#### 4. 结论与受控范围收敛（Conclusion & Delivery）
- **原文依据**（`sec-9-p01`）：
  > *"While underlying primitives such as EFSMs, Git Worktrees, locks, and provenance are established foundations, OGS contributes their cohesive integration into an executable, fail-closed Single-Workspace Contract for verifiable multi-role AI delivery."*
- **抽象模板**：
  > `While underlying primitives such as [primitive 1, 2, 3] are established foundations, [System] contributes their cohesive integration into an executable, [guarantee 1, 2] substrate for [target objective].`

---

## 4. 细节层（Details）：图表微操、引文嵌入与期刊元数据

### 4.1 9 张关键表格与版面分布策略

| 编号 | 表题与位置 | 排版与数据组织特征 | 面向写作的设计借鉴 |
|:---|:---|:---|:---|
| **Table 1** | RQ 框架表 (`sec-1:p12`) | 2 列紧凑布局：RQ 编号与实证关注点 | 在引言末尾以表格明确锁定评审锚点，与后文评测一一对应 |
| **Table 2** | 治理映射表 (`sec-2-4:p02`) | 3 列：管理学关切、OGS控制点、声称边界 | 成功将软性的治理概念（职责分工、代理问题）映射到硬性代码检查点 |
| **Table 3** | 同行文献差异化矩阵 (`sec-2-5:p02`) | 4 列：流派、代表作、主要聚焦、未解交付脆弱性 | 避免流水账式文献回顾，按学派对立横切，直击竞品未解决的痛点 |
| **Table 4** | 组件归属与基础表 (`sec-2-5:p04`) | 3 列：OGS集成组件、已确立基础、实现范围与边界 | 防守型表格，主动承认并标注前人基础（Git、LangGraph、LTS） |
| **Table 5** | 共享工作区状态对象表 (`sec-4-3:p03`) | 3 列：对象、状态/字段、契约角色 | 软件工程规约写法，严密定义各对象的不可变性与作用域 |
| **Table 6** | 40单元受控实验结果表 (`sec-6-1:p06`) | 10 列跨臂对比：RawPass, Claimed, FCR, VerifiedDelivery 等 | 实验设计典范：全面汇报假阳性（FCR）、物理归因与真实交付成功率 |
| **Table 7** | 零LLM确定性消融表 (`sec-6-2:p02`) | 5 列：场景ID、目标故障模式、无保护路径、契约响应、保护不变量 | 故障注入测试范例：完全排除模型幻觉，用代码级不变量证明安全性 |
| **Table 8** | 讨论节系统集成贡献对照 (`sec-7:p04`) | 3 列：系统维度、前人基础、OGS集成贡献与当前边界 | 结论前的二次防守，防止审稿人混淆系统集成贡献与底层原语 |
| **Table 9** | 软件工件与可复现元数据表 (`sec-metadata:p01`) | 2 列标准格式：C1~C9 软件标识（Git、语言、Apache-2.0、运行环境） | 作为 Regular Paper 的工件可用性汇总，同时兼容 SCICO 软件元数据规范 |

### 4.2 引用嵌入微操（Citation Embedding）

- **双层引用策略**：
  1. **经典计算机科学基石**（van der Aalst 工作流模式 [1]、Gray 事务恢复 [12]、Meyer 契约式设计 [21]、Git [22]、Pregel [50]、MapReduce [51]）：用于证明系统架构的底座具有坚实的计算机理论源头。
  2. **2024–2026 前沿 MAS 论文**（StateFlow [35]、MetaAgent [36]、STORM [40]、HEXIS [42]、Auditable Agents [44]、TraceDev [45]、NeuralFSM [46]）：在 2.5 节集中对比，突出时效性与当前前沿对立面。
- **引用语法成分控制**：
  - 作者名称在句中作为主语时保留作者性：*"van der Aalst et al. [1] catalogs..."*
  - 纯作为背景文献时放在句尾括号内：*"...through atomic ref checks and cryptographic digests [8, 9]."*

---

## 5. 素材库入库与本地检索示范

### 5.1 本地素材库位置
- **素材库根目录**：`outputs/paper-materials/`
- **论文专用目录**：`outputs/paper-materials/papers/ogs-scico-2026/`
- **解析元数据**：`record.json`（完整平铺章节、逐段功能、删除损失、关联关系）
- **度量结果**：`measurements.json`（83 段、7,622 正文字词、各节篇幅占比）
- **图表资产**：`assets/` 存放原表（Table 1, Table 3, Table 7）与原图（Figure 1, Figure 2 Mermaid 源码）
- **索引文件**：`outputs/paper-materials/index.json`（已成功建库索引）

### 5.2 本地命令行检索演示

在终端中执行以下命令可直接检索本次入库的写作素材：

```bash
# 1. 检索与 FCR 假阳性相关的实证发现句式
python /Users/fred/.gemini/config/skills/paper-deconstruction/scripts/library.py search \
  outputs/paper-materials/index.json --query "FCR" --venue-type journal

# 2. 检索所有表格类写作资产
python /Users/fred/.gemini/config/skills/paper-deconstruction/scripts/library.py search \
  outputs/paper-materials/index.json --kind table

# 3. 检索引言中的理论分歧与背景引入素材
python /Users/fred/.gemini/config/skills/paper-deconstruction/scripts/library.py search \
  outputs/paper-materials/index.json --query "divergence"
```

---

## 6. 针对投稿 Regular Research Paper (Elsevier SCICO / 同级 SE 期刊) 的就绪度诊断

| 评审关注维度 | 准备度评估 | 现状依据与优势 | 投前完善待办 |
|:---|:---:|:---|:---|
| **代码开源与可复现性** | **完备 (A)** | 包含 596 项自动化测试基线（当前干净 worktree 未重跑）、固定 seed 实验脚本、`reproduce:paper-evidence` 与零 LLM 消融 | 冻结公开仓库 Release 并取得 Zenodo DOI |
| **软件元数据合规性** | **完备 (A)** | 文末包含兼容 SCICO 规范的 Table 9（C1~C9），已填入作者（Feng Zhou / 独立研究者）、ORCID 与邮箱，采用 Apache License 2.0 与 `pnpm 10.33.2` 验证环境 | 冻结公开仓库后回填永久仓库链接与 Zenodo DOI（当前待定） |
| **研究问题 (RQ) 与实验透明化** | **完备 (A)** | 已显式披露 `recalibration` 范围、`B1`/`B2`/`C` 因果拆解、`task-03:s1` 细节与 `reconciler` 机制边界 | 后续扩展可按规划补第二模型与 `graph-runner` live 验证 |
| **学术防御与贡献界定** | **优秀 (A+)** | Table 3、Table 4、Table 8 筑牢三道防线，已清除相对路径引用并补齐 `[1]`–`[52]` 标识符 | 投稿前逐条复核 2026 年文献的最终发表状态 |
| **语言学修辞配比** | **良好 (B+)** | 客观系统主格主导，已微调 4 处限定语境陈述；仍可按需补充局部谦抑语 | 转 `elsarticle` LaTeX 模板并导出矢量图 |
