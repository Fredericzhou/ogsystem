# Incomplete Hy4 quota runs

`hy4flash-free` exhausted its daily quota at 2026-12-06 14:15 UTC+8. The quota
resets at 2026-12-07 12:15 UTC+8.

This directory preserves runs that must not be used in the paper:

- `hy4-seed2.json` / `hy4-seed2.log`: C0 seed 2. Several role calls failed with
  HTTP 429 quota errors, so the arm is not a valid C0 observation.

Completed and usable free-tier data:

- `benchmarks/results/hy4-codebuddy/seed-1.json` (20/20 units)
- `benchmarks/results/hy4-codebuddy/seed-2.json` (20/20 units)
- `benchmarks/results/gate-ablation/hy4-seed1.json` (5/5 units)

Still to run after the quota resets:

- C0 seed 2 (5 units)
- Mixed pilot C-Hy4 and C-Mixed, plus C-ACP seed 2 if not reused
- Final mixed replay/summary

The six main-study Codex seed reports remain in `benchmarks/results/v3-seed*.json`
as historical evidence only; they are not part of the open-model experiment.
