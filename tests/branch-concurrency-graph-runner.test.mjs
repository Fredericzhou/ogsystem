import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { createFilesystemRuntimeServices } from "../dist/runtime/filesystem-runtime-services.js";
import { runSystemWithGraphRunner } from "../dist/runtime/graph-runner.js";
import { createInitialGraphState } from "../dist/runtime/graph-runtime-state.js";
import { prepareRuntimeSetup } from "../dist/runtime/runtime-setup.js";

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function deterministicDelay(roleId) {
  return 15 + [...roleId].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 35;
}

function makeExecutor(windows, failureRoleId) {
  return {
    async start() {},
    async execute(request) {
      const startedAt = performance.now();
      await sleep(deterministicDelay(request.roleId));
      const endedAt = performance.now();
      windows.push({ roleId: request.roleId, startedAt, endedAt });
      if (request.roleId === failureRoleId) {
        throw new Error(`synthetic backend failure for ${request.roleId}`);
      }
      return {
        exitCode: 0,
        stdout: JSON.stringify({ event: "READY", content: `completed ${request.roleId}` }),
        stderr: "",
        args: [],
        sessionId: `integration-session-${request.roleId}`,
        messageId: `integration-message-${request.roleId}`,
        modelId: request.binding.kind === "model" ? request.binding.modelId : undefined,
        backend: request.binding.kind === "model" ? request.binding.backend : undefined
      };
    },
    async abortSession() {},
    getServerMetadata() { return {}; },
    async close() {}
  };
}

async function createFixture(repoRoot, runId) {
  const tempRoot = await mkdtemp(join(tmpdir(), "ogs-graph-runner-stress-"));
  await mkdir(join(tempRoot, ".ogs"), { recursive: true });
  await symlink(resolve(repoRoot, "og-roles"), join(tempRoot, "og-roles"), "dir");
  await symlink(resolve(repoRoot, ".ogs", "model-catalog.json"), join(tempRoot, ".ogs", "model-catalog.json"));
  await symlink(resolve(repoRoot, "examples", "medical-quorum-consultation", ".ogs", "execution-bindings.json"), join(tempRoot, ".ogs", "execution-bindings.json"));
  await symlink(resolve(repoRoot, "examples", "medical-quorum-consultation", "user-profile.json"), join(tempRoot, "user-profile.json"));
  await writeFile(join(tempRoot, ".ogs", "runtime.json"), JSON.stringify({
    configVersion: "2",
    executor: "opencode",
    roleRepo: "./og-roles",
    runsDir: ".ogs/runs",
    execution: { maxInFlight: 8 }
  }), "utf8");
  const setup = await prepareRuntimeSetup({
    systemPath: resolve(repoRoot, "examples", "medical-quorum-consultation", "system.mmd"),
    lawsPath: resolve(repoRoot, "examples", "medical-quorum-consultation", "laws.json"),
    userProfilePath: join(tempRoot, "user-profile.json"),
    runtimeConfigPath: join(tempRoot, ".ogs", "runtime.json"),
    workdir: tempRoot,
    prompt: "Exercise real Graph Runner branch concurrency.",
    runId
  });
  return { tempRoot, setup };
}

async function executeGraphRun({ maxInFlight, failureRoleId, runId }) {
  const repoRoot = process.cwd();
  const { tempRoot, setup } = await createFixture(repoRoot, runId);
  const windows = [];
  const executor = makeExecutor(windows, failureRoleId);
  const initialState = createInitialGraphState({
    plan: setup.plan,
    prompt: "Exercise real Graph Runner branch concurrency.",
    runId: setup.runContext.runId
  });
  const runtimeServices = createFilesystemRuntimeServices({
    context: setup.runContext,
    initialState,
    irDigest: setup.semanticIRDigest ?? "none"
  });
  try {
    const result = await runSystemWithGraphRunner({
      plan: setup.plan,
      effectiveLaw: setup.effectiveLaw,
      contractPlan: setup.contractPlan,
      compilerSnapshot: setup.compilerSnapshot,
      profilesById: setup.profilesById,
      toolsByRef: setup.toolsByRef,
      userProfile: setup.userProfile,
      workdir: setup.targetDir,
      commandBaseDir: tempRoot,
      rolePackagesByRoleId: setup.rolePackagesByRoleId,
      runContext: setup.runContext,
      executor,
      prompt: "Exercise real Graph Runner branch concurrency.",
      initialState,
      errorFlowRoutingEnabled: false,
      logRun: false,
      runtimeServices,
      maxInFlight
    });
    const state = JSON.parse(await readFile(join(setup.runContext.runDir, "control", "versioned-state.json"), "utf8"));
    const events = (await readFile(setup.runContext.eventsPath, "utf8"))
      .trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
    return { result, windows, state: state.snapshot.state, events };
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

function peakConcurrency(windows) {
  const points = windows.flatMap((window) => [
    { at: window.startedAt, delta: 1 },
    { at: window.endedAt, delta: -1 }
  ]).sort((left, right) => left.at - right.at || left.delta - right.delta);
  let active = 0;
  return points.reduce((peak, point) => {
    active += point.delta;
    return Math.max(peak, active);
  }, 0);
}

for (const maxInFlight of [2, 4, 8]) {
  test(`real Graph Runner respects maxInFlight=${maxInFlight} with deterministic delays`, async () => {
    const { result, windows, state, events } = await executeGraphRun({
      maxInFlight,
      runId: `graph-runner-stress-${maxInFlight}`
    });
    assert.equal(result.status, "done", result.error || "graph run failed");
    const specialistWindows = windows.filter((window) => [
      "diagnosis-cardiology", "diagnosis-neurology", "diagnosis-imaging"
    ].includes(window.roleId));
    assert.equal(specialistWindows.length, 3);
    assert.equal(peakConcurrency(specialistWindows) <= Math.min(maxInFlight, 3), true);
    assert.equal(state.status, "done");
    assert.equal(state.nextCommitSequence > 1, true);
    const summary = events.find((event) => event.type === "branch_dispatch_summary");
    assert.equal(summary.configuredMaxInFlight, maxInFlight);
    assert.equal(summary.peakModelExecutions <= Math.min(maxInFlight, 3), true);
  });
}

test("real Graph Runner preserves sibling results when one model branch fails", async () => {
  const { result, windows, state, events } = await executeGraphRun({
    maxInFlight: 3,
    failureRoleId: "diagnosis-neurology",
    runId: "graph-runner-stress-failure"
  });
  assert.equal(result.status, "failed");
  assert.equal(state.status, "failed");
  assert.equal(windows.filter((window) => [
    "diagnosis-cardiology", "diagnosis-neurology", "diagnosis-imaging"
  ].includes(window.roleId)).length, 3);
  assert.equal(events.some((event) => event.type === "branch_dispatch_summary"), true);
  assert.equal(events.some((event) => event.type === "branch_commit_linearized"), true);
  assert.equal(events.some((event) => event.type === "audit" && event.roleId === "diagnosis-neurology" && event.status === "failed"), true);
});
