#!/usr/bin/env node

/**
 * Extract the ten-unit C-only smoke test from the recorded open-model reports.
 *
 * Selection is fixed before inspection: five frozen tasks, seed 1, arm C,
 * DeepSeek-V4-Flash and Hy4 flash. No result is excluded or rerun.
 */

import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(".");
const sources = [
  { endpoint: "deepseek-v4-flash", file: "benchmarks/results/deepseek-dsh-acp/seed-1.json" },
  { endpoint: "hy4flash-free", file: "benchmarks/results/hy4-codebuddy/c-seed-1-auto.json" }
];
const expectedTasks = [
  "task-01-ledger-engine",
  "task-02-config-merger",
  "task-03-task-scheduler",
  "task-04-review-rework-loop",
  "task-05-cross-module-contract"
];

const readJson = async (path) => JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
const rows = [];
for (const source of sources) {
  const report = await readJson(resolve(root, source.file));
  const selected = report.results
    .filter((result) => result.armId === "C")
    .sort((left, right) => left.taskId.localeCompare(right.taskId));
  const taskIds = selected.map((result) => result.taskId);
  if (JSON.stringify(taskIds) !== JSON.stringify(expectedTasks)) {
    throw new Error(`${source.file}: unexpected C task set`);
  }
  for (const result of selected) {
    rows.push({
      endpoint: source.endpoint,
      source: source.file,
      permissionMode: result.roleRuns?.find((role) => role.permissionMode)?.permissionMode ?? report.permissionMode ?? null,
      taskId: result.taskId,
      published: result.releaseStatus === "published",
      snapshotPass: Boolean(result.rawPass),
      withheld: result.releaseStatus === "withheld",
      notPublished: result.releaseStatus !== "published",
      auditComplete: result.auditDimensions === 4,
      roleAttribution: Boolean(result.roleAttribution),
      roleRuns: (result.roleRuns ?? []).map((role) => ({
        roleId: role.roleId,
        backend: role.backend,
        protocol: role.protocol,
        actualModelId: role.actualModelId
      }))
    });
  }
}

const count = (predicate) => rows.filter(predicate).length;
const output = {
  protocol: "c-open-model-smoke-v1",
  zeroLlm: false,
  selection: {
    tasks: expectedTasks,
    seed: 1,
    arm: "C",
    endpoints: sources.map((source) => source.endpoint),
    permissionModes: Object.fromEntries(rows.map((row) => [row.endpoint, row.permissionMode])),
    rule: "all five frozen tasks for seed 1 and arm C, no exclusions"
  },
  units: rows.length,
  published: count((row) => row.published),
  snapshotPass: count((row) => row.snapshotPass),
  withheld: count((row) => row.withheld),
  notPublished: count((row) => row.notPublished),
  auditComplete: count((row) => row.auditComplete),
  roleAttribution: count((row) => row.roleAttribution),
  rows
};

await writeFile(resolve(root, "benchmarks/results/c-open-model-smoke.json"), `${JSON.stringify(output, null, 2)}\n`);
const lines = [
  "# C-only open-model functional smoke test",
  "",
  "| Endpoint | Task | Published | Snapshot pass | Audit 4/4 | Attribution |",
  "| :-- | :-- | :--: | :--: | :--: | :--: |",
  ...rows.map((row) => `| ${row.endpoint} | ${row.taskId} | ${row.published ? "yes" : "no"} | ${row.snapshotPass ? "yes" : "no"} | ${row.auditComplete ? "yes" : "no"} | ${row.roleAttribution ? "yes" : "no"} |`),
  "",
  `**Units:** ${output.units}; **published:** ${output.published}/${output.units}; **snapshot pass:** ${output.snapshotPass}/${output.units}; **not published:** ${output.notPublished}; **audit 4/4:** ${output.auditComplete}/${output.units}; **attribution:** ${output.roleAttribution}/${output.units}.`,
  "",
  "This is a functional smoke test, not a failure-rate estimate or a model comparison."
];
await writeFile(resolve(root, "benchmarks/results/c-open-model-smoke.md"), `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
