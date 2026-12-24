/**
 * @fileoverview Visualizer-side chat-to-OGS control-plane adapter.
 * Responsibilities:
 * - Bridge Build/Studio Bridge chat turns to NL2OGS sessions.
 * - Convert generated Mermaid into Studio authoring preview payloads.
 * Boundaries:
 * - Visualizer control-plane only; does not mutate runtime/parser/compiler behavior.
 */
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

import {
  createNl2OgsConversation,
  loadNl2OgsContext,
  runNl2OgsPreflight,
  runNl2OgsTurn,
  NL2OGS_PROMPT_VERSION,
  type Nl2OgsConversation,
  type Nl2OgsContext,
  type Nl2OgsTurnResult
} from "../nl2ogs/index.js";
import {
  designDigest,
  diffSystemDesign,
  loadSystemDesign,
  createProposal,
  defaultProposalWorkspaceId,
  DEFAULT_PROPOSAL_DRAFT_ID,
  proposalFingerprint,
  proposalPermissionFingerprint,
  proposalModelCapabilityFingerprint,
  writeProposalWorkingState,
  type ChangeSet,
  type SystemDesignDocument
} from "../design/index.js";
import {
  authoringToDesign,
  importMermaidToAuthoring,
  serializeAuthoringToMermaid,
  type StudioAuthoringDocument,
  type StudioSystemValidation
} from "./studio-authoring.js";
import {
  STUDIO_SYSTEM_END_ROLE_ID,
  normalizeStudioGraphTargetRoleId,
  type StudioAuthoringFlow,
  type StudioAuthoringRole
} from "./studio-contracts.js";
import {
  applyStudioAuthoringCommand,
  type StudioAuthoringCommand
} from "./studio-graph-commands.js";
import {
  asNonEmptyString,
  asRecord,
  asString,
  type JsonRecord
} from "./json-guards.js";

type StudioChatAuthoringPatch =
  | {
      type: "commands";
      commands: StudioAuthoringCommand[];
      authoring: StudioAuthoringDocument;
      source: "nl2ogs";
      baseDigest?: string;
    }
  | {
      type: "replace-authoring";
      authoring: StudioAuthoringDocument;
      source: "nl2ogs";
      baseDigest?: string;
    };

export type StudioChatToOgsSession = {
  workdir: string;
  conversation: Nl2OgsConversation;
  contextFingerprint: string;
  updatedAtMs: number;
  preflightOk?: boolean;
};

export type StudioChatToOgsSessionMap = Map<string, StudioChatToOgsSession>;

export type StudioChatToOgsRequest = {
  message: string;
  sessionId?: string;
  modelRef?: string;
  selectedRoleId?: string;
  selectedFlowKey?: string;
  authoring?: StudioAuthoringDocument;
  systemSource?: string;
  validation?: Record<string, unknown>;
  runtimeContext?: Record<string, unknown>;
  runtimeConfigPath?: string;
  runtimePath?: string;
  lawsPath?: string;
  userProfilePath?: string;
};

export type StudioChatToOgsResponse = {
  mode: Nl2OgsTurnResult["mode"];
  sessionId: string;
  upstreamSessionId?: string;
  messageId?: string;
  summary: string;
  uiSummary: Nl2OgsTurnResult["uiSummary"];
  facts: string[];
  questions: string[];
  assumptions: string[];
  design: Nl2OgsTurnResult["design"];
  validationHints: string[];
  riskLevel?: Nl2OgsTurnResult["riskLevel"];
  safety?: Nl2OgsTurnResult["safety"];
  promptVersion?: string;
  tuningIteration?: number;
  gapReportId?: string | null;
  promptCompliance?: Nl2OgsTurnResult["promptCompliance"];
  authoringAllowed: boolean;
  authoringPatch: StudioChatAuthoringPatch | null;
  previewMermaid: string;
  warnings: string[];
  validation: {
    nl2ogs?: Nl2OgsTurnResult["validation"];
    project?: StudioSystemValidation;
  };
  actions: Array<{
    id: string;
    label: string;
    enabled: boolean;
    reason?: string;
  }>;
  context: {
    selectedRoleId?: string;
    selectedFlowKey?: string;
    referencedRoles: string[];
    unresolvedItems: string[];
  };
  designPreview: SystemDesignDocument | null;
  changeSet: ChangeSet | null;
  proposalId?: string;
  userView?: Record<string, unknown>;
};

type ValidateStudioSystemSource = (args: {
  workdir: string;
  systemPath: string;
  systemSource: string;
}) => Promise<StudioSystemValidation>;

const DEFAULT_STUDIO_CHAT_SESSION_TTL_MS = 30 * 60 * 1000;
const DEFAULT_STUDIO_CHAT_SESSION_MAX_SIZE = 64;

export class StudioChatToOgsDependencyError extends Error {
  constructor(message: string, public readonly details?: Record<string, unknown>) {
    super(message);
    this.name = "StudioChatToOgsDependencyError";
  }
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function normalizeOptionalString(value: unknown): string | undefined {
  return asNonEmptyString(value);
}

function normalizeAuthoring(value: unknown): StudioAuthoringDocument | undefined {
  const record = asRecord(value);
  if (!record) return undefined;
  if (record.version !== 2 || record.ogsContractVersion !== 2) {
    throw new Error("V2_STUDIO_CONTRACT_REQUIRED: Studio authoring must declare ogsContractVersion=2 and version=2.");
  }
  const roles = asRecord(record.roles) ?? {};
  for (const [roleId, value] of Object.entries(roles)) {
    const role = asRecord(value);
    if (!role || role.bindingKind !== "model" || role.profileId !== undefined || role.fallback !== undefined) {
      throw new Error(`V2_STUDIO_LEGACY_BINDING: role "${roleId}" must use a Harness/model binding.`);
    }
  }
  if (!record.roles || !record.flows || !record.layout) {
    throw new Error("V2_STUDIO_CONTRACT_REQUIRED: Studio authoring roles, flows, and layout are required.");
  }
  return record as StudioAuthoringDocument;
}

function resolveOptionalPathWithinWorkdir(
  workdir: string,
  inputPath: string | undefined,
  label: string
): string | undefined {
  if (!inputPath) {
    return undefined;
  }
  const resolvedWorkdir = resolve(workdir);
  const resolvedPath = resolve(workdir, inputPath);
  if (
    resolvedPath !== resolvedWorkdir &&
    !resolvedPath.startsWith(`${resolvedWorkdir}/`) &&
    !resolvedPath.startsWith(`${resolvedWorkdir}\\`)
  ) {
    throw new Error(`${label} must stay within the current workdir.`);
  }
  return resolvedPath;
}

export function parseStudioChatToOgsRequest(body: Record<string, unknown>): StudioChatToOgsRequest {
  const message = normalizeOptionalString(body.message);
  if (!message) {
    throw new Error("CHAT_MESSAGE_REQUIRED");
  }
  return {
    message,
    sessionId: normalizeOptionalString(body.sessionId),
    modelRef: normalizeOptionalString(body.modelRef),
    selectedRoleId: normalizeOptionalString(body.selectedRoleId),
    selectedFlowKey: normalizeOptionalString(body.selectedFlowKey),
    authoring: normalizeAuthoring(body.authoring),
    systemSource: asString(body.systemSource),
    validation: asRecord(body.validation),
    runtimeContext: asRecord(body.runtimeContext),
    runtimeConfigPath: normalizeOptionalString(body.runtimeConfigPath ?? body.runtimePath),
    runtimePath: normalizeOptionalString(body.runtimePath),
    lawsPath: normalizeOptionalString(body.lawsPath),
    userProfilePath: normalizeOptionalString(body.userProfilePath)
  };
}

export async function pruneStudioChatToOgsSessions(args: {
  sessions: StudioChatToOgsSessionMap;
  ttlMs?: number;
  maxSize?: number;
  nowMs?: number;
}): Promise<void> {
  const ttlMs = args.ttlMs ?? DEFAULT_STUDIO_CHAT_SESSION_TTL_MS;
  const maxSize = args.maxSize ?? DEFAULT_STUDIO_CHAT_SESSION_MAX_SIZE;
  const nowMs = args.nowMs ?? Date.now();
  for (const [sessionId, session] of args.sessions.entries()) {
    if (nowMs - session.updatedAtMs > ttlMs) {
      await session.conversation.close();
      args.sessions.delete(sessionId);
    }
  }
  while (args.sessions.size > maxSize) {
    const oldestSessionId = args.sessions.keys().next().value;
    if (!oldestSessionId) {
      break;
    }
    await args.sessions.get(oldestSessionId)?.conversation.close();
    args.sessions.delete(oldestSessionId);
  }
}

function createLocalSessionId(): string {
  return `studio-chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function studioChatContextFingerprint(context: Nl2OgsContext): string {
  const projection = {
    designDigest: context.designContext?.digest ?? null,
    designRevision: context.designContext?.revision ?? null,
    roleCatalog: context.roleCatalog,
    modelCatalog: context.modelCatalog,
    modelSelection: context.modelSelection ?? null,
    defaultModelRef: context.defaultModelRef ?? null,
    defaultModelVariant: context.defaultModelVariant ?? null,
    defaultTimeoutMs: context.defaultTimeoutMs ?? null,
    defaultMaxOutputBytes: context.defaultMaxOutputBytes ?? null,
    lawIds: context.lawIds,
    supportedDictionary: context.supportedDictionary
  };
  return createHash("sha256").update(JSON.stringify(projection)).digest("hex");
}

export function studioChatSessionMatchesContext(
  session: Pick<StudioChatToOgsSession, "contextFingerprint" | "conversation">,
  context: Nl2OgsContext,
  requestedModelRef?: string
): boolean {
  const expectedModelRef = requestedModelRef ?? context.defaultModelRef;
  return session.contextFingerprint === studioChatContextFingerprint(context) &&
    (!expectedModelRef || session.conversation.modelRef === expectedModelRef);
}

function summarizeNl2OgsDependencyError(error: unknown): string {
  const message = error instanceof Error && error.message.trim() ? error.message.trim() : String(error);
  if (/Invalid NL2OGS response|expected object|JSON\.parse/i.test(message)) {
    return "The generated team draft was incomplete. Regenerate it or add the missing detail, then try again.";
  }
  if (/OPENAI_API_KEY|api key|unauthorized|authentication|invalid_api_key|401/i.test(message)) {
    return "Studio Chat to OGS cannot reach the configured OpenAI provider. Check OPENAI_API_KEY or the OpenCode provider apiKey configuration, then retry.";
  }
  if (/timeout|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|network|fetch failed|socket hang up|ECONNRESET/i.test(message)) {
    return "Studio Chat to OGS cannot reach OpenCode or the model provider. Check opencode serve, provider network access, and model binding, then retry.";
  }
  if (/ProviderModelNotFound|does not expose model|provider\/model|model/i.test(message)) {
    return `Studio Chat to OGS model binding is not usable: ${message}`;
  }
  return `Studio Chat to OGS preflight failed: ${message}`;
}

function toNl2OgsDependencyError(error: unknown): StudioChatToOgsDependencyError {
  return new StudioChatToOgsDependencyError(summarizeNl2OgsDependencyError(error), {
    cause: error instanceof Error ? error.message : String(error)
  });
}

function diagnosticsToMessages(validation: Record<string, unknown> | undefined, severity: string): string[] {
  const diagnostics = Array.isArray(validation?.diagnostics) ? validation.diagnostics : [];
  return diagnostics
    .map((item) => asRecord(item))
    .filter((item): item is JsonRecord => Boolean(item))
    .filter((item) => item.severity === severity)
    .map((item) => asString(item.message) ?? asString(item.code) ?? "")
    .filter(Boolean);
}

function buildContextualMessage(request: StudioChatToOgsRequest): string {
  const contextLines = [
    request.selectedRoleId ? `Selected role: ${request.selectedRoleId}` : "",
    request.selectedFlowKey ? `Selected flow: ${request.selectedFlowKey}` : ""
  ].filter(Boolean);
  const runtimeContext = request.runtimeContext && Object.keys(request.runtimeContext).length
    ? `\nRuntime result context:\n${JSON.stringify(request.runtimeContext).slice(0, 8000)}`
    : "";
  if (contextLines.length === 0) {
    return request.message + runtimeContext;
  }
  return `${request.message}\n\nStudio Bridge context:\n${contextLines.join("\n")}${runtimeContext}`;
}

function buildDraftMermaid(request: StudioChatToOgsRequest): string | undefined {
  if (request.authoring) {
    return serializeAuthoringToMermaid(request.authoring);
  }
  return request.systemSource?.trim() ? request.systemSource : undefined;
}

function buildUserAuthoringView(args: {
  turn: Nl2OgsTurnResult;
  authoring?: StudioAuthoringDocument;
  changes: Array<Record<string, unknown>>;
  proposalId?: string;
  expiresAt?: string;
}): Record<string, unknown> {
  const roles = Object.values(args.authoring?.roles ?? {}).map((role) => ({
    title: role.title && role.title !== role.roleId ? role.title : "责任角色",
    reviewRequired: Boolean(role.review?.mode)
  }));
  const flows = Object.values(args.authoring?.flows ?? {}).map((flow) => ({
    from: args.authoring?.roles?.[flow.fromRoleId]?.title && args.authoring.roles[flow.fromRoleId].title !== flow.fromRoleId
      ? args.authoring.roles[flow.fromRoleId].title
      : "上游角色",
    to: args.authoring?.roles?.[flow.toRoleId]?.title && args.authoring.roles[flow.toRoleId].title !== flow.toRoleId
      ? args.authoring.roles[flow.toRoleId].title
      : "下游角色",
    description: flow.label || flow.eventType
  }));
  const intentOptions = [
    {
      group: "资料来源",
      recommended: "项目资料",
      alternatives: ["用户上传文件", "联网搜索"],
      needsConfirmation: false,
      impact: "影响资料读取范围"
    },
    {
      group: "交付物",
      recommended: "文档和摘要",
      alternatives: ["管理层简报", "文档和数据表"],
      needsConfirmation: true,
      impact: "影响最终输出"
    },
    {
      group: "权限与副作用",
      recommended: "只读项目资料",
      alternatives: ["允许命令", "允许联网", "允许发布"],
      needsConfirmation: true,
      impact: "可能改变权限或产生外部副作用"
    },
    {
      group: "人工审核",
      recommended: "最终交付前人工确认",
      alternatives: ["每个阶段人工确认", "不需要人工确认"],
      needsConfirmation: true,
      impact: "影响人工审核节点"
    }
  ];
  return {
    goal: args.turn.uiSummary?.goal || args.turn.summary,
    intentOptions,
    roles,
    flows,
    outputs: args.turn.design && Array.isArray((args.turn.design as Record<string, unknown>).outputs)
      ? (args.turn.design as Record<string, unknown>).outputs
      : [],
    permissionsSummary: args.turn.uiSummary?.permissions || [],
    reviewPoints: args.turn.uiSummary?.reviewPoints || [],
    changes: args.changes,
    riskLabel: args.turn.riskLevel || "low",
    nextActions: args.turn.uiSummary?.nextActions || [],
    ...(args.proposalId ? { proposalId: args.proposalId } : {}),
    ...(args.expiresAt ? { expiresAt: args.expiresAt } : {})
  };
}

function roleTitle(authoring: StudioAuthoringDocument, roleId: string): string {
  const role = authoring.roles?.[roleId];
  return role?.title && role.title !== roleId ? role.title : "责任角色";
}

function businessDiffFromChangeSet(changeSet: ChangeSet, authoring: StudioAuthoringDocument): Record<string, unknown> {
  const added: Array<Record<string, unknown>> = [];
  const removed: Array<Record<string, unknown>> = [];
  const changed: Array<Record<string, unknown>> = [];
  const impact: string[] = [];
  for (const operation of changeSet.operations) {
    switch (operation.type) {
      case "addSeat":
        added.push({ kind: "role", label: "团队角色", summary: `增加角色：${operation.seat.title || "责任角色"}` });
        break;
      case "deleteSeat":
        removed.push({ kind: "role", label: "团队角色", summary: `移除角色：${roleTitle(authoring, operation.seatId)}` });
        break;
      case "addTransition":
        added.push({ kind: "flow", label: "团队关系", summary: `增加关系：${roleTitle(authoring, operation.transition.fromSeatId)} → ${roleTitle(authoring, operation.transition.toSeatId)}` });
        break;
      case "deleteTransition":
        removed.push({ kind: "flow", label: "团队关系", summary: "移除一条团队交接关系" });
        break;
      case "setReviewPolicy":
        changed.push({ kind: "review", label: "人工审核", summary: "调整人工审核要求" });
        impact.push("影响人工审核节点");
        break;
      case "setPolicies":
      case "bindHarness":
      case "setBindings":
        changed.push({ kind: "permission", label: "权限与执行能力", summary: "调整团队执行权限或能力" });
        impact.push("需要重新检查权限和风险");
        break;
      case "setIntent":
        changed.push({ kind: "intent", label: "目标与交付物", summary: "调整团队目标或交付物" });
        impact.push("影响最终交付");
        break;
      default:
        changed.push({ kind: "design", label: "团队设计", summary: "调整团队设计" });
    }
  }
  return { added, removed, changed, impact: [...new Set(impact)] };
}

function logStudioChatProposalWarning(error: unknown): void {
  if (process.env.OGSYSTEM_NL2OGS_DEBUG === "1") {
    console.warn("NL2OGS proposal persistence warning", error instanceof Error ? error.message : String(error));
  }
}

function flowDisplayKey(flow: { fromRoleId: string; eventType: string; toRoleId: string }): string {
  return `${flow.fromRoleId}:${flow.eventType}:${flow.toRoleId}`;
}

function preserveAuthoringDisplayNames(args: {
  imported: StudioAuthoringDocument;
  previous?: StudioAuthoringDocument;
}): StudioAuthoringDocument {
  if (!args.previous) {
    return args.imported;
  }
  const previousRoleTitleById = new Map(
    Object.values(args.previous.roles ?? {})
      .filter((role) => typeof role.title === "string" && role.title.trim())
      .map((role) => [role.roleId, role.title])
  );
  const previousFlowLabelByKey = new Map(
    Object.values(args.previous.flows ?? {})
      .filter((flow) => typeof flow.label === "string" && flow.label.trim())
      .map((flow) => [flowDisplayKey(flow), flow.label])
  );
  for (const role of Object.values(args.imported.roles ?? {})) {
    const title = previousRoleTitleById.get(role.roleId);
    if (title) {
      role.title = title;
    }
  }
  for (const flow of Object.values(args.imported.flows ?? {})) {
    const label = previousFlowLabelByKey.get(flowDisplayKey(flow));
    if (label) {
      flow.label = label;
    }
  }
  return args.imported;
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function roleCommandShape(role: StudioAuthoringRole): Record<string, unknown> {
  return {
    roleId: role.roleId,
    title: role.title,
    bindingKind: role.bindingKind,
    modelRef: role.modelRef
  };
}

function rolePassiveShape(role: StudioAuthoringRole): Record<string, unknown> {
  return {
    routingMode: role.routingMode,
    routeOrder: role.routeOrder ?? [],
    joinMode: role.joinMode,
    joinMin: role.joinMin,
    loopMax: role.loopMax,
    review: role.review,
    contextMap: role.contextMap ?? {}
  };
}

function roleCanBeAddedByCommand(role: StudioAuthoringRole): boolean {
  return !role.routingMode &&
    !(role.routeOrder?.length) &&
    !role.joinMode &&
    role.joinMin == null &&
    !role.loopMax &&
    !role.review &&
    !(role.contextMap && Object.keys(role.contextMap).length);
}

function flowSemanticKey(flow: Pick<StudioAuthoringFlow, "fromRoleId" | "eventType" | "toRoleId">): string {
  return `${flow.fromRoleId}\u0000${flow.eventType}\u0000${flow.toRoleId}`;
}

function flowParticipatesInJoin(authoring: StudioAuthoringDocument, flow: StudioAuthoringFlow): boolean {
  return flow.toRoleId !== STUDIO_SYSTEM_END_ROLE_ID &&
    Boolean(authoring.roles[flow.toRoleId]?.joinSources?.includes(flow.fromRoleId));
}

function flowCommandShape(authoring: StudioAuthoringDocument, flow: StudioAuthoringFlow): Record<string, unknown> {
  return {
    fromRoleId: flow.fromRoleId,
    toRoleId: flow.toRoleId,
    eventType: flow.eventType,
    label: flow.label,
    runtimeOnlyErrorFlow: Boolean(flow.runtimeOnlyErrorFlow),
    participatesInJoin: flowParticipatesInJoin(authoring, flow)
  };
}

function commandTargetRoleId(roleId: string): string {
  return normalizeStudioGraphTargetRoleId(roleId);
}

function roleExistsOrIsBoundary(roleIds: Set<string>, roleId: string): boolean {
  return roleId === STUDIO_SYSTEM_END_ROLE_ID || roleIds.has(roleId);
}

function comparableAuthoringShape(authoring: StudioAuthoringDocument): Record<string, unknown> {
  const roles = Object.keys(authoring.roles ?? {})
    .sort()
    .map((roleId) => {
      const role = authoring.roles[roleId];
      return {
        roleId,
        command: roleCommandShape(role),
        passive: rolePassiveShape(role),
        joinSources: (role.joinSources ?? []).slice().sort()
      };
    });
  const flows = Object.values(authoring.flows ?? {})
    .slice()
    .sort((left, right) => flowSemanticKey(left).localeCompare(flowSemanticKey(right)))
    .map((flow) => flowCommandShape(authoring, flow));
  return {
    version: authoring.version,
    project: authoring.project,
    system: authoring.system,
    roles,
    flows
  };
}

function diffAuthoringToCommands(
  previous: StudioAuthoringDocument,
  next: StudioAuthoringDocument
): StudioAuthoringCommand[] | null {
  if (!sameJson(
    { version: previous.version, project: previous.project, system: previous.system },
    { version: next.version, project: next.project, system: next.system }
  )) {
    return null;
  }

  const commands: StudioAuthoringCommand[] = [];
  const previousRoleIds = new Set(Object.keys(previous.roles ?? {}));
  const nextRoleIds = new Set(Object.keys(next.roles ?? {}));

  for (const roleId of [...nextRoleIds].filter((id) => previousRoleIds.has(id)).sort()) {
    const previousRole = previous.roles[roleId];
    const nextRole = next.roles[roleId];
    if (!sameJson(rolePassiveShape(previousRole), rolePassiveShape(nextRole))) {
      return null;
    }
    if (!sameJson(roleCommandShape(previousRole), roleCommandShape(nextRole))) {
      commands.push({
        type: "update-role",
        originalRoleId: roleId,
        roleId: nextRole.roleId,
        title: nextRole.title,
        bindingKind: nextRole.bindingKind,
        modelRef: nextRole.modelRef
      });
    }
  }

  for (const roleId of [...previousRoleIds].filter((id) => !nextRoleIds.has(id)).sort()) {
    commands.push({ type: "delete-role", roleId });
  }

  for (const roleId of [...nextRoleIds].filter((id) => !previousRoleIds.has(id)).sort()) {
    const role = next.roles[roleId];
    if (!roleCanBeAddedByCommand(role)) {
      return null;
    }
    commands.push({
      type: "add-role",
      roleId,
      title: role.title,
      bindingKind: role.bindingKind,
      modelRef: role.modelRef,
      x: next.layout.nodes?.[roleId]?.x,
      y: next.layout.nodes?.[roleId]?.y
    });
  }

  const previousFlows = new Map(
    Object.values(previous.flows ?? {}).map((flow) => [flowSemanticKey(flow), flow] as const)
  );
  const nextFlows = new Map(
    Object.values(next.flows ?? {}).map((flow) => [flowSemanticKey(flow), flow] as const)
  );
  if (previousFlows.size !== Object.keys(previous.flows ?? {}).length ||
      nextFlows.size !== Object.keys(next.flows ?? {}).length) {
    return null;
  }

  for (const [key, previousFlow] of previousFlows.entries()) {
    if (!nextFlows.has(key)) {
      const touchesDeletedRole =
        !roleExistsOrIsBoundary(nextRoleIds, previousFlow.fromRoleId) ||
        !roleExistsOrIsBoundary(nextRoleIds, previousFlow.toRoleId);
      if (!touchesDeletedRole) {
        commands.push({
          type: "delete-edge",
          flowId: previousFlow.flowId,
          sourceRoleId: previousFlow.fromRoleId,
          targetRoleId: commandTargetRoleId(previousFlow.toRoleId),
          eventType: previousFlow.eventType
        });
      }
      continue;
    }
    const nextFlow = nextFlows.get(key) as StudioAuthoringFlow;
    if (!sameJson(flowCommandShape(previous, previousFlow), flowCommandShape(next, nextFlow))) {
      commands.push({
        type: "update-edge",
        flowId: previousFlow.flowId,
        originalSourceRoleId: previousFlow.fromRoleId,
        originalTargetRoleId: commandTargetRoleId(previousFlow.toRoleId),
        originalEventType: previousFlow.eventType,
        sourceRoleId: nextFlow.fromRoleId,
        targetRoleId: commandTargetRoleId(nextFlow.toRoleId),
        eventType: nextFlow.eventType,
        label: nextFlow.label,
        runtimeOnlyErrorFlow: Boolean(nextFlow.runtimeOnlyErrorFlow),
        participatesInJoin: flowParticipatesInJoin(next, nextFlow)
      });
    }
  }

  for (const [key, nextFlow] of nextFlows.entries()) {
    if (!previousFlows.has(key)) {
      commands.push({
        type: "add-edge",
        sourceRoleId: nextFlow.fromRoleId,
        targetRoleId: commandTargetRoleId(nextFlow.toRoleId),
        eventType: nextFlow.eventType,
        label: nextFlow.label,
        runtimeOnlyErrorFlow: Boolean(nextFlow.runtimeOnlyErrorFlow),
        participatesInJoin: flowParticipatesInJoin(next, nextFlow)
      });
    }
  }

  if (commands.length > 20) {
    return null;
  }

  const verification = applyStudioAuthoringCommand({
    authoring: previous,
    command: { type: "batch", commands }
  });
  if (verification.blockedCode) {
    return null;
  }
  if (!sameJson(comparableAuthoringShape(verification.authoring), comparableAuthoringShape(next))) {
    return null;
  }

  return commands;
}

function buildActions(args: {
  mode: StudioChatToOgsResponse["mode"];
  previewMermaid: string;
  authoringPatch: StudioChatToOgsResponse["authoringPatch"];
  authoringAllowed: boolean;
  projectValidation?: StudioSystemValidation;
}): StudioChatToOgsResponse["actions"] {
  const hasPreview = Boolean(args.previewMermaid.trim());
  const projectOk = args.projectValidation?.ok === true;
  return [
    {
      id: "answer-questions",
      label: "Answer questions",
        enabled: args.mode === "clarify" && !hasPreview
    },
    {
      id: "preview-graph",
      label: "View team graph",
      enabled: hasPreview
    },
    {
      id: "apply-proposal",
      label: "Apply proposal",
      enabled: args.authoringAllowed && Boolean(args.authoringPatch) && projectOk,
      reason: !args.authoringPatch
        ? "No structured authoring patch is available."
        : !args.authoringAllowed
          ? "The response did not pass the current builder safety and prompt contract."
          : projectOk
          ? undefined
          : "Project validation must pass before applying the patch."
    },
    {
      id: "refine",
      label: "Refine in chat",
      enabled: true
    }
  ];
}

async function getOrCreateSession(args: {
  workdir: string;
  request: StudioChatToOgsRequest;
  sessions: StudioChatToOgsSessionMap;
}): Promise<{ sessionId: string; session: StudioChatToOgsSession }> {
  await pruneStudioChatToOgsSessions({ sessions: args.sessions });
  const currentContext = await loadNl2OgsContext({
    workdir: args.workdir,
    runtimeConfigPath: args.request.runtimeConfigPath,
    lawsPath: args.request.lawsPath
  });
  const currentFingerprint = studioChatContextFingerprint(currentContext);
  const existingSessionId = args.request.sessionId;
  const existing = existingSessionId ? args.sessions.get(existingSessionId) : undefined;
  if (existing && existing.workdir === args.workdir) {
    if (studioChatSessionMatchesContext(existing, currentContext, args.request.modelRef)) {
      existing.updatedAtMs = Date.now();
      return { sessionId: existingSessionId as string, session: existing };
    }
    await existing.conversation.close();
    args.sessions.delete(existingSessionId as string);
  }

  const conversation = await createNl2OgsConversation({
    workdir: args.workdir,
    modelRef: args.request.modelRef,
    runtimeConfigPath: args.request.runtimeConfigPath,
    lawsPath: args.request.lawsPath,
    context: currentContext
  });
  const sessionId = createLocalSessionId();
  const session: StudioChatToOgsSession = {
    workdir: args.workdir,
    conversation,
    contextFingerprint: currentFingerprint,
    updatedAtMs: Date.now()
  };
  args.sessions.set(sessionId, session);
  await pruneStudioChatToOgsSessions({ sessions: args.sessions });
  return { sessionId, session };
}

export async function runStudioChatToOgsTurn(args: {
  workdir: string;
  request: StudioChatToOgsRequest;
  sessions: StudioChatToOgsSessionMap;
  validateSystemSource: ValidateStudioSystemSource;
}): Promise<StudioChatToOgsResponse> {
  const runtimeConfigPath = resolveOptionalPathWithinWorkdir(
    args.workdir,
    args.request.runtimeConfigPath,
    "runtimeConfigPath"
  );
  const lawsPath = resolveOptionalPathWithinWorkdir(args.workdir, args.request.lawsPath, "lawsPath");
  const userProfilePath = resolveOptionalPathWithinWorkdir(
    args.workdir,
    args.request.userProfilePath,
    "userProfilePath"
  );
  const { sessionId, session } = await getOrCreateSession({
    workdir: args.workdir,
    request: {
      ...args.request,
      runtimeConfigPath,
      lawsPath
    },
    sessions: args.sessions
  });
  if (!session.preflightOk) {
    try {
      await runNl2OgsPreflight({ conversation: session.conversation });
      session.preflightOk = true;
      session.updatedAtMs = Date.now();
    } catch (error) {
      await session.conversation.close();
      args.sessions.delete(sessionId);
      throw toNl2OgsDependencyError(error);
    }
  }
  const draftMermaid = buildDraftMermaid(args.request);
  const validationErrors = [
    ...diagnosticsToMessages(args.request.validation, "error")
  ];
  const validationWarnings = [
    ...diagnosticsToMessages(args.request.validation, "warning")
  ];

  let turn: Nl2OgsTurnResult;
  try {
    turn = await runNl2OgsTurn({
      conversation: session.conversation,
      input: {
        message: buildContextualMessage(args.request),
        draftMermaid,
        validationErrors,
        validationWarnings
      },
      lawsPath,
      userProfilePath
    });
  } catch (error) {
    throw toNl2OgsDependencyError(error);
  }
  session.updatedAtMs = Date.now();

  const previewMermaid = turn.safety?.blocked ? "" : turn.mermaid;
  let projectValidation: StudioSystemValidation | undefined;
  let authoringPatch: StudioChatToOgsResponse["authoringPatch"] = null;
  let designPreview: SystemDesignDocument | null = null;
  let changeSet: ChangeSet | null = null;
  let proposalId: string | undefined;
  let userView: Record<string, unknown> | undefined;
  const warnings = [...turn.unresolvedItems];

  const authoringAllowed = turn.authoringAllowed === true && turn.safety?.blocked !== true;
  if (previewMermaid.trim() && authoringAllowed) {
    const systemPath = resolve(args.workdir, "system.mmd");
    projectValidation = await args.validateSystemSource({
      workdir: args.workdir,
      systemPath,
      systemSource: previewMermaid
    });
    try {
      const authoring = preserveAuthoringDisplayNames({
        imported: importMermaidToAuthoring({
          workdir: args.workdir,
          systemPath,
          systemSource: previewMermaid
        }),
        previous: args.request.authoring
      });
      const commands = args.request.authoring
        ? diffAuthoringToCommands(args.request.authoring, authoring)
        : null;
      const currentDesign = await loadSystemDesign(args.workdir);
      const baseDigest = currentDesign ? designDigest(currentDesign) : undefined;
      authoringPatch = commands
        ? {
            type: "commands",
            commands,
            authoring,
            source: "nl2ogs",
            ...(baseDigest ? { baseDigest } : {})
          }
        : {
            type: "replace-authoring",
            authoring,
            source: "nl2ogs",
            ...(baseDigest ? { baseDigest } : {})
          };
      if (currentDesign) {
        designPreview = authoringToDesign(authoring, currentDesign);
        changeSet = diffSystemDesign({
          current: currentDesign,
          proposed: designPreview,
          summary: turn.summary,
          assumptions: turn.assumptions.map((text, index) => ({
            id: `nl2ogs-assumption-${index + 1}`,
            text,
            affects: ["generated design"]
          }))
        });
        const businessDiff = businessDiffFromChangeSet(changeSet, authoring);
        const workingView = buildUserAuthoringView({
          turn,
          authoring,
          changes: [
            ...((businessDiff.added as Array<Record<string, unknown>> | undefined) ?? []),
            ...((businessDiff.removed as Array<Record<string, unknown>> | undefined) ?? []),
            ...((businessDiff.changed as Array<Record<string, unknown>> | undefined) ?? [])
          ]
        });
        try {
          await writeProposalWorkingState(args.workdir, {
            sessionId,
            mode: turn.mode,
            message: args.request.message,
            goal: turn.uiSummary?.goal || turn.summary,
            updatedAt: new Date().toISOString(),
            candidate: { ...designPreview, revision: currentDesign.revision + 1 },
            userView: workingView,
            businessDiff,
            validation: projectValidation
          });
        } catch (error) {
          warnings.push("中间候选无法保存到工作区，请稍后重试。");
          logStudioChatProposalWarning(error);
        }
        if (projectValidation?.ok === true && changeSet) {
          const proposalCandidate = {
            ...designPreview,
            revision: currentDesign.revision + 1
          };
          const validationInputDigest = proposalFingerprint({
            baseDigest,
            projectValidation
          });
          const permissionFingerprint = await proposalPermissionFingerprint(args.workdir);
          const modelCapabilityFingerprint = await proposalModelCapabilityFingerprint(args.workdir);
          try {
            const created = await createProposal({
              workdir: args.workdir,
              workspaceId: defaultProposalWorkspaceId(args.workdir),
              targetDraftId: DEFAULT_PROPOSAL_DRAFT_ID,
              sessionId,
              baseRevision: currentDesign.revision,
              baseDigest: baseDigest as string,
              validationInputDigest,
              permissionFingerprint,
              promptVersion: turn.promptVersion || NL2OGS_PROMPT_VERSION,
              candidate: proposalCandidate,
              userView: workingView,
              businessDiff,
              validation: projectValidation,
              changeSource: "mixed",
              riskLabel: turn.riskLevel || "low",
              modelCapabilityFingerprint
            });
            proposalId = created.manifest.proposalId;
            const businessChanges = [
              ...((businessDiff.added as Array<Record<string, unknown>> | undefined) ?? []),
              ...((businessDiff.removed as Array<Record<string, unknown>> | undefined) ?? []),
              ...((businessDiff.changed as Array<Record<string, unknown>> | undefined) ?? [])
            ];
            userView = buildUserAuthoringView({
              turn,
              authoring,
              changes: businessChanges,
              proposalId,
              expiresAt: created.manifest.expiresAt
            });
          } catch (error) {
            warnings.push("Proposal version could not be persisted; review the preview and try again.");
            logStudioChatProposalWarning(error);
          }
        }
      } else {
        // A first conversation may happen before a canonical design exists. Keep the
        // business preview in file based working state so the next turn can refine it.
        const initialView = buildUserAuthoringView({
          turn,
          authoring,
          changes: []
        });
        try {
          await writeProposalWorkingState(args.workdir, {
            sessionId,
            mode: turn.mode,
            message: args.request.message,
            goal: turn.uiSummary?.goal || turn.summary,
            updatedAt: new Date().toISOString(),
            userView: initialView,
            businessDiff: { added: [], removed: [], changed: [], impact: [] },
            validation: projectValidation
          });
        } catch (error) {
          warnings.push("The initial preview could not be saved to working state; try again.");
          logStudioChatProposalWarning(error);
        }
        userView = initialView;
      }
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : String(error));
    }
  }

  return {
    mode: turn.mode,
    sessionId,
    upstreamSessionId: turn.sessionId,
    messageId: turn.messageId,
    summary: turn.summary,
    uiSummary: turn.uiSummary,
    facts: turn.facts,
    questions: turn.questions,
    assumptions: turn.assumptions,
    design: turn.design,
    validationHints: turn.validationHints,
    riskLevel: turn.riskLevel,
    safety: turn.safety,
    promptVersion: turn.promptVersion,
    tuningIteration: turn.tuningIteration,
    gapReportId: turn.gapReportId,
    promptCompliance: turn.promptCompliance,
    authoringAllowed,
    authoringPatch,
    previewMermaid,
    warnings,
    validation: {
      nl2ogs: turn.validation,
      project: projectValidation
    },
    actions: buildActions({
      mode: turn.mode,
      previewMermaid,
      authoringPatch,
      authoringAllowed,
      projectValidation
    }),
    context: {
      selectedRoleId: args.request.selectedRoleId,
      selectedFlowKey: args.request.selectedFlowKey,
      referencedRoles: asStringArray(turn.referencedRoles),
      unresolvedItems: asStringArray(turn.unresolvedItems)
    },
    designPreview,
    changeSet,
    ...(proposalId ? { proposalId } : {}),
    ...(userView ? { userView } : {})
  };
}
