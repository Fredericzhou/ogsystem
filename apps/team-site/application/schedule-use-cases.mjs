import { ACTIVE_RUN_STATUSES } from "../domain/contracts.mjs";
import { advanceSchedule, normalizeSchedule } from "../domain/schedule.mjs";

function findSchedule(items, scheduleId) {
  const schedule = items.find((item) => item.scheduleId === scheduleId);
  if (!schedule) throw new Error("SCHEDULE_NOT_FOUND: schedule does not exist.");
  return schedule;
}

export function createScheduleUseCases({ scheduleStore, projectStore, startProjectTask, now = () => new Date() } = {}) {
  if (!scheduleStore || typeof scheduleStore.list !== "function" || typeof scheduleStore.mutate !== "function") throw new TypeError("Schedule use cases require a schedule store.");
  if (typeof projectStore?.getProject !== "function" || typeof startProjectTask !== "function") throw new TypeError("Schedule use cases require project reads and task execution.");
  let scanInFlight;
  const readTask = async (projectId, taskId) => {
    const project = await projectStore.getProject(projectId);
    const task = (project.taskRecords || []).find((item) => item.taskId === taskId && !item.deletedAt);
    if (!task) throw new Error("TASK_NOT_FOUND: task does not exist.");
    return task;
  };
  const listSchedules = async (projectId, taskId) => (await scheduleStore.list(projectId)).filter((item) => !taskId || item.taskId === taskId);
  const createSchedule = async (projectId, taskId, input) => {
    await readTask(projectId, taskId);
    const created = new Date(now());
    const scheduleId = String(input?.scheduleId || `schedule-${created.getTime()}-${Math.random().toString(36).slice(2, 10)}`);
    const schedule = normalizeSchedule({ ...input, scheduleId, taskId }, { scheduleId, taskId, now: created });
    return scheduleStore.create(projectId, { ...schedule, createdAt: created.toISOString(), updatedAt: created.toISOString() });
  };
  const assertTaskOwnership = (schedule, taskId) => {
    if (taskId && schedule.taskId !== taskId) throw new Error("SCHEDULE_TASK_MISMATCH: schedule does not belong to this task.");
  };
  const updateSchedule = async (projectId, scheduleId, patch, taskId) => {
    const current = findSchedule(await scheduleStore.list(projectId), scheduleId);
    assertTaskOwnership(current, taskId);
    const next = normalizeSchedule({ ...current, ...patch }, { scheduleId, taskId: current.taskId, now: new Date(now()) });
    return scheduleStore.replace(projectId, scheduleId, { ...next, updatedAt: new Date().toISOString() });
  };
  const deleteSchedule = async (projectId, scheduleId, taskId) => {
    const current = findSchedule(await scheduleStore.list(projectId), scheduleId);
    assertTaskOwnership(current, taskId);
    return scheduleStore.remove(projectId, scheduleId);
  };
  const tickSchedules = async (at = now(), { startup = false } = {}) => {
    const timestamp = new Date(at);
    const candidates = (await scheduleStore.listAll()).filter((item) => item.enabled && item.nextRunAt && Date.parse(item.nextRunAt) <= timestamp.getTime());
    const results = [];
    for (const schedule of candidates) {
      const occurrenceAtUtc = schedule.nextRunAt;
      const idempotencyKey = `schedule:${schedule.scheduleId}:${occurrenceAtUtc}`;
      const task = await readTask(schedule.projectId, schedule.taskId).catch((error) => {
        if (String(error?.message || "").startsWith("TASK_NOT_FOUND:")) return null;
        throw error;
      });
      const attempt = task?.attemptRequests?.[idempotencyKey];
      const existingOccurrence = (schedule.occurrences || []).find((entry) => entry.occurrenceAtUtc === occurrenceAtUtc);
      if (existingOccurrence?.status === "started" || ["blocked", "missed", "failed"].includes(existingOccurrence?.status)) continue;
      // A process can die after the occurrence is claimed but before the
      // Task write becomes visible. Recover a persisted attempt first. This
      // keeps restart recovery idempotent and avoids launching the same
      // occurrence twice.
      if (existingOccurrence?.status === "launching" && attempt?.runId) {
        await scheduleStore.mutate(schedule.projectId, "schedule-occurrence-recover", (items) => {
          const current = findSchedule(items, schedule.scheduleId);
          const occurrence = current.occurrences?.find((entry) => entry.occurrenceAtUtc === occurrenceAtUtc);
          if (occurrence?.status === "launching") {
            occurrence.status = "started";
            occurrence.runId = attempt.runId;
            occurrence.recoveredAt = timestamp.toISOString();
            current.lastRunId = attempt.runId;
            current.lastResult = "started";
            Object.assign(current, advanceSchedule(current, timestamp));
            current.updatedAt = timestamp.toISOString();
          }
        });
        results.push({ scheduleId: schedule.scheduleId, status: "started", runId: attempt.runId, recovered: true });
        continue;
      }
      if (startup && !attempt) {
        await scheduleStore.mutate(schedule.projectId, "schedule-occurrence-startup-missed", (items) => {
          const current = findSchedule(items, schedule.scheduleId);
          const occurrence = current.occurrences?.find((entry) => entry.occurrenceAtUtc === occurrenceAtUtc);
          if (occurrence) {
            occurrence.status = "missed";
            occurrence.reason = "SERVICE_RESTARTED";
            occurrence.recordedAt = timestamp.toISOString();
          } else {
            current.occurrences = [...(current.occurrences || []), {
              occurrenceAtUtc, status: "missed", reason: "SERVICE_RESTARTED", recordedAt: timestamp.toISOString()
            }];
          }
          current.lastResult = "missed";
          Object.assign(current, advanceSchedule(current, timestamp));
          current.updatedAt = timestamp.toISOString();
        });
        results.push({ scheduleId: schedule.scheduleId, status: "missed" });
        continue;
      }
      // A non-startup scan must never take over another launch in progress.
      // The next startup scan can mark an orphaned launch as missed.
      if (existingOccurrence?.status === "launching") continue;
      const active = task && ACTIVE_RUN_STATUSES.has(task.status) && task.currentRunId;
      if (!task || active) {
        const status = active ? "blocked" : "missed";
        await scheduleStore.mutate(schedule.projectId, "schedule-occurrence", (items) => {
          const current = findSchedule(items, schedule.scheduleId);
          const occurrence = current.occurrences?.find((entry) => entry.occurrenceAtUtc === occurrenceAtUtc);
          if (occurrence) Object.assign(occurrence, { status, reason: active ? "TASK_ACTIVE_RUN" : "TASK_NOT_FOUND", recordedAt: timestamp.toISOString() });
          else current.occurrences = [...(current.occurrences || []), { occurrenceAtUtc, status, reason: active ? "TASK_ACTIVE_RUN" : "TASK_NOT_FOUND", recordedAt: timestamp.toISOString() }];
          current.lastResult = status;
          Object.assign(current, advanceSchedule(current, timestamp));
          current.updatedAt = timestamp.toISOString();
        });
        results.push({ scheduleId: schedule.scheduleId, status });
        continue;
      }
      let claimed = false;
      await scheduleStore.mutate(schedule.projectId, "schedule-occurrence", (items) => {
        const current = findSchedule(items, schedule.scheduleId);
        const existing = current.occurrences?.find((entry) => entry.occurrenceAtUtc === occurrenceAtUtc);
        if (existing) {
          if (existing.status === "pending") {
            existing.status = "launching";
            existing.ownerToken = `${process.pid}:${timestamp.toISOString()}`;
            existing.launchingAt = timestamp.toISOString();
            claimed = true;
          }
          return;
        }
        current.occurrences = [...(current.occurrences || []), { occurrenceAtUtc, status: "pending", idempotencyKey, recordedAt: timestamp.toISOString() }];
        claimed = true;
      });
      if (!claimed) continue;
      await scheduleStore.mutate(schedule.projectId, "schedule-occurrence-launch", (items) => {
        const current = findSchedule(items, schedule.scheduleId);
        const occurrence = current.occurrences?.find((entry) => entry.occurrenceAtUtc === occurrenceAtUtc);
        if (occurrence?.status === "pending") {
          occurrence.status = "launching";
          occurrence.ownerToken = `${process.pid}:${timestamp.toISOString()}`;
          occurrence.launchingAt = timestamp.toISOString();
        }
      });
      try {
        const launched = await startProjectTask(schedule.projectId, schedule.taskId, { mode: "dry-run", idempotencyKey });
        const runId = launched?.currentRunId || launched?.task?.currentRunId || null;
        await scheduleStore.mutate(schedule.projectId, "schedule-occurrence", (items) => {
          const current = findSchedule(items, schedule.scheduleId);
          const occurrence = current.occurrences?.find((entry) => entry.occurrenceAtUtc === occurrenceAtUtc);
          if (!occurrence) throw new Error("SCHEDULE_OCCURRENCE_NOT_FOUND: launch record disappeared.");
          occurrence.status = "started";
          occurrence.runId = runId;
          current.lastRunId = runId;
          current.lastResult = "started";
          Object.assign(current, advanceSchedule(current, timestamp));
          current.updatedAt = timestamp.toISOString();
        });
        results.push({ scheduleId: schedule.scheduleId, status: "started", runId });
      } catch (error) {
        await scheduleStore.mutate(schedule.projectId, "schedule-occurrence", (items) => {
          const current = findSchedule(items, schedule.scheduleId);
          const occurrence = current.occurrences?.find((entry) => entry.occurrenceAtUtc === occurrenceAtUtc);
          if (!occurrence) throw new Error("SCHEDULE_OCCURRENCE_NOT_FOUND: launch record disappeared.");
          occurrence.status = "failed";
          occurrence.error = error instanceof Error ? error.message : String(error);
          current.lastResult = "failed";
          Object.assign(current, advanceSchedule(current, timestamp));
          current.updatedAt = timestamp.toISOString();
        });
        results.push({ scheduleId: schedule.scheduleId, status: "failed" });
      }
    }
    return results;
  };
  const scanDue = (input = {}) => {
    if (scanInFlight) return scanInFlight;
    const options = input instanceof Date ? {} : input;
    scanInFlight = tickSchedules(input instanceof Date ? input : input.at || now(), options).finally(() => { scanInFlight = undefined; });
    return scanInFlight;
  };
  return Object.freeze({ listSchedules, createSchedule, updateSchedule, deleteSchedule, tickSchedules, scanDue });
}
