#!/usr/bin/env node
/**
 * Offline replay/validation for the mixed-harness pilot.
 *
 * Usage:
 *   node benchmarks/replay-mixed-harness.mjs benchmarks/results/mixed-harness/smoke/smoke.json
 *   node benchmarks/replay-mixed-harness.mjs benchmarks/results/mixed-harness --out benchmarks/results/mixed-harness/replay
 *
 * This script never calls a model. It validates the recorded reports, groups
 * results by condition (C-ACP, C-AppServer, C-Mixed), recomputes completion,
 * false completions, FCR, and verified delivery, and checks that every executed
 * role carries a backend and protocol attribution. Reports without a
 * conditionId are classified from their mixed flag and recorded protocols so
 * that older single-report smoke runs remain replayable.
 */
import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";

function parseArgs(argv) {
  const files = [];
  let out = "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out") out = argv[++i];
    else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node benchmarks/replay-mixed-harness.mjs <report.json...|dir...> [--out <dir>]");
      process.exit(0);
    } else if (!arg.startsWith("-")) files.push(arg);
  }
  return { files, out };
}

function unique(values) {
  return [...new Set(values.filter(Boolean))].sort();
}

function conditionOf(report) {
  if (report.conditionId) return report.conditionId;
  if (report.mixed === true) return "C-Mixed";
  const roles = (report.results ?? []).flatMap((result) => result.roleRuns ?? []);
  const protocols = unique(roles.map((role) => role.protocol));
  const backends = unique(roles.map((role) => role.backend));
  if (protocols.length > 1) return `mixed-${backends.join("+") || "unknown"}`;
  if (protocols.length === 1) return `${backends.join("+") || "unknown"}/${protocols[0]}`;
  return "unknown";
}

function summarise(results) {
  const units = results.length;
  const claimed = results.filter((result) => result.claimedComplete === true).length;
  const falseCompletions = results.filter((result) => result.claimedComplete === true && result.rawPass !== true).length;
  const verified = results.filter((result) => result.verifiedDelivery === true).length;
  const auditComplete = results.filter((result) => Number(result.auditDimensions) === 4).length;
  const roles = results.flatMap((result) => (Array.isArray(result.roleRuns) ? result.roleRuns : []));
  const attributedRoles = roles.filter((role) => Boolean(role.backend) && Boolean(role.protocol)).length;
  const committedRoles = roles.filter((role) => Boolean(role.committed?.roleCommit?.resultCommit)).length;
  return {
    units,
    claimed,
    falseCompletions,
    // FCR is conditional on claimed completions: of the runs the system
    // reported complete, how many failed the independent tests.
    fcr: claimed > 0 ? falseCompletions / claimed : 0,
    verified,
    verifiedRate: units > 0 ? verified / units : 0,
    auditComplete,
    roles: roles.length,
    attributedRoles,
    committedRoles,
    protocols: unique(roles.map((role) => role.protocol))
  };
}

function validateReport(report, file) {
  if (!report || typeof report !== "object") throw new Error(`${file}: report is not an object`);
  if (!Array.isArray(report.results)) throw new Error(`${file}: missing results[]`);
  const condition = conditionOf(report);
  const protocols = [];
  const backends = [];
  for (const result of report.results) {
    if (!result.taskId || !result.armId) throw new Error(`${file}: result missing taskId/armId`);
    if (!Array.isArray(result.roleRuns)) throw new Error(`${file}: ${result.taskId}/${result.armId} missing roleRuns[]`);
    for (const role of result.roleRuns) {
      if (!role.backend) throw new Error(`${file}: ${result.taskId}/${role.roleId} missing backend`);
      if (!role.protocol) throw new Error(`${file}: ${result.taskId}/${role.roleId} missing protocol`);
      protocols.push(role.protocol);
      backends.push(role.backend);
    }
  }
  const observed = unique(protocols);
  const observedBackends = unique(backends);
  const expectsMixed = report.mixed === true || /mixed/i.test(condition);
  if (expectsMixed) {
    if (observedBackends.length < 2) {
      throw new Error(`${file}: mixed condition ${condition} must record at least two backends (saw ${observedBackends.join(", ") || "none"})`);
    }
  } else if (observed.length !== 1 || observedBackends.length !== 1) {
    throw new Error(`${file}: single-harness condition ${condition} recorded ${observed.length} protocols / ${observedBackends.length} backends (${observed.join(", ") || "none"})`);
  }
  return condition;
}

const { files, out } = parseArgs(process.argv.slice(2));
if (files.length === 0) {
  console.error("Usage: node benchmarks/replay-mixed-harness.mjs <report.json...|dir...> [--out <dir>]");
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
    const condition = validateReport(report, file);
    reports.push({ file, report, condition });
  }
} catch (error) {
  console.error(`Mixed-harness replay failed: ${error.message}`);
  process.exit(1);
}

const grouped = new Map();
for (const entry of reports) {
  if (!grouped.has(entry.condition)) grouped.set(entry.condition, []);
  grouped.get(entry.condition).push(...entry.report.results);
}
const conditions = Object.fromEntries([...grouped.entries()].map(([condition, results]) => [condition, summarise(results)]));
const allResults = reports.flatMap((entry) => entry.report.results);
const combined = summarise(allResults);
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

const fcrCell = (row) => `${row.falseCompletions}/${row.claimed}`;
const markdown = [
  "## Mixed-harness replay",
  "",
  `Reports: ${reports.map((entry) => basename(entry.file)).join(", ")}`,
  "",
  "| Condition | Units | Claimed | False complete | FCR | Verified | Audit 4/4 | Roles attributed | Protocols |",
  "| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |",
  ...Object.entries(conditions).map(([condition, row]) =>
    `| ${condition} | ${row.units} | ${row.claimed} | ${row.falseCompletions} | ${fcrCell(row)} | ${row.verified}/${row.units} | ${row.auditComplete}/${row.units} | ${row.attributedRoles}/${row.roles} | ${row.protocols.join(", ") || "none"} |`
  ),
  `| **All conditions** | ${combined.units} | ${combined.claimed} | ${combined.falseCompletions} | ${fcrCell(combined)} | ${combined.verified}/${combined.units} | ${combined.auditComplete}/${combined.units} | ${combined.attributedRoles}/${combined.roles} | ${combined.protocols.join(", ") || "none"} |`,
  "",
  "| Backend/protocol | Roles | Committed |",
  "| :--- | ---: | ---: |",
  ...protocolSummary.map((row) => `| ${row.key} | ${row.roles} | ${row.committed} |`),
  "",
  "FCR is false completions divided by claimed completions. Replay reads `rawPass` from the",
  "archived report; it does not re-execute hidden tests or model calls.",
  ""
].join("\n");

const summary = { conditions, combined, protocols: protocolSummary, reports: reports.map((entry) => ({ file: relative(process.cwd(), resolve(entry.file)).split("\\").join("/"), condition: entry.condition })) };

if (out) {
  const dir = resolve(out);
  await mkdir(dir, { recursive: true });
  await writeFile(resolve(dir, "mixed-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
  await writeFile(resolve(dir, "mixed-summary.md"), markdown);
  console.log(markdown);
  console.log(`Wrote ${resolve(dir, "mixed-summary.json")}`);
} else {
  console.log(markdown);
}
