/**
 * @fileoverview Minimal read-mostly visualization server for OGSystem runs.
 * Responsibilities:
 * - Serve run summaries, details, event snapshots, and a lightweight SSE stream.
 * - Render a single-page observability UI without a front-end build toolchain.
 * Boundaries:
 * - Read-mostly; mutations are limited to lifecycle/control-plane entrypoints.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { spawn } from "node:child_process";
import { appendFile, mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { isIP, type Server as NetServer } from "node:net";
import { dirname, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

import { runSystemWithAdapter } from "../runtime/adapter.js";
import { randomUUID } from "node:crypto";
import { createRunId } from "../runtime/run-artifacts.js";
import { loadSystemFromMermaid } from "../runtime/parse-mermaid.js";
import { parseSystemFromMermaidSource } from "../runtime/parse-mermaid.js";
import {
  applyChangeSet,
  designDigest,
  exportDesignToMermaid,
  systemDefinitionToDesign,
  validateSystemDesign,
  loadSystemDesign,
  saveSystemDesign,
  systemDesignPath,
  applyProposal,
  defaultProposalWorkspaceId,
  DEFAULT_PROPOSAL_DRAFT_ID,
  loadProposal,
  readProposalUserView,
  acceptProposal,
  compareProposalVersions,
  listProposals,
  restoreProposalVersion,
  undoProposal,
  proposalFingerprint,
  proposalPermissionFingerprint,
  proposalModelCapabilityFingerprint,
  proposalPath,
  type ChangeSet,
  type SystemDesignDocument
} from "../design/index.js";
import { NL2OGS_PROMPT_VERSION, toUserAuthoringView } from "../nl2ogs/index.js";
import {
  rebuildRunsIndex,
  RunRoleIoLookupError,
  recordControlPlaneAudit,
  assertSafeHumanReviewId,
  syncProjectModels,
} from "../runtime/project-lifecycle.js";
import { redactUnknown } from "../runtime/redaction.js";
import {
  createLocalControlPlaneIdentityProvider,
  type AuthenticatedControlPlaneIdentity,
  type ControlPlaneAction,
  type ControlPlanePrincipal,
  type ControlPlaneIdentityProvider
} from "../runtime/identity.js";
import { readJsonFile, writeJsonFileAtomic, writeTextFileAtomic } from "../runtime/json-file.js";
import { loadModelCatalog } from "../runtime/model-catalog.js";
import { defaultBackendRegistry, projectBackendCapabilityDirectory } from "../runtime/model-backend-registry.js";
import { loadExecutionBindingsV2 } from "../runtime/contract-v2-loader.js";
import { loadConversationRunProjection, normalizeConversationItemStatus } from "../runtime/conversation-projector.js";
import {
  inspectRun,
  inspectRunRoleIo,
  loadIndexedRuns,
  loadPersistedRunsIndex,
  loadRunDetail,
  loadRunEventsSnapshot,
  loadRunRuntimeEventsIncremental,
  loadRunRuntimeEventsSnapshot,
  loadRunLogs,
  resolveRunDir,
  type LoadedRunDetail
} from "./run-query-service.js";
import { inspectHumanReview, listHumanReviews } from "./review-query-service.js";
import { requestStop, writeHumanReviewDecision } from "./run-control-service.js";
import { HumanReviewCommentError } from "../runtime/human-review-comment.js";
import { loadProjectMaterialSnapshots, loadProjectRunPlan } from "../runtime/project-run.js";
import { loadSideEffects } from "../runtime/side-effect-store.js";
import type { ProjectMaterialInput, ProjectRunMode } from "../runtime/project-run.js";
import { evaluateProjectRunPlan, evaluateProjectRunResult } from "../runtime/project-quality.js";
import { loadProjectRunState } from "../runtime/project-run-state.js";
import { acquireProjectWriteLock } from "../runtime/project-run-lock.js";
import { computeProjectAssetDigest } from "../runtime/project-asset-digest.js";
import { writeProjectRunControl } from "../runtime/project-run-control.js";
import {
  createServeSession,
  fingerprintServeProject,
  listServeSessions,
  persistServeSession,
  readServeSession,
  type ServeProject,
  type ServeSession
} from "./session-service.js";
import {
  inspectRunContractStatusVisualization,
  inspectRunFailureVisualization,
  inspectRunResumeDiagnostics,
  inspectRunResumeReadiness
} from "./data.js";
import { inspectProjectOpsSummaryVisualization } from "./ops-summary-projection.js";
import { inspectProjectReadiness } from "./project-readiness.js";
import {
  createProjectVisualization,
  exportTeamPackage,
  inspectProjectBindingVisualization,
  inspectProjectConfigVisualization,
  inspectProjectContractVisualization,
  inspectProjectRolePackageFilesVisualization,
  inspectProjectRolePackagesVisualization,
  inspectProjectSystemVisualization,
  inspectProjectSystemWorkbench,
  inspectProjectWorkspace,
  inspectProjectVisualization,
  getProjectProjectionCacheStats,
  invalidateProjectProjectionCache,
  importInstalledRolesVisualization,
  listInstalledRoleCatalog,
  listProjectRolesVisualization,
  saveProjectRolePackageFilesVisualization,
  saveProjectContractFileVisualization,
  saveProjectSystemSource,
  validateProjectSystemSource
} from "./project-projection.js";
import { inspectRunGraphVisualization } from "./run-graph-projection.js";
import {
  authoringToGraphSnapshot,
  importMermaidToAuthoring,
  inspectStudioBridgeDraft,
  loadStudioAuthoringDraft,
  saveStudioAuthoringDraft,
  serializeAuthoringToMermaid,
  harnessBindingsAsModelSelection,
  type StudioAuthoringDocument
} from "./studio-authoring.js";
import {
  parseStudioChatToOgsRequest,
  StudioChatToOgsDependencyError,
  runStudioChatToOgsTurn,
  type StudioChatToOgsSessionMap
} from "./studio-chat-to-ogs.js";
import { listStudioAuthoringTemplates } from "./studio-templates.js";
import {
  mapControlActionView,
  mapErrorView,
  mapFailureProjectionView,
  mapProjectTransferView,
  mapResumeReadinessView,
  mapResumeDiagnosticsView,
  mapReviewDetailView,
  mapReviewQueueView,
  mapRunDetailView,
  mapRunLifecycleView,
  mapPublicRuntimeState,
  mapWorkbenchSaveView,
  mapWorkbenchValidationView,
  mapWorkbenchView,
  type RunHeader
} from "./dto.js";
import { renderPageHtml as renderVisualizerPageHtml } from "./page-shell.js";
import {
  getDictionary,
  resolveLocaleFromAcceptLanguage,
  resolveLocaleFromQuery,
  type Locale
} from "./i18n/index.js";
import {
  JsonBodyError,
  readJsonRequestBody
} from "./request-body.js";
import {
  asNumber,
  asRecord,
  asString
} from "./json-guards.js";

function asStringArray(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : undefined;
}
import {
  cachePendingProjectCreateResponse,
  cacheProjectCreateResponse,
  clearPendingProjectCreateResponse,
  clearRunsListCache,
  createRunsListCacheEntry,
  getRunsListCacheStats,
  getVisualizerSseMetricsSnapshot,
  getVisualizerPrometheusMetrics,
  recordVisualizerHttpResponse,
  readCachedProjectCreateResponse,
  readFallbackRunsListCache,
  readPendingProjectCreateResponse,
  readRunsListCache,
  recordSseConnectionClosed,
  recordSseConnectionOpened,
  recordSseSnapshotAttempt,
  recordSseSnapshotError,
  recordSseTick,
  recordSseWrite,
  type ProjectCreateRequestCacheEntry,
  writeRunsListCache
} from "./server-runtime-state.js";

type VisualizationServerOptions = {
  workdir: string;
  serveProject?: ServeProject;
  host: string;
  port: number;
  tls?: { cert: string; key: string };
  identityProvider?: ControlPlaneIdentityProvider<IncomingMessage>;
  projectCreateRequestCacheTtlMs?: number;
  projectCreateRequestCacheMaxSize?: number;
  testHooks?: {
    projectCreate?: {
      cleanupFailurePatterns?: string[];
      forceCreateFailure?: boolean;
    };
    studioChat?: {
      forceDependencyFailureMessage?: string;
    };
  };
};

type VisualizationServerState = {
  workdir: string;
  serveProject?: ServeProject;
  turnQueue: Promise<void>;
  turnAcceptLocks: Map<string, Promise<void>>;
  projectCreateRequests: Map<string, ProjectCreateRequestCacheEntry>;
  projectCreateRequestCacheTtlMs: number;
  projectCreateRequestCacheMaxSize: number;
  studioChatToOgsSessions: StudioChatToOgsSessionMap;
  identityProvider: ControlPlaneIdentityProvider<IncomingMessage>;
  testHooks?: VisualizationServerOptions["testHooks"];
};

class HttpError extends Error {
  statusCode: number;
  errorCode: string;
  details?: unknown;

  constructor(statusCode: number, errorCode: string, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
  }
}

const API_PREFIX = "/api/v2";
const DEFAULT_PROJECT_CREATE_REQUEST_CACHE_TTL_MS = 15 * 60 * 1000;
const DEFAULT_PROJECT_CREATE_REQUEST_CACHE_MAX_SIZE = 128;
const MAX_JSON_REQUEST_BYTES = 1024 * 1024;
const VISUALIZER_MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const STUDIO_GRAPH_ASSET_PATH = VISUALIZER_MODULE_DIR.endsWith(`${sep}src${sep}visualizer`)
  ? resolve(VISUALIZER_MODULE_DIR, "..", "..", "dist", "visualizer", "studio-client", "studio-graph.js")
  : resolve(VISUALIZER_MODULE_DIR, "studio-client", "studio-graph.js");
const VISUALIZER_CLIENT_ASSET_PATH = VISUALIZER_MODULE_DIR.endsWith(`${sep}src${sep}visualizer`)
  ? resolve(VISUALIZER_MODULE_DIR, "..", "..", "dist", "visualizer", "assets", "client-app.js")
  : resolve(VISUALIZER_MODULE_DIR, "assets", "client-app.js");
const STATIC_ASSET_ROUTES = new Map<string, { filePath: string; contentType: string }>([
  [
    "/assets/client-app.js",
    {
      filePath: VISUALIZER_CLIENT_ASSET_PATH,
      contentType: "application/javascript; charset=utf-8"
    }
  ],
  [
    "/assets/studio-graph.js",
    {
      filePath: STUDIO_GRAPH_ASSET_PATH,
      contentType: "application/javascript; charset=utf-8"
    }
  ]
]);
function jsonResponse(
  response: ServerResponse,
  statusCode: number,
  value: unknown
): void {
  const body = `${JSON.stringify(value, null, 2)}\n`;
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body)
  });
  response.end(body);
}

function textResponse(
  response: ServerResponse,
  statusCode: number,
  value: string,
  contentType = "text/plain; charset=utf-8"
): void {
  response.writeHead(statusCode, {
    "content-type": contentType,
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(value)
  });
  response.end(value);
}

function assetResponse(
  response: ServerResponse,
  value: string,
  contentType: string
): void {
  response.writeHead(200, {
    "content-type": contentType,
    "cache-control": "no-cache",
    "x-content-type-options": "nosniff",
    "content-length": Buffer.byteLength(value)
  });
  response.end(value);
}

function normalizePositiveInteger(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : fallback;
}

function readProjectRunMode(value: unknown, dryRun: boolean, hasProjectContext: boolean): ProjectRunMode | undefined {
  if (value === undefined) {
    return dryRun && hasProjectContext ? "dry-run" : undefined;
  }
  if (value !== "dry-run" && value !== "sandbox" && value !== "real") {
    throw new HttpError(400, "INVALID_RUN_MODE", "runMode must be dry-run, sandbox, or real.");
  }
  if (value === "dry-run" && !dryRun) {
    throw new HttpError(400, "RUN_MODE_MISMATCH", "runMode=dry-run requires dryRun=true.");
  }
  return value;
}

function readMaterialInputs(value: unknown): ProjectMaterialInput[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw new HttpError(400, "INVALID_MATERIAL_INPUTS", "materialInputs must be an array.");
  }
  return value.map((item, index) => {
    const record = asRecord(item);
    const materialId = asString(record?.materialId);
    const sourcePath = asString(record?.sourcePath);
    if (!materialId || !sourcePath) {
      throw new HttpError(400, "INVALID_MATERIAL_INPUT", `materialInputs[${index}] requires materialId and sourcePath.`);
    }
    const ranges = record?.selectedRanges;
    if (ranges !== undefined && (!Array.isArray(ranges) || ranges.some((range) => {
      const value = asRecord(range);
      return value && value.start !== undefined && typeof value.start !== "number";
    }))) {
      throw new HttpError(400, "INVALID_MATERIAL_RANGES", `materialInputs[${index}].selectedRanges is invalid.`);
    }
    return {
      materialId,
      sourcePath,
      contentType: asString(record?.contentType),
      selectedRanges: Array.isArray(ranges) ? ranges as Array<{ start?: number; end?: number }> : undefined
    };
  });
}

function readProjectCreatePayload(body: Record<string, unknown>): {
  projectName?: unknown;
  templateId?: unknown;
  conflictStrategy?: unknown;
} {
  const wizard = asRecord(body.wizard);
  return {
    projectName: body.projectName ?? wizard?.projectName,
    templateId: body.templateId ?? wizard?.templateId,
    conflictStrategy: body.conflictStrategy ?? wizard?.conflictStrategy
  };
}

function isSimulationRun(resolvedConfig: unknown): boolean {
  const record = asRecord(resolvedConfig);
  const effective = asRecord(record?.effective);
  const invocation = asRecord(effective?.invocation);
  return invocation?.dryRun === true;
}

function extractGraphState(state: unknown): Record<string, unknown> | undefined {
  if (typeof state !== "object" || state === null || Array.isArray(state)) {
    return undefined;
  }
  const record = state as Record<string, unknown>;
  const nested = record.graphState;
  if (typeof nested === "object" && nested !== null && !Array.isArray(nested)) {
    return nested as Record<string, unknown>;
  }
  return record;
}

function getBranchCount(graphState: Record<string, unknown> | undefined): number {
  const branchRecords = graphState?.branchRecords;
  if (typeof branchRecords !== "object" || branchRecords === null || Array.isArray(branchRecords)) {
    return 0;
  }
  return Object.values(branchRecords as Record<string, unknown>).filter((value) => {
    return (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      asString((value as Record<string, unknown>).status) === "active"
    );
  }).length;
}

function getAuditCount(graphState: Record<string, unknown> | undefined): number {
  const recentAudits = graphState?.recentAudits;
  return Array.isArray(recentAudits) ? recentAudits.length : 0;
}

function getPendingReviewCount(
  graphState: Record<string, unknown> | undefined,
  summary: Record<string, unknown> | undefined
): number {
  const summaryCount = asNumber(summary?.pendingReviewCount);
  if (summaryCount !== undefined) {
    return summaryCount;
  }
  const pendingReviews = graphState?.pendingReviewsById;
  if (typeof pendingReviews !== "object" || pendingReviews === null || Array.isArray(pendingReviews)) {
    return 0;
  }
  return Object.values(pendingReviews as Record<string, unknown>).filter((value) => {
    return (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      ["pending", "paused"].includes(asString((value as Record<string, unknown>).status) ?? "")
    );
  }).length;
}

function getHasWaitingHumanReview(
  graphState: Record<string, unknown> | undefined,
  summary: Record<string, unknown> | undefined
): boolean {
  const summaryFlag = summary?.hasWaitingHumanReview;
  if (typeof summaryFlag === "boolean") {
    return summaryFlag;
  }
  return getPendingReviewCount(graphState, summary) > 0;
}

function buildRunHeader(detail: LoadedRunDetail): RunHeader {
  const state = extractGraphState(detail.state);
  const summary =
    typeof detail.summary === "object" && detail.summary !== null && !Array.isArray(detail.summary)
      ? (detail.summary as Record<string, unknown>)
      : undefined;
  const status =
    asString(summary?.status) ??
    asString(state?.status) ??
    asString((detail.state as Record<string, unknown> | undefined)?.status) ??
    "unknown";
  const transitionCount =
    asNumber(summary?.transitionCount) ??
    asNumber(state?.transitionCount) ??
    asNumber((detail.state as Record<string, unknown> | undefined)?.transitionCount) ??
    0;
  const finalRoleIds =
    asStringArray(summary?.finalRoleIds) ??
    asStringArray(state?.finalRoleIds) ??
    asStringArray((detail.state as Record<string, unknown> | undefined)?.finalRoleIds);
  const lastExecutedRoleId =
    asString(summary?.lastRoleId) ??
    asString(state?.lastExecutedRoleId) ??
    asString((detail.state as Record<string, unknown> | undefined)?.lastExecutedRoleId);
  const error =
    asString(state?.error) ??
    asString((detail.state as Record<string, unknown> | undefined)?.error);
  const pendingReviewCount = getPendingReviewCount(state, summary);
  const hasWaitingHumanReview = getHasWaitingHumanReview(state, summary);

  return {
    runId: detail.runId,
    runDir: detail.runDir,
    status,
    transitionCount,
    finalRoleIds,
    lastExecutedRoleId,
    error,
    updatedAt:
      asString(summary?.updatedAt) ??
      asString((detail.resolvedConfig as Record<string, unknown> | undefined)?.updatedAt) ??
      "",
    activeBranches: getBranchCount(state),
    pendingReviewCount,
    hasWaitingHumanReview,
    recentAudits: getAuditCount(state),
    systemSource: detail.systemSource,
    isSimulation: isSimulationRun(detail.resolvedConfig),
    runMode: isSimulationRun(detail.resolvedConfig) ? "simulation" : "runtime"
  };
}

function invalidateAllProjectCaches(workdir: string): void {
  clearRunsListCache(workdir);
  invalidateProjectProjectionCache(workdir);
}

async function invalidateAttachedProjectConfirmation(workdir: string, reason: string): Promise<void> {
  const metaPath = resolve(workdir, ".site", "project.json");
  const meta = await readFile(metaPath, "utf8").then((value) => JSON.parse(value) as Record<string, unknown>).catch(() => undefined);
  if (!meta || meta.projectStatus !== "confirmed") return;
  await writeJsonFileAtomic(metaPath, {
    ...meta,
    projectStatus: "draft",
    projectDigest: null,
    confirmedAt: null,
    invalidatedReason: reason,
    updatedAt: new Date().toISOString()
  });
}

async function withProjectWriteLock<T>(workdir: string, operation: string, action: () => Promise<T>): Promise<T> {
  const lock = await acquireProjectWriteLock(workdir, operation);
  try {
    return await action();
  } finally {
    await lock.release();
  }
}

function resolveRuntimePathWithinProject(workdir: string, inputPath: string, label: string): string {
  const resolvedWorkdir = resolve(workdir);
  const resolvedPath = resolve(workdir, inputPath);
  if (
    resolvedPath !== resolvedWorkdir &&
    !resolvedPath.startsWith(`${resolvedWorkdir}${sep}`)
  ) {
    throw new HttpError(400, "PROJECT_PATH_OUTSIDE_WORKDIR", `${label} must stay within the current workdir.`, {
      inputPath
    });
  }
  return resolvedPath;
}

function resolveOptionalRuntimePathWithinProject(
  workdir: string,
  inputPath: string | undefined,
  label: string
): string | undefined {
  return inputPath ? resolveRuntimePathWithinProject(workdir, inputPath, label) : undefined;
}

function summarizeAdapterResult(result: unknown): Record<string, unknown> {
  const record = asRecord(result) ?? {};
  const runSummary = asRecord(record.runSummary) ?? {};
  const errorEnvelope = asRecord(record.errorEnvelope) ?? {};
  return {
    systemId: asString(record.systemId),
    systemVersion: asString(record.systemVersion),
    finalRoleIds: asStringArray(record.finalRoleIds),
    transitionCount: asNumber(runSummary.totalTransitions),
    stageCount: Array.isArray(record.stages) ? record.stages.length : undefined,
    error: asString(record.error),
    errorCode: asString(errorEnvelope.errorCode)
  };
}

async function handleApiRunsList(workdir: string, response: ServerResponse): Promise<void> {
  const indexStat = await stat(resolve(workdir, ".ogs", "runs-index.json")).catch(() => undefined);
  const cached = readRunsListCache(workdir, indexStat?.mtimeMs);
  if (cached) {
    jsonResponse(response, 200, { generatedAt: cached.generatedAt, runs: cached.runs });
    return;
  }
  const persisted = await loadPersistedRunsIndex(workdir);
  if (persisted) {
    const entry = createRunsListCacheEntry({
      generatedAt: persisted.generatedAt,
      runs: persisted.runs,
      indexMtimeMs: indexStat?.mtimeMs
    });
    writeRunsListCache(workdir, entry);
    jsonResponse(response, 200, { generatedAt: persisted.generatedAt, runs: persisted.runs });
    return;
  }
  const fallbackCached = readFallbackRunsListCache(workdir);
  if (fallbackCached) {
    jsonResponse(response, 200, { generatedAt: fallbackCached.generatedAt, runs: fallbackCached.runs });
    return;
  }
  const runs = await loadIndexedRuns(workdir);
  const fallbackEntry = createRunsListCacheEntry({
    generatedAt: new Date().toISOString(),
    runs
  });
  writeRunsListCache(workdir, fallbackEntry);
  jsonResponse(response, 200, { generatedAt: fallbackEntry.generatedAt, runs });
}

async function handleApiVisualizerDiagnostics(response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, {
    caches: {
      runsList: getRunsListCacheStats(),
      projectProjection: getProjectProjectionCacheStats()
    },
    sse: getVisualizerSseMetricsSnapshot()
  });
}

async function handleApiProjectSummary(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await inspectProjectVisualization(workdir));
}

async function handleApiProjectSystem(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await inspectProjectSystemVisualization(workdir));
}

async function handleApiProjectWorkbench(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, mapWorkbenchView(await inspectProjectSystemWorkbench({ workdir })));
}

async function handleApiProjectConfig(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await inspectProjectConfigVisualization(workdir));
}

/** Contract Set v2 removed the profile/tool execution registry. Keep the old
 * route as an explicit migration error so clients cannot silently recreate it. */
async function handleApiLegacyExecutionConfigRejected(): Promise<never> {
  throw new HttpError(
    410,
    "V2_LEGACY_EXECUTION_CONFIG",
    "profiles.json/tools.json are not accepted by Contract Set v2; configure a Harness Template through execution-bindings.json."
  );
}

async function handleApiProjectRoles(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await listProjectRolesVisualization(workdir));
}

async function handleApiProjectOpsSummary(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await inspectProjectOpsSummaryVisualization(workdir));
}

async function handleApiProjectBindings(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await inspectProjectBindingVisualization(workdir));
}

async function handleApiBackendCapabilities(workdir: string, response: ServerResponse): Promise<void> {
  const previewDocument = await readJsonFile(resolve(workdir, ".ogs", "capability-previews.json")).catch(() => undefined);
  const previewEntries = previewDocument && typeof previewDocument === "object" && !Array.isArray(previewDocument)
    ? (previewDocument as { backends?: unknown }).backends
    : undefined;
  const previews = new Map<string, { readiness: "ready" | "degraded" | "unavailable"; verifiedTools: string[] }>();
  if (Array.isArray(previewEntries)) {
    for (const entry of previewEntries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const record = entry as Record<string, unknown>;
      const backendId = typeof record.backendId === "string" ? record.backendId : undefined;
      const modelId = typeof record.modelId === "string" ? record.modelId : undefined;
      const readiness = record.readiness;
      const nativeTools = record.nativeTools;
      const verifiedTools = nativeTools && typeof nativeTools === "object" && !Array.isArray(nativeTools)
        ? (nativeTools as Record<string, unknown>).verifiedTools
        : undefined;
      if (!backendId || !modelId || (readiness !== "ready" && readiness !== "degraded" && readiness !== "unavailable") || !Array.isArray(verifiedTools) || !verifiedTools.every((tool) => typeof tool === "string")) continue;
      previews.set(`${backendId}/${modelId}`, { readiness, verifiedTools: [...verifiedTools] as string[] });
    }
  }
  jsonResponse(response, 200, {
    contractVersion: 2,
    userConfigurable: ["backend", "model", "allowedTools", "environment"],
    readOnlyDiagnostics: ["capabilities", "resources", "permission", "modes", "adapterVersion", "nativeTools"],
    backends: projectBackendCapabilityDirectory(defaultBackendRegistry, previews)
  });
}

async function handleApiProjectContracts(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await inspectProjectContractVisualization(workdir));
}

async function handleApiProjectContractSave(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const result = await withProjectWriteLock(workdir, "visualizer-contract-save", async () => {
    const result = await saveProjectContractFileVisualization({
      workdir,
      filePath: asString(body.filePath) ?? "",
      content: asString(body.content) ?? ""
    });
    await invalidateAttachedProjectConfirmation(workdir, "visualizer-contract-save");
    return result;
  });
  jsonResponse(response, 200, result);
}

async function handleApiProjectRolePackages(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await inspectProjectRolePackagesVisualization(workdir));
}

async function handleApiProjectRolePackageDetail(
  workdir: string,
  roleId: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  if (request.method?.toUpperCase() === "POST") {
    const body = await readJsonRequest(request);
    const result = await withProjectWriteLock(workdir, "visualizer-role-package-save", async () => {
      const result = await saveProjectRolePackageFilesVisualization({
        workdir,
        roleId,
        files: body.files ?? body
      });
      await invalidateAttachedProjectConfirmation(workdir, "visualizer-role-package-save");
      return result;
    });
    jsonResponse(response, 200, result);
    return;
  }
  jsonResponse(response, 200, await inspectProjectRolePackageFilesVisualization({ workdir, roleId }));
}

async function handleApiProjectReadiness(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await inspectProjectReadiness(workdir));
}

async function readJsonRequest(request: IncomingMessage): Promise<Record<string, unknown>> {
  try {
    return await readJsonRequestBody(request);
  } catch (error) {
    if (error instanceof JsonBodyError) {
      throw new HttpError(error.statusCode, error.errorCode, error.message, error.details);
    }
    throw error;
  }
}

async function handleApiProjectValidate(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const systemSource = asString(body.systemSource);
  if (!systemSource) {
    throw new HttpError(400, "SYSTEM_SOURCE_REQUIRED", "systemSource is required.");
  }
  const systemPath = asString(body.systemPath);
  jsonResponse(
    response,
    200,
    mapWorkbenchValidationView(await validateProjectSystemSource({ workdir, systemPath, systemSource }))
  );
}

async function handleApiProjectSave(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse,
  saveAs: boolean
): Promise<void> {
  const body = await readJsonRequest(request);
  const systemSource = asString(body.systemSource);
  if (!systemSource) {
    throw new HttpError(400, "SYSTEM_SOURCE_REQUIRED", "systemSource is required.");
  }
  const saveAsPath = asString(body.saveAsPath);
  if (saveAs && !saveAsPath) {
    throw new HttpError(400, "SAVE_AS_PATH_REQUIRED", "saveAsPath is required for save-as.");
  }
  const result = await withProjectWriteLock(workdir, saveAs ? "visualizer-system-save-as" : "visualizer-system-save", async () => {
    const result = await saveProjectSystemSource({
      workdir,
      systemSource,
      saveAsPath
    });
    await invalidateAttachedProjectConfirmation(workdir, saveAs ? "visualizer-system-save-as" : "visualizer-system-save");
    return result;
  });
  invalidateAllProjectCaches(workdir);
  jsonResponse(response, 200, mapWorkbenchSaveView(result));
}

async function handleApiStudioBridgeInspect(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = request.method?.toUpperCase() === "POST" ? await readJsonRequest(request) : {};
  const systemSource = asString(body.systemSource);
  const systemPath = asString(body.systemPath);
  jsonResponse(response, 200, await inspectStudioBridgeDraft({
    workdir,
    systemPath,
    systemSource,
    validateSystemSource: validateProjectSystemSource
  }));
}

async function handleApiStudioAuthoringGet(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await loadStudioAuthoringDraft(workdir));
}

function isLoopbackHost(host: string): boolean {
  const normalized = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (normalized === "localhost") return true;
  const addressType = isIP(normalized);
  return addressType === 4 ? normalized.startsWith("127.") : addressType === 6 && normalized === "::1";
}

function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.toLowerCase().replace(/^::ffff:/, "").replace(/^\[|\]$/g, "");
  return normalized === "::1" || normalized === "localhost" ||
    (isIP(normalized) === 4 && normalized.startsWith("127."));
}

function resolveControlPlaneAction(method: string, segments: string[]): ControlPlaneAction {
  if (method !== "POST" && method !== "PUT" && method !== "PATCH" && method !== "DELETE") return "read";
  if (segments[2] === "project" && segments[3] === "open-directory") return "workspace.open";
  if (segments[2] === "runs" && segments[3] === "start") return "run.start";
  if (segments[2] === "sessions" && segments[4] === "turns") return "run.start";
  if (segments[2] === "runs" && segments[4] === "stop") return "run.control";
  if (segments[2] === "runs" && segments[4] === "resume") return "run.control";
  if (segments[2] === "runs" && segments[4] === "reviews" && segments[6] === "decide") return "review.decide";
  return "project.write";
}

function isControlPlaneIdentity(value: unknown): value is AuthenticatedControlPlaneIdentity {
  if (!value || typeof value !== "object") return false;
  const identity = value as Partial<AuthenticatedControlPlaneIdentity>;
  return Boolean(identity.principal && typeof identity.principal.id === "string" &&
    identity.principal.id.length > 0 && typeof identity.principal.issuer === "string" &&
    typeof identity.authorize === "function");
}

async function handleHealthRequest(pathname: string, workdir: string, response: ServerResponse): Promise<boolean> {
  if (pathname === "/healthz") {
    jsonResponse(response, 200, { status: "ok" });
    return true;
  }
  if (pathname === "/readyz") {
    let ready = false;
    try {
      const info = await stat(workdir);
      ready = info.isDirectory();
    } catch {
      ready = false;
    }
    jsonResponse(response, ready ? 200 : 503, { status: ready ? "ready" : "not_ready" });
    return true;
  }
  if (pathname === "/metrics") {
    textResponse(response, 200, getVisualizerPrometheusMetrics(), "text/plain; version=0.0.4; charset=utf-8");
    return true;
  }
  return false;
}

async function handleApiModelsSync(workdir: string, response: ServerResponse): Promise<void> {
  const result = await syncProjectModels({ workdir });
  invalidateAllProjectCaches(workdir);
  jsonResponse(response, 200, { status: "ok", ...result });
}

async function handleApiModelSelectionValidate(
  _workdir: string,
  _request: IncomingMessage,
  _response: ServerResponse
): Promise<void> {
  throw new HttpError(410, "V2_HARNESS_BINDING_REQUIRED", "Model selection API is removed in Contract Set v2; edit .ogs/execution-bindings.json Harness Templates.");
}

async function handleApiModelSelectionSave(
  _workdir: string,
  _request: IncomingMessage,
  _response: ServerResponse
): Promise<void> {
  throw new HttpError(410, "V2_HARNESS_BINDING_REQUIRED", "Model selection API is removed in Contract Set v2; edit .ogs/execution-bindings.json Harness Templates.");
}

async function handleApiDesignGet(workdir: string, response: ServerResponse): Promise<void> {
  const design = await loadSystemDesign(workdir);
  jsonResponse(response, 200, {
    workdir,
    designPath: systemDesignPath(workdir),
    design,
    status: design ? "ready" : "empty",
    revision: design?.revision,
    digest: design ? designDigest(design) : undefined
  });
}

async function handleApiDesignContext(workdir: string, response: ServerResponse): Promise<void> {
  const design = await loadSystemDesign(workdir);
  if (!design) {
    throw new HttpError(409, "DESIGN_DOCUMENT_MISSING", "Create or import a design before inspecting runtime context.");
  }
  const runs = await loadPersistedRunsIndex(workdir);
  const recentRuns = (runs?.runs ?? []).slice(-8).reverse().map((run) => ({
    runId: run.runId,
    status: run.status,
    lastErrorCode: run.lastErrorCode,
    lastRoleId: run.lastRoleId,
    finalRoleIds: run.finalRoleIds,
    transitionCount: run.transitionCount,
    updatedAt: run.updatedAt
  }));
  jsonResponse(response, 200, {
    projectRevision: design.revision,
    designDigest: designDigest(design),
    canonicalPath: systemDesignPath(workdir),
    supportedCapabilities: {
      changeSetApply: true,
      contextMapping: true,
      mermaidImportExport: true,
      runtimeUsesDesign: true
    },
    currentDesign: {
      system: design.system,
      seats: design.seats,
      transitions: design.transitions,
      state: design.state,
      policies: design.policies
    },
    diagnostics: validateSystemDesign(design).diagnostics,
    runtimeObservations: { recentRuns }
  });
}

async function syncDesignHarnessBindings(workdir: string, design: SystemDesignDocument): Promise<void> {
  const bindingsPath = resolve(workdir, ".ogs", "execution-bindings.json");
  const current = await loadExecutionBindingsV2(bindingsPath);
  const templates = { ...(current.harnessTemplates ?? {}) };
  const roles = { ...current.roles };
  for (const [seatId, seat] of Object.entries(design.seats)) {
    if (seat.binding.kind !== "harness" || !seat.binding.harnessTemplate?.trim()) {
      throw new HttpError(409, "V2_HARNESS_BINDING_REQUIRED", `Role "${seatId}" must reference a Harness Template.`);
    }
    const templateId = seat.binding.harnessTemplate;
    if (!templates[templateId]) {
      throw new HttpError(409, "V2_HARNESS_TEMPLATE_MISSING", `Harness Template "${templateId}" is missing for ${seatId}.`);
    }
    roles[seatId] = { kind: "harness", harnessTemplate: templateId };
  }
  await writeJsonFileAtomic(bindingsPath, { ...current, harnessTemplates: templates, roles });
}

async function handleApiDesignValidate(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  void workdir;
  const body = await readJsonRequest(request);
  const design = body.design;
  if (!design || typeof design !== "object" || Array.isArray(design)) {
    throw new HttpError(400, "DESIGN_DOCUMENT_REQUIRED", "design is required.");
  }
  jsonResponse(response, 200, validateSystemDesign(design as SystemDesignDocument));
}

async function handleApiDesignApply(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const changeSet = body.changeSet;
  if (!changeSet || typeof changeSet !== "object" || Array.isArray(changeSet)) {
    throw new HttpError(400, "CHANGE_SET_REQUIRED", "changeSet is required.");
  }
  const changeSetRecord = changeSet as Record<string, unknown>;
  if (typeof changeSetRecord.baseDigest !== "string" || !changeSetRecord.baseDigest.trim()) {
    throw new HttpError(409, "CHANGE_SET_DIGEST_REQUIRED", "This proposal is out of date. Generate it again from the current team draft.");
  }
  const current = await loadSystemDesign(workdir);
  if (!current) {
    throw new HttpError(409, "DESIGN_DOCUMENT_MISSING", "Create or import a design before applying changes.");
  }
  const result = applyChangeSet({ design: current, changeSet: changeSet as ChangeSet });
  if (!result.ok || !result.design) {
    throw new HttpError(409, "CHANGE_SET_REJECTED", "The design change could not be applied.", result);
  }
  const payload = await withProjectWriteLock(workdir, "visualizer-design-apply", async () => {
    await syncDesignHarnessBindings(workdir, result.design!);
    const saved = await saveSystemDesign(workdir, result.design!);
    await writeTextFileAtomic(resolve(workdir, "system.mmd"), exportDesignToMermaid(result.design!));
    await invalidateAttachedProjectConfirmation(workdir, "visualizer-design-apply");
    invalidateAllProjectCaches(workdir);
    return {
      status: "applied",
      design: result.design,
      designPath: saved.path,
      digest: saved.digest,
      diagnostics: result.diagnostics
    };
  });
  jsonResponse(response, 200, payload);
}

async function handleApiProposalApply(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const proposalId = asString(body.proposalId);
  if (!proposalId) throw new HttpError(400, "PROPOSAL_ID_REQUIRED", "proposalId is required.");
  const current = await loadSystemDesign(workdir);
  if (!current) throw new HttpError(409, "DESIGN_DOCUMENT_MISSING", "Create or import a design before applying a proposal.");
  let manifest;
  let validationSnapshot: unknown;
  let userView: Record<string, unknown>;
  try {
    manifest = await loadProposal(workdir, proposalId);
    const validationInput = await readFile(resolve(proposalPath(workdir, proposalId), manifest.validationPath), "utf8");
    validationSnapshot = JSON.parse(validationInput) as unknown;
    userView = projectBusinessUserView(await readProposalUserView(workdir, proposalId));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = message.startsWith("PROPOSAL_") ? message.split(":", 1)[0] : "PROPOSAL_NOT_FOUND";
    throw new HttpError(409, code, "The historical version cannot be restored. Review the current draft.");
  }
  const workspaceId = defaultProposalWorkspaceId(workdir);
  const permissionFingerprint = await proposalPermissionFingerprint(workdir);
  const modelCapabilityFingerprint = await proposalModelCapabilityFingerprint(workdir);
  const validationInputDigest = proposalFingerprint({
    baseDigest: designDigest(current),
    projectValidation: validationSnapshot
  });
  let applied;
  try {
    applied = await applyProposal({
      workdir,
      proposalId,
      workspaceId,
      targetDraftId: DEFAULT_PROPOSAL_DRAFT_ID,
      targetDesignPath: "system.design.json",
      currentRevision: current.revision,
      currentDigest: designDigest(current),
      permissionFingerprint,
      validationInputDigest,
      ...(manifest.modelCapabilityFingerprint ? { promptVersion: NL2OGS_PROMPT_VERSION, modelCapabilityFingerprint } : {})
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = message.startsWith("PROPOSAL_") ? message.split(":", 1)[0] : "PROPOSAL_APPLY_REJECTED";
    throw new HttpError(409, code, "The historical version cannot be restored. Review the current draft.");
  }
  await invalidateAttachedProjectConfirmation(workdir, "visualizer-proposal-apply");
  invalidateAllProjectCaches(workdir);
  jsonResponse(response, 200, {
    status: "applied",
    proposalId,
    userView,
    summary: "Team proposal applied.",
    nextActions: ["Review the team graph and role relationships", "Confirm before running the draft"]
  });
}

async function handleApiProposalAccept(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const proposalId = asString(body.proposalId);
  if (!proposalId) throw new HttpError(400, "PROPOSAL_ID_REQUIRED", "proposalId is required.");
  try {
    const manifest = await acceptProposal(workdir, proposalId);
    jsonResponse(response, 200, {
      status: "accepted",
      proposalId,
      userView: projectBusinessUserView(await readProposalUserView(workdir, proposalId)),
      summary: "Proposal saved as a stable version.",
      expiresAt: manifest.expiresAt
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = message.startsWith("PROPOSAL_") ? message.split(":", 1)[0] : "PROPOSAL_ACCEPT_REJECTED";
    throw new HttpError(409, code, "The historical version cannot be restored. Review the current draft.");
  }
}

async function handleApiProposalUndo(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const proposalId = asString(body.proposalId);
  if (!proposalId) throw new HttpError(400, "PROPOSAL_ID_REQUIRED", "proposalId is required.");
  try {
    await undoProposal(workdir, proposalId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = message.startsWith("PROPOSAL_") ? message.split(":", 1)[0] : "PROPOSAL_UNDO_REJECTED";
    throw new HttpError(409, code, "The historical version cannot be restored. Review the current draft.");
  }
  invalidateAllProjectCaches(workdir);
  jsonResponse(response, 200, {
    status: "undone",
    proposalId,
    summary: "Team proposal applied.",
    nextActions: ["Review the team graph and role relationships", "Confirm before running the draft"]
  });
}

async function handleApiProposalRestore(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const proposalId = asString(body.proposalId);
  let sourceCommit = asString(body.sourceCommit);
  try {
    if (proposalId) {
      const manifest = await loadProposal(workdir, proposalId);
      sourceCommit = manifest.stableCommit || manifest.candidateCommit;
    }
    if (!sourceCommit) throw new Error("PROPOSAL_SOURCE_REQUIRED");
    await restoreProposalVersion({ workdir, sourceCommit });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = message.startsWith("PROPOSAL_") ? message.split(":", 1)[0] : "PROPOSAL_RESTORE_REJECTED";
    throw new HttpError(409, code, "The historical version cannot be restored. Review the current draft.");
  }
  invalidateAllProjectCaches(workdir);
  jsonResponse(response, 200, {
    status: "restored",
    proposalId,
    summary: "已从历史方案创建新的团队草案版本"
  });
}

async function handleApiProposalCompare(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const leftProposalId = asString(body.leftProposalId);
  const rightProposalId = asString(body.rightProposalId);
  if (!leftProposalId || !rightProposalId) throw new HttpError(400, "PROPOSAL_COMPARE_INPUT_REQUIRED", "leftProposalId and rightProposalId are required.");
  try {
    const result = await compareProposalVersions(workdir, leftProposalId, rightProposalId);
    jsonResponse(response, 200, {
      changed: result.changed,
      businessDiff: result.businessDiff,
      statuses: result.statuses
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = message.startsWith("PROPOSAL_") ? message.split(":", 1)[0] : "PROPOSAL_COMPARE_REJECTED";
    throw new HttpError(404, code, "The requested proposal versions could not be compared.");
  }
}

async function handleApiProposalList(workdir: string, response: ServerResponse): Promise<void> {
  const manifests = await listProposals(workdir);
  const proposals = await Promise.all(manifests.map(async (manifest) => ({
    proposalId: manifest.proposalId,
    status: manifest.status,
    createdAt: manifest.createdAt,
    expiresAt: manifest.expiresAt,
    riskLabel: manifest.riskLabel,
    validationStatus: manifest.validationStatus,
    userView: projectBusinessUserView(await readProposalUserView(workdir, manifest.proposalId))
  })));
  jsonResponse(response, 200, { proposals });
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function projectBusinessUserView(value: unknown): Record<string, unknown> {
  return toUserAuthoringView(value);
}

function projectUiSummary(value: unknown): Record<string, unknown> | undefined {
  const source = asRecord(value);
  if (!source) return undefined;
  return {
    goal: typeof source.goal === "string" ? source.goal : "",
    roles: stringList(source.roles),
    flows: stringList(source.flows),
    outputs: stringList(source.outputs),
    permissions: stringList(source.permissions),
    reviewPoints: stringList(source.reviewPoints),
    changes: stringList(source.changes),
    nextActions: stringList(source.nextActions)
  };
}

function projectDiagnostics(value: unknown): Array<Record<string, string>> {
  const source = asRecord(value);
  const diagnostics = source && Array.isArray(source.diagnostics) ? source.diagnostics : [];
  return diagnostics.flatMap((item) => {
    const diagnostic = asRecord(item);
    if (!diagnostic) return [];
    const message = typeof diagnostic.message === "string" ? diagnostic.message : "";
    if (!message) return [];
    return [{
      code: typeof diagnostic.code === "string" ? diagnostic.code : "diagnostic",
      severity: typeof diagnostic.severity === "string" ? diagnostic.severity : "error",
      stage: typeof diagnostic.stage === "string" ? diagnostic.stage : "validate",
      message
    }];
  });
}

export function projectStudioChatResponse(result: Awaited<ReturnType<typeof runStudioChatToOgsTurn>>): Record<string, unknown> {
  const projectValidation = asRecord(result.validation?.project);
  const actions = result.actions.map((action) => {
    const publicActionLabel = action.id === "answer-questions"
      ? "Provide details"
      : action.id === "refine"
        ? "Continue adjusting"
        : action.label;
    return {
      id: action.id,
      label: publicActionLabel,
      enabled: action.id === "apply-proposal"
        ? Boolean(result.proposalId && projectValidation?.ok === true)
        : action.enabled,
      ...(action.reason ? { reason: action.reason } : {})
    };
  });
  return {
    mode: result.mode,
    sessionId: result.sessionId,
    summary: result.summary,
    uiSummary: projectUiSummary(result.uiSummary),
    questions: result.questions,
    assumptions: result.assumptions,
    riskLevel: result.riskLevel,
    warnings: result.warnings,
    proposalId: result.proposalId,
    userView: result.userView ? projectBusinessUserView(result.userView) : undefined,
    validationStatus: projectValidation?.ok === true ? "passed" : result.proposalId ? "pending" : "unavailable",
    diagnostics: projectDiagnostics(projectValidation),
    actions,
    context: {
      referencedRoles: Array.isArray(result.context.referencedRoles) ? result.context.referencedRoles.map(() => "团队角色") : [],
      unresolvedItems: result.context.unresolvedItems
    }
  };
}

async function handleApiDesignImportMermaid(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const source = asString(body.systemSource);
  if (!source?.trim()) throw new HttpError(400, "MERMAID_SOURCE_REQUIRED", "systemSource is required.");
  const parsedSystem = parseSystemFromMermaidSource(source);
  const executionBindings = await loadExecutionBindingsV2(resolve(workdir, ".ogs", "execution-bindings.json"));
  const defaultHarnessTemplate = executionBindings.defaults?.harnessTemplate;
  const harnessTemplateByRoleId = Object.fromEntries(parsedSystem.roleIds.flatMap((roleId) => {
    const templateId = executionBindings.roles[roleId]?.harnessTemplate ?? defaultHarnessTemplate;
    return templateId ? [[roleId, templateId]] : [];
  }));
  const design = systemDefinitionToDesign(parsedSystem, {
    harnessTemplateByRoleId,
    defaultHarnessTemplate
  });
  const validation = validateSystemDesign(design);
  const apply = body.apply === true;
  if (apply && validation.ok) {
    const payload = await withProjectWriteLock(workdir, "visualizer-mermaid-apply", async () => {
      const current = await loadSystemDesign(workdir);
      const appliedDesign = current ? { ...design, revision: current.revision + 1 } : design;
      await syncDesignHarnessBindings(workdir, appliedDesign);
      const saved = await saveSystemDesign(workdir, appliedDesign);
      await writeTextFileAtomic(resolve(workdir, "system.mmd"), exportDesignToMermaid(appliedDesign));
      await invalidateAttachedProjectConfirmation(workdir, "visualizer-mermaid-apply");
      invalidateAllProjectCaches(workdir);
      return {
        status: "applied",
        design: appliedDesign,
        designPath: saved.path,
        digest: saved.digest,
        validation,
        sourceLength: source.length,
        workdir
      };
    });
    jsonResponse(response, 200, payload);
    return;
  }
  jsonResponse(response, 200, {
    status: validation.ok ? "preview" : "invalid",
    design,
    validation,
    sourceLength: source.length,
    workdir
  });
}

async function handleApiDesignExportMermaid(
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const design = body.design;
  if (!design || typeof design !== "object" || Array.isArray(design)) {
    throw new HttpError(400, "DESIGN_DOCUMENT_REQUIRED", "design is required.");
  }
  const source = exportDesignToMermaid(design as SystemDesignDocument);
  jsonResponse(response, 200, { source, format: "mermaid" });
}

async function handleApiStudioAuthoringSave(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const authoring = body.authoring;
  if (!authoring || typeof authoring !== "object" || Array.isArray(authoring)) {
    throw new HttpError(400, "AUTHORING_DOCUMENT_REQUIRED", "authoring is required.");
  }
  const result = await withProjectWriteLock(workdir, "visualizer-authoring-save", async () => {
    const result = await saveStudioAuthoringDraft({
      workdir,
      authoring,
      validateSystemSource: validateProjectSystemSource
    });
    await invalidateAttachedProjectConfirmation(workdir, "visualizer-authoring-save");
    return result;
  });
  jsonResponse(response, 200, result);
}

async function handleApiStudioAuthoringImportMmd(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const systemSource = asString(body.systemSource);
  if (!systemSource) {
    throw new HttpError(400, "SYSTEM_SOURCE_REQUIRED", "systemSource is required.");
  }
  const systemPath = asString(body.systemPath) ?? resolve(workdir, "system.mmd");
  const bindings = await loadExecutionBindingsV2(resolve(workdir, ".ogs", "execution-bindings.json"));
  const system = parseSystemFromMermaidSource(systemSource);
  const modelSelection = harnessBindingsAsModelSelection(bindings, system);
  const authoring = importMermaidToAuthoring({ workdir, systemPath, systemSource, modelSelection });
  jsonResponse(response, 200, {
    workdir,
    systemPath,
    authoring
  });
}

async function handleApiStudioAuthoringGenerateMmd(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const authoring = body.authoring;
  if (!authoring || typeof authoring !== "object" || Array.isArray(authoring)) {
    throw new HttpError(400, "AUTHORING_DOCUMENT_REQUIRED", "authoring is required.");
  }
  const systemSource = serializeAuthoringToMermaid(authoring as StudioAuthoringDocument);
  const validation = await validateProjectSystemSource({
    workdir,
    systemPath: resolve(workdir, "system.mmd"),
    systemSource
  });
  jsonResponse(response, 200, {
    workdir,
    systemPath: resolve(workdir, "system.mmd"),
    systemSource,
    validation
  });
}

async function handleApiStudioAuthoringApplyCanvas(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const authoring = body.authoring;
  if (!authoring || typeof authoring !== "object" || Array.isArray(authoring)) {
    throw new HttpError(400, "AUTHORING_DOCUMENT_REQUIRED", "authoring is required.");
  }
  const saved = await withProjectWriteLock(workdir, "visualizer-canvas-apply", async () => {
    const saved = await saveStudioAuthoringDraft({
      workdir,
      authoring,
      validateSystemSource: validateProjectSystemSource
    });
    await invalidateAttachedProjectConfirmation(workdir, "visualizer-canvas-apply");
    return saved;
  });
  const appliedAuthoring = saved.authoring as StudioAuthoringDocument;
  jsonResponse(response, 200, {
    workdir,
    systemPath: resolve(workdir, "system.mmd"),
    draftPath: saved.draftPath,
    authoring: appliedAuthoring,
    canvas: authoringToGraphSnapshot(appliedAuthoring),
    systemSource: saved.generatedMermaid ?? serializeAuthoringToMermaid(appliedAuthoring),
    validation: saved.validation
  });
}

async function handleApiStudioChatToOgs(
  state: VisualizationServerState,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  let chatRequest;
  try {
    chatRequest = parseStudioChatToOgsRequest(body);
  } catch (error) {
    if (error instanceof Error && error.message === "CHAT_MESSAGE_REQUIRED") {
      throw new HttpError(400, "CHAT_MESSAGE_REQUIRED", "message is required.");
    }
    if (
      error instanceof Error &&
      /must stay within the current workdir\.$/.test(error.message)
    ) {
      const label = error.message.replace(/ must stay within the current workdir\.$/, "");
      throw new HttpError(
        400,
        "PROJECT_PATH_OUTSIDE_WORKDIR",
        `${label} must stay within the current workdir.`
      );
    }
    throw error;
  }
  if (state.testHooks?.studioChat?.forceDependencyFailureMessage) {
    throw new StudioChatToOgsDependencyError(
      state.testHooks.studioChat.forceDependencyFailureMessage
    );
  }
  const result = await runStudioChatToOgsTurn({
    workdir: state.workdir,
    request: chatRequest,
    sessions: state.studioChatToOgsSessions,
    validateSystemSource: validateProjectSystemSource
  });
  jsonResponse(response, 200, projectStudioChatResponse(result));
}

async function handleApiStudioTemplates(response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, {
    templates: listStudioAuthoringTemplates()
  });
}

async function handleApiWorkspace(state: VisualizationServerState, response: ServerResponse): Promise<void> {
  const workspace = await inspectProjectWorkspace(state.workdir);
  if (workspace.hasProject !== true || workspace.isProjectValid !== true) {
    jsonResponse(response, 200, workspace);
    return;
  }
  const summary = await inspectProjectVisualization(state.workdir);
  const siteMeta = await readFile(resolve(state.workdir, ".site", "project.json"), "utf8")
    .then((value) => JSON.parse(value) as Record<string, unknown>)
    .catch(() => undefined);
  jsonResponse(response, 200, {
    ...workspace,
    project: {
      ...((summary as Record<string, unknown>).project as Record<string, unknown>),
      ...(siteMeta ? {
        projectId: siteMeta.projectId,
        projectStatus: siteMeta.projectStatus,
        projectDigest: siteMeta.projectDigest
      } : {})
    }
  });
}

async function handleApiOpenWorkdir(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse,
  options: VisualizationServerOptions
): Promise<void> {
  if (!isLoopbackHost(options.host) || !isLoopbackAddress(request.socket.remoteAddress)) {
    throw new HttpError(403, "LOCAL_WORKDIR_OPEN_ONLY", "Opening the workdir is available only to local Visualizer clients.");
  }
  const command = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const child = spawn(command, [workdir], { detached: true, stdio: "ignore", windowsHide: true });
    child.once("error", rejectPromise);
    child.once("spawn", () => {
      child.unref();
      resolvePromise();
    });
  });
  jsonResponse(response, 200, { opened: true });
}

async function assertInitializedProject(workdir: string): Promise<void> {
  const workspace = await inspectProjectWorkspace(workdir);
  if (workspace.hasProject !== true) {
    throw new HttpError(
      409,
      "PROJECT_NOT_INITIALIZED",
      "Initialize the current directory as an OGSystem project before using this project endpoint.",
      workspace
    );
  }
}

async function handleApiProjectCreate(
  state: VisualizationServerState,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  const body = await readJsonRequest(request);
  const createPayload = readProjectCreatePayload(body);
  if (body.workdir !== undefined || body.targetWorkdir !== undefined) {
    throw new HttpError(
      400,
      "INVALID_PROJECT_WORKDIR",
      "Project creation only supports the current visualizer directory."
    );
  }
  const requestId = asString(body.requestId)?.trim();
  if (requestId && !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(requestId)) {
    throw new HttpError(400, "INVALID_PROJECT_CREATE_REQUEST_ID", "requestId must start with a letter or number and use only letters, numbers, dots, underscores, colons, or hyphens.");
  }
  if (requestId) {
    const cached = readCachedProjectCreateResponse(state, requestId);
    if (cached) {
      const cachedWorkdir = asString(cached.workdir);
      if (cachedWorkdir) {
        const previousWorkdir = state.workdir;
        state.workdir = cachedWorkdir;
        invalidateAllProjectCaches(previousWorkdir);
        invalidateAllProjectCaches(cachedWorkdir);
      }
      jsonResponse(response, 200, {
        ...cached,
        idempotentReplay: true
      });
      return;
    }
  }
  try {
    if (requestId) {
      const pending = readPendingProjectCreateResponse(state, requestId);
      if (pending) {
        const replayed = await pending;
        const replayWorkdir = asString(replayed.workdir);
        if (replayWorkdir) {
          const previousWorkdir = state.workdir;
          state.workdir = replayWorkdir;
          invalidateAllProjectCaches(previousWorkdir);
          invalidateAllProjectCaches(replayWorkdir);
        }
        jsonResponse(response, 200, {
          ...replayed,
          idempotentReplay: true
        });
        return;
      }
    }
    const createOnce = async () => {
      const created = await createProjectVisualization({
        currentWorkdir: state.workdir,
        projectName: createPayload.projectName,
        templateId: createPayload.templateId,
        conflictStrategy: createPayload.conflictStrategy,
        testHooks: state.testHooks?.projectCreate
      });
      const createdWorkdir = asString(asRecord(created)?.workdir) ?? state.workdir;
      const previousWorkdir = state.workdir;
      state.workdir = createdWorkdir;
      invalidateAllProjectCaches(previousWorkdir);
      invalidateAllProjectCaches(createdWorkdir);
      return {
        ...created,
        followUpActions: [
          {
            action: "project-created",
            label: `Project created at ${createdWorkdir}.`
          },
          {
            action: "open-build",
            label: "Open Build to continue visual authoring."
          }
        ]
      };
    };
    const payload = requestId
      ? await (() => {
          const promise = createOnce();
          cachePendingProjectCreateResponse(state, requestId, promise);
          return promise;
        })()
      : await createOnce();
    if (requestId) {
      cacheProjectCreateResponse(state, requestId, payload);
    }
    jsonResponse(response, 200, payload);
  } catch (error) {
    if (requestId) {
      clearPendingProjectCreateResponse(state, requestId);
    }
    const code = asString((error as { code?: unknown })?.code) || (error instanceof Error ? error.message : "");
    const details = (error as { details?: unknown })?.details;
    if (code === "INVALID_PROJECT_NAME") {
      throw new HttpError(400, "INVALID_PROJECT_NAME", "Project name must start with a letter or number.", details);
    }
    if (code === "INVALID_PROJECT_TEMPLATE") {
      throw new HttpError(400, "INVALID_PROJECT_TEMPLATE", "Project template is unavailable.", details);
    }
    if (code === "INVALID_PROJECT_WORKDIR") {
      throw new HttpError(400, "INVALID_PROJECT_WORKDIR", "Project creation only supports the current visualizer directory.", details);
    }
    if (code === "PROJECT_ALREADY_EXISTS") {
      throw new HttpError(409, "PROJECT_ALREADY_EXISTS", "Current directory is already an OGSystem project.", details);
    }
    if (code === "PROJECT_DIR_CONFLICT") {
      throw new HttpError(409, "PROJECT_DIR_CONFLICT", "Current directory is not empty. Confirm current-directory initialization to continue.", details);
    }
    if (code === "PROJECT_FILE_CONFLICT") {
      throw new HttpError(409, "PROJECT_FILE_CONFLICT", "Current directory contains OGSystem-controlled paths and cannot be initialized.", details);
    }
    throw new HttpError(500, "PROJECT_CREATE_FAILED", error instanceof Error ? error.message : String(error), details);
  }
}

async function handleApiRoleCatalog(workdir: string, response: ServerResponse): Promise<void> {
  jsonResponse(response, 200, await listInstalledRoleCatalog(workdir));
}

async function handleApiRoleImport(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  await assertInitializedProject(workdir);
  const body = await readJsonRequest(request);
  if (body.source !== undefined && body.source !== "installed") {
    throw new HttpError(400, "ROLE_IMPORT_SOURCE_UNSUPPORTED", "Only installed role catalog imports are supported.");
  }
  try {
    const result = await withProjectWriteLock(workdir, "visualizer-role-import", async () => {
      const result = await importInstalledRolesVisualization({
        workdir,
        roleIds: body.roleIds
      });
      await invalidateAttachedProjectConfirmation(workdir, "visualizer-role-import");
      return result;
    });
    jsonResponse(response, 200, result);
  } catch (error) {
    const code = error instanceof Error ? error.message : String(error);
    if (code === "ROLE_IMPORT_SELECTION_REQUIRED") {
      throw new HttpError(400, "ROLE_IMPORT_SELECTION_REQUIRED", "Select at least one role to import.");
    }
    throw error;
  }
}

async function handleApiProjectExport(workdir: string, response: ServerResponse): Promise<void> {
  const exported = await exportTeamPackage(workdir);
  jsonResponse(
    response,
    200,
    mapProjectTransferView({
      ...asRecord(exported),
      sensitivityNotice:
        "Export mode omits .ogs/runs, logs, timeline, checkpoints, and review artifacts."
    })
  );
}

async function handleApiRunDetail(workdir: string, runId: string, response: ServerResponse): Promise<void> {
  const detail = await loadRunDetail(workdir, runId);
  jsonResponse(
    response,
    200,
    mapRunDetailView({
      runId: detail.runId,
      runDir: detail.runDir,
      header: buildRunHeader(detail),
      state: detail.state,
      metrics: detail.metrics,
      resolvedConfig: detail.resolvedConfig,
      stopRequest: detail.stopRequest,
      stopOutcome: detail.stopOutcome,
      summary: detail.summary,
      systemSource: detail.systemSource,
      snapshotManifest: detail.snapshotManifest
    })
  );
}

async function handleApiRunState(workdir: string, runId: string, response: ServerResponse): Promise<void> {
  const detail = await inspectRun(workdir, runId);
  jsonResponse(response, 200, mapPublicRuntimeState(detail.state ?? null));
}

async function handleApiRunPlan(workdir: string, runId: string, response: ServerResponse): Promise<void> {
  const runDir = resolveRunDir(workdir, runId);
  try {
    const [runPlan, materials, sideEffects] = await Promise.all([
      loadProjectRunPlan(runDir),
      loadProjectMaterialSnapshots(runDir),
      loadSideEffects(runDir)
    ]);
    const state = await loadProjectRunState(runDir).catch(() => undefined);
    jsonResponse(response, 200, {
      runId,
      runPlan,
      materials,
      sideEffects,
      quality: state ? evaluateProjectRunResult({ plan: runPlan, state }) : evaluateProjectRunPlan(runPlan)
    });
  } catch (error) {
    throw new HttpError(
      404,
      "RUN_PLAN_NOT_FOUND",
      error instanceof Error ? error.message : "Run plan is unavailable."
    );
  }
}

async function handleApiRunEvents(
  workdir: string,
  runId: string,
  url: URL,
  response: ServerResponse
): Promise<void> {
  const cursor = Number(url.searchParams.get("cursor") ?? "0");
  const limit = Number(url.searchParams.get("limit") ?? "200");
  const roleId = url.searchParams.get("roleId") ?? undefined;
  const branchId = url.searchParams.get("branchId") ?? undefined;
  const type = url.searchParams.get("type") ?? undefined;
  const reviewId = url.searchParams.get("reviewId") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;
  const errorCode = url.searchParams.get("errorCode") ?? undefined;
  const channel = url.searchParams.get("channel") ?? undefined;
  if (channel && !["main", "error", "loop", "join", "feedback"].includes(channel)) {
    throw new HttpError(400, "INVALID_TIMELINE_CHANNEL", "channel must be main, error, loop, join, or feedback.");
  }
  const snapshot = await loadRunEventsSnapshot({
    workdir,
    runId,
    cursor: Number.isFinite(cursor) ? cursor : 0,
    limit: Number.isFinite(limit) ? limit : 200,
    roleId,
    branchId,
    type,
    reviewId,
    status,
    errorCode,
    channel: channel as "main" | "error" | "loop" | "join" | "feedback" | undefined
  });
  jsonResponse(response, 200, snapshot);
}

async function handleApiRunRuntimeEvents(
  workdir: string,
  runId: string,
  url: URL,
  response: ServerResponse
): Promise<void> {
  const cursor = Number(url.searchParams.get("cursor") ?? "0");
  const limit = Number(url.searchParams.get("limit") ?? "200");
  const snapshot = await loadRunRuntimeEventsSnapshot({
    workdir,
    runId,
    cursor: Number.isFinite(cursor) ? cursor : 0,
    limit: Number.isFinite(limit) ? limit : 200
  });
  jsonResponse(response, 200, snapshot);
}

async function handleApiRunConversation(
  workdir: string,
  runId: string,
  url: URL,
  response: ServerResponse
): Promise<void> {
  const detail = await loadRunDetail(workdir, runId);
  const cursorValue = Number(url.searchParams.get("cursor") ?? "0");
  const limitValue = Number(url.searchParams.get("limit") ?? "200");
  const cursor = Number.isFinite(cursorValue) ? Math.max(0, Math.floor(cursorValue)) : 0;
  const limit = Number.isFinite(limitValue) ? Math.min(1000, Math.max(1, Math.floor(limitValue))) : 200;
  const channelValue = url.searchParams.get("channel") ?? undefined;
  if (channelValue && !["main", "error", "loop", "join", "feedback"].includes(channelValue)) {
    throw new HttpError(400, "INVALID_CONVERSATION_CHANNEL", "channel must be main, error, loop, join, or feedback.");
  }
  const systemId = typeof detail.systemSource === "string"
    ? detail.systemSource.match(/system\.id\s*=\s*([^\s]+)/i)?.[1]
    : undefined;
  const initialInput = await readFile(resolve(detail.runDir, "request.md"), "utf8").catch(() => undefined);
  const projection = await loadConversationRunProjection({
    runId,
    systemId,
    initialInput,
    eventsPath: resolve(detail.runDir, "events.ndjson"),
    statePath: resolve(detail.runDir, "state.json"),
    startCursor: cursor,
    limit,
    cursor: { next: cursor },
    filters: {
      roleId: url.searchParams.get("roleId") ?? undefined,
      branchId: url.searchParams.get("branchId") ?? undefined,
      lineageId: url.searchParams.get("lineageId") ?? undefined,
      loopIteration: url.searchParams.has("loopIteration") ? Number(url.searchParams.get("loopIteration")) : undefined,
      event: url.searchParams.get("event") ?? undefined,
      type: url.searchParams.get("type") ?? undefined,
      reviewId: url.searchParams.get("reviewId") ?? undefined,
      errorCode: url.searchParams.get("errorCode") ?? undefined,
      status: url.searchParams.has("status")
        ? normalizeConversationItemStatus(url.searchParams.get("status"))
        : undefined,
      channel: channelValue as "main" | "error" | "loop" | "join" | "feedback" | undefined
    }
  });
  jsonResponse(response, 200, projection);
}

async function handleApiRunLogs(
  workdir: string,
  runId: string,
  url: URL,
  response: ServerResponse
): Promise<void> {
  const roleId = url.searchParams.get("roleId") ?? undefined;
  const engine = url.searchParams.get("engine") === "true";
  const since = url.searchParams.get("since") ?? undefined;
  const tailValue = url.searchParams.get("tail");
  const tail = tailValue === null ? undefined : Number(tailValue);
  const records = await loadRunLogs({
    workdir,
    runId,
    roleId,
    engine,
    since,
    tail: Number.isFinite(tail) ? tail : undefined,
    maxRecords: 200
  });
  jsonResponse(response, 200, { records: redactUnknown(records) });
}

async function handleApiRunRoleIo(
  workdir: string,
  runId: string,
  url: URL,
  response: ServerResponse
): Promise<void> {
  const roleId = url.searchParams.get("roleId") ?? "";
  if (!roleId.trim()) {
    throw new HttpError(400, "ROLE_ID_REQUIRED", "roleId is required.");
  }
  const branchId = url.searchParams.get("branchId") ?? undefined;
  const loopIterationValue = url.searchParams.get("loopIteration");
  const loopIteration = loopIterationValue === null ? undefined : Number(loopIterationValue);
  if (loopIterationValue !== null && !Number.isFinite(loopIteration)) {
    throw new HttpError(400, "INVALID_LOOP_ITERATION", "loopIteration must be a finite number.");
  }
  const detail = await inspectRunRoleIo({
    workdir,
    runId,
    roleId,
    branchId,
    loopIteration
  });
  if (!detail) {
    throw new HttpError(404, "ROLE_IO_NOT_FOUND", "Role I/O detail not found for the selected execution.");
  }
  jsonResponse(response, 200, mapPublicRuntimeState(redactUnknown(detail)));
}

async function handleApiRunGraph(workdir: string, runId: string, response: ServerResponse): Promise<void> {
  const detail = await loadRunDetail(workdir, runId);
  jsonResponse(
    response,
    200,
    await inspectRunGraphVisualization({
      workdir,
      runId,
      state: mapPublicRuntimeState(detail.state),
      resolvedConfig: detail.resolvedConfig,
      systemSource: detail.systemSource,
      summary: detail.summary
    })
  );
}

async function handleApiRunReviews(workdir: string, runId: string, response: ServerResponse): Promise<void> {
  const payload = await listHumanReviews(workdir, runId);
  const record =
    typeof payload === "object" && payload !== null && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  jsonResponse(response, 200, mapReviewQueueView({
    runId,
    runDir: asString(record.runDir) ?? resolveRunDir(workdir, runId),
    latestPendingReviewId: asString(record.latestPendingReviewId),
    reviews: Array.isArray(record.reviews) ? record.reviews : []
  }));
}

async function handleApiRunReviewDetail(
  workdir: string,
  runId: string,
  reviewId: string,
  response: ServerResponse
): Promise<void> {
  try {
    assertSafeHumanReviewId(reviewId);
  } catch {
    throw new HttpError(400, "INVALID_REVIEW_ID", "reviewId must be a safe single path segment.");
  }
  jsonResponse(response, 200, mapReviewDetailView(await inspectHumanReview(workdir, runId, reviewId)));
}

async function handleApiRunResumeDiagnostics(
  workdir: string,
  runId: string,
  response: ServerResponse
): Promise<void> {
  jsonResponse(response, 200, mapResumeDiagnosticsView(await inspectRunResumeDiagnostics(workdir, runId)));
}

async function handleApiRunFailure(
  workdir: string,
  runId: string,
  response: ServerResponse
): Promise<void> {
  jsonResponse(response, 200, mapFailureProjectionView(await inspectRunFailureVisualization(workdir, runId)));
}

async function handleApiRunContractStatus(
  workdir: string,
  runId: string,
  response: ServerResponse
): Promise<void> {
  jsonResponse(response, 200, await inspectRunContractStatusVisualization(workdir, runId));
}

async function handleApiRunResumeReadiness(
  workdir: string,
  runId: string,
  response: ServerResponse
): Promise<void> {
  jsonResponse(response, 200, mapResumeReadinessView(await inspectRunResumeReadiness(workdir, runId)));
}

async function handleApiReindex(workdir: string, response: ServerResponse): Promise<void> {
  const index = await rebuildRunsIndex(workdir);
  const indexStat = await stat(resolve(workdir, ".ogs", "runs-index.json")).catch(() => undefined);
  writeRunsListCache(workdir, createRunsListCacheEntry({
    generatedAt: index.generatedAt,
    runs: index.runs,
    indexMtimeMs: indexStat?.mtimeMs
  }));
  jsonResponse(response, 200, index);
}

async function writeRunSnapshotManifest(args: {
  workdir: string;
  runId: string;
  systemPath: string;
}): Promise<void> {
  const runDir = resolveRunDir(args.workdir, args.runId);
  const systemSource = await readFile(resolve(runDir, "system.mmd"), "utf8");
  const manifest = {
    manifestVersion: 1,
    snapshotId: args.runId,
    runId: args.runId,
    createdAt: new Date().toISOString(),
    source: {
      systemPath: args.systemPath,
      runArtifactSystemPath: "system.mmd",
      sourceHash: createHash("sha256").update(systemSource).digest("hex")
    },
    artifactSemantics: {
      historicalTruth: "run-artifact-system.mmd",
      manifestRole: "summary-and-consistency-check"
    }
  };
  await writeFile(resolve(runDir, "snapshot-manifest.json"), `${JSON.stringify(manifest, null, 2)}
`, "utf8");
}

async function handleApiRunStart(
  workdir: string,
  request: IncomingMessage,
  response: ServerResponse,
  principal: AuthenticatedControlPlaneIdentity["principal"]
): Promise<void> {
  const body = await readJsonRequest(request);
  const systemPath = asString(body.systemPath);
  const prompt = asString(body.input);
  if (!systemPath || !prompt) {
    throw new HttpError(400, "RUN_START_INPUT_REQUIRED", "systemPath and input are required.");
  }
  const dryRun = body.dryRun === true;
  const projectRunMode = readProjectRunMode(
    body.runMode,
    dryRun,
    body.projectId !== undefined || body.projectDigest !== undefined
  );
  if (projectRunMode) {
    throw new HttpError(409, "PROJECT_TASK_API_REQUIRED", "Business task runs must be started through the Projects Task API.");
  }
  if (projectRunMode === "real") {
    throw new HttpError(501, "REAL_RUN_UNSUPPORTED", "Real project runs are not enabled in the first phase.");
  }
  const materialInputs = readMaterialInputs(body.materialInputs);
  const workspace = await inspectProjectWorkspace(workdir);
  if (workspace.hasProject !== true) {
    throw new HttpError(
      409,
      "PROJECT_NOT_INITIALIZED",
      "Create or load an OGSystem project before starting a run.",
      workspace
    );
  }
  const attachedSiteMeta = await readFile(resolve(workdir, ".site", "project.json"), "utf8")
    .then((value) => JSON.parse(value) as { projectId?: unknown; projectStatus?: unknown; projectDigest?: unknown; source?: unknown })
    .catch(() => undefined);
  if (projectRunMode && attachedSiteMeta && attachedSiteMeta.projectStatus !== "confirmed") {
    throw new HttpError(409, "PROJECT_NOT_CONFIRMED", "Confirm the project asset before starting a run.");
  }
  if (projectRunMode && !attachedSiteMeta && !asString(body.projectId)) {
    throw new HttpError(400, "PROJECT_ID_REQUIRED", "Project runs require projectId.");
  }
  if (projectRunMode && attachedSiteMeta) {
    if (asString(body.projectId) !== asString(attachedSiteMeta.projectId) || asString(body.projectDigest) !== asString(attachedSiteMeta.projectDigest)) {
      throw new HttpError(409, "PROJECT_CONFIRMATION_STALE", "Project context and confirmation digest are required for project runs.");
    }
    const currentDigest = await computeProjectAssetDigest(workdir);
    if (currentDigest !== asString(attachedSiteMeta.projectDigest)) {
      throw new HttpError(409, "PROJECT_CONFIRMATION_STALE", "Project executable assets changed; confirm the project again.");
    }
  }
  const runId = createRunId(new Date());
  let resolveRunReady: (() => void) | undefined;
  const runReady = new Promise<void>((resolveReady) => {
    resolveRunReady = resolveReady;
  });
  let initialized = false;
  let result: Awaited<ReturnType<typeof runSystemWithAdapter>> | undefined;
  let executionError: unknown;
  const execution = runSystemWithAdapter({
    systemPath: resolveRuntimePathWithinProject(workdir, systemPath, "systemPath"),
    prompt,
    runtimeConfigPath: resolveOptionalRuntimePathWithinProject(workdir, asString(body.runtimePath), "runtimePath"),
    userProfilePath: resolveOptionalRuntimePathWithinProject(workdir, asString(body.userProfilePath), "userProfilePath"),
    lawsPath: resolveOptionalRuntimePathWithinProject(workdir, asString(body.lawsPath), "lawsPath"),
    workdir,
    runId,
    projectId: asString(body.projectId) ?? asString(attachedSiteMeta?.projectId),
    projectDigest: asString(body.projectDigest) ?? asString(attachedSiteMeta?.projectDigest),
    trustedProjectTopology: attachedSiteMeta?.source === "classic" || attachedSiteMeta?.source === "classic-template",
    targetDir: asString(body.targetDir),
    dryRun,
    materialInputs,
    cleanupExecutionHistory: asNumber(body.cleanupExecutionHistory),
    logRun: false,
    onRunInitialized: async () => {
      try {
        await writeRunSnapshotManifest({ workdir, runId, systemPath });
        await recordControlPlaneAudit({ workdir, runId, action: "run.start", principal });
        await rebuildRunsIndex(workdir);
        clearRunsListCache(workdir);
      } catch (error) {
        process.stderr.write(`[warn] failed to record run start metadata for ${runId}: ${error instanceof Error ? error.message : String(error)}
`);
      } finally {
        initialized = true;
        resolveRunReady?.();
      }
    }
  });
  const completion = execution.then(
    (value) => {
      result = value;
    },
    (error) => {
      executionError = error;
    }
  ).then(async () => {
    if (!initialized) {
      resolveRunReady?.();
    }
    await rebuildRunsIndex(workdir).catch((error) => {
      process.stderr.write(`[warn] failed to refresh run index for ${runId}: ${error instanceof Error ? error.message : String(error)}
`);
    });
    clearRunsListCache(workdir);
  });
  await Promise.race([runReady, completion]);
  if (!initialized && executionError) {
    throw executionError;
  }
  jsonResponse(
    response,
    200,
    mapRunLifecycleView({
      runId,
      status: asString(asRecord(result)?.status) ?? "running",
      resultSummary: result ? summarizeAdapterResult(result) : {},
      followUpActions: [
        {
          action: "open-run-detail",
          label: `Open run ${runId} to inspect graph, logs, and reviews.`
        },
        {
          action: "refresh-runs",
          label: "Runs index was rebuilt after start."
        }
      ]
    })
  );
}

async function handleApiRunResume(
  workdir: string,
  runId: string,
  request: IncomingMessage,
  response: ServerResponse,
  principal: AuthenticatedControlPlaneIdentity["principal"]
): Promise<void> {
  const body = await readJsonRequest(request);
  const runDir = resolveRunDir(workdir, runId);
  const attachedSiteMeta = await readFile(resolve(workdir, ".site", "project.json"), "utf8")
    .then((value) => JSON.parse(value) as { projectId?: unknown; projectStatus?: unknown; projectDigest?: unknown; source?: unknown })
    .catch(() => undefined);
  const loadedPlan = await loadProjectRunPlan(runDir).catch((error) => {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
    throw new HttpError(409, "RUN_SNAPSHOT_INVALID", error instanceof Error ? error.message : "Project run plan is unavailable.");
  });
  const plan = loadedPlan?.projectId ? loadedPlan : undefined;
  if (isProjectTaskRunPlan(plan)) {
    throw new HttpError(409, "PROJECT_TASK_API_REQUIRED", "Business task runs must be resumed through the Projects Task API.");
  }
  let projectRunMode: ProjectRunMode | undefined = plan?.executionPolicy.mode;
  let projectId: string | undefined;
  let projectDigest: string | undefined;
  let materialInputs: ProjectMaterialInput[] | undefined;
  let systemPath = asString(body.systemPath) ?? resolve(runDir, "system.mmd");
  let prompt = asString(body.input);
  let onProjectRunPrepared: (() => Promise<void>) | undefined;
  if (plan) {
    if (!plan.projectId) {
      throw new HttpError(409, "RUN_SNAPSHOT_INVALID", "Project run plan is missing projectId.");
    }
    if (attachedSiteMeta && plan.projectId !== asString(attachedSiteMeta.projectId)) {
      throw new HttpError(409, "PROJECT_CONTEXT_INVALID", "Project context does not match this run.");
    }
    if (asString(body.projectId) && asString(body.projectId) !== plan.projectId) {
      throw new HttpError(409, "PROJECT_CONTEXT_INVALID", "Project context does not match this run.");
    }
    if (asString(body.projectDigest) && asString(body.projectDigest) !== plan.projectDigest) {
      throw new HttpError(409, "PROJECT_CONFIRMATION_STALE", "The resume request digest does not match the immutable Run snapshot.");
    }
    const state = await loadProjectRunState(runDir);
    if (attachedSiteMeta && plan.projectId !== asString(attachedSiteMeta.projectId)) throw new HttpError(409, "RUN_SNAPSHOT_INVALID", "Run snapshot belongs to another project.");
    if (!["waiting_review", "paused", "ready"].includes(state.status)) {
      throw new HttpError(409, "RUN_RESUME_NOT_ALLOWED", `Project run status is ${state.status}.`);
    }
    if (plan.executionPolicy.mode === "real") throw new HttpError(501, "REAL_RUN_UNSUPPORTED", "Real project runs are not enabled in the first phase.");
    const task = JSON.parse(await readFile(resolve(runDir, "task.json"), "utf8")) as { prompt?: unknown };
    if (prompt !== undefined && prompt !== String(task.prompt ?? "")) throw new HttpError(409, "RUN_SNAPSHOT_INVALID", "Project resume must use the immutable task snapshot.");
    prompt = String(task.prompt ?? "");
    systemPath = resolve(runDir, "system.mmd");
    projectId = plan.projectId;
    projectDigest = plan.projectDigest;
    materialInputs = (await loadProjectMaterialSnapshots(runDir)).map((item) => ({
      materialId: item.materialId,
      sourcePath: resolve(runDir, item.snapshotPath),
      contentType: item.contentType,
      selectedRanges: item.selectedRanges,
      consumingNodeIds: item.consumingNodeIds
    }));
    onProjectRunPrepared = async () => { await writeProjectRunControl(runDir, "resume", "visualizer"); };
  } else if (attachedSiteMeta) {
    if (attachedSiteMeta.projectStatus !== "confirmed") {
      throw new HttpError(409, "PROJECT_NOT_CONFIRMED", "Confirm the project asset before resuming a non-project run.");
    }
    if (asString(body.projectId) !== asString(attachedSiteMeta.projectId) || asString(body.projectDigest) !== asString(attachedSiteMeta.projectDigest)) {
      throw new HttpError(409, "PROJECT_CONFIRMATION_STALE", "Project context and confirmation digest are required for project resumes.");
    }
    if (await computeProjectAssetDigest(workdir) !== asString(attachedSiteMeta.projectDigest)) {
      throw new HttpError(409, "PROJECT_CONFIRMATION_STALE", "Project executable assets changed; confirm the project again.");
    }
  }
  if (!prompt) {
    prompt = (await readFile(resolve(runDir, "request.md"), "utf8")).replace(/\s+$/, "");
  }
  let resolveRunReady: (() => void) | undefined;
  const runReady = new Promise<void>((resolveReady) => {
    resolveRunReady = resolveReady;
  });
  let initialized = false;
  let result: Awaited<ReturnType<typeof runSystemWithAdapter>> | undefined;
  let executionError: unknown;
  const execution = runSystemWithAdapter({
    systemPath: resolveRuntimePathWithinProject(workdir, systemPath, "systemPath"),
    prompt,
    runtimeConfigPath: resolveOptionalRuntimePathWithinProject(workdir, asString(body.runtimePath), "runtimePath"),
    userProfilePath: resolveOptionalRuntimePathWithinProject(workdir, asString(body.userProfilePath), "userProfilePath"),
    lawsPath: resolveOptionalRuntimePathWithinProject(workdir, asString(body.lawsPath), "lawsPath"),
    resumeRunDir: runDir,
    projectId,
    projectDigest,
    materialInputs,
    trustedProjectTopology: attachedSiteMeta?.source === "classic" || attachedSiteMeta?.source === "classic-template",
    enforceTerminalResumeGate: Boolean(projectRunMode),
    onProjectRunPrepared,
    workdir,
    targetDir: asString(body.targetDir),
    dryRun: body.dryRun === true,
    cleanupExecutionHistory: asNumber(body.cleanupExecutionHistory),
    logRun: false,
    onRunInitialized: async () => {
      try {
        await recordControlPlaneAudit({ workdir, runId, action: "run.resume", principal });
        await rebuildRunsIndex(workdir);
        clearRunsListCache(workdir);
        for (const session of await listServeSessions(workdir)) {
          const turn = session.turns.find((item) => item.runId === runId);
          if (!turn) continue;
          turn.status = "running";
          await persistServeSession(workdir, session);
          await emitSessionEvent(workdir, session.sessionId, { type: "turn.resumed", turnId: turn.turnId, runId, status: turn.status });
        }
      } catch (error) {
        process.stderr.write(`[warn] failed to record resume metadata for ${runId}: ${error instanceof Error ? error.message : String(error)}
`);
      } finally {
        initialized = true;
        resolveRunReady?.();
      }
    }
  });
  const completion = execution.then(
    (value) => {
      result = value;
    },
    (error) => {
      executionError = error;
    }
  ).then(async () => {
    if (!initialized) {
      resolveRunReady?.();
    }
    await rebuildRunsIndex(workdir).catch((error) => {
      process.stderr.write(`[warn] failed to refresh run index for resumed run ${runId}: ${error instanceof Error ? error.message : String(error)}
`);
    });
    clearRunsListCache(workdir);
    if (result) {
      for (const session of await listServeSessions(workdir)) {
        const turn = session.turns.find((item) => item.runId === runId);
        if (!turn) continue;
        turn.status = asString(asRecord(result)?.status) ?? "unknown";
        await persistServeSession(workdir, session);
        await emitSessionEvent(workdir, session.sessionId, { type: "turn.completed", turnId: turn.turnId, runId, status: turn.status });
      }
    }
  }).catch((error) => {
    process.stderr.write(`[warn] failed to finalize resumed run ${runId}: ${error instanceof Error ? error.message : String(error)}
`);
  });
  await Promise.race([runReady, completion]);
  if (!initialized && executionError) {
    throw executionError;
  }
  jsonResponse(
    response,
    200,
    mapRunLifecycleView({
      runId,
      status: asString(asRecord(result)?.status) ?? "running",
      resultSummary: result ? summarizeAdapterResult(result) : {},
      followUpActions: [
        {
          action: "open-run-detail",
          label: `Resume started for ${runId}; inspect the live run detail.`
        },
        {
          action: "check-resume-diagnostics",
          label: "Refresh resume diagnostics and review state after the resume run."
        }
      ]
    })
  );
}

function isProjectTaskRunPlan(plan: Awaited<ReturnType<typeof loadProjectRunPlan>> | undefined): boolean {
  return Boolean(plan?.projectId);
}

async function handleApiRunReviewDecision(
  workdir: string,
  runId: string,
  reviewId: string,
  request: IncomingMessage,
  response: ServerResponse,
  principal: AuthenticatedControlPlaneIdentity["principal"]
): Promise<void> {
  try {
    assertSafeHumanReviewId(reviewId);
  } catch {
    throw new HttpError(400, "INVALID_REVIEW_ID", "reviewId must be a safe single path segment.");
  }
  const body = await readJsonRequest(request);
  const decision = asString(body.decision);
  if (decision !== "approve" && decision !== "rework" && decision !== "terminate" && decision !== "continue" && decision !== "reject") {
    throw new HttpError(
      400,
      "INVALID_REVIEW_DECISION",
      "decision must be one of: approve, rework, terminate, continue, reject."
    );
  }
  const scopeValue = asString(body.scope);
  if (scopeValue !== undefined && scopeValue !== "branch" && scopeValue !== "run") {
    throw new HttpError(400, "INVALID_TERMINATE_SCOPE", "scope must be branch or run.");
  }
  if (scopeValue !== undefined && decision !== "terminate") {
    throw new HttpError(400, "INVALID_TERMINATE_SCOPE", "--scope is only valid with decision=terminate.");
  }
  const detail = await writeHumanReviewDecision({
    workdir,
    runId,
    reviewId,
    decision,
    comment: asString(body.comment),
    principal,
    scope: scopeValue,
    targetRoleId: asString(body.targetRoleId),
    additionalBudget: typeof body.additionalBudget === "number" ? body.additionalBudget : undefined
  });
  const semanticStatus =
    decision === "terminate"
        ? `human-review-terminated:${scopeValue ?? "branch"}`
        : decision === "continue"
          ? "loop-budget-continued"
          : decision === "reject"
            ? "loop-budget-rejected"
        : `human-review-${decision}d`;
  jsonResponse(
    response,
    200,
    mapControlActionView({
      runId,
      action: `review:${decision}`,
      accepted: true,
      semanticStatus,
      detail: {
        reviewId,
        note:
          decision === "terminate"
              ? `Terminate scope=${scopeValue ?? "branch"} applies to the review target, not a generic run pause.`
              : "Decision recorded in the control plane; runtime reconcile may still be pending.",
        lifecycle: detail
      }
    })
  );
}

async function handleApiStop(
  workdir: string,
  runId: string,
  request: IncomingMessage,
  response: ServerResponse,
  principal: AuthenticatedControlPlaneIdentity["principal"]
): Promise<void> {
  const body = await readJsonRequest(request);
  const detail = await requestStop(workdir, runId, asString(body.reason), principal);
  const runDetail = await loadRunDetail(workdir, runId).catch(() => undefined);
  jsonResponse(
    response,
    200,
    mapControlActionView({
      runId,
      action: "run-stop",
      accepted: true,
      semanticStatus: "stop-request-recorded",
      detail: {
        requestRecorded: true,
        stopOutcomeApplied: Boolean(asRecord(runDetail?.stopOutcome)),
        runStatus:
          asString(asRecord(runDetail?.summary)?.status) ??
          asString(asRecord(runDetail?.state)?.status),
        converged: isConvergedRunStatus(
          asString(asRecord(runDetail?.summary)?.status) ??
            asString(asRecord(runDetail?.state)?.status) ??
            ""
        ),
        lifecycle: detail
      }
    })
  );
}

export function isConvergedRunStatus(status: string): boolean {
  return ["done", "failed", "stopped", "terminated"].includes(status);
}

function resolveServerLocale(url: URL, request: IncomingMessage): Locale {
  if (url.searchParams.has("lang")) {
    return resolveLocaleFromQuery(url.searchParams);
  }
  return resolveLocaleFromAcceptLanguage(request.headers["accept-language"]) ?? "en";
}

function renderPageHtml(workdir: string, locale: Locale, allowLocalDirectoryOpen: boolean): string {
  return renderVisualizerPageHtml(workdir, API_PREFIX, {
    locale,
    messages: getDictionary(locale),
    allowLocalDirectoryOpen
  });
}

function normalizeError(error: unknown): HttpError {
  if (error instanceof HttpError) {
    return error;
  }
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof HumanReviewCommentError) {
    return new HttpError(400, error.code, message);
  }
  if (/ must stay within the current workdir\.$/.test(message)) {
    return new HttpError(400, "PROJECT_PATH_OUTSIDE_WORKDIR", message);
  }
  if (/^Run not found:/i.test(message)) {
    return new HttpError(404, "RUN_NOT_FOUND", message);
  }
  if (/^Review not found:/i.test(message)) {
    return new HttpError(404, "REVIEW_NOT_FOUND", message);
  }
  if (/already resolved|already expired|not actionable/i.test(message)) {
    return new HttpError(409, "REVIEW_NOT_ACTIONABLE", message);
  }
  if (/^Choose either --engine or --role/i.test(message) || /^Invalid --since/i.test(message)) {
    return new HttpError(400, "INVALID_LOG_QUERY", message);
  }
  if (error instanceof RunRoleIoLookupError) {
    return new HttpError(500, "ROLE_IO_LOOKUP_FAILED", message);
  }
  if (error instanceof StudioChatToOgsDependencyError) {
    return new HttpError(
      503,
      "STUDIO_CHAT_NL2OGS_UNAVAILABLE",
      "团队教练暂时无法生成方案，请稍后重试。",
      { ...error.details, technicalMessage: message }
    );
  }
  if (
    /^INVALID_ROLE_PACKAGE_ID$/.test(message) ||
    /^Invalid role\.json:/.test(message) ||
    /^Invalid output\.schema\.json:/.test(message) ||
    /^role\.json roleId mismatch:/.test(message) ||
    /^role\.json must keep /.test(message) ||
    /^Missing .+ content\.$/.test(message) ||
    /^ROLE_PACKAGE_REPO_OUTSIDE_WORKDIR$/.test(message) ||
    /^Invalid role config /.test(message)
  ) {
    return new HttpError(400, "ROLE_PACKAGE_INVALID", message);
  }
  if (error instanceof Error && "envelope" in error) {
    const envelope = asRecord((error as { envelope?: unknown }).envelope);
    return new HttpError(
      400,
      asString(envelope?.errorCode) ?? "RUNTIME_ERROR",
      asString(envelope?.message) ?? message,
      envelope
    );
  }
  return new HttpError(500, "VISUALIZER_INTERNAL_ERROR", message);
}

type ExactApiRouteContext = {
  request: IncomingMessage;
  response: ServerResponse;
  state: VisualizationServerState;
  identity: AuthenticatedControlPlaneIdentity;
};

type ExactApiRouteHandler = (context: ExactApiRouteContext) => Promise<void>;

const EXACT_API_ROUTE_HANDLERS = new Map<string, ExactApiRouteHandler>([
  ["GET project", async ({ state, response }) => handleApiProjectSummary(state.workdir, response)],
  ["GET project/design", async ({ state, response }) => handleApiDesignGet(state.workdir, response)],
  ["GET project/design/context", async ({ state, response }) => handleApiDesignContext(state.workdir, response)],
  ["POST project/design/validate", async ({ state, request, response }) => handleApiDesignValidate(state.workdir, request, response)],
  ["POST project/design/apply", async ({ state, request, response }) => handleApiDesignApply(state.workdir, request, response)],
  ["POST project/design/proposal/apply", async ({ state, request, response }) => handleApiProposalApply(state.workdir, request, response)],
  ["POST project/design/proposal/accept", async ({ state, request, response }) => handleApiProposalAccept(state.workdir, request, response)],
  ["POST project/design/proposal/undo", async ({ state, request, response }) => handleApiProposalUndo(state.workdir, request, response)],
  ["POST project/design/proposal/restore", async ({ state, request, response }) => handleApiProposalRestore(state.workdir, request, response)],
  ["POST project/design/proposal/compare", async ({ state, request, response }) => handleApiProposalCompare(state.workdir, request, response)],
  ["GET project/design/proposals", async ({ state, response }) => handleApiProposalList(state.workdir, response)],
  ["POST project/design/import/mermaid", async ({ state, request, response }) => handleApiDesignImportMermaid(state.workdir, request, response)],
  ["POST project/design/export/mermaid", async ({ request, response }) => handleApiDesignExportMermaid(request, response)],
  ["GET project/system", async ({ state, response }) => handleApiProjectSystem(state.workdir, response)],
  ["GET project/system/workbench", async ({ state, response }) => handleApiProjectWorkbench(state.workdir, response)],
  ["POST project/system/validate", async ({ state, request, response }) => handleApiProjectValidate(state.workdir, request, response)],
  ["POST project/system/save", async ({ state, request, response }) => handleApiProjectSave(state.workdir, request, response, false)],
  ["POST project/system/save-as", async ({ state, request, response }) => handleApiProjectSave(state.workdir, request, response, true)],
  ["GET project/studio/bridge", async ({ state, request, response }) => handleApiStudioBridgeInspect(state.workdir, request, response)],
  ["POST project/studio/bridge", async ({ state, request, response }) => handleApiStudioBridgeInspect(state.workdir, request, response)],
  ["GET project/studio/authoring", async ({ state, response }) => handleApiStudioAuthoringGet(state.workdir, response)],
  ["POST project/models/sync", async ({ state, response }) => handleApiModelsSync(state.workdir, response)],
  ["POST project/model-selection/validate", async ({ state, request, response }) => handleApiModelSelectionValidate(state.workdir, request, response)],
  ["PUT project/model-selection", async ({ state, request, response }) => handleApiModelSelectionSave(state.workdir, request, response)],
  ["POST project/studio/authoring", async ({ state, request, response }) => handleApiStudioAuthoringSave(state.workdir, request, response)],
  ["POST project/studio/authoring/import-mmd", async ({ state, request, response }) => handleApiStudioAuthoringImportMmd(state.workdir, request, response)],
  ["POST project/studio/authoring/generate-mmd", async ({ state, request, response }) => handleApiStudioAuthoringGenerateMmd(state.workdir, request, response)],
  ["POST project/studio/authoring/apply-canvas", async ({ state, request, response }) => handleApiStudioAuthoringApplyCanvas(state.workdir, request, response)],
  ["POST project/studio/chat", async ({ state, request, response }) => handleApiStudioChatToOgs(state, request, response)],
  ["GET project/studio/templates", async ({ response }) => handleApiStudioTemplates(response)],
  ["GET project/config", async ({ state, response }) => handleApiProjectConfig(state.workdir, response)],
  ["POST project/profiles", async () => handleApiLegacyExecutionConfigRejected()],
  ["POST project/execution-config", async () => handleApiLegacyExecutionConfigRejected()],
  ["GET project/roles", async ({ state, response }) => handleApiProjectRoles(state.workdir, response)],
  ["GET project/role-catalog", async ({ state, response }) => handleApiRoleCatalog(state.workdir, response)],
  ["POST project/roles/import", async ({ state, request, response }) => handleApiRoleImport(state.workdir, request, response)],
  ["GET project/ops-summary", async ({ state, response }) => handleApiProjectOpsSummary(state.workdir, response)],
  ["GET project/bindings", async ({ state, response }) => handleApiProjectBindings(state.workdir, response)],
  ["GET project/backend-capabilities", async ({ state, response }) => handleApiBackendCapabilities(state.workdir, response)],
  ["GET project/contracts", async ({ state, response }) => handleApiProjectContracts(state.workdir, response)],
  ["POST project/contracts", async ({ state, request, response }) => handleApiProjectContractSave(state.workdir, request, response)],
  ["GET project/role-packages", async ({ state, response }) => handleApiProjectRolePackages(state.workdir, response)],
  ["GET project/readiness", async ({ state, response }) => handleApiProjectReadiness(state.workdir, response)],
  ["POST project/export", async ({ state, response }) => handleApiProjectExport(state.workdir, response)],
  ["GET runs", async ({ state, response }) => handleApiRunsList(state.workdir, response)],
  ["POST runs/start", async ({ state, request, response, identity }) => handleApiRunStart(state.workdir, request, response, identity.principal)],
  ["POST runs/reindex", async ({ state, response }) => handleApiReindex(state.workdir, response)]
]);

function getExactApiRouteHandler(method: string, segments: string[]): ExactApiRouteHandler | undefined {
  return EXACT_API_ROUTE_HANDLERS.get(`${method} ${segments.slice(2).join("/")}`);
}

async function emitSessionEvent(workdir: string, sessionId: string, event: Record<string, unknown>): Promise<void> {
  const eventPath = resolve(workdir, ".ogs", "sessions", sessionId, "events.ndjson");
  const lockKey = `${workdir}:${sessionId}`;
  const previous = sessionEventLocks.get(lockKey) ?? Promise.resolve();
  let release = () => {};
  const gate = new Promise<void>((resolveGate) => { release = resolveGate; });
  const queued = previous.then(() => gate);
  sessionEventLocks.set(lockKey, queued);
  await previous;
  try {
    const prior = await readFile(eventPath, "utf8").catch(() => "");
    const sequence = prior ? prior.trimEnd().split(/\r?\n/).length : 0;
    await appendFile(eventPath, `${JSON.stringify({ id: sequence, at: new Date().toISOString(), ...event })}\n`, "utf8");
  } finally {
    release();
    if (sessionEventLocks.get(lockKey) === queued) sessionEventLocks.delete(lockKey);
  }
}

const sessionEventLocks = new Map<string, Promise<void>>();

async function readCompletedSessionTurnEvent(workdir: string, sessionId: string, turnId: string): Promise<Record<string, unknown> | undefined> {
  const raw = await readFile(resolve(workdir, ".ogs", "sessions", sessionId, "events.ndjson"), "utf8").catch(() => "");
  for (const line of raw.split(/\r?\n/)) {
    if (!line) continue;
    try {
      const event = JSON.parse(line) as Record<string, unknown>;
      if (event.type === "turn.completed" && event.turnId === turnId) return event;
    } catch {
      // Ignore a malformed audit line here; the event stream remains diagnostic only.
    }
  }
  return undefined;
}

function sessionTurnRequestPath(workdir: string, sessionId: string, turnId: string): string {
  return resolve(workdir, ".ogs", "sessions", sessionId, "turn-requests", `${turnId}.json`);
}

type PersistedSessionTurnRequest = {
  input: string;
  dryRun: boolean;
  principal: ControlPlanePrincipal;
};

async function executeSessionTurn(state: VisualizationServerState, session: ServeSession, turn: ServeSession["turns"][number], input: string, dryRun: boolean, principal: AuthenticatedControlPlaneIdentity["principal"]): Promise<void> {
  const project = state.serveProject;
  if (!project) return;
  let currentSession: ServeSession | undefined;
  let turnRecord = { ...turn, status: "running" };
  try {
    currentSession = await readServeSession(state.workdir, session.sessionId);
    if (!currentSession) return;
    currentSession.turns = currentSession.turns.map((item) => item.turnId === turn.turnId ? turnRecord : item);
    await persistServeSession(state.workdir, currentSession);
    await emitSessionEvent(state.workdir, session.sessionId, { type: "turn.started", turnId: turn.turnId, runId: turn.runId });
    const observed = await fingerprintServeProject({ ...project, systemPath: currentSession.systemPath });
    if (observed.systemDigest !== currentSession.systemDigest || observed.configurationDigest !== currentSession.configurationDigest) {
      currentSession.status = "stale";
      currentSession.turns = currentSession.turns.map((item) => item.turnId === turn.turnId ? { ...turnRecord, status: "stale" } : item);
      await persistServeSession(state.workdir, currentSession);
      const child = await createServeSession({ project, parentSessionId: currentSession.sessionId });
      await emitSessionEvent(state.workdir, session.sessionId, { type: "session.stale", childSessionId: child.sessionId });
      await unlink(sessionTurnRequestPath(state.workdir, session.sessionId, turn.turnId)).catch(() => undefined);
      return;
    }
    const result = await runSystemWithAdapter({
      systemPath: resolve(state.workdir, ".ogs", "sessions", currentSession.sessionId, "system.mmd"),
      systemBaseDir: dirname(currentSession.systemPath),
      prompt: input,
      workdir: state.workdir,
      targetDir: currentSession.workspaceDir,
      runId: turn.runId,
      dryRun,
      logRun: false
    });
    const status = asString(asRecord(result)?.status) ?? "unknown";
    currentSession = await readServeSession(state.workdir, session.sessionId) ?? currentSession;
    await persistServeSession(state.workdir, currentSession);
    await rebuildRunsIndex(state.workdir);
    await recordControlPlaneAudit({ workdir: state.workdir, runId: turn.runId, action: "run.start", principal });
    await writeRunSnapshotManifest({ workdir: state.workdir, runId: turn.runId, systemPath: session.systemPath });
    await emitSessionEvent(state.workdir, session.sessionId, { type: "turn.completed", turnId: turn.turnId, runId: turn.runId, status });
    currentSession = await readServeSession(state.workdir, session.sessionId) ?? currentSession;
    currentSession.turns = currentSession.turns.map((item) => item.turnId === turn.turnId ? { ...turnRecord, status } : item);
    await persistServeSession(state.workdir, currentSession);
    await unlink(sessionTurnRequestPath(state.workdir, session.sessionId, turn.turnId)).catch(() => undefined);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    currentSession = await readServeSession(state.workdir, session.sessionId).catch(() => undefined) ?? currentSession;
    if (currentSession) {
      turnRecord = { ...turn, status: "failed" };
      currentSession.turns = currentSession.turns.map((item) => item.turnId === turn.turnId ? turnRecord : item);
      await persistServeSession(state.workdir, currentSession).catch(() => undefined);
    }
    await emitSessionEvent(state.workdir, session.sessionId, { type: "turn.failed", turnId: turn.turnId, runId: turn.runId, message }).catch(() => undefined);
    await unlink(sessionTurnRequestPath(state.workdir, session.sessionId, turn.turnId)).catch(() => undefined);
  }
}

async function recoverSessionTurns(state: VisualizationServerState): Promise<void> {
  if (!state.serveProject) return;
  const pendingTurns: Array<{
    session: ServeSession;
    turn: ServeSession["turns"][number];
    request: PersistedSessionTurnRequest;
  }> = [];
  for (const session of await listServeSessions(state.workdir)) {
    for (const turn of session.turns) {
      if (turn.status !== "queued" && turn.status !== "running") continue;
      const current = await readServeSession(state.workdir, session.sessionId);
      const persistedTurn = current?.turns.find((item) => item.turnId === turn.turnId);
      if (!current || current.status !== "active" || !persistedTurn || (persistedTurn.status !== "queued" && persistedTurn.status !== "running")) continue;
      const completedEvent = await readCompletedSessionTurnEvent(state.workdir, session.sessionId, turn.turnId);
      if (completedEvent) {
        persistedTurn.status = asString(completedEvent.status) ?? "completed";
        await persistServeSession(state.workdir, current);
        await unlink(sessionTurnRequestPath(state.workdir, session.sessionId, turn.turnId)).catch(() => undefined);
        continue;
      }
      const requestPath = sessionTurnRequestPath(state.workdir, session.sessionId, turn.turnId);
      let request: PersistedSessionTurnRequest;
      try {
        request = JSON.parse(await readFile(requestPath, "utf8")) as PersistedSessionTurnRequest;
      } catch {
        if (current && persistedTurn && (persistedTurn.status === "queued" || persistedTurn.status === "running")) {
          persistedTurn.status = "failed";
          await persistServeSession(state.workdir, current);
          await emitSessionEvent(state.workdir, session.sessionId, {
            type: "turn.failed",
            turnId: turn.turnId,
            runId: turn.runId,
            message: "The server restarted before this turn could be recovered because its request data is missing."
          });
        }
        continue;
      }
      if (persistedTurn.status === "running") {
        persistedTurn.status = "queued";
        await persistServeSession(state.workdir, current);
      }
      await emitSessionEvent(state.workdir, session.sessionId, { type: "turn.recovered", turnId: turn.turnId, runId: turn.runId });
      pendingTurns.push({ session: current, turn: persistedTurn, request });
    }
  }
  for (const pending of pendingTurns) {
    state.turnQueue = state.turnQueue.catch(() => undefined).then(() => executeSessionTurn(
      state,
      pending.session,
      pending.turn,
      pending.request.input,
      pending.request.dryRun,
      pending.request.principal
    ));
  }
}

async function withSessionTurnLock<T>(state: VisualizationServerState, sessionId: string, action: () => Promise<T>): Promise<T> {
  const previous = state.turnAcceptLocks.get(sessionId) ?? Promise.resolve();
  let release = () => {};
  const gate = new Promise<void>((resolveGate) => { release = resolveGate; });
  const queued = previous.then(() => gate);
  state.turnAcceptLocks.set(sessionId, queued);
  await previous;
  try { return await action(); }
  finally {
    release();
    if (state.turnAcceptLocks.get(sessionId) === queued) state.turnAcceptLocks.delete(sessionId);
  }
}

async function handleSessionRoutes(
  state: VisualizationServerState,
  request: IncomingMessage,
  response: ServerResponse,
  segments: string[],
  url: URL,
  principal: AuthenticatedControlPlaneIdentity["principal"]
): Promise<boolean> {
  if (!state.serveProject || segments[2] !== "sessions") return false;
  if (segments.length === 3 && request.method === "GET") {
    jsonResponse(response, 200, { sessions: await listServeSessions(state.workdir) });
    return true;
  }
  if (segments.length === 3 && request.method === "POST") {
    const session = await createServeSession({ project: state.serveProject });
    await emitSessionEvent(state.workdir, session.sessionId, { type: "session.created", sessionId: session.sessionId });
    jsonResponse(response, 201, session);
    return true;
  }
  const sessionId = segments[3];
  if (!sessionId) return false;
  const session = await readServeSession(state.workdir, sessionId);
  if (!session) throw new HttpError(404, "SESSION_NOT_FOUND", `Session not found: ${sessionId}`);
  if (segments.length === 4 && request.method === "GET") {
    jsonResponse(response, 200, session);
    return true;
  }
  if (segments.length === 5 && segments[4] === "turns" && request.method === "POST") {
    return withSessionTurnLock(state, sessionId, async () => {
      const currentSession = await readServeSession(state.workdir, sessionId);
      if (!currentSession) throw new HttpError(404, "SESSION_NOT_FOUND", `Session not found: ${sessionId}`);
      if (currentSession.status !== "active") throw new HttpError(409, "SESSION_STALE", "Session is stale; create a new session.");
      const current = await fingerprintServeProject({ ...state.serveProject!, systemPath: currentSession.systemPath });
      if (current.systemDigest !== currentSession.systemDigest || current.configurationDigest !== currentSession.configurationDigest) {
        currentSession.status = "stale";
        await persistServeSession(state.workdir, currentSession);
        const child = await createServeSession({ project: state.serveProject!, parentSessionId: sessionId });
        throw new HttpError(409, "SESSION_CONFIGURATION_CHANGED", "System or execution configuration changed; continue in the linked child session.", { childSessionId: child.sessionId });
      }
      const body = await readJsonRequest(request);
      const input = asString(body.input)?.trim();
      const dryRun = body.dryRun === true;
      const idempotencyKey = request.headers["idempotency-key"];
      if (!input) throw new HttpError(400, "TURN_INPUT_REQUIRED", "input is required.");
      if (typeof idempotencyKey !== "string" || !idempotencyKey.trim()) throw new HttpError(400, "IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is required.");
      const requestDigest = createHash("sha256").update(JSON.stringify({ input, dryRun })).digest("hex");
      const prior = currentSession.turns.find((turn) => turn.idempotencyKey === idempotencyKey);
      if (prior) {
        if (prior.requestDigest !== requestDigest) throw new HttpError(409, "IDEMPOTENCY_KEY_REUSED", "Idempotency-Key was already used with a different request.");
        jsonResponse(response, 202, prior);
        return true;
      }
      const turn = { turnId: randomUUID(), runId: randomUUID(), idempotencyKey, status: "queued", requestDigest, dryRun, createdAt: new Date().toISOString() };
      const requestPath = sessionTurnRequestPath(state.workdir, sessionId, turn.turnId);
      await mkdir(dirname(requestPath), { recursive: true });
      await writeJsonFileAtomic(requestPath, { input, dryRun, principal });
      currentSession.turns.push(turn);
      await persistServeSession(state.workdir, currentSession);
      await emitSessionEvent(state.workdir, sessionId, { type: "turn.queued", turnId: turn.turnId, runId: turn.runId });
      state.turnQueue = state.turnQueue.catch(() => undefined).then(() => executeSessionTurn(state, currentSession, turn, input, dryRun, principal));
      jsonResponse(response, 202, turn);
      return true;
    });
  }
  if (segments.length === 5 && segments[4] === "events" && request.method === "GET") {
    const fromHeader = Number(request.headers["last-event-id"] ?? "0");
    let cursor = Number.isFinite(fromHeader) && fromHeader >= 0 ? fromHeader + 1 : Math.max(0, Number(url.searchParams.get("after") ?? "0") || 0);
    response.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive" });
    response.write("retry: 2000\n\n");
    let active = true;
    const push = async () => {
      const raw = await readFile(resolve(state.workdir, ".ogs", "sessions", sessionId, "events.ndjson"), "utf8").catch(() => "");
      for (const line of raw.split(/\r?\n/)) {
        if (!line) continue;
        const event = JSON.parse(line) as Record<string, unknown>;
        const id = typeof event.id === "number" ? event.id : -1;
        if (id < cursor) continue;
        response.write(`id: ${id}
event: event
data: ${JSON.stringify(event)}

`);
        cursor = id + 1;
      }
    };
    const interval = setInterval(() => { if (active) void push(); }, 1000);
    request.on("close", () => { active = false; clearInterval(interval); response.end(); });
    await push();
    return true;
  }
  return false;
}

async function handleVisualizationRequest(
  request: IncomingMessage,
  response: ServerResponse,
  state: VisualizationServerState,
  options: VisualizationServerOptions
): Promise<void> {
  const method = request.method?.toUpperCase() ?? "GET";
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? `${options.host}:${options.port}`}`);
  const pathname = url.pathname;
  const requestedProjectId = url.searchParams.get("projectId") || "";
  if (requestedProjectId) {
    if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(requestedProjectId)) {
      throw new HttpError(400, "INVALID_PROJECT_ID", "Invalid projectId.");
    }
    const projectsRoot = resolve(process.env.OGS_SITE_PROJECTS_DIR || resolve(homedir(), ".ogsystem", "projects"));
    const requestedWorkdir = resolve(projectsRoot, requestedProjectId);
    if (requestedWorkdir !== projectsRoot && !requestedWorkdir.startsWith(`${projectsRoot}${sep}`)) {
      throw new HttpError(400, "INVALID_PROJECT_ID", "Invalid projectId.");
    }
    const attachedMeta = await readFile(resolve(requestedWorkdir, ".site", "project.json"), "utf8")
      .then((value) => JSON.parse(value) as Record<string, unknown>)
      .catch(() => undefined);
    if (url.searchParams.get("diagnostic") === "projects") {
      const collaborationProjectId = url.searchParams.get("collaborationProjectId") || "";
      const taskId = url.searchParams.get("taskId") || "";
      const runId = url.searchParams.get("runId") || "";
      const collaborationRoot = resolve(projectsRoot, collaborationProjectId);
      const collaborationMeta = /^[a-z0-9][a-z0-9-]{0,80}$/.test(collaborationProjectId)
        ? await readFile(resolve(collaborationRoot, ".site", "project.json"), "utf8")
          .then((value) => JSON.parse(value) as Record<string, unknown>)
          .catch(() => undefined)
        : undefined;
      const teamVersion = await readFile(resolve(requestedWorkdir, ".site", "team-version.json"), "utf8")
        .then((value) => JSON.parse(value) as Record<string, unknown>)
        .catch(() => undefined);
      const task = Array.isArray(collaborationMeta?.taskRecords)
        ? collaborationMeta.taskRecords.find((record) => {
          if (!record || typeof record !== "object") return false;
          const item = record as Record<string, unknown>;
          const runIds = Array.isArray(item.runIds) ? item.runIds : item.currentRunId ? [item.currentRunId] : [];
          return !item.deletedAt && item.taskId === taskId && item.teamVersionId === requestedProjectId && runIds.includes(runId);
        })
        : undefined;
      if (!teamVersion || teamVersion.teamVersionId !== requestedProjectId || !task) {
        throw new HttpError(404, "PROJECT_NOT_FOUND", `Project asset not found: ${requestedProjectId}`);
      }
      state = { ...state, workdir: requestedWorkdir };
    } else if (attachedMeta) {
      state = { ...state, workdir: requestedWorkdir };
    } else {
      throw new HttpError(404, "PROJECT_NOT_FOUND", `Project asset not found: ${requestedProjectId}`);
    }
  }
  if (pathname === "/healthz" || pathname === "/readyz") {
    await handleHealthRequest(pathname, state.workdir, response);
    return;
  }
  let segments: string[];
  try {
    segments = pathname.split("/").filter(Boolean).map((segment) => decodeURIComponent(segment));
  } catch {
    throw new HttpError(400, "INVALID_PATH_ENCODING", "Invalid path encoding.");
  }

  const authenticated = await state.identityProvider.authenticate(request);
  if (!isControlPlaneIdentity(authenticated)) {
    response.setHeader("WWW-Authenticate", 'Basic realm="OGSystem Visualizer", charset="UTF-8"');
    throw new HttpError(401, "UNAUTHENTICATED", "A valid control-plane identity is required.");
  }
  if (!(await authenticated.authorize(resolveControlPlaneAction(method, segments)))) {
    throw new HttpError(403, "FORBIDDEN", "The authenticated principal is not authorized for this action.");
  }
  if (await handleHealthRequest(pathname, state.workdir, response)) return;

  if (method === "GET" && (pathname === "/" || pathname === "/index.html")) {
    const allowLocalDirectoryOpen = isLoopbackHost(options.host) && isLoopbackAddress(request.socket.remoteAddress);
    textResponse(response, 200, renderPageHtml(state.workdir, resolveServerLocale(url, request), allowLocalDirectoryOpen), "text/html; charset=utf-8");
    return;
  }

  if (method === "GET" && pathname.startsWith("/assets/")) {
    const asset = STATIC_ASSET_ROUTES.get(pathname);
    if (!asset) {
      throw new HttpError(404, "NOT_FOUND", "Not found");
    }
    assetResponse(response, await readFile(asset.filePath, "utf8"), asset.contentType);
    return;
  }

  if (segments[0] !== "api" || segments[1] !== "v2") {
    throw new HttpError(404, "NOT_FOUND", "Not found");
  }

  // The public Vis namespace is separated from product-site project routes.
  // Handlers below keep their concise internal names while all clients use the
  // explicit OGS workspace/run paths.
  if (segments[2] === "ogs") {
    if (segments[3] === "workspace") {
      const workspaceSuffix = segments.slice(4);
      segments = workspaceSuffix.length
        ? ["api", "v2", "project", ...workspaceSuffix]
        : ["api", "v2", "workspace"];
    } else if (segments[3] === "runs") {
      segments = ["api", "v2", "runs", ...segments.slice(4)];
    } else {
      throw new HttpError(404, "NOT_FOUND", "Not found");
    }
  }

  if (await handleSessionRoutes(state, request, response, segments, url, authenticated.principal)) return;

  if (segments.length === 4 && segments[2] === "diagnostics" && segments[3] === "visualizer" && method === "GET") {
    await handleApiVisualizerDiagnostics(response);
    return;
  }
  if (segments.length === 3 && segments[2] === "workspace" && method === "GET") {
    await handleApiWorkspace(state, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "open-directory" && method === "POST") {
    await handleApiOpenWorkdir(state.workdir, request, response, options);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "create" && method === "POST") {
    await handleApiProjectCreate(state, request, response);
    return;
  }
  const isProjectEndpoint = segments[2] === "project";
  const isProjectStudioTemplatesEndpoint =
    segments.length === 5 &&
    segments[2] === "project" &&
    segments[3] === "studio" &&
    segments[4] === "templates" &&
    method === "GET";
  const isProjectRoleCatalogEndpoint =
    segments.length === 4 &&
    segments[2] === "project" &&
    segments[3] === "role-catalog" &&
    method === "GET";
  if (
    isProjectEndpoint &&
    !isProjectStudioTemplatesEndpoint &&
    !isProjectRoleCatalogEndpoint
  ) {
    await assertInitializedProject(state.workdir);
  }
  const exactApiRouteHandler = getExactApiRouteHandler(method, segments);
  if (exactApiRouteHandler) {
    await exactApiRouteHandler({ request, response, state, identity: authenticated });
    return;
  }
  if (segments.length === 3 && segments[2] === "project" && method === "GET") {
    await handleApiProjectSummary(state.workdir, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "system" && method === "GET") {
    await handleApiProjectSystem(state.workdir, response);
    return;
  }
  if (segments.length === 5 && segments[2] === "project" && segments[3] === "system" && segments[4] === "workbench" && method === "GET") {
    await handleApiProjectWorkbench(state.workdir, response);
    return;
  }
  if (segments.length === 5 && segments[2] === "project" && segments[3] === "system" && segments[4] === "validate" && method === "POST") {
    await handleApiProjectValidate(state.workdir, request, response);
    return;
  }
  if (segments.length === 5 && segments[2] === "project" && segments[3] === "system" && segments[4] === "save" && method === "POST") {
    await handleApiProjectSave(state.workdir, request, response, false);
    return;
  }
  if (segments.length === 5 && segments[2] === "project" && segments[3] === "system" && segments[4] === "save-as" && method === "POST") {
    await handleApiProjectSave(state.workdir, request, response, true);
    return;
  }
  if (
    segments.length === 6 &&
    segments[2] === "project" &&
    segments[3] === "design" &&
    segments[4] === "proposal" &&
    segments[5] === "apply" &&
    method === "POST"
  ) {
    await handleApiProposalApply(state.workdir, request, response);
    return;
  }
  if (
    segments.length === 5 &&
    segments[2] === "project" &&
    segments[3] === "models" &&
    segments[4] === "sync" &&
    method === "POST"
  ) {
    await handleApiModelsSync(state.workdir, response);
    return;
  }
  if (
    segments.length === 5 &&
    segments[2] === "project" &&
    segments[3] === "studio" &&
    segments[4] === "bridge" &&
    (method === "GET" || method === "POST")
  ) {
    await handleApiStudioBridgeInspect(state.workdir, request, response);
    return;
  }
  if (
    segments.length === 5 &&
    segments[2] === "project" &&
    segments[3] === "studio" &&
    segments[4] === "authoring" &&
    method === "GET"
  ) {
    await handleApiStudioAuthoringGet(state.workdir, response);
    return;
  }
  if (
    segments.length === 5 &&
    segments[2] === "project" &&
    segments[3] === "studio" &&
    segments[4] === "authoring" &&
    method === "POST"
  ) {
    await handleApiStudioAuthoringSave(state.workdir, request, response);
    return;
  }
  if (
    segments.length === 6 &&
    segments[2] === "project" &&
    segments[3] === "studio" &&
    segments[4] === "authoring" &&
    segments[5] === "import-mmd" &&
    method === "POST"
  ) {
    await handleApiStudioAuthoringImportMmd(state.workdir, request, response);
    return;
  }
  if (
    segments.length === 6 &&
    segments[2] === "project" &&
    segments[3] === "studio" &&
    segments[4] === "authoring" &&
    segments[5] === "generate-mmd" &&
    method === "POST"
  ) {
    await handleApiStudioAuthoringGenerateMmd(state.workdir, request, response);
    return;
  }
  if (
    segments.length === 6 &&
    segments[2] === "project" &&
    segments[3] === "studio" &&
    segments[4] === "authoring" &&
    segments[5] === "apply-canvas" &&
    method === "POST"
  ) {
    await handleApiStudioAuthoringApplyCanvas(state.workdir, request, response);
    return;
  }
  if (
    segments.length === 5 &&
    segments[2] === "project" &&
    segments[3] === "studio" &&
    segments[4] === "chat" &&
    method === "POST"
  ) {
    await handleApiStudioChatToOgs(state, request, response);
    return;
  }
  if (
    segments.length === 5 &&
    segments[2] === "project" &&
    segments[3] === "studio" &&
    segments[4] === "templates" &&
    method === "GET"
  ) {
    await handleApiStudioTemplates(response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "config" && method === "GET") {
    await handleApiProjectConfig(state.workdir, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "profiles" && method === "POST") {
    await handleApiLegacyExecutionConfigRejected();
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "execution-config" && method === "POST") {
    await handleApiLegacyExecutionConfigRejected();
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "roles" && method === "GET") {
    await handleApiProjectRoles(state.workdir, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "role-catalog" && method === "GET") {
    await handleApiRoleCatalog(state.workdir, response);
    return;
  }
  if (segments.length === 5 && segments[2] === "project" && segments[3] === "roles" && segments[4] === "import" && method === "POST") {
    await handleApiRoleImport(state.workdir, request, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "ops-summary" && method === "GET") {
    await handleApiProjectOpsSummary(state.workdir, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "bindings" && method === "GET") {
    await handleApiProjectBindings(state.workdir, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "contracts" && method === "GET") {
    await handleApiProjectContracts(state.workdir, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "contracts" && method === "POST") {
    await handleApiProjectContractSave(state.workdir, request, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "role-packages" && method === "GET") {
    await handleApiProjectRolePackages(state.workdir, response);
    return;
  }
  if (
    segments.length === 5 &&
    segments[2] === "project" &&
    segments[3] === "role-packages" &&
    (method === "GET" || method === "POST")
  ) {
    await handleApiProjectRolePackageDetail(state.workdir, decodeURIComponent(segments[4] || ""), request, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "readiness" && method === "GET") {
    await handleApiProjectReadiness(state.workdir, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "project" && segments[3] === "export" && method === "POST") {
    await handleApiProjectExport(state.workdir, response);
    return;
  }

  if (segments.length === 3 && segments[2] === "runs" && method === "GET") {
    await handleApiRunsList(state.workdir, response);
    return;
  }
  if (segments.length === 4 && segments[2] === "runs" && segments[3] === "start" && method === "POST") {
    await handleApiRunStart(state.workdir, request, response, authenticated.principal);
    return;
  }
  if (segments.length >= 3 && segments[2] === "runs" && segments[3] === "reindex" && method === "POST") {
    await handleApiReindex(state.workdir, response);
    return;
  }

  if (segments.length < 4 || segments[2] !== "runs") {
    throw new HttpError(404, "NOT_FOUND", "Not found");
  }

  const runId = segments[3];

  if (segments.length === 4 && method === "GET") {
    await handleApiRunDetail(state.workdir, runId, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "state" && method === "GET") {
    await handleApiRunState(state.workdir, runId, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "plan" && method === "GET") {
    await handleApiRunPlan(state.workdir, runId, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "events" && method === "GET") {
    await handleApiRunEvents(state.workdir, runId, url, response);
    return;
  }
  if (segments.length === 6 && segments[4] === "events" && segments[5] === "runtime" && method === "GET") {
    await handleApiRunRuntimeEvents(state.workdir, runId, url, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "conversation" && method === "GET") {
    await handleApiRunConversation(state.workdir, runId, url, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "logs" && method === "GET") {
    await handleApiRunLogs(state.workdir, runId, url, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "role-io" && method === "GET") {
    await handleApiRunRoleIo(state.workdir, runId, url, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "graph" && method === "GET") {
    await handleApiRunGraph(state.workdir, runId, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "reviews" && method === "GET") {
    await handleApiRunReviews(state.workdir, runId, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "failure" && method === "GET") {
    await handleApiRunFailure(state.workdir, runId, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "contracts" && method === "GET") {
    await handleApiRunContractStatus(state.workdir, runId, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "resume-diagnostics" && method === "GET") {
    await handleApiRunResumeDiagnostics(state.workdir, runId, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "resume-readiness" && method === "GET") {
    await handleApiRunResumeReadiness(state.workdir, runId, response);
    return;
  }
  if (segments.length === 5 && segments[4] === "resume" && method === "POST") {
    await handleApiRunResume(state.workdir, runId, request, response, authenticated.principal);
    return;
  }
  if (segments.length === 7 && segments[4] === "reviews" && segments[6] === "decide" && method === "POST") {
    await handleApiRunReviewDecision(state.workdir, runId, segments[5], request, response, authenticated.principal);
    return;
  }
  if (segments.length === 6 && segments[4] === "reviews" && method === "GET") {
    await handleApiRunReviewDetail(state.workdir, runId, segments[5], response);
    return;
  }
  if (segments.length === 5 && segments[4] === "stream" && method === "GET") {
    const startCursor = Math.max(0, Number(url.searchParams.get("cursor") ?? "0") || 0);
    response.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive"
    });
    response.write("retry: 2000\n\n");
    recordSseConnectionOpened(runId);

    let active = true;
    let cursor = startCursor;
    let runtimeScanCursor = 0;
    let runtimeByteOffset = 0;
    let inFlight = false;
    let closed = false;

    const pushSnapshot = async (): Promise<void> => {
      if (!active || inFlight) {
        return;
      }
      inFlight = true;
      try {
        recordSseSnapshotAttempt();
        // The event readers own cursor correctness; the live reader also advances by byte offset.
        const [runtimeSnapshot, timelineSnapshot] = await Promise.all([
          loadRunRuntimeEventsIncremental({
            workdir: state.workdir,
            runId,
            cursor: runtimeScanCursor,
            emitFromCursor: cursor,
            byteOffset: runtimeByteOffset,
            limit: 200
          }),
          loadRunEventsSnapshot({ workdir: state.workdir, runId, cursor, limit: 200 })
        ]);
        const timelineByCursor = new Map(timelineSnapshot.events.map((entry) => [entry.cursor, entry.record]));
        for (const entry of runtimeSnapshot.events) {
          if (!active) {
            break;
          }
          const timelineRecord = timelineByCursor.get(entry.cursor);
          const streamEntry = timelineRecord
            ? { ...entry, record: { ...entry.record, ...timelineRecord } }
            : entry;
          response.write(`id: ${entry.cursor}\n`);
          response.write("event: event\n");
          response.write(`data: ${JSON.stringify(streamEntry)}\n\n`);
          recordSseWrite();
          cursor = entry.cursor + 1;
        }
        runtimeScanCursor = runtimeSnapshot.nextCursor;
        runtimeByteOffset = runtimeSnapshot.nextByteOffset;
        cursor = Math.max(cursor, runtimeScanCursor);
      } catch {
        recordSseSnapshotError();
      } finally {
        inFlight = false;
      }
    };

    const interval = setInterval(() => {
      recordSseTick();
      void pushSnapshot();
    }, 1000);
    request.on("close", () => {
      if (closed) {
        return;
      }
      closed = true;
      active = false;
      clearInterval(interval);
      recordSseConnectionClosed(runId);
      response.end();
    });
    await pushSnapshot();
    return;
  }
  if (segments.length === 5 && segments[4] === "stop" && method === "POST") {
    await handleApiStop(state.workdir, runId, request, response, authenticated.principal);
    return;
  }

  throw new HttpError(404, "NOT_FOUND", "Not found");
}

export async function startVisualizationServer(args: VisualizationServerOptions): Promise<{
  server: NetServer;
  url: string;
  port: number;
}> {
  if (args.serveProject) {
    await loadSystemFromMermaid(resolve(args.serveProject.systemPath));
    const workspaceStat = await stat(resolve(args.serveProject.workspaceDir)).catch(() => undefined);
    if (!workspaceStat?.isDirectory()) {
      throw new Error(`SERVE_WORKSPACE_INVALID: Workspace directory does not exist: ${resolve(args.serveProject.workspaceDir)}`);
    }
  }
  if (args.tls && (!args.tls.cert || !args.tls.key)) {
    throw new Error("VISUALIZER_TLS_CONFIG_INVALID: TLS requires both certificate and private key paths.");
  }
  if (!isLoopbackHost(args.host) && !args.tls) {
    throw new Error("REMOTE_VISUALIZER_HTTPS_REQUIRED: Non-loopback binding requires HTTPS with a TLS certificate and key.");
  }
  if (!isLoopbackHost(args.host) && !args.identityProvider) {
    throw new Error("REMOTE_VISUALIZER_AUTH_REQUIRED: Non-loopback HTTPS binding requires an identity provider.");
  }
  const state: VisualizationServerState = {
    workdir: resolve(args.workdir),
    serveProject: args.serveProject ? {
      ...args.serveProject,
      ogsDir: resolve(args.serveProject.ogsDir),
      systemPath: resolve(args.serveProject.systemPath),
      workspaceDir: resolve(args.serveProject.workspaceDir)
    } : undefined,
  turnQueue: Promise.resolve(),
    turnAcceptLocks: new Map(),
    projectCreateRequests: new Map(),
    projectCreateRequestCacheTtlMs: normalizePositiveInteger(
      args.projectCreateRequestCacheTtlMs,
      DEFAULT_PROJECT_CREATE_REQUEST_CACHE_TTL_MS
    ),
    projectCreateRequestCacheMaxSize: normalizePositiveInteger(
      args.projectCreateRequestCacheMaxSize,
      DEFAULT_PROJECT_CREATE_REQUEST_CACHE_MAX_SIZE
    ),
    studioChatToOgsSessions: new Map(),
    identityProvider: args.identityProvider ?? createLocalControlPlaneIdentityProvider<IncomingMessage>(),
    testHooks: args.testHooks
  };
  const handler = (request: IncomingMessage, response: ServerResponse): void => {
    response.once("finish", () => recordVisualizerHttpResponse(response.statusCode));
    void handleVisualizationRequest(request, response, state, args).catch((error) => {
      const normalized = normalizeError(error);
      jsonResponse(
        response,
        normalized.statusCode,
        mapErrorView({
          code: normalized.errorCode,
          message: normalized.message,
          details: normalized.details
        })
      );
    });
  };
  const server = args.tls
    ? createHttpsServer({
        cert: await readFile(resolve(args.tls.cert)),
        key: await readFile(resolve(args.tls.key))
      }, handler)
    : createServer(handler);

  await recoverSessionTurns(state);

  await new Promise<void>((resolvePromise, rejectPromise) => {
    const handleError = (error: Error): void => {
      server.off("listening", handleListening);
      rejectPromise(error);
    };
    const handleListening = (): void => {
      server.off("error", handleError);
      resolvePromise();
    };
    server.once("error", handleError);
    server.once("listening", handleListening);
    server.listen(args.port, args.host);
  });

  const address = server.address();
  const port =
    typeof address === "object" && address && "port" in address ? address.port : args.port;
  return {
    server,
    url: `${args.tls ? "https" : "http"}://${args.host}:${port}`,
    port
  };
}
