# Quorum Review Board

Multi-reviewer approval workflow demonstrating a 2-of-3 quorum join with strict handoff contracts.

Capabilities covered:

- `parallel_split` fan-out from `review-dispatch` to three independent reviewers (`reviewer-alpha`, `reviewer-beta`, `reviewer-gamma`)
- `handoff.mode=strict` with `contracts/handoff.contracts.json`
- `join.mode=quorum_of` with `join.min=2` (2-of-3 quorum at `chief-decision`)
- `context.map` projection with optional quorum source selectors (`source(...).content?`) plus `global.task`
- `role_input` JSON Schema validation on the projected review-board input
- Execution binding through `.ogs/execution-bindings.json`; the graph contains business flow and join semantics only

Validate this scenario statically from the artifact root (0 LLM calls):

```bash
pnpm run test:examples
```
