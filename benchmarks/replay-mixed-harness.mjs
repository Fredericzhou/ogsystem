#!/usr/bin/env node
/**
 * Offline replay/validation for the mixed-harness pilot.
 *
 * Usage:
 *   node benchmarks/replay-mixed-harness.mjs benchmarks/results/mixed-harness/smoke.json
 *   node benchmarks/replay-mixed-harness.mjs benchmarks/results/mixed-harness/*.json --out benchmarks/results/mixed-harness/replay
 *
 * This script never calls a model. It validates the recorded reports, recomputes
 * completion/FCR/verified-delivery, and checks that every executed role carries
 * a backend and protocol attribution.
 */
import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

function parseArgs(argv) {
  const files = [];
  let out = "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out") out = argv[++i];
    else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node benchmarks/replay-mixed-harness.mjs <report.json...> [--out <dir>]");
      process.exit(0);
    } else if (!arg.startsWith("-")) files.push(arg);
  }
  return { files, out };
}

function summarise(results) {
  const units = results.length;
  const claimed = results.filter((r) => r.claimedComplete === true).length;
  const falseCompletions = results.filter((r) => r.claimedComplete === true && r.rawPass !== true).length;
  const verified = results.filter((r) => r.verifiedDelivery === true).length;
  const auditComplete = results.filter((r) => Number(r.auditDimensions) === 4).length;
  const roles = results.flatMap((r) => Array.isArray(r.roleRuns) ? r.roleRuns : []);
  const attributedRoles = roles.filter((r) => Boolean(r.backend) && Boolean(r.protocol)).length;
  const committedRoles = roles.filter((r) => Boolean(r.committed?.roleCommit?.resultCommit)).length;
  const protocols = [...new Set(roles.map((r) => r.protocol).filter(Boolean))].sort();
  return {
    units,
    claimed,
    falseCompletions,
    fcr: units > 0 ? falseCompletions / units : 0,
    verified,
    verifiedRate: units > 0 ? verified / units : 0,
    auditComplete,
    roles: roles.length,
    attributedRoles,
    committedRoles,
    protocols
  };
}

function validateReport(report, file) {
  if (!report || typeof report !== "object") throw new Error(`${file}: report is not an object`);
  if (!Array.isArray(report.results)) throw new Error(`${file}: missing results[]`);
  if (report.mixed !== true) throw new Error(`${file}: report.mixed is not true; this is not a mixed-harness run`);
  for (const result of report.results) {
    if (!result.taskId || !result.armId) throw new Error(`${file}: result missing taskId/armId`);
    if (!Array.isArray(result.roleRuns)) throw new Error(`${file}: ${result.taskId}/${result.armId} missing roleRuns[]`);
    for (const role of result.roleRuns) {
      if (!role.backend) throw new Error(`${file}: ${result.taskId}/${role.roleId} missing backend`);
      if (!role.protocol) throw new Error(`${file}: ${result.taskId}/${role.roleId} missing protocol`);
    }
  }
}

const { files, out } = parseArgs(process.argv.slice(2));
if (files.length === 0) {
  console.error("Usage: node benchmarks/replay-mixed-harness.mjs <report.json...> [--out <dir>]");
  process.exit(2);
}

const inputFiles = [];
for (const file of files) {
  const full = resolve(file);
  const info = await stat(full).catch(() => null);
  if (info?.isDirectory()) {
    const entries = (await readdir(full, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => join(full, entry.name))
      .sort();
    inputFiles.push(...entries);
  } else {
    inputFiles.push(full);
  }
}
if (inputFiles.length === 0) {
  console.error("No JSON reports found.");
  process.exit(2);
}

const reports = [];
try {
  for (const file of inputFiles) {
    const report = JSON.parse(await readFile(resolve(file), "utf8"));
    validateReport(report, file);
    reports.push({ file, report });
  }
} catch (error) {
  console.error(`Mixed-harness replay failed: ${error.message}`);
  process.exit(1);
}

const allResults = reports.flatMap((entry) => entry.report.results);
const summary = summarise(allResults);
const protocolSummary = Object.entries(
  allResults.reduce((acc, result) => {
    for (const role of result.roleRuns ?? []) {
      const key = `${role.backend}/${role.protocol}`;
      acc[key] ??= { roles: 0, committed: 0 };
      acc[key].roles += 1;
      if (role.committed?.roleCommit?.resultCommit) acc[key].committed += 1;
    }
    return acc;
  }, {})
).map(([key, value]) => ({ key, ...value }));

const markdown = [
  "## Mixed-harness replay",
  "",
  `Reports: ${reports.map((entry) => basename(entry.file)).join(", ")}`,
  "",
  "| Metric | Value |",
  "| :--- | ---: |",
  `| Units | ${summary.units} |`,
  `| Claimed complete | ${summary.claimed} |`,
  `| False completions | ${summary.falseCompletions} |`,
  `| FCR | ${summary.falseCompletions}/${summary.units} |`,
  `| Verified delivery | ${summary.verified}/${summary.units} |`,
  `| Audit complete (4/4) | ${summary.auditComplete}/${summary.units} |`,
  `| Role runs | ${summary.roles} |`,
  `| Roles with backend+protocol | ${summary.attributedRoles}/${summary.roles} |`,
  `| Committed roles | ${summary.committedRoles}/${summary.roles} |`,
  `| Protocols observed | ${summary.protocols.join(", ") || "none"} |`,
  "",
  "| Backend/protocol | Roles | Committed |",
  "| :--- | ---: | ---: |",
  ...protocolSummary.map((row) => `| ${row.key} | ${row.roles} | ${row.committed} |`),
  ""
].join("\n");

if (out) {
  const dir = resolve(out);
  await mkdir(dir, { recursive: true });
  await writeFile(resolve(dir, "mixed-summary.json"), `${JSON.stringify({ summary, protocols: protocolSummary, reports: reports.map((entry) => entry.file) }, null, 2)}\n`);
  await writeFile(resolve(dir, "mixed-summary.md"), markdown);
  console.log(markdown);
  console.log(`Wrote ${resolve(dir, "mixed-summary.json")}`);
} else {
  console.log(markdown);
}
