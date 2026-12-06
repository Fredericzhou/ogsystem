# C0 Runtime-Gate Ablation Summary

C0 is a live arm, not a post-hoc re-scoring. It keeps C's isolation, commit, merge, and reconciliation path but omits the runtime publication gate. Visible tests are recorded but do not control completion, which is based on successful role-process exit. Hidden tests are run after snapshots are saved.

| Condition | Runs | RawPass | Claimed | FCR | VerifiedDelivery | Merge conflicts | Hidden tests | Role calls |
| :-- | --: | --: | --: | --: | --: | --: | --: | --: |
| DeepSeek ACP | 10 | 10/10 | 8/10 | 0/10 | 0/10 | 0/10 | 54/54 | 29 |
| Codex CLI | 10 | 9/10 | 10/10 | 1/10 | 0/10 | 0/10 | 51/54 | 27 |
| Combined | 20 | 19/20 | 18/20 | 1/20 | 0/20 | 0/20 | 105/108 | 56 |

The C0 comparison is interpreted together with Arm C and is reported as an ablation of the runtime publication gate. It does not replace the primary C result or the post-hoc conflict-only re-score of B2.
