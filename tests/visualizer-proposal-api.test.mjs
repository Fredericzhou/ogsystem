import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  createEmptySystemDesign,
  createProposal,
  defaultProposalWorkspaceId,
  designDigest,
  exportDesignToMermaid,
  proposalFingerprint,
  saveSystemDesign
} from "../dist/design/index.js";
import { projectStudioChatResponse, startVisualizationServer } from "../dist/visualizer/server.js";

const execFileAsync = promisify(execFile);

async function git(cwd, args) {
  const result = await execFileAsync("git", ["-C", cwd, ...args]);
  return String(result.stdout).trim();
}

function validDesign() {
  const design = createEmptySystemDesign({ systemId: "visualizer.proposal" });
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

async function makeProject() {
  const workdir = await mkdtemp(join(tmpdir(), "ogs-visualizer-proposal-"));
  await mkdir(join(workdir, ".ogs"), { recursive: true });
  await writeFile(join(workdir, ".ogs", "project.json"), JSON.stringify({ schemaVersion: 1, projectId: "proposal-test" }), "utf8");
  await git(workdir, ["init", "-q"]);
  await git(workdir, ["config", "user.name", "Test"]);
  await git(workdir, ["config", "user.email", "test@example.invalid"]);
  const design = validDesign();
  await saveSystemDesign(workdir, design);
  await writeFile(join(workdir, "system.mmd"), exportDesignToMermaid(design), "utf8");
  await git(workdir, ["add", "."]);
  await git(workdir, ["commit", "-qm", "initial design"]);
  return { workdir, design };
}

async function createReadyProposal(workdir, design, overrides = {}) {
  const candidate = structuredClone(design);
  candidate.intent.objective = "Complete customer research";
  candidate.revision = design.revision + 1;
  const validation = { ok: true, diagnostics: [], structure: {} };
  const validationInputDigest = proposalFingerprint({
    baseDigest: designDigest(design),
    projectValidation: validation
  });
  const permissionFingerprint = proposalFingerprint({ executionBindings: "", policy: "ogs-default-authoring" });
  return createProposal({
    workdir,
    workspaceId: defaultProposalWorkspaceId(workdir),
    targetDraftId: "active-draft",
    parentCommit: await git(workdir, ["rev-parse", "HEAD"]),
    baseRevision: design.revision,
    baseDigest: designDigest(design),
    validationInputDigest,
    permissionFingerprint,
    promptVersion: "ogs.nl2ogs.v1",
    candidate,
    userView: {
      goal: "完成客户调研",
      roles: [{ roleId: "secret-role-id", title: "研究员", reviewRequired: false }],
      flows: [{ fromRoleId: "secret-role-id", toRoleId: "other-secret-id", from: "研究员", to: "审核员" }],
      outputs: ["调研报告"],
      riskLabel: "low",
      proposalId: "will-be-replaced"
    },
    businessDiff: { changed: ["objective"] },
    validation,
    expiresInMs: 60 * 60 * 1000,
    ...overrides
  });
}

test("Studio Chat public projection removes technical fields and role identities", () => {
  const payload = projectStudioChatResponse({
    mode: "patch",
    sessionId: "session-visible",
    summary: "已生成团队方案",
    uiSummary: { goal: "完成客户调研", roles: ["研究员"] },
    questions: [],
    assumptions: [],
    riskLevel: "low",
    warnings: [],
    proposalId: "p_visible",
    userView: {
      goal: "完成客户调研",
      roles: [{ roleId: "secret-role", title: "研究员", reviewRequired: false }],
      flows: [{ fromRoleId: "secret-role", toRoleId: "secret-target", from: "研究员", to: "审核员" }],
      changes: [{ type: "update", digest: "secret-digest" }],
      riskLabel: "low"
    },
    validation: { project: { ok: true } },
    actions: [{ id: "apply-proposal", label: "Apply", enabled: true }],
    context: { selectedRoleId: "secret-role", selectedFlowKey: "secret-flow", referencedRoles: ["secret-role"], unresolvedItems: [] }
  });
  const serialized = JSON.stringify(payload);
  for (const forbidden of ["authoringPatch", "changeSet", "previewMermaid", "digest", "revision", "roleId", "flowKey", "backend", "validationEvidence"]) {
    assert.equal(serialized.includes(forbidden), false, `public response leaked ${forbidden}`);
  }
  assert.deepEqual(payload.context, { referencedRoles: ["团队角色"], unresolvedItems: [] });
  assert.equal(payload.actions[0].id, "apply-proposal");
});

test("proposal apply route returns only business data and rejects stale or repeated applications", async () => {
  const { workdir, design } = await makeProject();
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    const proposal = await createReadyProposal(workdir, design);
    const response = await fetch(`${started.url}/api/v2/ogs/workspace/design/proposal/apply`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proposalId: proposal.manifest.proposalId })
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.status, "applied");
    assert.equal(body.userView.goal, "完成客户调研");
    assert.equal(body.userView.roles[0].title, "研究员");
    const serialized = JSON.stringify(body);
    for (const forbidden of ["design", "commit", "digest", "revision", "roleId", "flowKey", "validationEvidence"]) {
      assert.equal(serialized.includes(forbidden), false, `apply response leaked ${forbidden}`);
    }

    const repeated = await fetch(`${started.url}/api/v2/ogs/workspace/design/proposal/apply`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proposalId: proposal.manifest.proposalId })
    });
    assert.equal(repeated.status, 409);
    assert.equal((await repeated.json()).error.code, "PROPOSAL_NOT_APPLICABLE");
  } finally {
    await new Promise((resolveClose) => started.server.close(resolveClose));
    await rm(workdir, { recursive: true, force: true });
  }
});

test("proposal apply route rejects a stale Git HEAD before changing the design", async () => {
  const { workdir, design } = await makeProject();
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    const proposal = await createReadyProposal(workdir, design);
    await writeFile(join(workdir, "README.md"), "external change\n", "utf8");
    await git(workdir, ["add", "README.md"]);
    await git(workdir, ["commit", "-qm", "external change"]);
    const response = await fetch(`${started.url}/api/v2/ogs/workspace/design/proposal/apply`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proposalId: proposal.manifest.proposalId })
    });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, "PROPOSAL_HEAD_STALE");
  } finally {
    await new Promise((resolveClose) => started.server.close(resolveClose));
    await rm(workdir, { recursive: true, force: true });
  }
});

test("proposal apply route rejects expired proposals and serializes concurrent applies", async () => {
  const first = await makeProject();
  const started = await startVisualizationServer({ workdir: first.workdir, host: "127.0.0.1", port: 0 });
  try {
    const expired = await createReadyProposal(first.workdir, first.design, { expiresInMs: -1 });
    const expiredResponse = await fetch(`${started.url}/api/v2/ogs/workspace/design/proposal/apply`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proposalId: expired.manifest.proposalId })
    });
    assert.equal(expiredResponse.status, 409);
    assert.equal((await expiredResponse.json()).error.code, "PROPOSAL_NOT_APPLICABLE");
  } finally {
    await new Promise((resolveClose) => started.server.close(resolveClose));
    await rm(first.workdir, { recursive: true, force: true });
  }

  const second = await makeProject();
  const concurrentServer = await startVisualizationServer({ workdir: second.workdir, host: "127.0.0.1", port: 0 });
  try {
    const proposal = await createReadyProposal(second.workdir, second.design);
    const request = () => fetch(`${concurrentServer.url}/api/v2/ogs/workspace/design/proposal/apply`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proposalId: proposal.manifest.proposalId })
    });
    const responses = await Promise.all([request(), request()]);
    const statuses = responses.map((response) => response.status).sort();
    assert.deepEqual(statuses, [200, 409]);
  } finally {
    await new Promise((resolveClose) => concurrentServer.server.close(resolveClose));
    await rm(second.workdir, { recursive: true, force: true });
  }
});

test("proposal lifecycle routes expose accept, compare, and undo business operations", async () => {
  const { workdir, design } = await makeProject();
  const started = await startVisualizationServer({ workdir, host: "127.0.0.1", port: 0 });
  try {
    const left = await createReadyProposal(workdir, design);
    const right = await createReadyProposal(workdir, design);
    const accept = await fetch(`${started.url}/api/v2/ogs/workspace/design/proposal/accept`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proposalId: left.manifest.proposalId })
    });
    assert.equal(accept.status, 200);
    assert.equal((await accept.json()).status, "accepted");

    const compare = await fetch(`${started.url}/api/v2/ogs/workspace/design/proposal/compare`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ leftProposalId: left.manifest.proposalId, rightProposalId: right.manifest.proposalId })
    });
    assert.equal(compare.status, 200);
    const compareBody = await compare.json();
    assert.equal(compareBody.changed, false, "same candidate content should compare as unchanged");
    assert.equal(compareBody.businessDiff.changed.length, 0, "identical candidate business changes should remain empty after projection");

    const apply = await fetch(`${started.url}/api/v2/ogs/workspace/design/proposal/apply`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proposalId: left.manifest.proposalId })
    });
    assert.equal(apply.status, 200);
    const undo = await fetch(`${started.url}/api/v2/ogs/workspace/design/proposal/undo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proposalId: left.manifest.proposalId })
    });
    assert.equal(undo.status, 200);
    assert.equal((await undo.json()).status, "undone");
  } finally {
    await new Promise((resolveClose) => started.server.close(resolveClose));
    await rm(workdir, { recursive: true, force: true });
  }
});
