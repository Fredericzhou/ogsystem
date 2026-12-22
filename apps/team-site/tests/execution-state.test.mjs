import assert from "node:assert/strict";
import test from "node:test";
import { canTransitionRun, canTransitionTask, getAllowedActions, getAllowedTaskActions, getStatusLabel, isKnownTaskStatus, taskHasActiveExecution } from "../domain/execution-state.mjs";

test("Task allowed actions are derived from the shared status contract", () => {
  assert.deepEqual(getAllowedTaskActions("queued"), ["start", "cancel", "delete"]);
  assert.deepEqual(getAllowedTaskActions("paused"), ["resume", "review", "cancel", "delete"]);
  assert.deepEqual(getAllowedTaskActions("failed"), ["retry", "delete"]);
  assert.deepEqual(getAllowedTaskActions("completed"), ["delete"]);
  assert.deepEqual(getAllowedTaskActions("unknown"), []);
  assert.deepEqual(getAllowedActions({ status: "running" }), ["pause", "cancel", "delete"]);
  assert.deepEqual(getAllowedActions({ kind: "run", runId: "run-1", status: "running" }), ["pause", "cancel"]);
});

test("shared execution state exposes Task and Run transition contracts", () => {
  assert.equal(canTransitionTask("queued", "planning"), true);
  assert.equal(canTransitionTask("completed", "running"), false);
  assert.equal(canTransitionRun("running", "failed"), true);
  assert.equal(canTransitionRun("completed", "running"), false);
  assert.equal(getStatusLabel({ status: "paused" }), "paused");
  assert.equal(getStatusLabel("running"), "running");
});

test("Task execution activity is independent from action presentation", () => {
  assert.equal(taskHasActiveExecution({ status: "running" }), true);
  assert.equal(taskHasActiveExecution({ status: "completed" }), false);
  assert.equal(taskHasActiveExecution({ status: "running", deletedAt: "2026-12-22T00:00:00Z" }), false);
  assert.equal(isKnownTaskStatus("pause_requested"), true);
  assert.equal(isKnownTaskStatus("scheduled"), false);
});
