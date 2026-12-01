# elsarticle build

`main.tex` is generated from `../ogs-submission-paper-en.md` (single source of truth).

```bash
python3 build_elsarticle.py          # regenerate main.tex
python3 build_elsarticle.py --pdf    # + pdflatex x3 -> main.pdf
```

Requirements: pandoc >= 3, pdflatex, `elsarticle.cls` (CTAN `elsarticle`; for a user-level install run
`latex elsarticle.ins` and copy `elsarticle.cls` + `*.bst` into `~/Library/texmf/...` or `$TEXMFHOME`).

`figs/fig*.mmd` are the Mermaid sources of the two figures; `figs/fig*.pdf` are their renderings
(`mmdc -p puppeteer.json -i figs/fig1.mmd -o figs/fig1.pdf`). Re-render only if the diagrams change.

Citations `[n]` in the Markdown become `\cite{bN}`; the reference list becomes `thebibliography` with the
same numbering. Change `JOURNAL` in the script for another Elsevier journal.
