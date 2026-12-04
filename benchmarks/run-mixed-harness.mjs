#!/usr/bin/env node
/**
 * Reproducible driver for the mixed-harness pilot.
 *
 * Usage:
 *   node benchmarks/run-mixed-harness.mjs --dry-run
 *   node benchmarks/run-mixed-harness.mjs [--config ...] [--out ...] [--python <exe>]
 *   node benchmarks/run-mixed-harness.mjs --replay-only <report.json...>
 */
import { readFile } from "node:fs/promises";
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
    "replay-only": false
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
    else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node benchmarks/run-mixed-harness.mjs [--dry-run|--replay-only] [--config <json>] [--out <dir>] [--python <exe>] [--task <id>] [--seed <n>] [report.json...]");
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
const seeds = values.seed ? [Number(values.seed)] : config.seeds;
const task = values.task || config.tasks;

if (values["dry-run"]) {
  console.log(`[mixed] dry-run: ${configPath}`);
  await run(process.execPath, [driver, "--mixed", "--dry-run", `--task=${task}`]);
  console.log("[mixed] configuration is valid; no model calls were made.");
  process.exit(0);
}

const reportFiles = [];
for (const [conditionId, condition] of Object.entries(config.conditions)) {
  for (const seed of seeds) {
    const stem = `${conditionId.toLowerCase()}-s${seed}`;
    const report = join(outDir, `${stem}.json`);
    const artifactDir = join(outDir, "artifacts", conditionId, `s${seed}`);
    const args = [
      driver,
      `--task=${task}`,
      "--arm=C",
      `--seed=${seed}`,
      `--reasoning-effort=${config.reasoningEffort}`,
      `--timeoutMs=${config.timeoutMs}`,
      `--out=${report}`,
      `--artifact-dir=${artifactDir}`
    ];
    if (values.python) args.push(`--python=${values.python}`);

    if (condition.mixed) {
      args.push("--mixed", `--planner-backend=${condition.plannerBackend}`, `--worker-backend=${condition.workerBackend}`, `--codex-protocol=app-server`);
      args.push(`--dsh-model=${condition.models.dsh}`, `--codex-model=${condition.models.codex}`);
    } else {
      args.push(`--backend=${condition.backend}`);
      if (condition.backend === "dsh") args.push(`--model=${condition.models.dsh}`);
      if (condition.backend === "codex") args.push(`--model=${condition.models.codex}`, `--codex-protocol=${condition.codexProtocol ?? "cli"}`);
    }

    console.log(`\n[mixed] ${conditionId} seed=${seed}`);
    console.log(`[mixed] node ${args.map((arg) => (arg.includes(" ") ? JSON.stringify(arg) : arg)).join(" ")}`);
    await run(process.execPath, args);
    reportFiles.push(report);
  }
}

await run(process.execPath, [replay, ...reportFiles, "--out", join(outDir, "replay")]);
console.log(`\n[mixed] complete. Reports: ${reportFiles.length}; replay: ${join(outDir, "replay")}`);
