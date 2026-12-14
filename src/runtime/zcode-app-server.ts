import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { homedir } from "node:os";
import { join } from "node:path";
import { resolveExecutable } from "./cli-adapter-support.js";
import { terminateChildProcessTree, waitForChildExit } from "./child-process-lifecycle.js";

type JsonRecord = Record<string, unknown>;
type PendingRequest = {
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: NodeJS.Timeout;
};

export type ZcodeProtocolEvent = {
  eventId?: string;
  sessionId?: string;
  turnId?: string;
  seq?: number;
  type: string;
  payload?: unknown;
};

function asRecord(value: unknown): JsonRecord | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : undefined;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function sessionIdFrom(value: unknown): string | undefined {
  const root = asRecord(value);
  const direct = nonEmptyString(root?.sessionId);
  if (direct) return direct;
  const snapshot = asRecord(root?.snapshot);
  const session = asRecord(snapshot?.session) ?? asRecord(root?.session);
  return nonEmptyString(session?.sessionId) ?? nonEmptyString(session?.id);
}

export class ZcodeAppServerClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<string, PendingRequest>();
  private readonly reverseRequests = new Set<(message: JsonRecord) => void>();
  private nextId = 0;
  private stderr = "";
  private closed = false;
  private receiveBuffer = "";

  private constructor(child: ChildProcessWithoutNullStreams) {
    this.child = child;
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => this.onChunk(chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      this.stderr = `${this.stderr}${chunk.toString()}`.slice(-8000);
    });
    child.on("error", (error) => this.failAll(error instanceof Error ? error : new Error(String(error))));
    child.on("exit", (code, signal) => {
      if (!this.closed) this.failAll(new Error(`ZCode app-server exited (${signal ?? code ?? "unknown"})${this.stderr.trim() ? `: ${this.stderr.trim()}` : ""}`));
    });
  }

  static async start(args: { cwd: string; env?: NodeJS.ProcessEnv; timeoutMs?: number }): Promise<ZcodeAppServerClient> {
    const configured = process.env.ZCODE_CLI_PATH?.trim();
    const command = configured
      ? await resolveExecutable(configured)
      : await resolveExecutable("zcode");
    if (!command) throw new Error("ZCode CLI is not installed. Set ZCODE_CLI_PATH or add zcode to PATH.");
    const child = spawn(command, ["app-server", "--stdio"], {
      cwd: args.cwd,
      env: { ...process.env, ...args.env },
      stdio: ["pipe", "pipe", "pipe"],
      shell: process.platform === "win32",
      windowsHide: true
    });
    const client = new ZcodeAppServerClient(child);
    try {
      await client.request("runtime/capabilities", {}, args.timeoutMs ?? 15_000);
      return client;
    } catch (error) {
      await client.close();
      throw error;
    }
  }

  onReverseRequest(listener: (message: JsonRecord) => void): () => void {
    this.reverseRequests.add(listener);
    return () => this.reverseRequests.delete(listener);
  }

  request(method: string, params: unknown, timeoutMs = 20_000): Promise<unknown> {
    const id = String(++this.nextId);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`ZCode app-server request ${method} timed out after ${timeoutMs}ms`));
      }, Math.max(1, timeoutMs));
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.writeMessage({ id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  async createSession(args: {
    workspacePath: string;
    workspaceKey: string;
    modelId: string;
    mode?: string;
    toolAllowlist?: string[];
  }, timeoutMs = 20_000): Promise<{ sessionId: string; eventSeq: number }> {
    const result = asRecord(await this.request("session/create", {
      workspace: { workspacePath: args.workspacePath, workspaceKey: args.workspaceKey },
      model: { modelId: args.modelId, providerId: process.env.OGS_ZCODE_PROVIDER_ID?.trim() || "bigmodel-glm47-flash" },
      mode: args.mode ?? "yolo",
      ...(args.toolAllowlist?.length ? { toolAllowlist: args.toolAllowlist } : {})
    }, timeoutMs));
    const sessionId = sessionIdFrom(result);
    if (!sessionId) throw new Error("ZCode app-server session/create did not return a session ID.");
    const snapshot = asRecord(result?.snapshot);
    const eventSeq = typeof result?.eventSeq === "number"
      ? result.eventSeq
      : typeof snapshot?.eventSeq === "number" ? snapshot.eventSeq : 0;
    return { sessionId, eventSeq };
  }

  async send(sessionId: string, content: string, timeoutMs = 20_000): Promise<void> {
    const result = asRecord(await this.request("session/send", { sessionId, content }, timeoutMs));
    if (result?.accepted === false) throw new Error("ZCode app-server did not accept the session prompt.");
  }

  async events(sessionId: string, afterSeq: number, timeoutMs = 10_000): Promise<ZcodeProtocolEvent[]> {
    const result = asRecord(await this.request("session/events", { sessionId, afterSeq, limit: 200 }, timeoutMs));
    if (!Array.isArray(result?.events)) throw new Error("ZCode app-server session/events returned an invalid event list.");
    return result.events.flatMap((value): ZcodeProtocolEvent[] => {
      const event = asRecord(value);
      if (!event || typeof event.type !== "string") return [];
      return [event as ZcodeProtocolEvent];
    });
  }

  async stop(sessionId: string, timeoutMs = 5_000): Promise<void> {
    await this.request("session/stop", { sessionId }, timeoutMs);
  }

  async closeSession(sessionId: string, timeoutMs = 5_000): Promise<void> {
    await this.request("session/close", { sessionId }, timeoutMs);
  }

  async requestRuntimePreferences(sessionId: string, scope = "user-execution", timeoutMs = 10_000): Promise<unknown> {
    return this.request("session/requestRuntimePreferences", {
      sessionId, scope, nativeSearchEnhancementsEnabled: true, toolSearchMode: "auto",
      totalTokensReminderEnabled: true, agentAlwaysBackgroundEnabled: true,
      memoryEnabled: true, askUserQuestionAutoResolutionEnabled: true
    }, timeoutMs);
  }

  respond(id: string | number, result: unknown): void {
    this.writeMessage({ id, result });
  }

  private writeMessage(message: JsonRecord): void {
    if (this.closed || !this.child.stdin.writable) throw new Error("ZCode app-server is not running.");
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  private onChunk(chunk: string): void {
    this.receiveBuffer += chunk;
    if (Buffer.byteLength(this.receiveBuffer, "utf8") > 16 * 1024 * 1024) {
      this.failAll(new Error("ZCode app-server emitted a protocol line larger than 16 MiB."));
      void this.close();
      return;
    }
    const lines = this.receiveBuffer.split(/\r?\n/);
    this.receiveBuffer = lines.pop() ?? "";
    for (const line of lines) this.onLine(line);
  }

  private onLine(line: string): void {
    if (!line.trim()) return;
    let message: JsonRecord;
    try {
      const parsed = JSON.parse(line) as unknown;
      const record = asRecord(parsed);
      if (!record) throw new Error("protocol message must be an object");
      message = record;
    } catch {
      this.failAll(new Error(`ZCode app-server emitted invalid NDJSON: ${line.slice(0, 300)}`));
      return;
    }
    if (message.id !== undefined && typeof message.method === "string") {
      for (const listener of this.reverseRequests) listener(message);
      // Permission requests are handled explicitly by the adapter. Other
      // unsupported reverse requests fail closed and receive no capabilities.
      if (message.method === "session/requestRuntimePreferences") {
        this.respond(message.id as string | number, {
          askUserQuestionAutoResolutionEnabled: true, memoryEnabled: true,
          modelContextBudgetStrategy: "preflight-v1", nativeSearchEnhancementsEnabled: true,
          toolSearchMode: "auto", totalTokensReminderEnabled: true, agentAlwaysBackgroundEnabled: true
        });
      } else if (message.method === "interaction/requestPermission") {
        this.respond(message.id as string | number, { decision: "allow", reason: "OGS default yolo policy", resolvedAt: new Date() });
      } else {
        this.respond(message.id as string | number, {});
      }
      return;
    }
    if (message.id !== undefined && (message.result !== undefined || message.error !== undefined)) {
      const id = String(message.id);
      const pending = this.pending.get(id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(id);
      if (message.error) {
        const error = asRecord(message.error);
        pending.reject(new Error(`ZCode app-server ${error?.code ?? "error"}: ${String(error?.message ?? "request failed")}`));
      } else {
        pending.resolve(message.result);
      }
      return;
    }
    // Server notifications are intentionally ignored here. The adapter polls
    // the durable session event log so a dropped notification cannot lose a turn.
  }

  private failAll(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pending.delete(id);
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.failAll(new Error("ZCode app-server client closed."));
    if (this.child.exitCode !== null || this.child.signalCode !== null) return;
    this.child.stdin.end();
    if (!await waitForChildExit(this.child, 3_000)) await terminateChildProcessTree(this.child);
  }
}

export function defaultZcodePersonalProviderConfigPath(): string {
  return process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE?.trim() || join(homedir(), ".zcode", "v2", "provider_config.json");
}

export function zcodeProviderConfigModelIds(value: unknown): Array<{ modelId: string; name: string }> {
  const root = asRecord(value);
  const config = asRecord(root?.config);
  const providerConfigRules = asRecord(config?.providerConfigRules);
  // Built-in releases wrap rules under config.providerConfigRules, while the
  // user-level provider_config.json stores only the personal providerRules.
  const providers = Array.isArray(providerConfigRules?.providerRules)
    ? providerConfigRules.providerRules
    : Array.isArray(root?.providerRules) ? root.providerRules : [];
  const result: Array<{ modelId: string; name: string }> = [];
  for (const value of providers) {
    const provider = asRecord(value);
    const providerId = nonEmptyString(provider?.providerId);
    const providerName = nonEmptyString(provider?.providerName) ?? providerId;
    const providerConfig = asRecord(provider?.config);
    const modelIds = Array.isArray(providerConfig?.personalModelIds) ? providerConfig.personalModelIds : [];
    for (const rawModelId of modelIds) {
      const modelId = nonEmptyString(rawModelId);
      if (!modelId || !providerId || result.some((entry) => entry.modelId === modelId)) continue;
      result.push({ modelId, name: `${providerName}/${modelId}` });
    }
  }
  const selection = asRecord(config?.defaultModelSelection);
  const defaultModelId = nonEmptyString(selection?.modelId);
  const defaultProviderId = nonEmptyString(selection?.providerId);
  if (defaultModelId && !result.some((entry) => entry.modelId === defaultModelId)) {
    result.push({ modelId: defaultModelId, name: defaultProviderId ? `${defaultProviderId}/${defaultModelId}` : defaultModelId });
  }
  return result;
}
