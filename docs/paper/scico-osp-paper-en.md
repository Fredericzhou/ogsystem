> **Historical extended draft.** The current OSP submission is docs/paper/elsarticle-osp/main.tex (ten-unit C-only functional smoke test plus deterministic fault matrix). This file retains the earlier 80-unit/C0/mixed analysis for provenance only and is not part of the submission package.

# OGSystem: A Contract-Based Runtime for Auditable Delivery in Multi-Role AI Workflows

**Author:** Feng Zhou  
**Affiliation:** Independent Researcher, Shanghai, China  
**ORCID:** [https://orcid.org/0009-0009-6089-971X](https://orcid.org/0009-0009-6089-971X)  
**Corresponding author:** zhoufeng_nuaa@163.com  
**Status:** Extended regular-paper mirror; the current SCICO Original Software Publication submission source is `docs/paper/elsarticle-osp/main.tex`. The clean-room `v1.0.0` code and reproducibility artifact are publicly available at https://github.com/Fredericzhou/ogsystem, with a Zenodo DOI to be added after archival.

## Abstract

Multi-role AI workflows let teams of specialized agents work in parallel on the same software project, often on different agent platforms, but coordination alone does not make their changes safe to deliver. Work can be lost, a handoff can point to an unverified version, conflicts can remain unresolved, and a run can be reported complete before anyone has checked the result. OGSystem addresses this delivery gap: it separates role coordination from release, lets each role run on its own agent platform under one delivery contract, records what each role produced and handed over, and publishes a result only after the workflow's declared checks pass. Failed checks block publication and leave the current project state unchanged; parallel work can wait for all required contributions, and rework can be bounded. The resulting record lets teams inspect how a delivery was produced instead of trusting an agent's summary. OGSystem thereby gives multi-role projects a reusable, auditable delivery layer that is independent of any single agent framework and supports both engineering and regulated workflows.

**Keywords:** large language models; multi-agent systems; workflow management; software engineering

## 1. Motivation and Significance

Multi-role AI workflows assign different tasks to specialized large language model (LLM) agents working on the same project, but their changes must be brought together before delivery. A role may finish while tests fail, a parallel edit is missing, or a merge conflict remains unresolved. This paper calls a run a false completion when it is reported complete but fails the study's independent test suite; the False Completion Rate (FCR) is the fraction of runs reported complete that fail that suite. OGSystem addresses repository handoff and release decisions: it treats role output as input to check, records which committed files are handed off, and releases a result only after declared checks pass. These checks establish repository and artifact conditions; they do not determine whether an AI-generated change is semantically correct.

Recent large-scale empirical studies substantiate these structural failure risks. An analysis of more than 1,600 annotated traces across seven multi-agent frameworks (MAST) [1] found that failures stem predominantly from specification drift, inter-agent misalignment, and premature task-verification termination rather than isolated model errors. Consequently, inter-agent natural-language review is not a reliable trust anchor because models can agree with an incorrect claim instead of checking repository state. Branch isolation alone is also insufficient. When parallel Roles edit files in separate Git Worktrees and merge back with an unguarded `git merge`, a merge conflict aborts integration, yet an unconstrained runner may still report completion or leave a partially merged tree exposed. Reliable multi-role delivery therefore depends on external, model-independent repository facts (immutable commit hashes, cryptographic content digests, atomic reference updates, and automated verification checks) tied directly to the control plane.

Related software addresses important parts of multi-agent development. ChatDev [2], MetaGPT [3], and AutoGen [4] organize communication among specialized agents; LangGraph [5], StateFlow [6], and MetaAgent [7] provide workflow or state-based control. SWE-bench [8] evaluates issue resolution, while SWE-agent [9] and OpenHands [10] provide agent interfaces and development environments. Studies of auditability, including Auditable Agents [11] and TraceDev [12], examine how agent actions can be related to requirements or recorded. OGSystem focuses on the related but narrower task of coordinating changes in a shared Git repository and deciding, from explicit checks and recorded evidence, whether a candidate change can be published. It complements workflow engines and agent frameworks rather than replacing them.

OGSystem's primary contribution is a contract-based release process for repository changes: parallel work is isolated, handoffs refer to committed content, and publication depends on checks performed by the runtime. Audit records make those decisions inspectable. An extended finite-state machine (EFSM), a standard model for systems whose transitions depend on state and data [17], supplies conditional role transitions, joins, and bounded rework. This applies an established formalism rather than proposing a new one. Git Worktrees provide the local implementation substrate. Figure 1 shows four responsibility areas: workflow rules, backend configuration, repository operations, and evidence collection.

## 2. Software Description

### 2.1 Workflow and Architecture Overview

Figure 1 separates workflow rules, model and backend settings, repository changes, and audit records. Workflow rules describe roles, transitions, parallel joins, handoff fields, and rework limits. Backend settings bind each role to a model, tool set, and execution environment; unsupported restrictions stop execution. Repository operations run roles in separate Git Worktrees based on a known commit. Worktrees separate working directories but share the Git repository, and are not operating-system sandboxes. Only the execution layer updates the project reference—the Git reference that identifies the current delivered version—or publishes a release. Audit records connect commits, digests, workflow events, and release decisions so a run can be checked after it finishes.

```mermaid
flowchart TB
  subgraph B[Workflow rules]
    R[Role and task rules]
    F[Pre-run checks]
    J[Parallel joins, rework, and handoffs]
  end
  subgraph T[Model and tool settings]
    H[Role execution settings]
    A[Model, tools, and environment]
  end
  subgraph X[Repository operations]
    P[Tool availability check]
    G[Separate workspaces and concurrency checks]
    M[Integration, verification, and release]
  end
  subgraph E[Audit records]
    C[Run events]
    V[Commits and file digests]
    L[Verification and release records]
  end
  R --> F --> J
  J --> H --> A --> P
  P --> G --> M --> L
  G --> V --> L
  P --> C
```

### 2.2 The Delivery Contract

The delivery contract centers on artifact handoffs, project-reference checks, and release records. Parallel coordination and audit records support their use. An artifact reference identifies an authorized handoff by its commit, repository-relative path, and SHA-256 content digest. By default, artifact references do not cross role boundaries; the workflow must explicitly authorize them. A project-reference check rejects an update if another change advances the expected commit. A release record stores the candidate commit, digest checks, publication status, and any failure reason. Only a published release is returned as delivered; intermediate records remain internal. Table 1 summarizes these parts and the decisions they support.

| Part | What it records or checks | Decision it supports |
| :--- | :--- | :--- |
| Artifact handoff | Commit, file path, and SHA-256 content digest | The receiver can verify which file version it received. |
| Parallel coordination | Whether required roles arrived, were skipped, or failed; optional quorum | The workflow waits for required work or proceeds at the declared quorum. |
| Project-reference check | Expected current project commit | A concurrent update is rejected instead of overwriting a newer state. |
| Release record | Candidate commit, digest checks, status, and failure reason | The runtime returns a delivery only after declared checks pass. |
| Audit records | Commits, workflow events, and release decisions | A run can be inspected without relying on a model explanation. |

### 2.3 How a Change Is Released

Figure 2 shows the path from role workspaces to a published result. Roles commit changes independently. The runtime integrates candidate changes, checks the resulting files and digests, verifies that the project reference still matches the expected commit, and records publication. If integration, a digest check, or the expected-commit check fails, publication is withheld. For parallel work, an all-of join waits for every required role; a quorum join proceeds after a configured number of distinct roles arrive. Figure 3 shows the four recorded release stages: preparation, materialization, reference update, and publication. A failed check records a reason, while a storage interruption after reference update enters explicit reconciliation.

```mermaid
sequenceDiagram
  participant G as Runtime
  participant W1 as Role worktree A
  participant W2 as Role worktree B
  participant M as Integration worktree
  participant L as Expected-version check
  participant R as Release process

  G->>W1: Start from a known commit
  G->>W2: Start from a known commit
  W1->>G: Commit changes and identify files
  W2->>G: Commit changes and identify files
  G->>M: Integrate role commits
  alt Merge conflict
    M-->>G: Withhold release; project version unchanged
  else Integrated candidate
    M-->>G: Candidate changes
    G->>R: Check files and content digests
    G->>L: Confirm project is still at expected commit
    L-->>G: Allow update or reject stale version
    G->>G: Update project version
    G->>R: Record publication
    R-->>G: Published result and audit record
  end
```

For parallel work, an all-of join waits for every required role, while a quorum join proceeds after a configured number of distinct roles arrive. A required skipped role blocks an all-of join. Once a role is recorded as failed, later updates do not erase that failure. These rules let a workflow express parallel review without treating a missing result as success.

The release process has four recorded stages, shown in Figure 3: prepare the candidate, prepare files and check their digests, update the project reference only if it still matches the expected commit, and record publication. A failed check records a reason and withholds delivery. If storage is interrupted after the reference update, the runtime reconciles the record with the project state. These records let a reader inspect what was released and why.

```mermaid
stateDiagram-v2
  state "Candidate ready" as prepared
  state "Files checked" as materialized
  state "Project updated" as ref_updated
  state "Published" as published
  state "Withheld" as failed
  [*] --> prepared
  prepared --> materialized: prepare files and check digests
  materialized --> ref_updated: expected commit is still current
  ref_updated --> published: record publication
  prepared --> failed
  materialized --> failed
  ref_updated --> failed: reconciliation fails
  published --> [*]
  failed --> [*]
```

### 2.4 Implementation and Verification Resources

The TypeScript implementation keeps workflow checks and repository operations separate from model adapters. Git operations remain local to the project workspace. Table 1 describes the delivery concepts in product terms; the archive documents their implementation. It also includes workflow examples, a deterministic mock run, EFSM checks, a Git protocol sandbox, and unit tests that can be run without model access. The supplementary protocol specification gives design-level invariant arguments, not machine-checked proofs.

## 3. Quick Start and Example

The frozen v1.0.0 archive can be built and run without model credentials:

```bash
pnpm install --frozen-lockfile
pnpm run demo:mock
```

The first command installs pinned dependencies. The second runs scripted planner, implementer, and reviewer roles against real Git Worktrees. A run from the frozen archive reports:

```text
Scenario A — approved delivery
  Release published
Scenario B — reviewer rejects (missing test): Release is withheld
  canonical HEAD untouched (fail-closed)
Scenario C — approved candidate but stale expected head: Release is rejected by CAS
  stale expected head rejected
Mock pipeline: all expectations hold (0 LLM calls, 0 network)
```

The role responses are scripted, so this reproducible demonstration makes no LLM calls.

The archived parallel-debate example shows how a workflow can specify parallel review and bounded rework. A moderator starts two reviewers; a judge waits for both results and can send the work back for at most two rounds:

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

The compiler checks that roles and transitions are declared, cycles have a limit, and each parallel join has an explicit rule. The other archived examples show how to select handoff information and proceed after two of three reviewers respond.

If integration, a digest check, or the expected-commit check fails, the runtime withholds publication and leaves the project reference unchanged. The release record identifies the failed check.

All three illustrative workflows, together with the deterministic real-Git scripted mock pipeline (exercising approved release, rejection withholding, and stale-head CAS rejection), unit test suite, EFSM ablation, and protocol sandbox, execute offline with zero LLM calls across Windows, macOS, and Linux. The illustrative workflows and scripted mock pipeline can be invoked directly via `pnpm run test:examples` and `pnpm run demo:mock`; full installation and reproduction commands are documented in the replication artifact's `README.md`.

## 4. Verification and Descriptive Evaluation

Verification has three parts: an 80-run primary live study, a separate 20-run C0 ablation, and offline deterministic checks. The primary study covers five frozen Python tasks, two execution-order seeds, and four arms (`A`, `B1`, `B2`, and `C`), with 40 runs per backend. C0 adds 10 runs per backend on the same tasks and seeds. It retains C's worktree isolation, commits, merge, and conflict-reconciliation path but omits the runtime publication gate. C0 still runs visible task tests for reporting, but their results do not affect completion, which is based on successful role-process exit, and do not trigger publication. The runs are separate: task, seed, and backend are matched, but model outputs are not. The backends were DeepSeek Harness ACP (`deepseek-v4-flash`, reasoning low, file and search tools) and Codex CLI (`gpt-6-luna`, reasoning low). The live runs examine repository integration, release outcomes, and delivery records; they do not run the complete compiled EFSM workflow. Independent hidden tests run after delivery snapshots are saved and remain outside the runtime gate.

`RawPass` means that the independent tests run after each delivery snapshot passed. For arms `A`, `B1`, `B2`, and `C0`, a run counts as complete when the role process exits successfully; for `C`, it counts as complete only when the runtime publishes a release. FCR is the fraction of runs reported complete that fail the independent tests. We define verified delivery as role attribution, canonical repository integrity, a verified artifact digest, and fail-closed handling of errors. These study measures are calculated from run records and post-snapshot tests; the tests are not runtime publication checks. Table 2 reports the outcomes. The italicized conflict-only re-score of B2 applies a rule to the same B2 records; it is not an additional live run.

| Condition / Arm | RawPass | FCR | verified delivery | Observed Delivery / Conflict Status | Mean Role Invoc. |
| :--- | :---: | :---: | :---: | :--- | :---: |
| *Condition 1: DeepSeek Harness ACP (40 primary units + 10 C0 units)* | | | | | |
| **Arm `A`** (single agent, unversioned) | `10/10` | `0/10` | `0/10` | No canonical commit/attribution hygiene (`0/10`) | `1.00` |
| **Arm `B1`** (shared dir, unversioned) | `10/10` | `0/10` | `0/10` | No canonical hygiene (`0/10`); co-adapted on disk | `2.40` |
| **Arm `B2`** (naive Git Worktrees) | `6/10` | `4/10` | `4/10` | `4/10` conflict FCR; `2` additional conflicts failed audit | `2.40` |
| *Conflict-only re-score of B2* | `6/10` | `0/4` | `4/10` | Withholds `6/6` conflicts; no reconciliation or CAS | `2.40` |
| **Arm `C`** (contract runtime) | `10/10` | `0/10` | `10/10` | Reconciled `6/6`; all published units passed independent post-run tests | `3.00` |
| **Arm `C0`** (same coordination, runtime gate omitted) | `10/10` | `0/8` | `0/10` | No conflicts; role process exited successfully in `8/10` | `2.90` |
| *Condition 2: Codex CLI (40 primary units + 10 C0 units)* | | | | | |
| **Arm `A`** (single agent, unversioned) | `10/10` | `0/10` | `0/10` | No canonical commit/attribution hygiene (`0/10`) | `1.00` |
| **Arm `B1`** (shared dir, unversioned) | `10/10` | `0/10` | `0/10` | No canonical hygiene (`0/10`); co-adapted on disk | `2.40` |
| **Arm `B2`** (naive Git Worktrees) | `5/10` | `5/10` | `3/10` | `5/10` conflict FCR; `2` additional conflicts failed audit | `2.40` |
| *Conflict-only re-score of B2* | `5/10` | `0/3` | `3/10` | Withholds `7/7` conflicts; no reconciliation or CAS | `2.40` |
| **Arm `C`** (contract runtime) | `9/10` | `0/9` | `9/10` | Reconciled `6/7`; one `.pyc` conflict withheld fail-closed | `3.00` |
| **Arm `C0`** (same coordination, runtime gate omitted) | `9/10` | `1/10` | `0/10` | No conflicts; role process exited successfully in `10/10` | `2.70` |

In B2, naive merging encountered 6 conflicts among 10 DeepSeek runs and 7 among 10 Codex runs. The B2 completion rule counted a run when its role process exited successfully, so all 13 conflicting runs were marked complete; 9 failed the independent tests run after snapshotting, yielding FCR 9/20. B2 met the study-defined verified-delivery measure in 7/20 runs. In C, reconciliation resolved all 6 DeepSeek conflicts and 6 of 7 Codex conflicts. The remaining Codex conflict involved shell-generated Python bytecode files; the runtime withheld that release without changing the canonical project reference. C published releases for 19/20 runs, and all 19 passed the independent tests run after snapshotting; the verified-delivery measure was also 19/20. C0 had no merge conflicts. Across its 20 runs, 19 passed the independent tests, 18 were marked complete because the role process exited successfully, FCR was 1/18, and verified delivery was 0/20. DeepSeek C0 had 0/8 FCR (8/10 runs marked complete); Codex C0 had 1/10 FCR (10/10 runs marked complete). The 0/20 verified-delivery result follows from the study predicate: C0 creates no gate-verified release digest, so it does not indicate an independent test failure. This matched-task/seed comparison is consistent with the publication gate improving delivery classification and evidence capture under the tested conditions. The arms are separate model runs, not replays of identical outputs, so they do not isolate all causal contributions. Wilson 95% intervals for B2 and C are descriptive per-run intervals and do not adjust for repeated tasks across seeds or backends.

A separate 30-unit mixed-harness pilot (3 conditions x 5 tasks x 2 seeds) bound all roles to ACP, all roles to Codex app-server, and an ACP planner with app-server workers. All 30 units published releases that passed post-snapshot tests; each condition recorded 10/10 verified deliveries and complete role/protocol attribution (86 roles total). Because no unit failed, the pilot supports protocol compatibility rather than failure-rate estimation.

Offline checks included six targeted fault traces. The runtime prevented all six targeted invariant violations, while all six occurred on the unguarded baseline. The clean-room Apache-2.0 suite passed 238 unit tests across 40 files, three runnable examples, a scripted mock pipeline, and five real-Git sandbox checks.

### 4.1 Threats to Validity and Scope

1. **Baseline and gate attribution:** Conflict-only re-score of B2 is a post-hoc re-scoring of the same 20 B2 records. A conflict-only rule withholds all 13 conflicting units and reduces FCR to 0/7 claimed units, while verified delivery remains 7/20. C0 is a separate matched-task/seed live ablation of the runtime publication gate under C's coordination and reconciliation design; visible tests are recorded but do not control C0 completion. Since model outputs vary across runs, neither comparison isolates every causal contribution; a separately run B2-plus-reconciler arm remains future work.
2. **Sample size and task structure:** Each backend covers five frozen Python tasks and two seeds. The two backends repeat the same tasks, and three tasks intentionally include overlapping file edits. The six injected faults are author-designed, not field incidents. No third-party user study is reported.
3. **Build-artifact hygiene and backend conditions:** The single withheld C unit under Codex arose from unignored `__pycache__/*.pyc` files created by shell test execution, rather than an identified semantic defect. The frozen harness retains this condition for reproducibility. The backends expose different tool policies and should not be interpreted as a model comparison.
4. **Verification split and guarantee boundary:** The live study exercises repository integration and release handling, not the complete compiled EFSM workflow. Offline deterministic checks cover key transitions, joins, loop limits, stale project versions, recovery, and digest mismatches. The release gate enforces only its declared checks; independent post-run tests remain outside it. The supplementary document contains design-level invariant arguments, not machine-checked proofs.

## 5. Impact

The software is designed for three primary groups: engineering teams integrating multi-role LLM agents into shared Git repositories, practitioners in regulated workflows who need to inspect how files and releases were produced, and software-engineering researchers studying multi-agent delivery reliability. For researchers, the Apache-2.0 artifact provides a deterministic testbed that runs without model calls or API keys. It can be used to study concurrent project updates, changed file digests, recovery after interruption, failure handling in parallel work, and bounded rework.

Architecturally, the runtime is an enforceable delivery-contract layer rather than a replacement for existing agent frameworks or foundation models: it already wraps LangGraph [5] beneath the contract boundary and adapts external CLI/ACP backends (DeepSeek Harness ACP, Codex CLI, OpenCode, and Pi), enabling integration above platforms such as OpenHands [10] without changing underlying models. Because Git commits and SHA-256 digests are file-agnostic, the same contract applies to source code, technical reports, and multi-reviewer document workflows. No third-party production adoption or external user study is claimed. The clean-room `v1.0.0` reference implementation and reproducibility package are provided to journal reviewers; public release is planned upon acceptance.

## 6. Conclusions

OGSystem is a contract-based runtime for coordinating multi-role changes to a shared repository and deciding when a candidate change can be published. It records role commits, file digests, workflow events, and release decisions so delivery can be checked after a run. In the 80-run primary study, it resolved 12 of 13 merge conflicts and published releases for 19 of 20 runs; all 19 passed independent tests run after their delivery snapshots were saved, outside the gate. In a separate 20-run C0 ablation without the runtime publication gate, one run was falsely reported complete and none met the study-defined verified-delivery predicate because the disabled gate produces no verified release digest. Offline checks covered six targeted fault traces and 238 unit tests. Future work includes evaluating live tasks through the compiled EFSM workflow and running a separate conflict-reconciliation baseline.

## References

1. Cemri, M., et al. “Why Do Multi-Agent LLM Systems Fail?” *NeurIPS 2025 Datasets and Benchmarks Track (Spotlight)*, 2025. [arXiv:2503.13657](https://arxiv.org/abs/2503.13657).
2. Qian, C., et al. “ChatDev: Communicative Agents for Software Development.” *Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (ACL 2024)*, 2024. [arXiv:2307.07924](https://arxiv.org/abs/2307.07924).
3. Hong, S., et al. “MetaGPT: Meta Programming for a Multi-Agent Collaborative Framework.” *ICLR 2024*, 2024. [arXiv:2308.00352](https://arxiv.org/abs/2308.00352).
4. Wu, Q., et al. “AutoGen: Enabling Next-Gen LLM Applications via Multi-Agent Conversation.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2308.08155](https://arxiv.org/abs/2308.08155).
5. LangChain. “LangGraph Documentation.” [Official documentation](https://docs.langchain.com/oss/python/langgraph/overview) (accessed Dec 2026).
6. Wu, Y., Yue, T., Zhang, S., Wang, C., & Wu, Q. “StateFlow: Enhancing LLM Task-Solving through State-Driven Workflows.” *First Conference on Language Modeling (COLM 2024)*, 2024. [arXiv:2403.11322](https://arxiv.org/abs/2403.11322).
7. Zhang, Y., Liu, X., & Xiao, C. “MetaAgent: Automatically Constructing Multi-Agent Systems Based on Finite State Machines.” *Proceedings of the 42nd International Conference on Machine Learning (ICML 2025)*, 2025. [arXiv:2507.22606](https://arxiv.org/abs/2507.22606).
8. Jimenez, C. E., Yang, J., Wettig, A., Yao, S., Pei, K., Press, O., & Narasimhan, K. “SWE-bench: Can Language Models Resolve Real-World GitHub Issues?” *ICLR 2024*. [arXiv:2310.06770](https://arxiv.org/abs/2310.06770).
9. Yang, J., Jimenez, C. E., Wettig, A., Lieret, K., Yao, S., Narasimhan, K., & Press, O. “SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering.” *NeurIPS 2024*. [arXiv:2405.15793](https://arxiv.org/abs/2405.15793).
10. Wang, X., et al. “OpenHands: An Open Platform for AI Software Developers as Generalist Agents.” *ICLR 2025*. [arXiv:2407.16741](https://arxiv.org/abs/2407.16741).
11. Nian, Y., Yuan, A., Zhang, H., Li, J., Li, S., Hu, X., Wei, H., Xiao, X., Xiao, C., & Zhao, Y. “Auditable Agents.” In *Proceedings of the ACM AI Leadership Summit (2026)*; [arXiv:2604.05485](https://arxiv.org/abs/2604.05485), Apr 2026.
12. Chen, M., Zhang, Y., Xie, Z., Luo, Y., Xu, J., Gao, C., Zhao, K., & Ye, Y. “TraceDev: A Traceability-Driven Multi-agent Framework for Requirement-to-Code Development.” In *Proceedings of the 35th ACM SIGSOFT International Symposium on Software Testing and Analysis (ISSTA 2026)*, 2026. [DOI: 10.1145/3832171](https://doi.org/10.1145/3832171); [arXiv:2607.18886](https://arxiv.org/abs/2607.18886).
13. van der Aalst, W. M. P., ter Hofstede, A. H., Kiepuszewski, B., & Barros, A. P. “Workflow Patterns.” *Distributed and Parallel Databases*, 14(1), 5–51, 2003. [DOI: 10.1023/A:1022883727209](https://doi.org/10.1023/A:1022883727209).
14. Garcia-Molina, H., & Salem, K. “Sagas.” *SIGMOD 1987*, pp. 249–259, 1987. [DOI: 10.1145/38713.38742](https://doi.org/10.1145/38713.38742).
15. Burrows, M. “The Chubby Lock Service for Loosely-Coupled Distributed Systems.” *OSDI 2006*. [USENIX](https://www.usenix.org/conference/osdi-06/chubby-lock-service-loosely-coupled-distributed-systems).
16. Torres-Arias, S., et al. “in-toto: Providing Farm-to-Table Guarantees for Bits and Bytes.” *USENIX Security 2019*. [USENIX](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias).
17. Utting, M. “How to Design Extended Finite State Machine Test Models in Java.” In *Model-Based Testing for Embedded Systems*, CRC Press, 2011. [DOI: 10.1201/b11321-7](https://doi.org/10.1201/b11321-7).

## Required Software Metadata

| Nr. | Code metadata description | Software metadata |
| --- | --- | --- |
| C1 | Current code version | 1.0.0 |
| C2 | Permanent link to code/repository used of this code version | Public repository https://github.com/Fredericzhou/ogsystem (`v1.0.0`); release archive https://github.com/Fredericzhou/ogsystem/tree/v1.0.0 |
| C3 | Permanent link to Reproducible Capsule | Public `v1.0.0` release (https://github.com/Fredericzhou/ogsystem/tree/v1.0.0) with `MANIFEST.sha256` serves as the reproducible capsule. |
| C4 | Legal Code License | Apache License 2.0 |
| C5 | Code versioning system used | Git (with Git LFS support) |
| C6 | Software code languages, tools, and services used | TypeScript, Node.js (>= 20), pnpm, Git, Git LFS |
| C7 | Compilation requirements, operating environments & dependencies | Node.js >= 20.0, pnpm >= 9.0, Git >= 2.34; macOS / Linux / Windows |
| C8 | If available, link to developer documentation/manual | `docs/` and `README.md` inside the peer-review archive (public `tree/v1.0.0/docs` upon acceptance) |
| C9 | Support email for questions | zhoufeng_nuaa@163.com |

## Declarations

* **CRediT authorship contribution statement:** Feng Zhou: Conceptualization, Methodology, Software, Validation, Formal analysis, Writing – original draft, Writing – review & editing.
* **Declaration of competing interest:** The author declares that there are no known competing financial interests or personal relationships that could have appeared to influence the work reported in this paper.
* **Funding:** This research did not receive any specific grant from funding agencies in the public, commercial, or not-for-profit sectors.
* **Data availability:** The frozen five-task benchmark definitions, paired seed JSON reports for the 80 primary units, 20 C0 ablation units, and 30 mixed-pilot units, delivery snapshots, deterministic EFSM ablation harness, summarizers, protocol specification and design-level invariant arguments, and offline verification script are available in the public `v1.0.0` release (https://github.com/Fredericzhou/ogsystem/tree/v1.0.0) and its `ogs-experiment-artifact.zip` archive; a Zenodo DOI will be added after archival. Offline verification requires zero LLM calls; rerunning the live studies requires DeepSeek Harness ACP (`deepseek-v4-flash`) and Codex CLI (`gpt-6-luna`) access, the mixed pilot additionally requires Codex app-server, and all reruns are subject to model stochasticity.
* **Code availability:** The clean-room `v1.0.0` runtime, workspace/release contracts, EFSM, Join, and context-projection modules, runnable examples, and replication harness (Apache License 2.0) are publicly available at https://github.com/Fredericzhou/ogsystem (`v1.0.0`); the release archive includes `ogs-experiment-artifact.zip` and `MANIFEST.sha256`.

## Declaration of generative AI and AI-assisted technologies in the manuscript preparation process

During the preparation of this work the author used Google Gemini and OpenAI Codex for language polishing and readability improvement. After using these tools, the author reviewed and edited the content as needed and takes full responsibility for the content of the published article.
