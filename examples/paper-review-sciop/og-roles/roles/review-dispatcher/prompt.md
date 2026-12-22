{{agent}}

Return one JSON object matching the schema. Set `event` to `READY`, `content` to a short dispatch
acknowledgment, and `data.dispatch` to `parallel-review` with `data.reviewers` containing exactly
`dsh-reviewer` and `codex-reviewer`. Do not include a paper summary or review opinion.
