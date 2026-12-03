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
  11 pages, 3 figures, 3 tables. Open-source runtime (v1.0.0, Apache-2.0) and zero-LLM offline verification suite available at https://github.com/maplezhou13/ogs
  ```
- **License (recommended when also submitting to Elsevier SCICO):**
  - **`arXiv.org perpetual, non-exclusive license`** *(default arXiv license — zero conflict with Elsevier publishing agreements; avoids granting third-party commercial reuse rights prior to journal acceptance).*
- **Abstract (plain text, ready to paste):**
  ```text
  In regulated and file-based multi-role AI workflows, unconstrained conversational collaboration exposes shared repositories to concurrent overwrites, unverified handoffs, and silent merge failures. This article presents an open-source, state-machine-governed transactional runtime that provides a reusable, offline-auditable delivery contract inside one version-controlled workspace per project. Separating Business, Technical Binding, Execution, and Evidence responsibilities, the runtime combines compiled Extended Finite-State Machine (EFSM) role contracts and bounded concurrent workflow controls with an Execution Layer that exclusively mediates per-role Git Worktree commits, SHA-256 handoff digests, expected-head compare-and-swap (CAS) canonical updates, and staged fail-closed release publication alongside control-plane write-ahead logs. Across an 80-unit descriptive live-LLM study exercising the delivery contract over two backends (DeepSeek Harness ACP and Codex CLI; five tasks, two execution-order seeds, 40 units each), naive worktree merging (Arm B2) marked all 13 conflicting units complete under its process-exit proxy, yielding 9/20 false completions, all on conflict units; the runtime reconciled 12/13 conflicts, withheld the one remaining build-artifact conflict fail-closed, and published 19/19 verified releases passing the post-arm oracle—reflecting bounded reconciliation and conflict withholding rather than release gating alone. Compiled EFSM, Join, and projection invariants are verified deterministically across six zero-LLM fault traces (6/6 blocked) and a 234-test Apache-2.0 offline suite.
  ```

---

## 3. Pre-Upload Checklist

1. **Public GitHub repository:** Confirm `https://github.com/maplezhou13/ogs` is set to **Public** and synced with the latest verified `dist/experiment-artifact` (`v1.0.0`) before announcing the arXiv link.
2. **Endorsement (first-time `cs.SE` submitters):** If your arXiv account does not hold automatic endorsement for `cs.SE`, arXiv will generate an endorsement link/code during Step 1; send it to any researcher with recent `cs.SE` papers on arXiv to unlock submission.
3. **Post-acceptance update:** Once accepted by *Science of Computer Programming*, update the arXiv record metadata with the official Journal Reference and DOI.
