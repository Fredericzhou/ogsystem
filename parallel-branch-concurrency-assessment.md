# Branch Concurrency Assessment and Release Gates

## Current conclusion

Physical branch concurrency is implemented. When `maxInFlight > 1`, a bounded worker pool executes branch model calls concurrently. State commits, Join activation, and final aggregation still pass through a serialized write boundary. `maxInFlight = 1` remains serial compatible.

Automated regression now covers real overlap and limits for `maxInFlight = 2/4/8`, serial compatibility, worker pool and semaphore behavior, artifact sealing, Git worktree and merge paths, failed branches, and basic recovery. Build, core Node tests, and Team Site interaction tests pass.

The `branch_dispatch_summary` event records `configuredMaxInFlight`, `peakExecutions`, and `physicalConcurrencyObserved`. The run page should present these as “configured limit”, “observed peak”, and “execution mode”; technical event names belong in diagnostics.

## Remaining release gates

### CAS conflict recovery

The commit path reads state, plans a transition, writes a checkpoint and events, and then commits state. A `StateVersionConflictError` currently sends the branch to infrastructure failure; it does not yet reread the latest state, replan, and retry a bounded number of times. The in-process commit lock makes conflicts uncommon for one Run, but multi-process or external state writers still need a retry policy or an explicit fail-closed recovery action.

### Checkpoint, event, and state crash windows

These persistence operations are not one transaction. A crash can leave a checkpoint or committed state without the complete audit event set, especially `branch_commit_linearized`. Recovery needs to repair missing linearization evidence, with fault injection for checkpoint, event, and state commit windows.

### Pause and cancel semantics

`RunControl` uses cooperative draining: it stops later scheduling, while a model call that has already started continues until the current call ends and then converges safely. The UI must say “waiting for active branches to finish”. Immediate cancellation requires an AbortController or equivalent cancellation bridge for each Backend and separate acceptance tests.

### Parallel artifact sealing

The MVP has one immutable artifact bundle per Run. If multiple parallel Roles declare artifacts directly, the second seal is rejected; a Join/Merge Stage should submit the single bundle. Add submit-time preflight and a user-facing recovery action. Keep the raw sealing error in technical details.

### Capacity and queueing

Effective concurrency is bounded by per-Run `maxInFlight`, process-wide 64, and per-Backend 16. The configured value can therefore exceed the observed peak. The run page should show the observed peak and say when branches waited for capacity.

## Acceptance status

### Passed

- [x] Default and invalid `maxInFlight` validation.
- [x] Real model-call overlap with configured and system bounds.
- [x] Serial compatibility with `maxInFlight = 1`.
- [x] Basic session, execution staging, and Git worktree isolation.
- [x] Idempotent result and Join foundation.
- [x] Single-branch failure, multi-branch execution, and basic recovery regression.

### Required before production sign-off

- [ ] CAS conflict injection and bounded reread/replan retry, or a documented fail-closed recovery path.
- [ ] Recovery and compensation-event tests for each checkpoint, event, and state commit crash window.
- [ ] Combined concurrent Git Join, conflict, and resume tests.
- [ ] Submit-time preflight and user recovery for concurrent artifact sealing.
- [ ] Long model-call pause/cancel and Backend 429 throttling acceptance.
- [ ] Cross-Run shared capacity queueing and metric acceptance.

## Release statement

It is valid to say that physical branch concurrency is supported because overlap, limits, and serialized commit behavior have been verified. Production-grade concurrency recovery and diagnostics should not be signed off until the remaining gates above are complete.

