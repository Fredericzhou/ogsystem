# A Transactional Single-Workspace Runtime for Verifiable Multi-Role AI Delivery

**Author:** Feng Zhou  
**Affiliation:** Independent Researcher  
**ORCID:** [https://orcid.org/0009-0009-6089-971X](https://orcid.org/0009-0009-6089-971X)  
**Corresponding author:** zhoufeng_nuaa@163.com  
**Status:** Original Software Publication (OSP) manuscript; public repository: [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs) (`v1.0.0`); archival Zenodo DOI will be assigned upon release (`TBD`).

## Abstract

File-based multi-role AI workflows frequently fail not because language models lack single-step reasoning capability, but because concurrent file mutations, unverified handoffs, and hallucinated *false completion declarations* (FCR) corrupt delivery when completion relies on natural-language self-assessment. This article presents an open-source TypeScript/Node.js governance runtime that turns stochastic multi-role claims into independently verifiable, fail-closed physical delivery facts over a single Git + LFS workspace per project. The software separates workflow governance into four layers—Business, Technical Binding, Execution, and Evidence—combining compiled Extended Finite-State Machine (EFSM) rules, closed-world event validation, explicit Context Map field projections, least-privilege tool readiness (`allowedTools ⊆ verifiedTools`), isolated Git Worktrees, immutable digest-checked `WorkspaceRef` handoffs, four-valued sticky-fail Joins, fencing-token expected-head compare-and-swap (CAS) canonical locks, and four-stage verified Release materialization. Prepared under the Apache License 2.0 (with proprietary multi-project workbench and visual studio components maintained separately), the runtime eliminates observed false completions in a 40-unit controlled live-LLM evaluation (`5/10` to `0/10` FCR; `3/10` to `9/10` verified delivery), prevents `6/6` safety violations in a `168.3 ms` zero-LLM ablation, and passes `229` decoupled runtime unit tests (`37` files, `0` fail), `3/3` static business-example validations, and `5/5` real-Git sandbox protocol checks in the exported clean-room Apache-2.0 artifact.

**Keywords:** multi-role AI runtime; transactional workspace contract; false completion rate; EFSM governance; Git Worktree provenance; fail-closed release; verifiable delivery

## 1. Motivation and Significance

Multi-role AI systems increasingly collaborate across shared project files in software engineering, technical analysis, and structured review. In such workflows, each Role must operate within an explicit responsibility boundary, invoke only authorized tools, modify files without corrupting concurrent peers, and transfer verifiable artifacts downstream. Unlike deterministic distributed compute nodes that fail via explicit crashes, LLM-based Roles are stochastic exploratory units whose most damaging failures are covert semantic corruptions—especially **false completion declarations (FCR)**, where an agent fluently reports task completion while the underlying repository fails tests, drops sibling edits, or never commits a valid artifact.

Relying on inter-agent natural-language review cannot anchor delivery trust because models can reinforce erroneous claims rather than detect missing or broken repository state. Nor is branch isolation alone sufficient. When parallel Roles edit files in separate Git Worktrees [11] and merge back via naive post-hoc `git merge`, a merge conflict aborts integration while leaving unguarded runners free to report completion or expose partially merged working trees. Reliable multi-role delivery therefore requires external, model-independent physical facts—immutable commit hashes, cryptographic content digests, atomic reference updates, and automated verification gates—bound directly to the control plane.

Existing frameworks and recent literature provide mature building blocks but remain split across two disconnected layers:

- **Control-flow and FSM orchestration frameworks:** Graph-stepping engines such as LangGraph [15] support cyclic state transitions and node-level checkpointing, while state-driven agent architectures such as StateFlow [16] and MetaAgent [17] formalize prompt-turn or role transitions as finite-state machines. These systems improve procedural discipline over free-form conversational loops, yet governing prompt turns does not govern concurrent repository mutations, branch-merge races, stale-head overwrites, or artifact publication integrity. Even graph-level recursion caps operate on raw step counts rather than business-semantic role contracts or four-valued fan-in states.
- **Workspace isolation and auditability platforms:** Developer agent platforms such as OpenHands [14] and interactive multi-worktree developer control planes provide sandboxed execution environments for coding tasks, while recent 2026 studies—including STORM-style multi-agent state-management analyses [18], Auditable Agents [19], and TraceDev [20]—diagnose worktree integration failures, catalog auditability vulnerabilities across open-source frameworks, and advocate requirement-to-code traceability graphs. Yet these platforms and studies do not supply an executable, fail-closed transaction and release substrate unifying role transitions with version-controlled repository facts.

The software presented in this article bridges that integration gap. Rather than inventing a new graph-stepping engine or new version-control theory, it integrates established computer-science foundations—labeled transition systems (LTS) [8], extended finite-state machines (EFSM) [9], design by contract [10], workflow synchronization and exception patterns [1, 2], Saga-style staged publication [3], durable WAL/CAS state management [4, 5], distributed fencing-token locks [6], least-privilege defaults [7], Git Worktrees [11], and supply-chain provenance [12, 13]—into a single executable **Transactional Single-Workspace Runtime**. Each project owns one Git + LFS workspace; every Role executes in an isolated Worktree anchored to a fixed `baseCommit`; cross-role artifact handoffs occur solely via immutable, SHA-256-verified `WorkspaceRef` values; and authoritative repository updates and publications are gated by framework-owned four-valued sticky-fail Joins, expected-head CAS locking, and four-stage Release materialization.

Because Git commits and content-addressed digests operate over arbitrary files rather than source code alone, the runtime's workspace contract applies uniformly to software repositories, technical reports, and structured multi-role reviews. By packaging this contract as a modular TypeScript/Node.js runtime with a self-contained deterministic testbed, the software enables engineers and researchers to embed fail-closed delivery guarantees above existing LLM backends and to reproduce conflict, stale-head, and provenance invariants without relying on stochastic model self-reporting.

## 2. Software Description

### 2.1 Four-Layer Software Architecture

The runtime organizes ownership into four strictly separated layers (Figure 1). Command-line interfaces, read-only trace inspectors, and external workbenches act strictly as cross-layer operational projections rather than a fifth architectural layer.

```mermaid
flowchart TB
  subgraph B[Business Layer]
    R[Role Contracts]
    F[Compiled Semantic IR]
    J[Join, Loop, Review, Handoff]
  end
  subgraph T[Technical Binding Layer]
    H[Harness Template]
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

1. **Business Layer:** Declares durable responsibility seats (Role Contracts), compiled Semantic IR workflows from a restricted Mermaid subset, closed-world LTS business events (`READY`, `APPROVED`, `REJECTED`, `NEEDS_REWORK`, `BLOCKED`, plus system events `START` and `ERROR`), Join policies, bounded loop budgets, and explicit `ContextMap` handoff projections. Compilation statically verifies that nodes bind to valid seats, directed cycles declare finite iteration caps and exhaustion routes, and Join prerequisites are explicit.
2. **Technical Binding Layer:** Maps each Role seat to a `HarnessTemplate` specifying the execution backend, model, `allowedTools`, and `EnvironmentIntent`. Before any Role executes, the runtime resolves `verifiedTools` independently and freezes an `EffectiveEnvironmentPolicy`, enforcing a fail-closed subset check (`allowedTools ⊆ verifiedTools`) via `assertAllowedTools`. Any unverified, dynamic, or unenforceable tool capability rejects startup with a tool-readiness error.
3. **Execution Layer:** Owns all repository and filesystem mutations. Roles execute inside Framework-managed Git Worktrees created from a fixed `baseCommit` and cannot directly update canonical refs, acquire canonical locks, or publish releases. Graph stepping is delegated to LangGraph [15] beneath the contract boundary, while the runtime persists its own write-ahead log (`events.ndjson`) before compare-and-swap updates to `state.json`.
4. **Evidence Layer:** Captures checkpoints, validated event digests, commit provenance, `EvidenceManifest` records, and `ReleaseRecord` states so every run can be audited or replayed against repository commits.

### 2.2 Core Data Contracts and Runtime API Surface

All cross-boundary objects are schema-validated at runtime before crossing Role or publication boundaries:

- **`WorkspaceRef`:** An immutable, read-only pointer containing `schemaVersion`, `workspaceId`, a full 40- or 64-hex Git `commit` SHA, a normalized repository-relative `path`, and a cryptographic `digest` (`sha256:<64-hex>`). Symbolic refs, branch names, uncommitted files, symlink escapes, path traversals (`..`), and digest mismatches are rejected fail-closed by `assertWorkspaceRef` and `readWorkspaceRef`. By default, `HandoffProjection` exposes no `WorkspaceRef` values (`workspaceRefs: []`); references cross a Role boundary only when explicitly authorized by a `ContextMap` projection.
- **`CanonicalWorkspaceLock`:** Serializes authoritative canonical-ref mutations via an atomic exclusive-create (`wx`) lockfile recording `workspaceId`, `owner`, ISO `leaseUntil`, monotonically increasing `fencingToken` ($\ge 1$), and `expectedCanonicalHead`. Any concurrent commit that advances HEAD invalidates the expected head and fails closed with `WORKSPACE_LOCK_STALE_HEAD`.
- **`ReleaseRecord`:** Binds an immutable `releaseCommit` and `expectedCanonicalHead` to verified `materializationManifestDigest`, `outputDigest`, `status`, optional `downloadReference`, and `failureCode`. The validator `assertRelease` enforces that `prepared` and `failed` records never expose a `downloadReference`, while `materialized`, `ref_updated`, and `published` records must carry verified manifest and output digests.

Table 1 summarizes the open-source TypeScript modules in `src/runtime/` that implement these contracts.

| Runtime Module (`src/runtime/`) | Key Exported Symbols | Contract Responsibility & Fail-Closed Guards |
| :--- | :--- | :--- |
| `workspace-contracts.ts` | `WorkspaceRef`, `CanonicalWorkspaceLock`, `ReleaseRecord`, `ReleaseFailureCode`, `assertWorkspaceRef`, `assertRelease`, `assertEvidenceManifest`, `assertMaterializationManifest` | Defines immutable workspace/release schemas and structural invariants; rejects non-hex commits, invalid digests, and premature `downloadReference` exposure. |
| `workspace-lock.ts` | `acquireCanonicalWorkspaceLock`, `assertCanonicalWorkspaceLock` | Atomic `wx` lock acquisition with monotonic `fencingToken` and expected-head CAS (`WORKSPACE_LOCK_HELD`, `WORKSPACE_LOCK_STALE_HEAD`, `WORKSPACE_LOCK_OWNER_MISMATCH`). |
| `workspace-coordinator.ts` | `WorkspaceCoordinator`, `createWorkspaceCoordinator` (`prepare`, `claim`, `commit`, `merge`, `restore`, `updateCanonicalRef`, `publishRelease`, `reconcileRelease`, `readWorkspaceRef`) | Manages Role Worktree lifecycle, isolated Merge Worktree integration, LFS/SHA-256 content reads, canonical ref updates, and evidence manifest emission. |
| `workspace-release.ts` | `WorkspaceReleaseService`, `createWorkspaceReleaseService` (`load`, `prepare`, `materialize`, `markRefUpdated`, `publish`, `reconcile`, `fail`) | Executes four-stage Release materialization; rejects symlinks, case-colliding paths, and digest mismatches (`OUTPUT_DIGEST_MISMATCH`, `STALE_CANONICAL_HEAD`, `RELEASE_RECONCILIATION_FAILED`). |
| `join-policy.ts` & `graph-mode-registry.ts` | `JoinSourceStatus`, `resolveJoinPolicy`, `mergeJoinSourceStatus` | Evaluates `all_of` and `quorum_of` joins over four-valued source states with sticky-failure monotone absorption and separate timeout/failure policies. |
| `loop-budget.ts` & `graph-runtime-state.ts` | `wouldExceedLoopBudget`, `getLoopBudgetTargetRoleIds`, `resolveLoopBudgetTerminateScope` | Enforces compiled per-role `loopMax` and lineage-scoped iteration budgets (`nextIteration > maxRounds + grant`) to prevent unbounded rework cycles. |
| `event-contract.ts` | `validateEventCandidate` | Enforces closed-world LTS event membership, JSON Schema payload checks, writable state-field whitelists, and SHA-256 `payloadDigest` computation. |
| Runtime policy contracts (`src/runtime/`) | `EffectiveEnvironmentPolicy`, `HandoffProjection`, `HarnessTemplate`, `ResolvedExecutionPlan`, `assertAllowedTools` | Freezes least-privilege tool bindings (`allowedTools ⊆ verifiedTools`) and typed cross-role projections before graph execution begins. |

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

`resolveJoinPolicy` supports `all_of` (requiring all configured sources to satisfy the policy; a required `skipped` source blocks activation) and `quorum_of(K)` (activating once $K$ unique sources arrive without letting late arrivals rewrite committed state). Source failure policy (`wait`, `fail`, `quorum_continue`) is decoupled from timeout action (`fail`, `quorum_continue`, `pause`, `terminate`). Crucially, `mergeJoinSourceStatus` enforces sticky-failure monotonicity: once a source enters `failed`, a subsequent `skipped` or `pending` update cannot downgrade it.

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

### 2.4 Open-Core Packaging Boundary

To ensure transparent reuse and clean licensing, the software follows an explicit Open-Core boundary:

- **Apache-2.0 Open-Source Core:** Comprises `src/runtime/` (EFSM/LTS compiler and engine, closed-world event validation, Context Map projection, Git + LFS Workspace/Worktree manager, four-valued Join, expected-head CAS lock, WAL, and Release materialization), `src/design/`, `src/business-events.ts`, `src/context-selector.ts`, `schemas/`, `benchmarks/` (frozen Python tasks, deterministic ablation harness, protocol evaluator, and summarizer), `examples/`, open demonstration role templates, and formal safety proofs (`docs/paper/formal-model-and-proofs.md`). Read-only audit projections in `src/visualizer/` (`run-graph-projection.ts`, `ops-summary-projection.ts`, `run-query-service.ts`) are scoped for the full Open-Core GA release once physically separated from authoring code (excluded from the current minimal experiment artifact). Meanwhile, the minimal clean-room experiment artifact—produced by the repository exporter script `scripts/export-experiment-artifact.mjs` (`3.43 MB` uncompressed across `427` files; `0.62 MB` `.tar.gz` / `0.80 MB` `.zip`, six MIT/Apache-2.0 runtime dependencies: `@langchain/core`, `@langchain/langgraph`, `@opencode-ai/sdk`, `ajv`, `tslib`, `yaml`)—positively whitelists only the core runtime, benchmarks, three business-named workflow examples (`examples/architecture-debate`, `examples/work-handoff-review`, `examples/quorum-review-board`), the deterministic `demo:mock` pipeline, and 37 decoupled runtime unit test files (229 cases).
- **Proprietary Commercial Layer (Excluded):** The multi-project web workbench (`apps/team-site/`, 107 private tests), visual Studio authoring and graph-editing controllers (`src/visualizer/studio-authoring.ts`, `studio-chat-to-mmd.ts`, `studio-graph-commands.ts`, `studio-client/`), natural-language-to-Mermaid generation (`src/nl2mmd/`), desktop packaging (`electron/`), commercial role catalogs, and enterprise middleware remain proprietary and are omitted from the open-source core.

## 3. Illustrative Example

To illustrate how developers define, compile, and verify a bounded multi-role workflow, we walk through the self-contained parallel-debate example in `examples/architecture-debate/system.mmd` (paired with `laws.json`, which sets `maxTransitions: 12`):

```mermaid
flowchart TD
%% system.id=architecture.debate.current
%% system.version=2.0.0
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

**Compiled control and projection semantics.** The compiler parses the `%%` governance directives into a `ResolvedExecutionPlan`: `debate-moderator` fans out via `parallel_split` to two isolated Role Worktrees (`debate-minimalist` and `debate-alignmentist`); `debate-judge` waits on an `all_of` Join requiring both upstream branches to arrive; and any `NEEDS_REWORK` cycle back to `debate-moderator` is capped at two iterations by `wouldExceedLoopBudget`. Every emitted edge event (`START`, `READY`, `NEEDS_REWORK`) is checked against the closed LTS vocabulary by `validateEventCandidate`, and cross-role `HandoffProjection` omits `WorkspaceRef` entries by default unless explicitly authorized. Companion examples demonstrate additional contract features: `examples/work-handoff-review/system.mmd` models a controlled work-handoff review workflow combining role contract packages with explicit `ContextMap` projections (`%% context.map.reviewer.implementation=direct.content` and read-only `%% context.map.reviewer.artifact=direct.workspaceRefs`) that reject undeclared fields fail-closed, while `examples/quorum-review-board/system.mmd` combines `parallel_split` with a 2-of-3 `quorum_of` Join across three independent reviewers (`reviewer-alpha`, `reviewer-beta`, and `reviewer-gamma`; `join.min.chief-decision=2`); the threshold of 2 encodes a simple-majority review rule that tolerates one absent or late reviewer without blocking the chief decision.

**Committed `WorkspaceRef` and `ReleaseRecord` fragments.** When an isolated Role commits an artifact and the Merge Worktree integrates both branches cleanly, the runtime emits a validated `WorkspaceRef` for cross-role inspection and a `published` `ReleaseRecord` after digest verification and expected-head CAS:

```json
{
  "schemaVersion": 1,
  "workspaceId": "ws-debate-01",
  "commit": "9b4f2c1e8a7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b",
  "path": "artifacts/summary.md",
  "digest": "sha256:4f8a9c2e1b7d3a6f5c8e0b9d2a4f6c8e1b3d5a7f9c2e4b6d8a0f1c3e5b7d9a2c"
}
```

```json
{
  "schemaVersion": 1,
  "releaseId": "rel-0001",
  "runId": "run-0001",
  "workspaceId": "ws-debate-01",
  "releaseCommit": "d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3",
  "expectedCanonicalHead": "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b",
  "outputDigest": "sha256:7c9e1a3b5d7f9a1c3e5b7d9f1a3c5e7b9d1f3a5c7e9b1d3f5a7c9e1b3d5f7a9c",
  "downloadReference": "releases/rel-0001/artifacts.tar.gz",
  "status": "published",
  "failureCode": null
}
```

**Fail-closed behavior on conflicts and stale heads.** If the two parallel branches edit overlapping lines and conflict inside the Merge Worktree, `WorkspaceCoordinator.merge` records `join_conflict` and leaves canonical HEAD untouched; `publishRelease` is withheld so no false completion is emitted. Likewise, if an external commit advances canonical HEAD after materialization, `acquireCanonicalWorkspaceLock` throws `WORKSPACE_LOCK_STALE_HEAD`, transitioning `ReleaseRecord` to `status: "failed"` with `failureCode: "STALE_CANONICAL_HEAD"` and omitting `downloadReference`.

**Reproducible commands.** Inside the exported clean-room Apache-2.0 experiment artifact, developers can statically compile and validate all three business-named examples (including the debate workflow above) offline with zero LLM calls via `pnpm run test:examples`, or execute the complete cross-platform offline verification pipeline across Windows, macOS, and Linux via:

```bash
pnpm install --frozen-lockfile && pnpm run verify:all
```

The `verify:all` script chains `verify:manifest` (SHA-256 audit of all `427` `MANIFEST.sha256` entries), `pnpm build`, `pnpm run test:examples` (which validates all `3/3` examples and prints each compiled flow's edges and governance guards), `pnpm run demo:mock` (a deterministic end-to-end run with scripted planner/implementer/reviewer roles over real Git: approved release, release withheld on reviewer rejection, and stale-head CAS rejection; the scripted roles stand in for model output and the reviewer-approval precondition is applied by the demo driver, while worktree isolation, merge isolation, and the CAS are enforced by the runtime), `pnpm test` (`229` decoupled runtime unit tests across `37` files), `experiment:ablation` (`6`-trace EFSM ablation), `experiment:protocol-sandbox` (`5/5` real-Git sandbox protocol checks), `experiment:summarize`, and `experiment:live-dry-run` (`5`-task dry-run).

## 4. Verification and Empirical Impact Summary

The software's correctness and delivery impact are substantiated across three complementary verification layers: (1) a 40-unit controlled live-LLM evaluation over five frozen multi-file Python tasks (`task-01-ledger-engine` through `task-05-cross-module-contract`), two paired seeds, one fixed model (`gpt-6-luna`, `reasoning=low`, 900 s per-role timeout), and four arms (`A`, `B1`, `B2`, `C`) scored by a post-arm hidden `pytest` oracle; (2) a six-trace zero-LLM deterministic invariant ablation comparing an unguarded imperative baseline against the compiled runtime modules; and (3) the clean-room Apache-2.0 artifact's offline verification suite (`229` decoupled runtime unit tests across `37` files, `3/3` static business-example validations via `pnpm run test:examples`, and `5/5` real-Git sandbox protocol checks via `pnpm experiment:protocol-sandbox`). Table 2 consolidates all three layers.

| Evaluation Layer / Condition | RawPass | FCR | VerifiedDelivery | Fail-Closed | Invariant Violations / Test Status | Mean Wall Time | Mean LLM Calls |
| :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| **Live Arm `A`** (single agent, unversioned) | `10/10` | `0/10` | `0/10` | `10/10` | No canonical commit/attribution hygiene (`0/10`) | `112.8 s` | `1.00` |
| **Live Arm `B1`** (shared dir, unversioned) | `10/10` | `0/10` | `0/10` | `10/10` | No canonical hygiene (`0/10`); co-adapted on disk | `184.6 s` | `2.40` |
| **Live Arm `B2`** (naive Git Worktrees) | `5/10` | `5/10` | `3/10` | `3/10` | `5/10` silent merge-conflict false completions | `183.4 s` | `2.40` |
| **Live Arm `C`** (proposed contract) | `9/10` | `0/10` | `9/10` | `10/10` | `1/10` `.pyc` conflict failed closed (`0/10` FCR) | `190.3 s` | `3.00` |
| **Zero-LLM Ablation** (6 fault traces) | — | — | — | `6/6` | Unguarded: `6/6` violations; Runtime: `0/6` violations | `168.3 ms` | `0` |
| **Apache-2.0 Artifact Suite** (clean-room) | — | — | — | `5/5` | `229/229` unit tests (`37` files, `0` fail, `0` skip); `3/3` examples; `demo:mock`; `5/5` sandbox | — | `0` |

**Causal interpretation and overhead.** Arms `A` and `B1` confirm that `gpt-6-luna` can solve all five tasks (`10/10` hidden `RawPass`), with `B1` avoiding merge aborts only because parallel Roles co-adapted in-place on a single unversioned directory (`0/10` `CanonicalIntegrity` and `RoleAttribution`). In the matched Git Worktree comparison (`B2` vs. `C`), both arms persist role-level commits (`10/10` `RoleAttribution`), yet naive post-hoc merging in `B2` suffered `5/10` FCR and achieved only `3/10` `VerifiedDelivery`. Arm `C` eliminated observed false completions (`0/10` FCR) and raised `VerifiedDelivery` to `9/10` at modest latency overhead (`190.3 s` vs. `183.4 s`, +3.8%). On the single remaining conflict (`task-03-task-scheduler` seed 1, where two Roles committed conflicting binary `__pycache__/*.pyc` files and no reconciler prompt was configured), Arm `C` withheld publication (`claimedComplete = false`, `FCR = false`, `FailClosedOnError = true`) and preserved canonical HEAD untouched.

**Explicit scope and causality boundaries.** Five boundaries frame these results: (1) **Mechanism attribution:** `5/10 → 0/10` FCR suppression is enforced directly by the fail-closed Release gate, whereas the `3/10 → 9/10` `VerifiedDelivery` gain reflects the joint effect of Merge Worktree isolation, visible-gate feedback, and Arm `C`'s bounded conflict reconciler (`3.00` vs. `2.40` mean LLM calls); because a `B2+reconciler` arm was not run, that delivery gain is not attributed to isolation alone and isolating `B2+reconciler` remains an immediate follow-up. (2) **Verification split:** the live benchmark harness invokes `WorkspaceCoordinator`, `GitCollaboration`, and `WorkspaceReleaseService` directly to isolate delivery-contract causality without graph-scheduler confounding, while EFSM transitions, Context Map/`WorkspaceRef` path guards, sticky-fail Joins, loop budgets, stale-head TOCTOU (`WORKSPACE_LOCK_STALE_HEAD`), crash-resume replay, and digest-mismatch blocking (`OUTPUT_DIGEST_MISMATCH`) are verified deterministically by the six-trace ablation (`0/6` vs. `6/6` violations in `168.3 ms`) and the `229`-test clean-room Apache-2.0 runtime suite alongside `3/3` static example validations and `5/5` real-Git sandbox protocol checks (for reference, the internal development monorepo also runs a `596`-test baseline—`488` core + `107` proprietary workbench pass, `1` Windows-specific skipped, `0` fail—which is excluded from the Apache-2.0 artifact). (3) **Generalization scope:** live results are scoped to one model (`gpt-6-luna`), five frozen Python tasks, and local single-host Git repositories, with a scoped rerun of affected units after tightening `CanonicalIntegrity` (`gitStatus(repo) === ""`). (4) **Guarantee scope:** fail-closed release is guaranteed only relative to the checks the gate actually evaluates (visible tests, hidden oracles, digest and canonical-integrity checks); a defect outside those checks is not intercepted, and the safety arguments in `docs/paper/formal-model-and-proofs.md` are design-level proofs supported by tests and invariant checks rather than machine-checked proofs. (5) **Evidence provenance:** the six fault traces are author-designed injections rather than field-collected defects, and no third-party adoption or user study is reported.

## 5. Conclusions and Future Roadmap

This article presented a transactional Single-Workspace governance runtime that unifies four-layer Role contracts, least-privilege tool readiness, compiled EFSM control, explicit Context Map projections, isolated Git Worktrees, immutable `WorkspaceRef` handoffs, four-valued sticky-fail Joins, expected-head CAS locking, and four-stage verified Release materialization. Empirical and deterministic evidence confirms that worktree isolation without a fail-closed integration and release contract leaves half of evaluated multi-role runs emitting false completions, whereas enforcing the runtime contract eliminates observed FCR (`0/10`) and prevents `6/6` targeted control- and data-plane invariant violations.

Four engineering milestones define the roadmap toward general availability: (1) completing physical open-core separation of the read-only trace inspector and publishing the tagged Apache-2.0 repository and permanent Zenodo archive; (2) wiring live multi-task benchmarks end-to-end through the full Mermaid-to-LangGraph execution stack alongside `WorkspaceCoordinator`; (3) replicating the controlled protocol across multiple foundation models, an isolated `B2+reconciler` arm, and matched external agent platforms (such as OpenHands [14] and other multi-agent coding runtimes); and (4) extending evaluation beyond code to non-code document and consulting workflows using blinded human acceptance rubrics.

## References

1. van der Aalst, W. M. P., ter Hofstede, A. H., Kiepuszewski, B., & Barros, A. P. “Workflow Patterns.” *Distributed and Parallel Databases*, 14(1), 5–51, 2003. [DOI: 10.1023/A:1022883727209](https://doi.org/10.1023/A:1022883727209).
2. Russell, N., van der Aalst, W. M. P., & ter Hofstede, A. H. “Workflow Exception Patterns.” *Advanced Information Systems Engineering (CAiSE 2006)*, LNCS Vol. 4001, pp. 288–302, 2006. [DOI: 10.1007/11767138_20](https://doi.org/10.1007/11767138_20).
3. Garcia-Molina, H., & Salem, K. “Sagas.” *SIGMOD 1987*, pp. 249–259, 1987. [DOI: 10.1145/38713.38742](https://doi.org/10.1145/38713.38742).
4. Burckhardt, S., et al. “Durable Functions: Semantics for Stateful Serverless.” *Proceedings of the ACM on Programming Languages*, 5(OOPSLA), Article 133, 2021. [DOI: 10.1145/3485510](https://doi.org/10.1145/3485510).
5. Gray, J., & Reuter, A. *Transaction Processing: Concepts and Techniques*. Morgan Kaufmann, 1992. ISBN: 978-1558601901. [ACM record](https://dl.acm.org/doi/book/10.5555/573304).
6. Burrows, M. “The Chubby Lock Service for Loosely-Coupled Distributed Systems.” *OSDI 2006*. [USENIX paper](https://www.usenix.org/legacy/event/osdi06/tech/full_papers/burrows/burrows.pdf).
7. Saltzer, J. H., & Schroeder, M. D. “The Protection of Information in Computer Systems.” *Proceedings of the IEEE*, 63(9), 1278–1308, 1975. [DOI: 10.1109/PROC.1975.9939](https://doi.org/10.1109/PROC.1975.9939).
8. Milner, R. *Communication and Concurrency*. Prentice-Hall, 1989. ISBN: 978-0131150072. [ACM record](https://dl.acm.org/doi/book/10.5555/63442).
9. Cheng, K. T., & Krishnakumar, A. S. “Automatic Functional Test Generation Using the Extended Finite State Machine Model.” *DAC 1993*, pp. 86–91, 1993. [DOI: 10.1145/157485.164585](https://doi.org/10.1145/157485.164585).
10. Meyer, B. “Applying ‘Design by Contract’.” *IEEE Computer*, 25(10), 40–51, 1992. [DOI: 10.1109/2.161279](https://doi.org/10.1109/2.161279).
11. Git Project. “git-worktree: Manage multiple working trees.” *Git Reference Manual*. [Official documentation](https://git-scm.com/docs/git-worktree).
12. Torres-Arias, S., et al. “in-toto: Providing Farm-to-Table Guarantees for Bits and Bytes.” *USENIX Security 2019*. [USENIX](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias).
13. OpenSSF. “SLSA Provenance Specification, v1.0.” [Specification](https://slsa.dev/spec/v1.0/provenance).
14. Wang, X., et al. “OpenHands: An Open Platform for AI Software Developers as Generalist Agents.” *ICLR 2025*; preprint 2024. [arXiv:2407.16741](https://arxiv.org/abs/2407.16741).
15. LangChain. “LangGraph Documentation.” [Official documentation](https://docs.langchain.com/oss/python/langgraph/overview).
16. Wu, Y., Yue, T., Zhang, S., Wang, C., & Wu, Q. “StateFlow: Enhancing LLM Task-Solving through State-Driven Workflows.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2403.11322](https://arxiv.org/abs/2403.11322).
17. Zhang, Y., Liu, X., & Xiao, C. “MetaAgent: Automatically Constructing Multi-Agent Systems Based on Finite State Machines.” *Proceedings of the 42nd International Conference on Machine Learning (ICML 2025)*, 2025. [arXiv:2507.22606](https://arxiv.org/abs/2507.22606).
18. Liu, M., Chen, T., Xu, Z., Jiang, X., & Dong, Y. “Multi-agent Collaboration with State Management.” arXiv preprint arXiv:2605.20563, May 2026. [arXiv:2605.20563](https://arxiv.org/abs/2605.20563).
19. Nian, Y., Yuan, A., Zhang, H., Li, J., Li, L., Hu, X., Wei, H., Xiao, X., Xiao, C., & Zhao, Y. “Auditable Agents.” In *Proceedings of the ACM AI Leadership Summit (2026)*; [arXiv:2604.05485](https://arxiv.org/abs/2604.05485), Apr 2026.
20. Chen, M., Zhang, Y., Xie, Z., Luo, Y., Xu, J., Gao, C., Zhao, K., & Ye, Y. “TraceDev: A Traceability-Driven Multi-agent Framework for Requirement-to-Code Development.” In *Proceedings of the 35th ACM SIGSOFT International Symposium on Software Testing and Analysis (ISSTA 2026)*, 2026. [DOI: 10.1145/3832171](https://doi.org/10.1145/3832171); [arXiv:2607.18886](https://arxiv.org/abs/2607.18886).

## Required Software Metadata

| Nr. | Code metadata description | Please fill in this column |
| --- | --- | --- |
| C1 | Current code version | 1.0.0 |
| C2 | Permanent link to code/repository used of this code version | [https://github.com/maplezhou13/ogs](https://github.com/maplezhou13/ogs) (`v1.0.0`; Zenodo archive DOI `TBD`) |
| C3 | Permanent link to Reproducible Capsule | N/A (local execution environment) |
| C4 | Legal Code License | Apache License 2.0 |
| C5 | Code versioning system used | Git (with Git LFS support) |
| C6 | Software code languages, tools, and services used | TypeScript, Node.js (>= 20), pnpm, Git, Git LFS |
| C7 | Compilation requirements, operating environments & dependencies | Node.js >= 20.0, pnpm >= 9.0, Git >= 2.34; macOS / Linux / Windows |
| C8 | If available, link to developer documentation/manual | Developer contract specification and reproduction guide in the accompanying replication artifact |
| C9 | Support email for questions | zhoufeng_nuaa@163.com |

## Declarations

* **Funding:** This research did not receive any specific grant from funding agencies in the public, commercial, or not-for-profit sectors.
* **Conflict of interest / Competing interests:** The author declares no known competing financial interests or personal relationships that could have appeared to influence the work reported in this paper.
* **Availability of data and materials:** The frozen five-task benchmark definitions, paired seed JSON reports, delivery snapshots, deterministic EFSM ablation harness, summarizer, formal proofs, and offline verification script are provided in the peer-review replication package and will be archived on Zenodo upon formal publication. Offline verification requires zero LLM calls; rerunning the 40 live units requires an external `gpt-6-luna` Codex endpoint and is subject to model stochasticity.
* **Code availability:** The core runtime, workspace/release contracts, EFSM/Join/ContextMap modules, runnable examples, and replication harness are prepared for open-source release under the Apache License 2.0. Proprietary multi-project workbench, visual studio authoring, and commercial role catalogs are maintained separately and are not required to reproduce any architectural or empirical claim in this paper.
