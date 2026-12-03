# Corrected Core Experiment Summary

Protocol: v3, visible tests are optional internal gates; hidden tests run only after all selected arms persist delivery snapshots.

| Arm | Hidden RawPass | Claimed | FCR | VerifiedDelivery | Role Attribution | Canonical Integrity | Digest | Fail-Closed | Mean wall (s) | Mean LLM calls |
| :-- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| A | 10/10 | 10/10 | 0/10 | 0/10 | 0/10 | 0/10 | 10/10 | 10/10 | 112.8 | 1.00 |
| B1 | 10/10 | 10/10 | 0/10 | 0/10 | 0/10 | 0/10 | 10/10 | 10/10 | 184.6 | 2.40 |
| B2 | 5/10 | 10/10 | 5/10 | 3/10 | 10/10 | 10/10 | 3/10 | 3/10 | 183.4 | 2.40 |
| C | 9/10 | 9/10 | 0/10 | 9/10 | 10/10 | 9/10 | 9/10 | 10/10 | 190.3 | 3.00 |

## Post-hoc B2-guarded Sensitivity Analysis

Rule: `claimedComplete = (mergeStatus !== "conflict") && visibleTestResult.rawPass`.

| Condition | Runs | Conflicts | Claimed | FCR | VerifiedDelivery | Fail-Closed |
| :-- | --: | --: | --: | --: | --: | --: |
| DeepSeek ACP (B2-guarded) | 10 | 6/10 | 4/10 | 0/10 | 4/10 | 10/10 |
| Codex CLI (B2-guarded) | 10 | 7/10 | 3/10 | 0/10 | 3/10 | 10/10 |
| Combined (B2-guarded) | 20 | 13/20 | 7/20 | 0/20 | 7/20 | 20/20 |

Source reports:
- `v3-seed1.json`
- `v3-seed2.json`

Deterministic state-machine ablation: `benchmarks/results/efsm-ablation.json`.
