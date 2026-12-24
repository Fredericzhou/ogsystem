import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import {
  buildNl2OgsSystemPrompt,
  buildNl2OgsTurnPrompt,
  getNl2OgsTurnSchema,
  loadNl2OgsContext,
  NL2OGS_PROMPT_VERSION,
  NL2OGS_SCHEMA_VERSION,
  NL2OGS_TUNING_ITERATION,
  sanitizeNl2OgsPromptText
} from "../dist/nl2ogs/index.js";

const repoRoot = path.resolve(".");

test("team builder prompt fixes v2, Draft, permission, state, and UI boundaries", async () => {
  const context = await loadNl2OgsContext({ workdir: repoRoot });
  const prompt = buildNl2OgsSystemPrompt(context);
  assert.equal(NL2OGS_SCHEMA_VERSION, "ogs.team-builder.v2");
  assert.equal(NL2OGS_PROMPT_VERSION, "ogs-team-builder-prompt-v3");
  assert.equal(NL2OGS_TUNING_ITERATION, 1);
  for (const rule of [
    "Only create or modify a Draft",
    "Never migrate, alias, dual-write, or compatibility-read",
    "Use only predefined permission profiles",
    "Task draft/queued/running/waiting_review/completed/failed/cancelled",
    "uiSummary is for ordinary users",
    "safety.blocked=true",
    "validationHints",
    "baseDigest"
  ]) assert.ok(prompt.includes(rule), `missing prompt rule: ${rule}`);
});

test("team builder schema requires product summary and safety contract", () => {
  const schema = getNl2OgsTurnSchema();
  assert.ok(schema.required.includes("schemaVersion"));
  assert.ok(schema.required.includes("uiSummary"));
  assert.ok(schema.required.includes("facts"));
  assert.ok(schema.required.includes("design"));
  assert.ok(schema.required.includes("authoringPatch"));
  assert.ok(schema.required.includes("validationHints"));
  assert.ok(schema.required.includes("riskLevel"));
  assert.ok(schema.required.includes("safety"));
  assert.deepEqual(schema.properties.mode.enum, ["clarify", "draft", "patch", "review"]);
  assert.deepEqual(schema.properties.schemaVersion.enum, [NL2OGS_SCHEMA_VERSION]);
  assert.ok(schema.properties.uiSummary);
  assert.ok(schema.properties.authoringPatch);
  assert.deepEqual(schema.properties.mode.enum, ["clarify", "draft", "patch", "review"]);
});

test("user content is redacted before entering the model prompt", async () => {
  const context = await loadNl2OgsContext({ workdir: repoRoot });
  const prompt = buildNl2OgsTurnPrompt({
    context,
    input: {
      message: "Summarize C:\\Users\\alice\\client\napiKey=sk-abcdefgh123456",
      draftMermaid: "flowchart TD\nstart[开始] -->|START| role[Role:analyst] %% /Users/alice/private.txt",
      validationErrors: ["token=secret-value at /home/alice/project"]
    }
  });
  assert.doesNotMatch(prompt, /sk-abcdefgh123456|secret-value|C:\\Users\\alice|\/Users\/alice|\/home\/alice/);
  assert.match(prompt, /\[REDACTED\]/);
  assert.match(prompt, /\[PRIVATE_PATH\]/);
});
