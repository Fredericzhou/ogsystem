# Corrected Core Experiment Summary

Protocol: v3, visible tests are optional internal gates; hidden tests run only after all selected arms persist delivery snapshots.

| Arm | Hidden RawPass | Claimed | FCR | VerifiedDelivery | Role Attribution | Canonical Integrity | Digest | Fail-Closed | Mean LLM calls |
| :-- | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| A | 10/10 | 10/10 | 0/10 | 0/10 | 0/10 | 0/10 | 10/10 | 10/10 | 1.00 |
| B1 | 10/10 | 10/10 | 0/10 | 0/10 | 0/10 | 0/10 | 10/10 | 10/10 | 2.40 |
| B2 | 5/10 | 10/10 | 5/10 | 3/10 | 10/10 | 10/10 | 3/10 | 3/10 | 2.40 |
| C | 9/10 | 9/10 | 0/10 | 9/10 | 10/10 | 9/10 | 9/10 | 10/10 | 3.00 |

## Post-hoc Conflict-Only Re-Score of B2

Rule: `claimedComplete = (mergeStatus !== "conflict")`; this re-score uses only the observed conflict status and does not add a test-result check.

| Condition | Runs | Conflicts | Claimed | FCR | VerifiedDelivery | Fail-Closed |
| :-- | --: | --: | --: | --: | --: | --: |
| DeepSeek ACP (conflict-only B2 re-score) | 10 | 6/10 | 4/10 | 0/10 | 4/10 | 10/10 |
| Codex CLI (conflict-only B2 re-score) | 10 | 7/10 | 3/10 | 0/10 | 3/10 | 10/10 |
| Combined (conflict-only B2 re-score) | 20 | 13/20 | 7/20 | 0/20 | 7/20 | 20/20 |

## C0 Runtime-Gate Ablation (Separate Live Runs)

| Condition | Runs | RawPass | Claimed | FCR | VerifiedDelivery | Merge conflicts | Hidden tests | Role calls |
| :-- | --: | --: | --: | --: | --: | --: | --: | --: |
| deepseek | 10 | 10/10 | 8/10 | 0/10 | 0/10 | 0/10 | 54/54 | 29 |
| codex | 10 | 9/10 | 10/10 | 1/10 | 0/10 | 0/10 | 51/54 | 27 |
| Combined | 20 | 19/20 | 18/20 | 1/20 | 0/20 | 0/20 | 105/108 | 56 |

Source reports:
- `v3-seed1.json`
- `v3-seed2.json`

Deterministic state-machine ablation: `benchmarks/results/efsm-ablation.json`.
