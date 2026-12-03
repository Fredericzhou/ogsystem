import assert from "node:assert/strict";
import test from "node:test";

import { AcpClient } from "../dist/runtime/acp-client.js";

function createFakeClient(configOptions) {
  const requests = [];
  const rpc = {
    onNotification() {},
    request: async (method, params) => {
      requests.push({ method, params });
      if (method === "session/new") return { sessionId: "session-1", configOptions };
      return {};
    },
    respond() {},
    close: async () => {}
  };
  return { client: new AcpClient(rpc, {}), requests };
}

test("ACP client reads and writes provider/model JSON config values", async () => {
  const { client, requests } = createFakeClient([
    {
      id: "model",
      currentValue: '["deepseek-official","deepseek-v4-flash"]',
      options: [{
        group: "deepseek-official",
        options: [
          { value: '["deepseek-official","deepseek-v4-flash"]', name: "DeepSeek V4 Flash" },
          { value: '["deepseek-official","deepseek-v4-pro"]', name: "DeepSeek V4 Pro" }
        ]
      }]
    },
    { id: "reasoning_effort", currentValue: "high", options: [{ value: "low" }, { value: "high" }] }
  ]);
  const session = await client.createSessionInfo("C:\\work");
  assert.equal(session.modelId, "deepseek-v4-flash");
  assert.deepEqual(session.models.map((choice) => choice.modelId), ["deepseek-v4-flash", "deepseek-v4-pro"]);
  assert.deepEqual(session.reasoning.levels, ["low", "high"]);
  await client.setModel(session.sessionId, "deepseek-v4-pro");
  await client.setReasoning(session.sessionId, "low", session.reasoning);
  assert.deepEqual(requests.slice(1).map((request) => request.params), [
    { sessionId: "session-1", configId: "model", value: '["deepseek-official","deepseek-v4-pro"]' },
    { sessionId: "session-1", configId: "reasoning_effort", value: "low" }
  ]);
});

test("ACP client requires provider qualification when a model ID is ambiguous", async () => {
  const { client, requests } = createFakeClient([{
    id: "model",
    currentValue: '["provider-a","shared-model"]',
    options: [
      { group: "provider-a", options: [{ value: '["provider-a","shared-model"]', name: "Shared" }] },
      { group: "provider-b", options: [{ value: '["provider-b","shared-model"]', name: "Shared" }] }
    ]
  }]);
  const session = await client.createSessionInfo("C:\\work");
  await assert.rejects(client.setModel(session.sessionId, "shared-model"), /MODEL_CONFIG_AMBIGUOUS/);
  await client.setModel(session.sessionId, "provider-b/shared-model");
  assert.equal(requests.at(-1).params.value, '["provider-b","shared-model"]');
});
