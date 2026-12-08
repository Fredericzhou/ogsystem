# arXiv (`cs.SE`) Submission Guide & Metadata Sheet

This folder contains the journal-neutral **arXiv preprint source package**, kept separate from the Elsevier SCICO submission archive (`../scico-osp-submission.zip`). The `v1.0.0` tag is both the source release and the reproduction package: it contains the 9/10 full-delivery-contract functional-check reports, the mixed-harness report, the deterministic traces, and a `MANIFEST.sha256` that verifies every listed entry against the tagged tree. Only the public release and preservation DOI (C3) remain pending.

## 1. File to Upload on arXiv

Upload **`arxiv-cs-se-submission.zip`** (or `arxiv-cs-se-submission.tar.gz`) directly at [https://arxiv.org/submit](https://arxiv.org/submit).

- Contains **10 source files** (`main.tex`, figures `fig1`–`fig4`, and tables `tab1`–`tab5`) — no `README.md`, `.pdf`, or build intermediates, as required by arXiv AutoTeX. Both archives store paths with POSIX forward slashes and compile cleanly on extraction to 9 pages with zero errors, warnings, overfull boxes, or Type 3 fonts.
- Removes `\journal{Science of Computer Programming}`, strips the `Preprint submitted to Elsevier` title-page footer, and uses embedded Type 1 vector fonts + native TikZ vector graphics.
- Local compiled preview for visual inspection: `arxiv-preview.pdf` (**do not** upload this PDF; upload the source archive above).

---

## 2. Copy-Paste Metadata for the arXiv Submission Form

- **Title:**
  ```text
  OGSystem: A Contract-Based Runtime for Gated Delivery in Multi-Role AI Workflows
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
9 pages, 4 figures, 5 tables, 2 numbered listings. Evaluation: a ten-run functional check under the full delivery contract across DeepSeek-V4-Flash and Hy4 flash ACP endpoints (9/10 published and passed post-snapshot tests; 1/10 withheld on a parallel merge conflict), plus a one-run mixed-harness check (DeepSeek Harness ACP + CodeBuddy ACP) and an eight-case deterministic gate-fault matrix. The public v1.0.0 tag is both the software release and the reproduction package, including the live reports and deterministic traces.
  ```
- **License (recommended when also submitting to Elsevier SCICO):**
  - **`arXiv.org perpetual, non-exclusive license`** *(default arXiv license; check the current arXiv and Elsevier terms before submission; it avoids granting third-party commercial reuse rights prior to journal acceptance).*
- **Abstract (plain text, ready to paste):**
  ```text
Multi-role AI workflows allow teams of specialized agents to work in parallel on the same repository, often across different agent platforms, but coordination alone does not make their changes safe to deliver. Changes can be lost, a handoff can point to an unverified version, conflicts can remain unresolved, and a run can be reported complete before its result has been checked. OGSystem addresses this gap with one rule: a change stays a candidate until the repository itself satisfies the checks the workflow declared. The runtime validates the workflow before anything runs, keeps role coordination separate from release, lets each role bind to its own agent harness, and publishes only after those declared checks pass. Failed checks, merge conflicts, or stale expected heads block publication and leave the current project state unchanged; failed or skipped required branches cannot silently satisfy parallel joins, and declared rework budgets are enforced. The resulting record enables teams to inspect how a delivery was produced rather than relying on an agent's self-report. OGSystem thereby provides multi-role projects with a reusable, gated delivery layer that is independent of any single agent framework.
```

---

## 3. Pre-Upload Checklist (Staged Release Plan)

1. **Before uploading arXiv v1 (public repository + v1.0.0 tag):** Verify that `arxiv/tables/tab3-metadata.tex` (`C2`/`C3`/`C8`), `arxiv/main.tex` (`Impact`, `Data availability`, `Code availability`), and `Comments` above cite the public repository/tag and contain no broken or private URL. Code is not included in the arXiv LaTeX package.
2. **Endorsement (first-time `cs.SE` submitters):** If your arXiv account does not hold automatic endorsement for `cs.SE`, arXiv will generate an endorsement link/code during Step 1; send it to any researcher with recent `cs.SE` papers on arXiv to unlock submission.
3. **After acceptance (arXiv v2):** Add the Journal Reference and DOI. Deposit the capsule-specific source archive in a preservation service and add its DOI before final journal publication.
