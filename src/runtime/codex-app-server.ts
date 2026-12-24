import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { hasExited, terminateChildProcessTree, waitForChildExit } from "./child-process-lifecycle.js";
import { shellForCommand } from "./process-launch.js";

type JsonRecord = Record<string, unknown>;
type PendingRequest = { resolve(value: unknown): void; reject(error: Error): void; timer: NodeJS.Timeout };
type CompletionFailure = (error: Error) => void;

export type CodexModelInfo = { id: string; displayName: string; isDefault?: boolean };

/**
 * Codex's structured-output endpoint requires every object schema to declare
 * `additionalProperties: false`. Role schemas remain the Runtime source of
 * truth; this immutable request projection only satisfies the Backend wire
 * contract and is validated against the original schema after execution.
 */
export function projectCodexStrictSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(projectCodexStrictSchema);
  if (!value || typeof value !== "object") return value;
  const source = value as JsonRecord;
  const result: JsonRecord = {};
  for (const [key, child] of Object.entries(source)) result[key] = projectCodexStrictSchema(child);
  if (result.type === "object") {
    // Codex requires every object to carry an explicit property map and a
    // required entry for every declared property, including empty objects.
    const properties = result.properties && typeof result.properties === "object" && !Array.isArray(result.properties)
      ? result.properties as JsonRecord
      : {};
    result.properties = properties;
    result.required = Object.keys(properties);
    result.additionalProperties = false;
  }
  return result;
}

export class CodexAppServerClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<string, PendingRequest>();
  private readonly waiters = new Set<(message: JsonRecord) => void>();
  private readonly completionFailures = new Set<CompletionFailure>();
  private readonly threadApprovalPolicies = new Map<string, "never" | "untrusted">();
  private nextId = 0;
  private stderr = "";
  private closed = false;

  private constructor(child: ChildProcessWithoutNullStreams) {
    this.child = child;
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => this.onMessage(line));
    child.stderr.on("data", (data) => {
      this.stderr = (this.stderr + data.toString()).slice(-8000);
    });
    child.on("error", (error) => this.failAll(error));
    child.on("exit", (code, signal) => {
      this.failAll(new Error(`Codex app-server exited (${signal ?? code ?? "unknown"})${this.stderr.trim() ? `: ${this.stderr.trim()}` : ""}`));
    });
  }

  static async start(args: { cwd: string; env?: NodeJS.ProcessEnv; timeoutMs?: number }): Promise<CodexAppServerClient> {
    const child = spawn("codex", ["app-server", "--stdio"], {
      cwd: args.cwd,
      env: { ...process.env, ...args.env },
      stdio: ["pipe", "pipe", "pipe"],
      shell: shellForCommand("codex"),
      windowsHide: true
    });
    const client = new CodexAppServerClient(child);
    try {
      await client.request("initialize", {
        clientInfo: { name: "ogs", title: "OGSystem", version: "0.3.0" },
        capabilities: { experimentalApi: false, requestAttestation: false }
      }, args.timeoutMs ?? 20000);
      client.notify("initialized");
      return client;
    } catch (error) {
      await client.close();
      throw error;
    }
  }

  private send(message: JsonRecord): void {
    if (this.closed || !this.child.stdin.writable) throw new Error("Codex app-server is not running");
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  private request(method: string, params: unknown, timeoutMs = 20000): Promise<unknown> {
    const id = String(++this.nextId);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Codex app-server request ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.send({ jsonrpc: "2.0", id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private notify(method: string, params?: unknown): void {
    this.send({ jsonrpc: "2.0", method, ...(params === undefined ? {} : { params }) });
  }

  private onMessage(line: string): void {
    let message: JsonRecord;
    try {
      message = JSON.parse(line) as JsonRecord;
    } catch {
      this.failAll(new Error(`Codex app-server emitted invalid JSON: ${line.slice(0, 300)}`));
      return;
    }
    if (message.id !== undefined && (message.result !== undefined || message.error !== undefined)) {
      const pending = this.pending.get(String(message.id));
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(String(message.id));
      if (message.error) pending.reject(new Error(`Codex app-server: ${JSON.stringify(message.error)}`));
      else pending.resolve(message.result);
      return;
    }
    for (const waiter of this.waiters) waiter(message);
    if (message.id !== undefined && typeof message.method === "string") {
      const approvalMethod = message.method === "item/commandExecution/requestApproval"
        || message.method === "item/fileChange/requestApproval";
      if (approvalMethod) {
        const params = message.params && typeof message.params === "object"
          ? message.params as JsonRecord
          : {};
        const threadId = typeof params.threadId === "string" ? params.threadId : undefined;
        // A `never` approval policy is only installed after the Runtime has
        // authorized command/workspace tools for this thread. Other threads
        // fail closed rather than granting an unsolicited tool request.
        const decision = threadId && this.threadApprovalPolicies.get(threadId) === "never"
          ? "accept"
          : "decline";
        this.send({ jsonrpc: "2.0", id: message.id, result: { decision } });
        return;
      }
      this.send({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: `OGS does not support server request ${message.method}` } });
    }
  }

  private failAll(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pending.delete(id);
    }
    for (const reject of this.completionFailures) reject(error);
    this.completionFailures.clear();
  }

  async listModels(): Promise<CodexModelInfo[]> {
    const models: CodexModelInfo[] = [];
    let cursor: string | undefined;
    const seenCursors = new Set<string>();
    for (let page = 0; page < 20; page += 1) {
      const result = await this.request("model/list", { includeHidden: false, limit: 100, cursor }) as JsonRecord;
      if (Array.isArray(result.data)) models.push(...result.data.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const model = item as JsonRecord;
          return typeof model.id === "string" ? [{ id: model.id, displayName: String(model.displayName ?? model.model ?? model.id), isDefault: model.isDefault === true }] : [];
        }));
      const nextCursor = typeof result.nextCursor === "string" ? result.nextCursor : "";
      if (!nextCursor) return models;
      if (seenCursors.has(nextCursor)) throw new Error("Codex model/list returned a repeated pagination cursor");
      seenCursors.add(nextCursor);
      cursor = nextCursor;
    }
    throw new Error("Codex model/list exceeded the 20-page safety limit");
  }

  async execute(args: {
    roleId: string;
    prompt: string;
    schema: unknown;
    modelId: string;
    cwd: string;
    timeoutMs: number;
    sessionId?: string;
    signal?: AbortSignal;
    workspaceCapabilityPolicy?: { root: string; read?: boolean; write?: boolean; command?: boolean };
    onEvent?: (message: JsonRecord) => void;
  }): Promise<{ sessionId: string; stdout: string; messageId?: string }> {
    const threadId = args.sessionId || undefined;
    const canWrite = args.workspaceCapabilityPolicy?.write === true;
    const canCommand = args.workspaceCapabilityPolicy?.command === true;
    // A command-capable, non-writing role still needs a command-capable
    // sandbox. An empty writableRoots list keeps that mode read-only.
    const sandboxMode = canWrite || canCommand ? "workspace-write" : "read-only";
    // Codex's sandbox controls filesystem scope, while approvalPolicy controls
    // whether shell commands may run. Keep these dimensions independent.
    // `untrusted` routes every shell command through an approval request; this
    // client rejects unsupported requests, so command=false fails closed while
    // command=true can run under `never`.
    const approvalPolicy = canCommand ? "never" : "untrusted";
    const thread = threadId
      ? await this.request("thread/resume", { threadId, cwd: args.cwd }) as JsonRecord
      : await this.request("thread/start", {
          model: args.modelId,
          cwd: args.cwd,
          approvalPolicy,
          sandbox: sandboxMode,
          ephemeral: false
        }) as JsonRecord;
    const threadRecord = (thread.thread ?? thread) as JsonRecord;
    const sessionId = String(threadRecord.id ?? threadId ?? "");
    if (!sessionId) throw new Error("Codex app-server did not return a thread id");
    this.threadApprovalPolicies.set(sessionId, approvalPolicy);

    let finishCompleted: ((error?: Error, value?: JsonRecord) => void) | undefined;
    const completed = new Promise<JsonRecord>((resolve, reject) => {
      let rejectCompletion: CompletionFailure | undefined;
      const timeout = setTimeout(() => {
        // Stop the server-side turn before releasing the Runtime Role. Without
        // this interrupt a timed-out model can keep consuming the shared
        // app-server and make retries or close hang behind stale work.
        void this.request("turn/interrupt", { threadId: sessionId }).catch(() => undefined);
        finish(new Error(`Codex role ${args.roleId} timed out after ${args.timeoutMs}ms`));
      }, args.timeoutMs);
      const abort = () => {
        void this.request("turn/interrupt", { threadId: sessionId }).catch(() => undefined);
        finish(new Error(`Codex role ${args.roleId} was cancelled`));
      };
      const finish = (error?: Error, value?: JsonRecord) => {
        clearTimeout(timeout);
        args.signal?.removeEventListener("abort", abort);
        this.waiters.delete(onMessage);
        if (rejectCompletion) this.completionFailures.delete(rejectCompletion);
        if (error) reject(error);
        else resolve(value ?? {});
      };
      rejectCompletion = (error) => finish(error);
      finishCompleted = finish;
      const onMessage = (message: JsonRecord) => {
        args.onEvent?.(message);
        if (message.method !== "turn/completed") return;
        const params = message.params as JsonRecord | undefined;
        if (params?.threadId !== sessionId) return;
        const turn = params.turn as JsonRecord | undefined;
        finish(undefined, turn ?? {});
      };
      this.waiters.add(onMessage);
      this.completionFailures.add(rejectCompletion);
      args.signal?.addEventListener("abort", abort, { once: true });
      if (args.signal?.aborted) abort();
    });

    try {
      await this.request("turn/start", {
        threadId: sessionId,
        cwd: args.cwd,
        model: args.modelId,
        approvalPolicy,
        sandboxPolicy: canWrite || canCommand
          ? { type: "workspaceWrite", writableRoots: canWrite ? [args.workspaceCapabilityPolicy?.root ?? args.cwd] : [] }
          : { type: "readOnly" },
        outputSchema: projectCodexStrictSchema(args.schema),
        input: [{ type: "text", text: args.prompt, text_elements: [] }]
      });
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      this.threadApprovalPolicies.delete(sessionId);
      finishCompleted?.(failure);
      // Consume the waiter rejection because this path does not reach the
      // normal `await completed` below.
      await completed.catch(() => undefined);
      throw failure;
    }
    let turn: JsonRecord;
    try {
      turn = await completed;
    } finally {
      this.threadApprovalPolicies.delete(sessionId);
    }
    if (turn.status !== "completed") {
      throw new Error(`Codex turn ended with status ${String(turn.status ?? "unknown")}${turn.error ? `: ${JSON.stringify(turn.error)}` : ""}`);
    }
    const items = Array.isArray(turn.items) ? turn.items as JsonRecord[] : [];
    const messages = items.filter((item) => item.type === "agentMessage" && typeof item.text === "string");
    const finalMessage = messages[messages.length - 1];
    if (!finalMessage) throw new Error("Codex completed the turn without an assistant message");
    return { sessionId, stdout: String(finalMessage.text), messageId: String(finalMessage.id ?? randomUUID()) };
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.failAll(new Error("Codex app-server closed"));
    if (hasExited(this.child)) return;
    this.child.stdin.end();
    if (!await waitForChildExit(this.child, 3000)) await terminateChildProcessTree(this.child);
  }
}
