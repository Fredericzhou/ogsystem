# SCICO OSP `elsarticle` LaTeX Submission Package

This directory contains the standalone Elsevier `elsarticle` LaTeX submission package for the **Original Software Publication (OSP)** manuscript submitted to *Science of Computer Programming* (`\documentclass[final,3p,times]{elsarticle}`, `\journal{Science of Computer Programming}`), maintained as the current and only submission line.

All figures are native vector TikZ sources and all monospace fonts use Latin Modern Typewriter (`\renewcommand{\ttdefault}{lmtt}`), guaranteeing 100% embedded Type 1 vector fonts (zero Type 3 bitmap fonts) and zero external image dependencies.

## Modular Directory Layout

```text
docs/paper/elsarticle-osp/
├── main.tex                      # Main elsarticle manuscript (frontmatter, prose, listings, bibliography)
├── figures/
│   ├── fig1-architecture.tex     # Fig. 1: Four-layer software architecture (native TikZ)
│   ├── fig2-lifecycle.tex        # Fig. 2: End-to-end artifact delivery lifecycle (native TikZ)
│   ├── fig4-semantics.tex        # Fig. 3: EFSM join and bounded-rework structures (native TikZ)
│   └── fig3-release.tex          # Fig. 4: Four-stage Release state machine (native TikZ)
├── tables/
│   ├── tab3-metadata.tex         # Table 1: Required Software Metadata (C1–C9), placed before Section 1
│   ├── tab5-positioning.tex      # Table 2: Qualitative positioning against related software
│   ├── tab1-terms.tex            # Table 3: Core runtime terms quick-reference table
│   ├── tab2-evaluation.tex       # Table 4: Ten-run functional check under the full delivery contract
│   └── tab4-fault-matrix.tex     # Table 5: Deterministic gate-fault matrix
├── README.md                     # This build and revision guide
├── SUBMISSION-GUIDE.md           # Step-by-step Elsevier Editorial Manager upload & policy checklist
├── highlights.txt                # Elsevier Editorial Manager companion highlights (5 bullets, <=85 chars)
├── companions/                   # Separate EM administrative files (kept outside submission zip)
│   ├── cover-letter.{tex,pdf,txt}
│   ├── declaration-of-competing-interests.{tex,pdf,txt}
│   └── credit-author-statement.txt
├── main.pdf                      # Compiled publication-ready PDF
├── scico-osp-submission.zip      # Clean LaTeX submission archive (main.tex, figures/, tables/, README.md)
└── arxiv/                        # Journal-neutral arXiv preprint mirror (main.tex, figures/, tables/)
    ├── ARXIV-SUBMISSION.md       # arXiv cs.SE upload guide and metadata sheet
    ├── arxiv-preview.pdf         # Local compiled arXiv preview PDF
    └── arxiv-cs-se-submission.{zip,tar.gz} # Clean arXiv AutoTeX source archives (10 files)
```

**Archive scope.** The tree above is this local working directory. What is actually uploaded is narrower: `scico-osp-submission.zip` holds `main.tex`, `figures/`, `tables/`, and this `README.md` (11 files); `arxiv-cs-se-submission.zip` / `.tar.gz` hold the 10 `arxiv/` source files without any README. The `companions/` files, both `.pdf` previews, and the archives themselves stay outside the manuscript bundle, as Editorial Manager compiles the LaTeX source separately from administrative files.

## Building the PDF

The `v1.0.0` tag is both the source release and the reproduction package cited in C2/C3 (the template labels that field "Permanent link to Reproducible Capsule"): it carries the runtime, tests, schemas, task definitions, live-run reports, deterministic traces, and `MANIFEST.sha256`, which verifies every listed entry against the tagged tree. The export under `dist/` is a locally regenerated copy of that tree and is intentionally ignored by Git. Once published, the `v1.0.0` tag is immutable: it is neither moved nor recreated. The identical tag archive is permanently preserved on Zenodo at `https://doi.org/10.5281/zenodo.25009671` (cited in C3).

### Option 1: Overleaf / Elsevier Editorial Manager
Upload `scico-osp-submission.zip` (which contains only `main.tex`, `figures/`, `tables/`, and `README.md`) to Overleaf or Editorial Manager and compile with `pdfLaTeX`.

### Option 2: Local `pdflatex` (MiKTeX / TeX Live)
Run three passes so cross-references, citations, and PDF bookmarks settle cleanly:

```powershell
# Windows (MiKTeX)
cd docs/paper/elsarticle-osp
$pdflatex = "pdflatex"  # resolved from PATH (MiKTeX or TeX Live)
& $pdflatex -interaction=nonstopmode -halt-on-error main.tex
& $pdflatex -interaction=nonstopmode -halt-on-error main.tex
& $pdflatex -interaction=nonstopmode -halt-on-error main.tex
```

```bash
# macOS / Linux (TeX Live)
cd docs/paper/elsarticle-osp
pdflatex -interaction=nonstopmode -halt-on-error main.tex
pdflatex -interaction=nonstopmode -halt-on-error main.tex
pdflatex -interaction=nonstopmode -halt-on-error main.tex
```

### Font & Quality Verification
Verify zero Type 3 bitmap fonts and zero LaTeX warnings/Overfull boxes:

```bash
pdffonts main.pdf
grep -E "Warning|Overfull|Error" main.log
```

## Editing Assets During Peer Review

- **Figures (`figures/fig1-architecture.tex`, `fig2-lifecycle.tex`, `fig3-release.tex`, `fig4-semantics.tex`):** Each file contains a self-contained `\begin{figure}...\end{figure}` environment with native TikZ vector drawing, caption, and `\label`. Edit node text, styles, or captions directly without touching `main.tex`.
- **Tables (`tables/tab3-metadata.tex`, `tab5-positioning.tex`, `tab1-terms.tex`, `tab2-evaluation.tex`, `tab4-fault-matrix.tex`):** Each file contains a self-contained `\begin{table}...\end{table}` using `tabularx` and `booktabs`. Table 1 carries the required software metadata and is placed immediately after the keywords, as the OSP template requires; Table 2 is the qualitative positioning table; Table 3 is the core runtime terms quick-reference table; Table 4 summarizes the ten-run functional check under the full delivery contract; Table 5 is the deterministic fault matrix. Update experiment metrics or metadata rows (such as the Zenodo DOI in `C3`) directly in the corresponding file.
- **Prose and Bibliography (`main.tex`):** The manuscript follows the five mandatory OSP sections — `1. Motivation and Significance`, `2. Software Description` (`2.1` Software Architecture, `2.2` Software Functionalities), `3. Illustrative Examples`, `4. Impact` (`4.1` Verification and Evaluation, `4.2` Reuse and Engineering Impact, `4.3` Threats to Validity and Scope), and `5. Conclusions` — followed by the unnumbered Declarations, generative-AI statement, and numbered bibliography. The workflow-contract and role-binding listings and the bibliography live in `main.tex`, which includes all figures and tables via `\ospinput{figures}{...}` and `\ospinput{tables}{...}`.
- **Elsevier Highlights (`highlights.txt`):** Companion plain-text file for direct upload in Elsevier Editorial Manager (5 bullets, each strictly $\le 85$ characters including spaces); kept outside `scico-osp-submission.zip` so the ZIP remains a clean 11-file LaTeX build archive.
