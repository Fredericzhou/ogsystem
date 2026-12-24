import test from "node:test";
import assert from "node:assert/strict";

import {
  studioChatContextFingerprint,
  studioChatSessionMatchesContext
} from "../dist/visualizer/studio-chat-to-ogs.js";

function context(overrides = {}) {
  return {
    workdir: ".",
    roleRootDir: "og-roles/roles",
    roleCatalog: [{ roleId: "analyst", name: "Analyst", description: "", tags: [], preferredModelTags: [], outputEvents: ["READY"] }],
    modelCatalog: [{ modelRef: "openai/gpt-5", provider: "openai", model: "gpt-5", variants: [], tags: [] }],
    modelSelection: undefined,
    defaultModelRef: "openai/gpt-5",
    defaultModelVariant: undefined,
    defaultTimeoutMs: 120000,
    defaultMaxOutputBytes: 65536,
    lawIds: ["law.minimal.base"],
    designContext: {
      canonicalPath: "system.design.json",
      schemaVersion: 1,
      revision: 1,
      digest: "digest-1",
      systemId: "demo",
      systemVersion: "1.0.0",
      entryRoleIds: ["analyst"],
      seatIds: ["analyst"],
      transitions: [],
      hardConstraints: []
    },
    supportedDictionary: {
      flowcharts: ["flowchart TD"],
      boundaryTokens: ["start[开始]", "end[结束]"],
      exactMetadataKeys: [],
      metadataPrefixes: [],
      roleModes: [],
      joinModes: [],
      mentionPrefix: "@",
      nodeTokenPattern: "nodeId[Role:roleId]",
      edgePattern: "from -->|EVENT| to"
    },
    ...overrides
  };
}

test("NL2OGS session fingerprint changes when the design context changes", () => {
  const initial = context();
  const changed = context({ designContext: { ...initial.designContext, revision: 2, digest: "digest-2" } });
  assert.notEqual(studioChatContextFingerprint(initial), studioChatContextFingerprint(changed));
});

test("NL2OGS session reuse requires matching context and model", () => {
  const current = context();
  const session = {
    contextFingerprint: studioChatContextFingerprint(current),
    conversation: { modelRef: "openai/gpt-5" }
  };
  assert.equal(studioChatSessionMatchesContext(session, current), true);
  assert.equal(studioChatSessionMatchesContext(session, current, "openai/gpt-4"), false);
  assert.equal(studioChatSessionMatchesContext(session, context({ lawIds: ["law.other"] })), false);
});

test("NL2OGS session fingerprint includes catalogs and parser dictionary", () => {
  const initial = context();
  assert.notEqual(
    studioChatContextFingerprint(initial),
    studioChatContextFingerprint({
      ...initial,
      roleCatalog: [...initial.roleCatalog, { roleId: "reviewer", name: "Reviewer" }]
    })
  );
  assert.notEqual(
    studioChatContextFingerprint(initial),
    studioChatContextFingerprint({
      ...initial,
      modelCatalog: [...initial.modelCatalog, { modelRef: "openai/gpt-5-mini", provider: "openai", model: "gpt-5-mini" }]
    })
  );
  assert.notEqual(
    studioChatContextFingerprint(initial),
    studioChatContextFingerprint({
      ...initial,
      supportedDictionary: { ...initial.supportedDictionary, mentionPrefix: "#" }
    })
  );
});
