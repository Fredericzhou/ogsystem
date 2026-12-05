# arXiv (`cs.SE`) Submission Guide & Metadata Sheet

This folder contains the journal-neutral **arXiv preprint source package** synchronized with the finalized manuscript (`v1.0.0`), kept separate from the Elsevier SCICO submission archive (`../scico-osp-submission.zip`).

## 1. File to Upload on arXiv

Upload **`arxiv-cs-se-submission.zip`** (or `arxiv-cs-se-submission.tar.gz`) directly at [https://arxiv.org/submit](https://arxiv.org/submit).

- Contains **only** clean LaTeX sources (`main.tex`, `figures/fig1..4.tex`, `tables/tab2..tab3.tex`) — no `.pdf` or build intermediates, as required by arXiv AutoTeX.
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
  7 pages, 4 figures, 2 tables. Evaluation: an 80-run primary study, a 20-run gate ablation, and a 30-unit three-condition ACP/app-server mixed-harness pilot. Code and reproduction materials: https://github.com/Fredericzhou/ogsystem (v1.0.0).
  ```
- **License (recommended when also submitting to Elsevier SCICO):**
  - **`arXiv.org perpetual, non-exclusive license`** *(default arXiv license; check the current arXiv and Elsevier terms before submission; it avoids granting third-party commercial reuse rights prior to journal acceptance).*
- **Abstract (plain text, ready to paste):**
  ```text
Multi-role AI workflows let teams of specialized agents work in parallel on the same software project, often on different agent platforms, but coordination alone does not make their changes safe to deliver. Work can be lost, a handoff can point to an unverified version, conflicts can remain unresolved, and a run can be reported complete before anyone has checked the result. OGSystem addresses this delivery gap: it separates role coordination from release, lets each role run on its own agent platform under one delivery contract, records what each role produced and handed over, and publishes a result only after the workflow's declared checks pass. Failed checks block publication and leave the current project state unchanged; parallel work can wait for all required contributions, and rework can be bounded. The resulting record lets teams inspect how a delivery was produced instead of trusting an agent's summary. OGSystem thereby gives multi-role projects a reusable, auditable delivery layer that is independent of any single agent framework and supports both engineering and regulated workflows.
```

---

## 3. Pre-Upload Checklist (Staged Release Plan)

1. **Before uploading arXiv v1 (public repository + v1.0.0 tag):** Verify that `arxiv/tables/tab3-metadata.tex` (`C2`/`C3`/`C8`), `arxiv/main.tex` (`Impact`, `Data availability`, `Code availability`), and `Comments` above cite the public repository/tag and contain no broken or private URL. Code is not included in the arXiv LaTeX package.
2. **Endorsement (first-time `cs.SE` submitters):** If your arXiv account does not hold automatic endorsement for `cs.SE`, arXiv will generate an endorsement link/code during Step 1; send it to any researcher with recent `cs.SE` papers on arXiv to unlock submission.
3. **After acceptance (arXiv v2):** Add the Journal Reference and DOI; the clean-room `v1.0.0` repository and Zenodo archive are already public.
