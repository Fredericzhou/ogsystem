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

function makeExecutor(windows) {
  return {
    async start() {},
    async execute(request) {
      const startedAt = performance.now();
      await sleep(100);
      const endedAt = performance.now();
      windows.push({ roleId: request.roleId, startedAt, endedAt });
      return {
        exitCode: 0,
        stdout: JSON.stringify({ event: "READY", content: `completed ${request.roleId}` }),
        stderr: "",
        args: [],
        sessionId: `test-session-${request.roleId}`,
        messageId: `test-message-${request.roleId}`,
        modelId: request.binding.kind === "model" ? request.binding.modelId : undefined,
        backend: request.binding.kind === "model" ? request.binding.backend : undefined
      };
    },
    async abortSession() {},
    getServerMetadata() { return {}; },
    async close() {}
  };
}

async function createFixture(repoRoot) {
  const tempRoot = await mkdtemp(join(tmpdir(), "ogs-branch-concurrency-"));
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
    execution: { maxInFlight: 3 }
  }), "utf8");
  const setup = await prepareRuntimeSetup({
    systemPath: resolve(repoRoot, "examples", "medical-quorum-consultation", "system.mmd"),
    lawsPath: resolve(repoRoot, "examples", "medical-quorum-consultation", "laws.json"),
    userProfilePath: join(tempRoot, "user-profile.json"),
    runtimeConfigPath: join(tempRoot, ".ogs", "runtime.json"),
    workdir: tempRoot,
    prompt: "Measure bounded branch execution concurrency.",
    runId: "branch-concurrency-test"
  });
  return { tempRoot, setup };
}

async function executeMeasuredRun(maxInFlight) {
  const repoRoot = process.cwd();
  const { tempRoot, setup } = await createFixture(repoRoot);
  const windows = [];
  const executor = makeExecutor(windows);
  const initialState = createInitialGraphState({
    plan: setup.plan,
    prompt: "Measure bounded branch execution concurrency.",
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
      prompt: "Measure bounded branch execution concurrency.",
      initialState,
      errorFlowRoutingEnabled: false,
      logRun: false,
      runtimeServices,
      maxInFlight
    });
    const persistedState = JSON.parse(await readFile(join(setup.runContext.runDir, "control", "versioned-state.json"), "utf8"));
    const events = (await readFile(setup.runContext.eventsPath, "utf8"))
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const dispatchSummary = events.find((event) => event.type === "branch_dispatch_summary");
    return { result, windows, persistedStatus: persistedState.snapshot.state.status, dispatchSummary, events, eventTypes: events.map((event) => event.type ?? event.eventType) };
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

function specialistWindows(windows) {
  return windows.filter((window) => [
    "diagnosis-cardiology",
    "diagnosis-neurology",
    "diagnosis-imaging"
  ].includes(window.roleId));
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

test("maxInFlight bounds overlapping branch execution and preserves a serial commit frontier", async () => {
  const { result, windows, persistedStatus, dispatchSummary, eventTypes, events } = await executeMeasuredRun(2);
  assert.equal(result.status, "done", result.error || "graph run failed");
  const branchWindows = specialistWindows(windows);
  assert.equal(branchWindows.length, 3);
  assert.equal(peakConcurrency(branchWindows) <= 2, true);
  const overlap = branchWindows.some((left, leftIndex) => branchWindows.some((right, rightIndex) =>
    leftIndex < rightIndex && left.startedAt < right.endedAt && right.startedAt < left.endedAt
  ));
  assert.equal(overlap, true, "expected specialist model calls to overlap");
  assert.equal(persistedStatus, "done");
  assert.ok(dispatchSummary, eventTypes.join(","));
  assert.equal(dispatchSummary.configuredMaxInFlight, 2);
  assert.equal(dispatchSummary.peakModelExecutions <= 2, true);
  assert.equal(dispatchSummary.physicalConcurrencyObserved, true);
  const commitSequences = events
    .filter((event) => event.type === "branch_commit_linearized")
    .map((event) => event.commitSequence);
  assert.equal(commitSequences.every((sequence, index) => index === 0 || sequence > commitSequences[index - 1]), true);
});

test("maxInFlight one keeps model calls serial", async () => {
  const { result, windows, persistedStatus, dispatchSummary, eventTypes } = await executeMeasuredRun(1);
  assert.equal(result.status, "done", result.error || "graph run failed");
  const branchWindows = specialistWindows(windows);
  assert.equal(branchWindows.length, 3);
  assert.equal(peakConcurrency(branchWindows), 1);
  assert.equal(persistedStatus, "done");
  assert.ok(dispatchSummary, eventTypes.join(","));
  assert.equal(dispatchSummary.configuredMaxInFlight, 1);
  assert.equal(dispatchSummary.peakModelExecutions, 1);
  assert.equal(dispatchSummary.physicalConcurrencyObserved, false);
  assert.ok(eventTypes.includes("branch_commit_linearized"));
});
