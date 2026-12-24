import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

import { AcpClient, type AcpModelChoice } from "./acp-client.js";
import { createAcpRunSession, defaultAcpModel, type AcpAdapterDefinition } from "./acp-adapter-support.js";
import { resolveExecutable } from "./cli-adapter-support.js";
import { assertWithinExecutionRoot } from "./v2-execution-policy.js";
import type { BackendAdapter, BackendDescriptor, BackendExecuteRequest } from "./model-backend-registry.js";
import type { AdapterResourceCapabilities, EffectiveEnvironmentPolicy } from "./v2-execution-policy.js";
import type { ModelCatalogEntry } from "./types.js";

type DshEntry = {
  id?: unknown;
  name?: unknown;
  disabled?: unknown;
  config?: unknown;
  [key: string]: unknown;
};

type DshLauncher = {
  command: string;
  argsPrefix: string[];
  env: NodeJS.ProcessEnv;
  shell: false;
  display: string;
};

type DshToolSet = {
  read: boolean;
  write: boolean;
  edit: boolean;
  applyPatch: boolean;
  glob: boolean;
  grep: boolean;
};

const EXPECTED_PROFILE_IDENTITY = "CE0BFA3D138C6BF42CEB19D090BF5B8E373419FB45F5FF35BFDD1C3D6DB4A99C";
const SAFE_TOOL_ALIASES = new Map<string, keyof DshToolSet>([
  ["read", "read"], ["workspace.read", "read"],
  ["write", "write"], ["workspace.write", "write"],
  ["edit", "edit"], ["workspace.patch_text", "edit"],
  ["apply_patch", "applyPatch"],
  ["glob", "glob"], ["workspace.glob", "glob"], ["workspace.list", "glob"],
  ["grep", "grep"], ["workspace.search", "grep"]
]);
const BASELINE_CACHE = new Map<string, Promise<{ entries: DshEntry[]; version: string }>>();
const DEFINITION: Omit<AcpAdapterDefinition, "command" | "args"> = {
  backendId: "dsh",
  protocolVersion: 1,
  modelEnv: "OGS_DSH_MODEL",
  isolateSessions: true,
  sessionScopeKey(request, executionDirectory) {
    return createHash("sha256").update(JSON.stringify({
      directory: resolve(executionDirectory),
      tools: [...(request.effectiveTools ?? [])].sort(),
      environment: request.effectiveEnvironmentPolicy?.policyDigest ?? null
    })).digest("hex");
  }
};

function fail(code: string, message: string): never {
  throw new Error(`[${code}] ${message}`);
}

function resolveDshSandboxRoot(request: BackendExecuteRequest, executionDirectory: string, environment: EffectiveEnvironmentPolicy): string {
  const executionRoot = resolve(executionDirectory);
  const capabilityRoot = request.workspaceCapabilityPolicy?.root;
  // Role-isolated worktrees are staged beside the frozen run workspace, so
  // they can be outside environment.root while still being the exact
  // capability root assigned to this activation. In that case the ACP
  // sandbox must be pinned to the narrower role root, never the run root.
  if (capabilityRoot && resolve(capabilityRoot) === executionRoot) return executionRoot;
  try {
    assertWithinExecutionRoot(environment.root, executionRoot);
  } catch {
    fail("DSH_WORKSPACE_ROOT_MISMATCH", "DeepSeek Harness ACP execution directory is outside the frozen OGS environment root.");
  }
  if (capabilityRoot && resolve(capabilityRoot) !== executionRoot) {
    fail("DSH_WORKSPACE_ROOT_MISMATCH", "DeepSeek Harness ACP can only run inside the exact OGS Role staging workspace.");
  }
  return executionRoot;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function parseEntries(value: string): DshEntry[] {
  let parsed: unknown;
  try {
    parsed = parseYaml(value, {
      customTags: [{ tag: "tag:yaml.org,2002:js", resolve: (source: string) => source }]
    });
  } catch {
    fail("DSH_PROFILE_PARSE_FAILED", "DeepSeek Harness returned an unreadable ACP profile configuration.");
  }
  if (!Array.isArray(parsed) || parsed.some((entry) => !isRecord(entry))) {
    fail("DSH_PROFILE_PARSE_FAILED", "DeepSeek Harness ACP profile configuration is not an entry list.");
  }
  return parsed as DshEntry[];
}

function profileIdentity(entries: DshEntry[]): string {
  const identities = entries.map((entry) => {
    if (typeof entry.id !== "string" || !entry.id || typeof entry.name !== "string" || !entry.name) {
      fail("DSH_PROFILE_IDENTITY_INVALID", "DeepSeek Harness profile entries must have stable IDs and plugin names.");
    }
    return `${entry.id}\0${entry.name}`;
  }).join("\n");
  return createHash("sha256").update(identities).digest("hex").toUpperCase();
}

function executableExists(path: string): Promise<boolean> {
  return stat(path).then((info) => info.isFile()).catch(() => false);
}

async function launcherFromCommand(command: string): Promise<DshLauncher> {
  if (process.platform === "win32" && basename(command).toLowerCase() === "dsh.cmd") {
    const installRoot = resolve(dirname(command), "..", "..", "..", "..");
    const electronExe = join(installRoot, "DeepSeek Harness.exe");
    const appArchive = join(installRoot, "resources", "app.asar");
    const cliEntry = join(appArchive, "dsh", "node_modules", "@deepseek-ai", "dsh-desktop-host", "lib", "cli.js");
    if (await executableExists(electronExe) && await executableExists(appArchive)) {
      return {
        command: electronExe,
        argsPrefix: ["--expose-internals", cliEntry],
        env: { ELECTRON_RUN_AS_NODE: "1" },
        shell: false,
        display: `${electronExe} --expose-internals <DeepSeek Harness CLI>`
      };
    }
    fail("DSH_LAUNCHER_UNSUPPORTED", "The Windows dsh.cmd launcher is not the supported DeepSeek Harness Desktop layout.");
  }
  if (process.platform === "win32" && !/\.exe$/i.test(command)) {
    fail("DSH_LAUNCHER_UNSUPPORTED", "On Windows, DeepSeek Harness must expose its native executable so ACP can start without shell path ambiguity.");
  }
  return { command, argsPrefix: [], env: {}, shell: false, display: command };
}

async function resolveDshLauncher(): Promise<DshLauncher | undefined> {
  const localAppData = process.env.LOCALAPPDATA;
  const desktopCommand = localAppData
    ? join(localAppData, "Programs", "DeepSeek Harness", "resources", "runtime", "cli", "bin", "dsh.cmd")
    : undefined;
  const configuredPath = process.env.DSH_CLI_PATH?.trim();
  const command = await resolveExecutable(configuredPath || "dsh", desktopCommand ? [desktopCommand] : []);
  return command ? launcherFromCommand(command) : undefined;
}

async function runDshCli(launcher: DshLauncher, args: string[], cwd: string, timeoutMs = 30_000): Promise<string> {
  return await new Promise((resolveRun, rejectRun) => {
    const child = spawn(launcher.command, [...launcher.argsPrefix, ...args], {
      cwd,
      env: { ...process.env, ...launcher.env },
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) rejectRun(error);
      else resolveRun(stdout);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(new Error("DSH_COMMAND_TIMEOUT: DeepSeek Harness CLI inspection timed out."));
    }, timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
      if (Buffer.byteLength(stdout, "utf8") > 12 * 1024 * 1024) {
        child.kill();
        finish(new Error("DSH_COMMAND_OUTPUT_LIMIT: DeepSeek Harness CLI inspection exceeded 12 MiB."));
      }
    });
    child.stderr.on("data", (chunk: Buffer) => { stderr = `${stderr}${chunk.toString()}`.slice(-8000); });
    child.once("error", (error) => finish(new Error(`DSH_COMMAND_FAILED: ${error.message}`)));
    child.once("close", (code) => {
      if (code !== 0) finish(new Error(`DSH_COMMAND_FAILED: DeepSeek Harness CLI exited with status ${code ?? "unknown"}${stderr.trim() ? `: ${stderr.trim().slice(-1000)}` : ""}`));
      else finish();
    });
  });
}

function cachedProfileKey(launcher: DshLauncher): string {
  return `${launcher.command}\0${launcher.argsPrefix.join("\0")}`;
}

async function verifiedProfile(launcher: DshLauncher, cwd: string): Promise<{ entries: DshEntry[]; version: string }> {
  const key = cachedProfileKey(launcher);
  let promise = BASELINE_CACHE.get(key);
  if (!promise) {
    promise = (async () => {
      const version = (await runDshCli(launcher, ["--version"], cwd)).trim();
      if (!/^0\.2\.2-rc\.5$/.test(version)) {
        fail("DSH_VERSION_UNVERIFIED", `DeepSeek Harness version ${version || "unknown"} is not in the verified ACP profile set.`);
      }
      const defaults = parseEntries(await runDshCli(launcher, ["--profile", "acp", "--dump-default-config"], cwd));
      if (profileIdentity(defaults) !== EXPECTED_PROFILE_IDENTITY) {
        fail("DSH_PROFILE_UNVERIFIED", "The installed DeepSeek Harness ACP profile plugin set differs from the verified profile inventory.");
      }
      const current = parseEntries(await runDshCli(launcher, ["--profile", "acp", "--dump-config"], cwd));
      if (profileIdentity(current) !== EXPECTED_PROFILE_IDENTITY) {
        fail("DSH_PROFILE_OVERRIDE_UNVERIFIED", "The composed DeepSeek Harness ACP profile adds or replaces plugins; OGS cannot verify its tool boundary.");
      }
      return { entries: defaults, version };
    })();
    BASELINE_CACHE.set(key, promise);
  }
  try {
    return await promise;
  } catch (error) {
    BASELINE_CACHE.delete(key);
    throw error;
  }
}

function entryById(entries: DshEntry[], id: string): DshEntry {
  const entry = entries.find((candidate) => candidate.id === id);
  if (!entry || typeof entry.name !== "string") fail("DSH_PROFILE_ENTRY_MISSING", `Required DeepSeek Harness profile entry "${id}" is missing.`);
  return entry;
}

function makePatchEntry(entries: DshEntry[], id: string, fields: Record<string, unknown>): DshEntry {
  const entry = entryById(entries, id);
  return { id, name: entry.name, ...fields };
}

function normalizeTools(effectiveTools: string[] | undefined): DshToolSet {
  const result: DshToolSet = { read: false, write: false, edit: false, applyPatch: false, glob: false, grep: false };
  for (const tool of effectiveTools ?? []) {
    const key = SAFE_TOOL_ALIASES.get(tool);
    if (!key) fail("DSH_TOOL_UNENFORCEABLE", `DeepSeek Harness ACP cannot enforce OGS native tool "${tool}"; process, network, dynamic, and unknown tools remain disabled.`);
    result[key] = true;
  }
  if (result.glob !== result.grep) {
    fail("DSH_TOOL_SUBSET_UNENFORCEABLE", "DeepSeek Harness ACP exposes glob and grep as one indivisible search plugin; both or neither must be authorized.");
  }
  return result;
}

function buildProfilePatch(entries: DshEntry[], tools: DshToolSet, root: string, environment: EffectiveEnvironmentPolicy): DshEntry[] {
  const patches = new Map<string, DshEntry>();
  for (const entry of entries) {
    if (typeof entry.id === "string" && entry.id.startsWith("tool-")) {
      patches.set(entry.id, { id: entry.id, name: String(entry.name), disabled: true });
    }
  }
  const set = (id: string, fields: Record<string, unknown>) => patches.set(id, makePatchEntry(entries, id, fields));
  const fileTools = tools.read || tools.write || tools.edit || tools.applyPatch;
  set("tool-fs", {
    disabled: !fileTools,
    config: { read: tools.read, readImage: false, write: tools.write, edit: tools.edit, applyPatch: tools.applyPatch }
  });
  set("tool-fs-search", {
    disabled: !tools.glob,
    config: { sampleOverCapGlobResults: false }
  });
  set("tool-bash", { disabled: true, config: { enableRunInBackground: false, promoteOnTimeout: false } });
  set("tool-pwsh", { disabled: true, config: { enableRunInBackground: false, promoteOnTimeout: false } });

  for (const id of ["tool-web", "tool-plugin-manager", "tool-jobs", "tool-skill", "tool-agent-team", "tool-subagent-control", "tool-subagent", "tool-subagent-fork", "tool-workflow", "tool-todo", "tool-goal", "tool-working-directory"]) {
    if (entries.some((entry) => entry.id === id)) set(id, { disabled: true });
  }

  const sandbox = environment.filesystem.write && (tools.write || tools.edit || tools.applyPatch) ? "workspace-write" : "read-only";
  set("permission", {
    disabled: false,
    config: {
      presets: {
        "read-only": { sandbox: "read-only", approval: "never" },
        "workspace-write": { sandbox: "workspace-write", approval: "never" }
      },
      defaultPreset: sandbox
    }
  });
  set("sandbox-policy", { disabled: false, config: { mode: sandbox, workspaceRoot: root } });
  set("fs-sandbox", { disabled: false, config: { cwd: root, diffBasisMaxBytes: 10 * 1024 * 1024 } });
  for (const id of ["mcp-resources", "web", "web-search-deepseek", "web-deepseek-api", "web-fetch-http", "tool-executor-ptc"]) {
    if (entries.some((entry) => entry.id === id)) set(id, { disabled: true });
  }
  if (entries.some((entry) => entry.id === "tool-executor-native")) set("tool-executor-native", { disabled: false });
  return [...patches.values()];
}

function verifyAppliedPatch(entries: DshEntry[], tools: DshToolSet, root: string, environment: EffectiveEnvironmentPolicy): void {
  if (profileIdentity(entries) !== EXPECTED_PROFILE_IDENTITY) {
    fail("DSH_PROFILE_PATCH_INVALID", "The DeepSeek Harness patch changed the verified ACP plugin inventory.");
  }
  const values = new Map(entries.map((entry) => [String(entry.id), entry]));
  const expectedEnabled = new Set<string>();
  if (tools.read || tools.write || tools.edit || tools.applyPatch) expectedEnabled.add("tool-fs");
  if (tools.glob) expectedEnabled.add("tool-fs-search");
  expectedEnabled.add("tool-executor-native");
  for (const entry of entries) {
    const id = String(entry.id);
    if (id.startsWith("tool-") && (entry.disabled !== true) !== expectedEnabled.has(id)) {
      fail("DSH_TOOL_RESTRICTION_FAILED", `DeepSeek Harness did not apply the requested tool restriction for "${id}".`);
    }
  }
  const fs = values.get("tool-fs")?.config as Record<string, unknown> | undefined;
  for (const [key, expected] of Object.entries({ read: tools.read, write: tools.write, edit: tools.edit, applyPatch: tools.applyPatch, readImage: false })) {
    if (fs?.[key] !== expected) fail("DSH_TOOL_RESTRICTION_FAILED", `DeepSeek Harness file tool "${key}" did not match the frozen OGS allowlist.`);
  }
  const searchEnabled = values.get("tool-fs-search")?.disabled === false;
  if (searchEnabled !== tools.glob) fail("DSH_TOOL_RESTRICTION_FAILED", "DeepSeek Harness search tools did not match the frozen OGS allowlist.");
  for (const id of ["tool-bash", "tool-pwsh", "tool-web", "tool-jobs", "tool-skill", "tool-agent-team", "tool-subagent", "tool-subagent-fork", "tool-workflow", "tool-todo", "tool-goal", "tool-working-directory", "tool-executor-ptc", "mcp-resources", "web", "web-search-deepseek", "web-deepseek-api", "web-fetch-http"]) {
    if (values.has(id) && values.get(id)?.disabled !== true) fail("DSH_TOOL_RESTRICTION_FAILED", `DeepSeek Harness extension "${id}" remained enabled.`);
  }
  if (values.get("tool-executor-native")?.disabled !== false) fail("DSH_TOOL_RESTRICTION_FAILED", "DeepSeek Harness native tool executor is not enabled as expected.");
  const expectedSandbox = environment.filesystem.write && (tools.write || tools.edit || tools.applyPatch) ? "workspace-write" : "read-only";
  const permission = values.get("permission")?.config as Record<string, unknown> | undefined;
  const presets = permission?.presets as Record<string, unknown> | undefined;
  const workspaceWrite = presets?.["workspace-write"] as Record<string, unknown> | undefined;
  const readOnly = presets?.["read-only"] as Record<string, unknown> | undefined;
  if (permission?.defaultPreset !== expectedSandbox
    || workspaceWrite?.sandbox !== "workspace-write" || workspaceWrite.approval !== "never"
    || readOnly?.sandbox !== "read-only" || readOnly.approval !== "never") {
    fail("DSH_SANDBOX_CONFIGURATION_INVALID", "DeepSeek Harness permission presets do not match the requested workspace boundary.");
  }
  const sandboxPolicy = values.get("sandbox-policy")?.config as Record<string, unknown> | undefined;
  if (sandboxPolicy?.mode !== expectedSandbox || resolve(String(sandboxPolicy.workspaceRoot ?? "")) !== resolve(root)) {
    fail("DSH_SANDBOX_CONFIGURATION_INVALID", "DeepSeek Harness sandbox root or mode differs from the OGS execution workspace.");
  }
  const fsSandbox = values.get("fs-sandbox")?.config as Record<string, unknown> | undefined;
  if (resolve(String(fsSandbox?.cwd ?? "")) !== resolve(root)) {
    fail("DSH_SANDBOX_CONFIGURATION_INVALID", "DeepSeek Harness filesystem sandbox root differs from the OGS execution workspace.");
  }
  for (const id of ["permission", "sandbox-policy", "fs-sandbox"]) {
    if (values.get(id)?.disabled === true) fail("DSH_SANDBOX_CONFIGURATION_INVALID", `DeepSeek Harness boundary plugin "${id}" is disabled.`);
  }
}

async function prepareDshClient(launcher: DshLauncher, args: { request: BackendExecuteRequest; executionDirectory: string }) {
  const request = args.request;
  const tools = normalizeTools(request.effectiveTools);
  const environment = request.effectiveEnvironmentPolicy;
  if (!environment) fail("DSH_ENVIRONMENT_POLICY_MISSING", "DeepSeek Harness ACP requires a frozen OGS environment policy.");
  const root = resolveDshSandboxRoot(request, args.executionDirectory, environment);
  if (environment.network) fail("V2_READINESS_RESOURCE_UNENFORCEABLE", "DeepSeek Harness ACP does not expose a network sandbox for native tools.");
  const profile = await verifiedProfile(launcher, args.executionDirectory);
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "ogs-dsh-acp-"));
  const patchPath = join(temporaryDirectory, "profile-patch.yml");
  try {
    const patch = buildProfilePatch(profile.entries, tools, resolve(root), environment);
    await writeFile(patchPath, stringifyYaml(patch, { lineWidth: 0 }), { encoding: "utf8", flag: "wx" });
    const dumped = await runDshCli(launcher, ["--profile", "acp", "--patch", patchPath, "--dump-config"], args.executionDirectory);
    verifyAppliedPatch(parseEntries(dumped), tools, root, environment);
    return {
      options: {
        args: [...launcher.argsPrefix, "--profile", "acp", "--patch", patchPath],
        env: launcher.env,
        shell: false
      },
      dispose: async () => rm(temporaryDirectory, { recursive: true, force: true })
    };
  } catch (error) {
    await rm(temporaryDirectory, { recursive: true, force: true });
    throw error;
  }
}

function catalogModels(choices: AcpModelChoice[], reasoning?: import("./types.js").ReasoningCapability): ModelCatalogEntry[] {
  const counts = new Map<string, number>();
  for (const choice of choices) counts.set(choice.modelId, (counts.get(choice.modelId) ?? 0) + 1);
  const seen = new Set<string>();
  const models: ModelCatalogEntry[] = [];
  for (const choice of choices) {
    const modelId = (counts.get(choice.modelId) ?? 0) > 1 && choice.provider
      ? `${choice.provider}/${choice.modelId}`
      : choice.modelId;
    if (!modelId || seen.has(modelId)) continue;
    seen.add(modelId);
    models.push({
      backend: "dsh",
      modelId,
      runnable: true,
      name: choice.name || modelId,
      status: "discovered",
      capabilities: { textInput: true, textOutput: true, toolcall: true },
      variants: [],
      ...(reasoning ? { reasoning } : {})
    });
  }
  return models;
}

export const dshBackendDescriptor: BackendDescriptor = {
  backendId: "dsh",
  displayName: "DeepSeek Harness ACP",
  iconKey: "deepseek",
  transport: "acp-stdio",
  sessionKind: "process-session",
  processOwnership: "spawned_by_ogs",
  capabilities: { textInput: true, textOutput: true, toolcall: true, structuredOutput: true, sessionReuse: true, abort: true }
};

export const dshBackendAdapter: BackendAdapter = {
  backendId: "dsh",
  verifiedRunnable: true,
  adapterVersion: "dsh-acp-profile-patch-v1",
  nativeToolsConfigurable: true,
  getResourceCapabilities(): AdapterResourceCapabilities {
    return { filesystem: true, process: false, network: false };
  },
  mapEnvironmentPolicy(policy) {
    return { root: policy.root, read: policy.filesystem.read, write: policy.filesystem.write, command: false, network: false };
  },
  validateToolResources(toolId, policy) {
    const key = SAFE_TOOL_ALIASES.get(toolId);
    if (!key) return { allowed: false, reason: "DeepSeek Harness ACP exposes only its bounded file and paired search tools; process and dynamic tools are unavailable." };
    if ((key === "read" || key === "glob" || key === "grep") && !policy.filesystem.read) {
      return { allowed: false, reason: "filesystem reads are disabled by the effective environment policy" };
    }
    if ((key === "write" || key === "edit" || key === "applyPatch") && !policy.filesystem.write) {
      return { allowed: false, reason: "filesystem writes are disabled by the effective environment policy" };
    }
    return { allowed: true };
  },
  async discoverNativeTools({ workdir }) {
    const launcher = await resolveDshLauncher();
    if (!launcher) throw new Error("DeepSeek Harness dsh CLI is not installed.");
    await verifiedProfile(launcher, workdir);
    return {
      verifiedTools: ["apply_patch", "edit", "glob", "grep", "read", "write", "workspace.glob", "workspace.list", "workspace.patch_text", "workspace.read", "workspace.search", "workspace.write"],
      detail: "DeepSeek Harness ACP uses a verified profile overlay to enable only OGS-authorized file tools; shell, web, MCP, jobs, subagents, and dynamic tools remain disabled.",
      resources: this.getResourceCapabilities?.()
    };
  },
  async discover({ workdir }) {
    const configuredModel = defaultAcpModel({ ...DEFINITION, command: "dsh", args: [] });
    const launcher = await resolveDshLauncher();
    if (!launcher) {
      const models = configuredModel === "default" ? [] : [{
        backend: "dsh", modelId: configuredModel, runnable: false, name: configuredModel,
        status: "unavailable", capabilities: { textInput: true, textOutput: true, toolcall: true }, variants: []
      } satisfies ModelCatalogEntry];
      return { status: "not_installed", detail: "DeepSeek Harness dsh CLI is not installed.", models };
    }
    try {
      const profile = await verifiedProfile(launcher, workdir);
      const prepared = await prepareDshClient(launcher, {
        executionDirectory: workdir,
        request: {
          roleId: "dsh-discovery", prompt: "", schema: {}, modelId: "default", workdir, directory: workdir,
          timeoutMs: 30_000, maxOutputBytes: 4096, effectiveTools: [],
          effectiveEnvironmentPolicy: {
            ogsContractVersion: 2, schemaVersion: 1, root: resolve(workdir),
            filesystem: { read: false, write: false }, process: false, network: false,
            limits: { timeoutMs: 30_000, maxOutputBytes: 4096, maxStorageBytes: 0 }, policyDigest: "discovery"
          }
        } as BackendExecuteRequest
      });
      let client: AcpClient | undefined;
      let session: Awaited<ReturnType<AcpClient["createSessionInfo"]>>;
      try {
        client = await AcpClient.start({
          command: launcher.command,
          args: prepared.options.args ?? [...launcher.argsPrefix, "--profile", "acp"],
          env: prepared.options.env,
          shell: false,
          cwd: workdir,
          protocolVersion: 1
        });
        session = await client.createSessionInfo(workdir, 30_000);
      } finally {
        try {
          await client?.close();
        } finally {
          await prepared.dispose?.();
        }
      }
      let models = catalogModels(session.models ?? [], session.reasoning);
      if (!models.length && session.modelId) models = [{
        backend: "dsh", modelId: session.modelId, runnable: true, name: session.modelId,
        status: "discovered", capabilities: { textInput: true, textOutput: true, toolcall: true }, variants: [],
        ...(session.reasoning ? { reasoning: session.reasoning } : {})
      }];
      if (configuredModel !== "default" && !models.some((model) => model.modelId === configuredModel)) {
        models.push({ backend: "dsh", modelId: configuredModel, runnable: false, name: configuredModel, status: "unverified", capabilities: { textInput: true, textOutput: true, toolcall: true }, variants: [] });
      }
      return { status: "runnable", detail: `DeepSeek Harness ${profile.version} ACP ready; ${models.length} configured model${models.length === 1 ? "" : "s"} found.`, models };
    } catch (error) {
      return { status: "installed_but_broken", detail: error instanceof Error ? error.message : String(error), models: [] };
    }
  },
  async startRun(args) {
    const launcher = await resolveDshLauncher();
    if (!launcher) throw new Error("DeepSeek Harness dsh CLI is not installed.");
    const definition: AcpAdapterDefinition = {
      ...DEFINITION,
      command: launcher.command,
      args: [...launcher.argsPrefix, "--profile", "acp"],
      env: launcher.env,
      shell: false,
      async createClientOptions(clientArgs) {
        return prepareDshClient(launcher, clientArgs);
      }
    };
    return createAcpRunSession(definition, args);
  },
  async probe({ modelId, workdir, timeoutMs }) {
    const launcher = await resolveDshLauncher();
    if (!launcher) throw new Error("DeepSeek Harness dsh CLI is not installed.");
    const environment: EffectiveEnvironmentPolicy = {
      ogsContractVersion: 2,
      schemaVersion: 1,
      root: resolve(workdir),
      filesystem: { read: false, write: false },
      process: false,
      network: false,
      limits: { timeoutMs, maxOutputBytes: 4096, maxStorageBytes: 0 },
      policyDigest: "probe"
    };
    const prepared = await prepareDshClient(launcher, {
      executionDirectory: workdir,
      request: {
        roleId: "dsh-model-probe", prompt: "", schema: {}, modelId, workdir, directory: workdir,
        timeoutMs, maxOutputBytes: 4096, effectiveTools: [], effectiveEnvironmentPolicy: environment
      } as BackendExecuteRequest
    });
    let client: AcpClient | undefined;
    try {
      client = await AcpClient.start({
        command: launcher.command,
        args: prepared.options.args ?? [...launcher.argsPrefix, "--profile", "acp"],
        env: prepared.options.env,
        shell: false,
        cwd: workdir,
        timeoutMs
      });
      const session = await client.createSessionInfo(workdir, timeoutMs);
      if (session.modelId !== modelId) await client.setModel(session.sessionId, modelId, timeoutMs);
      if (session.reasoning?.kind !== "effort" || !session.reasoning.supported || !session.reasoning.levels.includes("low")) {
        fail("REASONING_UNSUPPORTED", "The selected DeepSeek ACP model does not advertise the low reasoning level required for this probe.");
      }
      await client.setReasoning(session.sessionId, "low", session.reasoning, timeoutMs);
      await client.request("session/prompt", { sessionId: session.sessionId, prompt: [{ type: "text", text: 'Return exactly {"ok":true}' }] }, timeoutMs);
    } finally {
      try {
        await client?.close();
      } finally {
        await prepared.dispose?.();
      }
    }
  }
};

export function discoverDshConfiguredModel(): string {
  return defaultAcpModel({ ...DEFINITION, command: "dsh", args: [] });
}

export function normalizeDshEffectiveTools(effectiveTools: string[] | undefined): DshToolSet {
  return normalizeTools(effectiveTools);
}

export function buildDshProfilePatchForInspection(args: {
  entries: DshEntry[];
  effectiveTools: string[];
  root: string;
  environment: EffectiveEnvironmentPolicy;
}): DshEntry[] {
  return buildProfilePatch(args.entries, normalizeTools(args.effectiveTools), resolve(args.root), args.environment);
}

export function resolveDshSandboxRootForInspection(args: {
  request: BackendExecuteRequest;
  executionDirectory: string;
  environment: EffectiveEnvironmentPolicy;
}): string {
  return resolveDshSandboxRoot(args.request, args.executionDirectory, args.environment);
}
