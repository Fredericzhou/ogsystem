#!/usr/bin/env node

/**
 * Summarize the C0 gate-ablation runs.
 *
 * C0 is a live arm that keeps worktree isolation, commits, merge handling,
 * and reconciliation from C, but omits the runtime publication gate. It must not be
 * confused with the post-hoc conflict-only re-score of B2.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    input: { type: "string", default: "benchmarks/results/gate-ablation" },
    out: { type: "string", default: "benchmarks/results/gate-ablation-summary.json" },
    markdown: { type: "string", default: "benchmarks/results/gate-ablation-summary.md" }
  }
});

const root = resolve(".");
const input = resolve(values.input);
const files = [
  "deepseek-seed1.json",
  "deepseek-seed2.json",
  "codex-seed1.json",
  "codex-seed2.json"
];
const expectedTasks = [
  "task-01-ledger-engine",
  "task-02-config-merger",
  "task-03-task-scheduler",
  "task-04-review-rework-loop",
  "task-05-cross-module-contract"
];

const reports = [];
for (const file of files) {
  const path = resolve(input, file);
  if (!existsSync(path)) throw new Error(`Missing C0 report: ${path}`);
  const report = JSON.parse(await readFile(path, "utf8"));
  if (report.protocolVersion !== "v3-no-oracle-leakage") throw new Error(`${file}: unexpected protocolVersion`);
  if (!Array.isArray(report.results) || report.results.length !== expectedTasks.length) {
    throw new Error(`${file}: expected ${expectedTasks.length} C0 results`);
  }
  if (!Array.isArray(report.arms) || report.arms.length !== 1 || report.arms[0] !== "C0") {
    throw new Error(`${file}: report must contain only arm C0`);
  }
  const taskIds = report.results.map((row) => row.taskId).sort();
  if (JSON.stringify(taskIds) !== JSON.stringify([...expectedTasks].sort())) throw new Error(`${file}: unexpected task set`);
  for (const row of report.results) {
    if (row.armId !== "C0") throw new Error(`${file}: non-C0 result`);
    if (row.releaseStatus !== "not_gated") throw new Error(`${file}/${row.taskId}: C0 must be not_gated`);
    if (!row.artifactPath || !existsSync(resolve(root, row.artifactPath))) {
      throw new Error(`${file}/${row.taskId}: missing artifact ${row.artifactPath}`);
    }
    const hidden = row.hiddenTestResult;
    if (!hidden || typeof hidden.rawPass !== "boolean" || hidden.totalTests <= 0) {
      throw new Error(`${file}/${row.taskId}: hidden-test result is missing or empty`);
    }
  }
  reports.push({ file, report });
}

const count = (rows, predicate) => rows.filter(predicate).length;
const aggregate = (rows) => ({
  runs: rows.length,
  rawPass: count(rows, (row) => row.rawPass),
  claimedComplete: count(rows, (row) => row.claimedComplete),
  fcr: count(rows, (row) => row.fcr),
  verifiedDelivery: count(rows, (row) => row.verifiedDelivery),
  mergeConflicts: count(rows, (row) => row.mergeStatus === "conflict"),
  failClosedOnError: count(rows, (row) => row.failClosedOnError),
  hiddenPassedTests: rows.reduce((n, row) => n + Number(row.hiddenTestResult?.passedTests ?? 0), 0),
  hiddenTotalTests: rows.reduce((n, row) => n + Number(row.hiddenTestResult?.totalTests ?? 0), 0),
  roleInvocations: rows.reduce((n, row) => n + Number(row.llmCalls ?? 0), 0)
});

const byCondition = {};
const allRows = [];
for (const { file, report } of reports) {
  const condition = report.backend === "dsh" ? "deepseek" : "codex";
  const rows = report.results.map((row) => ({ ...row, backend: condition, seed: report.seed, source: file }));
  byCondition[condition] ??= [];
  byCondition[condition].push(...rows);
  allRows.push(...rows);
}

const output = {
  protocol: "v3-no-oracle-leakage",
  arm: "C0",
  definition: "C0 retains C's worktree isolation, commit, merge, and reconciliation path but omits the runtime publication gate; visible tests are recorded but do not control process-exit completion.",
  interpretation: "The matched task and seed design estimates the incremental effect of the runtime publication gate under the shared coordination path; it does not establish that every difference is caused by the gate or test semantic correctness.",
  sourceFiles: files,
  conditions: Object.fromEntries(Object.entries(byCondition).map(([name, rows]) => [name, aggregate(rows)])),
  combined: aggregate(allRows),
  rows: allRows.map((row) => ({
    backend: row.backend, seed: row.seed, taskId: row.taskId,
    claimedComplete: row.claimedComplete, rawPass: row.rawPass, fcr: row.fcr,
    verifiedDelivery: row.verifiedDelivery, mergeStatus: row.mergeStatus,
    failClosedOnError: row.failClosedOnError, hiddenTestResult: row.hiddenTestResult
  }))
};

const ratio = (n, d) => `${n}/${d}`;
const lines = [
  "# C0 Runtime-Gate Ablation Summary",
  "",
  "C0 is a live arm, not a post-hoc re-scoring. It keeps C's isolation, commit, merge, and reconciliation path but omits the runtime publication gate. Visible tests are recorded but do not control completion, which is based on successful role-process exit. Hidden tests are run after snapshots are saved.",
  "",
  "| Condition | Runs | RawPass | Claimed | FCR | VerifiedDelivery | Merge conflicts | Hidden tests | Role calls |",
  "| :-- | --: | --: | --: | --: | --: | --: | --: | --: |",
  ...Object.entries(output.conditions).map(([name, row]) => `| ${name === "deepseek" ? "DeepSeek ACP" : "Codex CLI"} | ${row.runs} | ${ratio(row.rawPass, row.runs)} | ${ratio(row.claimedComplete, row.runs)} | ${ratio(row.fcr, row.runs)} | ${ratio(row.verifiedDelivery, row.runs)} | ${row.mergeConflicts}/${row.runs} | ${row.hiddenPassedTests}/${row.hiddenTotalTests} | ${row.roleInvocations} |`),
  `| Combined | ${output.combined.runs} | ${ratio(output.combined.rawPass, output.combined.runs)} | ${ratio(output.combined.claimedComplete, output.combined.runs)} | ${ratio(output.combined.fcr, output.combined.runs)} | ${ratio(output.combined.verifiedDelivery, output.combined.runs)} | ${output.combined.mergeConflicts}/${output.combined.runs} | ${output.combined.hiddenPassedTests}/${output.combined.hiddenTotalTests} | ${output.combined.roleInvocations} |`,
  "",
  "The C0 comparison is interpreted together with Arm C and is reported as an ablation of the runtime publication gate. It does not replace the primary C result or the post-hoc conflict-only re-score of B2.",
  ""
];

await mkdir(dirname(resolve(values.out)), { recursive: true });
await writeFile(resolve(values.out), `${JSON.stringify(output, null, 2)}\n`);
await writeFile(resolve(values.markdown), lines.join("\n"));
console.log(lines.join("\n"));
