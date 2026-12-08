# Elsevier Editorial Manager Submission Checklist & Guide (SCICO OSP)

This guide maps every file in `docs/paper/elsarticle-osp/` and `dist/` to the exact step and item type required by **Elsevier Editorial Manager** (`https://www.editorialmanager.com/scico/`) under the **Guide for Authors — Original Software Publications (`#toc-59`)**.

---

## 1. Article Type & Track Selection (Step 1 in Editorial Manager)

- **Select Article Type:** `Original Software Publication` (or `SI: Software Track` / `Software Track - Original Software Publication` depending on the current dropdown label in EM).
- **Section / Category:** `Software Track`

---

## 2. File Upload Mapping ("Attach Files" Step in Editorial Manager)

> **Important Elsevier Rule:** Keep administrative and companion files (`Cover Letter`, `Highlights`, `Declaration of Interest Statement`, `Supplementary Material`) **outside** `scico-osp-submission.zip`. Editorial Manager compiles the LaTeX manuscript bundle separately from administrative files.

| Editorial Manager Item Type | Exact File to Upload | Notes & Compliance Check |
| :--- | :--- | :--- |
| **LaTeX Source Files** *(or Manuscript)* | `docs/paper/elsarticle-osp/scico-osp-submission.zip` *(or upload the 8 files inside individually if EM prompts per-file)* | Contains `main.tex`, `figures/fig1-architecture.tex`, `figures/fig3-release.tex`, `figures/fig4-semantics.tex`, `tables/tab2-evaluation.tex`, `tables/tab4-fault-matrix.tex`, `tables/tab3-metadata.tex`, `README.md`. Uses `\ospinput` fallback so EM compiles cleanly whether unpacked nested or flat. Current abstract: 185 words, below the 250-word limit; the rebuilt manuscript is 6 pages with 3 figures and 3 tables. Recheck warnings and embedded fonts after final freeze. |
| **Highlights** | `docs/paper/elsarticle-osp/highlights.txt` | 5 bullet points, 74–84 characters including the leading `- ` (72–82 characters of text; strictly $\le$ 85 characters including spaces). |
| **Cover Letter** | `docs/paper/elsarticle-osp/companions/cover-letter.pdf` *(or paste `cover-letter.txt` into the EM text box)* | Recompile the PDF from the synchronized source before upload; it should designate **Original Software Publication — Software Track**, describe scope fit, the public v1.0.0 tag, and zero-LLM offline reproducibility. Excludes COI/funding/reviewers per Elsevier guidelines. |
| **Declaration of Interest Statement** | `docs/paper/elsarticle-osp/companions/declaration-of-competing-interests.pdf` *(or `.txt`)* | Mandatory standalone file in Elsevier Editorial Manager matching the declaration in `main.tex`. |
| **Author Statement (CRediT)** *(if prompted as file)* | `docs/paper/elsarticle-osp/companions/credit-author-statement.txt` | Word-for-word identical to `main.tex` (`Conceptualization, Methodology, Software, Validation, Formal analysis, Writing — original draft, Writing — review & editing`). |
| **Supplementary Material** *(Online Appendix)* | `docs/paper/elsarticle-osp/companions/supplementary-formal-model-and-proofs.pdf` | Recompile from the synchronized TeX source before upload; this is the Protocol Specification and Design-Level Invariant Arguments cited in Sections 2.4 and 4. |
| **Software / Code Archive** *(Public repository + review capsule)* | Locally generated `dist/ogs-experiment-artifact.zip` | Upload as **Software** (or Supplementary Material). Generate and verify the review capsule with `node scripts/export-experiment-artifact.mjs --out-dir dist/experiment-artifact --archive --verify --report`; `dist/` is intentionally ignored by Git so build archives and local outputs are not committed. **Do not move or recreate the public `v1.0.0` tag.** The current tag has a 10/10 smoke summary and does not contain the latest 9/10 raw reports or mixed-harness report. The current capsule contains those newer reports but its runtime, tests, schemas, and benchmark files differ from the tag. Its `MANIFEST.sha256` also names three log files absent from the tag's Git tree, so `verify:all` fails at manifest verification. Before submission, either rerun the live experiment against the exact `v1.0.0` tree and build a corrected capsule, or select and freeze a new software version that matches the tested runtime. Run clean-room `verify:all` successfully and add the preservation DOI to C3 only after the capsule and software version agree. |

---

## 3. Mandatory Questionnaire Check: Generative AI Disclosure

`main.tex` already includes the mandatory Elsevier section **Declaration of generative AI and AI-assisted technologies in the manuscript preparation process** immediately before `References` (disclosing Qoder (Qwen3.8-Flash) and Google Gemini for language polishing and readability improvement). Select **"Yes"** in the Editorial Manager GenAI questionnaire so the submission form matches the manuscript text exactly.

---

## 4. Planned Staged Release & Submission Workflow (Current Plan)

Current status — the clean-room source is public under the immutable `v1.0.0` tag, but the latest experiment reports and the tag do not yet form one source-identical reproducibility capsule:

1. **Stage 1 — Freeze the evaluated software:** Keep the existing `v1.0.0` tag immutable. Re-run the latest live experiment against that exact tree, or choose a new version tag matching the runtime used by the latest reports. Preserve the matching source, reports, and integrity manifest together as the submission capsule.
2. **Stage 2 — Public Clean-Room Release:** Publish the matching capsule to a preservation service. Cite the frozen software version in C1/C2/C8 and Code availability, then enter the capsule DOI in C3.
3. **Stage 3 — arXiv Preprint (Public Code):** Upload the arXiv source package after `C2`/`C3`/`C8` and Data/Code availability identify the matching frozen release and capsule DOI; code remains outside the arXiv LaTeX package.
4. **Stage 4 — SCICO OSP Submission:** Submit with the matching public repository and capsule, disclose the arXiv identifier, and keep the verified capsule as the review backup.
5. **Stage 5 — Camera-Ready:** Update the journal reference/DOI in arXiv `v2` and any final metadata.
