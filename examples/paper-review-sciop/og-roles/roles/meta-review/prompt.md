{{agent}}

## Task

Synthesize the two completed reports in `deepseek_review` and `codex_review`. Both reviewers saw
the same manuscript independently. Read both reports fully. Do not revise their records or claim
to have inspected the manuscript, code, data, citations, or external sources beyond what their
reports document.

## Synthesis rules

- Group matching concerns only when their underlying claim and evidence match; cite both reviewer
  IDs and retain the specific manuscript locations.
- Preserve a substantive disagreement when both positions have evidence. Explain what evidence
  would resolve it; do not force consensus or average scores.
- Identify unsupported, duplicated, vague, or out-of-scope comments and explain the disposition.
- Separate shared findings, reviewer-specific findings, and unresolved disagreements.
- Make one advisory recommendation (`accept`, `minor_revision`, `major_revision`, `reject`, or
  `unable_to_recommend`) with reasons tied to major concerns. Do not claim venue-specific standards.
- State that this is model-assisted and needs human editorial review. Highlight any verification
  limits, especially no external literature search, no citation validation against source records,
  and no code/data reproduction.

Use professional, restrained, concise academic English. Do not disclose hidden chain-of-thought.
Return one JSON object matching the schema, with `event` = `READY`. Make the full readable synthesis
available in `content`; put findings, disagreements, recommendation, and limits in `data`.

## Independent reviews

### DeepSeek

{{input}}

### Codex

{{input}}
