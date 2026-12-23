/**
 * @fileoverview Project/run lifecycle utilities for `.ogs` workspace management.
 * File Set: runtime-adapter
 * Responsibilities:
 * - Initialize project skeleton and templates.
 * - Index/inspect/stop runs under the configured runs directory.
 * Boundaries:
 * - Does not execute graph runtime transitions.
 */
import { randomUUID } from "node:crypto";
import { normalizeHumanReviewComment } from "./human-review-comment.js";
import type { Dirent } from "node:fs";
import { createReadStream } from "node:fs";
import { appendFile, cp, link, lstat, mkdir, open, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { basename, dirname, resolve } from "node:path";

import {
  DEFAULT_ROLE_REPO,
  resolvePackageRootDir,
  resolveProjectRoleRepoRoot,
  resolveTemplateRoleRepoRoot,
  resolveTemplateRoleRootDir
} from "./bundled-repos.js";
import { validateRuntimeConfig } from "./config.js";
import { readJsonFile, writeJsonFileAtomic } from "./json-file.js";
import { chooseDefaultModelFromCatalog, discoverLocalModelCatalog, type DiscoveryCommandRunner } from "./model-catalog.js";
import { loadSystemFromMermaid, parseSystemFromMermaidSource } from "./parse-mermaid.js";
import { loadRolePackage } from "./role-repo.js";
import { ROLE_EXECUTION_OUTCOME_FILE } from "./run-artifacts.js";
import { filesystemArtifactStore } from "./artifact-store.js";
import { filesystemRunStore } from "./run-store.js";
import { projectTargetConfig } from "./project-target.js";
import { stringifyJson } from "./runtime-support.js";
import type { HumanReviewDecision, HumanReviewDecisionRecord } from "./types.js";
import type { RunSummaryProjection } from "./run-summary-schema.js";
import type { SystemDefinition } from "./types.js";
import type { ControlPlanePrincipal } from "./identity.js";
import { systemDefinitionToDesign, saveSystemDesign, loadSystemDesign } from "../design/index.js";
import { RUNTIME_EVENT_HUMAN_REVIEW_DECISION_REJECTED } from "../business-events.js";
import { getLoopBudgetTargetRoleIds, resolveLoopBudgetTerminateScope } from "./loop-budget.js";
import { loadExecutionBindingsV2, validateV2ContractValue } from "./contract-v2-loader.js";
import { defaultBackendRegistry } from "./model-backend-registry.js";

export const OGS_DIR = ".ogs";
export const OGS_RUNS_DIR = ".ogs/runs";
export const OGS_RUNS_INDEX_FILE = ".ogs/runs-index.json";
const OGS_README_FILE = ".ogs/README.md";
const OGS_PROJECT_FILE = ".ogs/project.json";
const OGS_RUNTIME_FILE = ".ogs/runtime.json";
const OGS_MODEL_CATALOG_FILE = ".ogs/model-catalog.json";
const OGS_EXECUTION_BINDINGS_FILE = ".ogs/execution-bindings.json";
const OGS_LAWS_FILE = ".ogs/laws.json";
const OGS_USER_PROFILE_FILE = ".ogs/user-profile.json";
const DEFAULT_DEBUG_TOOL_SCRIPT_FILE = "scripts/console-print.mjs";
const DEFAULT_DEBUG_PROFILE_ID = "profile.console.print";
const DEFAULT_DEBUG_TOOL_REF = "tool.console.print";
const MINIMAL_HELLO_ROLE_ID = "hello-ogsystem";
const MINIMAL_HELLO_EVENT = "READY";
const MINIMAL_HELLO_PROFILE_ID = "profile.hello.ogsystem";
const MINIMAL_HELLO_TOOL_REF = "tool.hello.ogsystem";
const MINIMAL_HELLO_TOOL_SCRIPT_FILE = "scripts/hello-ogsystem.mjs";
const ROLE_IO_SCAN_BATCH_SIZE = 16;
const HUMAN_REVIEW_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@#-]{0,127}$/;
const HUMAN_REVIEW_RECOVERY_LOCK_STALE_MS = 5_000;

/** Review IDs become evidence filenames and must remain one safe path segment. */
export function assertSafeHumanReviewId(reviewId: string): string {
  if (
    typeof reviewId !== "string" ||
    !HUMAN_REVIEW_ID_PATTERN.test(reviewId) ||
    reviewId.includes("..") ||
    reviewId.includes("/") ||
    reviewId.includes("\\") ||
    reviewId.includes("\0")
  ) {
    throw new Error("RUN_EVIDENCE_PATH_INVALID: Review ID is invalid.");
  }
  return reviewId;
}

export type IndexedRun = {
  runId: string;
  isSimulation: boolean;
  status: string;
  transitionCount: number;
  durationMs?: number;
  wallClockDurationMs?: number;
  executionDurationMs?: number;
  stopReason?: string;
  stopOutcome?: string;
  stopOutcomeStatus?: string;
  lastErrorCode?: string;
  lastRoleId?: string;
  finalRoleIds?: string[];
  pendingReviewCount?: number;
  hasWaitingHumanReview?: boolean;
  latestPendingReviewId?: string;
  updatedAt: string;
  runDir: string;
};

export type RunsIndexFile = {
  version: 1;
  generatedAt: string;
  runs: IndexedRun[];
};

export type ProjectDependencySyncResult = {
  roleIds: string[];
  modelIds: string[];
  importedRoleIds: string[];
  importedModelIds: string[];
};

export class RunRoleIoLookupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RunRoleIoLookupError";
  }
}

export type ProjectTemplateId =
  | "empty"
  | "minimal"
  | "advanced-features"
  | "software-dev"
  | "consultation";

type ProjectModelSeedStrategy = "refresh" | "empty";

type ProjectTemplateSpec = {
  systemMmd: string;
  lawsJson: string;
  exampleSystemMmd?: string;
  syncDependencies: boolean;
  modelSeedStrategy: ProjectModelSeedStrategy;
};

type IndexedRunStateSnapshot = {
  graphState: {
    status: string;
    transitionCount: number;
    finalRoleIds: string[];
    pendingReviewsById?: Record<string, unknown>;
  };
};

const PROJECT_TEMPLATES: Record<ProjectTemplateId, ProjectTemplateSpec> = {
  empty: {
    systemMmd: [
      "flowchart TD",
      "%% system.id=project.starter",
      "%% system.version=2.0.0",
      "%% law.global=law.project.base",
      "",
      "start[开始] -->|START| analyst[Role:demo-analyst]",
      "analyst[Role:demo-analyst] -->|READY| end[结束]",
      ""
    ].join("\n"),
    lawsJson: stringifyJson({
      laws: [
        {
          lawId: "law.project.base",
          constraints: {
            forbiddenToolRefs: [],
            maxTransitions: 8,
            allowNoopWithoutExecutionBinding: false
          }
        }
      ]
    }),
    exampleSystemMmd: [
      "flowchart TD",
      "%% system.id=project.example.minimal",
      "%% system.version=2.0.0",
      "%% law.global=law.project.base",
      "",
      "start[开始] -->|START| analyst[Role:demo-analyst]",
      "analyst[Role:demo-analyst] -->|READY| end[结束]",
      ""
    ].join("\n"),
    syncDependencies: true,
    // Discover the installed Backend/Model pair so even the editable starter has a
    // concrete v2 Harness default. Runtime readiness still fail-closes unverified tools.
    modelSeedStrategy: "refresh"
  },
  minimal: {
    systemMmd: [
      "flowchart TD",
      "%% system.id=template.minimal",
      "%% system.version=2.0.0",
      "%% law.global=law.console.base",
      "",
      `start[开始] -->|START| hello[Role:${MINIMAL_HELLO_ROLE_ID}]`,
      `hello[Role:${MINIMAL_HELLO_ROLE_ID}] -->|${MINIMAL_HELLO_EVENT}| end[结束]`,
      ""
    ].join("\n"),
    lawsJson: stringifyJson({
      laws: [
        {
          lawId: "law.console.base",
          constraints: {
            forbiddenToolRefs: [],
            maxTransitions: 8,
            allowNoopWithoutExecutionBinding: false
          }
        }
      ]
    }),
    syncDependencies: true,
    modelSeedStrategy: "refresh"
  },
  "advanced-features": {
    systemMmd: [
      "flowchart TD",
      "%% system.id=template.advanced.features",
      "%% system.version=2.0.0",
      "%% law.global=law.console.base",
      "%% role.mode.advanced-coordinator=parallel_split",
      "%% loop.max.advanced-coordinator=2",
      "%% route.order.advanced-coordinator=advanced-worker-a,advanced-worker-b",
      "%% join.mode.advanced-reviewer=all_of",
      "%% join.sources.advanced-reviewer=advanced-worker-a,advanced-worker-b",
      "%% context.map.advanced-coordinator.review_comment=global.human_review.current.comment?",
      "%% context.map.advanced-coordinator.review_round=global.human_review.current.round?",
      "%% context.map.advanced-coordinator.previous_output=global.human_review.current.previous_output.content?",
      "%% context.map.advanced-reviewer.worker_a_output=source(advanced-worker-a).content",
      "%% context.map.advanced-reviewer.worker_b_output=source(advanced-worker-b).content",
      "%% context.map.advanced-reviewer.task=global.task",
      "%% review.mode.advanced-reviewer=required",
      "%% review.timeout.advanced-reviewer=86400",
      "%% review.timeout.action.advanced-reviewer=pause",
      "%% review.rework.target.advanced-reviewer=advanced-coordinator",
      "%% review.rework.max.advanced-reviewer=2",
      "%% review.terminate.scope.advanced-reviewer=branch",
      "",
      "start[开始] -->|START| coordinator[Role:advanced-coordinator]",
      "coordinator[Role:advanced-coordinator] -->|READY| workera[Role:advanced-worker-a]",
      "coordinator[Role:advanced-coordinator] -->|READY| workerb[Role:advanced-worker-b]",
      "workera[Role:advanced-worker-a] -->|READY| reviewer[Role:advanced-reviewer]",
      "workerb[Role:advanced-worker-b] -->|READY| reviewer[Role:advanced-reviewer]",
      "reviewer[Role:advanced-reviewer] -->|READY| end[结束]",
      "reviewer[Role:advanced-reviewer] -->|NEEDS_REWORK| coordinator[Role:advanced-coordinator]",
      ""
    ].join("\n"),
    lawsJson: stringifyJson({
      laws: [
        {
          lawId: "law.console.base",
          constraints: {
            forbiddenToolRefs: [],
            maxTransitions: 16,
            allowNoopWithoutExecutionBinding: false
          }
        }
      ]
    }),
    syncDependencies: true,
    modelSeedStrategy: "empty"
  },
  "software-dev": {
    systemMmd: [
      "flowchart TD",
      "%% system.id=template.software-dev",
      "%% system.version=2.0.0",
      "%% law.global=law.software-dev.base",
      "%% role.mode.demo-intake=parallel_split",
      "%% join.mode.test-operator=all_of",
      "%% join.sources.test-operator=test-branch-a,test-branch-b",
      "",
      "start[开始] -->|START| intake[Role:demo-intake]",
      "intake[Role:demo-intake] -->|BRANCH_A| brancha[Role:test-branch-a]",
      "intake[Role:demo-intake] -->|BRANCH_B| branchb[Role:test-branch-b]",
      "brancha[Role:test-branch-a] -->|READY| testop[Role:test-operator]",
      "branchb[Role:test-branch-b] -->|READY| testop[Role:test-operator]",
      "testop[Role:test-operator] -->|READY| end[结束]",
      ""
    ].join("\n"),
    lawsJson: stringifyJson({
      laws: [
        {
          lawId: "law.software-dev.base",
          constraints: {
            forbiddenToolRefs: [],
            maxTransitions: 24,
            allowNoopWithoutExecutionBinding: false
          }
        }
      ]
    }),
    syncDependencies: true,
    modelSeedStrategy: "refresh"
  },
  consultation: {
    systemMmd: [
      "flowchart TD",
      "%% system.id=template.consultation",
      "%% system.version=2.0.0",
      "%% law.global=law.consultation.base",
      "",
      "start[开始] -->|START| intake[Role:demo-intake]",
      "intake[Role:demo-intake] -->|READY| dispatch[Role:diagnosis-dispatch]",
      "dispatch[Role:diagnosis-dispatch] -->|READY| chief[Role:diagnosis-chief-review]",
      "chief[Role:diagnosis-chief-review] -->|READY| end[结束]",
      ""
    ].join("\n"),
    lawsJson: stringifyJson({
      laws: [
        {
          lawId: "law.consultation.base",
          constraints: {
            forbiddenToolRefs: [],
            maxTransitions: 12,
            allowNoopWithoutExecutionBinding: false
          }
        }
      ]
    }),
    syncDependencies: true,
    modelSeedStrategy: "refresh"
  }
};

function createDefaultRuntimeConfig(): Record<string, unknown> {
  return {
    configVersion: "2",
    executor: "opencode",
    roleRepo: DEFAULT_ROLE_REPO,
    runsDir: OGS_RUNS_DIR,
    workspace: {
      rolesDir: "roles",
      privateDirName: "private",
      workspaceIsolation: "role"
    },
    redaction: {
      enabled: true
    },
    tools: {
      environmentPolicy: "inherit",
      envAllowlist: []
    },
    execution: {
      maxInFlight: 1
    },
    opencode: {
      baseArgs: ["run"]
    }
  };
}

function createDefaultUserProfile(): Record<string, unknown> {
  return {
    userProfileId: "default.zh.concise",
    language: "zh-CN",
    style: "concise",
    riskPreference: "medium",
    outputLength: "short",
    domainBackground: ["software-architecture"]
  };
}

function createDefaultProfilesConfig(): Array<Record<string, unknown>> {
  return [
    {
      profileId: DEFAULT_DEBUG_PROFILE_ID,
      toolRef: DEFAULT_DEBUG_TOOL_REF,
      timeoutMs: 30000,
      maxOutputBytes: 65536
    }
  ];
}

function createDefaultToolsConfig(): Record<string, unknown> {
  return {
    tools: [
      {
        toolRef: DEFAULT_DEBUG_TOOL_REF,
        runner: "local_shell",
        command: "node",
        argsTemplate: [DEFAULT_DEBUG_TOOL_SCRIPT_FILE],
        stdinMode: "text"
      }
    ]
  };
}

function createDefaultConsolePrintToolScript(): string {
  return [
    '#!/usr/bin/env node',
    'import { env, stderr, stdin, stdout } from "node:process";',
    "",
    "async function readPrompt() {",
    "  const chunks = [];",
    '  for await (const chunk of stdin) chunks.push(Buffer.from(chunk));',
    '  return Buffer.concat(chunks).toString("utf8").trim();',
    "}",
    "",
    "function allowedEvents() {",
    '  return String(env.OGSYSTEM_ALLOWED_EVENTS || "")',
    '    .split(",")',
    "    .map((value) => value.trim())",
    "    .filter(Boolean);",
    "}",
    "",
    "function chooseEvent(events) {",
    '  const explicit = (process.argv[2] || env.OGSYSTEM_DEBUG_EVENT || "").trim();',
    "  if (explicit && (!events.length || events.includes(explicit))) return explicit;",
    '  return events[0] || explicit || "READY";',
    "}",
    "",
    "const prompt = await readPrompt();",
    "const events = allowedEvents();",
    "const event = chooseEvent(events);",
    'const roleId = env.OGSYSTEM_ROLE_ID || "unknown-role";',
    `const profileId = env.OGSYSTEM_PROFILE_ID || "${DEFAULT_DEBUG_PROFILE_ID}";`,
    `const toolRef = env.OGSYSTEM_TOOL_REF || "${DEFAULT_DEBUG_TOOL_REF}";`,
    'const content = prompt || `[console-print] ${roleId}`;',
    'stderr.write(`[console-print] role=${roleId} event=${event}\\n`);',
    "if (prompt) stderr.write(`${prompt}\\n`);",
    "stdout.write(JSON.stringify({",
    "  event,",
    "  content,",
    "  data: { roleId, profileId, toolRef, allowedEvents: events }",
    "}));",
    ""
  ].join("\n");
}

function createMinimalHelloToolScript(): string {
  return [
    '#!/usr/bin/env node',
    'import { env, stdout } from "node:process";',
    "",
    "const allowedEvents = String(env.OGSYSTEM_ALLOWED_EVENTS || \"\")",
    "  .split(\",\")",
    "  .map((value) => value.trim())",
    "  .filter(Boolean);",
    `const event = allowedEvents[0] || "${MINIMAL_HELLO_EVENT}";`,
    'stdout.write(JSON.stringify({ event, content: "Hello OGSystem world" }));',
    ""
  ].join("\n");
}

function createDefaultOgsReadme(): string {
  return [
    "# .ogs control plane",
    "",
    "These files are the local runtime control plane for the project.",
    "Keep JSON files as valid JSON with no comments or extra fields unless the schema already allows them.",
    "Use this README for operator notes and examples instead of adding inline comments to runtime-consumed files.",
    "",
    "## File guide",
    "",
    "- `runtime.json`: Main runtime config. Safe place to change workspace and execution defaults.",
    "- `execution-bindings.json`: v2 Harness Template references and frozen technical intent.",
    "- `model-catalog.json`: Generated local CLI discovery from `ogs models discover` or `ogs models sync`.",
    "- Backend credentials stay in each CLI's own user-level configuration; OGS does not import or manage them.",
    "- `laws.json`: Project laws and transition constraints used by the runtime.",
    "- `user-profile.json`: Default user preference profile injected into runs.",
    "- `project.json`: Project identity and creation metadata. Usually generated once and then left alone.",
    "- `project.json.target`: Optional external coding project bound to OpenCode; omit it to use this project directory.",
    "- `runs-index.json`: Generated run index. Rebuilt by lifecycle commands.",
    "",
    "## Example: runtime.json",
    "",
    "```json",
    '{',
    '  "configVersion": "2",',
    '  "executor": "opencode",',
    '  "roleRepo": "og-roles",',
    '  "runsDir": ".ogs/runs",',
    '  "tools": {',
    '    "environmentPolicy": "inherit",',
    '    "envAllowlist": []',
    "  },",
    '  "workspace": {',
    '    "rolesDir": "roles",',
    '    "privateDirName": "private",',
    '    "workspaceIsolation": "role"',
    "  }",
    "}",
    "```",
    "",
    "Common edits:",
    "- Change `runsDir` if run artifacts should live outside `.ogs/runs`.",
    "- `tools.environmentPolicy` defaults to `inherit`. Set it to `minimal` for production; add only reviewed variable names to `tools.envAllowlist`.",
    "- Minimal environment mode limits inherited credentials, but it is not a filesystem sandbox. Review tool commands and workspace permissions separately.",
    "- Change `workspace.workspaceIsolation` when the execution sandbox policy changes.",
    "- Keep `roleRepo` pointed at the project role repository root.",
    "",
    "## Example: execution-bindings.json",
    "",
    "```json",
    '{',
    '  "ogsContractVersion": 2,',
    '  "schemaVersion": 1,',
    '  "defaults": { "harnessTemplate": "harness.default" },',
    '  "harnessTemplates": {',
    '    "harness.default": {',
    '      "ogsContractVersion": 2,',
    '      "schemaVersion": 1,',
    '      "kind": "harness",',
    '      "templateId": "harness.default",',
    '      "backend": "<discovered-backend>",',
    '      "model": "<discovered-model>",',
    '      "allowedTools": ["apply_patch", "exec_command"],',
    '      "environment": { "filesystem": "staged", "process": "allow", "network": "deny" }',
    '    }',
    '  },',
    '  "roles": { "proposal-author": { "kind": "harness", "harnessTemplate": "harness.default" } }',
    "}",
    "```",
    "",
    "Use Capability Preview or `ogs models capabilities --refresh` to verify native tools before changing a Harness Template. Configure Role-to-Template bindings in Studio or this file.",
    "",
    "## Example: laws.json",
    "",
    "```json",
    '{',
    '  "laws": [',
    "    {",
    '      "lawId": "law.project.base",',
    '      "constraints": {',
    '        "forbiddenToolRefs": [],',
    '        "maxTransitions": 8,',
    '        "allowNoopWithoutExecutionBinding": false',
    "      }",
    "    }",
    "  ]",
    "}",
    "```",
    "",
    "## Example: user-profile.json",
    "",
    "```json",
    '{',
    '  "userProfileId": "default.zh.concise",',
    '  "language": "zh-CN",',
    '  "style": "concise",',
    '  "riskPreference": "medium",',
    '  "outputLength": "short",',
    '  "domainBackground": ["software-architecture"]',
    "}",
    "```",
    "",
    "## Reference-only files",
    "",
    "- `project.json`, `model-catalog.json`, and `runs-index.json` are mostly generated artifacts. Manual edits may be overwritten by lifecycle commands."
  ].join("\n");
}

export function isProjectTemplateId(value: string | undefined): value is ProjectTemplateId {
  return (
    value === "empty" ||
    value === "minimal" ||
    value === "advanced-features" ||
    value === "software-dev" ||
    value === "consultation"
  );
}

function getProjectTemplate(templateId: ProjectTemplateId): ProjectTemplateSpec {
  const template = PROJECT_TEMPLATES[templateId];
  if (!template) {
    throw new Error(`Unsupported template: ${templateId}`);
  }
  return template;
}

function parseJsonLines(content: string): Array<Record<string, unknown>> {
  return content
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        const value = JSON.parse(line);
        if (typeof value !== "object" || value === null || Array.isArray(value)) {
          return [];
        }
        return [value as Record<string, unknown>];
      } catch {
        return [];
      }
    });
}

async function tryReadJson(path: string): Promise<unknown | undefined> {
  try {
    return await readJsonFile(path);
  } catch {
    return undefined;
  }
}

async function tryReadText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return undefined;
  }
}

function isMissingPathError(error: unknown): boolean {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code?: unknown }).code
      : undefined;
  return code === "ENOENT" || code === "ENOTDIR";
}

function isInvalidJsonFileError(error: unknown): boolean {
  return error instanceof Error && /^Invalid JSON in /.test(error.message);
}

async function tryReadJsonIfPresent(path: string): Promise<unknown | undefined> {
  try {
    return await readJsonFile(path);
  } catch (error) {
    if (isMissingPathError(error) || isInvalidJsonFileError(error)) {
      return undefined;
    }
    throw error;
  }
}

async function tryReadTextIfPresent(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (isMissingPathError(error)) {
      return undefined;
    }
    throw error;
  }
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asSummaryProjection(value: unknown): RunSummaryProjection | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (
    record.version !== 1 ||
    typeof record.runId !== "string" ||
    typeof record.status !== "string" ||
    typeof record.transitionCount !== "number" ||
    typeof record.updatedAt !== "string"
  ) {
    return undefined;
  }
  return record as RunSummaryProjection;
}

function asGraphStateRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const graphState = record.graphState;
  if (typeof graphState === "object" && graphState !== null && !Array.isArray(graphState)) {
    return graphState as Record<string, unknown>;
  }
  return record;
}

function countPendingReviewsFromGraphState(graphState: Record<string, unknown> | undefined): number | undefined {
  const pendingReviewsById = graphState?.pendingReviewsById;
  if (
    typeof pendingReviewsById !== "object" ||
    pendingReviewsById === null ||
    Array.isArray(pendingReviewsById)
  ) {
    return undefined;
  }
  return Object.values(pendingReviewsById).filter(
    (review) =>
      typeof review === "object" &&
      review !== null &&
      ((review as { status?: unknown }).status === "pending" ||
        (review as { status?: unknown }).status === "paused")
  ).length;
}

function getPendingReviewsByIdFromGraphState(
  graphState: Record<string, unknown> | undefined
): Record<string, Record<string, unknown>> {
  const pendingReviewsById = graphState?.pendingReviewsById;
  if (
    typeof pendingReviewsById !== "object" ||
    pendingReviewsById === null ||
    Array.isArray(pendingReviewsById)
  ) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(pendingReviewsById).filter(
      ([, value]) => typeof value === "object" && value !== null && !Array.isArray(value)
    )
  ) as Record<string, Record<string, unknown>>;
}

function getReviewHistoryByBranchIdFromGraphState(
  graphState: Record<string, unknown> | undefined
): Record<string, Record<string, unknown>[]> {
  const reviewHistoryByBranchId = graphState?.reviewHistoryByBranchId;
  if (
    typeof reviewHistoryByBranchId !== "object" ||
    reviewHistoryByBranchId === null ||
    Array.isArray(reviewHistoryByBranchId)
  ) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(reviewHistoryByBranchId).map(([branchId, value]) => [
      branchId,
      Array.isArray(value)
        ? value.filter((entry) => typeof entry === "object" && entry !== null && !Array.isArray(entry))
        : []
    ])
  ) as Record<string, Record<string, unknown>[]>;
}

function getHumanReviewContextByBranchIdFromGraphState(
  graphState: Record<string, unknown> | undefined
): Record<string, Record<string, unknown>> {
  const humanReviewContextByBranchId = graphState?.humanReviewContextByBranchId;
  if (
    typeof humanReviewContextByBranchId !== "object" ||
    humanReviewContextByBranchId === null ||
    Array.isArray(humanReviewContextByBranchId)
  ) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(humanReviewContextByBranchId).filter(
      ([, value]) => typeof value === "object" && value !== null && !Array.isArray(value)
    )
  ) as Record<string, Record<string, unknown>>;
}

function getBranchRecordsFromGraphState(
  graphState: Record<string, unknown> | undefined
): Record<string, Record<string, unknown>> {
  const branchRecords = graphState?.branchRecords;
  if (
    typeof branchRecords !== "object" ||
    branchRecords === null ||
    Array.isArray(branchRecords)
  ) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(branchRecords).filter(
      ([, value]) => typeof value === "object" && value !== null && !Array.isArray(value)
    )
  ) as Record<string, Record<string, unknown>>;
}

function parseIsoTimestamp(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? undefined : timestamp;
}

function compareReviewSnapshots(
  left: Record<string, unknown>,
  right: Record<string, unknown>
): number {
  const leftRequestedAt =
    parseIsoTimestamp(typeof left.requestedAt === "string" ? left.requestedAt : undefined) ??
    Number.NEGATIVE_INFINITY;
  const rightRequestedAt =
    parseIsoTimestamp(typeof right.requestedAt === "string" ? right.requestedAt : undefined) ??
    Number.NEGATIVE_INFINITY;
  if (leftRequestedAt !== rightRequestedAt) {
    return leftRequestedAt - rightRequestedAt;
  }
  const leftRound = typeof left.round === "number" ? left.round : Number.NEGATIVE_INFINITY;
  const rightRound = typeof right.round === "number" ? right.round : Number.NEGATIVE_INFINITY;
  if (leftRound !== rightRound) {
    return leftRound - rightRound;
  }
  return String(left.reviewId ?? "").localeCompare(String(right.reviewId ?? ""));
}

function getLatestPendingReviewIdFromGraphState(
  graphState: Record<string, unknown> | undefined
): string | undefined {
  const latest = Object.values(getPendingReviewsByIdFromGraphState(graphState))
    .filter((review) => review.status === "pending" || review.status === "paused")
    .sort(compareReviewSnapshots)
    .at(-1);
  return typeof latest?.reviewId === "string" ? latest.reviewId : undefined;
}

function deriveCurrentReviewStatus(args: {
  requestSnapshot?: unknown;
  decisionSnapshot?: unknown;
  currentState?: unknown;
}): string {
  const currentState =
    typeof args.currentState === "object" &&
    args.currentState !== null &&
    !Array.isArray(args.currentState)
      ? (args.currentState as { status?: unknown })
      : undefined;
  const decision = normalizePersistedReview(args.decisionSnapshot);
  if (decision?.timedOut === true && decision.decision === "terminate") return "expired";
  if (decision?.timedOut === true && decision.decision === "pause") return "paused";
  if (typeof currentState?.status === "string") {
    return currentState.status;
  }

  if (decision) {
    return "resolved";
  }

  const requestSnapshot = normalizePersistedReview(args.requestSnapshot);
  if (typeof requestSnapshot?.status === "string") {
    return requestSnapshot.status;
  }

  return "unknown";
}

/** Flatten V2 persisted review payloads for legacy UI/state projections. */
function normalizePersistedReview(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const payload = typeof record.payload === "object" && record.payload !== null && !Array.isArray(record.payload)
    ? record.payload as Record<string, unknown>
    : {};
  const flattened = { ...payload, ...record };
  const decision = typeof(record.decision) === "object" && record.decision !== null && !Array.isArray(record.decision)
    ? record.decision as Record<string, unknown>
    : undefined;
  if (decision) Object.assign(flattened, decision, { decision: decision.action });
  return flattened;
}

function deriveReviewDecisionPhase(decisionSnapshot: unknown):
  | "recorded"
  | "pending_reconcile"
  | "applied"
  | undefined {
  const decision = normalizePersistedReview(decisionSnapshot);
  if (!decision) {
    return undefined;
  }
  if (typeof decision.reconciledAt === "string") {
    return "applied";
  }
  if (typeof decision.appliedAt === "string" || typeof decision.checkpointSequence === "number") {
    return "pending_reconcile";
  }
  if (
    typeof decision.committedAt === "string" ||
    typeof decision.decidedAt === "string" ||
    typeof decision.decision === "string"
  ) {
    return "recorded";
  }
  return undefined;
}

function deriveEffectiveTerminateScope(args: {
  requestSnapshot?: unknown;
  currentState?: unknown;
}): "branch" | "run" | undefined {
  const readScope = (value: unknown): "branch" | "run" | undefined => {
    const record = normalizePersistedReview(value);
    if (!record) return undefined;
    const loopBudget = record.loopBudget && typeof record.loopBudget === "object" && !Array.isArray(record.loopBudget)
      ? record.loopBudget as { terminateScope?: unknown }
      : undefined;
    const spec = record.spec && typeof record.spec === "object" && !Array.isArray(record.spec)
      ? record.spec as { terminateScope?: unknown }
      : undefined;
    if (record.kind === "loop_budget") {
      const loopScope = loopBudget?.terminateScope;
      if (loopScope === "branch" || loopScope === "run") {
        return resolveLoopBudgetTerminateScope({
          loopBudget: { terminateScope: loopScope }
        });
      }
    }
    const scope = spec?.terminateScope;
    return scope === "branch" || scope === "run" ? scope : undefined;
  };
  const currentScope = readScope(args.currentState);
  if (currentScope) return currentScope;

  const requestScope = readScope(args.requestSnapshot);
  if (requestScope) return requestScope;

  return undefined;
}

function normalizeReviewProjection(args: {
  reviewId: string;
  requestSnapshot?: unknown;
  decisionSnapshot?: unknown;
  currentState?: unknown;
  branchRecord?: Record<string, unknown>;
  history?: Record<string, unknown>[];
  humanReviewContext?: Record<string, unknown>;
}): Record<string, unknown> {
  const requestSnapshot = normalizePersistedReview(args.requestSnapshot);
  const currentState =
    typeof args.currentState === "object" &&
    args.currentState !== null &&
    !Array.isArray(args.currentState)
      ? (args.currentState as Record<string, unknown>)
      : undefined;
  const decisionSnapshot = normalizePersistedReview(args.decisionSnapshot);
  const source = currentState ?? requestSnapshot;
  const loopBudget =
    source?.kind === "loop_budget" && typeof source.loopBudget === "object" && source.loopBudget !== null && !Array.isArray(source.loopBudget)
      ? source.loopBudget as Record<string, unknown>
      : undefined;
  const actionDiagnostics: string[] = [];
  if (loopBudget) {
    if (!Array.isArray(loopBudget.reworkTargetRoleIds) || loopBudget.reworkTargetRoleIds.length === 0) {
      actionDiagnostics.push("rework unavailable: current node declares no NEEDS_REWORK path");
    }
    if (!Array.isArray(loopBudget.rejectTargetRoleIds) || loopBudget.rejectTargetRoleIds.length === 0) {
      actionDiagnostics.push("reject unavailable: current node declares no REJECTED path");
    }
    if (!Array.isArray(loopBudget.targetRoleIds) || loopBudget.targetRoleIds.length === 0) {
      actionDiagnostics.push("continue unavailable: current node declares no budget continuation target");
    }
  }

  return {
    reviewId: args.reviewId,
    currentStatus: deriveCurrentReviewStatus(args),
    decisionPhase: deriveReviewDecisionPhase(decisionSnapshot),
    roleId: asString(source?.roleId),
    branchId: asString(source?.branchId),
    lineageId: asString(source?.lineageId),
    loopIteration: asNumber(source?.loopIteration),
    executionId: asString(source?.executionId),
    requestedAt: asString(source?.requestedAt),
    requestedByExecutionId: asString(source?.requestedByExecutionId),
    round: asNumber(source?.round),
    kind: source?.kind === "loop_budget" ? "loop_budget" : undefined,
    loopBudget,
    actionDiagnostics,
    selectedEvent: asString(source?.selectedEvent),
    draftResult:
      typeof source?.draftResult === "object" &&
      source?.draftResult !== null &&
      !Array.isArray(source?.draftResult)
        ? source.draftResult
        : undefined,
    spec:
      typeof source?.spec === "object" &&
      source?.spec !== null &&
      !Array.isArray(source?.spec)
        ? source.spec
        : undefined,
    decision: asString(decisionSnapshot?.decision),
    decidedAt: asString(decisionSnapshot?.decidedAt),
    committedAt: asString(decisionSnapshot?.committedAt),
    actor: asString(decisionSnapshot?.actor),
    principal: decisionSnapshot?.principal && typeof decisionSnapshot.principal === "object"
      ? decisionSnapshot.principal as import("./identity.js").ControlPlanePrincipal
      : undefined,
    comment: asString(decisionSnapshot?.comment),
    scope:
      (decisionSnapshot?.scope === "branch" || decisionSnapshot?.scope === "run"
        ? decisionSnapshot.scope
        : deriveEffectiveTerminateScope(args)) ?? undefined,
    timedOut: decisionSnapshot?.timedOut === true,
    expiredAt: asString(decisionSnapshot?.expiredAt),
    checkpointSequence: asNumber(decisionSnapshot?.checkpointSequence),
    appliedAt: asString(decisionSnapshot?.appliedAt),
    reconciledAt: asString(decisionSnapshot?.reconciledAt),
    branchStatus: asString(args.branchRecord?.status),
    requestSnapshot: args.requestSnapshot,
    decisionSnapshot: args.decisionSnapshot,
    currentState: args.currentState,
    history: args.history ?? [],
    humanReviewContext: args.humanReviewContext
  };
}

function derivePendingReviewFields(args: {
  summary?: RunSummaryProjection;
  state?: unknown;
}): {
  pendingReviewCount?: number;
  hasWaitingHumanReview?: boolean;
  latestPendingReviewId?: string;
} {
  const graphState = asGraphStateRecord(args.state);
  const pendingReviewCount =
    args.summary?.pendingReviewCount ?? countPendingReviewsFromGraphState(graphState);
  return {
    pendingReviewCount,
    hasWaitingHumanReview:
      args.summary?.hasWaitingHumanReview ??
      (pendingReviewCount !== undefined ? pendingReviewCount > 0 : undefined),
    latestPendingReviewId:
      args.summary?.latestPendingReviewId ?? getLatestPendingReviewIdFromGraphState(graphState)
  };
}

function deriveStopFields(args: {
  summary?: RunSummaryProjection;
  stopRequest?: unknown;
  stopOutcome?: unknown;
}): {
  stopReason?: string;
  stopOutcome?: string;
} {
  const stopOutcomeRecord =
    typeof args.stopOutcome === "object" &&
    args.stopOutcome !== null &&
    !Array.isArray(args.stopOutcome)
      ? (args.stopOutcome as Record<string, unknown>)
      : undefined;
  const stopRequestRecord =
    typeof args.stopRequest === "object" &&
    args.stopRequest !== null &&
    !Array.isArray(args.stopRequest)
      ? (args.stopRequest as Record<string, unknown>)
      : undefined;
  return {
    stopReason:
      asString(stopOutcomeRecord?.reason) ??
      asString(stopRequestRecord?.reason) ??
      args.summary?.stopReason,
    stopOutcome: asString(stopOutcomeRecord?.status) ?? args.summary?.stopOutcome
  };
}

async function ensureFile(path: string, value: string): Promise<void> {
  try {
    await stat(path);
  } catch {
    await writeFile(path, value, "utf8");
  }
}

async function loadProjectRepoConfig(workdir: string): Promise<{
  roleRepo: string;
}> {
  const runtimePath = resolveOgsPaths(workdir).runtimePath;
  try {
    const runtimeConfig = validateRuntimeConfig(await readJsonFile(runtimePath), runtimePath);
    return {
      roleRepo: runtimeConfig.roleRepo
    };
  } catch {
    return {
      roleRepo: DEFAULT_ROLE_REPO
    };
  }
}

async function copyIfMissing(sourcePath: string, targetPath: string): Promise<boolean> {
  const targetStat = await stat(targetPath).catch(() => undefined);
  if (targetStat) {
    return false;
  }
  await mkdir(dirname(targetPath), { recursive: true });
  await cp(sourcePath, targetPath, { recursive: true });
  return true;
}

function getSystemDependencies(system: SystemDefinition): {
  roleIds: string[];
  modelIds: string[];
} {
  return {
    roleIds: [...system.roleIds].sort(),
    // Backend/model identity belongs to the v2 Harness Template. Mermaid
    // model.bind metadata is legacy input and is rejected by the parser.
    modelIds: []
  };
}

async function loadSystemDefinitionForSync(args: {
  workdir: string;
  systemPath?: string;
  systemSource?: string;
}): Promise<SystemDefinition> {
  if (args.systemSource !== undefined) {
    return parseSystemFromMermaidSource(args.systemSource);
  }
  if (!args.systemPath) {
    throw new Error("Missing system source for dependency sync");
  }
  return loadSystemFromMermaid(resolve(args.workdir, args.systemPath));
}

async function ensureProjectRepoMetadataFiles(workdir: string): Promise<void> {
  const repoConfig = await loadProjectRepoConfig(workdir);
  const projectRoleRepoRoot = resolveProjectRoleRepoRoot(workdir, repoConfig.roleRepo);
  const templateRoleRepoRoot = resolveTemplateRoleRepoRoot();

  await copyIfMissing(
    resolve(templateRoleRepoRoot, "README.md"),
    resolve(projectRoleRepoRoot, "README.md")
  );
}

function asObjectRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

type RoleIoExecutionCandidate = {
  executionDir: string;
  executionId: string;
  committedAt: string;
  outcome: Record<string, unknown>;
};

function compareRoleIoExecutionCandidates(
  left: RoleIoExecutionCandidate,
  right: RoleIoExecutionCandidate
): number {
  const leftCommittedAt = parseIsoTimestamp(left.committedAt) ?? 0;
  const rightCommittedAt = parseIsoTimestamp(right.committedAt) ?? 0;
  if (leftCommittedAt !== rightCommittedAt) {
    return leftCommittedAt - rightCommittedAt;
  }
  return left.executionId.localeCompare(right.executionId);
}

async function tryReadRoleIoJsonIfPresent(path: string): Promise<unknown | undefined> {
  try {
    return await readJsonFile(path);
  } catch (error) {
    if (isMissingPathError(error)) {
      return undefined;
    }
    throw error;
  }
}

async function loadRoleIoOutcome(executionDir: string): Promise<Record<string, unknown> | undefined> {
  const outcome =
    await tryReadRoleIoJsonIfPresent(resolve(executionDir, ROLE_EXECUTION_OUTCOME_FILE))
    ?? await tryReadRoleIoJsonIfPresent(resolve(executionDir, "outcome.json"));
  return asObjectRecord(outcome);
}

async function ensureTemplateRuntimeAssets(args: {
  workdir: string;
  templateId: ProjectTemplateId;
}): Promise<void> {
  // Contract Set v2 resolves every role through a persisted Harness Template.
  // Seed the binding before model discovery runs. Without a discovered Backend
  // and model the project remains explicitly unbound and readiness blocks it.
  const path = resolve(args.workdir, OGS_EXECUTION_BINDINGS_FILE);
  if (await stat(path).then(() => true).catch(() => false)) return;
  const system = parseSystemFromMermaidSource(await readFile(resolve(args.workdir, "system.mmd"), "utf8"));
  const templateId = `harness.${args.templateId}.default`;
  const roles = Object.fromEntries(system.roleIds.map((roleId) => [roleId, {
    kind: "harness" as const,
    harnessTemplate: templateId
  }]));
  let defaultBackend = "unbound";
  let defaultModel = "unavailable";
  let defaultAllowedTools: string[] = [];
  let defaultEnvironment: Record<string, unknown> = {
    filesystem: "none",
    process: "deny",
    network: "deny"
  };
  try {
    const catalog = await discoverLocalModelCatalog({ workdir: args.workdir });
    const candidate = chooseDefaultModelFromCatalog(catalog);
    if (candidate) {
      defaultBackend = candidate.backend;
      defaultModel = candidate.modelId;
      const adapter = defaultBackendRegistry.getAdapter(candidate.backend);
      const resources = adapter?.getResourceCapabilities?.() || { filesystem: false, process: false, network: false };
      defaultEnvironment = {
        filesystem: resources.filesystem === true ? "staged" : "none",
        process: resources.process === true ? "allow" : "deny",
        network: resources.network === true ? "allow" : "deny"
      };
      if (adapter?.discoverNativeTools) {
        try {
          const discovered = await adapter.discoverNativeTools({ modelId: candidate.modelId, workdir: args.workdir, timeoutMs: 60_000 });
          defaultAllowedTools = [...new Set(discovered.verifiedTools)];
        } catch {
          // Keep the project scaffolded with verified resources but no unverified tools.
        }
      }
    }
  } catch {
    // A project can be scaffolded without an installed CLI. Keep the binding
    // explicit and non-runnable until `ogs project sync-models` discovers one.
  }
  await writeJsonFileAtomic(path, {
    ogsContractVersion: 2,
    schemaVersion: 1,
    defaults: { harnessTemplate: templateId },
    harnessTemplates: {
      [templateId]: {
        ogsContractVersion: 2,
        schemaVersion: 1,
        kind: "harness",
        templateId,
        backend: defaultBackend,
        model: defaultModel,
        allowedTools: defaultAllowedTools,
        environment: defaultEnvironment,
        preset: "default"
      }
    },
    roles
  });
}

async function importRolePackageIntoProject(args: {
  workdir: string;
  roleId: string;
}): Promise<boolean> {
  const preferredTemplateRoleRootDir = resolveTemplateRoleRootDir();
  const preferredRolePath = resolve(preferredTemplateRoleRootDir, args.roleId);
  // A partially installed system home may contain the roles directory without every
  // bundled role. Fall back per role to the package repository instead of failing sync.
  const templateRoleRootDir = await stat(preferredRolePath)
    .then(() => preferredTemplateRoleRootDir)
    .catch(() => resolve(resolvePackageRootDir(), DEFAULT_ROLE_REPO, "roles"));
  const repoConfig = await loadProjectRepoConfig(args.workdir);
  const projectRoleRootDir = resolve(
    resolveProjectRoleRepoRoot(args.workdir, repoConfig.roleRepo),
    "roles"
  );
  const importedRole = await copyIfMissing(
    resolve(templateRoleRootDir, args.roleId),
    resolve(projectRoleRootDir, args.roleId)
  );
  await ensureProjectRepoMetadataFiles(args.workdir);
  return importedRole;
}

export async function importInstalledRolePackageIntoProject(args: {
  workdir: string;
  roleId: string;
}): Promise<boolean> {
  return importRolePackageIntoProject(args);
}

export function resolveOgsPaths(workdir: string): {
  ogsDir: string;
  runsDir: string;
  readmePath: string;
  runsIndexPath: string;
  projectPath: string;
  runtimePath: string;
  modelCatalogPath: string;
  executionBindingsPath: string;
  lawsPath: string;
  userProfilePath: string;
} {
  return {
    ogsDir: resolve(workdir, OGS_DIR),
    runsDir: resolve(workdir, OGS_RUNS_DIR),
    readmePath: resolve(workdir, OGS_README_FILE),
    runsIndexPath: resolve(workdir, OGS_RUNS_INDEX_FILE),
    projectPath: resolve(workdir, OGS_PROJECT_FILE),
    runtimePath: resolve(workdir, OGS_RUNTIME_FILE),
    modelCatalogPath: resolve(workdir, OGS_MODEL_CATALOG_FILE),
    executionBindingsPath: resolve(workdir, OGS_EXECUTION_BINDINGS_FILE),
    lawsPath: resolve(workdir, OGS_LAWS_FILE),
    userProfilePath: resolve(workdir, OGS_USER_PROFILE_FILE)
  };
}

export async function ensureProjectSkeleton(args: {
  workdir: string;
  projectId?: string;
  projectName?: string;
  targetDir?: string;
}): Promise<void> {
  const paths = resolveOgsPaths(args.workdir);
  await mkdir(paths.ogsDir, { recursive: true });
  await mkdir(paths.runsDir, { recursive: true });
  await mkdir(resolve(args.workdir, "scripts"), { recursive: true });
  if (args.targetDir) {
    const targetStat = await stat(args.targetDir).catch(() => undefined);
    if (!targetStat?.isDirectory()) {
      throw new Error(`OpenCode target directory does not exist or is not a directory: ${resolve(args.targetDir)}`);
    }
  }
  const defaultProjectRecord = {
    version: 1,
    projectId:
      args.projectId ??
      args.projectName ??
      (basename(args.workdir) || `project-${randomUUID().slice(0, 8)}`),
    projectName: args.projectName,
    createdAt: new Date().toISOString()
  } as Record<string, unknown>;
  if (args.targetDir) {
    const existingProject = await readJsonFile(paths.projectPath).catch(() => undefined);
    const existingProjectRecord =
      existingProject && typeof existingProject === "object" && !Array.isArray(existingProject)
        ? (existingProject as Record<string, unknown>)
        : defaultProjectRecord;
    await writeJsonFileAtomic(paths.projectPath, {
      ...existingProjectRecord,
      target: projectTargetConfig({
        workdir: args.workdir,
        targetDir: args.targetDir
      })
    });
  } else {
    await ensureFile(paths.projectPath, `${stringifyJson(defaultProjectRecord)}\n`);
  }
  await ensureFile(paths.runtimePath, `${stringifyJson(createDefaultRuntimeConfig())}\n`);
  await ensureFile(
    paths.runsIndexPath,
    `${stringifyJson({
      version: 1,
      generatedAt: new Date().toISOString(),
      runs: []
    })}\n`
  );
  await ensureFile(paths.readmePath, `${createDefaultOgsReadme()}\n`);
}

export async function scaffoldProjectTemplate(args: {
  workdir: string;
  templateId: ProjectTemplateId;
}): Promise<ProjectTemplateSpec> {
  const template = getProjectTemplate(args.templateId);
  const paths = resolveOgsPaths(args.workdir);
  await ensureFile(resolve(args.workdir, "system.mmd"), `${template.systemMmd}\n`);
  await ensureTemplateRuntimeAssets({
    workdir: args.workdir,
    templateId: args.templateId
  });
  if (!(await loadSystemDesign(args.workdir))) {
    const systemSource = await readFile(resolve(args.workdir, "system.mmd"), "utf8");
    const system = parseSystemFromMermaidSource(systemSource);
    const bindings = await loadExecutionBindingsV2(resolve(args.workdir, OGS_EXECUTION_BINDINGS_FILE));
    const defaultHarnessTemplate = bindings.defaults?.harnessTemplate;
    const harnessTemplateByRoleId = Object.fromEntries(system.roleIds.flatMap((roleId) => {
      const templateId = bindings.roles[roleId]?.harnessTemplate ?? defaultHarnessTemplate;
      return templateId ? [[roleId, templateId]] : [];
    }));
    await saveSystemDesign(args.workdir, systemDefinitionToDesign(system, {
      harnessTemplateByRoleId,
      defaultHarnessTemplate
    }));
  }
  if (template.exampleSystemMmd) {
    await ensureFile(resolve(args.workdir, "system.example.mmd"), `${template.exampleSystemMmd}\n`);
  }
  await ensureFile(paths.lawsPath, `${template.lawsJson}\n`);
  await ensureFile(paths.userProfilePath, `${stringifyJson(createDefaultUserProfile())}\n`);
  return template;
}

export async function syncProjectDependencies(args: {
  workdir: string;
  systemPath?: string;
  systemSource?: string;
}): Promise<ProjectDependencySyncResult> {
  const system = await loadSystemDefinitionForSync(args);
  const { roleIds, modelIds } = getSystemDependencies(system);
  const importedRoleIds: string[] = [];

  for (const roleId of roleIds) {
    if (await importRolePackageIntoProject({ workdir: args.workdir, roleId })) {
      importedRoleIds.push(roleId);
    }
  }

  return {
    roleIds,
    modelIds,
    importedRoleIds,
    importedModelIds: []
  };
}

export async function syncProjectModels(args: {
  workdir: string;
  systemPath?: string;
  rewriteDefault?: boolean;
  strategy?: ProjectModelSeedStrategy;
  commandRunner?: DiscoveryCommandRunner;
}): Promise<{
  catalogPath: string;
  executionBindingsPath: string;
}> {
  const paths = resolveOgsPaths(args.workdir);
  const strategy = args.strategy ?? "refresh";
  if (strategy === "empty") {
    const hasCatalog = await stat(paths.modelCatalogPath).then(() => true).catch(() => false);
    if (!hasCatalog || args.rewriteDefault) {
      await writeJsonFileAtomic(paths.modelCatalogPath, {
        catalogVersion: "4",
        generatedAt: new Date().toISOString(),
        sources: [],
        models: []
      });
    }
    return {
      catalogPath: paths.modelCatalogPath,
      executionBindingsPath: paths.executionBindingsPath
    };
  }
  const catalog = await discoverLocalModelCatalog({
    workdir: args.workdir,
    commandRunner: args.commandRunner
  });
  await writeJsonFileAtomic(paths.modelCatalogPath, catalog);
  return {
    catalogPath: paths.modelCatalogPath,
    executionBindingsPath: paths.executionBindingsPath
  };
}

export async function loadIndexedRuns(workdir: string): Promise<IndexedRun[]> {
  const { runsDir } = resolveOgsPaths(workdir);
  let entries: Dirent[];
  try {
    entries = await readdir(runsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const runs: IndexedRun[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const runDir = resolve(runsDir, entry.name);
    const [summaryRaw, stateRaw, stopRequestRaw, stopOutcomeRaw, resolvedConfigRaw] = await Promise.all([
      tryReadJson(resolve(runDir, "summary.json")),
      tryReadJson(resolve(runDir, "state.json")),
      tryReadJson(resolve(runDir, "control", "stop-request.json")),
      tryReadJson(resolve(runDir, "control", "stop-outcome.json")),
      tryReadJson(resolve(runDir, "resolved-config.json"))
    ]);
    const resolvedConfig = asRecord(resolvedConfigRaw);
    const effectiveConfig = asRecord(resolvedConfig?.effective);
    const invocation = asRecord(effectiveConfig?.invocation);
    const summary = asSummaryProjection(summaryRaw);
    const reviewFields = derivePendingReviewFields({
      summary,
      state: stateRaw
    });
    const stopFields = deriveStopFields({
      summary,
      stopRequest: stopRequestRaw,
      stopOutcome: stopOutcomeRaw
    });
    const stateRecord =
      typeof stateRaw === "object" && stateRaw !== null && !Array.isArray(stateRaw)
        ? (stateRaw as Record<string, unknown>)
        : undefined;
    const indexedState =
      stateRecord &&
      typeof stateRecord.graphState === "object" &&
      stateRecord.graphState !== null &&
      !Array.isArray(stateRecord.graphState)
        ? (stateRecord as unknown as IndexedRunStateSnapshot)
        : undefined;
    const runStat = await stat(runDir);
    runs.push({
      runId: entry.name,
      isSimulation: invocation?.dryRun === true,
      status: summary?.status ?? indexedState?.graphState.status ?? "unknown",
      transitionCount: summary?.transitionCount ?? indexedState?.graphState.transitionCount ?? 0,
      durationMs: summary?.durationMs,
      wallClockDurationMs: summary?.wallClockDurationMs,
      executionDurationMs: summary?.executionDurationMs,
      stopReason: stopFields.stopReason,
      stopOutcome: stopFields.stopOutcome,
      stopOutcomeStatus: stopFields.stopOutcome,
      lastErrorCode: summary?.lastErrorCode,
      lastRoleId: summary?.lastRoleId,
      finalRoleIds: summary?.finalRoleIds ?? indexedState?.graphState.finalRoleIds,
      pendingReviewCount: reviewFields.pendingReviewCount,
      hasWaitingHumanReview: reviewFields.hasWaitingHumanReview,
      latestPendingReviewId: reviewFields.latestPendingReviewId,
      updatedAt: summary?.updatedAt ?? runStat.mtime.toISOString(),
      runDir
    });
  }

  runs.sort((left, right) => right.runId.localeCompare(left.runId));
  return runs;
}

export async function rebuildRunsIndex(workdir: string): Promise<RunsIndexFile> {
  const runs = await loadIndexedRuns(workdir);
  const index: RunsIndexFile = {
    version: 1,
    generatedAt: new Date().toISOString(),
    runs
  };
  await writeJsonFileAtomic(resolve(workdir, OGS_RUNS_INDEX_FILE), index);
  return index;
}

export async function loadPersistedRunsIndex(workdir: string): Promise<RunsIndexFile | undefined> {
  const indexPath = resolve(workdir, OGS_RUNS_INDEX_FILE);
  const raw = await readJsonFile(indexPath).catch(() => undefined);
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return undefined;
  }
  const record = raw as Record<string, unknown>;
  if (record.version !== 1 || !Array.isArray(record.runs)) {
    return undefined;
  }
  if (record.runs.some((value) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return false;
    }
    return typeof (value as Record<string, unknown>).isSimulation !== "boolean";
  })) {
    return undefined;
  }
  const runs = record.runs.flatMap((value) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return [];
    }
    const item = value as Record<string, unknown>;
    const runId = typeof item.runId === "string" ? item.runId : undefined;
    const status = typeof item.status === "string" ? item.status : undefined;
    const transitionCount =
      typeof item.transitionCount === "number" && Number.isFinite(item.transitionCount)
        ? item.transitionCount
        : undefined;
    const updatedAt = typeof item.updatedAt === "string" ? item.updatedAt : undefined;
    const runDir = typeof item.runDir === "string" ? item.runDir : undefined;
    const isSimulation = typeof item.isSimulation === "boolean" ? item.isSimulation : undefined;
    if (!runId || !status || transitionCount === undefined || !updatedAt || !runDir || isSimulation === undefined) {
      return [];
    }
    return [
      {
        runId,
        isSimulation,
        status,
        transitionCount,
        durationMs:
          typeof item.durationMs === "number" && Number.isFinite(item.durationMs)
            ? item.durationMs
            : undefined,
        wallClockDurationMs:
          typeof item.wallClockDurationMs === "number" && Number.isFinite(item.wallClockDurationMs)
            ? item.wallClockDurationMs
            : undefined,
        executionDurationMs:
          typeof item.executionDurationMs === "number" && Number.isFinite(item.executionDurationMs)
            ? item.executionDurationMs
            : undefined,
        stopReason: typeof item.stopReason === "string" ? item.stopReason : undefined,
        stopOutcome: typeof item.stopOutcome === "string" ? item.stopOutcome : undefined,
        stopOutcomeStatus:
          typeof item.stopOutcomeStatus === "string"
            ? item.stopOutcomeStatus
            : typeof item.stopOutcome === "string"
              ? item.stopOutcome
              : undefined,
        lastErrorCode: typeof item.lastErrorCode === "string" ? item.lastErrorCode : undefined,
        lastRoleId: typeof item.lastRoleId === "string" ? item.lastRoleId : undefined,
        finalRoleIds: Array.isArray(item.finalRoleIds) ? item.finalRoleIds.filter((roleId): roleId is string => typeof roleId === "string") : undefined,
        pendingReviewCount:
          typeof item.pendingReviewCount === "number" && Number.isFinite(item.pendingReviewCount)
            ? item.pendingReviewCount
            : undefined,
        hasWaitingHumanReview:
          typeof item.hasWaitingHumanReview === "boolean" ? item.hasWaitingHumanReview : undefined,
        latestPendingReviewId:
          typeof item.latestPendingReviewId === "string" ? item.latestPendingReviewId : undefined,
        updatedAt,
        runDir
      } satisfies IndexedRun
    ];
  });
  return {
    version: 1,
    generatedAt: typeof record.generatedAt === "string" ? record.generatedAt : "",
    runs
  };
}

export function resolveRunDir(workdir: string, runId: string): string {
  if (runId.includes("ogsystem-history")) {
    throw new Error(`Unsupported run path: ${runId}`);
  }
  if (runId.includes("/") || runId.includes("\\")) {
    throw new Error(`run-id must be a bare id, got: ${runId}`);
  }
  return resolve(workdir, OGS_RUNS_DIR, runId);
}

export async function inspectRun(workdir: string, runId: string): Promise<Record<string, unknown>> {
  const runDir = resolveRunDir(workdir, runId);
  const runStat = await stat(runDir).catch(() => undefined);
  if (!runStat?.isDirectory()) {
    throw new Error(`Run not found: ${runId}`);
  }
  const timedOutReviews = await reconcileHumanReviewTimeouts(runDir);
  const [state, metrics, resolvedConfig, stopRequest, stopOutcome, summary] = await Promise.all([
    tryReadJson(resolve(runDir, "state.json")),
    tryReadJson(resolve(runDir, "metrics.json")),
    tryReadJson(resolve(runDir, "resolved-config.json")),
    tryReadJson(resolve(runDir, "control", "stop-request.json")),
    tryReadJson(resolve(runDir, "control", "stop-outcome.json")),
    tryReadJson(resolve(runDir, "summary.json"))
  ]);
  const graphState = asGraphStateRecord(state);
  const pendingReviewsById = graphState?.pendingReviewsById;
  if (typeof pendingReviewsById === "object" && pendingReviewsById !== null && !Array.isArray(pendingReviewsById)) {
    for (const timedOut of timedOutReviews) {
      const review = (pendingReviewsById as Record<string, unknown>)[timedOut.reviewId];
      if (typeof review === "object" && review !== null && !Array.isArray(review)) {
        (review as Record<string, unknown>).status = timedOut.action === "terminate" ? "expired" : "paused";
      }
    }
  }
  const baseSummaryProjection = asSummaryProjection(summary);
  const projectedPendingCount = countPendingReviewsFromGraphState(graphState);
  const summaryProjection = baseSummaryProjection && projectedPendingCount !== undefined
    ? {
        ...baseSummaryProjection,
        pendingReviewCount: projectedPendingCount,
        hasWaitingHumanReview: projectedPendingCount > 0,
        latestPendingReviewId: getLatestPendingReviewIdFromGraphState(graphState)
      }
    : baseSummaryProjection;
  const reviewFields = derivePendingReviewFields({
    summary: summaryProjection,
    state
  });
  const stopFields = deriveStopFields({
    summary: summaryProjection,
    stopRequest,
    stopOutcome
  });
  return {
    runId,
    runDir,
    state,
    metrics,
    resolvedConfig,
    stopRequest,
    stopOutcome,
    stopReason: stopFields.stopReason,
    stopOutcomeStatus: stopFields.stopOutcome,
    summary: summaryProjection,
    pendingReviewCount: reviewFields.pendingReviewCount,
    hasWaitingHumanReview: reviewFields.hasWaitingHumanReview,
    latestPendingReviewId: reviewFields.latestPendingReviewId
  };
}

export async function inspectRunRoleIo(args: {
  workdir: string;
  runId: string;
  roleId: string;
  branchId?: string;
  loopIteration?: number;
}): Promise<Record<string, unknown> | undefined> {
  const runDir = resolveRunDir(args.workdir, args.runId);
  const roleId = args.roleId.trim();
  if (!roleId) {
    return undefined;
  }
  try {
    const executionsDir = resolve(runDir, "roles", roleId, "executions");
    let entries: Dirent[];
    try {
      entries = await readdir(executionsDir, { withFileTypes: true });
    } catch (error) {
      if (isMissingPathError(error)) {
        return undefined;
      }
      throw error;
    }

    const executionEntries = entries.filter((entry) => entry.isDirectory());

    let selected: RoleIoExecutionCandidate | undefined;
    for (let index = 0; index < executionEntries.length; index += ROLE_IO_SCAN_BATCH_SIZE) {
      const batch = executionEntries.slice(index, index + ROLE_IO_SCAN_BATCH_SIZE);
      const candidates = await Promise.all(
        batch.map(async (entry) => {
          const executionDir = resolve(executionsDir, entry.name);
          const outcome = await loadRoleIoOutcome(executionDir);
          if (!outcome) {
            return undefined;
          }
          if (asString(outcome.roleId) !== roleId) {
            return undefined;
          }
          if (args.branchId && asString(outcome.branchId) !== args.branchId) {
            return undefined;
          }
          if (args.loopIteration !== undefined && asNumber(outcome.loopIteration) !== args.loopIteration) {
            return undefined;
          }
          return {
            executionDir,
            executionId: asString(outcome.executionId) ?? entry.name,
            committedAt: asString(outcome.committedAt) ?? "",
            outcome
          } satisfies RoleIoExecutionCandidate;
        })
      );
      for (const candidate of candidates) {
        if (!candidate) {
          continue;
        }
        if (!selected || compareRoleIoExecutionCandidates(candidate, selected) > 0) {
          selected = candidate;
        }
      }
    }

    if (!selected) {
      return undefined;
    }

    const [audit, result, session, inboxMarkdown, outboxMarkdown] = await Promise.all([
      tryReadRoleIoJsonIfPresent(resolve(selected.executionDir, "audit.json")),
      tryReadRoleIoJsonIfPresent(resolve(selected.executionDir, "result.json")),
      tryReadRoleIoJsonIfPresent(resolve(selected.executionDir, "session.json")),
      tryReadTextIfPresent(resolve(selected.executionDir, "inbox.md")),
      tryReadTextIfPresent(resolve(selected.executionDir, "outbox.md"))
    ]);

    return {
      runId: args.runId,
      roleId,
      branchId: asString(selected.outcome.branchId) ?? args.branchId ?? "",
      loopIteration: asNumber(selected.outcome.loopIteration) ?? args.loopIteration ?? 0,
      executionId: selected.executionId,
      status: asString(selected.outcome.status) ?? "",
      selectedEvent: asString(selected.outcome.selectedEvent) ?? "",
      committedAt: selected.committedAt,
      audit,
      result,
      session,
      inboxMarkdown: inboxMarkdown ?? "",
      outboxMarkdown: outboxMarkdown ?? ""
    };
  } catch (error) {
    if (error instanceof RunRoleIoLookupError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new RunRoleIoLookupError(
      `Failed to inspect Role I/O for run ${args.runId}, role ${roleId}: ${message}`
    );
  }
}

function resolveReviewsDir(runDir: string): string {
  return resolve(runDir, "control", "reviews");
}

function isPersistedHumanReviewTimeout(value: unknown, reviewId: string): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && (value as Record<string, unknown>).kind === "human_review_timeout"
    && (value as Record<string, unknown>).reviewId === reviewId
    && (value as Record<string, unknown>).action === "pause"
    && (value as Record<string, unknown>).decision === "pause"
    && (value as Record<string, unknown>).timedOut === true;
}

/**
 * Publish the internal timeout projection without creating a half-written file.
 * A legacy empty/corrupt projection is quarantined before retrying; concurrent
 * writers race through hard-link and only the complete winner is retained.
 */
async function persistHumanReviewTimeout(timeoutPath: string, payload: Record<string, unknown>): Promise<boolean> {
  const reviewId = typeof payload.reviewId === "string" ? payload.reviewId : "";
  const existing = await lstat(timeoutPath).catch(() => undefined);
  if (existing) {
    if (existing.isFile()) {
      const current = await readJsonFile(timeoutPath).catch(() => undefined);
      if (isPersistedHumanReviewTimeout(current, reviewId)) return true;
      if (existing.size === 0) {
        const currentStat = await lstat(timeoutPath).catch(() => undefined);
        if (!currentStat || !currentStat.isFile() || currentStat.ino !== existing.ino || currentStat.size !== 0) return false;
        await unlink(timeoutPath).catch(() => undefined);
      } else {
        const quarantinePath = `${timeoutPath}.corrupt-${randomUUID()}`;
        try {
          await rename(timeoutPath, quarantinePath);
        } catch {
          return false;
        }
      }
    } else if (existing.isSymbolicLink()) {
      // A symlink is not a recoverable projection. Leave it in place so the
      // evidence scanner can report the boundary violation instead of
      // replacing a potentially tampered artifact.
      return false;
    } else {
      return false;
    }
  }
  const temporaryPath = `${timeoutPath}.${randomUUID()}.tmp`;
  const bytes = `${JSON.stringify(payload, null, 2)}\n`;
  const temporaryHandle = await open(temporaryPath, "wx");
  try {
    try {
      await temporaryHandle.writeFile(bytes, "utf8");
      await temporaryHandle.sync();
    } finally {
      await temporaryHandle.close();
    }
    try {
      await link(temporaryPath, timeoutPath);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const current = await readJsonFile(timeoutPath).catch(() => undefined);
      return isPersistedHumanReviewTimeout(current, reviewId);
    }
  } finally {
    await unlink(temporaryPath).catch(() => undefined);
  }
}

type HumanReviewRecoveryLock = { lockPath: string; token: string };

async function acquireHumanReviewRecoveryLock(lockPath: string): Promise<HumanReviewRecoveryLock | undefined> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = randomUUID();
    const temporaryPath = `${lockPath}.${token}.tmp`;
    const temporaryHandle = await open(temporaryPath, "wx");
    try {
      try {
        await temporaryHandle.writeFile(`${JSON.stringify({ pid: process.pid, createdAt: Date.now(), token })}\n`, "utf8");
        await temporaryHandle.sync();
      } finally {
        await temporaryHandle.close();
      }
      try {
        try {
          await link(temporaryPath, lockPath);
          return { lockPath, token };
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        }
        const existingStat = await stat(lockPath).catch(() => undefined);
        const lockIsStale = Boolean(existingStat && Date.now() - existingStat.mtimeMs >= HUMAN_REVIEW_RECOVERY_LOCK_STALE_MS);
        const lockText = await readFile(lockPath, "utf8").catch(() => "");
        let ownerPid: number | undefined;
        try {
          const parsed = JSON.parse(lockText) as Record<string, unknown>;
          ownerPid = typeof parsed.pid === "number" ? parsed.pid : undefined;
        } catch {
          ownerPid = undefined;
        }
        // A malformed/legacy lock is only reclaimable after the short active
        // writer window. This preserves an active old writer while allowing a
        // crashed pre-token lock to be recovered on the next decision.
        if (ownerPid === undefined) {
          if (!existingStat || Date.now() - existingStat.mtimeMs < HUMAN_REVIEW_RECOVERY_LOCK_STALE_MS) return undefined;
        }
        if (ownerPid !== undefined) {
          if (ownerPid === process.pid && !lockIsStale) return undefined;
          try {
            process.kill(ownerPid, 0);
            if (!lockIsStale) return undefined;
          } catch (probeError) {
            if ((probeError as NodeJS.ErrnoException).code === "EPERM") return undefined;
          }
        }
        const currentStat = await stat(lockPath).catch(() => undefined);
        if (!existingStat || !currentStat || existingStat.ino !== currentStat.ino) return undefined;
        await unlink(lockPath).catch(() => undefined);
      } finally {
        await unlink(temporaryPath).catch(() => undefined);
      }
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw error;
    }
  }
  return undefined;
}

async function releaseHumanReviewRecoveryLock(lock: HumanReviewRecoveryLock): Promise<void> {
  const lockText = await readFile(lock.lockPath, "utf8").catch(() => "");
  try {
    const parsed = JSON.parse(lockText) as Record<string, unknown>;
    if (parsed.token !== lock.token) return;
  } catch {
    return;
  }
  await unlink(lock.lockPath).catch(() => undefined);
}

async function createReviewDecision(path: string, decision: HumanReviewDecisionRecord): Promise<boolean> {
  assertSafeHumanReviewId(decision.reviewId);
  await mkdir(dirname(path), { recursive: true });
  if (decision.decision === "pause") {
    const timeoutPath = resolve(dirname(path), `${decision.reviewId}.timeout.json`);
    return persistHumanReviewTimeout(timeoutPath, {
      kind: "human_review_timeout",
      reviewId: decision.reviewId,
      action: "pause",
      timedOut: true,
      expiredAt: decision.expiredAt ?? decision.decidedAt,
      recordedAt: decision.committedAt,
      decidedAt: decision.decidedAt,
      committedAt: decision.committedAt,
      decision: "pause",
      actor: decision.actor ?? "ogs-runtime-timeout"
    });
  }
  const requestPath = resolve(dirname(path), `${decision.reviewId}.request.json`);
  const request = await readJsonFile(requestPath).catch(() => undefined);
  const trigger = decision.timedOut && decision.decision === "terminate"
    ? "exception"
    : request && typeof request === "object" && !Array.isArray(request) && (request as Record<string, unknown>).trigger === "exception"
    ? "exception"
    : "explicit";
  const runId = basename(dirname(dirname(dirname(path))));
  const persisted = {
    ogsContractVersion: 2,
    schemaVersion: 1,
    reviewId: decision.reviewId,
    runId,
    round: decision.round,
    lineageId: decision.lineageId,
    branchId: decision.branchId,
    loopIteration: decision.loopIteration,
    stateVersion: decision.stateVersion,
    trigger,
    ...(trigger === "exception" && decision.timedOut ? { exceptionContext: { code: "human_review_timeout" } } : {}),
    status: "resolved" as const,
    decision: {
      action: decision.decision,
      actor: decision.actor ?? "unknown",
      decidedAt: decision.decidedAt,
      round: decision.round,
      lineageId: decision.lineageId,
      branchId: decision.branchId,
      loopIteration: decision.loopIteration,
      stateVersion: decision.stateVersion,
      ...(decision.comment ? { comment: decision.comment } : {}),
      ...(decision.targetRoleId ? { targetRoleId: decision.targetRoleId } : {}),
      ...(decision.scope ? { scope: decision.scope } : {}),
      ...(decision.additionalBudget !== undefined ? { additionalBudget: decision.additionalBudget } : {})
    },
    payload: {
      committedAt: decision.committedAt,
      ...(decision.timedOut ? { timedOut: true } : {}),
      ...(decision.expiredAt ? { expiredAt: decision.expiredAt } : {}),
      ...(decision.principal ? { principal: decision.principal } : {})
    }
  };
  // Validate before opening the destination. A failed schema check must never leave a
  // zero-byte decision file that makes a later reconciliation look permanently complete.
  await validateV2ContractValue(persisted, path);
  // Publish through a unique temporary inode and an atomic hard link. A
  // persistent sidecar lock is deliberately avoided: a process crash must not
  // strand a lock that blocks timeout reconciliation or a later human decision.
  // The destination link is the idempotency gate; only one writer can publish.
  let destination = await stat(path).catch(() => undefined);
  if (destination) {
    // A non-empty destination is the durable CAS winner. Only the historical
    // zero-byte artifact enters recovery, and cleanup is serialized with other
    // zero-byte recovery attempts so a valid concurrent link is never removed.
    if (destination.size !== 0) return false;
    const legacyInode = destination.ino;
    const lockPath = `${path}.lock`;
    const lock = await acquireHumanReviewRecoveryLock(lockPath);
    if (!lock) return false;
    try {
      destination = await stat(path).catch(() => undefined);
      if (!destination || destination.size !== 0 || destination.ino !== legacyInode) return false;
      await unlink(path).catch((error) => {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      });
    } finally {
      await releaseHumanReviewRecoveryLock(lock);
    }
  }
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    const bytes = `${JSON.stringify(persisted, null, 2)}\n`;
    const temporaryHandle = await open(temporaryPath, "wx");
    try {
      await temporaryHandle.writeFile(bytes, "utf8");
      await temporaryHandle.sync();
    } finally {
      await temporaryHandle.close();
    }
    try {
      await link(temporaryPath, path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw error;
    }
  } finally {
    await unlink(temporaryPath).catch(() => undefined);
  }
  return true;
}

const timeoutReconciliationByRun = new Map<string, Promise<Array<{ reviewId: string; action: "pause" | "terminate" }>>>();

export async function reconcileHumanReviewTimeouts(
  runDir: string,
  now = Date.now()
): Promise<Array<{ reviewId: string; action: "pause" | "terminate" }>> {
  const active = timeoutReconciliationByRun.get(runDir);
  if (active) return active;
  const reconciliation = reconcileHumanReviewTimeoutsUnlocked(runDir, now).finally(() => {
    if (timeoutReconciliationByRun.get(runDir) === reconciliation) timeoutReconciliationByRun.delete(runDir);
  });
  timeoutReconciliationByRun.set(runDir, reconciliation);
  return reconciliation;
}

async function reconcileHumanReviewTimeoutsUnlocked(
  runDir: string,
  now: number
): Promise<Array<{ reviewId: string; action: "pause" | "terminate" }>> {
  const timedOut: Array<{ reviewId: string; action: "pause" | "terminate" }> = [];
  const reviewsDir = resolveReviewsDir(runDir);
  let entries: Dirent[];
  try {
    entries = await readdir(reviewsDir, { withFileTypes: true });
  } catch {
    return timedOut;
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".request.json")) continue;
    const reviewId = entry.name.slice(0, -".request.json".length);
    assertSafeHumanReviewId(reviewId);
    const decisionPath = resolve(reviewsDir, `${reviewId}.decision.json`);
    const existingDecision = await loadReviewRecord(decisionPath);
    if (existingDecision) {
      const existingDecisionView = normalizePersistedReview(existingDecision);
      if (existingDecisionView?.timedOut === true) {
        const decision = existingDecisionView;
        const action = decision.decision === "terminate" ? "terminate" : "pause";
        timedOut.push({ reviewId, action });
        const request = await loadReviewRecord(resolve(reviewsDir, entry.name));
        await ensureHumanReviewTimeoutEvent({ runDir, reviewId, action, decision, request });
      }
      continue;
    }
    const request = await loadReviewRecord(resolve(reviewsDir, entry.name));
    if (!request || typeof request !== "object" || Array.isArray(request)) continue;
    const review = normalizePersistedReview(request) ?? {};
    const spec = typeof review.spec === "object" && review.spec !== null && !Array.isArray(review.spec)
      ? review.spec as Record<string, unknown>
      : undefined;
    const timeoutSeconds = typeof spec?.timeoutSeconds === "number" ? spec.timeoutSeconds : undefined;
    const requestedAt = typeof review.requestedAt === "string" ? Date.parse(review.requestedAt) : Number.NaN;
    if (!spec || timeoutSeconds === undefined || timeoutSeconds < 0 || !Number.isFinite(requestedAt)) continue;
    const expiresAtMs = requestedAt + timeoutSeconds * 1000;
    if (now < expiresAtMs) continue;
    const reviewRound = typeof review.round === "number" ? review.round : undefined;
    const reviewLineageId = typeof review.lineageId === "string" ? review.lineageId : undefined;
    const reviewBranchId = typeof review.branchId === "string" ? review.branchId : undefined;
    const reviewLoopIteration = typeof review.loopIteration === "number" ? review.loopIteration : undefined;
    const reviewStateVersion = typeof review.stateVersion === "number" ? review.stateVersion : undefined;
    if (reviewRound === undefined || reviewLineageId === undefined || reviewBranchId === undefined || reviewLoopIteration === undefined || reviewStateVersion === undefined) {
      await ensureHumanReviewBindingRejectedEvent({ runDir, reviewId, request });
      timedOut.push({ reviewId, action: "terminate" });
      continue;
    }
    const expiredAt = new Date(expiresAtMs).toISOString();
    const decision: HumanReviewDecisionRecord = {
      reviewId,
      round: reviewRound,
      lineageId: reviewLineageId,
      branchId: reviewBranchId,
      loopIteration: reviewLoopIteration,
      stateVersion: reviewStateVersion,
      committedAt: new Date(now).toISOString(),
      decidedAt: expiredAt,
      decision: spec.timeoutAction === "terminate" ? "terminate" : "pause",
      timedOut: true,
      expiredAt,
      actor: "ogs-runtime-timeout",
      ...(spec.timeoutAction === "terminate" && (spec.terminateScope === "branch" || spec.terminateScope === "run")
        ? { scope: spec.terminateScope }
        : {})
    };
    if (!(await createReviewDecision(decisionPath, decision))) continue;
    timedOut.push({ reviewId, action: decision.decision as "pause" | "terminate" });
    await ensureHumanReviewTimeoutEvent({ runDir, reviewId, action: decision.decision as "pause" | "terminate", decision, request });
  }
  return timedOut;
}

async function ensureHumanReviewTimeoutEvent(args: {
  runDir: string;
  reviewId: string;
  action: "pause" | "terminate";
  decision: Record<string, unknown>;
  request: unknown;
}): Promise<void> {
  const eventId = `human_review_timeout_recorded:${args.reviewId}`;
  const eventsPath = resolve(args.runDir, "events.ndjson");
  const events = await readFile(eventsPath, "utf8").catch(() => "");
  if (events.split(/\r?\n/).some((line) => {
    if (!line) return false;
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      return parsed.eventId === eventId || parsed.id === eventId;
    } catch {
      return false;
    }
  })) return;
  const requestRecord = typeof args.request === "object" && args.request !== null && !Array.isArray(args.request)
    ? args.request as Record<string, unknown>
    : {};
  const payload = {
    type: "human_review_timeout_recorded",
    at: typeof args.decision.expiredAt === "string" ? args.decision.expiredAt : args.decision.decidedAt,
    reviewId: args.reviewId,
    roleId: requestRecord.roleId,
    branchId: requestRecord.branchId,
    lineageId: requestRecord.lineageId,
    loopIteration: requestRecord.loopIteration,
    action: args.action,
    ...(args.decision.scope ? { scope: args.decision.scope } : {})
  };
  await filesystemArtifactStore.appendRunLifecycleEvent({ runDir: args.runDir, payload: { ...payload, eventId } });
}

async function ensureHumanReviewBindingRejectedEvent(args: {
  runDir: string;
  reviewId: string;
  request: unknown;
}): Promise<void> {
  const eventId = `human_review_decision_rejected:${args.reviewId}:binding-missing`;
  const eventsPath = resolve(args.runDir, "events.ndjson");
  const events = await readFile(eventsPath, "utf8").catch(() => "");
  if (events.split(/\r?\n/).some((line) => {
    if (!line) return false;
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      return parsed.eventId === eventId || parsed.id === eventId;
    } catch {
      return false;
    }
  })) return;
  const requestRecord = normalizePersistedReview(args.request) ?? {};
  const payload = {
    type: RUNTIME_EVENT_HUMAN_REVIEW_DECISION_REJECTED,
    at: new Date().toISOString(),
    reviewId: args.reviewId,
    roleId: requestRecord.roleId,
    branchId: requestRecord.branchId,
    lineageId: requestRecord.lineageId,
    reasonCode: "GRAPH_REVIEW_BINDING_MISSING",
    message: "Human review request is missing the required round, lineageId, branchId, loopIteration, or stateVersion binding."
  };
  await filesystemArtifactStore.appendRunLifecycleEvent({ runDir: args.runDir, payload: { ...payload, eventId } });
}

async function loadReviewRecord(path: string): Promise<unknown | undefined> {
  return tryReadJson(path);
}

export async function listHumanReviews(workdir: string, runId: string): Promise<Record<string, unknown>> {
  const runDir = resolveRunDir(workdir, runId);
  await reconcileHumanReviewTimeouts(runDir);
  const state = await tryReadJson(resolve(runDir, "state.json"));
  const reviewsDir = resolveReviewsDir(runDir);
  let entries: Dirent[];
  try {
    entries = await readdir(reviewsDir, { withFileTypes: true });
  } catch {
    entries = [];
  }
  const reviewIds = new Set<string>();
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    if (entry.name.endsWith(".request.json")) {
      reviewIds.add(assertSafeHumanReviewId(entry.name.slice(0, -".request.json".length)));
    }
    if (entry.name.endsWith(".decision.json")) {
      reviewIds.add(assertSafeHumanReviewId(entry.name.slice(0, -".decision.json".length)));
    }
  }
  const graphState = asGraphStateRecord(state);
  const pendingReviewsById = getPendingReviewsByIdFromGraphState(graphState);
  const reviewHistoryByBranchId = getReviewHistoryByBranchIdFromGraphState(graphState);
  const humanReviewContextByBranchId = getHumanReviewContextByBranchIdFromGraphState(graphState);
  const branchRecordsById = getBranchRecordsFromGraphState(graphState);
  for (const reviewId of Object.keys(pendingReviewsById)) {
    reviewIds.add(assertSafeHumanReviewId(reviewId));
  }

  const reviews = await Promise.all(
    [...reviewIds].sort((left, right) => left.localeCompare(right)).map(async (reviewId) => {
      const [requestSnapshot, decisionSnapshot, timeoutSnapshot] = await Promise.all([
        loadReviewRecord(resolve(reviewsDir, `${reviewId}.request.json`)),
        loadReviewRecord(resolve(reviewsDir, `${reviewId}.decision.json`)),
        loadReviewRecord(resolve(reviewsDir, `${reviewId}.timeout.json`))
      ]);
      const currentState = pendingReviewsById[reviewId];
      const source =
        typeof currentState === "object" && currentState !== null && !Array.isArray(currentState)
          ? currentState
          : typeof requestSnapshot === "object" && requestSnapshot !== null && !Array.isArray(requestSnapshot)
            ? (requestSnapshot as Record<string, unknown>)
            : undefined;
      const branchId = asString(source?.branchId);
      return normalizeReviewProjection({
        reviewId,
        requestSnapshot,
        decisionSnapshot: decisionSnapshot ?? timeoutSnapshot,
        currentState,
        branchRecord: branchId ? branchRecordsById[branchId] : undefined,
        history: branchId ? reviewHistoryByBranchId[branchId] : undefined,
        humanReviewContext: branchId ? humanReviewContextByBranchId[branchId] : undefined
      });
    })
  );
  return {
    runId,
    runDir,
    latestPendingReviewId: getLatestPendingReviewIdFromGraphState(graphState),
    reviews: reviews.sort(compareReviewSnapshots)
  };
}

export async function inspectHumanReview(
  workdir: string,
  runId: string,
  reviewId: string
): Promise<Record<string, unknown>> {
  assertSafeHumanReviewId(reviewId);
  const runDir = resolveRunDir(workdir, runId);
  const detail = await inspectRun(workdir, runId);
  const reviewsDir = resolveReviewsDir(runDir);
  const [requestSnapshot, decisionSnapshot, timeoutSnapshot] = await Promise.all([
    loadReviewRecord(resolve(reviewsDir, `${reviewId}.request.json`)),
    loadReviewRecord(resolve(reviewsDir, `${reviewId}.decision.json`)),
    loadReviewRecord(resolve(reviewsDir, `${reviewId}.timeout.json`))
  ]);
  const graphState = asGraphStateRecord(detail.state) ?? {};
  const currentState =
    typeof graphState.pendingReviewsById === "object" &&
    graphState.pendingReviewsById !== null &&
    !Array.isArray(graphState.pendingReviewsById)
      ? (graphState.pendingReviewsById as Record<string, unknown>)[reviewId]
      : undefined;
  const source =
    typeof currentState === "object" && currentState !== null && !Array.isArray(currentState)
      ? (currentState as Record<string, unknown>)
      : typeof requestSnapshot === "object" && requestSnapshot !== null && !Array.isArray(requestSnapshot)
        ? (requestSnapshot as Record<string, unknown>)
        : undefined;
  const branchId = asString(source?.branchId);
  const historyByBranchId = getReviewHistoryByBranchIdFromGraphState(graphState);
  const humanReviewContextByBranchId = getHumanReviewContextByBranchIdFromGraphState(graphState);
  const branchRecordsById = getBranchRecordsFromGraphState(graphState);
  return {
    runId,
    runDir,
    ...normalizeReviewProjection({
      reviewId,
      requestSnapshot,
      decisionSnapshot: decisionSnapshot ?? timeoutSnapshot,
      currentState,
      branchRecord: branchId ? branchRecordsById[branchId] : undefined,
      history: branchId ? historyByBranchId[branchId] : undefined,
      humanReviewContext: branchId ? humanReviewContextByBranchId[branchId] : undefined
    })
  };
}

export async function recordControlPlaneAudit(args: {
  workdir: string;
  runId: string;
  action: "run.start" | "run.resume" | "run.stop" | "review.decide";
  principal: ControlPlanePrincipal;
}): Promise<void> {
  const runDir = resolveRunDir(args.workdir, args.runId);
  const runStat = await stat(runDir).catch(() => undefined);
  if (!runStat?.isDirectory()) throw new Error(`Run not found: ${args.runId}`);
  await appendFile(resolve(runDir, "events.jsonl"), `${JSON.stringify({
    type: "control.audit",
    id: randomUUID(),
    at: new Date().toISOString(),
    runId: args.runId,
    action: args.action,
    principal: args.principal
  })}\n`, "utf8");
}

export async function writeHumanReviewDecision(args: {
  workdir: string;
  runId: string;
  reviewId: string;
  decision: HumanReviewDecision;
  principal: import("./identity.js").ControlPlanePrincipal;
  comment?: string;
  scope?: "branch" | "run";
  targetRoleId?: string;
  additionalBudget?: number;
}): Promise<Record<string, unknown>> {
  assertSafeHumanReviewId(args.reviewId);
  // Keep the boundary defensive for JavaScript/API callers. Timeout pause is
  // an internal lifecycle action and can never be submitted as a decision.
  if ((args.decision as string) === "pause") {
    throw new Error("V2_REVIEW_PAUSE_INTERNAL_ONLY: pause is a Runtime timeout state, not a user decision; choose approve, rework, reject, continue, or terminate.");
  }
  const currentReview = await inspectHumanReview(args.workdir, args.runId, args.reviewId);
  const currentStatus =
    typeof currentReview.currentStatus === "string" ? currentReview.currentStatus : "unknown";
  if (
    currentReview.requestSnapshot === undefined &&
    currentReview.currentState === undefined &&
    currentReview.decisionSnapshot === undefined
  ) {
    throw new Error(`Review not found: ${args.reviewId}`);
  }
  if (currentStatus === "resolved" || currentStatus === "expired") {
    throw new Error(`Review "${args.reviewId}" is already ${currentStatus}; refusing to overwrite it.`);
  }
  if (currentStatus !== "pending" && currentStatus !== "paused") {
    throw new Error(`Review "${args.reviewId}" is not actionable; currentStatus=${currentStatus}.`);
  }
  const priorDecision =
    typeof currentReview.decisionSnapshot === "object" && currentReview.decisionSnapshot !== null && !Array.isArray(currentReview.decisionSnapshot)
      && !(currentReview.timedOut === true && currentReview.decision === "pause")
      ? currentReview.decisionSnapshot as Record<string, unknown>
      : undefined;
  if (priorDecision) {
    throw new Error(`Review "${args.reviewId}" already has a durable decision; refusing to overwrite it.`);
  }
  const comment = normalizeHumanReviewComment(args.comment);
  const runDetail = await inspectRun(args.workdir, args.runId);
  const resolvedConfig = asRecord(runDetail.resolvedConfig);
  const effectiveConfig = asRecord(resolvedConfig?.effective);
  const roleRepoDir = asString(effectiveConfig?.roleRepoDir);
  const roleId = asString(currentReview.roleId) ?? asString(asRecord(currentReview.currentState)?.roleId);
  if (!roleRepoDir || !roleId) {
    throw new Error(`[IR_CONTRACT_INVALID] Review "${args.reviewId}" has no resolvable Role Contract`);
  }
  const reviewSnapshot = asRecord(currentReview.requestSnapshot) ?? asRecord(currentReview.currentState) ?? {};
  const isLoopBudgetReview = currentReview.kind === "loop_budget" || reviewSnapshot.kind === "loop_budget";
  const rolePackage = await loadRolePackage({ roleId, roleRootDir: roleRepoDir });
  if (isLoopBudgetReview && !["continue", "rework", "reject", "terminate"].includes(args.decision)) {
    throw new Error(
      `[GRAPH_LOOP_BUDGET_DECISION_INVALID] Loop budget review "${args.reviewId}" requires continue, rework, reject, or terminate; received ${args.decision}.`
    );
  }
  const businessAction = args.decision === "approve" || args.decision === "rework" || args.decision === "reject";
  if (!isLoopBudgetReview && businessAction && !rolePackage.manifest.authority.controlActions.includes(args.decision as "approve" | "rework" | "reject")) {
    throw new Error(`[IR_CONTRACT_INVALID] Role ${roleId} does not authorize human review action ${args.decision}`);
  }
  if (args.scope !== undefined && args.decision !== "terminate") {
    throw new Error("--scope is only valid with --decision terminate");
  }
  const effectiveScope =
    args.decision === "terminate"
      ? args.scope ??
        deriveEffectiveTerminateScope({
          requestSnapshot: currentReview.requestSnapshot,
          currentState: currentReview.currentState
        })
      : undefined;
  if (args.decision === "terminate" && effectiveScope === undefined) {
    throw new Error(
      `Review "${args.reviewId}" does not expose a valid terminate scope; expected "branch" or "run".`
    );
  }
  if (args.decision === "terminate" && args.scope !== undefined) {
    const configuredScope = deriveEffectiveTerminateScope({
      requestSnapshot: currentReview.requestSnapshot,
      currentState: currentReview.currentState
    });
    if (configuredScope === undefined || args.scope !== configuredScope) {
      throw new Error(
        `Review "${args.reviewId}" terminate scope mismatch: requested "${args.scope}", configured "${configuredScope ?? "unresolved"}".`
      );
    }
  }
  if (isLoopBudgetReview && args.decision !== "terminate") {
    const loopBudget = asRecord(reviewSnapshot.loopBudget) ?? {};
    const maxAdditionalRounds = typeof loopBudget.maxAdditionalRounds === "number"
      ? loopBudget.maxAdditionalRounds
      : undefined;
    if ((args.decision === "continue" || args.decision === "rework")
      && (!Number.isInteger(args.additionalBudget)
        || (args.additionalBudget as number) <= 0
        || maxAdditionalRounds === undefined
        || (args.additionalBudget as number) > maxAdditionalRounds)) {
      throw new Error(`[GRAPH_LOOP_BUDGET_AUTHORIZATION_INVALID] Decision ${args.decision} must grant 1..${maxAdditionalRounds ?? "configured"} additional rounds.`);
    }
    if (args.decision === "reject" && args.additionalBudget !== undefined) {
      throw new Error("[GRAPH_LOOP_BUDGET_AUTHORIZATION_INVALID] Reject decisions cannot grant additional rounds.");
    }
    const allowedTargets = getLoopBudgetTargetRoleIds({
      targetRoleIds: Array.isArray(loopBudget.targetRoleIds) ? loopBudget.targetRoleIds.filter((value): value is string => typeof value === "string") : [],
      reworkTargetRoleIds: Array.isArray(loopBudget.reworkTargetRoleIds) ? loopBudget.reworkTargetRoleIds.filter((value): value is string => typeof value === "string") : [],
      rejectTargetRoleIds: Array.isArray(loopBudget.rejectTargetRoleIds) ? loopBudget.rejectTargetRoleIds.filter((value): value is string => typeof value === "string") : []
    }, args.decision as "continue" | "rework" | "reject");
    if (allowedTargets.length === 0) {
      const pathLabel = args.decision === "rework" ? "NEEDS_REWORK" : args.decision === "reject" ? "REJECTED" : "budget continuation";
      throw new Error(`[GRAPH_LOOP_BUDGET_TARGET_UNAVAILABLE] Current node declares no ${pathLabel} path for review "${args.reviewId}".`);
    }
    if (!args.targetRoleId || !allowedTargets.includes(args.targetRoleId)) {
      throw new Error(`[GRAPH_LOOP_BUDGET_TARGET_INVALID] Decision ${args.decision} must select one of the declared targets for review "${args.reviewId}".`);
    }
  }

  const runDir = resolveRunDir(args.workdir, args.runId);
  const reviewsDir = resolveReviewsDir(runDir);
  await mkdir(reviewsDir, { recursive: true });
  const reviewBinding = asRecord(currentReview.currentState) ?? asRecord(currentReview.requestSnapshot) ?? {};
  const reviewRound = typeof reviewBinding.round === "number" ? reviewBinding.round : undefined;
  const reviewLineageId = typeof reviewBinding.lineageId === "string" ? reviewBinding.lineageId : undefined;
  const reviewBranchId = typeof reviewBinding.branchId === "string" ? reviewBinding.branchId : undefined;
  const reviewLoopIteration = typeof reviewBinding.loopIteration === "number" ? reviewBinding.loopIteration : undefined;
  const reviewStateVersion = typeof reviewBinding.stateVersion === "number" ? reviewBinding.stateVersion : undefined;
  if (reviewRound === undefined || reviewLineageId === undefined || reviewBranchId === undefined || reviewLoopIteration === undefined || reviewStateVersion === undefined) {
    throw new Error(`[GRAPH_REVIEW_BINDING_MISSING] Review "${args.reviewId}" does not contain the required round, lineageId, branchId, loopIteration, and stateVersion binding.`);
  }
  const record: HumanReviewDecisionRecord = {
    reviewId: args.reviewId,
    round: reviewRound,
    lineageId: reviewLineageId,
    branchId: reviewBranchId,
    loopIteration: reviewLoopIteration,
    stateVersion: reviewStateVersion,
    committedAt: new Date().toISOString(),
    decidedAt: new Date().toISOString(),
    decision: args.decision,
    ...(args.targetRoleId ? { targetRoleId: args.targetRoleId } : {}),
    ...(args.additionalBudget !== undefined ? { additionalBudget: args.additionalBudget } : {}),
    ...(comment ? { comment } : {}),
    actor: args.principal.id,
    principal: args.principal,
    scope: effectiveScope
  };
  const decisionPath = resolve(reviewsDir, `${args.reviewId}.decision.json`);
  if (priorDecision) {
    const persisted = {
      ogsContractVersion: 2,
      schemaVersion: 1,
      reviewId: record.reviewId,
      runId: args.runId,
      round: record.round,
      lineageId: record.lineageId,
      branchId: record.branchId,
      loopIteration: record.loopIteration,
      stateVersion: record.stateVersion,
      trigger: isLoopBudgetReview ? "exception" as const : "explicit" as const,
      status: "resolved" as const,
      decision: {
        action: record.decision,
        actor: record.actor ?? "unknown",
        decidedAt: record.decidedAt,
        round: record.round,
        lineageId: record.lineageId,
        branchId: record.branchId,
        loopIteration: record.loopIteration,
        stateVersion: record.stateVersion,
        ...(record.comment ? { comment: record.comment } : {}),
        ...(record.targetRoleId ? { targetRoleId: record.targetRoleId } : {}),
        ...(record.scope ? { scope: record.scope } : {}),
        ...(record.additionalBudget !== undefined ? { additionalBudget: record.additionalBudget } : {})
      },
      payload: {
        committedAt: record.committedAt,
        ...(record.principal ? { principal: record.principal } : {})
      }
    };
    await validateV2ContractValue(persisted, decisionPath);
    await writeJsonFileAtomic(decisionPath, {
      ...persisted,
    });
  } else if (!(await createReviewDecision(decisionPath, record))) {
    throw new Error(`Review "${args.reviewId}" already has a durable decision; refusing to overwrite it.`);
  }
  await recordControlPlaneAudit({
    workdir: args.workdir,
    runId: args.runId,
    action: "review.decide",
    principal: args.principal
  });
  return {
    runId: args.runId,
    runDir,
    reviewId: args.reviewId,
    decision: record
  };
}

function normalizeIsoTimestamp(value: string): number | undefined {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    return undefined;
  }
  return timestamp;
}

function filterLogRecords(records: Array<Record<string, unknown>>, args: {
  roleId?: string;
  since?: string;
  tail?: number;
}): Array<Record<string, unknown>> {
  let filtered = records;

  if (args.roleId) {
    filtered = filtered.filter((item) => item.roleId === args.roleId);
  }

  if (args.since) {
    const sinceTimestamp = normalizeIsoTimestamp(args.since);
    if (sinceTimestamp === undefined) {
      throw new Error(`Invalid --since timestamp: ${args.since}`);
    }
    filtered = filtered.filter((item) => {
      const at = typeof item.at === "string" ? normalizeIsoTimestamp(item.at) : undefined;
      return at !== undefined && at >= sinceTimestamp;
    });
  }

  if (args.tail !== undefined) {
    filtered = filtered.slice(-args.tail);
  }

  return filtered;
}

async function readLogRecordsFromPath(sourcePath: string, args?: {
  roleId?: string;
  since?: string;
  maxRecords?: number;
  include?: (record: Record<string, unknown>) => boolean;
}): Promise<Array<Record<string, unknown>>> {
  const records: Array<Record<string, unknown>> = [];
  const maxRecords = args?.maxRecords;
  const sinceTimestamp = args?.since ? normalizeIsoTimestamp(args.since) : undefined;
  const lines = createInterface({
    input: createReadStream(sourcePath, { encoding: "utf8" }),
    crlfDelay: Infinity
  });
  for await (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) continue;
    const record = parsed as Record<string, unknown>;
    if (args?.roleId && record.roleId !== args.roleId) continue;
    if (sinceTimestamp !== undefined) {
      const at = typeof record.at === "string" ? normalizeIsoTimestamp(record.at) : undefined;
      if (at === undefined || at < sinceTimestamp) continue;
    }
    if (args?.include && !args.include(record)) continue;
    if (maxRecords === undefined) {
      records.push(record);
    } else {
      records.push(record);
      if (records.length > maxRecords) records.shift();
    }
  }
  return records;
}

export async function requestStop(
  workdir: string,
  runId: string,
  reason?: string,
  principal?: ControlPlanePrincipal
): Promise<Record<string, unknown>> {
  const runDir = resolveRunDir(workdir, runId);
  const runStat = await stat(runDir).catch(() => undefined);
  if (!runStat?.isDirectory()) {
    throw new Error(`Run not found: ${runId}`);
  }
  const request = await filesystemRunStore.requestStop({
    runDir,
    reason
  });
  if (principal) {
    await recordControlPlaneAudit({ workdir, runId, action: "run.stop", principal });
  }
  return {
    runId,
    runDir,
    request
  };
}

export async function loadRunLogs(args: {
  workdir: string;
  runId: string;
  roleId?: string;
  engine?: boolean;
  tail?: number;
  since?: string;
  maxRecords?: number;
}): Promise<Array<Record<string, unknown>>> {
  const runDir = resolveRunDir(args.workdir, args.runId);
  const runStat = await stat(runDir).catch(() => undefined);
  if (!runStat?.isDirectory()) {
    throw new Error(`Run not found: ${args.runId}`);
  }
  if (args.roleId && args.engine) {
    throw new Error("Choose either --engine or --role");
  }
  if (args.since && normalizeIsoTimestamp(args.since) === undefined) {
    throw new Error(`Invalid --since timestamp: ${args.since}`);
  }

  const sourcePath = args.roleId
    ? resolve(runDir, "logs", "roles", `${args.roleId}.ndjson`)
    : resolve(runDir, "logs", "engine.ndjson");
  const maxRecords = args.maxRecords === undefined
    ? undefined
    : Math.min(1000, Math.max(1, Math.floor(args.maxRecords)));
  try {
    return filterLogRecords(await readLogRecordsFromPath(sourcePath, {
      roleId: args.roleId,
      since: args.since,
      maxRecords
    }), args);
  } catch {
    return [];
  }
}

export async function streamRunLogs(args: {
  workdir: string;
  runId: string;
  roleId?: string;
  engine?: boolean;
  tail?: number;
  since?: string;
  pollIntervalMs?: number;
  onRecord: (record: Record<string, unknown>) => void | Promise<void>;
}): Promise<void> {
  const pollIntervalMs = args.pollIntervalMs ?? 250;
  let emittedCount = 0;

  while (true) {
    const records = await loadRunLogs(args);
    const nextRecords = records.slice(emittedCount);
    for (const record of nextRecords) {
      await args.onRecord(record);
    }
    emittedCount = records.length;

    const detail = await inspectRun(args.workdir, args.runId);
    const summary =
      typeof detail.summary === "object" &&
      detail.summary !== null &&
      !Array.isArray(detail.summary)
        ? (detail.summary as { status?: string })
        : undefined;
    const state =
      typeof detail.state === "object" &&
      detail.state !== null &&
      !Array.isArray(detail.state)
        ? (detail.state as { graphState?: { status?: string } })
        : undefined;
    const status = summary?.status ?? state?.graphState?.status;
    if (status && status !== "running" && status !== "stopping") {
      return;
    }

    await new Promise((resolvePromise) => setTimeout(resolvePromise, pollIntervalMs));
  }
}

export async function createProjectFromTemplate(args: {
  parentDir: string;
  name: string;
  templateId: ProjectTemplateId;
  targetDir?: string;
}): Promise<string> {
  const projectDir = resolve(args.parentDir, args.name);
  await mkdir(projectDir, { recursive: true });
  await ensureProjectSkeleton({
    workdir: projectDir,
    projectName: args.name,
    targetDir: args.targetDir ? resolve(projectDir, args.targetDir) : undefined
  });
  const template = await scaffoldProjectTemplate({
    workdir: projectDir,
    templateId: args.templateId
  });
  await syncProjectModels({
    workdir: projectDir,
    systemPath: "system.mmd",
    strategy: template.modelSeedStrategy
  });
  if (template.syncDependencies) {
    await syncProjectDependencies({
      workdir: projectDir,
      systemPath: "system.mmd"
    });
  }
  await rebuildRunsIndex(projectDir);
  return projectDir;
}
