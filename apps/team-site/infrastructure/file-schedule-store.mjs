import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const DEFAULT_ROOT = resolve(process.env.OGS_SITE_PROJECTS_DIR || join(homedir(), ".ogsystem", "projects"));
const SCHEMA_VERSION = 1;

function schedulePath(projectsRoot, projectId) {
  return join(projectsRoot, projectId, ".site", "schedules.json");
}

function scheduleDiagnosticPath(projectsRoot, projectId) {
  return join(projectsRoot, projectId, ".site", "schedules.diagnostic.json");
}

function assertId(value, name) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(String(value || ""))) throw new Error(`${name} is invalid.`);
}

async function cleanupTemporaryFiles(path) {
  const directory = resolve(path, "..");
  const prefix = `${join(directory, "schedules.json")}.`;
  for (const entry of await readdir(directory, { withFileTypes: true }).catch(() => [])) {
    if (entry.isFile() && entry.name.startsWith(prefix.slice(directory.length + 1)) && entry.name.endsWith(".tmp")) {
      await rm(join(directory, entry.name), { force: true }).catch(() => undefined);
    }
  }
}

async function writeDiagnostic(diagnosticPath, sourcePath, error) {
  const diagnostic = {
    schemaVersion: SCHEMA_VERSION,
    status: "corrupt",
    file: sourcePath,
    code: error?.code || "SCHEDULE_FILE_CORRUPT",
    message: error instanceof Error ? error.message : String(error),
    detectedAt: new Date().toISOString()
  };
  await mkdir(resolve(diagnosticPath, ".."), { recursive: true });
  await writeFile(`${diagnosticPath}.tmp`, `${JSON.stringify(diagnostic, null, 2)}\n`, "utf8").then(() => rename(`${diagnosticPath}.tmp`, diagnosticPath)).catch(() => undefined);
}

async function readEnvelope(path) {
  await cleanupTemporaryFiles(path);
  try {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    if (parsed?.schemaVersion !== SCHEMA_VERSION || !Array.isArray(parsed.schedules)) {
      const error = new Error("SCHEDULE_SCHEMA_UNSUPPORTED: schedules.json must use schemaVersion 1.");
      error.code = "SCHEDULE_SCHEMA_UNSUPPORTED";
      throw error;
    }
    return { schemaVersion: SCHEMA_VERSION, schedules: parsed.schedules };
  } catch (error) {
    if (error?.code === "ENOENT") return { schemaVersion: SCHEMA_VERSION, schedules: [] };
    if (!error?.code || ["SyntaxError", "SCHEDULE_SCHEMA_UNSUPPORTED"].includes(error.code) || error instanceof SyntaxError) {
      error.code = error.code || "SCHEDULE_FILE_CORRUPT";
      const projectRoot = resolve(path, "..", "..", "..");
      const projectId = path.split(/[\\/]/).at(-3);
      await writeDiagnostic(scheduleDiagnosticPath(projectRoot, projectId), path, error);
    }
    throw error;
  }
}

async function writeEnvelope(path, envelope) {
  await mkdir(resolve(path, ".."), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  const handle = await open(temporary, "w");
  try {
    await handle.writeFile(`${JSON.stringify(envelope, null, 2)}\n`, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temporary, path);
}

export function createFileScheduleStore({ projectsRoot = DEFAULT_ROOT, withProjectWriteLock = async (_id, _operation, action) => action() } = {}) {
  if (typeof withProjectWriteLock !== "function") throw new TypeError("Schedule store requires withProjectWriteLock.");
  const root = resolve(projectsRoot);
  const update = (projectId, operation, fn) => withProjectWriteLock(projectId, operation, async () => {
    assertId(projectId, "projectId");
    const path = schedulePath(root, projectId);
    const schedules = (await readEnvelope(path)).schedules;
    const result = await fn(schedules);
    await writeEnvelope(path, { schemaVersion: SCHEMA_VERSION, schedules });
    return result;
  });
  return Object.freeze({
    async readSchedules(projectId) {
      assertId(projectId, "projectId");
      return readEnvelope(schedulePath(root, projectId));
    },
    async readScheduleDiagnostic(projectId) {
      assertId(projectId, "projectId");
      try { return JSON.parse(await readFile(scheduleDiagnosticPath(root, projectId), "utf8")); }
      catch (error) { if (error?.code === "ENOENT") return null; throw error; }
    },
    writeSchedules(projectId, payload) {
      assertId(projectId, "projectId");
      if (payload?.schemaVersion !== undefined && payload.schemaVersion !== SCHEMA_VERSION || !Array.isArray(payload?.schedules)) {
        throw new Error("SCHEDULE_SCHEMA_UNSUPPORTED: schedules.json must use schemaVersion 1.");
      }
      return update(projectId, "schedule-write", (schedules) => {
        schedules.splice(0, schedules.length, ...payload.schedules);
        return { schemaVersion: SCHEMA_VERSION, schedules };
      });
    },
    async list(projectId) {
      return (await this.readSchedules(projectId)).schedules;
    },
    async listAll() {
      const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
      const result = [];
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
        const schedules = (await readEnvelope(schedulePath(root, entry.name))).schedules;
        result.push(...schedules.map((schedule) => ({ ...schedule, projectId: schedule.projectId || entry.name })));
      }
      return result;
    },
    create(projectId, schedule) {
      return update(projectId, "schedule-create", (schedules) => {
        const value = { ...schedule, scheduleId: schedule.scheduleId || randomUUID(), projectId };
        schedules.push(value);
        return value;
      });
    },
    replace(projectId, scheduleId, patch) {
      return update(projectId, "schedule-update", (schedules) => {
        const index = schedules.findIndex((item) => item.scheduleId === scheduleId);
        if (index < 0) throw new Error("SCHEDULE_NOT_FOUND: schedule does not exist.");
        schedules[index] = { ...schedules[index], ...patch, scheduleId, projectId, updatedAt: new Date().toISOString() };
        return schedules[index];
      });
    },
    remove(projectId, scheduleId) {
      return update(projectId, "schedule-delete", (schedules) => {
        const index = schedules.findIndex((item) => item.scheduleId === scheduleId);
        if (index < 0) throw new Error("SCHEDULE_NOT_FOUND: schedule does not exist.");
        const [removed] = schedules.splice(index, 1);
        return removed;
      });
    },
    mutate(projectId, operation, fn) { return update(projectId, operation, fn); }
  });
}
