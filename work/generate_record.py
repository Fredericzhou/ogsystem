from pathlib import Path
target_dir = Path("outputs/paper-materials/papers/ogs-scico-2026")
import sys
import os
import json
import re
from pathlib import Path

sys.path.append('/Users/fred/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/config/skills/paper-deconstruction/scripts')
import library

with open("docs/paper/ogs-submission-paper-en.md", "r", encoding="utf-8") as f:
    text = f.read()

lines = text.splitlines()

# Section parsing
raw_sections = []
current_sec = None
buffer = []

for line in lines:
    m = re.match(r'^(#{1,3})\s+(.*)$', line)
    if m:
        if current_sec:
            current_sec["text"] = "\n".join(buffer).strip()
            raw_sections.append(current_sec)
        level = len(m.group(1))
        heading = m.group(2).strip()
        current_sec = {"heading": heading, "level": level, "text": ""}
        buffer = []
    else:
        buffer.append(line)

if current_sec:
    current_sec["text"] = "\n".join(buffer).strip()
    raw_sections.append(current_sec)

# Section metadata mapping
def get_sec_id_and_parent(heading, level):
    h = heading.lower()
    if "ogs:" in h:
        return "header", None, False
    if "abstract" in h:
        return "sec-abstract", None, False
    if "1. introduction" in h:
        return "sec-1", None, True
    if "2. related work and attribution" in h:
        return "sec-2", None, True
    if "2.1" in h:
        return "sec-2-1", "sec-2", True
    if "2.2" in h:
        return "sec-2-2", "sec-2", True
    if "2.3" in h:
        return "sec-2-3", "sec-2", True
    if "2.4" in h:
        return "sec-2-4", "sec-2", True
    if "2.5" in h:
        return "sec-2-5", "sec-2", True
    if "3. study method" in h:
        return "sec-3", None, True
    if "4. architecture" in h:
        return "sec-4", None, True
    if "4.1" in h:
        return "sec-4-1", "sec-4", True
    if "4.2" in h:
        return "sec-4-2", "sec-4", True
    if "4.3" in h:
        return "sec-4-3", "sec-4", True
    if "4.4" in h:
        return "sec-4-4", "sec-4", True
    if "5. engineering implementation" in h:
        return "sec-5", None, True
    if "6. empirical evaluation" in h:
        return "sec-6", None, True
    if "6.1" in h:
        return "sec-6-1", "sec-6", True
    if "6.2" in h:
        return "sec-6-2", "sec-6", True
    if "6.3" in h:
        return "sec-6-3", "sec-6", True
    if "7. discussion" in h:
        return "sec-7", None, True
    if "8. threats to validity" in h:
        return "sec-8", None, True
    if "9. conclusion" in h:
        return "sec-9", None, True
    if "references" in h:
        return "sec-references", None, False
    if "required software metadata" in h or "software artifact and reproducibility metadata" in h:
        return "sec-metadata", None, False
    if "declarations" in h:
        return "sec-declarations", None, False
    return "sec-" + re.sub(r'[^a-z0-9]+', '-', h).strip('-'), None, True

# Function and loss inferencer for paragraphs
def analyze_paragraph(sec_id, p_idx, text):
    pid = f"{sec_id}-p{p_idx+1:02d}"
    location = f"{sec_id}:p{p_idx+1:02d}"

    # Defaults
    main_func = "阐述论证细节"
    supp_funcs = []
    loss = "削弱该节论据的完整性"
    relations = []
    evidence = "原文第 " + str(p_idx+1) + " 段明确陈述"
    interpretation = "承担该小节的关键论述或数据支撑任务"
    reuse = "借鉴该段的论述逻辑组织相应章节"
    conditions = ["适用于系统架构或实证软件工程论文"]

    if sec_id == "sec-abstract":
        if p_idx == 0:
            main_func = "界定多智能体协作交付困境与FCR假阳性问题，引出OGS系统方案"
            loss = "读者无法理解研究动机、核心问题（FCR）及系统命名定位"
        elif p_idx == 1:
            main_func = "概括OGS四层架构体系与单工作区状态协议机制"
            loss = "缺少核心技术方案与契约机制的摘要概括"
        elif p_idx == 2:
            main_func = "汇报40单元受控实验、零LLM消融与596项测试的实证成果"
            loss = "缺少关键量化实验结果支撑论文主张"
        elif p_idx == 3:
            main_func = "提供论文关键词"
            loss = "缺少检索与索引元数据"
    elif sec_id == "sec-1":
        if p_idx == 0:
            main_func = "界定多角色AI协作的多重物理与职责边界，指出自然语言交付不可靠"
            loss = "无法建立多角色协作中物理边界与交付验证脱节的基本问题场景"
            relations = [{"to": f"{sec_id}-p02", "type": "motivation", "explanation": "引出大数据系统的类比与根本分歧"}]
        elif p_idx == 1:
            main_func = "提出经典分布式数据系统与多智能体协作的结构类比与根本分歧"
            loss = "失去将多智能体协作治理置于系统工程与现代数据契约演进脉络的理论高度"
            relations = [{"to": f"{sec_id}-p03", "type": "elaboration", "explanation": "展开两项核心分歧"}]
        elif p_idx == 2:
            main_func = "深入对比确定性转换vs概率探索、闭合崩溃故障vs认知幻觉故障"
            loss = "无法在系统层面说明为什么大模型自评审与自然语言辩论不能作为信任锚点"
        elif p_idx == 3:
            main_func = "推导方法论推论：协作必须依赖机器可验证的物理事实（SHA、退出码、摘要）"
            loss = "论文的核心立论基石（物理交付事实作为信任锚点）失去论证链"
        elif p_idx == 4:
            main_func = "梳理现有技术基石（LTS/EFSM/Git/LangGraph），指出控制流FSM与工作区审计研究的断层"
            loss = "缺少文献鸿沟（Gap）界定，无法衬托本文集成的必要性"
        elif p_idx == 5:
            main_func = "定义核心工程问题，给出OGS整体集成方法与Contract Set v2"
            loss = "读者无法获知本文研究的中心问题以及OGS如何统一契约边界"
        elif p_idx == 6:
            main_func = "明确协议通用性（通用文件型协作）与实证范围（多文件软件工程客观pytest）的边界"
            loss = "引起评审人对实验范围与系统宣称不匹配的质疑"
        elif p_idx == 7:
            main_func = "从组织治理与代理理论视角建立运行时治理的操作化透镜（NIST AI RMF对照）"
            loss = "缺少组织学理论与AI风险管理框架对责任边界映射的学理支撑"
        elif p_idx == 8 or p_idx == 9:
            main_func = "陈述论文的三大有限系统贡献（分层治理、Fail-Closed协议、因果实证基准）"
            loss = "失去整篇论文最关键的系统性学术贡献宣称"
        elif p_idx == 10 or p_idx == 11:
            main_func = "形式化定义三大研究问题（RQ1交付事实、RQ2故障消融、RQ3开销边界）及表格"
            loss = "评审人无法快速抓住全文评估的目标与研究问题框架"
        elif p_idx == 12:
            main_func = "给出署名与贡献边界声明，强调基于可执行代码与工件的可复现性"
            loss = "缺乏负责任学术研究对基石归属与边界的审慎表态"
    elif sec_id == "sec-2-1":
        main_func = "梳理工作流模式、Durable Functions与事务处理历史，明确OGS机制归属与不争夺首创声明"
        loss = "无法清晰界定传统工作流/事务理论与OGS工程实现的继承关系"
    elif sec_id == "sec-2-2":
        if p_idx < 3:
            main_func = "综述多智能体软件工程前沿（AutoGen/MetaGPT/SWE-agent/OpenHands/LangGraph）与职责边界"
            loss = "无法建立与同类主流多智能体平台的横向对比基线"
        else:
            main_func = "分析MapReduce/BSP与多智能体拓扑调度的深层异同（无状态算子vs有状态长期交互）"
            loss = "缺少对多智能体调度与分布式计算经典范式的高阶理论审视"
    elif sec_id == "sec-2-3":
        main_func = "回顾Git Worktree、分布式锁与供应链来源（SLSA/in-toto），明确工作区版本控制基础"
        loss = "缺少版本控制与数字签名技术作为单工作区交付基础的文献支撑"
    elif sec_id == "sec-2-4":
        main_func = "构建组织治理与控制点映射矩阵（Table 2），明确系统职责边界与运行时连续性"
        loss = "缺少从管理学职责划分到代码级控制点的映射框架"
    elif sec_id == "sec-2-5":
        main_func = "给出同行文献差异化矩阵（Table 3）与核心组件归属表（Table 4），精准切分学术贡献边界"
        loss = "失去与2024-2026年最新竞品（StateFlow/STORM/Auditable Agents等）的差异化辩护护城河"
    elif sec_id == "sec-3":
        main_func = "界定工件中心的研究方法、证据链条结构与系统评估边界"
        loss = "缺乏研究方法学的规范性说明与工件复现性定义"
    elif sec_id.startswith("sec-4"):
        if sec_id == "sec-4-1":
            main_func = "阐述四层产品所有权模型（Business/Technical Binding/Execution/Evidence）与Mermaid架构图"
            loss = "读者无法理解OGS分层契约治理与LangGraph图执行引擎的分工关系"
        elif sec_id == "sec-4-2":
            main_func = "形式化定义Role责任席位、EFSM转移模型、编译期循环预算与ContextMap字段投影"
            loss = "缺少控制流与数据流在编译阶段和运行阶段的确定性约束定义"
        elif sec_id == "sec-4-3":
            main_func = "详述单工作区Git+LFS状态模型、WorkspaceRef不可变投影与Table 5状态对象"
            loss = "缺少物理交付事实得以成立的核心数据结构与工作区契约说明"
        elif sec_id == "sec-4-4":
            main_func = "详述四值粘滞Join语义（pending/arrived/skipped/failed）、CAS原子加锁与四阶段Release物化"
            loss = "失去系统在并发汇聚与发布环节实现Fail-Closed的核心协议机制"
    elif sec_id == "sec-5":
        main_func = "介绍TypeScript/Node.js实现技术栈、WAL日志持久化、Git工作区管理与Contract Set v2排他性"
        loss = "缺乏可复现工程实现的具体细节与运行环境描述"
    elif sec_id.startswith("sec-6"):
        if sec_id == "sec-6-1":
            main_func = "汇报40单元受控实验设置、四臂对比结果（Table 6）及B2 vs C核心因果发现"
            loss = "缺乏支持RQ1和RQ3的核心实证证据，无法证明工作区契约相较于裸Worktree的显著优势"
        elif sec_id == "sec-6-2":
            main_func = "汇报零LLM确定性消融实验（Table 7），证明6大故障场景下OGS 0/6违例 vs 基线 6/6违例"
            loss = "缺乏支持RQ2的因果消融证据，无法排除模型随机性以验证纯代码状态机安全"
        elif sec_id == "sec-6-3":
            main_func = "汇报596项自动化回归测试套件与适配器冒烟测试覆盖范围"
            loss = "缺少系统长期健壮性与多提供商/适配器集成的软件质量证据"
    elif sec_id == "sec-7":
        main_func = "深入讨论系统集成贡献定位（Table 8），明确与外部黑盒平台的比较边界与Attribution"
        loss = "可能导致审稿人误判创新性宣称或指责未与未开源商用平台进行不公平比较"
    elif sec_id == "sec-8":
        main_func = "系统性剖析构念效度、内部效度、外部效度、可靠性与对比效度的局限性"
        loss = "缺乏严格科学论文对实验局限性的反思与威胁坦诚讨论"
    elif sec_id == "sec-9":
        main_func = "总结全文贡献与核心发现，规划四个方向的未来扩展工作"
        loss = "缺乏全文结论收敛与未来演进路线图"

    return {
        "id": pid, "text": text, "page": None, "printed_page": None, "location": location,
        "count_in_body": True, "main_function": main_func, "supporting_functions": supp_funcs,
        "omission_loss": loss, "relations": relations, "evidence": evidence,
        "interpretation": interpretation, "reuse": reuse, "conditions": conditions
    }

# Process all sections
sections_list = []
materials_list = []

for s in raw_sections:
    sid, parent_id, in_body = get_sec_id_and_parent(s["heading"], s["level"])

    # Check if this is a parent container with no direct body paragraphs
    if s["level"] == 2 and sid in ["sec-2", "sec-4", "sec-6"]:
        sections_list.append({
            "id": sid, "title": s["heading"], "parent_id": None,
            "in_main_body": True, "paragraphs": []
        })
        continue

    raw_paras = [p.strip() for p in re.split(r'\n\s*\n', s["text"]) if p.strip()]

    p_objs = []
    for p_idx, p_text in enumerate(raw_paras):
        p_obj = analyze_paragraph(sid, p_idx, p_text)
        p_obj["count_in_body"] = in_body
        p_objs.append(p_obj)

    sections_list.append({
        "id": sid, "title": s["heading"], "parent_id": parent_id,
        "in_main_body": in_body, "paragraphs": p_objs
    })

# Add Materials
materials_list.append({
    "id": "lang-intro-divergence", "kind": "language", "function": "引入理论对比与核心分歧",
    "section_id": "sec-1", "paragraph_ids": ["sec-1-p02", "sec-1-p03"],
    "observed": "作者通过引入分布式计算演进历程与多智能体系统作结构类比，精准推导出确定性转换vs概率探索、闭合故障vs认知幻觉的本质分歧。",
    "reusable": "从成熟计算机工程领域（如分布式存储、事务处理）引申类比，建立新型AI系统与传统经典架构的结构相似性与计算本质分歧。",
    "conditions": ["适用于AI系统治理、智能体架构或交叉学科论文的引言展开"],
    "basis": "observed",
    "source": {"page": None, "location": "sec-1:p02", "figure_number": None, "asset": None, "url": None,
               "excerpt": "The evolution of distributed data engineering offers a structural analogy to the current trajectory of multi-agent systems... but exhibits a fundamental divergence in the nature of its compute nodes."}
})

materials_list.append({
    "id": "lang-gap-definition", "kind": "language", "function": "界定文献断层与未解问题",
    "section_id": "sec-1", "paragraph_ids": ["sec-1-p05"],
    "observed": "使用成熟基石清单（LTS/EFSM/contracts/Git Worktrees）建立扎实基础，随后用'Yet recent 2024–2026 literature remains split across two disconnected layers'点出核心断层。",
    "reusable": "采用'成熟基石已存在 + 近期前沿 split across two disconnected layers + 本文提出桥接集成'的标准学术论证范式。",
    "conditions": ["适用于系统集成型或框架型学术论文界定创新贡献"],
    "basis": "observed",
    "source": {"page": None, "location": "sec-1:p05", "figure_number": None, "asset": None, "url": None,
               "excerpt": "Yet recent 2024–2026 literature remains split across two disconnected layers: control-flow FSM frameworks... govern prompt turns without governing concurrent file mutations, whereas workspace and audit studies... diagnose failures without an executable contract."}
})

materials_list.append({
    "id": "lang-causal-finding", "kind": "language", "function": "陈述因果对比实验发现",
    "section_id": "sec-6-1", "paragraph_ids": ["sec-6-1-p06", "sec-6-1-p08"],
    "observed": "通过精确对照组（B2裸Worktree vs C契约Worktree）汇报FCR由5/10降至0/10，VerifiedDelivery从3/10提升至9/10，并明确归因机制。",
    "reusable": "在消融/受控实验分析中，明确指出单纯物理隔离的缺陷，以及契约机制如何消除假阳性报告（False Completion Declarations）。",
    "conditions": ["具备受控对照实验及机器自动判题（Oracle）数据支撑时使用"],
    "basis": "observed",
    "source": {"page": None, "location": "sec-6-1:p08", "figure_number": None, "asset": None, "url": None,
               "excerpt": "In the matched Git Worktree comparison, naive worktree isolation (B2) suffered 5/10 FCR and achieved only 3/10 VerifiedDelivery, whereas OGS (C) reduced FCR to 0/10 and raised VerifiedDelivery to 9/10."}
})

materials_list.append({
    "id": "lang-boundary-attribution", "kind": "language", "function": "界定贡献边界与谦抑陈述",
    "section_id": "sec-7", "paragraph_ids": ["sec-7-p01", "sec-7-p02"],
    "observed": "明确声明不宣称发明通用分布式原语，核心贡献在于将控制流与工作区事务闭合集成，避免夸大系统能力。",
    "reusable": "在Discussion或Attribution节采用谦逊而坚定的基准归属表达，主动列出已确立基础，明确工程集成边界。",
    "conditions": ["适用于工业界/开源系统投递顶级计算机学术期刊或会议时的免责与防守"],
    "basis": "observed",
    "source": {"page": None, "location": "sec-7:p01", "figure_number": None, "asset": None, "url": None,
               "excerpt": "OGS composes established computer-science foundations rather than inventing standalone distributed-systems primitives... OGS's distinct systems contribution lies in bridging control-plane orchestration with transactional workspace state."}
})

materials_list.append({
    "id": "table-rq-matrix", "kind": "table", "function": "以表格规范清晰定义研究问题",
    "section_id": "sec-1", "paragraph_ids": ["sec-1-p12"],
    "observed": "Table 1 将 3 个 RQ 紧凑对齐到核心验证目标（RQ1交付事实、RQ2故障消融、RQ3开销边界）。",
    "reusable": "在引言末尾使用两列表格，清晰呈现 RQ 编号与对应的验证关注点，供后文第6节严格闭环对照。",
    "conditions": ["以实证评估为导向的计算机科学系统论文"],
    "basis": "observed",
    "source": {"page": None, "location": "sec-1:Table-1", "figure_number": "Table 1", "asset": "assets/table-1-rq.md", "url": None,
               "excerpt": "| Research question | Focus |\n| **RQ1.** ... | ... |"}
})

materials_list.append({
    "id": "table-peer-differentiation", "kind": "table", "function": "多维度同行差异化对比矩阵",
    "section_id": "sec-2-5", "paragraph_ids": ["sec-2-5-p02"],
    "observed": "Table 3 将 2024-2026 前沿研究分为控制流 FSM、工作区与审计两大流派，横向对比代表工作、主要聚焦与未解决的交付脆弱性。",
    "reusable": "相关工作梳理时，不采用流水账，而是按学术脉络提炼 2-3 个对立或互补流派，用表格列出其共同未解问题（Unaddressed vulnerability）。",
    "conditions": ["领域已有大量近期相关文献发表，需快速突显自身独特生态位"],
    "basis": "observed",
    "source": {"page": None, "location": "sec-2-5:Table-3", "figure_number": "Table 3", "asset": "assets/table-3-peer.md", "url": None,
               "excerpt": "| Literature track | Representative works | Primary focus | Unaddressed delivery vulnerability |"}
})

materials_list.append({
    "id": "table-ablation-faults", "kind": "table", "function": "零LLM确定性状态机消融实验矩阵",
    "section_id": "sec-6-2", "paragraph_ids": ["sec-6-2-p02"],
    "observed": "Table 7 汇总 6 种典型并发/恢复故障场景（TOCTOU、崩溃重放、粘滞Join失败等），直接对比无保护命令路径 vs OGS契约响应。",
    "reusable": "设计排除模型随机性的确定性故障注入测试，用结构化表格一一列出故障模式、注入机制与验证结果（6/6违例 vs 0/6违例）。",
    "conditions": ["评估状态机、事务协议或容错恢复机制的可靠性"],
    "basis": "observed",
    "source": {"page": None, "location": "sec-6-2:Table-7", "figure_number": "Table 7", "asset": "assets/table-7-ablation.md", "url": None,
               "excerpt": "| Scenario ID | Target failure mode | Unguarded imperative path | OGS contract response | Invariant protected |"}
})

materials_list.append({
    "id": "figure-four-layer-arch", "kind": "figure", "function": "呈现四层责任与执行架构",
    "section_id": "sec-4-1", "paragraph_ids": ["sec-4-1-p02"],
    "observed": "使用 Mermaid 流程图清晰呈现 Business（责任席位）-> Technical Binding（模板约束）-> Execution（Git隔离）-> Evidence（不可变凭证）的层级下沉与闭环。",
    "reusable": "复杂多智能体治理系统通过多层模型解耦组织业务意图与底层物理执行。",
    "conditions": ["涉及职责治理、工具授权与执行解耦的系统设计"],
    "basis": "observed",
    "source": {"page": None, "location": "sec-4-1:Figure-1", "figure_number": "Figure 1", "asset": "assets/figure-1-arch.mermaid", "url": None,
               "excerpt": "flowchart TB\nsubgraph B[Business]\n..."}
})

materials_list.append({
    "id": "figure-release-fsm", "kind": "figure", "function": "呈现发布物化四阶段状态机",
    "section_id": "sec-4-4", "paragraph_ids": ["sec-4-4-p06"],
    "observed": "使用 Mermaid 状态机图呈现 prepared -> materialized -> ref_updated -> published 的确定性线性流转与向 failed 转移的 Fail-Closed 机制。",
    "reusable": "在物化、发布或事务提交协议中，采用线性严格推进 + 任意步骤失败直接转入终态 failed 的状态机表达。",
    "conditions": ["涉及多阶段提事物化或交付成果发布的协议设计"],
    "basis": "observed",
    "source": {"page": None, "location": "sec-4-4:Figure-2", "figure_number": "Figure 2", "asset": "assets/figure-2-release.mermaid", "url": None,
               "excerpt": "stateDiagram-v2\n[*] --> prepared\nprepared --> materialized: canonical commit verified..."}
})

# Final Record
full_record = {
    "paper": {
        "id": "ogs-scico-2026",
        "title": "OGS: A Transactional Single-Workspace Contract for Verifiable Multi-Role AI Delivery",
        "authors": ["Feng Zhou"],
        "year": 2026,
        "venue": "Elsevier Science of Computer Programming (SCICO) — Regular Research Paper Track (Primary); JSS/IST/SPE (Backups)",
        "venue_type": "journal",
        "article_type": "Regular Research Paper",
        "directions": [
            "multi-agent collaboration",
            "runtime governance",
            "transactional workspace contracts",
            "empirical software engineering",
            "formal state machine verification"
        ],
        "doi": None,
        "url": "https://github.com/ogsystem/ogsystem",
        "version": "submission-draft",
        "selection_reason": "当前代码仓库的核心学术投稿文稿（Regular Research Paper 主稿，目标 Elsevier SCICO Regular Track 或同级软件工程期刊；后续可按需衍生精简为 OSP），包含完整四层架构、单工作区事务契约、40单元受控实验与6场景确定性消融。"
    },
    "source": {
        "text_path": "source/body.md",
        "pdf_path": None,
        "coverage": "complete",
        "notes": [
            "正文依据 docs/paper/ogs-submission-paper-en.md 完整导入（Regular Research Paper 主稿）",
            "包含 Abstract, 9个正文章节, References 与 Software Artifact and Reproducibility Metadata 表格及声明",
            "计量单位统一采用英文词数（word_units），不含独立标题行、参考文献列表与声明部分"
        ]
    },
    "sections": sections_list,
    "materials": materials_list,
    "venue_requirements": {
        "checked_on": "2026-11-29",
        "url": "https://www.sciencedirect.com/journal/science-of-computer-programming",
        "notes": [
            "主投稿目标为 Regular Research Paper（保留完整四层架构、40 单元受控实验、6 场景零 LLM 消融与形式化附录）",
            "软件元数据表兼容 Elsevier SCICO 软件元数据规范，支持审稿工件评估与可复现核查",
            "后续如需衍生 Elsevier SCICO Original Software Publication (OSP) 短文，按 docs/paper/scico-osp-condensation-plan.md 执行独立构思与伦理审查"
        ]
    }
}

record_path = target_dir / "record.json"
with open(record_path, "w", encoding="utf-8") as f:
    json.dump(full_record, f, ensure_ascii=False, indent=2)

print(f"Generated {record_path}")
print(f"Total sections generated: {len(sections_list)}")
print(f"Total materials: {len(materials_list)}")
