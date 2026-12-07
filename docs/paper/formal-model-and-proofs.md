# Protocol Specification and Design-Level Invariant Arguments

> **Status:** Formal protocol specification and design-level invariant arguments (Online Supplementary Material) supporting the main Original Software Publication (OSP) manuscript.  
> **Scope Boundary:** Every invariant below is analyzed over the **proposed transactional single-workspace protocol model** under explicit system assumptions (stated in §6). These design-level arguments specify structural safety and termination boundaries of the Framework runtime and are backed by executable tests rather than machine-checked formal proofs; they do **not** claim semantic correctness of LLM outputs, cryptographic tamper-proofing of local disk storage, or immunity to host OS compromises.

---

## 1. Role-Contract EFSM Algebra

### Definition 1 (Collaboration Graph and Role-Contract EFSM)

A workflow in the proposed framework is compiled from a restricted Mermaid topology and Role Contracts into an **Extended Finite-State Machine (EFSM)** tuple:

$$
\mathcal{M} = (V, E, \Sigma, \mathcal{X}, \delta, s_0, F, \kappa, \alpha, \beta)
$$

where:
- $V$ is a finite set of **invariant Role Contracts** (durable role specifications), decoupled from transient model sessions or backend processes.
- $E \subseteq V \times V$ is the directed handoff relation.
- $\Sigma$ is the finite, closed system-level **LTS transition event vocabulary** (`READY`, `APPROVED`, `REJECTED`, `NEEDS_REWORK`, `BLOCKED`, together with system events `START` and `ERROR` / `ERROR.<CODE>`), bound to Semantic IR (`SemanticIR.version`) transition rules; runtime control/audit events such as `loop_exhausted` are emitted by loop-exhaustion guards rather than authored as Role flow events. Any event $e \notin \Sigma$ is rejected fail-closed at runtime.
- $\mathcal{X} = \mathcal{X}_{\text{biz}} \times \mathcal{X}_{\text{ctx}} \times \mathcal{X}_{\text{join}} \times \mathcal{X}_{\text{loop}} \times \mathcal{X}_{\text{ws}} \times \mathcal{X}_{\text{ctrl}}$ is the typed, persisted extended state space:
  - $\mathcal{X}_{\text{biz}}$: structured business state and reducer outputs;
  - $\mathcal{X}_{\text{ctx}}$: immutable task brief and per-hop projected context;
  - $\mathcal{X}_{\text{join}}$: Join-scope source outcome maps indexed by $(v_{\text{join}}, \text{lineageId}, \text{loopIter})$;
  - $\mathcal{X}_{\text{loop}}$: lineage-bound loop iteration counters $c(\ell) \in \mathbb{N}$ for each static cycle $\ell$;
  - $\mathcal{X}_{\text{ws}}$: Git + LFS Workspace state (canonical ref head $h_{\text{canon}}$, Role commits, merge commits, Release records);
  - $\mathcal{X}_{\text{ctrl}}$: human-control / review pause state, checkpoint version, and plan fingerprint $H(\mathcal{M})$.
- $\kappa : V \to \mathcal{P}(\mathcal{F}_{\text{data}}) \times \mathcal{P}(\mathcal{F}_{\text{ref}})$ (with per-source selectors such as `source(<roleId>).*` at Joins, alongside per-edge handoff schemas) assigns each Role Contract declaring a Context Projection Map (`context.map`) a typed **Context Projection Map contract** specifying the exact permitted data fields $\mathcal{F}_{\text{data}}$ and authorized read-only `WorkspaceRef` projections $\mathcal{F}_{\text{ref}}$.
- $\alpha : V \to 2^{\mathcal{T}} \times \Pi_{\text{env}}$ binds each Role Contract to its Execution Binding Template (`allowedTools`, `EnvironmentIntent`), which Runtime validates fail-closed against independently verified backend capabilities (rejecting startup with a tool-readiness error if any configured tool is unverified):
  $$
  \mathcal{T}_{\text{eff}}(v) = \text{allowedTools}(v) \quad \text{subject to } \text{allowedTools}(v) \subseteq \text{verifiedTools}(v).
  $$
- $\beta : \mathcal{L}(\mathcal{M}) \to \mathbb{N}^+$ assigns a compile-time **finite loop budget** $B(\ell) \ge 1$ (`loop.max.<roleId>` validated on every cycle strongly connected component at compile time) together with review/exhaustion metadata (`onExhausted` / `waiting_review`).
- $\delta : (V \times \Sigma \times \mathcal{X}) \rightharpoonup (2^V \times \mathcal{X} \times \mathcal{W})$ is the partial transition function emitting next active Role Contracts, updated extended state, and durable WAL facts $\mathcal{W}$ (`events.ndjson`) prior to CAS state-snapshot updates (`state.json`).
- $s_0 \in V \times \mathcal{X}$ is the initial configuration; $F \subseteq V \times \mathcal{X}$ is the set of terminal configurations (`done`, `failed`, `terminated`, `waiting_review`).

### Remark 1 (Strict Inclusion of DAGs: $\text{DAG} \subsetneq \text{EFSM}$)

Any acyclic workflow graph $G = (V, E)$ with $\mathcal{L}(G) = \emptyset$ is a degenerate instance of $\mathcal{M}$ with trivial loop budget map $\beta = \emptyset$ and singleton handoff event alphabet $\Sigma_{\text{DAG}} = \{\text{READY}\}$ (plus system `START`). Conversely, $\mathcal{M}$ strictly subsumes DAGs by supporting bounded review/rework cycles ($\mathcal{L}(\mathcal{M}) \neq \emptyset$) with static exhaustion exits and four-valued concurrent Join scopes.

---

## 2. Context Projection Map Closure

Let $\mathcal{U}$ be the universe of candidate context keys and workspace references available in the global extended state $x \in \mathcal{X}$. For a target Role Contract $v \in V$ declaring a Context Projection Map contract $\kappa(v) = (K_{\text{data}}(v), K_{\text{ref}}(v))$ (with optional per-source qualifiers for incoming edges), define the **Context Projection Map operator** $\pi_{\text{in}}(x, v)$:

$$
\pi_{\text{in}}(x, v) = \Big(
  \{(k, x.\text{biz}[k]) \mid k \in K_{\text{data}}(v) \cap \text{dom}(x.\text{biz})\},\;
  \{r \in x.\text{refs} \mid \text{authorized}(r, K_{\text{ref}}(v)) \land \text{validRef}(r)\}
\Big)
$$

where $\text{validRef}(r)$ guarantees: (i) $r.\text{commit}$ is a full 40- or 64-character immutable Git commit hash in the project Workspace; (ii) $r.\text{path}$ is normalized inside the committed tree with no symlink escape or path traversal; and (iii) the content digest of `(r.commit, r.path)` matches $r.\text{digest}$ (checked against the Git tree/LFS store at commit time and structurally validated on every projection).

### Invariant 1 (Fail-Closed Field Closure and Default Non-Exposure of Workspace References)

Under the Context Projection Map contract (for every Role Contract $v$ with a declared Context Projection Map; when omitted, runtime falls back to upstream summary text without exposing `WorkspaceRef` values):
1. **Field Closure:** For every invocation of Role $v$, the input domain visible to $v$ satisfies $\text{dom}(\pi_{\text{in}}(x, v)_{\text{data}}) \subseteq K_{\text{data}}(v)$. Any undeclared field $k^* \in \text{dom}(x.\text{biz}) \setminus K_{\text{data}}(v)$ (including canary fields) is absent from $v$'s projected input.
2. **Default Ref Non-Exposure:** If $K_{\text{ref}}(v) = \emptyset$ (the default), then $\pi_{\text{in}}(x, v)_{\text{ref}} = \emptyset$; no `WorkspaceRef` crosses the Role boundary.
3. **Commit Immutability:** Every reference $r \in \pi_{\text{in}}(x, v)_{\text{ref}}$ resolves to an immutable committed Git object rather than a mutable working-tree path.

**Design argument.**
1. By construction (`buildProjectedContext` in [`src/runtime/role-input-projector.ts`](../../src/runtime/role-input-projector.ts)), $\pi_{\text{in}}$ iterates exclusively over the statically compiled allowlist $K_{\text{data}}(v)$ rather than blacklisting fields from $\text{dom}(x.\text{biz})$. Hence $k^* \notin K_{\text{data}}(v) \implies k^* \notin \text{dom}(\pi_{\text{in}}(x, v)_{\text{data}})$. Missing required selectors fail closed (`ROLE_CONTEXT_PATH_MISSING`) rather than falling back to unfiltered state.
2. When $K_{\text{ref}}(v) = \emptyset$, $\text{authorized}(r, \emptyset) = \bot$ for all $r$, yielding $\pi_{\text{in}}(x, v)_{\text{ref}} = \emptyset$.
3. Commit-time Git tree/blob/symlink/LFS/digest verification (`workspaceRefsForCommit` / `readCommittedBlob` in [`src/runtime/git-collaboration.ts`](../../src/runtime/git-collaboration.ts)) together with projection-time structural validation (`assertWorkspaceRef` in [`src/runtime/workspace-contracts.ts`](../../src/runtime/workspace-contracts.ts)) reject symbolic refs, branch names, tags, uncommitted paths, path traversals, symlinks, and digest mismatches.

*Implementation reference:* [`tests/context-map-compiler.test.mjs`](../../tests/context-map-compiler.test.mjs), [`tests/context-selector.test.mjs`](../../tests/context-selector.test.mjs), [`tests/workspace-contracts.test.mjs`](../../tests/workspace-contracts.test.mjs).

---

## 3. Four-Valued Join Calculus & Sticky-Failure Invariant

For a Join scope $\sigma = (v_{\text{join}}, \text{lineageId}, \text{loopIter})$ with declared source roles $S = \{u_1, \dots, u_m\}$, each source carries a state in the four-valued domain:

$$
\mathbb{J} = \{\texttt{pending}, \texttt{arrived}, \texttt{skipped}, \texttt{failed}\}.
$$

Define the binary merge operator $\sqcup : \mathbb{J} \times \mathbb{J} \to \mathbb{J}$ (implemented as `mergeJoinSourceStatus(previous, next)` in [`src/runtime/graph-mode-registry.ts`](../../src/runtime/graph-mode-registry.ts)):

| `previous \ next` | `pending` | `arrived` | `skipped` | `failed` |
| :--- | :---: | :---: | :---: | :---: |
| **`pending`** | `pending` | `arrived` | `skipped` | `failed` |
| **`arrived`** | `arrived` | `arrived` | `arrived` | `failed` |
| **`skipped`** | `skipped` | `skipped` | `skipped` | `failed` |
| **`failed`** | `failed` | `failed` | `failed` | `failed` |

### Invariant 2 (Sticky-Failure Absorption and Monotonic Progression)

1. **Absorbing Failure ($\top$-Property):** `failed` is a two-sided absorbing element under $\sqcup$:
   $$
   \forall s \in \mathbb{J},\quad \texttt{failed} \sqcup s = \texttt{failed} \quad\land\quad s \sqcup \texttt{failed} = \texttt{failed}.
   $$
   In particular, a source recorded as `failed` can **never** be silently downgraded to `skipped`, `arrived`, or `pending` by subsequent branch events or timeout sweeps.
2. **Irreversibility of Resolution:** Once a source leaves `pending` to enter $\{\texttt{arrived}, \texttt{skipped}\}$, it can never revert to `pending`, nor flip between `arrived` and `skipped`; the only further transition permitted is escalation to `failed`.
3. **Deterministic Activation Boundary:**
   - Under `all_of`, activation requires $\forall u \in S,\; \text{status}(u) = \texttt{arrived}$; any source in `failed` or `skipped` blocks normal `all_of` activation and routes to the declared failure/exception policy.
   - Under `quorum_of(K)`, activation occurs as soon as $|\{u \in S \mid \text{status}(u) = \texttt{arrived}\}| \ge K$, freezing the `sourceSnapshot` in the WAL (`join_quorum_reached`); late source arrivals do not rewrite the committed quorum snapshot.

**Design argument.**
Direct exhaustive check over the 16 entries of the $\sqcup$ transition table above (and mirrored in `buildJoinSourceStatus` precedence `failed > skipped > arrived > pending`). Because `previous === "failed" || next === "failed"` is evaluated first, failure absorption holds unconditionally. For `previous ∈ {arrived, skipped}` and `next ≠ failed`, `mergeJoinSourceStatus` returns `previous`, preserving monotonic resolution.

*Implementation reference:* `mergeJoinSourceStatus` & `buildJoinSourceStatus` in [`src/runtime/graph-mode-registry.ts`](../../src/runtime/graph-mode-registry.ts#L33-L59); verified exhaustively in [`tests/join-source-snapshot.test.mjs`](../../tests/join-source-snapshot.test.mjs).

---

## 4. Workspace Isolation & Expected-Head CAS Consistency

Let $h_{\text{canon}} \in \mathcal{H}$ denote the full Git commit SHA pointed to by the Project's canonical ref in the local single-host Git environment. Every Role $v$ executes inside a dedicated Git Worktree initialized at a fixed commit $b_v \in \mathcal{H}$ and produces an immutable Role commit $c_v$ recorded by the Framework. Git Worktrees separate per-Role working directories (and per-worktree `HEAD` state) while sharing the common object store and repository-level refs; they provide workspace separation rather than an OS security sandbox (access restrictions rely on backend adapter tool allowlists and sandbox policies).

Every authoritative canonical mutation $M$ (Join merge publish, Restore, or Release publication) must execute the guarded protocol:

1. **Acquire Canonical Lock:** Acquire lock $L = (\text{owner}, \text{lease}, \text{fencingToken}, h_{\text{exp}})$ with monotonically increasing `fencingToken`.
2. **Pre-CAS Materialization / Verification:** Perform integration in an unauthoritative Merge Worktree and (for Release) materialize outputs and verify manifest + output digest *before* touching the canonical ref.
3. **Expected-Head CAS:** Atomically execute `update-ref(canonRef, h_new, expected = h_exp)`. If the current canonical head $h_{\text{canon}} \neq h_{\text{exp}}$, the operation **fails closed** with a stale-head rejection; $h_{\text{canon}}$ remains untouched and the candidate commit remains preserved for recovery/rebase.

### Invariant 3 (No Silent Lost Updates and No Dirty Overwrites)

Assume Git's ref-update CAS primitive is atomic with respect to concurrent ref writers and Roles have no direct write access to the canonical ref or other Roles' worktrees. Then:
1. **No Concurrent Dirty Write:** Two concurrently executing Roles $v_1, v_2$ cannot overwrite each other's in-progress files on disk.
2. **No Silent Lost Update:** If two authoritative mutations $M_1, M_2$ observe the same base head $h_0$ and both attempt to advance the canonical ref to $h_1$ and $h_2$ respectively ($h_1 \neq h_2$), at most one succeeds; the second is deterministically rejected by Expected-Head CAS.
3. **Conflict Safety:** If merging candidate Role commits $\{c_1, \dots, c_k\}$ produces a content conflict, the conflict is isolated inside the Merge Worktree, recorded as `join_conflict` in Run Evidence, and $h_{\text{canon}}$ is invariant.
4. **Release Publication Gate:** Intermediate `materialized` and `ref_updated` records persist `downloadReference` internally while `prepared` and `failed` records omit it; the runtime returns a `ReleaseRecord` as a published delivery if and only if expected-head CAS succeeds and the state reaches `published` after `prepared -> materialized -> ref_updated -> published`. A failure at `prepared` or `materialized` leaves $h_{\text{canon}}$ unchanged; a failure after `ref_updated` enters explicit reconciliation rather than silent publication.

**Design argument.**
1. Each Role $v_i$ operates in a disjoint filesystem directory (`worktreeId_i`) checked out from immutable commit $b_{v_i}$. Disjoint directories prevent unsynchronized in-place file overwrites.
2. Suppose $M_1$ and $M_2$ both hold $h_{\text{exp}} = h_0$. Serialization by canonical lock $L$ (with fencing token) orders their CAS attempts; without loss of generality let $M_1$ commit first, updating $h_{\text{canon}} \leftarrow h_1$. When $M_2$ executes `update-ref(canonRef, h_2, expected = h_0)`, since $h_{\text{canon}} = h_1 \neq h_0$, Git's atomic CAS rejects $M_2$.
3. Because merge execution occurs in a separate Merge Worktree prior to Step 3, any merge conflict aborts before `update-ref` is invoked, preserving $h_{\text{canon}}$.
4. Follows directly from the Release state machine transition guards in [`src/runtime/workspace-release.ts`](../../src/runtime/workspace-release.ts).

*Implementation reference:* [`src/runtime/workspace-coordinator.ts`](../../src/runtime/workspace-coordinator.ts), [`src/runtime/workspace-lock.ts`](../../src/runtime/workspace-lock.ts), [`src/runtime/workspace-release.ts`](../../src/runtime/workspace-release.ts), [`tests/workspace-coordinator.test.mjs`](../../tests/workspace-coordinator.test.mjs).

---

## 5. Bounded Control-Loop Termination

### Property 4 (Bounded-Termination Claim under Loop Budgets and a Configured Transition Cap)

Let $\mathcal{M}$ be a compiled workflow with finite Role set $|V| < \infty$ where every static cycle strongly connected component (SCC) carries a compile-time iteration cap $B(\ell) \in \mathbb{N}^+$ (`loop.max.<roleId>`). Assume each individual Role invocation terminates within its configured execution timeout (returning either a declared event $e \in \Sigma$ or a timeout/failure status). Then:
1. **Per-cycle budget enforcement:** Within any single budget epoch (without human `additionalBudget` grants), no cycle can iterate beyond its declared cap $B(\ell)$; once $c(\ell) = B(\ell)$, the runtime halts cycle progression and parks the Run in `waiting_review` (`loop_exhausted`, recording `onExhausted` metadata).
2. **Configured role-transition cap (conditional on `effectiveLaw.maxTransitions`):** For any Run in which the optional global policy constraint `effectiveLaw.maxTransitions` (positive integer configured in `laws.json`) is set, once the runtime-tracked role-execution transition counter (`transitionCount`) reaches the configured cap, the runtime fails closed before dispatching any subsequent Role invocation (`nextTransitionCount > effectiveLaw.maxTransitions`), bounding total dispatched Role executions to a finite number even across nested multi-cycle topologies or human `additionalBudget` grants.

**Design argument.**
In `src/runtime/config.ts`, `constraints.maxTransitions` is an optional positive integer; in `src/runtime/role-executor.ts`, the pre-dispatch guard checks `maxTransitions !== undefined && nextTransitionCount > maxTransitions` before invoking any Role and aborts fail-closed with a `Transition budget exceeded` failure envelope when reached. Because `effectiveLaw.maxTransitions` is finite when configured and each individual Role call is bounded by its execution timeout, dispatched Role executions terminate in finitely many steps. When `effectiveLaw.maxTransitions` is omitted, this `role-executor` guard is inactive (the fallback `DEFAULT_TRANSITION_BUDGET` in `src/runtime/graph-runner.ts` only derives LangGraph's internal `recursionLimit` and does not provide the same `effectiveLaw.maxTransitions` pre-dispatch guarantee). Independently, compile-time SCC validation requires every directed cycle to declare a finite `loop.max.<roleId>` cap and exhaustion route so individual rework loops pause at `waiting_review` (`loop_exhausted`) once their per-cycle budget is consumed.

*Note on Scope:* Property 4 is a bounded-termination (liveness) claim over dispatched Role executions in the **Framework control plane** (preventing unbounded agent ping-pong loops when `effectiveLaw.maxTransitions` is configured). It relies on per-invocation timeouts to bound individual LLM/tool calls.

---

## 6. Explicit Formal Assumptions & Evidence Boundary

To maintain strict academic rigor (aligned with §4 of the main manuscript):

| Assumption | What the Invariant Argument Covers | What Remains Outside Scope |
| :--- | :--- | :--- |
| **A1. Trusted Framework Runtime** | Framework executes projection, Join merge, locking, and CAS faithfully. | Host OS compromise, malicious modification of persisted runtime state files on disk, or bypassing the runtime. |
| **A2. Atomic Git Ref CAS & Filesystem Rename** | Local single-host expected-head CAS and WAL/snapshot atomicity. | Distributed multi-host split-brain without an external consensus lock service. |
| **A3. Bounded Per-Step Tool/LLM Execution & Configured Cap** | Per-cycle loop-budget pausing and, when optional `effectiveLaw.maxTransitions` is configured, fail-closed pre-dispatch termination of Role executions. | Runs omitting `effectiveLaw.maxTransitions`, as well as semantic quality, factual accuracy, or convergence of LLM-generated content. |
| **A4. Explicit Scope of Evidence** | Protocol properties are backed by design-level invariant arguments + deterministic unit/fault tests (`238/238` decoupled runtime unit tests across `40` files and `6/6` deterministic ablation traces). | Comparative task accuracy, hallucination reduction, and cost-efficiency are outside the scope of this descriptive functional evaluation and are not claimed here. |
