# A State-Machine-Governed Transactional Runtime for Auditable Multi-Role AI Collaboration

**Author:** Feng Zhou  
**Affiliation:** Independent Researcher, Shanghai, China  
**ORCID:** [https://orcid.org/0009-0009-6089-971X](https://orcid.org/0009-0009-6089-971X)  
**Corresponding author:** zhoufeng_nuaa@163.com  
**Status:** Original Software Publication (OSP) manuscript; public repository: [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs) (`v1.0.0`); archival Zenodo DOI assigned upon acceptance.

## Abstract

In regulated and file-based multi-role AI workflows, unconstrained conversational collaboration exposes shared repositories to concurrent overwrites, unverified handoffs, and silent merge failures. This article presents an open-source, state-machine-governed transactional runtime that provides a reusable, offline-auditable delivery contract inside one version-controlled workspace per project. Separating Business, Technical Binding, Execution, and Evidence responsibilities, the runtime combines compiled Extended Finite-State Machine (EFSM) role contracts and bounded concurrent workflow controls with an Execution Layer that exclusively mediates per-role Git Worktree commits, SHA-256 handoff digests, expected-head compare-and-swap (CAS) canonical updates, and staged fail-closed release publication alongside control-plane write-ahead logs. Across an 80-unit descriptive live-LLM study exercising the delivery contract over two backends (DeepSeek Harness ACP and Codex CLI; five tasks, two execution-order seeds, 40 units each), naive worktree merging (Arm B2) marked all 13 conflicting units complete under its process-exit proxy, yielding 9/20 false completions, all on conflict units; the runtime reconciled 12/13 conflicts, withheld the one remaining build-artifact conflict fail-closed, and published 19/19 verified releases passing the post-arm oracle—reflecting bounded reconciliation and conflict withholding rather than release gating alone. Compiled EFSM, Join, and projection invariants are verified deterministically across six zero-LLM fault traces (6/6 blocked) and a 234-test Apache-2.0 offline suite.

**Keywords:** large language models; multi-agent systems; workflow orchestration; transactional systems; software verification; provenance tracking

## 1. Motivation and Significance

Multi-role AI systems are increasingly used on shared project files in software engineering, technical analysis, and structured review. In regulated enterprise environments—such as financial software delivery, compliance reporting, and high-assurance engineering—organizations can be reluctant to deploy chat-driven multi-role AI into production change workflows because opaque conversational loops lack enforceable role-level segregation of duties, integrity-checkable artifact provenance, and fail-closed release controls. In these workflows, each Role needs a clear responsibility boundary, a restricted set of tools, isolated file access that does not overwrite concurrent peers, and a verifiable way to pass outputs downstream. Unlike conventional distributed compute nodes that fail through explicit crashes, LLM-based Roles can produce silent semantic errors. A common failure mode is *false completion reporting*, in which a Role reports that a task is done even though the repository fails tests, drops edits from a parallel Role, or lacks a valid commit; this article operationalizes it as the **False Completion Rate (FCR)**, defined as the fraction of runs claiming completion despite failing verification.

Recent large-scale empirical studies substantiate these structural failure risks. An analysis of more than 1,600 annotated traces across seven multi-agent frameworks (MAST) [1] found that failures stem predominantly from specification drift, inter-agent misalignment, and premature task-verification termination rather than isolated model errors; similarly, a systematic scaling study across 260 configurations and five canonical agent topologies [2] reported trace-level error amplification up to 17.2× in uncoordinated multi-agent setups (versus 4.4× under centralized coordination) alongside wide task-dependent performance variance. Consequently, inter-agent natural-language review is not a reliable trust anchor because models can agree with an incorrect claim instead of checking repository state. Branch isolation alone is also insufficient. When parallel Roles edit files in separate Git Worktrees and merge back with an unguarded `git merge`, a merge conflict aborts integration, yet an unconstrained runner may still report completion or leave a partially merged tree exposed. Reliable multi-role delivery therefore depends on external, model-independent repository facts (immutable commit hashes, cryptographic content digests, atomic reference updates, and automated verification checks) tied directly to the control plane.

Existing frameworks and recent studies address parts of this problem across three complementary layers:

- **Role-based and conversational/SOP multi-agent frameworks:** Virtual software-company and conversational frameworks such as ChatDev [3], MetaGPT [4], and AutoGen [5] decompose complex tasks across specialized roles using multi-turn chat chains, structured standard operating procedures (SOPs), or programmable multi-agent conversations to curb cascading hallucinations. While effective for organizing role communication and intermediate design artifacts, these systems still rely on natural-language consensus and shared-directory writes rather than isolated Git Worktrees, cryptographic handoff digests, CAS concurrency control, or fail-closed release gates.
- **Control-flow and FSM orchestration frameworks:** Graph-stepping engines such as LangGraph [6] support cyclic transitions and node-level checkpointing, and state-driven architectures such as StateFlow [7] and MetaAgent [8] model prompt turns or role transitions as finite-state machines. These systems add procedural structure over open-ended conversational loops, but controlling prompt turns does not govern concurrent file mutations, branch-merge races, stale-head overwrites, or release integrity. Graph-level recursion limits also count raw execution steps rather than business-level role contracts or four-valued fan-in states.
- **Workspace isolation, SE-agent benchmarks, and auditability platforms:** Repository-level benchmarks such as SWE-bench [9], agent-computer interfaces such as SWE-agent [10], and developer platforms such as OpenHands [11] provide sandboxed environments and test harnesses for software engineering agents. Recent 2026 studies and systems sharpen adjacent parts of the problem: OverclaimBench [19] measures completion overclaiming against execution transcripts without providing a runtime; STORM-style analyses [12], Auditable Agents [13], and TraceDev [14] document worktree integration failures, auditability gaps, and requirement-to-code traceability; Aegis OS [20] shifts agent authorization to OS-level copy-on-write (CoW) sandboxes, transactional shadow workspaces, diff3 merge gating, and content-addressable storage; and FCoP [21] coordinates multi-agent handoffs via a filesystem Markdown ledger without Git commit addressing or lock-guarded ref updates. Distinct from Aegis OS and FCoP, the present software contributes compiled EFSM role contracts, expected-head compare-and-swap canonical ref updates, fail-closed `ReleaseRecord` evidence chains, and commit-addressed Git provenance for offline auditing.

The runtime presented in this article bridges these layers by introducing an executable, fail-closed workspace and release contract beneath multi-role collaboration. Without claiming to solve LLM semantic reliability or reduce inference cost, it treats every Role output as an untrusted input requiring verification and constrains multi-role collaboration within a verifiable, auditable, and attributable delivery boundary. Building on workflow synchronization patterns [15], staged Saga publication [16], fencing-token locks [17], and cryptographic provenance [18], the contribution lies in the protocol properties enforced across a single workspace per project—separating per-Role working directories, identifying artifacts by immutable commits and digests, guarding canonical ref updates with expected-head CAS, and gating delivery on fail-closed release checks—supported by compiled EFSM role contracts and bounded concurrent workflow controls. In the current local single-host implementation, Git (with Git LFS for large binaries) serves as the engineering realization substrate rather than an independent contribution, packaged as a modular TypeScript/Node.js runtime with an offline deterministic testbed.

## 2. Software Description

### 2.1 Four-Layer Software Architecture

The runtime partitions responsibilities and authority across four layers (Figure 1) so that workflow declarations, backend bindings, authoritative workspace mutations, and audit records are decoupled. Enforcement rests on concrete runtime mechanisms rather than the layering diagram alone: the Business and Technical Binding layers compile and freeze contracts before execution, the Execution Layer exclusively mediates Role Worktree commits, canonical CAS locking, and release publication, and the Evidence Layer persists independently verifiable artifacts. Command-line interfaces, read-only trace inspectors, and external workbenches act strictly as cross-layer operational projections rather than a fifth architectural layer.

```mermaid
flowchart TB
  subgraph B[Business Layer]
    R[Role Contracts: Persistent role schemas]
    F[Compiled Semantic IR]
    J[Join, Loop, Review, Context Projection]
  end
  subgraph T[Technical Binding Layer]
    H[Execution Binding Template]
    A[Backend, Model, allowedTools, EnvironmentIntent]
  end
  subgraph X[Execution Layer]
    P[EffectiveEnvironmentPolicy Resolution]
    G[Git + LFS, Isolated Worktree, Lock/CAS]
    M[Merge Worktree, Recovery, Release Materialization]
  end
  subgraph E[Evidence Layer]
    C[WAL Checkpoints and Events]
    V[Commit Provenance and Digest Verification]
    L[EvidenceManifest and ReleaseRecord]
  end
  R --> F --> J
  J --> H --> A --> P
  P --> G --> M --> L
  G --> V --> L
  P --> C
```

1. **Business Layer (Workflow & Role Specification Layer):** Declares Role Contracts (durable role specifications decoupled from transient model sessions), compiled Semantic IR workflows from a restricted Mermaid subset, closed-world LTS business events (`READY`, `APPROVED`, `REJECTED`, `NEEDS_REWORK`, `BLOCKED`, plus system events `START` and `ERROR`), Join policies, bounded loop budgets, and optional Context Projection Maps for cross-role handoffs. Static compilation verifies that nodes bind to valid Role Contracts, directed cycles declare finite iteration caps and exhaustion routes, and Join prerequisites are explicit—preventing unbounded rework loops and illegal transitions before runtime, and enforcing declared field and `WorkspaceRef` boundaries wherever a Context Projection Map is configured (when omitted, downstream Roles receive upstream direct summary content without exposing `WorkspaceRef` values).
2. **Technical Binding Layer:** Maps each Role Contract to an Execution Binding Template specifying the execution backend, model, `allowedTools`, and `EnvironmentIntent`. Before any Role executes, the runtime resolves `verifiedTools` independently and freezes an `EffectiveEnvironmentPolicy`, enforcing startup capability-snapshot and resource-boundary checks (`allowedTools ⊆ verifiedTools`) via `resolveEffectiveTools` (invoked by `createEffectiveExecutionPolicy`). Runtime tool restriction is delegated to each backend's native tool allowlist or sandbox mode (such as DeepSeek Harness ACP profile overlays, OpenCode tool maps, Pi `--tools` flags, or Codex sandbox profiles); any unverified tool fails startup readiness, and any tool subset that a backend adapter cannot enforce (such as write-only `apply_patch` on Codex or indivisible search tools on DeepSeek Harness ACP) is rejected fail-closed before dispatching a model call.
3. **Execution Layer:** Exclusively handles all authoritative repository and filesystem mutations in the local single-host Git environment. Each Role executes inside a Framework-managed Git Worktree created from a fixed `baseCommit`. Importantly, Git Worktrees separate per-Role working directories (and per-worktree `HEAD` state) to avoid concurrent in-place file overwrites, while sharing the common object store and repository-level refs; a Worktree is therefore workspace isolation rather than an OS security sandbox. Access restrictions on Role actions rest on the backend adapter's tool allowlists and sandbox policies (Technical Binding Layer), whereas concurrent protection of canonical reference updates and release publication rests on routing canonical ref updates, expected-head CAS locking, and staged release operations exclusively through the Execution Layer. Graph stepping is delegated to LangGraph [6] beneath the contract boundary, while the runtime persists its own write-ahead log (`events.ndjson`) before compare-and-swap updates to `state.json`.
4. **Evidence Layer:** Captures checkpoints, validated event digests, commit provenance, `EvidenceManifest` records, and `ReleaseRecord` states to establish a dual, offline-auditable evidence chain. An auditor or read-only trace inspector can verify a run post hoc by correlating control-plane write-ahead records in `events.ndjson` (`payloadDigest`) with data-plane immutable Git commits (`WorkspaceRef` SHA-256 digests), `EvidenceManifest`, and `ReleaseRecord` (`outputDigest` and `failureCode`) without re-running or trusting any LLM.

### 2.2 Core Data Contracts and Runtime API Surface

All cross-boundary objects are schema-validated at runtime before crossing Role or publication boundaries:

- **`WorkspaceRef`:** An immutable, read-only pointer containing `schemaVersion`, `workspaceId`, a full 40- or 64-hex Git `commit` SHA, a normalized repository-relative `path`, and a cryptographic `digest` (`sha256:<64-hex>`). Symbolic refs, branch names, uncommitted files, symlink escapes, path traversals (`..`), and digest mismatches are rejected fail-closed by `assertWorkspaceRef` and `readWorkspaceRef`. By default, `HandoffProjection` exposes no `WorkspaceRef` values (`workspaceRefs: []`); references cross a Role boundary only when explicitly authorized by a Context Projection Map.
- **`CanonicalWorkspaceLock`:** Serializes authoritative canonical-ref mutations via an atomic exclusive-create (`wx`) lockfile recording `workspaceId`, `owner`, ISO `leaseUntil`, monotonically increasing `fencingToken` ($\ge 1$), and `expectedCanonicalHead`. Any concurrent commit that advances HEAD invalidates the expected head and fails closed with `WORKSPACE_LOCK_STALE_HEAD`.
- **`ReleaseRecord`:** Binds an immutable `releaseCommit` and `expectedCanonicalHead` to verified `materializationManifestDigest`, `outputDigest`, `status`, optional `downloadReference`, and `failureCode`. The validator `assertRelease` enforces that `prepared` and `failed` records never carry a `downloadReference`, while `materialized`, `ref_updated`, and `published` records must carry verified manifest and output digests together with a `downloadReference`.

Table 1 summarizes the core runtime components, representative TypeScript modules in `src/runtime/`, and enforced fail-closed invariants.

| Runtime Component | Primary Module(s) (`src/runtime/`) | Enforced Invariants & Fail-Closed Guarantees |
| :--- | :--- | :--- |
| Workspace & Release Contracts | `workspace-contracts.ts` | Enforces immutable commit/path/SHA-256 `WorkspaceRef`, `EvidenceManifest`, and `ReleaseRecord` schemas; blocks premature `downloadReference` exposure. |
| Canonical CAS Locking | `workspace-lock.ts` | Atomic exclusive-create (`wx`) lock with monotonic fencing tokens and expected-head CAS to reject stale canonical heads and concurrent lock contention. |
| Worktree Coordination | `workspace-coordinator.ts` | Manages isolated Role and Merge Worktree lifecycles, digest-checked content reads, canonical ref updates, and evidence manifest emission. |
| Staged Release Materialization | `workspace-release.ts` | Executes the four-stage release state machine; rejects symlinks, case-colliding paths, and digest mismatches while supporting post-CAS reconciliation. |
| Four-Valued Join Policy | `join-policy.ts`, `graph-mode-registry.ts` | Evaluates `all_of` and `quorum_of` synchronization over four-valued source states with sticky-failure monotonicity and decoupled timeout/failure policies. |
| Bounded Loop Control | `loop-budget.ts`, `graph-runtime-state.ts` | Enforces compiled per-role and lineage-scoped iteration caps (`loop.max`) to terminate unbounded rework cycles deterministically. |
| Closed-World Event Gate | `event-contract.ts` | Enforces closed-world LTS event membership, JSON Schema payload checks, writable field whitelists, and SHA-256 `payloadDigest` recording. |
| Tool & Handoff Policy | `policy-contracts.ts`, `execution-policy.ts` | Freezes Execution Binding Templates, verifies backend tool subsets (`allowedTools ⊆ verifiedTools`), and validates declared Context Projection Maps before execution. |

### 2.3 End-to-End Transaction Lifecycle, Four-Valued Join, and Staged Release

Figure 2 illustrates a complete multi-role workspace transaction from isolated worktree preparation through verified publication.

```mermaid
sequenceDiagram
  participant G as Runtime / Coordinator
  participant W1 as Role Worktree A
  participant W2 as Role Worktree B
  participant M as Merge Worktree
  participant L as Canonical Lock (CAS)
  participant R as WorkspaceReleaseService

  G->>W1: prepare(baseCommit)
  G->>W2: prepare(baseCommit)
  W1->>G: commit() -> roleCommit_A, WorkspaceRef
  W2->>G: commit() -> roleCommit_B, WorkspaceRef
  G->>M: merge([roleCommit_A, roleCommit_B])
  alt Merge conflict
    M-->>G: join_conflict (canonical HEAD unchanged)
  else Clean or bounded-reconciled merge
    M-->>G: mergeCommit
    G->>R: prepare(releaseCommit=mergeCommit)
    G->>R: materialize() + verify SHA-256 & LFS digests
    G->>L: acquireCanonicalWorkspaceLock(expectedCanonicalHead)
    L-->>G: lock(fencingToken) or WORKSPACE_LOCK_STALE_HEAD
    G->>G: updateCanonicalRef(mergeCommit)
    G->>R: markRefUpdated() -> publish()
    R-->>G: ReleaseRecord(status="published", downloadReference)
  end
```

For parallel fan-in, each declared Join source tracks a four-valued status scoped to a run, lineage, and loop iteration:

$$
S_{\text{src}} \in \{\text{pending}, \text{arrived}, \text{skipped}, \text{failed}\}.
$$

`resolveJoinPolicy` supports `all_of` (requiring all configured sources to satisfy the policy; a required `skipped` source blocks activation) and `quorum_of(K)` (activating once $K$ unique sources arrive without letting late arrivals rewrite committed state). Source failure policy (`wait`, `fail`, `quorum_continue`) is separated from timeout action (`fail`, `quorum_continue`, `pause`, `terminate`). To preserve failure visibility, `mergeJoinSourceStatus` enforces sticky-failure monotonicity: once a source enters `failed`, a later `skipped` or `pending` update cannot downgrade it.

When candidate commits merge cleanly in the isolated Merge Worktree, `WorkspaceReleaseService` executes a four-stage state machine (Figure 3). Materialization and SHA-256/LFS digest checks run *before* the expected-head CAS ref update. Intermediate `materialized` and `ref_updated` records persist `downloadReference` internally while `prepared` and `failed` records omit it; only after expected-head CAS succeeds and the state reaches `published` does the runtime return the `ReleaseRecord` as a published delivery. A `failed` `ReleaseRecord` is an immutable technical-transaction terminal state for that `releaseId` (distinct from business-layer `REJECTED` or `NEEDS_REWORK` decisions, and from per-source Join failures), recording a single `ReleaseFailureCode` (`STALE_CANONICAL_HEAD`, `CANDIDATE_INVALID`, `MATERIALIZATION_FAILED`, `OUTPUT_DIGEST_MISMATCH`, `RELEASE_STORE_UNAVAILABLE`, or `RELEASE_RECONCILIATION_FAILED`) so any retry requires a new `releaseId`, whereas a post-CAS store interruption before entering `failed` can enter explicit reconciliation via `reconcileRelease`.

```mermaid
stateDiagram-v2
  [*] --> prepared
  prepared --> materialized: verify manifest and output digest
  materialized --> ref_updated: expected-head CAS succeeds
  ref_updated --> published: record publication
  prepared --> failed
  materialized --> failed
  ref_updated --> failed: reconciliation fails
  published --> [*]
  failed --> [*]
```

### 2.4 Modular Decoupling and Offline Verifiability

The software is structured around two architectural design principles that separate governance guarantees from runtime adapters and model providers (version, licensing, and environment metadata are summarized in Table 3):

- **Strict kernel decoupling:** The core TypeScript governance kernel—comprising `src/runtime/` (summarized in Table 1), `src/design/`, `src/business-events.ts`, `src/context-selector.ts`, JSON schemas (`schemas/`), and the supplementary protocol specification and design-level invariant arguments (`docs/paper/formal-model-and-proofs.md`)—isolates all transactional invariants behind explicit contract ports over six minimal dependencies (`@langchain/core`, `@langchain/langgraph`, `@opencode-ai/sdk`, `ajv`, `tslib`, and `yaml`). Because graph steppers, LLM execution backends, and read-only operational views sit outside these ports, each can be swapped or upgraded without weakening workspace, handoff, or release invariants.
- **Offline verifiability by design:** The companion verification suite—three business-named workflow examples, a deterministic scripted mock pipeline, the frozen five-task benchmark harness, the zero-LLM EFSM ablation and real-Git protocol sandbox evaluators, and `39` runtime unit test files (`234` cases)—exercises the exact compiled runtime modules with zero LLM calls, enabling reproducible offline safety auditing across platforms.

## 3. Illustrative Example

To illustrate how developers define, compile, and verify a bounded multi-role workflow, this section walks through the self-contained parallel-debate example in `examples/architecture-debate/system.mmd`, paired with the global governance policy file (`laws.json`, which sets `maxTransitions: 12`):

```mermaid
flowchart TD
%% system.id=architecture.debate
%% system.version=1.0.0
%% law.global=law.debate.base
%% role.mode.debate-moderator=parallel_split
%% join.mode.debate-judge=all_of
%% join.sources.debate-judge=debate-minimalist,debate-alignmentist
%% loop.max.debate-moderator=2

start[Start] -->|START| debate-moderator[Role:debate-moderator]
debate-moderator[Role:debate-moderator] -->|READY| debate-minimalist[Role:debate-minimalist]
debate-moderator[Role:debate-moderator] -->|READY| debate-alignmentist[Role:debate-alignmentist]

debate-minimalist[Role:debate-minimalist] -->|READY| debate-judge[Role:debate-judge]
debate-alignmentist[Role:debate-alignmentist] -->|READY| debate-judge[Role:debate-judge]

debate-judge[Role:debate-judge] -->|NEEDS_REWORK| debate-moderator[Role:debate-moderator]
debate-judge[Role:debate-judge] -->|READY| debate-summary[Role:debate-summary]
debate-summary[Role:debate-summary] -->|READY| end[End]
```

The compiler parses the `%%` governance directives into a `ResolvedExecutionPlan`. Here `debate-moderator` fans out via `parallel_split` to two isolated Role Worktrees (`debate-minimalist` and `debate-alignmentist`), `debate-judge` waits on an `all_of` Join requiring both upstream branches to arrive, and any `NEEDS_REWORK` cycle back to `debate-moderator` is capped at two iterations by `wouldExceedLoopBudget`. Every emitted edge event (`START`, `READY`, `NEEDS_REWORK`) is checked against the closed LTS vocabulary by `validateEventCandidate`, and cross-role `HandoffProjection` omits `WorkspaceRef` entries by default unless explicitly authorized. Two companion examples cover additional contract features: `examples/work-handoff-review/system.mmd` pairs role contract packages with explicit Context Projection Maps via the `context.map` directive (a field-level input projection map, distinct from DDD bounded-context maps), such as `%% context.map.reviewer.implementation=direct.content` and read-only `%% context.map.reviewer.artifact=direct.workspaceRefs`, rejecting undeclared fields fail-closed, while `examples/quorum-review-board/system.mmd` combines `parallel_split` with a 2-of-3 `quorum_of` Join across three independent reviewers (`reviewer-alpha`, `reviewer-beta`, and `reviewer-gamma`; `join.min.chief-decision=2`). The threshold of 2 encodes a simple-majority rule that tolerates one absent or late reviewer without blocking the chief decision.

When an isolated Role commits an artifact and the Merge Worktree integrates both branches cleanly, the runtime emits a schema-validated `WorkspaceRef` (binding the immutable commit SHA, repository-relative path, and SHA-256 content digest) for cross-role inspection and a `published` `ReleaseRecord` (binding the verified `outputDigest` and `downloadReference` after expected-head CAS succeeds). If the two parallel branches edit overlapping lines and conflict inside the Merge Worktree, `WorkspaceCoordinator.merge` records `join_conflict` and leaves canonical HEAD unchanged; `publishRelease` is withheld so no false completion is emitted. If an external commit advances canonical HEAD after materialization, `acquireCanonicalWorkspaceLock` throws `WORKSPACE_LOCK_STALE_HEAD`, transitioning `ReleaseRecord` to `status: "failed"` with `failureCode: "STALE_CANONICAL_HEAD"` and omitting `downloadReference`.

All three illustrative workflows, together with the deterministic real-Git scripted mock pipeline (exercising approved release, rejection withholding, and stale-head CAS rejection), unit test suite, EFSM ablation, and protocol sandbox, execute offline with zero LLM calls across Windows, macOS, and Linux. The illustrative workflows and scripted mock pipeline can be invoked directly via `pnpm run test:examples` and `pnpm run demo:mock`; full installation and reproduction commands are documented in the replication artifact's `README.md`.

## 4. Verification and Descriptive Evaluation

The software is verified across three layers: (1) an 80-unit descriptive live-LLM study over five frozen multi-file Python tasks (`task-01-ledger-engine` through `task-05-cross-module-contract`), two paired execution-order seeds, four arms (`A`, `B1`, `B2`, `C`; 900 s per-role timeout), and a post-arm independent hidden `pytest` suite (27 test functions × 2 seeds = 54 hidden test cases per arm) across two backend conditions (40 units and 88 role-level CLI invocations each): first, DeepSeek Harness ACP (`dsh --profile acp`, v0.2.2-rc.5; `deepseek-v4-flash`, `reasoning=low`, file and `glob`/`grep` tools only, shell/network disabled); second, Codex CLI (`gpt-6-luna`, `reasoning=low`); (2) a six-trace zero-LLM deterministic invariant ablation comparing an unguarded imperative baseline against the runtime modules; and (3) the clean-room Apache-2.0 verification suite (`234` unit tests across `39` files, `3/3` static examples, scripted mock pipeline, and `5/5` real-Git sandbox checks). In live runs, `RawPass` indicates passing the post-arm hidden `pytest` suite (outside the runtime gate), and every role CLI process exited cleanly (`10/10` per arm; `80/80` overall). Because unguarded arms lack a release gate, `claimedComplete` is operationalized as clean role-process exit for `A`/`B1`/`B2` (without parsing natural-language output) and `ReleaseRecord.status = "published"` for `C`; FCR is the fraction of units with `claimedComplete ∧ ¬RawPass`, and `VerifiedDelivery` requires `RoleAttribution ∧ CanonicalIntegrity ∧ VerifiedArtifactDigest ∧ FailClosedOnError`. Table 2 summarizes all three layers.

| Condition / Arm | RawPass | FCR | VerifiedDelivery | Fail-Closed | Observed Delivery / Conflict Status | Mean Wall Time | Role Invoc. |
| :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| *Condition 1: DeepSeek Harness ACP (`deepseek-v4-flash`, `reasoning=low`; file/search tools only, 40 units)* | | | | | | | |
| **Arm `A`** (single agent, unversioned) | `10/10` | `0/10` | `0/10` | — | No canonical commit/attribution hygiene (`0/10`) | `21.0 s` | `1.00` |
| **Arm `B1`** (shared dir, unversioned) | `10/10` | `0/10` | `0/10` | — | No canonical hygiene (`0/10`); co-adapted on disk | `22.3 s` | `2.40` |
| **Arm `B2`** (naive Git Worktrees) | `6/10` | `4/10` | `4/10` | `4/10` | `4/10` conflict FCR; `2` additional conflicts failed audit | `24.4 s` | `2.40` |
| *`B2-guarded` (post-hoc)* | `6/10` | `0/10` | `4/10` | `10/10` | Withholds `6/6` conflicts; no reconciliation or CAS | `24.4 s` | `2.40` |
| **Arm `C`** (proposed contract) | `10/10` | `0/10` | `10/10` | `10/10` | Reconciled `6/6` conflicts; `54/54` test executions passed | `51.6 s` | `3.00` |
| *Condition 2: Codex CLI (`gpt-6-luna`, `reasoning=low`, 40 units)* | | | | | | | |
| **Arm `A`** (single agent, unversioned) | `10/10` | `0/10` | `0/10` | — | No canonical commit/attribution hygiene (`0/10`) | `112.8 s` | `1.00` |
| **Arm `B1`** (shared dir, unversioned) | `10/10` | `0/10` | `0/10` | — | No canonical hygiene (`0/10`); co-adapted on disk | `184.6 s` | `2.40` |
| **Arm `B2`** (naive Git Worktrees) | `5/10` | `5/10` | `3/10` | `3/10` | `5/10` conflict FCR; `2` additional conflicts failed audit | `183.4 s` | `2.40` |
| *`B2-guarded` (post-hoc)* | `5/10` | `0/10` | `3/10` | `10/10` | Withholds `7/7` conflicts; no reconciliation or CAS | `183.4 s` | `2.40` |
| **Arm `C`** (proposed contract) | `9/10` | `0/10` | `9/10` | `10/10` | Reconciled `6/7`; `1/1` `.pyc` conflict withheld fail-closed | `190.3 s` | `3.00` |

In each backend condition, Arms `A` and `B1` passed all `10/10` hidden suites (`54` test-case executions; `27` per seed) in an unversioned directory (`0/10` `CanonicalIntegrity` and `RoleAttribution`). Wilson 95% intervals below are descriptive, computed per run unit, and do not adjust for clustering of the same five tasks across seeds and backends. In the matched Git Worktree comparison (`B2` vs. `C`), naive merging in `B2` encountered `6/10` conflicts under DeepSeek and `7/10` under Codex (concentrated in the three multi-role shared-file tasks `task-02`, `task-04`, and `task-05`, plus one `.pyc` conflict under Codex). Marking all 13 conflicting units complete under its process-exit proxy, `B2` yielded `4/10` (`16.8–68.7%`) and `5/10` (`23.7–76.3%`) unguarded FCR (`9/20`, `25.8–65.8%` overall) and `4/10` (`16.8–68.7%`) and `3/10` (`10.8–60.3%`) `VerifiedDelivery` (`7/20`, `18.1–56.7%` overall; two additional `task-05` conflicts per backend passed hidden tests but failed digest/audit checks). Under the contract runtime (Arm `C`), bounded reconciliation resolved `6/6` conflicts under DeepSeek and `6/7` under Codex; the one remaining conflict (`task-03-task-scheduler`, seed 1 under Codex, an add/add binary conflict on shell-generated `__pycache__/*.pyc` files) was withheld fail-closed (`claimedComplete = false`, canonical HEAD untouched). Arm `C` recorded `0/10` (`0.0–27.8%`) FCR on each backend (`0/20`, `0.0–16.1%` overall) and `10/10` (`72.2–100.0%`) and `9/10` (`59.6–98.2%`) `VerifiedDelivery` (`19/20`, `76.4–99.1%` overall).

Latency and invocation overhead reflect coordination cost rather than raw speedup. Under DeepSeek ACP, Arm `C` averaged `51.6 s` (median `34.0 s`) vs. `24.4 s` (median `21.4 s`) for `B2`, driven by serial `reconciler` calls (`10.6–62.7 s`) on the six conflicting runs (`3.00` vs. `2.40` mean role invocations). Under Codex CLI, Arm `C` averaged `190.3 s` (median `196.6 s`) vs. `183.4 s` (median `119.5 s`) for `B2`, where `B2`'s mean is skewed by one `878.9 s` near-timeout run on `task-01-ledger-engine` (seed 2; the remaining nine `B2` units averaged `106.1 s`). Offline (zero LLM calls), the deterministic six-trace ablation prevented `6/6` targeted invariant violations vs. `6/6` failures on the unguarded baseline (`168.3 ms` on the reference POSIX host recorded in `benchmarks/results/efsm-ablation.json`; ≈1.1–2.3 s on Windows), and the clean-room Apache-2.0 suite passed `234/234` unit tests (`39` files), `3/3` static examples, the scripted mock pipeline, and `5/5` real-Git sandbox checks.

### 4.1 Threats to Validity and Scope

1. **Baseline sensitivity and mechanism attribution:** All nine `B2` false completions occurred on merge-conflict units, and `C` used an additional bounded `reconciler` (`3.00` vs. `2.40` invocations). Reproducible offline via `benchmarks/summarize-live-pilot.mjs` (`b2Guarded` in `core-experiment-summary.json`), a post-hoc `B2-guarded` view—setting `claimedComplete = (mergeStatus != "conflict") ∧ visiblePass`—already lowers `B2` FCR to `0/10` on both backends (`0/20` overall; `VerifiedDelivery` remains `4/10` and `3/10`). Thus, preventing naive conflict overclaiming requires only a merge-status guard, whereas `VerifiedDelivery` gains combine reconciliation, visible-gate feedback, digest verification, and CAS release control. Live results are therefore reported as descriptive system behavior rather than a causal proof of gate-only superiority; evaluating `B2+reconciler` remains future work.
2. **Sample size and task structure:** Each backend covers five frozen Python tasks across two execution-order seeds (`n = 10` per arm; pooling both backends counts the same five tasks twice). Three tasks intentionally place multiple roles on overlapping files, amplifying conflict rates relative to disjoint-file workloads, and the six ablation faults are author-designed rather than field incidents. No third-party user study is reported.
3. **Build-artifact hygiene and backend non-comparability:** Codex `C`'s single withheld unit (`9/10`) arose from unignored `__pycache__/*.pyc` artifacts generated by shell test execution rather than a semantic defect, highlighting that production deployments should pair the contract with build-artifact ignore rules. Because DeepSeek ACP disables shell execution while Codex enables it, raw wall times and conflict counts are not comparable across backends as a model benchmark.
4. **Verification split and guarantee boundary:** The live harness invokes `WorkspaceCoordinator`, `GitCollaboration`, and `WorkspaceReleaseService` directly, whereas EFSM transitions, `WorkspaceRef` guards, sticky-fail Joins, loop budgets, stale-head TOCTOU, crash-resume replay, and digest-mismatch blocking are verified deterministically by the six-trace ablation, `234`-test suite, `3/3` examples, and `5/5` real-Git sandbox checks. Fail-closed release holds only for checks evaluated by the gate; post-arm hidden tests lie outside the gate, and `docs/paper/formal-model-and-proofs.md` provides design-level invariant arguments rather than machine-checked formal proofs.

## 5. Impact

The software is designed for three primary groups: engineering teams integrating multi-role LLM agents into shared Git repositories, practitioners in regulated or high-assurance workflows (such as financial software delivery and structured compliance review) who require offline-auditable provenance, and software-engineering researchers studying multi-agent delivery reliability. For researchers, the Apache-2.0 repository serves as a zero-LLM, deterministic protocol testbed for investigating stale-head TOCTOU races, output-digest tampering, crash-resume replay, sticky-fail fan-in joins, and budgeted rework loops without confounding model variance or requiring API keys.

Architecturally, the runtime is an enforceable delivery-contract layer rather than a replacement for existing agent frameworks or foundation models: it already wraps LangGraph [6] beneath the contract boundary and adapts external CLI/ACP backends (DeepSeek Harness ACP, Codex CLI, OpenCode, and Pi), enabling integration above platforms such as OpenHands [11] without changing underlying models. Because Git commits and SHA-256 digests are file-agnostic, the same contract applies to source code, technical reports, and multi-reviewer document workflows. At the time of submission, no third-party production adoption or external user study is claimed; the software is released as a clean-room `v1.0.0` reference implementation with `pnpm run verify:all` to enable independent replication and downstream empirical studies.

## 6. Conclusions

This article presented an open-source, state-machine-governed transactional runtime that provides a reusable, offline-auditable delivery contract for multi-role AI workflows inside one version-controlled workspace per project. The software operationalizes per-role Git Worktree isolation, compiled EFSM role contracts, verified backend tool bindings, SHA-256 handoff digests, expected-head CAS canonical updates, and staged fail-closed release records backed by write-ahead logs. Across an 80-unit descriptive live-LLM study spanning DeepSeek Harness ACP and Codex CLI, the runtime reconciled 12 of 13 merge conflicts, withheld the one unresolved build-artifact conflict fail-closed, and published 19/19 verified releases passing the post-arm oracle; offline, it blocked 6/6 injected invariant violations and passed 234/234 Apache-2.0 unit tests with zero LLM calls. Future work will add built-in build-artifact commit filtering, evaluate live benchmarks end-to-end through the compiled EFSM stack alongside `B2+reconciler` controls, and extend empirical validation to external agent platforms and non-code review workflows.

## References

1. Cemri, M., et al. “Why Do Multi-Agent LLM Systems Fail?” *NeurIPS 2025 Datasets and Benchmarks Track (Spotlight)*, 2025. [arXiv:2503.13657](https://arxiv.org/abs/2503.13657).
2. Kim, Y., et al. “Towards a Science of Scaling Agent Systems.” arXiv preprint arXiv:2512.08296, Dec 2025 (rev. v3, Apr 2026). [arXiv:2512.08296](https://arxiv.org/abs/2512.08296).
3. Qian, C., et al. “ChatDev: Communicative Agents for Software Development.” *Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (ACL 2024)*, 2024. [arXiv:2307.07924](https://arxiv.org/abs/2307.07924).
4. Hong, S., et al. “MetaGPT: Meta Programming for a Multi-Agent Collaborative Framework.” *ICLR 2024*, 2024. [arXiv:2308.00352](https://arxiv.org/abs/2308.00352).
5. Wu, Q., et al. “AutoGen: Enabling Next-Gen LLM Applications via Multi-Agent Conversation.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2308.08155](https://arxiv.org/abs/2308.08155).
6. LangChain. “LangGraph Documentation.” [Official documentation](https://docs.langchain.com/oss/python/langgraph/overview) (accessed Dec 2026).
7. Wu, Y., Yue, T., Zhang, S., Wang, C., & Wu, Q. “StateFlow: Enhancing LLM Task-Solving through State-Driven Workflows.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2403.11322](https://arxiv.org/abs/2403.11322).
8. Zhang, Y., Liu, X., & Xiao, C. “MetaAgent: Automatically Constructing Multi-Agent Systems Based on Finite State Machines.” *Proceedings of the 42nd International Conference on Machine Learning (ICML 2025)*, 2025. [arXiv:2507.22606](https://arxiv.org/abs/2507.22606).
9. Jimenez, C. E., Yang, J., Wettig, A., Yao, S., Pei, K., Press, O., & Narasimhan, K. “SWE-bench: Can Language Models Resolve Real-World GitHub Issues?” *ICLR 2024*. [arXiv:2310.06770](https://arxiv.org/abs/2310.06770).
10. Yang, J., Jimenez, C. E., Wettig, A., Lieret, K., Yao, S., Narasimhan, K., & Press, O. “SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering.” *NeurIPS 2024*. [arXiv:2405.15793](https://arxiv.org/abs/2405.15793).
11. Wang, X., et al. “OpenHands: An Open Platform for AI Software Developers as Generalist Agents.” *ICLR 2025*; preprint 2024. [arXiv:2407.16741](https://arxiv.org/abs/2407.16741).
12. Liu, M., Chen, T., Xu, Z., Jiang, X., & Dong, Y. “Multi-agent Collaboration with State Management.” arXiv preprint arXiv:2605.20563, May 2026. [arXiv:2605.20563](https://arxiv.org/abs/2605.20563).
13. Nian, Y., Yuan, A., Zhang, H., Li, J., Li, S., Hu, X., Wei, H., Xiao, X., Xiao, C., & Zhao, Y. “Auditable Agents.” In *Proceedings of the ACM AI Leadership Summit (2026)*; [arXiv:2604.05485](https://arxiv.org/abs/2604.05485), Apr 2026.
14. Chen, M., Zhang, Y., Xie, Z., Luo, Y., Xu, J., Gao, C., Zhao, K., & Ye, Y. “TraceDev: A Traceability-Driven Multi-agent Framework for Requirement-to-Code Development.” In *Proceedings of the 35th ACM SIGSOFT International Symposium on Software Testing and Analysis (ISSTA 2026)*, 2026. [DOI: 10.1145/3832171](https://doi.org/10.1145/3832171); [arXiv:2607.18886](https://arxiv.org/abs/2607.18886).
15. van der Aalst, W. M. P., ter Hofstede, A. H., Kiepuszewski, B., & Barros, A. P. “Workflow Patterns.” *Distributed and Parallel Databases*, 14(1), 5–51, 2003. [DOI: 10.1023/A:1022883727209](https://doi.org/10.1023/A:1022883727209).
16. Garcia-Molina, H., & Salem, K. “Sagas.” *SIGMOD 1987*, pp. 249–259, 1987. [DOI: 10.1145/38713.38742](https://doi.org/10.1145/38713.38742).
17. Burrows, M. “The Chubby Lock Service for Loosely-Coupled Distributed Systems.” *OSDI 2006*. [USENIX](https://www.usenix.org/conference/osdi-06/chubby-lock-service-loosely-coupled-distributed-systems).
18. Torres-Arias, S., et al. “in-toto: Providing Farm-to-Table Guarantees for Bits and Bytes.” *USENIX Security 2019*. [USENIX](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias).
19. Smyth, N., Mantilla-Ramos, Y.-J., Tikeng Notsawo, P. J., Helbling, S., Tosato, A., Merzouk, M. A., Dziri, N., Gidel, G., & Tosato, T. “Quantifying Overclaiming Propensity in Frontier LLM Agents.” arXiv preprint arXiv:2609.20812, Sep 2026. [arXiv:2609.20812](https://arxiv.org/abs/2609.20812).
20. Zhao, H. “Aegis OS: A Transactional Multi-Tenant Operating System Runtime for Eliminating Authorization Fatigue in Autonomous Coding Agents.” arXiv preprint arXiv:2611.08516, Nov 2026. [arXiv:2611.08516](https://arxiv.org/abs/2611.08516).
21. joinwell52-AI. “FCoP: File-based Coordination Protocol for Multi-Agent AI Systems.” GitHub repository, 2026. [GitHub](https://github.com/joinwell52-AI/fcop) (accessed Dec 2026).

## Required Software Metadata

| Nr. | Code metadata description | Software metadata |
| --- | --- | --- |
| C1 | Current code version | 1.0.0 |
| C2 | Permanent link to code/repository used of this code version | [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs) (`v1.0.0`; Zenodo archive DOI assigned upon acceptance) |
| C3 | Permanent link to Reproducible Capsule | None (local offline verification via `pnpm run verify:all`) |
| C4 | Legal Code License | Apache License 2.0 |
| C5 | Code versioning system used | Git (with Git LFS support) |
| C6 | Software code languages, tools, and services used | TypeScript, Node.js (>= 20), pnpm, Git, Git LFS |
| C7 | Compilation requirements, operating environments & dependencies | Node.js >= 20.0, pnpm >= 9.0, Git >= 2.34; macOS / Linux / Windows |
| C8 | If available, link to developer documentation/manual | [https://github.com/maplezhou13/ogs/tree/v1.0.0/docs](https://github.com/maplezhou13/ogs/tree/v1.0.0/docs) and replication `README.md` |
| C9 | Support email for questions | zhoufeng_nuaa@163.com |

## Declarations

* **CRediT authorship contribution statement:** Feng Zhou: Conceptualization, Methodology, Software, Validation, Formal analysis, Writing – original draft, Writing – review & editing.
* **Declaration of competing interest:** The author declares that there are no known competing financial interests or personal relationships that could have appeared to influence the work reported in this paper.
* **Funding:** This research did not receive any specific grant from funding agencies in the public, commercial, or not-for-profit sectors.
* **Data availability:** The frozen five-task benchmark definitions, paired seed JSON reports for both backend conditions, delivery snapshots, deterministic EFSM ablation harness, summarizer, protocol specification and design-level invariant arguments, and offline verification script are provided in the peer-review replication archive and will be archived on Zenodo upon formal publication. Offline verification requires zero LLM calls; rerunning the 80 live units requires DeepSeek Harness ACP (`deepseek-v4-flash`) and Codex CLI (`gpt-6-luna`) access and is subject to model stochasticity.
* **Code availability:** The core runtime, workspace/release contracts, EFSM, Join, and context-projection modules, runnable examples, and replication harness are released under the Apache License 2.0 at [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs) (`v1.0.0`).

## Declaration of generative AI and AI-assisted technologies in the manuscript preparation process

During the preparation of this work the author used generative AI tools for language polishing and readability improvement. After using these tools, the author reviewed and edited the content as needed and takes full responsibility for the content of the published article.
