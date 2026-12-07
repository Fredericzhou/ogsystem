# SCICO OSP `elsarticle` LaTeX Submission Package

This directory contains the standalone Elsevier `elsarticle` LaTeX submission package for the **Original Software Publication (OSP)** manuscript submitted to *Science of Computer Programming* (`\documentclass[final,3p,times]{elsarticle}`, `\journal{Science of Computer Programming}`), maintained as the current and only submission line.

All figures are native vector TikZ sources and all monospace fonts use Latin Modern Typewriter (`\renewcommand{\ttdefault}{lmtt}`), guaranteeing 100% embedded Type 1 vector fonts (zero Type 3 bitmap fonts) and zero external image dependencies.

## Modular Directory Layout

```text
docs/paper/elsarticle-osp/
├── main.tex                      # Main elsarticle manuscript (frontmatter, prose, listing, bibliography)
├── figures/
│   ├── fig1-architecture.tex     # Fig. 1: Four-layer software architecture (native TikZ)
│   ├── fig3-release.tex          # Fig. 2: Four-stage Release state machine (native TikZ)
│   └── fig4-semantics.tex        # Fig. 3: EFSM join and bounded-rework structures (native TikZ)
├── tables/
│   ├── tab2-evaluation.tex       # Table 1: Ten-unit full-contract functional smoke test
│   ├── tab4-fault-matrix.tex     # Table 2: Deterministic gate-fault matrix
│   └── tab3-metadata.tex         # Table 3: Required Software Metadata (C1–C9)
├── README.md                     # This build and revision guide
├── SUBMISSION-GUIDE.md           # Step-by-step Elsevier Editorial Manager upload & policy checklist
├── highlights.txt                # Elsevier Editorial Manager companion highlights (5 bullets, <=85 chars)
├── companions/                   # Separate EM administrative & supplementary files (kept outside submission zip)
│   ├── cover-letter.{tex,pdf,txt}
│   ├── declaration-of-competing-interests.{tex,pdf,txt}
│   ├── credit-author-statement.txt
│   └── supplementary-formal-model-and-proofs.{tex,pdf}
├── main.pdf                      # Compiled publication-ready PDF
└── scico-osp-submission.zip      # Clean LaTeX submission archive (main.tex, figures/, tables/, README.md)
```

## Building the PDF

The reproducibility capsule under `dist/` is a generated upload artifact and is intentionally ignored by Git. Build it from the frozen source tag with the exporter command in `SUBMISSION-GUIDE.md`, verify it, and deposit that exact ZIP in a preservation service before entering its DOI in C3.

### Option 1: Overleaf / Elsevier Editorial Manager
Upload `scico-osp-submission.zip` (which contains only `main.tex`, `figures/`, `tables/`, and `README.md`) to Overleaf or Editorial Manager and compile with `pdfLaTeX`.

### Option 2: Local `pdflatex` (MiKTeX / TeX Live)
Run three passes so cross-references, citations, and PDF bookmarks settle cleanly:

```powershell
# Windows (MiKTeX)
cd docs/paper/elsarticle-osp
$pdflatex = "C:\Users\Airlia Loh\AppData\Local\Programs\MiKTeX\miktex\bin\x64\pdflatex.exe"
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

- **Figures (`figures/fig1-architecture.tex`, `fig3-release.tex`, `fig4-semantics.tex`):** Each file contains a self-contained `\begin{figure}...\end{figure}` environment with native TikZ vector drawing, caption, and `\label`. Edit node text, styles, or captions directly without touching `main.tex`. The transaction-lifecycle diagram remains available as `figures/fig2-lifecycle.tex` for provenance; it is intentionally not part of the OSP manuscript or submission archive.
- **Tables (`tables/tab2-evaluation.tex`, `tab4-fault-matrix.tex`, `tab3-metadata.tex`):** Each file contains a self-contained `\begin{table}...\end{table}` using `tabularx` and `booktabs`. Table 1 summarizes the ten-unit full-contract smoke test; Table 2 is the deterministic fault matrix; Table 3 carries the required software metadata. Update experiment metrics or metadata rows (such as the Zenodo DOI in `C3`) directly in the corresponding file.
- **Prose and Bibliography (`main.tex`):** Workflow prose, the compact quick-start examples, and the bibliography live in `main.tex`, which includes all figures and tables via `\ospinput{figures}{...}` and `\ospinput{tables}{...}`.
- **Elsevier Highlights (`highlights.txt`):** Companion plain-text file for direct upload in Elsevier Editorial Manager (5 bullets, each strictly $\le 85$ characters including spaces); kept outside `scico-osp-submission.zip` so the ZIP remains a clean 8-file LaTeX build archive.
