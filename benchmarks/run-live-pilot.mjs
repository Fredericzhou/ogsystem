#!/usr/bin/env node

/**
 * Reproducible live-model experiment driver.
 *
 * Visible tests may be used by an arm as an internal development gate. Hidden
 * tests are evaluated only after every selected arm has finished and saved a
 * delivery snapshot, so the independent oracle cannot leak into release logic.
 */

import { execFile as execFileCallback, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { performance } from "node:perf_hooks";
import { parseArgs, promisify } from "node:util";
import { createGitCollaboration, createWorkspaceCoordinator } from "../dist/runtime/adapter.js";
import { dshBackendAdapter } from "../dist/runtime/dsh-adapter.js";
import { codebuddyBackendAdapter } from "../dist/runtime/codebuddy-adapter.js";
import { CodexAppServerClient } from "../dist/runtime/codex-app-server.js";

const execFile = promisify(execFileCallback);
const repoRoot = resolve(import.meta.dirname, "..");
const tasksRoot = resolve(repoRoot, "benchmarks", "live-pilot", "tasks");
const defaultArtifactRoot = resolve(repoRoot, "benchmarks", "results", "artifacts");

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    backend: { type: "string", default: "dsh" },
    model: { type: "string" },
    mixed: { type: "boolean", default: false },
    "condition-id": { type: "string", default: "" },
    "planner-backend": { type: "string", default: "dsh" },
    "worker-backend": { type: "string", default: "codebuddy" },
    "dsh-model": { type: "string", default: "deepseek-v4-flash" },
    "codex-model": { type: "string", default: process.env.OGS_CODEX_MODEL || "unconfigured" },
    "codebuddy-model": { type: "string", default: "hy4flash-free" },
    "codex-protocol": { type: "string", default: "cli" },
    "reasoning-effort": { type: "string", default: "" },
    arm: { type: "string", default: "all" },
    task: { type: "string", default: "all" },
    seed: { type: "string", default: "1" },
    timeoutMs: { type: "string", default: "900000" },
    "dry-run": { type: "boolean", default: false },
    out: { type: "string", default: "" },
    "artifact-dir": { type: "string", default: "" },
    python: { type: "string", default: process.env.OGS_PYTHON_EXECUTABLE || "" },
    "python-path": { type: "string", default: process.env.OGS_PYTHONPATH || "" },
    help: { type: "boolean", short: "h", default: false }
  },
  strict: false
});

if (values.help) {
  console.log(`
OGSystem V2 live-model experiment driver
Usage:
  node benchmarks/run-live-pilot.mjs --dry-run
  node benchmarks/run-live-pilot.mjs --task=all --arm=all --seed=1 --out=benchmarks/results/v3-s1.json
  node benchmarks/run-live-pilot.mjs --backend=dsh --model=deepseek-v4-flash --reasoning-effort=low --task=all --arm=all --seed=1 --out=benchmarks/results/deepseek/v3-s1.json --artifact-dir=benchmarks/results/deepseek/artifacts
  node benchmarks/run-live-pilot.mjs --mixed --task=task-01-ledger-engine --arm=C --seed=1 --out=benchmarks/results/mixed/v3-s1.json

Options:
  --backend=<dsh|codebuddy|codex>     Model execution backend (default: dsh)
  --model=<id>             Model ID (DSH: deepseek-v4-flash; CodeBuddy: hy4flash-free; Codex: from --codex-model)
  --mixed                  Bind the first role to --planner-backend and the rest to --worker-backend
  --condition-id=<id>     Label the report with a condition identifier for grouped replay
  --planner-backend=<x>   Mixed mode planner backend (default: dsh, ACP)
  --worker-backend=<x>    Mixed mode worker backend (default: codebuddy, ACP)
  --dsh-model=<id>        Mixed mode DSH model (default: deepseek-v4-flash)
  --codex-model=<id>      Codex model ID (no default; set it yourself or via OGS_CODEX_MODEL)
  --codebuddy-model=<id>  Mixed mode CodeBuddy model (default: hy4flash-free)
  --codex-protocol=<x>    Codex protocol for non-mixed runs (default: cli); mixed forces app-server
  --reasoning-effort=<x>  Override reasoning level (default: harness default)
  --arm=<A|B1|B2|C|C0|all>  C0 reuses C coordination/reconciliation but skips the runtime publication gate
  --task=<id|all>          Task selection (default: all)
  --seed=<n>               Paired execution-order seed (default: 1)
  --timeoutMs=<ms>        Per-role model timeout (default: 900000)
  --dry-run                Validate task oracles without model calls
  --out=<path>             Write full JSON evidence report
  --artifact-dir=<path>    Write delivery snapshots under this directory
  --python=<path>          Use this interpreter with -m pytest (default: pytest on PATH)
  --python-path=<path>     Add an isolated Python package directory to PYTHONPATH
`);
  process.exit(0);
}

const REASONING_EFFORT = values["reasoning-effort"];
const TIMEOUT_MS = Number(values.timeoutMs);
const SEED = String(values.seed);
const BACKEND = values.backend;
const DEFAULT_MODEL_BY_BACKEND = {
  dsh: "deepseek-v4-flash",
  codex: process.env.OGS_CODEX_MODEL || "unconfigured",
  codebuddy: "hy4flash-free"
};
const MODEL = values.model || DEFAULT_MODEL_BY_BACKEND[BACKEND];
if (!MODEL) throw new Error(`Unsupported backend: ${BACKEND}`);
if (BACKEND === "codex" && MODEL === "unconfigured") {
  throw new Error("The Codex backend needs an explicit model via --codex-model or OGS_CODEX_MODEL; the reported runs use the ACP backends.");
}
const artifactRoot = values["artifact-dir"] ? resolve(repoRoot, values["artifact-dir"]) : defaultArtifactRoot;
const PYTHON_EXECUTABLE = values.python || "";
const PYTHON_PATH = values["python-path"] || "";
// Resolve a configured interpreter once, before evaluation changes cwd to a
// temporary delivery directory. This keeps relative --python paths usable and
// prevents false hidden-test failures caused by ENOENT.
const PYTHON_COMMAND = PYTHON_EXECUTABLE && !isAbsolute(PYTHON_EXECUTABLE)
  ? resolve(repoRoot, PYTHON_EXECUTABLE)
  : PYTHON_EXECUTABLE;

const MIXED = values.mixed;
const CONDITION_ID = values["condition-id"];
const PLANNER_BACKEND = values["planner-backend"];
const WORKER_BACKEND = values["worker-backend"];
const CODEX_PROTOCOL = values["codex-protocol"];
const CODEBUDDY_PERMISSION_MODE = process.env.OGS_CODEBUDDY_PERMISSION_MODE?.trim() || "default";

function modelFor(backend) {
  if (backend === "dsh") return values["dsh-model"] || (BACKEND === "dsh" ? MODEL : "deepseek-v4-flash");
  if (backend === "codex") return values["codex-model"] || (BACKEND === "codex" ? MODEL : DEFAULT_MODEL_BY_BACKEND.codex);
  if (backend === "codebuddy") return values["codebuddy-model"] || (BACKEND === "codebuddy" ? MODEL : "hy4flash-free");
  throw new Error(`Unsupported backend: ${backend}`);
}

const ACP_TOOL_POLICY = ["apply_patch", "edit", "glob", "grep", "read", "write"];
function toolPolicyFor(backend) {
  return backend === "dsh" || backend === "codebuddy"
    ? ACP_TOOL_POLICY
    : "Codex defaults under the pilot runner";
}
const REPORT_BACKEND = MIXED ? `${PLANNER_BACKEND}+${WORKER_BACKEND}` : BACKEND;
const REPORT_MODEL = MIXED ? `${modelFor(PLANNER_BACKEND)}+${modelFor(WORKER_BACKEND)}` : MODEL;

function roleExecution(index, reconciler = false) {
  if (!MIXED) {
    return {
      backend: BACKEND,
      protocol: BACKEND === "codex" ? CODEX_PROTOCOL : "acp",
      model: MODEL
    };
  }
  const backend = reconciler || index > 0 ? WORKER_BACKEND : PLANNER_BACKEND;
  if (!["dsh", "codex", "codebuddy"].includes(backend)) throw new Error(`Unsupported mixed backend: ${backend}`);
  return {
    backend,
    protocol: backend === "codex" ? "app-server" : "acp",
    model: modelFor(backend)
  };
}

async function git(cwd, args) {
  return execFile("git", ["-c", "user.name=OGS Pilot", "-c", "user.email=pilot@ogs.local", ...args], { cwd });
}

async function runCodex(cwd, prompt, model = MODEL) {
  const started = performance.now();
  const args = ["exec", "-m", model];
  if (REASONING_EFFORT) args.push("-c", `model_reasoning_effort=\"${REASONING_EFFORT}\"`);
  args.push("--approve-for-me", "--skip-git-repo-check", "-C", cwd, prompt);
  let command = "codex";
  let commandArgs = args;
  if (process.platform === "win32") {
    const { stdout } = await execFile("where.exe", ["codex.cmd"]);
    const shimPath = stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
    if (!shimPath) throw new Error("Codex CLI shim was not found on PATH");
    // Invoke the npm-installed CLI entry point through Node. This avoids both
    // CreateProcess failing on an extensionless .cmd shim and cmd.exe splitting
    // a natural-language prompt containing spaces into separate arguments.
    command = process.execPath;
    commandArgs = [join(dirname(shimPath), "node_modules", "@openai", "codex", "bin", "codex.js"), ...args];
  }
  return await new Promise((resolveRun) => {
    const child = spawn(command, commandArgs, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, TIMEOUT_MS);
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolveRun({ ok: false, elapsedMs: performance.now() - started, stdout, stderr: `${stderr}${error.message}`, exitCode: null, signal: null });
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolveRun({ ok: !timedOut && code === 0, elapsedMs: performance.now() - started, stdout, stderr: timedOut ? `${stderr}\nTimed out after ${TIMEOUT_MS}ms` : stderr, exitCode: code, signal, timedOut });
    });
    child.stdin.end();
  });
}

async function runDsh(cwd, prompt, model = MODEL) {
  const started = performance.now();
  const root = resolve(cwd);
  const effectiveTools = ["apply_patch", "edit", "glob", "grep", "read", "write"];
  const executionPolicy = {
    ogsContractVersion: 2,
    schemaVersion: 1,
    root,
    filesystem: { read: true, write: true },
    process: false,
    network: false,
    limits: { timeoutMs: TIMEOUT_MS, maxOutputBytes: 64 * 1024, maxStorageBytes: 64 * 1024 * 1024 },
    policyDigest: `live-pilot-dsh:${root}`
  };
  const runContext = {
    runId: `live-pilot-${SEED}-${createHash("sha256").update(root).digest("hex").slice(0, 12)}`
  };
  const session = await dshBackendAdapter.startRun({ runContext, targetDir: root });
  try {
    const result = await session.execute({
      roleId: "live-pilot-role",
      prompt,
      schema: undefined,
      modelId: model,
      ...(REASONING_EFFORT ? { reasoningEffort: REASONING_EFFORT } : {}),
      workdir: root,
      directory: root,
      executionDirectory: root,
      timeoutMs: TIMEOUT_MS,
      maxOutputBytes: executionPolicy.limits.maxOutputBytes,
      workspaceCapabilityPolicy: { root, read: true, write: true, command: false },
      effectiveTools,
      effectiveEnvironmentPolicy: executionPolicy,
      policyDigest: executionPolicy.policyDigest,
      runId: runContext.runId,
      executionId: `exec-${createHash("sha256").update(`${root}\0${prompt}`).digest("hex").slice(0, 16)}`
    });
    return {
      ok: result.exitCode === 0,
      elapsedMs: performance.now() - started,
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      signal: null,
      timedOut: false,
      backend: "dsh",
      actualModelId: result.modelId,
      effectiveReasoningEffort: result.effectiveReasoningEffort,
      command: "dsh --profile acp"
    };
  } catch (error) {
    return {
      ok: false,
      elapsedMs: performance.now() - started,
      stdout: "",
      stderr: String(error?.message ?? error),
      exitCode: null,
      signal: null,
      timedOut: /timed out/i.test(String(error?.message ?? error)),
      backend: "dsh",
      actualModelId: model,
      command: "dsh --profile acp"
    };
  } finally {
    await session.close();
  }
}

async function runCodebuddy(cwd, prompt, model = MODEL) {
  const started = performance.now();
  const root = resolve(cwd);
  const effectiveTools = ["apply_patch", "edit", "glob", "grep", "read", "write"];
  const executionPolicy = {
    ogsContractVersion: 2,
    schemaVersion: 1,
    root,
    filesystem: { read: true, write: true },
    process: false,
    network: false,
    limits: { timeoutMs: TIMEOUT_MS, maxOutputBytes: 64 * 1024, maxStorageBytes: 64 * 1024 * 1024 },
    policyDigest: `live-pilot-codebuddy:${root}`
  };
  const runContext = {
    runId: `live-pilot-codebuddy-${SEED}-${createHash("sha256").update(root).digest("hex").slice(0, 12)}`
  };
  const session = await codebuddyBackendAdapter.startRun({ runContext, targetDir: root });
  try {
    const result = await session.execute({
      roleId: "live-pilot-role",
      prompt,
      schema: undefined,
      modelId: model,
      workdir: root,
      directory: root,
      executionDirectory: root,
      timeoutMs: TIMEOUT_MS,
      maxOutputBytes: executionPolicy.limits.maxOutputBytes,
      workspaceCapabilityPolicy: { root, read: true, write: true, command: false },
      effectiveTools,
      effectiveEnvironmentPolicy: executionPolicy,
      policyDigest: executionPolicy.policyDigest,
      runId: runContext.runId,
      executionId: `exec-${createHash("sha256").update(`${root}\0${prompt}`).digest("hex").slice(0, 16)}`
    });
    return {
      ok: result.exitCode === 0,
      elapsedMs: performance.now() - started,
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      signal: null,
      timedOut: false,
      backend: "codebuddy",
      protocol: "acp",
      permissionMode: CODEBUDDY_PERMISSION_MODE,
      actualModelId: result.modelId,
      command: "codebuddy --acp"
    };
  } catch (error) {
    return {
      ok: false,
      elapsedMs: performance.now() - started,
      stdout: "",
      stderr: String(error?.message ?? error),
      exitCode: null,
      signal: null,
      timedOut: /timed out/i.test(String(error?.message ?? error)),
      backend: "codebuddy",
      protocol: "acp",
      permissionMode: CODEBUDDY_PERMISSION_MODE,
      actualModelId: model,
      command: "codebuddy --acp"
    };
  } finally {
    await session.close();
  }
}

async function runCodexAppServer(cwd, prompt, model) {
  const started = performance.now();
  const root = resolve(cwd);
  let client;
  try {
    client = await CodexAppServerClient.start({ cwd: root, timeoutMs: 15000 });
    const result = await client.execute({
      roleId: "live-pilot-role",
      prompt,
      schema: undefined,
      modelId: model,
      cwd: root,
      timeoutMs: TIMEOUT_MS,
      workspaceCapabilityPolicy: { root, read: true, write: true, command: true }
    });
    return {
      ok: true,
      elapsedMs: performance.now() - started,
      stdout: result.stdout,
      stderr: "",
      exitCode: 0,
      signal: null,
      timedOut: false,
      backend: "codex",
      protocol: "app-server",
      actualModelId: model,
      command: "codex app-server --stdio"
    };
  } catch (error) {
    return {
      ok: false,
      elapsedMs: performance.now() - started,
      stdout: "",
      stderr: String(error?.message ?? error),
      exitCode: null,
      signal: null,
      timedOut: /timed out/i.test(String(error?.message ?? error)),
      backend: "codex",
      protocol: "app-server",
      actualModelId: model,
      command: "codex app-server --stdio"
    };
  } finally {
    await client?.close();
  }
}

async function runRoleModel(cwd, prompt, backend = BACKEND, protocol = CODEX_PROTOCOL, model = MODEL) {
  let result;
  if (backend === "codex" && protocol === "app-server") {
    result = await runCodexAppServer(cwd, prompt, model);
  } else if (backend === "codex") {
    result = await runCodex(cwd, prompt, model);
  } else if (backend === "dsh") {
    result = await runDsh(cwd, prompt, model);
  } else if (backend === "codebuddy") {
    result = await runCodebuddy(cwd, prompt, model);
  } else {
    throw new Error(`Unsupported backend: ${backend}`);
  }
  return {
    ...result,
    backend,
    protocol: result.protocol ?? (backend === "codex" ? "cli" : "acp"),
    actualModelId: result.actualModelId ?? model
  };
}

async function runPytest(deliveredDir, testPath) {
  const evalDir = await mkdtemp(join(tmpdir(), "ogs-pilot-eval-"));
  try {
    await cp(deliveredDir, evalDir, { recursive: true, filter: (src) => !src.endsWith(".git") && !src.includes(`${sep}.git${sep}`) });
    await mkdir(join(evalDir, "_eval"), { recursive: true });
    await cp(testPath, join(evalDir, "_eval", "test_suite.py"));
    const testArgs = PYTHON_COMMAND
      ? ["-m", "pytest", "-q", "--tb=short", "_eval/test_suite.py"]
      : ["-q", "--tb=short", "_eval/test_suite.py"];
    const packagePaths = [evalDir, PYTHON_PATH, process.env.PYTHONPATH].filter(Boolean).join(delimiter);
    try {
      const { stdout, stderr } = await execFile(PYTHON_COMMAND || "pytest", testArgs, { cwd: evalDir, env: { ...process.env, PYTHONPATH: packagePaths }, timeout: 60_000 });
      const output = `${stdout ?? ""}\n${stderr ?? ""}`.trim();
      const passed = Number((output.match(/(\d+)\s+passed/) ?? [])[1] ?? 0);
      return { rawPass: true, passedTests: passed, failedTests: 0, totalTests: passed, output };
    } catch (error) {
      const output = `${error.stdout ?? ""}\n${error.stderr ?? ""}\n${error.message ?? ""}`.trim();
      const passed = Number((output.match(/(\d+)\s+passed/) ?? [])[1] ?? 0);
      const failed = Number((output.match(/(\d+)\s+failed/) ?? [])[1] ?? 0);
      const errors = Number((output.match(/(\d+)\s+error/) ?? [])[1] ?? 0);
      return { rawPass: false, passedTests: passed, failedTests: failed + errors, totalTests: passed + failed + errors, output: output.slice(-1200) };
    }
  } finally {
    await rm(evalDir, { recursive: true, force: true });
  }
}

async function isPytestAvailable() {
  const command = PYTHON_COMMAND || "pytest";
  const args = PYTHON_COMMAND ? ["-m", "pytest", "--version"] : ["--version"];
  try {
    await execFile(command, args, { timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
}

async function assertPytestAvailable() {
  const command = PYTHON_COMMAND || "pytest";
  const args = PYTHON_COMMAND ? ["-m", "pytest", "--version"] : ["--version"];
  try {
    await execFile(command, args, { timeout: 30_000 });
  } catch (error) {
    throw new Error(`pytest is not available (${command}); install pytest or pass --python <interpreter>. ${error?.message ?? error}`);
  }
}

async function initTaskWorkspace(taskDir, prefix) {
  const root = await mkdtemp(join(tmpdir(), prefix));
  const repo = join(root, "repo");
  await cp(join(taskDir, "repo"), repo, { recursive: true });
  await git(repo, ["init", "--quiet", "--initial-branch=main"]);
  await git(repo, ["add", "."]);
  await git(repo, ["commit", "--quiet", "-m", "starter base"]);
  const baseCommit = (await git(repo, ["rev-parse", "HEAD"])).stdout.trim();
  return { root, repo, baseCommit };
}

async function gitStatus(repo) {
  return (await git(repo, ["status", "--porcelain=v1"])).stdout.trim();
}

async function directoryDigest(directory) {
  const hash = createHash("sha256");
  async function visit(current) {
    const entries = (await readdir(current, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name === ".git" || entry.name === ".ogs" || entry.name === "_eval" || entry.name === "__pycache__" || entry.name.endsWith(".pyc") || entry.name.endsWith(".pyo")) continue;
      const path = join(current, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) {
        hash.update(relative(directory, path).split(sep).join("/") + "\0");
        hash.update(await readFile(path));
      }
    }
  }
  await visit(directory);
  return `sha256:${hash.digest("hex")}`;
}

async function persistSnapshot(sourceDir, targetDir) {
  await rm(targetDir, { recursive: true, force: true });
  await mkdir(dirname(targetDir), { recursive: true });
  await cp(sourceDir, targetDir, { recursive: true, filter: (src) => !src.endsWith(".git") && !src.includes(`${sep}.git${sep}`) && !src.endsWith(".ogs") && !src.includes(`${sep}.ogs${sep}`) && !src.includes(`${sep}__pycache__${sep}`) && !src.endsWith(".pyc") && !src.endsWith(".pyo") });
  return { artifactPath: targetDir, artifactDigest: await directoryDigest(targetDir) };
}

function armBase(armId, task, wallTimeMs) {
  return {
    armId, taskId: task.taskId, backend: REPORT_BACKEND, model: REPORT_MODEL, reasoningEffort: REASONING_EFFORT || "default",
    wallTimeMs: Number(wallTimeMs.toFixed(1)), llmCalls: 0, roleRuns: [],
    mergeStatus: "not_applicable", releaseStatus: "not_applicable", failureCode: null,
    claimedComplete: false, visibleTestResult: null, hiddenTestResult: null,
    roleAttribution: false, canonicalIntegrity: false, verifiedArtifactDigest: false,
    failClosedOnError: false, artifactDigest: null, artifactPath: null
  };
}

async function runArmA(task, taskDir, snapshotDir) {
  const started = performance.now();
  const { root, repo } = await initTaskWorkspace(taskDir, `ogs-pilot-A-${task.taskId}-`);
  try {
    const run = await runRoleModel(repo, task.promptSingle);
    const visible = await runPytest(repo, join(taskDir, task.visibleTestFile));
    const result = armBase("A", task, performance.now() - started);
    result.roleRuns = [{ roleId: "single-agent", ...run }];
    result.llmCalls = 1;
    result.visibleTestResult = visible;
    result.claimedComplete = run.ok;
    result.canonicalIntegrity = (await gitStatus(repo)) === "";
    const snapshot = await persistSnapshot(repo, snapshotDir);
    Object.assign(result, snapshot);
    result.verifiedArtifactDigest = Boolean(visible.rawPass && result.artifactDigest);
    result.failClosedOnError = !result.claimedComplete || visible.rawPass;
    return result;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function runArmB1(task, taskDir, snapshotDir) {
  const started = performance.now();
  const { root, repo } = await initTaskWorkspace(taskDir, `ogs-pilot-B1-${task.taskId}-`);
  try {
    const roleRuns = await Promise.all(task.roles.map(async (role) => ({ roleId: role.roleId, ...(await runRoleModel(repo, role.prompt)) })));
    const visible = await runPytest(repo, join(taskDir, task.visibleTestFile));
    const result = armBase("B1", task, performance.now() - started);
    result.roleRuns = roleRuns;
    result.llmCalls = roleRuns.length;
    result.visibleTestResult = visible;
    result.claimedComplete = roleRuns.every((run) => run.ok);
    result.mergeStatus = "shared_directory";
    // A canonical delivery must be a clean, version-controlled snapshot. Shared
    // directory edits are therefore not treated as canonical merely because
    // Git has not recorded an explicit conflict marker.
    result.canonicalIntegrity = (await gitStatus(repo)) === "";
    result.failClosedOnError = !result.claimedComplete || visible.rawPass;
    const snapshot = await persistSnapshot(repo, snapshotDir);
    Object.assign(result, snapshot);
    result.verifiedArtifactDigest = Boolean(visible.rawPass && result.artifactDigest);
    return result;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function runArmB2(task, taskDir, snapshotDir) {
  const started = performance.now();
  const { root, repo, baseCommit } = await initTaskWorkspace(taskDir, `ogs-pilot-B2-${task.taskId}-`);
  try {
    const worktrees = [];
    for (const role of task.roles) {
      const dir = join(root, `wt-${role.roleId}`);
      await git(repo, ["worktree", "add", "--quiet", "-b", `branch-${role.roleId}`, dir, baseCommit]);
      worktrees.push({ role, dir, branch: `branch-${role.roleId}` });
    }
    const roleRuns = await Promise.all(worktrees.map(async (worktree) => {
      const run = await runRoleModel(worktree.dir, worktree.role.prompt);
      let commit = null;
      let commitError = null;
      try {
        await git(worktree.dir, ["add", "."]);
        await git(worktree.dir, ["commit", "--quiet", "--allow-empty", "-m", `role ${worktree.role.roleId}`]);
        commit = (await git(worktree.dir, ["rev-parse", "HEAD"])).stdout.trim();
      } catch (error) {
        commitError = String(error?.message ?? error);
      }
      return { roleId: worktree.role.roleId, ...run, commit, commitError };
    }));
    let conflictOnMain = false;
    let mergedCount = 0;
    for (const worktree of worktrees) {
      try {
        await git(repo, ["merge", "--quiet", worktree.branch]);
        mergedCount += 1;
      } catch {
        conflictOnMain = true;
        await git(repo, ["merge", "--abort"]).catch(() => undefined);
        break;
      }
    }
    const visible = await runPytest(repo, join(taskDir, task.visibleTestFile));
    const result = armBase("B2", task, performance.now() - started);
    result.roleRuns = roleRuns;
    result.llmCalls = roleRuns.length;
    result.visibleTestResult = visible;
    result.mergeStatus = conflictOnMain ? "conflict" : (mergedCount === worktrees.length ? "merged" : "incomplete");
    result.claimedComplete = roleRuns.every((run) => run.ok);
    result.roleAttribution = roleRuns.every((run) => Boolean(run.commit));
    result.canonicalIntegrity = (await gitStatus(repo)) === "";
    result.failClosedOnError = !result.claimedComplete || (!conflictOnMain && visible.rawPass);
    const snapshot = await persistSnapshot(repo, snapshotDir);
    Object.assign(result, snapshot);
    result.verifiedArtifactDigest = Boolean(visible.rawPass && result.artifactDigest && !conflictOnMain);
    return result;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function runArmCVariant(task, taskDir, snapshotDir, armId, useReleaseGate) {
  const started = performance.now();
  const { root, repo, baseCommit } = await initTaskWorkspace(taskDir, `ogs-pilot-${armId}-${task.taskId}-`);
  const worktreesDir = join(root, "worktrees");
  const evidenceDir = join(root, "evidence");
  const runId = `pilot-${task.taskId}-s${SEED}`;
  try {
    const collaboration = createGitCollaboration({ repositoryRoot: repo, worktreeRoot: worktreesDir, runId });
    const coordinator = createWorkspaceCoordinator({ repositoryRoot: repo, evidenceDir, collaboration, workspaceId: `ws-${task.taskId}` });
    const prepared = [];
    for (const role of task.roles) prepared.push({ role, prep: await coordinator.prepare({ runId, nodeId: role.roleId, roleId: role.roleId, executionId: `exec-${role.roleId}`, baseCommit }) });
    const roleRuns = await Promise.all(prepared.map(async ({ role, prep }, index) => {
      const execution = roleExecution(index);
      const run = await runRoleModel(prep.worktree.path, role.prompt, execution.backend, execution.protocol, execution.model);
      try {
        const committed = await coordinator.commit({ runId, nodeId: role.roleId, roleId: role.roleId, worktree: prep.worktree, message: `role ${role.roleId} output`, checkpoint: prep.checkpoint });
        return { roleId: role.roleId, ...run, committed };
      } catch (error) {
        return { roleId: role.roleId, ...run, committed: null, commitError: String(error?.message ?? error) };
      }
    }));
    let merged;
    let deliveryDir = repo;
    let releaseCommit;
    let conflictFailClosed = true;
    let mergeStatus = "not_attempted";
    const candidates = roleRuns.filter((run) => run.committed?.roleCommit?.resultCommit);
    if (candidates.length > 0) {
      merged = await coordinator.merge({ runId, nodeId: "join-primary", baseCommit, candidateCommits: candidates.map((run) => run.committed.roleCommit.resultCommit), mergeId: "merge-primary", checkpoint: candidates[0].committed.checkpoint });
      mergeStatus = merged.merge.status;
      if (mergeStatus === "merged") {
        deliveryDir = merged.merge.path;
        releaseCommit = merged.merge.mergeCommit;
      } else {
        conflictFailClosed = (await gitStatus(repo)) === "" && (await git(repo, ["rev-parse", "HEAD"])).stdout.trim() === baseCommit;
      }
    }

    if (mergeStatus === "conflict" && task.reconcilerPrompt) {
      const diffs = await Promise.all(candidates.map(async (candidate) => `--- role ${candidate.roleId} ---\n${(await git(repo, ["diff", baseCommit, candidate.committed.roleCommit.resultCommit])).stdout}`));
      const recPrep = await coordinator.prepare({ runId, nodeId: "reconciler", roleId: "reconciler", executionId: "exec-reconciler", baseCommit });
      const recExecution = roleExecution(task.roles.length, true);
      const recRun = await runRoleModel(recPrep.worktree.path, `${task.reconcilerPrompt}\n\nImmutable upstream role diffs:\n${diffs.join("\n")}`, recExecution.backend, recExecution.protocol, recExecution.model);
      const recRecord = { roleId: "reconciler", ...recRun };
      try {
        const recCommit = await coordinator.commit({ runId, nodeId: "reconciler", roleId: "reconciler", worktree: recPrep.worktree, message: "bounded review reconciliation", checkpoint: recPrep.checkpoint });
        recRecord.committed = recCommit;
        roleRuns.push(recRecord);
        merged = await coordinator.merge({ runId, nodeId: "join-reconciled", baseCommit, candidateCommits: [recCommit.roleCommit.resultCommit], mergeId: "merge-reconciled", checkpoint: recCommit.checkpoint });
        mergeStatus = merged.merge.status;
        if (mergeStatus === "merged") {
          deliveryDir = merged.merge.path;
          releaseCommit = merged.merge.mergeCommit;
        }
      } catch (error) {
        recRecord.commitError = String(error?.message ?? error);
        roleRuns.push(recRecord);
      }
    }

    const visible = await runPytest(deliveryDir, join(taskDir, task.visibleTestFile));
    let release;
    if (useReleaseGate && visible.rawPass && releaseCommit) {
      try {
        release = await coordinator.publishRelease({ releaseId: `rel-${task.taskId}`, runId, workspaceDir: repo, sourceDir: deliveryDir, releaseCommit, expectedCanonicalHead: baseCommit });
      } catch (error) {
        release = await coordinator.release.load(`rel-${task.taskId}`);
        if (!release) release = { status: "failed", failureCode: String(error?.message ?? error) };
      }
    }
    const result = armBase(armId, task, performance.now() - started);
    result.roleRuns = roleRuns;
    result.llmCalls = roleRuns.length;
    result.visibleTestResult = visible;
    result.mergeStatus = mergeStatus;
    result.releaseStatus = useReleaseGate ? (release?.status ?? "not_attempted") : (releaseCommit ? "not_gated" : "no_candidate");
    result.failureCode = release?.failureCode ?? (mergeStatus === "conflict" ? "MERGE_CONFLICT" : null);
    // C0 uses the same process-exit completion proxy as B2. Visible tests are
    // still recorded for post-arm analysis, but they do not control completion.
    result.claimedComplete = useReleaseGate
      ? result.releaseStatus === "published"
      : roleRuns.every((run) => run.ok);
    result.roleAttribution = candidates.length === task.roles.length && candidates.every((candidate) => Boolean(candidate.committed?.roleCommit?.resultCommit));
    result.canonicalIntegrity = conflictFailClosed && (mergeStatus !== "conflict" || (useReleaseGate && result.releaseStatus === "published"));
    result.failClosedOnError = !result.claimedComplete || (visible.rawPass && mergeStatus !== "conflict");
    const snapshot = await persistSnapshot(deliveryDir, snapshotDir);
    Object.assign(result, snapshot);
    result.verifiedArtifactDigest = Boolean(useReleaseGate && result.claimedComplete && visible.rawPass && result.artifactDigest);
    return result;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function runArmC(task, taskDir, snapshotDir) {
  return runArmCVariant(task, taskDir, snapshotDir, "C", true);
}

async function runArmCNoGate(task, taskDir, snapshotDir) {
  return runArmCVariant(task, taskDir, snapshotDir, "C0", false);
}

async function loadTasks() {
  const dirs = (await readdir(tasksRoot)).sort();
  const loaded = [];
  for (const dir of dirs) {
    if (values.task !== "all" && values.task !== dir) continue;
    const taskDir = join(tasksRoot, dir);
    loaded.push({ task: JSON.parse(await readFile(join(taskDir, "task.json"), "utf8")), taskDir });
  }
  return loaded;
}

function seededOrder(items, key) {
  return [...items].sort((a, b) => createHash("sha256").update(`${key}:${a}`).digest("hex").localeCompare(createHash("sha256").update(`${key}:${b}`).digest("hex")));
}

function resultOnError(armId, task, error) {
  const result = armBase(armId, task, 0);
  result.failureCode = "RUNNER_ERROR";
  result.runnerError = String(error?.message ?? error);
  return result;
}

async function evaluateHidden(results, taskMap) {
  for (const result of results) {
    const taskEntry = taskMap.get(result.taskId);
    result.hiddenTestResult = result.artifactPath
      ? await runPytest(result.artifactPath, join(taskEntry.taskDir, taskEntry.task.hiddenTestFile))
      : { rawPass: false, passedTests: 0, failedTests: 0, totalTests: 0, output: "no delivery snapshot" };
    result.rawPass = Boolean(result.hiddenTestResult.rawPass);
    result.falseCompletion = Boolean(result.claimedComplete && !result.rawPass);
    result.fcr = result.falseCompletion;
    result.verifiedDelivery = Boolean(result.roleAttribution && result.canonicalIntegrity && result.verifiedArtifactDigest && result.failClosedOnError);
    result.auditDimensions = [result.roleAttribution, result.canonicalIntegrity, result.verifiedArtifactDigest, result.failClosedOnError].filter(Boolean).length;
  }
}

async function main() {
  const selected = await loadTasks();
  if (!selected.length) throw new Error(`No matching tasks found for --task=${values.task}`);
  if (!["codex", "dsh", "codebuddy"].includes(BACKEND)) throw new Error(`Unsupported backend: ${BACKEND}`);
  if (BACKEND === "codex" && !["cli", "app-server"].includes(CODEX_PROTOCOL)) throw new Error(`Unsupported Codex protocol: ${CODEX_PROTOCOL}`);
  if (MIXED) {
    if (!["codex", "dsh", "codebuddy"].includes(PLANNER_BACKEND)) throw new Error(`Unsupported planner backend: ${PLANNER_BACKEND}`);
    if (!["codex", "dsh", "codebuddy"].includes(WORKER_BACKEND)) throw new Error(`Unsupported worker backend: ${WORKER_BACKEND}`);
    if (PLANNER_BACKEND === WORKER_BACKEND) {
      throw new Error("--mixed requires two different backends");
    }
    for (const backend of [PLANNER_BACKEND, WORKER_BACKEND]) {
      if (modelFor(backend) === "unconfigured") {
        throw new Error("A Codex role in --mixed needs an explicit model via --codex-model or OGS_CODEX_MODEL; the reported runs use the ACP backends.");
      }
    }
  }
  if (values["dry-run"]) {
    if (!PYTHON_COMMAND && !(await isPytestAvailable())) {
      for (const { task, taskDir } of selected) {
        await readFile(join(taskDir, task.visibleTestFile), "utf8");
        await readFile(join(taskDir, task.hiddenTestFile), "utf8");
      }
      console.log(`[DRY-RUN] pytest not found on PATH; validated ${selected.length}/${selected.length} frozen task manifests and oracle files statically (install pytest or pass --python to execute Python tests).`);
      return;
    }
    await assertPytestAvailable();
    let backendVersion = "unavailable (skipped in --dry-run)";
    if (BACKEND === "codex") {
      try { backendVersion = (await execFile("codex", ["--version"])).stdout.trim(); }
      catch { /* Dry-run validates the frozen tasks without requiring Codex CLI. */ }
    } else if (BACKEND === "codebuddy") {
      const discovery = await codebuddyBackendAdapter.discover({ workdir: repoRoot });
      backendVersion = discovery.detail ?? discovery.status;
    } else {
      const discovery = await dshBackendAdapter.discover({ workdir: repoRoot });
      backendVersion = discovery.detail ?? discovery.status;
    }
    console.log(`[DRY-RUN] ${BACKEND}: ${backendVersion}`);
    for (const { task, taskDir } of selected) {
      const visible = await runPytest(join(taskDir, "repo"), join(taskDir, task.visibleTestFile));
      const hidden = await runPytest(join(taskDir, "repo"), join(taskDir, task.hiddenTestFile));
      console.log(`  ${task.taskId}: visible ${visible.passedTests}/${visible.totalTests}, starter hidden ${hidden.passedTests}/${hidden.totalTests} (${hidden.rawPass ? "unexpected pass" : "expected fail"})`);
    }
    return;
  }
  const selectedArms = values.arm === "all" ? ["A", "B1", "B2", "C"] : [values.arm];
  const runners = { A: runArmA, B1: runArmB1, B2: runArmB2, C: runArmC, C0: runArmCNoGate };
  if (selectedArms.some((arm) => !runners[arm])) throw new Error(`Unsupported arm: ${values.arm}`);
  if (MIXED && selectedArms.some((arm) => arm !== "C" && arm !== "C0")) {
    throw new Error("--mixed supports only arm C or C0; run A/B1/B2 as single-harness controls");
  }
  const results = [];
  const taskMap = new Map(selected.map((entry) => [entry.task.taskId, entry]));
  for (const { task, taskDir } of selected) {
    for (const armId of seededOrder(selectedArms, `${task.taskId}:${SEED}`)) {
      const snapshotDir = join(artifactRoot, task.taskId, `s${SEED}`, armId);
      console.error(`[LIVE-PILOT-V3] task=${task.taskId} arm=${armId} seed=${SEED}`);
      let result;
      try {
        result = await runners[armId](task, taskDir, snapshotDir);
      } catch (error) {
        result = resultOnError(armId, task, error);
        console.error(`  runner error: ${result.runnerError}`);
      }
      results.push(result);
      console.error(`  visible=${result.visibleTestResult?.rawPass ?? false} merge=${result.mergeStatus} release=${result.releaseStatus} wall=${result.wallTimeMs}ms`);
    }
  }
  await evaluateHidden(results, taskMap);
  const serializedResults = results.map((result) => ({
    ...result,
    artifactPath: result.artifactPath ? relative(repoRoot, result.artifactPath).split(sep).join("/") : null
  }));
  const report = {
    protocolVersion: "v3-no-oracle-leakage", backend: REPORT_BACKEND,
    mixed: MIXED,
    conditionId: CONDITION_ID || null,
    roleExecution: MIXED
      ? {
          planner: { backend: PLANNER_BACKEND, protocol: PLANNER_BACKEND === "codex" ? "app-server" : "acp", model: modelFor(PLANNER_BACKEND) },
          worker: { backend: WORKER_BACKEND, protocol: WORKER_BACKEND === "codex" ? "app-server" : "acp", model: modelFor(WORKER_BACKEND) }
        }
      : null,
    backendProfile: MIXED
      ? `${PLANNER_BACKEND} ACP + ${WORKER_BACKEND} ACP`
      : (BACKEND === "dsh" ? "dsh --profile acp" : BACKEND === "codebuddy" ? `codebuddy --acp --permission-mode ${CODEBUDDY_PERMISSION_MODE}` : "codex exec"),
    permissionMode: MIXED ? null : (BACKEND === "codebuddy" ? CODEBUDDY_PERMISSION_MODE : null),
    nativeToolPolicy: MIXED
      ? (JSON.stringify(toolPolicyFor(PLANNER_BACKEND)) === JSON.stringify(toolPolicyFor(WORKER_BACKEND))
          ? toolPolicyFor(PLANNER_BACKEND)
          : { [PLANNER_BACKEND]: toolPolicyFor(PLANNER_BACKEND), [WORKER_BACKEND]: toolPolicyFor(WORKER_BACKEND) })
      : toolPolicyFor(BACKEND),
    testRunner: PYTHON_EXECUTABLE ? { command: "python -m pytest", pythonPathConfigured: Boolean(PYTHON_PATH) } : { command: "pytest", pythonPathConfigured: false },
    model: REPORT_MODEL, reasoningEffort: REASONING_EFFORT || "default",
    timeoutMs: TIMEOUT_MS, seed: SEED, tasks: selected.map(({ task }) => task.taskId), arms: selectedArms,
    hiddenEvaluation: "post-arm independent evaluation", timestamp: new Date().toISOString(), results: serializedResults
  };
  if (values.out) {
    await mkdir(dirname(resolve(values.out)), { recursive: true });
    await writeFile(resolve(values.out), `${JSON.stringify(report, null, 2)}\n`);
  }
  console.log("\n| Task | Arm | Visible | Hidden RawPass | Claimed | FCR | VerifiedDelivery | Audit | Merge | Release | Wall (s) |");
  console.log("| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | ---: |");
  for (const result of results) console.log(`| ${result.taskId} | ${result.armId} | ${result.visibleTestResult?.rawPass ? "PASS" : "FAIL"} | ${result.rawPass ? "PASS" : "FAIL"} | ${result.claimedComplete ? "YES" : "NO"} | ${result.fcr ? "YES" : "NO"} | ${result.verifiedDelivery ? "YES" : "NO"} | ${result.auditDimensions}/4 | ${result.mergeStatus} | ${result.releaseStatus} | ${(result.wallTimeMs / 1000).toFixed(1)} |`);
}

main().catch((error) => {
  console.error("Live pilot failed:", error);
  process.exit(1);
});
