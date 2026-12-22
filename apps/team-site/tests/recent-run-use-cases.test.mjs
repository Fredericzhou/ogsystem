import assert from "node:assert/strict";
import test from "node:test";
import { createRecentRunUseCases } from "../application/recent-run-use-cases.mjs";

test("Task attempts are read from the Task runIds list without the recent-runs cap", async () => {
  const runIds = Array.from({ length: 205 }, (_, index) => `run-${index + 1}`);
  const useCases = createRecentRunUseCases({
    listProjects: async () => [{
      projectId: "project-1",
      projectType: "collaboration",
      name: "Project",
      taskRecords: [{
        taskId: "task-1",
        taskNumber: 1,
        input: "Research",
        teamId: "team-1",
        teamVersionId: "version-1",
        teamName: "Research",
        currentRunId: runIds.at(-1),
        runIds,
        status: "completed",
        updatedAt: "2026-12-22T00:00:00Z",
        outputSummary: "Done"
      }]
    }],
    runArtifactStore: {
      async readRunArtifacts(_projectId, _taskId, runId) {
        const attemptNumber = Number(runId.slice(4));
        return { state: { status: "completed", attemptNumber, updatedAt: `2026-12-22T00:${String(attemptNumber % 60).padStart(2, "0")}:00Z` }, plan: { executionPolicy: { mode: "sandbox" } } };
      }
    }
  });

  const attempts = await useCases.listTaskAttempts("project-1", "task-1");
  assert.equal(attempts.length, 205);
  assert.equal(attempts[0].runId, "run-1");
  assert.equal(attempts.at(-1).runId, "run-205");
});
