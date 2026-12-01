#!/usr/bin/env python3
"""Convert docs/paper/ogs-submission-paper-en.md into an Elsevier `elsarticle` LaTeX source.

Single source of truth stays the Markdown manuscript; this script is re-runnable.

  python3 docs/paper/elsarticle/build_elsarticle.py          # generate main.tex
  python3 docs/paper/elsarticle/build_elsarticle.py --pdf    # also run pdflatex x3

Requirements: pandoc >= 3, a TeX distribution with elsarticle.cls (CTAN `elsarticle`),
and, only when the two Mermaid figures change, `@mermaid-js/mermaid-cli` (`mmdc`) to
re-render `figs/fig1.pdf` and `figs/fig2.pdf` from `figs/fig*.mmd`.

Citations: the manuscript uses numeric `[n]` / `[n, m]` / `[a–b]` markers that match the
numbered reference list. They are turned into \\cite{bN} and the list into a thebibliography
whose \\bibitem keys are bN, so numbering is identical to the Markdown source.
"""
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
_arg = next((a.split("=",1)[1] for a in sys.argv if a.startswith("--src=")), None)
SRC = (HERE.parent / _arg) if _arg else (HERE.parent / "ogs-submission-paper-en.md")
OUT = HERE / ("main-osp.tex" if _arg else "main.tex")
JOURNAL = "Science of Computer Programming"

# (placeholder index, file stem, caption, label, includegraphics options)
FIGURES = [
    (
        1,
        "fig1",
        "Four-layer governance architecture: Business, Technical Binding, Execution, and Evidence.",
        "fig:layers",
        "width=0.90\\linewidth,height=0.80\\textheight,keepaspectratio",
    ),
    (
        2,
        "fig2",
        "Release state machine: from candidate Join output to a verified, immutable Release.",
        "fig:release",
        "width=0.55\\linewidth,height=0.75\\textheight,keepaspectratio",
    ),
]


def pandoc(text: str, to: str = "latex", extra=()):
    cmd = [
        "pandoc",
        "-f",
        "markdown+raw_tex+tex_math_dollars+pipe_tables-smart",
        "-t",
        to,
        "--wrap=none",
        "--top-level-division=section",
        "--shift-heading-level-by=-1",
        *extra,
    ]
    return subprocess.run(cmd, input=text, text=True, capture_output=True, check=True).stdout


def section(md: str, start: str, end: str | None):
    i = md.index(start)
    j = md.index(end, i + len(start)) if end else len(md)
    return md[i:j]


def expand_cites(text: str, max_ref: int):
    log = []

    def repl(m):
        raw = m.group(1)
        nums = []
        for part in re.split(r"\s*,\s*", raw):
            rng = re.fullmatch(r"(\d+)\s*[–-]\s*(\d+)", part)
            if rng:
                nums.extend(range(int(rng.group(1)), int(rng.group(2)) + 1))
            else:
                nums.append(int(part))
        if not all(1 <= n <= max_ref for n in nums):
            return m.group(0)
        log.append(m.group(0))
        return "\\cite{" + ",".join(f"b{n}" for n in nums) + "}"

    pat = re.compile(r"(?<![\]\w])\[(\d+(?:\s*(?:,|–|-)\s*\d+)*)\](?!\()")
    return pat.sub(repl, text), log


def _cell_plain_len(cell: str) -> int:
    s = re.sub(r"`|\*\*|\*|\\cite\{[^}]*\}", "", cell).strip()
    return len(s)


def _cell_max_token(cell: str) -> int:
    s = re.sub(r"`|\*\*|\*", "", cell).strip()
    tokens = re.split(r"[\s/_:=-]+", s)
    return max((len(t) for t in tokens if t), default=4)


def _render_compact_table_tex(rows: list[list[str]]) -> str:
    """Render wide compact tables (>= 7 cols, <= 12 rows) as a resized booktabs tabular
    so multi-column numeric tables fit \\linewidth cleanly with zero header overlap."""
    ncol = len(rows[0])
    align = "l" + "r" * (ncol - 1)

    def fmt_header(cell: str) -> str:
        # Stack multi-word headers cleanly into two lines where helpful
        words = cell.split()
        if len(words) >= 2:
            mid = len(words) // 2
            top = pandoc(" ".join(words[:mid])).strip()
            bot = pandoc(" ".join(words[mid:])).strip()
            return f"\\shortstack[c]{{{top}\\\\{bot}}}"
        return pandoc(cell).strip()

    header = " & ".join(fmt_header(c) for c in rows[0]) + " \\\\"
    body_lines = []
    for r in rows[1:]:
        cells = [pandoc(c).strip() for c in r]
        body_lines.append(" & ".join(cells) + " \\\\")
    body = "\n".join(body_lines)
    return (
        "\n\n\\begin{center}\n"
        "\\scriptsize\n"
        "\\setlength{\\tabcolsep}{4pt}\n"
        "\\resizebox{\\linewidth}{!}{%\n"
        f"\\begin{{tabular}}{{@{{}}{align}@{{}}}}\n"
        "\\toprule\n"
        f"{header}\n"
        "\\midrule\n"
        f"{body}\n"
        "\\bottomrule\n"
        "\\end{tabular}%\n"
        "}\n"
        "\\end{center}\n\n"
    )


def preprocess_tables(text: str) -> tuple[str, dict[str, str]]:
    """Preprocess Markdown pipe tables:
    - Wide compact tables (>= 7 columns, <= 12 data rows) become resized booktabs tables.
    - Prose tables get proportional separator widths with a safe minimum column width
      so short columns like `Outcome` or `Scenario ID` never collide with adjacent columns.
    """
    lines = text.split("\n")
    out, i = [], 0
    compact_tables: dict[str, str] = {}
    t_idx = 0
    while i < len(lines):
        if (
            lines[i].startswith("|")
            and i + 1 < len(lines)
            and re.fullmatch(r"\|(\s*:?-+:?\s*\|)+", lines[i + 1])
        ):
            j = i
            while j < len(lines) and lines[j].startswith("|"):
                j += 1
            rows = [
                [c.strip() for c in l.strip().strip("|").split("|")]
                for k, l in enumerate(lines[i:j])
                if k != 1
            ]
            ncol = len(rows[0])
            if ncol >= 7 and len(rows) <= 13:
                t_idx += 1
                key = f"COMPACTTABLEPLACEHOLDER{t_idx}"
                compact_tables[key] = _render_compact_table_tex(rows)
                out.extend(["", key, ""])
            else:
                weights = []
                for c in range(ncol):
                    col_vals = [r[c] for r in rows if c < len(r)]
                    avg_len = sum(_cell_plain_len(v) for v in col_vals) / max(1, len(col_vals))
                    max_tok = max((_cell_max_token(v) for v in col_vals), default=8)
                    hdr_min = max(10, min(20, max_tok + 4))
                    w = max(hdr_min, min(55, avg_len))
                    weights.append(w)
                total = sum(weights)
                shares = []
                for c, w in enumerate(weights):
                    col_vals = [r[c] for r in rows if c < len(r)]
                    has_code = any("`" in v for v in col_vals)
                    max_tok = max((_cell_max_token(v) for v in col_vals), default=6)
                    min_share = 15 if (ncol <= 5 and has_code and max_tok >= 10) else (10 if ncol <= 6 else 7)
                    shares.append(max(min_share, round(100 * w / total)))
                seps = ["-" * s for s in shares]
                out.extend([lines[i], "|" + "|".join(seps) + "|"] + lines[i + 2 : j])
            i = j
        else:
            out.append(lines[i])
            i += 1
    return "\n".join(out), compact_tables


def breakable_code(tex: str) -> str:
    """Allow line breaks inside \\texttt{...} at path/identifier/hyphen separators
    so long identifiers never overflow table columns or page margins."""
    def fix(m):
        inner = m.group(1)
        inner = re.sub(
            r"(/|\\_|-|\.(?=[A-Za-z])|:(?=[A-Za-z])|=|\|)",
            lambda x: x.group(1) + "\\allowbreak{}",
            inner,
        )
        inner = re.sub(r"(?<=[a-z])(?=[A-Z])", lambda _: "\\allowbreak{}", inner)
        return "\\texttt{" + inner + "}"

    return re.sub(r"\\texttt\{((?:[^{}]|\{[^{}]*\})*)\}", fix, tex)


def main():
    md = SRC.read_text(encoding="utf-8")

    title = re.match(r"# (.+)", md).group(1).strip()
    head = section(md, "# ", "## Abstract")

    def field(name):
        m = re.search(rf"\*\*{name}:\*\*\s*(.+)", head)
        return m.group(1).strip() if m else ""

    author, affiliation = field("Author"), field("Affiliation")
    orcid = re.search(r"\((https://orcid\.org/[0-9X-]+)\)", field("ORCID")).group(1)
    email = field("Corresponding author")

    abstract_kw = section(md, "## Abstract", "## 1. Introduction")
    abstract = abstract_kw.split("**Keywords:**")[0].replace("## Abstract", "").strip()
    keywords = [k.strip() for k in abstract_kw.split("**Keywords:**")[1].split(";") if k.strip()]

    body = section(md, "## 1. Introduction", "## References")
    refs_md = section(md, "## References", "## Software Artifact")
    tail = md[md.index("## Software Artifact") :]

    # references -> bibitems
    entries = re.findall(r"^(\d+)\.\s+(.*)$", refs_md, re.M)
    n_refs = len(entries)
    assert [int(n) for n, _ in entries] == list(range(1, n_refs + 1)), "reference numbering is not contiguous"
    tex_entries = pandoc("\n\n".join(t for _, t in entries)).strip().split("\n\n")
    assert len(tex_entries) == n_refs, (len(tex_entries), n_refs)
    bib = (
        "\\begin{thebibliography}{%d}\n" % n_refs
        + "\n".join(f"\\bibitem{{b{i}}}\n{t.strip()}\n" for i, t in enumerate(tex_entries, 1))
        + "\\end{thebibliography}\n"
    )

    # body prep
    body = re.sub(r"^(#{2,4}) \d+(?:\.\d+)*\.?\s+", r"\1 ", body, flags=re.M)
    counter = iter(range(1, 100))
    body = re.sub(r"```mermaid\n.*?```", lambda m: f"\n\nFIGUREPLACEHOLDER{next(counter)}\n\n", body, flags=re.S)
    tail = re.sub(r"^## (.+)$", r"## \1 {-}", tail, flags=re.M)
    body, log1 = expand_cites(body, n_refs)
    tail, log2 = expand_cites(tail, n_refs)

    body_pre, body_compact = preprocess_tables(body)
    tail_pre, tail_compact = preprocess_tables(tail)
    body_tex = breakable_code(pandoc(body_pre))
    tail_tex = breakable_code(pandoc(tail_pre))

    for key, tbl_tex in body_compact.items():
        body_tex = body_tex.replace(key, tbl_tex)
    for key, tbl_tex in tail_compact.items():
        tail_tex = tail_tex.replace(key, tbl_tex)

    for idx, stem, cap, label, opts in FIGURES:
        fig = (
            "\\begin{figure}[htbp]\n\\centering\n"
            f"\\includegraphics[{opts}]{{figs/{stem}.pdf}}\n"
            f"\\caption{{{cap}}}\n\\label{{{label}}}\n\\end{{figure}}"
        )
        body_tex = re.sub(rf"FIGUREPLACEHOLDER{idx}", lambda _: fig, body_tex)
    assert "FIGUREPLACEHOLDER" not in body_tex

    abstract_tex = breakable_code(pandoc(abstract).strip())
    kw_tex = " \\sep ".join(pandoc(k).strip() for k in keywords)

    doc = r"""\documentclass[preprint,12pt]{elsarticle}
% Generated by build_elsarticle.py from ogs-submission-paper-en.md -- edit the Markdown, not this file.
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{longtable,booktabs,array,calc}
\usepackage{xcolor}
\usepackage{etoolbox}
\AtBeginEnvironment{longtable}{\footnotesize\setlength{\tabcolsep}{4pt}}
\usepackage[hyphens]{url}
\Urlmuskip=0mu plus 2mu\relax
\usepackage[hidelinks,pdfauthor={@@author@@},pdftitle={@@title@@}]{hyperref}
\pdfstringdefDisableCommands{\def\corref#1{}\def\cnotenum#1{}}
\DeclareUnicodeCharacter{2286}{\ensuremath{\subseteq}}
\DeclareUnicodeCharacter{2192}{\ensuremath{\rightarrow}}
\DeclareUnicodeCharacter{00D7}{\ensuremath{\times}}
\newcounter{none}
\providecommand{\tightlist}{\setlength{\itemsep}{0pt}\setlength{\parskip}{0pt}}
\providecommand{\pandocbounded}[1]{#1}
\setlength{\emergencystretch}{3em}
\sloppy
\setcounter{secnumdepth}{3}
\journal{@@journal@@}

\begin{document}
\begin{frontmatter}
\title{@@title@@}
\author[a]{@@author@@\corref{cor1}}
\ead{@@email@@}
\cortext[cor1]{Corresponding author. ORCID: \url{@@orcid@@}}
\address[a]{@@affiliation@@}

\begin{abstract}
@@abstract@@
\end{abstract}

\begin{keyword}
@@keywords@@
\end{keyword}
\end{frontmatter}

@@body@@

@@tail@@

@@bib@@
\end{document}
"""
    subs = dict(
        journal=JOURNAL,
        title=title,
        author=author,
        email=email,
        orcid=orcid,
        affiliation=affiliation,
        abstract=abstract_tex,
        keywords=kw_tex,
        body=body_tex,
        tail=tail_tex,
        bib=bib,
    )
    for k, v in subs.items():
        doc = doc.replace("@@" + k + "@@", v)
    OUT.write_text(doc, encoding="utf-8")
    print(
        f"wrote {OUT.relative_to(HERE.parent.parent.parent)}: {n_refs} bibitems, "
        f"{len(log1) + len(log2)} citation markers converted"
    )

    if "--pdf" in sys.argv:
        for _ in range(3):
            r = subprocess.run(
                ["pdflatex", "-interaction=nonstopmode", "-halt-on-error", OUT.name],
                cwd=HERE,
                capture_output=True,
                text=True,
            )
            if r.returncode:
                print(r.stdout[-3000:])
                sys.exit(r.returncode)
        print("built", HERE / "main.pdf")


if __name__ == "__main__":
    main()
