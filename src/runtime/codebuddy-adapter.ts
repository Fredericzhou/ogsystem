import { resolveExecutable } from "./cli-adapter-support.js";
import { AcpClient } from "./acp-client.js";
import { createAcpRunSession } from "./acp-adapter-support.js";
import { shellForCommand } from "./process-launch.js";
import type { BackendAdapter, BackendDescriptor } from "./model-backend-registry.js";
import type { ModelCatalogEntry } from "./types.js";

const DEFAULT_MODEL = "hy4flash-free";

function configuredModel(): string {
  return process.env.OGS_CODEBUDDY_MODEL?.trim() || DEFAULT_MODEL;
}

// Harness Templates default to unrestricted execution. Operators can select a
// narrower CodeBuddy mode without changing the OGS binding contract.
const permissionMode = process.env.OGS_CODEBUDDY_PERMISSION_MODE?.trim() || "bypassPermissions";

const CODEBUDDY_NATIVE_TOOL_ALIASES: Record<string, string> = {
  websearch: "websearch",
  web_search: "websearch",
  "web.search": "websearch",
  webfetch: "webfetch",
  web_fetch: "webfetch",
  "web.fetch": "webfetch"
};

function toolNameCandidates(update: Record<string, unknown>): string[] {
  const meta = update._meta && typeof update._meta === "object" && !Array.isArray(update._meta)
    ? update._meta as Record<string, unknown>
    : undefined;
  return [update.title, update.name, update.tool, meta?.["codebuddy.ai/toolName"]]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0);
}

export function normalizeCodebuddyNativeToolId(value: string): string | undefined {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, "_");
  return CODEBUDDY_NATIVE_TOOL_ALIASES[normalized];
}

const definition = {
  backendId: "codebuddy" as const,
  command: "codebuddy",
  args: ["--acp", ...(permissionMode ? ["--permission-mode", permissionMode] : [])],
  shell: shellForCommand("codebuddy"),
  protocolVersion: 1,
  modelEnv: "OGS_CODEBUDDY_MODEL"
};

export function codebuddyFailureDetail(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/authentication required|not logged in|please (?:run|use).*\/login|unauthori[sz]ed|401|403/i.test(message)) {
    return "CODEBUDDY_AUTH_REQUIRED: CodeBuddy ACP requires an authenticated CLI session. Run `codebuddy`, execute `/login`, then retry. " + message;
  }
  return message;
}

async function resolveCodebuddyCommand(): Promise<string | undefined> {
  const explicit = process.env.CODEBUDDY_CLI?.trim();
  if (explicit) {
    const found = await resolveExecutable(explicit);
    if (found) return found;
  }
  return resolveExecutable("codebuddy");
}

function catalogModels(session: { modelId?: string; models?: Array<{ modelId: string; name?: string; provider?: string }> }): ModelCatalogEntry[] {
  const seen = new Set<string>();
  const models: ModelCatalogEntry[] = [];
  for (const choice of session.models ?? []) {
    if (!choice.modelId || seen.has(choice.modelId)) continue;
    seen.add(choice.modelId);
    models.push({
      backend: "codebuddy",
      modelId: choice.modelId,
      runnable: false,
      name: choice.name ?? choice.modelId,
      status: "unverified",
      capabilities: { textInput: true, textOutput: true, toolcall: true },
      variants: []
    });
  }
  const fallback = session.modelId ?? configuredModel();
  if (fallback && !seen.has(fallback)) {
    models.push({
      backend: "codebuddy",
      modelId: fallback,
      runnable: false,
      name: fallback,
      status: "unverified",
      capabilities: { textInput: true, textOutput: true, toolcall: true },
      variants: []
    });
  }
  return models;
}

export const codebuddyBackendDescriptor: BackendDescriptor = {
  backendId: "codebuddy",
  displayName: "WorkBuddy Code",
  iconKey: "codebuddy",
  transport: "acp-stdio",
  sessionKind: "process-session",
  processOwnership: "spawned_by_ogs",
  capabilities: {
    textInput: true,
    textOutput: true,
    toolcall: true,
    structuredOutput: true,
    sessionReuse: true,
    abort: true
  }
};

export const codebuddyBackendAdapter: BackendAdapter = {
  // Verified by an ACP tool-use smoke on 2026-12-06: initialize, session/new,
  // setModel(hy4flash), Write permission approval, file creation, and turn output.
  backendId: "codebuddy",
  verifiedRunnable: true,
  adapterVersion: "codebuddy-acp-stdio-1",
  // ACP exposes built-in tools through model turns, but it has no protocol
  // parameter that lets OGS disable one native tool while retaining another.
  nativeToolsConfigurable: false,
  getResourceCapabilities() {
    return { filesystem: true, process: true, network: true };
  },
  mapEnvironmentPolicy(policy) {
    return {
      root: policy.root,
      read: policy.filesystem.read,
      write: policy.filesystem.write,
      command: policy.process,
      network: policy.network
    };
  },
  validateToolResources(toolId, policy) {
    const normalized = normalizeCodebuddyNativeToolId(toolId) ?? toolId.trim().toLowerCase();
    if (["websearch", "webfetch"].includes(normalized) && !policy.network) {
      return { allowed: false, reason: "network access is disabled by the effective environment policy" };
    }
    return { allowed: true };
  },
  async discover({ workdir }) {
    const command = await resolveCodebuddyCommand();
    if (!command) {
      return { status: "not_installed", detail: "CodeBuddy CLI is not installed on this machine.", models: [] };
    }
    try {
      const client = await AcpClient.start({ ...definition, command, cwd: workdir });
      try {
        const session = await client.createSessionInfo(workdir, 30_000);
        const models = catalogModels(session);
        return {
          status: "runnable",
          detail: `WorkBuddy Code ACP ready; ${models.length} model${models.length === 1 ? "" : "s"} found. Set OGS_CODEBUDDY_MODEL to override the default ${DEFAULT_MODEL}.`,
          models
        };
      } finally {
        await client.close();
      }
    } catch (error) {
      return { status: "installed_but_broken", detail: codebuddyFailureDetail(error), models: [] };
    }
  },
  async startRun(args) {
    const command = await resolveCodebuddyCommand();
    if (!command) throw new Error("CodeBuddy CLI is not installed.");
    return createAcpRunSession({ ...definition, command }, args);
  },
  async probe({ modelId, workdir, timeoutMs }) {
    const command = await resolveCodebuddyCommand();
    if (!command) throw new Error("CodeBuddy CLI is not installed.");
    const client = await AcpClient.start({ ...definition, command, cwd: workdir, timeoutMs });
    try {
      const session = await client.createSessionInfo(workdir, timeoutMs);
      if (session.modelId !== modelId) await client.setModel(session.sessionId, modelId, timeoutMs);
      await client.request("session/prompt", {
        sessionId: session.sessionId,
        prompt: [{ type: "text", text: "Return exactly {\"ok\":true}" }]
      }, timeoutMs);
    } finally {
      await client.close();
    }
  },
  async discoverNativeTools({ modelId, workdir, timeoutMs }) {
    const command = await resolveCodebuddyCommand();
    if (!command) throw new Error("CodeBuddy CLI is not installed.");
    const client = await AcpClient.start({ ...definition, command, cwd: workdir, timeoutMs });
    const observed = new Set<string>();
    try {
      const session = await client.createSessionInfo(workdir, timeoutMs);
      if (session.modelId !== modelId) await client.setModel(session.sessionId, modelId, timeoutMs);
      const unsubscribe = client.onNotification((message) => {
        if (message.method !== "session/update") return;
        const params = message.params && typeof message.params === "object" && !Array.isArray(message.params)
          ? message.params as Record<string, unknown>
          : undefined;
        const update = params?.update && typeof params.update === "object" && !Array.isArray(params.update)
          ? params.update as Record<string, unknown>
          : undefined;
        if (!update || !/^tool_call(?:_update|_completed)?$/.test(String(update.sessionUpdate ?? ""))) return;
        for (const candidate of toolNameCandidates(update)) {
          const normalized = normalizeCodebuddyNativeToolId(candidate);
          if (normalized) observed.add(normalized);
        }
      });
      try {
        // ACP has no tool-list RPC. A bounded, read-only network smoke is the
        // protocol fact used to populate the frozen capability snapshot.
        await client.request("session/prompt", {
          sessionId: session.sessionId,
          prompt: [{
            type: "text",
            text: "For capability discovery, invoke WebSearch exactly once with the query `OGSystem capability discovery`, then invoke WebFetch exactly once on https://nodejs.org/ with the instruction `Return the page title`. Do not use any other tools and answer only DONE."
          }]
        }, timeoutMs);
      } finally {
        unsubscribe();
      }
    } catch (error) {
      throw new Error(`CODEBUDDY_NATIVE_TOOL_DISCOVERY_FAILED: ${codebuddyFailureDetail(error)}`);
    } finally {
      await client.close();
    }
    const verifiedTools = [...observed].sort();
    if (!verifiedTools.includes("websearch")) {
      throw new Error("CODEBUDDY_NATIVE_TOOL_DISCOVERY_FAILED: ACP completed without an observed WebSearch tool call");
    }
    return {
      verifiedTools,
      resources: this.getResourceCapabilities?.(),
      detail: `CodeBuddy ACP observed ${verifiedTools.join(", ")} in a live ${modelId} session.`
    };
  }
};

export function codebuddyDefaultModel(): string {
  return configuredModel();
}
