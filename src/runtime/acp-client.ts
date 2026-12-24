import { spawn } from "node:child_process";
import { RpcStdioClient, type JsonRpcMessage } from "./rpc-stdio-client.js";
import { shellForCommand } from "./process-launch.js";
import type { ReasoningCapability, ReasoningEffort, ReasoningEffortLevel } from "./types.js";

export type AcpClientOptions = {
  command: string;
  args: string[];
  cwd: string;
  env?: NodeJS.ProcessEnv;
  /** Use false for native executables; .cmd launchers on Windows require a shell. */
  shell?: boolean;
  protocolVersion?: number;
};

export type AcpModelChoice = { modelId: string; value: unknown; name?: string; provider?: string };

export type AcpSessionInfo = {
  sessionId: string;
  modelId?: string;
  models?: AcpModelChoice[];
  reasoning?: ReasoningCapability;
};

function modelIdentity(value: unknown): { modelId: string; provider?: string } | undefined {
  let parsed = value;
  if (typeof parsed === "string") {
    const normalized = parsed.trim();
    if (!normalized) return undefined;
    if (normalized.startsWith("[")) {
      try { parsed = JSON.parse(normalized) as unknown; } catch { /* Keep ordinary model IDs as strings. */ }
    }
  }
  if (Array.isArray(parsed)) {
    const parts = parsed.filter((part): part is string => typeof part === "string" && Boolean(part.trim())).map((part) => part.trim());
    if (parts.length >= 2) return { provider: parts[0], modelId: parts.at(-1)! };
    if (parts.length === 1) return { modelId: parts[0] };
  }
  if (typeof parsed !== "string" || !parsed.trim()) return undefined;
  const model = parsed.trim().replace(/\([^)]*\)$/, "").trim();
  return model ? { modelId: model.split("/").at(-1)!.trim() } : undefined;
}

function normalizeSessionModelId(value: unknown): string | undefined {
  return modelIdentity(value)?.modelId;
}

function modelChoices(option: Record<string, unknown>): AcpModelChoice[] {
  const result: AcpModelChoice[] = [];
  const visit = (value: unknown, group?: string): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, group);
      return;
    }
    const record = value && typeof value === "object" ? value as Record<string, unknown> : undefined;
    if (!record) return;
    const nextGroup = typeof record.group === "string" ? record.group : group;
    if (Array.isArray(record.options)) {
      visit(record.options, nextGroup);
      return;
    }
    if (!("value" in record)) return;
    const identity = modelIdentity(record.value);
    if (!identity) return;
    const modelId = identity.modelId;
    result.push({
      modelId,
      value: record.value,
      ...(typeof record.name === "string" ? { name: record.name } : {}),
      ...(identity.provider ?? nextGroup ? { provider: identity.provider ?? nextGroup } : {})
    });
  };
  visit(option.options ?? option.values);
  return result;
}

function modelValuesById(choices: AcpModelChoice[]): Map<string, unknown[]> {
  const values = new Map<string, unknown[]>();
  for (const choice of choices) {
    for (const key of [choice.modelId, ...(choice.provider ? [`${choice.provider}/${choice.modelId}`] : [])]) {
      const items = values.get(key) ?? [];
      items.push(choice.value);
      values.set(key, items);
    }
  }
  return values;
}

function parseReasoningOption(option: Record<string, unknown>): ReasoningCapability | undefined {
  const id = typeof option.id === "string" ? option.id.toLowerCase() : "";
  if (!id.includes("reason") && !id.includes("think")) return undefined;
  const rawOptions = Array.isArray(option.options) ? option.options : Array.isArray(option.values) ? option.values : [];
  const levels = rawOptions.map((value) => {
    if (typeof value === "string") return value;
    if (value && typeof value === "object" && !Array.isArray(value)) return String((value as Record<string, unknown>).value ?? (value as Record<string, unknown>).id ?? "");
    return "";
  }).map((value) => value.trim().toLowerCase()).filter(Boolean);
  const supportedEffort = levels.filter((level): level is Exclude<ReasoningEffort, "auto" | "on"> => ["off", "low", "medium", "high", "xhigh", "max"].includes(level));
  const supportedToggle = levels.filter((level): level is "off" | "on" => level === "off" || level === "on");
  const defaultValue = typeof option.currentValue === "string" ? option.currentValue.trim().toLowerCase() : undefined;
  // `off` is valid in both shapes; the presence of `on` is the discriminator.
  if (supportedToggle.includes("on")) return { supported: true, kind: "toggle", levels: [...new Set(supportedToggle)], ...(defaultValue === "off" || defaultValue === "on" ? { default: defaultValue } : {}) };
  if (supportedEffort.length) return { supported: true, kind: "effort", levels: [...new Set(supportedEffort)], ...(defaultValue && supportedEffort.includes(defaultValue as never) ? { default: defaultValue as Exclude<ReasoningEffort, "auto" | "on"> } : {}) };
  return { supported: false, kind: "none", levels: [] };
}

export class AcpClient {
  readonly rpc: RpcStdioClient;
  readonly agentInfo: Record<string, unknown>;
  private readonly subscriptions = new Set<(message: JsonRpcMessage) => void>();
  private readonly reasoningConfigIdBySession = new Map<string, string>();
  private readonly modelConfigIdBySession = new Map<string, string>();
  private readonly modelConfigValuesBySession = new Map<string, Map<string, unknown[]>>();

  private constructor(rpc: RpcStdioClient, agentInfo: Record<string, unknown>) {
    this.rpc = rpc;
    this.agentInfo = agentInfo;
    this.rpc.onNotification((message) => {
      for (const listener of this.subscriptions) listener(message);
    });
  }

  static async start(options: AcpClientOptions & { timeoutMs?: number }): Promise<AcpClient> {
    const rpc = RpcStdioClient.spawn(options.command, options.args, { cwd: options.cwd, env: options.env, shell: options.shell });
    try {
      const result = await rpc.request("initialize", {
        protocolVersion: options.protocolVersion ?? 1,
        clientInfo: { name: "ogs", title: "OGSystem", version: "1.0.0" },
        clientCapabilities: {}
      }, options.timeoutMs ?? 15_000) as Record<string, unknown>;
      const agentInfo = result.agentInfo && typeof result.agentInfo === "object" && !Array.isArray(result.agentInfo)
        ? result.agentInfo as Record<string, unknown>
        : {};
      return new AcpClient(rpc, agentInfo);
    } catch (error) {
      await rpc.close();
      throw error;
    }
  }

  onNotification(listener: (message: JsonRpcMessage) => void): () => void {
    this.subscriptions.add(listener);
    return () => this.subscriptions.delete(listener);
  }

  request(method: string, params: unknown, timeoutMs?: number): Promise<unknown> {
    return this.rpc.request(method, params, timeoutMs);
  }

  respond(id: string | number, result?: unknown, error?: unknown): void {
    this.rpc.respond(id, result, error);
  }

  async createSession(cwd: string, timeoutMs = 20_000): Promise<string> {
    const session = await this.createSessionInfo(cwd, timeoutMs);
    return session.sessionId;
  }

  async createSessionInfo(cwd: string, timeoutMs = 20_000): Promise<AcpSessionInfo> {
    const result = await this.request("session/new", { cwd, mcpServers: [] }, timeoutMs) as Record<string, unknown>;
    const id = typeof result.sessionId === "string" ? result.sessionId : "";
    if (!id) throw new Error("ACP session/new did not return sessionId");
    const models = result.models && typeof result.models === "object" && !Array.isArray(result.models)
      ? result.models as Record<string, unknown>
      : undefined;
    const configOptions = Array.isArray(result.configOptions) ? result.configOptions : [];
    const modelOption = configOptions
      ? configOptions.find((option) => option && typeof option === "object" && !Array.isArray(option)
        && (option as Record<string, unknown>).id === "model") as Record<string, unknown> | undefined
      : undefined;
    const choices = modelOption ? modelChoices(modelOption) : [];
    const reasoning = configOptions
      .filter((option): option is Record<string, unknown> => Boolean(option && typeof option === "object" && !Array.isArray(option)))
      .map((option) => ({ option, capability: parseReasoningOption(option) }))
      .find((value): value is { option: Record<string, unknown>; capability: ReasoningCapability } => value.capability !== undefined);
    const modelId = normalizeSessionModelId(models?.currentModelId)
      ?? normalizeSessionModelId(modelOption?.currentValue);
    if (modelOption?.id) {
      this.modelConfigIdBySession.set(id, String(modelOption.id));
      this.modelConfigValuesBySession.set(id, modelValuesById(choices));
    }
    if (reasoning) this.reasoningConfigIdBySession.set(id, String(reasoning.option.id));
    return { sessionId: id, ...(modelId ? { modelId } : {}), ...(choices.length ? { models: choices } : {}), ...(reasoning ? { reasoning: reasoning.capability } : {}) };
  }

  async setReasoning(sessionId: string, requested: ReasoningEffort, capability: ReasoningCapability, timeoutMs = 20_000): Promise<ReasoningEffortLevel | undefined> {
    if (requested === "auto") return capability.default;
    if (!capability.supported || !capability.levels.includes(requested as never)) {
      throw new Error(`REASONING_UNSUPPORTED: ACP does not support reasoning level "${requested}"`);
    }
    const configId = this.reasoningConfigIdBySession.get(sessionId) ?? (capability.kind === "toggle" ? "thinking" : "reasoning_effort");
    try {
      await this.request("session/set_config_option", { sessionId, configId, value: requested }, timeoutMs);
    } catch (error) {
      throw new Error(`REASONING_CONFIG_FAILED: ACP rejected reasoning level "${requested}": ${error instanceof Error ? error.message : String(error)}`);
    }
    return requested;
  }

  async setModel(sessionId: string, modelId: string, timeoutMs = 20_000): Promise<void> {
    const configId = this.modelConfigIdBySession.get(sessionId);
    if (!configId || !modelId || modelId === "default") return;
    const configuredValues = this.modelConfigValuesBySession.get(sessionId)?.get(modelId);
    if (configuredValues?.length && configuredValues.length > 1) {
      throw new Error(`MODEL_CONFIG_AMBIGUOUS: ACP exposes multiple providers for model "${modelId}"; use a provider-qualified model ID`);
    }
    try {
      await this.request("session/set_config_option", { sessionId, configId, value: configuredValues?.[0] ?? modelId }, timeoutMs);
    } catch (error) {
      throw new Error(`MODEL_CONFIG_FAILED: ACP rejected model "${modelId}": ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async loadSession(sessionId: string, cwd: string, timeoutMs = 20_000): Promise<AcpSessionInfo> {
    const result = await this.request("session/load", { sessionId, cwd, mcpServers: [] }, timeoutMs) as Record<string, unknown>;
    const loadedSessionId = typeof result.sessionId === "string" ? result.sessionId : sessionId;
    const configOptions = Array.isArray(result.configOptions) ? result.configOptions : [];
    const reasoning = configOptions
      .filter((option): option is Record<string, unknown> => Boolean(option && typeof option === "object" && !Array.isArray(option)))
      .map((option) => ({ option, capability: parseReasoningOption(option) }))
      .find((value): value is { option: Record<string, unknown>; capability: ReasoningCapability } => value.capability !== undefined);
    const modelOption = configOptions.find((option) => option && typeof option === "object" && !Array.isArray(option)
      && (option as Record<string, unknown>).id === "model") as Record<string, unknown> | undefined;
    const choices = modelOption ? modelChoices(modelOption) : [];
    if (modelOption?.id) {
      this.modelConfigIdBySession.set(loadedSessionId, String(modelOption.id));
      this.modelConfigValuesBySession.set(loadedSessionId, modelValuesById(choices));
    }
    if (reasoning) this.reasoningConfigIdBySession.set(loadedSessionId, String(reasoning.option.id));
    const models = result.models && typeof result.models === "object" && !Array.isArray(result.models)
      ? result.models as Record<string, unknown>
      : undefined;
    const modelId = normalizeSessionModelId(models?.currentModelId)
      ?? normalizeSessionModelId(modelOption?.currentValue);
    return { sessionId: loadedSessionId, ...(modelId ? { modelId } : {}), ...(choices.length ? { models: choices } : {}), ...(reasoning ? { reasoning: reasoning.capability } : {}) };
  }

  async close(): Promise<void> {
    await this.rpc.close();
    this.reasoningConfigIdBySession.clear();
    this.modelConfigIdBySession.clear();
    this.modelConfigValuesBySession.clear();
  }
}

export function acpProcess(command: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv, shell?: boolean) {
  return spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
    shell: shellForCommand(command, shell),
    windowsHide: true
  });
}
