/**
 * @fileoverview Small JSON/text file helpers with atomic write semantics.
 * File Set: runtime-support
 * Responsibilities:
 * - Read JSON with consistent parse errors.
 * - Write JSON/text via temp-file rename to reduce partial-write risk.
 * Boundaries:
 * - No schema validation or domain-level error envelopes.
 */
import { randomUUID } from "node:crypto";
import { access, unlink, writeFile, readFile, rename } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const MAX_WINDOWS_RENAME_RETRIES = 4;
const writesByPath = new Map<string, Promise<void>>();

type RenameRetryDependencies = {
  platform: NodeJS.Platform;
  rename: typeof rename;
  sourceExists(path: string): Promise<boolean>;
  wait(ms: number): Promise<void>;
};

const defaultRenameRetryDependencies: RenameRetryDependencies = {
  platform: process.platform,
  rename,
  async sourceExists(path) {
    try {
      await access(path);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  },
  wait: (ms) => new Promise((resolveWait) => setTimeout(resolveWait, ms))
};

/**
 * @internal Exported for deterministic platform-specific retry tests.
 */
export async function renameWithRetry(
  tempPath: string,
  targetPath: string,
  dependencies: RenameRetryDependencies = defaultRenameRetryDependencies
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await dependencies.rename(tempPath, targetPath);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      const transientWindowsError = ["EPERM", "EACCES", "EBUSY"].includes(code ?? "");
      // ENOENT is normally permanent (for example, the parent directory was
      // removed). Retry it only when the unique source temp file still exists;
      // this rules out swallowing a missing source or stale-temp race.
      const sourceStillExists = code === "ENOENT" && dependencies.platform === "win32"
        ? await dependencies.sourceExists(tempPath)
        : false;
      const retryable = dependencies.platform === "win32"
        && (transientWindowsError || sourceStillExists);
      if (!retryable || attempt >= MAX_WINDOWS_RENAME_RETRIES) throw error;
      await dependencies.wait(20 * (attempt + 1));
    }
  }
}

function writePathKey(path: string): string {
  const absolute = resolve(path);
  return process.platform === "win32" ? absolute.toLowerCase() : absolute;
}

async function serializeWrite<T>(path: string, operation: () => Promise<T>): Promise<T> {
  const key = writePathKey(path);
  const previous = writesByPath.get(key) ?? Promise.resolve();
  let release!: () => void;
  const turn = new Promise<void>((resolveTurn) => { release = resolveTurn; });
  const tail = previous.catch(() => undefined).then(() => turn);
  writesByPath.set(key, tail);
  await previous.catch(() => undefined);
  try {
    return await operation();
  } finally {
    release();
    if (writesByPath.get(key) === tail) writesByPath.delete(key);
  }
}

async function writeAtomic(path: string, value: string): Promise<void> {
  const tempPath = join(dirname(path), `${randomUUID()}.tmp`);
  try {
    await writeFile(tempPath, value, { encoding: "utf8", flag: "wx" });
    await renameWithRetry(tempPath, path);
  } catch (error) {
    try {
      await unlink(tempPath);
    } catch {
      // Ignore temp cleanup failures.
    }
    throw error;
  }
}

export async function readJsonFile(path: string): Promise<unknown> {
  const source = await readFile(path, "utf8");
  try {
    return JSON.parse(source) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON in ${path}: ${message}`);
  }
}

export async function writeJsonFileAtomic(path: string, value: unknown): Promise<void> {
  const serialized = JSON.stringify(value, null, 2);
  await serializeWrite(path, () => writeAtomic(path, serialized));
}

export async function writeTextFileAtomic(path: string, value: string): Promise<void> {
  await serializeWrite(path, () => writeAtomic(path, value));
}
