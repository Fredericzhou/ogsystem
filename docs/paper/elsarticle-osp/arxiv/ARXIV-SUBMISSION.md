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
  OGSystem: A Contract-Based Runtime for Auditable Delivery in Multi-Role AI Workflows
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
  9 pages, 3 figures, 3 tables. Evaluation: an 80-run primary live study and a separate 20-run runtime publication-gate ablation. Code and reproduction materials: https://github.com/maplezhou13/ogs (v1.0.0).
  ```
- **License (recommended when also submitting to Elsevier SCICO):**
  - **`arXiv.org perpetual, non-exclusive license`** *(default arXiv license; check the current arXiv and Elsevier terms before submission; it avoids granting third-party commercial reuse rights prior to journal acceptance).*
- **Abstract (plain text, ready to paste):**
  ```text
  Multi-role AI workflows can lose concurrent edits, pass on unverified handoffs, or leave merge conflicts unresolved. OGSystem is an Apache-2.0 TypeScript runtime that coordinates repository changes through explicit role contracts and a checked release process. Each role works in an isolated Git Worktree; authorized handoffs identify committed files by path and SHA-256 digest; and a release is returned only after declared integration, digest, and expected-commit checks succeed. Its extended finite-state machine (EFSM) supports conditional transitions, parallel joins, and bounded rework, while recorded commits, digests, and release events allow runs to be checked offline. In an 80-run primary study across DeepSeek Harness ACP and Codex CLI, OGSystem resolved 12 of 13 merge conflicts and published releases for 19 of 20 runs in the contract-runtime arm; all 19 passed independent tests run after their delivery snapshots were saved, outside the release gate. A separate 20-run C0 arm retained the coordination path but omitted the runtime publication gate and recorded one false completion (1/20); its study-defined verified-delivery measure was 0/20 because no gate-verified release digest could be produced. Six targeted fault traces and 234 offline unit tests provide additional deterministic verification.
  ```

---

## 3. Pre-Upload Checklist (Staged Release Plan)

1. **Before uploading arXiv v1 (public repository + v1.0.0 release):** Verify that `arxiv/tables/tab3-metadata.tex` (`C2`/`C3`/`C8`), `arxiv/main.tex` (`Impact`, `Data availability`, `Code availability`), and `Comments` above cite the public repository/release and contain no broken or private URL. Code is not included in the arXiv LaTeX package.
2. **Endorsement (first-time `cs.SE` submitters):** If your arXiv account does not hold automatic endorsement for `cs.SE`, arXiv will generate an endorsement link/code during Step 1; send it to any researcher with recent `cs.SE` papers on arXiv to unlock submission.
3. **After acceptance (arXiv v2):** Add the Journal Reference and DOI; the clean-room `v1.0.0` repository and Zenodo archive are already public.
