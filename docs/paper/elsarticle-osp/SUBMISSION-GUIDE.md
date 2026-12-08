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
| Sections 1–5 body text: max 6 pages **excluding metadata, tables, figures, references**; 4,000-word limit, with the word limit prioritized over page count | Word-limit and page-limit compliant. Measured Sections 1–5 total 2,668 words (2,643 excluding the 25 section-heading words): the text between `\section{Motivation and Significance}` and `\section*{Declarations}` in `main.tex`, with the `\ospinput` lines for the 5 tables and 4 figures, the 5 code listings, comments, and the `\caption`/`\label`/`\ref`-family macros removed, command argument text kept, and only tokens of two or more characters counted (a token is a maximal run of letters, digits, and in-word `-`, `'`, `.`, `:`, `/`, `,`, `;` characters); `arxiv/main.tex` yields the identical pair. That is 1,332 words under the 4,000-word limit. A control build of `main.tex` with the 5 tables, 4 figures, the `Declarations` block, and the bibliography stripped (the code listings kept, since the rule excludes only metadata, tables, figures, and references) ends on page 6 (only the last three lines of the Conclusions spill onto it), so it sits at, not inside, the 6-page ceiling; trimming about three lines would restore a one-page margin. The built PDF has 9 pages: §1 starts on page 1, §2 and §2.1 on page 2, §2.2 on page 3, §3 on page 4, §4 on page 6, and §5 with the Declarations and the generative-AI statement occupies page 8, while the `References` heading and all entries [1]–[14] sit on page 9. The 4 figures, 5 tables, software metadata, and references included in that physical page count are excluded by the template's page-limit rule |
| Five mandatory templated sections: `Motivation and significance`, `Software description` (with `Software architecture`, `Software functionalities`, optional `Sample code snippets analysis`), `Illustrative examples`, `Impact`, `Conclusions` | `main.tex` uses these names; §2 has exactly the two named subsections and §4 holds evaluation, reuse impact, and threats |
| Required Software Metadata block placed after Keywords, before Section 1 | Placed immediately after `\end{frontmatter}` as Table 1 |
| GitHub repositories only in the Metadata Table | `C2` cites the `v1.0.0` tree on GitHub and pins commit `e7a739ed`; the remote tag peels to exactly that commit (verified 2026-12-09, after the repository was rebuilt and re-exported with the final title), and no other repository host is cited. **Not yet verifiable by readers:** the repository is private, so all four C1/C2/C8 URLs and the availability statements return 404 anonymously — see Section 4, Stage 2 |
| Repository needs a documented `README.md` and a license file (template wording: `Licence.txt`), or the paper is returned | Both present at the capsule commit's root (`README.md` and GitHub-standard `LICENSE`, Apache-2.0; copied into the export capsule). Note: the filename is `LICENSE` rather than literal `Licence.txt`, which satisfies GitHub and standard Elsevier OSP license checks without re-tagging `v1.0.0` |
| Abstract ca. 100 words | **185 words** — the one measurable deviation; compress before submission only if the author accepts losing the fail-closed/join wording |
| Keywords: maximum of six | Exactly six |
| Figures: maximum of six | Four, each cited from the prose |
| Numbered reference style | Manual `thebibliography`, numbered and cited in strict first-appearance order [1]–[14] |

---

## 2. File Upload Mapping ("Attach Files" Step in Editorial Manager)

> **Important Elsevier Rule:** Keep administrative and companion files (`Cover Letter`, `Highlights`, and `Declaration of Interest Statement`) **outside** `scico-osp-submission.zip`. Editorial Manager compiles the LaTeX manuscript bundle separately from administrative files.

| Editorial Manager Item Type | Exact File to Upload | Notes & Compliance Check |
| :--- | :--- | :--- |
| **LaTeX Source Files** *(or Manuscript)* | `docs/paper/elsarticle-osp/scico-osp-submission.zip` *(or upload the 11 files inside individually if EM prompts per-file)* | Contains `main.tex`, `figures/fig1-architecture.tex`, `figures/fig2-lifecycle.tex`, `figures/fig3-release.tex`, `figures/fig4-semantics.tex`, `tables/tab3-metadata.tex`, `tables/tab5-positioning.tex`, `tables/tab1-terms.tex`, `tables/tab2-evaluation.tex`, `tables/tab4-fault-matrix.tex`, `README.md`. Uses `\ospinput` fallback so EM compiles cleanly whether unpacked nested or flat, and all archive entries use POSIX forward slashes (`figures/…`, `tables/…`). Sections 1–5 span pages 1–8 (§1 p1, §2 and §2.1 p2, §2.2 p3, §3 p4, §4 p6, and §5 with the Declarations and the generative-AI statement on p8); the `References` heading and entries [1]–[14] all sit on p9. Figure mapping: `fig1-architecture.tex` is Figure 1, `fig2-lifecycle.tex` is Figure 2, `fig4-semantics.tex` is Figure 3 (parallel join and bounded rework), and `fig3-release.tex` is Figure 4 (transactional release and publication gate); table mapping: Table 1 metadata, Table 2 positioning, Table 3 terms, Table 4 evaluation, Table 5 fault matrix. Every archive entry matches the working tree byte for byte (11, 10, and 10 entries; zero backslash paths), and nested, flat, `.zip`, and `.tar.gz` extraction builds each produce 9 pages with zero errors, undefined references, overfull boxes, or Type 3 fonts. |
| **Highlights** | `docs/paper/elsarticle-osp/highlights.txt` | 5 bullet points, 74–84 characters including the leading `- ` (72–82 characters of text; strictly $\le$ 85 characters including spaces). |
| **Cover Letter** | `docs/paper/elsarticle-osp/companions/cover-letter.pdf` *(or paste `cover-letter.txt` into the EM text box)* | Recompile the PDF from the synchronized source before upload; it should designate **Original Software Publication — Software Track**, describe scope fit, the public v1.0.0 tag, and zero-LLM offline reproducibility. Excludes COI/funding/reviewers per Elsevier guidelines. |
| **Declaration of Interest Statement** | `docs/paper/elsarticle-osp/companions/declaration-of-competing-interests.pdf` *(or `.txt`)* | Mandatory standalone file in Elsevier Editorial Manager matching the declaration in `main.tex`. |
| **Author Statement (CRediT)** *(if prompted as file)* | `docs/paper/elsarticle-osp/companions/credit-author-statement.txt` | Word-for-word identical to `main.tex` (`Conceptualization, Methodology, Software, Validation, Formal analysis, Writing — original draft, Writing — review & editing`). |
| **Software / Code Archive** *(Public repository = capsule)* | No separate file: the `v1.0.0` tag and its tag archive, cited in C2/C3 after public release | Nothing extra to upload. The refreshed clean-room export contains the runtime, tests, schemas, the five frozen task definitions (`benchmarks/live-pilot/tasks/`), `benchmarks/results/c-open-model-smoke.json` with `units: 10, published: 9, notPublished: 1`, the two endpoint reports under `benchmarks/results/c-smoke/`, `mixed-runtime-smoke.json` (`core_dev` on DeepSeek ACP, `report_dev` on CodeBuddy ACP, `auditDimensions: 4`), `gate-fault-matrix.json` (8 cases), `efsm-ablation.json` (7 scenarios), `protocol-sandbox.json`, and `MANIFEST.sha256`, which verifies every listed entry file for file. `package.json` pins `pnpm@10.33.2` and `node >= 20`, matching C6/C7; C2 pins the final commit SHA. The author explicitly authorized replacing the tag during this private pre-publication refresh; after the refreshed tag is pushed and the repository is public, it must not be moved or recreated. `dist/ogs-experiment-artifact.zip` is only the locally regenerated export used to rebuild that tree; `dist/` stays Git-ignored. Regenerate and self-check with `node scripts/export-experiment-artifact.mjs --out-dir dist/experiment-artifact-final --archive --verify --report`. Next step: publish the tag and deposit its archive in a preservation service, then add the DOI to C3. |

---

## 3. Mandatory Questionnaire Check: Generative AI Disclosure

`main.tex` already includes the mandatory Elsevier section **Declaration of generative AI and AI-assisted technologies in the manuscript preparation process** immediately before `References` (disclosing Google Gemini and Qoder for language polishing and readability improvement). Select **"Yes"** in the Editorial Manager GenAI questionnaire so the submission form matches the manuscript text exactly.

---

## 4. Planned Staged Release & Submission Workflow (Current Plan)

Current status — re-checked on 2026-12-09 with `git ls-remote` over HTTPS (the only transport that authenticates for this repository) and **not submission-ready for one reason: the repository is still private**. `github.com/maplezhou13/OGSystem` returns 404 anonymously on the repository page, `/tree/v1.0.0`, the `v1.0.0.tar.gz` tag archive, and the REST API. What is already correct: the remote `refs/tags/v1.0.0` (tag object `c0847d80`) peels to commit **`e7a739ed8198ee11fdae014e74798b2a54cb3086`**, exactly the commit pinned in C2, and that tree is the capsule the manuscript describes — 7 EFSM scenarios, an 8/8 fault matrix, and a 329-entry `MANIFEST.sha256`. Do not confuse it with this worktree's `origin` (`git@github.com:Fredericzhou/ogsystem.git`, the unrelated internal monorepo), whose own `v1.0.0` still points at `48498bff` (six scenarios, seven cases, 922-entry manifest); the earlier local alias tag `public-v1.0.0` still points at the superseded `299d673b` capsule and must not be cited:

1. **Stage 1 — Freeze and push the evaluated software (done, verified):** The cited `v1.0.0` tag on `maplezhou13/OGSystem` peels to `e7a739ed8198ee11fdae014e74798b2a54cb3086` (pinned in C2) and carries the 9/10 full-delivery-contract functional-check reports, the mixed-harness report, seven deterministic EFSM scenarios, the eight-case aggregated fault matrix, and `MANIFEST.sha256` (329/329 verified on fresh clone at that commit). The tag must not be moved or recreated.
2. **Stage 2 — Public release and preservation (next):** Confirm GitHub Actions passes on `ubuntu-latest` and `windows-latest`, switch the repository to public, and publish the `v1.0.0` Release. Deposit that identical tag archive in Zenodo, enter its Version DOI in C3, and treat the public tag as immutable thereafter.
3. **Stage 3 — arXiv Preprint (Public Code):** Upload the arXiv source package only after the public tag and C2/C3 links resolve; code remains outside the arXiv LaTeX package.
4. **Stage 4 — SCICO OSP Submission:** Submit against the public repository; disclose the arXiv identifier once assigned, and keep the verified tag archive as the review backup.
5. **Stage 5 — Camera-Ready:** Update the journal reference/DOI in arXiv `v2` and any final metadata.
