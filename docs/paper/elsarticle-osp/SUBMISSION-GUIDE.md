# Elsevier Editorial Manager Submission Checklist & Guide (SCICO OSP)

This guide maps every file in `docs/paper/elsarticle-osp/` and `dist/` to the exact step and item type required by **Elsevier Editorial Manager** (`https://www.editorialmanager.com/scico/`) under the **Guide for Authors — Original Software Publications (`#toc-59`)**.

---

## 1. Article Type & Track Selection (Step 1 in Editorial Manager)

- **Select Article Type:** `Original Software Publication` (or `SI: Software Track` / `Software Track - Original Software Publication` depending on the current dropdown label in EM).
- **Section / Category:** `Software Track`

### OSP Template Rules and Compliance Status

Rules below were verified against the official Elsevier OSP article template (`softwarex-osp-template.docx`, "SoftwareX article template Version 6 (March 2026)"), which the SCICO Software Track shares. "Any submission that deviates widely will likely face desk rejection."

| Verified rule | Manuscript state |
| :--- | :--- |
| Sections 1–5 body text: max 6 pages **excluding metadata, tables, figures, references**; 4,000-word limit, with the word limit prioritized over page count | Word-limit compliant. Measured Sections 1–5 text plus headings totals ~2,340 words against the 4,000-word limit. The built PDF has 8 pages: Sections 1–5 conclude near the top of page 7, Declarations and references begin on page 7, and the remaining references finish on page 8. The 3 figures, 4 tables, software metadata, and references included in that physical page count are excluded by the template's page-limit rule |
| Five mandatory templated sections: `Motivation and significance`, `Software description` (with `Software architecture`, `Software functionalities`, optional `Sample code snippets analysis`), `Illustrative examples`, `Impact`, `Conclusions` | `main.tex` uses these names; §2 has exactly the two named subsections and §4 holds evaluation, reuse impact, and threats |
| Required Software Metadata block placed after Keywords, before Section 1 | Placed immediately after `\end{frontmatter}` as Table 1 |
| GitHub repositories only in the Metadata Table | `C2` points to the public `v1.0.0` tree on GitHub; no other repository host is cited |
| Repository needs a documented `README.md` and a `Licence.txt`, or the paper is returned | Both present at the repository root; `LICENSE` is copied into the export capsule |
| Abstract ca. 100 words | **185 words** — the one measurable deviation; compress before submission only if the author accepts losing the fail-closed/join wording |
| Keywords: maximum of six | Exactly six |
| Figures: maximum of six | Three, each cited from the prose |
| Numbered reference style | Manual `thebibliography`, numbered and cited in strict first-appearance order [1]–[12] |

---

## 2. File Upload Mapping ("Attach Files" Step in Editorial Manager)

> **Important Elsevier Rule:** Keep administrative and companion files (`Cover Letter`, `Highlights`, and `Declaration of Interest Statement`) **outside** `scico-osp-submission.zip`. Editorial Manager compiles the LaTeX manuscript bundle separately from administrative files.

| Editorial Manager Item Type | Exact File to Upload | Notes & Compliance Check |
| :--- | :--- | :--- |
| **LaTeX Source Files** *(or Manuscript)* | `docs/paper/elsarticle-osp/scico-osp-submission.zip` *(or upload the 9 files inside individually if EM prompts per-file)* | Contains `main.tex`, `figures/fig1-architecture.tex`, `figures/fig3-release.tex`, `figures/fig4-semantics.tex`, `tables/tab3-metadata.tex`, `tables/tab5-positioning.tex`, `tables/tab2-evaluation.tex`, `tables/tab4-fault-matrix.tex`, `README.md`. Uses `\ospinput` fallback so EM compiles cleanly whether unpacked nested or flat. Sections 1–5 span pages 1–7; Declarations and references begin on page 7, and the remaining references finish on page 8. The final fresh-extraction build has zero errors, undefined references, or overfull boxes; all fonts are embedded Type 1. |
| **Highlights** | `docs/paper/elsarticle-osp/highlights.txt` | 5 bullet points, 74–84 characters including the leading `- ` (72–82 characters of text; strictly $\le$ 85 characters including spaces). |
| **Cover Letter** | `docs/paper/elsarticle-osp/companions/cover-letter.pdf` *(or paste `cover-letter.txt` into the EM text box)* | Recompile the PDF from the synchronized source before upload; it should designate **Original Software Publication — Software Track**, describe scope fit, the public v1.0.0 tag, and zero-LLM offline reproducibility. Excludes COI/funding/reviewers per Elsevier guidelines. |
| **Declaration of Interest Statement** | `docs/paper/elsarticle-osp/companions/declaration-of-competing-interests.pdf` *(or `.txt`)* | Mandatory standalone file in Elsevier Editorial Manager matching the declaration in `main.tex`. |
| **Author Statement (CRediT)** *(if prompted as file)* | `docs/paper/elsarticle-osp/companions/credit-author-statement.txt` | Word-for-word identical to `main.tex` (`Conceptualization, Methodology, Software, Validation, Formal analysis, Writing — original draft, Writing — review & editing`). |
| **Software / Code Archive** *(Public repository = capsule)* | No separate file: the `v1.0.0` tag and its tag archive, cited in C2/C3 after public release | Nothing extra to upload. The refreshed clean-room export contains the runtime, tests, schemas, the five frozen task definitions (`benchmarks/live-pilot/tasks/`), `benchmarks/results/c-open-model-smoke.json` with `units: 10, published: 9, notPublished: 1`, the two endpoint reports under `benchmarks/results/c-smoke/`, `mixed-runtime-smoke.json` (`core_dev` on DeepSeek ACP, `report_dev` on CodeBuddy ACP, `auditDimensions: 4`), `gate-fault-matrix.json` (8 cases), `efsm-ablation.json` (7 scenarios), `protocol-sandbox.json`, and `MANIFEST.sha256`, which verifies every listed entry file for file. `package.json` pins `pnpm@10.33.2` and `node >= 20`, matching C6/C7; C2 pins the final commit SHA. The author explicitly authorized replacing the tag during this private pre-publication refresh; after the refreshed tag is pushed and the repository is public, it must not be moved or recreated. `dist/ogs-experiment-artifact.zip` is only the locally regenerated export used to rebuild that tree; `dist/` stays Git-ignored. Regenerate and self-check with `node scripts/export-experiment-artifact.mjs --out-dir dist/experiment-artifact-final --archive --verify --report`. Next step: publish the tag and deposit its archive in a preservation service, then add the DOI to C3. |

---

## 3. Mandatory Questionnaire Check: Generative AI Disclosure

`main.tex` already includes the mandatory Elsevier section **Declaration of generative AI and AI-assisted technologies in the manuscript preparation process** immediately before `References` (disclosing Qoder (Qwen3.8-Flash) and Google Gemini for language polishing and readability improvement). Select **"Yes"** in the Editorial Manager GenAI questionnaire so the submission form matches the manuscript text exactly.

---

## 4. Planned Staged Release & Submission Workflow (Current Plan)

Current status — the refreshed clean-room source, reported experiment records, and integrity manifest are prepared locally; public release and preservation are pending:

1. **Stage 1 — Freeze the evaluated software (local export done):** The `v1.0.0` capsule carries the 9/10 full-contract smoke reports, the mixed-harness report, seven deterministic EFSM scenarios, and the eight-case aggregated fault matrix. The final clean-room commit is pinned in C2.
2. **Stage 2 — Public release and preservation (pending author acceptance):** Push the clean-room commit and the explicitly authorized replacement `v1.0.0` tag, confirm GitHub Actions passes on `ubuntu-latest` and `windows-latest`, make the repository public, and publish the `v1.0.0` Release. Deposit that identical tag archive in Zenodo, enter its Version DOI in C3, and treat the public tag as immutable thereafter.
3. **Stage 3 — arXiv Preprint (Public Code):** Upload the arXiv source package only after the public tag and C2/C3 links resolve; code remains outside the arXiv LaTeX package.
4. **Stage 4 — SCICO OSP Submission:** Submit against the public repository; disclose the arXiv identifier once assigned, and keep the verified tag archive as the review backup.
5. **Stage 5 — Camera-Ready:** Update the journal reference/DOI in arXiv `v2` and any final metadata.
