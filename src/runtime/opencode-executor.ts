/**
 * @fileoverview OpenCode SDK execution adapter for model-bound roles.
 * File Set: runtime-exec
 * Responsibilities:
 * - Start/stop OpenCode server and manage session prompts.
 * - Enforce timeout/retry/output constraints and normalize execution errors.
 * Boundaries:
 * - Does not mutate graph state or persist run artifacts.
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import { createOpencodeClient } from "@opencode-ai/sdk/v2";

import { listJsonSchemaIssues } from "./json-schema.js";
import { ToolExecutionError } from "./tool-runner.js";
import { hasExited, terminateChildProcessTree, waitForChildExit } from "./child-process-lifecycle.js";
import type { LoadedModelPackage, ReasoningEffort } from "./types.js";
import { createAgentEventEmitter } from "./agent-client-types.js";

/**
 * Handles the OpenCode server lifecycle, sessions, and structured-output plumbing for model roles.
 * Responsibilities: start/stop the server, retry transient failures, enforce JSON schema adherence,
 * and translate OpenCode errors into runtime-friendly forms. Boundaries: does not mutate runtime state,
 * and all CLI interactions happen elsewhere. Trade-off: uses correction prompts instead of schema-less fallbacks
 * so callers either receive schema-shaped output or a failure.
 */

/**
 * Represents the spawned OpenCode serve process; callers must call `close` to avoid leaks.
 */
export type StartedServer = {
  url: string;
  pid?: number;
  close(): Promise<void>;
  getOutput(): string;
};

type SessionCreateResponse = {
  error?: unknown;
  data?: {
    id?: string;
  };
  id?: string;
};

type SessionPromptResponse = {
  error?: unknown;
  data?: {
    id?: string;
    info?: {
      structured?: unknown;
      error?: {
        name?: string;
        data?: {
          message?: string;
        };
      };
    };
    parts?: Array<Record<string, unknown>>;
  };
};

type SessionApi = {
  create(args: {
    title: string;
    directory?: string;
    workspace?: string;
  }): Promise<SessionCreateResponse>;
  prompt(args: {
    sessionID: string;
    directory?: string;
    workspace?: string;
    model: {
      providerID: string;
      modelID: string;
    };
    variant?: string;
    reasoningEffort?: ReasoningEffort;
    tools?: Record<string, boolean>;
    format?: {
      type: "json_schema";
      schema: Record<string, unknown>;
    };
    parts: Array<{
      type: "text";
      text: string;
    }>;
  }): Promise<SessionPromptResponse>;
  abort(args: {
    sessionID: string;
    directory?: string;
    workspace?: string;
  }): Promise<unknown>;
};

type ToolApi = {
  ids(args?: { directory?: string; workspace?: string }): Promise<{
    data?: unknown;
  }>;
  list?(args: {
    directory?: string;
    workspace?: string;
    provider: string;
    model: string;
  }): Promise<{
    data?: unknown;
  }>;
};

type OpencodeClientLike = {
  session: SessionApi;
  tool?: ToolApi;
};

/**
 * Transport layer allows injecting stubbed servers/clients for tests while production uses the CLI.
 */
export type OpencodeSdkTransport = {
  startServer(args: {
    startupTimeoutMs: number;
    env?: Record<string, string>;
  }): Promise<StartedServer>;
  createClient(args: {
    baseUrl: string;
    directory?: string;
  }): OpencodeClientLike;
};

const OPENCODE_SERVER_STARTUP_TIMEOUT_MS = 120000;

/**
 * Surface layer for a running OpenCode server; used to create sessions and collect diagnostics.
 */
export type OpencodeRunClient = {
  url: string;
  pid?: number;
  startedAt: string;
  close(): Promise<void>;
  getOutput(): string;
  client: OpencodeClientLike;
};

/**
 * Wraps OpenCode failures so Executor can understand retryability, runtime args, and session IDs.
 */
export class OpencodeExecutionError extends Error {
  constructor(
    message: string,
    public readonly details?: {
      args?: string[];
      stdout?: string;
      stderr?: string;
      sessionId?: string;
      messageId?: string;
      serverPid?: number;
      timedOut?: boolean;
      timeoutMs?: number;
      elapsedMs?: number;
      providerID?: string;
      modelID?: string;
    }
  ) {
    super(message);
    this.name = "OpencodeExecutionError";
  }
}

const TRANSIENT_OPENCODE_ERROR_PATTERNS = [
  /service temporarily unavailable/i,
  /temporarily unavailable/i,
  /api_error/i,
  /rate limit/i,
  /\b502\b/,
  /\b503\b/,
  /\b504\b/,
  /socket hang up/i,
  /econnreset/i
];

const MAX_OPENCODE_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 1000;
const STRUCTURED_OUTPUT_OBJECT_ERROR = "OpenCode structured output must be a JSON object";
const STRUCTURED_OUTPUT_CORRECTION_INSTRUCTION =
  "Return exactly one JSON object that matches the provided JSON schema. Do not include markdown fences or extra commentary.";
const SCHEMALESS_JSON_OUTPUT_INSTRUCTION =
  "Return exactly one JSON object that matches the JSON schema below. Do not include markdown fences or extra commentary.";

function splitModelRef(model: string): { providerID: string; modelID: string } {
  const separator = model.indexOf("/");
  if (separator <= 0 || separator === model.length - 1) {
    throw new Error(
      `Model "${model}" must use "provider/model" format for OpenCode SDK execution`
    );
  }
  return {
    providerID: model.slice(0, separator),
    modelID: model.slice(separator + 1)
  };
}

function resolveVariant(args?: Record<string, string | boolean>): string | undefined {
  if (!args) {
    return undefined;
  }

  // `reasoningEffort` is a separate execution field. Ignore a legacy manifest
  // key here rather than allowing it to alter the backend-native variant.
  const supportedKeys = new Set(["variant", "reasoningEffort"]);
  const unsupportedKeys = Object.keys(args).filter((key) => !supportedKeys.has(key));
  if (unsupportedKeys.length > 0) {
    throw new Error(
      `Unsupported OpenCode model args for SDK execution: ${unsupportedKeys.join(", ")}`
    );
  }

  const variant = args.variant;
  if (variant === undefined) {
    return undefined;
  }
  if (typeof variant !== "string" || !variant.trim()) {
    throw new Error("OpenCode model variant must be a non-empty string");
  }
  return variant;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return String(error);
}

function augmentKnownOpencodeError(
  message: string,
  modelRef: { providerID: string; modelID: string }
): string {
  if (message.includes("@ai-sdk/openai-compatible")) {
    return message;
  }
  if (
    /sdk\.responses is not a function/i.test(message) &&
    modelRef.providerID === "openai" &&
    /^gpt-5(?:$|[-.])/i.test(modelRef.modelID)
  ) {
    return [
      message,
      'Hint: OpenCode provider "openai" appears to use "@ai-sdk/openai-compatible", which does not expose responses().',
      'Update ~/.config/opencode/opencode.json provider.openai.npm to "@ai-sdk/openai", or switch to a non-Responses model (for example openai/gpt-4.1).'
    ].join("\n");
  }
  return message;
}

function extractSdkErrorMessage(
  response: { error?: unknown } | undefined,
  modelRef: { providerID: string; modelID: string }
): string | undefined {
  const payload = response?.error;
  if (!payload || typeof payload !== "object") {
    return undefined;
  }
  const payloadRecord = payload as { name?: unknown; data?: unknown };
  const messageFromData =
    typeof payloadRecord.data === "object" &&
    payloadRecord.data !== null &&
    "message" in payloadRecord.data &&
    typeof (payloadRecord.data as { message?: unknown }).message === "string"
      ? (payloadRecord.data as { message: string }).message
      : "";
  const message = messageFromData || (typeof payloadRecord.name === "string" ? payloadRecord.name : "");
  const normalized = message.trim();
  if (!normalized) {
    return undefined;
  }
  return augmentKnownOpencodeError(normalized, modelRef);
}

function isGenericStructuredOutputObjectError(message: string): boolean {
  return message.trim() === STRUCTURED_OUTPUT_OBJECT_ERROR;
}

function extractProviderModelNotFoundMessage(args: {
  diagnostics: string;
  modelRef: { providerID: string; modelID: string };
}): string | undefined {
  if (!/ProviderModelNotFoundError/i.test(args.diagnostics)) {
    return undefined;
  }
  const providerID =
    args.diagnostics.match(/providerID:\s*"([^"]+)"/)?.[1] ?? args.modelRef.providerID;
  const modelID = args.diagnostics.match(/modelID:\s*"([^"]+)"/)?.[1] ?? args.modelRef.modelID;
  return `ProviderModelNotFoundError: provider "${providerID}" does not expose model "${modelID}"`;
}

function extractDiagnosticErrorLine(diagnostics: string): string | undefined {
  const lines = diagnostics
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    if (/^Warning:/i.test(line) || /^opencode server listening/i.test(line)) {
      continue;
    }

    const namedError = line.match(/^([A-Za-z][\w]+Error):\s*(.+)$/);
    if (namedError) {
      return namedError[2] === namedError[1] ? namedError[1] : `${namedError[1]}: ${namedError[2]}`;
    }

    if (/error/i.test(line)) {
      return line;
    }
  }

  return undefined;
}

function deriveExecutionMessage(args: {
  message: string;
  diagnostics?: string;
  modelRef: { providerID: string; modelID: string };
}): string {
  const baseMessage = augmentKnownOpencodeError(args.message, args.modelRef);
  if (!isGenericStructuredOutputObjectError(baseMessage)) {
    return baseMessage;
  }

  const diagnostics = args.diagnostics?.trim() ?? "";
  if (!diagnostics) {
    return baseMessage;
  }

  const providerModelNotFoundMessage = extractProviderModelNotFoundMessage({
    diagnostics,
    modelRef: args.modelRef
  });
  if (providerModelNotFoundMessage) {
    return providerModelNotFoundMessage;
  }

  const diagnosticErrorLine = extractDiagnosticErrorLine(diagnostics);
  if (!diagnosticErrorLine) {
    return baseMessage;
  }

  return augmentKnownOpencodeError(diagnosticErrorLine, args.modelRef);
}

function isStructuredOutputMissingError(infoError: {
  name?: string;
  data?: {
    message?: string;
  };
}): boolean {
  const message = `${infoError.data?.message ?? ""} ${infoError.name ?? ""}`.trim();
  return /structured output/i.test(message) || /did not produce structured/i.test(message);
}

function isTransientOpenCodeError(error: unknown): boolean {
  const message = getErrorMessage(error);
  return TRANSIENT_OPENCODE_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

function isStructuredOutputToolChoiceUnsupported(message: string): boolean {
  return (
    /does not support this tool[_ ]choice/i.test(message) ||
    /tool[_ ]choice[^.\n]*not supported/i.test(message) ||
    /unsupported tool[_ ]choice/i.test(message)
  );
}

function buildExecutionArgs(args: {
  runClient: OpencodeRunClient;
  workdir: string;
  sessionId?: string;
  messageId?: string;
  providerID: string;
  modelID: string;
  variant?: string;
}): string[] {
  return [
    `server=${args.runClient.url}`,
    `directory=${args.workdir}`,
    ...(args.sessionId ? [`session=${args.sessionId}`] : []),
    ...(args.messageId ? [`message=${args.messageId}`] : []),
    `model=${args.providerID}/${args.modelID}`,
    ...(args.variant ? [`variant=${args.variant}`] : [])
  ];
}

function wrapExecutionError(args: {
  error: unknown;
  stderr?: string;
  sessionId?: string;
  messageId?: string;
  serverPid?: number;
  providerID?: string;
  modelID?: string;
  executionArgs: string[];
}): OpencodeExecutionError {
  const baseMessage =
    args.error instanceof OpencodeExecutionError ? args.error.message : getErrorMessage(args.error);
  const diagnostics = [args.stderr, args.error instanceof OpencodeExecutionError ? args.error.details?.stderr : ""]
    .filter(Boolean)
    .join("\n");
  const message =
    args.providerID && args.modelID
      ? deriveExecutionMessage({
          message: baseMessage,
          diagnostics,
          modelRef: {
            providerID: args.providerID,
            modelID: args.modelID
          }
        })
      : baseMessage;

  if (args.error instanceof OpencodeExecutionError) {
    return new OpencodeExecutionError(message, {
      args: args.error.details?.args ?? args.executionArgs,
      stdout: args.error.details?.stdout,
      stderr: [args.stderr, args.error.details?.stderr].filter(Boolean).join("\n"),
      sessionId: args.error.details?.sessionId ?? args.sessionId,
      messageId: args.error.details?.messageId ?? args.messageId,
      serverPid: args.error.details?.serverPid ?? args.serverPid,
      timedOut: args.error.details?.timedOut
    });
  }

  return new OpencodeExecutionError(message, {
    args: args.executionArgs,
    stderr: [args.stderr, message].filter(Boolean).join("\n"),
    sessionId: args.sessionId,
    messageId: args.messageId,
    serverPid: args.serverPid
  });
}

function summarizeParts(parts: Array<Record<string, unknown>> | undefined): string {
  if (!parts?.length) {
    return "";
  }

  return parts
    .map((part) => {
      const type = typeof part.type === "string" ? part.type : "unknown";
      if (type !== "tool") {
        return type;
      }

      const tool = typeof part.tool === "string" ? part.tool : "tool";
      const state =
        typeof part.state === "object" && part.state !== null
          ? (part.state as Record<string, unknown>)
          : undefined;
      const status = typeof state?.status === "string" ? state.status : "unknown";
      const error = typeof state?.error === "string" ? state.error : "";
      return `${tool}:${status}${error ? ` (${error})` : ""}`;
    })
    .join("\n");
}

function collectStringLeaves(value: unknown, sink: string[], depth = 0): void {
  if (depth > 6 || value === null || value === undefined) {
    return;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed) {
      sink.push(trimmed);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectStringLeaves(item, sink, depth + 1);
    }
    return;
  }
  if (typeof value !== "object") {
    return;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (key === "id" || key === "type" || key === "tool" || key === "status") {
      continue;
    }
    collectStringLeaves(nested, sink, depth + 1);
  }
}

function extractStructuredOutputFromParts(parts: Array<Record<string, unknown>> | undefined): string | undefined {
  if (!parts?.length) {
    return undefined;
  }
  const candidates: string[] = [];
  for (const part of parts) {
    collectStringLeaves(part, candidates);
  }
  const unique = Array.from(new Set(candidates));
  if (unique.length === 0) {
    return undefined;
  }
  return unique.join("\n");
}

function extractJsonObjectCandidates(raw: string): string[] {
  const candidates: string[] = [];
  const sources = [...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((match) => match[1] ?? "");
  // Prefer fenced JSON blocks, but still inspect surrounding text when a
  // fence contains prose or malformed JSON. Schema validation below selects
  // the business object and rejects metadata-shaped decoys.
  sources.push(raw);
  for (const source of sources) {
    const starts: number[] = [];
    let inString = false;
    let escaping = false;
    for (let index = 0; index < source.length; index += 1) {
      const character = source[index];
      if (inString) {
        if (escaping) {
          escaping = false;
          continue;
        }
        if (character === "\\") {
          escaping = true;
          continue;
        }
        if (character === '"') inString = false;
        continue;
      }
      if (character === '"' && starts.length > 0) {
        inString = true;
        continue;
      }
      if (character === "{") {
        starts.push(index);
      } else if (character === "}" && starts.length > 0) {
        const start = starts.pop();
        if (start !== undefined) candidates.push(source.slice(start, index + 1).trim());
      }
    }
  }
  return [...new Set(candidates)];
}

function parseSchemaMatchingJsonObject(raw: string, schema: Record<string, unknown>): Record<string, unknown> {
  const candidates = [raw.trim(), ...extractJsonObjectCandidates(raw)];
  const valid = new Map<string, Record<string, unknown>>();
  for (const candidate of candidates) {
    let parsed: unknown;
    try { parsed = JSON.parse(candidate) as unknown; } catch { continue; }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) continue;
    if (listJsonSchemaIssues({ schema, data: parsed }).length === 0) valid.set(JSON.stringify(parsed), parsed as Record<string, unknown>);
  }
  if (valid.size === 1) return [...valid.values()][0]!;
  if (valid.size > 1) throw new Error("OpenCode JSON output contains multiple objects matching the output schema");
  throw new Error("OpenCode JSON output contains no object matching the output schema");
}

function normalizeStructuredOutput(args: {
  schema: Record<string, unknown>;
  structured: unknown;
  parts?: Array<Record<string, unknown>>;
}): string {
  let raw: string | undefined;
  if (
    typeof args.structured === "object" &&
    args.structured !== null &&
    !Array.isArray(args.structured)
  ) {
    raw = JSON.stringify(args.structured);
  }
  if (!raw && typeof args.structured === "string" && args.structured.trim()) {
    raw = args.structured.trim();
  }
  if (!raw) {
    raw = extractStructuredOutputFromParts(args.parts);
  }
  if (!raw) throw new Error(STRUCTURED_OUTPUT_OBJECT_ERROR);
  try {
    return JSON.stringify(parseSchemaMatchingJsonObject(raw, args.schema), null, 2);
  } catch {
    throw new Error(STRUCTURED_OUTPUT_OBJECT_ERROR);
  }
}

function normalizeSchemalessJsonOutput(args: {
  schema: Record<string, unknown>;
  structured: unknown;
  parts?: Array<Record<string, unknown>>;
}): string {
  const rawOutput = normalizeStructuredOutput({
    schema: args.schema,
    structured: args.structured,
    parts: args.parts
  });
  const trimmed = rawOutput.trim();
  if (!trimmed) {
    throw new Error("OpenCode schemaless JSON output is empty");
  }

  let parsed: Record<string, unknown>;
  try { parsed = parseSchemaMatchingJsonObject(trimmed, args.schema); }
  catch (error) {
    throw new Error(`OpenCode schemaless JSON output must contain one valid JSON object: ${getErrorMessage(error)}`);
  }
  const issues = listJsonSchemaIssues({
    schema: args.schema,
    data: parsed
  });
  if (issues.length > 0) {
    const detail = issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ");
    throw new Error(`OpenCode schemaless JSON output does not match schema: ${detail}`);
  }

  return JSON.stringify(parsed, null, 2);
}

function shouldRetrySchemalessJsonCorrection(error: unknown): boolean {
  const message = getErrorMessage(error);
  return (
    /structured output must be a JSON object/i.test(message) ||
    /schemaless JSON output is empty/i.test(message) ||
    /schemaless JSON output must be valid JSON/i.test(message) ||
    /schemaless JSON output must be a JSON object/i.test(message) ||
    /schemaless JSON output does not match schema/i.test(message)
  );
}

function buildSchemalessJsonPrompt(args: {
  prompt: string;
  schema: Record<string, unknown>;
  corrective?: boolean;
}): string {
  return [
    args.prompt,
    "",
    SCHEMALESS_JSON_OUTPUT_INSTRUCTION,
    "JSON schema:",
    JSON.stringify(args.schema, null, 2),
    args.corrective ? "" : undefined,
    args.corrective ? STRUCTURED_OUTPUT_CORRECTION_INSTRUCTION : undefined
  ]
    .filter((line): line is string => typeof line === "string")
    .join("\n");
}

function enforceOutputLimit(stdout: string, stderr: string, maxOutputBytes: number): void {
  const totalBytes = Buffer.byteLength(stdout, "utf8") + Buffer.byteLength(stderr, "utf8");
  if (totalBytes > maxOutputBytes) {
    throw new ToolExecutionError(
      "output_limit",
      `Command output exceeded ${maxOutputBytes} bytes`
    );
  }
}

function createTimeoutError(timeoutMs: number): ToolExecutionError {
  return new ToolExecutionError("timeout", `OpenCode API model request timed out after ${timeoutMs}ms`);
}

function isTimeoutError(error: unknown): error is ToolExecutionError {
  return error instanceof ToolExecutionError && error.category === "timeout";
}

function throwIfCancelled(signal: AbortSignal, timeoutMs: number): void {
  if (!signal.aborted) {
    return;
  }
  const reason = signal.reason;
  if (reason instanceof Error) {
    throw reason;
  }
  throw createTimeoutError(timeoutMs);
}

/**
 * Stability: implements timeout-driven cancellation with AbortController.
 * On timeout the executor issues a best-effort remote abort before surfacing the timeout error.
 */
function withTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  onTimeout: (signal: AbortSignal) => void | Promise<void>,
  externalSignal?: AbortSignal
): Promise<T> {
  // Timeout cleanup is best-effort: abort the remote session when possible, but surface the timeout either way.
  return new Promise((resolve, reject) => {
    let settled = false;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onExternalAbort = () => {
      const abortError = externalSignal?.reason instanceof Error
        ? externalSignal.reason
        : createTimeoutError(timeoutMs);
      controller.abort(abortError);
      Promise.resolve(onTimeout(controller.signal))
        .catch(() => undefined)
        .finally(() => {
          if (settled) {
            return;
          }
          settled = true;
          if (timer !== undefined) {
            clearTimeout(timer);
          }
          externalSignal?.removeEventListener("abort", onExternalAbort);
          reject(abortError);
        });
    };
    timer = setTimeout(() => {
      const timeoutError = createTimeoutError(timeoutMs);
      controller.abort(timeoutError);
      Promise.resolve(onTimeout(controller.signal))
        .catch(() => undefined)
        .finally(() => {
          if (settled) {
            return;
          }
          settled = true;
          externalSignal?.removeEventListener("abort", onExternalAbort);
          reject(timeoutError);
        });
    }, timeoutMs);
    externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
    if (externalSignal?.aborted) {
      onExternalAbort();
      return;
    }

    operation(controller.signal).then(
      (value) => {
        if (settled) {
          return;
        }
        settled = true;
        if (timer !== undefined) {
          clearTimeout(timer);
        }
        externalSignal?.removeEventListener("abort", onExternalAbort);
        resolve(value);
      },
      (error) => {
        if (settled) {
          return;
        }
        settled = true;
        if (timer !== undefined) {
          clearTimeout(timer);
        }
        externalSignal?.removeEventListener("abort", onExternalAbort);
        reject(error);
      }
    );
  });
}

async function startServer(args: {
  startupTimeoutMs: number;
  env?: Record<string, string>;
}): Promise<StartedServer> {
  const sourceRuntime = import.meta.url.endsWith(".ts");
  const hostPath = fileURLToPath(new URL(sourceRuntime ? "./opencode-server-host.ts" : "./opencode-server-host.js", import.meta.url));
  const hostArgs = sourceRuntime ? ["--import", "tsx", hostPath] : [hostPath];
  const env: NodeJS.ProcessEnv = { ...process.env, ...args.env, OGS_OPENCODE_SERVER_STARTUP_TIMEOUT_MS: String(args.startupTimeoutMs) };
  if (!env.CODEX_GATEWAY_API_KEY) {
    try {
      const config = readFileSync(`${homedir()}/.codex/config.toml`, "utf8");
      const token = config.match(/^\s*experimental_bearer_token\s*=\s*"([^"]+)"\s*$/m)?.[1];
      if (token) env.CODEX_GATEWAY_API_KEY = token;
    } catch {
      // OpenCode can still use credentials supplied through its normal environment.
    }
  }
  const child = spawn(process.execPath, hostArgs, {
    env,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true
  });

  // stdout/stderr monitored so we can extract the listening URL and avoid waiting forever.
  let output = "";
  let settled = false;

  return await new Promise((resolve, reject) => {
    const finishReject = (error: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      reject(error);
    };

    const finishResolve = (url: string) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({
        url,
        pid: child.pid,
        async close() {
          if (hasExited(child)) return;
          child.stdin.write("close\n");
          if (!await waitForChildExit(child, 5000)) await terminateChildProcessTree(child);
        },
        getOutput() {
          return output.trim();
        }
      });
    };

    const timer = setTimeout(() => {
      void terminateChildProcessTree(child).catch(() => undefined);
      finishReject(
        new ToolExecutionError("timeout", `OpenCode server startup timeout after ${args.startupTimeoutMs}ms`)
      );
    }, args.startupTimeoutMs + 5000);

    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      output += `${line}\n`;
      try {
        const message = JSON.parse(line) as { type?: string; url?: string; error?: string };
        if (message.type === "ready" && message.url) finishResolve(message.url);
        if (message.type === "error") finishReject(new ToolExecutionError("spawn", message.error || "OpenCode server host failed"));
      } catch { /* Ignore non-protocol stdout from the host. */ }
    });
    child.stderr.on("data", (chunk) => { output += chunk.toString("utf8"); });
    child.on("error", (error) => {
      finishReject(new ToolExecutionError("spawn", error.message));
    });
    child.on("exit", (code) => {
      if (!settled) {
        finishReject(
          new ToolExecutionError(
            "spawn",
            `OpenCode server exited with code ${code ?? 1}${output.trim() ? `\n${output.trim()}` : ""}`
          )
        );
      }
    });
  });
}

function createClient(args: { baseUrl: string; directory?: string }): OpencodeClientLike {
  if (args.directory) {
    return createOpencodeClient({
      baseUrl: args.baseUrl,
      directory: args.directory
    });
  }
  return createOpencodeClient({
    baseUrl: args.baseUrl
  });
}

const defaultTransport: OpencodeSdkTransport = {
  startServer,
  createClient
};

/**
 * startOpencodeRunClient launches an 'opencode serve' process and creates
 * a client to interact with it. It's used for model-based role executions.
 */
export async function startOpencodeRunClient(
  args: {
    startupTimeoutMs: number;
    env?: Record<string, string>;
    directory?: string;
  },
  transport: OpencodeSdkTransport = defaultTransport
): Promise<OpencodeRunClient> {
  const server = await transport.startServer({
    startupTimeoutMs: args.startupTimeoutMs,
    env: args.env
  });
  return {
    url: server.url,
    pid: server.pid,
    startedAt: new Date().toISOString(),
    async close() {
      await server.close();
    },
    getOutput() {
      return server.getOutput();
    },
    client: transport.createClient({
      baseUrl: server.url,
      directory: args.directory
    })
  };
}

/**
 * Discover the native tool IDs exposed by the running OpenCode server. This is
 * deliberately separate from model execution: capability snapshots must be
 * based on the server's tool registry and must close the probe server on every
 * success and failure path.
 */
export async function discoverOpencodeNativeTools(
  args: { workdir: string; modelId: string; timeoutMs: number },
  transport: OpencodeSdkTransport = defaultTransport
): Promise<{ verifiedTools: string[]; detail?: string }> {
  const runClient = await startOpencodeRunClient({
    startupTimeoutMs: args.timeoutMs,
    directory: args.workdir
  }, transport);
  try {
    const toolApi = runClient.client.tool;
    if (!toolApi?.ids) {
      throw new Error("OpenCode SDK does not expose native tool discovery");
    }
    const response = await toolApi.ids({ directory: args.workdir });
    const ids = Array.isArray(response?.data)
      ? response.data.filter((id): id is string => typeof id === "string" && id.trim().length > 0 && id !== "invalid")
      : [];
    if (!Array.isArray(response?.data)) {
      throw new Error("OpenCode native tool discovery returned an invalid tool ID payload");
    }
    // `tool.ids` is the server's verified native registry. OpenCode's optional
    // model-level listing is provider-dependent and has returned incomplete
    // subsets for otherwise runnable models; the session still receives the
    // frozen allow-set and enforces the selected native IDs at invocation.
    const verifiedTools = [...new Set(ids)].sort();
    return {
      verifiedTools,
      detail: `OpenCode native tool registry verified ${verifiedTools.length} tool${verifiedTools.length === 1 ? "" : "s"}.`
    };
  } finally {
    await runClient.close();
  }
}

/**
 * executeOpencodeModelRole is the primary function for running a model-bound role.
 * It manages:
 * 1. Starting the OpenCode server (if not already provided).
 * 2. Creating or reusing a session.
 * 3. Sending the prompt and receiving the structured response.
 * 4. Automatic retries for transient errors.
 * 5. Simple output correction if the model fails to return valid JSON.
 * The call also enforces that timeouts abort remote sessions and non-transient failures stop retries.
 */
export async function executeOpencodeModelRole(
  args: {
    roleId: string;
    prompt: string;
    schema: unknown;
    modelPackage?: LoadedModelPackage;
    modelRef?: string;
    variant?: string;
    reasoningEffort?: ReasoningEffort;
    effectiveReasoningEffort?: Exclude<ReasoningEffort, "auto">;
    artifactToolPhase?: boolean;
    workdir: string;
    /** Coding project used for OpenCode SDK session scope. */
    directory?: string;
    workspaceCapabilityPolicy?: {
      root: string;
      read?: boolean;
      write?: boolean;
      command?: boolean;
    };
    /** Frozen v2 native tool set. When present, no tool is enabled implicitly. */
    effectiveTools?: string[];
    timeoutMs: number;
    maxOutputBytes: number;
    runClient?: OpencodeRunClient;
    sessionId?: string;
    signal?: AbortSignal;
    promptCallPhase?: "primary" | "fallback";
    onPromptCall?: (event: {
      phase: "primary" | "fallback" | "repair";
      ordinal: number;
      stage: "before" | "after";
      prompt: string;
      output?: string;
      outputChars?: number;
    }) => Promise<void>;
    runId?: string;
    executionId?: string;
    attempt?: number;
    policyDigest?: string;
    onEvent?: import("./agent-client-types.js").AgentEventSink;
  },
  transport: OpencodeSdkTransport = defaultTransport
): Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
  args: string[];
  sessionId: string;
  messageId?: string;
  serverPid?: number;
  requestedReasoningEffort?: ReasoningEffort;
  effectiveReasoningEffort?: Exclude<ReasoningEffort, "auto">;
  reasoningKind?: "effort";
  reasoningSupported?: boolean;
}> {
  const executionStartedAt = Date.now();
  if (typeof args.schema !== "object" || args.schema === null || Array.isArray(args.schema)) {
    throw new Error(`Role "${args.roleId}" output schema must be a JSON object`);
  }

  const resolvedModelRef = args.modelRef ?? args.modelPackage?.manifest.model;
  if (!resolvedModelRef) {
    throw new Error(`Role "${args.roleId}" is missing a concrete model reference`);
  }
  const { providerID, modelID } = splitModelRef(resolvedModelRef);
  const emitter = createAgentEventEmitter({
    runId: args.runId ?? "unknown",
    roleId: args.roleId,
    executionId: args.executionId ?? "unknown",
    attempt: args.attempt ?? 1,
    backend: "opencode",
    model: resolvedModelRef,
    policyDigest: args.policyDigest,
    onEvent: args.onEvent
  });
  const schema = args.schema as Record<string, unknown>;
  const variant = args.variant ?? resolveVariant(args.modelPackage?.manifest.args);
  const reasoningEffort = args.reasoningEffort;
  const configuredReasoningEffort = args.effectiveReasoningEffort ?? (reasoningEffort !== "auto" ? reasoningEffort : undefined);
  // Start a local OpenCode server only when the caller has not already supplied one.
  const ownRunClient = args.runClient
    ? undefined
    : await startOpencodeRunClient(
        {
          startupTimeoutMs: OPENCODE_SERVER_STARTUP_TIMEOUT_MS,
          directory: args.directory ?? args.workdir
        },
        transport
      );
  const runClient = args.runClient ?? ownRunClient;
  if (!runClient) {
    throw new Error("OpenCode run client is unavailable");
  }
  const directory = args.directory ?? args.workdir;
  const workspaceTools = args.workspaceCapabilityPolicy
    ? {
        read: args.workspaceCapabilityPolicy.read === true,
        list: args.workspaceCapabilityPolicy.read === true,
        glob: args.workspaceCapabilityPolicy.read === true,
        grep: args.workspaceCapabilityPolicy.read === true,
        edit: args.workspaceCapabilityPolicy.write === true,
        bash: args.workspaceCapabilityPolicy.command === true,
        external_directory: false,
        task: false
      }
    : undefined;
  const nativeToolAliases: Record<string, string> = {
    "workspace.read": "read",
    "workspace.list": "glob",
    "workspace.glob": "glob",
    "workspace.search": "grep",
    "workspace.patch_text": "edit",
    "workspace.write": "write",
    "workspace.run": "bash",
    list: "glob"
  };
  const knownNativeTools = [
    "invalid", "question", "bash", "read", "glob", "grep", "edit", "write", "task",
    "webfetch", "todowrite", "websearch", "skill", "apply_patch"
  ];
  const effectiveNativeTools = args.effectiveTools === undefined
    ? undefined
    : new Set(args.effectiveTools.map((tool) => nativeToolAliases[tool] ?? tool));
  const promptTools = effectiveNativeTools === undefined
    ? workspaceTools
    : Object.fromEntries(knownNativeTools.map((tool) => [tool, effectiveNativeTools.has(tool)]));
  let sessionId = args.sessionId ?? "";
  let messageId: string | undefined;
  let timeoutCleanupSessionId: string | undefined;
  let settlePendingPromptCall: (() => Promise<void>) | undefined;
  const promptOrdinals = new Map<string, number>();

  try {
    return await withTimeout(
      async (signal) => {
        const abortTimedOutSession = async (): Promise<void> => {
          if (!sessionId || timeoutCleanupSessionId === sessionId) {
            return;
          }
          timeoutCleanupSessionId = sessionId;
          try {
            await runClient.client.session.abort({
              sessionID: sessionId,
              directory
            });
          } catch {
            // Ignore timeout cleanup failures; the timeout error is the primary signal.
          }
        };

        const ensureNotCancelled = async (): Promise<void> => {
          if (!signal.aborted) {
            return;
          }
          await abortTimedOutSession();
          throwIfCancelled(signal, args.timeoutMs);
        };

        for (let attempt = 1; attempt <= MAX_OPENCODE_ATTEMPTS; attempt += 1) {
          await ensureNotCancelled();
          sessionId = args.sessionId ?? sessionId;
          messageId = undefined;
          let stderr = "";

          try {
            if (!sessionId) {
              const created = await runClient.client.session.create({
                title: `${args.roleId}-${Date.now()}`,
                directory
              });
              const createErrorMessage = extractSdkErrorMessage(created, {
                providerID,
                modelID
              });
              if (createErrorMessage) {
                throw new Error(createErrorMessage);
              }
              sessionId =
                created.data?.id ??
                (typeof created.id === "string" ? created.id : "") ??
                "";
              if (!sessionId) {
                throw new Error("OpenCode SDK did not return a session id");
              }
              await ensureNotCancelled();
            }

            const executePromptWithMode = async (mode: "structured" | "schemaless"): Promise<{
              stdout: string;
              stderr: string;
              messageId?: string;
            }> => {
              const promptText = mode === "structured"
                ? args.prompt
                : buildSchemalessJsonPrompt({
                    prompt: args.prompt,
                    schema
                  });
              const correctionPromptText = mode === "structured"
                ? `${args.prompt}\n\n${STRUCTURED_OUTPUT_CORRECTION_INSTRUCTION}`
                : buildSchemalessJsonPrompt({
                    prompt: args.prompt,
                    schema,
                    corrective: true
                  });
              const promptWithOptionalCorrection = async (text: string, phase: "primary" | "fallback" | "repair", toolPhase = false): Promise<{
                info?: {
                  structured?: unknown;
                  error?: {
                    name?: string;
                    data?: {
                      message?: string;
                    };
                  };
                };
                parts: Array<Record<string, unknown>> | undefined;
                messageId?: string;
                stderr: string;
              }> => {
                const callPhase = phase === "repair" ? "repair" : args.promptCallPhase ?? "primary";
                const ordinal = (promptOrdinals.get(callPhase) ?? 0) + 1;
                promptOrdinals.set(callPhase, ordinal);
                if (args.onPromptCall) await args.onPromptCall({ phase: callPhase, ordinal, stage: "before", prompt: text });
                let response: Awaited<ReturnType<typeof runClient.client.session.prompt>> | undefined;
                let afterSettlement: Promise<void> | undefined;
                const settlePromptCall = (): Promise<void> => {
                  afterSettlement ??= (async () => {
                    if (!args.onPromptCall) return;
                    const structured = response?.data?.info?.structured;
                    const output = structured === undefined
                      ? summarizeParts(response?.data?.parts)
                      : typeof structured === "string" ? structured : JSON.stringify(structured) ?? "";
                    await args.onPromptCall({ phase: callPhase, ordinal, stage: "after", prompt: text, output, outputChars: output.length });
                  })();
                  return afterSettlement;
                };
                settlePendingPromptCall = settlePromptCall;
                try {
                  response = await runClient.client.session.prompt({
                    sessionID: sessionId,
                    directory,
                    model: {
                      providerID,
                      modelID
                    },
                    variant,
                    ...(configuredReasoningEffort ? { reasoningEffort: configuredReasoningEffort } : {}),
                    ...(promptTools ? { tools: promptTools } : {}),
                    ...(mode === "structured" && !toolPhase
                      ? {
                          format: {
                            type: "json_schema" as const,
                            schema
                          }
                        }
                      : {}),
                    parts: [
                      {
                        type: "text",
                        text
                      }
                    ]
                  });
                } finally {
                  try {
                    await settlePromptCall();
                  } finally {
                    if (settlePendingPromptCall === settlePromptCall) settlePendingPromptCall = undefined;
                  }
                }
                await ensureNotCancelled();
                if (!response) throw new Error("OpenCode prompt returned no response");

                // OpenCode returns native tool calls as response parts. Keep the
                // normalization in the Adapter boundary so Runtime Evidence has
                // the same tool_invocation shape as Codex/ACP/Pi.
                for (const part of response.data?.parts ?? []) {
                  if (part?.type !== "tool") continue;
                  const tool = typeof part.tool === "string" && part.tool.trim() ? part.tool.trim() : "tool";
                  const state = part.state && typeof part.state === "object" && !Array.isArray(part.state)
                    ? part.state as Record<string, unknown>
                    : {};
                  const status = typeof state.status === "string" ? state.status : "completed";
                  if (status === "pending" || status === "running" || status === "started") {
                    await emitter.emit({ type: "tool_started", tool, input: state.input ?? state.rawInput });
                  }
                  await emitter.emit({ type: "tool_finished", tool, output: { ...state, status } });
                }

                const promptErrorMessage = extractSdkErrorMessage(response, {
                  providerID,
                  modelID
                });
                if (promptErrorMessage) {
                  throw new Error(promptErrorMessage);
                }
                const info = response.data?.info;
                const localMessageId = response.data?.id;
                const localStderr = summarizeParts(response.data?.parts);
                if (info?.error && !isStructuredOutputMissingError(info.error)) {
                  const message = augmentKnownOpencodeError(
                    info.error.data?.message || info.error.name || "OpenCode execution failed",
                    {
                      providerID,
                      modelID
                    }
                  );
                  throw new OpencodeExecutionError(message, {
                    stderr: localStderr,
                    sessionId,
                    messageId: localMessageId,
                    serverPid: runClient.pid,
                    args: buildExecutionArgs({
                      runClient,
                      workdir: args.workdir,
                      sessionId,
                      messageId: localMessageId,
                      providerID,
                      modelID,
                      variant
                    })
                  });
                }
                return {
                  info,
                  parts: response.data?.parts,
                  messageId: localMessageId,
                  stderr: localStderr
                };
              };

              if (mode === "structured" && args.artifactToolPhase && effectiveNativeTools && [...effectiveNativeTools].some((tool) => ["write", "edit", "apply_patch", "bash"].includes(tool))) {
                await promptWithOptionalCorrection(
                  `${args.prompt}\n\nTool phase: use the enabled native workspace tools now to create every requested file inside the execution workspace. Do not merely describe the files. Verify each file exists and is readable before returning the final JSON.`,
                  args.promptCallPhase ?? "primary",
                  true
                );
              }
              const firstResponse = await promptWithOptionalCorrection(promptText, args.promptCallPhase ?? "primary");
              try {
                const stdout = mode === "structured"
                  ? normalizeStructuredOutput({
                      schema,
                      structured: firstResponse.info?.structured,
                      parts: firstResponse.parts
                    })
                  : normalizeSchemalessJsonOutput({
                      schema,
                      structured: firstResponse.info?.structured,
                      parts: firstResponse.parts
                    });
                return {
                  stdout,
                  stderr: firstResponse.stderr,
                  messageId: firstResponse.messageId
                };
              } catch (error) {
                if (mode === "structured") {
                  const promptDiagnostics = [firstResponse.stderr, runClient.getOutput()].filter(Boolean).join("\n");
                  const promptFailureMessage = deriveExecutionMessage({
                    message: getErrorMessage(error),
                    diagnostics: promptDiagnostics,
                    modelRef: {
                      providerID,
                      modelID
                    }
                  });
                  if (!isGenericStructuredOutputObjectError(promptFailureMessage)) {
                    throw new OpencodeExecutionError(promptFailureMessage, {
                      stderr: firstResponse.stderr,
                      sessionId,
                      messageId: firstResponse.messageId,
                      serverPid: runClient.pid,
                      args: buildExecutionArgs({
                        runClient,
                        workdir: args.workdir,
                        sessionId,
                        messageId: firstResponse.messageId,
                        providerID,
                        modelID,
                        variant
                      })
                    });
                  }
                }
                if (
                  (mode === "structured" && !isGenericStructuredOutputObjectError(getErrorMessage(error))) ||
                  (mode === "schemaless" && !shouldRetrySchemalessJsonCorrection(error))
                ) {
                  throw error;
                }

                const correctionResponse = await promptWithOptionalCorrection(correctionPromptText, "repair");
                const stdout = mode === "structured"
                  ? normalizeStructuredOutput({
                      schema,
                      structured: correctionResponse.info?.structured,
                      parts: correctionResponse.parts
                    })
                  : normalizeSchemalessJsonOutput({
                      schema,
                      structured: correctionResponse.info?.structured,
                      parts: correctionResponse.parts
                    });
                return {
                  stdout,
                  stderr: [firstResponse.stderr, correctionResponse.stderr].filter(Boolean).join("\n"),
                  messageId: correctionResponse.messageId
                };
              }
            };

            await ensureNotCancelled();
            try {
              const structuredPromptResult = await executePromptWithMode("structured");
              stderr = structuredPromptResult.stderr;
              messageId = structuredPromptResult.messageId;
              enforceOutputLimit(structuredPromptResult.stdout, stderr, args.maxOutputBytes);

              return {
                exitCode: 0,
                stdout: structuredPromptResult.stdout,
                stderr,
                args: buildExecutionArgs({
                  runClient,
                  workdir: args.workdir,
                  sessionId,
                  messageId,
                  providerID,
                  modelID,
                  variant
                }),
                sessionId,
                messageId,
                serverPid: runClient.pid,
                  ...(reasoningEffort ? {
                  requestedReasoningEffort: reasoningEffort,
                  ...(configuredReasoningEffort ? { effectiveReasoningEffort: configuredReasoningEffort, reasoningKind: "effort" as const, reasoningSupported: true } : {})
                } : {})
              };
            } catch (error) {
              if (!isStructuredOutputToolChoiceUnsupported(getErrorMessage(error))) {
                throw error;
              }
              const schemalessPromptResult = await executePromptWithMode("schemaless");
              stderr = schemalessPromptResult.stderr;
              messageId = schemalessPromptResult.messageId;
              enforceOutputLimit(schemalessPromptResult.stdout, stderr, args.maxOutputBytes);

              return {
                exitCode: 0,
                stdout: schemalessPromptResult.stdout,
                stderr,
                args: buildExecutionArgs({
                  runClient,
                  workdir: args.workdir,
                  sessionId,
                  messageId,
                  providerID,
                  modelID,
                  variant
                }),
                sessionId,
                messageId,
                serverPid: runClient.pid,
                ...(reasoningEffort ? {
                  requestedReasoningEffort: reasoningEffort,
                  ...(configuredReasoningEffort ? { effectiveReasoningEffort: configuredReasoningEffort, reasoningKind: "effort" as const, reasoningSupported: true } : {})
                } : {})
              };
            }
          } catch (error) {
            if (isTimeoutError(error)) {
              throw error;
            }

            const wrappedError = wrapExecutionError({
              error,
              stderr,
              sessionId,
              messageId,
              serverPid: runClient.pid,
              providerID,
              modelID,
              executionArgs: buildExecutionArgs({
                runClient,
                workdir: args.workdir,
                sessionId,
                messageId,
                providerID,
                modelID,
                variant
              })
            });

            if (attempt >= MAX_OPENCODE_ATTEMPTS || !isTransientOpenCodeError(error)) {
              if (attempt > 1) {
                throw new OpencodeExecutionError(
                  `OpenCode execution failed after ${attempt} attempts: ${wrappedError.message}`,
                  wrappedError.details
                );
              }
              throw wrappedError;
            }

            if (sessionId) {
              // Attempt a best-effort abort so the next retry starts fresh.
              try {
                await runClient.client.session.abort({
                  sessionID: sessionId,
                  directory
                });
              } catch {
                // Retry should still proceed when best-effort abort fails.
              }
            }
            await sleep(RETRY_BASE_DELAY_MS * attempt);
          }
        }

        throw new Error("OpenCode execution attempts exhausted");
      },
      args.timeoutMs,
      async () => {
        if (sessionId && timeoutCleanupSessionId !== sessionId) {
          timeoutCleanupSessionId = sessionId;
          try {
            await runClient.client.session.abort({
              sessionID: sessionId,
              directory
            });
          } catch {
            // Ignore timeout cleanup failures; the timeout error is the primary signal.
          }
        }
        await settlePendingPromptCall?.();
      },
      args.signal
    );
  } catch (error) {
    if (isTimeoutError(error) && !args.signal?.aborted) {
      throw new OpencodeExecutionError(error.message, {
        sessionId,
        messageId,
        serverPid: runClient.pid,
        timedOut: true,
        timeoutMs: args.timeoutMs,
        elapsedMs: Date.now() - executionStartedAt,
        providerID,
        modelID
      });
    }
    if (error instanceof OpencodeExecutionError) {
      const serverOutput = runClient.getOutput();
      const mergedStderr = [error.details?.stderr, serverOutput].filter(Boolean).join("\n");
      const message = deriveExecutionMessage({
        message: error.message,
        diagnostics: mergedStderr,
        modelRef: {
          providerID,
          modelID
        }
      });
      throw new OpencodeExecutionError(message, {
        args: error.details?.args,
        stdout: error.details?.stdout,
        stderr: mergedStderr,
        sessionId: error.details?.sessionId,
        messageId: error.details?.messageId,
        serverPid: error.details?.serverPid,
        timedOut: error.details?.timedOut,
        timeoutMs: error.details?.timeoutMs,
        elapsedMs: error.details?.elapsedMs,
        providerID: error.details?.providerID,
        modelID: error.details?.modelID
      });
    }
    throw error;
  } finally {
    await ownRunClient?.close();
  }
}
