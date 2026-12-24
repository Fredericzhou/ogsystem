/**
 * @fileoverview NL2OGS conversation service built on OpenCode model execution.
 * File Set: nl2ogs-service
 * Responsibilities:
 * - Create managed conversation sessions and run preflight checks.
 * - Execute NL2OGS turns, parse model responses, and run local validation.
 * Boundaries:
 * - Does not implement CLI interaction or repository indexing.
 */
import {
  executeOpencodeModelRole,
  startOpencodeRunClient,
  type OpencodeRunClient
} from "../runtime/opencode-executor.js";
import { isDirectModelRef } from "../runtime/model-selection.js";
import {
  buildNl2OgsSystemPrompt,
  buildNl2OgsTurnPrompt,
  getNl2OgsTurnSchema,
  NL2OGS_PROMPT_VERSION,
  NL2OGS_SCHEMA_VERSION,
  NL2OGS_TUNING_ITERATION,
  sanitizeNl2OgsPromptText
} from "./prompt.js";
import { validateNl2OgsCandidate } from "./validate.js";
import { loadNl2OgsContext } from "./catalog.js";
import { logNl2OgsDebug } from "./logger.js";
import { stabilizeNl2OgsMermaidForRuntime } from "./normalize-mermaid.js";
import type {
  Nl2OgsContext,
  Nl2OgsConversation,
  Nl2OgsModelResponse,
  Nl2OgsUiSummary,
  Nl2OgsTurnMode,
  Nl2OgsTurnInput,
  Nl2OgsTurnResult
} from "./types.js";

type ManagedConversation = Nl2OgsConversation & {
  runClient: OpencodeRunClient;
};

function assertStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`Invalid NL2OGS response field "${field}"`);
  }
  return value.map((item) => sanitizeNl2OgsPromptText(item));
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidMode(value: unknown): value is Nl2OgsTurnMode {
  return value === "clarify" || value === "draft" || value === "patch" || value === "review";
}

function assertStringField(record: Record<string, unknown>, field: string): string {
  const value = record[field];
  if (typeof value !== "string") {
    throw new Error(`Invalid NL2OGS response field "${field}"`);
  }
  return sanitizeNl2OgsPromptText(value);
}

function assertOptionalString(record: Record<string, unknown>, field: string): string | undefined {
  const value = record[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new Error(`Invalid NL2OGS response field "${field}"`);
  return sanitizeNl2OgsPromptText(value);
}

function parseUiSummary(value: unknown, fallback: string): Nl2OgsUiSummary | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isObjectRecord(value)) throw new Error('Invalid NL2OGS response field "uiSummary"');
  const arrayField = (field: string): string[] => {
    const fieldValue = value[field];
    if (!Array.isArray(fieldValue) || fieldValue.some((item) => typeof item !== "string")) {
      throw new Error(`Invalid NL2OGS response field "uiSummary.${field}"`);
    }
    return fieldValue.map((item) => sanitizeNl2OgsPromptText(item));
  };
  const goal = value.goal;
  if (typeof goal !== "string") throw new Error('Invalid NL2OGS response field "uiSummary.goal"');
  return {
    goal: sanitizeNl2OgsPromptText(goal || fallback),
    roles: arrayField("roles"),
    flows: arrayField("flows"),
    permissions: arrayField("permissions"),
    reviewPoints: arrayField("reviewPoints"),
    changes: arrayField("changes"),
    nextActions: arrayField("nextActions")
  };
}

function parseSafety(value: unknown): { blocked: boolean; reasons: string[] } | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isObjectRecord(value) || typeof value.blocked !== "boolean") {
    throw new Error('Invalid NL2OGS response field "safety"');
  }
  return {
    blocked: value.blocked,
    reasons: assertStringArray(value.reasons, "safety.reasons")
  };
}

function sanitizeStructuredNl2OgsValue(value: unknown): unknown {
  if (typeof value === "string") return sanitizeNl2OgsPromptText(value);
  if (Array.isArray(value)) return value.map((item) => sanitizeStructuredNl2OgsValue(item));
  if (isObjectRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, sanitizeStructuredNl2OgsValue(item)])
    );
  }
  return value;
}

function parseAuthoringPatch(value: unknown): Record<string, unknown> {
  if (!isObjectRecord(value)) throw new Error('Invalid NL2OGS response field "authoringPatch"');
  if (typeof value.baseDigest !== "string" || !value.baseDigest) {
    throw new Error('Invalid NL2OGS response field "authoringPatch.baseDigest"');
  }
  if (!Array.isArray(value.operations) || value.operations.some((item) => !isObjectRecord(item))) {
    throw new Error('Invalid NL2OGS response field "authoringPatch.operations"');
  }
  return sanitizeStructuredNl2OgsValue(value) as Record<string, unknown>;
}

function parseModelResponse(raw: string): Nl2OgsModelResponse {
  const parsed: unknown = JSON.parse(raw);
  if (!isObjectRecord(parsed)) {
    throw new Error("Invalid NL2OGS response root: expected object");
  }
  if (!isValidMode(parsed.mode)) {
    throw new Error('Invalid NL2OGS response field "mode"');
  }
  const summary = assertStringField(parsed, "summary");
  const mode = parsed.mode;
  const missing: string[] = [];
  const readStringArray = (field: string): string[] => {
    if (parsed[field] === undefined) {
      missing.push(field);
      return [];
    }
    return assertStringArray(parsed[field], field);
  };
  const readString = (field: string): string => {
    if (parsed[field] === undefined) {
      missing.push(field);
      return "";
    }
    return assertStringField(parsed, field);
  };
  const uiSummary = parseUiSummary(parsed.uiSummary, summary);
  const safety = parseSafety(parsed.safety);
  const design = parsed.design === null || parsed.design === undefined
    ? null
    : isObjectRecord(parsed.design)
      ? sanitizeStructuredNl2OgsValue(parsed.design) as Record<string, unknown>
      : (() => { throw new Error('Invalid NL2OGS response field "design"'); })();
  const authoringPatch = parsed.authoringPatch === null || parsed.authoringPatch === undefined
    ? null
    : parseAuthoringPatch(parsed.authoringPatch);
  const facts = readStringArray("facts");
  const questions = readStringArray("questions");
  const assumptions = readStringArray("assumptions");
  const referencedRoles = readStringArray("referencedRoles");
  const unresolvedItems = readStringArray("unresolvedItems");
  const mermaid = readString("mermaid");
  const validationHints = readStringArray("validationHints");
  missing.push(...[
    parsed.schemaVersion === NL2OGS_SCHEMA_VERSION ? "" : "schemaVersion",
    parsed.uiSummary ? "" : "uiSummary",
    parsed.design !== undefined ? "" : "design",
    parsed.authoringPatch !== undefined ? "" : "authoringPatch",
    parsed.riskLevel === "low" || parsed.riskLevel === "medium" || parsed.riskLevel === "high" ? "" : "riskLevel",
    safety ? "" : "safety",
    parsed.promptVersion === NL2OGS_PROMPT_VERSION ? "" : "promptVersion",
    parsed.tuningIteration === NL2OGS_TUNING_ITERATION ? "" : "tuningIteration",
    typeof parsed.gapReportId === "string" ? "" : "gapReportId"
  ].filter(Boolean));
  return {
    schemaVersion: parsed.schemaVersion === NL2OGS_SCHEMA_VERSION ? parsed.schemaVersion : undefined,
    mode,
    summary,
    uiSummary,
    facts,
    questions,
    assumptions,
    referencedRoles,
    unresolvedItems,
    mermaid,
    design,
    authoringPatch,
    riskLevel: parsed.riskLevel === "low" || parsed.riskLevel === "medium" || parsed.riskLevel === "high"
      ? parsed.riskLevel
      : undefined,
    validationHints,
    safety,
    promptVersion: assertOptionalString(parsed, "promptVersion"),
    tuningIteration: typeof parsed.tuningIteration === "number" ? parsed.tuningIteration : undefined,
    gapReportId: typeof parsed.gapReportId === "string"
      ? parsed.gapReportId || (missing.length ? `gap-${missing.join("-")}` : "")
      : (missing.length ? `gap-${missing.join("-")}` : ""),
    promptCompliance: {
      ok: missing.length === 0,
      missing
    }
  };
}

function isFileNotFoundError(error: unknown): error is NodeJS.ErrnoException {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

function resolveConversationModel(args: {
  context: Nl2OgsContext;
  modelRef?: string;
}): {
  modelRef: string;
  variant?: string;
  timeoutMs: number;
  maxOutputBytes: number;
} {
  const modelRef = args.modelRef ?? args.context.defaultModelRef;
  if (!isDirectModelRef(modelRef)) {
    throw new Error(
      "NL2OGS requires a direct authoring model ref in provider/model format. Set --model; Runtime Harness bindings belong in .ogs/execution-bindings.json."
    );
  }
  return {
    modelRef,
    variant: args.context.defaultModelVariant,
    timeoutMs: args.context.defaultTimeoutMs ?? 120000,
    maxOutputBytes: args.context.defaultMaxOutputBytes ?? 65536
  };
}

export async function createNl2OgsConversation(args: {
  workdir: string;
  modelRef?: string;
  runtimeConfigPath?: string;
  lawsPath?: string;
  context?: Nl2OgsContext;
}): Promise<Nl2OgsConversation> {
  const startedAt = Date.now();
  const context =
    args.context ??
    (await loadNl2OgsContext({
      workdir: args.workdir,
      runtimeConfigPath: args.runtimeConfigPath,
      lawsPath: args.lawsPath
    }));
  const resolvedModel = resolveConversationModel({
    context,
    modelRef: args.modelRef
  });
  const runClient = await startOpencodeRunClient({
    startupTimeoutMs: 30000,
    directory: args.workdir,
    env: {
      OGSYSTEM_NL2OGS: "1"
    }
  });

  const conversation: ManagedConversation = {
    context,
    modelRef: resolvedModel.modelRef,
    variant: resolvedModel.variant,
    timeoutMs: resolvedModel.timeoutMs,
    maxOutputBytes: resolvedModel.maxOutputBytes,
    workdir: args.workdir,
    sessionId: undefined,
    runClient,
    async close() {
      await runClient.close();
    }
  };

  logNl2OgsDebug("conversation.created", {
    workdir: args.workdir,
    modelRef: resolvedModel.modelRef,
    variant: resolvedModel.variant ?? "(default)",
    roleCount: context.roleCatalog.length,
    modelCount: context.modelCatalog.length,
    durationMs: Date.now() - startedAt
  });

  return conversation;
}

export async function runNl2OgsPreflight(args: {
  conversation: Nl2OgsConversation;
}): Promise<void> {
  const conversation = args.conversation as ManagedConversation;
  const startedAt = Date.now();
  const result = await executeOpencodeModelRole({
    roleId: "nl2ogs-preflight",
    prompt:
      'Preflight check. Return exactly one JSON object: {"status":"ok"}. Do not include markdown.',
    schema: {
      type: "object",
      required: ["status"],
      properties: {
        status: {
          type: "string"
        }
      },
      additionalProperties: false
    },
    modelRef: conversation.modelRef,
    variant: conversation.variant,
    workdir: conversation.workdir,
    timeoutMs: Math.min(conversation.timeoutMs, 45000),
    maxOutputBytes: Math.min(conversation.maxOutputBytes, 8192),
    runClient: conversation.runClient,
    sessionId: conversation.sessionId,
    // NL2OGS is proposal-only: the model cannot inspect or mutate the project.
    effectiveTools: [],
    workspaceCapabilityPolicy: {
      root: conversation.workdir,
      read: false,
      write: false,
      command: false
    }
  });
  conversation.sessionId = result.sessionId ?? conversation.sessionId;
  logNl2OgsDebug("preflight.complete", {
    modelRef: conversation.modelRef,
    sessionId: conversation.sessionId ?? "(none)",
    durationMs: Date.now() - startedAt
  });
}

export async function runNl2OgsTurn(args: {
  conversation: Nl2OgsConversation;
  input: Nl2OgsTurnInput;
  lawsPath?: string;
  profilesPath?: string;
  userProfilePath?: string;
}): Promise<Nl2OgsTurnResult> {
  const startedAt = Date.now();
  const conversation = args.conversation as ManagedConversation;
  logNl2OgsDebug("turn.start", {
    modelRef: conversation.modelRef,
    hasSession: Boolean(conversation.sessionId),
    hasDraft: Boolean(args.input.draftMermaid?.trim()),
    validationErrorCount: args.input.validationErrors?.length ?? 0,
    validationWarningCount: args.input.validationWarnings?.length ?? 0
  });

  const prompt = [
    buildNl2OgsSystemPrompt(conversation.context),
    "",
    buildNl2OgsTurnPrompt({
      context: conversation.context,
      input: args.input
    })
  ].join("\n");

  const result = await executeOpencodeModelRole({
    roleId: "nl2ogs",
    prompt,
    schema: getNl2OgsTurnSchema(),
    modelRef: conversation.modelRef,
    variant: conversation.variant,
    workdir: conversation.workdir,
    timeoutMs: conversation.timeoutMs,
    maxOutputBytes: conversation.maxOutputBytes,
    runClient: conversation.runClient,
    sessionId: conversation.sessionId,
    // Keep the proposal path separate from execution and workspace mutation.
    effectiveTools: [],
    workspaceCapabilityPolicy: {
      root: conversation.workdir,
      read: false,
      write: false,
      command: false
    }
  });

  const modelResponse = parseModelResponse(result.stdout);
  if (!modelResponse.promptCompliance?.ok) {
    const missing = modelResponse.promptCompliance?.missing ?? ["prompt contract"];
    modelResponse.safety = {
      blocked: true,
      reasons: [
        ...(modelResponse.safety?.reasons ?? []),
        `Response does not match the current NL2OGS contract: ${missing.join(", ")}.`
      ]
    };
  }
  if (modelResponse.mode === "patch" && conversation.context.designContext && !modelResponse.authoringPatch) {
    modelResponse.safety = {
      blocked: true,
      reasons: [
        ...(modelResponse.safety?.reasons ?? []),
        "A patch must include the current Draft baseDigest."
      ]
    };
    modelResponse.promptCompliance = {
      ok: false,
      missing: [...(modelResponse.promptCompliance?.missing ?? []), "authoringPatch.baseDigest"]
    };
  }
  if (modelResponse.mode === "patch" && modelResponse.authoringPatch) {
    const expectedDigest = conversation.context.designContext?.digest;
    const actualDigest = typeof modelResponse.authoringPatch.baseDigest === "string"
      ? modelResponse.authoringPatch.baseDigest
      : undefined;
    if (expectedDigest && actualDigest !== expectedDigest) {
      modelResponse.safety = {
        blocked: true,
        reasons: [
          ...(modelResponse.safety?.reasons ?? []),
          "Patch baseDigest does not match the current Draft digest."
        ]
      };
      modelResponse.promptCompliance = {
        ok: false,
        missing: [...(modelResponse.promptCompliance?.missing ?? []), "baseDigest"]
      };
    }
  }
  const stabilizedMermaid =
    modelResponse.safety?.blocked === true
      ? ""
      : modelResponse.mode === "clarify" || modelResponse.mode === "review" || !modelResponse.mermaid.trim()
      ? modelResponse.mermaid
      : stabilizeNl2OgsMermaidForRuntime({
          mermaid: modelResponse.mermaid,
          context: conversation.context
        });
  if (stabilizedMermaid !== modelResponse.mermaid) {
    logNl2OgsDebug("turn.mermaid_stabilized", {
      beforeLength: modelResponse.mermaid.length,
      afterLength: stabilizedMermaid.length
    });
  }
  logNl2OgsDebug("turn.model_response", {
    mode: modelResponse.mode,
    summaryLength: modelResponse.summary.length,
    mermaidLength: stabilizedMermaid.length,
    questionCount: modelResponse.questions.length,
    unresolvedCount: modelResponse.unresolvedItems.length
  });
  if ((modelResponse.mode === "clarify" || modelResponse.mode === "review" || modelResponse.safety?.blocked === true) && stabilizedMermaid.trim()) {
    throw new Error(`NL2OGS response mode "${modelResponse.mode}" must not include Mermaid content`);
  }
  if ((modelResponse.mode === "draft" || modelResponse.mode === "patch") && !modelResponse.safety?.blocked && !stabilizedMermaid.trim()) {
    throw new Error(`NL2OGS response mode "${modelResponse.mode}" must include Mermaid content`);
  }
  conversation.sessionId = result.sessionId ?? conversation.sessionId;

  let validation;
  let txtGraph;
  if (stabilizedMermaid.trim()) {
    const validationStartedAt = Date.now();
    validation = await validateNl2OgsCandidate({
      mermaid: stabilizedMermaid,
      context: conversation.context,
      lawsPath: args.lawsPath,
      profilesPath: args.profilesPath,
      userProfilePath: args.userProfilePath
    });
    txtGraph = validation.txtGraph;
    logNl2OgsDebug("turn.validation", {
      status: validation.status,
      errorCount: validation.errors.length,
      warningCount: validation.warnings.length,
      durationMs: Date.now() - validationStartedAt
    });
  }

  const promptCompliance = modelResponse.promptCompliance?.ok === true;
  const safetyBlocked = modelResponse.safety?.blocked === true;
  if (!promptCompliance) {
    logNl2OgsDebug("turn.prompt_contract_gap", {
      promptVersion: modelResponse.promptVersion ?? "(missing)",
      missing: modelResponse.promptCompliance?.missing ?? ["prompt metadata"]
    });
  }

  const turnResult = {
    ...modelResponse,
    authoringAllowed: promptCompliance && !safetyBlocked && (!validation || validation.status === "ok"),
    mermaid: stabilizedMermaid,
    sessionId: result.sessionId,
    messageId: result.messageId,
    txtGraph,
    validation
  };
  logNl2OgsDebug("turn.complete", {
    mode: turnResult.mode,
    sessionId: turnResult.sessionId ?? "(none)",
    hasValidation: Boolean(turnResult.validation),
    durationMs: Date.now() - startedAt
  });
  return turnResult;
}
