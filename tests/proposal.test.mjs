import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import {
  applyProposal,
  acceptProposal,
  compareProposalVersions,
  createEmptySystemDesign,
  createProposal,
  designDigest,
  loadProposal,
  readProposalWorkingState,
  undoProposal,
  writeProposalWorkingState,
  saveSystemDesign
} from "../dist/design/index.js";

const execFileAsync = promisify(execFile);

async function git(cwd, args) {
  const result = await execFileAsync("git", ["-C", cwd, ...args]);
  return String(result.stdout).trim();
}

function validDesign() {
  const design = createEmptySystemDesign({ systemId: "test.proposal" });
  const seat = {
    seatId: "researcher",
    title: "Researcher",
    responsibility: "Research the topic",
    rolePackageRef: "demo-analyst",
    binding: { kind: "harness", harnessTemplate: "harness.default" }
  };
  design.seats.researcher = seat;
  design.bindings.researcher = seat.binding;
  design.transitions = [
    { transitionId: "start-research", fromSeatId: "__system_start__", toSeatId: "researcher", eventType: "START" },
    { transitionId: "research-end", fromSeatId: "researcher", toSeatId: "__system_end__", eventType: "DONE" }
  ];
  return design;
}

async function makeRepo() {
  const workdir = await mkdtemp(join(tmpdir(), "ogs-proposal-"));
  await mkdir(join(workdir, ".ogs"), { recursive: true });
  await git(workdir, ["init", "-q"]);
  await git(workdir, ["config", "user.name", "Test"]);
  await git(workdir, ["config", "user.email", "test@example.invalid"]);
  await saveSystemDesign(workdir, validDesign());
  await git(workdir, ["add", "system.design.json"]);
  await git(workdir, ["commit", "-qm", "initial design"]);
  return workdir;
}

test("file Proposal stores a candidate commit and applies only to its target Draft", async () => {
  const workdir = await makeRepo();
  const current = validDesign();
  const candidate = structuredClone(current);
  candidate.intent.objective = "Complete customer research";
  const parentCommit = await git(workdir, ["rev-parse", "HEAD"]);
  const result = await createProposal({
    workdir,
    workspaceId: "workspace-1",
    targetDraftId: "draft-1",
    sessionId: "session-1",
    parentCommit,
    baseRevision: current.revision,
    baseDigest: designDigest(current),
    validationInputDigest: `sha256:${"1".repeat(64)}`,
    permissionFingerprint: `sha256:${"2".repeat(64)}`,
    promptVersion: "ogs.nl2ogs.v1",
    candidate,
    userView: { goal: "Complete research", riskLabel: "low" },
    businessDiff: { changed: ["objective"] },
    validation: { ok: true }
  });
  assert.equal(result.manifest.status, "ready");
  assert.equal(result.manifest.baseRevision, 0);
  assert.equal(result.manifest.targetDraftId, "draft-1");
  assert.equal(result.manifest.targetDesignPath, "system.design.json");
  const loaded = await loadProposal(workdir, result.manifest.proposalId);
  assert.equal(loaded.candidateCommit.length, 40);
  const applied = await applyProposal({
    workdir,
    proposalId: result.manifest.proposalId,
    workspaceId: "workspace-1",
    targetDraftId: "draft-1",
    currentRevision: 0,
    currentDigest: designDigest(current),
    permissionFingerprint: `sha256:${"2".repeat(64)}`,
    validationInputDigest: `sha256:${"1".repeat(64)}`
  });
  assert.equal(applied.design.intent.objective, "Complete customer research");
  assert.equal(applied.manifest.status, "applied");
  await assert.rejects(
    () => applyProposal({
      workdir,
      proposalId: result.manifest.proposalId,
      workspaceId: "workspace-1",
      targetDraftId: "other-draft",
      currentRevision: 0,
      currentDigest: designDigest(current),
      permissionFingerprint: `sha256:${"2".repeat(64)}`,
      validationInputDigest: `sha256:${"1".repeat(64)}`
    }),
    /PROPOSAL_NOT_APPLICABLE:applied/
  );
});

test("Proposal application rejects a changed revision digest or permission fingerprint", async () => {
  const workdir = await makeRepo();
  const current = validDesign();
  const parentCommit = await git(workdir, ["rev-parse", "HEAD"]);
  const result = await createProposal({
    workdir,
    workspaceId: "workspace-1",
    targetDraftId: "draft-1",
    parentCommit,
    baseRevision: 0,
    baseDigest: designDigest(current),
    validationInputDigest: `sha256:${"1".repeat(64)}`,
    permissionFingerprint: `sha256:${"2".repeat(64)}`,
    promptVersion: "ogs.nl2ogs.v1",
    candidate: current,
    userView: { goal: "Research", riskLabel: "low" },
    businessDiff: {},
    validation: { ok: true }
  });
  await assert.rejects(() => applyProposal({
    workdir,
    proposalId: result.manifest.proposalId,
    workspaceId: "workspace-1",
    targetDraftId: "draft-1",
    currentRevision: 1,
    currentDigest: designDigest(current),
    permissionFingerprint: `sha256:${"2".repeat(64)}`,
    validationInputDigest: `sha256:${"1".repeat(64)}`
  }), /PROPOSAL_DRAFT_CONFLICT/);
  await assert.rejects(() => applyProposal({
    workdir,
    proposalId: result.manifest.proposalId,
    workspaceId: "workspace-1",
    targetDraftId: "draft-1",
    currentRevision: 0,
    currentDigest: designDigest(current),
    permissionFingerprint: `sha256:${"3".repeat(64)}`,
    validationInputDigest: `sha256:${"1".repeat(64)}`
  }), /PROPOSAL_PERMISSION_CHANGED/);
});

test("working state stays file based and accepted proposals create a stable commit", async () => {
  const workdir = await makeRepo();
  const current = validDesign();
  await writeProposalWorkingState(workdir, {
    sessionId: "session-working",
    mode: "editing",
    message: "add a reviewer",
    goal: "Complete research",
    updatedAt: new Date().toISOString(),
    candidate: current,
    userView: { goal: "Complete research", roles: [{ title: "Researcher" }] },
    businessDiff: { added: [{ kind: "role", label: "Team role", summary: "Add reviewer" }], removed: [], changed: [], impact: [] },
    validation: { ok: true }
  });
  const working = await readProposalWorkingState(workdir);
  assert.equal(working?.sessionId, "session-working");
  assert.equal(working?.candidate?.system.systemId, current.system.systemId);
  assert.equal(working?.businessDiff?.added?.[0]?.summary, "Add reviewer");

  const candidate = structuredClone(current);
  candidate.intent.objective = "Stable accepted research";
  const result = await createProposal({
    workdir,
    workspaceId: "workspace-1",
    targetDraftId: "draft-1",
    baseRevision: 0,
    baseDigest: designDigest(current),
    validationInputDigest: `sha256:${"1".repeat(64)}`,
    permissionFingerprint: `sha256:${"2".repeat(64)}`,
    promptVersion: "ogs.nl2ogs.v1",
    candidate,
    userView: { goal: "Stable accepted research", roles: [], flows: [], changes: [], riskLabel: "low" },
    businessDiff: { added: [], removed: [], changed: [{ kind: "intent", label: "Goal", summary: "Change objective" }], impact: ["Affects delivery"] },
    validation: { ok: true }
  });
  const accepted = await acceptProposal(workdir, result.manifest.proposalId);
  assert.equal(accepted.status, "accepted");
  assert.equal(accepted.stableCommit?.length, 40);
  assert.notEqual(accepted.stableCommit, accepted.candidateCommit);
  const applied = await applyProposal({
    workdir,
    proposalId: result.manifest.proposalId,
    workspaceId: "workspace-1",
    targetDraftId: "draft-1",
    currentRevision: 0,
    currentDigest: designDigest(current),
    permissionFingerprint: `sha256:${"2".repeat(64)}`,
    validationInputDigest: `sha256:${"1".repeat(64)}`
  });
  assert.equal(applied.manifest.status, "applied");
  const undone = await undoProposal(workdir, result.manifest.proposalId);
  assert.equal(undone.manifest.status, "undone");
  assert.equal((await git(workdir, ["rev-parse", "HEAD"])), undone.commit);
});

test("business proposal comparison returns stable user facing diff", async () => {
  const workdir = await makeRepo();
  const current = validDesign();
  const make = async (objective, summary) => createProposal({
    workdir,
    workspaceId: "workspace-1",
    targetDraftId: "draft-1",
    baseRevision: 0,
    baseDigest: designDigest(current),
    validationInputDigest: `sha256:${"1".repeat(64)}`,
    permissionFingerprint: `sha256:${"2".repeat(64)}`,
    promptVersion: "ogs.nl2ogs.v1",
    candidate: { ...structuredClone(current), intent: { ...current.intent, objective } },
    userView: { goal: summary, roles: [], flows: [], changes: [], riskLabel: "low" },
    businessDiff: { added: [], removed: [], changed: [{ kind: "intent", label: "目标", summary }], impact: ["影响交付"] },
    validation: { ok: true }
  });
  const left = await make("one", "目标一");
  const right = await make("two", "目标二");
  const compared = await compareProposalVersions(workdir, left.manifest.proposalId, right.manifest.proposalId);
  assert.equal(compared.changed, true);
  assert.equal(compared.businessDiff.changed.length, 1);
  assert.deepEqual(compared.statuses, { left: "ready", right: "ready" });
});
