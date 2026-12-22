import assert from "node:assert/strict";
import test from "node:test";
import { createScheduleUseCases } from "../application/schedule-use-cases.mjs";
import { createFileScheduleStore } from "../infrastructure/file-schedule-store.mjs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

function harness() {
  const projects = new Map();
  const rootPromise = mkdtemp(join(tmpdir(), "ogs-schedule-"));
  return { projects, rootPromise };
}

test("Schedule store persists schemaVersion 1 with atomic replacement", async () => {
  const { rootPromise } = harness();
  const root = await rootPromise;
  try {
    const store = createFileScheduleStore({ projectsRoot: root });
    await store.writeSchedules("project-1", { schedules: [{ scheduleId: "schedule-1", taskId: "task-1" }] });
    assert.deepEqual(await store.readSchedules("project-1"), { schemaVersion: 1, schedules: [{ scheduleId: "schedule-1", taskId: "task-1" }] });
    const raw = JSON.parse(await readFile(join(root, "project-1", ".site", "schedules.json"), "utf8"));
    assert.equal(raw.schemaVersion, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Schedule store cleans abandoned temp files and projects corruption diagnostics", async () => {
  const { rootPromise } = harness();
  const root = await rootPromise;
  try {
    const directory = join(root, "project-1", ".site");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "schedules.json.orphan.tmp"), "partial");
    await writeFile(join(directory, "schedules.json"), "not-json");
    const store = createFileScheduleStore({ projectsRoot: root });
    await assert.rejects(store.readSchedules("project-1"), /not valid JSON/);
    assert.equal(await readFile(join(directory, "schedules.diagnostic.json"), "utf8").then((value) => value.includes("SCHEDULE_FILE_CORRUPT")), true);
    await assert.rejects(readFile(join(directory, "schedules.json.orphan.tmp"), "utf8"), { code: "ENOENT" });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Schedule tick launches a due occurrence once and advances a once schedule", async () => {
  const { rootPromise } = harness();
  const root = await rootPromise;
  try {
    const project = {
      projectId: "project-1", projectType: "collaboration",
      taskRecords: [{ taskId: "task-1", status: "queued", currentRunId: null }]
    };
    let starts = 0;
    const useCases = createScheduleUseCases({
      projectStore: {
        async getProject() { return project; },
        async withProjectWriteLock(_id, _operation, action) { return action(); }
      },
      scheduleStore: createFileScheduleStore({ projectsRoot: root }),
      async startProjectTask(_projectId, _taskId, options) { starts += 1; return { currentRunId: "run-1", options }; },
      async listProjects() { return [project]; },
      now: () => new Date("2026-12-22T10:00:00.000Z")
    });
    await useCases.createSchedule("project-1", "task-1", {
      kind: "once", timezone: "UTC", runAt: "2026-12-22T09:59:00.000Z"
    });
    const first = await useCases.tickSchedules(new Date("2026-12-22T10:00:00.000Z"));
    const second = await useCases.tickSchedules(new Date("2026-12-22T10:00:01.000Z"));
    assert.equal(starts, 1);
    assert.equal(first[0].status, "started");
    assert.deepEqual(second, []);
    const schedules = await useCases.listSchedules("project-1", "task-1");
    assert.equal(schedules[0].enabled, false);
    assert.equal(schedules[0].lastRunId, "run-1");
    assert.equal(schedules[0].occurrences[0].status, "started");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Schedule tick records blocked occurrences when the Project execution slot is occupied", async () => {
  const { rootPromise } = harness();
  const root = await rootPromise;
  try {
    const project = {
      projectId: "project-1", projectType: "collaboration",
      taskRecords: [{ taskId: "task-1", status: "running", currentRunId: "run-active" }]
    };
    const useCases = createScheduleUseCases({
      projectStore: { async getProject() { return project; }, async withProjectWriteLock(_id, _operation, action) { return action(); } },
      scheduleStore: createFileScheduleStore({ projectsRoot: root }),
      async startProjectTask() { throw new Error("must not start a blocked Task"); },
      async listProjects() { return [project]; },
      now: () => new Date("2026-12-22T10:00:00.000Z")
    });
    await useCases.createSchedule("project-1", "task-1", { kind: "once", timezone: "UTC", runAt: "2026-12-22T09:59:00.000Z" });
    await useCases.tickSchedules(new Date("2026-12-22T10:00:00.000Z"));
    const [schedule] = await useCases.listSchedules("project-1", "task-1");
    assert.equal(schedule.lastResult, "blocked");
    assert.equal(schedule.occurrences[0].status, "blocked");
    assert.equal(schedule.enabled, false);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Schedule scan is serialized and does not launch one occurrence twice", async () => {
  const { rootPromise } = harness();
  const root = await rootPromise;
  try {
    const project = { projectId: "project-1", projectType: "collaboration", taskRecords: [{ taskId: "task-1", status: "queued", currentRunId: null }] };
    let starts = 0;
    const useCases = createScheduleUseCases({
      projectStore: { async getProject() { return project; }, async withProjectWriteLock(_id, _operation, action) { return action(); } },
      scheduleStore: createFileScheduleStore({ projectsRoot: root }),
      async startProjectTask() { starts += 1; await new Promise((resolve) => setTimeout(resolve, 20)); return { currentRunId: "run-1" }; },
      now: () => new Date("2026-12-22T10:00:00.000Z")
    });
    await useCases.createSchedule("project-1", "task-1", { kind: "once", timezone: "UTC", runAt: "2026-12-22T09:59:00.000Z" });
    await Promise.all([useCases.scanDue(new Date("2026-12-22T10:00:00.000Z")), useCases.scanDue(new Date("2026-12-22T10:00:00.000Z"))]);
    assert.equal(starts, 1);
    assert.equal((await useCases.listSchedules("project-1", "task-1"))[0].occurrences[0].status, "started");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Schedule startup marks a due occurrence missed instead of backfilling it", async () => {
  const { rootPromise } = harness();
  const root = await rootPromise;
  try {
    const project = { projectId: "project-1", projectType: "collaboration", taskRecords: [{ taskId: "task-1", status: "queued", currentRunId: null }] };
    let starts = 0;
    const useCases = createScheduleUseCases({
      projectStore: { async getProject() { return project; }, async withProjectWriteLock(_id, _operation, action) { return action(); } },
      scheduleStore: createFileScheduleStore({ projectsRoot: root }),
      async startProjectTask() { starts += 1; return { currentRunId: "run-1" }; },
      now: () => new Date("2026-12-22T10:00:00.000Z")
    });
    await useCases.createSchedule("project-1", "task-1", { kind: "once", timezone: "UTC", runAt: "2026-12-22T09:59:00.000Z" });
    const result = await useCases.scanDue({ at: new Date("2026-12-22T10:00:00.000Z"), startup: true });
    assert.equal(starts, 0);
    assert.equal(result[0].status, "missed");
    assert.equal((await useCases.listSchedules("project-1", "task-1"))[0].occurrences[0].reason, "SERVICE_RESTARTED");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Schedule updates and deletes enforce the Task path owner", async () => {
  const { rootPromise } = harness();
  const root = await rootPromise;
  try {
    const project = {
      projectId: "project-1", projectType: "collaboration",
      taskRecords: [
        { taskId: "task-1", status: "queued", currentRunId: null },
        { taskId: "task-2", status: "queued", currentRunId: null }
      ]
    };
    const useCases = createScheduleUseCases({
      projectStore: { async getProject() { return project; }, async withProjectWriteLock(_id, _operation, action) { return action(); } },
      scheduleStore: createFileScheduleStore({ projectsRoot: root }),
      async startProjectTask() { return { currentRunId: "run-1" }; }
    });
    const schedule = await useCases.createSchedule("project-1", "task-1", {
      kind: "daily", timezone: "UTC", timeOfDay: "09:00"
    });
    await assert.rejects(
      () => useCases.updateSchedule("project-1", schedule.scheduleId, { enabled: false }, "task-2"),
      /SCHEDULE_TASK_MISMATCH/
    );
    await assert.rejects(
      () => useCases.deleteSchedule("project-1", schedule.scheduleId, "task-2"),
      /SCHEDULE_TASK_MISMATCH/
    );
    assert.equal((await useCases.listSchedules("project-1", "task-1")).length, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});
