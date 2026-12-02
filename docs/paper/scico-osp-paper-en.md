# A State-Machine-Governed Transactional Runtime for Auditable Multi-Role AI Collaboration

**Author:** Feng Zhou  
**Affiliation:** Independent Researcher  
**ORCID:** [https://orcid.org/0009-0009-6089-971X](https://orcid.org/0009-0009-6089-971X)  
**Corresponding author:** zhoufeng_nuaa@163.com  
**Status:** Original Software Publication (OSP) manuscript; public repository: [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs) (`v1.0.0`); archival Zenodo DOI assigned upon acceptance.

## Abstract

In high-assurance and enterprise file-based multi-role AI workflows, unconstrained conversational or free-form multi-agent collaboration exposes delivery to concurrent overwrites, unverified handoffs, and false completion claims, impeding adoption in auditable production settings. Building on the role-based multi-agent paradigm, this article presents a state-machine-governed transactional runtime that replaces model self-reporting with independently verifiable, fail-closed repository facts within a single version-controlled workspace per project. Separating Business, Technical Binding, Execution, and Evidence responsibilities, the architecture constrains open-ended agent loops through compiled Extended Finite-State Machine (EFSM) contracts, closed-world event validation, explicit context projections, and least-privilege tool readiness. Extended workflow semantics—including parallel splits, four-valued sticky-fail and quorum joins, and bounded rework cycles—broaden applicability across code, document, and multi-reviewer workflows. Crucially, the runtime couples control-plane write-ahead logs with isolated workspace commits, immutable digest-verified handoffs, expected-head compare-and-swap (CAS) locking, and staged fail-closed release materialization, establishing a complete, offline-auditable provenance chain. In a 40-unit controlled live-LLM evaluation, the runtime reduced the False Completion Rate (FCR) from 5/10 to 0/10, raised verified delivery from 3/10 to 9/10, prevented 6/6 targeted control- and data-plane invariant violations in deterministic zero-LLM ablation, and is accompanied by an offline-reproducible verification suite.

**Keywords:** multi-role AI collaboration; state-machine governance; transactional runtime; auditable provenance; false completion rate; fail-closed release

## 1. Motivation and Significance

Multi-role AI systems are increasingly used on shared project files in software engineering, technical analysis, and structured review. In regulated enterprise environments—such as financial software delivery, compliance reporting, and high-assurance engineering—organizations frequently refrain from deploying chat-driven multi-role AI into production change workflows because opaque conversational loops lack enforceable role-level segregation of duties, tamper-evident artifact provenance, and fail-closed release controls. In these workflows, each Role needs a clear responsibility boundary, a restricted set of tools, isolated file access that does not overwrite concurrent peers, and a verifiable way to pass outputs downstream. Unlike conventional distributed compute nodes that fail through explicit crashes, LLM-based Roles can produce silent semantic errors. A common failure mode is *false completion reporting*, in which a Role reports that a task is done even though the repository fails tests, drops edits from a parallel Role, or lacks a valid commit; this article quantifies its prevalence via the **False Completion Rate (FCR)**, defined as the fraction of runs claiming completion despite failing verification.

Recent large-scale empirical studies substantiate these structural failure risks. An analysis of more than 1,600 annotated traces across seven multi-agent frameworks (MAST) [1] found that failures stem predominantly from specification drift, inter-agent misalignment, and premature task-verification termination rather than isolated model errors; similarly, a systematic scaling study across 260 configurations and five canonical agent topologies [2] reported trace-level error amplification up to 17.2× in uncoordinated multi-agent setups (versus 4.4× under centralized coordination) alongside wide task-dependent performance variance. Consequently, inter-agent natural-language review is not a reliable trust anchor because models can agree with an incorrect claim instead of checking repository state. Branch isolation alone is also insufficient. When parallel Roles edit files in separate Git Worktrees and merge back with an unguarded `git merge`, a merge conflict aborts integration, yet an unconstrained runner may still report completion or leave a partially merged tree exposed. Reliable multi-role delivery therefore depends on external, model-independent repository facts (immutable commit hashes, cryptographic content digests, atomic reference updates, and automated verification checks) tied directly to the control plane.

Existing frameworks and recent studies address parts of this problem across three complementary layers:

- **Role-based and conversational/SOP multi-agent frameworks:** Virtual software-company and conversational frameworks such as ChatDev [3], MetaGPT [4], and AutoGen [5] decompose complex tasks across specialized roles using multi-turn chat chains, structured standard operating procedures (SOPs), or programmable multi-agent conversations to curb cascading hallucinations. While effective for organizing role communication and intermediate design artifacts, these systems still rely on natural-language consensus and shared-directory writes rather than isolated Git Worktrees, cryptographic handoff digests, CAS concurrency control, or fail-closed release gates.
- **Control-flow and FSM orchestration frameworks:** Graph-stepping engines such as LangGraph [6] support cyclic transitions and node-level checkpointing, and state-driven architectures such as StateFlow [7] and MetaAgent [8] model prompt turns or role transitions as finite-state machines. These systems add procedural structure over open-ended conversational loops, but controlling prompt turns does not govern concurrent file mutations, branch-merge races, stale-head overwrites, or release integrity. Graph-level recursion limits also count raw execution steps rather than business-level role contracts or four-valued fan-in states.
- **Workspace isolation, SE-agent benchmarks, and auditability platforms:** Repository-level evaluation benchmarks such as SWE-bench [9], agent-computer interface frameworks such as SWE-agent [10], developer agent platforms such as OpenHands [11], and multi-worktree control planes provide sandboxed environments and test harnesses for automated software engineering tasks. Recent 2026 studies, including STORM-style multi-agent state-management analyses [12], Auditable Agents [13], and TraceDev [14], document worktree integration failures, catalog auditability gaps in open-source frameworks, and propose requirement-to-code traceability graphs. However, these tools and studies do not provide an executable, fail-closed transaction and release layer that couples role transitions with version-controlled repository facts.

The runtime presented in this article bridges these layers beneath role-level collaboration. Building on workflow synchronization patterns [15], staged Saga publication [16], fencing-token locks [17], Git Worktrees, and cryptographic provenance [18], the runtime integrates role-based responsibility contracts, compiled EFSM governance with closed-world event validation and least-privilege tool binding, extended workflow semantics (parallel splits, four-valued sticky-fail and quorum joins, and bounded rework cycles), and a dual offline-auditable evidence chain into a single executable **state-machine-governed transactional runtime**. Each project owns one Git + LFS workspace. Every Role runs in an isolated Worktree anchored to a fixed `baseCommit`, cross-role handoffs pass only immutable SHA-256-verified `WorkspaceRef` objects, and canonical repository updates are gated by four-valued sticky-fail Joins, expected-head CAS locking, and four-stage Release materialization.

Because Git commits and content-addressed digests work on any file type rather than source code alone, the workspace contract applies to software repositories, technical reports, and structured multi-role reviews alike. Packaged as a modular TypeScript/Node.js runtime with an offline deterministic testbed, the software lets developers and researchers add fail-closed delivery checks above existing LLM backends and reproduce conflict, stale-head, and provenance invariants without relying on model self-reporting.

## 2. Software Description

### 2.1 Four-Layer Software Architecture

The runtime organizes ownership into four strictly separated layers (Figure 1). Command-line interfaces, read-only trace inspectors, and external workbenches act strictly as cross-layer operational projections rather than a fifth architectural layer.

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

1. **Business Layer (Workflow & Role Specification Layer):** Declares Role Contracts (durable role specifications decoupled from transient model sessions), compiled Semantic IR workflows from a restricted Mermaid subset, closed-world LTS business events (`READY`, `APPROVED`, `REJECTED`, `NEEDS_REWORK`, `BLOCKED`, plus system events `START` and `ERROR`), Join policies, bounded loop budgets, and explicit Context Projection Maps for cross-role handoffs. Static compilation verifies that nodes bind to valid Role Contracts, directed cycles declare finite iteration caps and exhaustion routes, and Join prerequisites are explicit—preventing unbounded rework loops, illegal transitions, and undeclared cross-role data leakage before runtime.
2. **Technical Binding Layer:** Maps each Role Contract to an Execution Binding Template specifying the execution backend, model, `allowedTools`, and `EnvironmentIntent`. Before any Role executes, the runtime resolves `verifiedTools` independently and freezes an `EffectiveEnvironmentPolicy`, enforcing a fail-closed subset check (`allowedTools ⊆ verifiedTools`) via `assertAllowedTools`. Any unverified, dynamic, or unenforceable tool capability rejects startup with a tool-readiness error, eliminating unverified or dynamic tool privilege escalation before any Role runs.
3. **Execution Layer:** Owns all repository and filesystem mutations. Roles execute inside Framework-managed Git Worktrees created from a fixed `baseCommit` and cannot directly update canonical refs, acquire canonical locks, or publish releases; keeping these authority primitives outside Role reach enforces role-level segregation of duties and prevents concurrent overwrite races. Graph stepping is delegated to LangGraph [6] beneath the contract boundary, while the runtime persists its own write-ahead log (`events.ndjson`) before compare-and-swap updates to `state.json`.
4. **Evidence Layer:** Captures checkpoints, validated event digests, commit provenance, `EvidenceManifest` records, and `ReleaseRecord` states to establish a dual, offline-auditable evidence chain. An auditor or read-only trace inspector can verify a run post hoc by correlating control-plane write-ahead records in `events.ndjson` (`payloadDigest`) with data-plane immutable Git commits (`WorkspaceRef` SHA-256 digests), `EvidenceManifest`, and `ReleaseRecord` (`outputDigest` and `failureCode`) without re-running or trusting any LLM.

### 2.2 Core Data Contracts and Runtime API Surface

All cross-boundary objects are schema-validated at runtime before crossing Role or publication boundaries:

- **`WorkspaceRef`:** An immutable, read-only pointer containing `schemaVersion`, `workspaceId`, a full 40- or 64-hex Git `commit` SHA, a normalized repository-relative `path`, and a cryptographic `digest` (`sha256:<64-hex>`). Symbolic refs, branch names, uncommitted files, symlink escapes, path traversals (`..`), and digest mismatches are rejected fail-closed by `assertWorkspaceRef` and `readWorkspaceRef`. By default, `HandoffProjection` exposes no `WorkspaceRef` values (`workspaceRefs: []`); references cross a Role boundary only when explicitly authorized by a Context Projection Map.
- **`CanonicalWorkspaceLock`:** Serializes authoritative canonical-ref mutations via an atomic exclusive-create (`wx`) lockfile recording `workspaceId`, `owner`, ISO `leaseUntil`, monotonically increasing `fencingToken` ($\ge 1$), and `expectedCanonicalHead`. Any concurrent commit that advances HEAD invalidates the expected head and fails closed with `WORKSPACE_LOCK_STALE_HEAD`.
- **`ReleaseRecord`:** Binds an immutable `releaseCommit` and `expectedCanonicalHead` to verified `materializationManifestDigest`, `outputDigest`, `status`, optional `downloadReference`, and `failureCode`. The validator `assertRelease` enforces that `prepared` and `failed` records never expose a `downloadReference`, while `materialized`, `ref_updated`, and `published` records must carry verified manifest and output digests.

Table 1 summarizes the core runtime components, corresponding TypeScript modules in `src/runtime/`, and enforced fail-closed invariants.

| Runtime Component | Source Module (`src/runtime/`) | Enforced Invariants & Fail-Closed Guarantees |
| :--- | :--- | :--- |
| Workspace & Release Contracts | `workspace-contracts.ts` | Enforces immutable commit/path/SHA-256 `WorkspaceRef`, `EvidenceManifest`, and `ReleaseRecord` schemas; blocks premature `downloadReference` exposure. |
| Canonical CAS Locking | `workspace-lock.ts` | Atomic exclusive-create (`wx`) lock with monotonic fencing tokens and expected-head CAS to reject stale canonical heads and concurrent lock contention. |
| Worktree Coordination | `workspace-coordinator.ts` | Manages isolated Role and Merge Worktree lifecycles, digest-checked content reads, canonical ref updates, and evidence manifest emission. |
| Staged Release Materialization | `workspace-release.ts` | Executes the four-stage release state machine; rejects symlinks, case-colliding paths, and digest mismatches while supporting post-CAS reconciliation. |
| Four-Valued Join Policy | `join-policy.ts`, `graph-mode-registry.ts` | Evaluates `all_of` and `quorum_of` synchronization over four-valued source states with sticky-failure monotonicity and decoupled timeout/failure policies. |
| Bounded Loop Control | `loop-budget.ts`, `graph-runtime-state.ts` | Enforces compiled per-role and lineage-scoped iteration caps (`loop.max`) to terminate unbounded rework cycles deterministically. |
| Closed-World Event Gate | `event-contract.ts` | Enforces closed-world LTS event membership, JSON Schema payload checks, writable field whitelists, and SHA-256 `payloadDigest` recording. |
| Tool & Handoff Policy | `policy-contracts.ts` | Freezes Execution Binding Templates, least-privilege tool subsets (`allowedTools ⊆ verifiedTools`), and explicit Context Projection Maps before execution. |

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

When candidate commits merge cleanly in the isolated Merge Worktree, `WorkspaceReleaseService` executes a four-stage state machine (Figure 3). Materialization and SHA-256/LFS digest checks run *before* the expected-head CAS ref update. Only `published` releases expose a `downloadReference`; any failure records a single `ReleaseFailureCode` (`STALE_CANONICAL_HEAD`, `CANDIDATE_INVALID`, `MATERIALIZATION_FAILED`, `OUTPUT_DIGEST_MISMATCH`, `RELEASE_STORE_UNAVAILABLE`, or `RELEASE_RECONCILIATION_FAILED`), and a post-CAS store failure can enter explicit reconciliation via `reconcileRelease`.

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

- **Strict kernel decoupling:** The core TypeScript governance kernel—comprising `src/runtime/` (EFSM/LTS compiler and engine, closed-world event validation, Context Projection Map filtering, Git + LFS Workspace/Worktree management, four-valued Join, expected-head CAS locking, WAL, and staged Release materialization), `src/design/`, `src/business-events.ts`, `src/context-selector.ts`, JSON schemas (`schemas/`), and design-level safety proofs (`docs/paper/formal-model-and-proofs.md`)—isolates all transactional invariants behind explicit contract ports over six minimal dependencies (`@langchain/core`, `@langchain/langgraph`, `@opencode-ai/sdk`, `ajv`, `tslib`, and `yaml`). Because graph steppers, LLM execution backends, and read-only operational views sit outside these ports, each can be swapped or upgraded without weakening workspace, handoff, or release invariants.
- **Offline verifiability by design:** The companion verification suite—three business-named workflow examples, a deterministic scripted mock pipeline, the frozen five-task benchmark harness, the zero-LLM EFSM ablation and real-Git protocol sandbox evaluators, and `37` runtime unit test files (`229` cases)—exercises the exact compiled runtime modules with zero LLM calls, enabling reproducible offline safety auditing across platforms.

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

## 4. Verification and Empirical Impact Summary

The runtime is evaluated across three layers: (1) a 40-unit controlled live-LLM study over five frozen multi-file Python tasks (`task-01-ledger-engine` through `task-05-cross-module-contract`), two paired seeds, one fixed model (`gpt-6-luna`, `reasoning=low`, 900 s per-role timeout), and four arms (`A`, `B1`, `B2`, `C`) scored by a post-arm hidden `pytest` oracle; (2) a six-trace zero-LLM deterministic invariant ablation comparing an unguarded imperative baseline against the compiled runtime modules; and (3) the clean-room Apache-2.0 artifact verification suite (`229` unit tests across `37` files, `3/3` static example validations, and `5/5` real-Git sandbox protocol checks). Table 2 summarizes all three layers.

| Evaluation Layer / Condition | RawPass | FCR | VerifiedDelivery | Fail-Closed | Invariant Violations / Test Status | Mean Wall Time | Mean LLM Calls |
| :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| **Live Arm `A`** (single agent, unversioned) | `10/10` | `0/10` | `0/10` | `10/10` | No canonical commit/attribution hygiene (`0/10`) | `112.8 s` | `1.00` |
| **Live Arm `B1`** (shared dir, unversioned) | `10/10` | `0/10` | `0/10` | `10/10` | No canonical hygiene (`0/10`); co-adapted on disk | `184.6 s` | `2.40` |
| **Live Arm `B2`** (naive Git Worktrees) | `5/10` | `5/10` | `3/10` | `3/10` | `5/10` silent merge-conflict false completions | `183.4 s` | `2.40` |
| **Live Arm `C`** (proposed contract) | `9/10` | `0/10` | `9/10` | `10/10` | `1/10` `.pyc` conflict failed closed (`0/10` FCR) | `190.3 s` | `3.00` |
| **Zero-LLM Ablation** (6 fault traces) | — | — | — | `6/6` | Unguarded: `6/6` violations; Runtime: `0/6` violations | `168.3 ms` | `0` |
| **Apache-2.0 Artifact Suite** (clean-room) | — | — | — | `5/5` | `229/229` unit tests (`37` files, `0` fail); `3/3` examples; mock pipeline; `5/5` sandbox | — | `0` |

Arms `A` and `B1` show that `gpt-6-luna` solves all five tasks (`10/10` hidden `RawPass`). Arm `B1` avoids merge aborts only because parallel Roles edit in-place inside one unversioned directory (`0/10` `CanonicalIntegrity` and `RoleAttribution`). In the matched Git Worktree comparison (`B2` vs. `C`), both arms record role-level commits (`10/10` `RoleAttribution`), yet naive post-hoc merging in `B2` produced `5/10` FCR and only `3/10` `VerifiedDelivery`. Arm `C` reduced observed false completions to `0/10` FCR and raised `VerifiedDelivery` to `9/10` with a modest wall-time increase (`190.3 s` vs. `183.4 s`, +3.8%) and `3.00` versus `2.40` mean LLM calls. Relative to the single-agent baseline (`A`: `112.8 s`, `1.00` LLM call, `0/10` FCR), Arm `C` incurs higher latency (`190.3 s`) and call overhead (`3.00` calls) to obtain role attribution (`10/10` vs. `0/10`), canonical integrity (`9/10` vs. `0/10`), and auditable multi-role delivery (`9/10` vs. `0/10`); this work claims neither universal inference-cost reduction nor improved single-model task-solving capability. On the one remaining conflict (`task-03-task-scheduler`, seed 1, where two Roles committed conflicting binary `__pycache__/*.pyc` files and no reconciler prompt was configured), Arm `C` withheld publication (`claimedComplete = false`, `FCR = false`, `FailClosedOnError = true`) and left canonical HEAD untouched (recording `CanonicalIntegrity = false` in the summary table for that unpublished unit, yielding `9/10` overall).

Five scope and causality boundaries qualify these results:

1. **Mechanism attribution:** The `5/10` to `0/10` FCR reduction is enforced directly by the fail-closed Release gate. By contrast, the `3/10` to `9/10` `VerifiedDelivery` gain reflects the combined effect of Merge Worktree isolation, visible-gate feedback, and Arm `C`'s bounded conflict reconciler (`3.00` vs. `2.40` mean LLM calls). Because a `B2+reconciler` arm was not run, the delivery gain is not attributed to isolation alone and testing `B2+reconciler` remains future work.
2. **Verification split:** The live benchmark harness calls `WorkspaceCoordinator`, `GitCollaboration`, and `WorkspaceReleaseService` directly to isolate delivery-contract behavior without graph-scheduler confounding. EFSM transitions, Context Projection Map/`WorkspaceRef` path guards, sticky-fail Joins, loop budgets, stale-head TOCTOU (`WORKSPACE_LOCK_STALE_HEAD`), crash-resume replay, and digest-mismatch blocking (`OUTPUT_DIGEST_MISMATCH`) are verified deterministically by the six-trace ablation (`0/6` vs. `6/6` violations; host-dependent wall time `168.3 ms` on the reference POSIX host and ≈1.1–1.3 s on Windows due to process/filesystem overhead), the `229`-test Apache-2.0 runtime suite, `3/3` static example validations, and `5/5` real-Git sandbox checks. In particular, the `229`-test clean-room suite additionally exercises post-hoc audit-chain invariants (same-size `OUTPUT_DIGEST_MISMATCH` tampering, `EvidenceManifest`/`WorkspaceRef` digest verification, `payloadDigest` event envelopes, offline `events.ndjson`-to-timeline projection rebuilds, and post-CAS release reconciliation) alongside extended workflow semantics (fail-closed Context Projection Maps, closed-world event boundaries, and `quorum_of` snapshot isolation).
3. **Generalization scope:** Live results cover one model (`gpt-6-luna`), five frozen Python tasks, and local single-host Git repositories, with a scoped rerun of affected units after tightening `CanonicalIntegrity` (`gitStatus(repo) === ""`).
4. **Guarantee scope:** Fail-closed release holds only with respect to the checks evaluated by the gate (visible tests, hidden oracles, digest checks, and canonical-integrity checks). Defects outside those checks are not intercepted, and the safety arguments in `docs/paper/formal-model-and-proofs.md` are design-level proofs backed by tests rather than machine-checked proofs.
5. **Evidence provenance:** The six fault traces are author-designed injections rather than field-collected incidents, and no third-party adoption or user study is reported.

## 5. Conclusions

This article presented an open-source state-machine-governed transactional runtime grounded in four architectural pillars: role-based responsibility contracts, compiled EFSM governance with closed-world event validation and least-privilege tool binding, extended workflow semantics (parallel splits, four-valued sticky-fail and quorum joins, and bounded rework cycles), and a dual offline-auditable evidence chain coupling control-plane WAL records with Git + LFS worktree commits, digest-checked artifact handoffs, expected-head CAS locking, and staged Release materialization. Both the controlled live-LLM runs and the offline deterministic checks show that branch isolation without a fail-closed integration and release gate still allows half of evaluated multi-role runs to report false completions, whereas enforcing the workspace contract reduced observed FCR to `0/10` and prevented `6/6` targeted control- and data-plane invariant violations.

Future research will evaluate live multi-task benchmarks end-to-end through the full compiled state-machine execution stack, replicate the protocol across multiple foundation models, an isolated `B2+reconciler` arm, and external agent platforms such as OpenHands [11], and extend empirical evaluation beyond code to non-code document and multi-reviewer workflows.

## References

1. Cemri, M., et al. “Why Do Multi-Agent LLM Systems Fail?” *NeurIPS 2025 Datasets and Benchmarks Track (Spotlight)*, 2025. [arXiv:2503.13657](https://arxiv.org/abs/2503.13657).
2. Kim, Y., et al. “Towards a Science of Scaling Agent Systems.” arXiv preprint arXiv:2512.08296, Dec 2025 (rev. v3, Apr 2026). [arXiv:2512.08296](https://arxiv.org/abs/2512.08296).
3. Qian, C., et al. “ChatDev: Communicative Agents for Software Development.” *Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (ACL 2024)*, 2024. [arXiv:2307.07924](https://arxiv.org/abs/2307.07924).
4. Hong, S., et al. “MetaGPT: Meta Programming for a Multi-Agent Collaborative Framework.” *ICLR 2024*, 2024. [arXiv:2308.00352](https://arxiv.org/abs/2308.00352).
5. Wu, Q., et al. “AutoGen: Enabling Next-Gen LLM Applications via Multi-Agent Conversations.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2308.08155](https://arxiv.org/abs/2308.08155).
6. LangChain. “LangGraph Documentation.” [Official documentation](https://docs.langchain.com/oss/python/langgraph/overview).
7. Wu, Y., Yue, T., Zhang, S., Wang, C., & Wu, Q. “StateFlow: Enhancing LLM Task-Solving through State-Driven Workflows.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2403.11322](https://arxiv.org/abs/2403.11322).
8. Zhang, Y., Liu, X., & Xiao, C. “MetaAgent: Automatically Constructing Multi-Agent Systems Based on Finite State Machines.” *Proceedings of the 42nd International Conference on Machine Learning (ICML 2025)*, 2025. [arXiv:2507.22606](https://arxiv.org/abs/2507.22606).
9. Jimenez, C. E., Yang, J., Wettig, A., Yao, S., Pei, K., Press, O., & Narasimhan, K. “SWE-bench: Can Language Models Resolve Real-World GitHub Issues?” *ICLR 2024*. [arXiv:2310.06770](https://arxiv.org/abs/2310.06770).
10. Yang, J., Jimenez, C. E., Wettig, A., Lieret, K., Yao, S., Narasimhan, K., & Press, O. “SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering.” *NeurIPS 2024*. [arXiv:2405.15793](https://arxiv.org/abs/2405.15793).
11. Wang, X., et al. “OpenHands: An Open Platform for AI Software Developers as Generalist Agents.” *ICLR 2025*; preprint 2024. [arXiv:2407.16741](https://arxiv.org/abs/2407.16741).
12. Liu, M., Chen, T., Xu, Z., Jiang, X., & Dong, Y. “Multi-agent Collaboration with State Management.” arXiv preprint arXiv:2605.20563, May 2026. [arXiv:2605.20563](https://arxiv.org/abs/2605.20563).
13. Nian, Y., Yuan, A., Zhang, H., Li, J., Li, L., Hu, X., Wei, H., Xiao, X., Xiao, C., & Zhao, Y. “Auditable Agents.” In *Proceedings of the ACM AI Leadership Summit (2026)*; [arXiv:2604.05485](https://arxiv.org/abs/2604.05485), Apr 2026.
14. Chen, M., Zhang, Y., Xie, Z., Luo, Y., Xu, J., Gao, C., Zhao, K., & Ye, Y. “TraceDev: A Traceability-Driven Multi-agent Framework for Requirement-to-Code Development.” In *Proceedings of the 35th ACM SIGSOFT International Symposium on Software Testing and Analysis (ISSTA 2026)*, 2026. [DOI: 10.1145/3832171](https://doi.org/10.1145/3832171); [arXiv:2607.18886](https://arxiv.org/abs/2607.18886).
15. van der Aalst, W. M. P., ter Hofstede, A. H., Kiepuszewski, B., & Barros, A. P. “Workflow Patterns.” *Distributed and Parallel Databases*, 14(1), 5–51, 2003. [DOI: 10.1023/A:1022883727209](https://doi.org/10.1023/A:1022883727209).
16. Garcia-Molina, H., & Salem, K. “Sagas.” *SIGMOD 1987*, pp. 249–259, 1987. [DOI: 10.1145/38713.38742](https://doi.org/10.1145/38713.38742).
17. Burrows, M. “The Chubby Lock Service for Loosely-Coupled Distributed Systems.” *OSDI 2006*. [USENIX paper](https://www.usenix.org/legacy/event/osdi06/tech/full_papers/burrows/burrows.pdf).
18. Torres-Arias, S., et al. “in-toto: Providing Farm-to-Table Guarantees for Bits and Bytes.” *USENIX Security 2019*. [USENIX](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias).

## Required Software Metadata

| Nr. | Code metadata description | Software metadata |
| --- | --- | --- |
| C1 | Current code version | 1.0.0 |
| C2 | Permanent link to code/repository used of this code version | [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs) (`v1.0.0`; Zenodo archive DOI assigned upon acceptance) |
| C3 | Permanent link to Reproducible Capsule | N/A (local execution environment) |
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
* **Data availability:** The frozen five-task benchmark definitions, paired seed JSON reports, delivery snapshots, deterministic EFSM ablation harness, summarizer, formal proofs, and offline verification script are provided in the peer-review replication package and will be archived on Zenodo upon formal publication. Offline verification requires zero LLM calls; rerunning the 40 live units requires an external `gpt-6-luna` Codex endpoint and is subject to model stochasticity.
* **Code availability:** The core runtime, workspace/release contracts, EFSM, Join, and context-projection modules, runnable examples, and replication harness are released under the Apache License 2.0 at [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs) (`v1.0.0`).
