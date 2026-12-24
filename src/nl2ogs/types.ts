/**
 * @fileoverview Shared NL2OGS domain types and API contracts.
 * File Set: nl2ogs-types
 * Responsibilities:
 * - Define catalog, hinting, turn, validation, and conversation shapes.
 * Boundaries:
 * - Type contracts only; no behavior.
 */
import type { ModelCatalog, ModelSelectionConfig, SystemDefinition } from "../runtime/types.js";

export type Nl2OgsRoleSummary = {
  roleId: string;
  name: string;
  description: string;
  tags: string[];
  preferredModelTags: string[];
  outputEvents: string[];
};

export type Nl2OgsModelSummary = {
  modelRef: string;
  provider: string;
  model: string;
  name?: string;
  status?: string;
  reasoningEffort?: string;
  variants: string[];
  tags: string[];
};

export type Nl2OgsSemanticHint = {
  kind:
    | "role_lookup"
    | "model_lookup"
    | "routing_mode"
    | "join_mode"
    | "loop_hint"
    | "binding_policy"
    | "entry_hint"
    | "terminal_hint"
    | "review_policy"
    | "error_policy"
    | "context_projection";
  label: string;
  detail: string;
};

export type Nl2OgsCatalogSearchResult<T> = {
  item: T;
  score: number;
  reason: string;
};

export type Nl2OgsSupportedDictionary = {
  flowcharts: string[];
  boundaryTokens: string[];
  exactMetadataKeys: string[];
  metadataPrefixes: string[];
  roleModes: string[];
  joinModes: string[];
  mentionPrefix: string;
  nodeTokenPattern: string;
  edgePattern: string;
};

export type Nl2OgsRoleMention = {
  mention: string;
  roleId: string;
  exists: boolean;
};

/**
 * Runtime-loaded NL2OGS context assembled from local role/model/law catalogs.
 */
export type Nl2OgsContext = {
  workdir: string;
  roleRootDir: string;
  templateRoleRootDir?: string;
  roleCatalog: Nl2OgsRoleSummary[];
  modelCatalog: Nl2OgsModelSummary[];
  rawModelCatalog?: ModelCatalog;
  modelSelection?: ModelSelectionConfig;
  defaultModelRef?: string;
  defaultModelVariant?: string;
  defaultTimeoutMs?: number;
  defaultMaxOutputBytes?: number;
  lawIds: string[];
  designContext?: {
    canonicalPath: "system.design.json";
    schemaVersion: 1;
    revision: number;
    digest: string;
    systemId: string;
    systemVersion: string;
    entryRoleIds: string[];
    seatIds: string[];
    transitions: Array<{ fromSeatId: string; toSeatId: string; eventType: string }>;
    stateRef?: string;
    hardConstraints: string[];
  };
  supportedDictionary: Nl2OgsSupportedDictionary;
};

export type Nl2OgsValidationResult = {
  status: "ok" | "failed";
  system?: Pick<SystemDefinition, "systemId" | "systemVersion" | "entryRoleIds" | "roleIds"> & {
    lawRef: string;
  };
  errors: string[];
  warnings: string[];
  txtGraph?: string;
};

export type Nl2OgsTurnMode = "clarify" | "draft" | "patch" | "review";

export type Nl2OgsUiSummary = {
  goal: string;
  roles: string[];
  flows: string[];
  permissions: string[];
  reviewPoints: string[];
  changes: string[];
  nextActions: string[];
};

export type Nl2OgsSafety = {
  blocked: boolean;
  reasons: string[];
};

export type Nl2OgsAuthoringPatch = {
  baseDigest?: string;
  operations?: unknown[];
  [key: string]: unknown;
};

export type Nl2OgsPromptCompliance = {
  ok: boolean;
  missing: string[];
};

export type Nl2OgsModelResponse = {
  schemaVersion?: "ogs.team-builder.v2";
  mode: Nl2OgsTurnMode;
  summary: string;
  uiSummary?: Nl2OgsUiSummary;
  facts: string[];
  questions: string[];
  assumptions: string[];
  referencedRoles: string[];
  unresolvedItems: string[];
  mermaid: string;
  design?: Record<string, unknown> | null;
  authoringPatch?: Nl2OgsAuthoringPatch | null;
  riskLevel?: "low" | "medium" | "high";
  validationHints: string[];
  safety?: Nl2OgsSafety;
  promptVersion?: string;
  tuningIteration?: number;
  gapReportId?: string | null;
  promptCompliance?: Nl2OgsPromptCompliance;
};

/**
 * One NL2OGS turn output enriched with session and local validation metadata.
 */
export type Nl2OgsTurnResult = Nl2OgsModelResponse & {
  authoringAllowed?: boolean;
  sessionId?: string;
  messageId?: string;
  txtGraph?: string;
  validation?: Nl2OgsValidationResult;
};

export type Nl2OgsTurnInput = {
  message: string;
  draftMermaid?: string;
  validationErrors?: string[];
  validationWarnings?: string[];
};

/**
 * Long-lived conversation handle. Caller owns lifecycle and must call `close`.
 */
export type Nl2OgsConversation = {
  context: Nl2OgsContext;
  modelRef: string;
  variant?: string;
  timeoutMs: number;
  maxOutputBytes: number;
  workdir: string;
  sessionId?: string;
  close(): Promise<void>;
};
