# Elsevier Editorial Manager Submission Checklist & Guide (SCICO OSP)

This guide maps every file in `docs/paper/elsarticle-osp/` and `dist/` to the exact step and item type required by **Elsevier Editorial Manager** (`https://www.editorialmanager.com/scico/`) under the **Guide for Authors — Original Software Publications (`#toc-60`)**.

---

## 1. Article Type & Track Selection (Step 1 in Editorial Manager)

- **Select Article Type:** `Original Software Publication` (or `SI: Software Track` / `Software Track - Original Software Publication` depending on the current dropdown label in EM).
- **Section / Category:** `Software Track`

---

## 2. File Upload Mapping ("Attach Files" Step in Editorial Manager)

> **Important Elsevier Rule:** Keep administrative and companion files (`Cover Letter`, `Highlights`, `Declaration of Interest Statement`, `Supplementary Material`) **outside** `scico-osp-submission.zip`. Editorial Manager compiles the LaTeX manuscript bundle separately from administrative files.

| Editorial Manager Item Type | Exact File to Upload | Notes & Compliance Check |
| :--- | :--- | :--- |
| **LaTeX Source Files** *(or Manuscript)* | `docs/paper/elsarticle-osp/scico-osp-submission.zip` *(or upload the 8 files inside individually if EM prompts per-file)* | Contains `main.tex`, `figures/fig1..3.tex`, `tables/tab1..3.tex`, `README.md`. Uses `\ospinput` fallback so EM compiles cleanly whether unpacked nested or flat. Abstract: 161 whitespace-separated words (166 words when splitting fractional ratios such as `5/10` across slashes; strictly $\le 250$ words). Zero Type 3 bitmap fonts. |
| **Highlights** | `docs/paper/elsarticle-osp/highlights.txt` | 4 bullet points: 72–77 characters including leading `- ` (70–75 characters text; strictly $\le 85$ characters including spaces). |
| **Cover Letter** | `docs/paper/elsarticle-osp/companions/cover-letter.pdf` *(or paste `cover-letter.txt` into the EM text box)* | Strictly 1 page; explicitly designates **Original Software Publication — Software Track**, scope fit, Apache-2.0 `v1.0.0` availability, SCICO GitHub mirror + Zenodo readiness, and zero-LLM offline reproducibility. Excludes COI/funding/reviewers per Elsevier guidelines. |
| **Declaration of Interest Statement** | `docs/paper/elsarticle-osp/companions/declaration-of-competing-interests.pdf` *(or `.txt`)* | Mandatory standalone file in Elsevier Editorial Manager matching the declaration in `main.tex`. |
| **Author Statement (CRediT)** *(if prompted as file)* | `docs/paper/elsarticle-osp/companions/credit-author-statement.txt` | Word-for-word identical to `main.tex` (`Conceptualization, Methodology, Software, Validation, Formal analysis, Writing – original draft, Writing – review & editing`). |
| **Supplementary Material** *(Online Appendix)* | `docs/paper/elsarticle-osp/companions/supplementary-formal-model-and-proofs.pdf` | Vector-typeset PDF of the Protocol Specification and Design-Level Invariant Arguments cited in Sections 2.4 and 4 of the manuscript. |
| **Supplementary Material / Code Archive** *(Optional peer-review copy)* | `dist/ogs-experiment-artifact.zip` | Clean-room Apache-2.0 `v1.0.0` artifact (`MANIFEST.sha256` verified; zero LLM calls needed for `pnpm run verify:all`). |

---

## 3. Mandatory Questionnaire Check: Generative AI Disclosure

Elsevier's *Guide for Authors* enforces strict consistency between the Editorial Manager submission questionnaire and the manuscript text regarding **Generative AI and AI-assisted technologies in the writing process**:

- **Case A — No GenAI used in writing (or only basic grammar/spelling checks):**
  Select **"No"** in the Editorial Manager questionnaire. **No change** to `main.tex` is required (Elsevier guidelines state: *"If you have nothing to disclose, you do not need to add a statement"*).
- **Case B — GenAI / AI-assisted tools were used to polish language, translate, or improve readability:**
  Select **"Yes"** in Editorial Manager **AND** add the mandatory section immediately **before `References`** in `main.tex` (and re-run `pdflatex`):
  ```latex
  \section*{Declaration of generative AI and AI-assisted technologies in the manuscript preparation process}
  During the preparation of this work the author used [NAME OF TOOL / SERVICE] in order to improve the readability and language of the manuscript. After using this tool/service, the author reviewed and edited the content as needed and takes full responsibility for the content of the published article.
  ```

---

## 4. Pre-Submit Final Remote Repository Check (`maplezhou13/ogs`)

Before clicking **Approve Submission** on the compiled Editorial Manager PDF proof, open an incognito browser window and verify these three public URLs cited in `main.tex` (Table 1 and Table 3 `C2`/`C8`):

1. `https://github.com/maplezhou13/ogs` (public, `LICENSE` = Apache-2.0)
2. `https://github.com/maplezhou13/ogs/releases/tag/v1.0.0` (or tag `v1.0.0` pointing to the clean-room `dist/experiment-artifact` tree containing `src/runtime/policy-contracts.ts` and updated `examples/architecture-debate/system.mmd`)
3. `https://github.com/maplezhou13/ogs/tree/v1.0.0/docs` (contains `paper/formal-model-and-proofs.md` and `development/v2-workspace-contracts.md`)
