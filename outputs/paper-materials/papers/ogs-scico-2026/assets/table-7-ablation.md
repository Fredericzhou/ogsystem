| Scenario ID | Target failure mode | Unguarded imperative path | OGS contract response | Invariant protected |
| --- | --- | --- | --- | --- |
| `sc-01-toctou` | Stale-head race condition | Silently overwrites concurrent commit | `ExpectedHeadMismatchError` via CAS compare-and-swap | Write-isolation / No-lost-update |
| `sc-02-replay` | Crash-resume replay hazard | Re-executes mutated state without verification | Digest-verified recovery; reuses immutable checkpoint | Idempotency / State integrity |
| `sc-03-sticky-join` | Partial join failure recovery | Continues execution with incomplete data | Four-valued sticky `failed` latch; halts downstream | Fail-closed Join monotonicity |
| `sc-04-illegal-ref` | Context map field poisoning | Passes unvalidated fields across Roles | Closed schema validation; rejects undeclared keys | Field-level least-privilege |
| `sc-05-loop-budget` | Infinite agent loop exhaustion | Consumes unlimited LLM/compute budget | Bound-checked loop budget triggers `Terminated` event | Bounded termination |
| `sc-06-post-digest` | Corrupted release publication | Distributes tainted build artifacts | Four-stage materialization halts on digest mismatch | Artifact authenticity |
