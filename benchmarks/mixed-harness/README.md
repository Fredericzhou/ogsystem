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
better. The full design is 3 conditions x 5 tasks x 2 seeds = 30 units (10 per condition).

## Status

A full 30-unit run completed with 10/10 verified deliveries in each condition. Per-unit reports
are in `benchmarks/results/mixed-harness/` and the offline summary is in
`benchmarks/results/mixed-harness/replay/`. The earlier one-unit smoke record is retained under
`benchmarks/results/mixed-harness/smoke/`.

## Prerequisites

- Node.js >= 20 and pnpm.
- `pytest` available to the Python interpreter used for post-arm hidden tests. If it is not on
  `PATH`, pass `--python <interpreter>`; the driver checks this before any model call and fails
  early instead of recording empty test results.
- For full runs: DeepSeek Harness ACP (`dsh`) and Codex app-server (`codex app-server`) available
  and authenticated in the user's environment. Credentials are never written into the repository.
- No credentials are needed for `--dry-run` or replay.

## Recorded environment

The archived 30-unit pilot was produced on Windows 11 (NT 10.0.26300), x64, with
Node.js 22.22.0, pnpm 10.33.2, Python 3.12.13, pytest 8.4.2, Codex CLI 0.172.0,
and DeepSeek Harness 0.2.2-rc.5 (ACP). Model-service snapshots are not controlled
by this repository. This is a reproduction record, not a version requirement.

## Commands

```bash
# Validate task selection, pytest availability, and all three condition definitions; no model calls.
pnpm run experiment:mixed:dry-run -- --python <interpreter>

# Full experiment: 3 conditions x 5 tasks x 2 seeds = 30 units.
pnpm run experiment:mixed -- --python <interpreter>

# Resume after an interruption: reuse reports that already exist, run only missing units.
pnpm run experiment:mixed -- --python <interpreter> --resume

# Recompute the per-condition table from raw reports; no model calls.
pnpm run experiment:mixed:replay -- benchmarks/results/mixed-harness
```

The wrapper writes one report per condition/seed and an offline replay summary under
`benchmarks/results/mixed-harness/`. A report carries its `conditionId`, so replay can group the
three conditions even though every condition runs arm `C`.

## Reproducibility contract

1. The task suite, seeds, role-to-harness mapping, and model IDs are pinned in
   `config.json`. Reasoning level uses each harness's default unless
   `config.reasoningEffort` explicitly overrides it.
2. Raw per-unit reports are retained. The replay script groups results by `conditionId`,
   re-derives completion, false completions, FCR, verified delivery, audit completeness, and
   protocol attribution without model calls, and writes a per-condition summary. Replay reads the
   archived `rawPass` field; it does **not** re-execute hidden tests or re-check model-service
   behaviour.
3. FCR is false completions divided by claimed completions: of the runs the system reported
   complete, how many failed the independent post-snapshot tests.
4. Model outputs are stochastic. A fresh run may differ in which units pass, but the configuration,
   metrics, and verification procedure are identical.
5. `C-Mixed` must show roles with both `protocol: "acp"` and `protocol: "app-server"` in their
   role records; a single-harness control must show exactly one protocol. Missing or inconsistent
   protocol attribution is treated as a failed cross-harness handoff.
6. Reports are sanitized before export; no user paths or credentials are retained.
