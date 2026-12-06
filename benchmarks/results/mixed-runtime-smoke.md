# Mixed-runtime functional smoke

This directory records one mixed-harness smoke unit:

- Task: `task-01-ledger-engine`
- Arm: `C`
- Seed: `1`
- Role `core_dev`: DeepSeek Harness ACP, `deepseek-v4-flash`
- Role `report_dev`: CodeBuddy ACP, `hy4flash-free`
- CodeBuddy permission mode: `auto`

The recorded unit published, passed its post-snapshot tests, recorded 4/4 audit dimensions, and attributed both backends.

Command:

```bash
OGS_CODEBUDDY_PERMISSION_MODE=auto \
node benchmarks/run-live-pilot.mjs \
  --mixed \
  --task=task-01-ledger-engine \
  --arm=C \
  --seed=1 \
  --condition-id=C-Mixed-smoke \
  --planner-backend=dsh \
  --worker-backend=codebuddy \
  --dsh-model=deepseek-v4-flash \
  --codebuddy-model=hy4flash-free \
  --python .venv-live-pilot/Scripts/python.exe \
  --out benchmarks/results/mixed-runtime-smoke.json \
  --artifact-dir benchmarks/results/mixed-runtime-smoke-artifacts
```

Result:

| Task | Merge | Release | Hidden pass | Audit | Role attribution |
| :-- | :--: | :--: | :--: | :--: | :--: |
| task-01-ledger-engine | merged | published | yes | 4/4 | yes |

This is one functional smoke of heterogeneous execution, not a mixed-harness benchmark, reliability estimate, or model comparison.
