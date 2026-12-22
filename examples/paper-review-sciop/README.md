# SCIop Paper Review Team

This project reviews the English SCIop manuscript from `paper/experiments-v2` using a read-only
Codex dispatcher, two independent model reviews, and a Codex meta-review. The dispatcher creates
one shared parallel branch scope; both reviewers receive the same full manuscript from the Run
task and neither sees the other's review. The meta-review starts only after both reports arrive
and records agreement and evidence-backed disagreements without averaging scores.

## Review boundaries

- The dispatcher only starts both review branches and returns no assessment of the paper.
- DeepSeek focuses on contribution, system design, claims, evidence, related-work positioning,
  limitations, and internal consistency.
- Codex independently evaluates the paper, with added attention to experimental design, metrics,
  reproducibility, statistical interpretation, and consistency between reported evidence and claims.
- The final Codex meta-review reconciles only supported points, preserves justified disagreement,
  and makes a recommendation with explicit reasons.
- Neither reviewer performs external literature searches or executes code. Citation checks are
  limited to consistency within the supplied manuscript. Reproduction is not claimed.
- Each run is read-only: tools, process execution, and network access are disabled.
- Model-generated scores and recommendations are advisory; an editor makes the publication decision.

## Run

The live run requires Node.js 24.9 or newer, `@deepseek-ai/dsh` 0.2.2-rc.5, and the local Codex
CLI configured with the `gpt-6-luna` model and a working Responses API provider. Install the DSH
CLI with `npm install -g @deepseek-ai/dsh@0.2.2-rc.5`; configure a rotated DeepSeek API key in
the local process environment. Keep credentials and endpoint secrets out of project files and
Run inputs.

From the repository root, run:

```bash
node examples/paper-review-sciop/scripts/run-review.mjs
```

The script sends the anonymized manuscript in `inputs/scico-osp-paper-en.md` as the Run task,
records the source branch commit and original source SHA-256 alongside the anonymized input
SHA-256, and writes per-Run provenance beside OGS evidence under `.ogs/runs/`. Successful Run
results can be inspected with:

```bash
node bin/ogs.mjs vis --ogs-dir examples/paper-review-sciop
```

Open the Run in the visualizer to inspect both independent Role outputs, the final meta-review,
timeline, and evidence. The captured manuscript and successful review artifacts stay with this
project for later inspection.

## Input provenance

- Source: `paper/experiments-v2:docs/paper/scico-osp-paper-en.md`
- Frozen source commit and digest: `.ogs/review-source.json`
- Local review input: `inputs/scico-osp-paper-en.md` (author, contact, ORCID, and project owner URLs redacted for blind review)
