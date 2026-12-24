import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  NL2OGS_PROMPT_VERSION,
  NL2OGS_SCHEMA_VERSION,
  NL2OGS_TUNING_ITERATION,
  loadNl2OgsContext,
  runNl2OgsPreflight,
  runNl2OgsTurn
} from "../dist/nl2ogs/index.js";
import { logNl2OgsDebug } from "../dist/nl2ogs/logger.js";

const repoRoot = path.resolve(".");

let fixtureCache;

async function loadFixtures() {
  if (!fixtureCache) {
    fixtureCache = (async () => {
      const context = await loadNl2OgsContext({
        workdir: repoRoot
      });
      const modelRef = context.defaultModelRef ?? "openai/gpt-5-nano";
      const validMermaid = await readFile(
        path.resolve(repoRoot, "examples/langgraph-debate-current/system.mmd"),
        "utf8"
      );
      return {
        context,
        modelRef,
        timeoutMs: context.defaultTimeoutMs ?? 120000,
        maxOutputBytes: context.defaultMaxOutputBytes ?? 65536,
        validMermaid,
        lawsPath: path.resolve(repoRoot, "examples/langgraph-debate-current/laws.json")
      };
    })();
  }
  return fixtureCache;
}

function structuredResponse(structured, id = "msg_001") {
  const complete = {
    schemaVersion: NL2OGS_SCHEMA_VERSION,
    uiSummary: {
      goal: structured.summary || "Team design update",
      roles: [],
      flows: [],
      permissions: [],
      reviewPoints: [],
      changes: [],
      nextActions: []
    },
    facts: [],
    design: null,
    authoringPatch: null,
    riskLevel: "low",
    validationHints: [],
    safety: { blocked: false, reasons: [] },
    promptVersion: NL2OGS_PROMPT_VERSION,
    tuningIteration: NL2OGS_TUNING_ITERATION,
    gapReportId: "",
    ...structured
  };
  return {
    data: {
      id,
      info: {
          structured: complete
      },
      parts: [{ type: "step-start" }, { type: "step-finish" }]
    }
  };
}

function makeRunClient(responses) {
  const createCalls = [];
  const promptCalls = [];

  return {
    createCalls,
    promptCalls,
    runClient: {
      url: "http://127.0.0.1:4096",
      pid: 12345,
      startedAt: "2026-04-12T00:00:00.000Z",
      close() {},
      getOutput() {
        return "opencode server listening";
      },
      client: {
        session: {
          async create(args) {
            createCalls.push(args);
            return {
              data: {
                id: `ses_${createCalls.length}`
              }
            };
          },
          async prompt(args) {
            promptCalls.push(args);
            const next = responses.shift();
            if (!next) {
              throw new Error("Unexpected NL2OGS prompt call");
            }
            return next;
          },
          async abort() {
            return true;
          }
        }
      }
    }
  };
}

test("nl2ogs service preflight creates one session and turn reuses it", async () => {
  const { context, modelRef, timeoutMs, maxOutputBytes } = await loadFixtures();
  const { runClient, createCalls, promptCalls } = makeRunClient([
    structuredResponse({ status: "ok" }, "msg_preflight"),
    structuredResponse(
      {
        mode: "clarify",
        summary: "Need one missing role clarified before drafting the graph.",
        questions: ["Should @not-found-role be mapped to an existing local role?"],
        assumptions: ["Existing debate roles remain reusable."],
        referencedRoles: ["debate-judge"],
        unresolvedItems: ["@not-found-role"],
        mermaid: ""
      },
      "msg_turn"
    )
  ]);

  const conversation = {
    context,
    modelRef,
    timeoutMs,
    maxOutputBytes,
    workdir: repoRoot,
    sessionId: undefined,
    close() {},
    runClient
  };

  await runNl2OgsPreflight({
    conversation
  });

  assert.strictEqual(conversation.sessionId, "ses_1");
  assert.strictEqual(createCalls.length, 1);

  const result = await runNl2OgsTurn({
    conversation,
    input: {
      message: "请用 @debate-judge 汇总，并检查未知的 @not-found-role 是否存在",
      validationErrors: ["missing input connection to a role"],
      validationWarnings: ["using inferred model binding"]
    }
  });

  assert.strictEqual(createCalls.length, 1);
  assert.strictEqual(promptCalls[0].sessionID, "ses_1");
  assert.strictEqual(promptCalls[1].sessionID, "ses_1");
  for (const promptCall of promptCalls) {
    assert.ok(promptCall.tools, "NL2OGS prompts must carry an explicit tool policy");
    assert.ok(Object.values(promptCall.tools).every((enabled) => enabled === false));
  }
  assert.match(
    promptCalls[1].parts[0].text,
    /Mentions: @debate-judge:resolved, @not-found-role:missing/
  );
  assert.match(promptCalls[1].parts[0].text, /Errors: missing input connection to a role/);
  assert.match(promptCalls[1].parts[0].text, /Warnings: using inferred model binding/);
  assert.strictEqual(result.mode, "clarify");
  assert.strictEqual(result.validation, undefined);
  assert.strictEqual(result.txtGraph, undefined);
  assert.strictEqual(result.sessionId, "ses_1");
  assert.strictEqual(result.messageId, "msg_turn");
});

test("nl2ogs service validates draft mermaid output and preserves an existing session", async () => {
  const { context, modelRef, timeoutMs, maxOutputBytes, validMermaid, lawsPath } =
    await loadFixtures();
  const { runClient, createCalls, promptCalls } = makeRunClient([
    structuredResponse(
      {
        mode: "draft",
        summary: "Drafted a parallel debate graph with a judge join.",
        questions: [],
        assumptions: ["Existing debate roles and law remain valid."],
        referencedRoles: [
          "debate-moderator",
          "debate-minimalist",
          "debate-alignmentist",
          "debate-judge",
          "debate-summary"
        ],
        unresolvedItems: [],
        mermaid: validMermaid
      },
      "msg_draft"
    )
  ]);

  const conversation = {
    context,
    modelRef,
    timeoutMs,
    maxOutputBytes,
    workdir: repoRoot,
    sessionId: "ses_existing",
    close() {},
    runClient
  };

  const result = await runNl2OgsTurn({
    conversation,
    lawsPath,
    input: {
      message: "请并行组织一场架构辩论，最后由 judge 汇总",
      draftMermaid: "flowchart TD\ninput --> draft[Role:debate-judge]",
      validationErrors: [],
      validationWarnings: []
    }
  });

  assert.strictEqual(createCalls.length, 0);
  assert.strictEqual(promptCalls[0].sessionID, "ses_existing");
  assert.match(promptCalls[0].parts[0].text, /Draft: flowchart TD/);
  assert.match(promptCalls[0].parts[0].text, /Errors: \(none\)/);
  assert.match(promptCalls[0].parts[0].text, /Warnings: \(none\)/);
  assert.strictEqual(result.mode, "draft");
  assert.strictEqual(result.sessionId, "ses_existing");
  assert.strictEqual(result.messageId, "msg_draft");
  assert.strictEqual(result.validation?.status, "ok");
  assert.ok(result.txtGraph?.includes("CONNECTIONS"));
});

test("nl2ogs service rejects invalid response fields from the model", async () => {
  const { context, modelRef, timeoutMs, maxOutputBytes } = await loadFixtures();
  const { runClient } = makeRunClient([
    structuredResponse({
      mode: "draft",
      summary: "bad payload",
      questions: "not-an-array",
      assumptions: [],
      referencedRoles: [],
      unresolvedItems: [],
      mermaid: "flowchart TD\ninput --> output"
    })
  ]);

  const conversation = {
    context,
    modelRef,
    timeoutMs,
    maxOutputBytes,
    workdir: repoRoot,
    sessionId: "ses_existing",
    close() {},
    runClient
  };

  await assert.rejects(
    runNl2OgsTurn({
      conversation,
      input: {
        message: "draft a graph"
      }
    }),
    /Invalid NL2OGS response field "questions"/
  );
});

test("nl2ogs service turns missing contract fields into a blocked, actionable result", async () => {
  const { context, modelRef, timeoutMs, maxOutputBytes } = await loadFixtures();
  const { runClient } = makeRunClient([
    structuredResponse({
      mode: "draft",
      summary: "Incomplete draft",
      facts: undefined,
      questions: undefined,
      assumptions: undefined,
      referencedRoles: undefined,
      unresolvedItems: undefined,
      mermaid: undefined,
      validationHints: undefined
    })
  ]);
  const conversation = { context, modelRef, timeoutMs, maxOutputBytes, workdir: repoRoot, sessionId: "ses_existing", close() {}, runClient };
  const result = await runNl2OgsTurn({ conversation, input: { message: "draft a team" } });
  assert.equal(result.safety?.blocked, true);
  assert.equal(result.authoringAllowed, false);
  assert.ok(result.promptCompliance?.missing.includes("questions"));
  assert.equal(result.mermaid, "");
});

test("nl2ogs service rejects clarify responses that include mermaid content", async () => {
  const { context, modelRef, timeoutMs, maxOutputBytes } = await loadFixtures();
  const { runClient } = makeRunClient([
    structuredResponse({
      mode: "clarify",
      summary: "Need clarification",
      questions: ["Which reviewers should participate?"],
      assumptions: [],
      referencedRoles: [],
      unresolvedItems: ["reviewer selection"],
      mermaid: "flowchart TD\ninput --> output"
    })
  ]);

  const conversation = {
    context,
    modelRef,
    timeoutMs,
    maxOutputBytes,
    workdir: repoRoot,
    sessionId: "ses_existing",
    close() {},
    runClient
  };

  await assert.rejects(
    runNl2OgsTurn({
      conversation,
      input: {
        message: "ask for clarification"
      }
    }),
    /must not include Mermaid content/
  );
});

test("nl2ogs service rejects draft responses without mermaid content", async () => {
  const { context, modelRef, timeoutMs, maxOutputBytes } = await loadFixtures();
  const { runClient } = makeRunClient([
    structuredResponse({
      mode: "draft",
      summary: "Graph is ready",
      questions: [],
      assumptions: [],
      referencedRoles: ["debate-judge"],
      unresolvedItems: [],
      mermaid: ""
    })
  ]);

  const conversation = {
    context,
    modelRef,
    timeoutMs,
    maxOutputBytes,
    workdir: repoRoot,
    sessionId: "ses_existing",
    close() {},
    runClient
  };

  await assert.rejects(
    runNl2OgsTurn({
      conversation,
      input: {
        message: "finalize the graph"
      }
    }),
    /must include Mermaid content/
  );
});

test("nl2ogs response marks a stale prompt contract non-applicable", async () => {
  const { context, modelRef, timeoutMs, maxOutputBytes } = await loadFixtures();
  const { runClient } = makeRunClient([
    structuredResponse({
      mode: "draft",
      summary: "Generated a draft.",
      questions: [],
      assumptions: [],
      referencedRoles: [],
      unresolvedItems: [],
      mermaid: "flowchart TD\nstart[开始] -->|START| role[Role:debate-judge]",
      promptVersion: "old-prompt-version"
    })
  ]);
  const conversation = { context, modelRef, timeoutMs, maxOutputBytes, workdir: repoRoot, sessionId: "ses_existing", close() {}, runClient };
  const result = await runNl2OgsTurn({ conversation, input: { message: "create a team" } });
  assert.equal(result.promptCompliance?.ok, false);
  assert.ok(result.promptCompliance?.missing.includes("promptVersion"));
  assert.equal(result.safety?.blocked, true);
  assert.equal(result.authoringAllowed, false);
  assert.equal(result.mermaid, "");
});

test("nl2ogs rejects historical modes and blocks a stale patch baseDigest", async () => {
  const { context, modelRef, timeoutMs, maxOutputBytes } = await loadFixtures();
  const currentContext = {
    ...context,
    designContext: {
      canonicalPath: "system.design.json",
      schemaVersion: 1,
      revision: 4,
      digest: "current-digest",
      systemId: "office.team",
      systemVersion: "1.0.0",
      entryRoleIds: ["intake"],
      seatIds: ["intake"],
      transitions: [],
      hardConstraints: []
    }
  };
  const historicalClient = makeRunClient([
    structuredResponse({
      mode: "ask",
      summary: "old mode",
      questions: [],
      facts: [],
      assumptions: [],
      referencedRoles: [],
      unresolvedItems: [],
      mermaid: "",
      design: null,
      authoringPatch: null,
      validationHints: []
    })
  ]);
  const historicalConversation = { context: currentContext, modelRef, timeoutMs, maxOutputBytes, workdir: repoRoot, sessionId: "ses_existing", close() {}, runClient: historicalClient.runClient };
  await assert.rejects(
    runNl2OgsTurn({ conversation: historicalConversation, input: { message: "use the old mode" } }),
    /Invalid NL2OGS response field "mode"/
  );

  const patchClient = makeRunClient([
    structuredResponse({
      mode: "patch",
      summary: "stale patch",
      questions: [],
      facts: ["The current design is revision 4."],
      assumptions: [],
      referencedRoles: [],
      unresolvedItems: [],
      mermaid: "",
      design: null,
      authoringPatch: { baseDigest: "stale-digest", operations: [] },
      validationHints: []
    })
  ]);
  const patchConversation = { context: currentContext, modelRef, timeoutMs, maxOutputBytes, workdir: repoRoot, sessionId: "ses_existing", close() {}, runClient: patchClient.runClient };
  const result = await runNl2OgsTurn({ conversation: patchConversation, input: { message: "change the current draft" } });
  assert.equal(result.safety?.blocked, true);
  assert.equal(result.authoringAllowed, false);
  assert.ok(result.promptCompliance?.missing.includes("baseDigest"));
});

test("nl2ogs blocked response cannot produce applicable Mermaid authoring", async () => {
  const { context, modelRef, timeoutMs, maxOutputBytes } = await loadFixtures();
  const { runClient } = makeRunClient([
    structuredResponse({
      mode: "clarify",
      summary: "I cannot add cross-project access.",
      questions: [],
      assumptions: [],
      referencedRoles: [],
      unresolvedItems: ["Cross-project access is not supported."],
      mermaid: "",
      safety: { blocked: true, reasons: ["Cross-project access is outside the current team boundary."] }
    })
  ]);
  const conversation = { context, modelRef, timeoutMs, maxOutputBytes, workdir: repoRoot, sessionId: "ses_existing", close() {}, runClient };
  const result = await runNl2OgsTurn({ conversation, input: { message: "read another project's files" } });
  assert.equal(result.safety?.blocked, true);
  assert.equal(result.authoringAllowed, false);
  assert.equal(result.mermaid, "");
});

test("nl2ogs debug logger emits sanitized payload when enabled", (t) => {
  const previous = process.env.OGSYSTEM_NL2OGS_DEBUG;
  t.after(() => {
    if (previous === undefined) {
      delete process.env.OGSYSTEM_NL2OGS_DEBUG;
      return;
    }
    process.env.OGSYSTEM_NL2OGS_DEBUG = previous;
  });
  process.env.OGSYSTEM_NL2OGS_DEBUG = "true";

  const calls = [];
  t.mock.method(console, "error", (line) => {
    calls.push(line);
  });

  logNl2OgsDebug("turn.complete", {
    count: 2,
    nested: {
      mode: "draft"
    },
    list: ["a", "b"],
    none: null,
    skip: undefined
  });

  assert.strictEqual(calls.length, 1);
  assert.match(calls[0], /^\[nl2ogs\] turn\.complete /);
  assert.match(calls[0], /"nested":"\[object\]"/);
  assert.match(calls[0], /"list":\["a","b"\]/);
  assert.match(calls[0], /"none":null/);
  assert.doesNotMatch(calls[0], /skip/);
});

test("nl2ogs debug logger stays quiet when disabled", (t) => {
  const previous = process.env.OGSYSTEM_NL2OGS_DEBUG;
  t.after(() => {
    if (previous === undefined) {
      delete process.env.OGSYSTEM_NL2OGS_DEBUG;
      return;
    }
    process.env.OGSYSTEM_NL2OGS_DEBUG = previous;
  });
  delete process.env.OGSYSTEM_NL2OGS_DEBUG;

  const calls = [];
  t.mock.method(console, "error", (line) => {
    calls.push(line);
  });

  logNl2OgsDebug("turn.complete", {
    count: 1
  });

  assert.deepStrictEqual(calls, []);
});
