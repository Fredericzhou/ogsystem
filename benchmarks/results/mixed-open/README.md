# Mixed pilot with open models — partial

The mixed pilot was stopped when `hy4flash-free` exhausted its quota.

Usable now:

- `c-acp-s1.json`: C-ACP seed 1 (DeepSeek Harness ACP), complete 5/5 units.

Pending after quota reset:

- C-ACP seed 2
- C-Hy4 seeds 1-2
- C-Mixed seeds 1-2

Resume with:

```bash
node benchmarks/run-mixed-harness.mjs \
  --python .venv-live-pilot/Scripts/python.exe \
  --out benchmarks/results/mixed-open \
  --resume
```

The resume check reuses `c-acp-s1.json` only when its condition, seed, protocol,
tasks, backends, and model ids still match `benchmarks/mixed-harness/config.json`.
