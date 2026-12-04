# Mixed-harness pilot

This directory contains the reproducible configuration and driver for the mixed-harness
experiment. The experiment tests whether roles backed by different harness protocols can
collaborate inside one workflow under the same delivery contract.

## Conditions

| Condition | Planner | Workers | Purpose |
| --- | --- | --- | --- |
| `C-ACP` | DeepSeek Harness ACP | DeepSeek Harness ACP | single-harness control |
| `C-AppServer` | Codex app-server | Codex app-server | single-harness control |
| `C-Mixed` | DeepSeek Harness ACP | Codex app-server | cross-harness experiment |

`C-Mixed` uses the first role in each task as the planner/coordinator and binds the remaining
roles to the Codex app-server. All conditions use the same frozen tasks and seeds. The experiment
is descriptive: it validates the delivery controls and protocol adaptation, not which model is
better.

## Prerequisites

- Node.js >= 20 and pnpm.
- `pytest` available to the Python interpreter used for post-arm hidden tests.
- For full runs: DeepSeek Harness ACP (`dsh`) and Codex app-server (`codex app-server`) available
  and authenticated in the user's environment. Credentials are never written into the repository.
- No credentials are needed for `--dry-run` or replay.

## Commands

```bash
# Validate task selection and mixed configuration; no model calls.
pnpm run experiment:mixed:dry-run

# Full experiment: 3 conditions x 5 tasks x 2 seeds.
pnpm run experiment:mixed

# Recompute the reported table from raw reports; no model calls.
pnpm run experiment:mixed:replay -- benchmarks/results/mixed-harness
```

The wrapper writes one report per condition/seed and an offline replay summary under
`benchmarks/results/mixed-harness/`.

## Reproducibility contract

1. The task suite, seeds, role-to-harness mapping, model IDs, and reasoning level are pinned in
   `config.json`.
2. Raw per-unit reports are retained; the replay script re-derives completion, false completions,
   FCR, verified delivery, audit completeness, and protocol attribution without model calls.
3. Model outputs are stochastic. A fresh run may differ in which units pass, but the configuration,
   metrics, and verification procedure are identical.
4. `C-Mixed` must show roles with both `protocol: "acp"` and `protocol: "app-server"` in their
   role records. Missing protocol attribution is treated as a failed cross-harness handoff.
5. Reports are sanitized before export; no user paths or credentials are retained.
