import { createHash, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { appendFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

import { designDigest, validateSystemDesign } from "./change-set.js";
import { exportDesignToMermaid } from "./mermaid.js";
import { systemDesignPath } from "./store.js";
import type { DesignValidationResult, SystemDesignDocument } from "./types.js";
import { acquireProjectWriteLock } from "../runtime/project-run-lock.js";

const execFileAsync = promisify(execFile);
const PROPOSAL_ID_PATTERN = /^p_[A-Za-z0-9_-]{16,64}$/;
const SHA_PATTERN = /^[0-9a-f]{40}$/i;
const DESIGN_PATH = "system.design.json";

export type ProposalStatus = "ready" | "accepted" | "applied" | "rejected" | "expired" | "stale" | "undone";

export type ProposalManifest = {
  schemaVersion: 1;
  proposalId: string;
  sessionId: string;
  workspaceId: string;
  targetDraftId: string;
  targetDesignPath: string;
  parentCommit: string;
  candidateCommit: string;
  baseRevision: number;
  draftRevisionLabel?: string;
  baseDigest: string;
  validationInputDigest: string;
  permissionFingerprint: string;
  promptVersion: string;
  status: ProposalStatus;
  changeSource: "user" | "model" | "mixed";
  createdAt: string;
  expiresAt: string;
  changedPaths: string[];
  validationStatus: "passed" | "failed" | "warning";
  riskLabel: "low" | "medium" | "high";
  userViewPath: "user-view.json";
  businessDiffPath: "business-diff.json";
  candidatePath: "candidate/system.design.json";
  validationPath: "validation.json";
  stableCommit?: string;
  modelCapabilityFingerprint?: string;
  acceptedAt?: string;
  appliedCommit?: string;
  appliedAt?: string;
  undoCommit?: string;
  undoneAt?: string;
};

export type UserAuthoringView = {
  goal: string;
  intentOptions: Array<Record<string, unknown>>;
  roles: Array<Record<string, unknown>>;
  flows: Array<Record<string, unknown>>;
  outputs: string[];
  permissionsSummary: string[];
  reviewPoints: string[];
  changes: Array<Record<string, unknown>>;
  riskLabel: "low" | "medium" | "high";
  nextActions: string[];
  proposalId: string;
  expiresAt: string;
};

export type CreateProposalInput = {
  workdir: string;
  workspaceId: string;
  targetDraftId: string;
  targetDesignPath?: string;
  sessionId?: string;
  parentCommit?: string;
  baseRevision: number;
  baseDigest: string;
  validationInputDigest: string;
  permissionFingerprint: string;
  promptVersion: string;
  candidate: SystemDesignDocument;
  userView: UserAuthoringView | Record<string, unknown>;
  businessDiff: unknown;
  validation: unknown;
  changeSource?: ProposalManifest["changeSource"];
  riskLabel?: ProposalManifest["riskLabel"];
  expiresInMs?: number;
  modelCapabilityFingerprint?: string;
};

export type ProposalApplyResult = {
  manifest: ProposalManifest;
  commit: string;
  design: SystemDesignDocument;
  digest: string;
};

export type ProposalBusinessDiff = {
  added: Array<Record<string, unknown>>;
  removed: Array<Record<string, unknown>>;
  changed: Array<Record<string, unknown>>;
  impact: string[];
};

export type ProposalWorkingState = {
  sessionId: string;
  mode?: string;
  message?: string;
  goal?: string;
  updatedAt: string;
  candidate?: SystemDesignDocument;
  userView?: Record<string, unknown>;
  businessDiff?: ProposalBusinessDiff | Record<string, unknown>;
  validation?: unknown;
};

export function proposalFingerprint(value: unknown): string {
  return `sha256:${createHash("sha256").update(canonicalJson(value)).digest("hex")}`;
}

export async function proposalPermissionFingerprint(workdir: string): Promise<string> {
  const executionBindings = await readFile(resolve(workdir, ".ogs", "execution-bindings.json"), "utf8").catch(() => "");
  const modelCatalog = await readFile(resolve(workdir, ".ogs", "model-catalog.json"), "utf8").catch(() => "");
  const laws = await readFile(resolve(workdir, ".ogs", "laws.json"), "utf8").catch(() => "");
  return proposalFingerprint({
    executionBindings,
    ...(modelCatalog ? { modelCatalog } : {}),
    ...(laws ? { laws } : {}),
    policy: "ogs-default-authoring"
  });
}

/** Fingerprint the model and execution capability inputs used to create a proposal. */
export async function proposalModelCapabilityFingerprint(workdir: string): Promise<string> {
  const executionBindings = await readFile(resolve(workdir, ".ogs", "execution-bindings.json"), "utf8").catch(() => "");
  const modelCatalog = await readFile(resolve(workdir, ".ogs", "model-catalog.json"), "utf8").catch(() => "");
  return proposalFingerprint({ executionBindings, modelCatalog });
}

export function defaultProposalWorkspaceId(workdir: string): string {
  return proposalFingerprint({ root: resolve(workdir) });
}

export const DEFAULT_PROPOSAL_DRAFT_ID = "active-draft";

function proposalRoot(workdir: string): string {
  return resolve(workdir, ".ogs", "nl2ogs", "proposals");
}

function workingRoot(workdir: string): string {
  return resolve(workdir, ".ogs", "nl2ogs", "working");
}

function proposalDir(workdir: string, proposalId: string): string {
  assertProposalId(proposalId);
  return resolve(proposalRoot(workdir), proposalId);
}

function assertProposalId(proposalId: string): void {
  if (!PROPOSAL_ID_PATTERN.test(proposalId)) throw new Error("PROPOSAL_ID_INVALID");
}

function assertDesignPath(value: string | undefined): string {
  const path = value || DESIGN_PATH;
  if (path !== DESIGN_PATH || isAbsolute(path) || path.includes("\\") || path.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("PROPOSAL_TARGET_DESIGN_PATH_INVALID");
  }
  return path;
}

function assertDigest(value: string, field: string): void {
  if (!/^sha256:[0-9a-f]{64}$/i.test(value) && !/^[0-9a-f]{64}$/i.test(value)) throw new Error(`${field}_INVALID`);
}

function canonicalJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function git(workdir: string, args: string[]): Promise<string> {
  const result = await execFileAsync("git", ["-C", resolve(workdir), ...args], { maxBuffer: 4 * 1024 * 1024 });
  return String(result.stdout).trim();
}

async function currentHead(workdir: string): Promise<string> {
  const head = await git(workdir, ["rev-parse", "HEAD"]);
  if (!SHA_PATTERN.test(head)) throw new Error("WORKSPACE_HEAD_INVALID");
  return head;
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, canonicalJson(value), "utf8");
}

function createProposalId(): string {
  return `p_${Date.now().toString(36)}_${randomBytes(10).toString("base64url")}`;
}

async function readManifest(workdir: string, proposalId: string): Promise<ProposalManifest> {
  const path = resolve(proposalDir(workdir, proposalId), "manifest.json");
  const value = JSON.parse(await readFile(path, "utf8")) as Partial<ProposalManifest>;
  if (value.schemaVersion !== 1 || value.proposalId !== proposalId || !value.workspaceId || !value.targetDraftId || value.targetDesignPath !== DESIGN_PATH) {
    throw new Error("PROPOSAL_MANIFEST_INVALID");
  }
  if (!SHA_PATTERN.test(value.parentCommit || "") || !SHA_PATTERN.test(value.candidateCommit || "")) throw new Error("PROPOSAL_COMMIT_INVALID");
  if (typeof value.baseRevision !== "number" || !Number.isInteger(value.baseRevision) || value.baseRevision < 0) throw new Error("PROPOSAL_BASE_REVISION_INVALID");
  assertDigest(value.baseDigest || "", "PROPOSAL_BASE_DIGEST");
  return value as ProposalManifest;
}

async function withApplyLock<T>(workdir: string, action: () => Promise<T>): Promise<T> {
  const lock = await acquireProjectWriteLock(workdir, "nl2ogs-proposal");
  try {
    return await action();
  } finally {
    await lock.release();
  }
}

export function proposalPath(workdir: string, proposalId: string): string {
  return proposalDir(workdir, proposalId);
}

export function proposalWorkingPath(workdir: string): string {
  return workingRoot(workdir);
}

export async function writeProposalWorkingState(workdir: string, state: ProposalWorkingState): Promise<void> {
  const root = workingRoot(workdir);
  await mkdir(resolve(root, "candidate"), { recursive: true });
  await writeJson(resolve(root, "session.json"), {
    sessionId: state.sessionId,
    ...(state.mode ? { mode: state.mode } : {}),
    ...(state.message ? { message: state.message } : {}),
    ...(state.goal ? { goal: state.goal } : {}),
    updatedAt: state.updatedAt
  });
  if (state.candidate) await writeJson(resolve(root, "candidate", DESIGN_PATH), state.candidate);
  if (state.userView) await writeJson(resolve(root, "user-view.json"), state.userView);
  if (state.businessDiff) await writeJson(resolve(root, "business-diff.json"), state.businessDiff);
  if (state.validation !== undefined) await writeJson(resolve(root, "validation.json"), state.validation);
}

export async function readProposalWorkingState(workdir: string): Promise<ProposalWorkingState | null> {
  try {
    const session = JSON.parse(await readFile(resolve(workingRoot(workdir), "session.json"), "utf8")) as ProposalWorkingState;
    const candidate = await readFile(resolve(workingRoot(workdir), "candidate", DESIGN_PATH), "utf8")
      .then((value) => JSON.parse(value) as SystemDesignDocument)
      .catch(() => undefined);
    const userView = await readFile(resolve(workingRoot(workdir), "user-view.json"), "utf8")
      .then((value) => JSON.parse(value) as Record<string, unknown>)
      .catch(() => undefined);
    const businessDiff = await readFile(resolve(workingRoot(workdir), "business-diff.json"), "utf8")
      .then((value) => JSON.parse(value) as Record<string, unknown>)
      .catch(() => undefined);
    const validation = await readFile(resolve(workingRoot(workdir), "validation.json"), "utf8")
      .then((value) => JSON.parse(value) as unknown)
      .catch(() => undefined);
    return { ...session, ...(candidate ? { candidate } : {}), ...(userView ? { userView } : {}), ...(businessDiff ? { businessDiff } : {}), ...(validation !== undefined ? { validation } : {}) };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === "ENOENT") return null;
    throw error;
  }
}

export function normalizeProposalBusinessDiff(value: unknown): ProposalBusinessDiff {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const list = (key: string): Array<Record<string, unknown>> => Array.isArray(source[key])
    ? (source[key] as unknown[]).map((item) => {
        const record = item && typeof item === "object" && !Array.isArray(item) ? item as Record<string, unknown> : {};
        return {
          ...(typeof record.kind === "string" ? { kind: record.kind } : {}),
          ...(typeof record.label === "string" ? { label: record.label } : {}),
          ...(typeof record.summary === "string" ? { summary: record.summary } : {}),
          ...(typeof record.from === "string" ? { from: record.from } : {}),
          ...(typeof record.to === "string" ? { to: record.to } : {})
        };
      })
    : [];
  return {
    added: list("added"),
    removed: list("removed"),
    changed: list("changed"),
    impact: Array.isArray(source.impact) ? source.impact.filter((item): item is string => typeof item === "string") : []
  };
}

function businessDesignDiff(left: SystemDesignDocument, right: SystemDesignDocument): ProposalBusinessDiff {
  const added: Array<Record<string, unknown>> = [];
  const removed: Array<Record<string, unknown>> = [];
  const changed: Array<Record<string, unknown>> = [];
  const impact: string[] = [];
  const leftSeats = left.seats ?? {};
  const rightSeats = right.seats ?? {};
  const title = (seat: { title?: string }, fallback: string): string => seat.title && seat.title.trim() ? seat.title : fallback;
  for (const seatId of Object.keys(rightSeats).sort()) {
    if (!leftSeats[seatId]) added.push({ kind: "role", label: "Team role", summary: `Added role: ${title(rightSeats[seatId], "Team role")}` });
    else if (canonicalJson(leftSeats[seatId]) !== canonicalJson(rightSeats[seatId])) changed.push({ kind: "role", label: "Team role", summary: `Updated role: ${title(rightSeats[seatId], "Team role")}` });
  }
  for (const seatId of Object.keys(leftSeats).sort()) {
    if (!rightSeats[seatId]) removed.push({ kind: "role", label: "Team role", summary: `Removed role: ${title(leftSeats[seatId], "Team role")}` });
  }
  const transitionKey = (item: { fromSeatId: string; toSeatId: string; eventType: string }): string => `${item.fromSeatId}:${item.toSeatId}:${item.eventType}`;
  const leftTransitions = new Map((left.transitions ?? []).map((item) => [transitionKey(item), item]));
  const rightTransitions = new Map((right.transitions ?? []).map((item) => [transitionKey(item), item]));
  for (const [key] of rightTransitions) {
    if (!leftTransitions.has(key)) added.push({ kind: "flow", label: "Team relationship", summary: "Added a team relationship" });
  }
  for (const key of leftTransitions.keys()) {
    if (!rightTransitions.has(key)) removed.push({ kind: "flow", label: "Team relationship", summary: "Removed a team relationship" });
  }
  if (left.intent.objective !== right.intent.objective) {
    changed.push({ kind: "intent", label: "Goal", summary: "Updated the team goal" });
    impact.push("Affects the team goal");
  }
  if (canonicalJson(left.intent.outputs ?? []) !== canonicalJson(right.intent.outputs ?? [])) {
    changed.push({ kind: "output", label: "Deliverable", summary: "Updated the final deliverable" });
    impact.push("Affects the final deliverable");
  }
  return { added, removed, changed, impact: [...new Set(impact)] };
}
export async function createProposal(args: CreateProposalInput): Promise<{ manifest: ProposalManifest; userView: UserAuthoringView | Record<string, unknown> }> {
  const targetDesignPath = assertDesignPath(args.targetDesignPath);
  if (!args.workspaceId || !args.targetDraftId) throw new Error("PROPOSAL_TARGET_REQUIRED");
  if (!Number.isInteger(args.baseRevision) || args.baseRevision < 0) throw new Error("PROPOSAL_BASE_REVISION_INVALID");
  assertDigest(args.baseDigest, "PROPOSAL_BASE_DIGEST");
  assertDigest(args.validationInputDigest, "PROPOSAL_VALIDATION_INPUT_DIGEST");
  assertDigest(args.permissionFingerprint, "PROPOSAL_PERMISSION_FINGERPRINT");
  const validation = validateSystemDesign(args.candidate);
  if (!validation.ok) throw new Error(`PROPOSAL_CANDIDATE_INVALID:${validation.diagnostics.map((item) => item.code).join(",")}`);
  const parentCommit = args.parentCommit || await currentHead(args.workdir);
  if (!SHA_PATTERN.test(parentCommit)) throw new Error("PROPOSAL_PARENT_COMMIT_INVALID");
  const proposalId = createProposalId();
  const dir = proposalDir(args.workdir, proposalId);
  const candidateDir = resolve(dir, "candidate");
  await mkdir(candidateDir, { recursive: true });
  const candidatePath = resolve(candidateDir, targetDesignPath);
  await writeJson(candidatePath, args.candidate);
  await writeJson(resolve(dir, "user-view.json"), { ...args.userView, proposalId });
  await writeJson(resolve(dir, "business-diff.json"), normalizeProposalBusinessDiff(args.businessDiff));
  await writeJson(resolve(dir, "validation.json"), args.validation);
  const worktreePath = resolve(dir, "worktree");
  await git(args.workdir, ["worktree", "add", "--detach", worktreePath, parentCommit]);
  let candidateCommit: string;
  try {
    await mkdir(dirname(resolve(worktreePath, targetDesignPath)), { recursive: true });
    await writeJson(resolve(worktreePath, targetDesignPath), args.candidate);
    await writeFile(resolve(worktreePath, "system.mmd"), exportDesignToMermaid(args.candidate), "utf8");
    await git(worktreePath, ["add", "--", targetDesignPath, "system.mmd"]);
    await execFileAsync("git", ["-C", worktreePath, "-c", "user.name=OGS NL2OGS", "-c", "user.email=nl2ogs@localhost", "commit", "-m", `NL2OGS proposal ${proposalId}`, "-m", `Change-Source: ${args.changeSource || "mixed"}\nProposal-Id: ${proposalId}\nParent-Commit: ${parentCommit}\nValidation: passed`], { maxBuffer: 4 * 1024 * 1024 });
    candidateCommit = await git(worktreePath, ["rev-parse", "HEAD"]);
    await git(args.workdir, ["update-ref", `refs/ogs/nl2ogs/proposals/${proposalId}/candidate`, candidateCommit]);
  } finally {
    await git(args.workdir, ["worktree", "remove", "--force", worktreePath]).catch(() => undefined);
  }
  const now = Date.now();
  const manifest: ProposalManifest = {
    schemaVersion: 1,
    proposalId,
    sessionId: args.sessionId || `nl2ogs-${proposalId}`,
    workspaceId: args.workspaceId,
    targetDraftId: args.targetDraftId,
    targetDesignPath,
    parentCommit,
    candidateCommit,
    baseRevision: args.baseRevision,
    draftRevisionLabel: `draft-revision-${args.baseRevision}`,
    baseDigest: args.baseDigest,
    validationInputDigest: args.validationInputDigest,
    permissionFingerprint: args.permissionFingerprint,
    promptVersion: args.promptVersion,
    status: "ready",
    changeSource: args.changeSource || "mixed",
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + (args.expiresInMs ?? 60 * 60 * 1000)).toISOString(),
    changedPaths: [targetDesignPath, "system.mmd"],
    validationStatus: "passed",
    riskLabel: args.riskLabel || "low",
    userViewPath: "user-view.json",
    businessDiffPath: "business-diff.json",
    candidatePath: "candidate/system.design.json",
    validationPath: "validation.json"
  };
  if (args.modelCapabilityFingerprint) manifest.modelCapabilityFingerprint = args.modelCapabilityFingerprint;
  await writeJson(resolve(dir, "manifest.json"), manifest);
  return { manifest, userView: { ...args.userView, proposalId } };
}

async function createStableProposalCommit(workdir: string, manifest: ProposalManifest): Promise<string> {
  const stableWorktree = resolve(proposalDir(workdir, manifest.proposalId), "stable-worktree");
  await git(workdir, ["worktree", "add", "--detach", stableWorktree, manifest.candidateCommit]);
  try {
    await execFileAsync("git", ["-C", stableWorktree, "-c", "user.name=OGS NL2OGS", "-c", "user.email=nl2ogs@localhost", "commit", "--allow-empty", "-m", `NL2OGS accept ${manifest.proposalId}`, "-m", `Proposal-Id: ${manifest.proposalId}\nParent-Commit: ${manifest.parentCommit}\nValidation: passed`], { maxBuffer: 4 * 1024 * 1024 });
    const stableCommit = await git(stableWorktree, ["rev-parse", "HEAD"]);
    await git(workdir, ["update-ref", `refs/ogs/nl2ogs/proposals/${manifest.proposalId}/stable`, stableCommit]);
    return stableCommit;
  } finally {
    await git(workdir, ["worktree", "remove", "--force", stableWorktree]).catch(() => undefined);
  }
}

export async function acceptProposal(workdir: string, proposalId: string): Promise<ProposalManifest> {
  return withApplyLock(workdir, async () => {
    const manifest = await loadProposal(workdir, proposalId);
    if (manifest.status !== "ready") throw new Error(`PROPOSAL_NOT_ACCEPTABLE:${manifest.status}`);
    manifest.stableCommit = await createStableProposalCommit(workdir, manifest);
    manifest.status = "accepted";
    manifest.acceptedAt = new Date().toISOString();
    await writeJson(resolve(proposalDir(workdir, proposalId), "manifest.json"), manifest);
    return manifest;
  });
}

export async function loadProposal(workdir: string, proposalId: string): Promise<ProposalManifest> {
  const manifest = await readManifest(workdir, proposalId);
  if (Date.parse(manifest.expiresAt) <= Date.now() && manifest.status === "ready") {
    manifest.status = "expired";
    await writeJson(resolve(proposalDir(workdir, proposalId), "manifest.json"), manifest);
  }
  return manifest;
}

export async function applyProposal(args: {
  workdir: string;
  proposalId: string;
  workspaceId: string;
  targetDraftId: string;
  targetDesignPath?: string;
  currentRevision: number;
  currentDigest: string;
  permissionFingerprint: string;
  validationInputDigest: string;
  promptVersion?: string;
  modelCapabilityFingerprint?: string;
}): Promise<ProposalApplyResult> {
  return withApplyLock(args.workdir, async () => {
    const manifest = await loadProposal(args.workdir, args.proposalId);
    const targetDesignPath = assertDesignPath(args.targetDesignPath);
    if (manifest.status !== "ready" && manifest.status !== "accepted") throw new Error(`PROPOSAL_NOT_APPLICABLE:${manifest.status}`);
    if (manifest.workspaceId !== args.workspaceId || manifest.targetDraftId !== args.targetDraftId || manifest.targetDesignPath !== targetDesignPath) throw new Error("PROPOSAL_TARGET_MISMATCH");
    if (manifest.baseRevision !== args.currentRevision || manifest.baseDigest !== args.currentDigest) throw new Error("PROPOSAL_DRAFT_CONFLICT");
    if (manifest.permissionFingerprint !== args.permissionFingerprint) throw new Error("PROPOSAL_PERMISSION_CHANGED");
    if (manifest.validationInputDigest !== args.validationInputDigest) throw new Error("PROPOSAL_VALIDATION_INPUT_CHANGED");
    if (manifest.promptVersion && args.promptVersion && manifest.promptVersion !== args.promptVersion) throw new Error("PROPOSAL_PROMPT_VERSION_CHANGED");
    if (manifest.modelCapabilityFingerprint && args.modelCapabilityFingerprint && manifest.modelCapabilityFingerprint !== args.modelCapabilityFingerprint) throw new Error("PROPOSAL_MODEL_CAPABILITY_CHANGED");
    const head = await currentHead(args.workdir);
    if (head !== manifest.parentCommit) throw new Error("PROPOSAL_HEAD_STALE");
    try {
      await git(args.workdir, ["merge-base", "--is-ancestor", manifest.parentCommit, manifest.candidateCommit]);
    } catch {
      throw new Error("PROPOSAL_CANDIDATE_PARENT_MISMATCH");
    }
    const sourceCommit = manifest.stableCommit || manifest.candidateCommit;
    const candidateRaw = await git(args.workdir, ["show", `${sourceCommit}:${targetDesignPath}`]);
    const candidateMermaid = await git(args.workdir, ["show", `${sourceCommit}:system.mmd`]);
    const design = JSON.parse(candidateRaw) as SystemDesignDocument;
    const validation: DesignValidationResult = validateSystemDesign(design);
    if (!validation.ok) throw new Error("PROPOSAL_CANDIDATE_INVALID");
    await writeJson(systemDesignPath(args.workdir), design);
    await writeFile(resolve(args.workdir, "system.mmd"), candidateMermaid, "utf8");
    await git(args.workdir, ["add", "--", targetDesignPath, "system.mmd"]);
    await execFileAsync("git", ["-C", args.workdir, "-c", "user.name=OGS NL2OGS", "-c", "user.email=nl2ogs@localhost", "commit", "-m", `NL2OGS apply ${manifest.proposalId}`, "-m", `Proposal-Id: ${manifest.proposalId}\nParent-Commit: ${manifest.parentCommit}\nRisk-Label: ${manifest.riskLabel}\nValidation: ${manifest.validationStatus}`], { maxBuffer: 4 * 1024 * 1024 });
    const commit = await currentHead(args.workdir);
    manifest.status = "applied";
    manifest.appliedCommit = commit;
    manifest.appliedAt = new Date().toISOString();
    await writeJson(resolve(proposalDir(args.workdir, args.proposalId), "manifest.json"), manifest);
    await appendFile(resolve(args.workdir, ".ogs", "nl2ogs", "audit.ndjson"), `${JSON.stringify({ event: "proposal.applied", proposalId: manifest.proposalId, parentCommit: manifest.parentCommit, appliedCommit: commit, at: manifest.appliedAt })}\n`, "utf8");
    return { manifest, commit, design, digest: designDigest(design) };
  });
}

export async function undoProposal(workdir: string, proposalId: string): Promise<{ manifest: ProposalManifest; commit: string }> {
  return withApplyLock(workdir, async () => {
    const manifest = await loadProposal(workdir, proposalId);
    if (manifest.status !== "applied" || !manifest.appliedCommit) throw new Error(`PROPOSAL_NOT_UNDOABLE:${manifest.status}`);
    const head = await currentHead(workdir);
    if (head !== manifest.appliedCommit) throw new Error("PROPOSAL_UNDO_HEAD_STALE");
    await execFileAsync("git", ["-C", workdir, "revert", "--no-edit", manifest.appliedCommit], { maxBuffer: 4 * 1024 * 1024 });
    const commit = await currentHead(workdir);
    manifest.status = "undone";
    manifest.undoCommit = commit;
    manifest.undoneAt = new Date().toISOString();
    await writeJson(resolve(proposalDir(workdir, proposalId), "manifest.json"), manifest);
    await appendFile(resolve(workdir, ".ogs", "nl2ogs", "audit.ndjson"), `${JSON.stringify({ event: "proposal.undone", proposalId: manifest.proposalId, appliedCommit: manifest.appliedCommit, undoCommit: commit, at: manifest.undoneAt })}\n`, "utf8");
    return { manifest, commit };
  });
}

export async function restoreProposalVersion(args: { workdir: string; sourceCommit: string; summary?: string }): Promise<{ commit: string; design: SystemDesignDocument; digest: string }> {
  return withApplyLock(args.workdir, async () => {
    if (!SHA_PATTERN.test(args.sourceCommit)) throw new Error("PROPOSAL_SOURCE_COMMIT_INVALID");
    const raw = await git(args.workdir, ["show", `${args.sourceCommit}:${DESIGN_PATH}`]);
    const mermaid = await git(args.workdir, ["show", `${args.sourceCommit}:system.mmd`]);
    const design = JSON.parse(raw) as SystemDesignDocument;
    const validation = validateSystemDesign(design);
    if (!validation.ok) throw new Error("PROPOSAL_RESTORE_CANDIDATE_INVALID");
    const current = await currentHead(args.workdir);
    await writeJson(systemDesignPath(args.workdir), design);
    await writeFile(resolve(args.workdir, "system.mmd"), mermaid, "utf8");
    await git(args.workdir, ["add", "--", DESIGN_PATH, "system.mmd"]);
    await execFileAsync("git", ["-C", args.workdir, "-c", "user.name=OGS NL2OGS", "-c", "user.email=nl2ogs@localhost", "commit", "-m", args.summary || `NL2OGS restore ${args.sourceCommit.slice(0, 12)}`, "-m", `Source-Commit: ${args.sourceCommit}`], { maxBuffer: 4 * 1024 * 1024 });
    const commit = await currentHead(args.workdir);
    await appendFile(resolve(args.workdir, ".ogs", "nl2ogs", "audit.ndjson"), `${JSON.stringify({ event: "proposal.restored", sourceCommit: args.sourceCommit, parentCommit: current, restoreCommit: commit, at: new Date().toISOString() })}\n`, "utf8");
    return { commit, design, digest: designDigest(design) };
  });
}

export async function readProposalUserView(workdir: string, proposalId: string): Promise<UserAuthoringView | Record<string, unknown>> {
  await loadProposal(workdir, proposalId);
  return JSON.parse(await readFile(resolve(proposalDir(workdir, proposalId), "user-view.json"), "utf8")) as UserAuthoringView;
}

export async function compareProposalVersions(workdir: string, leftProposalId: string, rightProposalId: string): Promise<{ left: string; right: string; changed: boolean; businessDiff: ProposalBusinessDiff; statuses: { left: ProposalStatus; right: ProposalStatus } }> {
  const left = await loadProposal(workdir, leftProposalId);
  const right = await loadProposal(workdir, rightProposalId);
  const leftDesign = JSON.parse(await git(workdir, ["show", `${left.stableCommit || left.candidateCommit}:${DESIGN_PATH}`])) as SystemDesignDocument;
  const rightDesign = JSON.parse(await git(workdir, ["show", `${right.stableCommit || right.candidateCommit}:${DESIGN_PATH}`])) as SystemDesignDocument;
  const businessDiff = businessDesignDiff(leftDesign, rightDesign);
  return {
    left: left.candidateCommit,
    right: right.candidateCommit,
    changed: designDigest(leftDesign) !== designDigest(rightDesign),
    businessDiff,
    statuses: { left: left.status, right: right.status }
  };
}

export async function listProposals(workdir: string): Promise<ProposalManifest[]> {
  const entries = await readdir(proposalRoot(workdir), { withFileTypes: true }).catch(() => []);
  const manifests: ProposalManifest[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !PROPOSAL_ID_PATTERN.test(entry.name)) continue;
    try { manifests.push(await loadProposal(workdir, entry.name)); } catch { /* ignore corrupt entries in the user list */ }
  }
  return manifests.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

