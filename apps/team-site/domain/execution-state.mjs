import { ACTIVE_RUN_STATUSES } from "./contracts.mjs";
import { canTransitionTask as taskCanTransition } from "./task.mjs";
import { canTransitionRun as runCanTransition } from "./run.mjs";

const taskActionsByStatus = Object.freeze({
  queued: ["start", "cancel", "delete"],
  planning: ["pause", "cancel", "delete"],
  ready: ["pause", "cancel", "delete"],
  running: ["pause", "cancel", "delete"],
  pause_requested: ["resume", "cancel", "delete"],
  paused: ["resume", "review", "cancel", "delete"],
  waiting_review: ["review", "cancel", "delete"],
  cancel_requested: ["cancel", "delete"],
  completed: ["delete"],
  failed: ["retry", "delete"],
  cancelled: ["delete"],
  deleted: []
});

const taskStatuses = new Set(Object.keys(taskActionsByStatus));

const runActionsByStatus = Object.freeze({
  planning: ["pause", "cancel"],
  ready: ["pause", "cancel"],
  running: ["pause", "cancel"],
  pause_requested: ["resume", "cancel"],
  paused: ["resume", "cancel"],
  waiting_review: ["review", "cancel"],
  cancel_requested: ["cancel"],
  completed: [],
  failed: [],
  cancelled: []
});

export function getAllowedTaskActions(status) {
  return [...(taskActionsByStatus[status] || [])];
}

export function getAllowedActions(entity) {
  if (entity?.kind === "run" || entity?.runId) return [...(runActionsByStatus[entity?.status] || [])];
  return getAllowedTaskActions(entity?.status);
}

export function canTransitionTask(from, to) {
  return taskCanTransition(from, to);
}

export function canTransitionRun(from, to) {
  return runCanTransition(from, to);
}

export function isKnownTaskStatus(status) {
  return taskStatuses.has(status);
}

export function taskHasActiveExecution(task) {
  return Boolean(task && !task.deletedAt && ACTIVE_RUN_STATUSES.has(task.status));
}

export function getTaskStatusLabel(status) {
  return isKnownTaskStatus(status) ? status : "unknown";
}

export function getStatusLabel(entityOrStatus) {
  const status = typeof entityOrStatus === "string" ? entityOrStatus : entityOrStatus?.status;
  return status || "unknown";
}
