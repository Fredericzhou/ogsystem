import assert from "node:assert/strict";
import test from "node:test";

import { createTeamLifecycleUseCases } from "../application/team-lifecycle-use-cases.mjs";
import { createTeamStudioUseCases } from "../application/team-studio-use-cases.mjs";

function lifecycleForCapture(capture) {
  return createTeamLifecycleUseCases({
    projectStore: {
      getProject: async () => ({ projectId: "team-1" }),
      listProjects: async () => [],
      createProject: async (input) => (capture.input = input, { projectId: "team-1", ...input }),
      saveProjectMetadata: async () => undefined,
      removeProject: async () => undefined,
      withProjectWriteLock: async (_id, _label, action) => action()
    },
    packageStore: { exportTeamPackage: async () => undefined, loadTeamPackage: async () => undefined },
    locks: { withWorkspaceBindingLock: async (_id, action) => action(), withTeamVersionLock: async (_id, action) => action() },
    confirmation: { validateTopology: () => ({ ok: true }), computeDigests: async () => ({}) },
    releaseEvidence: {},
    caseCatalog: { getCase: () => undefined, listCases: () => [] },
    initializeV2DraftAssets: async () => undefined
  });
}

test("Team Coach starts from one goal and marks the first record as a working session", async () => {
  const capture = {};
  const team = await lifecycleForCapture(capture).createTeamDraft({ overview: "建立一个客户调研团队", locale: "zh-CN" });
  assert.equal(capture.input.name, "建立一个客户调研团队");
  assert.equal(capture.input.source, "team-coach-working");
  assert.equal(capture.input.teamAuthoringState, "working");
  assert.equal(team.projectId, "team-1");
});

test("applying a Team Coach proposal promotes the working record to a formal team draft", async () => {
  let saved;
  const useCases = createTeamStudioUseCases({
    visualizer: {
      async chat() { return { status: 200, body: {} }; },
      async applyProposal() { return { status: 200, body: { status: "applied" } }; }
    },
    readPlatformSettings: async () => ({}),
    getPlatformDiscovery: async () => ({}),
    resolveTeamStudioModel: () => ({ backend: "codex", modelId: "gpt-6.x" }),
    projectStore: {
      async getProject() { return { projectId: "team-1", source: "team-coach-working", teamAuthoringState: "working" }; },
      async saveProjectMetadata(_id, value) { saved = value; }
    }
  });
  const result = await useCases.applyProposal("team-1", { proposalId: "proposal-1" });
  assert.equal(result.status, 200);
  assert.equal(saved.source, "team-factory");
  assert.equal(saved.teamAuthoringState, "ready");
});
