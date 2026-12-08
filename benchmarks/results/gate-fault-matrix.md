# Deterministic Gate-Fault Matrix

Zero-LLM evidence from existing reproducible generators. This is not a new live ablation.

| Fault | Category | Expected | Observed | Result |
| :-- | :-- | :-- | :-- | :-- |
| `digest-mismatch` | repository artifact | withhold; canonical state unchanged | {"firstAttemptFailed":true,"secondAttemptPublished":false,"canonicalPolluted":false,"failureCode":"[OUTPUT_DIGEST_MISMATCH] materialized output size does not match its manifest"} | PASS |
| `stale-expected-head` | repository CAS | CAS rejects stale update | {"errorCode":"WORKSPACE_LOCK_STALE_HEAD","staleHeadOverwrite":false} | PASS |
| `merge-conflict` | workflow join | conflict fails closed; canonical head unchanged | {"conflictFailClosed":true} | PASS |
| `failed-required-role` | workflow join | failed role stays failed; downstream join blocked | {"finalStatus":"failed","downstreamReady":false,"failedToSkippedDowngrade":false} | PASS |
| `rework-budget` | workflow loop | bounded rework terminates | {"terminated":true,"attempts":2,"unboundedRetry":false} | PASS |
| `crash-resume-duplicate` | publication | resume does not duplicate publication | {"publishedRecords":1,"duplicatePublication":false} | PASS |
| `ref-updated-reconcile` | publication recovery | valid resume publishes once; digest failure stays failed | {"successStatus":"published","successReplayStatus":"published","failureStatus":"failed","failureCode":"OUTPUT_DIGEST_MISMATCH","failureReplayStatus":"failed","tamperedArtifactPublished":false,"reconcilePassed":true} | PASS |
| `illegal-transition-and-path` | contract | illegal publish transition and path escape rejected | {"acceptedIllegalPublish":false,"acceptedPathEscape":false,"refError":"WORKSPACE_PATH_INVALID"} | PASS |

**8/8 pass.**
