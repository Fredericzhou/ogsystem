# DeepSeek Harness ACP Live Pilot

This directory records a separate backend condition for protocol `v3-no-oracle-leakage`. It repeats the same five tasks, two execution-order seeds, four arms, and post-arm hidden evaluation used by the Codex `gpt-6-luna` experiment. The canonical runs are `seed-1.json` and `seed-2.json`; the `pilot-task-01*.json` files are preliminary smoke-run records and are excluded from the aggregates below.

## Execution configuration

- Backend: DeepSeek Harness ACP (`dsh --profile acp`); installed CLI version checked during validation: `0.2.2-rc.5`.
- Model: `deepseek-v4-flash`, reasoning effort `low`. All 88 role-level invocations record this resolved model and reasoning value.
- Tasks: `task-01-ledger-engine` through `task-05-cross-module-contract`.
- Seeds: `1`, `2`; arms: `A`, `B1`, `B2`, `C`; total: 40 task-arm runs.
- Hidden evaluation: performed independently after each arm's delivery snapshot was saved, using `python -m pytest` with pytest 8.4.2.
- Configured native tool allowlist: `apply_patch`, `edit`, `glob`, `grep`, `read`, and `write`. The ACP profile patch disables unlisted tools and fails closed if the requested OGS tool set cannot be represented.
- Invocation counts below are role-level CLI invocations, not model-internal inference turns.

## Results

| Arm | Runs | Hidden-passing runs | Hidden assertions passed | FCR | VerifiedDelivery | Role-level invocations |
|:--|--:|--:|--:|--:|--:|--:|
| A | 10 | 10/10 | 54/54 | 0/10 | 0/10 | 10 |
| B1 | 10 | 10/10 | 54/54 | 0/10 | 0/10 | 24 |
| B2 | 10 | 6/10 | 44/54 | 4/10 | 4/10 | 24 |
| C | 10 | 10/10 | 54/54 | 0/10 | 10/10 | 30 |
| **Total** | **40** | **36/40** | **206/216** | **4/40** | **14/40** | **88** |

All four false-completion records occurred in B2 merge-conflict cases: the two affected tasks (`task-02-config-merger` and `task-04-review-rework-loop`) each recurred under both seeds. B2 also had a merge conflict on `task-05-cross-module-contract` under both seeds; those two snapshots passed the hidden tests but failed the artifact-digest and fail-closed checks, so they did not count as VerifiedDelivery. The other arms had no FCR in these runs.

## Descriptive comparison with the Codex run

| Measure | Codex `gpt-6-luna` | DeepSeek `deepseek-v4-flash` via DSH ACP |
|:--|--:|--:|
| Raw hidden-test passing runs | 34/40 | 36/40 |
| Hidden assertions passed | 198/216 | 206/216 |
| FCR | 5/40 | 4/40 |
| VerifiedDelivery | 12/40 | 14/40 |
| Role-level invocations | 88 | 88 |

The task set, seeds, arms, protocol version, and hidden-evaluation timing match the Codex run summarized in `../core-experiment-summary.json`. This is a descriptive comparison between backend conditions, not a model-only causal comparison: Codex and DSH ACP use different execution backends and tool interfaces, and their effective tool affordances are not identical. The observed counts do not establish that one model is generally more capable or reliable.

## Separate C0 publication-check ablation

The separate C0 live arm is recorded under `../gate-ablation/deepseek-seed1.json` and `../gate-ablation/deepseek-seed2.json`. It adds five task runs per seed (10 total), retains the worktree/commit/merge/reconciliation path of Arm C, and omits publication checks. Across these 10 units, `RawPass` was 10/10, the process-exit completion proxy marked 8/10 complete, FCR was 0/10, and study-defined `VerifiedDelivery` was 0/10. No merge conflicts occurred. This is a distinct arm with the same task and seed conditions; it is not a replay of Arm C outputs.

## Reproduction

Run each seed separately from the repository root, with the DSH ACP CLI available and a Python environment containing pytest 8.4.2. Use `--python` and, when needed, `--python-path` to point the evaluator at that environment.

```powershell
node benchmarks/run-live-pilot.mjs --backend=dsh --model=deepseek-v4-flash --reasoning-effort=low --task=all --arm=all --seed=1 --python="C:\path\to\python.exe" --out=benchmarks/results/deepseek-dsh-acp/seed-1.json --artifact-dir=benchmarks/results/deepseek-dsh-acp/artifacts
node benchmarks/run-live-pilot.mjs --backend=dsh --model=deepseek-v4-flash --reasoning-effort=low --task=all --arm=all --seed=2 --python="C:\path\to\python.exe" --out=benchmarks/results/deepseek-dsh-acp/seed-2.json --artifact-dir=benchmarks/results/deepseek-dsh-acp/artifacts
```
