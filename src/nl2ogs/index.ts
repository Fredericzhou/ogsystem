/**
 * @fileoverview Barrel exports for NL2OGS public APIs and types.
 * File Set: nl2ogs-entry
 * Responsibilities:
 * - Re-export NL2OGS context/search/prompt/service/validation modules.
 * Boundaries:
 * - No runtime logic.
 */
export {
  extractRoleMentions,
  getSupportedNl2OgsDictionary,
  loadNl2OgsContext,
  resolveRoleMentions
} from "./catalog.js";
export { detectSemanticHints, searchModels, searchRoles } from "./semantic-map.js";
export {
  buildNl2OgsSystemPrompt,
  buildNl2OgsTurnPrompt,
  getNl2OgsTurnSchema,
  NL2OGS_PROMPT_VERSION,
  NL2OGS_SCHEMA_VERSION,
  NL2OGS_TUNING_ITERATION,
  sanitizeNl2OgsPromptText
} from "./prompt.js";
export { normalizeNl2OgsMermaid, stabilizeNl2OgsMermaidForRuntime } from "./normalize-mermaid.js";
export {
  getNl2OgsStructureTemplate,
  inferNl2OgsStructureTemplate,
  listNl2OgsStructureTemplates,
  suggestNl2OgsStructureTemplates
} from "./structure-templates.js";
export { createNl2OgsConversation, runNl2OgsPreflight, runNl2OgsTurn } from "./service.js";
export { renderTxtGraphFromMermaidSource } from "./txt-graph.js";
export { validateNl2OgsCandidate } from "./validate.js";
export { projectBusinessUserView, toUserAuthoringView } from "./projection.js";
export type { InternalAuthoringResult, UserAuthoringView } from "./projection.js";
export type {
  Nl2OgsContext,
  Nl2OgsCatalogSearchResult,
  Nl2OgsConversation,
  Nl2OgsModelSummary,
  Nl2OgsModelResponse,
  Nl2OgsRoleMention,
  Nl2OgsRoleSummary,
  Nl2OgsSemanticHint,
  Nl2OgsSupportedDictionary,
  Nl2OgsTurnInput,
  Nl2OgsTurnMode,
  Nl2OgsTurnResult,
  Nl2OgsValidationResult,
  Nl2OgsUiSummary,
  Nl2OgsSafety,
  Nl2OgsPromptCompliance,
  Nl2OgsAuthoringPatch
} from "./types.js";
export type {
  Nl2OgsStructureTemplate,
  Nl2OgsStructureTemplateId,
  Nl2OgsStructureTemplateMatch,
  Nl2OgsStructureSlot
} from "./structure-templates.js";
