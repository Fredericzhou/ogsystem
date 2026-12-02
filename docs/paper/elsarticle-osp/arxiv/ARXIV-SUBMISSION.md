# arXiv (`cs.SE`) Submission Guide & Metadata Sheet

This folder contains the journal-neutral **arXiv preprint source package** synchronized with the finalized manuscript (`v1.0.0`), kept separate from the Elsevier SCICO submission archive (`../scico-osp-submission.zip`).

## 1. File to Upload on arXiv

Upload **`arxiv-cs-se-submission.zip`** (or `arxiv-cs-se-submission.tar.gz`) directly at [https://arxiv.org/submit](https://arxiv.org/submit).

- Contains **only** clean LaTeX sources (`main.tex`, `figures/fig1..3.tex`, `tables/tab1..3.tex`) — no `.pdf` or build intermediates, as required by arXiv AutoTeX.
- Uses `\pdfoutput=1` on line 1 to enforce `pdfLaTeX`, removes `\journal{Science of Computer Programming}`, strips the `Preprint submitted to Elsevier` title-page footer, and uses 100% embedded Type 1 vector fonts + native TikZ vector graphics.
- Local compiled preview for visual inspection: `arxiv-preview.pdf` (**do not** upload this PDF; upload the source archive above).

---

## 2. Copy-Paste Metadata for the arXiv Submission Form

- **Title:**
  ```text
  A State-Machine-Governed Transactional Runtime for Auditable Multi-Role AI Collaboration
  ```
- **Authors:**
  ```text
  Feng Zhou
  ```
  *(Link ORCID `0009-0009-6089-971X` in your arXiv account profile.)*
- **Primary Category:**
  - `cs.SE` — *Software Engineering*
- **Cross-list Categories (recommended):**
  - `cs.MA` — *Multiagent Systems*
  - *(Optional)* `cs.AI` — *Artificial Intelligence*
- **Comments:**
  ```text
  10 pages, 3 figures, 3 tables. Open-source runtime (v1.0.0, Apache-2.0) and zero-LLM offline verification suite available at https://github.com/maplezhou13/ogs
  ```
- **License (recommended when also submitting to Elsevier SCICO):**
  - **`arXiv.org perpetual, non-exclusive license`** *(default arXiv license — zero conflict with Elsevier publishing agreements; avoids granting third-party commercial reuse rights prior to journal acceptance).*
- **Abstract (plain text, ready to paste):**
  ```text
  In high-assurance and enterprise file-based multi-role AI workflows, unconstrained conversational collaboration exposes delivery to concurrent overwrites, unverified handoffs, and false completion claims, impeding adoption in auditable production settings. This article presents a state-machine-governed transactional runtime that replaces model self-reporting with verifiable repository facts and fail-closed release gating inside one version-controlled workspace per project, preventing outputs that fail declared checks from being published as verified deliveries and establishing an offline-auditable provenance chain. Separating Business, Technical Binding, Execution, and Evidence responsibilities, the runtime combines compiled Extended Finite-State Machine (EFSM) role contracts and bounded concurrent workflow controls with an Execution Layer that exclusively mediates workspace commits, digest-verified handoffs, concurrency-safe canonical updates, and staged publication alongside control-plane write-ahead logs. Across an 80-unit controlled live-LLM evaluation spanning two distinct backend conditions (DeepSeek and Codex, 40 units each), the runtime lowered the observed system-level False Completion Rate (FCR) relative to naive worktree merging (Arm B2) from 4/10 and 5/10 to 0/10 (9/20 to 0/20 overall) and raised verified delivery from 4/10 and 3/10 to 10/10 and 9/10 (7/20 to 19/20 overall); in deterministic zero-LLM ablation, it prevented 6/6 targeted control- and data-plane invariant violations, accompanied by an offline-reproducible verification suite.
  ```

---

## 3. Pre-Upload Checklist

1. **Public GitHub repository:** Confirm `https://github.com/maplezhou13/ogs` is set to **Public** and synced with the latest verified `dist/experiment-artifact` (`v1.0.0`) before announcing the arXiv link.
2. **Endorsement (first-time `cs.SE` submitters):** If your arXiv account does not hold automatic endorsement for `cs.SE`, arXiv will generate an endorsement link/code during Step 1; send it to any researcher with recent `cs.SE` papers on arXiv to unlock submission.
3. **Post-acceptance update:** Once accepted by *Science of Computer Programming*, update the arXiv record metadata with the official Journal Reference and DOI.
