const SCHEDULE_KINDS = new Set(["once", "daily", "weekly"]);
const WEEKDAYS = new Set([0, 1, 2, 3, 4, 5, 6]);

export const SCHEDULE_SCHEMA_VERSION = 1;
export const SCHEDULE_OCCURRENCE_TERMINAL_STATUSES = new Set(["started", "blocked", "missed", "failed"]);

function assertTimeOfDay(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""))) throw new Error("SCHEDULE_TIME_INVALID: timeOfDay must use HH:mm.");
}

export function assertScheduleDefinition(input, { partial = false } = {}) {
  const kind = input?.kind;
  if (!partial || kind !== undefined) {
    if (!SCHEDULE_KINDS.has(kind)) throw new Error("SCHEDULE_KIND_INVALID: kind must be once, daily, or weekly.");
  }
  const timezone = input?.timezone;
  if (!partial || timezone !== undefined) {
    if (typeof timezone !== "string" || !timezone.trim()) throw new Error("SCHEDULE_TIMEZONE_REQUIRED: timezone must be an IANA timezone.");
    try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(); }
    catch { throw new Error("SCHEDULE_TIMEZONE_INVALID: timezone must be a valid IANA timezone."); }
  }
  const effectiveKind = kind || "once";
  if (effectiveKind === "once" && (!partial || input.runAt !== undefined)) {
    if (!input.runAt || !Number.isFinite(Date.parse(input.runAt))) throw new Error("SCHEDULE_RUN_AT_INVALID: once schedules require an ISO runAt.");
  }
  if (["daily", "weekly"].includes(effectiveKind) && (!partial || input.timeOfDay !== undefined)) assertTimeOfDay(input.timeOfDay);
  if (effectiveKind === "weekly" && (!partial || input.weekday !== undefined)) {
    if (!WEEKDAYS.has(Number(input.weekday))) throw new Error("SCHEDULE_WEEKDAY_INVALID: weekday must be between 0 and 6.");
  }
  return true;
}

export function assertScheduleId(value) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(String(value || ""))) throw new Error("SCHEDULE_ID_INVALID: scheduleId is invalid.");
}

function zonedParts(date, timezone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
}

function zoneOffsetMs(date, timezone) {
  const parts = zonedParts(date, timezone);
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - date.getTime();
}

function localDateToUtc(localDate, timezone, hour, minute) {
  const guess = Date.UTC(localDate.getUTCFullYear(), localDate.getUTCMonth(), localDate.getUTCDate(), hour, minute, 0);
  const firstOffset = zoneOffsetMs(new Date(guess), timezone);
  const first = new Date(guess - firstOffset);
  // Recheck once around DST boundaries. For ordinary dates this leaves the
  // first conversion unchanged; when the offset changes, use the corrected
  // offset against the original local wall clock value.
  const correctedOffset = zoneOffsetMs(first, timezone);
  return correctedOffset === firstOffset ? first : new Date(guess - correctedOffset);
}

export function computeNextRunAt(schedule, after = new Date()) {
  const timezone = schedule.timezone || "UTC";
  if (schedule.kind === "once") return new Date(schedule.runAt).toISOString();
  const local = zonedParts(after, timezone);
  // Keep the calendar cursor in UTC so weekday/date arithmetic is independent
  // of the Team Site process host timezone. The displayed parts already belong
  // to the requested IANA timezone.
  const cursor = new Date(Date.UTC(local.year, local.month - 1, local.day));
  const [hour, minute] = String(schedule.timeOfDay).split(":").map(Number);
  for (let offset = 0; offset <= 8; offset += 1) {
    const candidate = new Date(cursor);
    candidate.setDate(candidate.getDate() + offset);
    if (schedule.kind === "weekly" && candidate.getUTCDay() !== Number(schedule.weekday)) continue;
    const utc = localDateToUtc(candidate, timezone, hour, minute);
    if (utc.getTime() > after.getTime()) return utc.toISOString();
  }
  throw new Error("SCHEDULE_NEXT_OCCURRENCE_INVALID: unable to calculate the next occurrence.");
}

export function normalizeSchedule(input, { scheduleId, taskId, now = new Date() } = {}) {
  assertScheduleDefinition(input);
  const kind = input.kind;
  const normalized = {
    scheduleId: String(scheduleId || input.scheduleId || ""),
    taskId: String(taskId || input.taskId || ""),
    enabled: input.enabled !== false,
    kind,
    timezone: input.timezone,
    missedPolicy: "skip",
    lastRunId: input.lastRunId || null,
    lastResult: input.lastResult || null,
    lastOccurrenceKey: input.lastOccurrenceKey || null,
    occurrences: Array.isArray(input.occurrences) ? input.occurrences : []
  };
  assertScheduleId(normalized.scheduleId);
  if (!normalized.taskId) throw new Error("SCHEDULE_TASK_REQUIRED: schedule taskId is required.");
  if (kind === "once") normalized.runAt = new Date(input.runAt).toISOString();
  else {
    normalized.timeOfDay = input.timeOfDay;
    if (kind === "weekly") normalized.weekday = Number(input.weekday);
  }
  normalized.nextRunAt = input.nextRunAt || computeNextRunAt(normalized, now);
  return normalized;
}

export function advanceSchedule(schedule, after = new Date()) {
  if (schedule.kind === "once") return { ...schedule, enabled: false, nextRunAt: null };
  return { ...schedule, nextRunAt: computeNextRunAt(schedule, after) };
}
