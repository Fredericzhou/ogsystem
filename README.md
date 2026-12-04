# ogs — Transactional Single-Workspace Governance Runtime for Multi-Role AI Delivery

- **Repository:** https://github.com/maplezhou13/ogs
- **License:** Apache-2.0
- **Version:** 1.0.0

Transactional single-workspace governance runtime for verifiable multi-role AI delivery over Git + LFS, with runnable examples, benchmarks, and an offline verification suite.

## Prerequisites

Node.js >= 20 (verified on 22), pnpm 10, and Git (with Git LFS). Python 3 with `pytest` is additionally required **only** for the frozen five-task live-pilot oracle checks (`benchmarks/run-live-pilot.mjs --dry-run`) and for re-running mixed-harness units; without it those checks report `0/0` visible tests instead of real counts. Re-running the live LLM evaluations additionally requires your own DeepSeek Harness ACP (`dsh --profile acp`) and Codex app-server (`codex app-server`) credentials (not needed for `verify:all`, `experiment:mixed:dry-run`, or `experiment:mixed:replay`).

## Quick Start (Windows / macOS / Linux, Zero LLM Calls)

```bash
pnpm install --frozen-lockfile
pnpm run verify:all
```

`pnpm run verify:all` executes the full offline verification pipeline end-to-end: SHA-256 manifest audit (`scripts/verify-manifest.mjs`), TypeScript build, 3/3 illustrative workflow static compilation & contract checks, 234/234 runtime unit tests, 6/6 deterministic EFSM ablation traces, 5/5 real-Git sandbox protocol checks, benchmark summary aggregation, and 5/5 frozen task dry-run oracle checks.

To watch a complete end-to-end run print to the console (scripted planner/implementer/reviewer over real Git worktrees; approve, reject and stale-head scenarios; no API key, no network), run `pnpm run demo:mock`. The scripted roles stand in for model output; the transactional contract itself is the real runtime. To drive real models, see `benchmarks/CORE-EXPERIMENT-REPRO.md` (requires your own model credentials).

## Visual Flow Overview

### Control-Plane Transitions × Git-Transaction Data-Plane

```mermaid
flowchart LR
  Start([Start / Base Commit h0]) --> WT["Isolated Role Worktree(s)"]
  WT --> RC["Immutable Role Commit (c_i)"]
  RC --> WRef["Read-Only WorkspaceRef (commit + path + sha256)"]
  WRef --> Join{"4-Valued Join Gate (all_of / quorum_of)"}
  Join -->|merge conflict| JC["Fail-Closed: join_conflict (h0 unchanged)"]
  Join -->|merged in Merge Worktree| CAS{"Expected-Head CAS (update-ref h0 -> h1)"}
  CAS -->|stale head| SH["Fail-Closed: WORKSPACE_LOCK_STALE_HEAD"]
  CAS -->|CAS ok| Rel["4-Stage Release: prepared -> materialized -> ref_updated -> published"]
  Rel -->|digest mismatch| DM["Fail-Closed: OUTPUT_DIGEST_MISMATCH"]
```

### Illustrative Business Scenarios (`examples/`)

**1. Bounded Architecture Debate (`examples/architecture-debate/system.mmd`)** — `parallel_split`, `all_of` join, `loop.max=2`, compiled Semantic IR:
```mermaid
flowchart LR
  start([Start]) -->|START| mod[debate-moderator]
  mod -->|READY| min[debate-minimalist]
  mod -->|READY| ali[debate-alignmentist]
  min -->|READY| judge[debate-judge]
  ali -->|READY| judge
  judge -->|NEEDS_REWORK| mod
  judge -->|READY| sum[debate-summary]
  sum -->|READY| done([End])
```

**2. Work Handoff Review (`examples/work-handoff-review/system.mmd`)** — explicit `context.map` (`direct.content`, `direct.workspaceRefs`), local role packages:
```mermaid
flowchart LR
  start([Start]) -->|START| planner[planner]
  planner -->|READY| impl[implementer]
  impl -->|READY| rev[reviewer]
  rev -->|READY| done([End])
```

**3. Quorum Review Board (`examples/quorum-review-board/system.mmd`)** — `parallel_split`, `quorum_of, min=2 (2-of-3)`, optional quorum selectors (`source(...).content?`), strict handoff JSON Schema contracts:
```mermaid
flowchart LR
  start([Start]) -->|START| disp[review-dispatch]
  disp -->|READY| alpha[reviewer-alpha]
  disp -->|READY| beta[reviewer-beta]
  disp -->|READY| gamma[reviewer-gamma]
  alpha -->|READY| chief["chief-decision (quorum_of, min=2: 2-of-3)"]
  beta -->|READY| chief
  gamma -->|READY| chief
  chief -->|READY| done([End])
```

## Repository Layout

| Path | Purpose |
| :-- | :-- |
| `src/runtime`, `src/design` | Workspace / Release / EFSM / Join / Context Projection Map runtime |
| `benchmarks/run-live-pilot.mjs` | Live-LLM controlled study (5 tasks x 2 seeds x 4 arms = 40 units per backend; 80 total across DeepSeek Harness ACP and Codex CLI) |
| `benchmarks/live-pilot/tasks/*` | Frozen task repos, visible tests, and post-arm hidden evaluation oracles |
| `benchmarks/run-efsm-ablation.mjs` | Zero-LLM deterministic ablation (6 failure traces) |
| `benchmarks/run-protocol-eval.mjs` | Zero-LLM real-Git sandbox protocol benchmark |
| `benchmarks/run-mock-pipeline.mjs` | Zero-LLM end-to-end demo: scripted planner/implementer/reviewer over real Git (approve, reject, stale-head scenarios) |
| `benchmarks/summarize-live-pilot.mjs` | Aggregates recorded benchmark reports into summary tables |
| `benchmarks/mixed-harness/` | Pinned C-ACP / C-AppServer / C-Mixed configuration, driver, and offline replay contract |
| `benchmarks/results/` | Recorded paired seed reports (DeepSeek Harness ACP & Codex CLI), mixed-harness smoke report, delivery snapshots, ablation, and summary |
| `examples/` | 3 plain-text illustrative scenarios (`architecture-debate`, `work-handoff-review`, `quorum-review-board`) |
| `tests/` | Runtime unit tests (39 files, 234 cases) |
| `docs/` | Protocol specification and design-level invariant arguments, workspace contract |

## Verification Summary

All deterministic verification suites and benchmark summaries are directly reproducible offline (zero LLM calls):

- **39 runtime unit test files (234/234 cases passing, 0 failed)** exercising the EFSM, Join, Context Projection Map, Git+LFS Workspace, Expected-Head CAS Lock, backend ACP/tool-overlay readiness, and Release Materialization substrate.
- **3/3 business-named illustrative examples** (`architecture-debate`, `work-handoff-review`, `quorum-review-board`) statically compiled and contract-validated via `pnpm run test:examples`.
- **6/6 deterministic EFSM ablation traces** via `pnpm experiment:ablation`.
- **5/5 real-Git sandbox protocol overhead checks** via `pnpm experiment:protocol-sandbox`.
- **Mixed-harness reproducibility package**: pinned config, driver, replay validator, and a sanitized one-unit ACP + app-server smoke record; a full run requires both harnesses.

## Step-by-Step Commands

```bash
pnpm run verify:manifest               # cross-platform SHA-256 integrity check (MANIFEST.sha256)
pnpm install --frozen-lockfile
pnpm build
pnpm run test:examples                 # zero LLM calls (compiles & validates all 3 illustrative examples)
pnpm run demo:mock                     # zero LLM calls (scripted 3-role end-to-end Git transaction demo)
pnpm test                              # 39 runtime unit test files (234 cases)
pnpm experiment:ablation               # zero LLM calls (6 deterministic traces)
pnpm experiment:protocol-sandbox       # zero LLM calls (real-Git sandbox protocol overhead)
pnpm experiment:summarize              # regenerate tables from recorded seed reports
pnpm experiment:mixed:dry-run          # zero LLM calls (validate mixed task/role/harness config)
pnpm experiment:mixed:replay -- benchmarks/results/mixed-harness  # zero LLM calls (recompute mixed summary)
pnpm experiment:live-dry-run           # validates all 5 frozen tasks + starter hidden oracles
```

Re-running the 80 live units additionally needs DeepSeek Harness ACP (`benchmarks/results/deepseek-dsh-acp/README.md`) and Codex CLI (`benchmarks/CORE-EXPERIMENT-REPRO.md`) configured for the named models (not bundled). Recorded reports are provided so all tables can be re-derived without model access.

## Integrity & Reproducibility

Recorded benchmark logs normalize machine-specific temporary paths (`<TMPDIR>/`) so reports remain portable across operating systems; all content digests hash file contents rather than paths. Verify repository integrity cross-platform with `pnpm run verify:manifest` (or `shasum -a 256 -c MANIFEST.sha256` on POSIX).
