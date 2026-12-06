#!/usr/bin/env node
/**
 * Reproducible driver for the mixed-harness pilot.
 *
 * Usage:
 *   node benchmarks/run-mixed-harness.mjs --dry-run
 *   node benchmarks/run-mixed-harness.mjs [--config ...] [--out ...] [--python <exe>] [--resume]
 *   node benchmarks/run-mixed-harness.mjs --replay-only <report.json...>
 *
 * The driver runs three conditions (two single-harness controls and one mixed
 * condition) over the same frozen tasks and seeds, then asks the offline replay
 * validator to recompute the per-condition summary. Reports are labelled with
 * their condition id so replay can group them even when all conditions use arm C.
 */
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const values = {
    config: "benchmarks/mixed-harness/config.json",
    out: "benchmarks/results/mixed-harness",
    python: "",
    task: "",
    seed: "",
    "dry-run": false,
    "replay-only": false,
    resume: false
  };
  const reports = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const eq = arg.indexOf("=");
    const key = eq > 0 ? arg.slice(0, eq) : arg;
    const inline = eq > 0 ? arg.slice(eq + 1) : undefined;
    if (key === "--config") values.config = inline ?? argv[++i];
    else if (key === "--out") values.out = inline ?? argv[++i];
    else if (key === "--python") values.python = inline ?? argv[++i];
    else if (key === "--task") values.task = inline ?? argv[++i];
    else if (key === "--seed") values.seed = inline ?? argv[++i];
    else if (arg === "--dry-run") values["dry-run"] = true;
    else if (arg === "--replay-only") values["replay-only"] = true;
    else if (arg === "--resume") values.resume = true;
    else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node benchmarks/run-mixed-harness.mjs [--dry-run|--replay-only] [--config <json>] [--out <dir>] [--python <exe>] [--task <id>] [--seed <n>] [--resume] [report.json...]");
      process.exit(0);
    } else if (!arg.startsWith("-")) reports.push(arg);
  }
  return { values, reports };
}

function run(command, args) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, { cwd: repoRoot, stdio: "inherit" });
    child.on("error", rejectRun);
    child.on("close", (code) => {
      if (code === 0) resolveRun();
      else rejectRun(new Error(`Command failed with exit code ${code}: ${command} ${args.join(" ")}`));
    });
  });
}

function validateConfig(config) {
  if (!config || typeof config !== "object") throw new Error("config: expected a JSON object");
  if (!Array.isArray(config.seeds) || config.seeds.length === 0) throw new Error("config: seeds[] is required");
  const entries = Object.entries(config.conditions ?? {});
  if (entries.length === 0) throw new Error("config: conditions{} is required");
  for (const [conditionId, condition] of entries) {
    if (!condition || typeof condition !== "object") throw new Error(`config: ${conditionId} is not an object`);
    if (condition.mixed) {
      for (const key of ["plannerBackend", "workerBackend"]) {
        if (!["dsh", "codex", "codebuddy"].includes(condition[key])) throw new Error(`config: ${conditionId}.${key} must be dsh, codex, or codebuddy`);
      }
      if (condition.plannerBackend === condition.workerBackend) {
        throw new Error(`config: ${conditionId} is marked mixed but uses one backend for every role`);
      }
      if (condition.plannerBackend === "codex" || condition.workerBackend === "codex") {
        if ((condition.codexProtocol ?? "app-server") !== "app-server") {
          throw new Error(`config: ${conditionId}.codexProtocol must be app-server`);
        }
      }
      for (const backend of [condition.plannerBackend, condition.workerBackend]) {
        if (!condition.models?.[backend]) {
          throw new Error(`config: ${conditionId}.models.${backend} is required`);
        }
      }
    } else {
      if (!["dsh", "codex", "codebuddy"].includes(condition.backend)) throw new Error(`config: ${conditionId}.backend must be dsh, codex, or codebuddy`);
      if (!condition.models?.[condition.backend]) throw new Error(`config: ${conditionId}.models.${condition.backend} is required`);
      if (condition.backend === "codex" && !["cli", "app-server"].includes(condition.codexProtocol ?? "cli")) {
        throw new Error(`config: ${conditionId}.codexProtocol must be cli or app-server`);
      }
    }
  }
}

function conditionArgs(conditionId, condition, seed) {
  const args = [`--task=${task}`, "--arm=C", `--seed=${seed}`, `--condition-id=${conditionId}`];
  if (config.reasoningEffort) args.push(`--reasoning-effort=${config.reasoningEffort}`);
  args.push(`--timeoutMs=${config.timeoutMs}`);
  if (values.python) args.push(`--python=${values.python}`);
  if (condition.mixed) {
    args.push("--mixed", `--planner-backend=${condition.plannerBackend}`, `--worker-backend=${condition.workerBackend}`);
    if (condition.codexProtocol) args.push(`--codex-protocol=${condition.codexProtocol}`);
    for (const backend of [condition.plannerBackend, condition.workerBackend]) {
      args.push(`--${backend}-model=${condition.models[backend]}`);
    }
  } else {
    args.push(`--backend=${condition.backend}`);
    args.push(`--model=${condition.models[condition.backend]}`);
    if (condition.backend === "codex") args.push(`--codex-protocol=${condition.codexProtocol ?? "cli"}`);
  }
  return args;
}

const { values, reports } = parseArgs(process.argv.slice(2));
const configPath = resolve(repoRoot, values.config);
const outDir = resolve(repoRoot, values.out);
const driver = resolve(repoRoot, "benchmarks", "run-live-pilot.mjs");
const replay = resolve(repoRoot, "benchmarks", "replay-mixed-harness.mjs");

if (values["replay-only"]) {
  if (reports.length === 0) throw new Error("--replay-only requires at least one report JSON path");
  await run(process.execPath, [replay, ...reports, "--out", join(outDir, "replay")]);
  process.exit(0);
}

const config = JSON.parse(await readFile(configPath, "utf8"));
validateConfig(config);
const seeds = values.seed ? [Number(values.seed)] : config.seeds;
const task = values.task || config.tasks;
const conditionEntries = Object.entries(config.conditions);
const expectedTaskIds = task === "all"
  ? (await readdir(resolve(repoRoot, "benchmarks", "live-pilot", "tasks"), { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  : [task];

async function reportIsComplete(reportPath, conditionId, condition, seed) {
  if (!existsSync(reportPath)) return false;
  try {
    const report = JSON.parse(await readFile(reportPath, "utf8"));
    if (report.conditionId !== conditionId) return false;
    if (String(report.seed) !== String(seed)) return false;
    if (report.protocolVersion !== config.suite) return false;
    if (Number(report.timeoutMs) !== Number(config.timeoutMs)) return false;
    if ((report.reasoningEffort || "default") !== (config.reasoningEffort || "default")) return false;
    if (report.mixed !== Boolean(condition.mixed)) return false;
    if (!Array.isArray(report.results) || report.results.length !== expectedTaskIds.length) return false;
    const taskIds = report.results.map((result) => result.taskId).sort();
    if (!taskIds.every((taskId, index) => taskId === expectedTaskIds[index])) return false;

    if (condition.mixed) {
      const execution = report.roleExecution;
      if (!execution?.planner || !execution?.worker) return false;
      const expectedPlannerProtocol = condition.plannerBackend === "codex" ? "app-server" : "acp";
      const expectedWorkerProtocol = condition.workerBackend === "codex" ? "app-server" : "acp";
      if (execution.planner.backend !== condition.plannerBackend) return false;
      if (execution.planner.protocol !== expectedPlannerProtocol) return false;
      if (execution.planner.model !== condition.models[condition.plannerBackend]) return false;
      if (execution.worker.backend !== condition.workerBackend) return false;
      if (execution.worker.protocol !== expectedWorkerProtocol) return false;
      if (execution.worker.model !== condition.models[condition.workerBackend]) return false;
      for (const result of report.results) {
        for (const role of result.roleRuns ?? []) {
          if (!role.actualModelId || role.actualModelId !== condition.models[role.backend]) return false;
        }
      }
    } else {
      const expectedProtocol = condition.backend === "codex" ? (condition.codexProtocol ?? "cli") : "acp";
      if (report.backend !== condition.backend) return false;
      if (report.model !== condition.models[condition.backend]) return false;
      for (const result of report.results) {
        for (const role of result.roleRuns ?? []) {
          if (role.backend !== condition.backend || role.protocol !== expectedProtocol) return false;
          if (!role.actualModelId || role.actualModelId !== condition.models[condition.backend]) return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

if (values["dry-run"]) {
  console.log(`[mixed] dry-run: ${configPath}`);
  for (const [conditionId, condition] of conditionEntries) {
    const detail = condition.mixed
      ? `${condition.plannerBackend} -> ${condition.workerBackend}`
      : `${condition.backend}/acp`;
    console.log(`[mixed]   ${conditionId}: ${detail}`);
  }
  // Task oracles and the role planner do not depend on the condition, so one
  // dry-run validates the frozen suite once; validateConfig above covers all
  // three condition definitions.
  const sample = conditionEntries.find(([, condition]) => condition.mixed) ?? conditionEntries[0];
  await run(process.execPath, [driver, ...conditionArgs(sample[0], sample[1], seeds[0]), "--dry-run"]);
  console.log("[mixed] configuration is valid for all conditions; no model calls were made.");
  process.exit(0);
}

const reportFiles = [];
for (const [conditionId, condition] of conditionEntries) {
  for (const seed of seeds) {
    const stem = `${conditionId.toLowerCase()}-s${seed}`;
    const report = join(outDir, `${stem}.json`);
    const artifactDir = join(outDir, "artifacts", conditionId, `s${seed}`);
    if (values.resume && await reportIsComplete(report, conditionId, condition, seed)) {
      console.log(`[mixed] ${conditionId} seed=${seed}: reusing existing report ${report}`);
      reportFiles.push(report);
      continue;
    }
    if (values.resume && existsSync(report)) {
      console.log(`[mixed] ${conditionId} seed=${seed}: existing report does not match the current protocol version/model/protocol/timeout/reasoning/tasks; rerunning`);
    }
    const args = [
      driver,
      ...conditionArgs(conditionId, condition, seed),
      `--out=${report}`,
      `--artifact-dir=${artifactDir}`
    ];

    console.log(`\n[mixed] ${conditionId} seed=${seed}`);
    console.log(`[mixed] node ${args.map((arg) => (arg.includes(" ") ? JSON.stringify(arg) : arg)).join(" ")}`);
    await run(process.execPath, args);
    reportFiles.push(report);
  }
}

await run(process.execPath, [replay, ...reportFiles, "--out", join(outDir, "replay")]);
console.log(`\n[mixed] complete. Reports: ${reportFiles.length}; replay: ${join(outDir, "replay")}`);
