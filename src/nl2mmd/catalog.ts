/**
 * @fileoverview NL2MMD catalog/context loader from local OGSystem project metadata.
 * File Set: nl2mmd-context
 * Responsibilities:
 * - Load runtime/law/role/model metadata into one prompt-ready context.
 * - Resolve role mentions and expose supported DSL dictionary.
 * Boundaries:
 * - Does not call LLMs or generate Mermaid drafts.
 */
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";

import {
  DEFAULT_ROLE_REPO,
  resolveProjectRoleRootDir,
  resolveTemplateRoleRootDir
} from "../runtime/bundled-repos.js";
import {
  validateLawsConfig,
  validateRuntimeConfig
} from "../runtime/config.js";
import { readJsonFile } from "../runtime/json-file.js";
import { chooseDefaultModelFromCatalog, loadModelCatalog } from "../runtime/model-catalog.js";
import { isDirectModelRef } from "../runtime/model-selection.js";
import { loadExecutionBindingsV2 } from "../runtime/policy-contract-loader.js";
import { loadRolePackage } from "../runtime/role-repo.js";
import { designDigest, loadSystemDesign } from "../design/index.js";
import { logNl2MmdDebug } from "./logger.js";
import type { Nl2MmdContext, Nl2MmdRoleMention, Nl2MmdSupportedDictionary } from "./types.js";

function isFileNotFoundError(error: unknown): error is NodeJS.ErrnoException {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

function isMissingPathError(error: unknown, path: string): boolean {
  return (
    isFileNotFoundError(error) &&
    typeof (error as { path?: unknown }).path === "string" &&
    (error as { path: string }).path === path
  );
}

async function readJsonFileIfExists(path: string): Promise<unknown | undefined> {
  try {
    return await readJsonFile(path);
  } catch (error) {
    if (isFileNotFoundError(error)) {
      return undefined;
    }
    throw error;
  }
}

function compact<T>(items: Array<T | undefined>): T[] {
  return items.filter((item): item is T => item !== undefined);
}

async function listDirectoryNamesIfExists(path: string): Promise<string[]> {
  try {
    return (await readdir(path, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if (isFileNotFoundError(error)) {
      return [];
    }
    throw error;
  }
}

function dedupeByKey<T>(items: T[], keyFor: (item: T) => string): T[] {
  const seen = new Set<string>();
  const deduped: T[] = [];
  for (const item of items) {
    const key = keyFor(item);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(item);
  }
  return deduped;
}

function getDefaultRuntimeConfig(path: string) {
  return validateRuntimeConfig(
    {
      executor: "opencode",
      roleRepo: DEFAULT_ROLE_REPO,
      runsDir: ".ogs/runs",
      workspace: {
        rolesDir: "roles",
        privateDirName: "private",
        workspaceIsolation: "role"
      },
      redaction: {
        enabled: true
      },
      opencode: {
        baseArgs: ["run"]
      }
    },
    path
  );
}

function getOutputEvents(schema: unknown): string[] {
  if (typeof schema !== "object" || schema === null || Array.isArray(schema)) {
    return [];
  }
  const record = schema as {
    properties?: {
      event?: {
        enum?: unknown;
      };
    };
  };
  return Array.isArray(record.properties?.event?.enum)
    ? record.properties.event.enum.filter((item): item is string => typeof item === "string")
    : [];
}

export function getSupportedNl2MmdDictionary(): Nl2MmdSupportedDictionary {
  return {
    flowcharts: ["flowchart TD", "flowchart LR"],
    boundaryTokens: ["start[开始]", "end[结束]"],
    exactMetadataKeys: [
      "engine",
      "system.id",
      "system.version",
      "law.global",
      "start.dispatch.mode",
      "start.dispatch.count",
      "end.join.mode",
      "end.join.min",
      "handoff.mode",
      "handoff.contracts"
    ],
    metadataPrefixes: [
      "exec.bind.",
      "role.mode.",
      "join.mode.",
      "join.min.",
      "join.sources.",
      "context.map.",
      "loop.max.",
      "route.order.",
      "review.mode.",
      "review.timeout.",
      "review.timeout.action.",
      "review.rework.target.",
      "review.rework.max.",
      "review.terminate.scope."
    ],
    roleModes: ["parallel_split"],
    joinModes: ["all_of", "quorum_of"],
    mentionPrefix: "@",
    nodeTokenPattern: "nodeId[Role:roleId]",
    edgePattern: "fromToken -->|EVENT| toToken (tokens: start[开始]/end[结束] or nodeId[Role:roleId]; Start event is START)"
  };
}

function splitModelRef(modelRef: string): { provider: string; model: string } {
  const separator = modelRef.indexOf("/");
  if (separator <= 0 || separator === modelRef.length - 1) {
    return {
      provider: "unknown",
      model: modelRef
    };
  }
  return {
    provider: modelRef.slice(0, separator),
    model: modelRef.slice(separator + 1)
  };
}

function gatherSelectionModelRefs(context: Nl2MmdContext["modelSelection"]): string[] {
  if (!context) {
    return [];
  }
  return [
    context.defaults?.backend && context.defaults.modelId ? `${context.defaults.backend}/${context.defaults.modelId}` : undefined,
    ...Object.values(context.roles ?? {}).map((entry) => entry.backend && entry.modelId ? `${entry.backend}/${entry.modelId}` : undefined)
  ].filter((value): value is string => isDirectModelRef(value));
}

export async function loadNl2MmdContext(args: {
  workdir: string;
  runtimeConfigPath?: string;
  lawsPath?: string;
}): Promise<Nl2MmdContext> {
  const startedAt = Date.now();
  const runtimePath = args.runtimeConfigPath ?? resolve(args.workdir, ".ogs", "runtime.json");
  const runtimeConfigSource = await readJsonFileIfExists(runtimePath);
  const runtimeConfig =
    runtimeConfigSource !== undefined
      ? validateRuntimeConfig(runtimeConfigSource, runtimePath)
      : getDefaultRuntimeConfig(runtimePath);

  const roleRootDir = resolveProjectRoleRootDir(args.workdir, runtimeConfig.roleRepo);
  const templateRoleRootDir = resolveTemplateRoleRootDir();
  const modelCatalogPath = resolve(args.workdir, ".ogs", "model-catalog.json");
  const rawModelCatalog = await loadModelCatalog(modelCatalogPath);
  // NL2MMD may display available provider models, but Runtime bindings are
  // sourced only from the v2 Harness document. Keep this projection in memory
  // so generation never creates or reads the retired model-selection asset.
  const executionBindings = await loadExecutionBindingsV2(resolve(args.workdir, ".ogs", "execution-bindings.json")).catch(() => undefined);
  const modelSelection = executionBindings ? {
    configVersion: "3" as const,
    defaults: executionBindings.defaults?.harnessTemplate && executionBindings.harnessTemplates?.[executionBindings.defaults.harnessTemplate]
      ? { backend: executionBindings.harnessTemplates[executionBindings.defaults.harnessTemplate].backend, modelId: executionBindings.harnessTemplates[executionBindings.defaults.harnessTemplate].model, variant: undefined, timeoutMs: executionBindings.harnessTemplates[executionBindings.defaults.harnessTemplate].environment.limits?.timeoutMs, maxOutputBytes: executionBindings.harnessTemplates[executionBindings.defaults.harnessTemplate].environment.limits?.maxOutputBytes }
      : undefined,
    roles: Object.fromEntries(Object.entries(executionBindings.roles).flatMap(([roleId, binding]) => {
      const template = executionBindings.harnessTemplates?.[binding.harnessTemplate];
      return template ? [[roleId, { backend: template.backend, modelId: template.model, variant: undefined, timeoutMs: template.environment.limits?.timeoutMs, maxOutputBytes: template.environment.limits?.maxOutputBytes }]] : [];
    }))
  } : undefined;

  const roleEntries = dedupeByKey(
    [
      ...(await listDirectoryNamesIfExists(roleRootDir)),
      ...(await listDirectoryNamesIfExists(templateRoleRootDir))
    ].filter((name) => !name.startsWith("_")),
    (name) => name
  );

  const roleCatalog = compact(
    await Promise.all(
      roleEntries.map(async (roleId) => {
        const rootsToTry = [roleRootDir, templateRoleRootDir];
        try {
          for (const candidateRoot of rootsToTry) {
            const manifestPath = resolve(candidateRoot, roleId, "role.json");
            try {
              const rolePackage = await loadRolePackage({ roleId, roleRootDir: candidateRoot });
              return {
                roleId,
                name: rolePackage.manifest.name,
                description: rolePackage.manifest.description,
                tags: rolePackage.manifest.tags ?? [],
                preferredModelTags: rolePackage.manifest.preferredModelTags ?? [],
                outputEvents: getOutputEvents(rolePackage.outputSchema)
              };
            } catch (error) {
              if (isMissingPathError(error, manifestPath)) {
                continue;
              }
              throw error;
            }
          }
          return undefined;
        } catch (error) {
          throw error;
        }
      })
    )
  );

  const modelCatalog = dedupeByKey(
    [
      ...(rawModelCatalog?.models.map((entry) => ({
        modelRef: entry.modelId.includes("/") ? entry.modelId : `${entry.backend}/${entry.modelId}`,
        provider: entry.backend,
        model: entry.modelId,
        name: entry.name,
        status: entry.status,
        reasoningEffort: undefined,
        variants: entry.variants,
        tags: [
          ...(entry.status ? [entry.status] : []),
          ...(entry.capabilities.toolcall ? ["toolcall"] : []),
          ...(entry.capabilities.textInput ? ["text-input"] : []),
          ...(entry.capabilities.textOutput ? ["text-output"] : [])
        ]
      })) ?? []),
      ...gatherSelectionModelRefs(modelSelection).map((modelRef) => {
        const { provider, model } = splitModelRef(modelRef);
        return {
          modelRef,
          provider,
          model,
          name: undefined,
          status: undefined,
          reasoningEffort: undefined,
          variants: [],
          tags: ["selection"]
        };
      })
    ],
    (item) => item.modelRef
  ).sort((left, right) => left.modelRef.localeCompare(right.modelRef));

  const defaultCatalogModel = rawModelCatalog ? chooseDefaultModelFromCatalog(rawModelCatalog) : undefined;
  const defaultModelRef = modelSelection?.defaults?.backend && modelSelection.defaults.modelId
    ? `${modelSelection.defaults.backend}/${modelSelection.defaults.modelId}`
    : defaultCatalogModel
      ? `${defaultCatalogModel.backend}/${defaultCatalogModel.modelId}`
      : modelCatalog[0]?.modelRef;
  const defaultModelVariant = modelSelection?.defaults?.variant;
  const defaultTimeoutMs = modelSelection?.defaults?.timeoutMs ?? 120000;
  const defaultMaxOutputBytes = modelSelection?.defaults?.maxOutputBytes ?? 65536;

  let lawIds: string[] = [];
  const lawsPath = args.lawsPath ?? resolve(args.workdir, ".ogs", "laws.json");
  const lawsSource = await readJsonFileIfExists(lawsPath);
  if (lawsSource !== undefined) {
    const laws = validateLawsConfig(lawsSource, lawsPath);
    lawIds = laws.laws.map((item) => item.lawId).sort();
  }

  const design = await loadSystemDesign(args.workdir);
  const designContext = design
    ? {
        canonicalPath: "system.design.json" as const,
        schemaVersion: 1 as const,
        revision: design.revision,
        digest: designDigest(design),
        systemId: design.system.systemId,
        systemVersion: design.system.systemVersion,
        entryRoleIds: design.transitions.filter((item) => item.fromSeatId === "__system_start__").map((item) => item.toSeatId),
        seatIds: Object.keys(design.seats).sort(),
        transitions: design.transitions.map((item) => ({
          fromSeatId: item.fromSeatId,
          toSeatId: item.toSeatId,
          eventType: item.eventType
        })),
        stateRef: design.state.ref,
        hardConstraints: [
          "The design document is canonical runtime input; Mermaid is import/export only.",
          "Every generated transition must reference declared seats and use an uppercase event type.",
          "Entry seat, join sources, loop budgets, review policies, and bindings must remain explicit.",
          "Do not invent role packages, tools, state fields, or model capabilities absent from the local project."
        ]
      }
    : undefined;

  const context = {
    workdir: args.workdir,
    roleRootDir,
    templateRoleRootDir,
    roleCatalog,
    modelCatalog,
    rawModelCatalog,
    modelSelection,
    defaultModelRef,
    defaultModelVariant,
    defaultTimeoutMs,
    defaultMaxOutputBytes,
    lawIds,
    designContext,
    supportedDictionary: getSupportedNl2MmdDictionary()
  };
  logNl2MmdDebug("context.loaded", {
    workdir: args.workdir,
    runtimePath,
    runtimeConfigSource: runtimeConfigSource !== undefined ? "file" : "default",
    modelCatalogPath,
    modelCatalogLoaded: rawModelCatalog !== undefined,
    executionBindingsLoaded: executionBindings !== undefined,
    defaultModelRef: defaultModelRef ?? "(none)",
    lawsPath,
    lawsLoaded: lawsSource !== undefined,
    roleCount: roleCatalog.length,
    modelCount: modelCatalog.length,
    durationMs: Date.now() - startedAt
  });
  return context;
}

export function extractRoleMentions(text: string): string[] {
  const matches = text.match(/@[A-Za-z0-9._:-]+/g) ?? [];
  return Array.from(new Set(matches.map((item) => item.slice(1))));
}

export function resolveRoleMentions(text: string, context: Nl2MmdContext): Nl2MmdRoleMention[] {
  const known = new Set(context.roleCatalog.map((item) => item.roleId));
  return extractRoleMentions(text).map((roleId) => ({
    mention: `@${roleId}`,
    roleId,
    exists: known.has(roleId)
  }));
}
