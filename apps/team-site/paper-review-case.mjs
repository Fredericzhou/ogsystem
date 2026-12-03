export const paperReviewCase = {
  id: "research-paper-review",
  title: { "zh-CN": "研究论文评审", en: "Research paper review" },
  short: {
    "zh-CN": "DeepSeek 与 Codex 独立评审同一稿件，再由综合评审归纳证据与分歧。",
    en: "DeepSeek and Codex independently review the same manuscript, then a meta-review synthesizes evidence and disagreement."
  },
  category: { "zh-CN": "研究评审", en: "Research review" },
  duration: { "zh-CN": "4 个角色", en: "4 roles" },
  catalog: {
    tier: { "zh-CN": "跨底座评审模板", en: "Cross-backend review template" },
    fit: { "zh-CN": "适合需要独立意见、证据纪律和分歧保留的论文评审。", en: "For manuscript review that needs independent opinions, evidence discipline, and preserved disagreement." },
    delivery: { "zh-CN": "两份独立评审与综合意见", en: "Two independent reviews and a meta-review" },
    api: { "zh-CN": "Codex + DeepSeek Harness ACP", en: "Codex + DeepSeek Harness ACP" }
  },
  icon: "document",
  detail: {
    scenario: { "zh-CN": "基于用户提供的匿名稿件形成两份独立审稿意见，并综合证据充分的共识、分歧和建议。", en: "Produce two independent reviews of a user-supplied anonymized manuscript, then synthesize supported agreement, disagreement, and recommendations." },
    relationship: { "zh-CN": "协调员只分发输入；DeepSeek 与 Codex 审稿人并行且互不可见；综合评审等待两份意见后形成建议。", en: "A dispatcher only routes the input. DeepSeek and Codex reviewers work in parallel without seeing each other's reports. A meta-review waits for both reports before making a recommendation." },
    background: { "zh-CN": "多底座独立评审有助于发现不同证据关注点，同时需要防止审稿人相互影响以及综合阶段抹平合理分歧。", en: "Independent reviews across backends can surface different evidence concerns. The workflow must prevent reviewer influence and preserve justified disagreement during synthesis." },
    problem: { "zh-CN": "适用于需要结构化、可追溯且由人工负责最终决定的研究稿件评估。", en: "Use this team for structured, traceable manuscript assessment where a human remains responsible for the final decision." },
    collaboration: { "zh-CN": "DeepSeek 重点检查贡献、设计、主张与证据；Codex 独立检查实验设计、指标、可复现性及结论一致性；综合评审只比较两份报告。", en: "DeepSeek focuses on contribution, design, claims, and evidence. Codex independently checks experimental design, metrics, reproducibility, and claim consistency. The meta-review compares only the two reports." },
    deliverable: { "zh-CN": "两份结构化独立评审及一份保留证据、分歧、局限和建议的综合意见。评审意见仅供编辑参考。", en: "Two structured independent reviews and a meta-review that preserves evidence, disagreement, limitations, and a recommendation. Reviews are advisory to an editor." },
    roles: {
      "review-dispatcher": { "zh-CN": "转交匿名稿件，不作学术评价。", en: "Routes the anonymized manuscript without assessing it." },
      "dsh-reviewer": { "zh-CN": "独立评估贡献、方法、主张、证据和局限。", en: "Independently assesses contribution, methods, claims, evidence, and limitations." },
      "codex-reviewer": { "zh-CN": "独立评估实验设计、指标、复现性和主张一致性。", en: "Independently assesses experimental design, metrics, reproducibility, and claim consistency." },
      "meta-review": { "zh-CN": "综合两份报告，保留有依据的分歧并提出非约束性建议。", en: "Synthesizes both reports, preserves supported disagreement, and makes a non-binding recommendation." }
    }
  },
  accent: "blue",
  layout: { "review-dispatcher": [80, 150], "dsh-reviewer": [370, 65], "codex-reviewer": [370, 235], "meta-review": [720, 150] },
  semantics: ["parallel_split", "all_of", "context.map"],
  joins: [{ roleId: "meta-review", mode: "all_of", sources: ["dsh-reviewer", "codex-reviewer"] }],
  projections: [
    ["dsh-reviewer", "manuscript", "direct.content"],
    ["codex-reviewer", "manuscript", "direct.content"],
    ["meta-review", "deepseek_review", "source(dsh-reviewer).content"],
    ["meta-review", "codex_review", "source(codex-reviewer).content"]
  ],
  outputSchema: { type: "object", required: ["content"], properties: { content: { type: "string", minLength: 1 } }, additionalProperties: true },
  roles: [
    {
      id: "review-dispatcher", label: { "zh-CN": "评审协调员", en: "Review dispatcher" }, backend: "codex", mode: "parallel_split",
      purpose: "Pass the supplied manuscript to both independent reviewers without making a substantive assessment.", events: ["READY"],
      prompt: "You are a routing coordinator, not a reviewer. Pass the complete supplied manuscript to both review branches without summarizing, interpreting, ranking, or adding claims. Preserve its wording and any supplied metadata needed to interpret it. Return exactly one JSON object with event READY and content containing the complete manuscript text. If the manuscript is absent or truncated, state that clearly; do not invent missing content."
    },
    {
      id: "dsh-reviewer", label: { "zh-CN": "DeepSeek 独立审稿人", en: "DeepSeek independent reviewer" }, backend: "dsh", modelId: "deepseek-v4-flash",
      purpose: "Independently assess contribution, design, claims, evidence, related-work positioning, and limitations.", events: ["READY"],
      prompt: "Act as an independent scholarly reviewer. Assess the manuscript's contribution and significance, system or method design, whether evidence supports each major claim, internal consistency, related-work positioning using only supplied text, limitations, and missing evidence. Cite manuscript sections or concrete reported results for material findings. Separate directly observed statements from your interpretation. Do not invent citations, results, or external literature checks; do not claim code execution or reproduction. Give strengths, major concerns, minor concerns, questions for authors, limitations of this review, and an advisory recommendation with reasons. Return one JSON object with event READY and content containing a structured review."
    },
    {
      id: "codex-reviewer", label: { "zh-CN": "Codex 独立审稿人", en: "Codex independent reviewer" }, backend: "codex",
      purpose: "Independently assess experimental design, metrics, reproducibility, statistical interpretation, and claim consistency.", events: ["READY"],
      prompt: "Act as an independent scholarly reviewer. Do not assume or seek access to another review. Assess experimental design, baselines and controls, metrics, statistical interpretation, reproducibility detail, whether evidence supports claims, internal consistency, limitations, and missing evidence. Cite manuscript sections or concrete reported results for material findings. Separate directly observed statements from your interpretation. Do not invent citations, results, or external literature checks; do not claim code execution or reproduction. Give strengths, major concerns, minor concerns, questions for authors, limitations of this review, and an advisory recommendation with reasons. Return one JSON object with event READY and content containing a structured review."
    },
    {
      id: "meta-review", label: { "zh-CN": "综合评审人", en: "Meta-reviewer" }, backend: "codex",
      purpose: "Compare the independent reports, preserve evidence-backed disagreement, and make an advisory synthesis.", events: ["READY"],
      prompt: "Synthesize the two supplied independent reviews. Use only evidence quoted or referenced in those reviews and their descriptions of the manuscript. Identify agreement, evidence-backed disagreement, material issues raised by only one reviewer, and any reviewer claim that lacks support in the supplied reports. Do not average scores or suppress justified disagreement. Distinguish reported manuscript evidence from reviewer interpretation, and mark claims you cannot independently check against the manuscript as unverified. Give a concise overall assessment, prioritized actionable author questions, an advisory recommendation with explicit reasons, and limits of this synthesis. The recommendation is not an editorial decision. Return one JSON object with event READY and content containing the structured meta-review."
    }
  ],
  flows: [
    ["__system_start__", "review-dispatcher", "START"],
    ["review-dispatcher", "dsh-reviewer", "READY"],
    ["review-dispatcher", "codex-reviewer", "READY"],
    ["dsh-reviewer", "meta-review", "READY"],
    ["codex-reviewer", "meta-review", "READY"],
    ["meta-review", "__system_end__", "READY"]
  ]
};
