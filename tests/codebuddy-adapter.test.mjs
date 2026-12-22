import assert from "node:assert/strict";
import test from "node:test";

import {
  codebuddyBackendAdapter,
  codebuddyBackendDescriptor,
  codebuddyDefaultModel,
  codebuddyFailureDetail,
  normalizeCodebuddyNativeToolId
} from "../dist/runtime/codebuddy-adapter.js";
import { defaultBackendRegistry } from "../dist/runtime/model-backend-registry.js";

test("WorkBuddy Code ACP backend is registered with an ACP stdio descriptor", () => {
  assert.equal(codebuddyBackendDescriptor.backendId, "codebuddy");
  assert.equal(codebuddyBackendDescriptor.transport, "acp-stdio");
  assert.equal(codebuddyBackendDescriptor.sessionKind, "process-session");
  assert.equal(codebuddyBackendAdapter.backendId, "codebuddy");
  assert.equal(codebuddyBackendAdapter.verifiedRunnable, true);
  assert.ok(defaultBackendRegistry.has("codebuddy"));
});

test("WorkBuddy Code ACP reports actionable authentication failures", () => {
  assert.match(
    codebuddyFailureDetail(new Error("RPC error: Authentication required")),
    /CODEBUDDY_AUTH_REQUIRED.*\/login/s
  );
  assert.equal(codebuddyFailureDetail(new Error("transport closed")), "transport closed");
});

test("WorkBuddy Code ACP defaults to hy4-flash and allows an environment override", () => {
  const previous = process.env.OGS_CODEBUDDY_MODEL;
  try {
    delete process.env.OGS_CODEBUDDY_MODEL;
    assert.equal(codebuddyDefaultModel(), "hy4flash-free");
    process.env.OGS_CODEBUDDY_MODEL = "hy4flash-free";
    assert.equal(codebuddyDefaultModel(), "hy4flash-free");
  } finally {
    if (previous === undefined) delete process.env.OGS_CODEBUDDY_MODEL;
    else process.env.OGS_CODEBUDDY_MODEL = previous;
  }
});

test("WorkBuddy Code ACP normalizes observed native web tool names", () => {
  assert.equal(normalizeCodebuddyNativeToolId("WebSearch"), "websearch");
  assert.equal(normalizeCodebuddyNativeToolId("Web Fetch"), "webfetch");
  assert.equal(normalizeCodebuddyNativeToolId("untrusted_tool"), undefined);
});

test("WorkBuddy Code ACP rejects web tools when the frozen network policy is disabled", () => {
  const policy = { network: false };
  assert.equal(codebuddyBackendAdapter.validateToolResources("websearch", policy).allowed, false);
  assert.equal(codebuddyBackendAdapter.validateToolResources("webfetch", { network: true }).allowed, true);
});
