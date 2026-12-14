import { resolveExecutable } from "./cli-adapter-support.js";
import { AcpClient } from "./acp-client.js";
import { createAcpRunSession } from "./acp-adapter-support.js";
import type { BackendAdapter, BackendDescriptor } from "./model-backend-registry.js";
import type { ModelCatalogEntry } from "./types.js";

const DEFAULT_MODEL = "hy4flash-free";

function configuredModel(): string {
  return process.env.OGS_CODEBUDDY_MODEL?.trim() || DEFAULT_MODEL;
}

// Harness Templates default to unrestricted execution. Operators can select a
// narrower CodeBuddy mode without changing the OGS binding contract.
const permissionMode = process.env.OGS_CODEBUDDY_PERMISSION_MODE?.trim() || "bypassPermissions";

const definition = {
  backendId: "codebuddy" as const,
  command: "codebuddy",
  args: ["--acp", ...(permissionMode ? ["--permission-mode", permissionMode] : [])],
  shell: process.platform === "win32",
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
  getResourceCapabilities() {
    return { filesystem: true, process: true, network: true };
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
  }
};

export function codebuddyDefaultModel(): string {
  return configuredModel();
}
