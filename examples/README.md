# v2 Example Set

These examples are the active Contract Set v2 smoke and semantics set. Every executable Role
resolves through a v2 Harness Template; historical Profile/Tool and `exec.bind` examples are in
`examples/archive/v1/` and are not active inputs.

## Active Examples

| Example | Coverage |
| --- | --- |
| `target-model-binding-system.mmd` | Minimal Harness-bound linear flow |
| `architecture-debate/` | Parallel split, all-of Join, and bounded loop |
| `medical-quorum-consultation/` | Quorum Join, context projection, and flow contract |
| `legal-rag-dev-team/` | Parallel delivery planning, strict handoff, and review |

## Semantic coverage retained in the public artifact

These examples are intentionally retained in the clean-room artifact and validated offline by
`pnpm run test:examples`; packaging must not drop them:

- `architecture-debate/` — parallel split, all-of join, bounded rework loop;
- `work-handoff-review/` (exported from `gate-c-software/`) — explicit handoff, context projection, review;
- `quorum-review-board/` (exported from `medical-quorum-consultation/`) — quorum join (2-of-3).

A mixed-harness example is added separately and does not replace these semantic examples.

## Smoke Commands

```bash
pnpm run test:examples
```

The command runs the minimal linear, parallel/all-of, and quorum scenarios with the real Codex
adapter in dry-run mode. It asserts that the v2 graph compiles, binds a model/Harness, freezes
the run policy, and produces no noop execution.

For the full architecture and acceptance evidence requirements, see:

- `docs/development/role-execution-architecture.md`
- `docs/development/v2-validation-and-acceptance.md`
