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
| **LaTeX Source Files** *(or Manuscript)* | `docs/paper/elsarticle-osp/scico-osp-submission.zip` *(or upload the 8 files inside individually if EM prompts per-file)* | Contains `main.tex`, `figures/fig1..3.tex`, `tables/tab1..3.tex`, `README.md`. Uses `\ospinput` fallback so EM compiles cleanly whether unpacked nested or flat. Current abstract: 197 whitespace-separated words (199 when the two slash-separated ratios count as two words); below the 250-word limit. Recompile the PDF and recheck page count, warnings, and embedded fonts after final freeze. |
| **Highlights** | `docs/paper/elsarticle-osp/highlights.txt` | 4 bullet points: 73–77 characters including leading `- ` (71–75 characters text; strictly $\le 85$ characters including spaces). |
| **Cover Letter** | `docs/paper/elsarticle-osp/companions/cover-letter.pdf` *(or paste `cover-letter.txt` into the EM text box)* | Recompile the PDF from the synchronized source before upload; it should designate **Original Software Publication — Software Track**, describe scope fit, the peer-review archive, planned public release upon acceptance, and zero-LLM offline reproducibility. Excludes COI/funding/reviewers per Elsevier guidelines. |
| **Declaration of Interest Statement** | `docs/paper/elsarticle-osp/companions/declaration-of-competing-interests.pdf` *(or `.txt`)* | Mandatory standalone file in Elsevier Editorial Manager matching the declaration in `main.tex`. |
| **Author Statement (CRediT)** *(if prompted as file)* | `docs/paper/elsarticle-osp/companions/credit-author-statement.txt` | Word-for-word identical to `main.tex` (`Conceptualization, Methodology, Software, Validation, Formal analysis, Writing – original draft, Writing – review & editing`). |
| **Supplementary Material** *(Online Appendix)* | `docs/paper/elsarticle-osp/companions/supplementary-formal-model-and-proofs.pdf` | Recompile from the synchronized TeX source before upload; this is the Protocol Specification and Design-Level Invariant Arguments cited in Sections 2.4 and 4. |
| **Software / Code Archive** *(Public repository + v1.0.0 Release; archive as backup)* | `dist/ogs-experiment-artifact.zip` | Upload as **Software** (or Supplementary Material) only as a backup. The primary code link is the public `v1.0.0` repository/Release; clean-room Apache-2.0 artifact (`MANIFEST.sha256` verified; zero LLM calls needed for `pnpm run verify:all`). |

---

## 3. Mandatory Questionnaire Check: Generative AI Disclosure

`main.tex` already includes the mandatory Elsevier section **Declaration of generative AI and AI-assisted technologies in the manuscript preparation process** immediately before `References` (disclosing Google Gemini and OpenAI Codex for language polishing and readability improvement). Select **"Yes"** in the Editorial Manager GenAI questionnaire so the submission form matches the manuscript text exactly.

---

## 4. Planned Staged Release & Submission Workflow (Current Plan)

Current release strategy — **do not repackage or publish source code yet; finalize manuscript first, then package once at freeze**:

1. **Stage 1 — Public Clean-Room Release:** Push the verified clean-room `v1.0.0` tree to the public repository, create the `v1.0.0` tag and GitHub Release, attach `ogs-experiment-artifact.zip`, and mint the Zenodo DOI. `C2`/`C3`/`C8` and Code availability point to the public repository, release, and DOI.
2. **Stage 2 — arXiv Preprint (Public Code):** Upload the arXiv source package. `C2`/`C3`/`C8` and `Impact` / Data & Code availability cite the public repository/DOI; code remains outside the arXiv LaTeX package.
3. **Stage 3 — SCICO OSP Submission:** Submit with the public repository/DOI in `C2`/`C3`, disclose the arXiv identifier, and keep `ogs-experiment-artifact.zip` as the review backup.
4. **Stage 4 — Camera-Ready:** Update the journal reference/DOI in arXiv `v2` and any final metadata.
