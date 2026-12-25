export function createTeamStudioUseCases({ visualizer, readPlatformSettings, getPlatformDiscovery, resolveTeamStudioModel, projectStore }) {
  if (!visualizer || typeof visualizer.chat !== "function") throw new TypeError("Team Studio requires a Visualizer client.");
  if (typeof readPlatformSettings !== "function" || typeof getPlatformDiscovery !== "function") {
    throw new TypeError("Team Studio requires platform settings and discovery operations.");
  }
  if (typeof resolveTeamStudioModel !== "function") {
    throw new TypeError("Team Studio requires a backend/model selection policy.");
  }

  async function assertEditableTeam(projectId) {
    if (typeof projectStore?.getProject !== "function") return undefined;
    const team = await projectStore.getProject(projectId);
    if (!team) throw new Error("TEAM_VERSION_NOT_FOUND: the requested TeamVersion does not exist.");
    if ((team.teamVersionStatus || "draft") !== "draft") {
      throw new Error("TEAM_VERSION_IMMUTABLE: Team Coach can only change a design-stage TeamVersion.");
    }
    return team;
  }

  return Object.freeze({
    async chat(projectId, payload) {
      await assertEditableTeam(projectId);
      let model = payload.backend && payload.modelId
        ? { backend: payload.backend, modelId: payload.modelId }
        : undefined;
      if (!model) {
        const [settings, discovery] = await Promise.all([readPlatformSettings(), getPlatformDiscovery()]);
        model = resolveTeamStudioModel(discovery, settings);
      }
      if (!model) {
        throw new Error("TEAM_ASSISTANT_MODEL_UNAVAILABLE: configure an active OpenCode model in Platform settings and refresh discovery.");
      }
      // The legacy NL2OGS transport still accepts OpenCode's provider/model wire
      // value. Keep it ephemeral at this boundary; persisted selection remains
      // backend + modelId.
      const transportPayload = model.backend === "opencode"
        ? { ...payload, ...model, modelRef: model.modelId }
        : { ...payload, ...model };
      return visualizer.chat({ projectId, payload: transportPayload });
    },
    async applyProposal(projectId, payload = {}) {
      const current = await assertEditableTeam(projectId);
      const proposalId = String(payload.proposalId || "").trim();
      if (!proposalId) return { status: 400, body: { error: "PROPOSAL_ID_REQUIRED" } };
      if (typeof visualizer.applyProposal !== "function") {
        return { status: 501, body: { error: "TEAM_ASSISTANT_APPLY_UNAVAILABLE" } };
      }
      const result = await visualizer.applyProposal({ projectId, proposalId });
      if (result.status >= 200 && result.status < 300 && current && typeof projectStore?.saveProjectMetadata === "function") {
        const requestedName = payload.name === undefined ? String(current.name || current.teamName || "").trim() : String(payload.name || "").trim().slice(0, 120);
        const requestedOverview = payload.overview === undefined ? String(current.overview || "").trim() : String(payload.overview || "").trim().slice(0, 4000);
        if (!requestedName) throw new Error("TEAM_NAME_REQUIRED: team name is required.");
        const next = {
          ...current,
          name: requestedName,
          teamName: requestedName,
          overview: requestedOverview,
          updatedAt: new Date().toISOString()
        };
        if (current.teamAuthoringState === "working") {
          await projectStore.saveProjectMetadata(projectId, {
            ...next,
            source: "team-factory",
            teamAuthoringState: "ready"
          });
          result.body = { ...(result.body || {}), teamAuthoringState: "ready" };
        } else if (payload.name !== undefined || payload.overview !== undefined) {
          await projectStore.saveProjectMetadata(projectId, next);
        }
      }
      return result;
    }
  });
}
