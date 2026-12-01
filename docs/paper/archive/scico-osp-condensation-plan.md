# SCICO Original Software Publication (OSP) Condensation Blueprint

> **Purpose:** Follow-up condensation plan for distilling the primary Regular Research Paper ([`ogs-submission-paper-en.md`](ogs-submission-paper-en.md)) into an Elsevier *Science of Computer Programming* (SCICO) **Original Software Publication (OSP)** short paper (~3,000–4,500 words; target **3,500–4,200 words**).
> **Primary Track Relationship:** Per [`paper-experiment-master-plan.md`](paper-experiment-master-plan.md) §7 and [`README.md`](README.md), [`ogs-submission-paper-en.md`](ogs-submission-paper-en.md) remains the primary **Regular Research Paper** retaining full empirical, architectural, and analytical depth. This blueprint is executed **only** if the authors later trigger either a single-track conversion or a compliant sequential companion software publication.

---

## 1. Activation Triggers & Target Framing

An Elsevier SCICO Original Software Publication (OSP) is a concise, peer-reviewed software-artifact article rather than a full empirical research study. Accordingly, condensing [`ogs-submission-paper-en.md`](ogs-submission-paper-en.md) is **not** simple abridgment; it requires shifting the central thesis from *empirical evaluation of delivery failure modes* to *architectural exposition, executable APIs, developer usage, and open-source software reusability*.

| Activation Path | Trigger Condition | Primary Contribution of the OSP Paper |
| :--- | :--- | :--- |
| **Path A: Single-Track Conversion** | Authors decide to submit directly to SCICO OSP *instead of* a Regular Research Paper (or after withdrawal/rejection without prior journal publication). | Replaces the Regular Paper with a compact 3,500–4,200-word software paper backed by the Zenodo replication package and [`formal-model-and-proofs.md`](formal-model-and-proofs.md). |
| **Path B: Sequential Companion OSP** | Regular Research Paper is already accepted/published (or permanently archived as a distinct empirical study), and `ogsystem` reaches Open-Core GA (Gates 1–8 in [`open-core-release-gate-checklist.md`](../development/open-core-release-gate-checklist.md)). | Documents the **open-source software artifact itself** (`ogsystem` / `ogs` v2.0+, Contract Set v2 APIs, CLI & read-only visualizer workflow, packaging, and extensibility) while citing the Regular Paper for full empirical results. |

---

## 2. Section-by-Section Word Budget Mapping

### 2.1 Baseline Word Inventory (`ogs-submission-paper-en.md`)

Measured on [`ogs-submission-paper-en.md`](ogs-submission-paper-en.md) (`wc -w` = **8,967 total words**; §1–§9 body = **6,981** whitespace-delimited tokens / **~6,735 prose words** excluding Markdown table separators and formatting syntax):

| Current Section in `ogs-submission-paper-en.md` | Current Words (Raw `wc`) | Role in Regular Research Paper |
| :--- | :---: | :--- |
| Frontmatter / Title / Metadata Header | 35 | Title, author block, status |
| **Abstract** | 358 | Full problem, 4-layer system, 40-unit + 6-trace + 596-test summary |
| **§1. Introduction** | 1,164 | Distributed-data analogy (MapReduce/Pregel), FCR motivation, org-governance lens, 3 contributions, RQ1–RQ3 |
| **§2. Related Work and Attribution** | 1,834 | Workflow/Saga/Durable, MAS platforms, MapReduce/Pregel scheduling parallels, provenance, Mintzberg/NIST lens, 2 differentiation tables |
| **§3. Study Method and System Scope** | 178 | Empirical study design & evaluation boundary |
| **§4. Architecture** | 1,369 | 4 product layers + Mermaid diagram, Role/LTS/ContextMap model, Shared Workspace table, 4-valued Join & Release `stateDiagram-v2` |
| **§5. Engineering Implementation** | 164 | TypeScript/Node.js WAL (`events.ndjson`) + CAS (`state.json`), Workspace lifecycle, v2 boundary |
| **§6. Empirical Evaluation and Engineering Evidence** | 1,303 | 40-unit live experiment (`A/B1/B2/C`), 6-trace deterministic ablation, 596 tests & adapter smoke runs |
| **§7. Discussion: Scope of Contribution and Attribution** | 430 | Systems synthesis & foundation-attribution table |
| **§8. Threats to Validity and Limitations** | 320 | Construct, internal, external, reliability/security, comparison validity |
| **§9. Conclusion and Future Work** | 219 | Summary & 4 future directions |
| **References** (51 entries) | 1,138 | Complete literature & specification bibliography |
| **Software Metadata (Table 9: C1–C9)** | 169 | Required C1–C9 metadata table |
| **Declarations** | 221 | Funding, COI, data availability, code availability |
| **Total (Full File / §1–§9 Body)** | **8,967 / 6,981 (~6,735 prose)** | — |

### 2.2 Target OSP Word Budget (~3,500–4,200 Words Total)

To stay comfortably inside the 3,000–4,500-word Elsevier SCICO OSP range while preserving software rigor, target **3,550–4,200 total words** (**~2,850–3,350 body words** across Sections 1–5):

| Target OSP Section | Source Section(s) Mapped | OSP Word Budget | Reduction / Restructuring Action |
| :--- | :--- | :---: | :--- |
| **Title, Keywords & Abstract** | Frontmatter + Abstract (393) | **150–180** | Rewrite as a software-focused abstract: problem solved, `ogsystem` (`ogs`) runtime & Contract Set v2, key capabilities, Apache-2.0 availability, and 1-sentence verification summary. |
| **1. Motivation and Significance** | §1 + §2 + §3 (3,176) | **650–800** | **(-75%)** Cut the extended MapReduce/Pregel prose analogies, Mintzberg/Eisenhardt/NIST governance table, RQ1–RQ3 framing table, and broad 51-paper survey. Retain a tight problem statement (control-flow FSMs vs. unguarded worktrees/FCR), 1 compact positioning paragraph against closest software tools/papers (LangGraph, StateFlow, STORM, OpenHands/Orca), and explicit cross-citation to the Regular Paper (if Path B). |
| **2. Software Description** *(Architecture, Contract Set v2 APIs & Implementation)* | §4 + §5 (1,533) | **1,150–1,350** | **(-15% to -25%)** Core centerpiece of the OSP paper. Keep the 4-layer architecture figure, Contract Set v2 data contracts (`WorkspaceRef`, `CanonicalWorkspaceLock`, `ReleaseRecord`), normative Workspace API table (`workspace.*`), TypeScript runtime modules (`WorkspaceCoordinator`, `WorkspaceReleaseService`, `acquireCanonicalWorkspaceLock`, `mergeJoinSourceStatus`), and Release `stateDiagram-v2`. Condense prose descriptions of failure taxonomy and legacy v1 exclusions into compact bullet points. |
| **3. Illustrative Example** | *New* (drawn from `examples/` & CLI) | **450–550** | **(+450–550)** Present one minimal, self-contained walkthrough (e.g., `examples/langgraph-debate-current/system.mmd` or a 2-role parallel-split + Join + bounded-rework Mermaid graph): show the Mermaid input, compiled Semantic IR / `HandoffProjection`, CLI execution (`ogs run start` / `pnpm run run:visualizer`), resulting `WorkspaceRef` + `ReleaseRecord` JSON fragment, and fail-closed `join_conflict` / stale-head handling. |
| **4. Empirical Impact and Verification Summary** | §6 + §7 + §8 (2,053) | **450–550** | **(-75%)** Replace long causal narrative and full discussion/threats tables with one compact summary table (`B2` vs. `C` on the 40-unit study + 6-trace deterministic ablation + 596-test suite) and a 2-paragraph impact/scope statement (noting `run-live-pilot.mjs` vs. `run-efsm-ablation.mjs` boundaries and `pnpm run reproduce:paper-evidence`). |
| **5. Conclusions and Future Roadmap** | §9 (219) | **150–200** | Summarize software readiness, open-core packaging boundaries, and next engineering milestones (full `graph-runner` live wiring, multi-model validation, Gate 1–8 GA completion). |
| **References** (~15–20 core refs) | References (1,138) | **350–450** | **(-65%)** Prune secondary surveys and tangential benchmarks; retain ~15–20 foundational & directly contrasting references (LTS/EFSM, Workflow Patterns, Git Worktree, Chubby/WAL, SLSA/in-toto, LangGraph, StateFlow, STORM, Auditable Agents, TraceDev, plus the Regular Research Paper if Path B). |
| **Required Software Metadata (Table 9: C1–C9) & Declarations** | Metadata + Declarations (390) | **200–250** | Keep **Table 9 (C1–C9)** verbatim with permanent repository URL, release tag, and Zenodo DOI; condense Declarations to standard SCICO OSP statements. |
| **Total OSP Manuscript** | **8,967 →** | **3,550–4,230** | **Target sweet spot: ~3,900 total words (~2,950–3,350 body words §1–§5).** |

---

## 3. Content Triage: What Stays in OSP vs. What Defers

### 3.1 Keep in the SCICO OSP Paper (Software-Artifact Core)

1. **Four-Layer Software Architecture (`§2.1`):**
   - Keep the four-layer ownership diagram (`Business`, `Technical Binding`, `Execution`, `Evidence`) and the key structural invariant that Studio, Team Site, and CLI are cross-layer projections rather than a fifth layer.
   - Keep the fail-closed tool readiness rule (`allowedTools ⊆ verifiedTools`, `V2_READINESS_TOOL_MISSING`).
2. **Contract Set v2 APIs and Runtime Modules (`§2.2–§2.4`):**
   - Keep the normative Workspace API surface from [`v2-workspace-contracts.md`](../development/v2-workspace-contracts.md) §8: `workspace.prepare`, `workspace.claim`, `workspace.commit`, `workspace.merge`, `workspace.restore`, `workspace.release`, `workspace.cleanup`, plus the read/evidence projections (`workspace.run.output.list`, `workspace.run.output.read`, `workspace.run.output.file.read`, `workspace.evidence.manifest.read`).
   - Keep the concrete TypeScript runtime modules and symbols in `src/runtime/`:
     - `workspace-contracts.ts` (`WorkspaceRef`, `WorkspaceCheckpoint`, `CanonicalWorkspaceLock`, `ReleaseRecord`, `EvidenceManifest`, `MaterializationManifest`, `assertWorkspaceRef`);
     - `workspace-coordinator.ts` (`WorkspaceCoordinator`, `createWorkspaceCoordinator`);
     - `workspace-lock.ts` (`acquireCanonicalWorkspaceLock`, `WORKSPACE_LOCK_STALE_HEAD`);
     - `workspace-release.ts` (`WorkspaceReleaseService`, `OUTPUT_DIGEST_MISMATCH`);
     - `contract-v2.ts` (`OGS_CONTRACT_VERSION = 2`, `assertAllowedTools`);
     - `mergeJoinSourceStatus` (four-valued Join domain `{pending, arrived, skipped, failed}`), `validateEventCandidate`, and `wouldExceedLoopBudget`.
   - Keep the four-stage Release `stateDiagram-v2` (`prepared → materialized → ref_updated → published`, plus `failed` with `failureCode`).
   - Keep a brief Open-Core boundary paragraph clarifying what is Apache-2.0 (`src/runtime/`, `src/visualizer/` read-only inspector, `benchmarks/`, `examples/`) vs. proprietary (`apps/team-site/`, Studio authoring).
3. **Minimal Illustrative Example (`§3`):**
   - Use a compact, directly runnable repository example (e.g., `examples/langgraph-debate-current/system.mmd` demonstrating `parallel_split`, `join.mode=all_of`, and `loop.max=2`, or `examples/gate-c-software/system.mmd` with `context.map` projections).
   - Include exact reproducible commands from `package.json`:
     - `pnpm run test:examples` (dry-run compilation and contract checks),
     - `pnpm run run:visualizer -- --ogs-dir .` (read-only run trace & topology inspection),
     - `pnpm run reproduce:paper-evidence` (offline verification of recorded evidence).
   - Show a compact snippet of a committed `WorkspaceRef` (with `workspaceId`, full `commit`, normalized `path`, `sha256:` `digest`) and `ReleaseRecord` (`status: "published"` vs. `join_conflict` fail-closed preservation of canonical HEAD).
4. **Concise Empirical & Verification Summary (`§4`):**
   - One compact summary table reporting:
     - Controlled 40-unit evaluation (`B2`: `5/10` RawPass, `5/10` FCR, `3/10` `VerifiedDelivery`, `183.4 s`, `2.40` LLM calls vs. `C`: `9/10` RawPass, `0/10` FCR, `9/10` `VerifiedDelivery`, `10/10` Fail-Closed, `190.3 s`, `3.00` LLM calls; noting `A` and `B1` passed `10/10` hidden tests without canonical commit/attribution hygiene);
     - Deterministic zero-LLM ablation (`benchmarks/run-efsm-ablation.mjs`: `6/6` unguarded violations vs. `0/6` OGS violations in `168.3 ms`);
     - Automated test suite (`pnpm test`: 596 tests—488 core pass, 1 Windows-specific skipped, 107 Team Site pass, 0 fail—plus 40 targeted Workspace/coordination checks and 11 projection checks).
   - One concise scope note explaining that `run-live-pilot.mjs` isolates `WorkspaceCoordinator` + `WorkspaceReleaseService` directly while EFSM/ContextMap/Join/LoopBudget invariants are covered by `run-efsm-ablation.mjs` and the test suite, and that results are scoped to one model (`gpt-6-luna`) and five frozen Python tasks.
5. **Elsevier SCICO Table 9: Required Software Metadata (`C1–C9`):**
   - Retain the exact C1–C9 schema (`C1` Current code version `v2.0.0`, `C2` permanent public repo / Zenodo DOI, `C3` Reproducible Capsule / N/A or Zenodo link, `C4` Apache License 2.0, `C5` Git with Git LFS, `C6` TypeScript, Node.js v20+, pnpm, Git, Git LFS, `C7` compilation/OS requirements, `C8` developer documentation URL in public repo, `C9` support email).

### 3.2 Defer to Regular Research Paper / Zenodo Archive / Online Appendix

| Deferred Material | Current Location | Target Archive / Destination | Rationale for Deferral |
| :--- | :--- | :--- | :--- |
| **Extended Analogies & Org-Governance Mapping** (MapReduce/Pregel long prose, Mintzberg/Eisenhardt/NIST AI RMF table, 9-paradigm landscape) | `ogs-submission-paper-en.md` §1, §2.2, §2.4 | **Regular Research Paper** | Framing material for empirical/theoretical research; exceeds OSP motivation budget. |
| **Full 51-Paper Survey & Differentiation Tables** | `ogs-submission-paper-en.md` §2, References | **Regular Research Paper** & `traceable-references.md` (Zenodo) | OSP papers cite only directly foundational and contrasting software/methodology works (~15–20 refs). |
| **Formal EFSM Algebra & Safety Proofs** (10-tuple $\mathcal{M}$, Context Map closure, 4×4 Join lattice, Expected-Head CAS, LoopBudget termination) | [`formal-model-and-proofs.md`](formal-model-and-proofs.md) | **Online Supplementary Appendix / Zenodo** | Mathematical proofs belong in an online supplement or the Regular Paper, not a 3,500–4,200-word software note. |
| **Full 40-Unit Causal Analysis, Recalibration Details & Threats** (per-task/seed `B1`/`B2`/`C` merge breakdown, `reconcilerPrompt` task list, `task-03` seed-1 narrative, full §8 5-part Threats) | `ogs-submission-paper-en.md` §6.1, §8; `v3-seed*.json` | **Regular Research Paper** & **Zenodo** (`benchmarks/CORE-EXPERIMENT-REPRO.md`) | Empirical deep dive is the core value of the Regular Paper; OSP reports only concise impact/verification metrics. |
| **Internal Contract Specs & Release Gate Checklists** | `docs/development/v2-workspace-contracts.md`, `open-core-release-gate-checklist.md` | **Public GitHub Repo / Zenodo `docs/`** | Must never remain as broken relative links in a journal PDF; cite via versioned public repo URL or Zenodo archive. |

---

## 4. Academic Non-Duplication & Self-Plagiarism Guardrails

To uphold Elsevier publishing ethics, COPE guidelines, and strict academic integrity, any execution of this condensation plan must enforce five non-negotiable guardrails:

1. **Zero Simultaneous Submission:**
   - Never submit the Regular Research Paper and the OSP manuscript in parallel to peer-reviewed journals or archival conferences.
   - **Path A (Single-Track Conversion)** is permitted only if the Regular Research Paper has *not* been published and is *not* under active review elsewhere (or has been formally withdrawn/declined). If a preprint of the Regular Paper exists (e.g., on arXiv/TechRxiv), clearly update its metadata/relationship or treat it as the extended technical report referenced by the OSP paper.
2. **Distinct Intellectual Framing (Software Artifact vs. Empirical Study):**
   - **Regular Research Paper focus:** *Does binding control-plane EFSM rules to a single-workspace Git+LFS transaction contract reduce false completions and preserve canonical integrity?* (Empirical hypothesis/evaluation & causal attribution study.)
   - **SCICO OSP focus:** *How is `ogsystem` (`ogs`) designed, packaged, configured via Contract Set v2 APIs, inspected, and reused by engineers and researchers?* (Software architecture, API ergonomics, illustrative workflow, and open-source artifact reusability.)
   - Under **Path B (Sequential Companion OSP)**, the OSP paper must deliver **original software-engineering substance** not already published as prose in the Regular Paper—specifically: the runnable illustrative developer example, concrete TypeScript/Contract Set v2 API usage, CLI/visualizer operational workflow, and open-core GA packaging (Gates 1–8).
3. **No Verbatim Text Recycling ("Copy-Paste Condensation"):**
   - Do **not** construct the OSP manuscript by deleting paragraphs from [`ogs-submission-paper-en.md`](ogs-submission-paper-en.md) while leaving surviving paragraphs verbatim.
   - Rewrite §1 (Motivation), §2 (Software Description), §3 (Illustrative Example), and §4 (Impact Summary) fresh in the SCICO OSP voice. Only exact code identifiers, Table 9 metadata fields, error codes, and numeric metrics from `v3-seed*.json` / `efsm-ablation.json` remain invariant.
   - An automated text-similarity check may be used strictly as an **internal diagnostic check** against any published or preprinted version of the Regular Paper to catch accidental verbatim phrasing—not as a universal publishing-ethics safe harbor. Ethical compliance under Path B rests on **independent software-engineering substance** (distinct framing, runnable developer example, Contract Set v2 API usage, and GA artifact), **explicit cross-citation**, **full Cover Letter disclosure to the Editor**, and **the target journal's active policies at submission time**.
4. **Explicit Cross-Citation and Editor Disclosure:**
   - If the Regular Research Paper is published, under revision, or posted as a citable preprint/technical report when Path B is triggered:
     - Cite the Regular Research Paper explicitly in the OSP Abstract/§1 (Motivation) and §4 (Empirical Impact Summary) as the authoritative source for the 40-unit empirical design, per-unit failure analysis, and validity threats.
     - Cite the permanent Zenodo archive DOI and public Git repository in Table 9 (C2/C8) and §4.
     - Include an explicit **Related Manuscript Disclosure** in the cover letter to the SCICO Editor-in-Chief detailing the exact division of scope between the Regular Paper (empirical study) and the OSP submission (software artifact, Contract Set v2 APIs, and developer example).
5. **Open-Source Artifact & Gate Readiness for OSP:**
   - SCICO OSP requires a publicly accessible, OSI-licensed software repository and permanent archive at publication. Therefore, before submitting an OSP manuscript under either path, all eight gates in [`open-core-release-gate-checklist.md`](../development/open-core-release-gate-checklist.md) (Apache-2.0 `LICENSE`/`NOTICE`, physical Visualizer/Studio split, clean-room replication, zero secret/path leakage, SBOM, and Zenodo DOI) must be completed and frozen under a release tag (e.g., `v2.0.0`).

---

## 5. Execution Checklist (When Triggered)

- [ ] **Step 1 — Select Path & Verify Ethics Clearance:** Confirm whether executing Path A (single-track conversion, no active parallel Regular submission) or Path B (sequential companion after Regular Paper acceptance/publication + Open-Core GA).
- [ ] **Step 2 — Complete Public Release Gates:** Verify Gates 1–8 in [`open-core-release-gate-checklist.md`](../development/open-core-release-gate-checklist.md), mint public Git tag `v2.0.0` and Zenodo DOI, and replace all internal relative links with permanent public URLs/DOIs.
- [ ] **Step 3 — Draft Fresh OSP Manuscript (`elsarticle`):** Follow the §2.2 word budget (**3,550–4,200 total words**), centering §2 on Contract Set v2 APIs and §3 on a runnable illustrative example from `examples/`.
- [ ] **Step 4 — Populate SCICO Table 9:** Fill C1–C9 in the Required Software Metadata table with verified repository URL, Zenodo DOI, license (`Apache License 2.0`), runtime (`Node.js >= 20.0`, `pnpm >= 9.0`, `Git >= 2.34`), and correspondence email.
- [ ] **Step 5 — Verify Word Count, Reproducibility & Ethics Disclosure:** Check word budget (`wc -w`), run `pnpm run reproduce:paper-evidence` and `pnpm run test:examples` on the clean public artifact, run a similarity tool only as an internal diagnostic for accidental verbatim phrasing if Path B, verify independent software contribution and active journal policy compliance, and prepare the Editor-in-Chief disclosure letter.
