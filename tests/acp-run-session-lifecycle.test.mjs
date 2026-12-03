import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { AcpClient } from "../dist/runtime/acp-client.js";
import { createAcpRunSession } from "../dist/runtime/acp-adapter-support.js";

test("isolated ACP sessions bound idle child processes and dispose their profile data", async () => {
  const root = await mkdtemp(join(tmpdir(), "ogsystem-acp-lifecycle-"));
  const scriptPath = join(root, "fake-acp.mjs");
  const pidLog = join(root, "pids.txt");
  const script = [
    'import { appendFileSync } from "node:fs";',
    'import { createInterface } from "node:readline";',
    'appendFileSync(process.env.ACP_FAKE_PID_LOG, `${process.pid}\\n`);',
    'let session = 0;',
    'createInterface({ input: process.stdin }).on("line", (line) => {',
    '  const request = JSON.parse(line);',
    '  let result = {};',
    '  if (request.method === "initialize") result = { agentInfo: { name: "fake-acp" } };',
    '  if (request.method === "session/new") result = { sessionId: `session-${++session}` };',
    '  if (request.method === "session/prompt") result = { content: [{ type: "text", text: "ok" }] };',
    '  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: request.id, result })}\\n`);',
    '});'
  ].join("\n");
  await writeFile(scriptPath, script, "utf8");

  const disposed = [];
  const run = createAcpRunSession({
    backendId: "dsh",
    command: process.execPath,
    args: [scriptPath],
    env: { ACP_FAKE_PID_LOG: pidLog },
    shell: false,
    protocolVersion: 1,
    modelEnv: "OGS_DSH_MODEL",
    isolateSessions: true,
    sessionScopeKey(_request, executionDirectory) { return resolve(executionDirectory); },
    async createClientOptions() {
      return {
        dispose: async () => { disposed.push("disposed"); }
      };
    }
  }, { targetDir: root, runContext: { runId: "acp-lifecycle-test" } });

  try {
    for (let index = 0; index < 7; index += 1) {
      const directory = join(root, `execution-${index}`);
      await mkdir(directory);
      const result = await run.execute({
        roleId: `role-${index}`,
        sessionKey: `role-${index}`,
        prompt: "Return ok",
        schema: {},
        modelId: "default",
        workdir: directory,
        directory,
        executionDirectory: directory,
        timeoutMs: 3000,
        maxOutputBytes: 1024
      });
      assert.equal(result.stdout, "ok");
    }

    await delay(100);
    const pids = (await readFile(pidLog, "utf8")).trim().split(/\s+/).map(Number);
    assert.equal(pids.length, 7);
    const alivePids = pids.filter((pid) => {
      try { process.kill(pid, 0); return true; } catch { return false; }
    });
    assert.equal(alivePids.length, 4, "only the bounded idle client cache should remain alive");
    assert.equal(disposed.length, 3, "evicted clients should release their temporary profile data");
    const originalClose = AcpClient.prototype.close;
    AcpClient.prototype.close = async function () {
      await originalClose.call(this);
      throw new Error("simulated close reporting failure");
    };
    try {
      await assert.rejects(run.close(), /Failed to close 4 ACP client scopes/);
    } finally {
      AcpClient.prototype.close = originalClose;
    }
    await delay(100);
    const remainingPids = pids.filter((pid) => {
      try { process.kill(pid, 0); return true; } catch { return false; }
    });
    assert.deepEqual(remainingPids, [], "closing the run should terminate every retained ACP process");
    assert.equal(disposed.length, 7, "closing the run should dispose every remaining profile directory");
  } finally {
    await run.close();
    await rm(root, { recursive: true, force: true });
  }
});
