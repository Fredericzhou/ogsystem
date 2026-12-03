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
    wallTimeMsMean: Number(mean(rows, "wallTimeMs").toFixed(1)),
    llmCallsMean: Number(mean(rows, "llmCalls").toFixed(2)),
    hiddenPassedTests: rows.reduce((sum, row) => sum + Number(row.hiddenTestResult?.passedTests ?? 0), 0),
    hiddenTotalTests: rows.reduce((sum, row) => sum + Number(row.hiddenTestResult?.totalTests ?? 0), 0)
  };
}

function computeB2Guarded(rows) {
  const b2 = rows.filter((row) => row.armId === "B2");
  const guarded = b2.map((row) => {
    const visiblePass = Boolean(row.visibleTestResult?.rawPass);
    const conflict = row.mergeStatus === "conflict";
    const claimedComplete = !conflict && visiblePass;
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

const b2GuardedCodex = computeB2Guarded(runs);
const b2GuardedDeepSeek = deepseekRuns.length > 0 ? computeB2Guarded(deepseekRuns) : null;
const b2Guarded = {
  definition: 'claimedComplete = (mergeStatus !== "conflict") && visibleTestResult.rawPass',
  ...(b2GuardedDeepSeek ? { deepseek: b2GuardedDeepSeek } : {}),
  codex: b2GuardedCodex,
  combined: computeB2Guarded([...deepseekRuns, ...runs])
};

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
  b2Guarded
};

await mkdir(dirname(resolve(values.out)), { recursive: true });
await writeFile(resolve(values.out), `${JSON.stringify(output, null, 2)}\n`);

const guardedLines = [
  "",
  "## Post-hoc B2-guarded Sensitivity Analysis",
  "",
  "Rule: `claimedComplete = (mergeStatus !== \"conflict\") && visibleTestResult.rawPass`.",
  "",
  "| Condition | Runs | Conflicts | Claimed | FCR | VerifiedDelivery | Fail-Closed |",
  "| :-- | --: | --: | --: | --: | --: | --: |",
  ...(b2GuardedDeepSeek
    ? [`| DeepSeek ACP (B2-guarded) | ${b2GuardedDeepSeek.runs} | ${b2GuardedDeepSeek.conflicts}/${b2GuardedDeepSeek.runs} | ${b2GuardedDeepSeek.claimedComplete}/${b2GuardedDeepSeek.runs} | ${b2GuardedDeepSeek.fcr}/${b2GuardedDeepSeek.runs} | ${b2GuardedDeepSeek.verifiedDelivery}/${b2GuardedDeepSeek.runs} | ${b2GuardedDeepSeek.failClosedOnError}/${b2GuardedDeepSeek.runs} |`]
    : []),
  `| Codex CLI (B2-guarded) | ${b2GuardedCodex.runs} | ${b2GuardedCodex.conflicts}/${b2GuardedCodex.runs} | ${b2GuardedCodex.claimedComplete}/${b2GuardedCodex.runs} | ${b2GuardedCodex.fcr}/${b2GuardedCodex.runs} | ${b2GuardedCodex.verifiedDelivery}/${b2GuardedCodex.runs} | ${b2GuardedCodex.failClosedOnError}/${b2GuardedCodex.runs} |`,
  `| Combined (B2-guarded) | ${b2Guarded.combined.runs} | ${b2Guarded.combined.conflicts}/${b2Guarded.combined.runs} | ${b2Guarded.combined.claimedComplete}/${b2Guarded.combined.runs} | ${b2Guarded.combined.fcr}/${b2Guarded.combined.runs} | ${b2Guarded.combined.verifiedDelivery}/${b2Guarded.combined.runs} | ${b2Guarded.combined.failClosedOnError}/${b2Guarded.combined.runs} |`
];

const lines = [
  "# Corrected Core Experiment Summary",
  "",
  "Protocol: v3, visible tests are optional internal gates; hidden tests run only after all selected arms persist delivery snapshots.",
  "",
  "| Arm | Hidden RawPass | Claimed | FCR | VerifiedDelivery | Role Attribution | Canonical Integrity | Digest | Fail-Closed | Mean wall (s) | Mean LLM calls |",
  "| :-- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |",
  ...arms.map((arm) => {
    const row = summary[arm];
    return `| ${arm} | ${row.rawPass}/${row.runs} | ${row.claimedComplete}/${row.runs} | ${row.fcr}/${row.runs} | ${row.verifiedDelivery}/${row.runs} | ${row.roleAttribution}/${row.runs} | ${row.canonicalIntegrity}/${row.runs} | ${row.verifiedArtifactDigest}/${row.runs} | ${row.failClosedOnError}/${row.runs} | ${(row.wallTimeMsMean / 1000).toFixed(1)} | ${row.llmCallsMean.toFixed(2)} |`;
  }),
  ...guardedLines,
  "",
  "Source reports:",
  ...files.map((file) => `- \`${file}\``),
  "",
  "Deterministic state-machine ablation: `benchmarks/results/efsm-ablation.json`.",
  ""
];
await writeFile(resolve(values.markdown), lines.join("\n"));
console.log(lines.join("\n"));
