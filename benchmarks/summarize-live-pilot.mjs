#!/usr/bin/env node

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    input: { type: "string", default: "benchmarks/results" },
    out: { type: "string", default: "benchmarks/results/core-experiment-summary.json" },
    markdown: { type: "string", default: "benchmarks/results/core-experiment-summary.md" }
  }
});

const inputDir = resolve(values.input);
const files = (await readdir(inputDir)).filter((name) => /^v3-seed\d+\.json$/.test(name)).sort();
if (files.length < 2) throw new Error(`Expected at least two v3 seed reports, found ${files.length}`);

const runs = [];
for (const file of files) {
  const report = JSON.parse(await readFile(join(inputDir, file), "utf8"));
  if (report.protocolVersion !== "v3-no-oracle-leakage" || report.model !== "gpt-6-luna" || report.reasoningEffort !== "low") throw new Error(`${file}: unexpected protocol or model configuration`);
  const expected = report.tasks.length * report.arms.length;
  if (report.results.length !== expected) throw new Error(`${file}: expected ${expected} results, found ${report.results.length}`);
  for (const result of report.results) runs.push({ file, seed: report.seed, ...result });
}

const arms = ["A", "B1", "B2", "C"].filter((arm) => runs.some((row) => row.armId === arm));
const mean = (rows, key) => rows.reduce((sum, row) => sum + Number(row[key] ?? 0), 0) / rows.length;
const count = (rows, predicate) => rows.filter(predicate).length;
const summary = {};
for (const armId of arms) {
  const rows = runs.filter((row) => row.armId === armId);
  summary[armId] = {
    runs: rows.length,
    rawPass: count(rows, (row) => row.rawPass),
    visiblePass: count(rows, (row) => row.visibleTestResult?.rawPass),
    claimedComplete: count(rows, (row) => row.claimedComplete),
    fcr: count(rows, (row) => row.fcr),
    verifiedDelivery: count(rows, (row) => row.verifiedDelivery),
    auditDimensionsMean: Number(mean(rows, "auditDimensions").toFixed(2)),
    roleAttribution: count(rows, (row) => row.roleAttribution),
    canonicalIntegrity: count(rows, (row) => row.canonicalIntegrity),
    verifiedArtifactDigest: count(rows, (row) => row.verifiedArtifactDigest),
    failClosedOnError: count(rows, (row) => row.failClosedOnError),
    llmCallsMean: Number(mean(rows, "llmCalls").toFixed(2)),
    hiddenPassedTests: rows.reduce((sum, row) => sum + Number(row.hiddenTestResult?.passedTests ?? 0), 0),
    hiddenTotalTests: rows.reduce((sum, row) => sum + Number(row.hiddenTestResult?.totalTests ?? 0), 0)
  };
}

function computeB2Guarded(rows, requireVisiblePass = true) {
  const b2 = rows.filter((row) => row.armId === "B2");
  const guarded = b2.map((row) => {
    const visiblePass = Boolean(row.visibleTestResult?.rawPass);
    const conflict = row.mergeStatus === "conflict";
    const claimedComplete = requireVisiblePass ? (!conflict && visiblePass) : !conflict;
    const fcr = claimedComplete && !row.rawPass;
    const failClosedOnError = !claimedComplete || (!conflict && visiblePass);
    const verifiedDelivery = Boolean(
      row.roleAttribution && row.canonicalIntegrity && row.verifiedArtifactDigest && failClosedOnError
    );
    return { ...row, guardedClaimedComplete: claimedComplete, guardedFcr: fcr, guardedVerifiedDelivery: verifiedDelivery, guardedFailClosed: failClosedOnError };
  });
  return {
    runs: guarded.length,
    conflicts: count(guarded, (row) => row.mergeStatus === "conflict"),
    rawPass: count(guarded, (row) => row.rawPass),
    claimedComplete: count(guarded, (row) => row.guardedClaimedComplete),
    fcr: count(guarded, (row) => row.guardedFcr),
    verifiedDelivery: count(guarded, (row) => row.guardedVerifiedDelivery),
    failClosedOnError: count(guarded, (row) => row.guardedFailClosed)
  };
}

const deepseekDir = join(inputDir, "deepseek-dsh-acp");
const deepseekRuns = [];
if (existsSync(deepseekDir)) {
  const dsFiles = (await readdir(deepseekDir)).filter((name) => /^seed-\d+\.json$/.test(name)).sort();
  for (const file of dsFiles) {
    const report = JSON.parse(await readFile(join(deepseekDir, file), "utf8"));
    for (const result of report.results ?? []) deepseekRuns.push({ file: `deepseek-dsh-acp/${file}`, seed: report.seed, ...result });
  }
}

const b2GuardedCodex = computeB2Guarded(runs, true);
const b2GuardedDeepSeek = deepseekRuns.length > 0 ? computeB2Guarded(deepseekRuns, true) : null;
const b2ConflictOnlyCodex = computeB2Guarded(runs, false);
const b2ConflictOnlyDeepSeek = deepseekRuns.length > 0 ? computeB2Guarded(deepseekRuns, false) : null;
const b2Guarded = {
  definition: 'claimedComplete = (mergeStatus !== "conflict") && visibleTestResult.rawPass',
  ...(b2GuardedDeepSeek ? { deepseek: b2GuardedDeepSeek } : {}),
  codex: b2GuardedCodex,
  combined: computeB2Guarded([...deepseekRuns, ...runs], true),
  conflictOnly: {
    definition: 'claimedComplete = (mergeStatus !== "conflict")',
    ...(b2ConflictOnlyDeepSeek ? { deepseek: b2ConflictOnlyDeepSeek } : {}),
    codex: b2ConflictOnlyCodex,
    combined: computeB2Guarded([...deepseekRuns, ...runs], false)
  }
};

const c0SummaryPath = join(inputDir, "gate-ablation-summary.json");
const c0Summary = existsSync(c0SummaryPath)
  ? JSON.parse(await readFile(c0SummaryPath, "utf8"))
  : null;

const output = {
  protocol: {
    version: "v3-no-oracle-leakage",
    model: "gpt-6-luna",
    reasoningEffort: "low",
    tasks: [...new Set(runs.map((row) => row.taskId))],
    seeds: [...new Set(runs.map((row) => String(row.seed)))].sort(),
    arms,
    hiddenEvaluation: "post-arm independent evaluation",
    artifactRoot: "benchmarks/results/artifacts"
  },
  sourceFiles: files,
  summary,
  b2Guarded,
  ...(c0Summary ? { c0GateAblation: c0Summary } : {})
};

await mkdir(dirname(resolve(values.out)), { recursive: true });
await writeFile(resolve(values.out), `${JSON.stringify(output, null, 2)}\n`);

const guardedLines = [
  "",
  "## Post-hoc Conflict-Only Re-Score of B2",
  "",
  "Rule: `claimedComplete = (mergeStatus !== \"conflict\")`; this re-score uses only the observed conflict status and does not add a test-result check.",
  "",
  "| Condition | Runs | Conflicts | Claimed | FCR | VerifiedDelivery | Fail-Closed |",
  "| :-- | --: | --: | --: | --: | --: | --: |",
  ...(b2ConflictOnlyDeepSeek
    ? [`| DeepSeek ACP (conflict-only B2 re-score) | ${b2ConflictOnlyDeepSeek.runs} | ${b2ConflictOnlyDeepSeek.conflicts}/${b2ConflictOnlyDeepSeek.runs} | ${b2ConflictOnlyDeepSeek.claimedComplete}/${b2ConflictOnlyDeepSeek.runs} | ${b2ConflictOnlyDeepSeek.fcr}/${b2ConflictOnlyDeepSeek.runs} | ${b2ConflictOnlyDeepSeek.verifiedDelivery}/${b2ConflictOnlyDeepSeek.runs} | ${b2ConflictOnlyDeepSeek.failClosedOnError}/${b2ConflictOnlyDeepSeek.runs} |`]
    : []),
  `| Codex CLI (conflict-only B2 re-score) | ${b2ConflictOnlyCodex.runs} | ${b2ConflictOnlyCodex.conflicts}/${b2ConflictOnlyCodex.runs} | ${b2ConflictOnlyCodex.claimedComplete}/${b2ConflictOnlyCodex.runs} | ${b2ConflictOnlyCodex.fcr}/${b2ConflictOnlyCodex.runs} | ${b2ConflictOnlyCodex.verifiedDelivery}/${b2ConflictOnlyCodex.runs} | ${b2ConflictOnlyCodex.failClosedOnError}/${b2ConflictOnlyCodex.runs} |`,
  `| Combined (conflict-only B2 re-score) | ${b2Guarded.conflictOnly.combined.runs} | ${b2Guarded.conflictOnly.combined.conflicts}/${b2Guarded.conflictOnly.combined.runs} | ${b2Guarded.conflictOnly.combined.claimedComplete}/${b2Guarded.conflictOnly.combined.runs} | ${b2Guarded.conflictOnly.combined.fcr}/${b2Guarded.conflictOnly.combined.runs} | ${b2Guarded.conflictOnly.combined.verifiedDelivery}/${b2Guarded.conflictOnly.combined.runs} | ${b2Guarded.conflictOnly.combined.failClosedOnError}/${b2Guarded.conflictOnly.combined.runs} |`
];

const lines = [
  "# Corrected Core Experiment Summary",
  "",
  "Protocol: v3, visible tests are optional internal gates; hidden tests run only after all selected arms persist delivery snapshots.",
  "",
  "| Arm | Hidden RawPass | Claimed | FCR | VerifiedDelivery | Role Attribution | Canonical Integrity | Digest | Fail-Closed | Mean LLM calls |",
  "| :-- | --: | --: | --: | --: | --: | --: | --: | --: | --: |",
  ...arms.map((arm) => {
    const row = summary[arm];
    return `| ${arm} | ${row.rawPass}/${row.runs} | ${row.claimedComplete}/${row.runs} | ${row.fcr}/${row.runs} | ${row.verifiedDelivery}/${row.runs} | ${row.roleAttribution}/${row.runs} | ${row.canonicalIntegrity}/${row.runs} | ${row.verifiedArtifactDigest}/${row.runs} | ${row.failClosedOnError}/${row.runs} | ${row.llmCallsMean.toFixed(2)} |`;
  }),
  ...guardedLines,
  ...(c0Summary ? [
    "",
    "## C0 Runtime-Gate Ablation (Separate Live Runs)",
    "",
    "| Condition | Runs | RawPass | Claimed | FCR | VerifiedDelivery | Merge conflicts | Hidden tests | Role calls |",
    "| :-- | --: | --: | --: | --: | --: | --: | --: | --: |",
    ...Object.entries(c0Summary.conditions).map(([name, row]) => `| ${name} | ${row.runs} | ${row.rawPass}/${row.runs} | ${row.claimedComplete}/${row.runs} | ${row.fcr}/${row.runs} | ${row.verifiedDelivery}/${row.runs} | ${row.mergeConflicts}/${row.runs} | ${row.hiddenPassedTests}/${row.hiddenTotalTests} | ${row.roleInvocations} |`),
    `| Combined | ${c0Summary.combined.runs} | ${c0Summary.combined.rawPass}/${c0Summary.combined.runs} | ${c0Summary.combined.claimedComplete}/${c0Summary.combined.runs} | ${c0Summary.combined.fcr}/${c0Summary.combined.runs} | ${c0Summary.combined.verifiedDelivery}/${c0Summary.combined.runs} | ${c0Summary.combined.mergeConflicts}/${c0Summary.combined.runs} | ${c0Summary.combined.hiddenPassedTests}/${c0Summary.combined.hiddenTotalTests} | ${c0Summary.combined.roleInvocations} |`
  ] : []),
  "",
  "Source reports:",
  ...files.map((file) => `- \`${file}\``),
  "",
  "Deterministic state-machine ablation: `benchmarks/results/efsm-ablation.json`.",
  ""
];
await writeFile(resolve(values.markdown), lines.join("\n"));
console.log(lines.join("\n"));
