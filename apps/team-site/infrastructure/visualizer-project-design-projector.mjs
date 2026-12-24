import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseSystemFromMermaidSource } from "../../../dist/runtime/parse-mermaid.js";
import { harnessBindingsAsModelSelection, importMermaidToAuthoring, loadStudioAuthoringDraft, loadStudioSemanticConfig, serializeAuthoringToMermaid } from "../../../dist/visualizer/studio-authoring.js";
import { authoringToGraphSnapshot } from "../../../dist/visualizer/studio-authoring-projection.js";
import { loadExecutionBindingsV2 } from "../../../dist/runtime/contract-v2-loader.js";
import { buildGraphViewModel } from "../../../dist/visualizer/graph-view-model.js";
import { localizedEventLabel } from "../event-labels.mjs";

async function readJson(path, read) {
  try { return JSON.parse(await read(path, "utf8")); } catch { return {}; }
}

export function createVisualizerProjectDesignProjector({
  read = readFile,
  parseSystem = parseSystemFromMermaidSource,
  importAuthoring = importMermaidToAuthoring,
  loadAuthoringDraft = loadStudioAuthoringDraft,
  loadBindings = loadExecutionBindingsV2,
  loadSemanticConfig = loadStudioSemanticConfig,
  serializeAuthoring = serializeAuthoringToMermaid,
  buildViewModel = buildGraphViewModel,
  toCanvas = authoringToGraphSnapshot
} = {}) {
  return Object.freeze({
    async project(project, locale = "zh-CN") {
      const systemPath = join(project.workdir, "system.mmd");
      let systemSource;
      try {
        systemSource = await read(systemPath, "utf8");
      } catch (error) {
        if (error?.code === "ENOENT") {
          throw new Error("TEAM_DESIGN_UNAVAILABLE: this TeamVersion has no system.mmd design source.");
        }
        throw error;
      }
      const parsedSystem = parseSystem(systemSource);
      const design = await readJson(join(project.workdir, "system.design.json"), read);
      const executionBindings = await loadBindings(join(project.workdir, ".ogs", "execution-bindings.json"));
      const roleDisplayNames = new Map(
        Object.entries(design?.seats && typeof design.seats === "object" ? design.seats : {})
          .flatMap(([roleId, seat]) => {
            const title = seat && typeof seat === "object" && !Array.isArray(seat) ? seat.title : undefined;
            return typeof title === "string" && title.trim() ? [[roleId, title.trim()]] : [];
          })
      );
      const savedDraft = await loadAuthoringDraft(project.workdir);
      const semanticConfig = await loadSemanticConfig(project.workdir);
      const canonicalAuthoring = importAuthoring({
        workdir: project.workdir,
        systemPath: "system.mmd",
        systemSource,
        roleDisplayNames,
        modelSelection: harnessBindingsAsModelSelection(executionBindings, parsedSystem),
        semanticLoops: semanticConfig.loops
      });
      let authoring = canonicalAuthoring;
      if (savedDraft?.authoring?.ogsContractVersion === 2 && savedDraft.authoring.version === 2) {
        try {
          // Keep professional settings and layout only when the saved draft belongs to this topology.
          if (serializeAuthoring(savedDraft.authoring) === serializeAuthoring(canonicalAuthoring)) {
            authoring = savedDraft.authoring;
            if (savedDraft.authoring.system?.loops === undefined && canonicalAuthoring.system?.loops !== undefined) {
              authoring = {
                ...savedDraft.authoring,
                system: {
                  ...savedDraft.authoring.system,
                  loops: canonicalAuthoring.system.loops
                }
              };
            }
          }
        } catch {
          // Invalid or stale drafts fall back to the canonical Mermaid source.
        }
      }
      const boundaryLabels = locale === "en"
        ? { start: "Start", end: "End" }
        : { start: "开始", end: "结束" };
      const edgeLabels = Object.fromEntries(Object.values(authoring.flows || {}).map((flow) => [
        flow.flowId,
        flow.label?.trim() || localizedEventLabel(flow.eventType, locale)
      ]).filter(([flowId]) => typeof flowId === "string" && flowId));
      return {
        projectId: project.projectId,
        projectDigest: project.projectDigest,
        systemSource,
        authoring,
        canvas: toCanvas(authoring),
        viewModel: buildViewModel({
          authoring,
          mode: "design",
          presentation: { boundaryLabels, edgeLabels }
        })
      };
    }
  });
}
